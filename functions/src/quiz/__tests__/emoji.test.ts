import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { emojiEntity, estimateEmojiCostUsd, untriedVariants } from '../emoji'
import { CreatedBy, Difficulty, EmojiVariant, EntityKind, emojiProblem, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, readQuestion, Topic, validateBody } from '../model'
import { parseCheck, parseEmoji } from '../outputs'
import { type BankSettings, DEFAULT_SETTINGS } from '../store'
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

	it.each([
		['a plot needs three', { variant: EmojiVariant.Plot, emojis: '⬆️' }, ['emojis: 3 to 6']],
		['a title needs two: one literal pictogram gives it away', { variant: EmojiVariant.Title, emojis: '🦇' }, ['emojis: 2 to 6']],
		['a title of two pieces passes', { variant: EmojiVariant.Title, emojis: '⬆️🎈' }, []],
		['an old body without a variant is a plot', { emojis: '⬆️' }, ['emojis: 3 to 6']],
		['an unknown variant', { variant: 'poster', emojis: '🦈🏊🚤' }, ['variant: title or plot']],
	])('an emoji body by variant: %s', (_, body, problems) => {
		expect(validateBody({ kind: QuestionKind.Emoji, answer: 'Up', options: [], ...body } as never)).toEqual(problems)
	})

	it('an old item without a type reads as an emoji plot by its body', () => {
		const stored = { body: { kind: QuestionKind.Emoji, emojis: '🦈🏊🚤', answer: 'Tiburón', options: [] } } as never
		expect(readQuestion(stored).type).toBe(QuestionType.EmojiPlot)
	})
})

describe('the emoji task output', () => {
	const clue = (emojis: string, difficulty = 'medium') => ({ emojis, difficulty })

	it('keeps both valid variants, without the spaces, each with its difficulty', () => {
		expect(parseEmoji({ title: clue('⚔️🌌', 'easy'), plot: clue('🦈 🏊 🚤', 'hard') })).toEqual({
			title: { emojis: '⚔️🌌', difficulty: Difficulty.Easy },
			plot: { emojis: '🦈🏊🚤', difficulty: Difficulty.Hard },
		})
	})

	it.each([
		['a title with letters', { title: clue('JAWS'), plot: clue('🦈🏊🚤') }, 'plot'],
		['a plot of two', { title: clue('⚔️🌌'), plot: clue('🦈🌊') }, 'title'],
		['a title of one emoji (🦇 for «Batman»)', { title: clue('🦇'), plot: clue('🦇🌃🃏') }, 'plot'],
		['a title of seven', { title: clue('🦈🌊🚤🏊🎣🔫💥'), plot: clue('🦈🏊🚤') }, 'plot'],
		['a plot without a difficulty', { title: clue('⚔️🌌'), plot: { emojis: '🦈🏊🚤' } }, 'title'],
		['a missing title', { plot: clue('🦈🏊🚤') }, 'plot'],
	])('drops only the broken variant: %s', (_, json, kept) => {
		expect(Object.keys(parseEmoji(json) ?? {})).toEqual([kept])
	})

	it.each([
		['not an object', null],
		['no variants', {}],
		['the old shape', { emojis: '🦈🏊🚤' }],
		['both broken', { title: clue('shark'), plot: clue('🦈') }],
	])('%s is invalid', (_, json) => {
		expect(parseEmoji(json)).toBeNull()
	})

	it('runs on Opus: a creative task, where a cheap model gives obvious or wrong pictures', () => {
		expect(TASKS[QuizTask.Emoji]).toMatchObject({ model: 'claude-opus-5-5', prompt: 'emoji.v3.md' })
	})

	it('the prompt asks for the title and the plot, each with its own difficulty, and keeps the plot off the title', () => {
		const prompt = readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'emoji.v3.md'), 'utf8')
		expect(prompt).toContain('`title`')
		expect(prompt).toContain('`plot`')
		expect(prompt).toContain('`difficulty`')
		expect(prompt).toMatch(/Never spell or picture the title/)
	})

	it('the prompt asks for a title that takes a moment of thought, never one literal pictogram of its main word', () => {
		const prompt = readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'emoji.v3.md'), 'utf8')
		expect(prompt).toContain('2 to 6')
		expect(prompt).toMatch(/single literal pictogram/)
		expect(prompt).toContain('🦇')
	})

	// The prod review of 2026-12-30: each bad clue it found is a counter-example in the prompt
	it.each([
		['a title word drawn by one literal emoji', ['«Coco»: 🥥', '«Robot salvaje»: 🤖', '«Thor»: 🔨', '«Parásitos»: 🦟🪱🦠']],
		['weak or unsolvable pictures', ['«Armageddon»: 🔫🌍💥', '«Rebelde sin causa»: 😤✊🚫🎯', '«Matrix»: 🧮🔢🟩']],
		['a pun that only works in English', ['«Mary Poppins»: 💍👩💥📌', 'only works in English']],
		['a plot that fits the rest of its saga or any film of its genre', ['other films of its saga', '«Anarchy: La noche de las bestias»', 'heist']],
	])('the prompt warns against %s', (_, texts) => {
		const prompt = readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'emoji.v3.md'), 'utf8')
		for (const text of texts) expect(prompt).toContain(text)
	})

	it('the prompt ties the difficulty to how literal the emojis are, and asks for both variants', () => {
		const prompt = readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'emoji.v3.md'), 'utf8')
		expect(prompt).toMatch(/difficulty follows how literal/i)
		expect(prompt).toMatch(/Always answer both/)
		expect(prompt).toContain('{{saga}}')
	})
})

