import { describe, expect, it } from 'vitest'
import { clock, counter, memoryStore, scriptedProvider } from '../../quiz/__tests__/fakes'
import type { LlmRequest } from '../../quiz/llm/provider'
import { EntityKind, type Question } from '../../quiz/model'
import { FAME_REASON_LENGTH } from '../../quiz/outputs'
import { promptLoader } from '../../quiz/prompts'
import type { RouterDeps } from '../../quiz/router'
import { stopGate } from '../../quiz/spend'
import { QuizTask, TASKS } from '../../quiz/tasks'
import { ALBUM_TRACKS_SHOWN, albumFilmOf, albumsToCheck, checkAlbums, checkStoredAlbums, collectionIdOf, estimateAlbumCheckCostUsd, needsAlbumCheck, ruleVerdict, storedAlbums } from '../albumCheck'
import { drawStoredTrack, soundtrackQuestion, storedTracks } from '../bank'
import { MAX_FILM_TRACKS } from '../famousSongs'
import type { SoundtrackTrack } from '../port'

const PROMPTS = promptLoader(new URL('../../../prompts', import.meta.url).pathname)
const SCARFACE = { id: 877, title: 'Scarface, el terror del hampa', original: 'Scarface', year: 1932 }
const TITANIC = { id: 597, title: 'Titanic', original: 'Titanic', year: 1997 }

