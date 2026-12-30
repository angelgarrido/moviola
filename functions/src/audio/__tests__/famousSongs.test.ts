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
import { addFamousSongs, estimateFamousCostUsd, MAX_FILM_TRACKS, MIN_FAMOUS_FAME } from '../famousSongs'
import type { SoundtrackTrack } from '../port'

// Real iTunes answers (country=ES, 2026-12-29), trimmed to the fields the code reads: song searches by
// the term asked, album searches by the film's title and the chosen albums' lookups by id. Anything not
// recorded answers empty.
const SONGS: Record<string, string> = {
	'My Heart Will Go On Céline Dion': 'f_titanic',
	'Gonna Fly Now Bill Conti': 'f_rocky',
	'Eye of the Tiger Survivor': 'f_tiger',
}
const ALBUMS: Record<string, string> = { Titanic: 'fa_titanic', Rocky: 'fa_rocky' }
const LOOKUPS: Record<string, string> = { '205743706': 'fl_titanic', '1440832384': 'fl_rocky' }
const fixture = (name: string) => readFileSync(new URL(`./fixtures/itunes/${name}.json`, import.meta.url), 'utf8')

/** iTunes from the recordings; `asked` gets the song searches only, `albums` every album search and lookup */
function recordedGet(asked: string[], albums: string[], { noAlbums = false } = {}) {
	return async (url: string) => {
		const params = new URL(url).searchParams
		const term = params.get('term') ?? ''
		let name: string | undefined
		if (url.includes('/lookup?')) {
			albums.push(`lookup ${params.get('id')}`)
			name = LOOKUPS[params.get('id') ?? '']
		} else if (params.get('entity') === 'album') {
			albums.push(`album ${term}`)
			name = noAlbums ? undefined : ALBUMS[term]
		} else {
			asked.push(term)
			name = SONGS[term]
		}
		return new Response(name ? fixture(name) : '{"results":[]}')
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
const HEART = { title: 'My Heart Will Go On', artist: 'Céline Dion', fame: 3, reason: 'The film’s hit.' }
const fameOf = (count: number) => ({ tracks: Array.from({ length: count }, (_, i) => ({ track: i + 1, fame: i === count - 1 ? 3 : 1, reason: 'Judged.' })) })

/** The number the album list in the request gives a piece */
const numberOf = (user: string, title: string) => Number(new RegExp(`^(\\d+)\\. «${title}»`, 'm').exec(user)?.[1] ?? 0)
/** An answer picking these album pieces by name (looked up in the request) and naming `others` */
const picking =
	(titles: [string, number][], others: unknown[] = []) =>
	(user: string) => ({ listed: titles.map(([title, fame]) => ({ track: numberOf(user, title), fame, reason: `${title} is known.` })), others })

type Answer = unknown | ((user: string) => unknown)

/**
 * A bank with the film's entity and `tracks` kept, each with what the test sets on its question; a model
 * that answers the songs call with `answer` and, when asked for the fame, gives each track 1 and the last one 3
 */
async function setup(
	film: typeof TITANIC,
	tracks: SoundtrackTrack[],
	answer: Answer,
	{ marks = [] as Partial<Question>[], settings = {}, entity = {}, noAlbums = false, albumAnswer = undefined as unknown } = {},
) {
	const store = memoryStore(settings)
	await store.putEntity({ id: `film:${film.id}`, kind: EntityKind.Film, name: film.title, originalName: film.original, year: film.year, tmdbId: film.id, related: [], ...entity })
	const newId = counter('q')
	for (const [i, track] of tracks.entries()) await store.putQuestion({ ...soundtrackQuestion(film, track, { newId, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, i)) }), ...marks[i] })
	const provider = scriptedProvider({
		byPrompt: (request: LlmRequest) => {
			if (request.system.includes('pick the music')) return typeof answer === 'function' ? answer(request.user) : answer
			if (request.system.includes('judge the music')) return fameOf((request.user.match(/^\d+\. /gm) ?? []).length)
			if (request.system.includes('check the music')) return albumAnswer
			return undefined
		},
	})
	const now = clock('2026-12-29T10:00:00Z')
	const router: RouterDeps = { providers: { anthropic: provider }, loadPrompt: PROMPTS, aiEnabled: async () => (await store.settings()).aiEnabled, stopped: stopGate(store, now) }
	const asked: string[] = []
	const albums: string[] = []
	return { store, provider, asked, albums, deps: { store, router, get: recordedGet(asked, albums, { noAlbums }), newId, now } }
}

