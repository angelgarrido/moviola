import { describe, expect, it } from 'vitest'
import { memoryStore } from '../../quiz/__tests__/fakes'
import { QuestionKind, QuestionStatus } from '../../quiz/model'
import { drawStoredTrack, findSoundtrack, pickStoredTrack, soundtrackQuestion, storedTracks, trackWeight } from '../bank'
import type { AudioProvider, SoundtrackTrack } from '../port'

const TRACK: SoundtrackTrack = {
	provider: 'itunes',
	id: '5',
	title: 'Out to Sea',
	artist: 'John Williams',
	album: "Jaws (The Collector's Edition Soundtrack)",
	previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/a.m4a',
	link: 'https://music.apple.com/es/album/x/1?i=5',
}
const JAWS = { id: 578, title: 'Tiburón', original: 'Jaws', year: 1975 }
const deps = { newId: () => 'q1', now: () => new Date('2026-12-27T20:00:00Z'), random: () => 0 }

const THEME: SoundtrackTrack = {
	...TRACK,
	id: '6',
	title: 'Main Title and First Victim',
	previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/b.m4a',
	link: 'https://music.apple.com/es/album/x/1?i=6',
}
const FUGUE: SoundtrackTrack = {
	...TRACK,
	id: '11',
	title: 'The Shark Cage Fugue',
	previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/c.m4a',
	link: 'https://music.apple.com/es/album/x/1?i=11',
}

/** Counted ids, so each stored track is its own question */
const counted = () => {
	let n = 0
	return { newId: () => `q${++n}`, now: deps.now, random: deps.random }
}

/** A provider that records the films it is asked for and answers `tracks` */
function provider(tracks: SoundtrackTrack[] | Error) {
	const calls: unknown[] = []
	const audio: AudioProvider = {
		async soundtracks(film) {
			calls.push(film)
			if (tracks instanceof Error) throw tracks
			return tracks
		},
	}
	return { audio, calls }
}

describe('a soundtrack track kept in the question bank', () => {
	it('is an audio question about the film, of type soundtrack in cinema, with the track but never the audio', () => {
		expect(soundtrackQuestion(JAWS, TRACK, deps)).toEqual({
			id: 'q1',
			domain: 'film',
			about: 'film:578',
			related: [],
			lang: 'es',
			category: 'cinema',
			type: 'soundtrack',
			topic: 'soundtrack',
			difficulty: 'medium',
			purpose: 'guess-film',
			timeSensitive: false,
			status: 'active',
			createdBy: 'pipeline',
			createdAt: '2026-12-27T20:00:00.000Z',
			body: {
				kind: QuestionKind.Audio,
				track: { provider: 'itunes', id: '5', title: 'Out to Sea', artist: 'John Williams', album: TRACK.album, preview: TRACK.previewUrl, link: TRACK.link },
				answer: 'Tiburón',
				options: [],
			},
			sources: [{ url: TRACK.link, site: 'music.apple.com' }],
			shown: 0,
			asked: 0,
			correct: 0,
			likes: 0,
			dislikes: 0,
			wrong: 0,
		})
	})

	it('reads back as the same track', () => {
		expect(storedTracks([soundtrackQuestion(JAWS, TRACK, deps)])).toEqual([{ id: 'q1', shown: 0, likes: 0, dislikes: 0, createdAt: '2026-12-27T20:00:00.000Z', track: TRACK }])
	})

	it('keeps the album cover with the track, as a link', () => {
		const covered = { ...TRACK, artwork: 'https://is1-ssl.mzstatic.com/image/cover/300x300bb.jpg' }
		expect(storedTracks([soundtrackQuestion(JAWS, covered, deps)])[0].track).toEqual(covered)
	})

	it.each([
		['a hidden one', { status: QuestionStatus.Hidden }],
		['one of another type', { type: 'trivia' }],
		['one without a preview to play', { body: { kind: QuestionKind.Audio, track: { provider: 'itunes', id: '5', title: 'Out to Sea', artist: 'John Williams' }, answer: 'Tiburón', options: [] } }],
	])('is not reused from %s', (_, change) => {
		expect(storedTracks([{ ...soundtrackQuestion(JAWS, TRACK, deps), ...change } as never])).toEqual([])
	})
})

