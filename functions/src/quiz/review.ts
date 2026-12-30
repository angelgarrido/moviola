// The pure half of the bank review (`npm run quiz:review-export` / `quiz:review-apply`, used by the
// `bank-review` skill): the rows Claude reads, the rows it writes back, and the change each one makes.
//
// An applied row only writes when the question is as it was exported: its fingerprint (`hash`) and its
// `updatedAt` still match, so a review never overwrites an admin edit, a vote that hid it or a newer
// pipeline copy made in between. Every change keeps the question's earlier body, difficulty and status in
// `previous`, so it can be undone. Hiding is what the admin page's «Retirar» does (status `hidden`,
// `updatedAt` now); an edit goes through the same body check as every other writer (validateBody), and a
// question whose answer is the film may not name it (namesFilm, as the write step holds it). An `ok` only
// marks the question reviewed, so the weekly `--unreviewed` export leaves it out from then on.

import { questionHash } from './fingerprint.js'
import { Difficulty, type Question, type QuestionBody, QuestionKind, QuestionPurpose, QuestionStatus, type QuestionType, type Source, validateBody } from './model.js'
import type { EntityItem } from './store.js'
import { normalise } from './text.js'
import { namesFilm } from './write.js'

// ── Export ──────────────────────────────────────────────────────────────────

/** One question as the review reads it: what it shows, what it is about and how it has played */
export interface ReviewRow {
	pk: string
	sk: string
	about: string
	/** The entity's name and year (a film's title, or a person's name) */
	title: string | null
	originalTitle: string | null
	year: number | null
	type: QuestionType
	status: QuestionStatus
	difficulty: Difficulty
	purpose: QuestionPurpose | null
	lang: string
	/** The prompt version that wrote it, so a bad prompt's questions can be found together */
	prompt: string | null
	/** An emoji clue's 1–5 score from the check */
	quality: number | null
	body: QuestionBody
	sources: Source[]
	refersTo: string | null
	timeSensitive: boolean
	createdAt: string
	reviewedAt: string | null
	votes: { shown: number; likes: number; dislikes: number; wrong: number }
	/** Copied into an apply row as they are: the write is refused when either has changed since */
	hash: string
	updatedAt: string | null
}

export interface ReviewFilter {
	/** Only questions created on or after this date (an ISO date or timestamp) */
	since?: string
	type?: QuestionType
	/** A TMDB id (`603`) or an entity id (`film:603`) */
	film?: string
	/** Only quotes still in English: no dubbed line yet */
	englishQuotes?: boolean
	/** Only active questions no review has looked at yet (no `reviewedAt`), for the weekly review */
	unreviewed?: boolean
}

// Words that only one of the two languages uses often. Short shared ones («a», «no», «me») are left out.
const ENGLISH_WORDS = new Set([
	'the',
	'you',
	'i',
	'to',
	'is',
	'it',
	'of',
	'and',
	'my',
	'your',
	'don',
	't',
	'm',
	's',
	're',
	'what',
	'that',
	'this',
	'be',
	'are',
	'we',
	'have',
	'with',
	'for',
	'was',
	'he',
	'she',
	'they',
	'just',
	'got',
	'gonna',
	'never',
	'can',
	'will',
	'all',
	'here',
	'there',
	'want',
	'know',
	'like',
	'come',
	'off',
	'up',
	'on',
])
const SPANISH_WORDS = new Set([
	'el',
	'la',
	'los',
	'las',
	'de',
	'que',
	'y',
	'es',
	'en',
	'un',
	'una',
	'te',
	'lo',
	'se',
	'por',
	'yo',
	'tu',
	'mi',
	'su',
	'del',
	'al',
	'con',
	'para',
	'pero',
	'como',
	'esta',
	'este',
	'eso',
	'esto',
	'muy',
	'hay',
	'soy',
	'eres',
	'nunca',
	'siempre',
	'aqui',
	'ahora',
	'quiero',
	'vamos',
])