const PASS = { verdicts: [{ question: 0, verdict: 'pass', reason: '', quality: 4 }] }
const PASS_BOTH = { verdicts: [0, 1].map((question) => ({ question, verdict: 'pass', reason: '', quality: 4 })) }
const plotOnly = (emojis: string, difficulty = 'medium') => ({ plot: { emojis, difficulty } })

async function setup(answer: unknown, verdict: unknown = PASS, settings: Partial<BankSettings> = {}) {
	const store = memoryStore(settings)
	await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488'] })
	const provider = scriptedProvider({ byPrompt: (request) => (request.user.startsWith('Check:') ? (verdict === 'unreachable' ? undefined : verdict) : answer) })
	const templates: Record<string, string> = {
		emoji: 'x\n<!-- user -->\nFilm: {{film}}\nSaga: {{saga}}\nFacts:\n{{facts}}',
		'emoji-check': 'x\n<!-- user -->\nCheck:\n{{questions}}',
	}
	const deps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: (file: string) => templates[file.split('.')[0]], aiEnabled: async () => true },
		now: clock(),
		newId: counter('e'),
	}
	return { store, provider, deps }
}

describe('the emoji check prompt', () => {
	const prompt = () => readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'emoji-check.v1.md'), 'utf8')

	it("is the emoji clues' own check, on Sonnet with the check's verdicts, so the trivia check's versions move on their own", () => {
		expect(TASKS[QuizTask.EmojiCheck]).toMatchObject({ model: 'claude-sonnet-5-5', prompt: 'emoji-check.v1.md' })
		expect(TASKS[QuizTask.EmojiCheck].schema).toBe(TASKS[QuizTask.Check].schema)
	})

	it('rejects literal pictures of the title in a plot, and asks for the plot', () => {
		expect(prompt()).toContain('🦈')
		expect(prompt()).toMatch(/tells the story, not a picture of the title/)
	})

	it('has its own criteria for a title in emojis, where picturing the title is the point', () => {
		expect(prompt()).toContain('«Título en emojis»')
		expect(prompt()).toMatch(/picturing the title is the point/)
		expect(prompt()).toMatch(/reject a title clue where a single emoji literally is a word of the title/i)
		expect(prompt()).toContain('🦇')
	})

	it.each([
		['a title word drawn by one literal emoji', ['🥥', '🤖', '🔨', '🦟🪱🦠']],
		['a pun that only works in English', ['💍👩💥📌', 'only works in English']],
		['a clue that fits another film of its saga', ['other films of its saga', '«Anarchy: La noche de las bestias»']],
		['a clue generic for its genre', ['heist', '🔫🌍💥']],
		['a difficulty that does not follow how literal it is', ['difficulty follows how literal']],
		['an answer other than the Spanish title as given', ['exactly as given']],
	])('rejects or fixes %s', (_, texts) => {
		for (const text of texts) expect(prompt()).toContain(text)
	})
})

