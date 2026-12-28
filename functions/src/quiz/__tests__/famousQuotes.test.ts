import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AFI_URL, type FamousQuoteDeps, languageLink, matchFilm, parseAfiQuotes, seedFamousQuotes, sisterLink } from '../famousQuotes'
import { CreatedBy, EntityKind, QuestionKind, QuestionPurpose, QuestionType, Topic, validateBody } from '../model'
import { parseDub } from '../outputs'
import { QuizTask, TASKS } from '../tasks'
import { clock, counter, memoryStore, scriptedProvider } from './fakes'

const fixture = readFileSync(join(__dirname, 'fixtures', 'afi-quotes.html'), 'utf8')

describe('reading the AFI 100 quotes table from Wikipedia', () => {
	const quotes = parseAfiQuotes(fixture)

	it('finds all hundred, in rank order', () => {
		expect(quotes).toHaveLength(100)
		expect(quotes.map((q) => q.rank)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1))
	})

	it('keeps the line without its quote marks, the character, the film, its year and its article', () => {
		expect(quotes[0]).toEqual({
			rank: 1,
			quote: "Frankly, my dear, I don't give a damn.",
			speaker: 'Rhett Butler',
			film: 'Gone with the Wind',
			year: 1939,
			filmUrl: 'https://en.wikipedia.org/wiki/Gone_with_the_Wind_(film)',
		})
		expect(quotes[34]).toMatchObject({ quote: "You're gonna need a bigger boat.", speaker: 'Martin Brody', film: 'Jaws', year: 1975 })
	})

	it('drops footnote marks and reads a film behind a sort-name template', () => {
		expect(quotes[2].quote.endsWith('which is what I am.')).toBe(true)
		expect(quotes[1]).toMatchObject({ film: 'The Godfather', filmUrl: 'https://en.wikipedia.org/wiki/The_Godfather' })
	})

	it('a page without the table gives nothing', () => {
		expect(parseAfiQuotes('<p>nothing here</p>')).toEqual([])
	})
})

describe('following Wikipedia to the Spanish Wikiquote page', () => {
	it('finds the Spanish article among the language links', () => {
		const html =
			'<a href="https://fr.wikipedia.org/wiki/Le_Parrain" class="interlanguage-link-target">x</a><a href="https://es.wikipedia.org/wiki/El_padrino_(pel%C3%ADcula)" lang="es" hreflang="es" class="interlanguage-link-target">y</a>'
		expect(languageLink(html, 'es')).toBe('https://es.wikipedia.org/wiki/El_padrino_(pel%C3%ADcula)')
		expect(languageLink(html, 'de')).toBeNull()
	})

	it('finds the Wikiquote link in «En otros proyectos», and nothing when there is none', () => {
		const html = '<li class="wb-otherproject-link wb-otherproject-wikiquote mw-list-item"><a href="https://es.wikiquote.org/wiki/Casablanca_(pel%C3%ADcula)" hreflang="es">'
		expect(sisterLink(html, 'es.wikiquote.org')).toBe('https://es.wikiquote.org/wiki/Casablanca_(pel%C3%ADcula)')
		expect(sisterLink('<li class="wb-otherproject-commons"><a href="https://commons.wikimedia.org/x">', 'es.wikiquote.org')).toBeNull()
	})
})

describe('matching a film on TMDB by title and year', () => {
	const results = [
		{ id: 1, title: 'Jaws 2', original_title: 'Jaws 2', release_date: '1978-06-16', popularity: 20 },
		{ id: 578, title: 'Jaws', original_title: 'Jaws', release_date: '1975-06-20', popularity: 50 },
		{ id: 9, title: 'Jaws', original_title: 'Jaws', release_date: '2019-01-01', popularity: 90 },
	]

	it.each([
		['the same title and year', 'Jaws', 1975, 578],
		['a year one off (a festival before the release)', 'Jaws', 1974, 578],
		['case, accents and punctuation aside', 'jaws!', 1975, 578],
		['the original title when the English one differs', 'Le Mépris', 1963, 7],
		['nothing with the title near that year', 'Jaws', 1990, null],
		['no title like it', 'Alien', 1975, null],
	])('%s', (_, title, year, id) => {
		expect(matchFilm([...results, { id: 7, title: 'Contempt', original_title: 'Le Mépris', release_date: '1963-12-20', popularity: 5 }], title, year)).toBe(id)
	})

	it('of two with the title, the exact year wins over the more popular one a year off', () => {
		const twins = [
			{ id: 2, title: 'Hamlet', original_title: 'Hamlet', release_date: '1949-01-01', popularity: 99 },
			{ id: 3, title: 'Hamlet', original_title: 'Hamlet', release_date: '1948-05-04', popularity: 10 },
		]
		expect(matchFilm(twins, 'Hamlet', 1948)).toBe(3)
	})
})

