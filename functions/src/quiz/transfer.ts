// Copies the bank between stages as JSON Lines (`npm run quiz:export` / `quiz:import`): questions are
// generated on prod only, and dev needs them to play. La Gira's import shape: one item per line with `v`
// (this format's version) and `type`; the item itself goes under `item`, not flat, because a question has
// a `type` of its own (trivia, quote, soundtrack). Entities come first so an import can check each fact and
// question has its entity. Each fact and question line also carries its content fingerprint
// (fingerprint.ts): an import recomputes it, refuses a line that doesn't match (an edited or damaged
// file) and uses it to recognise the same content under another id. Nothing here calls a model or queues.

import { factHash, questionHash } from './fingerprint.js'
import { CreatedBy, Difficulty, Domain, EntityKind, type Question, QuestionCategory, QuestionStatus, QuestionType, readQuestion, Topic, validateBody } from './model.js'
import { parseExtract } from './outputs.js'
import type { BankStore, EntityItem, FactItem } from './store.js'

export const TRANSFER_VERSION = 1

export type TransferType = 'entity' | 'fact' | 'question'
export type ExportWhat = 'questions' | 'facts' | 'all'

export interface BankContents {
	entities: EntityItem[]
	facts: FactItem[]
	questions: Question[]
}

const COUNTS = ['shown', 'asked', 'correct', 'likes', 'dislikes', 'wrong'] as const

const line = (type: TransferType, item: object, hash?: string) => JSON.stringify({ v: TRANSFER_VERSION, type, hash, item })

/** The file's lines: the entities the chosen items need, then the facts, then the questions */
export function exportLines(bank: BankContents, what: ExportWhat): string[] {
	const facts = what === 'questions' ? [] : bank.facts
	const questions = what === 'facts' ? [] : bank.questions.map(readQuestion)
	const needed = new Set([...facts.map((fact) => fact.entity), ...questions.flatMap((question) => [question.about, ...question.related])])
	const entities = bank.entities.filter((entity) => needed.has(entity.id))
	return [
		...entities.map((entity) => line('entity', entity)),
		...facts.map((fact) => line('fact', fact, factHash(fact))),
		...questions.map((question) => line('question', question, questionHash(question))),
	]
}

export type ParsedLine =
	{ ok: true; type: 'entity'; item: EntityItem } | { ok: true; type: 'fact'; item: FactItem } | { ok: true; type: 'question'; item: Question } | { ok: false; problems: string[] }

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const isText = (value: unknown) => typeof value === 'string' && value.trim().length > 0
const isTextList = (value: unknown) => Array.isArray(value) && value.every(isText)
const isOneOf = (value: unknown, values: object) => (Object.values(values) as unknown[]).includes(value)
const areSources = (value: unknown) => Array.isArray(value) && value.every((source) => isRecord(source) && isText(source.url) && isText(source.site))

function entityProblems(e: Record<string, unknown>): string[] {
	const problems: string[] = []
	if (!isOneOf(e.kind, EntityKind)) problems.push('kind: unknown')
	if (!isText(e.id) || !(e.id as string).startsWith(`${String(e.kind)}:`)) problems.push('id: must be <kind>:<id>')
	if (!isText(e.name)) problems.push('name: required')
	if (!isTextList(e.related)) problems.push('related: a list of entity ids')
	return problems
}

function factProblems(f: Record<string, unknown>): string[] {
	const problems: string[] = []
	if (!isText(f.id)) problems.push('id: required')
	if (!isText(f.entity)) problems.push('entity: required')
	// The extract step's own check, so an imported fact passes the same rule as a collected one
	else if (parseExtract({ facts: [f] }, [f.entity as string])?.facts.length !== 1) problems.push('fact: not a valid fact about its entity')
	if (!areSources(f.sources) || !(f.sources as unknown[]).length) problems.push('sources: at least one')
	if (!isText(f.model) || !isText(f.prompt) || !isText(f.createdAt)) problems.push('model, prompt and createdAt: required')
	return problems
}

