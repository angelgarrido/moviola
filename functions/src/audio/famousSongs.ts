// The famous songs a film's kept tracks miss. The ranking in itunesSelect.ts picks from what a search for
// the film's soundtrack returns, so a score album can keep three cues and no hit: Titanic kept James
// Horner's and no «My Heart Will Go On», Rocky no «Gonna Fly Now». Haiku names up to three of the film's
// best-known songs; each is searched on iTunes by song and artist and kept only when the film's own album
// has it (`pickFamousSong`), as a new soundtrack question. The film's tracks are then judged again
// together (iconicPick.ts), so the new ones get a fame against the old. A track an admin set by hand is
// never touched. Run once over the bank by `npm run quiz:soundtracks-famous`.

import type { FamousSong } from '../quiz/outputs.js'
import { type RouterDeps, runTask } from '../quiz/router.js'
import { dayOf, handlePause, type StopReason } from '../quiz/spend.js'
import type { BankStore } from '../quiz/store.js'
import { QuizTask, TASKS } from '../quiz/tasks.js'
import { addUsage, emptyUsage, estimateCostUsd, mergeUsage, type Usage } from '../quiz/usage.js'
import { type BankFilm, soundtrackQuestion, storedTracks } from './bank.js'
import { estimateFameCostUsd, type FameVerdict, judgeTrackFame } from './iconicPick.js'
import { type Get, itunesResults } from './itunes.js'
import { itunesSearchUrl, pickFamousSong, samePiece } from './itunesSelect.js'
import type { SoundtrackTrack } from './port.js'

/** The playable tracks a film may keep, the old and the added together: enough for two or three hits and their cues */
export const MAX_FILM_TRACKS = 6

/**
 * added: songs stored; sampled: songs found but only printed; none: nothing new found; already: searched
 * with today's prompt; full: the film keeps the most tracks already, so nothing is asked; invalid: the
 * answer broke the schema, so nothing was looked up; failed: the model call or an iTunes search failed
 */
export type FamousOutcome = 'added' | 'sampled' | 'none' | 'already' | 'no-tracks' | 'full' | 'invalid' | 'failed'

/** What became of a named song: not on the film's album, already stored, or past the cap */
export interface NamedSong extends FamousSong {
	found: 'added' | 'not-found' | 'duplicate' | 'over-cap'
	track?: SoundtrackTrack
}

export interface FamousResult {
	film: number
	outcome: FamousOutcome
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
	for (const film of films) {
		const about = `film:${film.id}`
		const entity = await deps.store.entity(about)
		if (!needsFamousSearch(entity?.famousSearch, options)) {
			summary.results.push({ film: film.id, outcome: 'already' })
			continue
		}
		const questions = await deps.store.questions(about)
		const tracks = storedTracks(questions)
		if (!tracks.length) {
			summary.results.push({ film: film.id, outcome: 'no-tracks' })
			continue
		}
		if (tracks.length >= MAX_FILM_TRACKS) {
			summary.results.push({ film: film.id, outcome: 'full' })
			continue
		}
		const vars = { title: film.title, original: film.original ?? film.title, year: String(film.year), tracks: tracks.map((track) => `- ${track.track.title}`).join('\n') }
		let result: Awaited<ReturnType<typeof runTask<QuizTask.SoundtrackFamous>>>
		try {
			result = await runTask(QuizTask.SoundtrackFamous, vars, deps.router, null)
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
			summary.results.push({ film: film.id, outcome: result.reason === 'invalid' ? 'invalid' : 'failed' })
			continue
		}
		summary.usage = addUsage(summary.usage, result)
		if (options.write) await deps.store.recordSpend({ entity: about, day: dayOf(deps.now()), costUsd: estimateCostUsd(addUsage(emptyUsage(), result)), questions: 0 })

		let songs: NamedSong[]
		try {
			songs = await findSongs(film, result.output, questions, tracks.length, deps.get)
		} catch (error) {
			summary.results.push({ film: film.id, outcome: 'failed', error: error instanceof Error ? error.message : String(error) })
			continue
		}
		const added: SoundtrackTrack[] = []
		for (const song of songs) if (song.found === 'added') added.push(song.track as SoundtrackTrack)
		const newQuestions = added.map((track) => soundtrackQuestion(film, track, deps))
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
		summary.results.push({ film: film.id, outcome, songs, ...(verdicts ? { verdicts } : {}) })
		if (summary.stopped) break
	}
	return summary
}

/**
 * What iTunes says of each named song, in order. A song past the cap is not searched; one that iTunes has
 * on no album of the film is not found; one stored already, by its iTunes id or as the same piece (any
 * status: a track an admin hid stays hidden), or named twice, is a duplicate.
 */
async function findSongs(film: BankFilm, named: FamousSong[], questions: Awaited<ReturnType<BankStore['questions']>>, kept: number, get: Get): Promise<NamedSong[]> {
	const known: { id: string; title: string }[] = []
	for (const question of questions) if (question.body.kind === 'audio') known.push({ id: question.body.track.id, title: question.body.track.title })
	const songs: NamedSong[] = []
	let count = kept
	for (const song of named) {
		if (count >= MAX_FILM_TRACKS) {
			songs.push({ ...song, found: 'over-cap' })
			continue
		}
		const track = pickFamousSong(await itunesResults(get, itunesSearchUrl(`${song.title} ${song.artist}`)), film, song)
		if (!track) {
			songs.push({ ...song, found: 'not-found' })
			continue
		}
		if (known.some((other) => other.id === track.id || samePiece(other.title, track.title))) {
			songs.push({ ...song, found: 'duplicate' })
			continue
		}
		known.push({ id: track.id, title: track.title })
		count++
		songs.push({ ...song, found: 'added', track })
	}
	return songs
}

/** A guess before a run, per film: the songs call (about 600 tokens in, 150 out) and the fame call after it (as `estimateFameCostUsd`) */
export function estimateFamousCostUsd(films: number): number {
	const { model } = TASKS[QuizTask.SoundtrackFamous]
	return estimateCostUsd({ models: { [model]: { inputTokens: films * 600, outputTokens: films * 150 } }, searches: 0 }) + estimateFameCostUsd(films)
}