describe('the dub task output', () => {
	const page = 'Rick: «De todos los bares de todas las ciudades del mundo, ella entra en el mío.»\nOtra frase.'

	it('keeps a Spanish line that is on the page word for word', () => {
		expect(parseDub({ found: true, quote: 'De todos los bares de todas las ciudades del mundo, ella entra en el mío.' }, page)).toEqual({
			quote: 'De todos los bares de todas las ciudades del mundo, ella entra en el mío.',
		})
	})

	it.each([
		['a line the model rewrote', { found: true, quote: 'De todos los bares del mundo, ella entra en el mío.' }],
		['nothing found', { found: false, quote: '' }],
		['found but empty', { found: true, quote: '' }],
	])('%s keeps no line', (_, json) => {
		expect(parseDub(json, page)).toEqual({ quote: null })
	})

	it('a malformed answer is invalid', () => {
		expect(parseDub({ quote: 'x' }, page)).toBeNull()
		expect(parseDub(null, page)).toBeNull()
	})

	it('is a matching task on Opus, so a loose translation is still found', () => {
		expect(TASKS[QuizTask.Dub]).toMatchObject({ model: 'claude-opus-5-5', prompt: 'dub.v1.md' })
	})
})

describe('a quote with both lines', () => {
	it('stores the dubbed line and the original; an old quote without the original still validates', () => {
		expect(
			validateBody({
				kind: QuestionKind.Quote,
				quote: 'Francamente, querida, me importa un bledo.',
				original: "Frankly, my dear, I don't give a damn.",
				answer: 'Lo que el viento se llevó',
				options: [],
			}),
		).toEqual([])
		expect(validateBody({ kind: QuestionKind.Quote, quote: 'x', original: '', answer: 'y', options: [] })).toEqual(['original: up to 240 characters'])
	})
})

// ── The seed run, with every network call faked ───────────────────────────────

const AFI_ROW = (rank: number, quote: string, film: string, article: string, year: number) =>
	`<tr><td>${rank}</td><td>"${quote}"</td><td>Rick Blaine</td><td>Humphrey Bogart</td><td><i><a href="https://en.wikipedia.org/wiki/${article}">${film}</a></i></td><td>${year}</td></tr>`
const AFI_PAGE = `<table class="wikitable sortable"><tbody><tr><th>Rank</th></tr>${AFI_ROW(5, "Here's looking at you, kid.", 'Casablanca', 'Casablanca_(film)', 1942)}${AFI_ROW(7, "Fasten your seatbelts. It's going to be a bumpy night.", 'All About Eve', 'All_About_Eve', 1950)}</tbody></table>`
const SPANISH_LINE = 'Esta noche brindo por ti, pequeña.'

function pages(overrides: Record<string, { status: number; body: string } | null> = {}): Record<string, { status: number; body: string } | null> {
	return {
		'https://en.wikipedia.org/robots.txt': { status: 404, body: '' },
		'https://es.wikipedia.org/robots.txt': { status: 404, body: '' },
		'https://es.wikiquote.org/robots.txt': { status: 404, body: '' },
		[AFI_URL]: { status: 200, body: AFI_PAGE },
		'https://en.wikipedia.org/wiki/Casablanca_(film)': { status: 200, body: '<a href="https://es.wikipedia.org/wiki/Casablanca_(pel%C3%ADcula)" class="interlanguage-link-target">es</a>' },
		'https://es.wikipedia.org/wiki/Casablanca_(pel%C3%ADcula)': { status: 200, body: '<li class="wb-otherproject-wikiquote"><a href="https://es.wikiquote.org/wiki/Casablanca_(pel%C3%ADcula)">' },
		'https://es.wikiquote.org/wiki/Casablanca_(pel%C3%ADcula)': { status: 200, body: `<p>Rick: «${SPANISH_LINE}»</p><p>${'Más frases. '.repeat(30)}</p>` },
		// All About Eve has a Spanish article but no Wikiquote page
		'https://en.wikipedia.org/wiki/All_About_Eve': { status: 200, body: '<a href="https://es.wikipedia.org/wiki/Eva_al_desnudo" class="interlanguage-link-target">es</a>' },
		'https://es.wikipedia.org/wiki/Eva_al_desnudo': { status: 200, body: '<p>sin enlaces</p>' },
		...overrides,
	}
}

function seedSetup(served = pages(), dub: unknown = { found: true, quote: SPANISH_LINE }) {
	const store = memoryStore()
	const fetched: string[] = []
	const provider = scriptedProvider({ byPrompt: () => dub })
	const deps: FamousQuoteDeps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: () => 'x\n<!-- user -->\n{{film}} {{original}} {{speaker}}\n{{page}}', aiEnabled: async () => true },
		fetchText: async (url) => {
			fetched.push(url)
			return served[url] ?? { status: 404, body: '' }
		},
		searchFilms: async (title) =>
			title === 'Casablanca'
				? [{ id: 289, title: 'Casablanca', original_title: 'Casablanca', release_date: '1942-11-26', popularity: 30 }]
				: [{ id: 705, title: 'All About Eve', original_title: 'All About Eve', release_date: '1950-10-13', popularity: 10 }],
		resolveFilm: async (id) =>
			id === 289
				? {
						film: { id: 'film:289', kind: EntityKind.Film, name: 'Casablanca', year: 1942, tmdbId: 289, related: ['person:4110'] },
						related: [{ id: 'person:4110', kind: EntityKind.Person, name: 'Humphrey Bogart', related: [] }],
					}
				: { film: { id: 'film:705', kind: EntityKind.Film, name: 'Eva al desnudo', originalName: 'All About Eve', year: 1950, tmdbId: 705, related: [] }, related: [] },
		now: clock(),
		newId: counter('q'),
		sites: ['en.wikipedia.org', 'es.wikipedia.org', 'es.wikiquote.org'],
	}
	return { store, provider, deps, fetched }
}

