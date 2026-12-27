import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Made-up values: the real ones only exist in a deployed stage
vi.mock('sst', () => ({
	Resource: { SecretTmdbToken: { value: 'tmdb-de-prueba' }, SecretRoomTokenKey: { value: 'firma-de-prueba' }, SecretHostCode: { value: 'la casa de la moviola' } },
}))

import { handler } from '../api'
import { signToken, verifyToken } from '../token'

function request(method: string, path: string, options: { body?: unknown; token?: string; query?: string } = {}) {
	return {
		rawPath: path,
		rawQueryString: options.query ?? '',
		headers: options.token ? { authorization: `Bearer ${options.token}` } : {},
		body: options.body === undefined ? undefined : typeof options.body === 'string' ? options.body : JSON.stringify(options.body),
		requestContext: { http: { method } },
	} as unknown as APIGatewayProxyEventV2
}

async function call(...args: Parameters<typeof request>) {
	const response = (await handler(request(...args))) as APIGatewayProxyStructuredResultV2
	return { status: response.statusCode, data: JSON.parse(response.body ?? '{}') }
}

const fetchMock = vi.fn(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }))
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
	vi.unstubAllGlobals()
	fetchMock.mockClear()
})

const hostToken = async () => (await call('POST', '/rooms', { body: { code: 'la casa de la moviola' } })).data.token as string
const padToken = async () => (await call('POST', '/rooms/BCDFG/join', { body: { role: 'pad' } })).data.token as string
const viewerToken = async () => (await call('POST', '/rooms/BCDFG/join', { body: { role: 'viewer' } })).data.token as string

describe('creating a room', () => {
	it('gives a host token to whoever knows the host code', async () => {
		const { status, data } = await call('POST', '/rooms', { body: { code: 'la casa de la moviola' } })
		expect(status).toBe(200)
		expect(data.role).toBe('host')
		expect(verifyToken(data.token, 'firma-de-prueba')).toMatchObject({ room: data.room, role: 'host' })
	})

	it.each([
		['a wrong code', { code: 'la casa de la moviolA' }],
		['no code', {}],
		['an empty code', { code: '' }],
		['a code that is not text', { code: ['la casa de la moviola'] }],
		['a body that is not JSON', 'la casa de la moviola'],
		['no body', undefined],
	])('refuses %s, and gives no token', async (_, body) => {
		const { status, data } = await call('POST', '/rooms', { body })
		expect(status).toBe(403)
		expect(data).toEqual({ error: 'Código de anfitrión incorrecto.' })
	})

	it('never says the code back', async () => {
		const response = (await handler(request('POST', '/rooms', { body: { code: 'casi' } }))) as APIGatewayProxyStructuredResultV2
		expect(response.body).not.toContain('la casa de la moviola')
	})
})

describe('joining a room', () => {
	it('still needs no code, and never gives a host token', async () => {
		const pad = await call('POST', '/rooms/BCDFG/join', { body: { role: 'pad' } })
		expect([pad.status, pad.data.role]).toEqual([200, 'pad'])
		const asHost = await call('POST', '/rooms/BCDFG/join', { body: { role: 'host', code: 'la casa de la moviola' } })
		expect(asHost.status).toBe(400)
	})
})

describe('the TMDB proxy', () => {
	it('sends the screen\'s request on with the server\'s credentials, never the client\'s', async () => {
		const { status } = await call('GET', '/tmdb/discover/movie', { token: await hostToken(), query: 'language=es-ES&page=1' })
		expect(status).toBe(200)
		expect(fetchMock).toHaveBeenCalledTimes(1)
		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string> }]
		expect(url).toBe('https://api.themoviedb.org/3/discover/movie?language=es-ES&page=1')
		expect(init.headers.authorization).toBe('Bearer tmdb-de-prueba')
	})

	it('lets a controller search titles and nothing else', async () => {
		const token = await padToken()
		expect((await call('GET', '/tmdb/search/movie', { token, query: 'query=matrix&language=es-ES' })).status).toBe(200)
		expect((await call('GET', '/tmdb/discover/movie', { token, query: 'language=es-ES' })).status).toBe(403)
		expect((await call('GET', '/tmdb/movie/603', { token, query: 'language=es-ES' })).status).toBe(403)
		expect(fetchMock).toHaveBeenCalledTimes(1)
	})

	it('gives a viewer nothing', async () => {
		expect((await call('GET', '/tmdb/search/movie', { token: await viewerToken(), query: 'query=matrix' })).status).toBe(403)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it.each([
		['no token', undefined],
		['a token signed by someone else', signToken({ room: 'BCDFG', role: 'host', exp: 9999999999 }, 'otra-firma')],
	])('refuses %s before looking at anything else', async (_, token) => {
		expect((await call('GET', '/tmdb/discover/movie', { token, query: 'language=es-ES' })).status).toBe(401)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('refuses a parameter the game never sends, without calling TMDB', async () => {
		const { status, data } = await call('GET', '/tmdb/discover/movie', { token: await hostToken(), query: 'language=es-ES&with_cast=500' })
		expect(status).toBe(400)
		expect(data.error).toBe('Parámetro no permitido: with_cast')
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('has no route outside the four the game uses', async () => {
		expect((await call('GET', '/tmdb/person/popular', { token: await hostToken() })).status).toBe(404)
		expect(fetchMock).not.toHaveBeenCalled()
	})
})
