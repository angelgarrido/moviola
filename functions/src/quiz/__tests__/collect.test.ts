import { describe, expect, it } from 'vitest'
import { type CollectDeps, collectEntity, MIN_VOTES } from '../collect'
import { LlmLimitError } from '../llm/limits'
import type { LlmRequest, SearchRequest } from '../llm/provider'
import { Difficulty, EntityKind, QuestionKind, Topic } from '../model'
import { DUB_CALLS_PER_FILM } from '../quotes'
import { stopGate } from '../spend'
import { RunStatus } from '../store'
import { sourceKey } from '../text'
import { clock, counter, memoryStore, scriptedProvider } from './fakes'

const JAWS = { id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488'] }
const SPIELBERG = { id: 'person:488', kind: EntityKind.Person, name: 'Steven Spielberg', related: [] as string[] }
const JURASSIC = { id: 'film:329', kind: EntityKind.Film, name: 'Parque Jurásico', year: 1993, tmdbId: 329, related: [] }

const EN_QUOTES = 'https://en.wikiquote.org/wiki/Jaws_(film)'
/** An English page with no Spanish page in its language menu */
const EN_QUOTES_ALONE = 'https://en.wikiquote.org/wiki/Jaws_2'
const EN_LINE_LIST = [
	'This was no boating accident!',
	'Smile, you son of a bitch!',
	'Farewell and adieu to you, fair Spanish ladies.',
	'Mayor, the beach stays closed.',
	'Here comes another barrel tonight.',
	'Show me the way home.',
]
const EN_LINES = `<p>Brody: [backing away] You're gonna need a bigger boat.</p>${EN_LINE_LIST.map((line) => `<p>${line}</p>`).join('')}<p>${'Text. '.repeat(40)}</p>`
const ES_SWEARING = 'Joder, vas a necesitar un barco más grande.'
const ES_LONG = `Vas a necesitar un barco más grande, ${'mucho más grande, '.repeat(8)}jefe.`

const PAGES: Record<string, { status: number; body: string }> = {
	'https://www.hola.com/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /privado/' },
	'https://www.hola.com/cine/tiburon': { status: 200, body: `<p>${'El tiburón mecánico se llamaba Bruce. '.repeat(10)}</p>` },
	'https://www.hola.com/privado/x': { status: 200, body: '<p>secreto</p>' },
	'https://es.wikiquote.org/robots.txt': { status: 404, body: '' },
	'https://es.wikiquote.org/wiki/Tibur%C3%B3n': {
		status: 200,
		body: `<p>Brody: Vas a necesitar un barco más grande.</p><p>${ES_SWEARING}</p><p>${ES_LONG}</p><p>${'Texto. '.repeat(40)}</p>`,
	},
	'https://en.wikiquote.org/robots.txt': { status: 404, body: '' },
	// The English page links its Spanish one in the language menu, as Wikiquote's pages do
	[EN_QUOTES]: {
		status: 200,
		body: `<a href="https://es.wikiquote.org/wiki/Tibur%C3%B3n" title="Tiburón – español" hreflang="es" class="interlanguage-link-target">Español</a>${EN_LINES}`,
	},
	[EN_QUOTES_ALONE]: { status: 200, body: EN_LINES },
	'https://bekia.es/robots.txt': { status: 200, body: 'User-agent: ClaudeBot\nDisallow: /' },
	'https://bekia.es/cine/jaws': { status: 200, body: '<p>no debería leerse</p>' },
}

const FACT = { about: 'film:578', statement: 'El tiburón mecánico de «Tiburón» se llamaba Bruce.', topic: Topic.Production, interest: 4, refersTo: '1975', timeSensitive: false, citesSite: '' }

