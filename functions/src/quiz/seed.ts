// The starting lists for the question bank (a seed): which films and people to collect first. Built from
// TMDB for identity only (ids, titles, years, who leads a film), by scripts/quiz-seed.ts and every week by
// the weeklySeed job. TMDB comes in through a port, so both share this code and the tests use a fake.
// The file follows La Gira's import format (one JSON object per line).

import type { CollectJob } from './collect.js'
import type { BankStore } from './store.js'

export enum SeedList {
	TopRated = 'top-rated',
	Spanish = 'spanish',
	Actors = 'actors',
}
/** A film chosen as one of its year's best: `year:<year>` */
export const yearList = (year: number) => `year:${year}`

export interface SeedFilm {
	tmdbId: number
	name: string
	originalName?: string
	year?: number
	/** TMDB's vote count: how well known it is, used to choose and never written to the file */
	votes: number
	/** The lists it came from */
	lists: string[]
}

export interface SeedLead {
	tmdbId: number
	name: string
	female: boolean
}

export interface SeedPerson extends SeedLead {
	/** TMDB ids of the seed films they lead */
	films: number[]
	lists: string[]
}

/** Leads per film counted when choosing the actors and actresses */
const LEADS = 3

interface TmdbListItem {
	id?: number
	title?: string
	original_title?: string
	release_date?: string
	vote_count?: number
}

/** The films on one page of `/discover/movie` or `/movie/top_rated` */
export function filmsFromDiscover(json: unknown): SeedFilm[] {
	const results = (json as { results?: TmdbListItem[] })?.results
	if (!Array.isArray(results)) return []
	return results
		.filter((item) => typeof item.id === 'number' && typeof item.title === 'string')
		.map((item) => {
			const year = Number(item.release_date?.slice(0, 4))
			return {
				tmdbId: item.id as number,
				name: item.title as string,
				...(item.original_title && item.original_title !== item.title ? { originalName: item.original_title } : {}),
				...(year ? { year } : {}),
				votes: item.vote_count ?? 0,
				lists: [],
			}
		})
}

/** The `count` most voted films released in `year`; fewer when TMDB has fewer (the early years) */
export function pickForYear(films: SeedFilm[], year: number, count: number): SeedFilm[] {
	return films
		.filter((film) => film.year === year)
		.sort((a, b) => b.votes - a.votes)
		.slice(0, count)
}

/** One entry per film, in the order first seen, carrying every list it is on */
export function mergeFilms(lists: [string, SeedFilm[]][]): SeedFilm[] {
	const byId = new Map<number, SeedFilm>()
	for (const [list, films] of lists) {
		for (const film of films) {
			const held = byId.get(film.tmdbId)
			if (!held) byId.set(film.tmdbId, { ...film, lists: [list] })
			else if (!held.lists.includes(list)) held.lists.push(list)
		}
	}
	return [...byId.values()]
}

/** A film's leads by billing, from `/movie/{id}/credits` (TMDB's gender 1 is female) */
export function leadsFromCredits(json: unknown): SeedLead[] {
	const cast = (json as { cast?: { id: number; name: string; order: number; gender?: number }[] })?.cast ?? []
	return [...cast]
		.sort((a, b) => a.order - b.order)
		.slice(0, LEADS)
		.map((person) => ({ tmdbId: person.id, name: person.name, female: person.gender === 1 }))
}

/**
 * The people who lead the most seed films: those are the ones the bank's films will ask about. Half
 * actresses and half actors, as far as there are enough of each, so the list is not all men.
 * Ties go to whoever appeared first, so the same lists always give the same people.
 */
export function pickActors(films: { filmId: number; leads: SeedLead[] }[], count: number): SeedPerson[] {
	const people = new Map<number, SeedPerson>()
	for (const { filmId, leads } of films) {
		for (const lead of leads) {
			const held = people.get(lead.tmdbId)
			if (held) {
				if (!held.films.includes(filmId)) held.films.push(filmId)
			} else people.set(lead.tmdbId, { ...lead, films: [filmId], lists: [SeedList.Actors] })
		}
	}
	const ranked = [...people.values()].map((person, seen) => ({ person, seen })).sort((a, b) => b.person.films.length - a.person.films.length || a.seen - b.seen)
	const women = ranked.filter((entry) => entry.person.female)
	const men = ranked.filter((entry) => !entry.person.female)
	const half = Math.ceil(count / 2)
	const takeWomen = Math.min(women.length, Math.max(half, count - men.length))
	const chosen = [...women.slice(0, takeWomen), ...men.slice(0, count - takeWomen)]
	return chosen.sort((a, b) => b.person.films.length - a.person.films.length || a.seen - b.seen).map((entry) => entry.person)
}

/** The seed file's lines: films, then people; each `ref` is the bank's entity id */
export function seedLines(films: SeedFilm[], people: SeedPerson[]): string[] {
	return [
		...films.map((film) =>
			JSON.stringify({
				v: 1,
				type: 'film',
				ref: `film:${film.tmdbId}`,
				tmdbId: film.tmdbId,
				name: film.name,
				...(film.originalName ? { originalName: film.originalName } : {}),
				...(film.year ? { year: film.year } : {}),
				lists: film.lists,
			}),
		),
		...people.map((person) =>
			JSON.stringify({ v: 1, type: 'person', ref: `person:${person.tmdbId}`, tmdbId: person.tmdbId, name: person.name, films: person.films.map((id) => `film:${id}`), lists: person.lists }),
		),
	]
}

