// API mínima detrás de una Function URL: crear sala, unirse y proxy de TMDB.
// Also the question bank's two routes for the screen: questions for the lightning round, and how often
// each was shown. And what the players send from the results screen (souvenir.ts).
// La clave de TMDB nunca sale de aquí; el proxy solo acepta las rutas que usa el juego
// y exige un token de sala válido.
// Creating a room needs the host code, and each role's token only reaches what `access.ts` allows.
import { randomInt, randomUUID } from 'node:crypto'
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda'
import { Resource } from 'sst'
import { hintYears, sameSecret, soundtrackRequest, tmdbRequest } from './access.js'
import { adminLogin, loginWindow, MAX_FAILED_LOGINS, verifyAdminToken } from './adminAuth.js'
import { findSoundtrack, type SoundtrackOutcome } from './audio/bank.js'
import { itunes } from './audio/itunes.js'
import type { AudioProvider } from './audio/port.js'
import { type AdminStore, editQuestion, listQuestions, listSoundtracks, parseListQuery, parseSoundtrackQuery, questionDetail, setQuestionStatus, setTrackPlay, sortFeedback } from './quiz/admin.js'
import { bankQuestions, bankVotes, contentFilms } from './quiz/bankRoute.js'
import { adminStore, dynamoStore } from './quiz/dynamoStore.js'
import type { BankStore } from './quiz/store.js'
import { parseVotes } from './quiz/votes.js'
import { emailPoster, leaveMessage, type SendPoster, type SouvenirStore } from './souvenir.js'
import { posterSender, souvenirStore } from './souvenirStore.js'
import { inviteFor, isRoomCode, isValidInvite, newRoomCode, type Role, signToken, verifyToken } from './token.js'

const TOKEN_TTL_SECONDS = 12 * 60 * 60
const JOIN_ROLES: Role[] = ['pad', 'viewer']
/** Films one request may ask the question bank about */
const MAX_BANK_FILMS = 100
/** More categories than a game can choose is no game's list, and is not logged */
const MAX_LOGGED_CATS = 50
// The audio provider (ADR 0016). Only iTunes so far; a second one would be picked here from configuration.
const audio: AudioProvider = itunes
// The table is opened on first use, inside async calls: a stage without it linked only loses the bank
let table: BankStore | null = null
const openTable = () => (table ??= dynamoStore(Resource.Data.name))
const bank: Pick<BankStore, 'questions' | 'putQuestion' | 'addVotes'> = {
	questions: async (entity) => openTable().questions(entity),
	putQuestion: async (question) => openTable().putQuestion(question),
	addVotes: async (about, votes) => openTable().addVotes(about, votes),
}

let admin: AdminStore | null = null
const openAdmin = () => (admin ??= adminStore(Resource.Data.name))

let souvenirs: SouvenirStore | null = null
const openSouvenirs = () => (souvenirs ??= souvenirStore(Resource.Data.name))
let posterMail: SendPoster | null = null
const openPosterMail = () => (posterMail ??= posterSender(Resource.PosterMail.sender))
/** Messages the admin page shows */
const MAX_LISTED_MESSAGES = 200

/** A question's key in an admin path: `<kind>:<id>` and the question's id, as the pipeline makes them */
const ADMIN_QUESTION = /^admin\/questions\/([a-z]+:[A-Za-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,64})(?:\/(status|play))?$/

