// Whether an album found for a film is that film's own music. The iTunes searches go by title, so they
// sometimes find another film's album: on prod (2026-12-30) Blackmail (1929) kept a 1973 Hindi «Blackmail»,
// Scarface (1932) the 1983 remake's tracks, Spellbound (1945) Netflix's 2024 animated film, Black Panther
// Wakanda Forever's, Sonic Sega's game music. Free code rules decide what the album's name and year make
// clear (itunesSelect.ts, `otherFilmAlbum` and `namedOnlyAfterFilm`); Haiku judges the rest from the
// composer, the decade and the first track names, one call per film for all its open albums. On an
// invalid answer or a failed call nothing is dropped: the album stays as it was and the run reports it.
//
// It runs wherever an album is chosen for a film: on the film's stored tracks, before the nightly job
// judges their fame (newSoundtracks.ts; a track never judged never plays, so this is before any of them
// can play), on the album the famous-songs step lists for the model (famousSongs.ts), and over the bank by
// `npm run quiz:soundtracks-album-check`. A track of another film's album is switched off (`playable:
// false`) and keeps the verdict (`albumCheck`); a track an admin set by hand is never sent nor touched.

import type { Question } from '../quiz/model.js'
import type { AlbumBelongs } from '../quiz/outputs.js'
import { checkStopped, type RouterDeps, runTask } from '../quiz/router.js'
import { dayOf, handlePause, type StopReason } from '../quiz/spend.js'
import type { BankStore, EntityItem } from '../quiz/store.js'
import { QuizTask, TASKS } from '../quiz/tasks.js'
import { addUsage, emptyUsage, estimateCostUsd, mergeUsage, type Usage } from '../quiz/usage.js'
import { type BankFilm, type StoredTrack, storedTracks } from './bank.js'
import { type Get, itunesResults } from './itunes.js'
import { itunesLookupUrl, namedOnlyAfterFilm, otherFilmAlbum } from './itunesSelect.js'
import type { SoundtrackFilm } from './port.js'

/** The film as the check sees it: its titles and year, and what tells it from a namesake */
export interface AlbumFilm extends SoundtrackFilm {
	/** The people TMDB lists for it, the director first when it has one, then the leads */
	people: string[]
	saga?: string
}

/** An album found for the film, as the store lists it */
export interface CandidateAlbum {
	name: string
	artist: string
	/** The year the store released it; missing when the store no longer has it */
	released?: number
	/** Its first track names, in album order */
	tracks: string[]
}

export interface AlbumVerdict extends AlbumBelongs {
	/** Decided by a code rule (free) or by the model */
	by: 'rule' | 'model'
}

/** Tracks of each album shown to the model: enough to tell a score from a namesake's songs */
export const ALBUM_TRACKS_SHOWN = 8

/**
 * The verdict the code rules give for free, or null for the model to judge: another film's when its name
 * says so, the film's own when it is named only after the film and came out with it (the year before, as
 * a score can, the year itself or the next). A later album with the film's name may be a reissue or a
 * namesake, so the model judges it.
 */
export function ruleVerdict(album: CandidateAlbum, film: SoundtrackFilm): AlbumVerdict | null {
	const other = otherFilmAlbum(album.name, album.artist, film)
	if (other) return { belongs: false, reason: `Its name or artist says it is another work’s: ${other}.`, by: 'rule' }
	const withFilm = !!album.released && Math.abs(album.released - film.year) <= 1
	if (withFilm && namedOnlyAfterFilm(album.name, film)) return { belongs: true, reason: 'Named only after the film and released with it.', by: 'rule' }
	return null
}

export interface AlbumCheck {
	/** One per album, in order; null when it stays unjudged (the model failed or was not asked) and so is kept */
	verdicts: (AlbumVerdict | null)[]
	usage: Usage
	/** Why the model gave no verdicts on the open albums */
	problem?: 'invalid' | 'failed' | 'disabled'
}

