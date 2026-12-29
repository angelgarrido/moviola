// In-memory stand-ins for the bank's ports, for the pipeline tests. Deterministic: fixed clock, counted ids.

import { type AdminStore, readFeedbackRow } from '../admin'
import { factHash, questionHash } from '../fingerprint'
import type { LlmProvider, LlmRequest, SearchHit, SearchRequest } from '../llm/provider'
import { type Question, QuestionStatus } from '../model'
import { type BankSettings, type BankStore, type DayItem, DEFAULT_SETTINGS, type EmojiAttemptItem, type EntityItem, type FactItem, type RunItem, type SourceItem, type YearEventsItem } from '../store'

export function memoryStore(settings: Partial<BankSettings> = {}): BankStore & {
	data: {
		entities: Map<string, EntityItem>
		runs: Map<string, RunItem>
		facts: FactItem[]
		questions: Question[]
		sources: Map<string, SourceItem>
		days: Map<string, number>
		spend: Map<string, Omit<DayItem, 'day' | 'used'>>
		hashes: Map<string, string>
		years: Map<number, YearEventsItem>
		emojiAttempts: Map<string, EmojiAttemptItem>
		feedback: Map<string, { shown: number; likes: number; dislikes: number; wrong: number }>
	}
} {
	const data = {
		entities: new Map<string, EntityItem>(),
		runs: new Map<string, RunItem>(),
		facts: [] as FactItem[],
		questions: [] as Question[],
		sources: new Map<string, SourceItem>(),
		days: new Map<string, number>(),
		spend: new Map<string, Omit<DayItem, 'day' | 'used'>>(),
		hashes: new Map<string, string>(),
		years: new Map<number, YearEventsItem>(),
		emojiAttempts: new Map<string, EmojiAttemptItem>(),
		feedback: new Map<string, { shown: number; likes: number; dislikes: number; wrong: number }>(),
	}
	const claim = (key: string, id: string) => {
		const owner = data.hashes.get(key)
		if (owner !== undefined && owner !== id) return false
		data.hashes.set(key, id)
		return true
	}
	const current: Partial<BankSettings> = { ...settings }
	return {
		data,
		settings: async () => ({ ...DEFAULT_SETTINGS, ...current }),
		setPausedUntil: async (until) => {
			if (until) current.pausedUntil = until
			else delete current.pausedUntil
		},
		reserveDailySlot: async (day, cap) => {
			const used = data.days.get(day) ?? 0
			if (used >= cap) return false
			data.days.set(day, used + 1)
			return true
		},
		entity: async (id) => data.entities.get(id) ?? null,
		putEntity: async (entity) => void data.entities.set(entity.id, entity),
		run: async (id) => data.runs.get(id) ?? null,
		putRun: async (run) => void data.runs.set(run.entity, run),
		// The two ADDs dynamoStore makes: on the run record (created if missing, as an update does) and on the day
		recordSpend: async ({ entity, day, costUsd, questions }) => {
			const run = data.runs.get(entity) ?? ({ entity } as RunItem)
			data.runs.set(entity, { ...run, costUsd: (run.costUsd ?? 0) + costUsd, lastCostUsd: costUsd })
			const before = data.spend.get(day) ?? { costUsd: 0, questions: 0 }
			data.spend.set(day, { costUsd: before.costUsd + costUsd, questions: before.questions + questions })
		},
		days: async (from, to) =>
			[...new Set([...data.days.keys(), ...data.spend.keys()])]
				.filter((day) => day >= from && day <= to)
				.sort()
				.map((day) => ({ day, used: data.days.get(day) ?? 0, costUsd: 0, questions: 0, ...data.spend.get(day) })),
		facts: async (entity) => data.facts.filter((fact) => fact.entity === entity),
		putFact: async (fact) => {
			// The `hash#` item's condition, as dynamoStore's transaction has it: taken by another id, nothing is written
			if (!claim(`fact#${factHash(fact)}`, fact.id)) return false
			const at = data.facts.findIndex((other) => other.id === fact.id)
			if (at < 0) data.facts.push(fact)
			else data.facts[at] = fact // a put replaces the item with the same key, as DynamoDB does
			return true
		},
		questions: async (entity) => data.questions.filter((question) => question.about === entity),
		putQuestion: async (question) => {
			if (!claim(`question#${questionHash(question)}`, question.id)) return false
			const at = data.questions.findIndex((other) => other.about === question.about && other.id === question.id)
			if (at < 0) data.questions.push(question)
			else data.questions[at] = question // a put replaces the item with the same key, as DynamoDB does
			return true
		},
		addVotes: async (about, votes) => {
			const question = data.questions.find((q) => q.about === about && q.id === votes.id)
			if (!question) return null
			for (const key of ['shown', 'likes', 'dislikes', 'wrong'] as const) question[key] += votes[key]
			return question
		},
		addFeedback: async (kind, film, votes) => {
			const row = data.feedback.get(`${kind}#${film}`) ?? { shown: 0, likes: 0, dislikes: 0, wrong: 0 }
			for (const key of ['shown', 'likes', 'dislikes', 'wrong'] as const) row[key] += votes[key]
			data.feedback.set(`${kind}#${film}`, row)
		},
		hideQuestion: async (about, id) => {
			const question = data.questions.find((q) => q.about === about && q.id === id)
			if (question) question.status = QuestionStatus.Hidden
		},
		source: async (key) => data.sources.get(key) ?? null,
		putSource: async (source) => void data.sources.set(source.key, source),
		waitingRuns: async (limit) => [...data.runs.values()].filter((run) => run.status === 'waiting').slice(0, limit),
		// Keyed by entity and variant, as dynamoStore's `emoji#<variant>` item: a new attempt replaces the old one
		emojiAttempts: async (entity) => [...data.emojiAttempts.values()].filter((attempt) => attempt.entity === entity),
		putEmojiAttempt: async (attempt) => void data.emojiAttempts.set(`${attempt.entity}#${attempt.variant}`, attempt),
		yearEvents: async (year) => data.years.get(year) ?? null,
		putYearEvents: async (item) => void data.years.set(item.year, item),
	}
}

