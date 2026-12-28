import { describe, expect, it } from 'vitest'
import { fitsDeck } from '../catalog'

const film = {
	vote_count: 5000,
	runtime: 120,
	release_date: '1988-07-15',
	genres: [{ id: 28 }, { id: 53 }],
	production_companies: [{ id: 3 }],
	origin_country: ['US'],
}

describe('whether a film belongs to a chosen category, from its details', () => {
	it.each([
		['any film with the votes in «Populares de siempre»', {}, 800, film, true],
		['a film with too few votes', {}, 800, { ...film, vote_count: 799 }, false],
		['a film in the decade', { 'primary_release_date.gte': '1980-01-01', 'primary_release_date.lte': '1989-12-31' }, 800, film, true],
		['a film after the decade', { 'primary_release_date.gte': '1970-01-01', 'primary_release_date.lte': '1979-12-31' }, 800, film, false],
		['a film before the decade', { 'primary_release_date.gte': '1990-01-01', 'primary_release_date.lte': '1999-12-31' }, 800, film, false],
		['a film with no release date in a decade', { 'primary_release_date.lte': '1999-12-31' }, 800, { ...film, release_date: undefined }, false],
		['a film of the genre', { with_genres: 28 }, 800, film, true],
		['a film of another genre', { with_genres: 16 }, 800, film, false],
		['a film of the company', { with_companies: 3 }, 200, film, true],
		['a film of another company', { with_companies: 420 }, 200, film, false],
		['a film of the country', { with_origin_country: 'US' }, 300, film, true],
		['a film of another country', { with_origin_country: 'ES' }, 300, film, false],
		['a streaming catalog, which the details cannot tell', { with_watch_providers: 8, watch_region: 'ES' }, 800, film, null],
		['a streaming catalog the film has too few votes for', { with_watch_providers: 8, watch_region: 'ES' }, 800, { ...film, vote_count: 10 }, false],
		['no details', {}, 800, null, false],
	])('%s', (_, params, minVotes, detail, fits) => {
		expect(fitsDeck(detail, { params, minVotes }, true)).toBe(fits)
	})

	it.each([
		[true, false],
		[false, true],
	])('a short film fits only when shorts are allowed (no shorts: %s)', (noShorts, fits) => {
		expect(fitsDeck({ ...film, runtime: 12 }, { params: {}, minVotes: 800 }, noShorts)).toBe(fits)
	})
})
