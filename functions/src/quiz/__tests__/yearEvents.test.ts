import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { GameQuestion } from '../forGame'
import { parseYearEvents, YEAR_EVENTS_MAX, yearEventProblem } from '../outputs'
import { QuizTask, TASKS } from '../tasks'
import { collectYears, estimateYearEventsCostUsd, FIRST_EVENT_YEAR, storedEvents, withYearHints, yearPage } from '../yearEvents'
import { clock, memoryStore, scriptedProvider } from './fakes'

const PAGE = [
	'1989 (MCMLXXXIX) fue un año normal comenzado en domingo.',
	'Acontecimientos',
	'9 de noviembre: en Alemania cae el Muro de Berlín tras 28 años.',
	'17 de noviembre: en Checoslovaquia comienza la Revolución de Terciopelo.',
	'4 de junio: en China, protestas en la plaza de Tiananmén.',
	'Cine',
	'Se estrena la película Indiana Jones y la última cruzada.',
].join('\n')

describe('a year event: which ones are kept', () => {
	it.each([
		['a short event whose key words are on the page', 'cayó el Muro de Berlín', null],
		['the year itself', 'cayó el Muro de Berlín en 1989', 'names the year'],
		['the year in short', 'cayó el Muro de Berlín en el 89', 'names the year'],
		['the year with an apostrophe', "la Revolución de Terciopelo del '89", 'names the year'],
		['a film word', 'se estrenó una película de Indiana Jones', 'about cinema'],
		['cinema', 'triunfó el cine de Indiana Jones', 'about cinema'],
		['the Oscars', 'los Óscar premiaron a Indiana Jones', 'about cinema'],
		['longer than 70 characters', 'en la plaza de Tiananmén hubo protestas en China durante muchas semanas seguidas', 'too long'],
		['empty', '  ', 'too long'],
		['made up: its key words are not on the page', 'ganó el Mundial la selección de Uruguay', 'not on the page'],
	])('%s', (_, event, problem) => {
		expect(yearEventProblem(event, 1989, PAGE)).toBe(problem)
	})

	it('other numbers are fine: only the year is a giveaway', () => {
		expect(yearEventProblem('cayó el Muro de Berlín tras 28 años', 1989, PAGE)).toBeNull()
	})
})

describe('the yearEvents task output', () => {
	const ev = (text: string, fame: unknown = 3) => ({ text, fame })

	it('keeps valid, distinct events with their fame, in order, and counts the dropped ones', () => {
		const events = [
			ev('cayó el Muro de Berlín'),
			ev('cayó el muro de berlín', 2),
			ev('comenzó la Revolución de Terciopelo', 2),
			ev('en 1989 hubo protestas en Tiananmén'),
			ev('hubo protestas en la plaza de Tiananmén', 1),
		]
		expect(parseYearEvents({ events }, { year: 1989, page: PAGE })).toEqual({
			events: [ev('cayó el Muro de Berlín', 3), ev('comenzó la Revolución de Terciopelo', 2), ev('hubo protestas en la plaza de Tiananmén', 1)],
			dropped: 2,
		})
	})

	it('keeps at most 20 events', () => {
		const words = PAGE.split(/\s+/).filter((word) => word.length >= 5)
		// 25 distinct events whose key words are all on the page
		const events = Array.from({ length: 25 }, (_, i) => ev(`${'x'.repeat(i + 1)} cayó el Muro de Berlín`))
		const parsed = parseYearEvents({ events }, { year: 1989, page: `${PAGE} ${words.join(' ')}` })!
		expect(parsed.events).toHaveLength(YEAR_EVENTS_MAX)
		expect(YEAR_EVENTS_MAX).toBe(20)
		expect(parsed.dropped).toBe(5)
	})

	it.each([
		['no fame', { text: 'cayó el Muro de Berlín' }],
		['fame 0', ev('cayó el Muro de Berlín', 0)],
		['fame 4', ev('cayó el Muro de Berlín', 4)],
		['a fractional fame', ev('cayó el Muro de Berlín', 2.5)],
		['fame as text', ev('cayó el Muro de Berlín', '3')],
		['a bare string', 'cayó el Muro de Berlín'],
		['not text', ev(3 as unknown as string)],
	])('an event with %s is dropped', (_, event) => {
		expect(parseYearEvents({ events: [event] }, { year: 1989, page: PAGE })).toEqual({ events: [], dropped: 1 })
	})

	it.each([[null], [{}], [{ events: 'cayó el muro' }]])('a malformed answer is null (%j)', (output) => {
		expect(parseYearEvents(output, { year: 1989, page: PAGE })).toBeNull()
	})

	it('runs on Haiku with a versioned prompt that takes the year and the page and asks for the fame', () => {
		const profile = TASKS[QuizTask.YearEvents]
		expect(profile.model).toBe('claude-haiku-5-5')
		expect(profile.prompt).toBe('yearEvents.v2.md')
		const prompt = readFileSync(join(__dirname, '../../../prompts', profile.prompt), 'utf8')
		expect(prompt).toContain('{{year}}')
		expect(prompt).toContain('{{page}}')
		expect(prompt).toContain('fame')
	})
})

