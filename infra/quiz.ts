/// <reference path="../.sst/platform/config.d.ts" />

// The question bank's background work (ADR 0007): two queues, each with a dead-letter queue and a
// worker, a nightly job and a weekly seed. Two queues because the workers differ: collecting reads the web and is
// slow; writing is only model calls. Design: docs/design/question-bank.md.

import { table } from './data.js'
import { anthropicKey, tmdbToken } from './secrets.js'

/** The prompt files go next to the code, where the router reads them */
const prompts = [{ from: 'functions/prompts', to: 'prompts' }]

/** Alarms as soon as a message lands in a dead-letter queue. No notification yet: they show in the CloudWatch console. */
function deadLetterAlarm(name: string, queue: sst.aws.Queue, consequence: string) {
	return new aws.cloudwatch.MetricAlarm(name, {
		alarmDescription: `A message reached ${name.replace(/Alarm$/, '')}: ${consequence}. Read the worker's logs, fix the cause, then redrive the message.`,
		namespace: 'AWS/SQS',
		metricName: 'ApproximateNumberOfMessagesVisible',
		dimensions: { QueueName: queue.nodes.queue.name },
		statistic: 'Maximum',
		period: 60,
		evaluationPeriods: 1,
		threshold: 1,
		comparisonOperator: 'GreaterThanOrEqualToThreshold',
		treatMissingData: 'notBreaching',
	})
}

const writeDlq = new sst.aws.Queue('QuizWriteDLQ')
export const writeQueue = new sst.aws.Queue('QuizWriteQueue', {
	dlq: { queue: writeDlq.arn, retry: 3 },
	// At least the worker's timeout, so a message isn't handed out again while it is being worked on
	visibilityTimeout: '12 minutes',
})

const collectDlq = new sst.aws.Queue('QuizCollectDLQ')
export const collectQueue = new sst.aws.Queue('QuizCollectQueue', {
	dlq: { queue: collectDlq.arn, retry: 3 },
	visibilityTimeout: '15 minutes',
})

collectQueue.subscribe(
	{
		handler: 'functions/src/quiz/workers.collect',
		link: [table, writeQueue, anthropicKey, tmdbToken],
		timeout: '14 minutes',
		memory: '512 MB',
		copyFiles: prompts,
	},
	{
		// One film per invocation, and at most two at once: kind to the sites we read and to the model budget
		batch: { size: 1, partialResponses: true },
		transform: { eventSourceMapping: { scalingConfig: { maximumConcurrency: 2 } } },
	},
)

writeQueue.subscribe(
	{
		handler: 'functions/src/quiz/workers.write',
		// TMDB for the saga's films the emoji step names (emoji.ts)
		link: [table, anthropicKey, tmdbToken],
		timeout: '10 minutes',
		memory: '512 MB',
		copyFiles: prompts,
	},
	{
		batch: { size: 1, partialResponses: true },
		transform: { eventSourceMapping: { scalingConfig: { maximumConcurrency: 2 } } },
	},
)

// Films that waited for the day's cap go back in the queue
new sst.aws.CronV2('QuizNightly', {
	schedule: 'cron(0 4 * * ? *)',
	timezone: 'Europe/Madrid',
	function: { handler: 'functions/src/quiz/workers.nightly', link: [table, collectQueue], timeout: '1 minute' },
})

// Films whose kept soundtrack tracks have no fame yet get their album's famous songs and a fame for every
// track; until then a turn plays none of them. After the nightly job; iTunes is paced (about 30 s a film).
new sst.aws.CronV2('QuizNewSoundtracks', {
	schedule: 'cron(30 4 * * ? *)',
	timezone: 'Europe/Madrid',
	function: { handler: 'functions/src/quiz/workers.newSoundtracks', link: [table, anthropicKey, tmdbToken], copyFiles: prompts, timeout: '14 minutes' },
})

// The seed lists again, so new releases and new leads get in; queues only what the bank has never run
new sst.aws.CronV2('QuizWeeklySeed', {
	schedule: 'cron(0 3 ? * MON *)',
	timezone: 'UTC',
	// The Anthropic key and the prompts: it also collects the current year's events while there are none
	function: { handler: 'functions/src/quiz/workers.weeklySeed', link: [table, collectQueue, tmdbToken, anthropicKey], copyFiles: prompts, timeout: '10 minutes' },
})

deadLetterAlarm('QuizCollectDLQAlarm', collectDlq, 'a film was not collected after three tries')
deadLetterAlarm('QuizWriteDLQAlarm', writeDlq, 'new facts were not turned into questions after three tries')
