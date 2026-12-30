// The bank in the app's one DynamoDB table (ADR 0006). Items live under their entity, so one query
// brings an entity's meta, run, facts and questions together. Keys:
//   entity#<id> / meta | run | fact#<id> | q#<id>     source#<hash> / meta     bank / settings | day#<date>
//   hash#<fingerprint> / fact | question   (the id that owns that content: no duplicates, no index)
//   year#<year> / events   (a year's notable events, for the hint under a year question)
//   entity#<id> / emoji#<variant>   (the film's last emoji try that kept nothing: its own item, not a field
//   on the run row, because collect and write replace the run row whole with putRun)

import { ConditionalCheckFailedException, DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { type AdminStore, type FeedbackRow, readFeedbackRow } from './admin.js'
import { factHash, questionHash } from './fingerprint.js'
import { type Question, QuestionStatus, readQuestion } from './model.js'
import { type ApplyRow, guardedUpdate, type ReviewFields } from './review.js'
import {
	type BankSettings,
	type BankStore,
	type DayItem,
	DEFAULT_SETTINGS,
	type EmojiAttemptItem,
	type EntityItem,
	type FactItem,
	type RunItem,
	RunStatus,
	type SourceItem,
	type YearEventsItem,
} from './store.js'
import { feedbackUpdate, voteUpdate } from './votes.js'

/** Every item says which shape it has, so a later shape can still read it (ADR 0008) */
const SCHEMA = 1
/** Day rows clean themselves up, after long enough to read a month's budget and a year of costs (quiz:costs) */
const DAY_TTL_SECONDS = 400 * 24 * 60 * 60

// Every question and fact carries its fingerprint, so the same content is found again under another id
// (an import from the other stage). Computed here, the one place every writer goes through.
const hashedQuestion = (question: Question): Question => ({ ...question, hash: questionHash(question) })
const hashedFact = (fact: FactItem): FactItem => ({ ...fact, hash: factHash(fact) })

const defaultClient = () => DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })

