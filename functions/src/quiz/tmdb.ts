// A film or a person from TMDB, for identity only: ids, titles, years, who made a film and what a person
// is known for. TMDB's descriptive text (synopsis, tagline, reviews, biography) is never kept or sent to the model.

import { EntityKind } from './model.js'
import type { EntityItem } from './store.js'

/** How many of the leading cast are linked to a film */
const LEADS = 3
/** How many of a person's films are linked to them: their best known */
const KNOWN_FILMS = 5

interface TmdbMovie {
	id?: number
	title?: string
	original_title?: string
	release_date?: string
	vote_count?: number
	belongs_to_collection?: { id: number; name: string } | null
	credits?: { crew?: { id: number; name: string; job: string }[]; cast?: { id: number; name: string; order: number }[] }
}

/**
 * The film and the entities above it (its saga, its director and leads), from `/movie/{id}?append_to_response=credits`,
 * with TMDB's vote count (`votes`, 0 when missing): how well known the film is, for the collect step's floor.
 * It is not kept on the entity, as it changes every day.
 */
export function filmFromTmdb(json: unknown): { film: EntityItem; related: EntityItem[]; votes: number } | null {
	const movie = json as TmdbMovie
	if (!movie || typeof movie.id !== 'number' || typeof movie.title !== 'string') return null
	const related: EntityItem[] = []
	const saga = movie.belongs_to_collection
	if (saga) related.push({ id: `saga:${saga.id}`, kind: EntityKind.Saga, name: saga.name, tmdbId: saga.id, related: [] })
	const director = movie.credits?.crew?.find((person) => person.job === 'Director')
	const leads = [...(movie.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, LEADS)
	for (const person of [...(director ? [director] : []), ...leads]) {
		if (!related.some((entity) => entity.id === `person:${person.id}`)) related.push({ id: `person:${person.id}`, kind: EntityKind.Person, name: person.name, tmdbId: person.id, related: [] })
	}
	const year = Number(movie.release_date?.slice(0, 4))
	const film: EntityItem = {
		id: `film:${movie.id}`,
		kind: EntityKind.Film,
		name: movie.title,
		...(movie.original_title && movie.original_title !== movie.title ? { originalName: movie.original_title } : {}),
		...(year ? { year } : {}),
		tmdbId: movie.id,
		related: related.map((entity) => entity.id),
	}
	return { film, related, votes: typeof movie.vote_count === 'number' ? movie.vote_count : 0 }
}

/** One film of a saga, as the emoji step names it */
export interface SagaFilm {
	tmdbId: number
	title: string
	year?: number
}

/** The saga's films in release order, from `/collection/{id}?language=es-ES`; empty when the answer is not a collection */
export function sagaFilmsFromTmdb(json: unknown): SagaFilm[] {
	const parts = (json as { parts?: unknown } | null)?.parts
	if (!Array.isArray(parts)) return []
	const films: SagaFilm[] = []
	for (const part of parts as TmdbMovie[]) {
		if (typeof part?.id !== 'number' || typeof part.title !== 'string') continue
		const year = Number(part.release_date?.slice(0, 4))
		films.push({ tmdbId: part.id, title: part.title, ...(year ? { year } : {}) })
	}
	// No date sorts last: an announced film
	return films.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999))
}

interface TmdbCredit {
	id: number
	title?: string
	original_title?: string
	release_date?: string
	vote_count?: number
	job?: string
}
interface TmdbPerson {
	id?: number
	name?: string
	birthday?: string | null
	movie_credits?: { cast?: TmdbCredit[]; crew?: TmdbCredit[] }
}

/**
 * The person and their best known films (acted in or directed, the most voted first), from
 * `/person/{id}?append_to_response=movie_credits`. Their `year` is the year they were born.
 */
export function personFromTmdb(json: unknown): { person: EntityItem; related: EntityItem[] } | null {
	const data = json as TmdbPerson
	if (!data || typeof data.id !== 'number' || typeof data.name !== 'string') return null
	const credits = [...(data.movie_credits?.cast ?? []), ...(data.movie_credits?.crew ?? []).filter((credit) => credit.job === 'Director')]
	const films: EntityItem[] = []
	for (const credit of [...credits].sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0))) {
		if (films.length >= KNOWN_FILMS || typeof credit.title !== 'string' || films.some((film) => film.tmdbId === credit.id)) continue
		const year = Number(credit.release_date?.slice(0, 4))
		films.push({
			id: `film:${credit.id}`,
			kind: EntityKind.Film,
			name: credit.title,
			...(credit.original_title && credit.original_title !== credit.title ? { originalName: credit.original_title } : {}),
			...(year ? { year } : {}),
			tmdbId: credit.id,
			related: [],
		})
	}
	const born = Number(data.birthday?.slice(0, 4))
	const person: EntityItem = { id: `person:${data.id}`, kind: EntityKind.Person, name: data.name, ...(born ? { year: born } : {}), tmdbId: data.id, related: films.map((film) => film.id) }
	return { person, related: films }
}
