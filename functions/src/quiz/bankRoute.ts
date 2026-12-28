// Wiring for the API's bank routes: the real table and queue behind questionsForFilms (bank.ts), the
// questions cut down to what the lightning round plays (forGame.ts), and the phones' votes (votes.ts).

import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { Resource } from 'sst'
import { questionsForFilms } from './bank.js'
import { dynamoStore } from './dynamoStore.js'
import { emojiPlots, type GameEmojiPlot, type GameQuestion, gameQuestions } from './forGame.js'
import type { BankStore } from './store.js'
import { applyVotes, type VoteCounts } from './votes.js'
import { withYearHints } from './yearEvents.js'

let store: BankStore | null = null
let sqs: SQSClient | null = null

const bankStore = () => (store ??= dynamoStore(Resource.Data.name))

/**
 * `emojis`: the films' plots in emojis, for the screen's «Emojis» turn clue (apart: they are no lightning question).
 * `yearHints`: the events of the `years` asked for, for the round's generated year questions; the bank's own
 * year questions carry theirs. A call with no films only reads the hints.
 */
export async function bankQuestions(tmdbIds: number[], years: number[]): Promise<{ questions: GameQuestion[]; emojis: GameEmojiPlot[]; queued: number; yearHints: Record<number, string[]> }> {
	if (!tmdbIds.length) return { emojis: [], queued: 0, ...(await withYearHints([], years, bankStore())) }
	sqs ??= new SQSClient({})
	const queue = sqs
	const { questions, queued } = await questionsForFilms(tmdbIds, {
		store: bankStore(),
		queueCollect: (job) => queue.send(new SendMessageCommand({ QueueUrl: Resource.QuizCollectQueue.url, MessageBody: JSON.stringify(job) })).then(() => undefined),
		now: () => new Date(),
	})
	const hinted = await withYearHints(await gameQuestions(questions, bankStore()), years, bankStore())
	return { ...hinted, emojis: emojiPlots(questions), queued }
}

export const bankVotes = (votes: VoteCounts[]) => applyVotes(votes, bankStore())
