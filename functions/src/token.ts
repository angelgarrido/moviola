// Token de sala: `payload.firma` con HMAC-SHA256. Sin base de datos: el backend solo
// firma, y quien tiene un token válido de una sala puede entrar en ella con ese papel.
import { createHmac, timingSafeEqual } from 'node:crypto'

export type Role = 'host' | 'pad' | 'viewer'
export interface Claims {
	room: string
	role: Role
	/** Caducidad en segundos desde epoch */
	exp: number
}

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest('base64url')

export function signToken(claims: Claims, secret: string): string {
	const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
	return `${payload}.${sign(payload, secret)}`
}

export function verifyToken(token: string, secret: string, nowSeconds = Date.now() / 1000): Claims | null {
	const [payload, signature] = token.split('.')
	if (!payload || !signature) return null
	const expected = Buffer.from(sign(payload, secret))
	const given = Buffer.from(signature)
	if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
	try {
		const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Claims
		return claims.exp > nowSeconds && isRoomCode(claims.room) ? claims : null
	} catch {
		return null
	}
}

// Sin vocales ni caracteres dudosos (0/O, 1/I): fácil de dictar y sin palabras accidentales
const ROOM_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789'
export const ROOM_CODE_LENGTH = 5

export function newRoomCode(random: (max: number) => number): string {
	return Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_ALPHABET[random(ROOM_ALPHABET.length)]).join('')
}

export function isRoomCode(code: unknown): code is string {
	return typeof code === 'string' && code.length === ROOM_CODE_LENGTH && [...code].every((c) => ROOM_ALPHABET.includes(c))
}

// Invite: what the TV's QR (and its typed code) carries, so only someone in front of the TV can join.
// Rooms live in no database, so the invite is derived, not stored: an HMAC of the room and a time
// bucket. `/join` takes the current bucket and the previous one, so a code lasts between one and two
// buckets (2.5 to 5 minutes), and the TV asks for a fresh one before that.
// Kept in step by hand with `web/src/invite.ts` (length, alphabet, and a refresh shorter than a bucket).
export const INVITE_LENGTH = 6
export const INVITE_BUCKET_SECONDS = 150

/** The invite to `room` for the bucket that holds `nowSeconds` */
export function inviteFor(room: string, secret: string, nowSeconds = Date.now() / 1000): string {
	return inviteForBucket(room, secret, Math.floor(nowSeconds / INVITE_BUCKET_SECONDS))
}

function inviteForBucket(room: string, secret: string, bucket: number): string {
	// The `invite:` prefix keeps this HMAC apart from the token signatures made with the same secret
	const digest = createHmac('sha256', secret).update(`invite:${room}:${bucket}`).digest()
	// A byte modulo 28 is slightly uneven; with 28^6 codes that live five minutes it doesn't matter
	return Array.from(digest.subarray(0, INVITE_LENGTH), (byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]).join('')
}

/** True when `invite` opens `room` now: this bucket's or the previous one's. Compared in constant time. */
export function isValidInvite(room: string, invite: unknown, secret: string, nowSeconds = Date.now() / 1000): boolean {
	if (typeof invite !== 'string' || invite.length !== INVITE_LENGTH) return false
	const given = Buffer.from(invite)
	const bucket = Math.floor(nowSeconds / INVITE_BUCKET_SECONDS)
	// Both comparisons always run, so a code from the previous bucket takes as long to check as a current one
	const matches = [bucket, bucket - 1].map((b) => {
		const expected = Buffer.from(inviteForBucket(room, secret, b))
		// Byte lengths can differ from string lengths for non-ASCII input, and timingSafeEqual throws on that
		return expected.length === given.length && timingSafeEqual(expected, given)
	})
	return matches.includes(true)
}
