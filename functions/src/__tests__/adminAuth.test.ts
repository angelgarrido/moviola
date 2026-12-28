import { describe, expect, it } from 'vitest'
import { ADMIN_TOKEN_TTL_SECONDS, adminLogin, signAdminToken, verifyAdminToken } from '../adminAuth'
import { signToken, verifyToken } from '../token'

const secrets = { hostCode: 'la casa de la moviola', adminKey: 'llave-de-admin-de-prueba' }
const NOW = 1_800_000_000

describe('admin login', () => {
	it('issues a token that verifies until it expires when both the host code and the admin key are right', () => {
		const login = adminLogin({ code: secrets.hostCode, key: secrets.adminKey }, secrets, NOW)
		expect(login).toMatchObject({ ok: true, exp: NOW + ADMIN_TOKEN_TTL_SECONDS })
		if (!login.ok) throw new Error('expected a token')
		expect(verifyAdminToken(login.token, secrets.adminKey, NOW + ADMIN_TOKEN_TTL_SECONDS - 1)).toBe(true)
	})

	it.each([
		['a wrong host code', { code: 'otra cosa', key: secrets.adminKey }],
		['a wrong admin key', { code: secrets.hostCode, key: 'otra-llave' }],
		['no host code', { key: secrets.adminKey }],
		['no admin key', { code: secrets.hostCode }],
		['neither', {}],
		['values that are not text', { code: 1, key: ['x'] }],
	])('refuses %s with the same 403, without saying which one failed', (_, body) => {
		expect(adminLogin(body, secrets, NOW)).toEqual({ ok: false, status: 403, error: 'Código de anfitrión o clave de administración incorrectos.' })
	})

	it('refuses everything while the admin key is not set on the stage', () => {
		expect(adminLogin({ code: secrets.hostCode, key: '' }, { ...secrets, adminKey: '' }, NOW).ok).toBe(false)
	})
})

describe('admin token', () => {
	const token = signAdminToken(NOW + 60, secrets.adminKey)

	it('is refused once expired', () => {
		expect(verifyAdminToken(token, secrets.adminKey, NOW + 60)).toBe(false)
		expect(verifyAdminToken(token, secrets.adminKey, NOW + 3600)).toBe(false)
	})

	it.each([
		['signed with another key', signAdminToken(NOW + 60, 'otra-llave')],
		['tampered', `${Buffer.from(JSON.stringify({ role: 'admin', exp: NOW + 99999 })).toString('base64url')}.${token.split('.')[1]}`],
		['empty', ''],
		['not a token', 'basura'],
		['missing its signature', `${token.split('.')[0]}.`],
	])('is refused when %s', (_, given) => {
		expect(verifyAdminToken(given, secrets.adminKey, NOW)).toBe(false)
	})

	it('is no room token: the room checks (and so the MQTT authorizer) refuse it, even signed with the room key', () => {
		expect(verifyToken(signAdminToken(NOW + 60, 'firma'), 'firma', NOW)).toBeNull()
	})

	it('a room token, even a host one signed with the same key, is no admin token', () => {
		const host = signToken({ room: 'BCDFG', role: 'host', exp: NOW + 60 }, secrets.adminKey)
		expect(verifyAdminToken(host, secrets.adminKey, NOW)).toBe(false)
	})
})
