import { describe, expect, it } from 'vitest'
import { arrowDirection, type Box, nearestInDirection } from '../spatial'

/** A box `w`×`h` with its top-left corner at (x, y) */
const box = (x: number, y: number, w = 100, h = 40): Box => ({ left: x, top: y, right: x + w, bottom: y + h })

describe('the remote arrows', () => {
	it.each([
		['ArrowUp', 0, 'up'],
		['ArrowDown', 0, 'down'],
		['ArrowLeft', 0, 'left'],
		['ArrowRight', 0, 'right'],
		// Older TV browsers send no key name, only the code
		['Unidentified', 38, 'up'],
		['', 40, 'down'],
		['Left', 0, 'left'],
		['Right', 0, 'right'],
		['Enter', 13, null],
		['a', 65, null],
	])('%s (code %i) moves focus %s', (key, keyCode, direction) => {
		expect(arrowDirection({ key, keyCode })).toBe(direction)
	})
})

describe('moving focus to the nearest control in a direction', () => {
	// A row of three buttons, a wide button under them, and one far away on the right
	const row = [box(0, 0), box(120, 0), box(240, 0)]
	const wide = box(0, 80, 340)
	const far = box(900, 300)
	const all = [...row, wide, far]

	it.each([
		['right from the first of a row goes to the second', row[0], 'right', 1],
		['left from the second goes back to the first', row[1], 'left', 0],
		['down from any button of the row goes to the wide one below', row[2], 'down', 3],
		['up from the wide button goes to the button above its middle', wide, 'up', 1],
		['right from the end of the row reaches the one far away', row[2], 'right', 4],
	] as const)('%s', (_, from, direction, expected) => {
		expect(nearestInDirection(from, all, direction)).toBe(expected)
	})

	it.each([
		['up from the top row', row[0], 'up'],
		['left from the first button', row[0], 'left'],
		['down from the lowest control', far, 'down'],
	] as const)('finds nothing %s, so focus stays put', (_, from, direction) => {
		expect(nearestInDirection(from, all, direction)).toBe(-1)
	})

	it('prefers the control straight below to a closer one off to the side', () => {
		const from = box(0, 0)
		const below = box(0, 200)
		const aside = box(400, 60)
		expect(nearestInDirection(from, [aside, below], 'down')).toBe(1)
	})

	it('never picks the control focus is on', () => {
		const from = box(0, 0)
		expect(nearestInDirection(from, [from, box(0, 100)], 'down')).toBe(1)
		expect(nearestInDirection(from, [from], 'down')).toBe(-1)
	})
})
