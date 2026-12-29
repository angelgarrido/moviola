// Films whose soundtrack tracks were stored without the film's entity row (`entity#film:<id>` / `meta`),
// and the entities to create for them, for `npm run quiz:film-entities`. The soundtrack scripts read the
// film's title and year from that row, so without it they skip the film. Only the `meta` row: no `run`
// row, so neither the nightly job nor the weekly seed's "never run" check is changed by it.

import type { EntityItem } from './store.js'
import { filmFromTmdb } from './tmdb.js'

/** What a scan of the table gives of each row */
export interface BankRow {
	pk: string
	sk: string
	type?: unknown
	about?: unknown
}

/** The TMDB ids of the films with a soundtrack question and no entity row, each once, in id order */
export function filmsWithoutEntity(rows: BankRow[]): number[] {
	const entities = new Set(rows.filter((row) => row.sk === 'meta').map((row) => row.pk))
	const missing = new Set<number>()
	for (const row of rows) {
		if (!row.sk.startsWith('q#') || row.type !== 'soundtrack') continue
		if (typeof row.about !== 'string' || !row.about.startsWith('film:')) continue
		if (!entities.has(`entity#${row.about}`)) missing.add(Number(row.about.slice('film:'.length)))
	}
	return [...missing].sort((a, b) => a - b)
}

/**
 * The film's entity, the same the pipeline builds (`filmFromTmdb`), and the related ones (saga, director,
 * leads) the bank lacks, so the film's links point at rows. Empty when TMDB's answer is not a film.
 */
export function entitiesToCreate(tmdbMovie: unknown, existing: Set<string>): EntityItem[] {
	const resolved = filmFromTmdb(tmdbMovie)
	if (!resolved) return []
	return [resolved.film, ...resolved.related.filter((entity) => !existing.has(entity.id))]
}
