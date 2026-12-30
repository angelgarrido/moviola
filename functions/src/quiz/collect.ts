// The collect step: for one film or person, search the allowed sites, read the pages they allow, and keep
// the new facts (extract) and, for a film, its famous lines (quote), as the Spanish dub said them (dub).
// Facts go on to the write step; quotes are questions already. Every page looked at is recorded, so
// nothing is read twice.

import { languageLink } from './famousQuotes.js'
import { htmlToText } from './html.js'
import type { LlmProviderCode } from './llm/provider.js'
import { CreatedBy, Domain, EntityKind, type Question, QuestionCategory, QuestionKind, QuestionStatus, QuestionType, type Source, Topic } from './model.js'
import { type FoundQuote, WORTH_WRITING } from './outputs.js'
import { queriesFor } from './queries.js'
import { cleanQuote, DUB_CALLS_PER_FILM, nearDuplicate, QUOTES_PER_FILM, quoteDifficulty, quoteProblem, rankQuotes, TOP_QUOTE_FAME } from './quotes.js'
import { siteAllowsAi } from './robots.js'
import { checkStopped, type RouterDeps, runTask } from './router.js'
import { isAllowedSite } from './sites.js'
import { dayOf, handlePause, leaveWaiting, type StopReason } from './spend.js'
import { type BankStore, type EntityItem, type FactItem, type RunItem, RunStatus, SourceStatus } from './store.js'
import { QuizTask, SEARCH } from './tasks.js'
import { cleanUrl, sameText, siteOf, sourceKey } from './text.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from './usage.js'

/** Pages read per entity and run: most for facts, a share kept for quotes, so fact pages never crowd them out */
export const FACT_PAGES = 8
export const QUOTE_PAGES = 2
/** Enough new facts for one run: the write step uses the best ten, so more only costs reading */
export const ENOUGH_FACTS = 30
/** The most interesting facts kept from one page; a long page can yield dozens */
export const FACTS_PER_PAGE = 8
/** With this many good facts not yet written from, a run writes from them instead of reading more */
export const STOCK_FACTS = 10
/** Below this, a page has nothing to say */
const MIN_TEXT = 200
/** Days an entity rests after runs that found nothing: the first time, the second, and from then on */
const REST_DAYS = [30, 90, 180]
/**
 * TMDB votes a film needs before anything is spent on it. 200 is the lowest any game deck asks
 * (`minVotes` of Pixar, Marvel Studios and Studio Ghibli in web/src/categories.ts; «Cine español» asks
 * 300, every other deck 800), so the floor never skips a film a game can deal. It keeps out the least
 * known of the early shorts the year lists bring in (1904–1912); the classics a party knows are far above
 * it («Viaje a la Luna», «Nosferatu», «Metrópolis», «El chico» and «Casablanca» have thousands of votes).
 */
export const MIN_VOTES = 200
/** Days a film below the floor rests: votes grow slowly, and a newly released film gets another look after this */
const BELOW_FLOOR_REST_DAYS = 90

export interface CollectJob {
	/** `film:<tmdb id>` or `person:<tmdb id>` */
	entity: string
	trigger: 'game' | 'nightly' | 'admin' | 'seed'
}

export interface WriteJob {
	entity: string
	facts: string[]
}

export interface CollectDeps {
	store: BankStore
	router: RouterDeps
	/** The status and body of a URL; null when it could not be fetched at all */
	fetchText(url: string): Promise<{ status: number; body: string } | null>
	/** A film, the entities above it, and its TMDB vote count */
	resolveFilm(tmdbId: number): Promise<{ film: EntityItem; related: EntityItem[]; votes: number } | null>
	/** A person and their best known films */
	resolvePerson(tmdbId: number): Promise<{ person: EntityItem; related: EntityItem[] } | null>
	queueWrite(job: WriteJob): Promise<void>
	now(): Date
	newId(): string
	sites: readonly string[]
}

export type CollectSummary =
	| { outcome: 'disabled' | 'exhausted' | 'enough' | 'waiting' | 'unknown' }
	/** Calls are stopped (the month's budget, or a provider limit): the film waits for the nightly job, nothing held against it */
	| { outcome: StopReason }
	/** The model provider failed (no credit, an outage): nothing is learnt about the film, so it is not rested */
	| { outcome: 'failed' }
	/** Enough good facts were waiting: the write step was queued with them, and nothing was read */
	| { outcome: 'stock'; facts: number }
	/** The film has fewer TMDB votes than `MIN_VOTES`: nothing is searched, and it rests */
	| { outcome: 'obscure'; votes: number }
	| { outcome: 'done'; pages: number; facts: number; corroborated: number; quotes: number; usage: Usage; costUsd: number }

