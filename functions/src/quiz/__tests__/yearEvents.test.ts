import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { GameQuestion } from '../forGame'
import { parseYearEvents, yearEventProblem } from '../outputs'
import { QuizTask, TASKS } from '../tasks'
import { collectYears, estimateYearEventsCostUsd, FIRST_EVENT_YEAR, withYearHints, yearPage } from '../yearEvents'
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
	it('keeps up to five valid, distinct events and counts the dropped ones', () => {
		const events = ['cayó el Muro de Berlín', 'cayó el muro de berlín', 'comenzó la Revolución de Terciopelo', 'en 1989 hubo protestas en Tiananmén', 'hubo protestas en la plaza de Tiananmén']
		expect(parseYearEvents({ events }, { year: 1989, page: PAGE })).toEqual({
			events: ['cayó el Muro de Berlín', 'comenzó la Revolución de Terciopelo', 'hubo protestas en la plaza de Tiananmén'],
			dropped: 2,
		})
	})

	it.each([[null], [{}], [{ events: 'cayó el muro' }]])('a malformed answer is null (%j)', (output) => {
		expect(parseYearEvents(output, { year: 1989, page: PAGE })).toBeNull()
	})

	it('an item that is not text is dropped', () => {
		expect(parseYearEvents({ events: [3] }, { year: 1989, page: PAGE })).toEqual({ events: [], dropped: 1 })
	})

	it('runs on Haiku with a versioned prompt that takes the year and the page', () => {
		const profile = TASKS[QuizTask.YearEvents]
		expect(profile.model).toBe('claude-haiku-5-5')
		expect(profile.prompt).toBe('yearEvents.v1.md')
		const prompt = readFileSync(join(__dirname, '../../../prompts', profile.prompt), 'utf8')
		expect(prompt).toContain('{{year}}')
		expect(prompt).toContain('{{page}}')
	})
})

const ROBOTS_OK = 'User-agent: *\nDisallow: /w/\n'

function setup(options: { robots?: string | null; page?: { status: number; body: string } | null; events?: unknown; aiEnabled?: boolean } = {}) {
	const store = memoryStore({ aiEnabled: options.aiEnabled ?? true })
	const fetched: string[] = []
	const provider = scriptedProvider({ byPrompt: () => ('events' in options ? options.events : { events: ['cayó el Muro de Berlín', 'comenzó la Revolución de Terciopelo'] }) })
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
			events: ['cayó el Muro de Berlín', 'comenzó la Revolución de Terciopelo'],
			source: { url: 'https://es.wikipedia.org/wiki/1989', site: 'es.wikipedia.org' },
			model: 'claude-haiku-5-5',
			prompt: 'yearEvents.v1.md',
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

	it.each([
		['robots.txt shuts the AI agents out', { robots: 'User-agent: ClaudeBot\nDisallow: /\n' }],
		['robots.txt cannot be read', { robots: null }],
		['the page fails', { page: { status: 500, body: '' } }],
		['no event passes the checks', { events: { events: ['se estrenó una película en 1989'] } }],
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

	it('estimates the cost of a run before it starts: one Haiku call per year', () => {
		const cost = estimateYearEventsCostUsd(127)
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
		await store.putYearEvents({ year: 1989, events: ['cayó el Muro de Berlín'], source: { url: yearPage(1989), site: 'es.wikipedia.org' }, model: 'm', prompt: 'p', createdAt: 'x' })
		await store.putYearEvents({ year: 1986, events: ['pasó el cometa Halley'], source: { url: yearPage(1986), site: 'es.wikipedia.org' }, model: 'm', prompt: 'p', createdAt: 'x' })
		const result = await withYearHints([yearQuestion, other], [1986, 1975], store)
		expect(result.questions).toEqual([{ ...yearQuestion, hints: ['cayó el Muro de Berlín'] }, other])
		expect(result.yearHints).toEqual({ 1986: ['pasó el cometa Halley'] })
	})

	it('no stored events, no hint', async () => {
		const result = await withYearHints([yearQuestion], [1989], memoryStore())
		expect(result).toEqual({ questions: [yearQuestion], yearHints: {} })
	})
})
