// A guard against tapping a button that has just appeared under the finger. When a rival steals,
// «Destapar» lands exactly where «¡Robo!» was, and whoever was also going for the steal uncovered
// the title by mistake. The buttons that act on another team's answer wait a moment before they
// take a tap. Pure: the UI tells it what is on screen and when.

/** Long enough for a tap already on its way, short enough not to notice when the tap is meant */
export const GUARD_MS = 1500
/** Only these: holding back «¡Lo sé!», «¡Robo!» or «¡Rebote!» would spoil the race they are */
const GUARDED_ACTS = ['uncover', 'judge']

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
