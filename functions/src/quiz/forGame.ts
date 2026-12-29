// What the screen gets of a stored question for the lightning round: only questions that work as
// options on the phones (never a free-text answer), and only questions about a film. The screen names
// that film above the question, except when the film is the answer (a quote). The
// screen builds the options; the answer travels with them but only ever to the screen.

import { AnswerType, type Difficulty, type EmojiVariant, emojiVariant, type Question, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType } from './model.js'
import type { YearEvent } from './outputs.js'
import { voteFactor } from './ranking.js'
import type { BankStore } from './store.js'

export type GameAnswer =
	| { kind: 'choice'; right: string; wrong: string[] }
	| { kind: 'true-false'; value: boolean }
	/** A year, which the screen turns into four nearby years */
	| { kind: 'year'; year: number }
	/** Any other figure (money, a count, a duration), which the screen turns into four nearby figures */
	| { kind: 'figure'; value: number }
	/** Two truths and a lie, asked as «¿Cuál es la mentira?» with the three statements as options */
	| { kind: 'lie'; lie: string; truths: string[] }
	/** The film itself is the answer: the screen puts its title among other films' (or these stored ones) */
	| { kind: 'film'; wrong: string[] }

export interface GameQuestion {
	id: string
	/** The TMDB id of the film it is about */
	film: number
	text: string
	/** How likely it is to be picked: the votes so far (there is no stored interest score yet) */
	weight: number
	answer: GameAnswer
	/** A quote's line as players hear it and, when known, in the film's own language; never who says it */
	quote?: { line: string; original?: string }
	/** A year question's hint: notable events of that year (yearEvents.ts), of which the screen shows one */
	hints?: YearEvent[]
}

/** A film's title or plot in emojis, for the screen's «Emojis» turn clue: said aloud, never a lightning question */
export interface GameEmojiPlot {
	id: string
	/** The TMDB id of the film it tells */
	film: number
	emojis: string
	/** What the emojis draw; the screen says which */
	variant: EmojiVariant
	/** How likely it is to be picked among the film's variants: the votes so far, as for every bank question */
	weight: number
	/** As rated when written (or measured, later); served for a fair pick, but the draw doesn't use it yet */
	difficulty: Difficulty
}

/**
 * A question whose answer is the film, for a «Curiosidades» turn: the screen shows its text (title and
 * year masked) to guess the film from. No answer travels: it is the film the screen drew.
 */
export interface GameCuriosity {
	id: string
	/** The TMDB id of the film it is about, and that answers it */
	film: number
	text: string
	weight: number
}

/** Years cinema can have; a number outside them is never a year */
const FIRST_YEAR = 1880
const LAST_YEAR = 2100

/** Words that ask for a date, accents stripped; «años» (of age, of a career) is not one of them */
const ASKS_FOR_DATE = /\b(cuando|ano|fecha)\b/
const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function isYear(value: number, text: string, answerType?: AnswerType): boolean {
	if (!Number.isInteger(value) || value < FIRST_YEAR || value > LAST_YEAR) return false
	return answerType === AnswerType.Year || ASKS_FOR_DATE.test(plain(text))
}

type Playable = Pick<GameQuestion, 'text' | 'answer' | 'quote'>

function playable(q: Question, answerType?: AnswerType): Playable | null {
	const body = q.body
	switch (body.kind) {
		case QuestionKind.Choice:
			return { text: body.text, answer: { kind: 'choice', right: body.answer, wrong: body.options } }
		case QuestionKind.Open:
			// The round never asks for free text: only an open question that carries its own wrong options
			if (body.options.length !== 3) return null
			return { text: body.text, answer: { kind: 'choice', right: body.answer, wrong: body.options } }
		case QuestionKind.TrueFalse:
			return { text: body.text, answer: { kind: 'true-false', value: body.answer } }
		case QuestionKind.Truths:
			return { text: body.text, answer: { kind: 'lie', lie: body.lie, truths: body.truths } }
		case QuestionKind.Number:
			if (!Number.isFinite(body.answer) || body.answer < 0) return null
			if (isYear(body.answer, body.text, answerType)) return { text: body.text, answer: { kind: 'year', year: body.answer } }
			return { text: body.text, answer: { kind: 'figure', value: body.answer } }
		case QuestionKind.Quote:
			// The speaker stays out: a character's name often gives the film away
			return {
				text: '¿De qué película es esta frase?',
				quote: { line: body.quote, ...(body.original ? { original: body.original } : {}) },
				answer: { kind: 'film', wrong: body.options },
			}
		default:
			return null
	}
}

/**
 * A trivia question written to guess the film from (`QuestionPurpose.GuessFilm`): its answer is the
 * film. The lightning round names a question's film above it, so it would give its own answer away;
 * these are played as a «Curiosidades» turn instead. A famous quote is guessed too, but it is no trivia.
 */
