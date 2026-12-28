// Queues films for the question bank by TMDB id, as a game would. Runs inside `sst shell` for the stage
// given with `--stage` (dev by default; scripts/quiz-shell.mjs), which gives it that stage's queue:
// `npm run quiz:enqueue -- 578 603`. With `--again`, films marked exhausted are searched anyway, as the admin's «Buscar ahora» does.
// Each film costs model calls (and counts against the day's cap): queue only what you mean to pay for.

import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { Resource } from 'sst'

const ids = process.argv.slice(2).filter((arg) => /^\d+$/.test(arg))
const trigger = process.argv.includes('--again') ? 'admin' : 'seed'
if (!ids.length) {
	console.error('Usage: npm run quiz:enqueue -- [--stage dev|prod] [--again] <tmdb id> [<tmdb id> …]')
	process.exit(1)
}
const sqs = new SQSClient({})
for (const id of ids) {
	await sqs.send(new SendMessageCommand({ QueueUrl: Resource.QuizCollectQueue.url, MessageBody: JSON.stringify({ entity: `film:${id}`, trigger }) }))
	console.log(`queued film:${id} (${trigger})`)
}
