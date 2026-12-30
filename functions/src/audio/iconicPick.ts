// The model's verdict on how recognisable each of a film's kept soundtrack tracks is. The ranking in
// itunesSelect.ts can't tell a film's famous theme from a minor cue; Haiku can, from the names. It gets
// the film and its kept tracks (name, artist, album) and rates each one 0–3: 0 is never played, and the
// game draws among the rest by fame (bank.ts, `drawStoredTrack`). The fame is kept on each track's
// question; a track an admin set by hand (`manual`) is never sent nor overwritten. Run once over the
// bank by `npm run quiz:soundtracks-pick`.

import type { Question } from '../quiz/model.js'
import type { TrackFame } from '../quiz/outputs.js'
import { type RouterDeps, runTask } from '../quiz/router.js'
import { dayOf, handlePause, type StopReason } from '../quiz/spend.js'
import type { BankStore } from '../quiz/store.js'
import { QuizTask, TASKS } from '../quiz/tasks.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from '../quiz/usage.js'
import { type BankFilm, offAlbum, type StoredTrack, storedTracks } from './bank.js'

/**
 * judged: verdicts stored; sampled: verdicts only printed (a sample run writes nothing); already: every
 * track was judged with today's prompt; manual: an admin set every track by hand; invalid: the answer did
 * not give one 0–3 per track, so nothing was kept; failed: the model call failed; off: every track that
 * isn't manual is on another film's album (albumCheck.ts), so none needs a fame
 */
export type FameOutcome = 'judged' | 'sampled' | 'already' | 'manual' | 'off' | 'no-tracks' | 'invalid' | 'failed'

export interface FameVerdict extends TrackFame {
	/** The track's question */
	id: string
	title: string
	artist: string
}

export interface FameResult {
	film: number
	outcome: FameOutcome
	verdicts?: FameVerdict[]
}

export interface FameSummary {
	results: FameResult[]
	usage: Usage
	/** Why the run ended early: the kill switch, the month's budget or a provider limit */
	stopped?: StopReason | 'disabled'
}

export interface FameDeps {
	store: Pick<BankStore, 'questions' | 'putQuestion' | 'recordSpend' | 'setPausedUntil'>
	router: RouterDeps
	now(): Date
}

export interface FameOptions {
	/** False for a sample: the model is asked and its verdicts returned, but nothing is written, not even the cost */
	write: boolean
	/** Judge again tracks already judged with today's prompt (never a manual one) */
	redo?: boolean
	/** Called as each film is done, so a long run can show its progress instead of staying silent */
	onResult?: (result: FameResult) => void
}

/** What says whether a track still needs a verdict, as a stored question or a scanned item has it */
export interface FameMarks {
	fame?: number
	prompt?: string
	manual?: boolean
}

/** The prompt the verdicts are judged with now: a verdict from an older one is judged again */
export const famePrompt = () => TASKS[QuizTask.SoundtrackPick].prompt

/** Whether a track gets a verdict on this run: never a manual one; with `redo` every other; else one not judged with today's prompt */
export function needsFame(track: FameMarks, options: { redo?: boolean } = {}): boolean {
	if (track.manual) return false
	return !!options.redo || track.fame === undefined || track.prompt !== famePrompt()
}

const trackLine = (track: StoredTrack, i: number) => `${i + 1}. «${track.track.title}» — ${track.track.artist}${track.track.album ? ` — ${track.track.album}` : ''}`

/**
 * Asks the model for the fame of each film's kept tracks, in order. A film whose tracks need no verdict
 * costs no call. A written run books every call's cost on the film and the day, as the pipeline's runs
 * are; the kill switch, the month's budget and a provider pause end the run (router.ts).
 */
export async function judgeTrackFame(films: BankFilm[], deps: FameDeps, options: FameOptions): Promise<FameSummary> {
	const summary: FameSummary = { results: [], usage: emptyUsage() }
	const record = (result: FameResult) => {
		summary.results.push(result)
		options.onResult?.(result)
	}
	for (const film of films) {
		const about = `film:${film.id}`
		const questions = await deps.store.questions(about)
		const tracks = storedTracks(questions)
		if (!tracks.length) {
			record({ film: film.id, outcome: 'no-tracks' })
			continue
		}
		const byId = new Map(questions.map((question) => [question.id, question]))
		// A track of another film's album never plays, so it gets no fame and doesn't weigh on the others'
		const unset = tracks.filter((track) => !track.manual && !offAlbum(track))
		if (!unset.length) {
			record({ film: film.id, outcome: tracks.some(offAlbum) ? 'off' : 'manual' })
			continue
		}
		if (!unset.some((track) => needsFame(byId.get(track.id) as Question, options))) {
			record({ film: film.id, outcome: 'already' })
			continue
		}
		// Every track that isn't manual, judged together: the fame is relative to the film's other pieces
		const vars = { title: film.title, original: film.original ?? film.title, year: String(film.year), tracks: unset.map(trackLine).join('\n') }
		let result: Awaited<ReturnType<typeof runTask<QuizTask.SoundtrackPick>>>
		try {
			result = await runTask(QuizTask.SoundtrackPick, vars, deps.router, unset.length)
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
		const verdicts = result.output.map((verdict, i) => ({ id: unset[i].id, title: unset[i].track.title, artist: unset[i].track.artist, ...verdict }))
		if (options.write) {
			const at = deps.now().toISOString()
			for (const verdict of verdicts) {
				const question = byId.get(verdict.id) as Question
				await deps.store.putQuestion({ ...question, fame: verdict.fame, fameReason: verdict.reason, fameAt: at, model: result.model, prompt: result.prompt, updatedAt: at })
			}
			await deps.store.recordSpend({ entity: about, day: dayOf(deps.now()), costUsd: estimateCostUsd(addUsage(emptyUsage(), result)), questions: 0 })
		}
		record({ film: film.id, outcome: options.write ? 'judged' : 'sampled', verdicts })
	}
	return summary
}

/** A guess before a run: the prompt and up to three tracks are about 700 tokens in, three verdicts about 200 out */
export function estimateFameCostUsd(films: number): number {
	const { model } = TASKS[QuizTask.SoundtrackPick]
	return estimateCostUsd({ models: { [model]: { inputTokens: films * 700, outputTokens: films * 200 } }, searches: 0 })
}
