// Who may use the admin page (`/admin`): whoever knows both the host code and the admin key. Pure, so
// every rule here has a test.
//
// The login returns a short-lived admin token: `payload.signature`, an HMAC-SHA256 like a room token's,
// but keyed with a key derived from the admin key (never the raw key, which is also the password) and
// over `admin:<payload>`. So a room token (signed with the room key, over
// the bare payload) is never an admin token, and an admin token is never a room token: it carries no room,
// so the room checks, and the MQTT authorizer with them, refuse it. Rotating the admin key ends every session.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { sameSecret } from './access.js'

/** Long enough for an editing session, short enough that a token left in a tab soon stops working */
export const ADMIN_TOKEN_TTL_SECONDS = 60 * 60

/** A shorter admin key is too easy to guess: the page stays closed */
export const MIN_ADMIN_KEY_LENGTH = 24
/** Failed logins allowed per window, all clients together (the API sees no client IP it can trust) */
export const MAX_FAILED_LOGINS = 5
export const LOGIN_WINDOW_SECONDS = 15 * 60

/** The window a login falls in, and when its counter row may be deleted (one window after it ends) */
export function loginWindow(nowSeconds = Date.now() / 1000): { id: string; expiresAt: number } {
	const index = Math.floor(nowSeconds / LOGIN_WINDOW_SECONDS)
	return { id: String(index), expiresAt: (index + 2) * LOGIN_WINDOW_SECONDS }
}

const strongEnough = (adminKey: string) => adminKey.length >= MIN_ADMIN_KEY_LENGTH
const tokenKey = (adminKey: string) => createHmac('sha256', adminKey).update('admin-token-v1').digest()

const LOGIN_REFUSED = 'Código de anfitrión o clave de administración incorrectos.'

const sign = (payload: string, adminKey: string) => createHmac('sha256', tokenKey(adminKey)).update(`admin:${payload}`).digest('base64url')

export function signAdminToken(exp: number, secret: string): string {
	const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url')
	return `${payload}.${sign(payload, secret)}`
}

export function verifyAdminToken(token: string, secret: string, nowSeconds = Date.now() / 1000): boolean {
	const [payload, signature] = token.split('.')
	if (!payload || !signature || !strongEnough(secret)) return false
	const expected = Buffer.from(sign(payload, secret))
	const given = Buffer.from(signature)
	if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false
	try {
		const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { role?: unknown; exp?: unknown }
		return claims.role === 'admin' && typeof claims.exp === 'number' && claims.exp > nowSeconds
	} catch {
		return false
	}
}

export type AdminLogin = { ok: true; token: string; exp: number } | { ok: false; status: 403; error: string }

/**
 * Both values compared in constant time, and both always compared, so neither the answer nor its timing
 * says which one was wrong. An admin key shorter than MIN_ADMIN_KEY_LENGTH matches nothing: the page stays closed.
 * Throttling is the caller's (api.ts), since it needs the store.
 */
export function adminLogin(body: { code?: unknown; key?: unknown }, secrets: { hostCode: string; adminKey: string }, nowSeconds = Date.now() / 1000): AdminLogin {
	const codeOk = sameSecret(body.code, secrets.hostCode)
	const keyOk = sameSecret(body.key, secrets.adminKey)
	if (!codeOk || !keyOk || !strongEnough(secrets.adminKey)) return { ok: false, status: 403, error: LOGIN_REFUSED }
	const exp = Math.floor(nowSeconds) + ADMIN_TOKEN_TTL_SECONDS
	return { ok: true, token: signAdminToken(exp, secrets.adminKey), exp }
}
