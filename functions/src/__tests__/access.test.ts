import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../../../web/src/categories'
import { hintYears, sameSecret, soundtrackRequest, tmdbRequest } from '../access'

const query = (params: Record<string, string | number | boolean>) => new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]))

describe('sameSecret', () => {
	it.each([
		['the right code', 'tres tristes tigres', true],
		['a wrong code of the same length', 'tres tristes tigreS', false],
		['a shorter code', 'tres', false],
		['a longer code', 'tres tristes tigres y uno más', false],
		['nothing', '', false],
		['no text at all', undefined, false],
		['a number', 12345, false],
		['an object', { code: 'tres tristes tigres' }, false],
	])('%s → %s', (_, given, expected) => {
		expect(sameSecret(given, 'tres tristes tigres')).toBe(expected)
	})

	it('never accepts anything when the expected code is empty', () => {
		expect(sameSecret('', '')).toBe(false)
		expect(sameSecret('x', '')).toBe(false)
	})
})

describe('tmdbRequest', () => {
	it.each([
		['host', 'discover/movie', { language: 'es-ES', page: 2, sort_by: 'vote_count.desc' }],
		['host', 'movie/603', { language: 'es-ES', append_to_response: 'images,credits', include_image_language: 'null' }],
		['host', 'movie/603/videos', { language: 'es-ES', include_video_language: 'es,en,null' }],
		['host', 'person/9340/movie_credits', { language: 'es-ES' }],
		['host', 'search/movie', { query: 'matrix', language: 'es-ES', include_adult: false }],
		['pad', 'search/movie', { query: 'matrix', language: 'es-ES', include_adult: false }],
	] as const)('lets the %s call %s', (role, path, params) => {
		const result = tmdbRequest(role, path, query(params))
		expect(result).toEqual({ ok: true, query: query(params).toString() })
	})

	it.each([
		['pad', 'discover/movie'],
		['pad', 'movie/603'],
		['pad', 'movie/603/videos'],
		['pad', 'person/9340/movie_credits'],
		['viewer', 'person/9340/movie_credits'],
		['viewer', 'search/movie'],
		['viewer', 'discover/movie'],
		['viewer', 'movie/603'],
	] as const)('does not let a %s call %s', (role, path) => {
		expect(tmdbRequest(role, path, query({ language: 'es-ES' }))).toEqual({ ok: false, status: 403, error: 'Este mando no puede pedir eso.' })
	})

	it.each([
		'person/popular',
		'person/abc/movie_credits',
		'person/9340',
		'person/9340/tv_credits',
		'movie/603/credits',
		'movie/abc',
		'discover/tv',
		'account',
		'',
		'movie/603/../../account',
		'search/movie/extra',
	])('has no route for «%s», whoever asks', (path) => {
		expect(tmdbRequest('host', path, query({}))).toEqual({ ok: false, status: 404, error: 'Ruta no permitida' })
	})

	it.each([
		['host', 'discover/movie', 'with_cast'],
		['host', 'discover/movie', 'api_key'],
		['host', 'movie/603', 'session_id'],
		['host', 'person/9340/movie_credits', 'append_to_response'],
		['pad', 'search/movie', 'page'],
		['pad', 'search/movie', 'api_key'],
	] as const)('refuses a parameter the game never sends: %s %s?%s', (role, path, param) => {
		expect(tmdbRequest(role, path, query({ language: 'es-ES', [param]: 'x' }))).toEqual({ ok: false, status: 400, error: `Parámetro no permitido: ${param}` })
	})

	it('accepts every parameter of every category the game offers', () => {
		// What `refill` in web/src/game.ts adds to each category's own parameters
		const base = { language: 'es-ES', include_adult: false, sort_by: 'vote_count.desc', 'vote_count.gte': 800, 'with_runtime.gte': 30, page: 1 }
		for (const category of CATEGORIES) {
			const result = tmdbRequest('host', 'discover/movie', query({ ...base, ...category.params }))
			expect(result.ok, `${category.name}: ${JSON.stringify(result)}`).toBe(true)
		}
	})
})

describe('soundtrackRequest', () => {
	it('lets the screen ask for a film by TMDB id, title, original title and year', () => {
		expect(soundtrackRequest('host', query({ id: '578', title: 'Tiburón', original: 'Jaws', year: '1975' }))).toEqual({ ok: true, film: { id: 578, title: 'Tiburón', original: 'Jaws', year: 1975 } })
		expect(soundtrackRequest('host', query({ id: '348', title: 'Alien', year: '1979' }))).toEqual({ ok: true, film: { id: 348, title: 'Alien', year: 1979 } })
	})

	it.each(['pad', 'viewer'] as const)('refuses a %s token: only the screen plays the soundtrack', (role) => {
		expect(soundtrackRequest(role, query({ id: '348', title: 'Alien', year: '1979' }))).toEqual({ ok: false, status: 403, error: 'Este mando no puede pedir eso.' })
	})

	it.each([
		['no film id', { title: 'Alien', year: '1979' }],
		['a film id that is not one', { id: '34x', title: 'Alien', year: '1979' }],
		['no title', { id: '348', year: '1979' }],
		['an empty title', { id: '348', title: ' ', year: '1979' }],
		['a title too long', { id: '348', title: 'x'.repeat(201), year: '1979' }],
		['no year', { id: '348', title: 'Alien' }],
		['a year that is not one', { id: '348', title: 'Alien', year: '79a' }],
		['an unknown parameter', { id: '348', title: 'Alien', year: '1979', term: 'anything' }],
	])('refuses %s', (_, params) => {
		expect(soundtrackRequest('host', query(params))).toMatchObject({ ok: false, status: 400 })
	})
})

describe('hintYears: the years the screen may ask hints for', () => {
	it.each([
		['none asked', undefined, []],
		['whole years, repeats once', [1989, 1986, 1989], [1989, 1986]],
		['the first and a late one', [1900, 2100], [1900, 2100]],
	])('%s', (_, given, expected) => {
		expect(hintYears(given)).toEqual(expected)
	})

	it.each([
		['not a list', '1989'],
		['a year before 1900', [1899]],
		['a year after 2100', [2101]],
		['a fraction', [1989.5]],
		['text', ['1989']],
		['more than 100 years', Array.from({ length: 101 }, (_, i) => 1900 + i)],
	])('refuses %s', (_, given) => {
		expect(hintYears(given)).toBeNull()
	})
})
