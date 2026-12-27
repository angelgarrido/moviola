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

/** The first active soundtrack question that can still be played, as a track */
export function storedTrack(questions: Question[]): SoundtrackTrack | null {
	for (const question of questions) {
		if (question.status !== QuestionStatus.Active || question.type !== QuestionType.Soundtrack || question.body.kind !== QuestionKind.Audio) continue
		const { track } = question.body
		if (track.provider !== Provider.ITunes || !track.preview) continue
		return { provider: 'itunes', id: track.id, title: track.title, artist: track.artist, album: track.album ?? '', previewUrl: track.preview, link: track.link ?? '' }
	}
	return null
}

/**
 * The film's track: from the bank when it has one, else from the provider, keeping what it finds.
 * The bank only saves calls: a bank that can't be read or written still lets the turn play.
 */
export async function findSoundtrack(
	film: BankFilm,
	deps: { store: Pick<BankStore, 'questions' | 'putQuestion'>; audio: AudioProvider; newId: () => string; now: () => Date },
): Promise<SoundtrackTrack | null> {
	const kept = await deps.store.questions(`film:${film.id}`).then(storedTrack, () => null)
	if (kept) return kept
	const track = await deps.audio.soundtrack(film).catch(() => null)
	if (track) await deps.store.putQuestion(soundtrackQuestion(film, track, deps)).catch(() => {})
	return track
}
