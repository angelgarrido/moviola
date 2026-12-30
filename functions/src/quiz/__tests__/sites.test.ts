import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { promptLoader, renderPrompt } from '../prompts'
import { BLOCKED_FILM_SITES, FILM_SITES, isAllowedSite, REFUSED_BY_SEARCH, refusedDomains } from '../sites'
import { QuizTask, TASKS } from '../tasks'

describe('the allowed sites', () => {
	it('are bare, lowercase hosts, and none of them is one left out for its robots.txt', () => {
		for (const site of FILM_SITES) expect(site).toMatch(/^[a-z0-9.-]+$/)
		expect(FILM_SITES.some((site) => site.startsWith('www.'))).toBe(false)
		expect(FILM_SITES.filter((site) => BLOCKED_FILM_SITES.includes(site))).toEqual([])
	})

	it("none is one that Anthropic's web search refuses", () => {
		expect(FILM_SITES.filter((site) => REFUSED_BY_SEARCH.includes(site))).toEqual([])
	})

	it.each([
		['hola.com', true],
		['www.hola.com', true],
		['cine.hola.com', true],
		['imdb.com', false],
		['nothola.com', false],
	])('%s is allowed: %s', (site, allowed) => {
		expect(isAllowedSite(site)).toBe(allowed)
	})
})

describe('the prompt files', () => {
	const load = promptLoader(fileURLToPath(new URL('../../../prompts', import.meta.url)))
	const inputs: Record<QuizTask, Record<string, string>> = {
		[QuizTask.Extract]: { entities: 'x', known: 'x', site: 'x', page: 'x' },
		[QuizTask.Write]: { lang: 'es', entity: 'x', facts: 'x' },
		[QuizTask.Plan]: { entity: 'x', facts: 'x' },
		[QuizTask.Check]: { entity: 'x', questions: 'x' },
		[QuizTask.Quote]: { entities: 'x', page: 'x' },
		[QuizTask.Dub]: { film: 'x', original: 'x', speaker: 'x', page: 'x' },
		[QuizTask.Emoji]: { film: 'x', saga: 'x', facts: 'x' },
		[QuizTask.EmojiCheck]: { questions: 'x' },
		[QuizTask.YearEvents]: { year: 'x', page: 'x' },
		[QuizTask.SoundtrackPick]: { title: 'x', original: 'x', year: 'x', tracks: 'x' },
		[QuizTask.SoundtrackFamous]: { title: 'x', original: 'x', year: 'x', tracks: 'x', listed: 'x' },
		[QuizTask.SoundtrackAlbumCheck]: { title: 'x', original: 'x', year: 'x', people: 'x', saga: 'x', albums: 'x' },
	}

	it.each(Object.values(QuizTask))('the %s prompt exists, has a system and a user part, and renders with its inputs', (task) => {
		const rendered = renderPrompt(load(TASKS[task].prompt), inputs[task])
		expect(rendered.system.length).toBeGreaterThan(100)
		expect(rendered.user).not.toContain('{{')
	})
})

describe('the domains a web search refuses', () => {
	it("reads them from the API's message", () => {
		const message = "400 The following domains are not accessible to our user agent: ['antena3.com', 'clarin.com', 'rtve.es']. Read more: https://support.anthropic.com/en/articles/8896518"
		expect(refusedDomains(message)).toEqual(['antena3.com', 'clarin.com', 'rtve.es'])
	})

	it.each([
		['another error', '400 Your credit balance is too low'],
		['an empty list', 'not accessible to our user agent: []'],
	])('finds none in %s', (_, message) => {
		expect(refusedDomains(message)).toEqual([])
	})
})
