// Applies the review changes the owner approved (`bank-review` skill): one JSON line per question, an edit
// (new body and/or difficulty), a hide or an `ok` (fine as it is: only marked reviewed), each with its reason and the `hash` and `updatedAt` of its export
// row (functions/src/quiz/review.ts). Dry run by default: it prints each change as a before/after diff and
// writes nothing. With --yes it writes, each change only if the question is unchanged since the export.
// No model call. A line that can't apply is listed at the end and the run still exits 0.
// Run: npm run quiz:review-apply -- --stage <dev|prod> <file.jsonl> [--yes]

import { readFileSync } from 'node:fs'
import { Resource } from 'sst'
import { adminStore, applyReview } from '../functions/src/quiz/dynamoStore'
import { keyOf, parseApplyLine, reviewChange, reviewDiff, unchangedSince } from '../functions/src/quiz/review'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const write = args.includes('--yes')
const file = args.find((arg) => !arg.startsWith('--'))
if (!file) {
	console.error('Usage: npm run quiz:review-apply -- --stage <dev|prod> <file.jsonl> [--yes]')
	process.exit(1)
}

const table = Resource.Data.name
const store = adminStore(table)
const now = new Date().toISOString()
const lines = readFileSync(file, 'utf8').split('\n')
const failures: string[] = []
let applied = 0

console.log(`${stage}${write ? '' : ' (dry run: nothing written; --yes to write)'}`)
for (const [i, text] of lines.entries()) {
	if (!text.trim()) continue
	const at = `line ${i + 1}`
	const parsed = parseApplyLine(text)
	if ('problems' in parsed) {
		failures.push(`${at}: ${parsed.problems.join('; ')}`)
		continue
	}
	const { row } = parsed
	const { about, id } = keyOf(row)
	const name = `${at} ${row.pk} ${row.sk}`
	const before = await store.question(about, id)
	if (!before) {
		failures.push(`${name}: no such question`)
		continue
	}
	if (!unchangedSince(before, row)) {
		failures.push(`${name}: changed since the export (export it again and review it again)`)
		continue
	}
	const change = reviewChange(before, row, await store.entity(about), now)
	if ('problem' in change) {
		failures.push(`${name}: ${change.problem}`)
		continue
	}
	console.log(`\n${name} · ${row.action}${row.reason ? ` · ${row.reason}` : ''}`)
	for (const diff of reviewDiff(before, change.after)) console.log(`  ${diff}`)
	if (row.action === 'ok') console.log('  marked reviewed, nothing else changes')
	if (!write) continue
	const outcome = await applyReview(table, before, change.fields, row)
	if (outcome === 'ok') applied++
	else failures.push(`${name}: ${outcome === 'duplicate' ? 'another question already has that content' : 'changed since the export (export it again and review it again)'}`)
}

console.log(`\n${write ? `${applied} applied` : 'dry run'} · ${failures.length} failed`)
for (const failure of failures) console.log(`  ${failure}`)
