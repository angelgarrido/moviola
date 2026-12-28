// Soundtrack tracks kept in the question bank, so a film's clip is looked up on the provider once and
// reused after that. Only which track it is (provider, id, names and the provider's links) is kept, never
// the audio: Apple's terms allow streaming previews, not storing them.
import { CreatedBy, Difficulty, Domain, AudioProvider as Provider, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, Topic } from '../quiz/model.js'
import type { BankStore } from '../quiz/store.js'
import type { AudioProvider, SoundtrackFilm, SoundtrackTrack } from './port.js'

/** A film the bank can file a track under: its TMDB id names the entity (`film:<id>`) */
export interface BankFilm extends SoundtrackFilm {
	id: number
}

export function soundtrackQuestion(film: BankFilm, track: SoundtrackTrack, deps: { newId: () => string; now: () => Date }): Question {
	return {
		id: deps.newId(),
		domain: Domain.Film,
		about: `film:${film.id}`,
		related: [],
		lang: 'es',
		category: QuestionCategory.Cinema,
		type: QuestionType.Soundtrack,
		topic: Topic.Soundtrack,
		difficulty: Difficulty.Medium,
		purpose: QuestionPurpose.GuessFilm,
		timeSensitive: false,
		status: QuestionStatus.Active,
		createdBy: CreatedBy.Pipeline,
		createdAt: deps.now().toISOString(),
		body: {
			kind: QuestionKind.Audio,
			track: { provider: Provider.ITunes, id: track.id, title: track.title, artist: track.artist, album: track.album, preview: track.previewUrl, link: track.link },
			// The game takes the other films from its own pool
			answer: film.title,
			options: [],
		},
		sources: [{ url: track.link || track.previewUrl, site: new URL(track.link || track.previewUrl).hostname }],
		shown: 0,
		asked: 0,
		correct: 0,
		likes: 0,
		dislikes: 0,
		wrong: 0,
	}
}

/** A kept track, with the question it is stored as and how often it has been played */
export interface StoredTrack {
	id: string
	shown: number
	track: SoundtrackTrack
}

/** Every active soundtrack question that can still be played, as tracks, in the order they were read */
export function storedTracks(questions: Question[]): StoredTrack[] {
	const tracks: StoredTrack[] = []
	for (const question of questions) {
		if (question.status !== QuestionStatus.Active || question.type !== QuestionType.Soundtrack || question.body.kind !== QuestionKind.Audio) continue
		const { track } = question.body
		if (track.provider !== Provider.ITunes || !track.preview) continue
		tracks.push({
			id: question.id,
			shown: question.shown,
			track: { provider: 'itunes', id: track.id, title: track.title, artist: track.artist, album: track.album ?? '', previewUrl: track.preview, link: track.link ?? '' },
		})
	}
	return tracks
}

/** The track played least, so a film's pieces take turns; the first one on a tie */
export function pickStoredTrack(tracks: StoredTrack[]): StoredTrack | null {
	return tracks.reduce<StoredTrack | null>((best, stored) => (!best || stored.shown < best.shown ? stored : best), null)
}

/** Where a lookup's track came from, for the API's log: a failed provider call is otherwise silent */
export type SoundtrackOutcome = { outcome: 'bank-hit' | 'provider-hit' | 'none' } | { outcome: 'error'; error: string }

/**
 * A track for the film's turn: from the bank when it has some, else from the provider, keeping all it
 * finds. A track played from the bank counts as shown, which is what makes the next turn pick another.
 * The bank only saves calls: a bank that can't be read or written still lets the turn play.
 */
export async function findSoundtrack(
	film: BankFilm,
	deps: {
		store: Pick<BankStore, 'questions' | 'putQuestion' | 'addVotes'>
		audio: AudioProvider
		newId: () => string
		now: () => Date
		report?: (outcome: SoundtrackOutcome) => void
	},
): Promise<SoundtrackTrack | null> {
	const about = `film:${film.id}`
	const kept = await deps.store.questions(about).then(
		(questions) => pickStoredTrack(storedTracks(questions)),
		() => null,
	)
	if (kept) {
		await deps.store.addVotes(about, { id: kept.id, film: film.id, shown: 1, likes: 0, dislikes: 0, wrong: 0 }).catch(() => null)
		deps.report?.({ outcome: 'bank-hit' })
		return kept.track
	}
	let failure: string | null = null
	const tracks = await deps.audio.soundtracks(film).catch((error): SoundtrackTrack[] => {
		failure = error instanceof Error ? error.message : String(error)
		return []
	})
	for (const track of tracks) await deps.store.putQuestion(soundtrackQuestion(film, track, deps)).catch(() => false)
	deps.report?.(failure !== null ? { outcome: 'error', error: failure } : { outcome: tracks.length ? 'provider-hit' : 'none' })
	return tracks[0] ?? null
}