const ROBOTS_OK = 'User-agent: *\nDisallow: /w/\n'

function setup(options: { robots?: string | null; page?: { status: number; body: string } | null; events?: unknown; aiEnabled?: boolean } = {}) {
	const store = memoryStore({ aiEnabled: options.aiEnabled ?? true })
	const fetched: string[] = []
	const provider = scriptedProvider({
		byPrompt: () =>
			'events' in options
				? options.events
				: {
						events: [
							{ text: 'cayó el Muro de Berlín', fame: 3 },
							{ text: 'comenzó la Revolución de Terciopelo', fame: 1 },
						],
					},
	})
	const deps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: () => 'Eventos de {{year}}\n<!-- user -->\n{{page}}', aiEnabled: async () => (await store.settings()).aiEnabled },
		fetchText: async (url: string) => {
			fetched.push(url)
			if (url.endsWith('/robots.txt')) return options.robots === null ? null : { status: 200, body: options.robots ?? ROBOTS_OK }
			return options.page === undefined ? { status: 200, body: `<html><body><p>${PAGE.replace(/\n/g, '</p><p>')}</p></body></html>` } : options.page
		},
		now: clock(),
	}
	return { store, deps, fetched, provider }
}

describe('collecting a year’s events', () => {
	it('reads the year’s Spanish Wikipedia page, keeps the checked events and stores them under the year', async () => {
		const { store, deps, fetched, provider } = setup()
		const summary = await collectYears([1989], deps)
		expect(fetched).toEqual(['https://es.wikipedia.org/robots.txt', yearPage(1989)])
		expect(provider.requests[0].user).toContain('Muro de Berlín')
		expect(summary).toEqual({ done: [1989], exists: [], skipped: [], failed: [], usage: { models: { 'claude-haiku-5-5': { inputTokens: 100, outputTokens: 50 } }, searches: 0 } })
		expect(await store.yearEvents(1989)).toEqual({
			year: 1989,
			events: [
				{ text: 'cayó el Muro de Berlín', fame: 3 },
				{ text: 'comenzó la Revolución de Terciopelo', fame: 1 },
			],
			source: { url: 'https://es.wikipedia.org/wiki/1989', site: 'es.wikipedia.org' },
			model: 'claude-haiku-5-5',
			prompt: 'yearEvents.v2.md',
			createdAt: '2026-12-27T10:00:00.000Z',
		})
	})

	it('reads robots.txt once for many years and skips years already stored, without calling the model', async () => {
		const { store, deps, fetched, provider } = setup()
		await store.putYearEvents({ year: 1986, events: ['pasó el cometa Halley'], source: { url: yearPage(1986), site: 'es.wikipedia.org' }, model: 'm', prompt: 'p', createdAt: 'x' })
		const summary = await collectYears([1986, 1989, 1990], deps)
		expect(fetched.filter((url) => url.endsWith('robots.txt'))).toHaveLength(1)
		expect(summary.exists).toEqual([1986])
		expect(provider.requests).toHaveLength(2)
	})

	const stored = (year: number, count: number) => ({
		year,
		events: Array.from({ length: count }, (_, i) => ({ text: `evento ${i}`, fame: 2 as const })),
		source: { url: yearPage(year), site: 'es.wikipedia.org' },
		model: 'm',
		prompt: 'p',
		createdAt: 'x',
	})

	it('with refreshBelow, asks again for a year with fewer stored events, and keeps a year with enough', async () => {
		const { store, deps, provider } = setup()
		await store.putYearEvents(stored(1989, 3))
		await store.putYearEvents(stored(1990, 10))
		const summary = await collectYears([1989, 1990], deps, { refreshBelow: 10 })
		expect(summary.done).toEqual([1989])
		expect(summary.exists).toEqual([1990])
		expect(provider.requests).toHaveLength(1)
		expect((await store.yearEvents(1989))!.events).toHaveLength(2)
		expect((await store.yearEvents(1990))!.events).toHaveLength(10)
	})

	it('a refresh whose answer fails keeps the stored events', async () => {
		const { store, deps } = setup({ events: { events: [{ text: 'se estrenó una película en 1989', fame: 3 }] } })
		await store.putYearEvents(stored(1989, 3))
		await collectYears([1989], deps, { refreshBelow: 10 })
		expect((await store.yearEvents(1989))!.events).toHaveLength(3)
	})

	it.each([
		['robots.txt shuts the AI agents out', { robots: 'User-agent: ClaudeBot\nDisallow: /\n' }],
		['robots.txt cannot be read', { robots: null }],
		['the page fails', { page: { status: 500, body: '' } }],
		['no event passes the checks', { events: { events: [{ text: 'se estrenó una película en 1989', fame: 3 }] } }],
		['the kill switch is off', { aiEnabled: false }],
	])('stores nothing when %s', async (_, options) => {
		const { store, deps } = setup(options)
		const summary = await collectYears([1989], deps)
		expect(summary.done).toEqual([])
		expect(await store.yearEvents(1989)).toBeNull()
	})

	it('a provider failure is a failure, to run again', async () => {
		const { deps } = setup({ events: undefined })
		expect((await collectYears([1989], deps)).failed).toEqual([1989])
	})

	it('estimates the cost of a run before it starts: one Haiku call per year, with up to 20 events out', () => {
		const cost = estimateYearEventsCostUsd(127)
		expect(cost).toBeGreaterThan(estimateYearEventsCostUsd(100))
		expect(cost).toBeGreaterThan(0.05)
		expect(cost).toBeLessThan(1)
		expect(FIRST_EVENT_YEAR).toBe(1900)
	})
})