const isQuoteSite = (site: string) => site.endsWith('wikiquote.org')
/** es.wikiquote.org: its lines are already in Spanish and need no dub */
const isSpanishPage = (site: string) => site.split('.')[0] === 'es'

/** A page read in this run, kept until we know how many questions came from it */
interface ReadPage {
	text: string
	html: string
	source: Source
	done(found: number): Promise<void>
}
/** A famous line from one quote page, before it is ranked and dubbed */
type QuoteCandidate = FoundQuote & { source: Source; spanish: boolean; model: string; prompt: string }
/** Counts a model call: null means the provider failed, and `none` stands in for its answer */
type CountCall = <T>(result: T | null, none: T) => T
/** A put replaces the run record: it carries the costs booked so far, which recordSpend then adds to */
const costsOf = (run: RunItem | null) => ({
	...(run?.costUsd !== undefined ? { costUsd: run.costUsd } : {}),
	...(run?.lastCostUsd !== undefined ? { lastCostUsd: run.lastCostUsd } : {}),
})
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000).toISOString()

/** How the extract step sees the entity: a film with its original title and year; a person with their birth year and known films */
function describe(entity: EntityItem, related: EntityItem[]): string {
	const films = related.filter((other) => other.kind === EntityKind.Film).map((film) => film.name)
	const extra =
		entity.kind === EntityKind.Person ? [entity.year ? `n. ${entity.year}` : '', films.join(', ')].filter(Boolean).join('; ') : [entity.originalName, entity.year].filter(Boolean).join(', ')
	return `- ${entity.id}: ${entity.name}${extra ? ` (${extra})` : ''}`
}

/** Adds a run's cost to the film and the day (the cost table); a run that spent nothing books nothing */
export async function bookSpend(deps: { store: BankStore; now(): Date }, entity: string, usage: Usage, questions: number): Promise<number> {
	const costUsd = estimateCostUsd(usage)
	if (costUsd > 0 || questions > 0) await deps.store.recordSpend({ entity, day: dayOf(deps.now()), costUsd, questions })
	return costUsd
}

export async function collectEntity(job: CollectJob, deps: CollectDeps): Promise<CollectSummary> {
	const spent = { usage: emptyUsage() }
	try {
		return await collectSteps(job, deps, spent)
	} catch (error) {
		const stopped = await handlePause(error, deps.store, deps.now())
		if (!stopped) throw error
		await leaveWaiting(deps.store, job.entity)
		await bookSpend(deps, job.entity, spent.usage, 0)
		return { outcome: stopped }
	}
}

