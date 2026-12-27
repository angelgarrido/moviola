// The collect step: for one film, search the allowed sites, read the pages they allow, and keep the
// new facts (extract) and famous lines (quote). Facts go on to the write step; quotes are questions
// already. Every page looked at is recorded, so nothing is read twice.

import { htmlToText } from './html.js'
import { LlmProviderCode } from './llm/provider.js'
import { CreatedBy, Difficulty, Domain, EntityKind, QuestionKind, QuestionStatus, Topic, type Question, type Source } from './model.js'
import { queriesFor } from './queries.js'
import { siteAllowsAi } from './robots.js'
import { runTask, type RouterDeps } from './router.js'
import { isAllowedSite } from './sites.js'
import { RunStatus, SourceStatus, type BankStore, type EntityItem, type FactItem, type RunItem } from './store.js'
import { QuizTask, SEARCH } from './tasks.js'
import { cleanUrl, sameText, siteOf, sourceKey } from './text.js'

/** Pages read per entity and run */
export const MAX_PAGES = 10
/** Below this, a page has nothing to say */
const MIN_TEXT = 200
/** Days an entity rests after runs that found nothing: the first time, the second, and from then on */
const REST_DAYS = [30, 90, 180]

export interface CollectJob {
	/** `film:<tmdb id>` */
	entity: string
	trigger: 'game' | 'nightly' | 'admin' | 'seed'
}

export interface WriteJob { entity: string; facts: string[] }

export interface CollectDeps {
	store: BankStore
	router: RouterDeps
	/** The status and body of a URL; null when it could not be fetched at all */
	fetchText(url: string): Promise<{ status: number; body: string } | null>
	resolveFilm(tmdbId: number): Promise<{ film: EntityItem; related: EntityItem[] } | null>
	queueWrite(job: WriteJob): Promise<void>
	now(): Date
	newId(): string
	sites: readonly string[]
}

export type CollectSummary =
	| { outcome: 'disabled' | 'exhausted' | 'enough' | 'waiting' | 'unknown' }
	/** The model provider failed (no credit, an outage): nothing is learnt about the film, so it is not rested */
	| { outcome: 'failed' }
	| { outcome: 'done'; pages: number; facts: number; quotes: number }

const isQuoteSite = (site: string) => site.endsWith('wikiquote.org')
const dayOf = (date: Date) => date.toISOString().slice(0, 10)
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000).toISOString()

function describe(entity: EntityItem): string {
	const extra = [entity.originalName, entity.year].filter(Boolean).join(', ')
	return `- ${entity.id}: ${entity.name}${extra ? ` (${extra})` : ''}`
}

/** A famous line is easier the better known it is */
function quoteDifficulty(fame: number): Difficulty {
	return fame >= 5 ? Difficulty.Easy : fame >= 3 ? Difficulty.Medium : Difficulty.Hard
}

export async function collectEntity(job: CollectJob, deps: CollectDeps): Promise<CollectSummary> {
	const { store } = deps
	const settings = await store.settings()
	if (!settings.aiEnabled) return { outcome: 'disabled' }
	const match = /^film:(\d+)$/.exec(job.entity)
	if (!match) return { outcome: 'unknown' } // only films are collected for now
	const now = deps.now()
	const previous = await store.run(job.entity)
	if (previous?.exhaustedUntil && previous.exhaustedUntil > now.toISOString() && job.trigger !== 'admin') return { outcome: 'exhausted' }
	const active = (await store.questions(job.entity)).filter((q) => q.status === QuestionStatus.Active).length
	if (active >= (settings.targets[EntityKind.Film] ?? Infinity)) return { outcome: 'enough' }

	const run: RunItem = { entity: job.entity, status: RunStatus.Waiting, misses: previous?.misses ?? 0, pagesRead: 0, factsFound: 0, ...(previous?.exhaustedUntil ? { exhaustedUntil: previous.exhaustedUntil } : {}) }
	if (!(await store.reserveDailySlot(dayOf(now), settings.dailyCap))) {
		await store.putRun(run) // the nightly run picks it up when there is room again
		return { outcome: 'waiting' }
	}

	const resolved = await deps.resolveFilm(Number(match[1]))
	if (!resolved) {
		await store.putRun({ ...run, status: RunStatus.Failed, lastRunAt: now.toISOString() })
		return { outcome: 'unknown' }
	}
	const { film } = resolved
	await store.putEntity(film)
	for (const entity of resolved.related) if (!(await store.entity(entity.id))) await store.putEntity(entity)

	const search = await findPages(film, deps)
	const failed = async () => {
		await store.putRun({ ...run, status: RunStatus.Failed, lastRunAt: now.toISOString() })
		return { outcome: 'failed' } as const
	}
	if (search.failed) return failed()
	const urls = search.urls
	const known = await store.facts(film.id)
	const calls = { made: 0, failed: 0 }
	const robots = new Map<string, string | null>()
	const newFacts: FactItem[] = []
	let quotes = 0
	let pages = 0
	for (const url of urls) {
		if (pages >= MAX_PAGES) break
		const site = siteOf(url)
		const record = { key: sourceKey(url), url, site, entities: [film.id], fetchedAt: now.toISOString(), facts: 0 }
		const parsed = new URL(url)
		if (!robots.has(parsed.host)) {
			const response = await deps.fetchText(`${parsed.protocol}//${parsed.host}/robots.txt`)
			// No robots.txt allows everything; one we couldn't read allows nothing
			robots.set(parsed.host, response?.status === 404 ? '' : response && response.status < 300 ? response.body : null)
		}
		const rules = robots.get(parsed.host)
		if (rules === null || !siteAllowsAi(rules ?? '', parsed.pathname + parsed.search)) {
			await store.putSource({ ...record, status: SourceStatus.Blocked })
			continue
		}
		const page = await deps.fetchText(url)
		if (!page || page.status >= 300) {
			await store.putSource({ ...record, status: SourceStatus.Error })
			continue
		}
		pages++
		const text = htmlToText(page.body)
		const source: Source = { url, site }
		let found = 0
		if (text.length >= MIN_TEXT) {
			const result = isQuoteSite(site) ? await quotesFrom(film, text, source, deps) : await factsFrom(film, text, source, [...known, ...newFacts], newFacts, deps)
			calls.made++
			if (result === null) calls.failed++
			found = result ?? 0
		}
		if (isQuoteSite(site)) quotes += found
		await store.putSource({ ...record, status: found ? SourceStatus.Used : SourceStatus.NoFacts, facts: found })
	}

	// Every model call failed: the pages may well have had something, so the film is not rested
	if (calls.made > 0 && calls.failed === calls.made) return failed()
	if (newFacts.length) await deps.queueWrite({ entity: film.id, facts: newFacts.map((fact) => fact.id) })
	const foundAny = newFacts.length + quotes > 0
	const misses = foundAny ? 0 : run.misses + 1
	await store.putRun({
		entity: film.id, status: RunStatus.Done, misses, pagesRead: pages, factsFound: newFacts.length, lastRunAt: now.toISOString(),
		...(foundAny ? {} : { exhaustedUntil: addDays(now, REST_DAYS[Math.min(misses, REST_DAYS.length) - 1]) }),
	})
	return { outcome: 'done', pages, facts: newFacts.length, quotes }
}

