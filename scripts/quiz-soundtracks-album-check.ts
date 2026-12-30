// Checks that the albums of the soundtrack tracks already kept are each film's own, not a remake's, a
// sequel's, a namesake's or a game's (functions/src/audio/albumCheck.ts): the iTunes search by title kept
// a 1973 Hindi «Blackmail» for Hitchcock's 1929 film and the 1983 Scarface's tracks for the 1932 one.
// Each film's tracks are grouped by album; free code rules decide what an album's name and year make
// clear, and one Haiku call per film judges the rest from the composer, the decade and the first tracks
// (one iTunes lookup per album gives those). A track of another film's album is switched off
// (`playable: false`) and keeps the verdict; a track an admin set by hand is never sent nor touched. On an
// invalid answer nothing is dropped and the film is listed at the end. A checked track is marked with the
// prompt and skipped on a rerun (--redo checks it again, and switches a track back on when its album now
// belongs), so a run that stops is run again. The kill switch (`aiEnabled`), the month's budget and a
// provider pause (`pausedUntil`) stop it, every call's cost is booked like the pipeline's, and iTunes is
// paced to its limit (pace.ts).
// Without --yes it is a dry run on any stage: it prints the films, the free rules' verdicts on their
// albums (from the stored names: no iTunes, no model) and the estimated cost, and writes nothing.
// --sample --yes asks iTunes and the model about the film ids given only and prints the verdicts, writing
// nothing (not even the cost).
// Run: npm run quiz:soundtracks-album-check -- --stage <dev|prod> [--dry-run] [--sample] [--yes] [--redo] [film ids…]
// A film that fails is listed at the end and the run still exits 0; only a script error (no AWS access,
// the kill switch off, a stop) exits non-zero.

import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import { albumCheckPrompt, albumsToCheck, checkStoredAlbums, estimateAlbumCheckCostUsd, ruleVerdict, type ScannedTrack, type StoredAlbumResult } from '../functions/src/audio/albumCheck'
import type { BankFilm } from '../functions/src/audio/bank'
import { ITUNES_PACE, paced } from '../functions/src/audio/pace'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { progressLine } from '../functions/src/quiz/progress'
import { promptLoader } from '../functions/src/quiz/prompts'
import { stopGate } from '../functions/src/quiz/spend'
import { estimateCostUsd } from '../functions/src/quiz/usage'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const yes = args.includes('--yes')
// Nothing is called nor written without --yes, on any stage
const dryRun = args.includes('--dry-run') || !yes
const sample = args.includes('--sample')
// A sample checks the films given even when they were checked already: it is there to look at them
const redo = args.includes('--redo') || sample
const ids = args.filter((arg) => /^\d+$/.test(arg))
if (sample && !ids.length) {
	console.error('--sample checks only the films given: add their TMDB ids (--sample --yes <TMDB ids>).')
	process.exit(1)
}

const table = Resource.Data.name
const store = dynamoStore(table)

/** Every active soundtrack track, with its album and marks: one scan of the bank, by hand, on a small table */
async function scanTracks(): Promise<ScannedTrack[]> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const rows: ScannedTrack[] = []
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :soundtrack AND #status = :active',
				// Aliased: `status` is a DynamoDB reserved word
				ExpressionAttributeNames: { '#type': 'type', '#status': 'status' },
				ExpressionAttributeValues: { ':soundtrack': 'soundtrack', ':active': 'active' },
				ProjectionExpression: 'about, manual, albumCheck, body',
				ExclusiveStartKey: start,
			}),
		)
		rows.push(...((page.Items ?? []) as ScannedTrack[]))
		start = page.LastEvaluatedKey
	} while (start)
	return rows
}