function setup(
	options: {
		search?: string[]
		facts?: unknown[]
		settings?: Record<string, unknown>
		searchFails?: boolean
		modelFails?: boolean
		/** The quote step's lines; by default Brody's, as the Spanish page has it */
		quotes?: unknown[]
		/** The dub step's answer; by default not found */
		dub?: (request: LlmRequest) => unknown
		sites?: string[]
		/** The film's TMDB vote count; by default well above the floor */
		votes?: number
	} = {},
) {
	const store = memoryStore(options.settings)
	const provider = scriptedProvider({
		byPrompt: (request: LlmRequest) => {
			if (options.modelFails) return undefined
			if (request.user.includes('Facts we already hold')) return { facts: options.facts ?? [FACT] }
			if (request.user.includes('Dub:')) return options.dub?.(request) ?? { found: false, quote: '' }
			if (request.user.includes('Films:')) return { quotes: options.quotes ?? [{ about: 'film:578', quote: 'Vas a necesitar un barco más grande.', speaker: 'Brody', fame: 5 }] }
			return undefined
		},
		search: () =>
			options.searchFails
				? null
				: (
						options.search ?? [
							'https://www.hola.com/cine/tiburon?utm_source=x',
							'https://es.wikiquote.org/wiki/Tibur%C3%B3n',
							'https://www.hola.com/privado/x',
							'https://bekia.es/cine/jaws',
							'https://www.imdb.com/title/tt0073195/',
						]
					).map((url) => ({ url, title: '' })),
	})
	const fetched: string[] = []
	const writes: unknown[] = []
	const deps: CollectDeps = {
		store,
		router: {
			providers: { anthropic: provider },
			loadPrompt: (file) =>
				file.startsWith('extract')
					? 'x\n<!-- user -->\nFacts we already hold: {{known}} {{entities}} {{site}} {{page}}'
					: file.startsWith('dub')
						? 'x\n<!-- user -->\nDub: {{film}} | {{original}} | {{speaker}} | {{page}}'
						: 'x\n<!-- user -->\nFilms: {{entities}} {{page}}',
			aiEnabled: async () => store.settings().then((s) => s.aiEnabled),
		},
		fetchText: async (url) => {
			fetched.push(url)
			return PAGES[url] ?? { status: 404, body: '' }
		},
		resolveFilm: async (tmdbId) => (tmdbId === 578 ? { film: JAWS, related: [SPIELBERG], votes: options.votes ?? 11_000 } : null),
		resolvePerson: async (tmdbId) => (tmdbId === 488 ? { person: { ...SPIELBERG, year: 1946, tmdbId: 488, related: ['film:578', 'film:329'] }, related: [JAWS, JURASSIC] } : null),
		queueWrite: async (job) => void writes.push(job),
		now: clock(),
		newId: counter(),
		sites: options.sites ?? ['hola.com', 'es.wikiquote.org', 'bekia.es'],
	}
	return { store, provider, deps, fetched, writes }
}

