// Claude through Anthropic's API. The only file that knows this vendor (see provider.ts).

import Anthropic from '@anthropic-ai/sdk'
import { refusedDomains } from '../sites.js'
import { LlmLimitError, limitKind } from './limits.js'
import type { LlmProvider, LlmRequest, LlmResponse, SearchHit, SearchRequest } from './provider.js'

/** One line per failed call, so a failure shows in the logs instead of looking like an empty answer. Never the key. */
function logFailure(call: string, error: InstanceType<typeof Anthropic.APIError>) {
	console.error(JSON.stringify({ llm: call, status: error.status, type: error.name, message: error.message.slice(0, 300), requestId: error.requestID }))
}

/** Out of credit, over a spend limit or a daily rate limit: thrown, so the pipeline pauses instead of retrying (limits.ts) */
function throwIfLimit(error: InstanceType<typeof Anthropic.APIError>) {
	const kind = limitKind(error.status, error.message)
	if (kind) throw new LlmLimitError(kind, error.message)
}

/** On a refusal, Anthropic picks the fallback model by the refusal's category */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'

export function anthropicProvider(apiKey: string): LlmProvider {
	// No key, no provider: a task on this provider fails closed instead of sending an unauthenticated call
	if (!apiKey) throw new Error('Anthropic API key missing')
	const client = new Anthropic({ apiKey })

	return {
		async complete(request: LlmRequest): Promise<LlmResponse | null> {
			try {
				const message = await client.beta.messages.create(
					{
						model: request.model,
						max_tokens: request.maxOutputTokens,
						system: request.system,
						messages: [{ role: 'user', content: request.user }],
						output_config: { effort: request.effort, ...(request.schema ? { format: { type: 'json_schema', schema: request.schema } } : {}) },
						betas: [FALLBACK_BETA],
						fallbacks: 'default',
					},
					{ timeout: request.timeoutMs },
				)
				// The whole chain declined: nothing to read
				if (message.stop_reason === 'refusal') {
					console.error(JSON.stringify({ llm: 'complete', refusal: message.stop_details?.category ?? null }))
					return null
				}
				const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
				let json: unknown = text
				if (request.schema) {
					try {
						json = JSON.parse(text)
					} catch {
						json = null // cut off by max_tokens, most likely; the router reports it as invalid
					}
				}
				return { json, stopReason: message.stop_reason ?? '', inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens }
			} catch (error) {
				if (error instanceof Anthropic.APIError) {
					throwIfLimit(error)
					logFailure('complete', error)
					return null
				}
				throw error
			}
		},

		async search(request: SearchRequest): Promise<SearchHit[] | null> {
			return searchOnce(request, true)
		},
	}

	/** One web search; `retry` allows one more try without the domains the API refused */
	async function searchOnce(request: SearchRequest, retry: boolean): Promise<SearchHit[] | null> {
		try {
			const message = await client.messages.create(
				{
					model: request.model,
					max_tokens: 4000,
					output_config: { effort: 'low' },
					tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: request.maxUses, allowed_domains: request.allowedDomains }],
					messages: [{ role: 'user', content: `Search the web for: ${request.query}\nOnly search; there is no need to answer.` }],
				},
				{ timeout: request.timeoutMs },
			)
			const hits: SearchHit[] = []
			for (const block of message.content) {
				// A failed search is an error object instead of a list: skip it
				if (block.type !== 'web_search_tool_result' || !Array.isArray(block.content)) continue
				for (const result of block.content) hits.push({ url: result.url, title: result.title })
			}
			return hits
		} catch (error) {
			if (error instanceof Anthropic.APIError) {
				throwIfLimit(error)
				// One refused site fails the whole search: try once more without the ones it names
				const refused = refusedDomains(error.message)
				const rest = request.allowedDomains.filter((domain) => !refused.includes(domain))
				if (retry && refused.length && rest.length) {
					console.error(JSON.stringify({ llm: 'search', dropped: refused }))
					return searchOnce({ ...request, allowedDomains: rest }, false)
				}
				logFailure('search', error)
				return null
			}
			throw error
		}
	}
}
