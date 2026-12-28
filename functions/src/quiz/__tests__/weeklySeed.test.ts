import { describe, expect, it } from 'vitest'
import type { CollectJob } from '../collect'
import { buildSeed, FIRST_YEAR, type SeedTmdb, seedYears, weeklySeed } from '../seed'
import { RunStatus } from '../store'
import { memoryStore } from './fakes'

interface FakeFilm {
	id: number
	year: number
	votes: number
	spanish?: boolean
	topRated?: boolean
}

/**
 * A fake TMDB: each list answers with the matching films of `catalogue`, and every film is led by one
 * actress (person 1000 + film id). Records the calls so a test can see which years were asked for.
 */
function fakeTmdb(catalogue: FakeFilm[]) {
	const calls: { path: string; params: Record<string, string | number> }[] = []
	const tmdb: SeedTmdb = async (path, params = {}) => {
		calls.push({ path, params })
		const credits = path.match(/^\/movie\/(\d+)\/credits$/)
		if (credits) return { cast: [{ id: 1000 + Number(credits[1]), name: `Persona ${credits[1]}`, order: 0, gender: 1 }] }
		if (Number(params.page ?? 1) > 1) return { results: [] }
		const matches = (film: FakeFilm) => {
			if (params.primary_release_year !== undefined) return film.year === params.primary_release_year
			if (params.with_origin_country === 'ES') return film.spanish === true
			return film.topRated === true
		}
		return { results: catalogue.filter(matches).map((film) => ({ id: film.id, title: `Película ${film.id}`, release_date: `${film.year}-01-01`, vote_count: film.votes })) }
	}
	return { tmdb, calls }
}

const NOW = new Date('2026-12-28T03:00:00Z')

describe('the years a seed covers', () => {
	it.each([
		['2026-12-28T03:00:00Z', 2026],
		['2027-01-01T00:30:00Z', 2027],
		['2026-12-31T23:59:59Z', 2026],
	])('on %s it runs from 1900 to %i', (at, last) => {
		const years = seedYears(new Date(at))
		expect(years[0]).toBe(FIRST_YEAR)
		expect(years.at(-1)).toBe(last)
		expect(years).toHaveLength(last - FIRST_YEAR + 1)
	})
})

describe('building the seed lists through a TMDB port', () => {
	it('asks for every year up to the current one, so new releases get in', async () => {
		const { tmdb, calls } = fakeTmdb([{ id: 1, year: 2026, votes: 50 }])
		const seed = await buildSeed(tmdb, NOW)
		const asked = calls.filter((call) => call.params.primary_release_year !== undefined).map((call) => call.params.primary_release_year)
		expect(asked).toContain(2026)
		expect(asked).not.toContain(2027)
		expect(seed.films.map((film) => [film.tmdbId, film.lists])).toEqual([[1, ['year:2026']]])
		expect(seed.people.map((person) => [person.tmdbId, person.films])).toEqual([[1001, [1]]])
	})

	it('merges a film on several lists into one entry', async () => {
		const { tmdb } = fakeTmdb([{ id: 7, year: 1999, votes: 9000, spanish: true, topRated: true }])
		const seed = await buildSeed(tmdb, NOW)
		expect(seed.films).toHaveLength(1)
		expect(seed.films[0].lists).toEqual(['top-rated', 'spanish', 'year:1999'])
	})
})

describe('the weekly seed job', () => {
	const catalogue = [
		{ id: 1, year: 2024, votes: 900 },
		{ id: 2, year: 2025, votes: 800 },
		{ id: 3, year: 2026, votes: 700 },
	]

	function run(settings: { aiEnabled?: boolean; dailyCap?: number } = {}, known: string[] = []) {
		const store = memoryStore(settings)
		for (const entity of known) store.data.runs.set(entity, { entity, status: RunStatus.Done, misses: 0, pagesRead: 0, factsFound: 0 })
		const queued: CollectJob[] = []
		const yearRuns: number[] = []
		const { tmdb, calls } = fakeTmdb(catalogue)
		const result = weeklySeed({ store, tmdb, queueCollect: async (job) => void queued.push(job), collectYearEvents: async (year) => void yearRuns.push(year), now: () => NOW })
		return { result, queued, calls, yearRuns, store }
	}

	it('queues only the films and people the bank has never run, films first, with the seed trigger', async () => {
		const { result, queued } = run({}, ['film:1', 'person:1002'])
		expect(await result).toEqual({ outcome: 'queued', listed: 6, known: 2, queued: 4, left: 0, yearEvents: 2026 })
		expect(queued).toEqual([
			{ entity: 'film:2', trigger: 'seed' },
			{ entity: 'film:3', trigger: 'seed' },
			{ entity: 'person:1001', trigger: 'seed' },
			{ entity: 'person:1003', trigger: 'seed' },
		])
	})

	it('queues nothing when everything is already in the bank', async () => {
		const { result, queued } = run({}, ['film:1', 'film:2', 'film:3', 'person:1001', 'person:1002', 'person:1003'])
		expect(await result).toEqual({ outcome: 'queued', listed: 6, known: 6, queued: 0, left: 0, yearEvents: 2026 })
		expect(queued).toEqual([])
	})

	it('never queues more than the daily cap; the rest waits for a later week', async () => {
		const { result, queued } = run({ dailyCap: 2 })
		expect(await result).toEqual({ outcome: 'queued', listed: 6, known: 0, queued: 2, left: 4, yearEvents: 2026 })
		expect(queued.map((job) => job.entity)).toEqual(['film:1', 'film:2'])
	})

	it('does nothing, not even the TMDB calls, when the kill switch is off', async () => {
		const { result, queued, calls, yearRuns } = run({ aiEnabled: false })
		expect(await result).toEqual({ outcome: 'disabled' })
		expect(queued).toEqual([])
		expect(calls).toEqual([])
		expect(yearRuns).toEqual([])
	})

	it("collects this year's events when none are stored, and only this year's", async () => {
		const { result, yearRuns } = run()
		expect((await result) as { yearEvents: number | null }).toMatchObject({ yearEvents: 2026 })
		expect(yearRuns).toEqual([2026])
	})

	it("leaves this year's events alone once some are stored", async () => {
		const store = memoryStore()
		await store.putYearEvents({ year: 2026, events: [{ text: 'pasó algo', fame: 2 }], source: { url: 'u', site: 's' }, model: 'm', prompt: 'p', createdAt: 'x' })
		const yearRuns: number[] = []
		const result = await weeklySeed({ store, tmdb: fakeTmdb(catalogue).tmdb, queueCollect: async () => {}, collectYearEvents: async (year) => void yearRuns.push(year), now: () => NOW })
		expect(result).toMatchObject({ outcome: 'queued', yearEvents: null })
		expect(yearRuns).toEqual([])
	})
})
