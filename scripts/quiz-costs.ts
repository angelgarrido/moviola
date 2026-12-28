// What the question bank has cost, from the day rows every collect and write run adds to (store.recordSpend):
// per day the entities processed, the dollars, dollars per entity and the questions stored; then the
// averages, and this month's spend against the budget and whether the bank is paused. Read-only.
// Run: npm run quiz:costs -- --stage <dev|prod> [--days 7]

import { Resource } from 'sst'
import { costReport } from '../functions/src/quiz/costs'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { dayOf, monthSpendUsd } from '../functions/src/quiz/spend'

const args = process.argv.slice(2)
const at = args.indexOf('--days')
const days = at < 0 ? 7 : Number(args[at + 1])
if (!Number.isInteger(days) || days < 1) {
	console.error('Usage: npm run quiz:costs -- --stage <dev|prod> [--days 7]')
	process.exit(1)
}

const store = dynamoStore(Resource.Data.name)
const now = new Date()
const from = dayOf(new Date(now.getTime() - (days - 1) * 86_400_000))
const rows = await store.days(from, dayOf(now))
for (const line of costReport(rows, await store.settings(), await monthSpendUsd(store, now), now)) console.log(line)
