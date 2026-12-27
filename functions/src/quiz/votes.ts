// The phones' votes on the bank's questions, as the screen counts them over a lightning round and sends
// them at its end. They are anonymous: only counts arrive. Each question's counts are added atomically,
// and a question that plays badly enough is hidden (shouldRetire in ranking.ts).

import { shouldRetire } from './ranking.js'
import type { BankStore } from './store.js'

export interface VoteCounts {
	id: string
	/** The TMDB id of the film the question is about, which is where the question is stored */
	film: number
	shown: number
	likes: number
	dislikes: number
	wrong: number
}

/** A round has five questions; a few more leave room without letting one request touch many */
const MAX_QUESTIONS = 20
/** More reactions than a room could have phones is not a real round */
const MAX_REACTIONS = 30
const ID = /^[A-Za-z0-9_-]{1,64}$/

const count = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max

/** The counts in a request body, or null when anything in it is off: all or nothing */
export function parseVotes(body: unknown): VoteCounts[] | null {
	const votes = (body as { votes?: unknown } | null)?.votes
	if (!Array.isArray(votes) || votes.length > MAX_QUESTIONS) return null
	const out: VoteCounts[] = []
	for (const vote of votes as Record<string, unknown>[]) {
		if (typeof vote?.id !== 'string' || !ID.test(vote.id) || out.some((other) => other.id === vote.id)) return null
		if (!Number.isInteger(vote.film) || (vote.film as number) <= 0) return null
		// A question is shown at most once a game, so once a round
		if (!count(vote.shown, 1) || !count(vote.likes, MAX_REACTIONS) || !count(vote.dislikes, MAX_REACTIONS) || !count(vote.wrong, MAX_REACTIONS)) return null
		out.push({ id: vote.id, film: vote.film as number, shown: vote.shown, likes: vote.likes, dislikes: vote.dislikes, wrong: vote.wrong })
	}
	return out
}

/** A round's votes added to a question in one atomic step; the condition keeps it from creating a stray item */
export function voteUpdate(table: string, about: string, votes: VoteCounts) {
	return {
		TableName: table,
		Key: { pk: `entity#${about}`, sk: `q#${votes.id}` },
		UpdateExpression: 'ADD shown :shown, likes :likes, dislikes :dislikes, wrong :wrong',
		ConditionExpression: 'attribute_exists(pk)',
		ExpressionAttributeValues: { ':shown': votes.shown, ':likes': votes.likes, ':dislikes': votes.dislikes, ':wrong': votes.wrong },
		ReturnValues: 'ALL_NEW' as const,
	}
}

export async function applyVotes(votes: VoteCounts[], store: BankStore): Promise<void> {
	for (const vote of votes) {
		const about = `film:${vote.film}`
		const after = await store.addVotes(about, vote)
		if (after && shouldRetire(after)) await store.hideQuestion(about, vote.id)
	}
}
