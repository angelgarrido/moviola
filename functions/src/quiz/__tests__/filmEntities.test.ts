import { describe, expect, it } from 'vitest'
import { entitiesToCreate, filmsWithoutEntity } from '../filmEntities'
import { EntityKind } from '../model'

describe('films with soundtrack tracks but no entity row', () => {
	it('lists each such film once, in TMDB id order, and none that has its entity', () => {
		const rows = [
			{ pk: 'entity#film:603', sk: 'q#a', type: 'soundtrack', about: 'film:603' },
			{ pk: 'entity#film:578', sk: 'q#b', type: 'soundtrack', about: 'film:578' },
			{ pk: 'entity#film:578', sk: 'q#c', type: 'soundtrack', about: 'film:578' },
			{ pk: 'entity#film:578', sk: 'meta' },
			{ pk: 'entity#film:11', sk: 'q#d', type: 'soundtrack', about: 'film:11' },
		]
		expect(filmsWithoutEntity(rows)).toEqual([11, 603])
	})

	it.each([
		['a trivia question', { pk: 'entity#film:1', sk: 'q#a', type: 'trivia', about: 'film:1' }],
		['a soundtrack row that is not a question', { pk: 'entity#film:2', sk: 'fact#a', type: 'soundtrack', about: 'film:2' }],
		['a question about a person', { pk: 'entity#person:3', sk: 'q#a', type: 'soundtrack', about: 'person:3' }],
	])('ignores %s', (_name, row) => {
		expect(filmsWithoutEntity([row])).toEqual([])
	})
})

describe('the entities to create for a film, from TMDB', () => {
	const movie = {
		id: 578,
		title: 'Tiburón',
		original_title: 'Jaws',
		release_date: '1975-06-20',
		credits: { crew: [{ id: 488, name: 'Steven Spielberg', job: 'Director' }], cast: [{ id: 3037, name: 'Roy Scheider', order: 0 }] },
	}

	it('builds the film the pipeline would, plus the related entities the bank does not have yet', () => {
		const entities = entitiesToCreate(movie, new Set(['person:488']))
		expect(entities).toEqual([
			{ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488', 'person:3037'] },
			{ id: 'person:3037', kind: EntityKind.Person, name: 'Roy Scheider', tmdbId: 3037, related: [] },
		])
	})

	it('creates nothing for an answer that is not a film', () => {
		expect(entitiesToCreate({ status_message: 'not found' }, new Set())).toEqual([])
	})
})