describe('collecting facts and quotes for a film', () => {
	it('resolves the film, searches the allowed sites, reads the allowed pages and stores new facts and quotes', async () => {
		const { store, provider, deps, fetched, writes } = setup()
		const summary = await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)

		expect(summary).toMatchObject({ outcome: 'done', pages: 2, facts: 1, quotes: 1 })
		expect(store.data.entities.get('film:578')?.name).toBe('Tiburón')
		expect(store.data.entities.get('person:488')?.name).toBe('Steven Spielberg')
		// Searches name only the allowed sites, and the queries come from the templates
		expect(provider.searches[0].allowedDomains).toEqual(['hola.com', 'es.wikiquote.org', 'bekia.es'])
		expect(provider.searches.some((s) => s.query === '"Tiburón" 1975 curiosidades')).toBe(true)
		// Never the page robots.txt closes, the site that shuts Claude out, or a site off the list
		expect(fetched).not.toContain('https://www.hola.com/privado/x')
		expect(fetched).not.toContain('https://bekia.es/cine/jaws')
		expect(fetched.some((url) => url.includes('imdb'))).toBe(false)

		expect(store.data.facts).toEqual([
			expect.objectContaining({ entity: 'film:578', statement: FACT.statement, sources: [{ url: 'https://www.hola.com/cine/tiburon', site: 'hola.com' }], prompt: 'extract.v4.md' }),
		])
		expect(store.data.questions).toEqual([
			expect.objectContaining({
				about: 'film:578',
				category: 'cinema',
				type: 'quote',
				topic: Topic.Quote,
				lang: 'es',
				status: 'active',
				body: { kind: QuestionKind.Quote, quote: 'Vas a necesitar un barco más grande.', speaker: 'Brody', answer: 'Tiburón', options: [] },
				sources: [{ url: 'https://es.wikiquote.org/wiki/Tibur%C3%B3n', site: 'es.wikiquote.org' }],
			}),
		])
		expect(writes).toEqual([{ entity: 'film:578', facts: [store.data.facts[0].id] }])
		// Every page looked at is in the inventory, so it is never read twice
		expect(store.data.sources.get(sourceKey('https://www.hola.com/cine/tiburon'))).toMatchObject({ status: 'used', facts: 1 })
		expect(store.data.sources.get(sourceKey('https://bekia.es/cine/jaws'))).toMatchObject({ status: 'blocked' })
		expect(store.data.runs.get('film:578')).toMatchObject({ status: 'done', misses: 0 })
	})

	it('when the model provider fails (no credit, an outage), the run fails and the film is not marked exhausted', async () => {
		const { store, deps, fetched } = setup({ searchFails: true })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome: 'failed' })
		expect(fetched.filter((url) => !url.endsWith('robots.txt'))).toEqual([])
		const run = store.data.runs.get('film:578')
		expect(run).toMatchObject({ status: 'failed', misses: 0 })
		expect(run?.exhaustedUntil).toBeUndefined()
	})

	it('when every model call on the pages read fails, the run fails too, and nothing is marked or stored', async () => {
		const { store, deps } = setup({ modelFails: true })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome: 'failed' })
		expect(store.data.runs.get('film:578')?.exhaustedUntil).toBeUndefined()
		expect(store.data.facts).toEqual([])
	})

	it('a run after a failed one searches again: a failure never rests the film', async () => {
		const { deps } = setup({ searchFails: true })
		await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		const again = setup()
		again.store.data.runs.set('film:578', { entity: 'film:578', status: 'failed' as never, misses: 0, pagesRead: 0, factsFound: 0 })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, again.deps)).toMatchObject({ outcome: 'done', facts: 1 })
	})

	it('a page already in the inventory is not read again', async () => {
		const { store, deps, fetched } = setup()
		await store.putSource({
			key: sourceKey('https://www.hola.com/cine/tiburon'),
			url: 'https://www.hola.com/cine/tiburon',
			site: 'hola.com',
			entities: ['film:578'],
			status: 'used' as never,
			fetchedAt: '',
			facts: 1,
		})
		await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		expect(fetched).not.toContain('https://www.hola.com/cine/tiburon')
	})

	it('a run that finds nothing new marks the film exhausted for 30 days, then 90', async () => {
		const { store, deps } = setup({ search: [] })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ outcome: 'done', facts: 0 })
		expect(store.data.runs.get('film:578')).toMatchObject({ misses: 1, exhaustedUntil: '2027-01-26T10:00:00.000Z' })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome: 'exhausted' })
		// The admin's «Buscar ahora» ignores the mark
		await collectEntity({ entity: 'film:578', trigger: 'admin' }, deps)
		expect(store.data.runs.get('film:578')).toMatchObject({ misses: 2, exhaustedUntil: '2027-03-27T10:00:00.000Z' })
	})

	it.each([
		['AI is switched off', { settings: { aiEnabled: false } }, 'disabled'],
		["the day's cap is used up", { settings: { dailyCap: 0 } }, 'waiting'],
	])('does nothing when %s', async (_, options, outcome) => {
		const { store, provider, deps, fetched } = setup(options)
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome })
		expect(provider.searches).toHaveLength(0)
		expect(fetched).toHaveLength(0)
		if (outcome === 'waiting') expect(store.data.runs.get('film:578')?.status).toBe('waiting')
	})

	it('a film that already has enough questions is not searched', async () => {
		const { store, provider, deps } = setup({ settings: { targets: { film: 0 } } })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome: 'enough' })
		expect(provider.searches).toHaveLength(0)
		expect(store.data.days.size).toBe(0) // and spends nothing of the day's cap
	})

	it.each([
		['an unknown film', 'film:9999'],
		['an unknown person', 'person:9999'],
		['a kind not collected yet', 'saga:2366'],
		['a malformed id', 'film:abc'],
	])('skips %s', async (_, entity) => {
		const { deps } = setup()
		expect(await collectEntity({ entity, trigger: 'game' }, deps)).toEqual({ outcome: 'unknown' })
	})

	describe('a film too little known for a party: below the TMDB votes floor', () => {
		it('is skipped before any paid call, and rested, so neither the nightly job nor the next game retries it', async () => {
			const { store, provider, deps, fetched, writes } = setup({ votes: MIN_VOTES - 1 })
			expect(await collectEntity({ entity: 'film:578', trigger: 'seed' }, deps)).toEqual({ outcome: 'obscure', votes: MIN_VOTES - 1 })
			expect(provider.searches).toHaveLength(0)
			expect(provider.requests).toHaveLength(0)
			expect(fetched).toEqual([])
			expect(writes).toEqual([])
			expect(store.data.entities.has('film:578')).toBe(false)
			const run = store.data.runs.get('film:578')
			expect(run).toMatchObject({ status: RunStatus.Done, misses: 0, belowFloor: { votes: MIN_VOTES - 1, floor: MIN_VOTES }, exhaustedUntil: '2027-03-27T10:00:00.000Z' })
			expect(await store.waitingRuns(10)).toEqual([])
			expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome: 'exhausted' })
		})

		it('an admin run is still held to the floor: it is about the film, not about when it ran', async () => {
			const { provider, deps } = setup({ votes: 12 })
			expect(await collectEntity({ entity: 'film:578', trigger: 'admin' }, deps)).toEqual({ outcome: 'obscure', votes: 12 })
			expect(provider.searches).toHaveLength(0)
		})

		it('a film right at the floor is collected', async () => {
			const { deps } = setup({ votes: MIN_VOTES })
			expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ outcome: 'done', facts: 1 })
		})
	})

	it('reads at most eight fact pages per run, keeping the other two for quotes', async () => {
		const urls = Array.from({ length: 15 }, (_, i) => `https://www.hola.com/cine/p${i}`)
		for (const url of urls) PAGES[url] = { status: 200, body: `<p>${'Dato. '.repeat(60)}</p>` }
		const { deps } = setup({ search: urls })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ pages: 8 })
	})
})

