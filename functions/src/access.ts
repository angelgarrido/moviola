// Who may ask the backend for what. Pure, so every rule here has a test.
//
// The API has no accounts and no database, so two things keep it from being an open TMDB mirror:
// a room can only be created by whoever knows the host code, and each role's room token only
// reaches the TMDB routes, with the parameters, that the game uses from that role.
import { timingSafeEqual } from 'node:crypto'
import type { BankFilm } from './audio/bank.js'
import type { Role } from './token.js'

/** True only for the exact code. Compared in constant time, and an empty expected code matches nothing. */
export function sameSecret(given: unknown, expected: string): boolean {
	if (typeof given !== 'string' || !expected) return false
	const a = Buffer.from(given)
	const b = Buffer.from(expected)
	return a.length === b.length && timingSafeEqual(a, b)
}

interface TmdbRoute {
	path: RegExp
	roles: Role[]
	params: string[]
}

// One entry per call the game makes. `web` and `functions` share no code, so this list is kept in
// step by hand with `web/src/game.ts`, `web/src/categories.ts` and the title search in `web/src/ui.ts`;
// a test checks every category against it.
const TMDB_ROUTES: TmdbRoute[] = [
	{
		// The screen draws films for the chosen categories
		path: /^discover\/movie$/,
		roles: ['host'],
		params: [
			'language',
			'include_adult',
			'sort_by',
			'vote_count.gte',
			'with_runtime.gte',
			'page',
			'with_watch_providers',
			'watch_region',
			'primary_release_date.gte',
			'primary_release_date.lte',
			'with_genres',
			'with_companies',
			'with_origin_country',
		],
	},
	// Typing a title: the screen for teams without a controller, and the controllers themselves
	{ path: /^search\/movie$/, roles: ['host', 'pad'], params: ['query', 'language', 'include_adult'] },
	// A film's frames, saga and quiz clues
	{ path: /^movie\/\d+$/, roles: ['host'], params: ['language', 'append_to_response', 'include_image_language'] },
	// The trailer for the moviola
	{ path: /^movie\/\d+\/videos$/, roles: ['host'], params: ['language', 'include_video_language'] },
	// A director's other films, for the lightning round's «¿Cuál NO es de…?»
	{ path: /^person\/\d+\/movie_credits$/, roles: ['host'], params: ['language'] },
]

export type TmdbDecision = { ok: true; query: string } | { ok: false; status: 400 | 403 | 404; error: string }

/**
 * Whether `role` may make this TMDB call. An unknown parameter is refused, not dropped: a new
 * category whose parameter is missing from the list should fail loudly, not quietly return other films.
 */
export function tmdbRequest(role: Role, path: string, query: URLSearchParams): TmdbDecision {
	const route = TMDB_ROUTES.find((candidate) => candidate.path.test(path))
	if (!route) return { ok: false, status: 404, error: 'Ruta no permitida' }
	if (!route.roles.includes(role)) return { ok: false, status: 403, error: 'Este mando no puede pedir eso.' }
	for (const param of query.keys()) {
		if (!route.params.includes(param)) return { ok: false, status: 400, error: `Parámetro no permitido: ${param}` }
	}
	return { ok: true, query: query.toString() }
}

/** Years with a page of events (yearEvents.ts) and how many one request may ask for */
const HINT_YEARS = { first: 1900, last: 2100, max: 100 }

/**
 * The years the screen asks year hints for (a lightning «¿En qué año…?»), once each; none when it asks
 * for none, null when the list is not one of whole years. Only the screen reaches the route.
 */
export function hintYears(value: unknown): number[] | null {
	if (value === undefined) return []
	if (!Array.isArray(value) || value.length > HINT_YEARS.max) return null
	if (!value.every((year) => Number.isInteger(year) && year >= HINT_YEARS.first && year <= HINT_YEARS.last)) return null
	return [...new Set(value as number[])]
}

export type SoundtrackDecision = { ok: true; film: BankFilm } | { ok: false; status: 400 | 403; error: string }

const SOUNDTRACK_PARAMS = ['id', 'title', 'original', 'year']
const MAX_TITLE = 200

/**
 * Whether `role` may look up a film's soundtrack, and for which film. Only the screen plays music, and
 * the lookup takes a film, not a free search term, so a token can't turn it into a general iTunes proxy.
 * The TMDB id files the track in the question bank under that film.
 */
export function soundtrackRequest(role: Role, query: URLSearchParams): SoundtrackDecision {
	if (role !== 'host') return { ok: false, status: 403, error: 'Este mando no puede pedir eso.' }
	for (const param of query.keys()) {
		if (!SOUNDTRACK_PARAMS.includes(param)) return { ok: false, status: 400, error: `Parámetro no permitido: ${param}` }
	}
	const title = query.get('title')?.trim() ?? ''
	const original = query.get('original')?.trim() ?? ''
	const year = query.get('year') ?? ''
	const id = query.get('id') ?? ''
	if (!/^[1-9]\d{0,9}$/.test(id) || !title || title.length > MAX_TITLE || original.length > MAX_TITLE || !/^\d{4}$/.test(year)) return { ok: false, status: 400, error: 'Película no válida' }
	return { ok: true, film: { id: Number(id), title, ...(original ? { original } : {}), year: Number(year) } }
}
