// Runs a task from the registry: checks the kill switch, renders the task's prompt, calls its provider
// with its profile and checks the answer. Callers name the task and give its input; they never choose
// a model, a budget or a prompt.

import type { LlmProvider, LlmProviderCode } from './llm/provider.js'
import { renderPrompt } from './prompts.js'
import { QuizPaused, type StopReason } from './spend.js'
import { type QuizTask, TASKS, type TaskContext, type TaskOutput } from './tasks.js'

export interface RouterDeps {
	providers: Partial<Record<LlmProviderCode, LlmProvider>>
	/** The text of a prompt file */
	loadPrompt(file: string): string
	/** The kill switch, read before every call so turning it off stops the next one */
	aiEnabled(): Promise<boolean>
	/** Why calls are stopped (the month's budget reached, or a provider limit paused the bank); null when they may go on. Absent: never stopped. */
	stopped?(): Promise<StopReason | null>
}

/** Throws QuizPaused when calls are stopped; the job ends there and leaves its film waiting (spend.ts) */
export async function checkStopped(deps: Pick<RouterDeps, 'stopped'>): Promise<void> {
	const reason = (await deps.stopped?.()) ?? null
	if (reason) throw new QuizPaused(reason)
}

export type TaskResult<T extends QuizTask> =
	| { ok: true; output: TaskOutput<T>; model: string; prompt: string; inputTokens: number; outputTokens: number }
	| { ok: false; reason: 'disabled' | 'provider' }
	| { ok: false; reason: 'invalid'; detail: string }

export async function runTask<T extends QuizTask>(task: T, vars: Record<string, string>, deps: RouterDeps, context: TaskContext<T>): Promise<TaskResult<T>> {
	if (!(await deps.aiEnabled())) return { ok: false, reason: 'disabled' }
	await checkStopped(deps)
	const profile = TASKS[task]
	const provider = deps.providers[profile.provider]
	if (!provider) return { ok: false, reason: 'provider' }
	const { system, user } = renderPrompt(deps.loadPrompt(profile.prompt), vars)
	const response = await provider.complete({
		model: profile.model,
		system,
		user,
		maxOutputTokens: profile.maxOutputTokens,
		effort: profile.effort,
		timeoutMs: profile.timeoutMs,
		schema: profile.schema,
	})
	if (!response) return { ok: false, reason: 'provider' }
	const output = (profile.parse as (json: unknown, context: TaskContext<T>) => TaskOutput<T> | null)(response.json, context)
	if (!output) return { ok: false, reason: 'invalid', detail: `${task} answer does not follow its schema` }
	return { ok: true, output, model: profile.model, prompt: profile.prompt, inputTokens: response.inputTokens, outputTokens: response.outputTokens }
}
