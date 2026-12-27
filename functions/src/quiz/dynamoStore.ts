// The bank in the app's one DynamoDB table (ADR 0006). Items live under their entity, so one query
// brings an entity's meta, run, facts and questions together. Keys:
//   entity#<id> / meta | run | fact#<id> | q#<id>     source#<hash> / meta     bank / settings | day#<date>

import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { type Question, QuestionStatus, readQuestion } from './model.js'
import { type BankSettings, type BankStore, DEFAULT_SETTINGS, type EntityItem, type FactItem, type RunItem, RunStatus, type SourceItem } from './store.js'
import { voteUpdate } from './votes.js'

/** Every item says which shape it has, so a later shape can still read it (ADR 0008) */
const SCHEMA = 1
/** Day counters clean themselves up */
const DAY_TTL_SECONDS = 7 * 24 * 60 * 60

export function dynamoStore(table: string, client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })): BankStore {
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
		facts: async (entity) => (await under<FactItem>(`entity#${entity}`, 'fact#')).map(strip),
		putFact: (fact) => put(`entity#${fact.entity}`, `fact#${fact.id}`, fact),
		questions: async (entity) => (await under<Question>(`entity#${entity}`, 'q#')).map((item) => readQuestion(strip(item))),
		putQuestion: (question) => put(`entity#${question.about}`, `q#${question.id}`, question),
		async addVotes(about, votes) {
			try {
				const result = await client.send(new UpdateCommand(voteUpdate(table, about, votes)))
				return (result.Attributes as Question | undefined) ?? null
			} catch (error) {
				if (error instanceof ConditionalCheckFailedException) return null
				throw error
			}
		},
		hideQuestion: (about, id) =>
			client
				.send(
					new UpdateCommand({
						TableName: table,
						Key: { pk: `entity#${about}`, sk: `q#${id}` },
						UpdateExpression: 'SET #status = :hidden',
						ConditionExpression: 'attribute_exists(pk)',
						ExpressionAttributeNames: { '#status': 'status' },
						ExpressionAttributeValues: { ':hidden': QuestionStatus.Hidden },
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
	}
}
