// Writes the questions to review to a JSON Lines file, one row per question (functions/src/quiz/review.ts),
// for the `bank-review` skill: Claude reads it with the owner and proposes changes. Read-only: it scans the
// table and writes the file, nothing else. No model call.
// Run: npm run quiz:review-export -- --stage <dev|prod> <file.jsonl> [--since <date>] [--type trivia|quote|emoji-plot|soundtrack] [--film <id>] [--english-quotes] [--unreviewed]

import { writeFileSync } from 'node:fs'
import { Resource } from 'sst'
import { scanBank } from '../functions/src/quiz/dynamoStore'
import { QuestionType } from '../functions/src/quiz/model'
import { reviewRows } from '../functions/src/quiz/review'

const USAGE = 'Usage: npm run quiz:review-export -- --stage <dev|prod> <file.jsonl> [--since <date>] [--type trivia|quote|emoji-plot|soundtrack] [--film <id>] [--english-quotes] [--unreviewed]'
const VALUED = ['--since', '--type', '--film']
const args = process.argv.slice(2)
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const file = args.find((arg, i) => !arg.startsWith('--') && !VALUED.includes(args[i - 1]))
const type = option('--type') as QuestionType | undefined
const since = option('--since')
if (!file || (type && !(Object.values(QuestionType) as string[]).includes(type)) || (since && Number.isNaN(Date.parse(since)))) {
	console.error(USAGE)
	process.exit(1)
}

const rows = reviewRows(await scanBank(Resource.Data.name), { since, type, film: option('--film'), englishQuotes: args.includes('--english-quotes'), unreviewed: args.includes('--unreviewed') })
writeFileSync(file, rows.map((row) => `${JSON.stringify(row)}\n`).join(''))
const films = new Set(rows.map((row) => row.about)).size
console.log(`${stage}: ${rows.length} questions about ${films} entities → ${file}`)