describe('how a run spends its pages and its budget', () => {
	const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `https://www.hola.com/cine/${prefix}${i}`)

	it('keeps two pages for quotes, however many fact pages the searches find', async () => {
		const factUrls = many('q', 12)
		for (const url of factUrls) PAGES[url] = { status: 200, body: `<p>${'Dato. '.repeat(60)}</p>` }
		const { deps, fetched } = setup()
		const provider = deps.router.providers.anthropic!
		provider.search = async (request) => (/frases|quotes/.test(request.query) ? ['https://es.wikiquote.org/wiki/Tibur%C3%B3n'] : factUrls).map((url) => ({ url, title: '' }))
		const summary = await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		expect(fetched).toContain('https://es.wikiquote.org/wiki/Tibur%C3%B3n')
		expect(summary).toMatchObject({ pages: 9, quotes: 1 }) // 8 fact pages and the one quote page
	})

	it('stops reading fact pages once the film has enough new facts, and keeps at most eight per page', async () => {
		const urls = many('r', 10)
		for (const url of urls) PAGES[url] = { status: 200, body: `<p>${'Dato. '.repeat(60)}</p>` }
		const store = memoryStore()
		let page = 0
		const provider = scriptedProvider({
			byPrompt: () => ({ facts: Array.from({ length: 12 }, (_, i) => ({ ...FACT, statement: `Dato ${page} número ${i} sobre el rodaje.`, interest: (i % 5) + 1 })) }),
			search: () => urls.map((url) => ({ url, title: '' })),
		})
		const { deps } = setup()
		const counted: CollectDeps = {
			...deps,
			store,
			router: {
				...deps.router,
				providers: {
					anthropic: {
						...provider,
						complete: async (request) => {
							page++
							return provider.complete(request)
						},
					},
				},
			},
		}
		const summary = await collectEntity({ entity: 'film:578', trigger: 'game' }, counted)
		expect(summary).toMatchObject({ pages: 4, facts: 32 })
		// The eight kept from a page are its most interesting: none of its three rated 1
		const firstPage = store.data.facts.filter((f) => f.statement.startsWith('Dato 1 '))
		expect(firstPage).toHaveLength(8)
		expect(firstPage.some((f) => f.interest === 1)).toBe(false)
	})

	it('reports what the run spent: tokens per model and searches', async () => {
		const { deps } = setup()
		const summary = await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		expect(summary).toMatchObject({ usage: { searches: 7, models: { 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-sonnet-5-5': { inputTokens: 100, outputTokens: 50 } } } })
	})
})

describe('the quotes a film keeps', () => {
	const SITES = ['es.wikiquote.org', 'en.wikiquote.org']
	const BOAT = { about: 'film:578', quote: "[backing away] You're gonna need a bigger boat.", speaker: 'Brody', fame: 5 }
	const english = (line: string, fame: number) => ({ about: 'film:578', quote: line, speaker: '', fame })
	const DUBBED = { found: true, quote: 'Vas a necesitar un barco más grande.' }
	const dubOf = (wanted: string, answer: unknown) => (request: LlmRequest) => (request.user.includes(wanted) ? answer : { found: false, quote: '' })
	const quoteOf = (body: Partial<{ quote: string; original: string; speaker: string }>) => ({ kind: QuestionKind.Quote, answer: 'Tiburón', options: [], ...body })
	const held = (id: string, quote: string) => ({ id, about: 'film:578', status: 'active', body: { kind: QuestionKind.Quote, quote, answer: 'Tiburón', options: [] }, sources: [] }) as never
	const linesOf = (questions: { body: { kind: string; quote?: string } }[]) => questions.map((q) => q.body.quote)

	it("an English page's line is stored as the Spanish dub said it, with the English line as its original", async () => {
		const { store, provider, deps, fetched } = setup({ search: [EN_QUOTES], sites: SITES, quotes: [BOAT, english('This was no boating accident!', 4)], dub: dubOf('bigger boat', DUBBED) })
		const summary = await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)

		expect(summary).toMatchObject({ outcome: 'done', quotes: 1 })
		// The Spanish page came from the English page's language menu, not from the search
		expect(fetched).toContain('https://es.wikiquote.org/wiki/Tibur%C3%B3n')
		// The dub looks for the cleaned line, without the stage direction or the speaker
		const dubs = provider.requests.filter((r) => r.user.includes('Dub:'))
		expect(dubs[0].user).toContain("Dub: Tiburón (Jaws, 1975) | You're gonna need a bigger boat. | Brody | ")
		expect(store.data.questions).toEqual([
			expect.objectContaining({
				lang: 'es',
				difficulty: Difficulty.Easy,
				body: quoteOf({ quote: 'Vas a necesitar un barco más grande.', original: "You're gonna need a bigger boat.", speaker: 'Brody' }),
				sources: [
					{ url: EN_QUOTES, site: 'en.wikiquote.org' },
					{ url: 'https://es.wikiquote.org/wiki/Tibur%C3%B3n', site: 'es.wikiquote.org' },
				],
				prompt: 'quote.v2.md',
			}),
		])
		// The fame-4 line was looked for too, found no dub and was dropped
		expect(dubs).toHaveLength(2)
		expect(store.data.sources.get(sourceKey(EN_QUOTES))).toMatchObject({ status: 'used', facts: 1 })
		expect(store.data.sources.get(sourceKey('https://es.wikiquote.org/wiki/Tibur%C3%B3n'))).toMatchObject({ status: 'used', facts: 1 })
	})

	it('a line with no dub is kept in English only at the top of the fame scale', async () => {
		const { store, deps } = setup({ search: [EN_QUOTES], sites: SITES, quotes: [english('This was no boating accident!', 5), english('Smile, you son of a bitch!', 4)] })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ quotes: 1 })
		expect(store.data.questions).toEqual([
			expect.objectContaining({ lang: 'en', difficulty: Difficulty.Easy, body: quoteOf({ quote: 'This was no boating accident!' }), sources: [{ url: EN_QUOTES, site: 'en.wikiquote.org' }] }),
		])
	})

	it('with no Spanish page, no dub is asked for and only the top-fame lines are kept', async () => {
		const { store, provider, deps } = setup({ search: [EN_QUOTES_ALONE], sites: SITES, quotes: [english('This was no boating accident!', 5), english('Smile, you son of a bitch!', 4)] })
		await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		expect(provider.requests.some((r) => r.user.includes('Dub:'))).toBe(false)
		expect(linesOf(store.data.questions)).toEqual(['This was no boating accident!'])
	})

	it('a film keeps at most three quotes, its held ones included, the best known first', async () => {
		const lines = EN_LINE_LIST.map((line, i) => english(line, i % 2 ? 5 : 4))
		const { store, deps } = setup({ search: [EN_QUOTES_ALONE], sites: SITES, quotes: lines })
		await store.putQuestion(held('old', 'Vas a necesitar un barco más grande.'))
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ quotes: 2 })
		expect(linesOf(store.data.questions.slice(1))).toEqual([EN_LINE_LIST[1], EN_LINE_LIST[3]])
	})

	it('a film that already has three quotes reads no quote page and asks for no quotes', async () => {
		const { store, provider, deps, fetched } = setup({ search: [EN_QUOTES], sites: SITES })
		for (const [i, line] of ['Uno.', 'Dos.', 'Tres.'].entries()) await store.putQuestion(held(`old${i}`, line))
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ quotes: 0 })
		expect(fetched).not.toContain(EN_QUOTES)
		expect(provider.requests.some((r) => r.user.includes('Films:'))).toBe(false)
	})

	it.each([
		['that is too long', ES_LONG],
		['with strong swearing', ES_SWEARING],
		['not on the page', 'Necesitarás un barco mayor.'],
	])('a dub %s counts as no dub', async (_, line) => {
		const { store, deps } = setup({ search: [EN_QUOTES], sites: SITES, quotes: [{ ...BOAT, fame: 4 }], dub: dubOf('bigger boat', { found: true, quote: line }) })
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ quotes: 0 })
		expect(store.data.questions).toEqual([])
	})

	it('a dub that repeats a Spanish line the film already holds is dropped', async () => {
		const { store, deps } = setup({ search: [EN_QUOTES], sites: SITES, quotes: [BOAT], dub: dubOf('bigger boat', DUBBED) })
		// Not the same text, which the store's hash would refuse anyway, but the same line
		await store.putQuestion(held('old', '¡Vas a necesitar un barco mucho más grande!'))
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toMatchObject({ quotes: 0 })
		expect(store.data.questions).toHaveLength(1)
	})

	it('asks for a limited number of dubs per film, however many lines find none', async () => {
		const { store, provider, deps } = setup({ search: [EN_QUOTES], sites: SITES, quotes: EN_LINE_LIST.map((line) => english(line, 4)) })
		await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		expect(provider.requests.filter((r) => r.user.includes('Dub:'))).toHaveLength(DUB_CALLS_PER_FILM)
		expect(store.data.questions).toEqual([])
	})
})

