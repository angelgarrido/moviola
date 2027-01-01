import { describe, expect, it } from 'vitest'
import { TEAM_COLORS } from '../names'

/** The hue of a #rrggbb colour, in degrees */
function hue(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
	const max = Math.max(r, g, b)
	const d = max - Math.min(r, g, b)
	if (d === 0) return 0
	const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
	return (h * 60 + 360) % 360
}
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

describe('team colours', () => {
	it('start with blue and then orange', () => {
		expect(TEAM_COLORS.slice(0, 2)).toEqual(['#4da3ff', '#ff8c42'])
	})

	// Red is a wrong answer (--red, #e5484d) and gold a right one (--gold, #ffd24a): a team in either read as a verdict
	it.each(TEAM_COLORS)('%s is neither red nor gold', (color) => {
		expect(apart(hue(color), hue('#e5484d'))).toBeGreaterThan(18)
		expect(apart(hue(color), hue('#ffd24a'))).toBeGreaterThan(18)
	})

	it('are all different', () => {
		expect(new Set(TEAM_COLORS).size).toBe(TEAM_COLORS.length)
	})
})
