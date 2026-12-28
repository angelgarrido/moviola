// Fixes the track a film already kept in the bank plays, after the choice of track got better
// (`npm run quiz:soundtracks-rerank`). The game plays the kept track that ranks first (`pickStoredTrack`),
// and among plain pieces that is the one kept first; so moving a track ahead only needs an earlier
// `createdAt`. Pure: the script asks iTunes and writes what this returns.
import type { Question } from '../quiz/model.js'
import { type BankFilm, pickStoredTrack, soundtrackQuestion, storedTracks } from './bank.js'
import type { SoundtrackTrack } from './port.js'

/**
 * The question to write so the film plays `fresh[0]` (the provider's best under today's rules), or
 * null when it already does, or there is nothing to fix. A kept track is moved ahead by giving it a
 * time just before the earliest kept one; one never kept is added with that time.
 */
export function rerankStored(film: BankFilm, questions: Question[], fresh: SoundtrackTrack[], deps: { newId: () => string; now: () => Date }): { question: Question; isNew: boolean } | null {
	const tracks = storedTracks(questions)
	const best = fresh[0]
	const playing = pickStoredTrack(tracks)
	if (!best || !playing || playing.track.id === best.id) return null
	const earliest = Math.min(...tracks.map((track) => Date.parse(track.createdAt)))
	const createdAt = new Date(earliest - 1).toISOString()
	const kept = questions.find((question) => tracks.some((track) => track.id === question.id && track.track.id === best.id))
	if (kept) return { question: { ...kept, createdAt }, isNew: false }
	return { question: { ...soundtrackQuestion(film, best, deps), createdAt }, isNew: true }
}