const USAGE_BOTH = { models: { 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-sonnet-5-5': { inputTokens: 100, outputTokens: 50 } }, searches: 0 }
const storedEmoji = (id: string, emojis: string, variant?: EmojiVariant) =>
	({
		id,
		domain: 'film',
		about: 'film:578',
		related: [],
		lang: 'es',
		category: 'cinema',
		type: QuestionType.EmojiPlot,
		topic: Topic.Story,
		difficulty: Difficulty.Medium,
		body: { kind: QuestionKind.Emoji, emojis, answer: 'Tiburón', options: [], ...(variant ? { variant } : {}) },
		sources: [],
		timeSensitive: false,
		status: QuestionStatus.Active,
		createdBy: CreatedBy.Pipeline,
		createdAt: '',
		shown: 0,
		asked: 0,
		correct: 0,
		likes: 0,
		dislikes: 0,
		wrong: 0,
	}) as never

describe('the emoji step for a film', () => {
	it('stores the title and the plot as two guess-the-film questions, each with its id, variant and difficulty', async () => {
		const { store, provider, deps } = await setup({ title: { emojis: '⚔️🌌', difficulty: 'easy' }, plot: { emojis: '🦈🏊‍♀️🚤🎣', difficulty: 'hard' } }, PASS_BOTH)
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
		expect(summary).toEqual({
			outcome: 'checked',
			stored: 2,
			variants: { title: { outcome: 'done', emojis: '⚔️🌌' }, plot: { outcome: 'done', emojis: '🦈🏊‍♀️🚤🎣' } },
			usage: USAGE_BOTH,
		})
		expect(provider.requests[0].user).toContain('Tiburón (Jaws, 1975)')
		expect(provider.requests[0].user).toContain('Un tiburón aterroriza una playa.')
		// One check call for both, each labelled so the check judges it by its own criteria
		expect(provider.requests).toHaveLength(2)
		expect(provider.requests[1].user).toContain('0. Título en emojis: ⚔️🌌')
		expect(provider.requests[1].user).toContain('1. Argumento en emojis: 🦈🏊‍♀️🚤🎣')
		const common = {
			about: 'film:578',
			related: ['person:488'],
			type: QuestionType.EmojiPlot,
			topic: Topic.Story,
			purpose: QuestionPurpose.GuessFilm,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Pipeline,
			prompt: 'emoji.v3.md',
		}
		expect(store.data.questions).toHaveLength(2)
		expect(store.data.questions[0]).toMatchObject({
			...common,
			id: 'e1',
			difficulty: Difficulty.Easy,
			body: { kind: QuestionKind.Emoji, emojis: '⚔️🌌', answer: 'Tiburón', options: [], variant: EmojiVariant.Title },
		})
		expect(store.data.questions[1]).toMatchObject({
			...common,
			id: 'e2',
			difficulty: Difficulty.Hard,
			body: { kind: QuestionKind.Emoji, emojis: '🦈🏊‍♀️🚤🎣', answer: 'Tiburón', options: [], variant: EmojiVariant.Plot },
		})
		// The story facts it was written from, and TMDB for the film's identity
		expect(store.data.questions[1].sources.map((s) => s.site)).toEqual(['themoviedb.org', 'es.wikipedia.org'])
	})

	it('never asks again for a film that has both', async () => {
		const { provider, deps } = await setup({ title: { emojis: '⚔️🌌', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } }, PASS_BOTH)
		await emojiEntity({ entity: 'film:578' }, deps)
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'exists' })
		expect(provider.requests).toHaveLength(2) // the emojis and their check
	})

	it('a film with an old plot (no variant) gets only the title: the plot answered again is not checked or stored', async () => {
		const { store, provider, deps } = await setup({ title: { emojis: '⬆️🎈🏠', difficulty: 'medium' }, plot: { emojis: '👴🎈🏠🌎', difficulty: 'medium' } })
		await store.putQuestion(storedEmoji('old', '🦈🩸🏖️👥'))
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'checked', stored: 1, variants: { title: { outcome: 'done', emojis: '⬆️🎈🏠' } }, usage: USAGE_BOTH })
		expect(provider.requests[1].user).not.toContain('Argumento en emojis')
		expect(store.data.questions.map((q) => [q.id, q.body.kind === QuestionKind.Emoji && q.body.variant])).toEqual([
			['old', undefined],
			['e1', EmojiVariant.Title],
		])
	})

	it('a film with a title but no plot asks only for the plot', async () => {
		const { store, provider, deps } = await setup({ title: { emojis: '⚔️🌌', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } })
		await store.putQuestion(storedEmoji('t', '⚔️🌌', EmojiVariant.Title))
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', stored: 1, variants: { plot: { outcome: 'done' } } })
		expect(provider.requests[1].user).toContain('0. Argumento en emojis: 🦈🏊🚤')
		expect(provider.requests[1].user).not.toContain('Título en emojis')
	})

	it('a broken variant leaves the other alone: only the valid one is checked and stored', async () => {
		const { store, deps } = await setup({ title: { emojis: 'JAWS', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', stored: 1, variants: { plot: { outcome: 'done' } } })
		expect(store.data.questions).toHaveLength(1)
	})

	it('a rejected variant is not stored, and the other still is', async () => {
		const verdicts = {
			verdicts: [
				{ question: 0, verdict: 'reject', reason: '1: no dibuja el título' },
				{ question: 1, verdict: 'pass', reason: '', quality: 4 },
			],
		}
		const { store, deps } = await setup({ title: { emojis: '🌊🌊🌊', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } }, verdicts)
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({
			outcome: 'checked',
			stored: 1,
			variants: { title: { outcome: 'rejected', reason: '1: no dibuja el título' }, plot: { outcome: 'done' } },
		})
		expect(store.data.questions.map((q) => q.body.kind === QuestionKind.Emoji && q.body.variant)).toEqual([EmojiVariant.Plot])
	})

	it('goes through the check, which sees the emojis and both titles, and stores nothing it rejects', async () => {
		const { store, provider, deps } = await setup(plotOnly('🦈🦈🦈'), { verdicts: [{ question: 0, verdict: 'reject', reason: 'pictures the title' }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'checked', stored: 0, variants: { plot: { outcome: 'rejected', reason: 'pictures the title' } }, usage: USAGE_BOTH })
		expect(provider.requests[1].user).toContain('🦈🦈🦈')
		expect(provider.requests[1].user).toContain('Película: Tiburón (Jaws, 1975)')
		expect(provider.requests[1].user).toContain('Argumento en emojis')
		expect(store.data.questions).toEqual([])
	})

	it('stores the emojis the check fixed, with the difficulty the check gave, marked as fixed, when they still answer the film', async () => {
		const fixed = { kind: 'emoji', text: '', answer: 'Tiburón', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '🦈🩸🏖️👥', difficulty: 'hard' }
		const { store, deps } = await setup(plotOnly('🦈🦈🦈'), { verdicts: [{ question: 0, verdict: 'fix', reason: '2: dibuja el título', fixed, quality: 4 }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'checked', stored: 1, variants: { plot: { outcome: 'fixed', emojis: '🦈🩸🏖️👥' } }, usage: USAGE_BOTH })
		expect(store.data.questions).toHaveLength(1)
		expect(store.data.questions[0]).toMatchObject({
			difficulty: Difficulty.Hard,
			body: { kind: QuestionKind.Emoji, emojis: '🦈🩸🏖️👥', answer: 'Tiburón', options: [], variant: EmojiVariant.Plot },
			fixedByCheck: { reason: '2: dibuja el título', prompt: TASKS[QuizTask.EmojiCheck].prompt },
		})
	})

	it('drops a fixed title of one emoji: a single literal pictogram gives the title away', async () => {
		const fixed = { kind: 'emoji', text: '', answer: 'Tiburón', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '🦈', difficulty: 'easy' }
		const { store, deps } = await setup({ title: { emojis: '🦈🔊', difficulty: 'easy' } }, { verdicts: [{ question: 0, verdict: 'fix', reason: '2: más claro', fixed, quality: 4 }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', stored: 0, variants: { title: { outcome: 'fixFailed' } } })
		expect(store.data.questions).toEqual([])
	})

	it.each([
		['answers another film', { emojis: '🦈🩸🏖️👥', answer: 'Orca' }],
		['breaks the emoji rules', { emojis: '🦈 JAWS', answer: 'Tiburón' }],
		['is too short for a plot', { emojis: '🦈', answer: 'Tiburón' }],
		['is not an emoji question', { kind: 'choice', text: '¿Qué película?', answer: 'Tiburón', options: ['Orca', 'Alien', 'Up'] }],
	])('drops a fix that %s and stores nothing', async (_, change) => {
		const fixed = { kind: 'emoji', text: '', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '', difficulty: 'medium', ...change }
		const { store, deps } = await setup(plotOnly('🦈🦈🦈'), { verdicts: [{ question: 0, verdict: 'fix', reason: '2: dibuja el título', fixed, quality: 4 }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', stored: 0, variants: { plot: { outcome: 'fixFailed' } } })
		expect(store.data.questions).toEqual([])
	})

	it('a check that could not be reached stores nothing and reports a failure, so a later run tries again', async () => {
		const { store, deps } = await setup(plotOnly('🦈🩸🏖️👥'), 'unreachable')
		// The emojis were paid for: their tokens still count
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'failed', usage: { models: { 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 } }, searches: 0 } })
		expect(store.data.questions).toEqual([])
	})

	it('stores nothing when both variants have letters', async () => {
		const { store, deps } = await setup({ title: { emojis: 'JAWS', difficulty: 'easy' }, plot: { emojis: 'JAWS 🦈', difficulty: 'easy' } })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'invalid' })
		expect(store.data.questions).toEqual([])
	})

	it('when only the variant the film already has comes back valid, no check is paid for', async () => {
		const { store, provider, deps } = await setup({ title: { emojis: 'JAWS', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } })
		await store.putQuestion(storedEmoji('old', '🦈🩸🏖️👥'))
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'invalid' })
		expect(provider.requests).toHaveLength(1)
		expect(store.data.questions).toHaveLength(1)
	})

	it('an unknown entity costs no call', async () => {
		const { provider, deps } = await setup(plotOnly('🦈🏊🚤'))
		expect(await emojiEntity({ entity: 'film:1' }, deps)).toEqual({ outcome: 'nothing' })
		expect(provider.requests).toEqual([])
	})

	it('a failed provider is reported, so the caller can log it', async () => {
		const { deps } = await setup(undefined)
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'failed' })
	})

	it("stores the film's Spanish title as the answer, exactly as the entity has it, whatever casing the check's fix used", async () => {
		const fixed = { kind: 'emoji', text: '', answer: 'TIBURÓN', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '🦈🩸🏖️👥', difficulty: 'medium' }
		const { store, deps } = await setup(plotOnly('🦈🦈🦈'), { verdicts: [{ question: 0, verdict: 'fix', reason: '2', fixed, quality: 4 }] })
		await emojiEntity({ entity: 'film:578' }, deps)
		expect(store.data.questions.map((q) => q.body.kind === QuestionKind.Emoji && q.body.answer)).toEqual(['Tiburón'])
	})
})

