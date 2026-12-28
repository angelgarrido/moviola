import { describe, expect, it } from 'vitest'
import { AnswerType, QuestionKind, QuestionPurpose, Topic } from '../model'
import { parseCheck, parseExtract, parsePlan, parseQuotes, parseSoundtrackPick, parseWrite, quoteIsOnPage } from '../outputs'

const entities = ['film-1', 'person-2']

describe('the extract step: facts from one page', () => {
	const fact = { about: 'film-1', statement: 'Se rodó en Martha’s Vineyard en 1974.', topic: Topic.Production, interest: 4, refersTo: '1974', timeSensitive: false, citesSite: '' }

	it('keeps well-formed facts about the entities it was given', () => {
		expect(parseExtract({ facts: [fact] }, entities)).toEqual({ facts: [fact], same: [], dropped: 0 })
	})

	it.each([
		['about an entity it was not given', { ...fact, about: 'film-9' }],
		['with an interest outside 1–5', { ...fact, interest: 7 }],
		['with an unknown topic', { ...fact, topic: 'politics' }],
		['with an empty statement', { ...fact, statement: ' ' }],
		['with a statement too long to be our own words', { ...fact, statement: 'x'.repeat(400) }],
	])('drops a fact %s, and counts it', (_, bad) => {
		expect(parseExtract({ facts: [fact, bad] }, entities)).toEqual({ facts: [fact], same: [], dropped: 1 })
	})

	it.each([
		['no facts list', {}],
		['not an object', 'texto'],
		['null', null],
	])('a malformed output (%s) is null', (_, output) => {
		expect(parseExtract(output, entities)).toBeNull()
	})
})

describe('the write step: questions from facts', () => {
	const written = {
		fact: 0,
		kind: QuestionKind.Choice,
		text: '¿Dónde se rodó «Tiburón»?',
		answer: 'Martha’s Vineyard',
		options: ['Malibú', 'Cape Cod', 'Nantucket'],
		truths: [],
		lie: '',
		number: 0,
		truth: false,
		difficulty: 'medium',
	}

	it('maps the flat output to a question body per kind', () => {
		const parsed = parseWrite(
			{
				questions: [
					written,
					{ ...written, kind: QuestionKind.Number, text: '¿En qué año se rodó?', number: 1974, options: [] },
					{ ...written, kind: QuestionKind.TrueFalse, text: 'Se rodó en California.', truth: false, options: [] },
				],
			},
			1,
		)!
		expect(parsed.questions.map((q) => q.body)).toEqual([
			{ kind: QuestionKind.Choice, text: written.text, answer: written.answer, options: written.options },
			{ kind: QuestionKind.Number, text: '¿En qué año se rodó?', answer: 1974 },
			{ kind: QuestionKind.TrueFalse, text: 'Se rodó en California.', answer: false },
		])
		expect(parsed.questions[0]).toMatchObject({ fact: 0, difficulty: 'medium' })
		expect(parsed.dropped).toBe(0)
	})

	it.each([
		['that points at a fact it was not given', { ...written, fact: 3 }],
		['whose body is invalid (an option repeats the answer)', { ...written, options: ['Martha’s vineyard', 'b', 'c'] }],
		['with an unknown difficulty', { ...written, difficulty: 'impossible' }],
		['of a kind this step never writes', { ...written, kind: QuestionKind.Audio }],
	])('drops a question %s', (_, bad) => {
		expect(parseWrite({ questions: [written, bad] }, 1)).toMatchObject({ dropped: 1 })
	})
})

