import { describe, expect, it } from 'vitest'
import { clock, memoryStore, scriptedProvider } from '../../quiz/__tests__/fakes'
import type { LlmRequest } from '../../quiz/llm/provider'
import { promptLoader } from '../../quiz/prompts'
import type { RouterDeps } from '../../quiz/router'
import { stopGate } from '../../quiz/spend'
import { pickStoredTrack, soundtrackQuestion, storedTracks } from '../bank'
import { estimatePickCostUsd, pickIconicTracks } from '../iconicPick'
import type { AudioProvider, SoundtrackTrack } from '../port'

const track = (id: string, title: string, trackNumber: number): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title,
	artist: 'Michael Giacchino',
	album: 'Up (Soundtrack from the Motion Picture)',
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/1?i=${id}`,
	trackNumber,
	score: 4,
})
const UP = { id: 14160, title: 'Up', original: 'Up', year: 2009 }
const CLUB = track('2', "We're In the Club Now", 2)
const MARRIED = track('3', 'Married Life', 3)
const BADGE = track('21', 'The Ellie Badge', 21)

const audioOf = (tracks: SoundtrackTrack[]): AudioProvider => ({ soundtracks: async () => tracks })
const PROMPTS = promptLoader(new URL('../../../prompts', import.meta.url).pathname)

/** A pick answered by the script for every film */
function setup(answer: unknown, { tracks = [CLUB, MARRIED, BADGE], settings = {} } = {}) {
	const store = memoryStore(settings)
	const provider = scriptedProvider({ byPrompt: (request: LlmRequest) => (request.system.includes('party game') ? answer : undefined) })
	const now = clock('2026-12-29T10:00:00Z')
	const router: RouterDeps = { providers: { anthropic: provider }, loadPrompt: PROMPTS, aiEnabled: async () => (await store.settings()).aiEnabled, stopped: stopGate(store, now) }
	let n = 0
	const deps = { store, audio: audioOf(tracks), router, newId: () => `new${++n}`, now }
	return { store, provider, deps }
}

/** Up's tracks as the bank kept them, the club cue first */
async function keep(store: ReturnType<typeof memoryStore>) {
	let n = 0
	for (const [i, t] of [CLUB, BADGE].entries()) await store.putQuestion(soundtrackQuestion(UP, t, { newId: () => `q${++n}`, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, i)) }))
}

describe('the model picks the iconic soundtrack track of a film', () => {
	it('sends the film and the numbered candidates, stores the pick as a new question and plays it first', async () => {
		const { store, provider, deps } = setup({ belongs: true, track: 2, reason: 'Married Life is the theme everyone remembers.' })
		await keep(store)
		const summary = await pickIconicTracks([UP], deps)
		expect(summary.results).toEqual([{ film: UP.id, outcome: 'picked', title: 'Married Life', reason: 'Married Life is the theme everyone remembers.' }])
		const [request] = provider.requests
		expect(request.model).toBe('claude-haiku-5-5')
		expect(request.user).toContain('Film: Up\nOriginal title: Up\nYear: 2009')
		expect(request.user).toContain("1. «We're In the Club Now» — Michael Giacchino — Up (Soundtrack from the Motion Picture) — track 2")
		expect(request.user).toContain('2. «Married Life»')
		const picked = store.data.questions.find((q) => q.pickedBy === 'llm')
		expect(picked).toMatchObject({ id: 'new1', about: 'film:14160', model: 'claude-haiku-5-5', prompt: 'soundtrack-pick.v1.md', pickReason: 'Married Life is the theme everyone remembers.' })
		expect(pickStoredTrack(storedTracks(store.data.questions))?.track.title).toBe('Married Life')
	})

	it('marks a kept track as the pick, without keeping it twice', async () => {
		const { store, deps } = setup({ belongs: true, track: 3, reason: 'The badge theme.' })
		await keep(store)
		await pickIconicTracks([UP], deps)
		expect(store.data.questions).toHaveLength(2)
		expect(store.data.questions.find((q) => q.pickedBy === 'llm')?.id).toBe('q2')
		expect(pickStoredTrack(storedTracks(store.data.questions))?.track.title).toBe('The Ellie Badge')
	})

	it('books the cost of every call on the film and the day', async () => {
		const { store, deps } = setup({ belongs: true, track: 2, reason: 'The theme.' })
		const summary = await pickIconicTracks([UP], deps)
		// The scripted provider reports 100 tokens in and 50 out: Haiku at $0.1 and $0.5 per million
		const cost = (100 * 0.1 + 50 * 0.5) / 1_000_000
		expect(summary.usage.models['claude-haiku-5-5']).toEqual({ inputTokens: 100, outputTokens: 50 })
		expect(store.data.runs.get('film:14160')?.costUsd).toBeCloseTo(cost)
		expect(store.data.spend.get('2026-12-29')).toEqual({ costUsd: cost, questions: 1 })
	})

	it("changes nothing when the model says no candidate is the film's, and reports it", async () => {
		const { store, deps } = setup({ belongs: false, track: 0, reason: 'These are tracks of the Persona video game, not the 1966 film.' })
		await keep(store)
		const summary = await pickIconicTracks([UP], deps)
		expect(summary.results).toEqual([{ film: UP.id, outcome: 'none', reason: 'These are tracks of the Persona video game, not the 1966 film.' }])
		expect(store.data.questions.some((q) => q.pickedBy)).toBe(false)
	})

	it.each([
		['a number outside the list', { belongs: true, track: 4, reason: 'x' }],
		['no reason', { belongs: true, track: 1, reason: '' }],
	])('keeps nothing from an answer with %s', async (_, answer) => {
		const { store, deps } = setup(answer)
		const summary = await pickIconicTracks([UP], deps)
		expect(summary.results[0].outcome).toBe('invalid')
		expect(store.data.questions).toEqual([])
	})

	it('does not ask again for a film that already has a pick, nor for one with no candidates', async () => {
		const { store, provider, deps } = setup({ belongs: true, track: 2, reason: 'The theme.' })
		await pickIconicTracks([UP], deps)
		const again = await pickIconicTracks([UP, { ...UP, id: 1 }], { ...deps, audio: { soundtracks: async (film) => ((film as typeof UP).id === 1 ? [] : [CLUB, MARRIED]) } })
		expect(again.results.map((r) => r.outcome)).toEqual(['already', 'no-tracks'])
		expect(provider.requests).toHaveLength(1)
		expect(store.data.questions).toHaveLength(1)
	})

	it.each([
		['the kill switch is off', { aiEnabled: false }, 'disabled'],
		["the month's budget is spent", { monthlyBudgetUsd: 0 }, 'budget'],
		['a provider limit paused the bank', { pausedUntil: '2026-12-30T00:00:00Z' }, 'limit'],
	])('calls nothing and stops when %s', async (_, settings, stopped) => {
		const { store, provider, deps } = setup({ belongs: true, track: 2, reason: 'The theme.' }, { settings })
		const summary = await pickIconicTracks([UP, { ...UP, id: 2 }], deps)
		expect(summary.stopped).toBe(stopped)
		expect(summary.results).toEqual([])
		expect(provider.requests).toEqual([])
		expect(store.data.questions).toEqual([])
	})

	it('estimates the cost of a run from Haiku’s price before anything is called', () => {
		// About 1,500 tokens in and 100 out per film, at $0.1 and $0.5 per million
		expect(estimatePickCostUsd(470)).toBeCloseTo((470 * 1_500 * 0.1 + 470 * 100 * 0.5) / 1_000_000)
	})
})
