import { describe, expect, it } from 'vitest'
import { GUARD_MS, TapGuard, guardedKeys } from '../guard'

const button = (act: string, team: number, extra = '') => `<button data-act="${act}" data-team="${team}" ${extra}>x</button>`

describe('guardedKeys', () => {
	it('finds the buttons that act on another team\'s answer, one key per team', () => {
		const html = `<p>hola</p>${button('uncover', 2)}${button('steal', 2)}${button('judge', 1, 'data-v="right"')}${button('judge', 1, 'data-v="wrong"')}`
		expect(guardedKeys(html)).toEqual(['uncover:2', 'judge:1'])
	})

	it.each([
		['the buttons of a team\'s own turn', `${button('know', 0)}${button('steal', 1)}${button('skip', 0)}${button('rebound', 2)}`],
		['no buttons', '<p class="status">Responde otro equipo.</p>'],
		['nothing', ''],
	])('finds nothing to guard in %s', (_, html) => {
		expect(guardedKeys(html)).toEqual([])
	})
})

describe('TapGuard', () => {
	it('ignores a tap on a button that has just appeared, and lets it through a moment later', () => {
		const guard = new TapGuard()
		guard.shown(button('steal', 2), 1000)
		// Another team steals: «Destapar» lands where «¡Robo!» was
		guard.shown(button('uncover', 2), 5000)
		expect(guard.blocks('uncover', 2, 5000)).toBe(true)
		expect(guard.blocks('uncover', 2, 5000 + GUARD_MS - 1)).toBe(true)
		expect(guard.blocks('uncover', 2, 5000 + GUARD_MS)).toBe(false)
	})

	it('never holds back the buttons it does not guard', () => {
		const guard = new TapGuard()
		guard.shown(`${button('steal', 2)}${button('know', 2)}${button('rebound', 2)}`, 0)
		for (const act of ['steal', 'know', 'rebound', 'slot', 'next']) expect(guard.blocks(act, 2, 0)).toBe(false)
	})

	it('does not start again while the button stays on screen, however often it is repainted', () => {
		const guard = new TapGuard()
		guard.shown(button('uncover', 1), 0)
		guard.shown(button('uncover', 1), 800) // a heartbeat repaints the same controls
		guard.shown(button('uncover', 1), GUARD_MS)
		expect(guard.blocks('uncover', 1, GUARD_MS)).toBe(false)
	})

	it('guards it again when it comes back after being gone', () => {
		const guard = new TapGuard()
		guard.shown(button('uncover', 1), 0)
		guard.shown(button('steal', 1), 10000)
		guard.shown(button('uncover', 1), 20000)
		expect(guard.blocks('uncover', 1, 20000)).toBe(true)
	})

	it('guards the verdict buttons too, when they take the place of «Destapar»', () => {
		const guard = new TapGuard()
		guard.shown(button('uncover', 1), 0)
		guard.shown(`${button('judge', 1, 'data-v="right"')}${button('judge', 1, 'data-v="wrong"')}`, 9000)
		expect(guard.blocks('judge', 1, 9100)).toBe(true)
		expect(guard.blocks('judge', 1, 9000 + GUARD_MS)).toBe(false)
	})

	it('keeps each team\'s button apart on a screen that plays for several', () => {
		const guard = new TapGuard()
		guard.shown(button('uncover', 1), 0)
		guard.shown(`${button('uncover', 1)}${button('uncover', 2)}`, 5000)
		expect(guard.blocks('uncover', 1, 5000)).toBe(false)
		expect(guard.blocks('uncover', 2, 5000)).toBe(true)
	})

	it('says how much of the wait is left, for the button to show it', () => {
		const guard = new TapGuard()
		guard.shown(button('uncover', 1), 1000)
		expect(guard.left('uncover', 1, 1000)).toBe(GUARD_MS)
		expect(guard.left('uncover', 1, 1400)).toBe(GUARD_MS - 400)
		expect(guard.left('uncover', 1, 1000 + GUARD_MS + 5)).toBe(0)
		expect(guard.left('steal', 1, 1000)).toBe(0)
	})
})
