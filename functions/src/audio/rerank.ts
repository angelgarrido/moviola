// Fixes the track a film already kept in the bank plays, after the choice of track got better
// (`npm run quiz:soundtracks-rerank`). The game plays the kept track that ranks first (`pickStoredTrack`),
// and among plain pieces that is the one kept first; so moving a track ahead only needs an earlier
// `createdAt`. Pure: the script asks iTunes and writes what this returns.
import type { Question } from '../quiz/model.js'
import { type BankFilm, pickStoredTrack, soundtrackQuestion, storedTracks } from './bank.js'
import { givesTitleAway } from './itunesSelect.js'
import type { SoundtrackTrack } from './port.js'

/**
 * How much higher today's best must score than the track played now before it replaces it. A smaller
 * lead is mostly iTunes' order or a bonus that misfires on some films, and the dry run that changed on
 * every such lead was about half worse changes.
 */
export const RERANK_MARGIN = 2

/**
 * The question to write so the film plays `fresh[0]` (the provider's best under today's rules, with
 * its score), or null when it already does, when it does not beat the track played now by `margin`, or
 * when the track played now is the model's pick, or when there is nothing to fix. `fresh` should hold
 * every candidate, so the track played now is scored too; one it does not hold is replaced only when
 * its name gives the title away under today's rules.
 * A kept track is moved ahead by giving it a time just before the earliest kept one; one never kept is
 * added with that time.
 */
export function rerankStored(
	film: BankFilm,
	questions: Question[],
	fresh: SoundtrackTrack[],
	deps: { newId: () => string; now: () => Date },
	{ margin = RERANK_MARGIN }: { margin?: number } = {},
): { question: Question; isNew: boolean } | null {
	const tracks = storedTracks(questions)
	const best = fresh[0]
	const playing = pickStoredTrack(tracks)
	// The model's pick beats the heuristics; only the players' votes demote it (pickStoredTrack)
	if (!best || !playing || playing.picked || playing.track.id === best.id) return null
	const current = fresh.find((track) => track.id === playing.track.id)
	if (current && (best.score ?? 0) - (current.score ?? 0) < margin) return null
	// Missing from today's 25 results is no reason by itself: only a name that gives the title away is
	if (!current && !givesTitleAway(playing.track.title, playing.track.album, film)) return null
	const earliest = Math.min(...tracks.map((track) => Date.parse(track.createdAt)))
	const createdAt = new Date(earliest - 1).toISOString()
	const kept = questions.find((question) => tracks.some((track) => track.id === question.id && track.track.id === best.id))
	if (kept) return { question: { ...kept, createdAt }, isNew: false }
	return { question: { ...soundtrackQuestion(film, best, deps), createdAt }, isNew: true }
}