describe("the emoji step knows the film's saga", () => {
	const PURGE = { id: 'film:238636', kind: EntityKind.Film, name: 'Anarchy: La noche de las bestias', originalName: 'The Purge: Anarchy', year: 2014, tmdbId: 238636, related: ['saga:256296'] }
	const SAGA = { id: 'saga:256296', kind: EntityKind.Saga, name: 'The Purge - Colección', tmdbId: 256296, related: [] }
	const PARTS = [
		{ tmdbId: 158015, title: 'La noche de las bestias', year: 2013 },
		{ tmdbId: 238636, title: 'Anarchy: La noche de las bestias', year: 2014 },
		{ tmdbId: 316727, title: 'Election: La noche de las bestias', year: 2016 },
	]
	async function sagaSetup(sagaFilms?: (id: number) => Promise<typeof PARTS>) {
		const { store, provider, deps } = await setup(plotOnly('🔪🌙🚨🏙️'))
		await store.putEntity(PURGE)
		await store.putEntity(SAGA)
		const asked: number[] = []
		const withSaga = sagaFilms
			? {
					...deps,
					sagaFilms: async (id: number) => {
						asked.push(id)
						return sagaFilms(id)
					},
				}
			: deps
		await emojiEntity({ entity: PURGE.id }, withSaga)
		return { provider, asked }
	}

	it("sends the saga's other films, never the film itself, to the emoji call and to the check", async () => {
		const { provider, asked } = await sagaSetup(async () => PARTS)
		expect(asked).toEqual([256296])
		const line = '«The Purge - Colección»: La noche de las bestias (2013); Election: La noche de las bestias (2016)'
		expect(provider.requests[0].user).toContain(`Saga: ${line}`)
		expect(provider.requests[1].user).toContain(`Saga: ${line}`)
		expect(provider.requests[1].user).not.toContain('Anarchy: La noche de las bestias (2014);')
	})

	it("still names the saga when its films can't be looked up", async () => {
		const { provider } = await sagaSetup(async () => {
			throw new Error('TMDB down')
		})
		expect(provider.requests[0].user).toContain('Saga: «The Purge - Colección» (other titles unknown)')
		expect(provider.requests[1].user).toContain('Saga: «The Purge - Colección» (other titles unknown)')
	})

	it('says so when the film has no saga', async () => {
		const { provider, deps } = await setup(plotOnly('🦈🩸🏖️👥'))
		await emojiEntity({ entity: 'film:578' }, deps)
		expect(provider.requests[0].user).toContain('Saga: none')
		expect(provider.requests[1].user).toContain('Saga: none')
	})
})