export function dynamoStore(table: string, client = defaultClient()): BankStore {
	const get = async <T>(pk: string, sk: string) => ((await client.send(new GetCommand({ TableName: table, Key: { pk, sk } }))).Item as T | undefined) ?? null
	const put = (pk: string, sk: string, item: object) => client.send(new PutCommand({ TableName: table, Item: { ...item, pk, sk, v: SCHEMA } })).then(() => undefined)
	const under = async <T>(pk: string, prefix: string) => {
		const items: T[] = []
		let start: Record<string, unknown> | undefined
		do {
			const page = await client.send(
				new QueryCommand({ TableName: table, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)', ExpressionAttributeValues: { ':pk': pk, ':sk': prefix }, ExclusiveStartKey: start }),
			)
			items.push(...((page.Items ?? []) as T[]))
			start = page.LastEvaluatedKey
		} while (start)
		return items
	}
	/**
	 * The item and its fingerprint's owner, in one transaction: the `hash#` put is refused when another
	 * id owns that content, and then neither is written. No read before the write, so two writers can't
	 * both store the same content. False when it was a duplicate.
	 */
	const putOwned = async (pk: string, sk: string, item: { id: string; hash: string }, kind: 'fact' | 'question') => {
		try {
			await client.send(
				new TransactWriteCommand({
					TransactItems: [
						{
							Put: {
								TableName: table,
								Item: { pk: `hash#${item.hash}`, sk: kind, id: item.id, of: pk, v: SCHEMA },
								ConditionExpression: 'attribute_not_exists(pk) OR id = :id',
								ExpressionAttributeValues: { ':id': item.id },
							},
						},
						{ Put: { TableName: table, Item: { ...item, pk, sk, v: SCHEMA } } },
					],
				}),
			)
			return true
		} catch (error) {
			if (error instanceof TransactionCanceledException && error.CancellationReasons?.[0]?.Code === 'ConditionalCheckFailed') return false
			throw error
		}
	}
	const strip = <T>(item: T & { pk?: unknown; sk?: unknown; v?: unknown }): T => {
		const { pk: _pk, sk: _sk, v: _v, ...rest } = item
		return rest as T
	}

	return {
		async settings(): Promise<BankSettings> {
			const stored = await get<Partial<BankSettings>>('bank', 'settings')
			return { ...DEFAULT_SETTINGS, ...(stored ? strip(stored) : {}) }
		},
		async reserveDailySlot(day, cap) {
			try {
				await client.send(
					new UpdateCommand({
						TableName: table,
						Key: { pk: 'bank', sk: `day#${day}` },
						UpdateExpression: 'ADD used :one SET expiresAt = if_not_exists(expiresAt, :ttl)',
						ConditionExpression: 'attribute_not_exists(used) OR used < :cap',
						ExpressionAttributeValues: { ':one': 1, ':cap': cap, ':ttl': Math.floor(Date.now() / 1000) + DAY_TTL_SECONDS },
					}),
				)
				return cap > 0
			} catch (error) {
				if (error instanceof ConditionalCheckFailedException) return false
				throw error
			}
		},
		entity: async (id) => {
			const item = await get<EntityItem>(`entity#${id}`, 'meta')
			return item && strip(item)
		},
		putEntity: (entity) => put(`entity#${entity.id}`, 'meta', entity),
		run: async (entity) => {
			const item = await get<RunItem>(`entity#${entity}`, 'run')
			return item && strip(item)
		},
		putRun: (run) => put(`entity#${run.entity}`, 'run', run),
		async recordSpend({ entity, day, costUsd, questions }) {
			// ADD, not a read and a put: a collect and a write of the same day, or of the same film, never lose each other's cost
			await client.send(
				new UpdateCommand({
					TableName: table,
					Key: { pk: `entity#${entity}`, sk: 'run' },
					UpdateExpression: 'ADD costUsd :cost SET lastCostUsd = :cost',
					ExpressionAttributeValues: { ':cost': costUsd },
				}),
			)
			await client.send(
				new UpdateCommand({
					TableName: table,
					Key: { pk: 'bank', sk: `day#${day}` },
					UpdateExpression: 'ADD costUsd :cost, questions :questions SET expiresAt = if_not_exists(expiresAt, :ttl)',
					ExpressionAttributeValues: { ':cost': costUsd, ':questions': questions, ':ttl': Math.floor(Date.now() / 1000) + DAY_TTL_SECONDS },
				}),
			)
		},
		async days(from, to) {
			const days: DayItem[] = []
			let start: Record<string, unknown> | undefined
			do {
				const page = await client.send(
					new QueryCommand({
						TableName: table,
						KeyConditionExpression: 'pk = :bank AND sk BETWEEN :from AND :to',
						ExpressionAttributeValues: { ':bank': 'bank', ':from': `day#${from}`, ':to': `day#${to}` },
						ExclusiveStartKey: start,
					}),
				)
				for (const item of page.Items ?? []) {
					days.push({ day: String(item.sk).slice('day#'.length), used: Number(item.used ?? 0), costUsd: Number(item.costUsd ?? 0), questions: Number(item.questions ?? 0) })
				}
				start = page.LastEvaluatedKey
			} while (start)
			return days
		},
		async setPausedUntil(until) {
			await client.send(
				new UpdateCommand({
					TableName: table,
					Key: { pk: 'bank', sk: 'settings' },
					...(until ? { UpdateExpression: 'SET pausedUntil = :until', ExpressionAttributeValues: { ':until': until } } : { UpdateExpression: 'REMOVE pausedUntil' }),
				}),
			)
		},
		facts: async (entity) => (await under<FactItem>(`entity#${entity}`, 'fact#')).map((item) => hashedFact(strip(item))),
		putFact: (fact) => putOwned(`entity#${fact.entity}`, `fact#${fact.id}`, hashedFact(fact) as FactItem & { hash: string }, 'fact'),
		questions: async (entity) => (await under<Question>(`entity#${entity}`, 'q#')).map((item) => hashedQuestion(readQuestion(strip(item)))),
		putQuestion: (question) => putOwned(`entity#${question.about}`, `q#${question.id}`, hashedQuestion(question) as Question & { hash: string }, 'question'),
		async addVotes(about, votes) {
			try {
				const result = await client.send(new UpdateCommand(voteUpdate(table, about, votes)))
				return (result.Attributes as Question | undefined) ?? null
			} catch (error) {
				if (error instanceof ConditionalCheckFailedException) return null
				throw error
			}
		},
		async addFeedback(kind, film, votes) {
			await client.send(new UpdateCommand(feedbackUpdate(table, kind, film, votes)))
		},
		hideQuestion: (about, id) =>
			client
				.send(
					new UpdateCommand({
						TableName: table,
						Key: { pk: `entity#${about}`, sk: `q#${id}` },
						UpdateExpression: 'SET #status = :hidden, updatedAt = :now',
						ConditionExpression: 'attribute_exists(pk)',
						ExpressionAttributeNames: { '#status': 'status' },
						ExpressionAttributeValues: { ':hidden': QuestionStatus.Hidden, ':now': new Date().toISOString() },
					}),
				)
				.then(() => undefined),
		source: async (key) => {
			const item = await get<SourceItem>(`source#${key}`, 'meta')
			return item && strip(item)
		},
		putSource: (source) => put(`source#${source.key}`, 'meta', source),
		async waitingRuns(limit) {
			// A filtered scan: the table is small, and this runs once a night (an index when it needs one)
			const runs: RunItem[] = []
			let start: Record<string, unknown> | undefined
			do {
				const page = await client.send(
					new ScanCommand({
						TableName: table,
						FilterExpression: 'sk = :run AND #status = :waiting',
						ExpressionAttributeNames: { '#status': 'status' },
						ExpressionAttributeValues: { ':run': 'run', ':waiting': RunStatus.Waiting },
						ExclusiveStartKey: start,
					}),
				)
				runs.push(...((page.Items ?? []) as RunItem[]).map(strip))
				start = page.LastEvaluatedKey
			} while (start && runs.length < limit)
			return runs.slice(0, limit)
		},
		emojiAttempts: async (entity) => (await under<EmojiAttemptItem>(`entity#${entity}`, 'emoji#')).map(strip),
		putEmojiAttempt: (attempt) => put(`entity#${attempt.entity}`, `emoji#${attempt.variant}`, attempt),
		yearEvents: async (year) => {
			const item = await get<YearEventsItem>(`year#${year}`, 'events')
			return item && strip(item)
		},
		putYearEvents: (item) => put(`year#${item.year}`, 'events', item),
	}
}

/**
 * Every entity, fact and question in the table, for `npm run quiz:export`. A full scan: run by hand,
 * on a small table. Not part of BankStore, because nothing in the pipeline should read the whole bank.
 */
export async function scanBank(table: string, client = defaultClient()): Promise<{ entities: EntityItem[]; facts: FactItem[]; questions: Question[] }> {
	const bank = { entities: [] as EntityItem[], facts: [] as FactItem[], questions: [] as Question[] }
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(new ScanCommand({ TableName: table, FilterExpression: 'begins_with(pk, :entity)', ExpressionAttributeValues: { ':entity': 'entity#' }, ExclusiveStartKey: start }))
		for (const item of page.Items ?? []) {
			const { pk: _pk, sk, v: _v, ...rest } = item
			if (sk === 'meta') bank.entities.push(rest as EntityItem)
			else if (String(sk).startsWith('fact#')) bank.facts.push(hashedFact(rest as FactItem))
			else if (String(sk).startsWith('q#')) bank.questions.push(hashedQuestion(readQuestion(rest as Question)))
		}
		start = page.LastEvaluatedKey
	} while (start)
	return bank
}

