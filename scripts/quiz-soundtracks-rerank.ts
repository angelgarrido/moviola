// Re-ranks the soundtrack tracks a stage's bank already keeps, after the choice of track improved: for
// every film with kept tracks (or the TMDB ids given) it asks iTunes again and, when today's best track
// is not the one the game plays, moves it ahead (or keeps it, when it was never kept). Free (no model,
// no key) and paced to iTunes' limit. A dry run by default: it lists what it would change. It only
// changes a film when today's best beats the track played now by --margin points (2 by default, see
// RERANK_MARGIN), or when the name of the track played now gives the title away.
// Run: npm run quiz:soundtracks-rerank -- --stage <dev|prod> [film ids…] [--margin <n>] [--write] [--yes]
// Writing to prod needs --yes as well.

import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import { type BankFilm, pickStoredTrack, storedTracks } from '../functions/src/audio/bank'
import { itunesWith } from '../functions/src/audio/itunes'
import { paced } from '../functions/src/audio/pace'
import { RERANK_MARGIN, rerankStored } from '../functions/src/audio/rerank'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { QuestionKind } from '../functions/src/quiz/model'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const write = args.includes('--write')
const marginAt = args.indexOf('--margin')
const margin = marginAt < 0 ? RERANK_MARGIN : Number(args[marginAt + 1])
if (!Number.isFinite(margin)) {
	console.error('--margin takes a number of points, as in --margin 1')
	process.exit(1)
}
const ids = args.filter((arg, i) => /^\d+$/.test(arg) && i !== marginAt + 1)
if (stage === 'prod' && write && !args.includes('--yes')) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or leave out --write to look first).')
	process.exit(1)
}

const table = Resource.Data.name
const store = dynamoStore(table)

/** The films with a kept soundtrack track: one scan of the bank, by hand, on a small table */
async function filmsWithTracks(): Promise<string[]> {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
	const films = new Set<string>()
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: '#type = :soundtrack',
				ExpressionAttributeNames: { '#type': 'type' },
				ExpressionAttributeValues: { ':soundtrack': 'soundtrack' },
				ProjectionExpression: 'about',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) if (typeof item.about === 'string' && item.about.startsWith('film:')) films.add(item.about.slice('film:'.length))
		start = page.LastEvaluatedKey
	} while (start)
	return [...films].sort((a, b) => Number(a) - Number(b))
}

// Every candidate, not the three the game keeps, so the track played now has a score to beat
const audio = itunesWith(
	paced((url) => fetch(url, { signal: AbortSignal.timeout(10_000) }), { now: Date.now, sleep: (ms) => sleep(ms) }),
	{ max: 50 },
)
const targets = ids.length ? ids : await filmsWithTracks()
console.log(`${stage}${write ? '' : ' (dry run, nothing written)'}: ${targets.length} films, margin ${margin}`)
let changed = 0
for (const id of targets) {
	const entity = await store.entity(`film:${id}`)
	if (!entity) {
		console.log(`film:${id}: not in the bank, skipped`)
		continue
	}
	const film: BankFilm = { id: Number(id), title: entity.name, original: entity.originalName, year: entity.year ?? 0 }
	const questions = await store.questions(`film:${id}`)
	const playing = pickStoredTrack(storedTracks(questions))?.track.title
	try {
		const change = rerankStored(film, questions, await audio.soundtracks(film), { newId: randomUUID, now: () => new Date() }, { margin })
		if (!change) continue
		changed++
		const next = change.question.body.kind === QuestionKind.Audio ? change.question.body.track.title : '?'
		console.log(`film:${id} ${film.title}: «${playing}» → «${next}»${change.isNew ? ' (new)' : ''}`)
		if (write && !(await store.putQuestion(change.question))) console.log(`  not written: its fingerprint belongs to another question`)
	} catch (error) {
		console.log(`film:${id}: failed (${error instanceof Error ? error.message : String(error)})`)
		process.exitCode = 1
	}
}
console.log(`${changed} film(s) ${write ? 'changed' : 'to change'}`)