describe('facts we already hold, and facts waiting to be used', () => {
	it('a page that repeats a fact we hold adds itself as another source for it, instead of a new fact', async () => {
		const { store, deps } = setup({ facts: [{ ...FACT, statement: 'Bruce era el nombre del tiburón.', sameAs: 0 }] })
		await store.putFact({ ...FACT, id: 'old', entity: 'film:578', sources: [{ url: 'https://es.wikipedia.org/wiki/Tiburon', site: 'es.wikipedia.org' }], model: 'm', prompt: 'p', createdAt: '' })
		const summary = await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)
		expect(summary).toMatchObject({ facts: 0, corroborated: 1 })
		expect(store.data.facts).toHaveLength(1)
		expect(store.data.facts[0].sources.map((s) => s.site)).toEqual(['es.wikipedia.org', 'hola.com'])
	})

	it('a film with ten good unused facts is written from them, without reading anything new', async () => {
		const { store, provider, deps, fetched, writes } = setup()
		for (let i = 0; i < 10; i++) await store.putFact({ ...FACT, id: `u${i}`, statement: `Dato ${i}.`, entity: 'film:578', sources: [], model: 'm', prompt: 'p', createdAt: '' })
		await store.putFact({
			...FACT,
			id: 'weak',
			statement: 'Dato flojo.',
			entity: 'film:578',
			sources: [],
			model: 'm',
			prompt: 'p',
			createdAt: '',
			plan: { worth: 1, purpose: 'about-film' as never, kinds: [], answerType: 'other' as never, reason: '', model: 'm', prompt: 'p' },
		})
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, deps)).toEqual({ outcome: 'stock', facts: 10 })
		expect(provider.searches).toHaveLength(0)
		expect(fetched).toHaveLength(0)
		expect(writes).toEqual([{ entity: 'film:578', facts: Array.from({ length: 10 }, (_, i) => `u${i}`) }])
	})
})

