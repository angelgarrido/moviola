// The admin page's view of the bank (`/admin`): list, read, edit, retire and restore questions, and read
// the votes on TMDB-built turns. Pure apart from the AdminStore port, so every rule here has a test.
//
// An edit goes through the same body check as everything the pipeline and an import store (validateBody),
// and moves the question's fingerprint (`hash#` item) with it, so export/import and the duplicate guard
// still recognise it. Status changes leave the content, and so the fingerprint, alone.

import { playingIds, storedTracks } from '../audio/bank.js'
import { questionHash } from './fingerprint.js'
import { Difficulty, EmojiVariant, emojiVariant, type Question, type QuestionBody, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, validateBody } from './model.js'
import type { EntityItem, FactItem } from './store.js'
import { normalise } from './text.js'

/** What the page filters by: the question's type, with trivia that asks for the film apart (a «Curiosidades» clue) */
export enum AdminKind {
	Trivia = 'trivia',
	Curiosity = 'curiosity',
	EmojiPlot = 'emoji-plot',
	Quote = 'quote',
	Soundtrack = 'soundtrack',
}

export enum AdminSort {
	Dislikes = 'dislikes',
	Wrong = 'wrong',
	Shown = 'shown',
	Newest = 'newest',
}

/** Retired is anything a game no longer asks: hidden by votes or by hand, or deleted */
export type AdminStatus = 'active' | 'retired'

export interface AdminFilter {
	/** A TMDB id, or part of the film's name */
	film?: string
	kind?: AdminKind
	status?: AdminStatus
	search?: string
	/** Only emoji clues that draw this (older ones without a variant are plots) */
	variant?: EmojiVariant
	/** Only emoji clues the check scored at most this (1–5), or with no score (`none`: older clues) */
	quality?: number | 'none'
	sort: AdminSort
	page: number
}

export const ADMIN_PAGE_SIZE = 50
const MAX_SEARCH = 200
const LIST_PARAMS = ['film', 'kind', 'status', 'q', 'sort', 'page', 'variant', 'quality']

/** One row of the list */
export interface AdminRow {
	about: string
	id: string
	kind: AdminKind
	status: QuestionStatus
	text: string
	answer: string
	film: string
	difficulty: Difficulty
	/** For an emoji question: what its emojis draw (older ones are plots) */
	variant?: EmojiVariant
	/** For an emoji question: the check's 1–5 score, when it gave one */
	quality?: number
	/** For an emoji question: whether the check changed its emojis before it was stored */
	fixed?: boolean
	shown: number
	likes: number
	dislikes: number
	wrong: number
	createdAt: string
	edited: boolean
}

/** Votes on a turn built from TMDB (no bank question): one row per kind of turn and film */
export interface FeedbackRow {
	kind: string
	film: number
	shown: number
	likes: number
	dislikes: number
	wrong: number
}

/**
 * A row as `feedbackUpdate` (votes.ts) writes it: key `feedback / <kind>#<film>`, `kind` and `film` set
 * on it, counters added. The key is the fallback for the kind and film; a missing counter is 0.
 */
export function readFeedbackRow(item: Record<string, unknown>): FeedbackRow {
	const sk = String(item.sk ?? '')
	const at = sk.lastIndexOf('#')
	const count = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0)
	return {
		kind: typeof item.kind === 'string' ? item.kind : sk.slice(0, at),
		film: item.film !== undefined ? count(item.film) : count(sk.slice(at + 1)),
		shown: count(item.shown),
		likes: count(item.likes),
		dislikes: count(item.dislikes),
		wrong: count(item.wrong),
	}
}

export interface AdminStore {
	/** Every question, and the names of the entities they are about */
	scan(): Promise<{ questions: Question[]; names: Record<string, string> }>
	question(about: string, id: string): Promise<Question | null>
	entity(id: string): Promise<EntityItem | null>
	facts(entity: string): Promise<FactItem[]>
	/**
	 * Writes `after` over `before` and moves the fingerprint's `hash#` item, all or nothing: 'duplicate' when
	 * another id owns the new content, 'gone' when the question is no longer there.
	 */
	replaceQuestion(before: Question, after: Question): Promise<'ok' | 'duplicate' | 'gone'>
	/** False when there is no such question */
	setStatus(about: string, id: string, status: QuestionStatus, now: string): Promise<boolean>
	feedback(): Promise<FeedbackRow[]>
	/** Failed admin logins counted in a window (adminAuth.loginWindow) */
	failedLogins(window: string): Promise<number>
	/** Adds one, atomically; the row expires on its own at `expiresAt` */
	addFailedLogin(window: string, expiresAt: number): Promise<void>
}

