import { describe, expect, it } from 'vitest'
import { factHash, questionHash } from '../fingerprint'
import { AudioProvider, type QuestionBody, QuestionKind } from '../model'

const open = (text: string, answer: string): QuestionBody => ({ kind: QuestionKind.Open, text, answer, options: [] })

describe('the content fingerprint of a question', () => {
	const base = questionHash({ about: 'film:578', body: open('¿Cómo se llamaba el tiburón mecánico?', 'Bruce') })

	it('is a sha256 in hex', () => {
		expect(base).toMatch(/^[0-9a-f]{64}$/)
	})

	it.each([
		['extra spaces', open('  ¿Cómo  se llamaba el tiburón   mecánico? ', 'Bruce')],
		['no accents', open('¿Como se llamaba el tiburon mecanico?', 'Bruce')],
		['other case and punctuation', open('CÓMO SE LLAMABA EL TIBURÓN MECÁNICO', 'bruce.')],
		['options, which are not content', { kind: QuestionKind.Open, text: '¿Cómo se llamaba el tiburón mecánico?', answer: 'Bruce', options: ['Jaws', 'Moby', 'Willy'] }],
	] as const)('is the same with %s', (_, body) => {
		expect(questionHash({ about: 'film:578', body: body as QuestionBody })).toBe(base)
	})

	it.each([
		['another answer', 'film:578', open('¿Cómo se llamaba el tiburón mecánico?', 'Bob')],
		['another entity', 'film:579', open('¿Cómo se llamaba el tiburón mecánico?', 'Bruce')],
		['another kind', 'film:578', { kind: QuestionKind.Choice, text: '¿Cómo se llamaba el tiburón mecánico?', answer: 'Bruce', options: ['A', 'B', 'C'] }],
	] as const)('differs with %s', (_, about, body) => {
		expect(questionHash({ about, body: body as QuestionBody })).not.toBe(base)
	})

	it.each([
		['number', { kind: QuestionKind.Number, text: '¿En qué año?', answer: 1975 }, { kind: QuestionKind.Number, text: '¿En qué año?', answer: 1976 }],
		['true or false', { kind: QuestionKind.TrueFalse, text: '¿Es verdad?', answer: true }, { kind: QuestionKind.TrueFalse, text: '¿Es verdad?', answer: false }],
		['truths', { kind: QuestionKind.Truths, text: 'Dos verdades', truths: ['a', 'b'], lie: 'c' }, { kind: QuestionKind.Truths, text: 'Dos verdades', truths: ['a', 'c'], lie: 'b' }],
		['quote', { kind: QuestionKind.Quote, quote: 'Un barco más grande', answer: 'Tiburón', options: [] }, { kind: QuestionKind.Quote, quote: 'Un barco más grande', answer: 'Orca', options: [] }],
		[
			'audio',
			{ kind: QuestionKind.Audio, track: { provider: AudioProvider.ITunes, id: '1', title: 'Main Title', artist: 'John Williams' }, answer: 'Tiburón', options: [] },
			{ kind: QuestionKind.Audio, track: { provider: AudioProvider.ITunes, id: '2', title: 'Main Title', artist: 'John Williams' }, answer: 'Tiburón', options: [] },
		],
	] as const)('tells apart two %s questions', (_, a, b) => {
		expect(questionHash({ about: 'film:578', body: a as QuestionBody })).not.toBe(questionHash({ about: 'film:578', body: b as QuestionBody }))
	})

	it('tells apart two emoji plots, which normalising text would erase', () => {
		const a: QuestionBody = { kind: QuestionKind.Emoji, emojis: '🦈🏖️🚤', answer: 'Tiburón', options: [] }
		const b: QuestionBody = { kind: QuestionKind.Emoji, emojis: '🚢🧊💔', answer: 'Tiburón', options: [] }
		expect(questionHash({ about: 'film:578', body: a })).not.toBe(questionHash({ about: 'film:578', body: b }))
	})

	it('reads two truths in any order as the same question', () => {
		const a: QuestionBody = { kind: QuestionKind.Truths, text: 'Dos verdades', truths: ['a', 'b'], lie: 'c' }
		const b: QuestionBody = { kind: QuestionKind.Truths, text: 'Dos verdades', truths: ['b', 'a'], lie: 'c' }
		expect(questionHash({ about: 'film:578', body: a })).toBe(questionHash({ about: 'film:578', body: b }))
	})
})

describe('the content fingerprint of a fact', () => {
	it.each([
		['the same statement written differently', 'film:578', 'el tiburon  mecanico se llamaba BRUCE', true],
		['another statement', 'film:578', 'El tiburón mecánico se llamaba Bob.', false],
		['another entity', 'film:579', 'El tiburón mecánico se llamaba Bruce.', false],
	] as const)('%s → same: %s', (_, entity, statement, same) => {
		const base = factHash({ entity: 'film:578', statement: 'El tiburón mecánico se llamaba Bruce.' })
		expect(factHash({ entity, statement }) === base).toBe(same)
	})
})
