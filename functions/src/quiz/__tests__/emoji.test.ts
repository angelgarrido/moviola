import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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

const PASS = { verdicts: [{ question: 0, verdict: 'pass', reason: '' }] }

async function setup(answer: unknown, verdict: unknown = PASS) {
	const store = memoryStore()
	await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488'] })
	const provider = scriptedProvider({ byPrompt: (request) => (request.user.startsWith('Check:') ? (verdict === 'unreachable' ? undefined : verdict) : answer) })
	const templates: Record<string, string> = { emoji: 'x\n<!-- user -->\nFilm: {{film}}\nFacts:\n{{facts}}', check: 'x\n<!-- user -->\nCheck:\n{{questions}}' }
	const deps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: (file: string) => templates[file.split('.')[0]], aiEnabled: async () => true },
		now: clock(),
		newId: counter('e'),
	}
	return { store, provider, deps }
}

describe('the check prompt judges emoji plots', () => {
	it('is a new version that rejects literal pictures of the title and asks for the plot', () => {
		expect(TASKS[QuizTask.Check].prompt).toBe('check.v4.md')
		const prompt = readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'check.v4.md'), 'utf8')
		expect(prompt).toMatch(/emoji/i)
		expect(prompt).toContain('🦈')
		expect(prompt).toMatch(/literal/i)
	})
})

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
		expect(provider.requests).toHaveLength(2) // the emojis and their check
	})

	it('goes through the check, which sees the emojis and both titles, and stores nothing it rejects', async () => {
		const { store, provider, deps } = await setup({ emojis: '🦈🦈🦈' }, { verdicts: [{ question: 0, verdict: 'reject', reason: 'pictures the title' }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({
			outcome: 'rejected',
			reason: 'pictures the title',
			usage: { models: { 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-sonnet-5-5': { inputTokens: 100, outputTokens: 50 } }, searches: 0 },
		})
		expect(provider.requests[1].user).toContain('🦈🦈🦈')
		expect(provider.requests[1].user).toContain('Tiburón (Jaws, 1975)')
		expect(provider.requests[1].user).toContain('Argumento en emojis')
		expect(store.data.questions).toEqual([])
	})

	it('stores the emojis the check fixed, marked as fixed, when they still answer the film', async () => {
		const fixed = { kind: 'emoji', text: '', answer: 'Tiburón', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '🦈🩸🏖️👥', difficulty: 'medium' }
		const { store, deps } = await setup({ emojis: '🦈🦈🦈' }, { verdicts: [{ question: 0, verdict: 'fix', reason: '2: dibuja el título', fixed }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({
			outcome: 'fixed',
			emojis: '🦈🩸🏖️👥',
			usage: { models: { 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-sonnet-5-5': { inputTokens: 100, outputTokens: 50 } }, searches: 0 },
		})
		expect(store.data.questions).toHaveLength(1)
		expect(store.data.questions[0]).toMatchObject({
			body: { kind: QuestionKind.Emoji, emojis: '🦈🩸🏖️👥', answer: 'Tiburón', options: [] },
			fixedByCheck: { reason: '2: dibuja el título', prompt: TASKS[QuizTask.Check].prompt },
		})
	})

	it.each([
		['answers another film', { emojis: '🦈🩸🏖️👥', answer: 'Orca' }],
		['breaks the emoji rules', { emojis: '🦈 JAWS', answer: 'Tiburón' }],
		['is not an emoji question', { kind: 'choice', text: '¿Qué película?', answer: 'Tiburón', options: ['Orca', 'Alien', 'Up'] }],
	])('drops a fix that %s and stores nothing', async (_, change) => {
		const fixed = { kind: 'emoji', text: '', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '', difficulty: 'medium', ...change }
		const { store, deps } = await setup({ emojis: '🦈🦈🦈' }, { verdicts: [{ question: 0, verdict: 'fix', reason: '2: dibuja el título', fixed }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'fixFailed' })
		expect(store.data.questions).toEqual([])
	})

	it('a check that could not be reached stores nothing and reports a failure, so a later run tries again', async () => {
		const { store, deps } = await setup({ emojis: '🦈🩸🏖️👥' }, 'unreachable')
		// The emojis were paid for: their tokens still count
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'failed', usage: { models: { 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 } }, searches: 0 } })
		expect(store.data.questions).toEqual([])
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
