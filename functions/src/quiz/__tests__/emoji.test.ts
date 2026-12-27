import { describe, expect, it } from 'vitest'
import { emojiEntity } from '../emoji'
import { CreatedBy, EntityKind, emojiProblem, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, readQuestion, Topic, validateBody } from '../model'
import { parseEmoji } from '../outputs'
import { QuizTask, TASKS } from '../tasks'
import { clock, counter, memoryStore, scriptedProvider } from './fakes'

describe('the plot in emojis: which strings pass', () => {
	it.each([
		['three plain emojis', '🦈🏊🚤', null],
		['six, with skin tones, a ZWJ family and a variation selector', '👨‍👩‍👧🏃🏽⛵️❤️🦈🌊', null],
		['spaces between them are allowed and do not count', '🦈 🏊 🚤', null],
		['two are too few', '🦈🌊', 'emojis: 3 to 6'],
		['seven are too many', '🦈🌊🚤🏊🎣🔫💥', 'emojis: 3 to 6'],
		['a letter', '🦈A🌊', 'emojis: only emoji, no letters, digits or flags'],
		['a digit', '🦈7🌊', 'emojis: only emoji, no letters, digits or flags'],
		['a keycap digit', '🦈7️⃣🌊', 'emojis: only emoji, no letters, digits or flags'],
		['a flag, which is two letters', '🦈🇺🇸🌊', 'emojis: only emoji, no letters, digits or flags'],
		['an enclosed letter', '🅰️🦈🌊', 'emojis: only emoji, no letters, digits or flags'],
		['a trademark sign', '🦈™🌊', 'emojis: only emoji, no letters, digits or flags'],
		['punctuation', '🦈!🌊🚤', 'emojis: only emoji, no letters, digits or flags'],
		['empty', '', 'emojis: 3 to 6'],
	])('%s', (_, emojis, problem) => {
		expect(emojiProblem(emojis)).toBe(problem)
	})

	it('a stored emoji question needs valid emojis and an answer; no stored options is fine', () => {
		expect(validateBody({ kind: QuestionKind.Emoji, emojis: '🦈🏊🚤', answer: 'Tiburón', options: [] })).toEqual([])
		expect(validateBody({ kind: QuestionKind.Emoji, emojis: 'Tiburón', answer: '', options: [] })).toEqual(['emojis: only emoji, no letters, digits or flags', 'answer: required, up to 80 characters'])
	})

	it('an old item without a type reads as an emoji plot by its body', () => {
		const stored = { body: { kind: QuestionKind.Emoji, emojis: '🦈🏊🚤', answer: 'Tiburón', options: [] } } as never
		expect(readQuestion(stored).type).toBe(QuestionType.EmojiPlot)
	})
})

describe('the emoji task output', () => {
	it('keeps valid emojis without the spaces', () => {
		expect(parseEmoji({ emojis: '🦈 🏊 🚤' })).toEqual({ emojis: '🦈🏊🚤' })
	})

	it.each([
		['not an object', null],
		['no emojis field', {}],
		['words', { emojis: 'shark swim' }],
		['too few', { emojis: '🦈' }],
	])('%s is invalid', (_, json) => {
		expect(parseEmoji(json)).toBeNull()
	})

	it('runs on Opus: a creative task, where a cheap model gives obvious or wrong pictures', () => {
		expect(TASKS[QuizTask.Emoji]).toMatchObject({ model: 'claude-opus-5-5', prompt: 'emoji.v1.md' })
	})
})

async function setup(answer: unknown) {
	const store = memoryStore()
	await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488'] })
	const provider = scriptedProvider({ byPrompt: () => answer })
	const deps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: () => 'x\n<!-- user -->\nFilm: {{film}}\nFacts:\n{{facts}}', aiEnabled: async () => true },
		now: clock(),
		newId: counter('e'),
	}
	return { store, provider, deps }
}

describe('the emoji step for a film', () => {
	it('stores one guess-the-film emoji question, answered by the film, with no stored options', async () => {
		const { store, provider, deps } = await setup({ emojis: '🦈🏊‍♀️🚤🎣' })
		await store.putFact({
			id: 'f1',
			entity: 'film:578',
			about: 'film:578',
			statement: 'Un tiburón aterroriza una playa.',
			topic: Topic.Story,
			interest: 4,
			refersTo: '',
			timeSensitive: false,
			citesSite: '',
			sources: [{ url: 'https://es.wikipedia.org/wiki/Tibur%C3%B3n', site: 'es.wikipedia.org' }],
			model: 'm',
			prompt: 'p',
			createdAt: '',
		})
		const summary = await emojiEntity({ entity: 'film:578' }, deps)
		expect(summary).toMatchObject({ outcome: 'done' })
		expect(provider.requests[0].user).toContain('Tiburón (Jaws, 1975)')
		expect(provider.requests[0].user).toContain('Un tiburón aterroriza una playa.')
		expect(store.data.questions).toHaveLength(1)
		expect(store.data.questions[0]).toMatchObject({
			id: 'e1',
			about: 'film:578',
			related: ['person:488'],
			type: QuestionType.EmojiPlot,
			topic: Topic.Story,
			purpose: QuestionPurpose.GuessFilm,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Pipeline,
			prompt: 'emoji.v1.md',
			body: { kind: QuestionKind.Emoji, emojis: '🦈🏊‍♀️🚤🎣', answer: 'Tiburón', options: [] },
		})
		// The story facts it was written from, and TMDB for the film's identity
		expect(store.data.questions[0].sources.map((s) => s.site)).toEqual(['themoviedb.org', 'es.wikipedia.org'])
	})

	it('never asks again for a film that already has one', async () => {
		const { provider, deps } = await setup({ emojis: '🦈🏊🚤' })
		await emojiEntity({ entity: 'film:578' }, deps)
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'exists' })
		expect(provider.requests).toHaveLength(1)
	})

	it('stores nothing when the answer has letters', async () => {
		const { store, deps } = await setup({ emojis: 'JAWS 🦈' })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'invalid' })
		expect(store.data.questions).toEqual([])
	})

	it('an unknown entity costs no call', async () => {
		const { provider, deps } = await setup({ emojis: '🦈🏊🚤' })
		expect(await emojiEntity({ entity: 'film:1' }, deps)).toEqual({ outcome: 'nothing' })
		expect(provider.requests).toEqual([])
	})

	it('a failed provider is reported, so the caller can log it', async () => {
		const { deps } = await setup(undefined)
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'failed' })
	})
})
