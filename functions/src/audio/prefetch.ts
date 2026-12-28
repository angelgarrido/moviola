// Fills the bank with soundtrack tracks ahead of play (`npm run quiz:soundtracks`), so a soundtrack turn
// finds its clip in the bank instead of waiting for iTunes. No model is called: iTunes is free, and the
// pacing lives in the provider it is given. A film that already has a kept track is skipped, so a run
// that stops halfway is simply run again.

import type { BankStore } from '../quiz/store.js'
import { type BankFilm, soundtrackQuestion, storedTracks } from './bank.js'
import type { AudioProvider } from './port.js'

/** The main theme, which is what the game plays, and one or two other pieces kept in case they are wanted */
export const MAX_TRACKS = 3

export interface PrefetchSummary {
	found: { film: number; tracks: number }[]
	already: number[]
	none: number[]
	failed: { film: number; error: string }[]
}

export async function prefetchSoundtracks(
	films: BankFilm[],
	deps: { store: Pick<BankStore, 'questions' | 'putQuestion'>; audio: AudioProvider; newId: () => string; now: () => Date; log?: (line: string) => void },
	options: { dryRun?: boolean } = {},
): Promise<PrefetchSummary> {
	const summary: PrefetchSummary = { found: [], already: [], none: [], failed: [] }
	const log = deps.log ?? (() => {})
	for (const film of films) {
		const name = `film:${film.id} ${film.title}`
		try {
			if (storedTracks(await deps.store.questions(`film:${film.id}`)).length) {
				summary.already.push(film.id)
				continue
			}
			const tracks = (await deps.audio.soundtracks(film)).slice(0, MAX_TRACKS)
			let kept = 0
			for (const track of tracks) if (options.dryRun || (await deps.store.putQuestion(soundtrackQuestion(film, track, deps)))) kept++
			if (kept) summary.found.push({ film: film.id, tracks: kept })
			else summary.none.push(film.id)
			log(`${name}: ${kept ? `${kept} track(s)` : 'none'}`)
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			summary.failed.push({ film: film.id, error: message })
			log(`${name}: failed (${message})`)
		}
	}
	return summary
}
