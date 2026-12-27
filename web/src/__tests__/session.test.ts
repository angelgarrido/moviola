import { describe, expect, it } from 'vitest'
import { readSavedHost, readSavedPad } from '../session'

const NOW = 1_800_000_000_000
const token = (exp: unknown) => `${Buffer.from(JSON.stringify({ room: 'ABCDE', role: 'host', exp })).toString('base64url')}.signature`
const saved = (tokenValue: string, extra: object = {}) => JSON.stringify({ session: { room: 'ABCDE', role: 'host', token: tokenValue }, game: { version: 1 }, ...extra })

describe('saved TV session after a reload', () => {
	it('gives back the room and the game while the room token is still good', () => {
		const result = readSavedHost(saved(token(NOW / 1000 + 3600)), NOW)
		expect(result?.session.room).toBe('ABCDE')
		expect(result?.game).toEqual({ version: 1 })
	})

	it('accepts the demo token, which never expires', () => {
		expect(readSavedHost(saved('demo'), NOW)?.session.token).toBe('demo')
	})

	it.each([
		['nothing saved', null],
		['broken JSON', '{nope'],
		['a token that has expired', saved(token(NOW / 1000 - 1))],
		['a token about to expire', saved(token(NOW / 1000 + 30))],
		['a token without an expiry', saved(token('soon'))],
		['a token that is not a token', saved('garbage')],
		['a phone session, not a screen', JSON.stringify({ session: { room: 'ABCDE', role: 'pad', token: 'demo' }, game: {} })],
		['no room', JSON.stringify({ session: { role: 'host', token: 'demo' }, game: {} })],
	])('ignores %s', (_, raw) => {
		expect(readSavedHost(raw, NOW)).toBeNull()
	})

	it('keeps no invite: a reloaded TV asks the server for a fresh one', () => {
		const result = readSavedHost(JSON.stringify({ session: { room: 'ABCDE', role: 'host', token: 'demo', invite: 'OLDONE' }, game: {} }), NOW)
		expect(result?.session).toEqual({ room: 'ABCDE', role: 'host', token: 'demo' })
	})
})

describe('saved phone session after a reload', () => {
	const pad = (room: string, tokenValue: string, role = 'pad') => JSON.stringify({ room, role, token: tokenValue })

	it('gives back the token for the same room while it is still good, so no new invite is needed', () => {
		const tokenValue = token(NOW / 1000 + 3600)
		expect(readSavedPad(pad('ABCDE', tokenValue), 'ABCDE', NOW)).toEqual({ room: 'ABCDE', role: 'pad', token: tokenValue })
	})

	it('accepts the demo token, which never expires', () => {
		expect(readSavedPad(pad('ABCDE', 'demo'), 'ABCDE', NOW)?.token).toBe('demo')
	})

	it.each([
		['nothing saved', null],
		['broken JSON', '{nope'],
		['JSON that is not a session', '"ABCDE"'],
		['a session for another room', pad('BCDFG', 'demo')],
		['a token that has expired', pad('ABCDE', token(NOW / 1000 - 1))],
		['a token about to expire', pad('ABCDE', token(NOW / 1000 + 30))],
		['a token that is not a token', pad('ABCDE', 'garbage')],
		['the screen\'s session', pad('ABCDE', 'demo', 'host')],
		['no token', JSON.stringify({ room: 'ABCDE', role: 'pad' })],
	])('ignores %s', (_, raw) => {
		expect(readSavedPad(raw, 'ABCDE', NOW)).toBeNull()
	})
})