/** Whether a line reads as English: more English than Spanish function words, and no «¿», «¡» or «ñ» */
export function looksEnglish(text: string): boolean {
	if (/[¿¡ñÑ]/.test(text)) return false
	const words = normalise(text.replace(/[’']/g, ' ')).split(' ')
	const english = words.filter((word) => ENGLISH_WORDS.has(word)).length
	const spanish = words.filter((word) => SPANISH_WORDS.has(word)).length
	return english > spanish
}

/** A quote that players would still hear in English: no dubbed line beside it, and the line reads as English */
export function isEnglishQuote(question: Question): boolean {
	const body = question.body
	return body.kind === QuestionKind.Quote && body.original === undefined && (question.lang === 'en' || looksEnglish(body.quote))
}

function matches(question: Question, filter: ReviewFilter): boolean {
	if (filter.since && question.createdAt < filter.since) return false
	if (filter.type && question.type !== filter.type) return false
	if (filter.film) {
		const about = filter.film.includes(':') ? filter.film : `film:${filter.film}`
		if (question.about !== about) return false
	}
	if (filter.englishQuotes && !isEnglishQuote(question)) return false
	if (filter.unreviewed && (question.reviewedAt !== undefined || question.status !== QuestionStatus.Active)) return false
	return true
}

export function reviewRow(question: Question, entity: EntityItem | undefined): ReviewRow {
	return {
		pk: `entity#${question.about}`,
		sk: `q#${question.id}`,
		about: question.about,
		title: entity?.name ?? null,
		originalTitle: entity?.originalName ?? null,
		year: entity?.year ?? null,
		type: question.type,
		status: question.status,
		difficulty: question.difficulty,
		purpose: question.purpose ?? null,
		lang: question.lang,
		prompt: question.prompt ?? null,
		quality: question.quality ?? null,
		body: question.body,
		sources: question.sources,
		refersTo: question.refersTo ?? null,
		timeSensitive: question.timeSensitive,
		createdAt: question.createdAt,
		reviewedAt: question.reviewedAt ?? null,
		votes: { shown: question.shown, likes: question.likes, dislikes: question.dislikes, wrong: question.wrong },
		hash: question.hash ?? questionHash(question),
		updatedAt: question.updatedAt ?? null,
	}
}

/** The rows to review, grouped by what they are about so a film's questions are read together */
export function reviewRows(bank: { entities: EntityItem[]; questions: Question[] }, filter: ReviewFilter): ReviewRow[] {
	const entities = new Map(bank.entities.map((entity) => [entity.id, entity]))
	return bank.questions
		.filter((question) => matches(question, filter))
		.sort((a, b) => a.about.localeCompare(b.about) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
		.map((question) => reviewRow(question, entities.get(question.about)))
}

// ── Apply ───────────────────────────────────────────────────────────────────

export type ReviewAction = 'edit' | 'hide' | 'ok'

/** One decision the owner approved: a new body and/or difficulty, hide it, or fine as it is (`ok`), and why */
export interface ApplyRow {
	pk: string
	sk: string
	action: ReviewAction
	body?: QuestionBody
	difficulty?: Difficulty
	/** Required for an edit or a hide; an `ok` is stored with the reason «ok» */
	reason?: string
	/** From the export row, unchanged */
	hash: string
	updatedAt: string | null
}

const APPLY_FIELDS = ['pk', 'sk', 'action', 'body', 'difficulty', 'reason', 'hash', 'updatedAt']
const REASON_MAX = 300

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const isText = (value: unknown) => typeof value === 'string' && value.trim().length > 0

/** The question an apply row names, from its keys */
export function keyOf(row: Pick<ApplyRow, 'pk' | 'sk'>): { about: string; id: string } {
	return { about: row.pk.slice('entity#'.length), id: row.sk.slice('q#'.length) }
}

/** One line of an apply file, or what is wrong with it (the body itself is checked against the question later) */
export function parseApplyLine(text: string): { row: ApplyRow } | { problems: string[] } {
	let value: unknown
	try {
		value = JSON.parse(text)
	} catch {
		return { problems: ['not JSON'] }
	}
	if (!isRecord(value)) return { problems: ['not an object'] }
	const problems: string[] = []
	const unknown = Object.keys(value).filter((key) => !APPLY_FIELDS.includes(key))
	if (unknown.length) problems.push(`unknown fields: ${unknown.join(', ')}`)
	if (typeof value.pk !== 'string' || !/^entity#[^#]+$/.test(value.pk)) problems.push('pk: entity#<id>')
	if (typeof value.sk !== 'string' || !/^q#[^#]+$/.test(value.sk)) problems.push('sk: q#<id>')
	const needsReason = value.action !== 'ok' || value.reason !== undefined
	if (needsReason && (!isText(value.reason) || (value.reason as string).length > REASON_MAX)) problems.push(`reason: required, up to ${REASON_MAX} characters`)
	if (!isText(value.hash)) problems.push('hash: copy it from the export row')
	if (value.updatedAt !== null && !isText(value.updatedAt)) problems.push('updatedAt: copy it from the export row (null when it has none)')
	if (value.difficulty !== undefined && !(Object.values(Difficulty) as unknown[]).includes(value.difficulty)) problems.push('difficulty: easy, medium or hard')
	if (value.action === 'hide' || value.action === 'ok') {
		if (value.body !== undefined || value.difficulty !== undefined) problems.push(`${value.action}: no body or difficulty`)
	} else if (value.action === 'edit') {
		if (value.body === undefined && value.difficulty === undefined) problems.push('edit: a body, a difficulty or both')
		if (value.body !== undefined && !isRecord(value.body)) problems.push('body: an object')
	} else problems.push('action: edit, hide or ok')
	return problems.length ? { problems } : { row: value as unknown as ApplyRow }
}

/** Whether the stored question is still the one exported, by the fields an apply row carries */
export function unchangedSince(current: Question, row: Pick<ApplyRow, 'hash' | 'updatedAt'>): boolean {
	return (current.hash ?? questionHash(current)) === row.hash && (current.updatedAt ?? null) === row.updatedAt
}

/** What the review writes onto the question: only these fields change, so votes counted meanwhile are kept */
export type ReviewFields = Partial<Pick<Question, 'body' | 'difficulty' | 'lang' | 'status' | 'hash' | 'editedAt' | 'editedBy' | 'updatedAt' | 'reviewedAt' | 'reviewReason' | 'previous'>>

/** The question after the row is applied and the fields that change, or why the row can't apply to it */
export function reviewChange(before: Question, row: ApplyRow, entity: EntityItem | null, now: string): { after: Question; fields: ReviewFields } | { problem: string } {
	// Looked at and fine: only marked, so the next weekly export skips it. Not `updatedAt`, which says the
	// status or content changed (an import elsewhere would take this copy as newer for nothing).
	if (row.action === 'ok') {
		const fields: ReviewFields = { reviewedAt: now, reviewReason: 'ok' }
		return { after: { ...before, ...fields }, fields }
	}
	const stamp = { updatedAt: now, reviewedAt: now, reviewReason: (row.reason ?? '').trim(), previous: { body: before.body, difficulty: before.difficulty, status: before.status } }
	if (row.action === 'hide') {
		if (before.status !== QuestionStatus.Active) return { problem: `already retired (${before.status})` }
		const fields: ReviewFields = { status: QuestionStatus.Hidden, ...stamp }
		return { after: { ...before, ...fields }, fields }
	}
	const body = row.body ?? before.body
	const difficulty = row.difficulty ?? before.difficulty
	if (body.kind !== before.body.kind) return { problem: `body: the kind stays ${before.body.kind}` }
	// The clip and its track come from the provider, as on the admin page: a soundtrack only changes its difficulty
	if (body.kind === QuestionKind.Audio && row.body) return { problem: 'body: a soundtrack question only changes its difficulty' }
	const problems = validateBody(body)
	if (problems.length) return { problem: problems.join('; ') }
	if (row.body && guessesFilm(before) && entity && namesFilm(body, entity)) return { problem: 'body: names the film it asks for' }
	const sameBody = JSON.stringify(body) === JSON.stringify(before.body)
	if (sameBody && difficulty === before.difficulty) return { problem: 'nothing changes' }
	// A quote with its original beside it is a dubbed line, as famousQuotes.ts marks one
	const lang = body.kind === QuestionKind.Quote && body.original !== undefined ? 'es' : before.lang
	const content = { body, difficulty, lang, ...(sameBody ? {} : { editedAt: now, editedBy: 'review' as const }) }
	const after: Question = { ...before, ...content, ...stamp }
	const fields: ReviewFields = { ...content, ...stamp, hash: questionHash(after) }
	return { after: { ...after, hash: fields.hash }, fields }
}

/** Questions whose answer is the film: a quote, emojis and a clip always; trivia when it asks for the film */
const guessesFilm = (question: Question) => question.purpose === QuestionPurpose.GuessFilm || [QuestionKind.Quote, QuestionKind.Emoji, QuestionKind.Audio].includes(question.body.kind)

/** Every leaf of a value as `path: value`, so a diff can name exactly what moved */
function leaves(value: unknown, path: string, out: Map<string, string>) {
	if (isRecord(value)) for (const [key, inner] of Object.entries(value)) leaves(inner, path ? `${path}.${key}` : key, out)
	else if (Array.isArray(value)) value.forEach((inner, i) => leaves(inner, `${path}[${i}]`, out))
	else out.set(path, JSON.stringify(value))
	return out
}

const SHOWN = ['body', 'difficulty', 'status', 'lang'] as const

/** What the row changes, one `field: before → after` line each, for the dry run */
export function reviewDiff(before: Question, after: Question): string[] {
	const pick = (q: Question) => Object.fromEntries(SHOWN.map((key) => [key, q[key]]))
	const old = leaves(pick(before), '', new Map())
	const next = leaves(pick(after), '', new Map())
	const paths = [...new Set([...old.keys(), ...next.keys()])]
	return paths.filter((path) => old.get(path) !== next.get(path)).map((path) => `${path}: ${old.get(path) ?? '(none)'} → ${next.get(path) ?? '(none)'}`)
}

/**
 * The DynamoDB update for the changed fields, refused unless the item exists and still has the exported
 * fingerprint and `updatedAt`. An item stored before fingerprints existed has no `hash` attribute: any
 * writer that changes its content also writes one, so a missing one still means unchanged.
 */
export function guardedUpdate(fields: ReviewFields, expected: Pick<ApplyRow, 'hash' | 'updatedAt'>) {
	const names: Record<string, string> = { '#pk': 'pk', '#hash': 'hash', '#updatedAt': 'updatedAt' }
	const values: Record<string, unknown> = { ':expectedHash': expected.hash }
	const sets = Object.entries(fields).map(([field, value], i) => {
		names[`#f${i}`] = field
		values[`:f${i}`] = value
		return `#f${i} = :f${i}`
	})
	const updated = expected.updatedAt === null ? 'attribute_not_exists(#updatedAt)' : '#updatedAt = :expectedUpdatedAt'
	if (expected.updatedAt !== null) values[':expectedUpdatedAt'] = expected.updatedAt
	return {
		UpdateExpression: `SET ${sets.join(', ')}`,
		ConditionExpression: `attribute_exists(#pk) AND (attribute_not_exists(#hash) OR #hash = :expectedHash) AND ${updated}`,
		ExpressionAttributeNames: names,
		ExpressionAttributeValues: values,
	}
}
