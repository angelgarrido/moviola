// Writes a stage's question bank to a JSON Lines file, to import it into the other stage: questions are
// generated on prod only. Read-only: it scans the table and writes the file, nothing else.
// Run: npm run quiz:export -- --stage <dev|prod> <file.jsonl> [--what questions|facts|all]

import { writeFileSync } from 'node:fs'
import { Resource } from 'sst'
import { scanBank } from '../functions/src/quiz/dynamoStore'
import { type ExportWhat, exportLines } from '../functions/src/quiz/transfer'

const WHAT: ExportWhat[] = ['questions', 'facts', 'all']
const args = process.argv.slice(2)
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const what = (option('--what') ?? 'all') as ExportWhat
const file = args.find((arg, i) => !arg.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!file || !WHAT.includes(what)) {
	console.error('Usage: npm run quiz:export -- --stage <dev|prod> <file.jsonl> [--what questions|facts|all]')
	process.exit(1)
}

const lines = exportLines(await scanBank(Resource.Data.name), what)
writeFileSync(file, lines.length ? `${lines.join('\n')}\n` : '')
const count = (type: string) => lines.filter((line) => JSON.parse(line).type === type).length
console.log(`${stage}: ${count('entity')} entities, ${count('fact')} facts, ${count('question')} questions → ${file}`)
