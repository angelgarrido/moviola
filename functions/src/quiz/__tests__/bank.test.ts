import { describe, expect, it } from 'vitest'
import { questionsForFilms } from '../bank'
import { emojiPlots } from '../forGame'
import { CreatedBy, Difficulty, Domain, EntityKind, type Question, QuestionCategory, QuestionKind, QuestionStatus, QuestionType, Topic } from '../model'
import { clock, memoryStore } from './fakes'

const question = (id: string, about: string, status = QuestionStatus.Active): Question => ({
	id,
	domain: Domain.Film,
	about,
	related: [],
	lang: 'es',
	category: QuestionCategory.Cinema,
	type: QuestionType.Trivia,
	topic: Topic.Trivia,
	difficulty: Difficulty.Medium,
	timeSensitive: false,
	status,
	createdBy: CreatedBy.Pipeline,
	createdAt: '',
	body: { kind: QuestionKind.TrueFalse, text: `Pregunta ${id}`, answer: true },
	sources: [{ url: 'https://hola.com/x', site: 'hola.com' }],
	shown: 0,
	asked: 0,
	correct: 0,
	likes: 0,
	dislikes: 0,
	wrong: 0,
})

describe('the questions a game gets, and the films it queues', () => {
	it("finds a film's emoji plot by its TMDB id, filed under the film entity as the emoji step stores it", async () => {
		const store = memoryStore({ targets: { film: 1 } })
		await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', related: ['person:488'], tmdbId: 578 })
		await store.putQuestion({
			...question('e1', 'film:578'),
			related: ['person:488'],
			type: QuestionType.EmojiPlot,
			body: { kind: QuestionKind.Emoji, emojis: '🦈🩸🏖️👥', answer: 'Tiburón', options: [] },
		})
		const { questions } = await questionsForFilms([578], { store, queueCollect: async () => {}, now: clock() })
		expect(emojiPlots(questions)).toMatchObject([{ id: 'e1', film: 578, emojis: '🦈🩸🏖️👥', variant: 'plot' }])
	})

	it('returns the active questions about the films and their related entities, and queues films below their target', async () => {
		const store = memoryStore({ targets: { film: 2 } })
		await store.putEntity({ id: 'film:1', kind: EntityKind.Film, name: 'A', related: ['person:9'], tmdbId: 1 })
		await store.putQuestion(question('a1', 'film:1'))
		await store.putQuestion(question('a2', 'film:1'))
		await store.putQuestion(question('h1', 'film:1', QuestionStatus.Hidden))
		await store.putQuestion(question('p1', 'person:9'))
		const queued: string[] = []
		const result = await questionsForFilms([1, 2], { store, queueCollect: async (job) => void queued.push(job.entity), now: clock() })
		expect(result.questions.map((q) => q.id).sort()).toEqual(['a1', 'a2', 'p1'])
		expect(queued).toEqual(['film:2']) // film 1 has its two
	})

	it('queues at most the per-game limit, the films with the fewest questions first, and none that is exhausted', async () => {
		const store = memoryStore({ targets: { film: 5 }, perGame: 2 })
		await store.putQuestion(question('x', 'film:1'))
		await store.putRun({ entity: 'film:3', status: 'done' as never, misses: 1, exhaustedUntil: '2027-06-01T00:00:00Z', pagesRead: 0, factsFound: 0 })
		const queued: string[] = []
		await questionsForFilms([1, 2, 3, 4], { store, queueCollect: async (job) => void queued.push(job.entity), now: clock() })
		expect(queued).toEqual(['film:2', 'film:4'])
	})

	it('a film already waiting or just queued is not queued twice', async () => {
		const store = memoryStore()
		await store.putRun({ entity: 'film:2', status: 'waiting' as never, misses: 0, pagesRead: 0, factsFound: 0 })
		await store.putRun({ entity: 'film:3', status: 'queued' as never, misses: 0, pagesRead: 0, factsFound: 0, queuedAt: '2026-12-27T09:00:00Z' })
		const queued: string[] = []
		await questionsForFilms([2, 3], { store, queueCollect: async (job) => void queued.push(job.entity), now: clock() })
		expect(queued).toEqual([])
		// and queueing a film records it, so the next game doesn't queue it again
		await questionsForFilms([5], { store, queueCollect: async (job) => void queued.push(job.entity), now: clock() })
		expect(store.data.runs.get('film:5')).toMatchObject({ status: 'queued' })
	})

	it.each([[[] as number[]], [[0]], [[-1]], [[1.5]]])('ignores film ids that are not TMDB ids (%j)', async (films) => {
		const store = memoryStore()
		const queued: string[] = []
		expect(await questionsForFilms(films, { store, queueCollect: async (job) => void queued.push(job.entity), now: clock() })).toEqual({ questions: [], queued: 0 })
	})
})
