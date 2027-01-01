import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Made-up values: the real ones only exist in a deployed stage
vi.mock('sst', () => ({
	Resource: {
		SecretTmdbToken: { value: 'tmdb-de-prueba' },
		SecretRoomTokenKey: { value: 'firma-de-prueba' },
		SecretHostCode: { value: 'la casa de la moviola' },
		SecretAdminKey: { value: 'llave-de-admin-de-prueba-larga' },
		Data: { name: 'tabla-de-prueba' },
		PosterMail: { sender: 'example.com' },
	},
}))
// The bank in memory: what the soundtrack route keeps stays between the tests of one file
vi.mock('../quiz/dynamoStore', async () => {
	const { memoryAdminStore, memoryStore } = await import('../quiz/__tests__/fakes')
	const store = memoryStore()
	return { dynamoStore: () => store, adminStore: () => memoryAdminStore(store) }
})

const souvenirMock = vi.hoisted(() => ({ messages: [] as { id: string; text: string; createdAt: string }[], send: vi.fn(async (_email: unknown) => {}) }))
vi.mock('../souvenirStore', () => ({
	souvenirStore: () => ({
		addMessage: async (message: (typeof souvenirMock.messages)[number]) => void souvenirMock.messages.push(message),
		messages: async () => souvenirMock.messages,
		take: async () => true,
		addMerchAddress: async () => {},
	}),
	posterSender: () => souvenirMock.send,
}))

// The bank is tested on its own (quiz/__tests__); here only who may reach it and what it is given
const bankMock = vi.hoisted(() => ({
	questionsForFilms: vi.fn(async () => ({ questions: [{ id: 'q1' }], emojis: [] as unknown[], queued: 1 })),
	votes: vi.fn(async () => {}),
	contentFilms: vi.fn(async () => ({ emoji: [578], quiz: [680], curiosities: [603] })),
}))
vi.mock('../quiz/bankRoute', () => ({ bankQuestions: bankMock.questionsForFilms, bankVotes: bankMock.votes, contentFilms: bankMock.contentFilms }))

import { handler } from '../api'
import { inviteFor, signToken, verifyToken } from '../token'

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
// A fixed clock, so which invites are still good never depends on when the tests run
const NOW_MS = 1_800_000_000_000
beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock)
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.setSystemTime(NOW_MS)
})
afterEach(() => {
	vi.unstubAllGlobals()
	vi.useRealTimers()
	fetchMock.mockClear()
})

const invite = (room = 'BCDFG', secondsAgo = 0) => inviteFor(room, 'firma-de-prueba', NOW_MS / 1000 - secondsAgo)

const hostToken = async () => (await call('POST', '/rooms', { body: { code: 'la casa de la moviola' } })).data.token as string
const padToken = async () => (await call('POST', '/rooms/BCDFG/join', { body: { role: 'pad', invite: invite() } })).data.token as string
const viewerToken = async () => (await call('POST', '/rooms/BCDFG/join', { body: { role: 'viewer', invite: invite() } })).data.token as string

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
	it.each(['pad', 'viewer'])("gives a %s token to whoever brings the room's current invite", async (role) => {
		const { status, data } = await call('POST', '/rooms/BCDFG/join', { body: { role, invite: invite() } })
		expect(status).toBe(200)
		expect(verifyToken(data.token, 'firma-de-prueba')).toMatchObject({ room: 'BCDFG', role })
	})

	it('still takes an invite from the previous bucket, so a code just shown keeps working', async () => {
		expect((await call('POST', '/rooms/BCDFG/join', { body: { invite: invite('BCDFG', 150) } })).status).toBe(200)
	})

	it.each([
		['no invite', { role: 'pad' }],
		['an empty invite', { role: 'pad', invite: '' }],
		['a wrong invite', { role: 'pad', invite: 'BCDFGH' }],
		['an invite for another room', { role: 'pad', invite: invite('BCDFH') }],
		['an invite that has expired', { role: 'pad', invite: invite('BCDFG', 300) }],
		['an invite that is not text', { role: 'pad', invite: [invite()] }],
		['a viewer without an invite', { role: 'viewer' }],
		['a body that is not JSON', 'BCDFG'],
	])('refuses %s, and gives no token', async (_, body) => {
		const { status, data } = await call('POST', '/rooms/BCDFG/join', { body })
		expect(status).toBe(403)
		expect(data).toEqual({ error: 'El código ha caducado. Escanea el QR de la tele otra vez.' })
	})

	it('never gives a host token, not even with the host code and a good invite', async () => {
		const asHost = await call('POST', '/rooms/BCDFG/join', { body: { role: 'host', code: 'la casa de la moviola', invite: invite() } })
		expect(asHost.status).toBe(400)
		expect(asHost.data.token).toBeUndefined()
	})

	it('accepts the room code in lower case, as a phone may send it', async () => {
		const { status, data } = await call('POST', '/rooms/bcdfg/join', { body: { invite: invite() } })
		expect([status, data.room]).toEqual([200, 'BCDFG'])
	})
})