async function collectSteps(job: CollectJob, deps: CollectDeps, spent: { usage: Usage }): Promise<CollectSummary> {
	const { store } = deps
	const settings = await store.settings()
	if (!settings.aiEnabled) return { outcome: 'disabled' }
	const match = /^(film|person):(\d+)$/.exec(job.entity)
	if (!match) return { outcome: 'unknown' } // sagas are not collected yet
	const kind = match[1] === 'film' ? EntityKind.Film : EntityKind.Person
	const tmdbId = Number(match[2])
	const now = deps.now()
	const previous = await store.run(job.entity)
	if (previous?.exhaustedUntil && previous.exhaustedUntil > now.toISOString() && job.trigger !== 'admin') return { outcome: 'exhausted' }
	const held = await store.questions(job.entity)
	const active = held.filter((q) => q.status === QuestionStatus.Active).length
	if (active >= (settings.targets[kind] ?? Infinity)) return { outcome: 'enough' }

	// Good facts already waiting cost only the write step: no searching, no reading
	const stock = (await store.facts(job.entity)).filter((fact) => !fact.used && (!fact.plan || fact.plan.worth >= WORTH_WRITING))
	const fromStock = stock.length >= STOCK_FACTS

	const run: RunItem = {
		entity: job.entity,
		status: RunStatus.Waiting,
		misses: previous?.misses ?? 0,
		pagesRead: 0,
		factsFound: 0,
		...(previous?.exhaustedUntil ? { exhaustedUntil: previous.exhaustedUntil } : {}),
		...costsOf(previous),
	}
	// Before the slot: a stopped run takes none of the day's cap
	await checkStopped(deps.router)
	if (!(await store.reserveDailySlot(dayOf(now), settings.dailyCap))) {
		await store.putRun(run) // the nightly run picks it up when there is room again
		return { outcome: 'waiting' }
	}

	if (fromStock) {
		await deps.queueWrite({ entity: job.entity, facts: stock.map((fact) => fact.id) })
		await store.putRun({ ...run, status: RunStatus.Done, lastRunAt: now.toISOString() })
		return { outcome: 'stock', facts: stock.length }
	}

	// `votes` is a film's only: a person has no floor
	const resolved: { entity: EntityItem; related: EntityItem[]; votes?: number } | null =
		kind === EntityKind.Film
			? await deps.resolveFilm(tmdbId).then((found) => found && { entity: found.film, related: found.related, votes: found.votes })
			: await deps.resolvePerson(tmdbId).then((found) => found && { entity: found.person, related: found.related })
	if (!resolved) {
		await store.putRun({ ...run, status: RunStatus.Failed, lastRunAt: now.toISOString() })
		return { outcome: 'unknown' }
	}
	// Before the first paid call (the searches). Done, not waiting, so the nightly job leaves it; rested, so a
	// game or a seed doesn't bring it back every time. Held to the floor even when the admin asks: it is about
	// the film, not about when it last ran.
	if (resolved.votes !== undefined && resolved.votes < MIN_VOTES) {
		await store.putRun({
			...run,
			status: RunStatus.Done,
			lastRunAt: now.toISOString(),
			belowFloor: { votes: resolved.votes, floor: MIN_VOTES },
			exhaustedUntil: addDays(now, BELOW_FLOOR_REST_DAYS),
		})
		return { outcome: 'obscure', votes: resolved.votes }
	}
	// `film` is the entity collected, a film or a person; the steps below don't tell them apart
	const film = resolved.entity
	const described = describe(film, resolved.related)
	await store.putEntity(film)
	for (const entity of resolved.related) if (!(await store.entity(entity.id))) await store.putEntity(entity)

	const search = await findPages(film, deps, spent)
	// Wikiquote's lines are a film's; a person's page there holds what they said, which is no film quote
	if (kind === EntityKind.Person) search.quoteUrls = []
	const failed = async () => {
		await store.putRun({ ...run, status: RunStatus.Failed, lastRunAt: now.toISOString() })
		await bookSpend(deps, film.id, spent.usage, 0) // searches cost even when nothing came of them
		return { outcome: 'failed' } as const
	}
	if (search.failed) return failed()
	const known = await store.facts(film.id)
	const calls = { made: 0, failed: 0 }
	const robots = new Map<string, string | null>()
	const newFacts: FactItem[] = []
	const corroborated = { count: 0 }
	let quotes = 0
	let pages = 0

	/** Reads one page if robots.txt allows it, recording it either way; null when it can't be read */
	const read = async (url: string): Promise<ReadPage | null> => {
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
			return null
		}
		const page = await deps.fetchText(url)
		if (!page || page.status >= 300) {
			await store.putSource({ ...record, status: SourceStatus.Error })
			return null
		}
		pages++
		return {
			text: htmlToText(page.body),
			html: page.body,
			source: { url, site } as Source,
			done: (found: number) => store.putSource({ ...record, status: found ? SourceStatus.Used : SourceStatus.NoFacts, facts: found }),
		}
	}
	const count: CountCall = (result, none) => {
		calls.made++
		if (result === null) calls.failed++
		return result ?? none
	}

	let factPages = 0
	for (const url of search.factUrls) {
		if (factPages >= FACT_PAGES || newFacts.length >= ENOUGH_FACTS) break
		const page = await read(url)
		if (!page) continue
		factPages++
		const found = page.text.length < MIN_TEXT ? 0 : count(await factsFrom(film, described, page.text, page.source, [...known, ...newFacts], newFacts, deps, spent, corroborated), 0)
		await page.done(found)
	}

	// Quotes: each page's famous lines, then the film's best few, dubbed, while it has room (quotes.ts).
	// The Spanish page is the search's, or else the one an English page links in its language menu.
	const room = QUOTES_PER_FILM - held.filter((q) => q.body.kind === QuestionKind.Quote && q.status === QuestionStatus.Active).length
	const quotePages = new Map<string, ReadPage>()
	const candidates: QuoteCandidate[] = []
	let spanishUrl = search.quoteUrls.find((url) => isSpanishPage(siteOf(url))) ?? null
	for (const url of room > 0 ? search.quoteUrls : []) {
		if (quotePages.size >= QUOTE_PAGES) break
		const page = await read(url)
		if (!page) continue
		quotePages.set(url, page)
		const spanish = isSpanishPage(page.source.site)
		if (!spanish) spanishUrl ??= languageLink(page.html, 'es', 'wikiquote')
		if (page.text.length < MIN_TEXT) continue
		const found = count(await quotesFrom(film, described, page.text, deps, spent), [])
		candidates.push(...found.map((quote) => ({ ...quote, source: page.source, spanish })))
	}
	let spanishPage: Promise<ReadPage | null> | undefined
	/** Read once, and only when a line needs its dub */
	const readSpanish = () => {
		spanishPage ??= (async () => {
			if (!spanishUrl || !isAllowedSite(siteOf(spanishUrl), deps.sites)) return null
			const page = quotePages.get(spanishUrl) ?? (await read(spanishUrl))
			if (page) quotePages.set(spanishUrl, page)
			return page && page.text.length >= MIN_TEXT ? page : null
		})()
		return spanishPage
	}
	const kept = candidates.length ? await keepQuotes(film, candidates, held, room, readSpanish, deps, spent, count) : []
	quotes = kept.length
	for (const [url, page] of quotePages) await page.done(kept.filter((question) => question.sources.some((source) => source.url === url)).length)

	// Every model call failed: the pages may well have had something, so the film is not rested
	if (calls.made > 0 && calls.failed === calls.made) return failed()
	if (newFacts.length) await deps.queueWrite({ entity: film.id, facts: newFacts.map((fact) => fact.id) })
	const foundAny = newFacts.length + quotes > 0
	const misses = foundAny ? 0 : run.misses + 1
	await store.putRun({
		entity: film.id,
		status: RunStatus.Done,
		misses,
		pagesRead: pages,
		factsFound: newFacts.length,
		lastRunAt: now.toISOString(),
		usage: spent.usage,
		...costsOf(previous),
		...(foundAny ? {} : { exhaustedUntil: addDays(now, REST_DAYS[Math.min(misses, REST_DAYS.length) - 1]) }),
	})
	const costUsd = await bookSpend(deps, film.id, spent.usage, quotes)
	return { outcome: 'done', pages, facts: newFacts.length, corroborated: corroborated.count, quotes, usage: spent.usage, costUsd }
}

