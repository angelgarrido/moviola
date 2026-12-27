// What the screen gets of a stored question for the lightning round: only the kinds that work as
// options on the phones, and only questions about a film, because the screen names the film above each
// question. The screen builds the options; the answer travels with them but only ever to the screen.

import { QuestionKind, type Question } from './model.js'
import { voteFactor } from './ranking.js'

export type GameAnswer =
	| { kind: 'choice'; right: string; wrong: string[] }
	| { kind: 'true-false'; value: boolean }
	/** A year, which the screen turns into four nearby years */
	| { kind: 'year'; year: number }

export interface GameQuestion {
	id: string
	/** The TMDB id of the film it is about */
	film: number
	text: string
	/** How likely it is to be picked: the votes so far (there is no stored interest score yet) */
	weight: number
	answer: GameAnswer
}

/** Years cinema can have; a number outside them is a count or money, never a year */
const FIRST_YEAR = 1880
const LAST_YEAR = 2100

function playable(q: Question): { text: string; answer: GameAnswer } | null {
	const body = q.body
	switch (body.kind) {
		case QuestionKind.Choice:
			return { text: body.text, answer: { kind: 'choice', right: body.answer, wrong: body.options } }
		case QuestionKind.TrueFalse:
			return { text: body.text, answer: { kind: 'true-false', value: body.answer } }
		case QuestionKind.Number:
			// Only a year: any other figure (money, counts) must be asked with options written for it
			if (!/\baño\b/i.test(body.text) || !Number.isInteger(body.answer) || body.answer < FIRST_YEAR || body.answer > LAST_YEAR) return null
			return { text: body.text, answer: { kind: 'year', year: body.answer } }
		default:
			return null
	}
}

export function forGame(q: Question): GameQuestion | null {
	const film = /^film:(\d+)$/.exec(q.about)
	const game = playable(q)
	if (!film || !game) return null
	return { id: q.id, film: Number(film[1]), weight: voteFactor(q), ...game }
}
