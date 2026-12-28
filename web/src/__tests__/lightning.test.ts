import { describe, expect, it } from 'vitest'
import { type BankQuestion, buildLightning, figureOptions, fromBank, type LightningFilm, pickBank, pickYearHint, yearHintsOf } from '../lightning'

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

	describe('picking a year event: weighted by fame, never one already used', () => {
		const known = [
			{ text: 'muy famoso', fame: 3 as const },
			{ text: 'algo famoso', fame: 2 as const },
			{ text: 'poco famoso', fame: 1 as const },
		]
		// Total weight 6: [0, 3) the fame-3 event, [3, 5) the fame-2 one, [5, 6) the fame-1 one
		it.each([
			[0, 'muy famoso'],
			[0.49, 'muy famoso'],
			[0.5, 'algo famoso'],
			[0.83, 'algo famoso'],
			[0.84, 'poco famoso'],
			[0.999, 'poco famoso'],
		])('random %d picks «%s»', (value, expected) => {
			const used = new Set<string>()
			expect(pickYearHint(known, () => value, used)).toBe(expected)
			expect([...used]).toEqual([expected])
		})

		it('skips the used events, and gives nothing once all are used', () => {
			const used = new Set(['muy famoso', 'algo famoso'])
			expect(pickYearHint(known, () => 0, used)).toBe('poco famoso')
			expect(pickYearHint(known, () => 0, used)).toBeUndefined()
		})

		it.each([
			[
				'bare strings, from a server before the fame: fame 2',
				['a', 'b'],
				[
					{ text: 'a', fame: 2 },
					{ text: 'b', fame: 2 },
				],
			],
			['events with fame', [{ text: 'a', fame: 1 }], [{ text: 'a', fame: 1 }]],
			['broken entries, left out', [7, null, { text: 'a' }, { text: 'b', fame: 5 }, { text: '', fame: 3 }, { text: 'c', fame: 3 }], [{ text: 'c', fame: 3 }]],
			['not a list', 'murió Picasso', []],
		])('yearHintsOf reads %s', (_, raw, expected) => {
			expect(yearHintsOf(raw)).toEqual(expected)
		})
	})

	describe('the hint under a year question: one event of that year, never the year', () => {
		const events = ['hubo una crisis del petróleo', 'murió Picasso', 'acabó la guerra de Vietnam']
		const hints = new Map([[1973, events.map((text) => ({ text, fame: 2 as const }))]])

		it.each([
			['seed 1', 1],
			['seed 2', 2],
			['seed 9', 9],
		])('a generated year question shows one of its year’s events (%s)', (_, seed) => {
			const [{ question, answer }] = buildLightning([film(1)], seeded(seed), { kinds: ['year'], yearHints: hints })
			expect(question.options[answer]).toBe('1973')
			expect(events).toContain(question.hint)
			expect(question.hint).not.toMatch(/\d/)
		})

		it('never shows the same event twice in a game: the used ones are passed in and kept', () => {
			const used = new Set<string>()
			const one = new Map([[1973, [{ text: 'murió Picasso', fame: 3 as const }]]])
			const [first] = buildLightning([film(1)], seeded(1), { kinds: ['year'], yearHints: one, usedHints: used })
			expect(first.question.hint).toBe('murió Picasso')
			expect([...used]).toEqual(['murió Picasso'])
			const [second] = buildLightning([film(1)], seeded(2), { kinds: ['year'], yearHints: one, usedHints: used })
			expect(second.question).not.toHaveProperty('hint')
			const bank: BankQuestion = { id: 'y', film: 1, text: '¿En qué año se rodó «Película 1»?', weight: 1, answer: { kind: 'year', year: 1973 }, hints: [{ text: 'murió Picasso', fame: 3 }] }
			expect(fromBank(bank, film(1), seeded(1), [], used)!.question).not.toHaveProperty('hint')
		})

		it('no events stored for the year, no hint', () => {
			const [{ question }] = buildLightning([film(2)], seeded(1), { kinds: ['year'], yearHints: hints })
			expect(question).not.toHaveProperty('hint')
		})

		it('a bank year question shows one of the hints it brought; other kinds never get one', () => {
			const year: BankQuestion = { id: 'y', film: 1, text: '¿En qué año se rodó «Película 1»?', weight: 1, answer: { kind: 'year', year: 1973 }, hints: [{ text: 'murió Picasso', fame: 3 }] }
			expect(fromBank(year, film(1), seeded(1))!.question.hint).toBe('murió Picasso')
			const choice: BankQuestion = { id: 'c', film: 1, text: '¿Quién?', weight: 1, answer: { kind: 'choice', right: 'A', wrong: ['B', 'C', 'D'] }, hints: [{ text: 'murió Picasso', fame: 3 }] }
			expect(fromBank(choice, film(1), seeded(1))!.question).not.toHaveProperty('hint')
			const plain: BankQuestion = { ...year, hints: undefined }
			expect(fromBank(plain, film(1), seeded(1))!.question).not.toHaveProperty('hint')
		})

		it('other kinds never get a hint, even with the year’s events at hand', () => {
			const round = buildLightning(films, seeded(3), { kinds: ['first', 'original', 'actor'], yearHints: new Map(films.map((f) => [f.year, [{ text: 'algo pasó', fame: 3 as const }]])) })
			expect(round.length).toBeGreaterThan(0)
			for (const { question } of round) expect(question).not.toHaveProperty('hint')
		})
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

describe('a round spreads its questions over the films seen', () => {
	/** How many of the round's questions are about each film (the film above it, or the one it asks to name) */
	const about = ({ question, answer }: ReturnType<typeof buildLightning>[number]) =>
		question.film?.title ?? (question.kind === 'frame' || question.kind === 'spanish' ? question.options[answer] : undefined)
	const perFilm = (round: ReturnType<typeof buildLightning>) => {
		const counts = new Map<string, number>()
		for (const built of round) {
			const title = about(built)
			if (title) counts.set(title, (counts.get(title) ?? 0) + 1)
		}
		return counts
	}

	it.each([1, 2, 3, 4, 5, 6, 7, 8])('no film gets more than ceil(5 / films) questions (seed %i)', (seed) => {
		const five = films.slice(0, 5)
		const round = buildLightning(five, seeded(seed))
		expect(round).toHaveLength(5)
		for (const count of perFilm(round).values()) expect(count).toBeLessThanOrEqual(1)
	})

	it.each([1, 2, 3, 4])('a film with far more data than the rest does not take the round (seed %i)', (seed) => {
		// As early in a game: the first cards have no cast, frames or box office, only the films of the turns do
		const rich = film(1, { frames: ['f1', 'f2'], revenue: 10, rating: 7, votes: 900 })
		const poor = [2, 3, 4, 5].map((i) => film(i, { cast: [] }))
		const round = buildLightning([rich, ...poor], seeded(seed))
		expect(round.length).toBeGreaterThanOrEqual(3)
		expect(perFilm(round).get(rich.title) ?? 0).toBeLessThanOrEqual(1)
	})

	describe('with a wide pool, every question of a round is about films no other question is about', () => {
		const wide = Array.from({ length: 40 }, (_, i) =>
			film(i + 1, {
				cast: ['A', 'B', 'C', 'D', 'E'].map((letter) => ({ name: `Actor ${letter}${i + 1}`, character: `Personaje ${letter}${i + 1}`, profile: `face-${letter}${i + 1}` })),
				frames: [`frame-${i + 1}`],
				revenue: (i + 1) * 1_000_000,
				rating: 5 + (i % 40) / 10,
				votes: 5000,
				director: { id: 1 + (i % 3), name: `Director ${1 + (i % 3)}` },
			}),
		)
		const titles = new Set(wide.map((f) => f.title))
		/** The films a question is about: the one above it, the one it asks to name, or the ones it compares */
		const subjects = ({ question, answer }: ReturnType<typeof buildLightning>[number]) =>
			question.film ? [question.film.title] : question.kind === 'frame' || question.kind === 'spanish' ? [question.options[answer]] : question.options.filter((o) => titles.has(o))

		it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('seed %i', (seed) => {
			const directorFilms = new Map([1, 2, 3].map((id) => [id, [`Otra ${id}a`, `Otra ${id}b`]]))
			const round = buildLightning(wide, seeded(seed), { directorFilms })
			expect(round).toHaveLength(5)
			const all = round.flatMap(subjects)
			expect(new Set(all).size).toBe(all.length)
		})

		it.each([1, 2, 3, 4, 5])('nor about films or people earlier rounds of the game asked about (seed %i)', (seed) => {
			const before = new Set<string>()
			const first = buildLightning(wide, seeded(seed), { before })
			const firstFilms = new Set(first.flatMap(subjects))
			const firstPeople = new Set(first.flatMap((q) => (q.person ? [q.person] : [])))
			expect(before.size).toBeGreaterThanOrEqual(firstFilms.size)
			const second = buildLightning(wide, seeded(seed + 100), { before })
			expect(second).toHaveLength(5)
			for (const q of second) {
				for (const title of subjects(q)) expect(firstFilms.has(title)).toBe(false)
				if (q.person) expect(firstPeople.has(q.person)).toBe(false)
			}
		})
	})

	it('with a single film it may ask about it every time: there is no other', () => {
		const round = buildLightning([films[0]], seeded(2), { kinds: ['year', 'actor', 'character', 'face'] })
		expect(round.length).toBeGreaterThan(1)
		expect(perFilm(round).get(films[0].title)).toBe(round.length)
	})

	it.each([1, 2, 3, 4, 5, 6])('one actor who leads every film is not the subject of most questions (seed %i)', (seed) => {
		// A saga's star: the same lead in every film, as in a game with several «Jungla de cristal»
		const star = { name: 'Estrella', character: 'Héroe', profile: 'star' }
		const saga = [1, 2, 3, 4, 5].map((i) => film(i, { cast: [star, ...film(i).cast.map((p) => ({ ...p, profile: `p${p.name}` }))] }))
		const round = buildLightning(saga, seeded(seed), { kinds: ['actor', 'character', 'face'] })
		expect(round.length).toBeGreaterThanOrEqual(3)
		const aboutStar = round.filter(({ question, answer }) => question.text.includes(star.name) || question.text.includes(star.character) || question.options[answer] === star.name)
		expect(aboutStar.length).toBeLessThanOrEqual(1)
	})

	it('counts the bank questions already in the round', () => {
		const five = films.slice(0, 5)
		const perFilmSoFar = new Map([[five[0].title, 1]])
		for (let seed = 1; seed <= 6; seed++) {
			const round = buildLightning(five, seeded(seed), { count: 4, perFilm: new Map(perFilmSoFar) })
			expect(round.some((built) => about(built) === five[0].title)).toBe(false)
		}
	})
})

describe('no question repeats inside a round or across the rounds of a game', () => {
	it('never asks the same kind of question twice about the same film in a round', () => {
		const round = buildLightning([film(1)], seeded(3), { kinds: ['actor'], count: 3 })
		expect(round).toHaveLength(1)
		expect(round[0].question.text).toMatch(/«Película 1»/)
	})

	it('skips what earlier rounds asked and remembers what this one asks', () => {
		const asked = new Set<string>()
		const first = buildLightning(films, seeded(7), { asked })
		const second = buildLightning(films, seeded(7), { asked })
		expect(first).toHaveLength(5)
		const firstTexts = first.map((q) => q.question.text)
		for (const { question } of second) expect(firstTexts).not.toContain(question.text)
		expect(asked.size).toBeGreaterThanOrEqual(first.length + second.length)
	})

	it('a bank year question takes the place of the generated year question for that film', () => {
		const q: BankQuestion = { id: 'y1', film: 1, text: '¿En qué año llegó a los cines «Película 1»?', weight: 1, answer: { kind: 'year', year: 1973 } }
		const asked = new Set(fromBank(q, film(1), seeded(1))!.keys)
		expect(buildLightning([film(1)], seeded(1), { kinds: ['year'], asked })).toEqual([])
	})

	it('a bank question with the text of another, but for accents, case and spaces, has the same key', () => {
		const one: BankQuestion = { id: 'a', film: 1, text: '¿Quién dirigió «Película 1»?', weight: 1, answer: { kind: 'choice', right: 'X', wrong: ['Y', 'Z', 'W'] } }
		const copy: BankQuestion = { ...one, id: 'b', text: ' ¿quien dirigio «pelicula 1»?' }
		const keysOne = fromBank(one, film(1), seeded(1))!.keys
		const keysCopy = fromBank(copy, film(1), seeded(2))!.keys
		expect(keysCopy.some((key) => keysOne.includes(key))).toBe(true)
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

	describe('when the film is the answer (a quote)', () => {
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

describe('lightning questions from the TMDB details', () => {
	const rich = (i: number, extra: Partial<LightningFilm> = {}): LightningFilm =>
		film(i, {
			id: i,
			cast: ['A', 'B', 'C', 'D', 'E'].map((letter) => ({ name: `Actor ${letter}${i}`, character: `Personaje ${letter}${i}`, profile: `face-${letter}${i}` })),
			frames: [`frame-${i}-a`, `frame-${i}-b`],
			revenue: i * 100_000_000,
			rating: 6 + i * 0.3,
			votes: 5000,
			director: { id: i % 2 ? 77 : 88, name: i % 2 ? 'Directora Impar' : 'Director Par' },
			...extra,
		})
	const set = Array.from({ length: 6 }, (_, i) => rich(i + 1))
	const titleOf = (title: string) => set.find((f) => f.title === title)!

	it('«how was it titled in Spain» shows the original, offers Spanish titles and no film header (the film is the answer)', () => {
		const [{ question, answer }] = buildLightning(set, seeded(3), { kinds: ['spanish'] })
		const asked = /^¿Cómo se tituló en España «(.+)»\?$/.exec(question.text)![1]
		expect(question.film).toBeUndefined()
		expect(question.options).toHaveLength(4)
		expect(new Set(question.options).size).toBe(4)
		expect(titleOf(question.options[answer]).original).toBe(asked)
		for (const option of question.options) expect(titleOf(option)).toBeDefined()
	})

	describe('which film a title question asks about', () => {
		const titled = (i: number, title: string, original: string) => rich(i, { title, original })
		const literal = [
			titled(1, 'La chaqueta metálica', 'Full Metal Jacket'),
			titled(2, 'El padrino', 'The Godfather'),
			titled(3, 'Solo en casa', 'Home Alone'),
			titled(4, 'El resplandor', 'The Shining'),
		]
		const loose = [titled(5, 'Soñando, soñando… triunfé patinando', 'Ice Princess'), titled(6, 'La jungla de cristal', 'Die Hard')]

		it.each(['spanish', 'original'] as const)('a «%s» question asks only about a film whose Spanish title changed the meaning, when there is one', (kind) => {
			for (let seed = 1; seed <= 40; seed++) {
				const [{ film }] = buildLightning([...literal, ...loose], seeded(seed), { kinds: [kind] })
				expect(['Soñando, soñando… triunfé patinando', 'La jungla de cristal']).toContain(film)
			}
		})

		it('still asks about a literal title when every film has one', () => {
			const [{ film }] = buildLightning(literal, seeded(2), { kinds: ['spanish'] })
			expect(literal.map((f) => f.title)).toContain(film)
		})
	})

	it('«who plays this character» names the character and the film, with actors of that film', () => {
		const [{ question, answer }] = buildLightning(set, seeded(4), { kinds: ['actor'] })
		const [, character, title] = /^¿Quién da vida a (.+) en «(.+)»\?$/.exec(question.text)!
		const f = titleOf(title)
		expect(question.film).toEqual({ title: f.title, poster: f.poster })
		expect(question.options.every((name) => f.cast.some((p) => p.name === name))).toBe(true)
		expect(f.cast.find((p) => p.name === question.options[answer])!.character).toBe(character)
		expect(question.text).not.toContain(question.options[answer])
	})

	it('«who is this» shows a lead’s photo and four actors of the same film; the name is not in the snapshot', () => {
		const [{ question, answer }] = buildLightning(set, seeded(5), { kinds: ['face'] })
		expect(question.text).toBe('¿Quién sale en esta foto?')
		expect(question.image?.shape).toBe('face')
		const f = titleOf(question.film!.title)
		const person = f.cast.find((p) => p.profile === question.image!.path)!
		expect(f.cast.indexOf(person)).toBeLessThan(4)
		expect(question.options[answer]).toBe(person.name)
		expect(question.options.every((name) => f.cast.some((p) => p.name === name))).toBe(true)
		expect(question.image!.path).not.toContain(person.name)
	})

	it('«which film is this frame from» shows one of its other frames big and offers four films seen, without a header', () => {
		const [{ question, answer }] = buildLightning(set, seeded(6), { kinds: ['frame'] })
		expect(question.text).toBe('¿De qué película es este fotograma?')
		expect(question.film).toBeUndefined()
		expect(question.image?.shape).toBe('frame')
		expect(titleOf(question.options[answer]).frames).toContain(question.image!.path)
		expect(new Set(question.options).size).toBe(4)
	})

	it('«which made more» offers four films with known box office, the highest being right', () => {
		const [{ question, answer }] = buildLightning([rich(9, { revenue: 0 }), ...set], seeded(7), { kinds: ['revenue'] })
		expect(question.text).toBe('¿Cuál recaudó más?')
		expect(question.options).not.toContain('Película 9')
		const revenues = question.options.map((t) => titleOf(t).revenue!)
		expect(revenues[answer]).toBe(Math.max(...revenues))
	})

	it('«which is rated higher» only uses films with enough votes and distinct ratings', () => {
		const few = rich(9, { rating: 9.9, votes: 10 })
		const [{ question, answer }] = buildLightning([few, ...set], seeded(8), { kinds: ['rating'] })
		expect(question.text).toBe('¿Cuál tiene mejor nota en TMDB?')
		expect(question.options).not.toContain('Película 9')
		const ratings = question.options.map((t) => titleOf(t).rating!)
		expect(ratings[answer]).toBe(Math.max(...ratings))
	})

	it('«which is NOT by» mixes the director’s films (seen or fetched) with one seen film by someone else', () => {
		const directorFilms = new Map([[77, ['Otra de la Impar', 'Película 1']]])
		const round = buildLightning(set, seeded(9), { kinds: ['director'], directorFilms, count: 3 })
		expect(round.length).toBeGreaterThan(0)
		for (const { question, answer } of round) {
			const name = /^¿Cuál NO es de (.+)\?$/.exec(question.text)![1]
			const odd = titleOf(question.options[answer])
			expect(odd.director!.name).not.toBe(name)
			expect(new Set(question.options).size).toBe(4)
			for (const [i, option] of question.options.entries()) {
				if (i === answer) continue
				const seen = set.find((f) => f.title === option)
				expect(seen ? seen.director!.name : name).toBe(name)
			}
		}
	})

	it.each([
		['spanish', [rich(1), rich(2, { original: 'Película 2' }), rich(3, { original: undefined })]],
		['actor', [rich(1, { cast: [] })]],
		['face', [rich(1, { cast: [{ name: 'Ana', character: 'Lola' }] })]],
		['frame', set.slice(0, 3)],
		['frame', set.map((f) => ({ ...f, frames: [] }))],
		['revenue', set.map((f) => ({ ...f, revenue: 0 }))],
		['rating', set.map((f) => ({ ...f, votes: 50 }))],
		['rating', set.map((f) => ({ ...f, rating: 7 }))],
		['director', set.slice(0, 4)],
		['director', set.map((f) => ({ ...f, director: undefined }))],
	] as const)('a «%s» question is skipped when the films cannot support it (case %#)', (kind, list) => {
		expect(buildLightning(list as LightningFilm[], seeded(1), { kinds: [kind] })).toEqual([])
	})

	it('the default rotation includes the new kinds', () => {
		const kinds = new Set<string>()
		const random = seeded(11)
		for (let i = 0; i < 20; i++) for (const q of buildLightning(set, random, { directorFilms: new Map([[77, ['Otra']]]) })) kinds.add(q.question.kind)
		for (const kind of ['spanish', 'actor', 'face', 'frame', 'revenue', 'rating', 'director']) expect(kinds).toContain(kind)
	})
})