const asksForFilm = (q: Pick<Question, 'type' | 'purpose'>) => q.type === QuestionType.Trivia && q.purpose === QuestionPurpose.GuessFilm

/** `answerType`: the plan's answer type of the fact the question was written from, when known */
export function forGame(q: Question, answerType?: AnswerType): GameQuestion | null {
	const film = /^film:(\d+)$/.exec(q.about)
	const game = asksForFilm(q) ? null : playable(q, answerType)
	if (!film || !game) return null
	return { id: q.id, film: Number(film[1]), weight: voteFactor(q), ...game }
}

/** The questions to guess the film from, for a «Curiosidades» turn: only active ones about a film, with a text to show */
export function curiosities(questions: Question[]): GameCuriosity[] {
	return questions.flatMap((q) => {
		const film = /^film:(\d+)$/.exec(q.about)
		const shown = q.body.kind === QuestionKind.Open || q.body.kind === QuestionKind.Choice
		if (!film || !shown || !asksForFilm(q) || q.status !== QuestionStatus.Active) return []
		return [{ id: q.id, film: Number(film[1]), text: (q.body as { text: string }).text, weight: voteFactor(q) }]
	})
}

/**
 * The questions cut for the game. A number question's answer type lives in the plan of the fact it was
 * written from, not on the question, so the facts are read here: once per entity and only for number
 * questions. The screen only gets the verdict (`year` or `figure`), never the plan.
 */
export async function gameQuestions(questions: Question[], store: Pick<BankStore, 'facts'>): Promise<GameQuestion[]> {
	const answerTypes = new Map<string, AnswerType>()
	const read = new Set<string>()
	for (const q of questions) {
		if (q.body.kind !== QuestionKind.Number || !q.facts?.length || read.has(q.about)) continue
		read.add(q.about)
		for (const fact of await store.facts(q.about)) if (fact.plan) answerTypes.set(fact.id, fact.plan.answerType)
	}
	return questions.flatMap((q) => forGame(q, q.facts?.map((id) => answerTypes.get(id)).find(Boolean)) ?? [])
}

/**
 * The emoji questions among the questions, the first one per film and variant (title, plot); only films,
 * which the screen can draw a turn for. The screen picks one of a film's variants by weight.
 */
export function emojiPlots(questions: Question[]): GameEmojiPlot[] {
	const plots: GameEmojiPlot[] = []
	for (const q of questions) {
		const film = /^film:(\d+)$/.exec(q.about)
		if (q.body.kind !== QuestionKind.Emoji || !film) continue
		const variant = emojiVariant(q.body)
		if (plots.some((plot) => plot.film === Number(film[1]) && plot.variant === variant)) continue
		plots.push({ id: q.id, film: Number(film[1]), emojis: q.body.emojis, variant, weight: voteFactor(q), difficulty: q.difficulty })
	}
	return plots
}

/** The films the bank can play each looked-up turn kind for, by TMDB id */
export interface ContentFilms {
	emoji: number[]
	/** A question about the film, played with options on a «Quiz» turn */
	quiz: number[]
	/** At least two questions to guess the film from, for a «Curiosidades» turn's levels */
	curiosities: number[]
}

/** A «Curiosidades» turn needs a second curiosity for its second level */
const MIN_CURIOSITIES = 2

/**
 * The films the screen can draw for an «Emojis», «Quiz» or «Curiosidades» turn: few films have that
 * content, and a film drawn at random almost never does. Only active questions count. A quiz question
 * has to be one the screen can ask with options and that doesn't ask for the film.
 */
export function contentFilmIds(questions: Pick<Question, 'about' | 'status' | 'type' | 'purpose' | 'body'>[]): ContentFilms {
	const emoji = new Set<number>()
	const quiz = new Set<number>()
	const guesses = new Map<number, number>()
	for (const q of questions) {
		const film = /^film:(\d+)$/.exec(q.about)
		if (!film || q.status !== QuestionStatus.Active) continue
		const id = Number(film[1])
		if (q.type === QuestionType.EmojiPlot) emoji.add(id)
		else if (asksForFilm(q)) {
			if (q.body.kind === QuestionKind.Open || q.body.kind === QuestionKind.Choice) guesses.set(id, (guesses.get(id) ?? 0) + 1)
		} else if (q.type === QuestionType.Trivia) {
			const asked = playable(q as Question)
			if (asked && asked.answer.kind !== 'film') quiz.add(id)
		}
	}
	const curiosities = [...guesses].flatMap(([id, count]) => (count >= MIN_CURIOSITIES ? [id] : []))
	return { emoji: [...emoji], quiz: [...quiz], curiosities }
}
