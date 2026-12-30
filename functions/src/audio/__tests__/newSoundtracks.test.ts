import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { clock, counter, memoryStore, scriptedProvider } from '../../quiz/__tests__/fakes'
import type { LlmRequest } from '../../quiz/llm/provider'
import { EntityKind, type Question } from '../../quiz/model'
import { promptLoader } from '../../quiz/prompts'
import type { RouterDeps } from '../../quiz/router'
import { stopGate } from '../../quiz/spend'
import type { BankSettings, EntityItem } from '../../quiz/store'
import { drawStoredTrack, findSoundtrack, storedTracks } from '../bank'
import { filmsAwaitingFame, judgeNewSoundtracks, NEW_SOUNDTRACK_FILMS_PER_NIGHT } from '../newSoundtracks'
import type { AudioProvider, SoundtrackTrack } from '../port'

// The recorded iTunes answers famousSongs.test.ts uses: Titanic's album search and its lookup
const fixture = (name: string) => readFileSync(new URL(`./fixtures/itunes/${name}.json`, import.meta.url), 'utf8')
function recordedGet(asked: string[]) {
	return async (url: string) => {
		const params = new URL(url).searchParams
		asked.push(url.includes('/lookup?') ? `lookup ${params.get('id')}` : `${params.get('entity') ?? 'song'} ${params.get('term')}`)
		if (url.includes('/lookup?') && params.get('id') === '205743706') return new Response(fixture('fl_titanic'))
		if (params.get('entity') === 'album' && params.get('term') === 'Titanic') return new Response(fixture('fa_titanic'))
		return new Response('{"results":[]}')
	}
}

