// The only door to a model. Workers name a task (tasks.ts); the task's profile names the provider and
// the model; only the files in this folder know a vendor. A new provider is a new implementation of
// this port and one line in the registry.

export enum LlmProviderCode {
	Anthropic = 'anthropic',
}

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface LlmRequest {
	model: string
	system: string
	user: string
	maxOutputTokens: number
	effort: Effort
	timeoutMs: number
	/** JSON Schema the answer must follow (structured output) */
	schema?: Record<string, unknown>
}

export interface LlmResponse {
	/** The answer, parsed from JSON when a schema was given; the plain text otherwise */
	json: unknown
	stopReason: string
	inputTokens: number
	outputTokens: number
}

export interface SearchRequest {
	model: string
	query: string
	/** Only pages from these sites come back, so results are real pages and never remembered URLs */
	allowedDomains: string[]
	maxUses: number
	timeoutMs: number
}

export interface SearchHit {
	url: string
	title: string
}

export interface LlmProvider {
	/**
	 * null on a transport failure, a timeout or a refusal; a configuration fault throws when the provider is
	 * built; an account limit (no credit, a spend limit) throws LlmLimitError (limits.ts), and so does search
	 */
	complete(request: LlmRequest): Promise<LlmResponse | null>
	/** The pages a web search found, never the model's own text; null on failure */
	search(request: SearchRequest): Promise<SearchHit[] | null>
}
