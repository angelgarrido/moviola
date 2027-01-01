import { describe, expect, it } from 'vitest'
import { defaultOptions } from '../game'
import { PENDING_MS, PendingOptions } from '../pendingOptions'

describe('PendingOptions', () => {
	it('with nothing sent, shows what the screen says', () => {
		const shown = defaultOptions()
		expect(new PendingOptions().current(shown, 0)).toBe(shown)
	})

	it('shows a change at once, before the screen confirms it', () => {
		const pending = new PendingOptions()
		const shown = defaultOptions()
		pending.change(shown, { rounds: 12 }, 0)
		expect(pending.current(shown, 100).rounds).toBe(12)
	})

	it('builds a second quick change on the first, so the first is not lost', () => {
		const pending = new PendingOptions()
		const shown = { ...defaultOptions(), cats: [0] }
		const first = pending.change(shown, { cats: [...pending.current(shown, 0).cats, 4] }, 0)
		const second = pending.change(shown, { cats: [...pending.current(shown, 150).cats, 5] }, 150)
		expect([first.cats, second.cats]).toEqual([
			[0, 4],
			[0, 4, 5],
		])
	})

	it('keeps its own copy while the screen has only confirmed the first of two changes', () => {
		const pending = new PendingOptions()
		const shown = defaultOptions()
		pending.change(shown, { rounds: 12 }, 0)
		pending.change(shown, { aloud: false }, 100)
		const afterFirst = { ...shown, rounds: 12 }
		expect([pending.current(afterFirst, 400).rounds, pending.current(afterFirst, 400).aloud]).toEqual([12, false])
	})

	it('hands back to the screen once the screen shows the same settings, whatever the key order', () => {
		const pending = new PendingOptions()
		const shown = defaultOptions()
		pending.change(shown, { weights: { ...shown.weights, poster: 9 } }, 0)
		const confirmed = { ...shown, weights: Object.fromEntries(Object.entries({ ...shown.weights, poster: 9 }).reverse()) } as typeof shown
		expect(pending.current(confirmed, 300)).toBe(confirmed)
		// Someone else changes a setting later: this phone shows it, it no longer holds its old copy
		const later = { ...confirmed, rounds: 5 }
		expect(pending.current(later, 400)).toBe(later)
	})

	it('gives up on a change the screen never confirms, and shows the screen again', () => {
		const pending = new PendingOptions()
		const shown = defaultOptions()
		pending.change(shown, { rounds: 7 }, 0) // a value the screen refuses
		expect(pending.current(shown, PENDING_MS - 1).rounds).toBe(7)
		expect(pending.current(shown, PENDING_MS)).toBe(shown)
	})
})
