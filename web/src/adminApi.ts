// The admin page's calls to the API (`/admin/*` in functions/src/api.ts). The shapes mirror
// functions/src/quiz/admin.ts by hand: `web` and `functions` share no code.
// In demo mode (no API, or `?demo`) a few made-up questions live in memory and any login works.

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '')
export const DEMO = !API_URL || new URLSearchParams(location.search).has('demo')

export type AdminKind = 'trivia' | 'curiosity' | 'emoji-plot' | 'quote' | 'soundtrack'
export type AdminSort = 'dislikes' | 'wrong' | 'shown' | 'newest'
export type Difficulty = 'easy' | 'medium' | 'hard'

export interface AdminFilter {
	film?: string
	kind?: AdminKind | ''
	status?: 'active' | 'retired' | ''
	q?: string
	/** Emoji clues only: what they draw */
	variant?: 'title' | 'plot' | ''
	/** Emoji clues only: scored at most this (1–5), or `none` for no score */
	quality?: '1' | '2' | '3' | '4' | '5' | 'none' | ''
	sort: AdminSort
	page: number
}

export interface AdminRow {
	about: string
	id: string
	kind: AdminKind
	status: string
	text: string
	answer: string
	film: string
	difficulty: Difficulty
	/** For an emoji question: what its emojis draw */
	variant?: 'title' | 'plot'
	/** For an emoji question: the check's 1–5 score, when it gave one */
	quality?: number
	/** For an emoji question: the check changed its emojis before it was stored */
	fixed?: boolean
	shown: number
	likes: number
	dislikes: number
	wrong: number
	createdAt: string
	edited: boolean
}

export interface AdminPage {
	rows: AdminRow[]
	total: number
	page: number
	pages: number
}

export interface FeedbackRow {
	kind: string
	film: number
	shown: number
	likes: number
	dislikes: number
	wrong: number
}

/** What players wrote in the results screen's box */
export interface PlayerMessage {
	id: string
	text: string
	createdAt: string
}

/** A stored question as the API sends it; the body's fields depend on its kind */
export interface AdminQuestion {
	id: string
	about: string
	type: string
	status: string
	difficulty: Difficulty
	body: Record<string, unknown> & { kind: string }
	sources: { url: string; site: string }[]
	createdAt: string
	editedAt?: string
	quality?: number
	fixedByCheck?: { reason: string; prompt: string }
	shown: number
	likes: number
	dislikes: number
	wrong: number
}

export interface AdminDetail {
	question: AdminQuestion
	film: { name: string; year?: number; tmdbId?: number } | null
	facts: { id: string; statement: string; sources: { url: string; site: string }[] }[]
}

export interface QuestionEdit {
	text?: string
	answer?: string | number | boolean
	options?: string[]
	difficulty?: Difficulty
}

/** The server said no; `problems` lists what the bank's rules found wrong with an edit */
export class AdminError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly problems: string[] = [],
	) {
		super(message)
	}
}

