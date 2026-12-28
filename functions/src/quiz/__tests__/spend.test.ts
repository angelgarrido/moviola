import { describe, expect, it } from 'vitest'
import { costReport } from '../costs'
import { LlmLimitError, limitKind } from '../llm/limits'
import { handlePause, monthSpendUsd, pausedUntilFor, QuizPaused, queueWaiting, stopGate, stopReason } from '../spend'
import { RunStatus } from '../store'
import { memoryStore } from './fakes'

const NOW = new Date('2026-12-27T10:00:00Z')

describe('the cost table in the store', () => {
	it('adds every run to the film (total and last) and to the day, never overwriting', async () => {
		const store = memoryStore()
		await store.putRun({ entity: 'film:578', status: RunStatus.Done, misses: 0, pagesRead: 0, factsFound: 0 })
		await store.recordSpend({ entity: 'film:578', day: '2026-12-27', costUsd: 0.4, questions: 0 })
		await store.recordSpend({ entity: 'film:578', day: '2026-12-27', costUsd: 0.15, questions: 6 })
		await store.recordSpend({ entity: 'film:603', day: '2026-12-26', costUsd: 1, questions: 3 })
		expect(store.data.runs.get('film:578')).toMatchObject({ status: RunStatus.Done, lastCostUsd: 0.15 })
		expect(store.data.runs.get('film:578')?.costUsd).toBeCloseTo(0.55)
		await store.reserveDailySlot('2026-12-27', 10)
		const days = await store.days('2026-12-26', '2026-12-27')
		expect(days.map((d) => d.day)).toEqual(['2026-12-26', '2026-12-27'])
		expect(days[1]).toMatchObject({ used: 1, questions: 6 })
		expect(days[1].costUsd).toBeCloseTo(0.55)
		expect(await store.days('2026-12-27', '2026-12-27')).toHaveLength(1)
	})
})

describe('the monthly budget and the pause', () => {
	it("sums only this month's days", async () => {
		const store = memoryStore()
		await store.recordSpend({ entity: 'a', day: '2026-11-30', costUsd: 50, questions: 0 })
		await store.recordSpend({ entity: 'a', day: '2026-12-01', costUsd: 20, questions: 0 })
		await store.recordSpend({ entity: 'a', day: '2026-12-27', costUsd: 5, questions: 0 })
		expect(await monthSpendUsd(store, NOW)).toBe(25)
	})

	it.each([
		['under budget, not paused', { monthlyBudgetUsd: 150 }, 149.99, null],
		['budget reached', { monthlyBudgetUsd: 150 }, 150, 'budget'],
		['paused until later', { monthlyBudgetUsd: 150, pausedUntil: '2026-12-28T00:00:00.000Z' }, 0, 'limit'],
		['a pause that is over', { monthlyBudgetUsd: 150, pausedUntil: '2026-12-27T00:00:00.000Z' }, 0, null],
	] as const)('%s', (_, settings, spent, reason) => {
		expect(stopReason(settings, spent, NOW)).toBe(reason)
	})

	it('a rate limit pauses until tomorrow, a credit or spend limit until the first of next month', () => {
		expect(pausedUntilFor('rate', NOW)).toBe('2026-12-28T00:00:00.000Z')
		expect(pausedUntilFor('credit', NOW)).toBe('2027-01-01T00:00:00.000Z')
	})

	it('the gate reads the month once per invocation and the pause on every call', async () => {
		const store = memoryStore({ monthlyBudgetUsd: 10 })
		const gate = stopGate(store, () => NOW)
		expect(await gate()).toBeNull()
		await store.recordSpend({ entity: 'a', day: '2026-12-27', costUsd: 10, questions: 0 })
		expect(await gate()).toBeNull() // the month's total is cached
		await store.setPausedUntil('2026-12-28T00:00:00.000Z')
		expect(await gate()).toBe('limit')
		// quiz:resume clears the pause; a new invocation then sees the budget
		await store.setPausedUntil(null)
		expect((await store.settings()).pausedUntil).toBeUndefined()
		expect(await stopGate(store, () => NOW)()).toBe('budget')
	})

	it('a limit error pauses the bank and reads as `limit`; a stop reads as itself; anything else is not handled', async () => {
		const store = memoryStore()
		expect(await handlePause(new LlmLimitError('credit', 'credit balance is too low'), store, NOW)).toBe('limit')
		expect((await store.settings()).pausedUntil).toBe('2027-01-01T00:00:00.000Z')
		expect(await handlePause(new QuizPaused('budget'), store, NOW)).toBe('budget')
		expect(await handlePause(new Error('boom'), store, NOW)).toBeNull()
	})
})

