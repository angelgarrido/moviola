import { describe, expect, it } from 'vitest'
import { EntityKind } from '../model'
import { filmFromTmdb, personFromTmdb, sagaFilmsFromTmdb } from '../tmdb'

describe('a film from TMDB, for identity only', () => {
	const movie = {
		id: 578,
		title: 'Tiburón',
		original_title: 'Jaws',
		release_date: '1975-06-20',
		vote_count: 11_000,
		overview: 'Un tiburón…',
		belongs_to_collection: { id: 2366, name: 'Tiburón - Colección' },
		credits: {
			crew: [
				{ id: 488, name: 'Steven Spielberg', job: 'Director' },
				{ id: 1, name: 'Verna Fields', job: 'Editor' },
			],
			cast: [
				{ id: 3037, name: 'Roy Scheider', order: 0 },
				{ id: 8606, name: 'Robert Shaw', order: 1 },
				{ id: 6355, name: 'Richard Dreyfuss', order: 2 },
				{ id: 9, name: 'Lorraine Gary', order: 3 },
			],
		},
	}

	it('names the film, its year and original title, and links its saga, its director and three leads', () => {
		const { film, related } = filmFromTmdb(movie)!
		expect(film).toMatchObject({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578 })
		expect(film.related).toEqual(['saga:2366', 'person:488', 'person:3037', 'person:8606', 'person:6355'])
		expect(related.map((e) => [e.id, e.name])).toEqual([
			['saga:2366', 'Tiburón - Colección'],
			['person:488', 'Steven Spielberg'],
			['person:3037', 'Roy Scheider'],
			['person:8606', 'Robert Shaw'],
			['person:6355', 'Richard Dreyfuss'],
		])
	})

	it("gives TMDB's vote count, how well known the film is, apart from the entity; none counts as 0", () => {
		const resolved = filmFromTmdb(movie)!
		expect(resolved.votes).toBe(11_000)
		expect(resolved.film).not.toHaveProperty('votes')
		expect(filmFromTmdb({ id: 1, title: 'Mar adentro' })!.votes).toBe(0)
	})

	it('never carries the synopsis or any other text from TMDB', () => {
		expect(JSON.stringify(filmFromTmdb(movie))).not.toContain('Un tiburón')
	})

	it('leaves out the original title when it is the same, and copes with no date, saga or credits', () => {
		const { film, related } = filmFromTmdb({ id: 1, title: 'Mar adentro', original_title: 'Mar adentro', release_date: '' })!
		expect(film).toMatchObject({ name: 'Mar adentro', related: [] })
		expect(film.originalName).toBeUndefined()
		expect(film.year).toBeUndefined()
		expect(related).toEqual([])
	})

	it('is null for something that is not a film', () => {
		expect(filmFromTmdb({ status_code: 34 })).toBeNull()
	})
})

describe('a person from TMDB, for identity only', () => {
	const person = {
		id: 488,
		name: 'Steven Spielberg',
		known_for_department: 'Directing',
		birthday: '1946-12-18',
		biography: 'Nacido en Cincinnati…',
		movie_credits: {
			cast: [{ id: 1, title: 'Cameo', release_date: '2001-01-01', vote_count: 50 }],
			crew: [
				{ id: 578, title: 'Tiburón', original_title: 'Jaws', release_date: '1975-06-20', vote_count: 9000, job: 'Director' },
				{ id: 578, title: 'Tiburón', release_date: '1975-06-20', vote_count: 9000, job: 'Producer' },
				{ id: 329, title: 'Parque Jurásico', release_date: '1993-06-11', vote_count: 15000, job: 'Director' },
				{ id: 2, title: 'Producida', release_date: '1990-01-01', vote_count: 20000, job: 'Producer' },
				{ id: 3, title: 'Sin fecha', vote_count: 100, job: 'Director' },
			],
		},
	}

	it('names the person and their birth year, and links their best known films (as actor or director), the most voted first', () => {
		const { person: entity, related } = personFromTmdb(person)!
		expect(entity).toEqual({ id: 'person:488', kind: EntityKind.Person, name: 'Steven Spielberg', year: 1946, tmdbId: 488, related: ['film:329', 'film:578', 'film:3', 'film:1'] })
		expect(related[1]).toEqual({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: [] })
	})

	it('never carries the biography', () => {
		expect(JSON.stringify(personFromTmdb(person))).not.toContain('Cincinnati')
	})

	it('copes with no credits or birthday, and is null for something that is not a person', () => {
		expect(personFromTmdb({ id: 5, name: 'Nadie' })).toEqual({ person: { id: 'person:5', kind: EntityKind.Person, name: 'Nadie', tmdbId: 5, related: [] }, related: [] })
		expect(personFromTmdb({ status_code: 34 })).toBeNull()
	})
})

describe("a saga's films, for the emoji step", () => {
	it('lists each film with its Spanish title and year, in release order, an announced one last', () => {
		const json = {
			id: 256296,
			name: 'The Purge - Colección',
			parts: [
				{ id: 316727, title: 'Election: La noche de las bestias', release_date: '2016-06-30' },
				{ id: 999, title: 'La próxima', release_date: '' },
				{ id: 158015, title: 'La noche de las bestias', release_date: '2013-05-31' },
				{ id: 'x', title: 'Rota' },
				{ id: 7 },
			],
		}
		expect(sagaFilmsFromTmdb(json)).toEqual([
			{ tmdbId: 158015, title: 'La noche de las bestias', year: 2013 },
			{ tmdbId: 316727, title: 'Election: La noche de las bestias', year: 2016 },
			{ tmdbId: 999, title: 'La próxima' },
		])
	})

	it.each([null, {}, { parts: 'no' }])('gives none for an answer that is not a collection: %j', (json) => {
		expect(sagaFilmsFromTmdb(json)).toEqual([])
	})
})
