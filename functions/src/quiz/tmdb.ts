// A film from TMDB, for identity only: its ids, title, year and who made it. TMDB's descriptive text
// (synopsis, tagline, reviews) is never kept or sent to the model.

import { EntityKind } from './model.js'
import type { EntityItem } from './store.js'

/** How many of the leading cast are linked to a film */
const LEADS = 3

interface TmdbMovie {
	id?: number
	title?: string
	original_title?: string
	release_date?: string
	belongs_to_collection?: { id: number; name: string } | null
	credits?: { crew?: { id: number; name: string; job: string }[]; cast?: { id: number; name: string; order: number }[] }
}

/** The film and the entities above it (its saga, its director and leads), from `/movie/{id}?append_to_response=credits` */
export function filmFromTmdb(json: unknown): { film: EntityItem; related: EntityItem[] } | null {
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
	return { film, related }
}
