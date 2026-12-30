// Adds the best-known songs a film's kept soundtrack tracks miss: it looks up the film's own album on
// iTunes, Haiku picks the album's famous pieces by number and may name up to 2 famous songs the album
// lacks, which are searched on iTunes by song and artist and kept only when on the film's own album (with
// no album found, only those). Only songs of fame 2 or more are added; the rest are printed as skipped. What is found is kept as new soundtrack questions; the film's tracks are
// then judged again for fame, old and new together (functions/src/audio/famousSongs.ts).
// It covers every film with kept tracks (or the TMDB ids given). A film keeps at most 6 tracks; a track an
// admin set by hand is never touched. A searched film is marked with the prompt and the date and skipped
// on a rerun (--redo searches it again), so a run that stops is run again. It prints an estimated cost
// first. The kill switch (`aiEnabled`), the month's budget and a provider pause (`pausedUntil`) stop it,
// every call's cost is booked like the pipeline's, and iTunes is paced to its limit (pace.ts).
// --dry-run counts the films and estimates the cost: no model call, no iTunes call, nothing written.
// --sample asks the model and iTunes about the film ids given only and prints what it would add and the
// fame of every track, writing nothing (not even the cost). It calls the model, so it needs --yes.
// Run: npm run quiz:soundtracks-famous -- --stage <dev|prod> [--dry-run] [--sample] [--yes] [--redo] [film ids…]
// Writing to prod needs --yes. A film that fails is listed at the end and the run still exits 0; only a
// script error (no AWS access, the kill switch off, a stop) exits non-zero.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import type { BankFilm } from '../functions/src/audio/bank'
import { addFamousSongs, estimateFamousCostUsd, type FamousResult, famousPrompt, MAX_FILM_TRACKS, needsFamousSearch } from '../functions/src/audio/famousSongs'
import { ITUNES_PACE, paced } from '../functions/src/audio/pace'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { promptLoader } from '../functions/src/quiz/prompts'
import { stopGate } from '../functions/src/quiz/spend'
import { estimateCostUsd } from '../functions/src/quiz/usage'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const dryRun = args.includes('--dry-run')
const sample = args.includes('--sample')
// A sample searches the films given even when they were searched already: it is there to look at them
const redo = args.includes('--redo') || sample
const yes = args.includes('--yes')
const ids = args.filter((arg) => /^\d+$/.test(arg))
if (sample && !ids.length) {
	console.error('--sample searches only the films given: add their TMDB ids (--sample --yes 597 1366 155).')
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

/** How many active soundtrack tracks each film keeps: one scan of the bank, by hand, on a small table */
async function scanTracks(): Promise<Map<string, number>> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const films = new Map<string, number>()
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :soundtrack AND #status = :active',
				// Aliased: `status` is a DynamoDB reserved word
				ExpressionAttributeNames: { '#type': 'type', '#status': 'status' },
				ExpressionAttributeValues: { ':soundtrack': 'soundtrack', ':active': 'active' },
				ProjectionExpression: 'about',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) {
			if (typeof item.about !== 'string' || !item.about.startsWith('film:')) continue
			const id = item.about.slice('film:'.length)
			films.set(id, (films.get(id) ?? 0) + 1)
		}
		start = page.LastEvaluatedKey
	} while (start)
	return films
}

const films = await scanTracks()
const asked = ids.length ? ids : [...films.keys()].sort((a, b) => Number(a) - Number(b))
const targets: BankFilm[] = []
let skipped = 0
for (const id of asked) {
	if (!films.get(id) || (films.get(id) ?? 0) >= MAX_FILM_TRACKS) {
		skipped++
		continue
	}
	const entity = await store.entity(`film:${id}`)
	if (!entity) {
		console.log(`film:${id}: not in the bank, skipped`)
		continue
	}
	if (!needsFamousSearch(entity.famousSearch, { redo })) {
		skipped++
		continue
	}
	targets.push({ id: Number(id), title: entity.name, original: entity.originalName, year: entity.year ?? 0 })
}
const mode = dryRun ? ' (dry run: no model call, nothing written)' : sample ? ' (sample: what it would add is printed, nothing written)' : ''
console.log(
	`${stage}${mode}: ${targets.length} films to search with ${famousPrompt()} (${films.size} films with tracks, ${skipped} skipped as searched, full or without tracks${redo ? '' : '; --redo searches them again'})`,
)
// Up to 5 iTunes requests a film (an album search by each title, the album's lookup, 2 song searches), at one every 3.5 s
const minutes = Math.ceil((targets.length * 5 * ITUNES_PACE.gapMs) / 60_000)
console.log(
	`Estimated cost: at most ${targets.length * 2} Haiku calls, about $${estimateFamousCostUsd(targets.length).toFixed(2)}; up to ${targets.length * 5} iTunes requests, at most about ${minutes} min`,
)
if (dryRun) process.exit(0)
if (!(await store.settings()).aiEnabled) {
	console.error('The kill switch is off (aiEnabled: false): nothing done.')
	process.exit(1)
}