const albumLine = (album: CandidateAlbum, n: number) =>
	`${n}. «${album.name}» — ${album.artist || 'unknown artist'} — released ${album.released ?? 'unknown'}\n   Tracks: ${
		album.tracks.length
			? album.tracks
					.slice(0, ALBUM_TRACKS_SHOWN)
					.map((name) => `«${name}»`)
					.join(', ')
			: '(none listed)'
	}`

/**
 * The verdict on each album: the code rules first, then one Haiku call for the albums they leave open. A
 * stop (the month's budget, a provider pause) throws QuizPaused from the router, for the caller to end its run.
 */
export async function checkAlbums(film: AlbumFilm, albums: CandidateAlbum[], router: RouterDeps): Promise<AlbumCheck> {
	const verdicts = albums.map((album) => ruleVerdict(album, film))
	const open = verdicts.flatMap((verdict, i) => (verdict ? [] : [i]))
	if (!open.length) return { verdicts, usage: emptyUsage() }
	const vars = {
		title: film.title,
		original: film.original ?? film.title,
		year: String(film.year),
		people: film.people.length ? film.people.join(', ') : '(none listed)',
		saga: film.saga ?? '(none)',
		albums: open.map((at, n) => albumLine(albums[at], n + 1)).join('\n'),
	}
	const result = await runTask(QuizTask.SoundtrackAlbumCheck, vars, router, open.length)
	if (!result.ok) return { verdicts, usage: emptyUsage(), problem: result.reason === 'disabled' ? 'disabled' : result.reason === 'invalid' ? 'invalid' : 'failed' }
	result.output.forEach((verdict, n) => {
		verdicts[open[n]] = { ...verdict, by: 'model' }
	})
	return { verdicts, usage: addUsage(emptyUsage(), result) }
}

/** The film with its people and saga, read from the entities above it */
export async function albumFilmOf(film: BankFilm, entity: EntityItem | null, store: Pick<BankStore, 'entity'>): Promise<AlbumFilm> {
	const people: string[] = []
	let saga: string | undefined
	for (const id of entity?.related ?? []) {
		const related = await store.entity(id)
		if (!related) continue
		if (id.startsWith('person:')) people.push(related.name)
		else if (id.startsWith('saga:')) saga = related.name
	}
	return { title: film.title, ...(film.original ? { original: film.original } : {}), year: film.year, people, ...(saga ? { saga } : {}) }
}

// ── The albums of a film's stored tracks ─

/** The prompt the albums are checked with now: a verdict from an older one is checked again */
export const albumCheckPrompt = () => TASKS[QuizTask.SoundtrackAlbumCheck].prompt

/** Whether a track's album is checked on this run: never a manual one; with `redo` every other; else one not checked with today's prompt */
export function needsAlbumCheck(track: { manual?: boolean; albumCheck?: { prompt: string } }, options: { redo?: boolean } = {}): boolean {
	if (track.manual) return false
	return !!options.redo || track.albumCheck?.prompt !== albumCheckPrompt()
}

/** The album's id in a store link such as https://music.apple.com/es/album/<name>/<id>?i=<track>, or null */
export function collectionIdOf(link: string): number | null {
	const id = /\/album\/[^/]+\/(\d+)/.exec(link)?.[1]
	return id ? Number(id) : null
}

/** What a scan of the bank gives of a soundtrack track, for the script's plan */
export interface ScannedTrack {
	about?: unknown
	manual?: unknown
	albumCheck?: { prompt?: unknown }
	body?: { kind?: unknown; track?: { album?: unknown; artist?: unknown; preview?: unknown } }
}

/**
 * The albums each film has to check (by TMDB id, in id order), from a scan of its active soundtrack
 * tracks: the playable ones (with a preview, as `storedTracks` keeps them) that `needsAlbumCheck` takes,
 * grouped by album name, with how many tracks each has. A film with none is left out.
 */
