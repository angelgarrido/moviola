// The question bank's Lambda handlers: two SQS workers and the nightly job. Only wiring: the steps
// themselves are in collect.ts and write.ts, tested with fakes.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda'
import { Resource } from 'sst'
import { filmsAwaitingFame, judgeNewSoundtracks } from '../audio/newSoundtracks.js'
import { ITUNES_PACE, paced } from '../audio/pace.js'
import { type CollectJob, collectEntity, type WriteJob } from './collect.js'
import { dynamoStore, scanSoundtrackRows } from './dynamoStore.js'
import { anthropicProvider } from './llm/anthropic.js'
import { promptLoader } from './prompts.js'
import type { RouterDeps } from './router.js'
import { weeklySeed as buildAndQueueSeed } from './seed.js'
import { seedTmdb } from './seedTmdb.js'
import { FILM_SITES } from './sites.js'
import { queueWaiting, stopGate } from './spend.js'
import { filmFromTmdb, personFromTmdb, sagaFilmsFromTmdb } from './tmdb.js'
import { writeWithEmoji } from './write.js'
import { collectYears } from './yearEvents.js'

/** Who we are when we read a page; sites can find us and block us in their robots.txt */
const USER_AGENT = 'RobaplanosQuizBot/1.0 (+https://robaplanos.agp.cat)'
/** Pages bigger than this are cut before they are read */
const MAX_PAGE_BYTES = 2_000_000
const FETCH_TIMEOUT_MS = 15_000

const sqs = new SQSClient({})
const store = dynamoStore(Resource.Data.name)

function routerDeps(): RouterDeps {
	return {
		providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
		// The prompt files are copied next to the code (copyFiles in infra/quiz.ts)
		loadPrompt: promptLoader(join(process.env.LAMBDA_TASK_ROOT ?? process.cwd(), 'prompts')),
		aiEnabled: async () => (await store.settings()).aiEnabled,
		// The monthly budget and the provider-limit pause; a stopped job returns `budget` or `limit`, not an error,
		// so SQS does not redeliver it: its film waits for the nightly job
		stopped: stopGate(store, () => new Date()),
	}
}

async function fetchText(url: string): Promise<{ status: number; body: string } | null> {
	try {
		const response = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/plain' }, redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
		const body = (await response.text()).slice(0, MAX_PAGE_BYTES)
		return { status: response.status, body }
	} catch {
		return null
	}
}

async function resolveFilm(tmdbId: number) {
	const response = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?language=es-ES&append_to_response=credits`, {
		headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' },
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	})
	return response.ok ? filmFromTmdb(await response.json()) : null
}

async function resolvePerson(tmdbId: number) {
	const response = await fetch(`https://api.themoviedb.org/3/person/${tmdbId}?language=es-ES&append_to_response=movie_credits`, {
		headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' },
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	})
	return response.ok ? personFromTmdb(await response.json()) : null
}

/** A saga's films, for the emoji step: a plot that fits the saga's other films is no clue */
async function sagaFilms(sagaTmdbId: number) {
	const response = await fetch(`https://api.themoviedb.org/3/collection/${sagaTmdbId}?language=es-ES`, {
		headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' },
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	})
	if (!response.ok) throw new Error(`TMDB answered ${response.status}`)
	return sagaFilmsFromTmdb(await response.json())
}

const send = (queueUrl: string, job: object) => sqs.send(new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: JSON.stringify(job) })).then(() => undefined)

/** Runs each record; a failed one comes back alone (partial batch response) and, after its retries, goes to the dead-letter queue */
async function eachRecord(event: SQSEvent, work: (body: unknown) => Promise<unknown>): Promise<SQSBatchResponse> {
	const failures: SQSBatchResponse['batchItemFailures'] = []
	for (const record of event.Records) {
		try {
			const summary = await work(JSON.parse(record.body))
			console.log(JSON.stringify({ message: record.messageId, summary }))
		} catch (error) {
			console.error(JSON.stringify({ message: record.messageId, error: String(error) }))
			failures.push({ itemIdentifier: record.messageId })
		}
	}
	return { batchItemFailures: failures }
}

export const collect = (event: SQSEvent) =>
	eachRecord(event, async (job) => {
		const summary = await collectEntity(job as CollectJob, {
			store,
			router: routerDeps(),
			fetchText,
			resolveFilm,
			resolvePerson,
			queueWrite: (next) => send(Resource.QuizWriteQueue.url, next),
			now: () => new Date(),
			newId: randomUUID,
			sites: FILM_SITES,
		})
		// The provider failed: the message comes back, and after its retries lands in the dead-letter queue (and its alarm)
		if (summary.outcome === 'failed') throw new Error('Model provider failed; see the llm log lines above')
		return summary
	})

export const write = (event: SQSEvent) =>
	eachRecord(event, async (job) => {
		const deps = { store, router: routerDeps(), now: () => new Date(), newId: randomUUID, sagaFilms }
		// The emoji step runs inside, once per film; its failure is only logged: retrying the message would
		// run the write step again for nothing, and the next write for the film tries again
		const summary = await writeWithEmoji(job as WriteJob, deps)
		// Retried, so new facts are never dropped because one call failed
		if (summary.outcome === 'failed') throw new Error('Writing questions failed; see the llm log lines above')
		return summary
	})

/** Every night: films that waited (for the day's cap, the budget or a pause) go back in the queue, unless calls are stopped */
export const nightly = () => queueWaiting({ store, now: () => new Date(), queue: (job: CollectJob) => send(Resource.QuizCollectQueue.url, job) })

/**
 * Every night, after the films that waited: the films whose kept soundtrack tracks have no fame get the
 * famous songs of their album and a fame for every track (audio/newSoundtracks.ts). Until then a turn
 * plays none of them. iTunes is paced to its limit, as in the scripts.
 */
export async function newSoundtracks() {
	const films = filmsAwaitingFame(await scanSoundtrackRows(Resource.Data.name))
	const get = paced((url: string) => fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }), { now: Date.now, sleep: (ms) => new Promise((done) => setTimeout(done, ms)) }, ITUNES_PACE)
	const summary = await judgeNewSoundtracks(films, { store, router: routerDeps(), get, newId: randomUUID, now: () => new Date(), resolveFilm })
	console.log(JSON.stringify({ job: 'newSoundtracks', waiting: films.length, results: summary.results, left: summary.left, stopped: summary.stopped, usage: summary.usage }))
	return { done: summary.results.length, left: summary.left, stopped: summary.stopped }
}

/** Every week: the seed lists again, queueing only what the bank has never run (seed.ts) */
export async function weeklySeed() {
	const summary = await buildAndQueueSeed({
		store,
		tmdb: seedTmdb(Resource.SecretTmdbToken.value),
		queueCollect: (job) => send(Resource.QuizCollectQueue.url, job),
		// Run here rather than queued: one page and one Haiku call. The router checks the kill switch too.
		collectYearEvents: async (year) => {
			const result = await collectYears([year], { store, router: routerDeps(), fetchText, now: () => new Date() })
			console.log(JSON.stringify({ job: 'weeklySeed.yearEvents', year, done: result.done, skipped: result.skipped, failed: result.failed }))
		},
		now: () => new Date(),
	})
	// The run's record: what was listed, already known, queued and left for a later week
	console.log(JSON.stringify({ job: 'weeklySeed', ...summary }))
	return summary
}
