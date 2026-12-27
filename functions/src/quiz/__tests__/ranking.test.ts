import { describe, expect, it } from 'vitest'
import { Difficulty } from '../model'
import { corroboration, freshness, measuredDifficulty, pickWeighted, score, shouldRetire, voteFactor } from '../ranking'

describe('ranking a question', () => {
	it.each([
		[1, 1],
		[2, 1.25],
		[3, 1.5],
		[7, 1.5],
		[0, 1],
	])('%i independent sites weigh %f', (sites, weight) => {
		expect(corroboration(sites)).toBe(weight)
	})

	it('votes count as (likes + 1) / (likes + dislikes + 2), and a question never shown gets a small bonus so it is played', () => {
		expect(voteFactor({ likes: 0, dislikes: 0, shown: 3 })).toBe(0.5)
		expect(voteFactor({ likes: 8, dislikes: 0, shown: 10 })).toBe(0.9)
		expect(voteFactor({ likes: 0, dislikes: 0, shown: 0 })).toBeGreaterThan(0.5)
	})

	it.each([
		['a fact that is not time-sensitive never ages', false, 2001, 1],
		['a time-sensitive fact from this year counts whole', true, 2026, 1],
		['it falls with age', true, 2025, 2 / 3],
		['and is gone after the maximum age', true, 2023, 0],
		['a time-sensitive fact with no year counts half', true, undefined, 0.5],
	])('%s', (_, timeSensitive, year, value) => {
		expect(freshness({ timeSensitive, year, now: 2026, maxAgeYears: 3 })).toBeCloseTo(value)
	})

	it('multiplies interest, topic weight, freshness, corroboration and votes', () => {
		const value = score({ interest: 4, topicWeight: 1.5, freshness: 1, sites: 2, likes: 0, dislikes: 0, shown: 3 })
		expect(value).toBeCloseTo(4 * 1.5 * 1 * 1.25 * 0.5)
	})
})

describe('retiring and difficulty', () => {
	it.each([
		['two «Incorrecta»', { wrong: 2, shown: 1, likes: 0, dislikes: 0 }, true],
		['three more dislikes than likes after five showings', { wrong: 0, shown: 5, likes: 1, dislikes: 4 }, true],
		['the same, but only shown four times', { wrong: 0, shown: 4, likes: 1, dislikes: 4 }, false],
		['a question people like', { wrong: 1, shown: 20, likes: 9, dislikes: 2 }, false],
	])('%s retires it: %s', (_, counts, retired) => {
		expect(shouldRetire(counts)).toBe(retired)
	})

	it.each([
		['the estimate until asked five times', 4, 4, Difficulty.Medium, Difficulty.Medium],
		['easy when over 60 % get it right', 10, 7, Difficulty.Hard, Difficulty.Easy],
		['hard when under 25 % do', 10, 2, Difficulty.Easy, Difficulty.Hard],
		['medium in between', 10, 4, Difficulty.Easy, Difficulty.Medium],
	])('%s', (_, asked, correct, estimate, expected) => {
		expect(measuredDifficulty({ asked, correct, estimate })).toBe(expected)
	})
})

describe('drawing a question weighted by its score', () => {
	const items = ['a', 'b', 'c']
	const weights: Record<string, number> = { a: 1, b: 0, c: 3 }
	it.each([
		[0, 'a'],
		[0.24, 'a'],
		[0.26, 'c'],
		[0.99, 'c'],
	])('a random draw of %f picks %s; a zero score is never picked', (r, picked) => {
		expect(
			pickWeighted(
				items,
				(item) => weights[item],
				() => r,
			),
		).toBe(picked)
	})

	it('picks nothing from an empty list or when every score is zero', () => {
		expect(
			pickWeighted(
				[],
				() => 1,
				() => 0.5,
			),
		).toBeUndefined()
		expect(
			pickWeighted(
				['a'],
				() => 0,
				() => 0.5,
			),
		).toBeUndefined()
	})
})
