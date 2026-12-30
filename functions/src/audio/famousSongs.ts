// The famous songs a film's kept tracks miss. The ranking in itunesSelect.ts picks from what a search for
// the film's soundtrack returns, so a score album can keep three cues and no hit: Titanic kept James
// Horner's and no «My Heart Will Go On», Rocky no «Gonna Fly Now». So the film's own album is looked up on
// iTunes first (`filmAlbum`), checked to be the film's own and not a namesake's (albumCheck.ts), and
// Haiku picks its famous pieces by number from that tracklist: a pick is a real track of the album, never
// a name to search. Haiku may also name up to two famous songs
// the album lacks (a hit released on its own single); only those are searched by song and artist and kept
// when the film's own album has them (`pickFamousSong`). With no album found, only that second path is
// left. What is found is kept as new soundtrack questions, and the film's tracks are then judged again
// together (iconicPick.ts), so the new ones get a fame against the old. A track an admin set by hand is
// never touched. Run once over the bank by `npm run quiz:soundtracks-famous`.

import type { FamousPicks, FamousSong } from '../quiz/outputs.js'
import { type RouterDeps, runTask } from '../quiz/router.js'
import { dayOf, handlePause, type StopReason } from '../quiz/spend.js'
import type { BankStore } from '../quiz/store.js'
import { QuizTask, TASKS } from '../quiz/tasks.js'
import { addUsage, emptyUsage, estimateCostUsd, mergeUsage, type Usage } from '../quiz/usage.js'
import { type AlbumCheck, type AlbumVerdict, albumFilmOf, albumMark, checkAlbums } from './albumCheck.js'
import { type BankFilm, offAlbum, soundtrackQuestion, storedTracks } from './bank.js'
import { estimateFameCostUsd, type FameVerdict, judgeTrackFame } from './iconicPick.js'
import { type FilmAlbum, filmAlbum, type Get, itunesResults } from './itunes.js'
import { itunesSearchUrl, pickFamousSong, samePiece } from './itunesSelect.js'
import type { SoundtrackTrack } from './port.js'

/** The playable tracks a film may keep, the old and the added together: enough for two or three hits and their cues */
export const MAX_FILM_TRACKS = 6

/**
 * The least fame a famous song needs to be added, picked from the album or named off it. A prod sample on
 * 2026-12-29 added fame-1 album picks (Titanic «The Sinking», The Dark Knight «I Am the Batman») that the
 * fame call right after judged 0, so they took places of the film's few under the cap and were never played.
 */
export const MIN_FAMOUS_FAME = 2

/**
 * added: songs stored; sampled: songs found but only printed; none: nothing new found; already: searched
 * with today's prompt; full: the film keeps the most tracks already, so nothing is asked; invalid: the
 * answer broke the schema, so nothing was looked up; failed: the model call or an iTunes request failed
 */
export type FamousOutcome = 'added' | 'sampled' | 'none' | 'already' | 'no-tracks' | 'full' | 'invalid' | 'failed'

/**
 * What became of a famous song: picked from the album's list (`album`) or named off it and searched
 * (`search`); then added, not on the film's album, already stored, past the cap, or skipped for a fame
 * under `MIN_FAMOUS_FAME` (reported, never stored nor searched)
 */
export interface NamedSong extends FamousSong {
	from: 'album' | 'search'
	fame: number
	reason: string
	found: 'added' | 'not-found' | 'duplicate' | 'over-cap' | 'skipped'
	track?: SoundtrackTrack
}

/** Pieces of the album shown to the model: a long album (a musical, a double score) is cut, its famous pieces are seldom last */
export const ALBUM_LIST_MAX = 40

export interface FamousResult {
	film: number
	outcome: FamousOutcome
	/** The film's album found in the store, and whether it is the film's own (albumCheck.ts; null: left unjudged, so listed) */
	album?: { name: string; artist: string; released?: number; verdict: AlbumVerdict | null }
	songs?: NamedSong[]
	/** The fame of the film's tracks once the found songs are among them */
	verdicts?: FameVerdict[]
	error?: string
}

export interface FamousSummary {
	results: FamousResult[]
	usage: Usage
	/** Why the run ended early: the kill switch, the month's budget or a provider limit */
	stopped?: StopReason | 'disabled'
}

export interface FamousDeps {
	store: Pick<BankStore, 'entity' | 'putEntity' | 'questions' | 'putQuestion' | 'recordSpend' | 'setPausedUntil'>
	router: RouterDeps
	/** iTunes, paced by the caller */
	get: Get
	newId(): string
	now(): Date
}

export interface FamousOptions {
	/** False for a sample: the model and iTunes are asked and the result returned, but nothing is written, not even the cost */
	write: boolean
	/** Search again a film already searched with today's prompt */
	redo?: boolean
	/** Called as each film is done, so a run of hours can show its progress instead of staying silent */
	onResult?: (result: FamousResult) => void
}