function questionProblems(q: Record<string, unknown>): string[] {
	const problems = validateBody(q.body)
	if (!isText(q.id) || !isText(q.about) || !isText(q.lang) || !isText(q.createdAt)) problems.push('id, about, lang and createdAt: required')
	if (!isTextList(q.related)) problems.push('related: a list of entity ids')
	const enums: [string, object][] = [
		['domain', Domain],
		['category', QuestionCategory],
		['type', QuestionType],
		['topic', Topic],
		['difficulty', Difficulty],
		['status', QuestionStatus],
		['createdBy', CreatedBy],
	]
	for (const [field, values] of enums) if (!isOneOf(q[field], values)) problems.push(`${field}: unknown`)
	if (typeof q.timeSensitive !== 'boolean') problems.push('timeSensitive: true or false')
	// Same rule as the store: only a question written by hand may have no source
	if (!areSources(q.sources) || (!(q.sources as unknown[]).length && q.createdBy !== CreatedBy.Admin)) problems.push('sources: at least one')
	for (const count of COUNTS) if (!Number.isInteger(q[count]) || (q[count] as number) < 0) problems.push(`${count}: a whole number, 0 or more`)
	return problems
}

const HASH_MISMATCH = 'hash: does not match the item (the file was edited or damaged)'

/** One line of a file, checked; facts and questions come back with the line's (verified) hash */
export function parseLine(text: string): ParsedLine {
	let value: unknown
	try {
		value = JSON.parse(text)
	} catch {
		return { ok: false, problems: ['not JSON'] }
	}
	if (!isRecord(value)) return { ok: false, problems: ['not an object'] }
	const { v, type, hash, item } = value
	if (v !== TRANSFER_VERSION) return { ok: false, problems: [`v: expected ${TRANSFER_VERSION}`] }
	if (!isRecord(item)) return { ok: false, problems: ['item: not an object'] }
	if (type === 'question') {
		// An old question exported by an older script may lack category and type: read it as the store does
		const question = readQuestion(item as unknown as Question)
		const problems = questionProblems(question as unknown as Record<string, unknown>)
		if (!problems.length && hash !== questionHash(question)) problems.push(HASH_MISMATCH)
		return problems.length ? { ok: false, problems } : { ok: true, type, item: { ...question, hash: hash as string } }
	}
	if (type === 'fact') {
		const problems = factProblems(item)
		if (!problems.length && hash !== factHash(item as unknown as FactItem)) problems.push(HASH_MISMATCH)
		return problems.length ? { ok: false, problems } : { ok: true, type, item: { ...(item as unknown as FactItem), hash: hash as string } }
	}
	if (type === 'entity') {
		const problems = entityProblems(item)
		return problems.length ? { ok: false, problems } : { ok: true, type, item: item as unknown as EntityItem }
	}
	return { ok: false, problems: [`type: unknown «${String(type)}»`] }
}

export type MergeDecision = 'add' | 'update' | 'skip' | 'duplicate'

/** What an import compares: an item's id, its fingerprint and when it last changed */
export interface Stamped {
	id: string
	hash: string
	createdAt: string
	updatedAt?: string
}

const changedAt = (item: Stamped) => item.updatedAt ?? item.createdAt

/**
 * What to do with an incoming item, given what the target holds about the same entity. Same id: skip,
 * or update when the incoming copy changed later. Another id with the same fingerprint: the same
 * content generated twice (or copied before), skipped as a duplicate. Otherwise it is new.
 */
export function mergeDecision(held: Stamped[], incoming: Stamped): MergeDecision {
	const same = held.find((item) => item.id === incoming.id)
	if (same) return changedAt(incoming) > changedAt(same) ? 'update' : 'skip'
	return held.some((item) => item.hash === incoming.hash) ? 'duplicate' : 'add'
}

type Tally = Record<TransferType, number>
export interface ImportSummary {
	added: Tally
	updated: Tally
	skipped: Tally
	duplicate: Tally
	/** Lines skipped as the same content as an item already there under another id (`sameAs`, when known) */
	duplicates: { line: number; type: TransferType; id: string; sameAs?: string }[]
	invalid: { line: number; problems: string[] }[]
}

export interface ImportOptions {
	/**
	 * Keep the source stage's play counts on a new question. Off by default: counts measure how a
	 * question plays where it was played, and copying them would rank it on another stage's votes.
	 */
	keepCounts: boolean
	/** Decide and count every line but write nothing: the report of what an import would do */
	dryRun?: boolean
}