/**
 * Puts an entity's `meta` row only when there is none, for `npm run quiz:film-entities`: false when the
 * row exists, which is left as it was. Not part of BankStore, like scanBank.
 */
export async function putEntityIfAbsent(table: string, entity: EntityItem, client = defaultClient()): Promise<boolean> {
	try {
		await client.send(new PutCommand({ TableName: table, Item: { ...entity, pk: `entity#${entity.id}`, sk: 'meta', v: SCHEMA }, ConditionExpression: 'attribute_not_exists(pk)' }))
		return true
	} catch (error) {
		if (error instanceof ConditionalCheckFailedException) return false
		throw error
	}
}

/**
 * What `contentFilmIds` (forGame.ts) needs of every active emoji plot and trivia question, by a filtered
 * scan: the table has no index by type. The API keeps the answer for a while (bankRoute.ts), so it runs
 * seldom. Not part of BankStore, like scanBank.
 */
export async function scanTurnContent(table: string, client = defaultClient()): Promise<TurnContent[]> {
	const items: TurnContent[] = []
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: 'begins_with(pk, :entity) AND begins_with(sk, :q) AND #status = :active AND #type IN (:emoji, :trivia)',
				ProjectionExpression: 'about, #status, #type, purpose, body',
				ExpressionAttributeNames: { '#type': 'type', '#status': 'status' },
				ExpressionAttributeValues: { ':entity': 'entity#', ':q': 'q#', ':active': 'active', ':emoji': 'emoji-plot', ':trivia': 'trivia' },
				ExclusiveStartKey: start,
			}),
		)
		items.push(...((page.Items ?? []) as TurnContent[]))
		start = page.LastEvaluatedKey
	} while (start)
	return items
}

type TurnContent = Pick<Question, 'about' | 'status' | 'type' | 'purpose' | 'body'>

