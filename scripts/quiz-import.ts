// Reads a file from `npm run quiz:export` into a stage's question bank. Each line is checked as the
// pipeline checks its own output; an id already there is skipped, or replaced only by a newer copy.
// Never calls a model and never queues anything. Play counts start at 0 unless --keep-counts.
// Run: npm run quiz:import -- --stage <dev|prod> <file.jsonl> [--dry-run] [--keep-counts] [--yes]
// Writing to prod needs --yes.

import { readFileSync } from 'node:fs'
import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { importLines } from '../functions/src/quiz/transfer'

const args = process.argv.slice(2)
const stage = args.includes('--stage') ? args[args.indexOf('--stage') + 1] : undefined
const file = args.find((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--stage')
const dryRun = args.includes('--dry-run')
if (!file || !stage) {
	console.error('Usage: npm run quiz:import -- --stage <dev|prod> <file.jsonl> [--dry-run] [--keep-counts] [--yes]')
	process.exit(1)
}
if (stage === 'prod' && !dryRun && !args.includes('--yes')) {
	console.error('Importing into prod writes to the bank players use: add --yes to go ahead (or --dry-run to look first).')
	process.exit(1)
}

const summary = await importLines(readFileSync(file, 'utf8'), dynamoStore(Resource.Data.name), { keepCounts: args.includes('--keep-counts'), dryRun })
const row = (tally: Record<string, number>) => `${tally.entity} entities, ${tally.fact} facts, ${tally.question} questions`
console.log(`${stage}${dryRun ? ' (dry run, nothing written)' : ''}`)
console.log(`Added: ${row(summary.added)}`)
console.log(`Updated: ${row(summary.updated)}`)
console.log(`Skipped: ${row(summary.skipped)}`)
console.log(`Invalid: ${summary.invalid.length}`)
for (const { line, problems } of summary.invalid) console.log(`  line ${line}: ${problems.join('; ')}`)
if (summary.invalid.length) process.exitCode = 1
