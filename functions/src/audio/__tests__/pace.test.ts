import { describe, expect, it } from 'vitest'
import { paced } from '../pace'

/** A clock that only moves when slept on (or advanced), and records each sleep */
function fakeClock(start = 0) {
	let time = start
	const sleeps: number[] = []
	return {
		sleeps,
		now: () => time,
		sleep: async (ms: number) => {
			sleeps.push(ms)
			time += ms
		},
		advance: (ms: number) => {
			time += ms
		},
	}
}

/** A server that answers the statuses in order, and records when each request arrived */
function server(clock: { now: () => number }, statuses: number[]) {
	const at: number[] = []
	return {
		at,
		get: async (url: string) => {
			at.push(clock.now())
			return { status: statuses.shift() ?? 200, url }
		},
	}
}

const options = { gapMs: 3000, retries: 2, backoffMs: 60_000 }

describe('pacing requests to a rate-limited API', () => {
	it('lets the first request go at once and spaces the next ones by the gap', async () => {
		const clock = fakeClock(10_000)
		const api = server(clock, [])
		const get = paced(api.get, clock, options)
		await get('a')
		await get('b')
		clock.advance(1000)
		await get('c')
		expect(api.at).toEqual([10_000, 13_000, 16_000])
		expect(clock.sleeps).toEqual([3000, 2000])
	})

	it('does not wait when the gap has already passed', async () => {
		const clock = fakeClock()
		const api = server(clock, [])
		const get = paced(api.get, clock, options)
		await get('a')
		clock.advance(5000)
		await get('b')
		expect(clock.sleeps).toEqual([])
	})

	it.each([403, 429])('backs off, doubling the wait, when the API answers %i, then returns the good answer', async (status) => {
		const clock = fakeClock()
		const api = server(clock, [status, status, 200])
		const get = paced(api.get, clock, options)
		expect((await get('a')).status).toBe(200)
		expect(api.at).toEqual([0, 60_000, 180_000])
		expect(clock.sleeps).toEqual([60_000, 120_000])
	})

	it('gives up with an error once the retries are spent', async () => {
		const clock = fakeClock()
		const api = server(clock, [429, 429, 429, 200])
		const get = paced(api.get, clock, options)
		await expect(get('a')).rejects.toThrow('rate limited')
		expect(api.at).toHaveLength(3)
	})

	it('returns any other answer as it is, without retrying', async () => {
		const clock = fakeClock()
		const api = server(clock, [500])
		expect((await paced(api.get, clock, options)('a')).status).toBe(500)
		expect(api.at).toHaveLength(1)
	})
})
