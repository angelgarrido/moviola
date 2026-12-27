import { describe, expect, it } from 'vitest'
import { AI_AGENTS, robotsAllows, siteAllowsAi } from '../robots'

describe('reading robots.txt', () => {
	const robots = `
# comment
User-agent: *
Disallow: /private/
Allow: /private/open/

User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /

User-agent: Claude-User
Disallow: /noticias/
Allow: /noticias/cine/
`
	it.each([
		['an agent with no group of its own follows *', 'anthropic-ai', '/cine/x', true],
		['* blocks a section', 'anthropic-ai', '/private/a', false],
		['the longest rule wins: Allow inside a blocked section', 'anthropic-ai', '/private/open/a', true],
		['a group naming several agents applies to each of them', 'ClaudeBot', '/anything', false],
		['the agent name is matched without case', 'claudebot', '/', false],
		['an agent with its own group ignores *', 'Claude-User', '/private/a', true],
		['its own Disallow applies', 'Claude-User', '/noticias/politica', false],
		['and a longer Allow beats it', 'Claude-User', '/noticias/cine/oscar', true],
	])('%s', (_, agent, path, allowed) => {
		expect(robotsAllows(robots, agent, path)).toBe(allowed)
	})

	it.each([
		['an empty file', ''],
		['an empty Disallow, which allows everything', 'User-agent: *\nDisallow:'],
	])('allows everything with %s', (_, text) => {
		expect(robotsAllows(text, 'ClaudeBot', '/x')).toBe(true)
	})

	it('understands * and $ in paths', () => {
		const text = 'User-agent: *\nDisallow: /*.pdf$\nDisallow: /search*'
		expect(robotsAllows(text, 'ClaudeBot', '/a/b.pdf')).toBe(false)
		expect(robotsAllows(text, 'ClaudeBot', '/a/b.pdf?x=1')).toBe(true)
		expect(robotsAllows(text, 'ClaudeBot', '/searching')).toBe(false)
	})

	it('a site is usable only when no AI agent is shut out of the path', () => {
		expect(AI_AGENTS).toEqual(['ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'anthropic-ai'])
		expect(siteAllowsAi('User-agent: *\nDisallow: /admin', '/peliculas/x')).toBe(true)
		expect(siteAllowsAi('User-agent: Claude-SearchBot\nDisallow: /', '/peliculas/x')).toBe(false)
	})
})
