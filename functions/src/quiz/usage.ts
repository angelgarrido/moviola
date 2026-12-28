// What a run spent: tokens per model and web searches, and an estimate in dollars. Logged with every run
// and kept on its record, so the real cost per film is known instead of guessed.

export interface Usage {
	models: Record<string, { inputTokens: number; outputTokens: number }>
	searches: number
}

/**
 * Dollars per million tokens, base input and output, from Anthropic's pricing page
 * (https://platform.claude.com/docs/en/about-claude/pricing, checked 2026-12-28, unchanged since 2026-10-06).
 * Haiku 5.5 costs five times more on a prompt over 100,000 tokens; our pages are cut well below that.
 */
const PRICES: Record<string, { input: number; output: number }> = {
	'claude-opus-5-5': { input: 4, output: 20 },
	'claude-sonnet-5-5': { input: 2, output: 10 },
	'claude-haiku-5-5': { input: 0.1, output: 0.5 },
}

/** Dollars per web search: $10 per 1,000 on the Claude API (same page, checked 2026-12-28). A failed search is not billed, but is counted here. */
export const SEARCH_PRICE_USD = 10 / 1000

export const emptyUsage = (): Usage => ({ models: {}, searches: 0 })

export function addUsage(usage: Usage, item: { model: string; inputTokens: number; outputTokens: number } | { search: true }): Usage {
	if ('search' in item) return { ...usage, searches: usage.searches + 1 }
	const before = usage.models[item.model] ?? { inputTokens: 0, outputTokens: 0 }
	return { ...usage, models: { ...usage.models, [item.model]: { inputTokens: before.inputTokens + item.inputTokens, outputTokens: before.outputTokens + item.outputTokens } } }
}

/** Two runs' spend together, for a step that runs another one (write, then emoji) */
export function mergeUsage(a: Usage, b: Usage): Usage {
	let merged: Usage = { models: { ...a.models }, searches: a.searches + b.searches }
	for (const [model, tokens] of Object.entries(b.models)) merged = addUsage(merged, { model, ...tokens })
	return merged
}

/** Tokens at the list price, plus the web searches; a model without a known price counts as nothing */
export function estimateCostUsd(usage: Usage): number {
	const tokens = Object.entries(usage.models).reduce((sum, [model, tokens]) => {
		const price = PRICES[model]
		return price ? sum + (tokens.inputTokens * price.input + tokens.outputTokens * price.output) / 1_000_000 : sum
	}, 0)
	return tokens + usage.searches * SEARCH_PRICE_USD
}
