// What the screen gets of a stored question for the lightning round: only questions that work as
// options on the phones (never a free-text answer), and only questions about a film. The screen names
// that film above the question, except when the film is the answer (a quote). The
// screen builds the options; the answer travels with them but only ever to the screen.

import { AnswerType, type Question, QuestionKind, QuestionStatus } from './model.js'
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

/** A film's plot in emojis, for the screen's «Emojis» turn clue: said aloud, never a lightning question */
export interface GameEmojiPlot {
	id: string
	/** The TMDB id of the film it tells */
	film: number
	emojis: string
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

/** `answerType`: the plan's answer type of the fact the question was written from, when known */
export function forGame(q: Question, answerType?: AnswerType): GameQuestion | null {
	const film = /^film:(\d+)$/.exec(q.about)
	const game = playable(q, answerType)
	if (!film || !game) return null
	return { id: q.id, film: Number(film[1]), weight: voteFactor(q), ...game }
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

/** The emoji plots among the questions, the first one per film; only films, which the screen can draw a turn for */
export function emojiPlots(questions: Question[]): GameEmojiPlot[] {
	const plots: GameEmojiPlot[] = []
	for (const q of questions) {
		const film = /^film:(\d+)$/.exec(q.about)
		if (q.body.kind !== QuestionKind.Emoji || !film || plots.some((plot) => plot.film === Number(film[1]))) continue
		plots.push({ id: q.id, film: Number(film[1]), emojis: q.body.emojis })
	}
	return plots
}

/**
 * The films with an active emoji plot, once each, so the screen can draw one of them for an «Emojis»
 * turn: few films have one, and a film drawn at random almost never does.
 */
export function emojiFilmIds(plots: Pick<Question, 'about' | 'status'>[]): number[] {
	const films = new Set<number>()
	for (const plot of plots) {
		const film = /^film:(\d+)$/.exec(plot.about)
		if (film && plot.status === QuestionStatus.Active) films.add(Number(film[1]))
	}
	return [...films]
}
