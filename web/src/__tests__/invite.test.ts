import { describe, expect, it } from 'vitest'
import { demoInvite, formatJoinCode, INVITE_REFRESH_MS, INVITE_RETRY_MS, INVITE_SHORTEST_LIFE_MS, parseJoinCode } from '../invite'

describe('the join code typed on a phone', () => {
	it('is shown on the TV as the room, a dash and the invite', () => {
		expect(formatJoinCode('BCDFG', 'K7MPQX')).toBe('BCDFG-K7MPQX')
	})

	it.each([
		['as the TV shows it', 'BCDFG-K7MPQX'],
		['in lower case', 'bcdfg-k7mpqx'],
		['without the dash', 'BCDFGK7MPQX'],
		['with spaces instead of the dash', 'BCDFG K7MPQX'],
		['with spaces all over and around', '  bc dfg - k7m pqx '],
		['with a long dash, as some keyboards put it', 'BCDFG–K7MPQX'],
	])('is understood %s', (_, typed) => {
		expect(parseJoinCode(typed)).toEqual({ room: 'BCDFG', invite: 'K7MPQX' })
	})

	it.each([
		['empty', ''],
		['only the room, as before', 'BCDFG'],
		['one character short', 'BCDFG-K7MPQ'],
		['one character too many', 'BCDFG-K7MPQXZ'],
		['with a vowel, which no code has', 'BCDFG-K7MPQA'],
		['with a zero, which no code has', 'BCDF0-K7MPQX'],
		['with other symbols', 'BCDFG/K7MPQX'],
	])('is refused when it is %s', (_, typed) => {
		expect(parseJoinCode(typed)).toBeNull()
	})
})

describe('the invite in demo mode', () => {
	it('is six characters of the room alphabet, so the typed code reads as a real one', () => {
		let i = 0
		const invite = demoInvite(() => i++ % 28)
		expect(invite).toBe('BCDFGH')
		expect(
			parseJoinCode(
				formatJoinCode(
					'BCDFG',
					demoInvite((max) => max - 1),
				),
			),
		).toEqual({ room: 'BCDFG', invite: '999999' })
	})
})

describe('refreshing the invite on the TV', () => {
	it('gets a new one well before the one on screen can expire, even if a refresh fails once', () => {
		expect(INVITE_REFRESH_MS).toBe(120_000)
		expect(INVITE_REFRESH_MS + INVITE_RETRY_MS).toBeLessThan(INVITE_SHORTEST_LIFE_MS)
	})
})
