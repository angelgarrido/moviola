// Gives the tracks the album check switched off (albumCheck.ts) back to the film they belong to, when
// that film is in the bank too. The search by title keeps a sequel's or a remake's album under the wrong
// film: Rocky (1366) kept «Rocky IV (Original Motion Picture Soundtrack)», and Rocky IV is film 1374.
// Switching those tracks off loses them; moving them lets each play on its own film's turn and year.
//
// No model call: an album goes to a film when its name is only that film's title and soundtrack words
// (`namedOnlyAfterFilm`, the album check's own rule) and the film came out with the album (the album's
// release year from iTunes, which the stored tracks lack). Two films that pass are told apart by the
// source's saga, then by the year; anything else is left where it is and reported, since a wrong move
// plays a track on the wrong film's turn. Run by `npm run quiz:soundtracks-rehome`.

import { type Question, QuestionKind, QuestionStatus, QuestionType } from '../quiz/model.js'
import type { BankStore, EntityItem } from '../quiz/store.js'
import { collectionIdOf } from './albumCheck.js'
import { type BankFilm, offAlbum, soundtrackQuestion, storedTracks } from './bank.js'
import { MAX_FILM_TRACKS } from './famousSongs.js'
import { type Get, itunesResults } from './itunes.js'
import { itunesLookupUrl, namedOnlyAfterFilm } from './itunesSelect.js'
import type { SoundtrackTrack } from './port.js'

/**
 * The film's years an album may come with: a score can come out the year before, and an album (or the
 * store's listing of it) up to two years after. A reissue decades later matches no film and stays put.
 */
const YEARS_BEFORE_ALBUM = 2
const YEARS_AFTER_ALBUM = 1

/** A track the album check switched off as another film's: active, playable but for that (it has a preview), not set by hand, and with the check's verdict */
export function switchedOff(question: Question): boolean {
	if (question.status !== QuestionStatus.Active || question.type !== QuestionType.Soundtrack || question.body.kind !== QuestionKind.Audio || !question.body.track.preview) return false
	return question.albumCheck?.belongs === false && offAlbum({ playable: question.playable, manual: question.manual })
}

const filmOf = (entity: EntityItem): BankFilm => ({
	id: entity.tmdbId ?? Number(entity.id.slice('film:'.length)),
	title: entity.name,
	...(entity.originalName ? { original: entity.originalName } : {}),
	year: entity.year ?? 0,
})

const sagaOf = (entity: EntityItem) => entity.related.find((id) => id.startsWith('saga:'))

/**
 * film: the one bank film the album is; no-year: iTunes gave no release year, so a remake can't be told
 * from the original; no-film: no bank film has that name and year; own-film: it is named after the film
 * that kept it and came out with it, so the album check's verdict is in doubt; ambiguous: two or more
 * films pass and neither the saga nor the year settles it.
 */
export type AlbumMatch = { found: 'film'; film: EntityItem } | { found: 'no-year' | 'no-film' | 'own-film' | 'ambiguous'; films?: EntityItem[] }

// Stores shorten a film's «Part 1» to «Pt. 1» («The Hunger Games: Mockingjay, Pt. 1»)
const spelledOut = (text: string) => text.replace(/\bpt\b\.?/gi, 'Part')

const namedAfter = (album: string, film: EntityItem) => {
	const { title, original, year } = filmOf(film)
	return namedOnlyAfterFilm(spelledOut(album), { title: spelledOut(title), ...(original ? { original: spelledOut(original) } : {}), year })
}

/** The bank film an album of `source`'s belongs to, from the album's name and release year */
export function matchAlbum(album: { name: string; released?: number }, source: EntityItem, films: EntityItem[]): AlbumMatch {
	if (!album.released) return { found: 'no-year' }
	const released = album.released
	const named = films.filter((film) => film.year && namedAfter(album.name, film))
	const withAlbum = named.filter((film) => (film.year as number) >= released - YEARS_BEFORE_ALBUM && (film.year as number) <= released + YEARS_AFTER_ALBUM)
	if (withAlbum.some((film) => film.id === source.id)) return { found: 'own-film' }
	if (!withAlbum.length) return { found: 'no-film' }
	if (withAlbum.length === 1) return { found: 'film', film: withAlbum[0] }
	const saga = sagaOf(source)
	const sameSaga = saga ? withAlbum.filter((film) => sagaOf(film) === saga) : []
	const left = sameSaga.length ? sameSaga : withAlbum
	if (left.length === 1) return { found: 'film', film: left[0] }
	// The closest year at or before the album's, then the year after it: an album follows its film
	const gap = (film: EntityItem) => {
		const years = released - (film.year as number)
		return years >= 0 ? years : YEARS_BEFORE_ALBUM + 1
	}
	const closest = Math.min(...left.map(gap))
	const best = left.filter((film) => gap(film) === closest)
	return best.length === 1 ? { found: 'film', film: best[0] } : { found: 'ambiguous', films: best }
}

/**
 * move: copied to the film; already: the film has that track (same provider id) under any status, so only
 * the source is marked; full: the film keeps `MAX_FILM_TRACKS` playable tracks already
 */
export interface RehomeTrack {
	question: Question
	outcome: 'move' | 'already' | 'full'
}

export interface RehomeAlbum {
	name: string
	released?: number
	match: AlbumMatch
	/** Empty unless the album matched a film */
	tracks: RehomeTrack[]
	/** The tracks it switched off, moved or not */
	count: number
}

