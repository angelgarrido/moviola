// The LLM task registry: every model call the question bank makes is one of these tasks, and its
// profile (provider, model, budget, prompt version, output schema) lives here and nowhere else.
// Changing a model is one line and a deploy; a new prompt version is a new file plus one line.

import { type Effort, LlmProviderCode } from './llm/provider.js'
import { CHECK_SCHEMA, EXTRACT_SCHEMA, PLAN_SCHEMA, parseCheck, parseExtract, parsePlan, parseQuotes, parseWrite, QUOTE_SCHEMA, WRITE_SCHEMA } from './outputs.js'

export enum QuizTask {
	Extract = 'extract',
	Plan = 'plan',
	Write = 'write',
	Check = 'check',
	Quote = 'quote',
}

interface TaskProfile<Context, Output> {
	provider: LlmProviderCode
	model: string
	effort: Effort
	maxOutputTokens: number
	timeoutMs: number
	/** File in functions/prompts; its version is part of the name */
	prompt: string
	schema: Record<string, unknown>
	parse(json: unknown, context: Context): Output | null
}

const profile = <C, O>(p: TaskProfile<C, O>) => p

const OPUS = 'claude-opus-5-5'
/** Classifying short facts: a fortieth of Opus's price. To compare with Opus before trusting it (docs/design/question-bank.md). */
const HAIKU = 'claude-haiku-5-5'

export const TASKS = {
	[QuizTask.Extract]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 16000,
		timeoutMs: 120_000,
		prompt: 'extract.v3.md',
		schema: EXTRACT_SCHEMA,
		parse: (json, context: { entities: string[]; knownCount: number }) => parseExtract(json, context.entities, context.knownCount),
	}),
	[QuizTask.Plan]: profile({
		provider: LlmProviderCode.Anthropic,
		model: HAIKU,
		effort: 'low',
		maxOutputTokens: 8000,
		timeoutMs: 60_000,
		prompt: 'plan.v1.md',
		schema: PLAN_SCHEMA,
		parse: (json, factCount: number) => parsePlan(json, factCount),
	}),
	[QuizTask.Write]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'high',
		maxOutputTokens: 16000,
		timeoutMs: 180_000,
		prompt: 'write.v4.md',
		schema: WRITE_SCHEMA,
		parse: (json, factCount: number) => parseWrite(json, factCount),
	}),
	[QuizTask.Check]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 8000,
		timeoutMs: 120_000,
		prompt: 'check.v1.md',
		schema: CHECK_SCHEMA,
		parse: (json, questionCount: number) => parseCheck(json, questionCount),
	}),
	[QuizTask.Quote]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 8000,
		timeoutMs: 120_000,
		prompt: 'quote.v1.md',
		schema: QUOTE_SCHEMA,
		parse: (json, context: { page: string; entities: string[] }) => parseQuotes(json, context.page, context.entities),
	}),
}

/** The search step: Claude's web search on the allowed sites; only the result URLs are kept */
export const SEARCH = { provider: LlmProviderCode.Anthropic, model: OPUS, maxUses: 3, timeoutMs: 60_000 }

export type TaskContext<T extends QuizTask> = Parameters<(typeof TASKS)[T]['parse']>[1]
export type TaskOutput<T extends QuizTask> = NonNullable<ReturnType<(typeof TASKS)[T]['parse']>>
