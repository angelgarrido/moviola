// What the screen keeps in its tab so a reload goes back into the same room: the room session
// and the saved game. A phone keeps its room session too, because the invite it joined with
// lasts minutes and a reload must not need a new one. Pure: the caller reads and writes the storage.
import type { Session } from './api'
import type { PadMessage, Snapshot } from './types'

/** Too close to expiring to be worth going back in: the room would close mid-turn */
const MARGIN_MS = 60_000

export interface SavedHost {
	session: Session
	game: unknown
}

/** The saved screen session, or null when there is none, it is unreadable, or its room token has run out */
export function readSavedHost(raw: string | null, now = Date.now()): SavedHost | null {
	if (!raw) return null
	let parsed: Partial<SavedHost> | null
	try {
		parsed = JSON.parse(raw)
	} catch {
		return null
	}
	const session = parsed?.session
	if (!session || session.role !== 'host' || typeof session.room !== 'string' || typeof session.token !== 'string') return null
	if (!stillGood(session.token, now)) return null
	// Rebuilt rather than passed on, so nothing else saved (such as an old invite) comes back with it
	return { session: { room: session.room, role: session.role, token: session.token }, game: parsed?.game }
}

/** The phone's saved session for `room`, or null when there is none, it is for another room, or its token has run out */
export function readSavedPad(raw: string | null, room: string, now = Date.now()): Session | null {
	if (!raw) return null
	let session: Partial<Session> | null
	try {
		session = JSON.parse(raw)
	} catch {
		return null
	}
	if (!session || session.role !== 'pad' || session.room !== room || typeof session.token !== 'string') return null
	if (!stillGood(session.token, now)) return null
	return { room, role: 'pad', token: session.token }
}

const stillGood = (token: string, now: number) => token === 'demo' || expiresAt(token) > now + MARGIN_MS

/** When a room token expires, in ms; 0 when it can't be read. Only reads it: the server checks the signature. */
function expiresAt(token: string): number {
	try {
		const payload = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
		const exp = JSON.parse(atob(payload)).exp
		return typeof exp === 'number' ? exp * 1000 : 0
	} catch {
		return 0
	}
}

export type StartupPlan = { kind: 'join'; room: string } | { kind: 'newRoom' } | { kind: 'resume'; saved: SavedHost } | { kind: 'home' }

/**
 * What the page opens as. A room in the link is a phone joining. `freshRoom`: the TV has just closed
 * its room with «Terminar partida» and asked for a new one, so the finished game must not come back.
 */
export function startupPlan(room: string | undefined, saved: SavedHost | null, freshRoom: boolean): StartupPlan {
	if (room) return { kind: 'join', room }
	if (freshRoom) return { kind: 'newRoom' }
	if (saved) return { kind: 'resume', saved }
	return { kind: 'home' }
}

/**
 * The last snapshot a closing screen publishes: newer than any before, so every phone takes it, and
 * with nothing of the turn in course, only the room and the teams.
 */
export function closedSnapshot(last: Snapshot): Snapshot {
	return { v: last.v + 1, room: last.room, phase: 'end', opts: last.opts, teams: last.teams, turn: last.turn, owner: last.owner, actor: last.actor, kind: last.kind, closed: true }
}

/**
 * What a closing screen (the short flush before it stops) answers a phone: a hello gets the closed
 * snapshot, so a phone joining or reconnecting then disconnects like the rest; anything else, nothing,
 * since the game no longer takes commands.
 */
export function closingReply(message: PadMessage, last: Snapshot): Snapshot | null {
	return message.t === 'hello' ? closedSnapshot(last) : null
}
