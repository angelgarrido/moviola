// The regular path for a new film's soundtrack. A film's first soundtrack turn keeps the tracks the iTunes
// ranking finds (bank.ts, `findSoundtrack`), and the ranking can't tell a famous theme from a minor cue: on
// 2026-12-30 Total Recall kept three obscure score cues. A track never judged never plays, so every night
// (workers.ts, `newSoundtracks`) the films with tracks waiting for a fame go through the same steps the
// owner runs by hand on the bank: the album check of the kept tracks (albumCheck.ts: the search by title
// can keep a remake's or a namesake's album, whose tracks are switched off), the album-first famous songs
// (famousSongs.ts, fame 2 or more) and the fame judge (iconicPick.ts). Then a turn draws the film's tracks
// by fame. The steps are Haiku calls that go through the router (kill switch, budget, provider pause) and
// book their cost on the film and the day.

import { monthSpendUsd, type StopReason, stopReason } from '../quiz/spend.js'
import type { BankStore, EntityItem } from '../quiz/store.js'
import { emptyUsage, mergeUsage, type Usage } from '../quiz/usage.js'
import { type AlbumCheckOutcome, checkStoredAlbums } from './albumCheck.js'
import type { BankFilm } from './bank.js'
import { addFamousSongs, type FamousDeps, type FamousOutcome } from './famousSongs.js'
import { type FameOutcome, judgeTrackFame } from './iconicPick.js'

/**
 * Films judged a night: up to 9 paced iTunes requests (3.5 s apart: a lookup per kept album, the famous
 * songs' album search and lookup by each title, two song searches) and three short Haiku calls each, about
 * 45 s a film at worst, fit the worker's 14 minutes. A film cut off by the timeout keeps unjudged tracks
 * and is taken the next night.
 */
export const NEW_SOUNDTRACK_FILMS_PER_NIGHT = 16

/** What a scan of the table gives of each row */
export interface SoundtrackRow {
	about?: unknown
	type?: unknown
	status?: unknown
	fame?: unknown
	manual?: unknown
	playable?: unknown
}

/**
 * The films (`film:<id>`) with an active soundtrack track that has no fame, no admin setting and wasn't
 * switched off by the album check (it needs no fame), each once, in id order
 */
export function filmsAwaitingFame(rows: SoundtrackRow[]): string[] {
	const films = new Set<string>()
	for (const row of rows) {
		if (row.type !== 'soundtrack' || row.status !== 'active' || row.fame !== undefined || row.manual || row.playable === false) continue
		if (typeof row.about === 'string' && row.about.startsWith('film:')) films.add(row.about)
	}
	return [...films].sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
}

export interface NewSoundtrackDeps extends FamousDeps {
	store: FamousDeps['store'] & Pick<BankStore, 'settings' | 'days'>
	/** The film and the entities above it, from TMDB, for a film kept without its entity row; null when TMDB doesn't know it */
	resolveFilm(tmdbId: number): Promise<{ film: EntityItem; related: EntityItem[] } | null>
}

export type NewSoundtrackResult =
	/** `albums`: what the album check of the kept tracks did; `famous`: what the famous-songs step did; `fame`: what the judge did after it (`already` when that step judged them) */
	| { film: string; albums?: AlbumCheckOutcome; famous: FamousOutcome; fame?: FameOutcome }
	/** No entity, and TMDB gave none: no title or year to look the album up with */
	| { film: string; outcome: 'no-entity' }

export interface NewSoundtrackSummary {
	results: NewSoundtrackResult[]
	usage: Usage
	/** Films not reached tonight: past the night's cap; they stay waiting, so the next night takes them */
	left: number
	stopped?: StopReason | 'disabled'
}

/** The film's entity, created from TMDB (with the related ones the bank lacks, as collect does) when the bank has none */
async function filmEntity(about: string, deps: NewSoundtrackDeps): Promise<EntityItem | null> {
	const known = await deps.store.entity(about)
	if (known) return known
	const resolved = await deps.resolveFilm(Number(about.slice('film:'.length))).catch(() => null)
	if (!resolved) return null
	await deps.store.putEntity(resolved.film)
	for (const entity of resolved.related) if (!(await deps.store.entity(entity.id))) await deps.store.putEntity(entity)
	return resolved.film
}

/**
 * Judges the films' new tracks, one film after another, up to the night's cap. The kill switch, the
 * month's budget and a provider pause are read before each film, so a stop asks iTunes for nothing more;
 * a film not reached keeps its unjudged tracks, which never play, and waits for the next night.
 */
export async function judgeNewSoundtracks(films: string[], deps: NewSoundtrackDeps, { max = NEW_SOUNDTRACK_FILMS_PER_NIGHT } = {}): Promise<NewSoundtrackSummary> {
	const tonight = films.slice(0, max)
	const summary: NewSoundtrackSummary = { results: [], usage: emptyUsage(), left: films.length - tonight.length }
	for (const about of tonight) {
		const settings = await deps.store.settings()
		if (!settings.aiEnabled) {
			summary.stopped = 'disabled'
			break
		}
		const stopped = stopReason(settings, await monthSpendUsd(deps.store, deps.now()), deps.now())
		if (stopped) {
			summary.stopped = stopped
			break
		}
		const entity = await filmEntity(about, deps)
		if (!entity?.tmdbId || !entity.year) {
			summary.results.push({ film: about, outcome: 'no-entity' })
			continue
		}
		const film: BankFilm = { id: entity.tmdbId, title: entity.name, original: entity.originalName ?? entity.name, year: entity.year }
		// First, so another film's tracks are switched off before the famous songs count them and the judge sees them
		const albums = await checkStoredAlbums([film], { store: deps.store, router: deps.router, get: deps.get, now: deps.now }, { write: true })
		summary.usage = mergeUsage(summary.usage, albums.usage)
		if (albums.stopped) {
			summary.stopped = albums.stopped
			break
		}
		const famous = await addFamousSongs([film], deps, { write: true })
		summary.usage = mergeUsage(summary.usage, famous.usage)
		if (famous.stopped) {
			summary.stopped = famous.stopped
			break
		}
		// Whatever the songs step found, the kept tracks get a fame; it costs nothing when that step judged them all
		const fame = await judgeTrackFame([film], { store: deps.store, router: deps.router, now: deps.now }, { write: true })
		summary.usage = mergeUsage(summary.usage, fame.usage)
		summary.results.push({
			film: about,
			...(albums.results[0] ? { albums: albums.results[0].outcome } : {}),
			famous: famous.results[0]?.outcome ?? 'failed',
			...(fame.results[0] ? { fame: fame.results[0].outcome } : {}),
		})
		if (fame.stopped) {
			summary.stopped = fame.stopped
			break
		}
	}
	return summary
}
