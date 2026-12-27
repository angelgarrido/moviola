// The invite that lets a phone into a room: the QR carries it, and the TV shows it next to the room
// code for typing («BCDFG-K7MPQX»). The server derives it from the room and the time and only takes
// it for a few minutes, so the TV asks for a fresh one now and then. Pure, so it has tests.
//
// `web` and `functions` share no code: the alphabet, the lengths and the invite's lifetime are kept
// in step by hand with `functions/src/token.ts` (`ROOM_ALPHABET`, `INVITE_LENGTH`, `INVITE_BUCKET_SECONDS`).

/** No vowels and no look-alikes (0/O, 1/I): easy to read out, and no accidental words */
export const ROOM_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789'
export const ROOM_CODE_LENGTH = 5
export const INVITE_LENGTH = 6

/**
 * The server takes an invite during its own 150-second bucket and the next one, so one fetched at
 * any moment is good for at least 150 s. The TV refreshes well inside that, and a failed refresh is
 * retried soon enough that the code on screen never expires while someone is typing it.
 */
export const INVITE_SHORTEST_LIFE_MS = 150_000
export const INVITE_REFRESH_MS = 120_000
export const INVITE_RETRY_MS = 10_000

export interface JoinCode {
	room: string
	invite: string
}

/** What the TV shows to type: the room, a dash and the invite */
export const formatJoinCode = (room: string, invite: string) => `${room}-${invite}`

/**
 * The room and invite in what someone typed, or null when it can't be one. Case, spaces and dashes
 * (including the long dashes some keyboards put in) don't matter.
 */
export function parseJoinCode(typed: string): JoinCode | null {
	const code = typed.toUpperCase().replace(/[\s\-‐-―]/g, '')
	if (code.length !== ROOM_CODE_LENGTH + INVITE_LENGTH || ![...code].every((c) => ROOM_ALPHABET.includes(c))) return null
	return { room: code.slice(0, ROOM_CODE_LENGTH), invite: code.slice(ROOM_CODE_LENGTH) }
}

/** Demo mode has no server to derive one, and accepts any invite: this one only has to look real */
export const demoInvite = (random: (max: number) => number) => Array.from({ length: INVITE_LENGTH }, () => ROOM_ALPHABET[random(ROOM_ALPHABET.length)]).join('')
