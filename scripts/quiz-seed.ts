// Builds the question bank's starting lists (a seed) from TMDB and saves them as JSON Lines: the 100 best
// rated films, the 5 most voted films of each year from 1900 to 2025, the 100 most voted Spanish films and
// the 100 actors and actresses who lead the most of them. Building only calls TMDB (free).
// Run: npm run quiz:seed -- [--stage dev|prod] <file.jsonl> [--queue]   (dev by default)
// With --queue, and only then, every entity is queued at seed priority on that stage's collect queue. That
// spends money (model calls), at most the daily cap a day: the owner runs it, nobody else.

import { writeFileSync } from 'node:fs'
import { SendMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs'
import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { daysToCollect, filmsFromDiscover, leadsFromCredits, mergeFilms, pickActors, pickForYear, type SeedFilm, SeedList, seedJobs, seedLines, yearList } from '../functions/src/quiz/seed'
import { DEFAULT_SETTINGS } from '../functions/src/quiz/store'

const FIRST_YEAR = 1900
const LAST_YEAR = 2025
const PER_YEAR = 5
const BEST = 100
/** Enough votes that a film's rating means something, and that a party has heard of it */
const BEST_MIN_VOTES = 5000
const SPANISH = 100
const ACTORS = 100
const PAGE = 20
const PARALLEL = 8

const args = process.argv.slice(2)
const file = args.find((arg) => !arg.startsWith('--'))
const queue = args.includes('--queue')
if (!file) {
	console.error('Usage: npm run quiz:seed -- [--stage dev|prod] <file.jsonl> [--queue]')
	process.exit(1)
}

async function tmdb(path: string, params: Record<string, string | number> = {}): Promise<unknown> {
	const url = new URL(`https://api.themoviedb.org/3${path}`)
	for (const [key, value] of Object.entries({ language: 'es-ES', ...params })) url.searchParams.set(key, String(value))
	for (let attempt = 0; ; attempt++) {
		const response = await fetch(url, { headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' } })
		if (response.ok) return response.json()
		// Rate limited: wait and try again; anything else is a real failure
		if (response.status !== 429 || attempt >= 5) throw new Error(`TMDB ${path}: ${response.status}`)
		await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)))
	}
}

async function pages(path: string, params: Record<string, string | number>, count: number): Promise<SeedFilm[]> {
	const films: SeedFilm[] = []
	for (let page = 1; films.length < count; page++) {
		const found = filmsFromDiscover(await tmdb(path, { ...params, page }))
		films.push(...found)
		if (found.length < PAGE) break
	}
	return films.slice(0, count)
}

/** Runs `work` over `items`, a few at a time, keeping their order */
async function inParallel<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
	const results: R[] = new Array(items.length)
	let next = 0
	await Promise.all(
		Array.from({ length: PARALLEL }, async () => {
			while (next < items.length) {
				const at = next++
				results[at] = await work(items[at])
			}
		}),
	)
	return results
}

const best = await pages('/discover/movie', { sort_by: 'vote_average.desc', 'vote_count.gte': BEST_MIN_VOTES }, BEST)
const spanish = await pages('/discover/movie', { sort_by: 'vote_count.desc', with_origin_country: 'ES' }, SPANISH)
const years = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i)
const byYear = await inParallel(years, async (year) => {
	const found = filmsFromDiscover(await tmdb('/discover/movie', { sort_by: 'vote_count.desc', primary_release_year: year }))
	return [yearList(year), pickForYear(found, year, PER_YEAR)] as [string, SeedFilm[]]
})
const films = mergeFilms([[SeedList.TopRated, best], [SeedList.Spanish, spanish], ...byYear])
const credits = await inParallel(films, async (film) => ({ filmId: film.tmdbId, leads: leadsFromCredits(await tmdb(`/movie/${film.tmdbId}/credits`)) }))
const people = pickActors(credits, ACTORS)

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