const isOneOf = <T extends string>(value: string | null, values: Record<string, T>): value is T => value !== null && (Object.values(values) as string[]).includes(value)

/** The list's filters from a query string, or null when anything in it is off */
export function parseListQuery(query: URLSearchParams): AdminFilter | null {
	for (const key of query.keys()) if (!LIST_PARAMS.includes(key)) return null
	const filter: AdminFilter = { sort: AdminSort.Dislikes, page: 1 }
	const kind = query.get('kind')
	if (kind) {
		if (!isOneOf(kind, AdminKind)) return null
		filter.kind = kind
	}
	const status = query.get('status')
	if (status) {
		if (status !== 'active' && status !== 'retired') return null
		filter.status = status
	}
	const sort = query.get('sort')
	if (sort) {
		if (!isOneOf(sort, AdminSort)) return null
		filter.sort = sort
	}
	const variant = query.get('variant')
	if (variant) {
		if (!isOneOf(variant, EmojiVariant)) return null
		filter.variant = variant
	}
	const quality = query.get('quality')
	if (quality) {
		if (quality !== 'none' && !/^[1-5]$/.test(quality)) return null
		filter.quality = quality === 'none' ? 'none' : Number(quality)
	}
	const page = query.get('page')
	if (page) {
		if (!/^[1-9]\d{0,5}$/.test(page)) return null
		filter.page = Number(page)
	}
	for (const [param, field] of [
		['film', 'film'],
		['q', 'search'],
	] as const) {
		const value = query.get(param)?.trim()
		if (value && value.length > MAX_SEARCH) return null
		if (value) filter[field] = value
	}
	return filter
}

export function adminKind(question: Pick<Question, 'type' | 'purpose'>): AdminKind {
	if (question.type === QuestionType.Quote) return AdminKind.Quote
	if (question.type === QuestionType.Soundtrack) return AdminKind.Soundtrack
	if (question.type === QuestionType.EmojiPlot) return AdminKind.EmojiPlot
	return question.purpose === QuestionPurpose.GuessFilm ? AdminKind.Curiosity : AdminKind.Trivia
}

/** What a body shows: its text, or the line, the emojis or the track for the kinds that have none */
function shownText(body: QuestionBody): string {
	switch (body.kind) {
		case QuestionKind.Quote:
			return body.quote
		case QuestionKind.Emoji:
			return body.emojis
		case QuestionKind.Audio:
			return `${body.track.title} — ${body.track.artist}`
		default:
			return body.text
	}
}

function shownAnswer(body: QuestionBody): string {
	if (body.kind === QuestionKind.Truths) return body.lie
	if (body.kind === QuestionKind.TrueFalse) return body.answer ? 'Verdadero' : 'Falso'
	return String(body.answer)
}

/** Everything the text search looks through */
function searchable(body: QuestionBody): string {
	const options = 'options' in body ? body.options : []
	const truths = body.kind === QuestionKind.Truths ? body.truths : []
	return normalise([shownText(body), shownAnswer(body), ...options, ...truths].join(' '))
}

const SORTS: Record<AdminSort, (a: Question, b: Question) => number> = {
	[AdminSort.Dislikes]: (a, b) => b.dislikes - a.dislikes,
	[AdminSort.Wrong]: (a, b) => b.wrong - a.wrong,
	[AdminSort.Shown]: (a, b) => b.shown - a.shown,
	[AdminSort.Newest]: (a, b) => b.createdAt.localeCompare(a.createdAt),
}

