// Wiring for the API's bank routes: the real table and queue behind questionsForFilms (bank.ts), the
// questions cut down to what the lightning round plays (forGame.ts), and the phones' votes (votes.ts).

import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { Resource } from 'sst'
import { questionsForFilms } from './bank.js'
import { dynamoStore, scanTurnContent } from './dynamoStore.js'
import { type ContentFilms, contentFilmIds, curiosities, emojiPlots, type GameCuriosity, type GameEmojiPlot, type GameQuestion, gameQuestions } from './forGame.js'
import type { YearEvent } from './outputs.js'
import type { BankStore } from './store.js'
import { applyVotes, type VoteCounts } from './votes.js'
import { withYearHints } from './yearEvents.js'

let store: BankStore | null = null
let sqs: SQSClient | null = null

const bankStore = () => (store ??= dynamoStore(Resource.Data.name))

/**
 * `emojis` and `curiosities`: the films' plots in emojis and the questions to guess them from, for the
 * screen's «Emojis» and «Curiosidades» turns (apart: they are no lightning question).
 * `yearHints`: the events of the `years` asked for, for the round's generated year questions; the bank's own
 * year questions carry theirs. A call with no films only reads the hints.
 */
export async function bankQuestions(
	tmdbIds: number[],
	years: number[],
): Promise<{ questions: GameQuestion[]; emojis: GameEmojiPlot[]; curiosities: GameCuriosity[]; queued: number; yearHints: Record<number, YearEvent[]> }> {
	if (!tmdbIds.length) return { emojis: [], curiosities: [], queued: 0, ...(await withYearHints([], years, bankStore())) }
	sqs ??= new SQSClient({})
	const queue = sqs
	const { questions, queued } = await questionsForFilms(tmdbIds, {
		store: bankStore(),
		queueCollect: (job) => queue.send(new SendMessageCommand({ QueueUrl: Resource.QuizCollectQueue.url, MessageBody: JSON.stringify(job) })).then(() => undefined),
		now: () => new Date(),
	})
	const hinted = await withYearHints(await gameQuestions(questions, bankStore()), years, bankStore())
	return { ...hinted, emojis: emojiPlots(questions), curiosities: curiosities(questions), queued }
}

export const bankVotes = (votes: VoteCounts[]) => applyVotes(votes, bankStore())

/** Questions are added when a film's write run ends, so a list some minutes old is good enough */
const CONTENT_FILMS_TTL_MS = 10 * 60 * 1000
let contentFilmsCache: { at: number; films: Promise<ContentFilms> } | null = null

/** The films with content for each looked-up turn kind, kept for a while in the warm Lambda: each lookup scans the table */
export function contentFilms(): Promise<ContentFilms> {
	if (!contentFilmsCache || Date.now() - contentFilmsCache.at > CONTENT_FILMS_TTL_MS) {
		const films = scanTurnContent(Resource.Data.name).then(contentFilmIds)
		// A failed scan is not kept: the next screen asks again
		films.catch(() => {
			contentFilmsCache = null
		})
		contentFilmsCache = { at: Date.now(), films }
	}
	return contentFilmsCache.films
}