export function albumsToCheck(rows: ScannedTrack[], options: { redo?: boolean } = {}): Map<string, { name: string; artist: string; tracks: number }[]> {
	const films = new Map<string, { name: string; artist: string; tracks: number }[]>()
	for (const row of rows) {
		if (typeof row.about !== 'string' || !row.about.startsWith('film:') || row.body?.kind !== 'audio' || !row.body.track?.preview) continue
		const prompt = typeof row.albumCheck?.prompt === 'string' ? row.albumCheck.prompt : undefined
		if (!needsAlbumCheck({ manual: !!row.manual, ...(prompt ? { albumCheck: { prompt } } : {}) }, options)) continue
		const id = row.about.slice('film:'.length)
		const name = String(row.body.track.album ?? '')
		const albums = films.get(id) ?? []
		const album = albums.find((other) => other.name === name)
		if (album) album.tracks++
		else albums.push({ name, artist: String(row.body.track.artist ?? ''), tracks: 1 })
		films.set(id, albums)
	}
	return new Map([...films.entries()].sort(([a], [b]) => Number(a) - Number(b)))
}

export interface StoredAlbum {
	name: string
	artist: string
	collectionId: number | null
	tracks: StoredTrack[]
}

/** The stored tracks grouped by album name, each album once in the order its first track comes */
export function storedAlbums(tracks: StoredTrack[]): StoredAlbum[] {
	const albums: StoredAlbum[] = []
	for (const track of tracks) {
		const album = albums.find((other) => other.name === track.track.album)
		if (album) album.tracks.push(track)
		else albums.push({ name: track.track.album, artist: track.track.artist, collectionId: collectionIdOf(track.track.link), tracks: [track] })
	}
	return albums
}

/** The album as the store lists it now (its artist, release year and first tracks), or what the stored tracks say when it no longer does */
async function candidateOf(album: StoredAlbum, get: Get): Promise<CandidateAlbum> {
	const stored: CandidateAlbum = { name: album.name, artist: album.artist, tracks: album.tracks.map((track) => track.track.title) }
	if (!album.collectionId) return stored
	const results = await itunesResults(get, itunesLookupUrl(album.collectionId))
	const row = results.find((result) => result.wrapperType === 'collection')
	if (!row) return stored
	const tracks = results
		.filter((result) => result.wrapperType === 'track' && result.trackName)
		.sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0))
		.map((result) => result.trackName as string)
	const released = Number(row.releaseDate?.slice(0, 4))
	return { name: row.collectionName ?? album.name, artist: row.artistName ?? album.artist, ...(released ? { released } : {}), tracks: tracks.slice(0, ALBUM_TRACKS_SHOWN) }
}

/**
 * checked: verdicts stored; sampled: verdicts only returned; already: no track needs a check (checked
 * with today's prompt, or set by hand); invalid / failed: the model gave no verdict, so the open albums
 * stay as they were and are checked again next run; failed is also an iTunes lookup that failed
 */
export type AlbumCheckOutcome = 'checked' | 'sampled' | 'already' | 'no-tracks' | 'invalid' | 'failed'

export interface StoredAlbumResult {
	film: number
	outcome: AlbumCheckOutcome
	albums?: { album: CandidateAlbum; tracks: number; verdict: AlbumVerdict | null }[]
	error?: string
}

export interface StoredAlbumSummary {
	results: StoredAlbumResult[]
	usage: Usage
	stopped?: StopReason | 'disabled'
}

export interface StoredAlbumDeps {
	store: Pick<BankStore, 'entity' | 'questions' | 'putQuestion' | 'recordSpend' | 'setPausedUntil'>
	router: RouterDeps
	/** iTunes, paced by the caller */
	get: Get
	now(): Date
}

export interface StoredAlbumOptions {
	/** False for a sample: iTunes and the model are asked and the verdicts returned, but nothing is written, not even the cost */
	write: boolean
	redo?: boolean
	onResult?: (result: StoredAlbumResult) => void
}