describe('the check step: a second opinion on each question', () => {
	const fixed = {
		kind: 'choice',
		text: '¿Cómo se llamaba el tiburón mecánico?',
		answer: 'Bruce',
		options: ['Moby', 'Steve', 'Frank'],
		number: 0,
		truth: false,
		truths: [],
		lie: '',
		emojis: '',
		difficulty: 'medium',
	}

	it('returns the verdict for each question it was given, and treats a missing verdict as a rejection', () => {
		expect(
			parseCheck(
				{
					verdicts: [
						{ question: 0, verdict: 'pass', reason: '', fixed: null },
						{ question: 1, verdict: 'reject', reason: '7: da la respuesta', fixed: null },
						{ question: 2, verdict: 'fix', reason: '5: suena raro', fixed },
					],
				},
				4,
			),
		).toEqual([
			{ verdict: 'pass', reason: '' },
			{ verdict: 'reject', reason: '7: da la respuesta' },
			{ verdict: 'fix', reason: '5: suena raro', fixed: { body: { kind: QuestionKind.Choice, text: fixed.text, answer: 'Bruce', options: ['Moby', 'Steve', 'Frank'] }, difficulty: 'medium' } },
			{ verdict: 'reject', reason: 'no verdict' },
		])
	})

	it('reads a fixed emoji plot, which the write step never writes', () => {
		expect(parseCheck({ verdicts: [{ question: 0, verdict: 'fix', reason: '2', fixed: { ...fixed, kind: 'emoji', emojis: '🦈 🩸 🏖️' } }] }, 1)[0]).toEqual({
			verdict: 'fix',
			reason: '2',
			fixed: { body: { kind: QuestionKind.Emoji, emojis: '🦈🩸🏖️', answer: 'Bruce', options: [] }, difficulty: 'medium' },
		})
	})

	it.each([
		['missing', null],
		['of an unknown kind', { ...fixed, kind: 'audio' }],
		['breaking a body rule', { ...fixed, options: ['Bruce', 'Moby', 'Steve'] }],
		['with an unknown difficulty', { ...fixed, difficulty: 'imposible' }],
	])('a fix whose question is %s keeps the verdict, with no question to keep', (_, bad) => {
		expect(parseCheck({ verdicts: [{ question: 0, verdict: 'fix', reason: '5', fixed: bad }] }, 1)).toEqual([{ verdict: 'fix', reason: '5', fixed: null }])
	})

	it.each([
		['a malformed output', { verdicts: 'sí' }],
		['an unknown verdict', { verdicts: [{ question: 0, verdict: 'ok', reason: '' }] }],
		['the old ok/reason form', { verdicts: [{ question: 0, ok: true, reason: '' }] }],
	])('%s rejects the question', (_, output) => {
		expect(parseCheck(output, 1)).toEqual([{ verdict: 'reject', reason: 'no verdict' }])
	})
})

describe('the quote step: famous lines, copied exactly', () => {
	const page = 'Rick: Siempre nos quedará París.\nIlsa: Tócala otra vez, Sam.'
	it('a quote must be on the page word for word, apart from spaces and curly quotes', () => {
		expect(quoteIsOnPage('Siempre nos   quedará París.', page)).toBe(true)
		expect(quoteIsOnPage('«Tócala otra vez, Sam.»', page)).toBe(true)
		expect(quoteIsOnPage('Siempre tendremos París.', page)).toBe(false)
	})

	it('keeps only quotes that are on the page and about a given film', () => {
		const output = {
			quotes: [
				{ about: 'film-1', quote: 'Siempre nos quedará París.', speaker: 'Rick', fame: 5 },
				{ about: 'film-1', quote: 'Una frase inventada.', speaker: '', fame: 5 },
				{ about: 'film-7', quote: 'Tócala otra vez, Sam.', speaker: 'Ilsa', fame: 4 },
			],
		}
		expect(parseQuotes(output, page, entities)).toEqual({ quotes: [{ about: 'film-1', quote: 'Siempre nos quedará París.', speaker: 'Rick', fame: 5 }], dropped: 2 })
	})
})