/**
 * Every active soundtrack track's film, fame, admin mark and switch, by a filtered scan, for the nightly judging of
 * new tracks (audio/newSoundtracks.ts, `filmsAwaitingFame`). Once a night, on a small table. Not part of BankStore, like scanBank.
 */
export async function scanSoundtrackRows(table: string, client = defaultClient()): Promise<Pick<Question, 'about' | 'type' | 'status' | 'fame' | 'manual' | 'playable'>[]> {
	const items: Pick<Question, 'about' | 'type' | 'status' | 'fame' | 'manual' | 'playable'>[] = []
	let start: Record<string, unknown> | undefined
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: table,
				FilterExpression: 'begins_with(pk, :entity) AND begins_with(sk, :q) AND #status = :active AND #type = :soundtrack',
				ProjectionExpression: 'about, #status, #type, fame, manual, playable',
				ExpressionAttributeNames: { '#type': 'type', '#status': 'status' },
				ExpressionAttributeValues: { ':entity': 'entity#', ':q': 'q#', ':active': 'active', ':soundtrack': 'soundtrack' },
				ExclusiveStartKey: start,
			}),
		)
		items.push(...((page.Items ?? []) as Pick<Question, 'about' | 'type' | 'status' | 'fame' | 'manual' | 'playable'>[]))
		start = page.LastEvaluatedKey
	} while (start)
	return items
}

/**
 * Writes the `hash#` owner item of every fact and question stored before fingerprints existed
 * (`npm run quiz:backfill-hash`). Idempotent. When two old items share content, the first keeps it and
 * the other is reported, not deleted: the admin decides.
 */
export async function backfillHashes(table: string, client = defaultClient()): Promise<{ written: number; duplicates: string[] }> {
	const bank = await scanBank(table, client)
	const store = dynamoStore(table, client)
	const result = { written: 0, duplicates: [] as string[] }
	for (const fact of bank.facts) (await store.putFact(fact)) ? result.written++ : result.duplicates.push(`fact ${fact.entity} ${fact.id}`)
	for (const question of bank.questions) (await store.putQuestion(question)) ? result.written++ : result.duplicates.push(`question ${question.about} ${question.id}`)
	return result
}

/**
 * The admin page's port (admin.ts). Its list scans the whole bank on each request: run by hand, by one
 * person, on a small table. An edit is one transaction: the new content's `hash#` owner (free, or already
 * this id), the question (still there) and, when the content changed, the old owner deleted (when it is
 * this id's or missing). So the fingerprints stay as export/import and the duplicate guard expect.
 */