describe('a fresh invite for the TV', () => {
	it("goes to the room's own screen, and works for joining", async () => {
		const created = await call('POST', '/rooms', { body: { code: 'la casa de la moviola' } })
		const { status, data } = await call('POST', `/rooms/${created.data.room}/invite`, { token: created.data.token })
		expect(status).toBe(200)
		expect(data).toEqual({ invite: invite(created.data.room) })
		expect((await call('POST', `/rooms/${created.data.room}/join`, { body: { invite: data.invite } })).status).toBe(200)
	})

	it.each([
		['no token', async () => undefined, 401],
		['a token signed by someone else', async () => signToken({ room: 'BCDFG', role: 'host', exp: 9999999999 }, 'otra-firma'), 401],
		['a controller', padToken, 403],
		['a viewer', viewerToken, 403],
		['the screen of another room', async () => signToken({ room: 'BCDFH', role: 'host', exp: 9999999999 }, 'firma-de-prueba'), 403],
	])('is refused to %s', async (_, token, expected) => {
		const { status, data } = await call('POST', '/rooms/BCDFG/invite', { token: await token() })
		expect(status).toBe(expected)
		expect(data.invite).toBeUndefined()
	})
})

describe('the TMDB proxy', () => {
	it("sends the screen's request on with the server's credentials, never the client's", async () => {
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

describe('the question bank', () => {
	afterEach(() => bankMock.questionsForFilms.mockClear())

	it('gives the screen the questions about its films, passing only whole TMDB ids', async () => {
		const { status, data } = await call('POST', '/quiz/questions', { token: await hostToken(), body: { films: [578, 603, 'x', 1.5] } })
		expect(status).toBe(200)
		expect(data).toEqual({ questions: [{ id: 'q1' }], emojis: [], queued: 1 })
		expect(bankMock.questionsForFilms).toHaveBeenCalledWith([578, 603], [])
	})

	it('passes on the years the screen wants hints for, alone or with films', async () => {
		const { status } = await call('POST', '/quiz/questions', { token: await hostToken(), body: { films: [], years: [1989, 1986] } })
		expect(status).toBe(200)
		expect(bankMock.questionsForFilms).toHaveBeenCalledWith([], [1989, 1986])
	})

	it('refuses years that are not years', async () => {
		expect((await call('POST', '/quiz/questions', { token: await hostToken(), body: { films: [578], years: ['1989'] } })).status).toBe(400)
		expect(bankMock.questionsForFilms).not.toHaveBeenCalled()
	})

	it.each([
		['bank-hit', [{ id: 'e1', film: 578, emojis: '🦈🩸' }]],
		['none', []],
	])('logs one line per lookup with whether the bank had emojis (%s), and no token', async (outcome, emojis) => {
		bankMock.questionsForFilms.mockImplementationOnce(async () => ({ questions: [{ id: 'q1' }], emojis, queued: 0 }) as never)
		const log = vi.spyOn(console, 'log').mockImplementation(() => {})
		const token = await hostToken()
		await call('POST', '/quiz/questions', { token, body: { films: [578] } })
		expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ route: 'quiz/questions', films: 1, questions: 1, emojis: emojis.length, outcome }])
		expect(JSON.stringify(log.mock.calls)).not.toContain(token)
		log.mockRestore()
	})

	it('logs a failed lookup as an error before failing the request', async () => {
		bankMock.questionsForFilms.mockImplementationOnce(async () => {
			throw new Error('throttled')
		})
		const log = vi.spyOn(console, 'log').mockImplementation(() => {})
		await expect(call('POST', '/quiz/questions', { token: await hostToken(), body: { films: [578] } })).rejects.toThrow('throttled')
		expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ route: 'quiz/questions', films: 1, outcome: 'error', error: 'throttled' }])
		log.mockRestore()
	})

	it.each([
		['no token', undefined, 401],
		['a phone', 'pad', 403],
		['a viewer', 'viewer', 403],
	])('refuses %s', async (_, who, status) => {
		const token = who === 'pad' ? await padToken() : who === 'viewer' ? await viewerToken() : undefined
		expect((await call('POST', '/quiz/questions', { token, body: { films: [578] } })).status).toBe(status)
		expect(bankMock.questionsForFilms).not.toHaveBeenCalled()
	})

	it.each([
		['no list', {}],
		['a list over 100 films', { films: Array.from({ length: 101 }, (_, i) => i + 1) }],
	])('refuses %s', async (_, body) => {
		expect((await call('POST', '/quiz/questions', { token: await hostToken(), body })).status).toBe(400)
		expect(bankMock.questionsForFilms).not.toHaveBeenCalled()
	})
})