/** A structured log line: what a lookup found, never a token or anything about the players */
const logLine = (fields: Record<string, unknown>) => console.log(JSON.stringify(fields))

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
function bodyOf(body: string | undefined): { role?: Role; code?: unknown; key?: unknown; invite?: unknown; films?: unknown; years?: unknown; cats?: unknown } {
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

	// The question bank: only the screen asks, with the TMDB ids of its films (the answers are in the
	// questions, so a phone must never get them)
	if (method === 'POST' && path === 'quiz/questions') {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		if (claims.role !== 'host') return json(403, { error: 'Solo la pantalla puede pedir preguntas.' })
		const { films, years: askedYears } = bodyOf(event.body)
		if (!Array.isArray(films) || films.length > MAX_BANK_FILMS) return json(400, { error: 'Lista de películas no válida' })
		// The years of the lightning round's generated «¿En qué año…?», for a hint each
		const years = hintYears(askedYears)
		if (!years) return json(400, { error: 'Lista de años no válida' })
		const ids = films.filter((id): id is number => Number.isInteger(id) && id > 0)
		// One line per lookup, so the logs show whether the «Emojis» turns find anything in the bank
		const found = await bankQuestions(ids, years).catch((error) => {
			logLine({ route: 'quiz/questions', films: ids.length, outcome: 'error', error: error instanceof Error ? error.message : String(error) })
			throw error
		})
		logLine({ route: 'quiz/questions', films: ids.length, questions: found.questions.length, emojis: found.emojis.length, outcome: found.emojis.length ? 'bank-hit' : 'none' })
		return json(200, found)
	}

	// Which films an «Emojis», «Quiz» or «Curiosidades» turn can be played for: the screen draws one of
	// them for such a turn. Only ids. Only the screen asks, like for the questions themselves.
	if (method === 'POST' && path === 'quiz/content-films') {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		if (claims.role !== 'host') return json(403, { error: 'Solo la pantalla puede pedir eso.' })
		const films = await contentFilms()
		// One line per game (the screen asks at each game's start): how many films each kind can draw from,
		// and the categories chosen, which narrow that further on the screen
		const { cats } = bodyOf(event.body)
		const categories = Array.isArray(cats) && cats.length <= MAX_LOGGED_CATS && cats.every(Number.isInteger) ? cats : []
		logLine({ route: 'quiz/content-films', cats: categories, emoji: films.emoji.length, quiz: films.quiz.length, curiosities: films.curiosities.length })
		return json(200, { films })
	}

	// How often the game's content was shown, counted by the screen. The body also takes the votes the
	// results screen used to ask for, which the bank's weights still read.
	if (method === 'POST' && path === 'quiz/votes') {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		if (claims.role !== 'host') return json(403, { error: 'Solo la pantalla puede enviar votos.' })
		const votes = parseVotes(bodyOf(event.body))
		if (!votes) return json(400, { error: 'Votos no válidos' })
		await bankVotes(votes)
		return json(200, { ok: true })
	}

	// A track from a film's soundtrack, for a soundtrack turn. Looked up here, not in the browser, so
	// the screen's CSP only has to allow the preview's host for media, not the search API too.
	if (method === 'GET' && path === 'soundtrack') {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		const allowed = soundtrackRequest(claims.role, new URLSearchParams(event.rawQueryString))
		if (!allowed.ok) return json(allowed.status, { error: allowed.error })
		// The bank first, iTunes only for a film it has no track for. No track, or a failure, and the
		// screen picks another kind of clue for the turn.
		const film = allowed.film.id
		const report = (outcome: SoundtrackOutcome) => logLine({ route: 'soundtrack', film, ...outcome })
		const found = await findSoundtrack(allowed.film, { store: bank, audio, newId: randomUUID, now: () => new Date(), random: Math.random, report }).catch((error) => {
			report({ outcome: 'error', error: error instanceof Error ? error.message : String(error) })
			return null
		})
		// `question`: the bank id of the track, so the screen can list it among what the game showed
		return json(200, { track: found?.track ?? null, question: found?.question ?? null }, { 'cache-control': 'private, max-age=3600' })
	}

	// From the results screen, any device of the room: a message for us, or the poster to an email address
	// while sharing is switched on (infra/mail.ts)
	if (method === 'POST' && (path === 'feedback' || (path === 'poster-email' && process.env.POSTER_EMAIL === 'on'))) {
		const claims = bearer(event)
		if (!claims) return json(401, { error: 'Falta un token de sala válido' })
		const input = bodyOf(event.body)
		const now = new Date()
		if (path === 'feedback') {
			const result = await leaveMessage(openSouvenirs(), claims.room, input, { id: randomUUID(), now })
			return json(result.status, result.body)
		}
		try {
			const result = await emailPoster(openSouvenirs(), openPosterMail(), claims.room, input, now)
			logLine({ route: 'poster-email', outcome: result.status })
			return json(result.status, result.body)
		} catch (error) {
			// Only the error's name: SES's message can carry the address
			logLine({ route: 'poster-email', outcome: 'error', error: error instanceof Error ? error.name : 'unknown' })
			return json(502, { error: 'No hemos podido enviar el correo. Guardad el póster y compartidlo desde el móvil.' })
		}
	}

	if (path === 'admin' || path.startsWith('admin/')) return adminRoute(method, path, event)

	return json(404, { error: 'No encontrado' })
}

