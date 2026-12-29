// Creates the missing film entity rows (`entity#film:<id>` / `meta`) of films that have soundtrack tracks
// in the bank but no entity, as seeded tracks can: `quiz:soundtracks-pick` and `quiz:soundtracks-rerank`
// read the film's title and year from that row and skip the film without it. Each film is read from TMDB
// (in Spanish, like the pipeline) and stored as the pipeline stores it (functions/src/quiz/filmEntities.ts),
// with its saga, director and leads when the bank lacks them. No model call. Only `meta` rows are written,
// never a `run` row, so nothing is queued for the paid pipeline. A put never overwrites a row.
// Dry run by default: it lists the films and what it would create. --write writes; on prod also --yes.
// Run: npm run quiz:film-entities -- --stage <dev|prod> [--write] [--yes]
// A film that fails is listed at the end and the run still exits 0.

import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import { putEntityIfAbsent } from '../functions/src/quiz/dynamoStore'
import { type BankRow, entitiesToCreate, filmsWithoutEntity } from '../functions/src/quiz/filmEntities'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const write = args.includes('--write')
const yes = args.includes('--yes')
if (stage === 'prod' && write && !yes) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or leave out --write to look first).')
	process.exit(1)
}

/** TMDB allows about 40 requests a second; a slow pace keeps a few hundred films well under it */
const TMDB_PAUSE_MS = 250
const TIMEOUT_MS = 15_000
const table = Resource.Data.name
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Every entity's meta row and every question's type and film: one scan of the bank, on a small table */
async function scanRows(): Promise<BankRow[]> {
	const rows: BankRow[] = []
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: 'begins_with(pk, :entity) AND (sk = :meta OR begins_with(sk, :q))',
				ProjectionExpression: 'pk, sk, #type, about',
				// Aliased: `type` is a DynamoDB reserved word
				ExpressionAttributeNames: { '#type': 'type' },
				ExpressionAttributeValues: { ':entity': 'entity#', ':meta': 'meta', ':q': 'q#' },
				ExclusiveStartKey: start,
			}),
		)
		rows.push(...((page.Items ?? []) as BankRow[]))
		start = page.LastEvaluatedKey
	} while (start)
	return rows
}

const rows = await scanRows()
const existing = new Set(rows.filter((row) => row.sk === 'meta').map((row) => row.pk.slice('entity#'.length)))
const missing = filmsWithoutEntity(rows)
const withTracks = new Set(rows.filter((row) => row.type === 'soundtrack' && String(row.about).startsWith('film:')).map((row) => row.about)).size
console.log(`${stage}${write ? '' : ' (dry run: nothing written; --write to write)'}: ${missing.length} of ${withTracks} films with soundtrack tracks have no entity row`)

const failures: string[] = []
let films = 0
let related = 0
for (const id of missing) {
	try {
		const response = await fetch(`https://api.themoviedb.org/3/movie/${id}?language=es-ES&append_to_response=credits`, {
			headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		})
		if (!response.ok) {
			failures.push(`film:${id}: TMDB answered ${response.status}`)
			continue
		}
		const entities = entitiesToCreate(await response.json(), existing)
		if (!entities.length) {
			failures.push(`film:${id}: TMDB's answer is not a film`)
			continue
		}
		const [film] = entities
		console.log(`film:${id} «${film.name}»${film.year ? ` (${film.year})` : ''}, ${entities.length - 1} related to create`)
		for (const entity of entities) {
			const created = write ? await putEntityIfAbsent(table, entity, client) : true
			if (!created) continue
			existing.add(entity.id)
			if (entity.id === film.id) films++
			else related++
		}
	} catch (error) {
		failures.push(`film:${id}: ${error instanceof Error ? error.message : String(error)}`)
	} finally {
		await sleep(TMDB_PAUSE_MS)
	}
}
if (failures.length) {
	console.log('Failed films (run again to retry; created rows are skipped):')
	for (const failure of failures) console.log(`  ${failure}`)
}
console.log(`${write ? 'Created' : 'Would create'} ${films} films and ${related} related entities; ${failures.length} failed`)
