// Soundtrack tracks kept in the question bank, so a film's clip is looked up on the provider once and
// reused after that. Only which track it is (provider, id, names and the provider's links) is kept, never
// the audio: Apple's terms allow streaming previews, not storing them.
import { CreatedBy, Difficulty, Domain, AudioProvider as Provider, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, Topic } from '../quiz/model.js'
import { voteFactor } from '../quiz/ranking.js'
import type { BankStore } from '../quiz/store.js'
import { isLesserTake, isThemeName } from './itunesSelect.js'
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
			track: {
				provider: Provider.ITunes,
				id: track.id,
				title: track.title,
				artist: track.artist,
				album: track.album,
				preview: track.previewUrl,
				link: track.link,
				...(track.artwork ? { artwork: track.artwork } : {}),
			},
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
	/** The players' votes on it after a soundtrack turn */
	likes: number
	dislikes: number
	/** When it was kept: a film's tracks are kept one after another, best first, so this keeps their rank */
	createdAt: string
	/** The model chose it as the film's most recognisable track (iconicPick.ts) */
	picked?: boolean
	/** How recognisable it is, 0–3, judged by the model (iconicPick.ts) or set by an admin; absent before the judging */
	fame?: number
	fameReason?: string
	/** The admin's «Se juega» switch: wins over the fame */
	playable?: boolean
	/** An admin set its fame or switch */
	manual?: boolean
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
			likes: question.likes,
			dislikes: question.dislikes,
			createdAt: question.createdAt,
			...(question.pickedBy === 'llm' ? { picked: true } : {}),
			...(question.fame !== undefined ? { fame: question.fame } : {}),
			...(question.fameReason ? { fameReason: question.fameReason } : {}),
			...(question.playable !== undefined ? { playable: question.playable } : {}),
			...(question.manual ? { manual: true } : {}),
			track: {
				provider: 'itunes',
				id: track.id,
				title: track.title,
				artist: track.artist,
				album: track.album ?? '',
				previewUrl: track.preview,
				link: track.link ?? '',
				...(track.artwork ? { artwork: track.artwork } : {}),
			},
		})
	}
	return tracks
}

/** Fewer dislikes than this and a track is not taken as voted down: one player's taste is not enough */
const VOTED_DOWN = 2

const votedDown = (track: StoredTrack) => track.dislikes >= VOTED_DOWN && track.dislikes > track.likes

/**
 * The film's most iconic kept track, always the same one: the other pieces were too hard to be fun.
 * A track the players voted down goes last; then the model's pick (iconicPick.ts) first; then a lesser
 * take (a reprise, a demo, dialogue…) goes last, a name that says it is the theme first, then the one kept first (the provider's best: tracks are
 * kept in rank order), then the lower id. Worked out from what is stored, so tracks kept before this
 * rule play their iconic one without a new lookup. The others stay kept, unused until a vote demotes the first.
 */
export function pickStoredTrack(tracks: StoredTrack[]): StoredTrack | null {
	const down = (track: StoredTrack) => Number(votedDown(track))
	const picked = (track: StoredTrack) => Number(!!track.picked)
	const lesser = (track: StoredTrack) => Number(isLesserTake(track.track.title))
	const theme = (track: StoredTrack) => Number(isThemeName(track.track.title))
	const rank = (a: StoredTrack, b: StoredTrack) =>
		down(a) - down(b) || picked(b) - picked(a) || lesser(a) - lesser(b) || theme(b) - theme(a) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
	return [...tracks].sort(rank)[0] ?? null
}

const judged = (track: StoredTrack) => track.fame !== undefined || !!track.manual

/**
 * Whether the track may play once its film is judged: the admin's switch when set, else a fame of 1 or
 * more. A track kept after the judging has no fame yet and plays, as a fame of 1, until it is judged.
 */
const playable = (track: StoredTrack) => track.playable ?? (track.fame ?? 1) >= 1

