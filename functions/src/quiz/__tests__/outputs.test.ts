import { describe, expect, it } from 'vitest'
import { QuestionKind, Topic } from '../model'
import { parseCheck, parseExtract, parseQuotes, parseWrite, quoteIsOnPage } from '../outputs'

const entities = ['film-1', 'person-2']

describe('the extract step: facts from one page', () => {
	const fact = { about: 'film-1', statement: 'Se rodó en Martha’s Vineyard en 1974.', topic: Topic.Production, interest: 4, refersTo: '1974', timeSensitive: false, citesSite: '' }

	it('keeps well-formed facts about the entities it was given', () => {
		expect(parseExtract({ facts: [fact] }, entities)).toEqual({ facts: [fact], dropped: 0 })
	})

	it.each([
		['about an entity it was not given', { ...fact, about: 'film-9' }],
		['with an interest outside 1–5', { ...fact, interest: 7 }],
		['with an unknown topic', { ...fact, topic: 'politics' }],
		['with an empty statement', { ...fact, statement: ' ' }],
		['with a statement too long to be our own words', { ...fact, statement: 'x'.repeat(400) }],
	])('drops a fact %s, and counts it', (_, bad) => {
		expect(parseExtract({ facts: [fact, bad] }, entities)).toEqual({ facts: [fact], dropped: 1 })
	})

	it.each([['no facts list', {}], ['not an object', 'texto'], ['null', null]])('a malformed output (%s) is null', (_, output) => {
		expect(parseExtract(output, entities)).toBeNull()
	})
})

describe('the write step: questions from facts', () => {
	const written = { fact: 0, kind: QuestionKind.Choice, text: '¿Dónde se rodó «Tiburón»?', answer: 'Martha’s Vineyard', options: ['Malibú', 'Cape Cod', 'Nantucket'], truths: [], lie: '', number: 0, truth: false, difficulty: 'medium' }

	it('maps the flat output to a question body per kind', () => {
		const parsed = parseWrite({ questions: [written, { ...written, kind: QuestionKind.Number, text: '¿En qué año se rodó?', number: 1974, options: [] }, { ...written, kind: QuestionKind.TrueFalse, text: 'Se rodó en California.', truth: false, options: [] }] }, 1)!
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
	it('returns the verdict for each question it was given, and treats a missing verdict as a failure', () => {
		expect(parseCheck({ verdicts: [{ question: 0, ok: true, reason: '' }, { question: 1, ok: false, reason: 'da la respuesta' }] }, 3)).toEqual([
			{ ok: true, reason: '' }, { ok: false, reason: 'da la respuesta' }, { ok: false, reason: 'no verdict' },
		])
	})

	it('a malformed output fails every question', () => {
		expect(parseCheck({ verdicts: 'sí' }, 2)).toEqual([{ ok: false, reason: 'no verdict' }, { ok: false, reason: 'no verdict' }])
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
		const output = { quotes: [
			{ about: 'film-1', quote: 'Siempre nos quedará París.', speaker: 'Rick', fame: 5 },
			{ about: 'film-1', quote: 'Una frase inventada.', speaker: '', fame: 5 },
			{ about: 'film-7', quote: 'Tócala otra vez, Sam.', speaker: 'Ilsa', fame: 4 },
		] }
		expect(parseQuotes(output, page, entities)).toEqual({ quotes: [{ about: 'film-1', quote: 'Siempre nos quedará París.', speaker: 'Rick', fame: 5 }], dropped: 2 })
	})
})
