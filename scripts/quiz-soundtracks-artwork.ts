// Fills in the album cover of soundtrack tracks kept before covers were stored: asks iTunes' lookup for
// each kept track id (up to 100 a call, paced) and sets the track's artwork when Apple has one on its
// image hosts. Free (no model, no key). It changes nothing else on the question: not its text, its
// rank, its votes or its fingerprint. A dry run by default: it counts what it would fill.
// Run: npm run quiz:soundtracks-artwork -- --stage <dev|prod> [--write] [--yes]
// Writing to prod needs --yes as well.

import { setTimeout as sleep } from 'node:timers/promises'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { Resource } from 'sst'
import { artworkOf } from '../functions/src/audio/itunesSelect'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const write = args.includes('--write')
if (stage === 'prod' && write && !args.includes('--yes')) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or leave out --write to look first).')
	process.exit(1)
}

const table = Resource.Data.name
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))

interface Missing {
	pk: string
	sk: string
	trackId: string
}

/** Every kept iTunes track with no cover yet */
async function missingCovers(): Promise<Missing[]> {
	const missing: Missing[] = []
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: 'begins_with(sk, :q) AND body.kind = :audio AND body.track.provider = :itunes AND attribute_not_exists(body.track.artwork)',
				ExpressionAttributeValues: { ':q': 'q#', ':audio': 'audio', ':itunes': 'itunes' },
				ProjectionExpression: 'pk, sk, body.track.id',
				ExclusiveStartKey: start,
			}),
		)
		for (const item of page.Items ?? []) missing.push({ pk: item.pk, sk: item.sk, trackId: String(item.body.track.id) })
		start = page.LastEvaluatedKey
	} while (start)
	return missing
}

/** Covers for a batch of track ids, by id; a track iTunes no longer has is left out */
async function coversOf(ids: string[]): Promise<Map<string, string>> {
	const response = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(',')}&entity=song`)
	if (!response.ok) throw new Error(`iTunes lookup answered ${response.status}`)
	const { results } = (await response.json()) as { results: { trackId?: number; artworkUrl100?: string }[] }
	const covers = new Map<string, string>()
	for (const song of results) {
		const cover = artworkOf(song)
		if (song.trackId && cover) covers.set(String(song.trackId), cover)
	}
	return covers
}

const missing = await missingCovers()
const ids = [...new Set(missing.map((m) => m.trackId))]
console.log(`${stage}: ${missing.length} tracks without a cover (${ids.length} distinct iTunes ids)`)

const covers = new Map<string, string>()
for (let i = 0; i < ids.length; i += 100) {
	for (const [id, cover] of await coversOf(ids.slice(i, i + 100))) covers.set(id, cover)
	await sleep(3_000) // iTunes allows about 20 calls a minute
}
const fillable = missing.filter((m) => covers.has(m.trackId))
console.log(`iTunes has a cover for ${fillable.length}; ${missing.length - fillable.length} stay without one`)

if (!write) {
	console.log('Dry run: nothing written. Add --write to fill them.')
	process.exit(0)
}
for (const m of fillable) {
	await client
		.send(
			new UpdateCommand({
				TableName: table,
				Key: { pk: m.pk, sk: m.sk },
				// Only when it is still missing, so a cover set meanwhile is never replaced
				ConditionExpression: 'attribute_not_exists(body.track.artwork)',
				UpdateExpression: 'SET body.track.artwork = :cover',
				ExpressionAttributeValues: { ':cover': covers.get(m.trackId) },
			}),
		)
		.catch((error) => {
			if (error?.name !== 'ConditionalCheckFailedException') throw error
		})
}
console.log(`${fillable.length} covers written`)
