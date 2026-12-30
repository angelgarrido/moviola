import { describe, expect, it } from 'vitest'
import { progressLine } from '../progress'

describe('the progress line a long bank script prints after each film', () => {
	const at = new Date('2026-12-30T10:00:00')
	it.each([
		[12, 475, 12 * 15_000, '[12/475, 2%] 463 left, about 1 h 56 min more, ends about 11:55'],
		[100, 200, 100 * 3_000, '[100/200, 50%] 100 left, about 5 min more, ends about 10:05'],
		[200, 200, 600_000, '[200/200, 100%] done'],
	])('after %i of %i films, from the pace so far', (done, total, elapsedMs, line) => {
		expect(progressLine(done, total, elapsedMs, at)).toBe(line)
	})
})