const track = (id: string, title: string, artist: string, album: string, collection: number): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title,
	artist,
	album,
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/${collection}?i=${id}`,
})
// Scarface (1932) kept the 1983 remake's tracks (prod, 2026-12-30), and one more from its own album
const MORODER = 'Scarface (Original Motion Picture Soundtrack)'
const OWN = 'Scarface: Shame of the Nation (Original 1932 Score)'
const SCARFACE_TRACKS = [
	track('1', 'Push It to the Limit', 'Paul Engemann', MORODER, 100),
	track('2', 'Tony’s Theme', 'Giorgio Moroder', MORODER, 100),
	track('3', 'Main Title', 'Adolf Tandler', OWN, 200),
]

/** iTunes lookups by album id: the album's row and its tracks, out of order to show they are sorted */
const LOOKUPS: Record<string, unknown> = {
	'100': {
		results: [
			{ wrapperType: 'collection', collectionId: 100, collectionName: MORODER, artistName: 'Giorgio Moroder', releaseDate: '1983-12-09T08:00:00Z' },
			...['Scarface (Push It to the Limit)', 'Tony’s Theme', 'Rush Rush', 'Shake It Up', 'Vamos a bailar', 'She’s on Fire', 'Dance Dance Dance', 'Turn Out the Light', 'Gina’s and Elvira’s Theme']
				.map((trackName, i) => ({ wrapperType: 'track', kind: 'song', trackName, trackNumber: i + 1, discNumber: 1 }))
				.reverse(),
		],
	},
	'200': {
		results: [
			{ wrapperType: 'collection', collectionId: 200, collectionName: OWN, artistName: 'Adolf Tandler', releaseDate: '2011-05-01T08:00:00Z' },
			{ wrapperType: 'track', kind: 'song', trackName: 'Main Title', trackNumber: 1 },
		],
	},
}

function lookupGet(asked: string[], { fail = false } = {}) {
	return async (url: string) => {
		const id = new URL(url).searchParams.get('id') ?? ''
		asked.push(id)
		if (fail) return new Response('busy', { status: 503 })
		return new Response(JSON.stringify(LOOKUPS[id] ?? { results: [] }))
	}
}

type Answer = unknown | ((request: LlmRequest) => unknown)

/** A bank with Scarface's entity (its director, a lead and no saga) and `tracks` kept, each with what the test sets on its question */
async function setup(tracks: SoundtrackTrack[], answer: Answer, { marks = [] as Partial<Question>[], settings = {}, fail = false } = {}) {
	const store = memoryStore(settings)
	await store.putEntity({ id: 'film:877', kind: EntityKind.Film, name: SCARFACE.title, originalName: SCARFACE.original, year: 1932, tmdbId: 877, related: ['person:1', 'person:2'] })
	await store.putEntity({ id: 'person:1', kind: EntityKind.Person, name: 'Howard Hawks', tmdbId: 1, related: [] })
	await store.putEntity({ id: 'person:2', kind: EntityKind.Person, name: 'Paul Muni', tmdbId: 2, related: [] })
	const newId = counter('q')
	for (const [i, kept] of tracks.entries()) await store.putQuestion({ ...soundtrackQuestion(SCARFACE, kept, { newId, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, i)) }), ...marks[i] })
	const provider = scriptedProvider({ byPrompt: (request) => (typeof answer === 'function' ? answer(request) : answer) })
	const now = clock('2026-12-30T10:00:00Z')
	const router: RouterDeps = { providers: { anthropic: provider }, loadPrompt: PROMPTS, aiEnabled: async () => (await store.settings()).aiEnabled, stopped: stopGate(store, now) }
	const asked: string[] = []
	return { store, provider, asked, deps: { store, router, get: lookupGet(asked, { fail }), now } }
}

const REMAKE = { albums: [{ album: 1, belongs: false, reason: 'Giorgio Moroder scored the 1983 remake.' }] }
const byId = (questions: Question[], id: string) => questions.find((q) => q.id === id) as Question

describe('the free rules on an album found for a film', () => {
	const album = (name: string, released?: number, artist = 'Bill Conti') => ({ name, artist, ...(released ? { released } : {}), tracks: [] })
	const rocky = { title: 'Rocky', original: 'Rocky', year: 1976, people: [] }

	it.each([
		["another film's album by its name", album('Rocky II (Original Motion Picture Score)', 1979), { belongs: false, by: 'rule' }],
		["the film's own album, named after it and out with it", album('Rocky (Original Motion Picture Score)', 1976), { belongs: true, by: 'rule' }],
		['an album named after the film out the year after it', album('Rocky (Original Motion Picture Score)', 1977), { belongs: true, by: 'rule' }],
	])('decide %s', (_, which, verdict) => {
		expect(ruleVerdict(which, rocky)).toMatchObject(verdict)
	})

	it.each([
		['an album named after the film but released years later: a reissue, or a namesake', album('Rocky (Original Motion Picture Score)', 2006)],
		['an album with no release year', album('Rocky (Original Motion Picture Score)')],
		['an album named after the film with more than soundtrack words', album('Rocky: The Ultimate Collection', 1976)],
	])('leave the model to judge %s', (_, which) => {
		expect(ruleVerdict(which, rocky)).toBeNull()
	})
})

describe('the model call on the albums the rules leave open', () => {
	const scarface = { ...SCARFACE, people: ['Howard Hawks', 'Paul Muni'] }
	const moroder = { name: MORODER, artist: 'Giorgio Moroder', released: 1983, tracks: ['Tony’s Theme', 'Rush Rush'] }

	it('asks Haiku about the open albums only, with the film, its people and saga, and each album’s first tracks', async () => {
		const { provider, deps } = await setup([], REMAKE)
		const sequel = { name: 'Scarface 2 (Original Score)', artist: 'X', released: 1990, tracks: [] }
		const check = await checkAlbums({ ...scarface, saga: 'Scarface (Colección)' }, [sequel, moroder], deps.router)
		expect(provider.requests).toHaveLength(1)
		const [request] = provider.requests
		expect(request.model).toBe('claude-haiku-5-5')
		expect(request.maxOutputTokens).toBe(TASKS[QuizTask.SoundtrackAlbumCheck].maxOutputTokens)
		expect(request.user).toContain('Film: Scarface, el terror del hampa\nOriginal title: Scarface\nYear: 1932\nPeople: Howard Hawks, Paul Muni\nSaga: Scarface (Colección)')
		expect(request.user).toContain(`1. «${MORODER}» — Giorgio Moroder — released 1983\n   Tracks: «Tony’s Theme», «Rush Rush»`)
		expect(request.user).not.toContain('Scarface 2')
		expect(check.verdicts).toEqual([
			{ belongs: false, reason: expect.stringContaining('sequel'), by: 'rule' },
			{ belongs: false, reason: 'Giorgio Moroder scored the 1983 remake.', by: 'model' },
		])
		expect(check.usage.models['claude-haiku-5-5']).toEqual({ inputTokens: 100, outputTokens: 50 })
		expect(check.problem).toBeUndefined()
	})

	it('makes no call when the rules decide every album', async () => {
		const { provider, deps } = await setup([], REMAKE)
		const check = await checkAlbums({ ...TITANIC, people: [] }, [{ name: 'Titanic (Music from the Motion Picture)', artist: 'James Horner', released: 1997, tracks: [] }], deps.router)
		expect(provider.requests).toEqual([])
		expect(check.verdicts).toEqual([{ belongs: true, reason: expect.any(String), by: 'rule' }])
		expect(check.usage).toEqual({ models: {}, searches: 0 })
	})

	it.each([
		['an answer that breaks the schema', { albums: [{ album: 1, belongs: 'no', reason: 'x' }] }, 'invalid'],
		['a verdict for an album not on the list', { albums: [{ album: 2, belongs: false, reason: 'x' }] }, 'invalid'],
		['a failed call', undefined, 'failed'],
	])('keeps the album unjudged, not dropped, on %s, and reports it', async (_, answer, problem) => {
		const { deps } = await setup([], answer)
		const check = await checkAlbums(scarface, [moroder], deps.router)
		expect(check.verdicts).toEqual([null])
		expect(check.problem).toBe(problem)
	})

	it('makes no call with the kill switch off', async () => {
		const { provider, deps } = await setup([], REMAKE, { settings: { aiEnabled: false } })
		const check = await checkAlbums(scarface, [moroder], deps.router)
		expect(provider.requests).toEqual([])
		expect(check).toMatchObject({ verdicts: [null], problem: 'disabled' })
	})

	// v1 asked for the verdict first and to answer true when unsure: Haiku said true for La mujer pantera's
	// 1982 remake album while its reason said it was the remake's (prod, 2026-12-30)
	it('uses the prompt that asks for the reason first and a verdict that agrees with it', () => {
		expect(TASKS[QuizTask.SoundtrackAlbumCheck].prompt).toBe('soundtrack-album-check.v2.md')
		const [system] = PROMPTS('soundtrack-album-check.v2.md').split('<!-- user -->')
		expect(system.indexOf('`reason`')).toBeLessThan(system.indexOf('`belongs`'))
		expect(system).toMatch(/must agree with your reason/)
		expect(system).toMatch(/only when your reason itself is unsure/)
	})

	it(`has room to answer for each of a film's ${MAX_FILM_TRACKS} tracks on its own album, with a full-length reason`, () => {
		const perVerdict = Math.ceil(FAME_REASON_LENGTH / 3) + 20
		expect(TASKS[QuizTask.SoundtrackAlbumCheck].maxOutputTokens).toBeGreaterThanOrEqual(MAX_FILM_TRACKS * perVerdict)
	})
})

