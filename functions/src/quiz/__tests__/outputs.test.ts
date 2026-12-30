import { describe, expect, it } from 'vitest'
import { AnswerType, QuestionKind, QuestionPurpose, Topic } from '../model'
import { ALBUM_CHECK_SCHEMA, parseAlbumCheck, parseCheck, parseExtract, parsePlan, parseQuotes, parseSoundtrackFame, parseWrite, quoteIsOnPage } from '../outputs'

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

	describe('tidies the wording the 2026-12-30 review found', () => {
		const tf = { ...written, kind: QuestionKind.TrueFalse, options: [], truth: true }
		it.each([
			['a «Verdadero o falso:» prefix', 'Verdadero o falso: el tiburón se llamaba Bruce.', 'El tiburón se llamaba Bruce.'],
			['the prefix in any case and with «¿…?»', '¿Verdadero o falso? el tiburón se llamaba Bruce.', 'El tiburón se llamaba Bruce.'],
			['the prefix with a dash', 'VERDADERO O FALSO — El tiburón se llamaba Bruce.', 'El tiburón se llamaba Bruce.'],
			['a statement without the prefix, untouched', 'El tiburón se llamaba Bruce.', 'El tiburón se llamaba Bruce.'],
		])('drops %s from a true or false statement', (_, text, tidy) => {
			expect(parseWrite({ questions: [{ ...tf, text }] }, 1)!.questions[0].body).toEqual({ kind: QuestionKind.TrueFalse, text: tidy, answer: true })
		})

		it.each([
			['a question missing its «¿»', 'Dónde se rodó «Tiburón»?', '¿Dónde se rodó «Tiburón»?'],
			['a question with an opening clause before its «¿»', 'En 1975, ¿dónde se rodó?', 'En 1975, ¿dónde se rodó?'],
			['a question that already opens with «¿»', '¿Dónde se rodó?', '¿Dónde se rodó?'],
			['a statement, which needs none', 'Sobre el rodaje', 'Sobre el rodaje'],
		])('adds the opening mark to %s', (_, text, tidy) => {
			expect(parseWrite({ questions: [{ ...written, text }] }, 1)!.questions[0].body).toMatchObject({ text: tidy })
		})

		it('tidies a question the check fixed, too', () => {
			const fix = { ...tf, kind: 'true-false', text: 'Verdadero o falso: se rodó en California.', truth: false, emojis: '' }
			expect(parseCheck({ verdicts: [{ question: 0, verdict: 'fix', reason: '5', fixed: fix }] }, 1)[0]).toMatchObject({ fixed: { body: { text: 'Se rodó en California.' } } })
		})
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

describe('the soundtrack fame: one whole 0–3 per listed track, or nothing', () => {
	const v = (track: unknown, fame: unknown, reason: unknown = 'Known.') => ({ track, fame, reason })
	it('reads one fame per track in the list order, as indexes from 0, whatever order the answer has', () => {
		expect(parseSoundtrackFame({ tracks: [v(2, 3, ' Eye of the Tiger is a hit. '), v(1, 0, 'A score cue.'), v(3, 2)] }, 3)).toEqual([
			{ fame: 0, reason: 'A score cue.' },
			{ fame: 3, reason: 'Eye of the Tiger is a hit.' },
			{ fame: 2, reason: 'Known.' },
		])
	})
	it.each([
		['a track missing', { tracks: [v(1, 3), v(2, 2)] }],
		['a track twice', { tracks: [v(1, 3), v(1, 2), v(3, 1)] }],
		['a track not on the list', { tracks: [v(1, 3), v(2, 2), v(4, 1)] }],
		['an extra track', { tracks: [v(1, 3), v(2, 2), v(3, 1), v(4, 1)] }],
		['a fame of 4', { tracks: [v(1, 4), v(2, 2), v(3, 1)] }],
		['a fame below 0', { tracks: [v(1, -1), v(2, 2), v(3, 1)] }],
		['a fame that is not whole', { tracks: [v(1, 1.5), v(2, 2), v(3, 1)] }],
		['a fame as text', { tracks: [v(1, '2'), v(2, 2), v(3, 1)] }],
		['an empty reason', { tracks: [v(1, 3, ' '), v(2, 2), v(3, 1)] }],
		['a reason over 200 characters', { tracks: [v(1, 3, 'x'.repeat(201)), v(2, 2), v(3, 1)] }],
		['a verdict that is no object', { tracks: [3, v(2, 2), v(3, 1)] }],
		['no list', { fame: 3 }],
		['no object', 'fame 3'],
	])('drops the whole answer with %s', (_, answer) => {
		expect(parseSoundtrackFame(answer, 3)).toBeNull()
	})
})

describe('the soundtrack album check: one verdict per listed album, or nothing', () => {
	const v = (album: unknown, belongs: unknown, reason: unknown = 'Same film.') => ({ album, belongs, reason })
	it('reads one verdict per album in the list order, whatever order the answer has', () => {
		expect(parseAlbumCheck({ albums: [v(2, false, ' The 1983 remake’s score. '), v(1, true)] }, 2)).toEqual([
			{ belongs: true, reason: 'Same film.' },
			{ belongs: false, reason: 'The 1983 remake’s score.' },
		])
	})
	it.each([
		['an album missing', { albums: [v(1, true)] }],
		['an album twice', { albums: [v(1, true), v(1, false)] }],
		['an album not on the list', { albums: [v(1, true), v(3, false)] }],
		['an extra album', { albums: [v(1, true), v(2, false), v(3, true)] }],
		['a verdict that is not a boolean', { albums: [v(1, 'yes'), v(2, false)] }],
		['an album number that is not whole', { albums: [v(1.5, true), v(2, false)] }],
		['an empty reason', { albums: [v(1, true, ' '), v(2, false)] }],
		['a reason over 200 characters', { albums: [v(1, true, 'x'.repeat(201)), v(2, false)] }],
		['a verdict that is no object', { albums: [true, v(2, false)] }],
		['no list', { belongs: true }],
		['no object', 'belongs'],
	])('drops the whole answer with %s', (_, answer) => {
		expect(parseAlbumCheck(answer, 2)).toBeNull()
	})
	// The model writes the fields in the schema's order: with the verdict first it committed to it before
	// reasoning (prod: La mujer pantera's 1982 remake album, «belongs: true» with a reason saying it was not)
	it('asks for the reason before the verdict', () => {
		const verdict = (ALBUM_CHECK_SCHEMA.properties.albums as { items: { properties: object; required: string[] } }).items
		expect(Object.keys(verdict.properties)).toEqual(['album', 'reason', 'belongs'])
		expect(verdict.required).toEqual(['album', 'reason', 'belongs'])
	})
})
