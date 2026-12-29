// Adds the emoji variants a film lacks (its title in emojis, its plot in emojis) to every film that has
// emoji questions already (or the TMDB ids given), through the emoji step (functions/src/quiz/emoji.ts):
// one Opus call and one check per film that misses a variant; films with both are skipped, so a run that
// stops is run again. A variant already tried with the current emoji prompt that kept nothing (rejected,
// low quality, a broken fix or an invalid answer: its `emoji#<variant>` record) is skipped too, unless
// --retry-rejected; a model failure or refusal leaves no record and is tried again. It prints an
// estimated cost first. The kill switch (`aiEnabled`), the month's budget and a provider pause
// (`pausedUntil`) stop it, and every film's cost is booked like the pipeline's.
// --dry-run only prints the films and the estimate: no model call, nothing written.
// Run: npm run quiz:emojis -- --stage <dev|prod> [--dry-run] [--yes] [--retry-rejected] [film ids…]
// Writing to prod needs --yes. A film that fails is listed at the end with its reason and the run still
// exits 0; only a script error (no AWS access, the kill switch off, a stop) exits non-zero.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import { bookSpend } from '../functions/src/quiz/collect'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { emojiEntity, estimateEmojiCostUsd, untriedVariants } from '../functions/src/quiz/emoji'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { EmojiVariant } from '../functions/src/quiz/model'
import { promptLoader } from '../functions/src/quiz/prompts'
import { handlePause, stopGate } from '../functions/src/quiz/spend'
import type { EmojiAttemptItem } from '../functions/src/quiz/store'
import { QuizTask, TASKS } from '../functions/src/quiz/tasks'
import { emptyUsage, estimateCostUsd, mergeUsage } from '../functions/src/quiz/usage'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const dryRun = args.includes('--dry-run')
const retryRejected = args.includes('--retry-rejected')
const ids = args.filter((arg) => /^\d+$/.test(arg))
if (stage === 'prod' && !dryRun && !args.includes('--yes')) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or --dry-run to look first).')
	process.exit(1)
}

const table = Resource.Data.name
const store = dynamoStore(table)

/** The variants each film's emoji questions have (none stored is a plot) and its recorded attempts, by one scan of the bank */
async function scanEmojis(): Promise<{ films: Map<string, Set<EmojiVariant>>; attempts: Map<string, EmojiAttemptItem[]> }> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const films = new Map<string, Set<EmojiVariant>>()
	const attempts = new Map<string, EmojiAttemptItem[]>()
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :emoji OR begins_with(sk, :attempt)',
				// Aliased: `at`, `entity` and `reason` are DynamoDB reserved words
				ExpressionAttributeNames: { '#type': 'type', '#entity': 'entity', '#at': 'at', '#reason': 'reason' },
				ExpressionAttributeValues: { ':emoji': 'emoji-plot', ':attempt': 'emoji#' },
				ProjectionExpression: 'sk, about, body, #entity, variant, outcome, #reason, #at, prompt',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) {
			if (String(item.sk).startsWith('emoji#')) {
				const attempt = item as EmojiAttemptItem
				const id = attempt.entity.slice('film:'.length)
				attempts.set(id, [...(attempts.get(id) ?? []), attempt])
				continue
			}
			if (typeof item.about !== 'string' || !item.about.startsWith('film:')) continue
			const id = item.about.slice('film:'.length)
			const variants = films.get(id) ?? new Set<EmojiVariant>()
			variants.add(item.body?.variant ?? EmojiVariant.Plot)
			films.set(id, variants)
		}
		start = page.LastEvaluatedKey
	} while (start)
	return { films, attempts }
}

const all = Object.values(EmojiVariant)
const prompt = TASKS[QuizTask.Emoji].prompt
const { films: variants, attempts } = await scanEmojis()
const candidates = (ids.length ? ids : [...variants.keys()].sort((a, b) => Number(a) - Number(b))).filter((id) => all.some((v) => !variants.get(id)?.has(v)))
const targets = candidates.filter((id) => untriedVariants(variants.get(id) ?? new Set(), attempts.get(id) ?? [], { prompt, retryRejected }).length)
console.log(`${stage}${dryRun ? ' (dry run: no model call, nothing written)' : ''}: ${candidates.length} films missing an emoji variant (${variants.size} with emojis)`)
console.log(
	retryRejected
		? 'Retrying rejected attempts: none skipped as already tried'
		: `Skipped as already tried with ${prompt}: ${candidates.length - targets.length} films (--retry-rejected tries them again)`,
)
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

// The provider logs why a call failed (a refusal's category, an HTTP error) as an `{"llm":…}` line on
// stderr; the film's last one becomes its reason in the final list
let lastLlmLine = ''
const logError = console.error
console.error = (...line: unknown[]) => {
	if (typeof line[0] === 'string' && line[0].startsWith('{"llm"')) lastLlmLine = line[0]
	logError(...line)
}

let spent = emptyUsage()
let stored = 0
let rejected = 0
const failures: { entity: string; reason: string }[] = []
for (const id of targets) {
	const entity = `film:${id}`
	lastLlmLine = ''
	try {
		const summary = await emojiEntity({ entity, retryRejected }, deps)
		const usage = summary.usage ?? emptyUsage()
		spent = mergeUsage(spent, usage)
		const kept = summary.outcome === 'checked' ? summary.stored : 0
		stored += kept
		await bookSpend(deps, entity, usage, kept)
		if (summary.outcome === 'failed') failures.push({ entity, reason: lastLlmLine || 'the model call failed' })
		// Recorded as tried: an invalid answer, or a variant the check rejected or whose fix broke the rules
		if (summary.outcome === 'invalid' || (summary.outcome === 'checked' && Object.values(summary.variants).some((v) => v.outcome === 'rejected' || v.outcome === 'fixFailed'))) rejected++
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
// A failed film is not a script error: it has no attempt record, so the next run tries it again
if (failures.length) {
	console.log('Failed films (tried again next run):')
	for (const failure of failures) console.log(`  ${failure.entity}: ${failure.reason}`)
}
console.log(`Stored ${stored} emoji questions, ${rejected} films with a rejected variant, failed ${failures.length} films`)
console.log(`Spent: about $${estimateCostUsd(spent).toFixed(4)}`)