/** Its weight in the draw: its fame (at least 1, for a track an admin switched on) × the players' votes, as every bank question's */
export function trackWeight(track: StoredTrack): number {
	return Math.max(track.fame ?? 1, 1) * voteFactor(track)
}

/**
 * The track a film's turn plays. Once any of its tracks is judged, a draw among the playable ones weighted
 * by `trackWeight`, so a film with two hits plays both and a fame-0 cue never; null when none may play.
 * Before that, the kept order (`pickStoredTrack`), so the bank plays as it did until the judging runs.
 */
export function drawStoredTrack(tracks: StoredTrack[], random: () => number): StoredTrack | null {
	if (!tracks.some(judged)) return pickStoredTrack(tracks)
	// A fixed order, so the same random number draws the same track on every screen and in the tests
	const open = tracks.filter(playable).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
	const total = open.reduce((sum, track) => sum + trackWeight(track), 0)
	let at = random() * total
	for (const track of open) {
		at -= trackWeight(track)
		if (at < 0) return track
	}
	return open.at(-1) ?? null
}

/** The ids of the film's tracks a turn may play: the playable ones once judged, else the one `pickStoredTrack` plays (for the admin page) */
export function playingIds(tracks: StoredTrack[]): Set<string> {
	if (!tracks.some(judged)) return new Set(tracks.length ? [(pickStoredTrack(tracks) as StoredTrack).id] : [])
	return new Set(tracks.filter(playable).map((track) => track.id))
}

/** Where a lookup's track came from, for the API's log: a failed provider call is otherwise silent */
export type SoundtrackOutcome = { outcome: 'bank-hit' | 'provider-hit' | 'none' | 'off' } | { outcome: 'error'; error: string }

/**
 * A track for the film's turn, with the id of the bank question it is stored as (null when it couldn't
 * be kept): from the bank when it has some, else from the provider, keeping all it finds. A track played from the bank counts as shown, for the bank's numbers.
 * The bank only saves calls: a bank that can't be read or written still lets the turn play. A film whose
 * kept tracks are all judged unplayable (fame 0, or switched off) has no turn ('off'): asking the provider
 * again would only find and keep the same tracks.
 */
export async function findSoundtrack(
	film: BankFilm,
	deps: {
		store: Pick<BankStore, 'questions' | 'putQuestion' | 'addVotes'>
		audio: AudioProvider
		newId: () => string
		now: () => Date
		random: () => number
		report?: (outcome: SoundtrackOutcome) => void
	},
): Promise<{ track: SoundtrackTrack; question: string | null } | null> {
	const about = `film:${film.id}`
	const stored = await deps.store.questions(about).then(storedTracks, (): StoredTrack[] => [])
	const kept = drawStoredTrack(stored, deps.random)
	if (stored.length && !kept) {
		deps.report?.({ outcome: 'off' })
		return null
	}
	if (kept) {
		await deps.store.addVotes(about, { id: kept.id, film: film.id, shown: 1, likes: 0, dislikes: 0, wrong: 0 }).catch(() => null)
		deps.report?.({ outcome: 'bank-hit' })
		return { track: kept.track, question: kept.id }
	}
	let failure: string | null = null
	const tracks = await deps.audio.soundtracks(film).catch((error): SoundtrackTrack[] => {
		failure = error instanceof Error ? error.message : String(error)
		return []
	})
	// The first track's question id, when it was kept: the one the game plays, and votes on
	let question: string | null = null
	for (const [i, track] of tracks.entries()) {
		const stored = soundtrackQuestion(film, track, deps)
		const kept = await deps.store.putQuestion(stored).catch(() => false)
		if (i === 0 && kept) question = stored.id
	}
	deps.report?.(failure !== null ? { outcome: 'error', error: failure } : { outcome: tracks.length ? 'provider-hit' : 'none' })
	return tracks[0] ? { track: tracks[0], question } : null
}