const now = () => new Date()
const names = new Map(targets.map((film) => [film.id, film.title]))
const failures: string[] = []
const started = Date.now()
let done = 0
// Each film is printed as soon as it is done, with how far the run is and when it should end: a full
// run paces iTunes for about two hours and would otherwise print nothing until the very end.
const report = (result: FamousResult) => {
	done++
	const name = `film:${result.film} ${names.get(result.film) ?? ''}`
	console.log(`${name}: ${result.outcome}`)
	if (result.outcome === 'invalid') failures.push(`${name}: the answer did not follow the schema`)
	if (result.outcome === 'failed') failures.push(`${name}: ${result.error ?? 'the model call failed'}`)
	for (const song of result.songs ?? [])
		console.log(
			`  ${song.found.padEnd(9)} ${song.from.padEnd(6)} fame ${song.fame}${song.found === 'skipped' ? ', not added' : ''}  «${song.title}» — ${song.artist}${song.track ? ` (${song.track.album})` : ''}: ${song.reason}`,
		)
	for (const verdict of result.verdicts ?? []) console.log(`  fame ${verdict.fame}${verdict.fame === 0 ? ' (not played)' : ''}  «${verdict.title}» — ${verdict.artist}: ${verdict.reason}`)
	console.log(progressLine(done, targets.length, Date.now() - started, new Date()))
}
const summary = await addFamousSongs(
	targets,
	{
		store,
		router: {
			providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
			loadPrompt: promptLoader(join(process.cwd(), 'functions', 'prompts')),
			aiEnabled: async () => (await store.settings()).aiEnabled,
			stopped: stopGate(store, now),
		},
		get: paced((url) => fetch(url, { signal: AbortSignal.timeout(10_000) }), { now: Date.now, sleep: (ms) => sleep(ms) }),
		newId: randomUUID,
		now,
	},
	{ write: !sample, redo, onResult: report },
)
const count = (outcome: string) => summary.results.filter((result) => result.outcome === outcome).length
const songs = summary.results.flatMap((result) => result.songs ?? []).filter((song) => song.found === 'added').length
// A failed film is not marked searched, so the next run tries it again: not a script error
if (failures.length) {
	console.log('Failed films (tried again next run):')
	for (const failure of failures) console.log(`  ${failure}`)
}
console.log(`${sample ? 'Would add' : 'Added'} ${songs} songs to ${count(sample ? 'sampled' : 'added')} films; nothing new ${count('none')}, invalid ${count('invalid')}, failed ${count('failed')}`)
if (summary.stopped) {
	console.log(`Stopped early: ${summary.stopped}. Run again once it is lifted; searched films are skipped.`)
	process.exitCode = 1
}
console.log(`Spent: about $${estimateCostUsd(summary.usage).toFixed(4)}${sample ? ' (not booked: a sample writes nothing)' : ''}`)

/** «[12/475, 3%] 463 left, about 1 h 52 min more, ends about 11:48», from the pace so far */
function progressLine(done: number, total: number, elapsedMs: number, at: Date): string {
	const left = total - done
	const percent = Math.floor((done / total) * 100)
	if (!left) return `[${done}/${total}, 100%] done`
	const remainingMs = (elapsedMs / done) * left
	const minutes = Math.round(remainingMs / 60_000)
	const more = minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`
	const ends = new Date(at.getTime() + remainingMs).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
	return `[${done}/${total}, ${percent}%] ${left} left, about ${more} more, ends about ${ends}`
}