const plan = albumsToCheck(await scanTracks(), { redo })
const asked = ids.length ? ids.filter((id) => plan.has(id)) : [...plan.keys()]
const targets: BankFilm[] = []
for (const id of asked) {
	const entity = await store.entity(`film:${id}`)
	if (!entity?.year) {
		console.log(`film:${id}: not in the bank or without a year, skipped`)
		continue
	}
	targets.push({ id: Number(id), title: entity.name, original: entity.originalName, year: entity.year })
}
const albums = targets.reduce((sum, film) => sum + (plan.get(String(film.id))?.length ?? 0), 0)
const mode = dryRun ? ' (dry run: no iTunes, no model call, nothing written; add --yes to run)' : sample ? ' (sample: the verdicts are printed, nothing written)' : ''
console.log(`${stage}${mode}: ${targets.length} films, ${albums} albums to check with ${albumCheckPrompt()}${redo ? '' : ' (checked ones skipped; --redo checks them again)'}`)
const minutes = Math.ceil((albums * ITUNES_PACE.gapMs) / 60_000)
console.log(`Estimated cost: at most ${targets.length} Haiku calls, about $${estimateAlbumCheckCostUsd(targets.length).toFixed(2)}; ${albums} iTunes lookups, about ${minutes} min`)

if (dryRun) {
	// The free rules from the stored names alone: without the store's release year the model judges every
	// album they leave open, so this shows only what the rules settle
	let ruled = 0
	for (const film of targets) {
		console.log(`film:${film.id} ${film.title} (${film.year}):`)
		for (const album of plan.get(String(film.id)) ?? []) {
			const verdict = ruleVerdict({ name: album.name, artist: album.artist, tracks: [] }, film)
			if (verdict && !verdict.belongs) ruled++
			const said = verdict ? (verdict.belongs ? 'belongs (rule)' : 'ANOTHER FILM (rule)') : 'for the model'
			console.log(`  ${said.padEnd(20)} «${album.name}» — ${album.artist}, ${album.tracks} tracks${verdict ? `: ${verdict.reason}` : ''}`)
		}
	}
	console.log(`The free rules alone would switch off the tracks of ${ruled} albums`)
	process.exit(0)
}
if (!(await store.settings()).aiEnabled) {
	console.error('The kill switch is off (aiEnabled: false): nothing done.')
	process.exit(1)
}

const now = () => new Date()
const names = new Map(targets.map((film) => [film.id, `${film.title} (${film.year})`]))
const failures: string[] = []
const started = Date.now()
let done = 0
let off = 0
// Each film is printed as soon as it is checked, with how far the run is and when it should end
const report = (result: StoredAlbumResult) => {
	done++
	const name = `film:${result.film} ${names.get(result.film) ?? ''}`
	console.log(`${name}: ${result.outcome}`)
	if (result.outcome === 'invalid') failures.push(`${name}: the answer did not give one verdict per album`)
	if (result.outcome === 'failed') failures.push(`${name}: ${result.error ?? 'the model call failed'}`)
	for (const { album, tracks, verdict } of result.albums ?? []) {
		if (verdict && !verdict.belongs) off += tracks
		const said = !verdict ? 'unchecked, kept' : verdict.belongs ? `belongs (${verdict.by})` : `ANOTHER FILM (${verdict.by})`
		console.log(`  ${said.padEnd(20)} «${album.name}» — ${album.artist} (${album.released ?? 'year unknown'}), ${tracks} tracks${verdict ? `: ${verdict.reason}` : ''}`)
	}
	console.log(progressLine(done, targets.length, Date.now() - started, new Date()))
}
const summary = await checkStoredAlbums(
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
		now,
	},
	{ write: !sample, redo, onResult: report },
)
const count = (outcome: string) => summary.results.filter((result) => result.outcome === outcome).length
// A failed film keeps no mark, so the next run tries it again: not a script error
if (failures.length) {
	console.log('Failed films (tried again next run):')
	for (const failure of failures) console.log(`  ${failure}`)
}
console.log(
	`${sample ? 'Sampled' : 'Checked'} ${count(sample ? 'sampled' : 'checked')}, invalid ${count('invalid')}, failed ${count('failed')}; ${off} tracks ${sample ? 'would be switched off' : 'switched off'}`,
)
if (summary.stopped) {
	console.log(`Stopped early: ${summary.stopped}. Run again once it is lifted; checked tracks are skipped.`)
	process.exitCode = 1
}
console.log(`Spent: about $${estimateCostUsd(summary.usage).toFixed(4)}${sample ? ' (not booked: a sample writes nothing)' : ''}`)