/** The prompt the films are searched with now: a film searched with an older one is searched again */
export const famousPrompt = () => TASKS[QuizTask.SoundtrackFamous].prompt

/** Whether a film is searched on this run: with `redo` always, else when it wasn't with today's prompt */
export const needsFamousSearch = (mark: { prompt: string } | undefined, options: { redo?: boolean } = {}) => !!options.redo || mark?.prompt !== famousPrompt()

/**
 * Asks the model for each film's famous songs and keeps the ones iTunes confirms, in order. A film with no
 * kept track, a full one, or one already searched costs no call. A written run books every call on the
 * film and the day, and marks the film searched unless the answer was invalid or a call failed, so those
 * are tried again; the kill switch, the month's budget and a provider pause end the run (router.ts).
 */
export async function addFamousSongs(films: BankFilm[], deps: FamousDeps, options: FamousOptions): Promise<FamousSummary> {
	const summary: FamousSummary = { results: [], usage: emptyUsage() }
	const record = (result: FamousResult) => {
		summary.results.push(result)
		options.onResult?.(result)
	}
	for (const film of films) {
		const about = `film:${film.id}`
		const entity = await deps.store.entity(about)
		if (!needsFamousSearch(entity?.famousSearch, options)) {
			record({ film: film.id, outcome: 'already' })
			continue
		}
		const questions = await deps.store.questions(about)
		const stored = storedTracks(questions)
		if (!stored.length) {
			record({ film: film.id, outcome: 'no-tracks' })
			continue
		}
		// A track of another film's album is not the film's: it neither counts towards the cap nor is shown as kept
		const tracks = stored.filter((track) => !offAlbum(track))
		if (tracks.length >= MAX_FILM_TRACKS) {
			record({ film: film.id, outcome: 'full' })
			continue
		}
		// The album first: free, and what the model picks from. A failure here costs no call.
		let album: FilmAlbum | null
		try {
			album = await filmAlbum(deps.get, film)
		} catch (error) {
			record({ film: film.id, outcome: 'failed', error: error instanceof Error ? error.message : String(error) })
			continue
		}
		let check: AlbumCheck | null = null
		let result: Awaited<ReturnType<typeof runTask<QuizTask.SoundtrackFamous>>>
		let listed: SoundtrackTrack[] = []
		const known = knownPieces(questions)
		try {
			// The album search goes by title, so it may find a namesake's or a remake's album: checked before anything is picked from it
			if (album) {
				check = await checkAlbums(
					await albumFilmOf(film, entity, deps.store),
					[{ name: album.name, artist: album.artist, ...(album.released ? { released: album.released } : {}), tracks: album.tracks.map((track) => track.title) }],
					deps.router,
				)
				if (check.problem === 'disabled') {
					summary.stopped = 'disabled'
					break
				}
				summary.usage = mergeUsage(summary.usage, check.usage)
				const costUsd = estimateCostUsd(check.usage)
				if (options.write && costUsd > 0) await deps.store.recordSpend({ entity: about, day: dayOf(deps.now()), costUsd, questions: 0 })
			}
			const ownAlbum = album && check?.verdicts[0]?.belongs !== false ? album.tracks : []
			listed = ownAlbum.filter((track) => !isKnown(known, track)).slice(0, ALBUM_LIST_MAX)
			const vars = {
				title: film.title,
				original: film.original ?? film.title,
				year: String(film.year),
				tracks: tracks.length ? tracks.map((track) => `- ${track.track.title}`).join('\n') : '(none)',
				listed: listed.length ? listed.map((track, i) => `${i + 1}. «${track.title}» — ${track.artist}`).join('\n') : '(no album of the film in the store)',
			}
			result = await runTask(QuizTask.SoundtrackFamous, vars, deps.router, listed.length)
		} catch (error) {
			const stopped = await handlePause(error, deps.store, deps.now())
			if (!stopped) throw error
			summary.stopped = stopped
			break
		}
		if (!result.ok) {
			if (result.reason === 'disabled') {
				summary.stopped = 'disabled'
				break
			}
			record({ film: film.id, outcome: result.reason === 'invalid' ? 'invalid' : 'failed' })
			continue
		}
		summary.usage = addUsage(summary.usage, result)
		if (options.write) await deps.store.recordSpend({ entity: about, day: dayOf(deps.now()), costUsd: estimateCostUsd(addUsage(emptyUsage(), result)), questions: 0 })

		let songs: NamedSong[]
		try {
			songs = await findSongs(film, result.output, listed, known, tracks.length, deps.get)
		} catch (error) {
			record({ film: film.id, outcome: 'failed', error: error instanceof Error ? error.message : String(error) })
			continue
		}
		const added = songs.filter((song) => song.found === 'added')
		// A pick from the album carries the album's verdict, so the album check doesn't ask about it again;
		// a song found by search is on an album nobody checked yet
		const albumVerdict = check?.verdicts[0]
		const newQuestions = added.map((song) => ({
			...soundtrackQuestion(film, song.track as SoundtrackTrack, deps),
			...(song.from === 'album' && albumVerdict ? { albumCheck: albumMark(albumVerdict, deps.now().toISOString()) } : {}),
		}))
		let verdicts: FameVerdict[] | undefined
		if (newQuestions.length) {
			if (options.write) for (const question of newQuestions) await deps.store.putQuestion(question)
			// A sample judges the tracks as they would be, from a store that holds the found songs too and writes nothing
			const store = options.write ? deps.store : { ...deps.store, questions: async () => [...questions, ...newQuestions] }
			const fame = await judgeTrackFame([film], { store, router: deps.router, now: deps.now }, { write: options.write, redo: true })
			summary.usage = mergeUsage(summary.usage, fame.usage)
			verdicts = fame.results[0]?.verdicts
			if (fame.stopped) summary.stopped = fame.stopped
		}
		if (options.write && entity) await deps.store.putEntity({ ...entity, famousSearch: { prompt: result.prompt, at: deps.now().toISOString() } })
		const outcome: FamousOutcome = !added.length ? 'none' : options.write ? 'added' : 'sampled'
		const albumResult = album && { name: album.name, artist: album.artist, ...(album.released ? { released: album.released } : {}), verdict: check?.verdicts[0] ?? null }
		record({ film: film.id, outcome, ...(albumResult ? { album: albumResult } : {}), songs, ...(verdicts ? { verdicts } : {}) })
		if (summary.stopped) break
	}
	return summary
}

