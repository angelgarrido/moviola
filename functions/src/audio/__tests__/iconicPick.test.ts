import { describe, expect, it } from 'vitest'
import { clock, memoryStore, scriptedProvider } from '../../quiz/__tests__/fakes'
import type { LlmRequest } from '../../quiz/llm/provider'
import type { Question } from '../../quiz/model'
import { FAME_REASON_LENGTH, FAMOUS_LISTED_MAX, FAMOUS_OTHERS_MAX } from '../../quiz/outputs'
import { promptLoader } from '../../quiz/prompts'
import type { RouterDeps } from '../../quiz/router'
import { stopGate } from '../../quiz/spend'
import { QuizTask, TASKS } from '../../quiz/tasks'
import { drawStoredTrack, soundtrackQuestion, storedTracks } from '../bank'
import { MAX_FILM_TRACKS } from '../famousSongs'
import { estimateFameCostUsd, judgeTrackFame, needsFame } from '../iconicPick'
import type { SoundtrackTrack } from '../port'

const song = (id: string, title: string, artist: string): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title,
	artist,
	album: 'Rocky (Original Motion Picture Score)',
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/1?i=${id}`,
})
const ROCKY = { id: 1366, title: 'Rocky', original: 'Rocky', year: 1976 }
const DISTANCE = song('1', 'Going the Distance', 'Bill Conti')
const TIGER = song('2', 'Eye of the Tiger', 'Survivor')
const HEART = song('3', 'Burning Heart', 'Survivor')

const PROMPTS = promptLoader(new URL('../../../prompts', import.meta.url).pathname)
const v = (track: number, fame: number, reason: string) => ({ track, fame, reason })
const ROCKY_ANSWER = { tracks: [v(1, 0, 'A score cue few would place.'), v(2, 3, 'A worldwide hit.'), v(3, 2, 'A known Survivor song.')] }

/** Rocky's three tracks kept, each with what the test sets on its question, and a model that answers `answer` */
async function setup(answer: unknown, { marks = [{}, {}, {}] as Partial<Question>[], settings = {} } = {}) {
	const store = memoryStore(settings)
	let n = 0
	for (const [i, track] of [DISTANCE, TIGER, HEART].entries())
		await store.putQuestion({ ...soundtrackQuestion(ROCKY, track, { newId: () => `q${++n}`, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, i)) }), ...marks[i] })
	const provider = scriptedProvider({ byPrompt: (request: LlmRequest) => (request.system.includes('party game') ? answer : undefined) })
	const now = clock('2026-12-29T10:00:00Z')
	const router: RouterDeps = { providers: { anthropic: provider }, loadPrompt: PROMPTS, aiEnabled: async () => (await store.settings()).aiEnabled, stopped: stopGate(store, now) }
	return { store, provider, deps: { store, router, now } }
}

describe("the model judges the fame of a film's kept tracks", () => {
	it('sends the film and its numbered tracks, and stores each fame with its reason, the prompt and the date', async () => {
		const { store, provider, deps } = await setup(ROCKY_ANSWER)
		const summary = await judgeTrackFame([ROCKY], deps, { write: true })
		expect(summary.results).toEqual([
			{
				film: 1366,
				outcome: 'judged',
				verdicts: [
					{ id: 'q1', title: 'Going the Distance', artist: 'Bill Conti', fame: 0, reason: 'A score cue few would place.' },
					{ id: 'q2', title: 'Eye of the Tiger', artist: 'Survivor', fame: 3, reason: 'A worldwide hit.' },
					{ id: 'q3', title: 'Burning Heart', artist: 'Survivor', fame: 2, reason: 'A known Survivor song.' },
				],
			},
		])
		const [request] = provider.requests
		expect(request.model).toBe('claude-haiku-5-5')
		expect(request.user).toContain('Film: Rocky\nOriginal title: Rocky\nYear: 1976')
		expect(request.user).toContain('1. «Going the Distance» — Bill Conti — Rocky (Original Motion Picture Score)\n2. «Eye of the Tiger» — Survivor')
		expect(store.data.questions.map((q) => [q.fame, q.fameReason, q.prompt, q.model, q.fameAt])).toEqual([
			[0, 'A score cue few would place.', 'soundtrack-pick.v2.md', 'claude-haiku-5-5', '2026-12-29T10:00:00.000Z'],
			[3, 'A worldwide hit.', 'soundtrack-pick.v2.md', 'claude-haiku-5-5', '2026-12-29T10:00:00.000Z'],
			[2, 'A known Survivor song.', 'soundtrack-pick.v2.md', 'claude-haiku-5-5', '2026-12-29T10:00:00.000Z'],
		])
		// The game now never plays Going the Distance
		expect(drawStoredTrack(storedTracks(store.data.questions), () => 0)?.track.title).toBe('Eye of the Tiger')
		expect(store.data.questions).toHaveLength(3)
	})

	it('books the cost of every written call on the film and the day', async () => {
		const { store, deps } = await setup(ROCKY_ANSWER)
		const summary = await judgeTrackFame([ROCKY], deps, { write: true })
		// The scripted provider reports 100 tokens in and 50 out: Haiku at $0.1 and $0.5 per million
		const cost = (100 * 0.1 + 50 * 0.5) / 1_000_000
		expect(summary.usage.models['claude-haiku-5-5']).toEqual({ inputTokens: 100, outputTokens: 50 })
		expect(store.data.runs.get('film:1366')?.costUsd).toBeCloseTo(cost)
		expect(store.data.spend.get('2026-12-29')).toEqual({ costUsd: cost, questions: 0 })
	})

	it('returns the verdicts of a sample but writes nothing, not even the cost', async () => {
		const { store, deps } = await setup(ROCKY_ANSWER)
		const before = structuredClone(store.data.questions)
		const summary = await judgeTrackFame([ROCKY], deps, { write: false })
		expect(summary.results[0].outcome).toBe('sampled')
		expect(summary.results[0].verdicts?.map((verdict) => verdict.fame)).toEqual([0, 3, 2])
		expect(store.data.questions).toEqual(before)
		expect(store.data.runs.size).toBe(0)
		expect(store.data.spend.size).toBe(0)
	})

	it('never sends nor overwrites a track an admin set by hand', async () => {
		const { store, provider, deps } = await setup({ tracks: [v(1, 3, 'A hit.'), v(2, 2, 'Known.')] }, { marks: [{ fame: 2, manual: true, playable: true }, {}, {}] })
		const summary = await judgeTrackFame([ROCKY], deps, { write: true })
		expect(summary.results[0].verdicts?.map((verdict) => verdict.id)).toEqual(['q2', 'q3'])
		expect(provider.requests[0].user).not.toContain('Going the Distance')
		expect(store.data.questions[0]).toMatchObject({ fame: 2, manual: true, playable: true })
		expect(store.data.questions[0].fameReason).toBeUndefined()
		expect(store.data.questions.map((q) => q.fame)).toEqual([2, 3, 2])
	})

	it("never sends a track switched off because its album is another film's, and calls nothing when all are", async () => {
		const off = { playable: false, albumCheck: { belongs: false, reason: 'Rocky III’s album.', by: 'model' as const, prompt: 'soundtrack-album-check.v1.md', at: 'x' } }
		const some = await setup({ tracks: [v(1, 3, 'A hit.'), v(2, 2, 'Known.')] }, { marks: [{}, off, {}] })
		const summary = await judgeTrackFame([ROCKY], some.deps, { write: true })
		expect(summary.results[0].verdicts?.map((verdict) => verdict.id)).toEqual(['q1', 'q3'])
		expect(some.provider.requests[0].user).not.toContain('Eye of the Tiger')
		expect(some.store.data.questions.map((q) => q.fame)).toEqual([3, undefined, 2])

		const all = await setup(ROCKY_ANSWER, { marks: [off, off, off] })
		expect((await judgeTrackFame([ROCKY], all.deps, { write: true })).results).toEqual([{ film: 1366, outcome: 'off' }])
		expect(all.provider.requests).toEqual([])
	})

	it('skips a film whose tracks are all judged with today’s prompt, or all manual, and judges again with --redo', async () => {
		const judged = { fame: 1, prompt: 'soundtrack-pick.v2.md' }
		const { provider, deps } = await setup(ROCKY_ANSWER, { marks: [judged, judged, judged] })
		expect((await judgeTrackFame([ROCKY], deps, { write: true })).results[0].outcome).toBe('already')
		expect(provider.requests).toHaveLength(0)
		expect((await judgeTrackFame([ROCKY], deps, { write: true, redo: true })).results[0].outcome).toBe('judged')
		expect(provider.requests).toHaveLength(1)
		const manual = await setup(ROCKY_ANSWER, { marks: [{ manual: true }, { manual: true }, { manual: true }] })
		expect((await judgeTrackFame([ROCKY], manual.deps, { write: true, redo: true })).results[0].outcome).toBe('manual')
		expect(manual.provider.requests).toHaveLength(0)
	})

	it.each([
		['not judged', {}, {}, true],
		['judged with an older prompt', { fame: 2, prompt: 'soundtrack-pick.v1.md' }, {}, true],
		['judged with today’s prompt', { fame: 2, prompt: 'soundtrack-pick.v2.md' }, {}, false],
		['judged with today’s prompt, with --redo', { fame: 2, prompt: 'soundtrack-pick.v2.md' }, { redo: true }, true],
		['set by an admin, even with --redo', { fame: 0, manual: true }, { redo: true }, false],
	])('needs a verdict when %s: %s', (_, marks, options, expected) => {
		expect(needsFame(marks, options)).toBe(expected)
	})

	it('reports each film as soon as it is done, in order, with the same result the summary keeps', async () => {
		const { deps } = await setup(ROCKY_ANSWER)
		const seen: [number, string][] = []
		const summary = await judgeTrackFame([{ ...ROCKY, id: 1 }, ROCKY], deps, { write: true, onResult: (result) => seen.push([result.film, result.outcome]) })
		expect(seen).toEqual([
			[1, 'no-tracks'],
			[ROCKY.id, 'judged'],
		])
		expect(summary.results.map((result) => [result.film, result.outcome])).toEqual(seen)
	})

	it('reports a film with no kept track without a call', async () => {
		const { provider, deps } = await setup(ROCKY_ANSWER)
		expect((await judgeTrackFame([{ ...ROCKY, id: 1 }], deps, { write: true })).results).toEqual([{ film: 1, outcome: 'no-tracks' }])
		expect(provider.requests).toHaveLength(0)
	})

	it.each([
		['a track missing', { tracks: [v(1, 0, 'x'), v(2, 3, 'x')] }, 'invalid'],
		['a fame of 5', { tracks: [v(1, 0, 'x'), v(2, 5, 'x'), v(3, 2, 'x')] }, 'invalid'],
		['no answer', undefined, 'failed'],
	])('keeps nothing from an answer with %s, and goes on', async (_, answer, outcome) => {
		const { store, deps } = await setup(answer)
		const before = structuredClone(store.data.questions)
		const summary = await judgeTrackFame([ROCKY, { ...ROCKY, id: 1 }], deps, { write: true })
		expect(summary.results.map((r) => r.outcome)).toEqual([outcome, 'no-tracks'])
		expect(store.data.questions).toEqual(before)
	})

	it.each([
		['the kill switch is off', { aiEnabled: false }, 'disabled'],
		["the month's budget is spent", { monthlyBudgetUsd: 0 }, 'budget'],
		['a provider limit paused the bank', { pausedUntil: '2026-12-30T00:00:00Z' }, 'limit'],
	])('calls nothing and stops when %s', async (_, settings, stopped) => {
		const { store, provider, deps } = await setup(ROCKY_ANSWER, { settings })
		const before = structuredClone(store.data.questions)
		const summary = await judgeTrackFame([ROCKY, ROCKY], deps, { write: true })
		expect(summary.stopped).toBe(stopped)
		expect(summary.results).toEqual([])
		expect(provider.requests).toEqual([])
		expect(store.data.questions).toEqual(before)
	})

	it('estimates the cost of a run from Haiku’s price before anything is called', () => {
		// About 700 tokens in and 200 out per film, at $0.1 and $0.5 per million
		expect(estimateFameCostUsd(470)).toBeCloseTo((470 * 700 * 0.1 + 470 * 200 * 0.5) / 1_000_000)
	})
})

describe("the fame call's room to answer", () => {
	// Prod, 2026-12-30: with 500 tokens, every film with 4 to 6 tracks came back cut off and invalid
	// (Buscando a Nemo, Cadena perpetua, Up, Mi vecino Totoro…), so their tracks stayed unjudged.
	it(`fits a verdict with a full-length reason for each of a film's ${MAX_FILM_TRACKS} tracks`, () => {
		const perVerdict = Math.ceil(FAME_REASON_LENGTH / 3) + 20 // a token is about 3 characters of English; plus the JSON around it
		expect(TASKS[QuizTask.SoundtrackPick].maxOutputTokens).toBeGreaterThanOrEqual(MAX_FILM_TRACKS * perVerdict)
	})
})

describe("the famous songs call's room to answer", () => {
	it(`fits ${FAMOUS_LISTED_MAX} picks and ${FAMOUS_OTHERS_MAX} named songs, each with a full-length reason`, () => {
		const perPick = Math.ceil(FAME_REASON_LENGTH / 3) + 20
		const perNamed = perPick + 2 * 30 // a title and an artist besides
		expect(TASKS[QuizTask.SoundtrackFamous].maxOutputTokens).toBeGreaterThanOrEqual(FAMOUS_LISTED_MAX * perPick + FAMOUS_OTHERS_MAX * perNamed)
	})
})
