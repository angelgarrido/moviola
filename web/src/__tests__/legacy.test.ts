import { afterEach, describe, expect, it } from 'vitest'
import { fillArrayAt } from '../legacy'

describe('fillArrayAt', () => {
	const realAt = Array.prototype.at
	afterEach(() => {
		Array.prototype.at = realAt
	})

	it.each([
		[-1, 'c'],
		[0, 'a'],
		[2, 'c'],
		[-3, 'a'],
		[3, undefined],
		[-4, undefined],
		[1.7, 'b'],
		[Number.NaN, 'a'],
	])('without a native one, at(%s) gives %s like the browser would', (index, expected) => {
		delete (Array.prototype as any).at
		fillArrayAt()
		expect(['a', 'b', 'c'].at(index)).toBe(expected)
	})

	it('leaves a native at untouched', () => {
		fillArrayAt()
		expect(Array.prototype.at).toBe(realAt)
	})
})