function matches(question: Question, names: Record<string, string>, filter: AdminFilter): boolean {
	if (filter.kind && adminKind(question) !== filter.kind) return false
	if (filter.variant || filter.quality) {
		if (question.body.kind !== QuestionKind.Emoji) return false
		if (filter.variant && emojiVariant(question.body) !== filter.variant) return false
		if (filter.quality === 'none' && question.quality !== undefined) return false
		if (typeof filter.quality === 'number' && (question.quality === undefined || question.quality > filter.quality)) return false
	}
	if (filter.status && (question.status === QuestionStatus.Active) !== (filter.status === 'active')) return false
	if (filter.film) {
		const byId = /^\d+$/.test(filter.film)
		if (byId ? question.about !== `film:${filter.film}` : !normalise(names[question.about] ?? '').includes(normalise(filter.film))) return false
	}
	return !filter.search || searchable(question.body).includes(normalise(filter.search))
}

export function listQuestions(questions: Question[], names: Record<string, string>, filter: AdminFilter): { rows: AdminRow[]; total: number; page: number; pages: number } {
	// Ties keep the newest first, so the order is the same from one page to the next
	const found = questions.filter((question) => matches(question, names, filter)).sort((a, b) => SORTS[filter.sort](a, b) || SORTS[AdminSort.Newest](a, b) || a.id.localeCompare(b.id))
	const start = (filter.page - 1) * ADMIN_PAGE_SIZE
	const rows = found.slice(start, start + ADMIN_PAGE_SIZE).map((q) => ({
		about: q.about,
		id: q.id,
		kind: adminKind(q),
		status: q.status,
		text: shownText(q.body),
		answer: shownAnswer(q.body),
		film: names[q.about] ?? q.about,
		difficulty: q.difficulty,
		...(q.body.kind === QuestionKind.Emoji ? { variant: emojiVariant(q.body), ...(q.quality !== undefined ? { quality: q.quality } : {}), fixed: !!q.fixedByCheck } : {}),
		shown: q.shown,
		likes: q.likes,
		dislikes: q.dislikes,
		wrong: q.wrong,
		createdAt: q.createdAt,
		edited: !!q.editedAt,
	}))
	return { rows, total: found.length, page: filter.page, pages: Math.max(1, Math.ceil(found.length / ADMIN_PAGE_SIZE)) }
}

export function sortFeedback(rows: FeedbackRow[], sort: AdminSort): FeedbackRow[] {
	// The rows have no date: «newest» keeps the store's order
	if (sort === AdminSort.Newest) return rows
	return [...rows].sort((a, b) => b[sort] - a[sort])
}

export async function questionDetail(store: AdminStore, about: string, id: string): Promise<{ question: Question; film: EntityItem | null; facts: FactItem[] } | null> {
	const question = await store.question(about, id)
	if (!question) return null
	const used = new Set(question.facts ?? [])
	const facts = used.size ? (await store.facts(about)).filter((fact) => used.has(fact.id)) : []
	return { question, film: await store.entity(about), facts }
}

export interface QuestionEdit {
	text?: string
	answer?: string | number | boolean
	options?: string[]
	difficulty?: Difficulty
}

const EDIT_FIELDS = ['text', 'answer', 'options', 'difficulty']

/** The edit in a request body, or null when it has an unknown field, a field of the wrong type, or nothing */
function parseEdit(body: unknown): QuestionEdit | null {
	if (!body || typeof body !== 'object' || Array.isArray(body)) return null
	const b = body as Record<string, unknown>
	const keys = Object.keys(b)
	if (!keys.length || keys.some((key) => !EDIT_FIELDS.includes(key))) return null
	if (b.text !== undefined && typeof b.text !== 'string') return null
	if (b.answer !== undefined && !['string', 'number', 'boolean'].includes(typeof b.answer)) return null
	if (b.options !== undefined && !(Array.isArray(b.options) && b.options.every((option) => typeof option === 'string'))) return null
	if (b.difficulty !== undefined && !isOneOf(b.difficulty as string, Difficulty)) return null
	return b as QuestionEdit
}

/** The body with the edit applied; a problem when the edit names a field this kind of question doesn't have */
function editedBody(body: QuestionBody, edit: QuestionEdit): { body: QuestionBody } | { problem: string } {
	const next = { ...body } as Record<string, unknown>
	if (edit.text !== undefined) {
		// The kinds without a `text` show something else in its place: the line or the emojis. A soundtrack's
		// clip is its question and comes from the provider, so it is not edited by hand.
		const field = body.kind === QuestionKind.Quote ? 'quote' : body.kind === QuestionKind.Emoji ? 'emojis' : body.kind === QuestionKind.Audio ? null : 'text'
		if (!field) return { problem: 'text: a soundtrack question has no text to edit' }
		next[field] = edit.text
	}
	if (edit.answer !== undefined) next[body.kind === QuestionKind.Truths ? 'lie' : 'answer'] = edit.answer
	if (edit.options !== undefined) {
		if (!('options' in body)) return { problem: 'options: this kind of question has none' }
		next.options = edit.options
	}
	return { body: next as QuestionBody }
}