describe('the film as the album check sees it', () => {
	it('names its people in TMDB order and its saga, from the entities above it', async () => {
		const store = memoryStore()
		const entity = { id: 'film:1366', kind: EntityKind.Film, name: 'Rocky', year: 1976, tmdbId: 1366, related: ['saga:1', 'person:3', 'person:4'] }
		await store.putEntity({ id: 'saga:1', kind: EntityKind.Saga, name: 'Rocky - Colección', tmdbId: 1, related: [] })
		await store.putEntity({ id: 'person:3', kind: EntityKind.Person, name: 'John G. Avildsen', tmdbId: 3, related: [] })
		await store.putEntity({ id: 'person:4', kind: EntityKind.Person, name: 'Sylvester Stallone', tmdbId: 4, related: [] })
		expect(await albumFilmOf({ id: 1366, title: 'Rocky', year: 1976 }, entity, store)).toEqual({
			title: 'Rocky',
			year: 1976,
			people: ['John G. Avildsen', 'Sylvester Stallone'],
			saga: 'Rocky - Colección',
		})
		expect(await albumFilmOf({ id: 1366, title: 'Rocky', year: 1976 }, null, store)).toEqual({ title: 'Rocky', year: 1976, people: [] })
	})
})

describe("checking the albums of a film's stored tracks", () => {
	it("marks the tracks of another film's album not playable, with the verdict, and books the call", async () => {
		const { store, provider, asked, deps } = await setup(SCARFACE_TRACKS, (request: LlmRequest) =>
			request.user.includes('Adolf Tandler')
				? {
						albums: [
							{ album: 1, belongs: false, reason: 'Giorgio Moroder scored the 1983 remake.' },
							{ album: 2, belongs: true, reason: 'A reissue of the 1932 score.' },
						],
					}
				: null,
		)
		const summary = await checkStoredAlbums([SCARFACE], deps, { write: true })
		// One lookup per album, for its release year and tracks; one call for both
		expect(asked).toEqual(['100', '200'])
		expect(provider.requests).toHaveLength(1)
		const { user } = provider.requests[0]
		expect(user).toContain(`1. «${MORODER}» — Giorgio Moroder — released 1983\n   Tracks: «Scarface (Push It to the Limit)», «Tony’s Theme»`)
		// The first tracks in album order, no more than shown
		expect(user.match(/«[^»]+»/g)?.length).toBe(1 + ALBUM_TRACKS_SHOWN + 1 + 1)
		expect(user).toContain(`2. «${OWN}» — Adolf Tandler — released 2011`)
		const [push, theme, main] = ['q1', 'q2', 'q3'].map((id) => byId(store.data.questions, id))
		const check = { belongs: false, reason: 'Giorgio Moroder scored the 1983 remake.', by: 'model', prompt: 'soundtrack-album-check.v2.md', at: '2026-12-30T10:00:00.000Z' }
		expect(push).toMatchObject({ playable: false, albumCheck: check, updatedAt: '2026-12-30T10:00:00.000Z' })
		expect(theme).toMatchObject({ playable: false, albumCheck: check })
		expect(main.playable).toBeUndefined()
		expect(main.albumCheck).toMatchObject({ belongs: true, by: 'model' })
		expect(summary.results).toEqual([
			{
				film: 877,
				outcome: 'checked',
				albums: [
					{ album: expect.objectContaining({ name: MORODER, released: 1983 }), tracks: 2, verdict: expect.objectContaining({ belongs: false }) },
					{ album: expect.objectContaining({ name: OWN, released: 2011 }), tracks: 1, verdict: expect.objectContaining({ belongs: true }) },
				],
			},
		])
		expect(store.data.runs.get('film:877')?.costUsd).toBeCloseTo((100 * 0.1 + 50 * 0.5) / 1_000_000)
		// Once judged, only the own album's track may play
		expect(drawStoredTrack(storedTracks(store.data.questions.map((q) => ({ ...q, fame: 3 }))), () => 0)?.id).toBe('q3')
	})

	it('never sends nor touches a track an admin set by hand', async () => {
		const { store, provider, deps } = await setup(SCARFACE_TRACKS.slice(0, 1), REMAKE, { marks: [{ manual: true, playable: true }] })
		const summary = await checkStoredAlbums([SCARFACE], deps, { write: true })
		expect(provider.requests).toEqual([])
		expect(summary.results[0].outcome).toBe('already')
		expect(store.data.questions[0]).toMatchObject({ manual: true, playable: true })
		expect(store.data.questions[0].albumCheck).toBeUndefined()
	})

	it('writes nothing on a sample, not even the cost, and gives the verdicts', async () => {
		const { store, deps } = await setup(SCARFACE_TRACKS.slice(0, 2), REMAKE)
		const before = structuredClone(store.data.questions)
		const summary = await checkStoredAlbums([SCARFACE], deps, { write: false })
		expect(summary.results[0]).toMatchObject({ outcome: 'sampled', albums: [{ verdict: { belongs: false } }] })
		expect(store.data.questions).toEqual(before)
		expect(store.data.runs.size).toBe(0)
		expect(summary.usage.models['claude-haiku-5-5']).toEqual({ inputTokens: 100, outputTokens: 50 })
	})

	it('skips tracks checked with today’s prompt, and checks them again with --redo, switching a track back on when its album now belongs', async () => {
		const checked = { albumCheck: { belongs: false, reason: 'Old.', by: 'model' as const, prompt: 'soundtrack-album-check.v2.md', at: 'x' }, playable: false }
		const skipped = await setup(SCARFACE_TRACKS.slice(0, 1), REMAKE, { marks: [checked] })
		expect((await checkStoredAlbums([SCARFACE], skipped.deps, { write: true })).results[0].outcome).toBe('already')
		expect(skipped.provider.requests).toEqual([])

		const redone = await setup(SCARFACE_TRACKS.slice(0, 1), { albums: [{ album: 1, belongs: true, reason: 'Its own.' }] }, { marks: [checked] })
		await checkStoredAlbums([SCARFACE], redone.deps, { write: true, redo: true })
		expect(redone.store.data.questions[0].playable).toBeUndefined()
		expect(redone.store.data.questions[0].albumCheck).toMatchObject({ belongs: true, reason: 'Its own.' })
	})

	it('checks again a track checked with an older prompt', () => {
		expect(needsAlbumCheck({ albumCheck: { prompt: 'soundtrack-album-check.v1.md' } })).toBe(true)
		expect(needsAlbumCheck({ albumCheck: { prompt: 'soundtrack-album-check.v2.md' } })).toBe(false)
		expect(needsAlbumCheck({})).toBe(true)
		expect(needsAlbumCheck({ manual: true }, { redo: true })).toBe(false)
	})

	it.each([
		['an invalid answer', { albums: [] }, 'invalid'],
		['a failed call', undefined, 'failed'],
	])('keeps every track as it was on %s, marks none and reports it', async (_, answer, outcome) => {
		const { store, deps } = await setup(SCARFACE_TRACKS.slice(0, 2), answer)
		const before = structuredClone(store.data.questions)
		const summary = await checkStoredAlbums([SCARFACE], deps, { write: true })
		expect(summary.results[0].outcome).toBe(outcome)
		expect(store.data.questions).toEqual(before)
	})

	it('asks the model nothing when the album lookup fails, and reports the film as failed', async () => {
		const { store, provider, deps } = await setup(SCARFACE_TRACKS.slice(0, 1), REMAKE, { fail: true })
		const summary = await checkStoredAlbums([SCARFACE], deps, { write: true })
		expect(summary.results[0]).toMatchObject({ film: 877, outcome: 'failed', error: 'iTunes answered 503' })
		expect(provider.requests).toEqual([])
		expect(store.data.questions[0].albumCheck).toBeUndefined()
	})

	it('stops at the kill switch, the budget or a pause, and marks nothing', async () => {
		const off = await setup(SCARFACE_TRACKS.slice(0, 1), REMAKE, { settings: { aiEnabled: false } })
		expect((await checkStoredAlbums([SCARFACE], off.deps, { write: true })).stopped).toBe('disabled')
		const paused = await setup(SCARFACE_TRACKS.slice(0, 1), REMAKE, { settings: { pausedUntil: '2026-12-31T00:00:00Z' } })
		expect((await checkStoredAlbums([SCARFACE], paused.deps, { write: true })).stopped).toBe('limit')
		const spent = await setup(SCARFACE_TRACKS.slice(0, 1), REMAKE, { settings: { monthlyBudgetUsd: 0 } })
		expect((await checkStoredAlbums([SCARFACE], spent.deps, { write: true })).stopped).toBe('budget')
		for (const { store, provider } of [off, paused, spent]) {
			expect(provider.requests).toEqual([])
			expect(store.data.questions[0].albumCheck).toBeUndefined()
		}
	})
})