type Known = { id: string; title: string }[]

/** Every soundtrack track stored for the film, any status: a track an admin hid stays hidden, not added again */
function knownPieces(questions: Awaited<ReturnType<BankStore['questions']>>): Known {
	const known: Known = []
	for (const question of questions) if (question.body.kind === 'audio') known.push({ id: question.body.track.id, title: question.body.track.title })
	return known
}

const isKnown = (known: Known, track: { id: string; title: string }) => known.some((other) => other.id === track.id || samePiece(other.title, track.title))

/**
 * What becomes of each famous song, the album's picks first (best known first), then the ones named off
 * the list. A song under the minimum fame is skipped and doesn't count towards the cap. A pick is the
 * album's own track, so it needs no search. A named one past the cap is not
 * searched; one iTunes has on no album of the film is not found; one stored already, by its iTunes id or
 * as the same piece, or found twice, is a duplicate.
 */
async function findSongs(film: BankFilm, picks: FamousPicks, listed: SoundtrackTrack[], known: Known, kept: number, get: Get): Promise<NamedSong[]> {
	const songs: NamedSong[] = []
	let count = kept
	const take = (song: Omit<NamedSong, 'found' | 'track'>, track: SoundtrackTrack) => {
		if (isKnown(known, track)) return songs.push({ ...song, found: 'duplicate' })
		known.push({ id: track.id, title: track.title })
		count++
		songs.push({ ...song, found: 'added', track })
	}
	// A stable sort: equally famous picks keep the model's order
	for (const pick of [...picks.listed].sort((a, b) => b.fame - a.fame)) {
		const track = listed[pick.index]
		const song = { from: 'album' as const, title: track.title, artist: track.artist, fame: pick.fame, reason: pick.reason }
		if (song.fame < MIN_FAMOUS_FAME) songs.push({ ...song, found: 'skipped' })
		else if (count >= MAX_FILM_TRACKS) songs.push({ ...song, found: 'over-cap' })
		else take(song, track)
	}
	for (const other of picks.others) {
		const song = { from: 'search' as const, ...other }
		if (song.fame < MIN_FAMOUS_FAME) {
			songs.push({ ...song, found: 'skipped' })
			continue
		}
		if (count >= MAX_FILM_TRACKS) {
			songs.push({ ...song, found: 'over-cap' })
			continue
		}
		const track = pickFamousSong(await itunesResults(get, itunesSearchUrl(`${other.title} ${other.artist}`)), film, other)
		if (track) take(song, track)
		else songs.push({ ...song, found: 'not-found' })
	}
	return songs
}

/**
 * A guess before a run, per film: the songs call (the prompt and an album of about 20 pieces, about 1,100
 * tokens in; a few picks with reasons, about 250 out) and the fame call after it (as `estimateFameCostUsd`)
 */
export function estimateFamousCostUsd(films: number): number {
	const { model } = TASKS[QuizTask.SoundtrackFamous]
	return estimateCostUsd({ models: { [model]: { inputTokens: films * 1_100, outputTokens: films * 250 } }, searches: 0 }) + estimateFameCostUsd(films)
}
