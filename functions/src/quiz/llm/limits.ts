// The provider errors that mean "no more calls for a while": the account is out of credit or over a spend
// limit (until the owner tops it up, about monthly), or over a daily rate limit (until tomorrow). Retrying
// them only fills the dead-letter queue, so the provider throws LlmLimitError and the pipeline pauses
// (spend.ts). A per-minute 429 is not one of them: the SDK already retries it, and a run that still fails
// is an ordinary failure that SQS retries.

export type LimitKind = 'credit' | 'rate'

export class LlmLimitError extends Error {
	constructor(
		readonly kind: LimitKind,
		message: string,
	) {
		super(message)
		this.name = 'LlmLimitError'
	}
}

/** Anthropic's wording, matched loosely: the status alone can't tell a spend limit from a bad request */
const CREDIT = /credit balance|spend(ing)? limit|billing|usage limit/i
const DAILY = /per day|daily/i

export function limitKind(status: number | undefined, message: string): LimitKind | null {
	if (status === undefined || status >= 500) return null
	if (CREDIT.test(message)) return 'credit'
	if (status === 429 && DAILY.test(message)) return 'rate'
	return null
}
