// The question bank's vocabulary. Game-neutral: films (Robaplanos) and music (La Gira) use the same kinds
// of question and the same items; only the entity kinds, the collectors and the query templates differ.

import { sameText } from './text.js'

export enum Domain {
	Film = 'film',
	Music = 'music',
}

/** What a question can be about */
export enum EntityKind {
	Film = 'film',
	Person = 'person',
	Saga = 'saga',
	Artist = 'artist',
	Record = 'record',
	Song = 'song',
}

export enum QuestionKind {
	/** Said aloud and judged by the group; may also be shown with options */
	Open = 'open',
	/** Four options on the phones */
	Choice = 'choice',
	/** Closest wins: «¿En qué año…?», «¿Cuántos Óscar…?» */
	Number = 'number',
	TrueFalse = 'true-false',
	/** Two truths and a lie */
	Truths = 'truths',
	/** «¿De qué película es esta frase?» */
	Quote = 'quote',
	/** A clip of music: «¿De qué película es esta banda sonora?» */
	Audio = 'audio',
	/** «¿Qué película cuentan estos emojis?»: the plot in a few emojis */
	Emoji = 'emoji',
}

export enum Topic {
	Gossip = 'gossip',
	Story = 'story',
	Career = 'career',
	Production = 'production',
	BoxOffice = 'box-office',
	Awards = 'awards',
	Trivia = 'trivia',
	Quote = 'quote',
	Soundtrack = 'soundtrack',
}

/** The broad field a question belongs to: everything in Robaplanos is cinema; music is for La Gira */
export enum QuestionCategory {
	Cinema = 'cinema',
	Music = 'music',
}

/** What sort of question it is within its category, so a game can ask for one sort (a soundtrack turn, a quote) */
export enum QuestionType {
	Trivia = 'trivia',
	Quote = 'quote',
	Soundtrack = 'soundtrack',
	EmojiPlot = 'emoji-plot',
	// Room for more: 'title', 'actor-photo', 'frame', 'higher-lower', 'odd-one-out', 'match-character'
}

export enum Difficulty {
	Easy = 'easy',
	Medium = 'medium',
	Hard = 'hard',
}

/** What a question is for: the film is known and the question is about it, the film is the answer, or it is about a person and names them */
export enum QuestionPurpose {
	AboutFilm = 'about-film',
	GuessFilm = 'guess-film',
	AboutPerson = 'about-person',
}

/** What kind of thing answers it, so wrong options can later come from real data (nearby years, the rest of the cast) */
export enum AnswerType {
	Year = 'year',
	Number = 'number',
	Person = 'person',
	Film = 'film',
	Place = 'place',
	Organisation = 'organisation',
	Character = 'character',
	Other = 'other',
	Statement = 'statement',
}
export enum QuestionStatus {
	Active = 'active',
	Hidden = 'hidden',
	Deleted = 'deleted',
}
export enum CreatedBy {
	Pipeline = 'pipeline',
	Admin = 'admin',
	Import = 'import',
}

/** Where a music clip comes from; the game plays its preview through that provider */
export enum AudioProvider {
	ITunes = 'itunes',
	Deezer = 'deezer',
	Spotify = 'spotify',
}

export interface AudioTrack {
	provider: AudioProvider
	id: string
	title: string
	artist: string
	album?: string
	/** The provider's streamed clip: a link to play, never the audio itself (Apple's terms: stream only) */
	preview?: string
	/** The track's page on the provider, which its terms ask to link to */
	link?: string
	/** The album's cover on the provider (a link, never a stored image) */
	artwork?: string
}

/** What a question shows and what answers it, by kind */
export type QuestionBody =
	| { kind: QuestionKind.Open; text: string; answer: string; options: string[] }
	| { kind: QuestionKind.Choice; text: string; answer: string; options: string[] }
	| { kind: QuestionKind.Number; text: string; answer: number }
	| { kind: QuestionKind.TrueFalse; text: string; answer: boolean }
	| { kind: QuestionKind.Truths; text: string; truths: string[]; lie: string }
	/**
	 * `quote` is the line as players hear it (the Spanish dub when there is one) and `original` the same
	 * line in the film's own language, when both are known. Older quotes have only `quote`.
	 */
	| { kind: QuestionKind.Quote; quote: string; original?: string; speaker?: string; answer: string; options: string[] }
	| { kind: QuestionKind.Audio; track: AudioTrack; answer: string; options: string[] }
	/**
	 * `emojis` without spaces; no stored options is fine, the game takes other films from its own pool.
	 * `variant`: what the emojis draw, the title or the plot; older items have none and are plots.
	 */
	| { kind: QuestionKind.Emoji; emojis: string; answer: string; options: string[]; variant?: EmojiVariant }

export interface Source {
	url: string
	site: string
}

