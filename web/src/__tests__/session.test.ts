import { describe, expect, it } from 'vitest'
import { closedSnapshot, closingReply, readSavedHost, readSavedPad, startupPlan } from '../session'
import type { PadMessage, Snapshot } from '../types'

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
		["the screen's session", pad('ABCDE', 'demo', 'host')],
		['no token', JSON.stringify({ room: 'ABCDE', role: 'pad' })],
	])('ignores %s', (_, raw) => {
		expect(readSavedPad(raw, 'ABCDE', NOW)).toBeNull()
	})
})

describe('what the page does when it opens', () => {
	const saved = { session: { room: 'BCDFG', role: 'host' as const, token: 'demo' }, game: { turn: 3 } }
	it.each([
		['a room in the link joins it, whatever the TV had', 'BCDFG', saved, true, { kind: 'join', room: 'BCDFG' }],
		['a game closed for a new one opens a new room, never the finished game', undefined, saved, true, { kind: 'newRoom' }],
		['a saved game is resumed', undefined, saved, false, { kind: 'resume', saved }],
		['nothing saved shows the home screen', undefined, null, false, { kind: 'home' }],
	] as const)('%s', (_, room, savedHost, freshRoom, plan) => {
		expect(startupPlan(room, savedHost, freshRoom)).toEqual(plan)
	})
})

describe('the last snapshot of a closed room', () => {
	it('is newer than the last one and says the room is closed, without the turn in course', () => {
		const last = closedSnapshot({ v: 41, room: 'BCDFG', phase: 'guess', clue: { kind: 'synopsis' }, guess: { msg: '' } } as unknown as Snapshot)
		expect(last).toMatchObject({ v: 42, room: 'BCDFG', phase: 'end', closed: true })
		expect(last.clue).toBeUndefined()
		expect(last.guess).toBeUndefined()
	})
})

describe('what a closing screen answers a phone', () => {
	const live = { v: 7, room: 'BCDFG', phase: 'guess', clue: { kind: 'synopsis' }, guess: { msg: '' } } as unknown as Snapshot

	it('answers a hello with the closed snapshot, never the live turn, so a late phone disconnects too', () => {
		const reply = closingReply({ t: 'hello', pad: 'p1', team: 0 }, live)
		expect(reply).toMatchObject({ v: 8, phase: 'end', closed: true })
		expect(reply?.clue).toBeUndefined()
		expect(reply?.guess).toBeUndefined()
	})

	it.each([
		['a command', { t: 'cmd', pad: 'p1', team: 0, cmd: { a: 'giveup' } }],
		['adding a team', { t: 'addTeam', pad: 'p1' }],
		['a vote', { t: 'vote', pad: 'p1', q: 'q1', v: 'like' }],
	] as [string, PadMessage][])('answers nothing to %s', (_, message) => {
		expect(closingReply(message, live)).toBeNull()
	})
})
