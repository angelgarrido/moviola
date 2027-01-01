// A guard against tapping a button that has just appeared under the finger. When a rival steals,
// «Destapar» lands exactly where «¡Robo!» was, and whoever was also going for the steal uncovered
// the title by mistake. With several phones per team it is worse: one person taps «¡Lo sé!» and a
// teammate, a moment later, lands on the verdict that replaced it. The buttons that change the turn
// or the score wait a moment before they take a tap, twice over: each phone dims them from when it
// draws them (`TapGuard`), and the screen refuses them from when the situation changed
// (`situationKey`, in `game.ts`), so the wait counts from the first tap whichever phone sends the
// next one and however late its copy of the state arrived. Pure: the callers say what and when.

import type { Snapshot } from './types'

/** Long enough for a tap already on its way, short enough not to notice when the tap is meant */
export const GUARD_MS = 1500
/**
 * The orders that change the turn or the score. Not «¡Lo sé!», «¡Robo!» or «¡Rebote!»: holding them
 * back would spoil the race they are. Nor aiming at a gap, which only points, nor «Colocar aquí»,
 * which only confirms the gap the team has just aimed at: nothing else ever takes its place.
 */
export const GUARDED_ACTS = ['uncover', 'judge', 'giveup', 'skip', 'hint', 'open']

/**
 * What the buttons on offer depend on: when it changes, other buttons take the place of the ones that
 * were there, and the guarded ones wait again. The clock's value dropping on its own is no change.
 */
export function situationKey(s: Snapshot): string {
	const g = s.guess
	return [s.phase, s.turn, s.kind, s.actor, g?.triesLeft, g?.canOpen, g?.canHint, g?.claimed, !!g?.answer, !!s.place?.result].join('|')
}

/** One key per guarded action and team in the controls, in order of appearance */
export function guardedKeys(html: string): string[] {
	const keys: string[] = []
	for (const [, act, team] of html.matchAll(/data-act="([^"]+)" data-team="([^"]+)"/g)) {
		const key = `${act}:${team}`
		if (GUARDED_ACTS.includes(act) && !keys.includes(key)) keys.push(key)
	}
	return keys
}

export class TapGuard {
	/** When each guarded button now on screen first appeared */
	private since = new Map<string, number>()

	/** Call with the controls every time they are painted */
	shown(html: string, now: number) {
		const keys = guardedKeys(html)
		for (const key of [...this.since.keys()]) if (!keys.includes(key)) this.since.delete(key)
		for (const key of keys) if (!this.since.has(key)) this.since.set(key, now)
	}

	/** Milliseconds until the button takes taps; 0 when it already does */
	left(act: string, team: number | string, now: number): number {
		const since = this.since.get(`${act}:${team}`)
		return since === undefined ? 0 : Math.max(0, since + GUARD_MS - now)
	}

	blocks(act: string, team: number | string, now: number): boolean {
		return this.left(act, team, now) > 0
	}
}