/** A stored question: its body plus what it is about, where it came from and how it has played */
export interface Question {
	id: string
	domain: Domain
	/** The entity it is about, and the ones above it (a film's saga, a song's record and artist) */
	about: string
	related: string[]
	lang: string
	category: QuestionCategory
	type: QuestionType
	topic: Topic
	difficulty: Difficulty
	body: QuestionBody
	/** Never empty, except for a question written by hand on the admin page */
	sources: Source[]
	/** The year the fact is about, when it has one */
	refersTo?: string
	timeSensitive: boolean
	status: QuestionStatus
	createdBy: CreatedBy
	/** The model and prompt version that wrote it, so a bad prompt's questions can be found and hidden */
	model?: string
	prompt?: string
	/** The facts it was written from, so a game never asks two questions from the same fact */
	facts?: string[]
	/** Whether the film is known when it is asked, or is the answer (then the text never names it) */
	purpose?: QuestionPurpose
	/** A soundtrack track the model chose as the film's most recognisable (audio/iconicPick.ts), with `model`, `prompt` and its reason; played first unless voted down */
	pickedBy?: 'llm'
	pickReason?: string
	/**
	 * A soundtrack track's fame for a party audience, 0–3 (0: nobody would recognise it, so it is not
	 * played), with the model's reason and when it was judged; `model` and `prompt` name the judge
	 * (audio/iconicPick.ts). Set by hand on the admin page too, then with `manual`.
	 */
	fame?: number
	fameReason?: string
	fameAt?: string
	/** A soundtrack track switched on or off by hand on the admin page («Se juega»): wins over its fame */
	playable?: boolean
	/** An admin set this track's fame or switch: the judging script never overwrites it */
	manual?: true
	/**
	 * Whether the soundtrack track's album is the film's own, not a remake's, a sequel's or a namesake's
	 * (audio/albumCheck.ts): decided by a code rule or by the model, with today's prompt. When it is not,
	 * `playable` is false too.
	 */
	albumCheck?: { belongs: boolean; reason: string; by: 'rule' | 'model'; prompt: string; at: string }
	/**
	 * A soundtrack track whose album is another bank film's, moved to that film (audio/rehome.ts): the
	 * source track is hidden with `movedTo` (the film it went to), its copy keeps `movedFrom`
	 */
	movedTo?: string
	movedFrom?: string
	/** Set when the check corrected its form (never its answer or fact): why, and the check's prompt version */
	fixedByCheck?: { reason: string; prompt: string }
	/** For an emoji clue: the check's 1–5 score (guessable but not obvious, fits its variant, fun) */
	quality?: number
	createdAt: string
	/** When its status last changed (hidden on the admin page or by votes), so a newer copy wins an import */
	updatedAt?: string
	/** Set when its content was changed by hand: on the admin page (admin.ts) or by an approved review (review.ts), never by the pipeline */
	editedAt?: string
	editedBy?: 'admin' | 'review'
	/** Set by `quiz:review-apply` (review.ts): when the owner's review changed or hid it, and why */
	reviewedAt?: string
	reviewReason?: string
	/** What the review replaced, so it can be undone */
	previous?: { body: QuestionBody; difficulty: Difficulty; status: QuestionStatus }
	/** Content fingerprint (fingerprint.ts), set by the store on every put; older items get it on read */
	hash?: string
	shown: number
	asked: number
	correct: number
	likes: number
	dislikes: number
	wrong: number
}

/**
 * A question as read from the store. Items stored before `category` and `type` existed lack them
 * (ADR 0008: readers cope with the old shape): they were all cinema, and their type follows the body.
 */
export function readQuestion(stored: Question): Question {
	const byKind: Partial<Record<QuestionKind, QuestionType>> = {
		[QuestionKind.Quote]: QuestionType.Quote,
		[QuestionKind.Audio]: QuestionType.Soundtrack,
		[QuestionKind.Emoji]: QuestionType.EmojiPlot,
	}
	const fallback = (stored.body && byKind[stored.body.kind]) ?? QuestionType.Trivia
	return { ...stored, category: stored.category ?? QuestionCategory.Cinema, type: stored.type ?? fallback }
}

/** Longest texts, in characters, so a question fits the TV and a phone */
export const LIMITS = { text: 200, answer: 80, option: 80, quote: 240, statement: 160 }

/** What an emoji question draws: the film's title (a rebus) or its plot */
export enum EmojiVariant {
	Title = 'title',
	Plot = 'plot',
}

/** The variant of an emoji body: items stored before titles existed are plots */
export const emojiVariant = (body: { variant?: EmojiVariant }): EmojiVariant => body.variant ?? EmojiVariant.Plot

/** How many emojis tell a plot: fewer is a guess, more is a rebus */
export const EMOJI_COUNT = { min: 3, max: 6 }
/**
 * A title takes at least two pieces: one literal pictogram of its main word (🦇 for «Batman») is a
 * giveaway, not a puzzle. Whether two are still too literal is the check's call; more than six is no longer a title.
 */
export const EMOJI_TITLE_COUNT = { min: 2, max: 6 }

/** What may make up one emoji: pictographs and the joiners, selectors, skin tones and tags that build them */
const EMOJI_PART = /^(?:\p{Extended_Pictographic}|\u200D|\uFE0E|\uFE0F|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}])+$/u
/**
 * Pictographs that are letters in disguise (🅰️ 🅱️ ℹ️ Ⓜ️ © ® ™), which could spell the title. Flags are
 * pairs of regional-indicator letters and keycaps carry a digit, so EMOJI_PART already refuses those.
 */