describe('the films the bank has turn content for', () => {
	afterEach(() => bankMock.contentFilms.mockClear())

	it('gives the screen, per turn kind, the TMDB ids of the films it can play that turn for, and only the ids', async () => {
		const { status, data } = await call('POST', '/quiz/content-films', { token: await hostToken() })
		expect(status).toBe(200)
		expect(data).toEqual({ films: { emoji: [578], quiz: [680], curiosities: [603] } })
	})

	it.each([
		['the categories it is asked for', { cats: [0, 8] }, [0, 8]],
		['no categories when they are not a list of whole numbers', { cats: ['x'] }, []],
		['no categories when none come', undefined, []],
	])('logs one line per game with %s and how many films each kind has, and no token', async (_, body, cats) => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {})
		const token = await hostToken()
		await call('POST', '/quiz/content-films', { token, body })
		expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ route: 'quiz/content-films', cats, emoji: 1, quiz: 1, curiosities: 1 }])
		expect(JSON.stringify(log.mock.calls)).not.toContain(token)
		log.mockRestore()
	})

	it.each([
		['no token', undefined, 401],
		['a phone', 'pad', 403],
		['a viewer', 'viewer', 403],
	])('refuses %s', async (_, who, status) => {
		const token = who === 'pad' ? await padToken() : who === 'viewer' ? await viewerToken() : undefined
		expect((await call('POST', '/quiz/content-films', { token })).status).toBe(status)
		expect(bankMock.contentFilms).not.toHaveBeenCalled()
	})
})

describe('the votes on bank questions', () => {
	afterEach(() => bankMock.votes.mockClear())
	const votes = [{ id: 'q1', film: 603, shown: 1, likes: 2, dislikes: 0, wrong: 1 }]

	it("takes the screen's counts", async () => {
		const { status } = await call('POST', '/quiz/votes', { token: await hostToken(), body: { votes } })
		expect(status).toBe(200)
		expect(bankMock.votes).toHaveBeenCalledWith(votes)
	})

	it.each([
		['no token', undefined, 401],
		['a phone', 'pad', 403],
		['a viewer', 'viewer', 403],
	])('refuses %s: only the screen counts the votes', async (_, who, status) => {
		const token = who === 'pad' ? await padToken() : who === 'viewer' ? await viewerToken() : undefined
		expect((await call('POST', '/quiz/votes', { token, body: { votes } })).status).toBe(status)
		expect(bankMock.votes).not.toHaveBeenCalled()
	})

	it('refuses counts that are off, without touching the bank', async () => {
		expect((await call('POST', '/quiz/votes', { token: await hostToken(), body: { votes: [{ ...votes[0], likes: -1 }] } })).status).toBe(400)
		expect(bankMock.votes).not.toHaveBeenCalled()
	})
})

