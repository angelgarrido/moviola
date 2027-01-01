// Llamadas al backend: crear sala, unirse y TMDB a través del proxy (la clave vive en el servidor).
// Sin backend configurado, o con ?demo en la dirección, todo funciona en local con datos inventados.
import { demoImage, demoTmdb } from './demo'
import type { BankVoteCounts, ContentFilms } from './game'
import { demoInvite, ROOM_ALPHABET, ROOM_CODE_LENGTH } from './invite'
import type { BankCuriosity, BankQuestion, YearHint } from './lightning'
import { DEMO_CLIP } from './sound'
import type { BankEmoji, Role, SoundtrackClip, Tmdb, TrackInfo } from './types'

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '')
export const DEMO = !API_URL || new URLSearchParams(location.search).has('demo')

export interface Session {
	room: string
	role: Role
	token: string
}

const demoRandom = (max: number) => Math.floor(Math.random() * max)
const demoRoomCode = () => Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_ALPHABET[demoRandom(ROOM_ALPHABET.length)]).join('')

/** The server answered, and said no. `status` lets the caller tell a wrong host code from the rest. */
export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message)
	}
}

async function post<T>(path: string, body?: unknown, token?: string): Promise<T> {
	let response: Response
	const headers: Record<string, string> = { 'content-type': 'application/json' }
	if (token) headers.authorization = `Bearer ${token}`
	try {
		response = await fetch(`${API_URL}/${path}`, { method: 'POST', headers, body: JSON.stringify(body ?? {}) })
	} catch {
		throw new Error('No se ha podido conectar con el servidor. Comprueba la conexión.')
	}
	const data = await response.json().catch(() => ({}))
	if (!response.ok) throw new ApiError(data.error ?? `El servidor ha respondido con el error ${response.status}.`, response.status)
	return data as T
}

/** `hostCode`: what the server asks for before it lets a device be the screen. Demo mode has no server to ask. */
export const createRoom = (hostCode: string): Promise<Session> => (DEMO ? Promise.resolve({ room: demoRoomCode(), role: 'host', token: 'demo' }) : post<Session>('rooms', { code: hostCode }))

/** `invite`: from the TV's QR or typed code; the server only takes it for a few minutes. Demo mode takes anything. */
export const joinRoom = (room: string, invite: string): Promise<Session> =>
	DEMO ? Promise.resolve({ room, role: 'pad', token: 'demo' }) : post<Session>(`rooms/${encodeURIComponent(room)}/join`, { role: 'pad', invite })

/** A fresh invite for the TV's QR and typed code. Only the room's screen (its host token) gets one. */
export const fetchInvite = (session: Session): Promise<string> =>
	DEMO ? Promise.resolve(demoInvite(demoRandom)) : post<{ invite: string }>(`rooms/${encodeURIComponent(session.room)}/invite`, {}, session.token).then((data) => data.invite)

/** Demo mode: made-up bank questions per film, so the lightning round can be tried without a server */
const demoBank = (films: number[]): BankQuestion[] =>
	films.flatMap((film) => [
		{
			id: `demo-${film}-q`,
			film,
			text: '¿De qué película es esta frase?',
			weight: 1,
			quote: { line: 'Nunca subestimes a un hombre con un plan y un paraguas.', original: 'Never underestimate a man with a plan and an umbrella.' },
			answer: { kind: 'film' as const, wrong: [] },
		},
		{ id: `demo-${film}-tf`, film, text: 'En el rodaje se usaron más de cien decorados.', weight: 1, answer: { kind: 'true-false' as const, value: film % 2 === 0 } },
		{ id: `demo-${film}-c`, film, text: '¿Qué animal aparece en la primera escena?', weight: 1, answer: { kind: 'choice' as const, right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] } },
	])

/** The bank's questions about the game's films, answers included: only the screen's token gets them */
export const fetchBankQuestions = (session: Session, films: number[]): Promise<BankQuestion[]> =>
	DEMO ? Promise.resolve(demoBank(films)) : post<{ questions: BankQuestion[] }>('quiz/questions', { films }, session.token).then((data) => (Array.isArray(data.questions) ? data.questions : []))

