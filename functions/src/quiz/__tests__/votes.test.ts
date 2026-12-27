import { describe, expect, it } from 'vitest'
import { CreatedBy, Difficulty, Domain, type Question, QuestionCategory, QuestionKind, QuestionStatus, QuestionType, Topic } from '../model'
import { applyVotes, parseVotes, voteUpdate } from '../votes'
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
