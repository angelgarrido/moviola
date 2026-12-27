// Queues films for the question bank by TMDB id, as a game would. Runs inside `sst shell`, which
// gives it dev's queue: `npm run quiz:enqueue -- 578 603`.
// Each film costs model calls (and counts against the day's cap): queue only what you mean to pay for.

import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs'
import { Resource } from 'sst'

const ids = process.argv.slice(2).filter((arg) => /^\d+$/.test(arg))
if (!ids.length) {
	console.error('Usage: npm run quiz:enqueue -- <tmdb id> [<tmdb id> …]')
	process.exit(1)
}
const sqs = new SQSClient({})
for (const id of ids) {
	await sqs.send(new SendMessageCommand({ QueueUrl: Resource.QuizCollectQueue.url, MessageBody: JSON.stringify({ entity: `film:${id}`, trigger: 'seed' }) }))
	console.log(`queued film:${id}`)
}
