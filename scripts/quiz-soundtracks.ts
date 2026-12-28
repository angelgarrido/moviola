// Fills a stage's question bank with soundtrack tracks ahead of play: up to 3 per film (the main theme and
// one or two other pieces), looked up on iTunes. Free (no model, no key) and paced to iTunes' limit of
// about 20 calls a minute, retrying when it answers 403 or 429. Films that already have a track are
// skipped, so a run that stops is simply run again.
// Run: npm run quiz:soundtracks -- --stage <dev|prod> <seed.jsonl | film ids…> [--dry-run] [--yes]
// The films come from a seed file (`npm run quiz:seed`) or, as TMDB ids, from the bank's entities.
// Writing to prod needs --yes.

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { Resource } from 'sst'
import type { BankFilm } from '../functions/src/audio/bank'
import { itunesWith } from '../functions/src/audio/itunes'
import { paced } from '../functions/src/audio/pace'
import { prefetchSoundtracks } from '../functions/src/audio/prefetch'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'

const USAGE = 'Usage: npm run quiz:soundtracks -- --stage <dev|prod> <seed.jsonl | film ids…> [--dry-run] [--yes]'
const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const dryRun = args.includes('--dry-run')
const targets = args.filter((arg) => !arg.startsWith('--'))
if (!targets.length) {
	console.error(USAGE)
	process.exit(1)
}
if (stage === 'prod' && !dryRun && !args.includes('--yes')) {
	console.error('Writing to prod changes the bank players use: add --yes to go ahead (or --dry-run to look first).')
	process.exit(1)
}

const store = dynamoStore(Resource.Data.name)

/** The films of a seed file: its `film` lines */
function seedFilms(file: string): BankFilm[] {
	return readFileSync(file, 'utf8')
		.split('\n')
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line))
		.filter((item) => item.type === 'film' && Number.isInteger(item.tmdbId) && item.name)
		.map((item) => ({ id: item.tmdbId, title: item.name, original: item.originalName, year: item.year ?? 0 }))
}

/** Films by TMDB id, named as the bank's entities name them; an id the bank doesn't know is reported */
async function bankFilms(ids: string[]): Promise<BankFilm[]> {
	const films: BankFilm[] = []
	for (const id of ids) {
		const entity = /^\d+$/.test(id) ? await store.entity(`film:${id}`) : null
		if (entity) films.push({ id: Number(id), title: entity.name, original: entity.originalName, year: entity.year ?? 0 })
		else console.log(`film:${id}: not in the bank, skipped`)
	}
	return films
}

const films = targets.length === 1 && targets[0].endsWith('.jsonl') ? seedFilms(targets[0]) : await bankFilms(targets)
const audio = itunesWith(paced((url) => fetch(url, { signal: AbortSignal.timeout(10_000) }), { now: Date.now, sleep: (ms) => sleep(ms) }))
console.log(`${stage}${dryRun ? ' (dry run, nothing written)' : ''}: ${films.length} films`)
const summary = await prefetchSoundtracks(films, { store, audio, newId: randomUUID, now: () => new Date(), log: console.log }, { dryRun })
console.log(`Found: ${summary.found.length} films, ${summary.found.reduce((sum, { tracks }) => sum + tracks, 0)} tracks`)
console.log(`Already had tracks: ${summary.already.length}`)
console.log(`None on iTunes: ${summary.none.length}`)
console.log(`Failed: ${summary.failed.length}${summary.failed.length ? ' (run again to retry them)' : ''}`)
if (summary.failed.length) process.exitCode = 1
