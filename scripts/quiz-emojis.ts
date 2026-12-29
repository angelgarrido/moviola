// Adds the emoji variants a film lacks (its title in emojis, its plot in emojis) to every film that has
// emoji questions already (or the TMDB ids given), through the emoji step (functions/src/quiz/emoji.ts):
// one Opus call and one check per film that misses a variant; films with both are skipped, so a run that
// stops is run again. It prints an estimated cost first. The kill switch (`aiEnabled`), the month's budget
// and a provider pause (`pausedUntil`) stop it, and every film's cost is booked like the pipeline's.
// --dry-run only prints the films and the estimate: no model call, nothing written.
// Run: npm run quiz:emojis -- --stage <dev|prod> [--dry-run] [--yes] [film ids…]
// Writing to prod needs --yes.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import { bookSpend } from '../functions/src/quiz/collect'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { emojiEntity, estimateEmojiCostUsd } from '../functions/src/quiz/emoji'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { EmojiVariant } from '../functions/src/quiz/model'
import { promptLoader } from '../functions/src/quiz/prompts'
import { handlePause, stopGate } from '../functions/src/quiz/spend'
import { emptyUsage, estimateCostUsd, mergeUsage } from '../functions/src/quiz/usage'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const dryRun = args.includes('--dry-run')
const ids = args.filter((arg) => /^\d+$/.test(arg))
if (stage === 'prod' && !dryRun && !args.includes('--yes')) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or --dry-run to look first).')
	process.exit(1)
}

const table = Resource.Data.name
const store = dynamoStore(table)

/** The variants each film's emoji questions have (none stored is a plot), by one scan of the bank */
async function scanEmojis(): Promise<Map<string, Set<string>>> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const films = new Map<string, Set<string>>()
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :emoji',
				ExpressionAttributeNames: { '#type': 'type' },
				ExpressionAttributeValues: { ':emoji': 'emoji-plot' },
				ProjectionExpression: 'about, body',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) {
			if (typeof item.about !== 'string' || !item.about.startsWith('film:')) continue
			const id = item.about.slice('film:'.length)
			const variants = films.get(id) ?? new Set<string>()
			variants.add(item.body?.variant ?? EmojiVariant.Plot)
			films.set(id, variants)
		}
		start = page.LastEvaluatedKey
	} while (start)
	return films
}

const all = Object.values(EmojiVariant)
const variants = await scanEmojis()
const targets = (ids.length ? ids : [...variants.keys()].sort((a, b) => Number(a) - Number(b))).filter((id) => all.some((v) => !variants.get(id)?.has(v)))
console.log(`${stage}${dryRun ? ' (dry run: no model call, nothing written)' : ''}: ${targets.length} films missing an emoji variant (${variants.size} with emojis)`)
console.log(`Estimated cost: ${targets.length} Opus calls and their checks, about $${estimateEmojiCostUsd(targets.length).toFixed(2)}`)
if (dryRun) process.exit(0)
if (!(await store.settings()).aiEnabled) {
	console.error('The kill switch is off (aiEnabled: false): nothing done.')
	process.exit(1)
}

const now = () => new Date()
const deps = {
	store,
	router: {
		providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
		loadPrompt: promptLoader(join(process.cwd(), 'functions', 'prompts')),
		aiEnabled: async () => (await store.settings()).aiEnabled,
		stopped: stopGate(store, now),
	},
	newId: randomUUID,
	now,
}
let spent = emptyUsage()
let stored = 0
let failed = 0
for (const id of targets) {
	const entity = `film:${id}`
	try {
		const summary = await emojiEntity({ entity }, deps)
		const usage = summary.usage ?? emptyUsage()
		spent = mergeUsage(spent, usage)
		const kept = summary.outcome === 'checked' ? summary.stored : 0
		stored += kept
		await bookSpend(deps, entity, usage, kept)
		if (summary.outcome === 'failed') failed++
		console.log(`${entity}: ${summary.outcome}${summary.outcome === 'checked' ? ` ${JSON.stringify(summary.variants)}` : ''}`)
	} catch (error) {
		// A stop (budget or provider limit) ends the run; what it spent before is booked above
		const stopped = await handlePause(error, store, now())
		if (!stopped) throw error
		console.log(`Stopped early: ${stopped}. Run again once it is lifted; films with both variants are skipped.`)
		process.exitCode = 1
		break
	}
}
console.log(`Stored ${stored} emoji questions, failed ${failed}`)
console.log(`Spent: about $${estimateCostUsd(spent).toFixed(4)}`)
if (failed) process.exitCode = 1