type AdminResult = { status: number; body: unknown }

export async function editQuestion(store: AdminStore, about: string, id: string, input: unknown, now: string): Promise<AdminResult> {
	const edit = parseEdit(input)
	if (!edit) return { status: 400, body: { error: 'Cambio no válido' } }
	const before = await store.question(about, id)
	if (!before) return { status: 404, body: { error: 'No existe esa pregunta' } }
	const applied = editedBody(before.body, edit)
	if ('problem' in applied) return { status: 400, body: { error: 'Cambio no válido', problems: [applied.problem] } }
	const problems = validateBody(applied.body)
	if (problems.length) return { status: 400, body: { error: 'Cambio no válido', problems } }
	// `updatedAt` too, so an import elsewhere sees this copy as the newer one
	const after: Question = { ...before, body: applied.body, difficulty: edit.difficulty ?? before.difficulty, editedAt: now, editedBy: 'admin', updatedAt: now }
	after.hash = questionHash(after)
	const outcome = await store.replaceQuestion(before, after)
	if (outcome === 'duplicate') return { status: 409, body: { error: 'Ya hay otra pregunta con ese mismo contenido.' } }
	if (outcome === 'gone') return { status: 404, body: { error: 'No existe esa pregunta' } }
	return { status: 200, body: { question: after } }
}

export async function setQuestionStatus(store: AdminStore, about: string, id: string, input: unknown, now: string): Promise<AdminResult> {
	const wanted = (input as { status?: unknown } | null)?.status
	if (wanted !== 'active' && wanted !== 'retired') return { status: 400, body: { error: 'Estado no válido' } }
	const status = wanted === 'active' ? QuestionStatus.Active : QuestionStatus.Hidden
	if (!(await store.setStatus(about, id, status, now))) return { status: 404, body: { error: 'No existe esa pregunta' } }
	return { status: 200, body: { status } }
}

// ─── Soundtracks ─────────────────────────────────────────────────────────────────────────────────
// The «Banda sonora» screen: a film's tracks together, with the model's fame and whether a turn may
// play each one, and the admin's switch and fame. Any change here marks the track `manual`, so the
// judging script (audio/iconicPick.ts) never overwrites it.

/** Films per page on the soundtrack screen: a film has at most three tracks */
export const SOUNDTRACK_PAGE_SIZE = 20
const SOUNDTRACK_PARAMS = ['film', 'page']

export interface SoundtrackFilter {
	/** A TMDB id, or part of the film's name */
	film?: string
	page: number
}

/** One track on the soundtrack screen */
export interface SoundtrackRow {
	about: string
	id: string
	status: QuestionStatus
	title: string
	artist: string
	album: string
	artwork?: string
	preview?: string
	link?: string
	fame?: number
	fameReason?: string
	/** Whether a turn may play it now, by the same rule as the game's draw (bank.ts) */
	plays: boolean
	/** The admin's switch, when set */
	playable?: boolean
	manual: boolean
	shown: number
	likes: number
	dislikes: number
	createdAt: string
}

export interface SoundtrackFilmRow {
	about: string
	film: string
	tracks: SoundtrackRow[]
}

/** The screen's filters from a query string, or null when anything in it is off */
export function parseSoundtrackQuery(query: URLSearchParams): SoundtrackFilter | null {
	for (const key of query.keys()) if (!SOUNDTRACK_PARAMS.includes(key)) return null
	const filter: SoundtrackFilter = { page: 1 }
	const page = query.get('page')
	if (page) {
		if (!/^[1-9]\d{0,5}$/.test(page)) return null
		filter.page = Number(page)
	}
	const film = query.get('film')?.trim()
	if (film && film.length > MAX_SEARCH) return null
	if (film) filter.film = film
	return filter
}