describe('the extract step: facts we already hold', () => {
	const fact = { about: 'film-1', statement: 'Se rodó en 1974.', topic: Topic.Production, interest: 3, refersTo: '1974', timeSensitive: false, citesSite: '' }

	it('a fact the page repeats comes back as the number of the one we hold, not as a new fact', () => {
		const parsed = parseExtract(
			{
				facts: [
					{ ...fact, sameAs: -1 },
					{ ...fact, statement: 'Lo mismo, dicho de otro modo.', sameAs: 1 },
				],
			},
			entities,
			3,
		)!
		expect(parsed.facts).toEqual([fact])
		expect(parsed.same).toEqual([1])
	})

	it.each([[3], [-2], [1.5]])('a number that is not one of ours (%f) drops the fact', (sameAs) => {
		expect(parseExtract({ facts: [{ ...fact, sameAs }] }, entities, 3)).toEqual({ facts: [], same: [], dropped: 1 })
	})
})

describe('the plan step: is each fact worth a question, and how', () => {
	const plan = { fact: 0, worth: 4, purpose: QuestionPurpose.AboutFilm, kinds: [QuestionKind.Choice, QuestionKind.TrueFalse], answerType: AnswerType.Place, reason: 'Respuesta corta y conocida' }

	it('gives one plan per fact, by its number', () => {
		const plans = parsePlan({ plans: [plan, { ...plan, fact: 2, worth: 1, kinds: [] }] }, 3)
		expect(plans).toEqual([plan, null, { ...plan, fact: 2, worth: 1, kinds: [] }])
	})

	it.each([
		['a figure asked only as a number becomes four options', AnswerType.Number, [QuestionKind.Number], [QuestionKind.Choice]],
		[
			'a figure asked as a number and as options keeps the options once',
			AnswerType.Number,
			[QuestionKind.Number, QuestionKind.Choice, QuestionKind.TrueFalse],
			[QuestionKind.Choice, QuestionKind.TrueFalse],
		],
		['a year may still be asked as a number', AnswerType.Year, [QuestionKind.Number], [QuestionKind.Number]],
	])('%s', (_, answerType, kinds, expected) => {
		expect(parsePlan({ plans: [{ ...plan, answerType, kinds }] }, 1)[0]?.kinds).toEqual(expected)
	})

	it.each([
		['a worth outside 1–5', { worth: 6 }],
		['an unknown purpose', { purpose: 'quiz' }],
		['a kind the write step cannot write', { kinds: [QuestionKind.Audio] }],
		['a worthwhile fact with no kind', { kinds: [] }],
		['an unknown answer type', { answerType: 'colour' }],
		['a fact number it was not given', { fact: 7 }],
	])('drops a plan with %s, which leaves that fact unplanned', (_, change) => {
		expect(parsePlan({ plans: [{ ...plan, ...change }] }, 3)).toEqual([null, null, null])
	})

	it('a malformed answer plans nothing', () => {
		expect(parsePlan('no', 2)).toEqual([null, null])
	})
})

describe('the soundtrack pick: one of the candidates, by number', () => {
	it.each([
		['a candidate, as an index from 0', { belongs: true, track: 3, reason: ' The theme. ' }, { track: 2, reason: 'The theme.' }],
		['none from the film', { belongs: false, track: 0, reason: 'Another film of that name.' }, { track: null, reason: 'Another film of that name.' }],
		['a number below the list', { belongs: true, track: 0, reason: 'x' }, null],
		['a number past the list', { belongs: true, track: 4, reason: 'x' }, null],
		['a number that is not whole', { belongs: true, track: 1.5, reason: 'x' }, null],
		['an empty reason', { belongs: true, track: 1, reason: ' ' }, null],
		['a reason over 200 characters', { belongs: true, track: 1, reason: 'x'.repeat(201) }, null],
		['no belongs', { track: 1, reason: 'x' }, null],
		['no object', 'track 1', null],
	])('reads %s', (_, answer, expected) => {
		expect(parseSoundtrackPick(answer, 3)).toEqual(expected)
	})
})