describe('grouping stored tracks by album', () => {
	it('puts each album once, in the order its first track was kept, with its album id from the track link', () => {
		const tracks = storedTracks(SCARFACE_TRACKS.map((kept, i) => soundtrackQuestion(SCARFACE, kept, { newId: () => `q${i}`, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, i)) })))
		expect(storedAlbums([tracks[2], tracks[0], tracks[1]]).map((album) => [album.name, album.collectionId, album.tracks.map((t) => t.id)])).toEqual([
			[OWN, 200, ['q2']],
			[MORODER, 100, ['q0', 'q1']],
		])
	})

	it.each([
		['https://music.apple.com/es/album/never-an-absolution/205743706?i=205743712&uo=4', 205743706],
		['https://music.apple.com/es/album/x/1?i=6', 1],
		['https://audio-ssl.itunes.apple.com/itunes-assets/1.m4a', null],
		['', null],
	])('reads the album id of %s', (link, id) => {
		expect(collectionIdOf(link)).toBe(id)
	})

	it('estimates a run before it starts: about a hundredth of a cent a film at Haiku’s price', () => {
		expect(estimateAlbumCheckCostUsd(0)).toBe(0)
		expect(estimateAlbumCheckCostUsd(475)).toBeGreaterThan(0.03)
		expect(estimateAlbumCheckCostUsd(475)).toBeLessThan(0.5)
	})
})

