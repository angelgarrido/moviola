import { describe, expect, it } from 'vitest'
import { daysToCollect, filmsFromDiscover, leadsFromCredits, mergeFilms, pickActors, pickForYear, type SeedFilm, SeedList, seedJobs, seedLines } from '../seed'

const film = (tmdbId: number, votes: number, year = 2000, extra: Partial<SeedFilm> = {}): SeedFilm => ({ tmdbId, name: `Película ${tmdbId}`, year, votes, lists: [], ...extra })

describe('films from a TMDB discover or top-rated page', () => {
	it('keeps identity only: id, title, original title when it differs, year and vote count', () => {
		const page = {
			results: [
				{ id: 578, title: 'Tiburón', original_title: 'Jaws', release_date: '1975-06-20', vote_count: 9000, overview: 'Un tiburón…' },
				{ id: 1, title: 'Mar adentro', original_title: 'Mar adentro', release_date: '', vote_count: 3 },
				{ name: 'not a film' },
			],
		}
		expect(filmsFromDiscover(page)).toEqual([
			{ tmdbId: 578, name: 'Tiburón', originalName: 'Jaws', year: 1975, votes: 9000, lists: [] },
			{ tmdbId: 1, name: 'Mar adentro', votes: 3, lists: [] },
		])
		expect(JSON.stringify(filmsFromDiscover(page))).not.toContain('Un tiburón')
	})

	it('is empty for an answer without results', () => {
		expect(filmsFromDiscover({ status_code: 7 })).toEqual([])
	})
})

describe('choosing the films of one year', () => {
	it('takes the most voted films released that year, at most the number asked', () => {
		const films = [film(1, 10, 1950), film(2, 500, 1950), film(3, 900, 1951), film(4, 300, 1950), film(5, 200, 1950)]
		expect(pickForYear(films, 1950, 3).map((f) => f.tmdbId)).toEqual([2, 4, 5])
	})

	it.each([
		['fewer films than asked', [film(1, 10, 1903)], [1]],
		['none that year', [film(1, 10, 1904)], []],
	])('with %s it takes what there is', (_, films, ids) => {
		expect(pickForYear(films, 1903, 5).map((f) => f.tmdbId)).toEqual(ids)
	})
})

describe('merging the lists', () => {
	it('keeps each film once, in the order first seen, with every list it came from', () => {
		const merged = mergeFilms([
			[SeedList.TopRated, [film(1, 10), film(2, 20)]],
			[SeedList.Spanish, [film(3, 5), film(1, 10)]],
			['year:2000', [film(2, 20)]],
		])
		expect(merged.map((f) => [f.tmdbId, f.lists])).toEqual([
			[1, ['top-rated', 'spanish']],
			[2, ['top-rated', 'year:2000']],
			[3, ['spanish']],
		])
	})
})

describe('the leads of a film', () => {
	it('takes the first three of the cast by billing, with their gender', () => {
		const credits = {
			cast: [
				{ id: 3, name: 'C', order: 2, gender: 1 },
				{ id: 1, name: 'A', order: 0, gender: 2 },
				{ id: 4, name: 'D', order: 3, gender: 1 },
				{ id: 2, name: 'B', order: 1, gender: 0 },
			],
		}
		expect(leadsFromCredits(credits)).toEqual([
			{ tmdbId: 1, name: 'A', female: false },
			{ tmdbId: 2, name: 'B', female: false },
			{ tmdbId: 3, name: 'C', female: true },
		])
	})

	it('is empty without a cast', () => {
		expect(leadsFromCredits({})).toEqual([])
	})
})

describe('choosing the actors and actresses', () => {
	const leads = (filmId: number, ...people: [number, boolean][]) => ({ filmId, leads: people.map(([tmdbId, female]) => ({ tmdbId, name: `P${tmdbId}`, female })) })

	it('ranks people by how many seed films they lead, half actresses and half actors, and links the films', () => {
		const films = [leads(10, [1, false], [2, true], [3, false]), leads(11, [1, false], [4, true]), leads(12, [3, false], [1, false], [5, true])]
		const people = pickActors(films, 4)
		expect(people.map((p) => [p.tmdbId, p.films])).toEqual([
			[1, [10, 11, 12]],
			[3, [10, 12]],
			[2, [10]],
			[4, [11]],
		])
		expect(people.every((p) => p.lists.includes(SeedList.Actors))).toBe(true)
	})

	it('fills from the other half when one has too few', () => {
		const people = pickActors([leads(10, [1, false], [2, false], [3, false], [4, true])], 4)
		expect(people.map((p) => p.tmdbId).sort()).toEqual([1, 2, 3, 4])
	})
})

describe('the seed file and its jobs', () => {
	const films = [film(578, 9000, 1975, { originalName: 'Jaws', lists: ['top-rated', 'year:1975'] })]
	const people = [{ tmdbId: 3037, name: 'Roy Scheider', female: false, films: [578], lists: [SeedList.Actors] }]

	it('writes one JSON line per entity, films first, with its ref as the entity id', () => {
		const lines = seedLines(films, people).map((line) => JSON.parse(line))
		expect(lines).toEqual([
			{ v: 1, type: 'film', ref: 'film:578', tmdbId: 578, name: 'Película 578', originalName: 'Jaws', year: 1975, lists: ['top-rated', 'year:1975'] },
			{ v: 1, type: 'person', ref: 'person:3037', tmdbId: 3037, name: 'Roy Scheider', films: ['film:578'], lists: ['actors'] },
		])
	})

	it('queues every entity with the seed trigger, films first', () => {
		expect(seedJobs(films, people)).toEqual([
			{ entity: 'film:578', trigger: 'seed' },
			{ entity: 'person:3037', trigger: 'seed' },
		])
	})

	it.each([
		[0, 100, 0],
		[100, 100, 1],
		[101, 100, 2],
		[826, 100, 9],
	])('%i entities at %i a day take %i days', (entities, cap, days) => {
		expect(daysToCollect(entities, cap)).toBe(days)
	})
})
