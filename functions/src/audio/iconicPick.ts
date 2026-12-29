// The model's pick of a film's most iconic soundtrack track. The ranking in itunesSelect.ts can't tell a
// film's famous theme from a minor cue when iTunes ranks them alike; Haiku can, from the names. It gets
// the store's candidates (already free of giveaways and covers) and may only choose one of them by
// number, or say none is from the film. The pick is kept on the track's question and played first, until
// the players vote it down (bank.ts). Run once over the bank by `npm run quiz:soundtracks-pick`.

import type { Question } from '../quiz/model.js'
import { type RouterDeps, runTask } from '../quiz/router.js'
import { dayOf, handlePause, type StopReason } from '../quiz/spend.js'
import type { BankStore } from '../quiz/store.js'
import { QuizTask, TASKS } from '../quiz/tasks.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from '../quiz/usage.js'
import { type BankFilm, soundtrackQuestion, storedTracks } from './bank.js'
import type { AudioProvider, SoundtrackTrack } from './port.js'

/** Candidates shown to the model: enough to hold the famous piece, few enough to keep the call small */
export const PICK_CANDIDATES = 15

export type PickOutcome = 'picked' | 'already' | 'none' | 'no-tracks' | 'invalid' | 'failed'

export interface PickResult {
	film: number
	outcome: PickOutcome
	/** The picked track's name */
	title?: string
	/** The model's reason, for a pick or for none */
	reason?: string
}

export interface PickSummary {
	results: PickResult[]
	usage: Usage
	/** Why the run ended early: the kill switch, the month's budget or a provider limit */
	stopped?: StopReason | 'disabled'
}

export interface PickDeps {
	store: Pick<BankStore, 'questions' | 'putQuestion' | 'recordSpend' | 'setPausedUntil'>
	audio: AudioProvider
	router: RouterDeps
	newId(): string
	now(): Date
}

const candidateLine = (track: SoundtrackTrack, i: number) => `${i + 1}. «${track.title}» — ${track.artist} — ${track.album}${track.trackNumber ? ` — track ${track.trackNumber}` : ''}`

/** The question to write for the pick: the kept one marked, or a new one when it was never kept */
function pickedQuestion(film: BankFilm, questions: Question[], track: SoundtrackTrack, pick: { model: string; prompt: string; reason: string }, deps: Pick<PickDeps, 'newId' | 'now'>): Question {
	const kept = questions.find((question) => storedTracks([question]).some((stored) => stored.track.id === track.id))
	const marks = { pickedBy: 'llm' as const, model: pick.model, prompt: pick.prompt, pickReason: pick.reason }
	if (kept) return { ...kept, ...marks, updatedAt: deps.now().toISOString() }
	return { ...soundtrackQuestion(film, track, deps), ...marks }
}

/**
 * Asks the model for each film's iconic track, in order. A film that already has a pick, or whose
 * lookup finds nothing, costs no call. Every call's cost is booked on the film and the day, as the
 * pipeline's runs are; the kill switch, the month's budget and a provider pause end the run (router.ts).
 */
export async function pickIconicTracks(films: BankFilm[], deps: PickDeps): Promise<PickSummary> {
	const summary: PickSummary = { results: [], usage: emptyUsage() }
	for (const film of films) {
		const about = `film:${film.id}`
		const questions = await deps.store.questions(about)
		if (storedTracks(questions).some((track) => track.picked)) {
			summary.results.push({ film: film.id, outcome: 'already' })
			continue
		}
		const candidates = (await deps.audio.soundtracks(film)).slice(0, PICK_CANDIDATES)
		if (!candidates.length) {
			summary.results.push({ film: film.id, outcome: 'no-tracks' })
			continue
		}
		const vars = { title: film.title, original: film.original ?? film.title, year: String(film.year), candidates: candidates.map(candidateLine).join('\n') }
		let result: Awaited<ReturnType<typeof runTask<QuizTask.SoundtrackPick>>>
		try {
			result = await runTask(QuizTask.SoundtrackPick, vars, deps.router, candidates.length)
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
		const usage = addUsage(emptyUsage(), result)
		summary.usage = addUsage(summary.usage, result)
		const { track: index, reason } = result.output
		const track = index === null ? null : candidates[index]
		if (track) await deps.store.putQuestion(pickedQuestion(film, questions, track, { model: result.model, prompt: result.prompt, reason }, deps))
		const isNew = !!track && !questions.some((question) => storedTracks([question]).some((stored) => stored.track.id === track.id))
		await deps.store.recordSpend({ entity: about, day: dayOf(deps.now()), costUsd: estimateCostUsd(usage), questions: isNew ? 1 : 0 })
		summary.results.push(track ? { film: film.id, outcome: 'picked', title: track.title, reason } : { film: film.id, outcome: 'none', reason })
	}
	return summary
}

/** A guess before a run: the prompt and 15 candidates are about 1,500 tokens in, the answer about 100 out */
export function estimatePickCostUsd(films: number): number {
	const { model } = TASKS[QuizTask.SoundtrackPick]
	return estimateCostUsd({ models: { [model]: { inputTokens: films * 1_500, outputTokens: films * 100 } }, searches: 0 })
}
