import { describe, expect, it } from 'vitest'
import { contentFilmIds, curiosities, emojiPlots, forGame, gameQuestions } from '../forGame'
import {
	AnswerType,
	AudioProvider,
	CreatedBy,
	Difficulty,
	Domain,
	EmojiVariant,
	type Question,
	type QuestionBody,
	QuestionCategory,
	QuestionKind,
	QuestionPurpose,
	QuestionStatus,
	QuestionType,
	Topic,
} from '../model'
import type { FactItem } from '../store'
import { memoryStore } from './fakes'

const question = (body: QuestionBody, about = 'film:603', counts: Partial<Question> = {}): Question => ({
	id: 'q1',
	domain: Domain.Film,
	category: QuestionCategory.Cinema,
	type: QuestionType.Trivia,
	about,
	related: [],
	lang: 'es',
	topic: Topic.Trivia,
	difficulty: Difficulty.Medium,
	timeSensitive: false,
	status: QuestionStatus.Active,
	createdBy: CreatedBy.Pipeline,
	createdAt: '',
	body,
	sources: [{ url: 'https://hola.com/x', site: 'hola.com' }],
	shown: 0,
	asked: 0,
	correct: 0,
	likes: 0,
	dislikes: 0,
	wrong: 0,
	...counts,
})

