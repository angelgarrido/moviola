// Whether a film belongs to a chosen category, read from its TMDB details. The content-aware draw
// (game.ts) takes films the bank lists, wherever they sit in the catalog, so it checks each against
// the categories' /discover/movie filters instead of waiting for a page that holds it.

/** A chosen category's deck: its /discover/movie filters and the votes a film needs */
export interface DeckFilter {
	params: Record<string, string | number>
	minVotes: number
}

const SHORT_MINUTES = 30

/** The ids of a details list such as `genres` or `production_companies` */
const ids = (list: unknown): unknown[] => (Array.isArray(list) ? list.map((item) => item?.id) : [])

/**
 * true when the details pass every filter of the deck, false when one fails, and null when the details
 * can't tell: a streaming catalog (`with_watch_providers`) is not in them. The deck's depth is left out:
 * the bank's films are among the most voted, well inside the pages a game reads.
 */
export function fitsDeck(detail: any, deck: DeckFilter, noShorts: boolean): boolean | null {
	if (!detail || typeof detail !== 'object') return false
	if (!((detail.vote_count ?? 0) >= deck.minVotes)) return false
	if (noShorts && typeof detail.runtime === 'number' && detail.runtime > 0 && detail.runtime < SHORT_MINUTES) return false
	const p = deck.params
	const released = typeof detail.release_date === 'string' ? detail.release_date : ''
	if (p['primary_release_date.gte'] && !(released >= String(p['primary_release_date.gte']))) return false
	if (p['primary_release_date.lte'] && !(released && released <= String(p['primary_release_date.lte']))) return false
	if (p.with_genres !== undefined && !ids(detail.genres).includes(Number(p.with_genres))) return false
	if (p.with_companies !== undefined && !ids(detail.production_companies).includes(Number(p.with_companies))) return false
	if (p.with_origin_country !== undefined && !(Array.isArray(detail.origin_country) && detail.origin_country.includes(p.with_origin_country))) return false
	if (p.with_watch_providers !== undefined) return null
	return true
}
