/// <reference path="../.sst/platform/config.d.ts" />

// The app's one table (ADR 0006): the question bank's entities, facts, questions, sources and runs.
// Items are told apart by their keys (functions/src/quiz/dynamoStore.ts). Rooms are never stored.

export const table = new sst.aws.Dynamo('Data', {
	fields: { pk: 'string', sk: 'string' },
	primaryIndex: { hashKey: 'pk', rangeKey: 'sk' },
	// Day counters expire on their own
	ttl: 'expiresAt',
})