describe('seeding the famous quotes', () => {
	it('stores each line as a guess-the-film quote: the Spanish dub when Wikiquote has it, the original always', async () => {
		const { store, deps, provider } = seedSetup()
		const summary = await seedFamousQuotes(deps)
		expect(summary).toMatchObject({ outcome: 'done', quotes: 2, stored: 2, dubbed: 1, skipped: 0, unmatched: 0 })
		// What the dub calls spent, for the script to print
		const calls = provider.requests.length
		expect(calls).toBeGreaterThan(0)
		expect(summary).toMatchObject({ usage: { models: { 'claude-opus-5-5': { inputTokens: 100 * calls, outputTokens: 50 * calls } }, searches: 0 } })
		expect(summary.outcome === 'done' && summary.costUsd).toBeCloseTo((calls * (100 * 4 + 50 * 20)) / 1_000_000)
		const casablanca = store.data.questions.find((q) => q.about === 'film:289')!
		expect(casablanca).toMatchObject({
			lang: 'es',
			type: QuestionType.Quote,
			topic: Topic.Quote,
			purpose: QuestionPurpose.GuessFilm,
			createdBy: CreatedBy.Import,
			related: ['person:4110'],
			prompt: 'dub.v1.md',
			body: { kind: QuestionKind.Quote, quote: SPANISH_LINE, original: "Here's looking at you, kid.", speaker: 'Rick Blaine', answer: 'Casablanca', options: [] },
		})
		expect(casablanca.sources.map((s) => s.url)).toEqual([AFI_URL, 'https://es.wikiquote.org/wiki/Casablanca_(pel%C3%ADcula)'])
		// No Wikiquote page: the original line alone, in English, and no model call for it
		const eve = store.data.questions.find((q) => q.about === 'film:705')!
		expect(eve).toMatchObject({ lang: 'en', body: { quote: "Fasten your seatbelts. It's going to be a bumpy night.", answer: 'Eva al desnudo' } })
		expect(eve.body).not.toHaveProperty('original')
		expect(eve.prompt).toBeUndefined()
		expect(provider.requests).toHaveLength(1)
		expect(provider.requests[0].user).toContain("Here's looking at you, kid.")
		expect(await store.entity('film:289')).toMatchObject({ name: 'Casablanca' })
		expect(await store.entity('person:4110')).toMatchObject({ name: 'Humphrey Bogart' })
	})

	it('a second run stores nothing again', async () => {
		const { store, deps } = seedSetup()
		await seedFamousQuotes(deps)
		expect(await seedFamousQuotes(deps)).toMatchObject({ stored: 0, skipped: 2 })
		expect(store.data.questions).toHaveLength(2)
	})

	it('a Spanish line the model did not take from the page is not kept: the original stands alone', async () => {
		const { store, deps } = seedSetup(pages(), { found: true, quote: 'Brindo por ti, preciosa.' })
		await seedFamousQuotes(deps)
		expect(store.data.questions.find((q) => q.about === 'film:289')).toMatchObject({ lang: 'en', body: { quote: "Here's looking at you, kid." } })
	})

	it('never reads a page its robots.txt closes to AI agents', async () => {
		const { deps, fetched, store } = seedSetup(pages({ 'https://es.wikiquote.org/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /' } }))
		await seedFamousQuotes(deps)
		expect(fetched).not.toContain('https://es.wikiquote.org/wiki/Casablanca_(pel%C3%ADcula)')
		expect(store.data.questions.find((q) => q.about === 'film:289')?.lang).toBe('en')
	})

	it('a film TMDB cannot match is counted and left out', async () => {
		const { deps, store } = seedSetup()
		deps.searchFilms = async () => []
		expect(await seedFamousQuotes(deps)).toMatchObject({ stored: 0, unmatched: 2 })
		expect(store.data.questions).toEqual([])
	})

	it('stops before anything when the AFI page cannot be read', async () => {
		const { deps } = seedSetup(pages({ [AFI_URL]: null }))
		expect(await seedFamousQuotes(deps)).toEqual({ outcome: 'unreadable' })
	})

	it('respects the kill switch: nothing is stored while AI is off', async () => {
		const { deps, store } = seedSetup()
		deps.router.aiEnabled = async () => false
		expect(await seedFamousQuotes(deps)).toEqual({ outcome: 'disabled' })
		expect(store.data.questions).toEqual([])
	})
})