/**
 * Search results for the film's queries: clean, on the allowed list, not read before, each once, split into
 * quote pages (Wikiquote) and fact pages. `failed` when no search got an answer.
 */
async function findPages(film: EntityItem, deps: CollectDeps, spent: { usage: Usage }): Promise<{ factUrls: string[]; quoteUrls: string[]; failed: boolean }> {
	const provider = deps.router.providers[SEARCH.provider as LlmProviderCode]
	if (!provider) return { factUrls: [], quoteUrls: [], failed: true }
	const target = { kind: film.kind, name: film.name, originalName: film.originalName, year: film.year }
	const urls: string[] = []
	let answered = 0
	for (const query of [...queriesFor(target, 'facts'), ...queriesFor(target, 'quotes')]) {
		await checkStopped(deps.router) // searches skip the router: the same gate as its calls
		const hits = await provider.search({ model: SEARCH.model, query, allowedDomains: [...deps.sites], maxUses: SEARCH.maxUses, timeoutMs: SEARCH.timeoutMs })
		spent.usage = addUsage(spent.usage, { search: true })
		if (hits) answered++
		for (const hit of hits ?? []) {
			const url = cleanUrl(hit.url)
			if (!url || urls.includes(url) || !isAllowedSite(siteOf(url), deps.sites)) continue
			if (await deps.store.source(sourceKey(url))) continue
			urls.push(url)
		}
	}
	return { factUrls: urls.filter((url) => !isQuoteSite(siteOf(url))), quoteUrls: urls.filter((url) => isQuoteSite(siteOf(url))), failed: answered === 0 }
}

/** New facts stored, or null when the model could not be reached */
async function factsFrom(
	film: EntityItem,
	described: string,
	text: string,
	source: Source,
	known: FactItem[],
	newFacts: FactItem[],
	deps: CollectDeps,
	spent: { usage: Usage },
	corroborated: { count: number },
): Promise<number | null> {
	// Numbered, so the model can say which fact a page repeats
	const vars = { entities: described, known: known.map((fact, i) => `${i}. ${fact.statement}`).join('\n') || '(none)', site: source.site, page: text }
	const result = await runTask(QuizTask.Extract, vars, deps.router, { entities: [film.id], knownCount: known.length })
	if (!result.ok) return result.reason === 'invalid' ? 0 : null
	spent.usage = addUsage(spent.usage, result)
	// A repeat is another source for the fact we hold, once per site: more sites, a higher rank
	for (const index of new Set(result.output.same)) {
		const held = known[index]
		if (held.sources.some((other) => other.site === source.site)) continue
		held.sources = [...held.sources, source]
		await deps.store.putFact(held)
		corroborated.count++
	}
	// The model was told what we hold; this catches what it repeated anyway. Then the page's best few.
	const fresh = result.output.facts.filter((fact) => !known.some((other) => sameText(other.statement, fact.statement)))
	let count = 0
	for (const fact of [...fresh].sort((a, b) => b.interest - a.interest).slice(0, FACTS_PER_PAGE)) {
		if (known.some((other) => sameText(other.statement, fact.statement))) continue
		const item: FactItem = { ...fact, id: deps.newId(), entity: film.id, sources: [source], model: result.model, prompt: result.prompt, createdAt: deps.now().toISOString() }
		await deps.store.putFact(item)
		newFacts.push(item)
		known = [...known, item]
		count++
	}
	return count
}