/**
 * The admin page's port over a memoryStore's data, with dynamoStore's adminStore semantics: an edit moves
 * the `hash#` item (refused when another id owns the new content, nothing written then), and a write to a
 * question that is gone fails.
 */
export function memoryAdminStore(store: ReturnType<typeof memoryStore>): AdminStore {
	const { data } = store
	const failed = new Map<string, number>()
	const find = (about: string, id: string) => data.questions.findIndex((q) => q.about === about && q.id === id)
	return {
		scan: async () => ({ questions: [...data.questions], names: Object.fromEntries([...data.entities.values()].map((entity) => [entity.id, entity.name])) }),
		question: async (about, id) => data.questions[find(about, id)] ?? null,
		entity: store.entity,
		facts: store.facts,
		replaceQuestion: async (before, after) => {
			const at = find(before.about, before.id)
			if (at < 0) return 'gone'
			const oldKey = `question#${before.hash ?? questionHash(before)}`
			const newKey = `question#${questionHash(after)}`
			const owner = data.hashes.get(newKey)
			if (owner !== undefined && owner !== after.id) return 'duplicate'
			if (oldKey !== newKey && data.hashes.get(oldKey) === before.id) data.hashes.delete(oldKey)
			data.hashes.set(newKey, after.id)
			data.questions[at] = { ...after, hash: questionHash(after) }
			return 'ok'
		},
		setStatus: async (about, id, status, now) => {
			const at = find(about, id)
			if (at < 0) return false
			data.questions[at] = { ...data.questions[at], status, updatedAt: now }
			return true
		},
		// The rows the game's votes wrote (addFeedback), read as dynamoStore reads them
		feedback: async () => [...data.feedback].map(([sk, counts]) => readFeedbackRow({ pk: 'feedback', sk, ...counts })),
		failedLogins: async (window) => failed.get(window) ?? 0,
		addFailedLogin: async (window) => void failed.set(window, (failed.get(window) ?? 0) + 1),
	}
}

/** A model that answers each task from a script, keyed by the prompt file the request came from */
export function scriptedProvider(answers: {
	byPrompt: (request: LlmRequest) => unknown
	search?: (request: SearchRequest) => SearchHit[] | null
}): LlmProvider & { requests: LlmRequest[]; searches: SearchRequest[] } {
	const requests: LlmRequest[] = []
	const searches: SearchRequest[] = []
	return {
		requests,
		searches,
		complete: async (request) => {
			requests.push(request)
			const json = answers.byPrompt(request)
			return json === undefined ? null : { json, stopReason: 'end_turn', inputTokens: 100, outputTokens: 50 }
		},
		search: async (request) => {
			searches.push(request)
			return answers.search ? answers.search(request) : []
		},
	}
}

export const clock =
	(iso = '2026-12-27T10:00:00Z') =>
	() =>
		new Date(iso)
export function counter(prefix = 'id') {
	let n = 0
	return () => `${prefix}${++n}`
}
