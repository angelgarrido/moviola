// Pacing for an API with a rate limit, such as the iTunes Search API (about 20 calls a minute). Pure
// apart from the clock it is given, so the tests run it on a fake one.

export interface Clock {
	/** Milliseconds, as `Date.now()` */
	now(): number
	sleep(ms: number): Promise<void>
}

export interface PaceOptions {
	/** The least time between two requests */
	gapMs: number
	/** How many times a rate-limited request is tried again before giving up */
	retries: number
	/** The first wait after a rate-limited answer; each retry waits twice the one before */
	backoffMs: number
}

/** 20 a minute is one every 3 s; a little more leaves room for the game's own lookups on the same IP */
export const ITUNES_PACE: PaceOptions = { gapMs: 3500, retries: 3, backoffMs: 30_000 }

// iTunes answers 403 when a caller goes over its limit, other APIs 429
const RATE_LIMITED = [403, 429]

/**
 * `get`, spaced by `gapMs` and retried with a doubling wait when the answer says rate limited. Any other
 * answer comes back as it is; still rate limited after the retries is an error.
 */
export function paced<R extends { status: number }>(get: (url: string) => Promise<R>, clock: Clock, options: PaceOptions = ITUNES_PACE): (url: string) => Promise<R> {
	let last: number | null = null
	const spaced = async (url: string) => {
		if (last !== null) {
			const wait = last + options.gapMs - clock.now()
			if (wait > 0) await clock.sleep(wait)
		}
		last = clock.now()
		return get(url)
	}
	return async (url) => {
		for (let attempt = 0; ; attempt++) {
			const response = await spaced(url)
			if (!RATE_LIMITED.includes(response.status)) return response
			if (attempt >= options.retries) throw new Error(`rate limited (${response.status})`)
			await clock.sleep(options.backoffMs * 2 ** attempt)
		}
	}
}
