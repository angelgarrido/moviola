import { describe, expect, it, vi } from 'vitest'
import type { LlmProvider, LlmRequest } from '../llm/provider'
import { type RouterDeps, runTask } from '../router'
import { QuizTask, TASKS } from '../tasks'

const prompt = 'Sistema {{lang}}\n<!-- user -->\nPágina: {{page}}\nEntidades: {{entities}}'

function deps(reply: unknown, enabled = true): RouterDeps & { requests: LlmRequest[] } {
	const requests: LlmRequest[] = []
	const provider: LlmProvider = {
		complete: vi.fn(async (request: LlmRequest) => {
			requests.push(request)
			return reply === null ? null : { json: reply, stopReason: 'end_turn', inputTokens: 10, outputTokens: 5 }
		}),
		search: vi.fn(async () => []),
	}
	return { requests, providers: { anthropic: provider }, loadPrompt: () => prompt, aiEnabled: async () => enabled }
}

const input = { lang: 'es', page: 'texto', entities: 'film-1' }

describe('the LLM router', () => {
	it('every task names a provider, a model, a versioned prompt file and a budget; callers never choose them', () => {
		for (const task of Object.values(QuizTask)) {
			const profile = TASKS[task]
			expect(profile.model).toBeTruthy()
			expect(profile.prompt).toMatch(new RegExp(`^${task}\\.v\\d+\\.md$`))
			expect(profile.maxOutputTokens).toBeGreaterThan(0)
			expect(profile.timeoutMs).toBeGreaterThan(0)
		}
	})

	it('renders the task prompt, calls its provider with its profile and returns the parsed output with the model and prompt that made it', async () => {
		const d = deps({ facts: [{ about: 'film-1', statement: 'Un dato.', topic: 'trivia', interest: 3, refersTo: '', timeSensitive: false, citesSite: '' }] })
		const result = await runTask(QuizTask.Extract, input, d, { entities: ['film-1'], knownCount: 0 })
		expect(result).toMatchObject({ ok: true, model: TASKS.extract.model, prompt: TASKS.extract.prompt })
		expect(result.ok && result.output.facts).toHaveLength(1)
		expect(d.requests[0]).toMatchObject({ model: TASKS.extract.model, system: 'Sistema es', user: 'Página: texto\nEntidades: film-1', maxOutputTokens: TASKS.extract.maxOutputTokens })
		expect(d.requests[0].schema).toBeTruthy()
	})

	it('with AI switched off it calls no provider at all', async () => {
		const d = deps({ facts: [] }, false)
		expect(await runTask(QuizTask.Extract, input, d, { entities: ['film-1'], knownCount: 0 })).toEqual({ ok: false, reason: 'disabled' })
		expect(d.requests).toHaveLength(0)
	})

	it('a provider failure and an unreadable output are failures with their reason, never a throw', async () => {
		expect(await runTask(QuizTask.Extract, input, deps(null), { entities: ['film-1'], knownCount: 0 })).toEqual({ ok: false, reason: 'provider' })
		expect(await runTask(QuizTask.Extract, input, deps('nada'), { entities: ['film-1'], knownCount: 0 })).toMatchObject({ ok: false, reason: 'invalid' })
	})
})
