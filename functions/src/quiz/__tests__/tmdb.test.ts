import { describe, expect, it } from 'vitest'
import { EntityKind } from '../model'
import { filmFromTmdb } from '../tmdb'

describe('a film from TMDB, for identity only', () => {
	const movie = {
		id: 578,
		title: 'Tiburón',
		original_title: 'Jaws',
		release_date: '1975-06-20',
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