const titles = (questions: Question[]) => storedTracks(questions).map((track) => track.track.title)
const found = (songs: { title: string; from: string; found: string }[] | undefined) => songs?.map((song) => [song.title, song.from, song.found])

describe("the film's album is looked up and the model picks its famous pieces by number", () => {
	it('adds «My Heart Will Go On» to a Titanic that kept only score cues, from the album, with no song search', async () => {
		const { store, provider, asked, albums, deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]))
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(albums).toEqual(['album Titanic', 'lookup 205743706'])
		expect(asked).toEqual([])
		const [request] = provider.requests
		expect(request.model).toBe('claude-haiku-5-5')
		expect(request.user).toContain('Film: Titanic\nOriginal title: Titanic\nYear: 1997')
		expect(request.user).toContain('Tracks already kept:\n- Hymn to the Sea\n- Southampton\n- Rose')
		// The album in its order, without the kept pieces, the lesser takes («Rose (Instrumental)») and the
		// names that give the film away («Death of Titanic»); the note «(Love Theme from "Titanic")» is cut
		expect(request.user).toContain("The film's album:\n1. «Never an Absolution» — James Horner & Orchestra\n2. «Distant Memories»")
		expect(request.user).toContain('«My Heart Will Go On» — James Horner & Céline Dion')
		expect(request.user).not.toMatch(/^\d+\. «(Southampton|Hymn to the Sea|Rose|Death of Titanic)/m)
		expect(summary.results[0]).toMatchObject({ film: 597, outcome: 'added' })
		expect(found(summary.results[0].songs)).toEqual([['My Heart Will Go On', 'album', 'added']])
		const added = store.data.questions[3]
		expect(added).toMatchObject({ id: 'q4', about: 'film:597', type: 'soundtrack', status: 'active' })
		expect(added.body).toMatchObject({
			kind: 'audio',
			answer: 'Titanic',
			track: {
				provider: 'itunes',
				id: '205745391',
				title: 'My Heart Will Go On',
				album: 'Titanic (Music from the Motion Picture)',
				artwork: expect.stringMatching(/^https:\/\/is\d-ssl\.mzstatic\.com\/.*\/300x300bb\./),
			},
		})
		expect(JSON.stringify(added.body)).not.toMatch(/"title":"[^"]*Titanic/)
		// The fame call got the three old tracks and the new one, and every one is scored
		expect(provider.requests[1].user).toContain('4. «My Heart Will Go On» — James Horner & Céline Dion')
		expect(store.data.questions.map((q) => q.fame)).toEqual([1, 1, 1, 3])
		expect(store.data.entities.get('film:597')?.famousSearch).toEqual({ prompt: 'soundtrack-famous.v2.md', at: '2026-12-29T10:00:00.000Z' })
		// Both calls are booked on the film: 100 tokens in and 50 out each, at Haiku's price
		expect(store.data.runs.get('film:597')?.costUsd).toBeCloseTo((2 * (100 * 0.1 + 50 * 0.5)) / 1_000_000)
	})

	it('adds «Gonna Fly Now» from Rocky’s album and searches «Eye of the Tiger», named off the list, which only later films’ albums have', async () => {
		const tracks = [cue('1', 'Going the Distance', 'Bill Conti', 'Rocky (Original Motion Picture Score)')]
		const { store, asked, deps } = await setup(ROCKY, tracks, picking([['Gonna Fly Now', 3]], [{ title: 'Eye of the Tiger', artist: 'Survivor', fame: 3, reason: 'A hit.' }]))
		const summary = await addFamousSongs([ROCKY], deps, { write: true })
		expect(found(summary.results[0].songs)).toEqual([
			['Gonna Fly Now', 'album', 'added'],
			['Eye of the Tiger', 'search', 'not-found'],
		])
		expect(asked).toEqual(['Eye of the Tiger Survivor'])
		expect(titles(store.data.questions)).toEqual(['Going the Distance', 'Gonna Fly Now'])
	})

	it('adds a famous song named off the list when iTunes has it on the film’s album', async () => {
		const { store, asked, deps } = await setup(ROCKY, [cue('1', 'Going the Distance', 'Bill Conti', 'Rocky (Original Motion Picture Score)')], {
			listed: [],
			others: [{ title: 'Gonna Fly Now', artist: 'Bill Conti', fame: 3, reason: 'The theme.' }],
		})
		const summary = await addFamousSongs([ROCKY], deps, { write: true })
		// It was on the list too: picked by name, it is found by the search all the same
		expect(found(summary.results[0].songs)).toEqual([['Gonna Fly Now', 'search', 'added']])
		expect(asked).toEqual(['Gonna Fly Now Bill Conti'])
		expect(titles(store.data.questions)).toEqual(['Going the Distance', 'Gonna Fly Now'])
	})

	it('falls back to the songs named off the list when the store has no album of the film', async () => {
		const { store, provider, asked, deps } = await setup(TITANIC, HORNER, { listed: [], others: [HEART] }, { noAlbums: true })
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(provider.requests[0].user).toContain("The film's album:\n(no album of the film in the store)")
		expect(asked).toEqual(['My Heart Will Go On Céline Dion'])
		expect(found(summary.results[0].songs)).toEqual([['My Heart Will Go On', 'search', 'added']])
		expect(titles(store.data.questions)).toEqual(['Hymn to the Sea', 'Southampton', 'Rose', 'My Heart Will Go On'])
	})

	it(`adds only picks of fame ${MIN_FAMOUS_FAME} or more, and neither stores nor searches the rest`, async () => {
		const answer = picking(
			[
				['My Heart Will Go On', 3],
				['The Sinking', 1],
			],
			[{ title: 'Eye of the Tiger', artist: 'Survivor', fame: 1, reason: 'A hit, but not this film’s.' }],
		)
		const { store, asked, deps } = await setup(TITANIC, HORNER, answer)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(found(summary.results[0].songs)).toEqual([
			['My Heart Will Go On', 'album', 'added'],
			['The Sinking', 'album', 'skipped'],
			['Eye of the Tiger', 'search', 'skipped'],
		])
		expect(summary.results[0].songs?.map((song) => song.fame)).toEqual([3, 1, 1])
		expect(asked).toEqual([])
		expect(titles(store.data.questions)).toEqual(['Hymn to the Sea', 'Southampton', 'Rose', 'My Heart Will Go On'])
	})

	it('adds nothing, and still marks the film searched, when every pick is below the minimum fame', async () => {
		const tracks = [cue('1', 'Going the Distance', 'Bill Conti', 'Rocky (Original Motion Picture Score)')]
		const { store, provider, deps } = await setup(ROCKY, tracks, picking([['Gonna Fly Now', 1]]))
		const summary = await addFamousSongs([ROCKY], deps, { write: true })
		expect(summary.results[0]).toMatchObject({ outcome: 'none', songs: [{ title: 'Gonna Fly Now', fame: 1, found: 'skipped' }] })
		expect(titles(store.data.questions)).toEqual(['Going the Distance'])
		// Nothing added, so no fame call
		expect(provider.requests).toHaveLength(1)
		expect(store.data.entities.get('film:1366')?.famousSearch?.prompt).toBe('soundtrack-famous.v2.md')
	})

	it('adds nothing and searches nothing when the model finds no famous piece', async () => {
		const { store, asked, deps } = await setup(TITANIC, HORNER, { listed: [], others: [] })
		const before = structuredClone(store.data.questions)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results[0]).toEqual({ film: 597, outcome: 'none', album: expect.objectContaining({ name: 'Titanic (Music from the Motion Picture)' }), songs: [] })
		expect(asked).toEqual([])
		expect(store.data.questions).toEqual(before)
		// Searched all the same: a rerun would ask the same and find the same
		expect(store.data.entities.get('film:597')?.famousSearch?.prompt).toBe('soundtrack-famous.v2.md')
	})

	it.each([
		['the same iTunes track', cue('205745391', 'Something else')],
		['the same name, as another version', cue('99', 'My Heart Will Go On (Love Theme from "Titanic")', 'Céline Dion')],
	])('skips a song named off the list that is already stored as %s', async (_, stored) => {
		const { store, deps } = await setup(TITANIC, [HORNER[0], stored], { listed: [], others: [HEART] }, { noAlbums: true })
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results[0]).toMatchObject({ outcome: 'none', songs: [{ found: 'duplicate' }] })
		expect(store.data.questions).toHaveLength(2)
	})

	it('never touches a track an admin set by hand, and never sends it for the fame', async () => {
		const { store, provider, deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]), { marks: [{ fame: 0, manual: true, playable: false }] })
		const before = structuredClone(store.data.questions[0])
		await addFamousSongs([TITANIC], deps, { write: true })
		expect(store.data.questions[0]).toEqual(before)
		expect(provider.requests[1].user).not.toContain('Hymn to the Sea')
		expect(store.data.questions.map((q) => q.fame)).toEqual([0, 1, 1, 3])
	})

	it(`keeps at most ${MAX_FILM_TRACKS} tracks a film, the best-known picks first, and asks nothing for a film already full`, async () => {
		const five = [...HORNER, cue('4', 'Unable to Stay, Unwilling to Leave'), cue('5', 'Take Her to Sea, Mr. Murdoch')]
		const answer = picking(
			[
				['The Sinking', 1],
				['My Heart Will Go On', 3],
			],
			[{ title: 'Gonna Fly Now', artist: 'Bill Conti', fame: 2, reason: 'x' }],
		)
		const { store, asked, deps } = await setup(TITANIC, five, answer)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(found(summary.results[0].songs)).toEqual([
			['My Heart Will Go On', 'album', 'added'],
			['The Sinking', 'album', 'skipped'],
			['Gonna Fly Now', 'search', 'over-cap'],
		])
		// Nothing is searched past the cap
		expect(asked).toEqual([])
		expect(storedTracks(store.data.questions)).toHaveLength(MAX_FILM_TRACKS)

		const full = await setup(TITANIC, [...five, cue('6', 'Leaving Port')], answer)
		expect((await addFamousSongs([TITANIC], full.deps, { write: true })).results[0].outcome).toBe('full')
		expect(full.provider.requests).toHaveLength(0)
		expect(full.albums).toEqual([])
		expect(full.store.data.questions).toHaveLength(MAX_FILM_TRACKS)
	})

	it.each([
		['a number off the album list', { listed: [{ track: 99, fame: 3, reason: 'x' }], others: [] }, 'invalid'],
		['three songs off the list', { listed: [], others: [HEART, HEART, HEART] }, 'invalid'],
		['a fame of 0', { listed: [], others: [{ ...HEART, fame: 0 }] }, 'invalid'],
		['no answer', undefined, 'failed'],
	])('stores nothing from an answer with %s, and tries the film again next run', async (_, answer, outcome) => {
		const { store, asked, deps } = await setup(TITANIC, HORNER, answer)
		const before = structuredClone(store.data.questions)
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(summary.results).toEqual([{ film: 597, outcome }])
		expect(asked).toEqual([])
		expect(store.data.questions).toEqual(before)
		expect(store.data.entities.get('film:597')?.famousSearch).toBeUndefined()
	})

	it('reports each film as soon as it is done, in order, with the same result the summary keeps', async () => {
		const searched = { famousSearch: { prompt: 'soundtrack-famous.v2.md', at: '2026-12-28T10:00:00.000Z' } }
		const { deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]), { entity: searched })
		const seen: [number, string][] = []
		const summary = await addFamousSongs([TITANIC, TITANIC], deps, { write: true, onResult: (result) => seen.push([result.film, result.outcome]) })
		expect(seen).toEqual([
			[597, 'already'],
			[597, 'already'],
		])
		expect(summary.results.map((result) => [result.film, result.outcome])).toEqual(seen)
	})

	it('skips a film searched with today’s prompt, searches it again with --redo or after a new prompt', async () => {
		const searched = { famousSearch: { prompt: 'soundtrack-famous.v2.md', at: '2026-12-28T10:00:00.000Z' } }
		const answer = picking([['My Heart Will Go On', 3]])
		const { provider, albums, deps } = await setup(TITANIC, HORNER, answer, { entity: searched })
		expect((await addFamousSongs([TITANIC], deps, { write: true })).results).toEqual([{ film: 597, outcome: 'already' }])
		expect(provider.requests).toHaveLength(0)
		expect(albums).toEqual([])
		expect((await addFamousSongs([TITANIC], deps, { write: true, redo: true })).results[0].outcome).toBe('added')
		const older = await setup(TITANIC, HORNER, { listed: [], others: [] }, { entity: { famousSearch: { prompt: 'soundtrack-famous.v1.md', at: 'x' } } })
		expect((await addFamousSongs([TITANIC], older.deps, { write: true })).results[0].outcome).toBe('none')
	})

	it('prints what a sample would add and the fame of every track, writing nothing', async () => {
		const { store, deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]))
		const before = structuredClone(store.data)
		const summary = await addFamousSongs([TITANIC], deps, { write: false })
		expect(summary.results[0]).toMatchObject({ outcome: 'sampled', songs: [{ title: 'My Heart Will Go On', from: 'album', fame: 3, found: 'added' }] })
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
		const { store, provider, deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]), { settings })
		const before = structuredClone(store.data.questions)
		const summary = await addFamousSongs([TITANIC, TITANIC], deps, { write: true })
		expect(summary.stopped).toBe(stopped)
		expect(summary.results).toEqual([])
		expect(provider.requests).toEqual([])
		expect(store.data.questions).toEqual(before)
	})

	it('reports a film whose album lookup fails, asks no model, keeps nothing and leaves it to search again', async () => {
		const { store, provider, deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]))
		const summary = await addFamousSongs([TITANIC, ROCKY], { ...deps, get: async () => new Response('', { status: 503 }) }, { write: true })
		expect(summary.results).toEqual([
			{ film: 597, outcome: 'failed', error: 'iTunes answered 503' },
			{ film: 1366, outcome: 'no-tracks' },
		])
		expect(provider.requests).toHaveLength(0)
		expect(store.data.questions).toHaveLength(3)
		expect(store.data.entities.get('film:597')?.famousSearch).toBeUndefined()
	})

	it('reports a film whose search for a song off the list fails, keeping nothing', async () => {
		const { store, deps } = await setup(TITANIC, HORNER, { listed: [], others: [HEART] })
		const get = deps.get
		const failing = async (url: string) => (new URL(url).searchParams.get('entity') === 'song' && !url.includes('/lookup?') ? new Response('', { status: 503 }) : get(url))
		const summary = await addFamousSongs([TITANIC], { ...deps, get: failing }, { write: true })
		expect(summary.results).toEqual([{ film: 597, outcome: 'failed', error: 'iTunes answered 503' }])
		expect(store.data.questions).toHaveLength(3)
	})

	it('estimates a run from Haiku’s price: the songs call with the album list and the fame call per film', () => {
		const perFilm = (1_100 * 0.1 + 250 * 0.5 + 700 * 0.1 + 200 * 0.5) / 1_000_000
		expect(estimateFamousCostUsd(474)).toBeCloseTo(474 * perFilm)
	})
})

