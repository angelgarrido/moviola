// A controller's settings run ahead of the screen. A phone asks the screen for each change and only
// sees it once the screen's next snapshot comes back, a few hundred milliseconds later over the
// network. Built on the last snapshot, a second quick tap undid the first (two categories tapped in a
// row left only the second), and until the reply nothing on the phone moved, so people tapped again.
// The phone keeps the settings it has asked for, shows them at once and builds the next change on
// them, until the screen shows the same settings or stops answering. Pure: the UI says when.

import type { Options } from './types'

/** Past this, a change the screen has not confirmed (it refused it, or it was lost) is dropped */
export const PENDING_MS = 3000

export class PendingOptions {
	private asked: Options | null = null
	private at = 0

	/** The settings to draw and to build the next change on: the ones asked for, or the screen's */
	current(shown: Options, now: number): Options {
		if (this.asked && (sameOptions(shown, this.asked) || now - this.at >= PENDING_MS)) this.asked = null
		return this.asked ?? shown
	}

	/** A change sent to the screen; returns the settings as they will be once it is applied */
	change(shown: Options, change: Partial<Options>, now: number): Options {
		this.asked = { ...this.current(shown, now), ...change }
		this.at = now
		return this.asked
	}
}

/** The same settings, whatever order the keys came in: the screen rebuilds some of them */
function sameOptions(a: Options, b: Options): boolean {
	return stable(a) === stable(b)
}

function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
	if (value && typeof value === 'object') {
		const entries = Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1))
		return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(',')}}`
	}
	return JSON.stringify(value)
}