export interface RehomeFilm {
	film: EntityItem
	albums: RehomeAlbum[]
}

const trackIdOf = (question: Question) => (question.body.kind === QuestionKind.Audio ? `${question.body.track.provider}:${question.body.track.id}` : '')

/**
 * The plan for the whole bank: each film with switched-off tracks (in id order), its albums in the order
 * of their first track, and what becomes of each track. `released` gives each album's release year by
 * name. A film's cap counts its own playable tracks and every track planned for it so far, so two films
 * moving tracks to the same one never take it past the cap.
 */
export function planRehome(bank: { entities: EntityItem[]; questions: Question[] }, released: Map<string, number | undefined>): RehomeFilm[] {
	const films = bank.entities.filter((entity) => entity.id.startsWith('film:'))
	const byAbout = new Map<string, Question[]>()
	for (const question of bank.questions) byAbout.set(question.about, [...(byAbout.get(question.about) ?? []), question])
	const kept = new Map<string, number>()
	const known = new Map<string, Set<string>>()
	const keptBy = (about: string) => kept.get(about) ?? storedTracks(byAbout.get(about) ?? []).filter((track) => !offAlbum(track)).length
	const knownBy = (about: string) =>
		known.get(about) ?? new Set((byAbout.get(about) ?? []).filter((question) => question.type === QuestionType.Soundtrack && question.status !== QuestionStatus.Deleted).map(trackIdOf))

	const plan: RehomeFilm[] = []
	const sources = films.filter((film) => (byAbout.get(film.id) ?? []).some(switchedOff)).sort((a, b) => filmOf(a).id - filmOf(b).id)
	for (const source of sources) {
		const albums: RehomeAlbum[] = []
		const off = (byAbout.get(source.id) ?? []).filter(switchedOff).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
		for (const question of off) {
			const name = question.body.kind === QuestionKind.Audio ? (question.body.track.album ?? '') : ''
			let album = albums.find((other) => other.name === name)
			if (!album) {
				const year = released.get(name)
				album = { name, ...(year ? { released: year } : {}), match: matchAlbum({ name, released: year }, source, films), tracks: [], count: 0 }
				albums.push(album)
			}
			album.count++
			if (album.match.found !== 'film') continue
			const target = album.match.film.id
			const ids = knownBy(target)
			known.set(target, ids)
			const count = keptBy(target)
			kept.set(target, count)
			const id = trackIdOf(question)
			if (ids.has(id)) album.tracks.push({ question, outcome: 'already' })
			else if (count >= MAX_FILM_TRACKS) album.tracks.push({ question, outcome: 'full' })
			else {
				album.tracks.push({ question, outcome: 'move' })
				ids.add(id)
				kept.set(target, count + 1)
			}
		}
		plan.push({ film: source, albums })
	}
	return plan
}

/** The stored track as the provider gave it, to keep it again under another film */
function trackOf(question: Question): SoundtrackTrack {
	if (question.body.kind !== QuestionKind.Audio) throw new Error(`${question.id} is not a soundtrack track`)
	const { track } = question.body
	if (!track.preview) throw new Error(`${question.id} has no preview`)
	return {
		provider: 'itunes',
		id: track.id,
		title: track.title,
		artist: track.artist,
		album: track.album ?? '',
		previewUrl: track.preview,
		link: track.link ?? '',
		...(track.artwork ? { artwork: track.artwork } : {}),
	}
}

export interface RehomeDeps {
	store: Pick<BankStore, 'putQuestion'>
	newId(): string
	now(): Date
}

export interface RehomeResult {
	film: string
	moved: number
	/** Marked as moved without a copy: the film had the track already */
	already: number
	/** Left switched off where they were: past the film's cap */
	full: number
}

/**
 * Carries out one film's plan. A moved track is kept again under its film as a new track, the way the
 * first lookup keeps one (`soundtrackQuestion`): no fame, no album verdict and no votes, so it never
 * plays until it is judged for its own film, as every new track. The source track is hidden with
 * `movedTo`, so it leaves the scans, and the copy keeps `movedFrom`. The copy is put first: a run cut off
 * in between leaves the source as it was, and the next run finds the copy and only marks the source.
 */
export async function applyRehome(film: RehomeFilm, deps: RehomeDeps): Promise<RehomeResult> {
	const result: RehomeResult = { film: film.film.id, moved: 0, already: 0, full: 0 }
	for (const album of film.albums) {
		if (album.match.found !== 'film') continue
		const target = album.match.film
		for (const { question, outcome } of album.tracks) {
			if (outcome === 'full') {
				result.full++
				continue
			}
			const at = deps.now().toISOString()
			// A false put is the same content under the film already (fingerprint.ts): only the source is marked then
			const copied = outcome === 'move' && (await deps.store.putQuestion({ ...soundtrackQuestion(filmOf(target), trackOf(question), deps), movedFrom: question.about }))
			if (copied) result.moved++
			else result.already++
			await deps.store.putQuestion({ ...question, status: QuestionStatus.Hidden, movedTo: target.id, updatedAt: at })
		}
	}
	return result
}

/** The year the album's store page gives for it, from the album id in a track's link; undefined when it has none or the store no longer lists it */
export async function albumReleased(link: string, get: Get): Promise<number | undefined> {
	const id = collectionIdOf(link)
	if (!id) return undefined
	const results = await itunesResults(get, itunesLookupUrl(id))
	const year = Number(results.find((result) => result.wrapperType === 'collection')?.releaseDate?.slice(0, 4))
	return year || undefined
}
