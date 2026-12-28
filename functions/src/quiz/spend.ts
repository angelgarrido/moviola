// The monthly budget and the pause. Every run books its cost on the day (store.recordSpend); before each
// model call the router asks whether the month's total has reached the budget, or whether a provider
// limit paused the bank (`pausedUntil`). Either way the job stops early, the film is left waiting with its
// misses and rest untouched, and the nightly job queues it again once the month (or the pause) is over.

import type { CollectJob } from './collect.js'
import { type LimitKind, LlmLimitError } from './llm/limits.js'
import { type BankSettings, type BankStore, RunStatus } from './store.js'

export type StopReason = 'budget' | 'limit'

/** Thrown by the router when calls are stopped; caught where a job ends (collect.ts, write.ts) */
export class QuizPaused extends Error {
	constructor(readonly outcome: StopReason) {
		super(`quiz paused: ${outcome}`)
		this.name = 'QuizPaused'
	}
}

export const dayOf = (date: Date) => date.toISOString().slice(0, 10)

const monthStart = (date: Date) => `${date.toISOString().slice(0, 7)}-01`

export async function monthSpendUsd(store: Pick<BankStore, 'days'>, now: Date): Promise<number> {
	return (await store.days(monthStart(now), dayOf(now))).reduce((sum, day) => sum + day.costUsd, 0)
}

export function stopReason(settings: Pick<BankSettings, 'monthlyBudgetUsd' | 'pausedUntil'>, monthSpend: number, now: Date): StopReason | null {
	if (settings.pausedUntil && settings.pausedUntil > now.toISOString()) return 'limit'
	return monthSpend >= settings.monthlyBudgetUsd ? 'budget' : null
}

/** A daily rate limit is over tomorrow; a credit or spend limit when the owner resets it, about the 1st */
export function pausedUntilFor(kind: LimitKind, now: Date): string {
	const until = kind === 'rate' ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
	return new Date(until).toISOString()
}

/**
 * The router's gate for one invocation: the month's total is read once (a Lambda handles one message at
 * a time, so a run may overshoot by its own cost), the settings on every call so a pause stops the next one.
 */
export function stopGate(store: Pick<BankStore, 'settings' | 'days'>, now: () => Date): () => Promise<StopReason | null> {
	let month: Promise<number> | null = null
	return async () => {
		month ??= monthSpendUsd(store, now())
		return stopReason(await store.settings(), await month, now())
	}
}

/** What a stopped job reports; a provider limit also pauses the bank so the other jobs stop calling. null: not a stop. */
export async function handlePause(error: unknown, store: Pick<BankStore, 'setPausedUntil'>, now: Date): Promise<StopReason | null> {
	if (error instanceof QuizPaused) return error.outcome
	if (!(error instanceof LlmLimitError)) return null
	const until = pausedUntilFor(error.kind, now)
	await store.setPausedUntil(until)
	console.error(JSON.stringify({ llm: 'limit', kind: error.kind, pausedUntil: until, message: error.message.slice(0, 300) }))
	return 'limit'
}

/** A stopped job leaves its film waiting, as it was otherwise, for the nightly job */
export async function leaveWaiting(store: Pick<BankStore, 'run' | 'putRun'>, entity: string): Promise<void> {
	const run = await store.run(entity)
	await store.putRun({ entity, misses: 0, pagesRead: 0, factsFound: 0, ...run, status: RunStatus.Waiting })
}

/** The nightly job: the films that waited go back in the queue, as many as today's cap, unless calls are stopped */
export async function queueWaiting(deps: { store: BankStore; now(): Date; queue(job: CollectJob): Promise<void> }): Promise<{ queued: number; stopped?: StopReason | 'disabled' }> {
	const settings = await deps.store.settings()
	if (!settings.aiEnabled) return { queued: 0, stopped: 'disabled' }
	const stopped = stopReason(settings, await monthSpendUsd(deps.store, deps.now()), deps.now())
	if (stopped) return { queued: 0, stopped }
	const runs = await deps.store.waitingRuns(settings.dailyCap)
	for (const run of runs) await deps.queue({ entity: run.entity, trigger: 'nightly' })
	return { queued: runs.length }
}
