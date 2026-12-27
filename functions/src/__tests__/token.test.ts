import { describe, expect, it } from 'vitest'
import { inviteFor, isRoomCode, isValidInvite, newRoomCode, signToken, verifyToken } from '../token'
import { grantsFor } from '../topics'

const SECRET = 'secreto-de-prueba'
const future = Math.floor(Date.now() / 1000) + 60

describe('token de sala', () => {
	it('acepta un token propio y rechaza uno manipulado, caducado o de otro secreto', () => {
		const token = signToken({ room: 'BCDFG', role: 'pad', exp: future }, SECRET)
		expect(verifyToken(token, SECRET)).toMatchObject({ room: 'BCDFG', role: 'pad' })
		const [, signature] = token.split('.')
		const forged = `${Buffer.from(JSON.stringify({ room: 'BCDFG', role: 'host', exp: future })).toString('base64url')}.${signature}`
		expect(verifyToken(forged, SECRET)).toBeNull()
		expect(verifyToken(token, 'otro-secreto')).toBeNull()
		expect(verifyToken(signToken({ room: 'BCDFG', role: 'pad', exp: 1 }, SECRET), SECRET)).toBeNull()
		expect(verifyToken('basura', SECRET)).toBeNull()
	})

	it('genera códigos de sala válidos', () => {
		const code = newRoomCode((max) => Math.floor(Math.random() * max))
		expect(isRoomCode(code)).toBe(true)
		expect(isRoomCode('abcde')).toBe(false)
		expect(isRoomCode('BCD/+')).toBe(false)
	})
})

describe('room invite', () => {
	// The start of a 150-second bucket, so the offsets below land where the names say
	const START = 150 * 12_000_000

	it('is six characters of the room alphabet, the same for the same room and moment', () => {
		const invite = inviteFor('BCDFG', SECRET, START)
		expect(invite).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ2-9]{6}$/)
		expect(inviteFor('BCDFG', SECRET, START + 149)).toBe(invite)
	})

	it.each([
		['when it was issued', 0],
		['at the end of its own bucket', 149],
		['during the next bucket', 150],
		['at the last second of the next bucket', 299],
	])('opens its room %s', (_, offset) => {
		expect(isValidInvite('BCDFG', inviteFor('BCDFG', SECRET, START), SECRET, START + offset)).toBe(true)
	})

	it.each([
		['once two buckets have started', inviteFor('BCDFG', SECRET, START), START + 300],
		['before it was issued', inviteFor('BCDFG', SECRET, START + 150), START + 149],
		['for another room', inviteFor('BCDFH', SECRET, START), START],
		['from another secret', inviteFor('BCDFG', 'otro-secreto', START), START],
		['in lower case', inviteFor('BCDFG', SECRET, START).toLowerCase(), START],
		['too short', inviteFor('BCDFG', SECRET, START).slice(0, 5), START],
		['empty', '', START],
		['not text', 123456, START],
		['missing', undefined, START],
	])('refuses an invite %s', (_, invite, now) => {
		expect(isValidInvite('BCDFG', invite, SECRET, now)).toBe(false)
	})

	it('changes from one bucket to the next, so an old code is no use later', () => {
		const invites = new Set(Array.from({ length: 50 }, (_, i) => inviteFor('BCDFG', SECRET, START + i * 150)))
		expect(invites.size).toBeGreaterThan(45) // not one fixed code per room (a rare collision is allowed)
	})
})

describe('permisos por papel', () => {
	it('solo la pantalla publica el estado y solo los mandos envían órdenes', () => {
		const prefix = 'moviola/dev'
		expect(grantsFor('host', prefix, 'BCDFG')).toEqual({ subscribe: ['moviola/dev/BCDFG/cmd'], publish: ['moviola/dev/BCDFG/state'] })
		expect(grantsFor('pad', prefix, 'BCDFG')).toEqual({ subscribe: ['moviola/dev/BCDFG/state'], publish: ['moviola/dev/BCDFG/cmd'] })
		expect(grantsFor('viewer', prefix, 'BCDFG')).toEqual({ subscribe: ['moviola/dev/BCDFG/state'], publish: [] })
	})
})