describe("the film's album is checked before the model picks from it", () => {
	// Scarface (1932): the album search by its title finds the 1983 remake's album, which the rules leave to the model
	const SCARFACE = { id: 877, title: 'Scarface, el terror del hampa', original: 'Scarface', year: 1932 }
	const preview = (id: number) => `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`
	const remake = { collectionId: 100, collectionName: 'Scarface (Original Motion Picture Soundtrack)', artistName: 'Giorgio Moroder', releaseDate: '1983-12-09T08:00:00Z' }
	const remakeSong = (trackId: number, trackName: string, trackNumber: number) => ({
		wrapperType: 'track',
		kind: 'song',
		...remake,
		trackId,
		trackName,
		trackNumber,
		previewUrl: preview(trackId),
		trackViewUrl: `https://music.apple.com/es/album/x/100?i=${trackId}`,
	})
	const scarfaceGet = async (url: string) => {
		const params = new URL(url).searchParams
		if (url.includes('/lookup?') && params.get('id') === '100')
			return new Response(JSON.stringify({ results: [{ wrapperType: 'collection', ...remake }, remakeSong(11, 'Push It to the Limit', 1), remakeSong(12, 'Tony’s Theme', 2)] }))
		if (params.get('entity') === 'album' && params.get('term') === 'Scarface') return new Response(JSON.stringify({ results: [{ wrapperType: 'collection', ...remake }] }))
		return new Response('{"results":[]}')
	}
	const kept = [cue('1', 'Main Title', 'Adolf Tandler', 'Scarface: Shame of the Nation (Original 1932 Score)')]
	const REMAKE = { albums: [{ album: 1, belongs: false, reason: 'Giorgio Moroder scored the 1983 remake.' }] }

	it("lists none of another film's album to the model, and says why", async () => {
		const { store, provider, deps } = await setup(SCARFACE, kept, { listed: [], others: [] }, { albumAnswer: REMAKE })
		const summary = await addFamousSongs([SCARFACE], { ...deps, get: scarfaceGet }, { write: true })
		const [check, songs] = provider.requests
		expect(check.system).toContain('check the music')
		expect(check.user).toContain('1. «Scarface (Original Motion Picture Soundtrack)» — Giorgio Moroder — released 1983\n   Tracks: «Push It to the Limit», «Tony’s Theme»')
		expect(songs.user).toContain("The film's album:\n(no album of the film in the store)")
		expect(songs.user).not.toContain('Push It to the Limit')
		expect(summary.results[0]).toMatchObject({ outcome: 'none', album: { name: 'Scarface (Original Motion Picture Soundtrack)', verdict: { belongs: false, by: 'model' } } })
		// Both calls booked on the film
		expect(store.data.runs.get('film:877')?.costUsd).toBeCloseTo((2 * (100 * 0.1 + 50 * 0.5)) / 1_000_000)
	})

	it.each([
		['the album is the film’s', { albums: [{ album: 1, belongs: true, reason: 'Its own.' }] }],
		['the answer is invalid, so nothing is dropped', { albums: [] }],
		['the call failed, so nothing is dropped', undefined],
	])('lists the album as before when %s', async (_, albumAnswer) => {
		const { provider, deps } = await setup(SCARFACE, kept, { listed: [], others: [] }, { albumAnswer })
		await addFamousSongs([SCARFACE], { ...deps, get: scarfaceGet }, { write: true })
		expect(provider.requests.at(-1)?.user).toContain("The film's album:\n1. «Push It to the Limit» — Giorgio Moroder\n2. «Tony’s Theme» — Giorgio Moroder")
	})

	it('makes no album call when the album is named after the film and out with it', async () => {
		const { provider, deps } = await setup(TITANIC, HORNER, picking([['My Heart Will Go On', 3]]))
		const summary = await addFamousSongs([TITANIC], deps, { write: true })
		expect(provider.requests.some((request) => request.system.includes('check the music'))).toBe(false)
		expect(summary.results[0].album).toMatchObject({ name: 'Titanic (Music from the Motion Picture)', released: 1997, verdict: { belongs: true, by: 'rule' } })
	})
})

