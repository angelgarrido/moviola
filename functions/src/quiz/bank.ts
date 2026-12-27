// What a game gets from the bank: the stored questions about its films (and the people and sagas
// behind them), and the films that need more queued for the pipeline. The game never waits for it.

import { EntityKind, QuestionStatus, type Question } from './model.js'
import type { CollectJob } from './collect.js'
import { RunStatus, type BankStore } from './store.js'

/** A queued film isn't queued again for this long, in case its message is still on its way */
const REQUEUE_AFTER_MS = 24 * 60 * 60 * 1000

export interface BankDeps {
	store: BankStore
	queueCollect(job: CollectJob): Promise<void>
	now(): Date
}

export async function questionsForFilms(tmdbIds: number[], deps: BankDeps): Promise<{ questions: Question[]; queued: number }> {
	const films = [...new Set(tmdbIds.filter((id) => Number.isInteger(id) && id > 0))].map((id) => `film:${id}`)
	const settings = await deps.store.settings()
	const now = deps.now()
	const questions = new Map<string, Question>()
	const short: { entity: string; count: number }[] = []
	for (const film of films) {
		const entity = await deps.store.entity(film)
		for (const about of [film, ...(entity?.related ?? [])]) {
			for (const q of await deps.store.questions(about)) if (q.status === QuestionStatus.Active) questions.set(q.id, q)
		}
		const count = [...questions.values()].filter((q) => q.about === film).length
		if (count >= (settings.targets[EntityKind.Film] ?? Infinity)) continue
		const run = await deps.store.run(film)
		if (run?.exhaustedUntil && run.exhaustedUntil > now.toISOString()) continue
		if (run?.status === RunStatus.Waiting) continue
		if (run?.status === RunStatus.Queued && run.queuedAt && now.getTime() - Date.parse(run.queuedAt) < REQUEUE_AFTER_MS) continue
		short.push({ entity: film, count })
	}
	const toQueue = short.sort((a, b) => a.count - b.count).slice(0, settings.perGame)
	for (const { entity } of toQueue) {
		const run = await deps.store.run(entity)
		await deps.store.putRun({ entity, misses: 0, pagesRead: 0, factsFound: 0, ...run, status: RunStatus.Queued, queuedAt: now.toISOString() })
		await deps.queueCollect({ entity, trigger: 'game' })
	}
	return { questions: [...questions.values()], queued: toQueue.length }
}