/**
 * Notable events of these years, for the hint under the lightning round's «¿En qué año…?»: the same bank
 * route, with no films. Demo mode: one made-up event for every year.
 */
export const fetchYearHints = (session: Session, years: number[]): Promise<Record<number, YearHint[]>> =>
	DEMO
		? Promise.resolve(
				Object.fromEntries(
					years.map((year) => [
						year,
						[
							{ text: 'pasó un cometa por el cielo', fame: 3 as const },
							{ text: 'se celebró un gran mundial de fútbol', fame: 1 as const },
						],
					]),
				),
			)
		: post<{ yearHints?: Record<number, YearHint[]> }>('quiz/questions', { films: [], years }, session.token).then((data) => data.yearHints ?? {})

/**
 * A film's emoji questions (its title, its plot, or both) for an «Emojis» turn, from the same bank route
 * as the lightning round (its `emojis` field); empty when the bank has none. An older API without a
 * variant sends plots. Demo mode: the same made-up title and plot for every film.
 */
export const fetchEmojiPlot = (session: Session, film: number): Promise<BankEmoji[]> =>
	DEMO
		? Promise.resolve([
				{ id: `demo-${film}-emoji-title`, emojis: '🌊🗼👻', variant: 'title', weight: 1 },
				{ id: `demo-${film}-emojis`, emojis: '🕵️🌂🚂💎', variant: 'plot', weight: 1 },
			])
		: post<{ emojis?: { id: string; film: number; emojis: string; variant?: string; weight?: number }[] }>('quiz/questions', { films: [film] }, session.token).then((data) =>
				(Array.isArray(data.emojis) ? data.emojis : []).flatMap((e): BankEmoji[] =>
					e?.film === film && typeof e.id === 'string' && typeof e.emojis === 'string'
						? [{ id: e.id, emojis: e.emojis, variant: e.variant === 'title' ? 'title' : 'plot', weight: typeof e.weight === 'number' ? e.weight : 1 }]
						: [],
				),
			)

const filmIds = (list: unknown): number[] => (Array.isArray(list) ? list.filter((id): id is number => Number.isInteger(id)) : [])

/**
 * The TMDB ids of the films the bank has content for, per looked-up kind, so an «Emojis», «Quiz» or
 * «Curiosidades» turn can draw one of them. Demo mode: none, since every demo film gets made-up content anyway.
 */
export const fetchContentFilms = (session: Session, cats: number[]): Promise<ContentFilms> =>
	DEMO
		? Promise.resolve({ emoji: [], quiz: [], curiosities: [] })
		: post<{ films?: Partial<Record<keyof ContentFilms, unknown>> }>('quiz/content-films', { cats }, session.token).then(({ films }) => ({
				emoji: filmIds(films?.emoji),
				quiz: filmIds(films?.quiz),
				curiosities: filmIds(films?.curiosities),
			}))

/** Demo mode: made-up curiosities for every film, with no title or year to hide */
const demoCuriosities = (film: number): BankCuriosity[] =>
	['¿Qué película se rodó entera en un cine de verano?', '¿En qué película el proyeccionista se esconde en la cabina?', '¿Qué película estrenó un rollo que nadie había etiquetado?'].map(
		(text, n) => ({
			id: `demo-${film}-curiosity-${n}`,
			film,
			text,
			weight: 1,
		}),
	)

/**
 * A film's bank questions for a «Quiz» turn and its curiosities for a «Curiosidades» turn, from the same
 * route as the lightning round, answers included: only the screen's token gets them.
 */
export const fetchTurnQuestions = (session: Session, film: number): Promise<{ quiz: BankQuestion[]; curiosities: BankCuriosity[] }> =>
	DEMO
		? Promise.resolve({ quiz: demoBank([film]), curiosities: demoCuriosities(film) })
		: post<{ questions?: BankQuestion[]; curiosities?: BankCuriosity[] }>('quiz/questions', { films: [film] }, session.token).then((data) => ({
				quiz: Array.isArray(data.questions) ? data.questions : [],
				curiosities: Array.isArray(data.curiosities) ? data.curiosities : [],
			}))