describe('the soundtrack lookup', () => {
	const ALIEN = [
		{
			wrapperType: 'track',
			kind: 'song',
			trackId: 42,
			trackName: 'Main Title',
			collectionName: 'Alien (Original Motion Picture Soundtrack)',
			artistName: 'Jerry Goldsmith',
			previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/a.m4a',
			trackViewUrl: 'https://music.apple.com/es/album/x/1?i=42',
			releaseDate: '1979-05-25T07:00:00Z',
		},
	]

	it('asks iTunes by the film, not by a term the client chose, and plays none of its tracks before they are judged', async () => {
		fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ results: ALIEN }), { status: 200 }))
		const { status, data } = await call('GET', '/soundtrack', { token: await hostToken(), query: 'id=348&title=Alien&year=1979' })
		expect(status).toBe(200)
		expect({ track: data.track, question: data.question }).toEqual({ track: null, question: null })
		const [url] = fetchMock.mock.calls[0] as unknown as [string]
		expect(new URL(url).searchParams.get('term')).toBe('Alien soundtrack')
	})

	it('keeps the track in the bank, so the next game asks iTunes nothing, and plays it only once the nightly judging gives it a fame', async () => {
		const { status, data } = await call('GET', '/soundtrack', { token: await hostToken(), query: 'id=348&title=Alien&year=1979' })
		expect(status).toBe(200)
		expect(data.track).toBeNull()
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('answers no track when iTunes fails', async () => {
		fetchMock.mockImplementationOnce(async () => {
			throw new Error('offline')
		})
		const { status, data } = await call('GET', '/soundtrack', { token: await hostToken(), query: 'id=1&title=Otra&year=1979' })
		expect({ status, track: data.track, question: data.question }).toEqual({ status: 200, track: null, question: null })
	})

	it.each([
		['kept tracks waiting for their fame', 'id=348&title=Alien&year=1979', null, { outcome: 'unjudged' }],
		['iTunes refusing the lookup', 'id=2&title=Otra&year=1979', 403, { outcome: 'error', error: 'iTunes answered 403' }],
		['no track anywhere', 'id=3&title=Otra&year=1979', 200, { outcome: 'none' }],
	])('logs one line per lookup for %s, with the film and no token', async (_, query, itunesStatus, outcome) => {
		if (itunesStatus) fetchMock.mockImplementation(async () => new Response(JSON.stringify({ results: [] }), { status: itunesStatus }))
		const log = vi.spyOn(console, 'log').mockImplementation(() => {})
		const token = await hostToken()
		await call('GET', '/soundtrack', { token, query })
		expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ route: 'soundtrack', film: Number(new URLSearchParams(query).get('id')), ...outcome }])
		expect(JSON.stringify(log.mock.calls)).not.toContain(token)
		log.mockRestore()
		fetchMock.mockImplementation(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }))
	})

	it('refuses a controller, and a request without a token, without calling iTunes', async () => {
		expect((await call('GET', '/soundtrack', { token: await padToken(), query: 'id=348&title=Alien&year=1979' })).status).toBe(403)
		expect((await call('GET', '/soundtrack', { query: 'id=348&title=Alien&year=1979' })).status).toBe(401)
		expect(fetchMock).not.toHaveBeenCalled()
	})
})