/**
 * Checks the albums of each film's stored tracks, film after film. The kill switch, the month's budget and
 * a provider pause are read before each film, so a stop asks iTunes for nothing more. A written run marks
 * every track of a decided album with the verdict, switches off those of another film's album (and back
 * on, on a redo that finds it the film's), and books the call on the film and the day.
 */
export async function checkStoredAlbums(films: BankFilm[], deps: StoredAlbumDeps, options: StoredAlbumOptions): Promise<StoredAlbumSummary> {
	const summary: StoredAlbumSummary = { results: [], usage: emptyUsage() }
	const record = (result: StoredAlbumResult) => {
		summary.results.push(result)
		options.onResult?.(result)
	}
	for (const film of films) {
		const about = `film:${film.id}`
		const questions = await deps.store.questions(about)
		const byId = new Map(questions.map((question) => [question.id, question]))
		const kept = storedTracks(questions)
		if (!kept.length) {
			record({ film: film.id, outcome: 'no-tracks' })
			continue
		}
		const albums = storedAlbums(kept.filter((track) => needsAlbumCheck(byId.get(track.id) as Question, options)))
		if (!albums.length) {
			record({ film: film.id, outcome: 'already' })
			continue
		}
		let check: AlbumCheck
		let candidates: CandidateAlbum[]
		try {
			if (!(await deps.router.aiEnabled())) {
				summary.stopped = 'disabled'
				break
			}
			await checkStopped(deps.router)
			try {
				candidates = []
				for (const album of albums) candidates.push(await candidateOf(album, deps.get))
			} catch (error) {
				record({ film: film.id, outcome: 'failed', error: error instanceof Error ? error.message : String(error) })
				continue
			}
			check = await checkAlbums(await albumFilmOf(film, await deps.store.entity(about), deps.store), candidates, deps.router)
		} catch (error) {
			const stopped = await handlePause(error, deps.store, deps.now())
			if (!stopped) throw error
			summary.stopped = stopped
			break
		}
		if (check.problem === 'disabled') {
			summary.stopped = 'disabled'
			break
		}
		summary.usage = mergeUsage(summary.usage, check.usage)
		if (options.write) {
			const at = deps.now().toISOString()
			for (const [i, album] of albums.entries()) {
				const verdict = check.verdicts[i]
				if (!verdict) continue
				for (const track of album.tracks) await deps.store.putQuestion(marked(byId.get(track.id) as Question, verdict, at))
			}
			const costUsd = estimateCostUsd(check.usage)
			if (costUsd > 0) await deps.store.recordSpend({ entity: about, day: dayOf(deps.now()), costUsd, questions: 0 })
		}
		const outcome: AlbumCheckOutcome = check.problem ?? (options.write ? 'checked' : 'sampled')
		record({ film: film.id, outcome, albums: albums.map((album, i) => ({ album: candidates[i], tracks: album.tracks.length, verdict: check.verdicts[i] })) })
	}
	return summary
}

/** What a track keeps of its album's verdict */
export const albumMark = (verdict: AlbumVerdict, at: string): NonNullable<Question['albumCheck']> => ({
	belongs: verdict.belongs,
	reason: verdict.reason,
	by: verdict.by,
	prompt: albumCheckPrompt(),
	at,
})

/** The track with its album's verdict: switched off when the album is another film's, the switch cleared when it is the film's own */
function marked(question: Question, verdict: AlbumVerdict, at: string): Question {
	const { playable: _, ...rest } = question
	return { ...rest, ...(verdict.belongs ? {} : { playable: false }), albumCheck: albumMark(verdict, at), updatedAt: at }
}

/**
 * A guess before a run, per film: the prompt and one or two albums with their first tracks are about 900
 * tokens in, a verdict or two with reasons about 120 out. An upper bound: an album the rules decide costs nothing.
 */
export function estimateAlbumCheckCostUsd(films: number): number {
	const { model } = TASKS[QuizTask.SoundtrackAlbumCheck]
	return estimateCostUsd({ models: { [model]: { inputTokens: films * 900, outputTokens: films * 120 } }, searches: 0 })
}