const LETTER_LIKE = /[\u00A9\u00AE\u2122\u2139\u24C2\u{1F100}-\u{1F1FF}]/u

/** What is wrong with emojis, or null: only emojis, as many as `count` allows (a plot's 3 to 6), spaces not counted */
export function emojiProblem(emojis: string, count: { min: number; max: number } = EMOJI_COUNT): string | null {
	const graphemes = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(emojis.replace(/\s+/g, ''))].map((part) => part.segment)
	if (graphemes.some((part) => !EMOJI_PART.test(part) || LETTER_LIKE.test(part) || !/\p{Extended_Pictographic}/u.test(part))) return 'emojis: only emoji, no letters, digits or flags'
	if (graphemes.length < count.min || graphemes.length > count.max) return `emojis: ${count.min} to ${count.max}`
	return null
}

const isText = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max

/** The options must be distinct from the answer and from each other */
function checkOptions(answer: unknown, options: unknown, allowed: number[], problems: string[]) {
	if (!Array.isArray(options) || !allowed.includes(options.length)) return void problems.push(`options: expected ${allowed.join(' or ')}`)
	if (!options.every((option) => isText(option, LIMITS.option))) return void problems.push(`options: each up to ${LIMITS.option} characters`)
	const texts = options as string[]
	if (typeof answer === 'string' && texts.some((option) => sameText(option, answer))) problems.push('options: one repeats the answer')
	if (texts.some((option, i) => texts.findIndex((other) => sameText(other, option)) !== i)) problems.push('options: repeated')
}

/** What is wrong with a question body; an empty list means it can be stored */
export function validateBody(body: unknown): string[] {
	const problems: string[] = []
	if (!body || typeof body !== 'object') return ['kind: not a question']
	const b = body as Record<string, unknown>
	const needText = () => {
		if (!isText(b.text, LIMITS.text)) problems.push(`text: required, up to ${LIMITS.text} characters`)
	}
	const needAnswer = () => {
		if (!isText(b.answer, LIMITS.answer)) problems.push(`answer: required, up to ${LIMITS.answer} characters`)
	}
	switch (b.kind) {
		case QuestionKind.Open:
			needText()
			needAnswer()
			checkOptions(b.answer, b.options, [0, 3], problems)
			break
		case QuestionKind.Choice:
			needText()
			needAnswer()
			checkOptions(b.answer, b.options, [3], problems)
			break
		case QuestionKind.Number:
			needText()
			if (typeof b.answer !== 'number' || !Number.isFinite(b.answer)) problems.push('answer: a number')
			break
		case QuestionKind.TrueFalse:
			needText()
			if (typeof b.answer !== 'boolean') problems.push('answer: true or false')
			break
		case QuestionKind.Truths: {
			needText()
			const truths = b.truths
			if (!Array.isArray(truths) || truths.length !== 2 || !truths.every((t) => isText(t, LIMITS.statement))) problems.push(`truths: exactly 2, up to ${LIMITS.statement} characters`)
			if (!isText(b.lie, LIMITS.statement)) problems.push(`lie: required, up to ${LIMITS.statement} characters`)
			else if (Array.isArray(truths) && truths.some((t) => typeof t === 'string' && sameText(t, b.lie as string))) problems.push('lie: equal to a truth')
			break
		}
		case QuestionKind.Quote:
			if (!isText(b.quote, LIMITS.quote)) problems.push(`quote: required, up to ${LIMITS.quote} characters`)
			if (b.original !== undefined && !isText(b.original, LIMITS.quote)) problems.push(`original: up to ${LIMITS.quote} characters`)
			if (b.speaker !== undefined && !isText(b.speaker, LIMITS.option)) problems.push('speaker: up to 80 characters')
			// No stored options is fine: the game can take three other films from its own pool
			needAnswer()
			checkOptions(b.answer, b.options, [0, 3], problems)
			break
		case QuestionKind.Audio: {
			const track = b.track as Record<string, unknown> | undefined
			const providers: unknown[] = Object.values(AudioProvider)
			if (!track || !providers.includes(track.provider) || !isText(track.id, 100) || !isText(track.title, LIMITS.answer) || !isText(track.artist, LIMITS.answer))
				problems.push('track: provider, id, title and artist')
			needAnswer()
			checkOptions(b.answer, b.options, [0, 3], problems)
			break
		}
		case QuestionKind.Emoji: {
			const variants: unknown[] = Object.values(EmojiVariant)
			if (b.variant !== undefined && !variants.includes(b.variant)) problems.push('variant: title or plot')
			const count = b.variant === EmojiVariant.Title ? EMOJI_TITLE_COUNT : EMOJI_COUNT
			const problem = typeof b.emojis === 'string' ? emojiProblem(b.emojis, count) : 'emojis: required'
			if (problem) problems.push(problem)
			needAnswer()
			checkOptions(b.answer, b.options, [0, 3], problems)
			break
		}
		default:
			problems.push(`kind: unknown «${String(b.kind)}»`)
	}
	return problems
}