describe('the answer picking famous songs', () => {
	const pick = (track: unknown, fame: unknown = 2, reason: unknown = 'Known.') => ({ track, fame, reason })
	it.each([
		['nothing', { listed: [], others: [] }, { listed: [], others: [] }],
		[
			'picks by number, as indexes from 0, and two songs off the list, trimmed',
			{ listed: [pick(3, 3, ' A hit. '), pick(1)], others: [{ ...HEART, title: ' My Heart Will Go On ' }, HEART] },
			{
				listed: [
					{ index: 2, fame: 3, reason: 'A hit.' },
					{ index: 0, fame: 2, reason: 'Known.' },
				],
				others: [HEART, HEART],
			},
		],
	])('is kept with %s', (_, output, expected) => {
		expect(parseFamousSongs(output, 3)).toEqual(expected)
	})

	it.each([
		['a number off the list', { listed: [pick(4)], others: [] }],
		['a number below 1', { listed: [pick(0)], others: [] }],
		['a number twice', { listed: [pick(1), pick(1)], others: [] }],
		['a number that is not whole', { listed: [pick(1.5)], others: [] }],
		['seven picks', { listed: [1, 2, 3, 1, 2, 3, 1].map((n) => pick(n)), others: [] }],
		['a pick of fame 0', { listed: [pick(1, 0)], others: [] }],
		['a pick without a reason', { listed: [pick(1, 2, ' ')], others: [] }],
		['three songs off the list', { listed: [], others: [HEART, HEART, HEART] }],
		['a song without an artist', { listed: [], others: [{ title: 'A', fame: 2, reason: 'x' }] }],
		['a song of fame 4', { listed: [], others: [{ ...HEART, fame: 4 }] }],
		['a song without a reason', { listed: [], others: [{ ...HEART, reason: '' }] }],
		['a pick that is no object', { listed: [1], others: [] }],
		['no others', { listed: [] }],
		['not an object', null],
	])('is invalid with %s', (_, output) => {
		expect(parseFamousSongs(output, 3)).toBeNull()
	})
})
