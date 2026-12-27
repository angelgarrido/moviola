import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { promptLoader, renderPrompt } from '../prompts'
import { BLOCKED_FILM_SITES, FILM_SITES, isAllowedSite } from '../sites'
import { QuizTask, TASKS } from '../tasks'

describe('the allowed sites', () => {
	it('are bare, lowercase hosts, and none of them is one left out for its robots.txt', () => {
		for (const site of FILM_SITES) expect(site).toMatch(/^[a-z0-9.-]+$/)
		expect(FILM_SITES.some((site) => site.startsWith('www.'))).toBe(false)
		expect(FILM_SITES.filter((site) => BLOCKED_FILM_SITES.includes(site))).toEqual([])
	})

	it.each([['hola.com', true], ['www.hola.com', true], ['cine.hola.com', true], ['imdb.com', false], ['nothola.com', false]])('%s is allowed: %s', (site, allowed) => {
		expect(isAllowedSite(site)).toBe(allowed)
	})
})

describe('the prompt files', () => {
	const load = promptLoader(fileURLToPath(new URL('../../../prompts', import.meta.url)))
	const inputs: Record<QuizTask, Record<string, string>> = {
		[QuizTask.Extract]: { entities: 'x', known: 'x', site: 'x', page: 'x' },
		[QuizTask.Write]: { lang: 'es', entity: 'x', facts: 'x' },
		[QuizTask.Check]: { questions: 'x' },
		[QuizTask.Quote]: { entities: 'x', page: 'x' },
	}

	it.each(Object.values(QuizTask))('the %s prompt exists, has a system and a user part, and renders with its inputs', (task) => {
		const rendered = renderPrompt(load(TASKS[task].prompt), inputs[task])
		expect(rendered.system.length).toBeGreaterThan(100)
		expect(rendered.user).not.toContain('{{')
	})
})
