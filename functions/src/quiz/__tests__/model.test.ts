import { describe, expect, it } from 'vitest'
import { AudioProvider, LIMITS, type QuestionBody, QuestionKind, validateBody } from '../model'

const choice = (extra: Partial<Record<string, unknown>> = {}) => ({
	kind: QuestionKind.Choice,
	text: '¿Quién dirigió «Tiburón»?',
	answer: 'Steven Spielberg',
	options: ['George Lucas', 'Martin Scorsese', 'Brian De Palma'],
	...extra,
})

describe('what each kind of question must carry', () => {
	it.each<[string, QuestionBody]>([
		['an open question, with no options', { kind: QuestionKind.Open, text: '¿En qué país se rodó?', answer: 'Malta', options: [] }],
		['an open question that can also be shown with options', { kind: QuestionKind.Open, text: '¿En qué país se rodó?', answer: 'Malta', options: ['Grecia', 'Chipre', 'Italia'] }],
		['a choice', choice() as QuestionBody],
		['a number', { kind: QuestionKind.Number, text: '¿Cuántos Óscar ganó «Titanic»?', answer: 11 }],
		['a true or false', { kind: QuestionKind.TrueFalse, text: '«Alien» se rodó en Pinewood.', answer: true }],
		['two truths and a lie', { kind: QuestionKind.Truths, text: 'Sobre «Casablanca»', truths: ['Se rodó en 1942.', 'Ganó el Óscar a la mejor película.'], lie: 'Se rodó en Marruecos.' }],
		['a quote', { kind: QuestionKind.Quote, quote: 'Que la Fuerza te acompañe.', speaker: 'Han Solo', answer: 'La guerra de las galaxias', options: ['Star Trek', 'Dune', 'Alien'] }],
		['a quote with no stored options, which the game fills from its pool', { kind: QuestionKind.Quote, quote: 'Siempre nos quedará París.', answer: 'Casablanca', options: [] }],
		[
			'a soundtrack clip',
			{ kind: QuestionKind.Audio, track: { provider: AudioProvider.ITunes, id: '123', title: 'Main Title', artist: 'John Williams' }, answer: 'Tiburón', options: ['Alien', 'Orca', 'Piraña'] },
		],
	])('accepts %s', (_, body) => {
		expect(validateBody(body)).toEqual([])
	})

	it.each([
		['an unknown kind', { ...choice(), kind: 'riddle' }, 'kind'],
		['a choice without exactly three wrong options', choice({ options: ['A', 'B'] }), 'options'],
		['an option that repeats the answer, whatever the case and accents', choice({ options: ['steven spielberg', 'B', 'C'] }), 'options'],
		['the same option twice', choice({ options: ['B', 'B', 'C'] }), 'options'],
		['an open question with one or two options', { kind: QuestionKind.Open, text: 'x?', answer: 'y', options: ['a'] }, 'options'],
		['an empty text', choice({ text: '  ' }), 'text'],
		['a text over the limit', choice({ text: 'x'.repeat(LIMITS.text + 1) }), 'text'],
		['an answer over the limit', choice({ answer: 'x'.repeat(LIMITS.answer + 1) }), 'answer'],
		['a number that is not a number', { kind: QuestionKind.Number, text: '¿Cuántos?', answer: '11' }, 'answer'],
		['a true or false answered with a string', { kind: QuestionKind.TrueFalse, text: 'x', answer: 'true' }, 'answer'],
		['two truths that are three', { kind: QuestionKind.Truths, text: 'x', truths: ['a', 'b', 'c'], lie: 'd' }, 'truths'],
		['a lie equal to a truth', { kind: QuestionKind.Truths, text: 'x', truths: ['a', 'b'], lie: 'A' }, 'lie'],
		['a quote over the limit', { kind: QuestionKind.Quote, quote: 'x'.repeat(LIMITS.quote + 1), answer: 'F', options: ['a', 'b', 'c'] }, 'quote'],
		['a soundtrack clip from an unknown provider', { kind: QuestionKind.Audio, track: { provider: 'napster', id: '1', title: 't', artist: 'a' }, answer: 'F', options: ['a', 'b', 'c'] }, 'track'],
		['not an object', 'hola', 'kind'],
	])('refuses %s', (_, body, field) => {
		const problems = validateBody(body)
		expect(problems.length).toBeGreaterThan(0)
		expect(problems.join(' ')).toContain(field)
	})
})
