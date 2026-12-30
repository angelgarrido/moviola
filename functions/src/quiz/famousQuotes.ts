// The famous quotes seed: the hundred lines of AFI's «100 Years...100 Movie Quotes», read from Wikipedia's
// table, each stored as a guess-the-film quote with its original line and, when the film's Spanish
// Wikiquote page has it, the line as the Spanish dub said it. The owner runs it once
// (`npm run quiz:seed-quotes`); a second run stores nothing again.
//
// Only the short line is kept, never page text, and every question keeps the pages it came from. Every
// page is read only if its site is on the allowed list and its robots.txt lets AI agents in.

import { htmlToText } from './html.js'
import { CreatedBy, Difficulty, Domain, LIMITS, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, type Source, Topic } from './model.js'
import { siteAllowsAi } from './robots.js'
import { type RouterDeps, runTask } from './router.js'
import { isAllowedSite } from './sites.js'
import type { BankStore, EntityItem } from './store.js'
import { QuizTask } from './tasks.js'
import { normalise, siteOf } from './text.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from './usage.js'

export const AFI_URL = 'https://en.wikipedia.org/wiki/AFI%27s_100_Years...100_Movie_Quotes'
/** A film's year on TMDB may be a year off the one Wikipedia gives (a festival before the release) */
const YEAR_SLACK = 1
/** Below this, a Wikiquote page has no lines worth a model call */
const MIN_TEXT = 100

export interface AfiQuote {
	rank: number
	quote: string
	speaker: string
	film: string
	year: number
	/** The film's English Wikipedia article */
	filmUrl: string
}

export interface TmdbSearchResult {
	id: number
	title?: string
	original_title?: string
	release_date?: string
	popularity?: number
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }

/** A table cell's text: no footnote marks, no tags, entities decoded, single spaces */
function cellText(html: string): string {
	return html
		.replace(/<sup\b[\s\S]*?<\/sup>/gi, '')
		.replace(/<[^>]+>/g, '')
		.replace(/&(#\d+|[a-z]+);/gi, (entity, code: string) => (code[0] === '#' ? String.fromCodePoint(Number(code.slice(1))) : (ENTITIES[code.toLowerCase()] ?? entity)))
		.replace(/\s+/g, ' ')
		.trim()
}

/** The quote marks around a line on the page; the full stop after a closing one belongs to the line */
function unquote(text: string): string {
	return text
		.replace(/^["“]/, '')
		.replace(/["”]([.!?]?)$/, '$1')
		.replace(/["”]$/, '')
		.trim()
}

/**
 * The rows of the page's first «wikitable»: rank, quotation, character, actor, film, year. Rows that do
 * not have those six cells (the header) are skipped.
 */
export function parseAfiQuotes(html: string): AfiQuote[] {
	const table = /<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/i.exec(html)?.[1]
	if (!table) return []
	const quotes: AfiQuote[] = []
	for (const row of table.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? []) {
		const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => match[1])
		if (cells.length !== 6) continue
		const rank = Number(cellText(cells[0]))
		const year = Number(cellText(cells[5]))
		const filmUrl = /href="(https:\/\/en\.wikipedia\.org\/wiki\/[^"#]+)"/.exec(cells[4])?.[1] ?? ''
		const quote = unquote(cellText(cells[1]))
		if (!Number.isInteger(rank) || !Number.isInteger(year) || !quote || !filmUrl) continue
		quotes.push({ rank, quote, speaker: cellText(cells[2]), film: cellText(cells[4]), year, filmUrl })
	}
	return quotes
}

/** The article in another language, from a Wikipedia (or Wikiquote) page's language links */
export function languageLink(html: string, lang: string, project: 'wikipedia' | 'wikiquote' = 'wikipedia'): string | null {
	const pattern = new RegExp(`href="(https://${lang}\\.${project}\\.org/wiki/[^"#]+)"[^>]*class="interlanguage-link-target"`)
	return pattern.exec(html)?.[1] ?? null
}

/** A sister project's page for the same subject, from a Wikipedia article's «other projects» links */
export function sisterLink(html: string, site: string): string | null {
	const pattern = new RegExp(`href="(https://${site.replace(/\./g, '\\.')}/wiki/[^"#]+)"`)
	return pattern.exec(html)?.[1] ?? null
}

/**
 * The TMDB film the title and year name: a title (English or original) equal once case, accents and
 * punctuation are aside, and a year at most one off; the exact year first, then the more popular.
 */
export function matchFilm(results: TmdbSearchResult[], title: string, year: number): number | null {
	const wanted = normalise(title)
	const yearOf = (result: TmdbSearchResult) => Number(result.release_date?.slice(0, 4))
	const candidates = results.filter((result) => [result.title, result.original_title].some((name) => !!name && normalise(name) === wanted) && Math.abs(yearOf(result) - year) <= YEAR_SLACK)
	candidates.sort((a, b) => Math.abs(yearOf(a) - year) - Math.abs(yearOf(b) - year) || (b.popularity ?? 0) - (a.popularity ?? 0))
	return candidates[0]?.id ?? null
}

/** The best-known lines are the easiest */
const difficultyOf = (rank: number) => (rank <= 30 ? Difficulty.Easy : rank <= 70 ? Difficulty.Medium : Difficulty.Hard)

export interface FamousQuoteDeps {
	store: BankStore
	router: RouterDeps
	/** The status and body of a URL; null when it could not be fetched at all */
	fetchText(url: string): Promise<{ status: number; body: string } | null>
	/** TMDB's `/search/movie` results for a title and year */
	searchFilms(title: string, year: number): Promise<TmdbSearchResult[]>
	resolveFilm(tmdbId: number): Promise<{ film: EntityItem; related: EntityItem[] } | null>
	now(): Date
	newId(): string
	sites: readonly string[]
}

export type FamousQuoteSummary =
	| { outcome: 'disabled' | 'unreadable' }
	/** `skipped`: already in the bank; `unmatched`: no TMDB film; `dubbed`: stored with the Spanish line */
	| { outcome: 'done'; quotes: number; stored: number; dubbed: number; skipped: number; unmatched: number; usage: Usage; costUsd: number }

export async function seedFamousQuotes(deps: FamousQuoteDeps): Promise<FamousQuoteSummary> {
	if (!(await deps.router.aiEnabled())) return { outcome: 'disabled' }
	const robots = new Map<string, string | null>()
	/** A page's HTML, only from an allowed site whose robots.txt lets AI agents read that path */
	const read = async (url: string): Promise<string | null> => {
		const parsed = new URL(url)
		if (!isAllowedSite(siteOf(url), deps.sites)) return null
		if (!robots.has(parsed.host)) {
			const response = await deps.fetchText(`${parsed.protocol}//${parsed.host}/robots.txt`)
			// No robots.txt allows everything; one we couldn't read allows nothing (as in collect.ts)
			robots.set(parsed.host, response?.status === 404 ? '' : response && response.status < 300 ? response.body : null)
		}
		const rules = robots.get(parsed.host)
		if (rules === null || !siteAllowsAi(rules ?? '', parsed.pathname + parsed.search)) return null
		const page = await deps.fetchText(url)
		return page && page.status < 300 ? page.body : null
	}

	const page = await read(AFI_URL)
	const quotes = page ? parseAfiQuotes(page) : []
	if (!quotes.length) return { outcome: 'unreadable' }
	const counts = { stored: 0, dubbed: 0, skipped: 0, unmatched: 0 }
	const spent = { usage: emptyUsage() }
	for (const afi of quotes) {
		const tmdbId = matchFilm(await deps.searchFilms(afi.film, afi.year), afi.film, afi.year)
		const resolved = tmdbId === null ? null : await deps.resolveFilm(tmdbId)
		if (!resolved) {
			counts.unmatched++
			continue
		}
		const { film } = resolved
		const held = await deps.store.questions(film.id)
		if (held.some((q) => q.body.kind === QuestionKind.Quote && q.sources.some((s) => s.url === AFI_URL) && (q.body.original ?? q.body.quote) === afi.quote)) {
			counts.skipped++
			continue
		}
		if (!(await deps.store.entity(film.id))) await deps.store.putEntity(film)
		for (const entity of resolved.related) if (!(await deps.store.entity(entity.id))) await deps.store.putEntity(entity)

		const dub = await spanishLine(afi, film, read, deps.router, spent)
		const speaker = afi.speaker && afi.speaker.length <= LIMITS.option ? { speaker: afi.speaker } : {}
		const question: Question = {
			id: deps.newId(),
			domain: Domain.Film,
			about: film.id,
			related: film.related,
			lang: dub ? 'es' : 'en',
			category: QuestionCategory.Cinema,
			type: QuestionType.Quote,
			topic: Topic.Quote,
			difficulty: difficultyOf(afi.rank),
			body: dub
				? { kind: QuestionKind.Quote, quote: dub.quote, original: afi.quote, ...speaker, answer: film.name, options: [] }
				: { kind: QuestionKind.Quote, quote: afi.quote, ...speaker, answer: film.name, options: [] },
			sources: [{ url: AFI_URL, site: siteOf(AFI_URL) }, ...(dub ? [dub.source] : [])],
			refersTo: String(afi.year),
			timeSensitive: false,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Import,
			...(dub ? { model: dub.model, prompt: dub.prompt } : {}),
			purpose: QuestionPurpose.GuessFilm,
			createdAt: deps.now().toISOString(),
			shown: 0,
			asked: 0,
			correct: 0,
			likes: 0,
			dislikes: 0,
			wrong: 0,
		}
		await deps.store.putQuestion(question)
		counts.stored++
		if (dub) counts.dubbed++
	}
	return { outcome: 'done', quotes: quotes.length, ...counts, usage: spent.usage, costUsd: estimateCostUsd(spent.usage) }
}

/**
 * The Spanish line, from the film's Spanish Wikiquote page: English article → Spanish article → its
 * Wikiquote link (Wikiquote titles can't be guessed: «El padrino» has none, «Casablanca» is
 * «Casablanca (película)»). The model picks the line; parseDub keeps it only if it is on the page.
 */
async function spanishLine(
	afi: AfiQuote,
	film: EntityItem,
	read: (url: string) => Promise<string | null>,
	router: RouterDeps,
	spent: { usage: Usage },
): Promise<{ quote: string; source: Source; model: string; prompt: string } | null> {
	const english = await read(afi.filmUrl)
	const spanishUrl = english && languageLink(english, 'es')
	const spanish = spanishUrl ? await read(spanishUrl) : null
	const quotesUrl = spanish && sisterLink(spanish, 'es.wikiquote.org')
	const quotesPage = quotesUrl ? await read(quotesUrl) : null
	if (!quotesUrl || !quotesPage) return null
	const text = htmlToText(quotesPage)
	if (text.length < MIN_TEXT) return null
	const extra = [film.originalName, film.year].filter(Boolean).join(', ')
	const vars = { film: `${film.name}${extra ? ` (${extra})` : ''}`, original: afi.quote, speaker: afi.speaker || '(unknown)', page: text }
	const result = await runTask(QuizTask.Dub, vars, router, text)
	if (result.ok) spent.usage = addUsage(spent.usage, result)
	if (!result.ok || !result.output.quote) return null
	return { quote: result.output.quote, source: { url: quotesUrl, site: siteOf(quotesUrl) }, model: result.model, prompt: result.prompt }
}