describe('collecting facts about a person', () => {
	const PERSON_FACT = { ...FACT, about: 'person:488', statement: 'Spielberg rodó «Tiburón» con 27 años.', topic: Topic.Career }

	it('resolves the person and their known films, searches with the person queries, and stores facts about the person, with no quotes', async () => {
		const { store, provider, deps, writes } = setup({ facts: [PERSON_FACT] })
		const summary = await collectEntity({ entity: 'person:488', trigger: 'seed' }, deps)

		expect(summary).toMatchObject({ outcome: 'done', facts: 1, quotes: 0 })
		expect(store.data.entities.get('person:488')).toMatchObject({ name: 'Steven Spielberg', related: ['film:578', 'film:329'] })
		expect(store.data.entities.get('film:329')?.name).toBe('Parque Jurásico')
		// Person templates, without the birth year; no quote searches
		expect(provider.searches.map((s) => s.query)).toEqual(['"Steven Spielberg" anécdotas', '"Steven Spielberg" curiosidades', '"Steven Spielberg" entrevista', '"Steven Spielberg" biography trivia'])
		// The extract step sees the person with their known films, so it can tell the person's facts apart
		const extract = provider.requests.find((r) => r.user.includes('Facts we already hold'))!
		expect(extract.user).toContain('person:488: Steven Spielberg (n. 1946; Tiburón, Parque Jurásico)')
		expect(store.data.facts).toEqual([expect.objectContaining({ entity: 'person:488', about: 'person:488', statement: PERSON_FACT.statement })])
		expect(store.data.questions).toEqual([])
		expect(writes).toEqual([{ entity: 'person:488', facts: [store.data.facts[0].id] }])
	})

	it('never reads a quote page for a person, even when a search finds one', async () => {
		const { deps, fetched } = setup({ facts: [PERSON_FACT] })
		await collectEntity({ entity: 'person:488', trigger: 'seed' }, deps)
		expect(fetched).not.toContain('https://es.wikiquote.org/wiki/Tibur%C3%B3n')
	})

	it("stops at the person target, not the film's", async () => {
		const { store, provider, deps } = setup({ facts: [PERSON_FACT], settings: { targets: { film: 0, person: 1 } } })
		expect(await collectEntity({ entity: 'person:488', trigger: 'seed' }, deps)).toMatchObject({ outcome: 'done' })
		store.data.questions.push({ about: 'person:488', status: 'active' } as never)
		expect(await collectEntity({ entity: 'person:488', trigger: 'seed' }, deps)).toEqual({ outcome: 'enough' })
		expect(provider.searches).toHaveLength(4)
	})
})