async function call<T>(method: 'GET' | 'POST', path: string, token: string | null, body?: unknown): Promise<T> {
	const headers: Record<string, string> = { 'content-type': 'application/json' }
	if (token) headers.authorization = `Bearer ${token}`
	let response: Response
	try {
		response = await fetch(`${API_URL}/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
	} catch {
		throw new AdminError('No se ha podido conectar con el servidor.', 0)
	}
	const data = await response.json().catch(() => ({}))
	if (!response.ok) throw new AdminError(data.error ?? `Error ${response.status}`, response.status, Array.isArray(data.problems) ? data.problems : [])
	return data as T
}

const questionPath = (about: string, id: string) => `admin/questions/${encodeURIComponent(about)}/${encodeURIComponent(id)}`

function listQuery(filter: AdminFilter): string {
	const query = new URLSearchParams({ sort: filter.sort, page: String(filter.page) })
	if (filter.film?.trim()) query.set('film', filter.film.trim())
	if (filter.kind) query.set('kind', filter.kind)
	if (filter.status) query.set('status', filter.status)
	if (filter.q?.trim()) query.set('q', filter.q.trim())
	if (filter.variant) query.set('variant', filter.variant)
	if (filter.quality) query.set('quality', filter.quality)
	return query.toString()
}

/** One soundtrack track on the «Banda sonora» screen (SoundtrackRow in functions/src/quiz/admin.ts) */
export interface SoundtrackRow {
	about: string
	id: string
	status: string
	title: string
	artist: string
	album: string
	artwork?: string
	preview?: string
	link?: string
	/** 0–3, from the model or an admin; absent before the judging */
	fame?: number
	fameReason?: string
	/** Whether a turn may play it now */
	plays: boolean
	/** The admin's «Se juega» switch, when set */
	playable?: boolean
	manual: boolean
	shown: number
	likes: number
	dislikes: number
	createdAt: string
}

export interface SoundtrackPage {
	films: { about: string; film: string; tracks: SoundtrackRow[] }[]
	total: number
	page: number
	pages: number
}

/** What the admin changes on a track: its fame or its switch */
export interface TrackChange {
	fame?: 0 | 1 | 2 | 3
	playable?: boolean
}

export interface AdminApi {
	login(code: string, key: string): Promise<{ token: string; exp: number }>
	soundtracks(token: string, filter: { film?: string; page: number }): Promise<SoundtrackPage>
	setTrack(token: string, about: string, id: string, change: TrackChange): Promise<void>
	list(token: string, filter: AdminFilter): Promise<AdminPage>
	detail(token: string, about: string, id: string): Promise<AdminDetail>
	edit(token: string, about: string, id: string, edit: QuestionEdit): Promise<void>
	setStatus(token: string, about: string, id: string, status: 'active' | 'retired'): Promise<void>
	feedback(token: string, sort: AdminSort): Promise<FeedbackRow[]>
	/** The newest first */
	messages(token: string): Promise<PlayerMessage[]>
}

const remote: AdminApi = {
	login: (code, key) => call('POST', 'admin/login', null, { code, key }),
	soundtracks(token, filter) {
		const query = new URLSearchParams({ page: String(filter.page) })
		if (filter.film?.trim()) query.set('film', filter.film.trim())
		return call('GET', `admin/soundtracks?${query}`, token)
	},
	setTrack: async (token, about, id, change) => void (await call('POST', `${questionPath(about, id)}/play`, token, change)),
	list: (token, filter) => call('GET', `admin/questions?${listQuery(filter)}`, token),
	detail: (token, about, id) => call('GET', questionPath(about, id), token),
	edit: async (token, about, id, edit) => void (await call('POST', questionPath(about, id), token, edit)),
	setStatus: async (token, about, id, status) => void (await call('POST', `${questionPath(about, id)}/status`, token, { status })),
	feedback: async (token, sort) => (await call<{ rows: FeedbackRow[] }>('GET', `admin/feedback?sort=${sort}`, token)).rows,
	messages: async (token) => (await call<{ messages: PlayerMessage[] }>('GET', 'admin/messages', token)).messages,
}

// ─── Demo ──────────────────────────────────────────────────────────────────────────────────────────
// Made-up films and questions, enough to try the filters, the edit form and the soundtrack player.

const demoQuestion = (id: string, type: string, body: AdminQuestion['body'], votes: Partial<AdminQuestion> = {}): AdminQuestion => ({
	id,
	about: 'film:1',
	type,
	status: 'active',
	difficulty: 'easy',
	body,
	sources: [{ url: 'https://example.com/la-sombra-del-faro', site: 'example.com' }],
	createdAt: `2026-12-${String(10 + Number(id.slice(1))).padStart(2, '0')}T00:00:00.000Z`,
	shown: 0,
	likes: 0,
	dislikes: 0,
	wrong: 0,
	...votes,
})

const demoQuestions: AdminQuestion[] = [
	demoQuestion(
		'q1',
		'trivia',
		{ kind: 'choice', text: '¿En qué isla se rodó el faro?', answer: 'Lanzarote', options: ['Menorca', 'Ibiza', 'La Palma'] },
		{ shown: 12, dislikes: 4, wrong: 1, likes: 3 },
	),
	demoQuestion('q2', 'trivia', { kind: 'number', text: '¿Cuántas semanas duró el rodaje?', answer: 9 }, { shown: 7, wrong: 3 }),
	demoQuestion('q3', 'quote', { kind: 'quote', quote: 'La luz siempre vuelve, <b>aunque tarde</b>.', answer: 'La sombra del faro', options: [] }, { shown: 3, likes: 2 }),
	demoQuestion('q4', 'emoji-plot', { kind: 'emoji', emojis: '🌊🗼👻', answer: 'La sombra del faro', options: [], variant: 'title' }, { status: 'hidden', dislikes: 6, shown: 9, quality: 2 }),
	demoQuestion(
		'q6',
		'emoji-plot',
		{ kind: 'emoji', emojis: '👨‍✈️🌫️🚢💡', answer: 'La sombra del faro', options: [], variant: 'plot' },
		{ quality: 4, likes: 5, shown: 8, fixedByCheck: { reason: 'dibujaba el título', prompt: 'check.v5.md' } },
	),
	demoQuestion('q7', 'emoji-plot', { kind: 'emoji', emojis: '🏝️👻🔦', answer: 'La sombra del faro', options: [] }, { shown: 2 }),
	demoQuestion('q5', 'soundtrack', {
		kind: 'audio',
		track: { provider: 'itunes', id: '1', title: 'Tema del faro', artist: 'Orquesta de prueba', preview: 'demo:tune' },
		answer: 'La sombra del faro',
		options: [],
	}),
]

const kindOf = (q: AdminQuestion): AdminKind => (q.type === 'trivia' ? 'trivia' : (q.type as AdminKind))
const shownText = (body: AdminQuestion['body']) =>
	String(body.kind === 'quote' ? body.quote : body.kind === 'emoji' ? body.emojis : body.kind === 'audio' ? (body.track as { title: string }).title : body.text)
const shownAnswer = (body: AdminQuestion['body']) => (body.kind === 'true-false' ? (body.answer ? 'Verdadero' : 'Falso') : String(body.answer ?? body.lie))

/** A cover drawn in place: the demo can't load Apple's images */
const DEMO_COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" fill="#2b2140"/><circle cx="30" cy="30" r="18" fill="#f4c542"/></svg>')}`

const demoTrack = (about: string, id: string, title: string, artist: string, extra: Partial<SoundtrackRow> = {}): SoundtrackRow => ({
	about,
	id,
	status: 'active',
	title,
	artist,
	album: 'Banda sonora original',
	artwork: DEMO_COVER,
	preview: 'demo:tune',
	plays: false,
	manual: false,
	shown: 0,
	likes: 0,
	dislikes: 0,
	createdAt: `2026-12-0${id.slice(1)}T00:00:00.000Z`,
	...extra,
})

const demoSoundtracks: SoundtrackPage['films'] = [
	{
		about: 'film:1',
		film: 'La sombra del faro',
		tracks: [
			demoTrack('film:1', 't1', 'Tema del faro', 'Orquesta de prueba', { fame: 0, fameReason: 'A score cue only fans would place.', shown: 6, dislikes: 3 }),
			demoTrack('film:1', 't2', 'Ojos de tigre', 'Los Supervivientes', { fame: 3, fameReason: 'A worldwide hit everyone sings.', shown: 4, likes: 3 }),
			demoTrack('film:1', 't3', 'Corazón ardiente', 'Los Supervivientes', { fame: 2, fameReason: 'A known song from the sequel.' }),
		],
	},
	{
		about: 'film:2',
		film: 'Un verano en la luna',
		tracks: [demoTrack('film:2', 't4', 'Despegue', 'Coro lunar', { artwork: undefined }), demoTrack('film:2', 't5', 'Cráter (reprise)', 'Coro lunar', { preview: undefined })],
	},
]

/** Which tracks play, by the server's rule (bank.ts): the switch, else a fame of 1+; a track never judged never plays */
function demoPlays(tracks: SoundtrackRow[]) {
	for (const t of tracks) t.plays = t.playable ?? (t.fame !== undefined && t.fame >= 1)
}
for (const film of demoSoundtracks) demoPlays(film.tracks)

const demo: AdminApi = {
	login: async () => ({ token: 'demo', exp: Math.floor(Date.now() / 1000) + 3600 }),
	async soundtracks(_, filter) {
		const search = filter.film?.trim().toLowerCase()
		const films = demoSoundtracks.filter((f) => !search || f.film.toLowerCase().includes(search) || f.about === `film:${search}`)
		return { films: structuredClone(films), total: films.length, page: 1, pages: 1 }
	},
	async setTrack(_, about, id, change) {
		const film = demoSoundtracks.find((f) => f.about === about)
		const track = film?.tracks.find((t) => t.id === id)
		if (!film || !track) throw new AdminError('No existe esa pregunta', 404)
		Object.assign(track, change, { manual: true })
		demoPlays(film.tracks)
	},
	async list(_, filter) {
		const search = filter.q?.trim().toLowerCase()
		const rows = demoQuestions
			.filter((q) => !filter.kind || kindOf(q) === filter.kind)
			.filter((q) => !filter.status || (q.status === 'active') === (filter.status === 'active'))
			.filter((q) => !search || `${shownText(q.body)} ${shownAnswer(q.body)}`.toLowerCase().includes(search))
			.filter((q) => !filter.variant || (q.body.kind === 'emoji' && (q.body.variant ?? 'plot') === filter.variant))
			.filter((q) => !filter.quality || (filter.quality === 'none' ? q.body.kind === 'emoji' && q.quality === undefined : q.quality !== undefined && q.quality <= Number(filter.quality)))
			.sort((a, b) => (filter.sort === 'newest' ? b.createdAt.localeCompare(a.createdAt) : b[filter.sort] - a[filter.sort]))
			.map((q) => ({
				about: q.about,
				id: q.id,
				kind: kindOf(q),
				status: q.status,
				text: shownText(q.body),
				answer: shownAnswer(q.body),
				film: 'La sombra del faro',
				difficulty: q.difficulty,
				...(q.body.kind === 'emoji'
					? { variant: q.body.variant === 'title' ? ('title' as const) : ('plot' as const), ...(q.quality !== undefined ? { quality: q.quality } : {}), fixed: !!q.fixedByCheck }
					: {}),
				shown: q.shown,
				likes: q.likes,
				dislikes: q.dislikes,
				wrong: q.wrong,
				createdAt: q.createdAt,
				edited: !!q.editedAt,
			}))
		return { rows, total: rows.length, page: 1, pages: 1 }
	},
	async detail(_, __, id) {
		const question = demoQuestions.find((q) => q.id === id)
		if (!question) throw new AdminError('No existe esa pregunta', 404)
		return { question: structuredClone(question), film: { name: 'La sombra del faro', year: 1994 }, facts: [] }
	},
	async edit(_, __, id, edit) {
		const question = demoQuestions.find((q) => q.id === id)
		if (!question) throw new AdminError('No existe esa pregunta', 404)
		if (edit.text !== undefined && !edit.text.trim()) throw new AdminError('Cambio no válido', 400, ['text: required'])
		// The server's count rule for emojis (validateBody), roughly: enough to try the error message
		if (question.body.kind === 'emoji' && edit.text !== undefined) {
			const count = [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(edit.text.replace(/\s+/g, ''))].length
			const min = question.body.variant === 'title' ? 2 : 3
			if (count < min || count > 6) throw new AdminError('Cambio no válido', 400, [`emojis: ${min} to 6`])
		}
		const field = question.body.kind === 'quote' ? 'quote' : question.body.kind === 'emoji' ? 'emojis' : 'text'
		if (edit.text !== undefined) question.body[field] = edit.text
		if (edit.answer !== undefined) question.body.answer = edit.answer
		if (edit.options !== undefined) question.body.options = edit.options
		if (edit.difficulty) question.difficulty = edit.difficulty
		question.editedAt = new Date().toISOString()
	},
	async setStatus(_, __, id, status) {
		const question = demoQuestions.find((q) => q.id === id)
		if (question) question.status = status === 'active' ? 'active' : 'hidden'
	},
	feedback: async () => [{ kind: 'frame', film: 1, shown: 4, likes: 1, dislikes: 2, wrong: 0 }],
	messages: async () => [
		{ id: 'm2', text: 'Más pelis de los 80, por favor.\nY el robo, ¡genial!', createdAt: '2027-01-01T21:30:00.000Z' },
		{ id: 'm1', text: 'La abuela pide la letra más grande.', createdAt: '2026-12-31T22:10:00.000Z' },
	],
}

export const adminApi: AdminApi = DEMO ? demo : remote
