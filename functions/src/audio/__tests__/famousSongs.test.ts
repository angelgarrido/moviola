import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { clock, counter, memoryStore, scriptedProvider } from '../../quiz/__tests__/fakes'
import type { LlmRequest } from '../../quiz/llm/provider'
import { EntityKind, type Question } from '../../quiz/model'
import { parseFamousSongs } from '../../quiz/outputs'
import { promptLoader } from '../../quiz/prompts'
import type { RouterDeps } from '../../quiz/router'
import { stopGate } from '../../quiz/spend'
import { soundtrackQuestion, storedTracks } from '../bank'
import { addFamousSongs, estimateFamousCostUsd, MAX_FILM_TRACKS } from '../famousSongs'
import type { SoundtrackTrack } from '../port'

// Real iTunes song searches (country=ES, 2026-12-29), trimmed to the fields the choice reads, keyed by
// the term asked. A term not recorded answers empty.
const RECORDED: Record<string, string> = {
	'My Heart Will Go On Céline Dion': 'f_titanic',
	'Gonna Fly Now Bill Conti': 'f_rocky',
	'Eye of the Tiger Survivor': 'f_tiger',
}
const fixture = (name: string) => readFileSync(new URL(`./fixtures/itunes/${name}.json`, import.meta.url), 'utf8')

function recordedGet(asked: string[]) {
	return async (url: string) => {
		const term = new URL(url).searchParams.get('term') ?? ''
		asked.push(term)
		return new Response(RECORDED[term] ? fixture(RECORDED[term]) : '{"results":[]}')
	}
}

