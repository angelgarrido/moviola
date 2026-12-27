// What a run spent: tokens per model and web searches, and an estimate in dollars. Logged with every run
// and kept on its record, so the real cost per film is known instead of guessed.

export interface Usage {
	models: Record<string, { inputTokens: number; outputTokens: number }>
	searches: number
}

/** Dollars per million tokens, from Anthropic's published list (checked 2026-10-06); re-check before relying on them */
const PRICES: Record<string, { input: number; output: number }> = {
	'claude-opus-5-5': { input: 4, output: 20 },
	'claude-sonnet-5-5': { input: 2, output: 10 },
	'claude-haiku-5-5': { input: 0.1, output: 0.5 },
}

export const emptyUsage = (): Usage => ({ models: {}, searches: 0 })

export function addUsage(usage: Usage, item: { model: string; inputTokens: number; outputTokens: number } | { search: true }): Usage {
	if ('search' in item) return { ...usage, searches: usage.searches + 1 }
	const before = usage.models[item.model] ?? { inputTokens: 0, outputTokens: 0 }
	return { ...usage, models: { ...usage.models, [item.model]: { inputTokens: before.inputTokens + item.inputTokens, outputTokens: before.outputTokens + item.outputTokens } } }
}

/** Token cost only: web searches have their own price, not checked yet, so they are counted but not priced */
export function estimateCostUsd(usage: Usage): number {
	return Object.entries(usage.models).reduce((sum, [model, tokens]) => {
		const price = PRICES[model]
		return price ? sum + (tokens.inputTokens * price.input + tokens.outputTokens * price.output) / 1_000_000 : sum
	}, 0)
}