const filmMatches = (about: string, names: Record<string, string>, film: string) => (/^\d+$/.test(film) ? about === `film:${film}` : normalise(names[about] ?? '').includes(normalise(film)))

function soundtrackRow(q: Question, plays: Set<string>): SoundtrackRow {
	const { track } = q.body as Extract<QuestionBody, { kind: QuestionKind.Audio }>
	return {
		about: q.about,
		id: q.id,
		status: q.status,
		title: track.title,
		artist: track.artist,
		album: track.album ?? '',
		...(track.artwork ? { artwork: track.artwork } : {}),
		...(track.preview ? { preview: track.preview } : {}),
		...(track.link ? { link: track.link } : {}),
		...(q.fame !== undefined ? { fame: q.fame } : {}),
		...(q.fameReason ? { fameReason: q.fameReason } : {}),
		plays: plays.has(q.id),
		...(q.playable !== undefined ? { playable: q.playable } : {}),
		manual: !!q.manual,
		shown: q.shown,
		likes: q.likes,
		dislikes: q.dislikes,
		createdAt: q.createdAt,
	}
}

/** Every soundtrack track, retired ones too, grouped by film (by name), each film's in the order they were kept */
export function listSoundtracks(questions: Question[], names: Record<string, string>, filter: SoundtrackFilter): { films: SoundtrackFilmRow[]; total: number; page: number; pages: number } {
	const byFilm = new Map<string, Question[]>()
	for (const question of questions) {
		if (question.type !== QuestionType.Soundtrack || question.body.kind !== QuestionKind.Audio) continue
		if (filter.film && !filmMatches(question.about, names, filter.film)) continue
		byFilm.set(question.about, [...(byFilm.get(question.about) ?? []), question])
	}
	const film = (about: string) => names[about] ?? about
	const all = [...byFilm.entries()].sort(([a], [b]) => film(a).localeCompare(film(b), 'es') || a.localeCompare(b))
	const start = (filter.page - 1) * SOUNDTRACK_PAGE_SIZE
	const films = all.slice(start, start + SOUNDTRACK_PAGE_SIZE).map(([about, kept]) => {
		// Only the active ones with a preview can play (storedTracks), as in the game
		const plays = playingIds(storedTracks(kept))
		const tracks = [...kept].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((q) => soundtrackRow(q, plays))
		return { about, film: film(about), tracks }
	})
	return { films, total: all.length, page: filter.page, pages: Math.max(1, Math.ceil(all.length / SOUNDTRACK_PAGE_SIZE)) }
}

/** The admin's change to a track: its fame (a whole 0–3), its «Se juega» switch, or both; null when anything else is in it */
function parseTrackChange(body: unknown): { fame?: number; playable?: boolean } | null {
	if (!body || typeof body !== 'object' || Array.isArray(body)) return null
	const b = body as Record<string, unknown>
	const keys = Object.keys(b)
	if (!keys.length || keys.some((key) => key !== 'fame' && key !== 'playable')) return null
	if (b.fame !== undefined && !(b.fame === 0 || b.fame === 1 || b.fame === 2 || b.fame === 3)) return null
	if (b.playable !== undefined && typeof b.playable !== 'boolean') return null
	return { ...(b.fame !== undefined ? { fame: b.fame as number } : {}), ...(b.playable !== undefined ? { playable: b.playable as boolean } : {}) }
}

/** Sets a soundtrack track's fame or switch by hand and marks it manual. Its content, and so its fingerprint, stays. */
export async function setTrackPlay(store: AdminStore, about: string, id: string, input: unknown, now: string): Promise<AdminResult> {
	const change = parseTrackChange(input)
	if (!change) return { status: 400, body: { error: 'Cambio no válido' } }
	const before = await store.question(about, id)
	if (!before) return { status: 404, body: { error: 'No existe esa pregunta' } }
	if (before.type !== QuestionType.Soundtrack) return { status: 400, body: { error: 'Solo una pista de banda sonora se juega o no' } }
	// Not `editedAt`: that says the content changed. `updatedAt`, so an import elsewhere sees this copy as newer.
	const after: Question = { ...before, ...change, manual: true, updatedAt: now }
	const outcome = await store.replaceQuestion(before, after)
	if (outcome !== 'ok') return { status: 404, body: { error: 'No existe esa pregunta' } }
	return { status: 200, body: { question: after } }
}