const tally = (): Tally => ({ entity: 0, fact: 0, question: 0 })
const withoutCounts = (question: Question): Question => ({ ...question, ...Object.fromEntries(COUNTS.map((count) => [count, 0])) })
const TALLY: Record<MergeDecision, 'added' | 'updated' | 'skipped' | 'duplicate'> = { add: 'added', update: 'updated', skip: 'skipped', duplicate: 'duplicate' }

/** Imports a whole file into a stage's store, line by line, and says what it did */
export async function importLines(text: string, store: BankStore, options: ImportOptions): Promise<ImportSummary> {
	const summary: ImportSummary = { added: tally(), updated: tally(), skipped: tally(), duplicate: tally(), duplicates: [], invalid: [] }
	// Entities this import has seen or put, so a dry run checks references as a real one would
	const known = new Set<string>()
	const hasEntity = async (id: string) => known.has(id) || !!(await store.entity(id))
	// What the target holds per entity, read once, plus what this import adds: a file that repeats
	// itself is caught too, dry run or not. A fingerprint includes its entity, so one entity's items suffice.
	const held = new Map<string, Stamped[]>()
	const heldFor = async (type: 'fact' | 'question', entity: string) => {
		const key = `${type} ${entity}`
		let items = held.get(key)
		if (!items) {
			items =
				type === 'fact'
					? (await store.facts(entity)).map((fact) => ({ ...fact, hash: fact.hash ?? factHash(fact) }))
					: (await store.questions(entity)).map((question) => ({ ...question, hash: question.hash ?? questionHash(question) }))
			held.set(key, items)
		}
		return items
	}
	/** Whether the store took it; a dry run takes everything the decision allowed */
	const write = async (put: () => Promise<boolean>) => options.dryRun || (await put())
	for (const [index, raw] of text.split('\n').entries()) {
		if (!raw.trim()) continue
		const parsed = parseLine(raw)
		if (!parsed.ok) {
			summary.invalid.push({ line: index + 1, problems: parsed.problems })
			continue
		}
		if (parsed.type === 'entity') {
			const entity = parsed.item
			// An entity is identity only and the target may have resolved it already: never overwritten
			const decision = known.has(entity.id) || (await store.entity(entity.id)) ? 'skip' : 'add'
			known.add(entity.id)
			if (decision === 'add') await write(() => store.putEntity(entity).then(() => true))
			summary[TALLY[decision]].entity++
			continue
		}
		const about = parsed.type === 'fact' ? parsed.item.entity : parsed.item.about
		// The soundtrack path files a track under `film:<tmdb id>` without writing an entity row (the
		// game only reads questions by `about`), so its questions may come with no entity at all
		const needsEntity = parsed.type === 'fact' || parsed.item.type !== QuestionType.Soundtrack
		if (needsEntity && !(await hasEntity(about))) {
			summary.invalid.push({ line: index + 1, problems: [`about: entity ${about} is not in the file or the stage`] })
			continue
		}
		const incoming = parsed.item as Stamped
		const target = await heldFor(parsed.type, about)
		let decision = mergeDecision(target, incoming)
		if (decision === 'add' || decision === 'update') {
			let stored: FactItem | Question = parsed.item
			if (parsed.type === 'question') {
				const question = parsed.item
				const existing = target.find((other) => other.id === question.id) as Question
				// A newer copy brings only its status (hidden on the other stage): the content is the same
				// question and the counts are what this stage has played. A new one starts at 0 unless asked.
				stored = decision === 'update' ? { ...existing, status: question.status, updatedAt: question.updatedAt } : options.keepCounts ? question : withoutCounts(question)
			}
			// The store's own guard (the `hash#` item) has the last word: content stored since the read, or
			// held only under its fingerprint (an item the read above did not cover), is a duplicate too
			const wrote = await write(() => (parsed.type === 'fact' ? store.putFact(stored as FactItem) : store.putQuestion(stored as Question)))
			if (!wrote) decision = 'duplicate'
			else if (decision === 'add') target.push(incoming)
		}
		summary[TALLY[decision]][parsed.type]++
		if (decision === 'duplicate') {
			const original = target.find((other) => other.hash === incoming.hash)
			summary.duplicates.push({ line: index + 1, type: parsed.type, id: incoming.id, sameAs: original?.id })
		}
	}
	return summary
}