describe('which provider errors are a limit', () => {
	it.each([
		[400, 'Your credit balance is too low to access the Anthropic API.', 'credit'],
		[403, 'You have reached your specified API usage limits.', 'credit'],
		[429, 'This request would exceed your organization’s spend limit.', 'credit'],
		[400, 'Your workspace has reached its billing limit', 'credit'],
		[429, "This request would exceed your organization's daily rate limit of 1,000,000 input tokens per day", 'rate'],
		[429, 'Number of request tokens has exceeded your per-minute rate limit', null],
		[400, 'max_tokens: must be at least 1', null],
		[500, 'Internal server error', null],
		[undefined, 'Connection error.', null],
	] as const)('%s %s', (status, message, kind) => {
		expect(limitKind(status, message)).toBe(kind)
	})
})

describe('the nightly job', () => {
	it('queues the waiting runs, up to the daily cap', async () => {
		const store = memoryStore({ dailyCap: 1 })
		await store.putRun({ entity: 'film:1', status: RunStatus.Waiting, misses: 0, pagesRead: 0, factsFound: 0 })
		await store.putRun({ entity: 'film:2', status: RunStatus.Waiting, misses: 0, pagesRead: 0, factsFound: 0 })
		const queued: string[] = []
		expect(await queueWaiting({ store, now: () => NOW, queue: async (job) => void queued.push(job.entity) })).toEqual({ queued: 1 })
		expect(queued).toEqual(['film:1'])
	})

	it.each([
		['the budget is spent', { monthlyBudgetUsd: 1 }, 'budget'],
		['the bank is paused', { pausedUntil: '2027-01-01T00:00:00.000Z' }, 'limit'],
		['the kill switch is off', { aiEnabled: false }, 'disabled'],
	] as const)('queues nothing when %s', async (_, settings, reason) => {
		const store = memoryStore(settings)
		await store.recordSpend({ entity: 'a', day: '2026-12-02', costUsd: 1, questions: 0 })
		await store.putRun({ entity: 'film:1', status: RunStatus.Waiting, misses: 0, pagesRead: 0, factsFound: 0 })
		const queued: string[] = []
		expect(await queueWaiting({ store, now: () => NOW, queue: async (job) => void queued.push(job.entity) })).toEqual({ queued: 0, stopped: reason })
		expect(queued).toEqual([])
	})
})

describe('the cost report', () => {
	it('prints each day, the averages and the month against the budget', () => {
		const days = [
			{ day: '2026-12-26', used: 100, costUsd: 56.36, questions: 400 },
			{ day: '2026-12-27', used: 0, costUsd: 0, questions: 0 },
		]
		expect(costReport(days, { monthlyBudgetUsd: 150 }, 120.5, NOW)).toEqual([
			'day         entities   dollars  $/entity  questions',
			'2026-12-26       100     56.36      0.56        400',
			'2026-12-27         0      0.00         -          0',
			'per entity: $0.56   per question: $0.14',
			'month 2026-12: $120.50 of $150.00 (80%), running',
		])
	})

	it('says when the bank is paused or the budget spent, and leaves out averages it cannot compute', () => {
		expect(costReport([], { monthlyBudgetUsd: 150, pausedUntil: '2027-01-01T00:00:00.000Z' }, 10, NOW).slice(-2)).toEqual([
			'per entity: -   per question: -',
			'month 2026-12: $10.00 of $150.00 (7%), paused until 2027-01-01T00:00:00.000Z',
		])
		expect(costReport([], { monthlyBudgetUsd: 150 }, 150, NOW).at(-1)).toBe('month 2026-12: $150.00 of $150.00 (100%), budget spent')
	})
})