const cue = (id: string, title: string): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title,
	artist: 'James Horner',
	album: 'Titanic (Music from the Motion Picture)',
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/205743706?i=${id}`,
})
const TITANIC = { id: 597, title: 'Titanic', original: 'Titanic', year: 1997 }
const HORNER = [cue('1', 'Hymn to the Sea'), cue('2', 'Southampton'), cue('3', 'Rose')]
const TITANIC_ENTITY: EntityItem = { id: 'film:597', kind: EntityKind.Film, name: 'Titanic', originalName: 'Titanic', year: 1997, tmdbId: 597, related: [] }

const PROMPTS = promptLoader(new URL('../../../prompts', import.meta.url).pathname)
/** The album's pick: «My Heart Will Go On», found by its number in the request */
const pickHeart = (user: string) => ({ listed: [{ track: Number(/^(\d+)\. «My Heart Will Go On»/m.exec(user)?.[1]), fame: 3, reason: 'The hit.' }], others: [] })
/** Every track judged 0 but the last, judged 3 */
const fameOf = (user: string) => {
	const count = (user.match(/^\d+\. /gm) ?? []).length
	return { tracks: Array.from({ length: count }, (_, i) => ({ track: i + 1, fame: i === count - 1 ? 3 : 0, reason: 'Judged.' })) }
}

/** A film whose first game kept its iTunes tracks (findSoundtrack), none judged yet */
async function setup({ settings = {} as Partial<BankSettings>, entity = TITANIC_ENTITY as EntityItem | null, tracks = HORNER } = {}) {
	const store = memoryStore(settings)
	if (entity) await store.putEntity(entity)
	const newId = counter('q')
	const audio: AudioProvider = { soundtracks: async () => tracks }
	await findSoundtrack(TITANIC, { store, audio, newId, now: clock('2026-12-29T20:00:00Z'), random: () => 0 })
	const provider = scriptedProvider({
		byPrompt: (request: LlmRequest) => {
			if (request.system.includes('pick the music')) return pickHeart(request.user)
			if (request.system.includes('judge the music')) return fameOf(request.user)
			return undefined
		},
	})
	const now = clock('2026-12-30T03:30:00Z')
	const router: RouterDeps = { providers: { anthropic: provider }, loadPrompt: PROMPTS, aiEnabled: async () => (await store.settings()).aiEnabled, stopped: stopGate(store, now) }
	const asked: string[] = []
	const resolved: number[] = []
	const resolveFilm = async (tmdbId: number) => {
		resolved.push(tmdbId)
		return tmdbId === 597 ? { film: TITANIC_ENTITY, related: [{ id: 'person:1', kind: EntityKind.Person, name: 'James Cameron', tmdbId: 1, related: [] }] } : null
	}
	return { store, provider, asked, resolved, deps: { store, router, get: recordedGet(asked), newId, now, resolveFilm } }
}

const row = (about: string, extra: Partial<Question> = {}) => ({ about, type: 'soundtrack', status: 'active', ...extra })

describe('which films wait for their soundtrack to be judged', () => {
	it('lists each film once that has an active track with no fame and no admin setting, in id order', () => {
		const rows = [
			row('film:603'),
			row('film:603'),
			row('film:597', { fame: 2 }),
			row('film:597'),
			row('film:578', { fame: 0 }),
			row('film:1', { manual: true, playable: true }),
			row('film:4', { playable: false, albumCheck: { belongs: false, reason: 'A sequel.', by: 'rule', prompt: 'soundtrack-album-check.v1.md', at: 'x' } }),
			row('film:2', { status: 'hidden' } as never),
			{ about: 'film:3', type: 'trivia', status: 'active' },
			row('person:9'),
		]
		expect(filmsAwaitingFame(rows)).toEqual(['film:597', 'film:603'])
	})
})

describe("a new film's soundtrack is judged by the regular path before a turn can play it", () => {
	it('adds the album’s famous song and judges every track, so the hit plays and the cues never do', async () => {
		const { store, provider, asked, deps } = await setup()
		// Before: kept from the iTunes ranking, judged by nobody, so a turn plays none of them
		expect(drawStoredTrack(storedTracks(store.data.questions), () => 0)).toBeNull()
		const summary = await judgeNewSoundtracks(filmsAwaitingFame(store.data.questions), deps)
		expect(summary.results).toEqual([{ film: 'film:597', albums: 'checked', famous: 'added', fame: 'already' }])
		// The stored tracks' album first (named after the film and out with it: no call), then the famous songs' search
		expect(asked).toEqual(['lookup 205743706', 'album Titanic', 'lookup 205743706'])
		// The songs call, then one fame call for the old and the new tracks together: nothing judged twice
		expect(provider.requests.map((r) => r.model)).toEqual(['claude-haiku-5-5', 'claude-haiku-5-5'])
		expect(store.data.questions.map((q) => [q.body.kind === 'audio' && q.body.track.title, q.fame])).toEqual([
			['Hymn to the Sea', 0],
			['Southampton', 0],
			['Rose', 0],
			['My Heart Will Go On', 3],
		])
		expect(drawStoredTrack(storedTracks(store.data.questions), () => 0)?.track.title).toBe('My Heart Will Go On')
		// Booked on the film and the day, like every pipeline call
		expect(store.data.runs.get('film:597')?.costUsd).toBeCloseTo((2 * (100 * 0.1 + 50 * 0.5)) / 1_000_000)
		expect(store.data.spend.get('2026-12-30')?.costUsd).toBeCloseTo((2 * (100 * 0.1 + 50 * 0.5)) / 1_000_000)
		expect(filmsAwaitingFame(store.data.questions)).toEqual([])
	})

	it("switches off the tracks of another film's album before the fame call, which never sees them", async () => {
		const sequel = { ...cue('9', 'Ocean Waves'), album: 'Titanic II (Original Motion Picture Soundtrack)', link: 'https://music.apple.com/es/album/x/999?i=9' }
		const { store, provider, deps } = await setup({ tracks: [...HORNER, sequel] })
		const summary = await judgeNewSoundtracks(filmsAwaitingFame(store.data.questions), deps)
		expect(summary.results).toEqual([{ film: 'film:597', albums: 'checked', famous: 'added', fame: 'already' }])
		const off = store.data.questions.find((q) => q.body.kind === 'audio' && q.body.track.id === '9') as Question
		expect(off).toMatchObject({ playable: false, albumCheck: { belongs: false, by: 'rule' } })
		expect(off.fame).toBeUndefined()
		expect(provider.requests.some((request) => request.user.includes('Ocean Waves'))).toBe(false)
		expect(store.data.questions.filter((q) => q.id !== off.id).every((q) => q.albumCheck?.belongs === true)).toBe(true)
		expect(filmsAwaitingFame(store.data.questions)).toEqual([])
	})

	it('still judges the kept tracks when the famous-songs step finds nothing to add', async () => {
		const { store, deps } = await setup()
		await store.putEntity({ ...TITANIC_ENTITY, famousSearch: { prompt: 'soundtrack-famous.v2.md', at: '2026-12-29T00:00:00Z' } })
		const summary = await judgeNewSoundtracks(['film:597'], deps)
		expect(summary.results).toEqual([{ film: 'film:597', albums: 'checked', famous: 'already', fame: 'judged' }])
		expect(store.data.questions.map((q) => q.fame)).toEqual([0, 0, 3])
	})

	it('creates the entity of a film kept without one, from TMDB, before judging it', async () => {
		const { store, resolved, deps } = await setup({ entity: null })
		const summary = await judgeNewSoundtracks(['film:597'], deps)
		expect(resolved).toEqual([597])
		expect(store.data.entities.get('film:597')).toMatchObject({ name: 'Titanic', year: 1997, famousSearch: { prompt: 'soundtrack-famous.v2.md' } })
		expect(store.data.entities.get('person:1')).toMatchObject({ name: 'James Cameron' })
		expect(summary.results[0]).toMatchObject({ film: 'film:597', famous: 'added' })
	})

	it('skips a film TMDB does not know, calling no model', async () => {
		const { provider, deps } = await setup({ entity: null })
		const summary = await judgeNewSoundtracks(['film:1'], deps)
		expect(summary.results).toEqual([{ film: 'film:1', outcome: 'no-entity' }])
		expect(provider.requests).toEqual([])
	})

	it(`judges at most ${NEW_SOUNDTRACK_FILMS_PER_NIGHT} films a night, and says how many are left`, async () => {
		const { deps } = await setup()
		const films = Array.from({ length: NEW_SOUNDTRACK_FILMS_PER_NIGHT + 3 }, (_, i) => `film:${10_000 + i}`)
		const summary = await judgeNewSoundtracks(films, deps)
		expect(summary.results).toHaveLength(NEW_SOUNDTRACK_FILMS_PER_NIGHT)
		expect(summary.left).toBe(3)
	})

	it.each([
		['the kill switch is off', { aiEnabled: false }, 'disabled'],
		["the month's budget is spent", { monthlyBudgetUsd: 0 }, 'budget'],
		['a provider limit paused the bank', { pausedUntil: '2026-12-31T00:00:00Z' }, 'limit'],
	] as const)('asks neither iTunes nor the model, and judges nothing, when %s', async (_, settings, stopped) => {
		const { store, provider, asked, deps } = await setup({ settings })
		const summary = await judgeNewSoundtracks(['film:597'], deps)
		expect(summary).toMatchObject({ results: [], stopped })
		expect(asked).toEqual([])
		expect(provider.requests).toEqual([])
		expect(store.data.questions.map((q) => q.fame)).toEqual([undefined, undefined, undefined])
	})

	it('stops at the budget halfway, leaving the rest for the next night', async () => {
		// Each call costs about $0.000035: the first film's two calls reach a budget of $0.00005
		const { store, deps } = await setup({ settings: { monthlyBudgetUsd: 0.00005 } })
		const router = { ...deps.router, stopped: stopGate(store, deps.now) }
		const summary = await judgeNewSoundtracks(['film:597', 'film:603'], { ...deps, router })
		expect(summary.results.map((r) => r.film)).toEqual(['film:597'])
		expect(summary.stopped).toBe('budget')
	})
})
