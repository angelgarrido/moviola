// A team's timeline drawn large on the TV, split into rows. On one row a long line squeezed its cards
// until the years could not be read. At most `LINE_ROW_MAX` cards per row, spread evenly over as few
// rows as that takes. Pure: no DOM.

import type { LineItem } from './types'

/** More cards than this in a row and the years get too small to read from the sofa */
export const LINE_ROW_MAX = 6

/**
 * The line's items in rows, in order. A row ends on the gap after its last card, so each gap shows once
 * and the next row starts with a card.
 */
export function lineRows(line: LineItem[]): LineItem[][] {
	const cards = line.filter((item) => 'card' in item).length
	const rows = Math.max(1, Math.ceil(cards / LINE_ROW_MAX))
	const perRow = Math.ceil(cards / rows)
	const out: LineItem[][] = [[]]
	let inRow = 0
	for (const item of line) {
		const row = out[out.length - 1]
		row.push(item)
		if ('card' in item) inRow++
		// The gap that closes a full row; the next card opens a new one
		else if (inRow === perRow && out.length < rows) {
			out.push([])
			inRow = 0
		}
	}
	return out
}
