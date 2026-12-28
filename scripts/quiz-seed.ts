// Builds the question bank's starting lists (a seed) from TMDB and saves them as JSON Lines: the 100 best
// rated films, the 5 most voted films of each year from 1900 to the current year, the 100 most voted
// Spanish films and the 100 actors and actresses who lead the most of them. Building only calls TMDB (free).
// The same lists are built every week by the weeklySeed job, which queues only what is new.
// Run: npm run quiz:seed -- [--stage dev|prod] <file.jsonl> [--queue]   (dev by default)
// With --queue, and only then, every entity is queued at seed priority on that stage's collect queue. That
// spends money (model calls), at most the daily cap a day: the owner runs it, nobody else.

import { writeFileSync } from 'node:fs'
import { SendMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs'
import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { buildSeed, daysToCollect, PER_YEAR, seedJobs, seedLines } from '../functions/src/quiz/seed'
import { seedTmdb } from '../functions/src/quiz/seedTmdb'
import { DEFAULT_SETTINGS } from '../functions/src/quiz/store'

const args = process.argv.slice(2)
const file = args.find((arg) => !arg.startsWith('--'))
const queue = args.includes('--queue')
if (!file) {
	console.error('Usage: npm run quiz:seed -- [--stage dev|prod] <file.jsonl> [--queue]')
	process.exit(1)
}

const { best, spanish, byYear, films, people } = await buildSeed(seedTmdb(Resource.SecretTmdbToken.value), new Date())

writeFileSync(file, `${seedLines(films, people).join('\n')}\n`)
const yearFilms = byYear.reduce((sum, [, list]) => sum + list.length, 0)
const thinYears = byYear.filter(([, list]) => list.length < PER_YEAR).map(([list]) => list.slice(5))
let dailyCap = DEFAULT_SETTINGS.dailyCap
try {
	dailyCap = (await dynamoStore(Resource.Data.name).settings()).dailyCap
} catch {
	// The default cap still gives an estimate
}
const entities = films.length + people.length
console.log(`Saved ${file}`)
console.log(
	`Best rated: ${best.length} · Spanish: ${spanish.length} · By year: ${yearFilms} (${thinYears.length} years with fewer than ${PER_YEAR}) · Actors and actresses: ${people.length} (${people.filter((p) => p.female).length} actresses)`,
)
console.log(`Distinct films: ${films.length} · Entities: ${entities} · At ${dailyCap} a day: about ${daysToCollect(entities, dailyCap)} days`)

if (!queue) {
	console.log('Not queued. Queueing spends money on model calls; only with --queue.')
} else {
	const sqs = new SQSClient({})
	const jobs = seedJobs(films, people)
	for (let start = 0; start < jobs.length; start += 10) {
		const batch = jobs.slice(start, start + 10)
		const sent = await sqs.send(new SendMessageBatchCommand({ QueueUrl: Resource.QuizCollectQueue.url, Entries: batch.map((job, i) => ({ Id: String(i), MessageBody: JSON.stringify(job) })) }))
		for (const failed of sent.Failed ?? []) console.error(`not queued: ${batch[Number(failed.Id)].entity} (${failed.Message})`)
	}
	console.log(`Queued ${jobs.length} entities (seed)`)
}
