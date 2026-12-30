// What each LLM task must answer, as a JSON Schema for structured outputs, and the code that checks it
// again: the schema shapes the answer, but only these checks decide what is kept. A malformed answer is
// null; a bad item inside a good answer is dropped and counted, so a bad prompt shows in the numbers.

import { AnswerType, Difficulty, EMOJI_COUNT, EMOJI_TITLE_COUNT, EmojiVariant, emojiProblem, LIMITS, type QuestionBody, QuestionKind, QuestionPurpose, Topic, validateBody } from './model.js'

const str = { type: 'string' }
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const list = (items: unknown) => ({ type: 'array', items })

/** The kinds the write step may produce (a function, so the plan's schema above can use it) */
function WRITABLE_KINDS(): QuestionKind[] {
	return [QuestionKind.Open, QuestionKind.Choice, QuestionKind.Number, QuestionKind.TrueFalse, QuestionKind.Truths]
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const isText = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max

// ── Extract: facts from one page ────────────────────────────────────────────

export interface Fact {
	/** One of the entity ids the step was given */
	about: string
	/** In our own words, in Spanish */
	statement: string
	topic: Topic
	/** 1–5: how surprising at a party */
	interest: number
	/** The year the fact is about, or '' */
	refersTo: string
	timeSensitive: boolean
	/** When the page says it took the story from another site, that site; '' otherwise */
	citesSite: string
}

/** `sameAs`: the number of a fact we already hold that the page repeats, or -1 for a new one */
export const EXTRACT_SCHEMA = obj({
	facts: list(
		obj({
			about: str,
			statement: str,
			topic: { type: 'string', enum: Object.values(Topic) },
			interest: { type: 'integer' },
			refersTo: str,
			timeSensitive: { type: 'boolean' },
			citesSite: str,
			sameAs: { type: 'integer' },
		}),
	),
})

/**
 * New facts, and the numbers of the known facts the page repeats (`same`): a repeat is not a new fact,
 * it is another source for one we hold. `knownCount` is how many known facts the step was shown.
 */
export function parseExtract(output: unknown, entities: string[], knownCount = 0): { facts: Fact[]; same: number[]; dropped: number } | null {
	if (!isRecord(output) || !Array.isArray(output.facts)) return null
	const topics: unknown[] = Object.values(Topic)
	const facts: Fact[] = []
	const same: number[] = []
	for (const f of output.facts) {
		const valid =
			isRecord(f) &&
			entities.includes(f.about as string) &&
			isText(f.statement, LIMITS.statement) &&
			topics.includes(f.topic) &&
			Number.isInteger(f.interest) &&
			(f.interest as number) >= 1 &&
			(f.interest as number) <= 5 &&
			typeof f.refersTo === 'string' &&
			typeof f.timeSensitive === 'boolean' &&
			typeof f.citesSite === 'string'
		const sameAs = isRecord(f) ? (f.sameAs ?? -1) : -1 // an answer without it predates the field: a new fact
		if (!valid || !Number.isInteger(sameAs) || (sameAs as number) < -1 || (sameAs as number) >= knownCount) continue
		if ((sameAs as number) >= 0) same.push(sameAs as number)
		else {
			const { sameAs: _sameAs, ...fact } = f as unknown as Fact & { sameAs?: number }
			facts.push(fact)
		}
	}
	return { facts, same, dropped: output.facts.length - facts.length - same.length }
}

// ── Plan: is a fact worth a question, and what kind ─────────────────────────

/** A fact's plan: how good a question it makes (1–5), for what purpose, in which kinds, answered by what */
export interface FactPlan {
	fact: number
	worth: number
	purpose: QuestionPurpose
	kinds: QuestionKind[]
	answerType: AnswerType
	reason: string
}

/** Facts worth at least this become questions */
export const WORTH_WRITING = 3

export const PLAN_SCHEMA = obj({
	plans: list(
		obj({
			fact: { type: 'integer' },
			worth: { type: 'integer' },
			purpose: { type: 'string', enum: Object.values(QuestionPurpose) },
			kinds: list({ type: 'string', enum: WRITABLE_KINDS() }),
			answerType: { type: 'string', enum: Object.values(AnswerType) },
			reason: str,
		}),
	),
})

/**
 * A figure (money, a count, a duration) is never written as `number`, only as `choice` with wrong
 * options the writer picks: a guessed figure is hard to judge aloud, and options built by rule are less
 * believable. The prompt asks for it too; this holds it when the plan forgets. A year may stay `number`.
 */
function figuresAsChoice(plan: FactPlan): FactPlan {
	if (plan.answerType !== AnswerType.Number || !plan.kinds.includes(QuestionKind.Number)) return plan
	const kinds = plan.kinds.filter((kind) => kind !== QuestionKind.Number)
	return { ...plan, kinds: kinds.includes(QuestionKind.Choice) ? kinds : [QuestionKind.Choice, ...kinds] }
}

/** One plan per fact, by its number; a fact without a valid plan is null (unplanned, tried again later) */
export function parsePlan(output: unknown, factCount: number): (FactPlan | null)[] {
	const plans: (FactPlan | null)[] = Array.from({ length: factCount }, () => null)
	if (!isRecord(output) || !Array.isArray(output.plans)) return plans
	const purposes: unknown[] = Object.values(QuestionPurpose)
	const answers: unknown[] = Object.values(AnswerType)
	const kinds: unknown[] = WRITABLE_KINDS()
	for (const p of output.plans) {
		if (!isRecord(p) || !Number.isInteger(p.fact) || (p.fact as number) < 0 || (p.fact as number) >= factCount) continue
		if (!Number.isInteger(p.worth) || (p.worth as number) < 1 || (p.worth as number) > 5) continue
		if (!purposes.includes(p.purpose) || !answers.includes(p.answerType) || typeof p.reason !== 'string') continue
		if (!Array.isArray(p.kinds) || !p.kinds.every((kind) => kinds.includes(kind))) continue
		// A fact worth writing must say how
		if ((p.worth as number) >= WORTH_WRITING && p.kinds.length === 0) continue
		plans[p.fact as number] = figuresAsChoice(p as unknown as FactPlan)
	}
	return plans
}

// ── Write: questions from facts ─────────────────────────────────────────────

/** The kinds the write step may produce; quotes and music clips come from their own steps */
const WRITTEN_KINDS = WRITABLE_KINDS()

export interface WrittenQuestion {
	fact: number
	body: QuestionBody
	difficulty: Difficulty
}

/** Flat on purpose: one shape for every kind keeps the schema simple; code builds the body per kind */
export const WRITE_SCHEMA = obj({
	questions: list(
		obj({
			fact: { type: 'integer' },
			kind: { type: 'string', enum: WRITTEN_KINDS },
			text: str,
			answer: str,
			options: list(str),
			number: { type: 'number' },
			truth: { type: 'boolean' },
			truths: list(str),
			lie: str,
			difficulty: { type: 'string', enum: Object.values(Difficulty) },
		}),
	),
})

/** «Verdadero o falso:», «¿Verdadero o falso?» or «Verdadero o falso —» opening a statement: the game already says it is one */
const TRUE_FALSE_PREFIX = /^\s*¿?\s*verdadero\s+o\s+falso\s*[:?.,—–-]*\s*/i

/**
 * Wording the writer gets wrong now and then, mended in code rather than lost: a statement opening with
 * «Verdadero o falso:», and a question ending in «?» with no «¿» anywhere (one after an opening clause,
 * «En 1975, ¿…?», is right as it is).
 */
export function tidyText(text: string): string {
	let tidy = text
	if (TRUE_FALSE_PREFIX.test(tidy)) {
		const rest = tidy.replace(TRUE_FALSE_PREFIX, '')
		tidy = rest.charAt(0).toUpperCase() + rest.slice(1)
	}
	if (tidy.trimEnd().endsWith('?') && !tidy.includes('¿')) tidy = `¿${tidy.trimStart()}`
	return tidy
}

function bodyOf(q: Record<string, unknown>): QuestionBody | null {
	const text = typeof q.text === 'string' ? tidyText(q.text) : (q.text as string)
	switch (q.kind) {
		case QuestionKind.Open:
		case QuestionKind.Choice:
			return { kind: q.kind, text, answer: q.answer as string, options: q.options as string[] }
		case QuestionKind.Number:
			return { kind: q.kind, text, answer: q.number as number }
		case QuestionKind.TrueFalse:
			return { kind: q.kind, text, answer: q.truth as boolean }
		case QuestionKind.Truths:
			return { kind: q.kind, text, truths: q.truths as string[], lie: q.lie as string }
		default:
			return null
	}
}

export function parseWrite(output: unknown, factCount: number): { questions: WrittenQuestion[]; dropped: number } | null {
	if (!isRecord(output) || !Array.isArray(output.questions)) return null
	const difficulties: unknown[] = Object.values(Difficulty)
	const questions: WrittenQuestion[] = []
	for (const q of output.questions) {
		if (!isRecord(q) || !Number.isInteger(q.fact) || (q.fact as number) < 0 || (q.fact as number) >= factCount || !difficulties.includes(q.difficulty)) continue
		const body = bodyOf(q)
		if (body && validateBody(body).length === 0) questions.push({ fact: q.fact as number, body, difficulty: q.difficulty as Difficulty })
	}
	return { questions, dropped: output.questions.length - questions.length }
}

// ── Check: a second opinion on each question ────────────────────────────────

/**
 * The corrected question of a `fix`: the write step's flat shape without `fact` (a fix keeps the
 * question's fact, so the model can't move it to another), plus `emojis` for a fixed emoji plot.
 */
const FIXED_SCHEMA = obj({
	kind: { type: 'string', enum: [...WRITTEN_KINDS, QuestionKind.Emoji] },
	text: str,
	answer: str,
	options: list(str),
	number: { type: 'number' },
	truth: { type: 'boolean' },
	truths: list(str),
	lie: str,
	emojis: str,
	difficulty: { type: 'string', enum: Object.values(Difficulty) },
})

/** `fixed` is null unless the verdict is `fix`; `quality` (1–5) is for emoji clues only, null for the rest */
export const CHECK_SCHEMA = obj({
	verdicts: list(
		obj({
			question: { type: 'integer' },
			verdict: { type: 'string', enum: ['pass', 'fix', 'reject'] },
			reason: str,
			fixed: { anyOf: [FIXED_SCHEMA, { type: 'null' }] },
			quality: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
		}),
	),
})

/**
 * A check's verdict on one question. A `fix` carries the corrected question, or null when the model's
 * correction is malformed or breaks a body rule; the caller still has to hold it to the content rules.
 */
export type CheckVerdict = ({ verdict: 'pass' | 'reject'; reason: string } | { verdict: 'fix'; reason: string; fixed: { body: QuestionBody; difficulty: Difficulty } | null }) & {
	/** An emoji clue's score, when the check gave a whole number from 1 to 5 */
	quality?: number
}

const qualityOf = (value: unknown): { quality?: number } => (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5 ? { quality: value as number } : {})

function fixedOf(q: unknown): { body: QuestionBody; difficulty: Difficulty } | null {
	if (!isRecord(q) || !(Object.values(Difficulty) as unknown[]).includes(q.difficulty)) return null
	const body: QuestionBody | null =
		q.kind === QuestionKind.Emoji && typeof q.emojis === 'string' ? { kind: QuestionKind.Emoji, emojis: q.emojis.replace(/\s+/g, ''), answer: q.answer as string, options: [] } : bodyOf(q)
	if (!body) return null
	// The check doesn't say which emoji variant it fixed: held to the looser title count here, and the emoji
	// step holds the fix to its own variant's count (emoji.ts)
	const checked = body.kind === QuestionKind.Emoji ? { ...body, variant: EmojiVariant.Title } : body
	return validateBody(checked).length === 0 ? { body, difficulty: q.difficulty as Difficulty } : null
}

/** One verdict per question asked; a question without a valid verdict is rejected, so silence never passes one */
export function parseCheck(output: unknown, questionCount: number): CheckVerdict[] {
	const verdicts = isRecord(output) && Array.isArray(output.verdicts) ? output.verdicts.filter(isRecord) : []
	return Array.from({ length: questionCount }, (_, i): CheckVerdict => {
		const v = verdicts.find((v) => v.question === i)
		const reason = typeof v?.reason === 'string' ? v.reason : ''
		if (v?.verdict === 'pass' || v?.verdict === 'reject') return { verdict: v.verdict, reason, ...qualityOf(v.quality) }
		if (v?.verdict === 'fix') return { verdict: 'fix', reason, fixed: fixedOf(v.fixed), ...qualityOf(v.quality) }
		return { verdict: 'reject', reason: 'no verdict' }
	})
}

// ── Quote: famous lines from one page ───────────────────────────────────────

export interface FoundQuote {
	about: string
	quote: string
	speaker: string
	fame: number
}

export const QUOTE_SCHEMA = obj({ quotes: list(obj({ about: str, quote: str, speaker: str, fame: { type: 'integer' } })) })

/** Quote marks and spacing aside, the line must be on the page exactly: the model chooses, never rewrites */
export function quoteIsOnPage(quote: string, page: string): boolean {
	const plain = (text: string) =>
		text
			.replace(/[«»“”„"]/g, '')
			.replace(/[‘’]/g, "'")
			.replace(/\s+/g, ' ')
			.trim()
	const line = plain(quote)
	return line.length > 0 && plain(page).includes(line)
}

export function parseQuotes(output: unknown, page: string, entities: string[]): { quotes: FoundQuote[]; dropped: number } | null {
	if (!isRecord(output) || !Array.isArray(output.quotes)) return null
	const quotes = output.quotes.filter(
		(q): q is FoundQuote =>
			isRecord(q) &&
			entities.includes(q.about as string) &&
			isText(q.quote, LIMITS.quote) &&
			quoteIsOnPage(q.quote as string, page) &&
			typeof q.speaker === 'string' &&
			q.speaker.length <= LIMITS.option &&
			Number.isInteger(q.fame) &&
			(q.fame as number) >= 1 &&
			(q.fame as number) <= 5,
	)
	return { quotes, dropped: output.quotes.length - quotes.length }
}

// ── Dub: the Spanish line of a famous original one ─────────────────────────

export const DUB_SCHEMA = obj({ found: { type: 'boolean' }, quote: str })

/**
 * The Spanish line the model picked, only if it is on the page word for word: it may choose which line
 * matches the original, never translate or reword one. `quote: null` when there is none to keep.
 */
export function parseDub(output: unknown, page: string): { quote: string | null } | null {
	if (!isRecord(output) || typeof output.found !== 'boolean' || typeof output.quote !== 'string') return null
	const kept = output.found && isText(output.quote, LIMITS.quote) && quoteIsOnPage(output.quote, page)
	return { quote: kept ? (output.quote as string).trim() : null }
}

// ── Emoji: the title and the plot in a few emojis ───────────────────────────

const EMOJI_CLUE = obj({ emojis: str, difficulty: { type: 'string', enum: Object.values(Difficulty) } })

/** Both variants in one answer: one call per film, and the model sees what each must not repeat */
export const EMOJI_SCHEMA = obj({ [EmojiVariant.Title]: EMOJI_CLUE, [EmojiVariant.Plot]: EMOJI_CLUE })

export interface EmojiClue {
	/** Without spaces */
	emojis: string
	difficulty: Difficulty
}

/**
 * The valid variants, the emojis without spaces; a variant that breaks its rules (letters, digits, flags,
 * too few or many, no difficulty) is dropped, not the other. Null when neither is left.
 */
export function parseEmoji(output: unknown): Partial<Record<EmojiVariant, EmojiClue>> | null {
	if (!isRecord(output)) return null
	const counts = { [EmojiVariant.Title]: EMOJI_TITLE_COUNT, [EmojiVariant.Plot]: EMOJI_COUNT }
	const kept: Partial<Record<EmojiVariant, EmojiClue>> = {}
	for (const variant of Object.values(EmojiVariant)) {
		const clue = output[variant]
		if (!isRecord(clue) || typeof clue.emojis !== 'string' || emojiProblem(clue.emojis, counts[variant])) continue
		if (!(Object.values(Difficulty) as unknown[]).includes(clue.difficulty)) continue
		kept[variant] = { emojis: clue.emojis.replace(/\s+/g, ''), difficulty: clue.difficulty as Difficulty }
	}
	return Object.keys(kept).length ? kept : null
}

// ── Year events: what happened in a year, for the hint under a year question ─

export const YEAR_EVENTS_SCHEMA = obj({ events: list(obj({ text: str, fame: { type: 'integer', enum: [1, 2, 3] } })) })
/** Events kept per year: enough for the hint to vary between games, and not to repeat within one */
export const YEAR_EVENTS_MAX = 20

/** A year event and how widely it is known in a Spanish room: 3 everyone, 2 most, 1 some */
export interface YearEvent {
	text: string
	fame: 1 | 2 | 3
}

export const isFame = (value: unknown): value is YearEvent['fame'] => value === 1 || value === 2 || value === 3
/** Characters per event: it sits under the question on the TV and on a phone */
export const YEAR_EVENT_LENGTH = 70
/** Word stems about cinema (accents stripped): an event about a film could answer another question */
const FILM_WORDS = /\b(pelicula|film|cine|cinemat|oscar|goya|cannes|hollywood|estren|taquilla|rodaj|actor|actriz|director)/
/** Words too common to show that an event came from the page */
const STOPWORDS = new Set(['sobre', 'entre', 'desde', 'hasta', 'contra', 'durante', 'despues', 'antes', 'tambien', 'donde', 'cuando', 'mundo', 'primer', 'primera', 'todos'])

/**
 * Why an event can't be kept, or null. The year in any form (1989, 89, '89) would give the answer away;
 * a film word could leak another question; and at least half its key words (five letters or more, which
 * catches the names) must be on the page, so the model picks events rather than recalling them.
 */
export function yearEventProblem(event: string, year: number, page: string): string | null {
	const text = event.trim()
	if (!text || text.length > YEAR_EVENT_LENGTH) return 'too long'
	const short = String(year).slice(-2)
	if (text.includes(String(year)) || new RegExp(`(^|[^\\d])'?${short}([^\\d]|$)`).test(text)) return 'names the year'
	if (FILM_WORDS.test(plainWords(text))) return 'about cinema'
	const onPage = new Set(plainWords(page).split(' '))
	const keys = plainWords(text)
		.split(' ')
		.filter((word) => word.length >= 5 && !STOPWORDS.has(word))
	const found = keys.filter((word) => onPage.has(word)).length
	if (!keys.length || found * 2 < keys.length) return 'not on the page'
	return null
}

const plainWords = (text: string) =>
	text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()

/** An event without a valid fame is dropped, not guessed: the fame decides how often it is shown */
export function parseYearEvents(output: unknown, context: { year: number; page: string }): { events: YearEvent[]; dropped: number } | null {
	if (!isRecord(output) || !Array.isArray(output.events)) return null
	const events: YearEvent[] = []
	for (const event of output.events) {
		if (!isRecord(event) || typeof event.text !== 'string' || !isFame(event.fame)) continue
		const text = event.text
		if (yearEventProblem(text, context.year, context.page)) continue
		if (events.some((kept) => plainWords(kept.text) === plainWords(text))) continue
		events.push({ text: text.trim(), fame: event.fame })
	}
	const kept = events.slice(0, YEAR_EVENTS_MAX)
	return { events: kept, dropped: output.events.length - kept.length }
}

// ── Soundtrack fame: how recognisable each of a film's kept tracks is ─

export const SOUNDTRACK_FAME_SCHEMA = obj({ tracks: list(obj({ track: { type: 'integer' }, fame: { type: 'integer', enum: [0, 1, 2, 3] }, reason: str })) })
/** Characters of the reason kept with each fame, for whoever reviews it */
export const FAME_REASON_LENGTH = 200

export interface TrackFame {
	/** 0: a party would not recognise it, so it is not played; 3: everyone knows it */
	fame: 0 | 1 | 2 | 3
	reason: string
}

/**
 * Each listed track's fame, in the list's order. Exactly one verdict per track, by its number from 1, each
 * a whole 0–3 with a reason: anything else (a track missing, twice or off the list, a bad fame) makes the
 * whole answer invalid, so nothing is stored from a half-right answer.
 */
export function parseSoundtrackFame(output: unknown, trackCount: number): TrackFame[] | null {
	if (!isRecord(output) || !Array.isArray(output.tracks) || output.tracks.length !== trackCount) return null
	const verdicts: (TrackFame | undefined)[] = Array(trackCount).fill(undefined)
	for (const item of output.tracks) {
		if (!isRecord(item) || !Number.isInteger(item.track) || !isText(item.reason, FAME_REASON_LENGTH)) return null
		const fame = item.fame
		if (fame !== 0 && fame !== 1 && fame !== 2 && fame !== 3) return null
		const at = (item.track as number) - 1
		if (at < 0 || at >= trackCount || verdicts[at]) return null
		verdicts[at] = { fame, reason: (item.reason as string).trim() }
	}
	return verdicts as TrackFame[]
}

// ── Famous songs: the famous pieces on a film's album, by number, and up to two that are not on it ─

const fameOf = { type: 'integer', enum: [1, 2, 3] }
export const FAMOUS_SONGS_SCHEMA = obj({
	listed: list(obj({ track: { type: 'integer' }, fame: fameOf, reason: str })),
	others: list(obj({ title: str, artist: str, fame: fameOf, reason: str })),
})
/** Pieces one answer may pick from the album's list: no more than a film may keep */
export const FAMOUS_LISTED_MAX = 6
/** Songs one answer may name that are not on the list (a hit released as its own single): each costs a search */
export const FAMOUS_OTHERS_MAX = 2
/** Characters of a song's title or artist: a store's names are short, a longer one is not a name */
const SONG_NAME_LENGTH = 200

export interface FamousSong {
	title: string
	artist: string
}

export interface FamousPicks {
	/** The album's pieces the model picked, as indexes from 0 into the list it got */
	listed: { index: number; fame: 1 | 2 | 3; reason: string }[]
	/** Famous songs it named that the list lacks, to search for */
	others: (FamousSong & { fame: 1 | 2 | 3; reason: string })[]
}

const isFamousFame = (value: unknown): value is 1 | 2 | 3 => value === 1 || value === 2 || value === 3

/**
 * The model's picks from a list of `trackCount` album pieces: each listed one by its number from 1, once,
 * and at most two others by name, each with a fame of 1–3 and a reason. Anything else (a number off the
 * list or twice, too many, a missing name, fame or reason) makes the whole answer invalid, so nothing is
 * looked up or kept.
 */
export function parseFamousSongs(output: unknown, trackCount: number): FamousPicks | null {
	if (!isRecord(output) || !Array.isArray(output.listed) || !Array.isArray(output.others)) return null
	if (output.listed.length > FAMOUS_LISTED_MAX || output.others.length > FAMOUS_OTHERS_MAX) return null
	const picks: FamousPicks = { listed: [], others: [] }
	for (const item of output.listed) {
		if (!isRecord(item) || !Number.isInteger(item.track) || !isFamousFame(item.fame) || !isText(item.reason, FAME_REASON_LENGTH)) return null
		const index = (item.track as number) - 1
		if (index < 0 || index >= trackCount || picks.listed.some((pick) => pick.index === index)) return null
		picks.listed.push({ index, fame: item.fame, reason: (item.reason as string).trim() })
	}
	for (const item of output.others) {
		if (!isRecord(item) || !isText(item.title, SONG_NAME_LENGTH) || !isText(item.artist, SONG_NAME_LENGTH)) return null
		if (!isFamousFame(item.fame) || !isText(item.reason, FAME_REASON_LENGTH)) return null
		picks.others.push({ title: (item.title as string).trim(), artist: (item.artist as string).trim(), fame: item.fame, reason: (item.reason as string).trim() })
	}
	return picks
}

// ── Soundtrack album check: whether each album found for a film is that film's own ─

// The reason comes before the verdict: the model writes the fields in this order, and with the verdict
// first it committed to it before reasoning (prod: «belongs: true» with a reason saying it was the remake's)
export const ALBUM_CHECK_SCHEMA = obj({ albums: list(obj({ album: { type: 'integer' }, reason: str, belongs: { type: 'boolean' } })) })

export interface AlbumBelongs {
	/** False: the album is another film's (a remake, a sequel, a namesake) or a game's, so its tracks are not played */
	belongs: boolean
	reason: string
}

/**
 * Each listed album's verdict, in the list's order. Exactly one per album, by its number from 1, each a
 * boolean with a reason: anything else makes the whole answer invalid, and the caller then keeps every
 * album as it was (an album is never dropped on a half-right answer).
 */
export function parseAlbumCheck(output: unknown, albumCount: number): AlbumBelongs[] | null {
	if (!isRecord(output) || !Array.isArray(output.albums) || output.albums.length !== albumCount) return null
	const verdicts: (AlbumBelongs | undefined)[] = Array(albumCount).fill(undefined)
	for (const item of output.albums) {
		if (!isRecord(item) || !Number.isInteger(item.album) || typeof item.belongs !== 'boolean' || !isText(item.reason, FAME_REASON_LENGTH)) return null
		const at = (item.album as number) - 1
		if (at < 0 || at >= albumCount || verdicts[at]) return null
		verdicts[at] = { belongs: item.belongs, reason: (item.reason as string).trim() }
	}
	return verdicts as AlbumBelongs[]
}