describe('what a collect run costs, and the budget', () => {
	it('books the run on the film and the day, web searches included, and keeps the film total across runs', async () => {
		const { store, deps } = setup()
		await store.putRun({ entity: 'film:578', status: RunStatus.Done, misses: 0, pagesRead: 0, factsFound: 0, costUsd: 1 })
		await collectEntity({ entity: 'film:578', trigger: 'admin' }, deps)
		// 7 searches at $0.01 and two Opus calls of 100 in and 50 out
		const cost = 0.07 + (200 * 4 + 100 * 20) / 1_000_000
		expect(store.data.runs.get('film:578')?.costUsd).toBeCloseTo(1 + cost)
		expect(store.data.runs.get('film:578')?.lastCostUsd).toBeCloseTo(cost)
		const [day] = await store.days('2026-12-27', '2026-12-27')
		expect(day).toMatchObject({ used: 1, questions: 1 }) // the quote
		expect(day.costUsd).toBeCloseTo(cost)
	})

	it('a spent budget stops before the daily slot: no call, the film waits with its misses and rest untouched', async () => {
		const { store, provider, deps } = setup({ settings: { monthlyBudgetUsd: 5 } })
		await store.putRun({ entity: 'film:578', status: RunStatus.Done, misses: 1, pagesRead: 0, factsFound: 0 })
		await store.recordSpend({ entity: 'x', day: '2026-12-01', costUsd: 5, questions: 0 })
		const stopped = { ...deps, router: { ...deps.router, stopped: stopGate(store, deps.now) } }
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, stopped)).toEqual({ outcome: 'budget' })
		expect(provider.searches).toEqual([])
		expect(store.data.runs.get('film:578')).toMatchObject({ status: RunStatus.Waiting, misses: 1 })
		expect(store.data.runs.get('film:578')?.exhaustedUntil).toBeUndefined()
		expect(store.data.days.get('2026-12-27')).toBeUndefined()
	})

	it('a spend limit during the searches pauses the bank, books what was spent and leaves the film waiting', async () => {
		const { store, provider, deps } = setup()
		let searches = 0
		const broke = {
			...deps,
			router: {
				...deps.router,
				providers: {
					anthropic: {
						...provider,
						search: async (request: SearchRequest) => {
							if (++searches > 2) throw new LlmLimitError('credit', 'spend limit')
							return provider.search(request)
						},
					},
				},
			},
		}
		expect(await collectEntity({ entity: 'film:578', trigger: 'game' }, broke)).toEqual({ outcome: 'limit' })
		expect((await store.settings()).pausedUntil).toBe('2027-01-01T00:00:00.000Z')
		expect(store.data.runs.get('film:578')).toMatchObject({ status: RunStatus.Waiting, misses: 0 })
		expect(store.data.runs.get('film:578')?.exhaustedUntil).toBeUndefined()
		expect(store.data.runs.get('film:578')?.costUsd).toBeCloseTo(0.02)
	})
})
