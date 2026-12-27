// Moving focus with a TV remote's arrows. Many TV browsers don't move focus between the controls of a web
// page, so the arrows would do nothing: this finds the control to go to, the way a TV's own menus do.

export type Direction = 'up' | 'down' | 'left' | 'right'

/** A control's place on the screen, as `getBoundingClientRect` gives it */
export interface Box {
	left: number
	top: number
	right: number
	bottom: number
}

const BY_KEY: Record<string, Direction> = {
	ArrowUp: 'up',
	Up: 'up',
	ArrowDown: 'down',
	Down: 'down',
	ArrowLeft: 'left',
	Left: 'left',
	ArrowRight: 'right',
	Right: 'right',
}
const BY_CODE: Record<number, Direction> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' }

/** The direction an arrow key asks for, or null. Older TV browsers send only the key code. */
export function arrowDirection(event: { key: string; keyCode: number }): Direction | null {
	return BY_KEY[event.key] ?? BY_CODE[event.keyCode] ?? null
}

/** How far apart two ranges on one axis are; 0 when they overlap */
const gap = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, b1 - a2, a1 - b2)

/**
 * The index of the control to move to from `from`, or -1 when there is none that way. Only controls
 * further that way count. The nearest wins, and being off to the side counts double, so a control
 * straight below beats a closer one off to the side; a tie goes to the one that lines up best.
 */
export function nearestInDirection(from: Box, boxes: Box[], direction: Direction): number {
	const vertical = direction === 'up' || direction === 'down'
	const centre = (b: Box) => (vertical ? (b.left + b.right) / 2 : (b.top + b.bottom) / 2)
	let best = -1
	let bestScore = Infinity
	let bestOffset = Infinity
	boxes.forEach((b, i) => {
		if (b === from) return
		const ahead =
			direction === 'down'
				? b.top + b.bottom > from.top + from.bottom && b.bottom > from.bottom
				: direction === 'up'
					? b.top + b.bottom < from.top + from.bottom && b.top < from.top
					: direction === 'right'
						? b.left + b.right > from.left + from.right && b.right > from.right
						: b.left + b.right < from.left + from.right && b.left < from.left
		if (!ahead) return
		const along = vertical ? gap(from.top, from.bottom, b.top, b.bottom) : gap(from.left, from.right, b.left, b.right)
		const aside = vertical ? gap(from.left, from.right, b.left, b.right) : gap(from.top, from.bottom, b.top, b.bottom)
		const score = along + 2 * aside
		const offset = Math.abs(centre(b) - centre(from))
		if (score < bestScore || (score === bestScore && offset < bestOffset)) {
			best = i
			bestScore = score
			bestOffset = offset
		}
	})
	return best
}
