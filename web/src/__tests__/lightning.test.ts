import { describe, expect, it } from 'vitest'
import { type BankQuestion, buildLightning, fromBank, pickBank, type LightningFilm } from '../lightning'

/** Azar determinista para que cada prueba sea repetible */
function seeded(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296
		return seed / 4294967296
	}
}

const film = (i: number, extra: Partial<LightningFilm> = {}): LightningFilm => ({
	title: `Película ${i}`, original: `Movie ${i}`, year: 1970 + i * 3, poster: `p${i}`,
	cast: ['A', 'B', 'C', 'D', 'E'].map((letter, order) => ({ name: `Actor ${letter}${i}`, character: `Personaje ${letter}${i}` })),
	...extra,
})
const films = Array.from({ length: 6 }, (_, i) => film(i + 1))

describe('the lightning round questions', () => {
	it('builds up to five, every one with four distinct options and its answer among them', () => {
		const round = buildLightning(films, seeded(3))
		expect(round).toHaveLength(5)
		for (const { question, answer } of round) {
			expect(question.options).toHaveLength(4)
			expect(new Set(question.options).size).toBe(4)
			expect(answer).toBeGreaterThanOrEqual(0)
			expect(answer).toBeLessThan(4)
		}
	})

	it('mixes the kinds and never asks the same thing twice', () => {
		const round = buildLightning(films, seeded(7))
		expect(new Set(round.map((q) => q.question.kind)).size).toBeGreaterThanOrEqual(3)
		expect(new Set(round.map((q) => q.question.text)).size).toBe(round.length)
	})

	it('a year question names the film, shows its poster and offers nearby years as the wrong answers', () => {
		const round = buildLightning([film(1)], seeded(1), { kinds: ['year'] })
		const [{ question, answer }] = round
		expect(question.text).toBe('¿En qué año se estrenó «Película 1»?')
		expect(question.film).toEqual({ title: 'Película 1', poster: 'p1' })
		expect(question.options[answer]).toBe('1973')
		for (const option of question.options) expect(Math.abs(Number(option) - 1973)).toBeLessThanOrEqual(5)
	})

	it('«which came first» offers four films of different years, the oldest being right, and shows no single film', () => {
		const [{ question, answer }] = buildLightning(films, seeded(2), { kinds: ['first'] })
		expect(question.text).toBe('¿Cuál se estrenó antes?')
		expect(question.film).toBeUndefined()
		const years = question.options.map((title) => films.find((f) => f.title === title)!.year)
		expect(new Set(years).size).toBe(4)
		expect(years[answer]).toBe(Math.min(...years))
	})

	it('an original-title question never shows the answer in its text, and skips films whose original is the same title', () => {
		const same = film(9, { original: 'Película 9' })
		const round = buildLightning([same, ...films], seeded(4), { kinds: ['original'], count: 10 })
		for (const { question, answer } of round) {
			expect(question.text).not.toContain(question.options[answer])
			expect(question.film?.title).not.toBe('Película 9')
		}
	})

	it('a character question asks who an actor plays, with characters from the same film, leaving out voices and any that carry the title', () => {
		const tricky = film(1, { cast: [
			{ name: 'Ana', character: 'Lola' }, { name: 'Bea', character: 'El fantasma de Película 1' }, { name: 'Carla', character: 'Gato (voz)' },
			{ name: 'Dani', character: 'Rita' }, { name: 'Eva', character: 'Marta' }, { name: 'Flor', character: 'Sara' },
		] })
		const [{ question, answer }] = buildLightning([tricky], seeded(5), { kinds: ['character'] })
		expect(question.text).toMatch(/^¿A quién da vida (Ana|Dani|Eva|Flor) en «Película 1»\?$/)
		expect([...question.options].sort()).toEqual(['Lola', 'Marta', 'Rita', 'Sara'])
		const actor = /da vida (\w+) en/.exec(question.text)![1]
		expect(tricky.cast.find((p) => p.name === actor)!.character).toBe(question.options[answer])
	})

	it.each([
		['no films', []],
		['films without years, originals or cast', [{ title: 'Sola', year: 0, cast: [] }]],
	])('builds nothing from %s', (_, list) => {
		expect(buildLightning(list as LightningFilm[], seeded(1))).toEqual([])
	})
})

describe('bank questions in the lightning round', () => {
	const bank = (answer: BankQuestion['answer'], extra: Partial<BankQuestion> = {}): BankQuestion => ({ id: 'q1', film: 1, text: '¿Pregunta del banco?', weight: 1, answer, ...extra })

	it('a four-option one shuffles its answer among the wrong ones and names its film', () => {
		const built = fromBank(bank({ kind: 'choice', right: 'Sí', wrong: ['No', 'Quizá', 'Nunca'] }), film(1), seeded(2))!
		expect(built.question).toMatchObject({ kind: 'bank', bank: 'q1', text: '¿Pregunta del banco?', film: { title: 'Película 1', poster: 'p1' } })
		expect([...built.question.options].sort()).toEqual(['No', 'Nunca', 'Quizá', 'Sí'])
		expect(built.question.options[built.answer]).toBe('Sí')
	})

	it.each([[true, 0], [false, 1]])('a true-or-false (%s) is two options, «Verdadero» first', (value, answer) => {
		const built = fromBank(bank({ kind: 'true-false', value }), film(1), seeded(2))!
		expect(built.question.options).toEqual(['Verdadero', 'Falso'])
		expect(built.answer).toBe(answer)
	})

	it('a year becomes four nearby years', () => {
		const built = fromBank(bank({ kind: 'year', year: 1999 }), film(1), seeded(4))!
		const years = built.question.options.map(Number)
		expect(new Set(years).size).toBe(4)
		expect(years[built.answer]).toBe(1999)
		expect(years.every((year) => Math.abs(year - 1999) <= 5)).toBe(true)
	})

	it.each([
		['too few wrong options', { kind: 'choice', right: 'Sí', wrong: ['No', 'Sí'] }],
		['an answer kind it does not know', { kind: 'truths' }],
	])('skips one with %s', (_, answer) => {
		expect(fromBank(bank(answer as BankQuestion['answer']), film(1), seeded(1))).toBeNull()
	})

	it('picks by weight, never one already used, and never the same one twice', () => {
		const questions = ['a', 'b', 'c', 'd'].map((id) => bank({ kind: 'true-false', value: true }, { id, weight: id === 'a' ? 0 : 1 }))
		const picked = pickBank(questions, 3, (id) => id === 'c', seeded(5))
		expect(picked.map((q) => q.id).sort()).toEqual(['b', 'd']) // «a» weighs nothing, «c» was used
	})
})