/** A message from the results screen; demo mode only shows it in the console */
export const sendMessage = (session: Session, text: string): Promise<void> => (DEMO ? Promise.resolve(console.info('Mensaje', text)) : post('feedback', { text }, session.token).then(() => undefined))

/** The poster (a JPEG in base64) to an email address; demo mode sends nothing and only says so in the console */
export const emailPoster = (session: Session, email: string, image: string, merch: boolean): Promise<void> =>
	DEMO ? Promise.resolve(console.info('Póster por correo', { email, merch, letters: image.length })) : post('poster-email', { email, image, merch }, session.token).then(() => undefined)

/** How often a game showed each thing; demo mode only says it in the console */
export const sendBankVotes = (session: Session, votes: BankVoteCounts[]): Promise<void> =>
	DEMO ? Promise.resolve(console.info('Contenido mostrado', votes)) : post('quiz/votes', { votes }, session.token).then(() => undefined)

export function makeTmdb(token: string): Tmdb {
	if (DEMO) return demoTmdb
	return async (path, params = {}) => {
		const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
		let response: Response
		try {
			response = await fetch(`${API_URL}/tmdb${path}?${query}`, { headers: { authorization: `Bearer ${token}` } })
		} catch {
			throw new Error('No se ha podido conectar con TMDB. Comprueba la conexión.')
		}
		if (!response.ok) throw new Error(`TMDB ha respondido con el error ${response.status}. Prueba otra vez en un momento.`)
		return response.json()
	}
}

/**
 * A clip from the film's soundtrack, looked up by the API (only the screen's token may), or null when
 * there is none or anything fails: the turn then takes another kind of clue. The server keeps each
 * film's track in the question bank, so it asks iTunes only once per film.
 */
export function makeSoundtrack(token: string): (film: { id: number; title: string; original?: string; year: number }) => Promise<SoundtrackClip | null> {
	if (DEMO)
		return async () => ({ url: DEMO_CLIP, by: 'la demo', composer: 'la orquesta de la demo', track: { title: 'Tema principal', artist: 'La orquesta de la demo', album: 'Banda sonora de la demo' } })
	return async (film) => {
		const query = new URLSearchParams({ id: String(film.id), title: film.title, year: String(film.year), ...(film.original ? { original: film.original } : {}) })
		// Not `AbortSignal.timeout`, which older TV browsers lack
		const abort = new AbortController()
		const timeout = setTimeout(() => abort.abort(), 6000)
		try {
			const response = await fetch(`${API_URL}/soundtrack?${query}`, { headers: { authorization: `Bearer ${token}` }, signal: abort.signal })
			if (!response.ok) return null
			const { track, question } = await response.json()
			if (!track?.previewUrl) return null
			return { url: track.previewUrl, by: 'iTunes', ...(track.artist ? { composer: track.artist } : {}), ...(typeof question === 'string' ? { question } : {}), track: trackInfo(track) }
		} catch {
			return null
		} finally {
			clearTimeout(timeout)
		}
	}
}

/** What the end of a soundtrack question shows of the track the API sent: only text, and a cover only from Apple's image hosts */
function trackInfo(track: any): TrackInfo {
	const text = (value: unknown) => (typeof value === 'string' ? value : '')
	const artwork = text(track.artwork)
	return {
		title: text(track.title),
		artist: text(track.artist),
		...(text(track.album) ? { album: text(track.album) } : {}),
		...(/^https:\/\/is\d+-ssl\.mzstatic\.com\//.test(artwork) ? { artwork } : {}),
	}
}

export const imageUrl = (path: string, size: 'w1280' | 'w780' | 'w185' | 'h632') => (path.startsWith('demo:') ? demoImage(path) : `https://image.tmdb.org/t/p/${size}${path}`)
