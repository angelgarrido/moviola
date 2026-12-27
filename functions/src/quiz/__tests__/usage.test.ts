import { describe, expect, it } from 'vitest'
import { addUsage, emptyUsage, estimateCostUsd } from '../usage'

describe('what a run spent', () => {
	it('adds up tokens per model and searches', () => {
		let usage = emptyUsage()
		usage = addUsage(usage, { model: 'claude-opus-5-5', inputTokens: 1000, outputTokens: 200 })
		usage = addUsage(usage, { model: 'claude-opus-5-5', inputTokens: 500, outputTokens: 100 })
		usage = addUsage(usage, { search: true })
		expect(usage).toEqual({ models: { 'claude-opus-5-5': { inputTokens: 1500, outputTokens: 300 } }, searches: 1 })
	})

	it('estimates the cost from the published prices, leaving searches out until their price is checked', () => {
		const usage = { models: { 'claude-opus-5-5': { inputTokens: 1_000_000, outputTokens: 100_000 }, 'claude-haiku-5-5': { inputTokens: 1_000_000, outputTokens: 0 } }, searches: 7 }
		// Opus 5.5: $4 in, $20 out per million; Haiku 5.5: $0.10 in
		expect(estimateCostUsd(usage)).toBeCloseTo(4 + 2 + 0.1)
	})

	it('a model without a known price counts as nothing, rather than guessing', () => {
		expect(estimateCostUsd({ models: { 'some-model': { inputTokens: 1e6, outputTokens: 1e6 } }, searches: 0 })).toBe(0)
	})
})
