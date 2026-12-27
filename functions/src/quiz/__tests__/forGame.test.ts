import { describe, expect, it } from 'vitest'
import { forGame } from '../forGame'
import { CreatedBy, Difficulty, Domain, QuestionKind, QuestionStatus, Topic, type Question, type QuestionBody } from '../model'

const question = (body: QuestionBody, about = 'film:603', counts: Partial<Question> = {}): Question => ({
	id: 'q1', domain: Domain.Film, about, related: [], lang: 'es', topic: Topic.Trivia, difficulty: Difficulty.Medium, timeSensitive: false, status: QuestionStatus.Active, createdBy: CreatedBy.Pipeline, createdAt: '',
	body, sources: [{ url: 'https://hola.com/x', site: 'hola.com' }], shown: 0, asked: 0, correct: 0, likes: 0, dislikes: 0, wrong: 0, ...counts,
})

describe('what the screen gets of a bank question, for the lightning round', () => {
	it('a four-option question keeps its answer apart from the wrong options, with its film and weight', () => {
		const q = question({ kind: QuestionKind.Choice, text: '¿Quién dirigió «Matrix»?', answer: 'Las Wachowski', options: ['Spielberg', 'Nolan', 'Cameron'] }, 'film:603', { shown: 4, likes: 3, dislikes: 1 })
		expect(forGame(q)).toEqual({ id: 'q1', film: 603, text: '¿Quién dirigió «Matrix»?', weight: 4 / 6, answer: { kind: 'choice', right: 'Las Wachowski', wrong: ['Spielberg', 'Nolan', 'Cameron'] } })
	})

	it('a true-or-false keeps its value, and a never-shown question gets the newcomer bonus', () => {
		expect(forGame(question({ kind: QuestionKind.TrueFalse, text: 'Se rodó en Sídney.', answer: true }))).toMatchObject({ weight: 0.6, answer: { kind: 'true-false', value: true } })
	})

	it.each([
		['a year asked as a number', { kind: QuestionKind.Number, text: '¿En qué año se rodó?', answer: 1998 }, { kind: 'year', year: 1998 }],
		['money, which must stay A–D with given figures', { kind: QuestionKind.Number, text: '¿Cuánto recaudó, en millones?', answer: 463 }, null],
		['a count that looks like a year', { kind: QuestionKind.Number, text: '¿Cuántos extras salen?', answer: 1999 }, null],
		['a year with decimals', { kind: QuestionKind.Number, text: '¿En qué año?', answer: 1998.5 }, null],
		['an open question', { kind: QuestionKind.Open, text: '¿Quién?', answer: 'Neo', options: [] }, null],
		['two truths and a lie', { kind: QuestionKind.Truths, text: '¿Cuál es mentira?', truths: ['a', 'b'], lie: 'c' }, null],
		['a quote', { kind: QuestionKind.Quote, quote: 'Hola', answer: 'Matrix', options: [] }, null],
	] as [string, QuestionBody, unknown][])('%s', (_, body, answer) => {
		const got = forGame(question(body))
		if (answer === null) expect(got).toBeNull()
		else expect(got?.answer).toEqual(answer)
	})

	it.each(['person:6384', 'saga:2344', 'film:abc'])('skips one about %s: the screen must be able to name its film', (about) => {
		expect(forGame(question({ kind: QuestionKind.TrueFalse, text: 'x', answer: false }, about))).toBeNull()
	})
})