describe('year hints for the game', () => {
	const yearQuestion: GameQuestion = { id: 'y', film: 1, text: '¿En qué año se rodó?', weight: 1, answer: { kind: 'year', year: 1989 } }
	const other: GameQuestion = { id: 'c', film: 1, text: '¿Quién?', weight: 1, answer: { kind: 'choice', right: 'A', wrong: ['B', 'C', 'D'] } }

	it('puts the stored events on year questions, and gives the asked years’ events apart', async () => {
		const store = memoryStore()
		await store.putYearEvents({ year: 1989, events: [{ text: 'cayó el Muro de Berlín', fame: 3 }], source: { url: yearPage(1989), site: 'es.wikipedia.org' }, model: 'm', prompt: 'p', createdAt: 'x' })
		await store.putYearEvents({ year: 1986, events: [{ text: 'pasó el cometa Halley', fame: 1 }], source: { url: yearPage(1986), site: 'es.wikipedia.org' }, model: 'm', prompt: 'p', createdAt: 'x' })
		const result = await withYearHints([yearQuestion, other], [1986, 1975], store)
		expect(result.questions).toEqual([{ ...yearQuestion, hints: [{ text: 'cayó el Muro de Berlín', fame: 3 }] }, other])
		expect(result.yearHints).toEqual({ 1986: [{ text: 'pasó el cometa Halley', fame: 1 }] })
	})

	it('an item stored before the fame (bare strings) is served with fame 2', async () => {
		const store = memoryStore()
		await store.putYearEvents({ year: 1986, events: ['pasó el cometa Halley'], source: { url: yearPage(1986), site: 'es.wikipedia.org' }, model: 'm', prompt: 'p', createdAt: 'x' })
		expect((await withYearHints([], [1986], store)).yearHints).toEqual({ 1986: [{ text: 'pasó el cometa Halley', fame: 2 }] })
	})

	it.each([
		[
			'bare strings',
			['a', 'b'],
			[
				{ text: 'a', fame: 2 },
				{ text: 'b', fame: 2 },
			],
		],
		['events with fame', [{ text: 'a', fame: 1 }], [{ text: 'a', fame: 1 }]],
		['broken entries, dropped', [7, null, { text: 'a' }, { text: 'b', fame: 9 }, { text: 'c', fame: 3 }], [{ text: 'c', fame: 3 }]],
	])('storedEvents reads %s', (_, events, expected) => {
		expect(storedEvents({ events } as never)).toEqual(expected)
	})

	it('no stored events, no hint', async () => {
		const result = await withYearHints([yearQuestion], [1989], memoryStore())
		expect(result).toEqual({ questions: [yearQuestion], yearHints: {} })
	})
})
