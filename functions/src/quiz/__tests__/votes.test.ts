import { describe, expect, it } from 'vitest'
import { CreatedBy, Difficulty, Domain, type Question, QuestionCategory, QuestionKind, QuestionStatus, QuestionType, Topic } from '../model'
import { applyVotes, feedbackUpdate, parseVotes, voteUpdate } from '../votes'
import { memoryStore } from './fakes'

const question = (id: string, counts: Partial<Question> = {}): Question => ({
	id,
	domain: Domain.Film,
	category: QuestionCategory.Cinema,
	type: QuestionType.Trivia,
	about: 'film:603',
	related: [],
	lang: 'es',
	topic: Topic.Trivia,
	difficulty: Difficulty.Medium,
	timeSensitive: false,
	status: QuestionStatus.Active,
	createdBy: CreatedBy.Pipeline,
	createdAt: '',
	body: { kind: QuestionKind.TrueFalse, text: id, answer: true },
	sources: [],
	shown: 0,
	asked: 0,
	correct: 0,
	likes: 0,
	dislikes: 0,
	wrong: 0,
	...counts,
})

const vote = { id: 'q1', film: 603, shown: 1, likes: 2, dislikes: 0, wrong: 1 }

describe('the votes a screen sends', () => {
	it('reads well-formed counts', () => {
		expect(parseVotes({ votes: [vote] })).toEqual([vote])
	})

	it.each([
		['no list', {}],
		['too many questions', { votes: Array.from({ length: 21 }, (_, i) => ({ ...vote, id: `q${i}` })) }],
		['an id that is not one', { votes: [{ ...vote, id: 'q#1 OR x' }] }],
		['no film', { votes: [{ ...vote, film: 0 }] }],
		['a count that is not a whole number', { votes: [{ ...vote, likes: 1.5 }] }],
		['a negative count', { votes: [{ ...vote, dislikes: -1 }] }],
		['more than one showing in a round', { votes: [{ ...vote, shown: 2 }] }],
		['more votes than a room has phones', { votes: [{ ...vote, likes: 31 }] }],
		['the same question twice', { votes: [vote, vote] }],
		["a TMDB turn's feedback under another film than its id names", { votes: [{ ...vote, id: 'tmdb-frame-604' }] }],
	])('refuses %s', (_, body) => {
		expect(parseVotes(body)).toBeNull()
	})
})

describe('adding votes to the bank', () => {
	it('adds the counts to the question', async () => {
		const store = memoryStore()
		await store.putQuestion(question('q1', { shown: 3, likes: 1 }))
		await applyVotes([vote], store)
		expect(store.data.questions[0]).toMatchObject({ shown: 4, likes: 3, dislikes: 0, wrong: 1, status: QuestionStatus.Active })
	})

	it('hides a question once shouldRetire says so, and leaves the others', async () => {
		const store = memoryStore()
		await store.putQuestion(question('q1', { wrong: 1 }))
		await store.putQuestion(question('q2'))
		await applyVotes([vote, { ...vote, id: 'q2', wrong: 0 }], store)
		expect(store.data.questions.map((q) => q.status)).toEqual([QuestionStatus.Hidden, QuestionStatus.Active])
	})

	it('ignores a question that is not in the bank', async () => {
		const store = memoryStore()
		await applyVotes([vote], store)
		expect(store.data.questions).toEqual([])
	})
})

describe('votes on what the game built from TMDB (a frame turn, a generated lightning question)', () => {
	const frame = { ...vote, id: 'tmdb-frame-603' }

	it("reads them like a bank question's, with the kind and the film in the id", () => {
		expect(parseVotes({ votes: [frame, { ...vote, id: 'tmdb-blitz_year-603' }] })).toEqual([frame, { ...vote, id: 'tmdb-blitz_year-603' }])
	})

	it('adds them to their own feedback row, never to a question, and hides nothing', async () => {
		const store = memoryStore()
		await store.putQuestion(question('q1'))
		await applyVotes([frame, frame], store)
		expect(store.data.feedback.get('frame#603')).toEqual({ shown: 2, likes: 4, dislikes: 0, wrong: 2 })
		expect(store.data.questions[0]).toMatchObject({ shown: 0, likes: 0, status: QuestionStatus.Active })
	})

	it('adds atomically to the feedback row, creating it on the first vote but never over another kind of item', () => {
		expect(feedbackUpdate('Tabla', 'frame', 603, frame)).toEqual({
			TableName: 'Tabla',
			Key: { pk: 'feedback', sk: 'frame#603' },
			UpdateExpression: 'SET #type = :type, kind = :kind, film = :film ADD shown :shown, likes :likes, dislikes :dislikes, wrong :wrong',
			ConditionExpression: 'attribute_not_exists(pk) OR #type = :type',
			ExpressionAttributeNames: { '#type': 'type' },
			ExpressionAttributeValues: { ':type': 'feedback', ':kind': 'frame', ':film': 603, ':shown': 1, ':likes': 2, ':dislikes': 0, ':wrong': 1 },
		})
	})
})

describe('the DynamoDB update', () => {
	it('adds atomically to an existing question and returns the new counts', () => {
		expect(voteUpdate('Tabla', 'film:603', vote)).toEqual({
			TableName: 'Tabla',
			Key: { pk: 'entity#film:603', sk: 'q#q1' },
			UpdateExpression: 'ADD shown :shown, likes :likes, dislikes :dislikes, wrong :wrong',
			ConditionExpression: 'attribute_exists(pk)',
			ExpressionAttributeValues: { ':shown': 1, ':likes': 2, ':dislikes': 0, ':wrong': 1 },
			ReturnValues: 'ALL_NEW',
		})
	})
})
