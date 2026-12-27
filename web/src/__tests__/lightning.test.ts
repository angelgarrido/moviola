import { describe, expect, it } from 'vitest'
import { type BankQuestion, buildLightning, figureOptions, fromBank, type LightningFilm, pickBank } from '../lightning'

/** Azar determinista para que cada prueba sea repetible */
function seeded(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296
		return seed / 4294967296
	}
}

const film = (i: number, extra: Partial<LightningFilm> = {}): LightningFilm => ({
	title: `Película ${i}`,
	original: `Movie ${i}`,
	year: 1970 + i * 3,
	poster: `p${i}`,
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
		const tricky = film(1, {
			cast: [
				{ name: 'Ana', character: 'Lola' },
				{ name: 'Bea', character: 'El fantasma de Película 1' },
				{ name: 'Carla', character: 'Gato (voz)' },
				{ name: 'Dani', character: 'Rita' },
				{ name: 'Eva', character: 'Marta' },
				{ name: 'Flor', character: 'Sara' },
			],
		})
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

	it.each([
		[true, 0],
		[false, 1],
	])('a true-or-false (%s) is two options, «Verdadero» first', (value, answer) => {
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

	it('two truths and a lie asks for the lie among the three statements', () => {
		const built = fromBank(bank({ kind: 'lie', lie: 'Mentira', truths: ['Verdad 1', 'Verdad 2'] }), film(1), seeded(3))!
		expect([...built.question.options].sort()).toEqual(['Mentira', 'Verdad 1', 'Verdad 2'])
		expect(built.question.options[built.answer]).toBe('Mentira')
	})

	it('a figure becomes four options with the right one among them', () => {
		const built = fromBank(bank({ kind: 'figure', value: 463_000_000 }, { text: '¿Cuántos dólares recaudó?' }), film(1), seeded(2))!
		expect(built.question.options).toHaveLength(4)
		expect(built.question.options[built.answer]).toBe('463 millones de dólares')
		expect(built.question.options.every((option) => option.endsWith(' de dólares'))).toBe(true)
	})

	describe('when the film is the answer (a quote, the plot in emojis)', () => {
		const quote = bank(
			{ kind: 'film', wrong: [] },
			{ text: '¿De qué película es esta frase?', quote: { line: 'Francamente, querida, me importa un bledo.', original: "Frankly, my dear, I don't give a damn." } },
		)

		it('never names the film above it; the options are its title and three other films in the game', () => {
			const built = fromBank(quote, film(1), seeded(2), films)!
			expect(built.question).toEqual({
				kind: 'bank',
				bank: 'q1',
				text: '¿De qué película es esta frase?',
				quote: { line: 'Francamente, querida, me importa un bledo.', original: "Frankly, my dear, I don't give a damn." },
				options: built.question.options,
			})
			expect(built.question.options[built.answer]).toBe('Película 1')
			expect(new Set(built.question.options).size).toBe(4)
			expect(built.question.options.every((option) => films.some((f) => f.title === option))).toBe(true)
		})

		it('shows the emojis', () => {
			const built = fromBank(bank({ kind: 'film', wrong: [] }, { text: '¿Qué película cuentan estos emojis?', emojis: '🦈🏊🚤' }), film(1), seeded(2), films)!
			expect(built.question).toMatchObject({ emojis: '🦈🏊🚤', text: '¿Qué película cuentan estos emojis?' })
			expect(built.question).not.toHaveProperty('film')
		})

		it('with too few other films, takes the wrong options it brought', () => {
			const built = fromBank(bank({ kind: 'film', wrong: ['Rebeca', 'Laura', 'Casablanca'] }), film(1), seeded(3), [film(1), film(2)])!
			expect([...built.question.options].sort()).toEqual(['Casablanca', 'Laura', 'Película 1', 'Rebeca'])
			expect(built.question.options[built.answer]).toBe('Película 1')
		})

		it('is skipped when there are not three other titles in all', () => {
			expect(fromBank(quote, film(1), seeded(1), [film(1), film(2)])).toBeNull()
		})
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

describe('four believable options for a figure', () => {
	const numeric = (option: string) => Number(option.replace(/\./g, '').replace(',', '.').replace(/ .*/, ''))

	it.each([
		['zero', 0, '¿Cuántos Óscar ganó?', '0'],
		['one', 1, '¿Cuántas secuelas tiene?', '1'],
		['two', 2, '¿Cuántos directores tuvo?', '2'],
		['a small count', 11, '¿Cuántos Óscar ganó?', '11'],
		['the largest small count', 20, '¿Cuántas nominaciones?', '20'],
		['a duration in minutes', 136, '¿Cuántos minutos dura?', '136 minutos'],
		['thousands', 4500, '¿Cuántos extras salen?', '4.500'],
		['millions already in the text', 463, '¿Cuánto recaudó, en millones?', '463'],
		['money in dollars', 150_000_000, '¿Cuántos dólares costó?', '150 millones de dólares'],
		['money with the dollar sign', 4500, '¿Cuánto cobró, en $?', '4.500 dólares'],
		['a million and a bit', 1_234_567, '¿Cuántas entradas vendió?', '1,2 millones'],
		['billions', 2_500_000_000, '¿Cuántos dólares recaudó la saga?', '2,5 mil millones de dólares'],
		['a figure with decimals', 2.5, '¿Cuántas horas dura?', '2,5'],
	])('%s: four distinct options, none negative, the right one shown as «%s»', (_, value, text, shown) => {
		const built = figureOptions(value, text, seeded(4))
		expect(built.options[built.answer]).toBe(shown)
		expect(new Set(built.options).size).toBe(4)
		expect(built.options.every((option) => numeric(option) >= 0)).toBe(true)
	})

	it('small counts are spread evenly around the right one', () => {
		const built = figureOptions(11, '¿Cuántos?', seeded(1))
		const sorted = built.options.map(Number).sort((a, b) => a - b)
		expect(sorted[1] - sorted[0]).toBe(3)
		expect(sorted[2] - sorted[1]).toBe(3)
		expect(sorted[3] - sorted[2]).toBe(3)
	})

	it.each([11, 463, 150_000_000, 1])('the right answer of %s is sometimes the lowest, the highest or in between', (value) => {
		const ranks = new Set<number>()
		const random = seeded(7)
		for (let draw = 0; draw < 60; draw++) {
			const built = figureOptions(value, '¿Cuántos?', random)
			const sorted = [...built.options].sort((a, b) => numeric(a) - numeric(b))
			ranks.add(sorted.indexOf(built.options[built.answer]))
		}
		expect([...ranks].sort()).toEqual(value === 1 ? [0, 1] : [0, 1, 2, 3])
	})

	it('zero is always the lowest: a count is never negative', () => {
		const built = figureOptions(0, '¿Cuántos?', seeded(9))
		expect(built.options.map(Number).sort()).toEqual([0, 1, 2, 3])
	})
})