describe("finding a film's soundtrack", () => {
	it('asks the provider when the bank has none and keeps every track it finds as its own question, but plays none before they are judged', async () => {
		const store = memoryStore()
		const { audio, calls } = provider([THEME, TRACK, FUGUE])
		const ids = counted()
		const found = await findSoundtrack(JAWS, { store, audio, ...ids })
		expect(calls).toEqual([JAWS])
		const again = counted()
		expect(store.data.questions).toEqual([soundtrackQuestion(JAWS, THEME, again), soundtrackQuestion(JAWS, TRACK, again), soundtrackQuestion(JAWS, FUGUE, again)])
		// The nightly judging (newSoundtracks.ts) gives them a fame first: an iTunes ranking alone kept obscure cues
		expect(found).toBeNull()
		expect(store.data.questions.map((q) => q.fame)).toEqual([undefined, undefined, undefined])
	})

	it('always plays the only famous kept track, never the cues judged 0, and counts that it was shown', async () => {
		const store = memoryStore()
		const ids = counted()
		await store.putQuestion({ ...soundtrackQuestion(JAWS, TRACK, ids), shown: 1, fame: 0 })
		await store.putQuestion({ ...soundtrackQuestion(JAWS, THEME, ids), shown: 4, fame: 3 })
		await store.putQuestion({ ...soundtrackQuestion(JAWS, FUGUE, ids), shown: 0, fame: 0 })
		const { audio, calls } = provider([])
		const theme = store.data.questions[1].id
		expect(await findSoundtrack(JAWS, { store, audio, ...ids })).toEqual({ track: THEME, question: theme })
		expect(await findSoundtrack(JAWS, { store, audio, ...ids })).toEqual({ track: THEME, question: theme })
		expect(store.data.questions.map((q) => q.shown)).toEqual([1, 6, 0])
		expect(calls).toEqual([])
	})

	describe('picking the iconic stored track', () => {
		const t = (id: string, title: string, createdAt: string, shown = 0, likes = 0, dislikes = 0, picked = false) => ({ id, shown, likes, dislikes, createdAt, picked, track: { ...TRACK, title } })
		it.each([
			['a theme over earlier, less played pieces', [t('a', 'Out to Sea', '2026-12-28T08:00:00.001Z'), t('b', 'Main Title and First Victim', '2026-12-28T08:00:00.050Z', 9)], 'b'],
			['a Spanish main theme', [t('a', 'El Juego del Tesoro', '2026-12-28T08:00:00.001Z'), t('b', 'Tema Principal (Coro)', '2026-12-28T08:00:00.050Z')], 'b'],
			['without a theme, the one kept first: the provider ranked it best', [t('b', 'The Lonely Goatherd', '2026-12-28T08:59:07.790Z'), t('a', 'Do Ré Mi', '2026-12-28T08:59:07.746Z', 5)], 'a'],
			['two themes: the one kept first', [t('b', 'Love Theme', '2026-12-28T08:00:00.050Z'), t('a', 'Opening', '2026-12-28T08:00:00.001Z')], 'a'],
			['a plain piece over an earlier reprise', [t('a', 'Shallow (Reprise)', '2026-12-28T08:00:00.001Z'), t('b', 'Shallow', '2026-12-28T08:00:00.050Z')], 'b'],
			['a piece over a theme the players voted down', [t('a', 'Main Title', '2026-12-28T08:00:00.001Z', 5, 0, 3), t('b', 'Shallow', '2026-12-28T08:00:00.050Z')], 'b'],
			['a theme with one dislike still: one vote is not enough', [t('a', 'Main Title', '2026-12-28T08:00:00.001Z', 5, 0, 1), t('b', 'Shallow', '2026-12-28T08:00:00.050Z')], 'a'],
			['a theme liked as much as disliked still', [t('a', 'Main Title', '2026-12-28T08:00:00.001Z', 5, 3, 3), t('b', 'Shallow', '2026-12-28T08:00:00.050Z')], 'a'],
			["the model's pick over a theme kept earlier", [t('a', 'Main Title', '2026-12-28T08:00:00.001Z'), t('b', 'Married Life', '2026-12-28T08:00:00.050Z', 0, 0, 0, true)], 'b'],
			['a theme over a pick the players voted down', [t('a', 'Main Title', '2026-12-28T08:00:00.001Z'), t('b', 'Married Life', '2026-12-28T08:00:00.050Z', 5, 0, 2, true)], 'a'],
			['the same time: the lower id, so every screen plays the same one', [t('b', 'Kay', '2026-12-28T08:00:00.001Z'), t('a', 'May', '2026-12-28T08:00:00.001Z')], 'a'],
		])('prefers %s', (_, tracks, id) => {
			expect(pickStoredTrack(tracks)?.id).toBe(id)
		})
		it('picks nothing from none', () => {
			expect(pickStoredTrack([])).toBeNull()
		})
	})

	it('reuses a kept, judged track without asking the provider again', async () => {
		const store = memoryStore()
		await store.putQuestion({ ...soundtrackQuestion(JAWS, TRACK, deps), fame: 2 })
		const { audio, calls } = provider([])
		expect(await findSoundtrack(JAWS, { store, audio, ...deps })).toEqual({ track: TRACK, question: store.data.questions[0].id })
		expect(calls).toEqual([])
		expect(store.data.questions).toHaveLength(1)
	})

	it.each([
		['finds nothing', []],
		['fails', new Error('offline')],
	])('keeps nothing when the provider %s', async (_, answer) => {
		const store = memoryStore()
		expect(await findSoundtrack(JAWS, { store, audio: provider(answer).audio, ...deps })).toBeNull()
		expect(store.data.questions).toEqual([])
	})

	it("plays nothing when the bank can't be read or written: an unjudged track never plays", async () => {
		const broken = {
			questions: async () => {
				throw new Error('no table')
			},
			putQuestion: async () => {
				throw new Error('no table')
			},
		}
		expect(await findSoundtrack(JAWS, { store: { ...broken, addVotes: broken.questions }, audio: provider([TRACK]).audio, ...deps })).toBeNull()
	})

	it.each([
		['a kept track', 'bank-hit', [TRACK], []],
		["the provider's track", 'provider-hit', [], [TRACK]],
		['nothing found', 'none', [], []],
		['a provider failure, with its reason', 'error', [], new Error('iTunes answered 403')],
	] as const)('reports where the track came from: %s', async (_, outcome, kept, answer) => {
		const store = memoryStore()
		for (const track of kept) await store.putQuestion({ ...soundtrackQuestion(JAWS, track, deps), fame: 2 })
		const reports: unknown[] = []
		await findSoundtrack(JAWS, { store, audio: provider(answer as never).audio, ...deps, report: (r) => reports.push(r) })
		expect(reports).toEqual([outcome === 'error' ? { outcome, error: 'iTunes answered 403' } : { outcome }])
	})

	it("still plays a kept track when its shown count can't be written", async () => {
		const store = memoryStore()
		await store.putQuestion({ ...soundtrackQuestion(JAWS, TRACK, deps), fame: 2 })
		const failing = { ...store, addVotes: async () => Promise.reject(new Error('throttled')) }
		expect(await findSoundtrack(JAWS, { store: failing, audio: provider([]).audio, ...deps })).toEqual({ track: TRACK, question: store.data.questions[0].id })
	})
})

