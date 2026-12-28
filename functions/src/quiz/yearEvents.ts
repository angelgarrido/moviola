// The year events: for every year since 1900, a few notable things that happened in it («cayó el Muro de
// Berlín»), picked by the model from the year's Spanish Wikipedia page and checked by code (outputs.ts).
// The lightning round shows one under a «¿En qué año…?» as a hint. Filled once by a script
// (`npm run quiz:year-events`); the game only reads them.

import type { GameQuestion } from './forGame.js'
import { htmlToText } from './html.js'
import { isFame, type YearEvent } from './outputs.js'
import { siteAllowsAi } from './robots.js'
import { type RouterDeps, runTask } from './router.js'
import type { BankStore, YearEventsItem } from './store.js'
import { QuizTask, TASKS } from './tasks.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from './usage.js'

/** The first year with events; earlier films are too few to ask about */
export const FIRST_EVENT_YEAR = 1900
const SITE = 'es.wikipedia.org'
/** A year page's events come first; the births, deaths and the arts that follow are not needed */
const PAGE_CHARS = 30_000

export const yearPage = (year: number) => `https://${SITE}/wiki/${year}`

export interface YearEventsDeps {
	store: Pick<BankStore, 'yearEvents' | 'putYearEvents'>
	router: RouterDeps
	/** The status and body of a URL; null when it could not be fetched at all */
	fetchText(url: string): Promise<{ status: number; body: string } | null>
	now(): Date
}

export interface YearEventsSummary {
	done: number[]
	/** Already stored (with enough events, on a refresh): not asked again */
	exists: number[]
	/** Not read (robots.txt, the page) or nothing passed the checks, or the kill switch is off */
	skipped: number[]
	/** The provider failed: run again */
	failed: number[]
	usage: Usage
}

/** A v1 event (a bare string, before the fame) counts as known by most: neither pushed nor buried */
const OLD_EVENT_FAME = 2

/** A stored item's events, tolerant of the old bare strings; anything else malformed is left out */
export function storedEvents(item: Pick<YearEventsItem, 'events'>): YearEvent[] {
	const events: YearEvent[] = []
	for (const event of item.events as unknown[]) {
		if (typeof event === 'string') events.push({ text: event, fame: OLD_EVENT_FAME })
		else if (event && typeof event === 'object' && typeof (event as YearEvent).text === 'string' && isFame((event as YearEvent).fame)) events.push(event as YearEvent)
	}
	return events
}

/**
 * Collects the years in order, reading robots.txt once; a year already stored costs nothing. With
 * `refreshBelow`, a stored year with fewer events than that is asked again (the v1 prompt kept 3–5); its
 * old item stays unless the new answer passes the checks.
 */
export async function collectYears(years: number[], deps: YearEventsDeps, options: { refreshBelow?: number } = {}): Promise<YearEventsSummary> {
	const summary: YearEventsSummary = { done: [], exists: [], skipped: [], failed: [], usage: emptyUsage() }
	let robots: string | null | undefined
	for (const year of years) {
		const stored = await deps.store.yearEvents(year)
		if (stored && storedEvents(stored).length >= (options.refreshBelow ?? 0)) {
			summary.exists.push(year)
			continue
		}
		if (robots === undefined) {
			const response = await deps.fetchText(`https://${SITE}/robots.txt`)
			// No robots.txt allows everything; one we couldn't read allows nothing
			robots = response?.status === 404 ? '' : response && response.status < 300 ? response.body : null
		}
		const url = yearPage(year)
		if (robots === null || !siteAllowsAi(robots, new URL(url).pathname)) {
			summary.skipped.push(year)
			continue
		}
		const page = await deps.fetchText(url)
		if (!page || page.status >= 300) {
			summary.skipped.push(year)
			continue
		}
		const text = htmlToText(page.body, PAGE_CHARS)
		const result = await runTask(QuizTask.YearEvents, { year: String(year), page: text }, deps.router, { year, page: text })
		if (!result.ok) {
			;(result.reason === 'provider' ? summary.failed : summary.skipped).push(year)
			continue
		}
		summary.usage = addUsage(summary.usage, result)
		if (!result.output.events.length) {
			summary.skipped.push(year)
			continue
		}
		await deps.store.putYearEvents({
			year,
			events: result.output.events,
			source: { url, site: SITE },
			model: result.model,
			prompt: result.prompt,
			createdAt: deps.now().toISOString(),
		})
		summary.done.push(year)
	}
	return summary
}

/** A guess before a run: a year page's text is about 8,000 tokens in, up to 20 events about 1,000 out */
export function estimateYearEventsCostUsd(years: number): number {
	const { model } = TASKS[QuizTask.YearEvents]
	return estimateCostUsd({ models: { [model]: { inputTokens: years * 8_000, outputTokens: years * 1_000 } }, searches: 0 })
}

/**
 * The bank's year questions with their year's events as `hints`, and the events of the years the screen
 * asked for (its generated year questions). A year with nothing stored gets no hint.
 */
export async function withYearHints(questions: GameQuestion[], years: number[], store: Pick<BankStore, 'yearEvents'>): Promise<{ questions: GameQuestion[]; yearHints: Record<number, YearEvent[]> }> {
	const cache = new Map<number, YearEvent[]>()
	const eventsOf = async (year: number) => {
		if (!cache.has(year)) cache.set(year, await eventsStored(year, store))
		return cache.get(year)!
	}
	const withHints: GameQuestion[] = []
	for (const q of questions) {
		const hints = q.answer.kind === 'year' ? await eventsOf(q.answer.year) : []
		withHints.push(hints.length ? { ...q, hints } : q)
	}
	const yearHints: Record<number, YearEvent[]> = {}
	for (const year of years) {
		const events = await eventsOf(year)
		if (events.length) yearHints[year] = events
	}
	return { questions: withHints, yearHints }
}

const eventsStored = async (year: number, store: Pick<BankStore, 'yearEvents'>) => {
	const item = await store.yearEvents(year)
	return item ? storedEvents(item) : []
}