/** Search results for the film's queries: clean, on the allowed list, not read before, each once. `failed` when no search got an answer. */
async function findPages(film: EntityItem, deps: CollectDeps): Promise<{ urls: string[]; failed: boolean }> {
	const provider = deps.router.providers[SEARCH.provider as LlmProviderCode]
	if (!provider) return { urls: [], failed: true }
	const target = { kind: film.kind, name: film.name, originalName: film.originalName, year: film.year }
	const urls: string[] = []
	let answered = 0
	for (const query of [...queriesFor(target, 'facts'), ...queriesFor(target, 'quotes')]) {
		const hits = await provider.search({ model: SEARCH.model, query, allowedDomains: [...deps.sites], maxUses: SEARCH.maxUses, timeoutMs: SEARCH.timeoutMs })
		if (hits) answered++
		for (const hit of hits ?? []) {
			const url = cleanUrl(hit.url)
			if (!url || urls.includes(url) || !isAllowedSite(siteOf(url), deps.sites)) continue
			if (await deps.store.source(sourceKey(url))) continue
			urls.push(url)
		}
	}
	return { urls, failed: answered === 0 }
}

/** New facts stored, or null when the model could not be reached */
async function factsFrom(film: EntityItem, text: string, source: Source, known: FactItem[], newFacts: FactItem[], deps: CollectDeps): Promise<number | null> {
	const vars = { entities: describe(film), known: known.map((fact) => `- ${fact.statement}`).join('\n') || '(none)', site: source.site, page: text }
	const result = await runTask(QuizTask.Extract, vars, deps.router, [film.id])
	if (!result.ok) return result.reason === 'invalid' ? 0 : null
	let count = 0
	for (const fact of result.output.facts) {
		// The model was told what we hold; this catches what it repeated anyway
		if (known.some((other) => sameText(other.statement, fact.statement))) continue
		const item: FactItem = { ...fact, id: deps.newId(), entity: film.id, sources: [source], model: result.model, prompt: result.prompt, createdAt: deps.now().toISOString() }
		await deps.store.putFact(item)
		newFacts.push(item)
		known = [...known, item]
		count++
	}
	return count
}

async function quotesFrom(film: EntityItem, text: string, source: Source, deps: CollectDeps): Promise<number | null> {
	const result = await runTask(QuizTask.Quote, { entities: describe(film), page: text }, deps.router, { page: text, entities: [film.id] })
	if (!result.ok) return result.reason === 'invalid' ? 0 : null
	const lang = source.site.split('.')[0] === 'en' ? 'en' : 'es'
	for (const found of result.output.quotes) {
		const question: Question = {
			id: deps.newId(), domain: Domain.Film, about: film.id, related: film.related, lang, topic: Topic.Quote,
			difficulty: quoteDifficulty(found.fame), timeSensitive: false, status: QuestionStatus.Active, createdBy: CreatedBy.Pipeline,
			body: { kind: QuestionKind.Quote, quote: found.quote, ...(found.speaker ? { speaker: found.speaker } : {}), answer: film.name, options: [] },
			sources: [source], model: result.model, prompt: result.prompt, createdAt: deps.now().toISOString(),
			shown: 0, asked: 0, correct: 0, likes: 0, dislikes: 0, wrong: 0,
		}
		await deps.store.putQuestion(question)
	}
	return result.output.quotes.length
}