describe('the quality threshold on emoji clues', () => {
	const verdict = (quality: unknown) => ({ verdicts: [{ question: 0, verdict: 'pass', reason: '', quality }] })

	it.each([
		['below the threshold is rejected', 2, {}, { outcome: 'rejected', reason: 'quality 2 < 3' }],
		['at the threshold is kept', 3, {}, { outcome: 'done', emojis: '🦈🏊🚤' }],
		['above it is kept', 5, {}, { outcome: 'done', emojis: '🦈🏊🚤' }],
		['a missing score is rejected', undefined, {}, { outcome: 'rejected', reason: 'quality missing' }],
		['a score out of range is rejected', 6, {}, { outcome: 'rejected', reason: 'quality missing' }],
		['a score that is not a whole number is rejected', 3.5, {}, { outcome: 'rejected', reason: 'quality missing' }],
		['a score as text is rejected', '4', {}, { outcome: 'rejected', reason: 'quality missing' }],
		['the setting raises the threshold', 3, { emojiMinQuality: 4 }, { outcome: 'rejected', reason: 'quality 3 < 4' }],
		['the setting lowers the threshold', 2, { emojiMinQuality: 2 }, { outcome: 'done', emojis: '🦈🏊🚤' }],
	])('a quality score %s', async (_, quality, settings, outcome) => {
		const { store, deps } = await setup(plotOnly('🦈🏊🚤'), verdict(quality), settings)
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', variants: { plot: outcome } })
		const kept = outcome.outcome === 'done'
		expect(store.data.questions).toHaveLength(kept ? 1 : 0)
		// The score is stored on the question it let through
		if (kept) expect(store.data.questions[0].quality).toBe(quality)
	})

	it('a fix below the threshold is rejected too, not stored', async () => {
		const fixed = { kind: 'emoji', text: '', answer: 'Tiburón', options: [], number: 0, truth: false, truths: [], lie: '', emojis: '🦈🩸🏖️👥', difficulty: 'hard' }
		const { store, deps } = await setup(plotOnly('🦈🦈🦈'), { verdicts: [{ question: 0, verdict: 'fix', reason: '2', fixed, quality: 1 }] })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ variants: { plot: { outcome: 'rejected', reason: 'quality 1 < 3' } } })
		expect(store.data.questions).toEqual([])
	})

	it.each([
		[4, 4],
		[1, 1],
		[0, undefined],
		[6, undefined],
		[2.5, undefined],
		['3', undefined],
		[null, undefined],
	])('the check parser keeps a quality of %s as %s', (quality, kept) => {
		const [parsed] = parseCheck({ verdicts: [{ question: 0, verdict: 'pass', reason: '', quality }] }, 1)
		expect(parsed.quality).toBe(kept)
	})

	it('the check prompt asks for a 1–5 quality on every emoji clue, title and plot', () => {
		const prompt = readFileSync(join(__dirname, '..', '..', '..', 'prompts', 'emoji-check.v1.md'), 'utf8')
		expect(prompt).toMatch(/every clue, title or plot, gets a `quality`/i)
		expect(prompt).toContain('`quality`')
		expect(prompt).toMatch(/1 to 5/)
	})

	it('defaults to 3', () => {
		expect(DEFAULT_SETTINGS.emojiMinQuality).toBe(3)
	})
})