describe("the script's plan: the albums each film has to check, from a scan of the bank", () => {
	const row = (about: string, album: string, extra: Record<string, unknown> = {}) => ({ about, manual: undefined, body: { kind: 'audio', track: { album, artist: 'A', preview: 'p' } }, ...extra })
	const checked = { albumCheck: { prompt: 'soundtrack-album-check.v2.md' } }

	it('groups each film’s unchecked tracks by album, in film id order, leaving out manual and checked ones', () => {
		const rows = [
			row('film:877', MORODER),
			row('film:877', MORODER),
			row('film:877', OWN, checked),
			row('film:597', 'Titanic (Music from the Motion Picture)'),
			row('film:597', 'Titanic II', { manual: true }),
			row('film:1', 'X', checked),
			row('person:2', 'X'),
			{ about: 'film:3', body: { kind: 'open' } },
			row('film:4', 'No preview', { body: { kind: 'audio', track: { album: 'No preview', artist: 'A' } } }),
		]
		expect([...albumsToCheck(rows).entries()]).toEqual([
			['597', [{ name: 'Titanic (Music from the Motion Picture)', artist: 'A', tracks: 1 }]],
			['877', [{ name: MORODER, artist: 'A', tracks: 2 }]],
		])
	})

	it('takes the checked ones too with --redo, never a manual one', () => {
		const rows = [row('film:877', OWN, checked), row('film:877', MORODER, { manual: true })]
		expect([...albumsToCheck(rows, { redo: true }).entries()]).toEqual([['877', [{ name: OWN, artist: 'A', tracks: 1 }]]])
	})
})