describe("drawing a film's track by its fame", () => {
	const ROCKY = { id: 1366, title: 'Rocky', original: 'Rocky', year: 1976 }
	const song = (id: string, title: string, artist: string): SoundtrackTrack => ({ ...TRACK, id, title, artist, album: 'Rocky (Original Motion Picture Score)' })
	const DISTANCE = song('1', 'Going the Distance', 'Bill Conti')
	const TIGER = song('2', 'Eye of the Tiger', 'Survivor')
	const HEART = song('3', 'Burning Heart', 'Survivor')
	/** Rocky's tracks kept in that order, each with what the test sets on its question */
	async function rocky(marks: Record<string, unknown>[]) {
		const store = memoryStore()
		const ids = counted()
		for (const [i, track] of [DISTANCE, TIGER, HEART].entries()) await store.putQuestion({ ...soundtrackQuestion(ROCKY, track, ids), ...marks[i] })
		return store
	}
	const draws = (store: ReturnType<typeof memoryStore>) => [0, 0.2, 0.4, 0.6, 0.8, 0.999].map((r) => drawStoredTrack(storedTracks(store.data.questions), () => r)?.track.title ?? null)

	it('never plays a track judged 0 and draws the others by fame: both Survivor songs, never Going the Distance', async () => {
		const store = await rocky([{ fame: 0 }, { fame: 3 }, { fame: 2 }])
		// Weights 3.3 and 2.2 (fame × the new-track vote factor 1.1): the first 60% is Eye of the Tiger
		expect(draws(store)).toEqual(['Eye of the Tiger', 'Eye of the Tiger', 'Eye of the Tiger', 'Burning Heart', 'Burning Heart', 'Burning Heart'])
	})

	it('gives a film whose tracks are all judged 0 or switched off no track, and asks no provider for one', async () => {
		const store = await rocky([{ fame: 0 }, { fame: 3, manual: true, playable: false }, { fame: 0 }])
		expect(draws(store)).toEqual([null, null, null, null, null, null])
		const { audio, calls } = provider([TIGER])
		const reports: unknown[] = []
		expect(await findSoundtrack(ROCKY, { store, audio, ...counted(), report: (r) => reports.push(r) })).toBeNull()
		expect(calls).toEqual([])
		expect(reports).toEqual([{ outcome: 'off' }])
		expect(store.data.questions).toHaveLength(3)
	})

	it.each([
		['a fame-0 track an admin switched on plays', [{ fame: 0, manual: true, playable: true }, { fame: 0 }, { fame: 0 }], ['Going the Distance']],
		['a fame-3 track an admin switched off never plays', [{ fame: 1 }, { fame: 3, manual: true, playable: false }, { fame: 0 }], ['Going the Distance']],
		["a fame an admin set counts like the model's", [{ fame: 0 }, { fame: 0, manual: true }, { fame: 2, manual: true }], ['Burning Heart']],
	])('lets a manual setting override the fame: %s', async (_, marks, played) => {
		expect(new Set(draws(await rocky(marks)))).toEqual(new Set(played))
	})

	it("plays nothing while none of the film's tracks is judged, and asks no provider for others", async () => {
		const store = await rocky([{}, {}, {}])
		expect(draws(store)).toEqual(Array(6).fill(null))
		const { audio, calls } = provider([TIGER])
		const reports: unknown[] = []
		expect(await findSoundtrack(ROCKY, { store, audio, ...counted(), report: (r) => reports.push(r) })).toBeNull()
		expect(calls).toEqual([])
		expect(reports).toEqual([{ outcome: 'unjudged' }])
		expect(store.data.questions.map((q) => q.shown)).toEqual([0, 0, 0])
	})

	it('never draws a track kept after the judging until it is judged itself', async () => {
		const store = await rocky([{ fame: 2 }, { fame: 0 }, {}])
		expect(draws(store)).toEqual(Array(6).fill('Going the Distance'))
	})

	it('plays a track an admin switched on even without a fame', async () => {
		const store = await rocky([{}, { manual: true, playable: true }, {}])
		expect(draws(store)).toEqual(Array(6).fill('Eye of the Tiger'))
	})

	it("lowers a track's weight with the players' dislikes, as every bank question's votes do", async () => {
		const store = await rocky([{ fame: 0 }, { fame: 3, shown: 10, dislikes: 8 }, { fame: 2, shown: 10, likes: 3 }])
		const [, tiger, heart] = storedTracks(store.data.questions)
		// 3 × 1/10 against 2 × 4/5
		expect(trackWeight(tiger)).toBeCloseTo(0.3)
		expect(trackWeight(heart)).toBeCloseTo(1.6)
		expect(draws(store)).toEqual(['Eye of the Tiger', 'Burning Heart', 'Burning Heart', 'Burning Heart', 'Burning Heart', 'Burning Heart'])
	})

	it('reads the fame, its reason and the manual mark back from the question', async () => {
		const store = await rocky([{ fame: 2, fameReason: 'Known theme', manual: true, playable: true }, {}, {}])
		expect(storedTracks(store.data.questions)[0]).toMatchObject({ fame: 2, fameReason: 'Known theme', manual: true, playable: true })
	})
})