/** The page's famous lines, as the quote step chose them; null when the model could not be reached */
async function quotesFrom(film: EntityItem, described: string, text: string, deps: CollectDeps, spent: { usage: Usage }): Promise<(FoundQuote & { model: string; prompt: string })[] | null> {
	const result = await runTask(QuizTask.Quote, { entities: described, page: text }, deps.router, { page: text, entities: [film.id] })
	if (!result.ok) return result.reason === 'invalid' ? [] : null
	spent.usage = addUsage(spent.usage, result)
	return result.output.quotes.map((quote) => ({ ...quote, model: result.model, prompt: result.prompt }))
}

/**
 * Stores the film's best lines while it has room. A line from an English page is kept as the Spanish dub
 * said it, with the English line as its original; with no dub found, it is kept in English only at the top
 * of the fame scale, where players know it in any language. Returns the stored questions.
 */
async function keepQuotes(
	film: EntityItem,
	candidates: QuoteCandidate[],
	held: Question[],
	room: number,
	spanishPage: () => Promise<ReadPage | null>,
	deps: CollectDeps,
	spent: { usage: Usage },
	count: CountCall,
): Promise<Question[]> {
	const lines = held.flatMap((q) => (q.body.kind === QuestionKind.Quote ? [q.body.quote, ...(q.body.original ? [q.body.original] : [])] : []))
	const extra = [film.originalName, film.year].filter(Boolean).join(', ')
	const filmLabel = `${film.name}${extra ? ` (${extra})` : ''}`
	let dubCalls = 0
	/** The Spanish line for an English one, usable once cleaned; null when there is none */
	const dub = async (pick: QuoteCandidate): Promise<{ quote: string; source: Source } | null> => {
		if (dubCalls >= DUB_CALLS_PER_FILM) return null
		const page = await spanishPage()
		if (!page) return null
		dubCalls++
		const vars = { film: filmLabel, original: pick.quote, speaker: pick.speaker || '(unknown)', page: page.text }
		const result = await runTask(QuizTask.Dub, vars, deps.router, page.text)
		if (result.ok) spent.usage = addUsage(spent.usage, result)
		const line = cleanQuote(count(result.ok ? (result.output.quote ?? '') : result.reason === 'invalid' ? '' : null, ''))
		return quoteProblem(line) ? null : { quote: line, source: page.source }
	}

	const kept: Question[] = []
	for (const pick of rankQuotes(candidates, lines)) {
		if (kept.length >= room) break
		const dubbed = pick.spanish ? null : await dub(pick)
		if (!pick.spanish && !dubbed && pick.fame < TOP_QUOTE_FAME) continue
		const line = dubbed?.quote ?? pick.quote
		// A dub can repeat a Spanish line the film holds, which its English line didn't
		if (dubbed && lines.some((other) => nearDuplicate(other, line))) continue
		const question: Question = {
			id: deps.newId(),
			domain: Domain.Film,
			about: film.id,
			related: film.related,
			lang: pick.spanish || dubbed ? 'es' : 'en',
			category: QuestionCategory.Cinema,
			type: QuestionType.Quote,
			topic: Topic.Quote,
			difficulty: quoteDifficulty(pick.fame),
			timeSensitive: false,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Pipeline,
			body: {
				kind: QuestionKind.Quote,
				quote: line,
				...(dubbed ? { original: pick.quote } : {}),
				...(pick.speaker ? { speaker: pick.speaker } : {}),
				answer: film.name,
				options: [],
			},
			sources: dubbed ? [pick.source, dubbed.source] : [pick.source],
			model: pick.model,
			prompt: pick.prompt,
			createdAt: deps.now().toISOString(),
			shown: 0,
			asked: 0,
			correct: 0,
			likes: 0,
			dislikes: 0,
			wrong: 0,
		}
		if (!(await deps.store.putQuestion(question))) continue
		kept.push(question)
		lines.push(line, ...(dubbed ? [pick.quote] : []))
	}
	return kept
}