describe('admin routes', () => {
	const login = (body: unknown) => call('POST', '/admin/login', { body })
	const adminToken = async () => (await login({ code: 'la casa de la moviola', key: 'llave-de-admin-de-prueba-larga' })).data.token as string
	const ROUTES: [string, string, unknown?][] = [
		['GET', '/admin/questions'],
		['GET', '/admin/feedback'],
		['GET', '/admin/questions/film:578/q1'],
		['POST', '/admin/questions/film:578/q1', { text: 'Hola' }],
		['POST', '/admin/questions/film:578/q1/status', { status: 'retired' }],
	]

	it.each([
		['a wrong host code', { code: 'otra', key: 'llave-de-admin-de-prueba-larga' }],
		['a wrong admin key', { code: 'la casa de la moviola', key: 'otra' }],
		['no host code', { key: 'llave-de-admin-de-prueba-larga' }],
		['no admin key', { code: 'la casa de la moviola' }],
	])('refuses a login with %s', async (_, body) => {
		const { status, data } = await login(body)
		expect(status).toBe(403)
		expect(data.token).toBeUndefined()
	})

	it('logs in with both values, and the token opens the list', async () => {
		const token = await adminToken()
		const { status, data } = await call('GET', '/admin/questions', { token, query: 'sort=wrong' })
		expect(status).toBe(200)
		// The in-memory bank holds what the soundtrack tests stored
		expect(data).toMatchObject({ page: 1, total: data.rows.length })
	})

	it.each(ROUTES)('refuses %s %s to the screen, a controller, a viewer and no token', async (method, path, body) => {
		for (const token of [await hostToken(), await padToken(), await viewerToken(), undefined]) {
			expect((await call(method, path, { token, body })).status).toBe(401)
		}
	})

	it('refuses an expired admin token', async () => {
		const token = await adminToken()
		vi.setSystemTime(NOW_MS + 2 * 60 * 60 * 1000)
		expect((await call('GET', '/admin/questions', { token })).status).toBe(401)
	})

	it('an admin token opens no TMDB route and no room route', async () => {
		const token = await adminToken()
		expect((await call('GET', '/tmdb/search/movie', { token, query: 'query=alien' })).status).toBe(401)
		expect((await call('POST', '/quiz/questions', { token, body: { films: [1] } })).status).toBe(401)
		expect((await call('POST', '/rooms/BCDFG/invite', { token })).status).toBe(401)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it.each([
		['a bad filter', 'GET', '/admin/questions', 'sort=alfabetico', undefined, 400],
		['a question that is not there', 'GET', '/admin/questions/film%3A578/nope', '', undefined, 404],
		['an edit to a question that is not there', 'POST', '/admin/questions/film:578/nope', '', { text: 'Hola' }, 404],
		['a status change to a question that is not there', 'POST', '/admin/questions/film:578/nope/status', '', { status: 'active' }, 404],
		['a body that is not JSON', 'POST', '/admin/questions/film:578/q1', '', '{', 400],
		['a malformed path', 'GET', '/admin/questions/%E0%A4%A', '', undefined, 400],
		['an unknown admin route', 'GET', '/admin/otra', '', undefined, 404],
		['the votes on TMDB turns, empty until they are stored', 'GET', '/admin/feedback', 'sort=dislikes', undefined, 200],
		['a bad filter on the votes', 'GET', '/admin/feedback', 'sort=x', undefined, 400],
	])('answers %s', async (_, method, path, query, body, status) => {
		expect((await call(method as string, path as string, { token: await adminToken(), query: query as string, body })).status).toBe(status)
	})
})

describe('admin login throttling', () => {
	const good = { code: 'la casa de la moviola', key: 'llave-de-admin-de-prueba-larga' }
	const bad = { code: 'la casa de la moviola', key: 'otra' }
	const login = (body: unknown) => call('POST', '/admin/login', { body })

	it('answers 429 after five failures in a window, even to the right values, until the next window', async () => {
		// A window of its own, so the failures of the other tests don't count here
		const start = Math.ceil(NOW_MS / 1000 / 900) * 900 + 900 * 10
		vi.setSystemTime(start * 1000)
		expect((await login(good)).status).toBe(200)
		for (let i = 0; i < 4; i++) expect((await login(bad)).status).toBe(403)
		// The fifth failure is still a 403; a success in between didn't reset the count
		expect((await login(bad)).status).toBe(403)
		const blocked = await login(good)
		expect(blocked).toEqual({ status: 429, data: { error: 'Demasiados intentos. Prueba más tarde.' } })
		expect((await login(bad)).status).toBe(429)
		vi.setSystemTime((start + 900) * 1000)
		expect((await login(good)).status).toBe(200)
	})
})

describe('what the players send from the results screen', () => {
	const email = { email: 'ana@example.com', image: Buffer.from([0xff, 0xd8, 0xff]).toString('base64') }
	beforeEach(() => vi.stubEnv('POSTER_EMAIL', 'on'))
	afterEach(() => vi.unstubAllEnvs())

	it.each([undefined, ''])('nobody can email the poster while sharing is switched off (%j), and messages still arrive', async (off) => {
		vi.stubEnv('POSTER_EMAIL', off)
		souvenirMock.send.mockClear()
		expect((await call('POST', '/poster-email', { body: email, token: await padToken() })).status).toBe(404)
		expect(souvenirMock.send).not.toHaveBeenCalled()
		expect((await call('POST', '/feedback', { body: { text: 'hola' }, token: await padToken() })).status).toBe(200)
		souvenirMock.messages.length = 0
	})

	it.each(['/feedback', '/poster-email'])('%s needs a room token, and an admin one is none', async (path) => {
		expect((await call('POST', path, { body: { text: 'hola', ...email } })).status).toBe(401)
		const admin = (await call('POST', '/admin/login', { body: { code: 'la casa de la moviola', key: 'llave-de-admin-de-prueba-larga' } })).data.token
		expect(admin).toEqual(expect.any(String))
		expect((await call('POST', path, { body: { text: 'hola', ...email }, token: admin })).status).toBe(401)
		expect(souvenirMock.messages).toEqual([])
		expect(souvenirMock.send).not.toHaveBeenCalled()
	})

	it('only the admin page reads the messages', async () => {
		expect((await call('POST', '/feedback', { body: { text: '¡Otra!' }, token: await padToken() })).status).toBe(200)
		expect((await call('GET', '/admin/messages', { token: await hostToken() })).status).toBe(401)
		const admin = (await call('POST', '/admin/login', { body: { code: 'la casa de la moviola', key: 'llave-de-admin-de-prueba-larga' } })).data.token
		expect((await call('GET', '/admin/messages', { token: admin })).data.messages).toEqual([{ id: expect.any(String), text: '¡Otra!', createdAt: new Date(NOW_MS).toISOString() }])
	})

	it('an email that fails says so without the address in the answer or the log', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {})
		souvenirMock.send.mockRejectedValueOnce(new Error('Email address is not verified: ana@example.com'))
		const { status, data } = await call('POST', '/poster-email', { body: email, token: await padToken() })
		expect(status).toBe(502)
		expect(JSON.stringify([data, log.mock.calls])).not.toContain('ana@example.com')
		log.mockRestore()
	})
})