describe('remembering emoji attempts that kept nothing', () => {
	const PROMPT = TASKS[QuizTask.Emoji].prompt
	const reject = (reason: string) => ({ verdicts: [{ question: 0, verdict: 'reject', reason }] })
	const fixTo = (emojis: string) => ({
		verdicts: [
			{
				question: 0,
				verdict: 'fix',
				reason: 'arreglado',
				quality: 4,
				fixed: { kind: 'emoji', text: '', answer: 'Tiburón', options: [], number: 0, truth: false, truths: [], lie: '', emojis, difficulty: 'easy' },
			},
		],
	})

	it.each([
		['the check rejected it', plotOnly('🦈🦈🦈'), reject('dibuja el título'), { outcome: 'rejected', reason: 'dibuja el título' }],
		['its quality was low', plotOnly('🦈🏊🚤'), { verdicts: [{ question: 0, verdict: 'pass', reason: '', quality: 1 }] }, { outcome: 'rejected', reason: 'quality 1 < 3' }],
		['its fix broke the rules', plotOnly('🦈🦈🦈'), fixTo('🦈'), { outcome: 'fixFailed', reason: 'arreglado' }],
		['the whole answer was invalid', { plot: { emojis: 'JAWS', difficulty: 'easy' } }, PASS, { outcome: 'invalid', reason: 'emoji answer does not follow its schema' }],
	])('records a plot attempt when %s, and the next run skips it without a call', async (_, answer, verdict, recorded) => {
		const { store, provider, deps } = await setup(answer, verdict)
		await store.putQuestion(storedEmoji('t', '⚔️🌌', EmojiVariant.Title))
		await emojiEntity({ entity: 'film:578' }, deps)
		expect(await store.emojiAttempts('film:578')).toEqual([{ entity: 'film:578', variant: EmojiVariant.Plot, ...recorded, at: '2026-12-27T10:00:00.000Z', prompt: PROMPT }])
		const calls = provider.requests.length
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'tried' })
		expect(provider.requests).toHaveLength(calls)
		expect(store.data.questions.map((q) => q.id)).toEqual(['t'])
	})

	it('records a variant the model left broken while the other is stored, and asks later only for what is untried', async () => {
		const { store, deps } = await setup({ title: { emojis: 'JAWS', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', stored: 1 })
		expect(await store.emojiAttempts('film:578')).toEqual([
			{ entity: 'film:578', variant: EmojiVariant.Title, outcome: 'invalid', reason: 'missing or broken in the answer', at: '2026-12-27T10:00:00.000Z', prompt: PROMPT },
		])
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toEqual({ outcome: 'tried' })
	})

	it('a tried title does not stop the plot: only the plot is asked for and checked', async () => {
		const { store, provider, deps } = await setup({ title: { emojis: '⚔️🌌', difficulty: 'easy' }, plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } })
		await store.putEmojiAttempt({ entity: 'film:578', variant: EmojiVariant.Title, outcome: 'rejected', reason: 'x', at: '', prompt: PROMPT })
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'checked', stored: 1, variants: { plot: { outcome: 'done' } } })
		expect(provider.requests[1].user).not.toContain('Título en emojis')
	})

	it.each([
		['the emoji call failed or was refused', undefined, PASS],
		['the check could not be reached', plotOnly('🦈🏊🚤'), 'unreachable'],
	])('records nothing when %s, so the next run tries again', async (_, answer, verdict) => {
		const { store, deps } = await setup(answer, verdict)
		await store.putQuestion(storedEmoji('t', '⚔️🌌', EmojiVariant.Title))
		expect(await emojiEntity({ entity: 'film:578' }, deps)).toMatchObject({ outcome: 'failed' })
		expect(await store.emojiAttempts('film:578')).toEqual([])
	})

	it.each([
		['a new emoji prompt version tries again', { prompt: 'emoji.v1.md' }, {}],
		['retryRejected tries again with the same prompt', { prompt: PROMPT }, { retryRejected: true }],
	])('%s, and a stored clue leaves the old attempt behind it', async (_, attempt, options) => {
		const { store, provider, deps } = await setup(plotOnly('🦈🏊🚤'))
		await store.putQuestion(storedEmoji('t', '⚔️🌌', EmojiVariant.Title))
		await store.putEmojiAttempt({ entity: 'film:578', variant: EmojiVariant.Plot, outcome: 'rejected', reason: 'x', at: '', ...attempt })
		expect(await emojiEntity({ entity: 'film:578', ...options }, deps)).toMatchObject({ outcome: 'checked', stored: 1 })
		expect(provider.requests).toHaveLength(2)
	})

	it('a retried rejection replaces the old attempt', async () => {
		const { store, deps } = await setup(plotOnly('🦈🦈🦈'), reject('otra vez'))
		await store.putQuestion(storedEmoji('t', '⚔️🌌', EmojiVariant.Title))
		await store.putEmojiAttempt({ entity: 'film:578', variant: EmojiVariant.Plot, outcome: 'rejected', reason: 'antes', at: '', prompt: 'emoji.v1.md' })
		await emojiEntity({ entity: 'film:578' }, deps)
		expect(await store.emojiAttempts('film:578')).toEqual([{ entity: 'film:578', variant: EmojiVariant.Plot, outcome: 'rejected', reason: 'otra vez', at: '2026-12-27T10:00:00.000Z', prompt: PROMPT }])
	})

	describe('which variants a run would ask for', () => {
		const attempt = (variant: EmojiVariant, prompt = PROMPT) => ({ entity: 'film:578', variant, outcome: 'rejected' as const, reason: '', at: '', prompt })
		it.each([
			['none stored, none tried: both', [], [], false, [EmojiVariant.Title, EmojiVariant.Plot]],
			['the plot stored: the title', [EmojiVariant.Plot], [], false, [EmojiVariant.Title]],
			['the title tried with this prompt: the plot', [], [attempt(EmojiVariant.Title)], false, [EmojiVariant.Plot]],
			['the title tried with an older prompt: both', [], [attempt(EmojiVariant.Title, 'emoji.v1.md')], false, [EmojiVariant.Title, EmojiVariant.Plot]],
			['both tried, retrying rejected: both', [], [attempt(EmojiVariant.Title), attempt(EmojiVariant.Plot)], true, [EmojiVariant.Title, EmojiVariant.Plot]],
			['plot stored and title tried: none', [EmojiVariant.Plot], [attempt(EmojiVariant.Title)], false, []],
		])('%s', (_, have, attempts, retryRejected, expected) => {
			expect(untriedVariants(new Set(have), attempts, { prompt: PROMPT, retryRejected })).toEqual(expected)
		})
	})
})

describe('the re-fill estimate', () => {
	it('prices one Opus emoji call and one Sonnet check per film', () => {
		// Opus $4/$20 and Sonnet $2/$10 per million tokens
		const perFilm = (1_800 * 4 + 1_500 * 20 + 2_500 * 2 + 500 * 10) / 1_000_000
		expect(estimateEmojiCostUsd(117)).toBeCloseTo(117 * perFilm)
		expect(estimateEmojiCostUsd(0)).toBe(0)
	})
})