describe('what the screen gets of a bank question, for the lightning round', () => {
	it('a four-option question keeps its answer apart from the wrong options, with its film and weight', () => {
		const q = question({ kind: QuestionKind.Choice, text: '¿Quién dirigió «Matrix»?', answer: 'Las Wachowski', options: ['Spielberg', 'Nolan', 'Cameron'] }, 'film:603', {
			shown: 4,
			likes: 3,
			dislikes: 1,
		})
		expect(forGame(q)).toEqual({ id: 'q1', film: 603, text: '¿Quién dirigió «Matrix»?', weight: 4 / 6, answer: { kind: 'choice', right: 'Las Wachowski', wrong: ['Spielberg', 'Nolan', 'Cameron'] } })
	})

	it('a true-or-false keeps its value, and a never-shown question gets the newcomer bonus', () => {
		expect(forGame(question({ kind: QuestionKind.TrueFalse, text: 'Se rodó en Sídney.', answer: true }))).toMatchObject({ weight: 0.6, answer: { kind: 'true-false', value: true } })
	})

	it.each([
		['a year asked with «año»', { kind: QuestionKind.Number, text: '¿En qué año se rodó?', answer: 1998 }, { kind: 'year', year: 1998 }],
		['a year asked with «cuándo»', { kind: QuestionKind.Number, text: '¿Cuándo se estrenó en España?', answer: 2001 }, { kind: 'year', year: 2001 }],
		['a year asked with «fecha», in capitals', { kind: QuestionKind.Number, text: '¿FECHA de su estreno?', answer: 1977 }, { kind: 'year', year: 1977 }],
		['money, played as a figure with options', { kind: QuestionKind.Number, text: '¿Cuánto recaudó, en millones?', answer: 463 }, { kind: 'figure', value: 463 }],
		['a count that looks like a year, played as a figure', { kind: QuestionKind.Number, text: '¿Cuántos extras salen?', answer: 1999 }, { kind: 'figure', value: 1999 }],
		['«años» of age is not a year', { kind: QuestionKind.Number, text: '¿Cuántos años tenía?', answer: 1990 }, { kind: 'figure', value: 1990 }],
		['zero', { kind: QuestionKind.Number, text: '¿Cuántos Óscar ganó?', answer: 0 }, { kind: 'figure', value: 0 }],
		['a year with decimals is a figure', { kind: QuestionKind.Number, text: '¿En qué año?', answer: 1998.5 }, { kind: 'figure', value: 1998.5 }],
		['a negative number', { kind: QuestionKind.Number, text: '¿Cuántos?', answer: -3 }, null],
		[
			'an open question with three stored wrong options, played as four',
			{ kind: QuestionKind.Open, text: '¿Quién?', answer: 'Neo', options: ['Trinity', 'Morfeo', 'Smith'] },
			{ kind: 'choice', right: 'Neo', wrong: ['Trinity', 'Morfeo', 'Smith'] },
		],
		['an open question with no options, never free text', { kind: QuestionKind.Open, text: '¿Quién?', answer: 'Neo', options: [] }, null],
		['two truths and a lie, played as «which is the lie»', { kind: QuestionKind.Truths, text: '¿Cuál es mentira?', truths: ['a', 'b'], lie: 'c' }, { kind: 'lie', lie: 'c', truths: ['a', 'b'] }],
		['a quote, whose answer is the film itself', { kind: QuestionKind.Quote, quote: 'Hola', answer: 'Matrix', options: [] }, { kind: 'film', wrong: [] }],
		['an audio clip, which is a turn of its own', { kind: QuestionKind.Audio, track: { provider: AudioProvider.ITunes, id: '1', title: 't', artist: 'a' }, answer: 'Matrix', options: [] }, null],
	] as [string, QuestionBody, unknown][])('%s', (_, body, answer) => {
		const got = forGame(question(body))
		if (answer === null) expect(got).toBeNull()
		else expect(got?.answer).toEqual(answer)
	})

	it.each([
		[AnswerType.Year, { kind: 'year', year: 1999 }],
		[AnswerType.Number, { kind: 'figure', value: 1999 }],
		[undefined, { kind: 'figure', value: 1999 }],
	])("a number in the years' range with no year word is a year only when its plan says so (%s)", (type, answer) => {
		expect(forGame(question({ kind: QuestionKind.Number, text: '¿Se estrenó?', answer: 1999 }), type)?.answer).toEqual(answer)
	})

	it('reads the answer type from the plan of the fact a number question was written from', async () => {
		const store = memoryStore()
		const fact = (id: string, answerType: AnswerType) => ({ id, entity: 'film:603', statement: 'x', plan: { answerType } }) as unknown as FactItem
		store.data.facts.push(fact('f1', AnswerType.Year), fact('f2', AnswerType.Number))
		const asked = (id: string, facts: string[]) => question({ kind: QuestionKind.Number, text: '¿Se estrenó?', answer: 1999 }, 'film:603', { id, facts })
		const quote = question({ kind: QuestionKind.Quote, quote: 'x', answer: 'y', options: [] }, 'film:603', { id: 'd' })
		const got = await gameQuestions([asked('a', ['f1']), asked('b', ['f2']), asked('c', []), quote], store)
		expect(got.map((q) => [q.id, q.answer])).toEqual([
			['a', { kind: 'year', year: 1999 }],
			['b', { kind: 'figure', value: 1999 }],
			['c', { kind: 'figure', value: 1999 }],
			['d', { kind: 'film', wrong: [] }],
		])
	})

	it('a quote shows the dubbed line and the original, never the speaker, and asks for the film', () => {
		const q = question(
			{
				kind: QuestionKind.Quote,
				quote: 'Francamente, querida, me importa un bledo.',
				original: "Frankly, my dear, I don't give a damn.",
				speaker: 'Rhett Butler',
				answer: 'Lo que el viento se llevó',
				options: ['Casablanca', 'Rebeca', 'Laura'],
			},
			'film:770',
		)
		expect(forGame(q)).toEqual({
			id: 'q1',
			film: 770,
			text: '¿De qué película es esta frase?',
			weight: 0.6,
			quote: { line: 'Francamente, querida, me importa un bledo.', original: "Frankly, my dear, I don't give a damn." },
			answer: { kind: 'film', wrong: ['Casablanca', 'Rebeca', 'Laura'] },
		})
	})

	it('a quote without its original shows the line alone', () => {
		expect(forGame(question({ kind: QuestionKind.Quote, quote: 'Hola', answer: 'Matrix', options: [] }))?.quote).toEqual({ line: 'Hola' })
	})

	it('the plot in emojis is a turn clue said aloud, never a lightning question', () => {
		expect(forGame(question({ kind: QuestionKind.Emoji, emojis: '🦈🩸🏖️👥', answer: 'Tiburón', options: [] }, 'film:578'))).toBeNull()
	})

	it('the emoji questions go apart, one per film and variant, only for films; old ones without a variant are plots', () => {
		const emoji = (id: string, about: string, emojis: string, extra: { variant?: EmojiVariant; likes?: number; dislikes?: number; shown?: number } = {}) => {
			const { variant, ...counts } = extra
			return question({ kind: QuestionKind.Emoji, emojis, answer: 'x', options: [], ...(variant ? { variant } : {}) }, about, { id, type: QuestionType.EmojiPlot, ...counts })
		}
		const trivia = question({ kind: QuestionKind.TrueFalse, text: 'x', answer: true }, 'film:578', { id: 't' })
		expect(
			emojiPlots([
				emoji('a', 'film:578', '🦈🩸🏖️👥'),
				emoji('b', 'film:578', '🦈🚤🎣', { variant: EmojiVariant.Plot }),
				emoji('t1', 'film:578', '🦈', { variant: EmojiVariant.Title, likes: 3, dislikes: 1, shown: 4 }),
				emoji('c', 'person:1', '🎬🎬🎬'),
				trivia,
				emoji('d', 'film:603', '💊🕶️🐇'),
			]),
		).toEqual([
			{ id: 'a', film: 578, emojis: '🦈🩸🏖️👥', variant: EmojiVariant.Plot, weight: 0.6, difficulty: Difficulty.Medium },
			// Weighed by its votes, as every bank question: (3 + 1) / (3 + 1 + 2)
			{ id: 't1', film: 578, emojis: '🦈', variant: EmojiVariant.Title, weight: 4 / 6, difficulty: Difficulty.Medium },
			{ id: 'd', film: 603, emojis: '💊🕶️🐇', variant: EmojiVariant.Plot, weight: 0.6, difficulty: Difficulty.Medium },
		])
	})

	it('lists, per turn kind, the films the bank has content for: an emoji plot, a quiz question, two curiosities or more', () => {
		const emoji = (about: string, status = QuestionStatus.Active) => question({ kind: QuestionKind.Emoji, emojis: '🦈🩸', answer: 'x', options: [] }, about, { type: QuestionType.EmojiPlot, status })
		const quiz = (about: string, body: QuestionBody = { kind: QuestionKind.TrueFalse, text: 'Se rodó en Sídney.', answer: true }) => question(body, about, { purpose: QuestionPurpose.AboutFilm })
		const curiosity = (about: string, status = QuestionStatus.Active) =>
			question({ kind: QuestionKind.Open, text: '¿Qué película de 2006 se rodó en un mes?', answer: 'x', options: [] }, about, { purpose: QuestionPurpose.GuessFilm, status })
		const quote = question({ kind: QuestionKind.Quote, quote: 'Hola', answer: 'x', options: [] }, 'film:111', { type: QuestionType.Quote, purpose: QuestionPurpose.GuessFilm })
		const items = [
			emoji('film:578'),
			emoji('film:578'),
			emoji('film:603', QuestionStatus.Hidden),
			emoji('person:1'),
			emoji('film:abc'),
			quiz('film:680'),
			quiz('film:681', { kind: QuestionKind.Open, text: '¿Quién?', answer: 'x', options: [] }),
			quote,
			curiosity('film:700'),
			curiosity('film:700'),
			curiosity('film:701'),
			curiosity('film:702'),
			curiosity('film:702', QuestionStatus.Hidden),
		]
		expect(contentFilmIds(items)).toEqual({ emoji: [578], quiz: [680], curiosities: [700] })
	})

	it('a question that asks for the film is a curiosity, never a lightning question: the round names its film above it', async () => {
		const guess = question({ kind: QuestionKind.Choice, text: '¿Qué película de 1999 rodó sus peleas en Sídney?', answer: 'Matrix', options: ['A', 'B', 'C'] }, 'film:603', {
			id: 'g',
			purpose: QuestionPurpose.GuessFilm,
		})
		const about = question({ kind: QuestionKind.TrueFalse, text: 'Se rodó en Sídney.', answer: true }, 'film:603', { id: 'a', purpose: QuestionPurpose.AboutFilm })
		expect((await gameQuestions([guess, about], memoryStore())).map((q) => q.id)).toEqual(['a'])
		expect(curiosities([guess, about])).toEqual([{ id: 'g', film: 603, text: '¿Qué película de 1999 rodó sus peleas en Sídney?', weight: 0.6 }])
	})

	it.each([
		['hidden', { status: QuestionStatus.Hidden }],
		['about a person', { about: 'person:1' }],
		['a famous quote', { type: QuestionType.Quote }],
	])('a curiosity is never one %s', (_, change) => {
		const q = question({ kind: QuestionKind.Open, text: '¿Qué película…?', answer: 'x', options: [] }, 'film:603', { purpose: QuestionPurpose.GuessFilm, ...change })
		expect(curiosities([q])).toEqual([])
	})

	it.each(['person:6384', 'saga:2344', 'film:abc'])('skips one about %s: the screen must be able to name its film', (about) => {
		expect(forGame(question({ kind: QuestionKind.TrueFalse, text: 'x', answer: false }, about))).toBeNull()
	})
})
