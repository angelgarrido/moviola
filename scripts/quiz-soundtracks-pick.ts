// Asks Haiku for the most iconic soundtrack track of every film with kept tracks (or the TMDB ids given),
// among iTunes' candidates, and keeps its pick as the track the game plays first (functions/src/audio/
// iconicPick.ts). One short call per film without a pick yet; films already picked are skipped, so a run
// that stops is run again. It prints an estimated cost first. The kill switch (`aiEnabled`), the month's
// budget and a provider pause (`pausedUntil`) stop it, and every call's cost is booked like the pipeline's.
// --dry-run only prints the films and the estimate: no iTunes lookup, no model call, nothing written.
// Run: npm run quiz:soundtracks-pick -- --stage <dev|prod> [--dry-run] [--yes] [film ids…]
// Writing to prod needs --yes.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import type { BankFilm } from '../functions/src/audio/bank'
import { estimatePickCostUsd, PICK_CANDIDATES, pickIconicTracks } from '../functions/src/audio/iconicPick'
import { itunesWith } from '../functions/src/audio/itunes'
import { paced } from '../functions/src/audio/pace'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { promptLoader } from '../functions/src/quiz/prompts'
import { stopGate } from '../functions/src/quiz/spend'
import { estimateCostUsd } from '../functions/src/quiz/usage'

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

/** The films with a kept soundtrack track, and those with a pick already: one scan of the bank, by hand, on a small table */
async function scanTracks(): Promise<{ films: string[]; picked: Set<string> }> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const films = new Set<string>()
	const picked = new Set<string>()
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :soundtrack',
				ExpressionAttributeNames: { '#type': 'type' },
				ExpressionAttributeValues: { ':soundtrack': 'soundtrack' },
				ProjectionExpression: 'about, pickedBy',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) {
			if (typeof item.about !== 'string' || !item.about.startsWith('film:')) continue
			const id = item.about.slice('film:'.length)
			films.add(id)
			if (item.pickedBy === 'llm') picked.add(id)
		}
		start = page.LastEvaluatedKey
	} while (start)
	return { films: [...films].sort((a, b) => Number(a) - Number(b)), picked }
}

const { films: withTracks, picked } = await scanTracks()
const targets = (ids.length ? ids : withTracks).filter((id) => !picked.has(id))
console.log(`${stage}${dryRun ? ' (dry run: no lookup, no model call, nothing written)' : ''}: ${targets.length} films without a pick (${picked.size} already picked)`)
console.log(`Estimated cost: ${targets.length} Haiku calls, about $${estimatePickCostUsd(targets.length).toFixed(2)}`)
if (dryRun) process.exit(0)
const settings = await store.settings()
if (!settings.aiEnabled) {
	console.error('The kill switch is off (aiEnabled: false): nothing done.')
	process.exit(1)
}

const films: BankFilm[] = []
for (const id of targets) {
	const entity = await store.entity(`film:${id}`)
	if (entity) films.push({ id: Number(id), title: entity.name, original: entity.originalName, year: entity.year ?? 0 })
	else console.log(`film:${id}: not in the bank, skipped`)
}

const now = () => new Date()
const summary = await pickIconicTracks(films, {
	store,
	// More candidates than the three the game keeps, so the famous piece is among them
	audio: itunesWith(
		paced((url) => fetch(url, { signal: AbortSignal.timeout(10_000) }), { now: Date.now, sleep: (ms) => sleep(ms) }),
		{ max: PICK_CANDIDATES },
	),
	router: {
		providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
		loadPrompt: promptLoader(join(process.cwd(), 'functions', 'prompts')),
		aiEnabled: async () => (await store.settings()).aiEnabled,
		stopped: stopGate(store, now),
	},
	newId: randomUUID,
	now,
})
const names = new Map(films.map((film) => [film.id, film.title]))
for (const result of summary.results) {
	const name = `film:${result.film} ${names.get(result.film) ?? ''}`
	if (result.outcome === 'picked') console.log(`${name}: «${result.title}» (${result.reason})`)
	else if (result.outcome === 'none') console.log(`${name}: no candidate is the film's, check its tracks (${result.reason})`)
	else console.log(`${name}: ${result.outcome}`)
}
const count = (outcome: string) => summary.results.filter((result) => result.outcome === outcome).length
console.log(`Picked ${count('picked')}, none from the film ${count('none')}, no tracks ${count('no-tracks')}, invalid ${count('invalid')}, failed ${count('failed')}`)
if (summary.stopped) console.log(`Stopped early: ${summary.stopped}. Run again once it is lifted; picked films are skipped.`)
console.log(`Spent: about $${estimateCostUsd(summary.usage).toFixed(4)}`)
if (count('failed') || summary.stopped) process.exitCode = 1
