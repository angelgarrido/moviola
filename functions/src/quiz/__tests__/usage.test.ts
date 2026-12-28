import { describe, expect, it } from 'vitest'
import { addUsage, emptyUsage, estimateCostUsd, mergeUsage } from '../usage'

describe('what a run spent', () => {
	it('adds up tokens per model and searches', () => {
		let usage = emptyUsage()
		usage = addUsage(usage, { model: 'claude-opus-5-5', inputTokens: 1000, outputTokens: 200 })
		usage = addUsage(usage, { model: 'claude-opus-5-5', inputTokens: 500, outputTokens: 100 })
		usage = addUsage(usage, { search: true })
		expect(usage).toEqual({ models: { 'claude-opus-5-5': { inputTokens: 1500, outputTokens: 300 } }, searches: 1 })
	})

	it('estimates the cost from the published prices, web searches included', () => {
		const usage = { models: { 'claude-opus-5-5': { inputTokens: 1_000_000, outputTokens: 100_000 }, 'claude-haiku-5-5': { inputTokens: 1_000_000, outputTokens: 0 } }, searches: 7 }
		// Opus 5.5: $4 in, $20 out per million; Haiku 5.5: $0.10 in; a search $10 per thousand
		expect(estimateCostUsd(usage)).toBeCloseTo(4 + 2 + 0.1 + 0.07)
	})

	it('searches alone cost $10 per thousand', () => {
		expect(estimateCostUsd({ models: {}, searches: 700 })).toBeCloseTo(7)
	})

	it('merges two runs: tokens per model and searches add up', () => {
		const a = { models: { 'claude-opus-5-5': { inputTokens: 10, outputTokens: 5 } }, searches: 2 }
		const b = { models: { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 1 }, 'claude-haiku-5-5': { inputTokens: 3, outputTokens: 4 } }, searches: 1 }
		expect(mergeUsage(a, b)).toEqual({ models: { 'claude-opus-5-5': { inputTokens: 11, outputTokens: 6 }, 'claude-haiku-5-5': { inputTokens: 3, outputTokens: 4 } }, searches: 3 })
		expect(a.searches).toBe(2) // neither is changed
	})

	it('a model without a known price counts as nothing, rather than guessing', () => {
		expect(estimateCostUsd({ models: { 'some-model': { inputTokens: 1e6, outputTokens: 1e6 } }, searches: 0 })).toBe(0)
	})
})