export function adminStore(table: string, client = defaultClient()): AdminStore {
	const bank = dynamoStore(table, client)
	return {
		async scan() {
			const questions: Question[] = []
			const names: Record<string, string> = {}
			let start: Record<string, unknown> | undefined
			do {
				const page = await client.send(
					new ScanCommand({
						TableName: table,
						FilterExpression: 'begins_with(pk, :entity) AND (sk = :meta OR begins_with(sk, :q))',
						ExpressionAttributeValues: { ':entity': 'entity#', ':meta': 'meta', ':q': 'q#' },
						ExclusiveStartKey: start,
					}),
				)
				for (const item of page.Items ?? []) {
					const { pk: _pk, sk, v: _v, ...rest } = item
					if (sk === 'meta') names[String(rest.id)] = String(rest.name)
					else questions.push(hashedQuestion(readQuestion(rest as Question)))
				}
				start = page.LastEvaluatedKey
			} while (start)
			return { questions, names }
		},
		async question(about, id) {
			const item = (await client.send(new GetCommand({ TableName: table, Key: { pk: `entity#${about}`, sk: `q#${id}` } }))).Item
			if (!item) return null
			const { pk: _pk, sk: _sk, v: _v, ...rest } = item
			return hashedQuestion(readQuestion(rest as Question))
		},
		entity: bank.entity,
		facts: bank.facts,
		async replaceQuestion(before, after) {
			const pk = `entity#${before.about}`
			const oldHash = before.hash ?? questionHash(before)
			const newHash = questionHash(after)
			const owner = { ConditionExpression: 'attribute_not_exists(pk) OR id = :id', ExpressionAttributeValues: { ':id': after.id } }
			try {
				await client.send(
					new TransactWriteCommand({
						TransactItems: [
							{ Put: { TableName: table, Item: { pk: `hash#${newHash}`, sk: 'question', id: after.id, of: pk, v: SCHEMA }, ...owner } },
							{ Put: { TableName: table, Item: { ...after, hash: newHash, pk, sk: `q#${after.id}`, v: SCHEMA }, ConditionExpression: 'attribute_exists(pk)' } },
							...(oldHash === newHash ? [] : [{ Delete: { TableName: table, Key: { pk: `hash#${oldHash}`, sk: 'question' }, ...owner } }]),
						],
					}),
				)
				return 'ok'
			} catch (error) {
				if (!(error instanceof TransactionCanceledException)) throw error
				const [hashRow, questionRow] = error.CancellationReasons ?? []
				if (hashRow?.Code === 'ConditionalCheckFailed') return 'duplicate'
				if (questionRow?.Code === 'ConditionalCheckFailed') return 'gone'
				throw error
			}
		},
		async setStatus(about, id, status, now) {
			try {
				await client.send(
					new UpdateCommand({
						TableName: table,
						Key: { pk: `entity#${about}`, sk: `q#${id}` },
						UpdateExpression: 'SET #status = :status, updatedAt = :now',
						ConditionExpression: 'attribute_exists(pk)',
						ExpressionAttributeNames: { '#status': 'status' },
						ExpressionAttributeValues: { ':status': status, ':now': now },
					}),
				)
				return true
			} catch (error) {
				if (error instanceof ConditionalCheckFailedException) return false
				throw error
			}
		},
		async feedback() {
			// The votes on turns built from TMDB (no bank question): pk `feedback`, sk `<kind>#<film id>`
			const rows: FeedbackRow[] = []
			let start: Record<string, unknown> | undefined
			do {
				const page = await client.send(new QueryCommand({ TableName: table, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'feedback' }, ExclusiveStartKey: start }))
				rows.push(...(page.Items ?? []).map(readFeedbackRow))
				start = page.LastEvaluatedKey
			} while (start)
			return rows
		},
		async failedLogins(window) {
			const item = (await client.send(new GetCommand({ TableName: table, Key: { pk: 'admin', sk: `login#${window}` } }))).Item
			return Number(item?.failed ?? 0)
		},
		async addFailedLogin(window, expiresAt) {
			await client.send(
				new UpdateCommand({
					TableName: table,
					Key: { pk: 'admin', sk: `login#${window}` },
					UpdateExpression: 'ADD failed :one SET expiresAt = if_not_exists(expiresAt, :ttl)',
					ExpressionAttributeValues: { ':one': 1, ':ttl': expiresAt },
				}),
			)
		},
	}
}

/**
 * Writes one approved review change (`npm run quiz:review-apply`, review.ts) as an update of only the
 * changed fields, refused when the question changed since it was exported: 'changed' then (or when it is
 * gone). A new body moves its fingerprint's `hash#` owner in the same transaction, as an admin edit does,
 * so 'duplicate' when another id owns the new content. Not part of BankStore, like scanBank.
 */
export async function applyReview(
	table: string,
	before: Question,
	fields: ReviewFields,
	expected: Pick<ApplyRow, 'hash' | 'updatedAt'>,
	client = defaultClient(),
): Promise<'ok' | 'changed' | 'duplicate'> {
	const pk = `entity#${before.about}`
	const update = { TableName: table, Key: { pk, sk: `q#${before.id}` }, ...guardedUpdate(fields, expected) }
	const oldHash = before.hash ?? questionHash(before)
	const newHash = fields.hash ?? oldHash
	if (newHash === oldHash) {
		try {
			await client.send(new UpdateCommand(update))
			return 'ok'
		} catch (error) {
			if (error instanceof ConditionalCheckFailedException) return 'changed'
			throw error
		}
	}
	const owner = { ConditionExpression: 'attribute_not_exists(pk) OR id = :id', ExpressionAttributeValues: { ':id': before.id } }
	try {
		await client.send(
			new TransactWriteCommand({
				TransactItems: [
					{ Update: update },
					{ Put: { TableName: table, Item: { pk: `hash#${newHash}`, sk: 'question', id: before.id, of: pk, v: SCHEMA }, ...owner } },
					{ Delete: { TableName: table, Key: { pk: `hash#${oldHash}`, sk: 'question' }, ...owner } },
				],
			}),
		)
		return 'ok'
	} catch (error) {
		if (!(error instanceof TransactionCanceledException)) throw error
		const [questionRow, hashRow] = error.CancellationReasons ?? []
		if (questionRow?.Code === 'ConditionalCheckFailed') return 'changed'
		if (hashRow?.Code === 'ConditionalCheckFailed') return 'duplicate'
		throw error
	}
}