/**
 * The admin page's routes (`/admin`). Only an admin token reaches them: a room token, even the screen's,
 * gets a 401. The token is no room token either, so it opens no MQTT topic and no TMDB route.
 */
async function adminRoute(method: string, path: string, event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
	if (method === 'POST' && path === 'admin/login') {
		// One counter for everyone: the API sees no client IP it can trust. Once it is full, even the right
		// values wait for the next window, so guessing can't go faster than five tries every 15 minutes.
		const window = loginWindow()
		if ((await openAdmin().failedLogins(window.id)) >= MAX_FAILED_LOGINS) return json(429, { error: 'Demasiados intentos. Prueba más tarde.' })
		const login = adminLogin(bodyOf(event.body), { hostCode: Resource.SecretHostCode.value, adminKey: Resource.SecretAdminKey.value })
		if (!login.ok) await openAdmin().addFailedLogin(window.id, window.expiresAt)
		return login.ok ? json(200, { token: login.token, exp: login.exp }) : json(login.status, { error: login.error })
	}
	const header = event.headers.authorization ?? ''
	if (!header.startsWith('Bearer ') || !verifyAdminToken(header.slice(7), Resource.SecretAdminKey.value)) return json(401, { error: 'Falta un token de administración válido' })
	const query = new URLSearchParams(event.rawQueryString)
	const now = new Date().toISOString()

	if (method === 'GET' && path === 'admin/questions') {
		const filter = parseListQuery(query)
		if (!filter) return json(400, { error: 'Filtro no válido' })
		const { questions, names } = await openAdmin().scan()
		return json(200, listQuestions(questions, names, filter))
	}
	if (method === 'GET' && path === 'admin/soundtracks') {
		const filter = parseSoundtrackQuery(query)
		if (!filter) return json(400, { error: 'Filtro no válido' })
		const { questions, names } = await openAdmin().scan()
		return json(200, listSoundtracks(questions, names, filter))
	}
	if (method === 'GET' && path === 'admin/feedback') {
		const filter = parseListQuery(query)
		if (!filter) return json(400, { error: 'Filtro no válido' })
		return json(200, { rows: sortFeedback(await openAdmin().feedback(), filter.sort) })
	}
	if (method === 'GET' && path === 'admin/messages') return json(200, { messages: await openSouvenirs().messages(MAX_LISTED_MESSAGES) })
	// The path arrives percent-encoded when the client encodes the `:` of `film:603`
	let decoded = ''
	try {
		decoded = decodeURIComponent(path)
	} catch {
		return json(400, { error: 'Ruta no válida' })
	}
	const key = ADMIN_QUESTION.exec(decoded)
	if (key) {
		const [, about, id, action] = key
		if (method === 'GET' && !action) {
			const detail = await questionDetail(openAdmin(), about, id)
			return detail ? json(200, detail) : json(404, { error: 'No existe esa pregunta' })
		}
		let body: unknown
		try {
			body = JSON.parse(event.body || 'null')
		} catch {
			return json(400, { error: 'Cambio no válido' })
		}
		if (method === 'POST' && action === 'status') {
			const result = await setQuestionStatus(openAdmin(), about, id, body, now)
			return json(result.status, result.body)
		}
		// A soundtrack track's fame or «Se juega» switch, set by hand (marks it manual)
		if (method === 'POST' && action === 'play') {
			const result = await setTrackPlay(openAdmin(), about, id, body, now)
			logLine({ route: 'admin/play', about, id, outcome: result.status })
			return json(result.status, result.body)
		}
		if (method === 'POST' && !action) {
			const result = await editQuestion(openAdmin(), about, id, body, now)
			logLine({ route: 'admin/edit', about, id, outcome: result.status })
			return json(result.status, result.body)
		}
	}
	return json(404, { error: 'No encontrado' })
}
