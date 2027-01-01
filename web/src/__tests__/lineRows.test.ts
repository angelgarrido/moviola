import { describe, expect, it } from 'vitest'
import { LINE_ROW_MAX, lineRows } from '../lineRows'
import type { LineItem } from '../types'

/** A line as the placing team sees it: a gap, a card, a gap, … ending on a gap */
function line(cards: number): LineItem[] {
	const items: LineItem[] = [{ slot: 0, label: 'Antes' }]
	for (let i = 0; i < cards; i++) items.push({ card: { year: 1980 + i, title: `P${i}` } }, { slot: i + 1, label: `Después ${i}` })
	return items
}
const cardsPerRow = (rows: LineItem[][]) => rows.map((row) => row.filter((item) => 'card' in item).length)

describe('lineRows', () => {
	it.each([
		[1, [1]],
		[LINE_ROW_MAX, [LINE_ROW_MAX]],
		[7, [4, 3]],
		[10, [5, 5]],
		[12, [6, 6]],
		[13, [5, 5, 3]],
		[16, [6, 6, 4]],
	])('splits %i cards into rows of at most %j', (cards, expected) => {
		expect(cardsPerRow(lineRows(line(cards)))).toEqual(expected)
	})

	it('keeps every item, in order, and every gap once', () => {
		const items = line(11)
		expect(lineRows(items).flat()).toEqual(items)
	})

	it('ends each row on the gap after its last card, so the next row starts with a card', () => {
		const rows = lineRows(line(10))
		expect(rows.map((row) => ['slot' in row[0], 'slot' in row.at(-1)!])).toEqual([
			[true, true],
			[false, true],
		])
	})

	it('an empty line is one empty row', () => {
		expect(lineRows([])).toEqual([[]])
	})
})
