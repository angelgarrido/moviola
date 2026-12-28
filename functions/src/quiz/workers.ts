// The question bank's Lambda handlers: two SQS workers and the nightly job. Only wiring: the steps
// themselves are in collect.ts and write.ts, tested with fakes.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda'
import { Resource } from 'sst'
import { type CollectJob, collectEntity, type WriteJob } from './collect.js'
import { dynamoStore } from './dynamoStore.js'
import { emojiEntity } from './emoji.js'
import { anthropicProvider } from './llm/anthropic.js'
import { promptLoader } from './prompts.js'
import type { RouterDeps } from './router.js'
import { weeklySeed as buildAndQueueSeed } from './seed.js'
import { seedTmdb } from './seedTmdb.js'
import { FILM_SITES } from './sites.js'
import { filmFromTmdb, personFromTmdb } from './tmdb.js'
import { writeEntity } from './write.js'
import { collectYears } from './yearEvents.js'

/** Who we are when we read a page; sites can find us and block us in their robots.txt */
const USER_AGENT = 'MoviolaQuizBot/1.0 (+https://moviola.agp.cat)'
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
		const deps = { store, router: routerDeps(), now: () => new Date(), newId: randomUUID }
		const summary = await writeEntity(job as WriteJob, deps)
		// Retried, so new facts are never dropped because one call failed
		if (summary.outcome === 'failed') throw new Error('Writing questions failed; see the llm log lines above')
		// Once per film, after its story facts are in. Only logged when it fails: retrying the message would
		// run the write step again for nothing, and the next write for the film tries again.
		const emoji = await emojiEntity(job as WriteJob, deps)
		return { ...summary, emoji: emoji.outcome }
	})

/** Every night: films that waited for the day's cap go back in the queue, as many as today's cap allows */
export async function nightly() {
	const settings = await store.settings()
	if (!settings.aiEnabled) return { queued: 0 }
	const runs = await store.waitingRuns(settings.dailyCap)
	for (const run of runs) {
		const job: CollectJob = { entity: run.entity, trigger: 'nightly' }
		await send(Resource.QuizCollectQueue.url, job)
	}
	return { queued: runs.length }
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