const cue = (id: string, title: string, artist = 'James Horner', album = 'Titanic (Music from the Motion Picture)'): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title,
	artist,
	album,
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/1?i=${id}`,
})
const TITANIC = { id: 597, title: 'Titanic', original: 'Titanic', year: 1997 }
const ROCKY = { id: 1366, title: 'Rocky', original: 'Rocky', year: 1976 }
const HORNER = [cue('1', 'Hymn to the Sea'), cue('2', 'Southampton'), cue('3', 'Rose')]

const PROMPTS = promptLoader(new URL('../../../prompts', import.meta.url).pathname)
const HEART = { title: 'My Heart Will Go On', artist: 'Céline Dion' }
const fameOf = (count: number) => ({ tracks: Array.from({ length: count }, (_, i) => ({ track: i + 1, fame: i === count - 1 ? 3 : 1, reason: 'Judged.' })) })

/**
 * A bank with the film's entity and `tracks` kept, each with what the test sets on its question; a model
 * that names `songs` and, when asked for the fame, gives each track 1 and the last one 3
 */
async function setup(film: typeof TITANIC, tracks: SoundtrackTrack[], songs: unknown, { marks = [] as Partial<Question>[], settings = {}, entity = {} } = {}) {
	const store = memoryStore(settings)
	await store.putEntity({ id: `film:${film.id}`, kind: EntityKind.Film, name: film.title, originalName: film.original, year: film.year, tmdbId: film.id, related: [], ...entity })
	const newId = counter('q')
	for (const [i, track] of tracks.entries()) await store.putQuestion({ ...soundtrackQuestion(film, track, { newId, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, i)) }), ...marks[i] })
	const provider = scriptedProvider({
		byPrompt: (request: LlmRequest) => {
			if (request.system.includes('best-known songs')) return songs
			if (request.system.includes('judge the music')) return fameOf((request.user.match(/^\d+\. /gm) ?? []).length)
			return undefined
		},
	})
	const now = clock('2026-12-29T10:00:00Z')
	const router: RouterDeps = { providers: { anthropic: provider }, loadPrompt: PROMPTS, aiEnabled: async () => (await store.settings()).aiEnabled, stopped: stopGate(store, now) }
	const asked: string[] = []
	return { store, provider, asked, deps: { store, router, get: recordedGet(asked), newId, now } }
}

const titles = (questions: Question[]) => storedTracks(questions).map((track) => track.track.title)

describe("the model names a film's best-known songs and the bank adds the ones iTunes confirms", () => {
	it('adds «My Heart Will Go On» to a Titanic that kept only score cues, and judges the fame of all four together', async () => {
		const { store, provider, asked, deps } = await setup(TITANIC, HORNER, { songs: [HEART] })
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(asked).toEqual(['My Heart Will Go On Céline Dion'])
		const [request] = provider.requests
		expect(request.model).toBe('claude-haiku-5-5')
		expect(request.user).toContain('Film: Titanic\nOriginal title: Titanic\nYear: 1997')
		expect(request.user).toContain('- Hymn to the Sea\n- Southampton\n- Rose')
		expect(summary.results[0]).toMatchObject({ film: 597, outcome: 'added', songs: [{ ...HEART, found: 'added' }] })
		const added = store.data.questions[3]
		expect(added).toMatchObject({ id: 'q4', about: 'film:597', type: 'soundtrack', status: 'active' })
		expect(added.body).toMatchObject({
			kind: 'audio',
			answer: 'Titanic',
			track: {
				provider: 'itunes',
				id: '205745391',
				// The note «(Love Theme from "Titanic")» is cut: it would give the film away
				title: 'My Heart Will Go On',
				album: 'Titanic (Music from the Motion Picture)',
				artwork: expect.stringMatching(/^https:\/\/is\d-ssl\.mzstatic\.com\/.*\/300x300bb\./),
			},
		})
		expect(JSON.stringify(added.body)).not.toMatch(/"title":"[^"]*Titanic/)
		// The fame call got the three old tracks and the new one, and every one is scored
		expect(provider.requests[1].user).toContain('4. «My Heart Will Go On» — James Horner & Céline Dion')
		expect(store.data.questions.map((q) => q.fame)).toEqual([1, 1, 1, 3])
		expect(store.data.entities.get('film:597')?.famousSearch).toEqual({ prompt: 'soundtrack-famous.v1.md', at: '2026-12-29T10:00:00.000Z' })
		// Both calls are booked on the film: 100 tokens in and 50 out each, at Haiku's price
		expect(store.data.runs.get('film:597')?.costUsd).toBeCloseTo((2 * (100 * 0.1 + 50 * 0.5)) / 1_000_000)
	})

	it('adds «Gonna Fly Now» to Rocky, but not «Eye of the Tiger», which is only on later films’ albums', async () => {
		const tracks = [cue('1', 'Going the Distance', 'Bill Conti', 'Rocky (Original Motion Picture Score)')]
		const { store, deps } = await setup(ROCKY, tracks, {
			songs: [
				{ title: 'Gonna Fly Now', artist: 'Bill Conti' },
				{ title: 'Eye of the Tiger', artist: 'Survivor' },
			],
		})
		const summary = await addFamousSongs([ROCKY], deps, { write: true })
		expect(summary.results[0].songs?.map((song) => [song.title, song.found])).toEqual([
			['Gonna Fly Now', 'added'],
			['Eye of the Tiger', 'not-found'],
		])
		expect(titles(store.data.questions)).toEqual(['Going the Distance', 'Gonna Fly Now'])
	})

	it('rejects a song iTunes has on no album of the film', async () => {
		const { store, deps } = await setup(TITANIC, HORNER, { songs: [{ title: 'Eye of the Tiger', artist: 'Survivor' }] })
		const before = structuredClone(store.data.questions)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results[0]).toMatchObject({ outcome: 'none', songs: [{ title: 'Eye of the Tiger', found: 'not-found' }] })
		expect(store.data.questions).toEqual(before)
		// Searched all the same: a rerun would ask the same and find the same
		expect(store.data.entities.get('film:597')?.famousSearch?.prompt).toBe('soundtrack-famous.v1.md')
	})

	it.each([
		['the same iTunes track', cue('205745391', 'Something else')],
		['the same name, as another version', cue('99', 'My Heart Will Go On (Love Theme from "Titanic")', 'Céline Dion')],
	])('skips a song already stored as %s', async (_, stored) => {
		const { store, deps } = await setup(TITANIC, [HORNER[0], stored], { songs: [HEART] })
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results[0]).toMatchObject({ outcome: 'none', songs: [{ found: 'duplicate' }] })
		expect(store.data.questions).toHaveLength(2)
	})

	it('never touches a track an admin set by hand, and never sends it for the fame', async () => {
		const { store, provider, deps } = await setup(TITANIC, HORNER, { songs: [HEART] }, { marks: [{ fame: 0, manual: true, playable: false }] })
		const before = structuredClone(store.data.questions[0])
		await addFamousSongs([TITANIC], deps, { write: true })
		expect(store.data.questions[0]).toEqual(before)
		expect(provider.requests[1].user).not.toContain('Hymn to the Sea')
		expect(store.data.questions.map((q) => q.fame)).toEqual([0, 1, 1, 3])
	})

	it(`keeps at most ${MAX_FILM_TRACKS} tracks a film, and asks nothing for a film already full`, async () => {
		const five = [...HORNER, cue('4', 'Unable to Stay, Unwilling to Leave'), cue('5', 'Take Her to Sea, Mr. Murdoch')]
		const songs = { songs: [{ title: 'Gonna Fly Now', artist: 'Bill Conti' }, HEART] }
		const { store, deps } = await setup(TITANIC, five, songs)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		// Gonna Fly Now isn't on a Titanic album; My Heart Will Go On is the sixth and last
		expect(summary.results[0].songs?.map((song) => song.found)).toEqual(['not-found', 'added'])
		expect(storedTracks(store.data.questions)).toHaveLength(MAX_FILM_TRACKS)

		const full = await setup(TITANIC, [...five, cue('6', 'Leaving Port')], songs)
		expect((await addFamousSongs([TITANIC], full.deps, { write: true })).results[0].outcome).toBe('full')
		expect(full.provider.requests).toHaveLength(0)
		expect(full.store.data.questions).toHaveLength(MAX_FILM_TRACKS)
	})

	it('stops at the cap within one answer', async () => {
		const five = [...HORNER, cue('4', 'Unable to Stay, Unwilling to Leave'), cue('5', 'Take Her to Sea, Mr. Murdoch')]
		const { store, deps } = await setup(TITANIC, five, { songs: [HEART, { title: 'My Heart Will Go On', artist: 'Céline Dion' }] })
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results[0].songs?.map((song) => song.found)).toEqual(['added', 'over-cap'])
		expect(storedTracks(store.data.questions)).toHaveLength(MAX_FILM_TRACKS)
	})

	it.each([
		['four songs', { songs: [HEART, HEART, HEART, HEART] }, 'invalid'],
		['an empty artist', { songs: [{ title: 'My Heart Will Go On', artist: ' ' }] }, 'invalid'],
		['no answer', undefined, 'failed'],
	])('stores nothing from an answer with %s, and tries the film again next run', async (_, songs, outcome) => {
		const { store, asked, deps } = await setup(TITANIC, HORNER, songs)
		const before = structuredClone(store.data.questions)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results).toEqual([{ film: 597, outcome }])
		expect(asked).toEqual([])
		expect(store.data.questions).toEqual(before)
		expect(store.data.entities.get('film:597')?.famousSearch).toBeUndefined()
	})

	it('skips a film searched with today’s prompt, searches it again with --redo or after a new prompt', async () => {
		const searched = { famousSearch: { prompt: 'soundtrack-famous.v1.md', at: '2026-12-28T10:00:00.000Z' } }
		const { provider, deps } = await setup(TITANIC, HORNER, { songs: [HEART] }, { entity: searched })
		expect((await addFamousSongs([TITANIC], deps, { write: true })).results).toEqual([{ film: 597, outcome: 'already' }])
		expect(provider.requests).toHaveLength(0)
		expect((await addFamousSongs([TITANIC], deps, { write: true, redo: true })).results[0].outcome).toBe('added')
		const older = await setup(TITANIC, HORNER, { songs: [] }, { entity: { famousSearch: { prompt: 'soundtrack-famous.v0.md', at: 'x' } } })
		expect((await addFamousSongs([TITANIC], older.deps, { write: true })).results[0].outcome).toBe('none')
	})

	it('prints what a sample would add and the fame of every track, writing nothing', async () => {
		const { store, deps } = await setup(TITANIC, HORNER, { songs: [HEART] })
		const before = structuredClone(store.data)
		const summary = await addFamousSongs([TITANIC], deps, { write: false })
		expect(summary.results[0]).toMatchObject({ outcome: 'sampled', songs: [{ ...HEART, found: 'added' }] })
		expect(summary.results[0].verdicts?.map((verdict) => [verdict.title, verdict.fame])).toEqual([
			['Hymn to the Sea', 1],
			['Southampton', 1],
			['Rose', 1],
			['My Heart Will Go On', 3],
		])
		expect(store.data).toEqual(before)
	})

	it.each([
		['the kill switch is off', { aiEnabled: false }, 'disabled'],
		["the month's budget is spent", { monthlyBudgetUsd: 0 }, 'budget'],
		['a provider limit paused the bank', { pausedUntil: '2026-12-30T00:00:00Z' }, 'limit'],
	])('calls nothing and stops when %s', async (_, settings, stopped) => {
		const { store, provider, deps } = await setup(TITANIC, HORNER, { songs: [HEART] }, { settings })
		const before = structuredClone(store.data.questions)
		const summary = await addFamousSongs([TITANIC, TITANIC], deps, { write: true })
		expect(summary.stopped).toBe(stopped)
		expect(summary.results).toEqual([])
		expect(provider.requests).toEqual([])
		expect(store.data.questions).toEqual(before)
	})

	it('reports a film whose iTunes search fails, keeps nothing and leaves it to search again', async () => {
		const { store, deps } = await setup(TITANIC, HORNER, { songs: [HEART] })
		const summary = await addFamousSongs([TITANIC, ROCKY], { ...deps, get: async () => new Response('', { status: 503 }) }, { write: true })
		expect(summary.results).toEqual([
			{ film: 597, outcome: 'failed', error: 'iTunes answered 503' },
			{ film: 1366, outcome: 'no-tracks' },
		])
		expect(store.data.questions).toHaveLength(3)
		expect(store.data.entities.get('film:597')?.famousSearch).toBeUndefined()
	})

	it('estimates a run from Haiku’s price: the songs call and the fame call per film', () => {
		const perFilm = (600 * 0.1 + 150 * 0.5 + 700 * 0.1 + 200 * 0.5) / 1_000_000
		expect(estimateFamousCostUsd(470)).toBeCloseTo(470 * perFilm)
	})
})

describe('the answer naming famous songs', () => {
	it.each([
		['no songs', { songs: [] }, []],
		['three songs, trimmed', { songs: [{ title: ' A ', artist: 'B' }, HEART, HEART] }, [{ title: 'A', artist: 'B' }, HEART, HEART]],
	])('is kept with %s', (_, output, expected) => {
		expect(parseFamousSongs(output)).toEqual(expected)
	})

	it.each([
		['four songs', { songs: [HEART, HEART, HEART, HEART] }],
		['a missing artist', { songs: [{ title: 'A' }] }],
		['an empty title', { songs: [{ title: '', artist: 'B' }] }],
		['a number for a title', { songs: [{ title: 3, artist: 'B' }] }],
		['no list', { songs: 'A' }],
		['not an object', null],
	])('is invalid with %s', (_, output) => {
		expect(parseFamousSongs(output)).toBeNull()
	})
})
