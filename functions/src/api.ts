// API mínima detrás de una Function URL: crear sala, unirse y proxy de TMDB.
// La clave de TMDB nunca sale de aquí; el proxy solo acepta las rutas que usa el juego
// y exige un token de sala válido.
// Creating a room needs the host code, and each role's token only reaches what `access.ts` allows.
import { randomInt, randomUUID } from 'node:crypto'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { Resource } from 'sst'
import { sameSecret, soundtrackRequest, tmdbRequest } from './access.js'
import { findSoundtrack } from './audio/bank.js'
import { itunes } from './audio/itunes.js'
import type { AudioProvider } from './audio/port.js'
import { dynamoStore } from './quiz/dynamoStore.js'
import type { BankStore } from './quiz/store.js'
import { inviteFor, isRoomCode, isValidInvite, newRoomCode, type Role, signToken, verifyToken } from './token.js'

const TOKEN_TTL_SECONDS = 12 * 60 * 60
const JOIN_ROLES: Role[] = ['pad', 'viewer']
// The audio provider (ADR 0016). Only iTunes so far; a second one would be picked here from configuration.
const audio: AudioProvider = itunes
// The table is opened on first use, inside async calls: a stage without it linked only loses the bank
let table: BankStore | null = null
const openTable = () => (table ??= dynamoStore(Resource.Data.name))
const bank: Pick<BankStore, 'questions' | 'putQuestion'> = {
	questions: async (entity) => openTable().questions(entity),
	putQuestion: async (question) => openTable().putQuestion(question),
}

const json = (statusCode: number, body: unknown, headers: Record<string, string> = {}): APIGatewayProxyResultV2 => ({
	statusCode,
	headers: { 'content-type': 'application/json', ...headers },
	body: JSON.stringify(body),
})

function issue(room: string, role: Role) {
	const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS
	return { room, role, token: signToken({ room, role, exp }, Resource.SecretRoomTokenKey.value) }
}

function bearer(event: APIGatewayProxyEventV2) {
	const header = event.headers.authorization ?? ''
	return header.startsWith('Bearer ') ? verifyToken(header.slice(7), Resource.SecretRoomTokenKey.value) : null
}

/** The request's JSON body; anything unreadable counts as an empty one */
function bodyOf(body: string | undefined): { role?: Role; code?: unknown; invite?: unknown } {
	try {
		const parsed: unknown = JSON.parse(body || '{}')
		return parsed && typeof parsed === 'object' ? parsed : {}
	} catch {
		return {}
	}
}

async function proxyTmdb(path: string, event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
	const claims = bearer(event)
	if (!claims) return json(401, { error: 'Falta un token de sala válido' })
	// Only the routes and parameters the game uses from this role. That also keeps clients from
	// choosing the credentials: `api_key` is not on any list. TMDB gets the read access token in a
	// header, so it never ends up in a URL or in request logs.
	const allowed = tmdbRequest(claims.role, path, new URLSearchParams(event.rawQueryString))
	if (!allowed.ok) return json(allowed.status, { error: allowed.error })
	const response = await fetch(`https://api.themoviedb.org/3/${path}?${allowed.query}`, {
		headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' },
	})
	return {
		statusCode: response.status,
		headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=300' },
		body: await response.text(),
	}
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
	const method = event.requestContext.http.method
	const path = event.rawPath.replace(/^\/+|\/+$/g, '')

	if (method === 'POST' && path === 'rooms') {
		// The host token is what opens TMDB, so only whoever knows the host code gets one
		if (!sameSecret(bodyOf(event.body).code, Resource.SecretHostCode.value)) return json(403, { error: 'Código de anfitrión incorrecto.' })
		return json(200, issue(newRoomCode(randomInt), 'host'))
	}

	const join = /^rooms\/([^/]+)\/join$/.exec(path)
	if (method === 'POST' && join) {
		const room = join[1].toUpperCase()
		const role = bodyOf(event.body).role ?? 'pad'
		if (!isRoomCode(room)) return json(400, { error: 'Código de sala no válido' })
		if (!JOIN_ROLES.includes(role)) return json(400, { error: 'Papel no válido' })
		// Without a room list, the invite from the TV's QR is what proves the phone is in the room;
		// otherwise anyone could mint controller tokens, and search TMDB on our key, for any code
		if (!isValidInvite(room, bodyOf(event.body).invite, Resource.SecretRoomTokenKey.value)) return json(403, { error: 'El código ha caducado. Escanea el QR de la tele otra vez.' })
		return json(200, issue(room, role))
	}

	// The TV asks for a fresh invite every couple of minutes; only its own room's screen gets one
	const invite = /^rooms\/([^/]+)\/invite$/.exec(path)
	if (method === 'POST' && invite) {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		if (claims.role !== 'host' || claims.room !== invite[1].toUpperCase()) return json(403, { error: 'Solo la pantalla de la sala puede invitar.' })
		return json(200, { invite: inviteFor(claims.room, Resource.SecretRoomTokenKey.value) })
	}

	if (method === 'GET' && path.startsWith('tmdb/')) return proxyTmdb(path.slice(5), event)

	// A track from a film's soundtrack, for a soundtrack turn. Looked up here, not in the browser, so
	// the screen's CSP only has to allow the preview's host for media, not the search API too.
	if (method === 'GET' && path === 'soundtrack') {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		const allowed = soundtrackRequest(claims.role, new URLSearchParams(event.rawQueryString))
		if (!allowed.ok) return json(allowed.status, { error: allowed.error })
		// The bank first, iTunes only for a film it has no track for. No track, or a failure, and the
		// screen picks another kind of clue for the turn.
		const track = await findSoundtrack(allowed.film, { store: bank, audio, newId: randomUUID, now: () => new Date() }).catch(() => null)
		return json(200, { track }, { 'cache-control': 'private, max-age=3600' })
	}

	return json(404, { error: 'No encontrado' })
}