/** The collect jobs for a seed, films first: the daily cap takes them in this order */
export function seedJobs(films: SeedFilm[], people: SeedPerson[]): CollectJob[] {
	return [...films.map((film) => `film:${film.tmdbId}`), ...people.map((person) => `person:${person.tmdbId}`)].map((entity) => ({ entity, trigger: 'seed' }))
}

/** Days the pipeline needs for a seed at the daily cap */
export function daysToCollect(entities: number, dailyCap: number): number {
	return Math.ceil(entities / dailyCap)
}

export const FIRST_YEAR = 1900
/** Films per year; fewer is a thin year (the early ones), which the script reports */
export const PER_YEAR = 5
const BEST = 100
/** Enough votes that a film's rating means something, and that a party has heard of it */
const BEST_MIN_VOTES = 5000
const SPANISH = 100
const ACTORS = 100
const PAGE = 20
const PARALLEL = 8

/** A TMDB GET answering with the parsed JSON; the script and the weekly Lambda each bring their own */
export type SeedTmdb = (path: string, params?: Record<string, string | number>) => Promise<unknown>

/** From 1900 to the year it runs in (UTC), so each new year's releases get their own list */
export function seedYears(now: Date): number[] {
	const last = now.getUTCFullYear()
	return Array.from({ length: last - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i)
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

async function pages(tmdb: SeedTmdb, path: string, params: Record<string, string | number>, count: number): Promise<SeedFilm[]> {
	const films: SeedFilm[] = []
	for (let page = 1; films.length < count; page++) {
		const found = filmsFromDiscover(await tmdb(path, { ...params, page }))
		films.push(...found)
		if (found.length < PAGE) break
	}
	return films.slice(0, count)
}

export interface Seed {
	best: SeedFilm[]
	spanish: SeedFilm[]
	byYear: [string, SeedFilm[]][]
	films: SeedFilm[]
	people: SeedPerson[]
}

/** The seed lists as TMDB has them today: the best rated, the Spanish ones, each year's most voted and their leads */
export async function buildSeed(tmdb: SeedTmdb, now: Date): Promise<Seed> {
	const best = await pages(tmdb, '/discover/movie', { sort_by: 'vote_average.desc', 'vote_count.gte': BEST_MIN_VOTES }, BEST)
	const spanish = await pages(tmdb, '/discover/movie', { sort_by: 'vote_count.desc', with_origin_country: 'ES' }, SPANISH)
	const byYear = await inParallel(seedYears(now), async (year) => {
		const found = filmsFromDiscover(await tmdb('/discover/movie', { sort_by: 'vote_count.desc', primary_release_year: year }))
		return [yearList(year), pickForYear(found, year, PER_YEAR)] as [string, SeedFilm[]]
	})
	const films = mergeFilms([[SeedList.TopRated, best], [SeedList.Spanish, spanish], ...byYear])
	const credits = await inParallel(films, async (film) => ({ filmId: film.tmdbId, leads: leadsFromCredits(await tmdb(`/movie/${film.tmdbId}/credits`)) }))
	return { best, spanish, byYear, films, people: pickActors(credits, ACTORS) }
}

export interface WeeklySeedDeps {
	store: Pick<BankStore, 'settings' | 'run' | 'yearEvents'>
	tmdb: SeedTmdb
	queueCollect: (job: CollectJob) => Promise<void>
	/** Collects one year's events (yearEvents.ts collectYears): one Haiku call */
	collectYearEvents: (year: number) => Promise<void>
	now: () => Date
}

export type WeeklySeedSummary = { outcome: 'disabled' } | { outcome: 'queued'; listed: number; known: number; queued: number; left: number; yearEvents: number | null }

/**
 * Builds the seed lists again and queues what the bank has never run: new releases, and people who
 * now lead enough seed films. "Known" means the entity has a run record, which the collect worker
 * writes for every job it takes (a waiting one too). An entity stored only as another's related
 * entity has none, so it is queued. At most the daily cap per run: the rest gets in on a later week.
 *
 * It also collects the current year's events while it has none (`yearEvents`: the year asked for, or
 * null), so the hint reaches this year's films without anyone running the script. Once a week at most,
 * since the job runs weekly, and only for this one year: the rest stays with the script.
 */
export async function weeklySeed({ store, tmdb, queueCollect, collectYearEvents, now }: WeeklySeedDeps): Promise<WeeklySeedSummary> {
	const settings = await store.settings()
	// Before any TMDB call: off means the job does nothing at all
	if (!settings.aiEnabled) return { outcome: 'disabled' }
	const { films, people } = await buildSeed(tmdb, now())
	const jobs = seedJobs(films, people)
	const fresh: CollectJob[] = []
	for (const job of jobs) if (!(await store.run(job.entity))) fresh.push(job)
	const toQueue = fresh.slice(0, settings.dailyCap)
	for (const job of toQueue) await queueCollect(job)
	const year = now().getUTCFullYear()
	const yearEvents = (await store.yearEvents(year)) ? null : year
	if (yearEvents) await collectYearEvents(yearEvents)
	return { outcome: 'queued', listed: jobs.length, known: jobs.length - fresh.length, queued: toQueue.length, left: fresh.length - toQueue.length, yearEvents }
}
