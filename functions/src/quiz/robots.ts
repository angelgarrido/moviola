// robots.txt, as far as the question bank needs it: may an AI agent read this path? A site goes on the
// allowed list only if it doesn't shut AI agents out, and every page is checked again before it is read.

/** The agents Anthropic uses; a site that blocks any of them is not read, since its text goes to Claude */
export const AI_AGENTS = ['ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'anthropic-ai'] as const

interface Rule {
	allow: boolean
	pattern: string
}
interface Group {
	agents: string[]
	rules: Rule[]
}

function parse(text: string): Group[] {
	const groups: Group[] = []
	let current: Group | null = null
	let lastWasAgent = false
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/#.*/, '').trim()
		const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line)
		if (!match) continue
		const field = match[1].toLowerCase()
		const value = match[2].trim()
		if (field === 'user-agent') {
			// Consecutive User-agent lines share one group
			if (!current || !lastWasAgent) groups.push((current = { agents: [], rules: [] }))
			current.agents.push(value.toLowerCase())
			lastWasAgent = true
		} else if ((field === 'allow' || field === 'disallow') && current) {
			lastWasAgent = false
			// An empty Disallow allows everything: it adds no rule
			if (value) current.rules.push({ allow: field === 'allow', pattern: value })
		} else {
			lastWasAgent = false
		}
	}
	return groups
}

/** `*` matches anything, a final `$` anchors the end; otherwise a rule is a prefix */
function matches(pattern: string, path: string): boolean {
	const anchored = pattern.endsWith('$')
	const body = (anchored ? pattern.slice(0, -1) : pattern)
		.split('*')
		.map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
		.join('.*')
	return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path)
}

/** Whether `agent` may fetch `path`: its own group if it has one, else `*`; the longest matching rule wins, Allow on a tie */
export function robotsAllows(text: string, agent: string, path: string): boolean {
	const groups = parse(text)
	const name = agent.toLowerCase()
	const own = groups.filter((group) => group.agents.includes(name))
	const applicable = own.length ? own : groups.filter((group) => group.agents.includes('*'))
	let best: Rule | null = null
	for (const rule of applicable.flatMap((group) => group.rules)) {
		if (!matches(rule.pattern, path)) continue
		if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) best = rule
	}
	return best ? best.allow : true
}

/** True when none of the AI agents is shut out of `path` */
export function siteAllowsAi(text: string, path: string): boolean {
	return AI_AGENTS.every((agent) => robotsAllows(text, agent, path))
}
