// Asks Haiku how recognisable each kept soundtrack track is (fame 0–3, with a reason) for every film with
// kept tracks (or the TMDB ids given), and keeps the verdicts on the tracks' questions: the game never
// plays a fame-0 track and draws the rest by fame (functions/src/audio/iconicPick.ts and bank.ts). One
// short call per film; a track an admin set by hand is never sent nor overwritten, and a film whose
// tracks are all judged with today's prompt is skipped (--redo judges them again), so a run that stops
// is run again. It prints an estimated cost first. The kill switch (`aiEnabled`), the month's budget and
// a provider pause (`pausedUntil`) stop it, and every call's cost is booked like the pipeline's.
// --dry-run counts the films and estimates the cost: no model call, nothing written.
// --sample asks the model about the film ids given only and prints the verdicts, writing nothing (not even
// the cost), judged or not: to review a few before the full run. It calls the model, so it needs --yes on any stage.
// Run: npm run quiz:soundtracks-pick -- --stage <dev|prod> [--dry-run] [--sample] [--yes] [--redo] [film ids…]
// Writing to prod needs --yes. A film that fails is listed at the end and the run still exits 0; only a
// script error (no AWS access, the kill switch off, a stop) exits non-zero.

import { join } from 'node:path'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import type { BankFilm } from '../functions/src/audio/bank'
import { estimateFameCostUsd, type FameMarks, type FameResult, famePrompt, judgeTrackFame, needsFame } from '../functions/src/audio/iconicPick'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { progressLine } from '../functions/src/quiz/progress'
import { promptLoader } from '../functions/src/quiz/prompts'
import { stopGate } from '../functions/src/quiz/spend'
import { estimateCostUsd } from '../functions/src/quiz/usage'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const dryRun = args.includes('--dry-run')
const sample = args.includes('--sample')
// A sample judges the films given even when they already have verdicts: it is there to look at them
const redo = args.includes('--redo') || sample
const yes = args.includes('--yes')
const ids = args.filter((arg) => /^\d+$/.test(arg))
if (sample && !ids.length) {
	console.error('--sample judges only the films given: add their TMDB ids (--sample --yes 1366 155 597).')
	process.exit(1)
}
if (sample && !dryRun && !yes) {
	console.error('--sample calls the model (it writes nothing): add --yes to go ahead.')
	process.exit(1)
}
if (stage === 'prod' && !dryRun && !yes) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or --dry-run to look first).')
	process.exit(1)
}

const table = Resource.Data.name
const store = dynamoStore(table)

/** Each film's active soundtrack tracks, with what says whether they need a verdict: one scan of the bank, by hand, on a small table */
async function scanTracks(): Promise<Map<string, FameMarks[]>> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const films = new Map<string, FameMarks[]>()
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :soundtrack AND #status = :active',
				// Aliased: `status` is a DynamoDB reserved word
				ExpressionAttributeNames: { '#type': 'type', '#status': 'status' },
				ExpressionAttributeValues: { ':soundtrack': 'soundtrack', ':active': 'active' },
				ProjectionExpression: 'about, fame, prompt, manual',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) {
			if (typeof item.about !== 'string' || !item.about.startsWith('film:')) continue
			const id = item.about.slice('film:'.length)
			films.set(id, [...(films.get(id) ?? []), { fame: item.fame, prompt: item.prompt, manual: !!item.manual }])
		}
		start = page.LastEvaluatedKey
	} while (start)
	return films
}

const films = await scanTracks()
const asked = ids.length ? ids : [...films.keys()].sort((a, b) => Number(a) - Number(b))
const targets = asked.filter((id) => (films.get(id) ?? []).some((track) => needsFame(track, { redo })))
const mode = dryRun ? ' (dry run: no model call, nothing written)' : sample ? ' (sample: the verdicts are printed, nothing written)' : ''
console.log(
	`${stage}${mode}: ${targets.length} films to judge with ${famePrompt()} (${films.size} films with tracks, ${asked.length - targets.length} skipped as judged or manual${redo ? '' : '; --redo judges them again'})`,
)
console.log(`Estimated cost: ${targets.length} Haiku calls, about $${estimateFameCostUsd(targets.length).toFixed(2)}`)
if (dryRun) process.exit(0)
if (!(await store.settings()).aiEnabled) {
	console.error('The kill switch is off (aiEnabled: false): nothing done.')
	process.exit(1)
}

const bankFilms: BankFilm[] = []
for (const id of targets) {
	const entity = await store.entity(`film:${id}`)
	if (entity) bankFilms.push({ id: Number(id), title: entity.name, original: entity.originalName, year: entity.year ?? 0 })
	else console.log(`film:${id}: not in the bank, skipped`)
}

const now = () => new Date()
const names = new Map(bankFilms.map((film) => [film.id, film.title]))
const failures: string[] = []
const started = Date.now()
let done = 0
// Each film is printed as soon as it is judged, with how far the run is and when it should end
const report = (result: FameResult) => {
	done++
	const name = `film:${result.film} ${names.get(result.film) ?? ''}`
	if (!result.verdicts) {
		console.log(`${name}: ${result.outcome}`)
		if (result.outcome === 'invalid' || result.outcome === 'failed') failures.push(`${name}: ${result.outcome === 'invalid' ? 'the answer did not give one 0–3 per track' : 'the model call failed'}`)
	} else {
		console.log(`${name}:`)
		for (const verdict of result.verdicts) console.log(`  ${verdict.fame}${verdict.fame === 0 ? ' (not played)' : ''}  «${verdict.title}» — ${verdict.artist}: ${verdict.reason}`)
	}
	console.log(progressLine(done, bankFilms.length, Date.now() - started, new Date()))
}
const summary = await judgeTrackFame(
	bankFilms,
	{
		store,
		router: {
			providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
			loadPrompt: promptLoader(join(process.cwd(), 'functions', 'prompts')),
			aiEnabled: async () => (await store.settings()).aiEnabled,
			stopped: stopGate(store, now),
		},
		now,
	},
	{ write: !sample, redo, onResult: report },
)
const count = (outcome: string) => summary.results.filter((result) => result.outcome === outcome).length
// A failed film keeps no verdict, so the next run tries it again: not a script error
if (failures.length) {
	console.log('Failed films (tried again next run):')
	for (const failure of failures) console.log(`  ${failure}`)
}
console.log(`${sample ? 'Sampled' : 'Judged'} ${count(sample ? 'sampled' : 'judged')}, invalid ${count('invalid')}, failed ${count('failed')}`)
if (summary.stopped) {
	console.log(`Stopped early: ${summary.stopped}. Run again once it is lifted; judged films are skipped.`)
	process.exitCode = 1
}
console.log(`Spent: about $${estimateCostUsd(summary.usage).toFixed(4)}${sample ? ' (not booked: a sample writes nothing)' : ''}`)
