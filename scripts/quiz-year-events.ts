// Fills a stage's question bank with notable events per year (functions/src/quiz/yearEvents.ts), for the
// hint under the lightning round's «¿En qué año…?». Reads each year's Spanish Wikipedia page, if its
// robots.txt lets the AI agents in, and asks Haiku to pick up to 20 events with their fame: one call per
// year not yet stored, about 127 for 1900–2026. Years already stored are skipped, so a run that stops is
// run again. --refresh also asks again for the years with fewer than 10 events (those stored by the v1
// prompt, which kept 3–5). The kill switch (the bank's `aiEnabled`) stops it.
// Run: npm run quiz:year-events -- --stage <dev|prod> [--from 1900] [--to <this year>] [--refresh] [--dry-run] [--yes]
// Writing to prod needs --yes.

import { join } from 'node:path'
import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { promptLoader } from '../functions/src/quiz/prompts'
import { estimateCostUsd } from '../functions/src/quiz/usage'
import { collectYears, estimateYearEventsCostUsd, FIRST_EVENT_YEAR, storedEvents } from '../functions/src/quiz/yearEvents'

/** The same bot name the workers use, so sites can find us and block us in their robots.txt */
const USER_AGENT = 'RobaplanosQuizBot/1.0 (+https://robaplanos.agp.cat)'
const TIMEOUT_MS = 15_000
const USAGE = 'Usage: npm run quiz:year-events -- --stage <dev|prod> [--from 1900] [--to <this year>] [--refresh] [--dry-run] [--yes]'
/** With --refresh, a year with fewer stored events than this is asked again */
const REFRESH_BELOW = 10

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const dryRun = args.includes('--dry-run')
const refreshBelow = args.includes('--refresh') ? REFRESH_BELOW : 0
const option = (name: string, fallback: number) => {
	const at = args.indexOf(name)
	return at < 0 ? fallback : Number(args[at + 1])
}
const from = option('--from', FIRST_EVENT_YEAR)
const to = option('--to', new Date().getFullYear())
if (!Number.isInteger(from) || !Number.isInteger(to) || from < FIRST_EVENT_YEAR || to < from || to > new Date().getFullYear()) {
	console.error(USAGE)
	process.exit(1)
}
if (stage === 'prod' && !dryRun && !args.includes('--yes')) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or --dry-run to look first).')
	process.exit(1)
}

const store = dynamoStore(Resource.Data.name)
const years = Array.from({ length: to - from + 1 }, (_, i) => from + i)
const missing: number[] = []
for (const year of years) {
	const stored = await store.yearEvents(year)
	if (!stored || storedEvents(stored).length < refreshBelow) missing.push(year)
}
console.log(
	`${stage}${dryRun ? ' (dry run: no page read, no model call, nothing written)' : ''}: years ${from}–${to}, ${missing.length} ${refreshBelow ? `with fewer than ${refreshBelow} events` : 'without events'}`,
)
console.log(`Estimated cost: ${missing.length} Haiku calls, about $${estimateYearEventsCostUsd(missing.length).toFixed(2)}`)
if (dryRun) process.exit(0)
if (!(await store.settings()).aiEnabled) {
	console.error('The kill switch is off (aiEnabled: false): nothing done.')
	process.exit(1)
}

const summary = await collectYears(
	missing,
	{
		store,
		router: {
			providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
			loadPrompt: promptLoader(join(process.cwd(), 'functions', 'prompts')),
			aiEnabled: async () => (await store.settings()).aiEnabled,
		},
		fetchText: async (url) => {
			try {
				const response = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/plain' }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) })
				return { status: response.status, body: await response.text() }
			} catch {
				return null
			}
		},
		now: () => new Date(),
	},
	{ refreshBelow },
)
console.log(`Done: ${summary.done.length}`)
console.log(`Skipped (robots.txt, page, nothing passed the checks, kill switch): ${summary.skipped.join(', ') || 'none'}`)
console.log(`Failed (run again): ${summary.failed.join(', ') || 'none'}`)
console.log(`Spent: about $${estimateCostUsd(summary.usage).toFixed(2)}`)
if (summary.failed.length) process.exitCode = 1
