import { describe, expect, it } from 'vitest'
import { memoryStore } from '../../quiz/__tests__/fakes'
import { QuestionKind, QuestionStatus } from '../../quiz/model'
import { findSoundtrack, soundtrackQuestion, storedTrack } from '../bank'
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
const deps = { newId: () => 'q1', now: () => new Date('2026-12-27T20:00:00Z') }

/** A provider that records the films it is asked for and answers `track` */
function provider(track: SoundtrackTrack | null | Error) {
	const calls: unknown[] = []
	const audio: AudioProvider = {
		async soundtrack(film) {
			calls.push(film)
			if (track instanceof Error) throw track
			return track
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
		expect(storedTrack([soundtrackQuestion(JAWS, TRACK, deps)])).toEqual(TRACK)
	})

	it.each([
		['a hidden one', { status: QuestionStatus.Hidden }],
		['one of another type', { type: 'trivia' }],
		['one without a preview to play', { body: { kind: QuestionKind.Audio, track: { provider: 'itunes', id: '5', title: 'Out to Sea', artist: 'John Williams' }, answer: 'Tiburón', options: [] } }],
	])('is not reused from %s', (_, change) => {
		expect(storedTrack([{ ...soundtrackQuestion(JAWS, TRACK, deps), ...change } as never])).toBeNull()
	})
})

describe("finding a film's soundtrack", () => {
	it('asks the provider when the bank has none, and keeps what it finds', async () => {
		const store = memoryStore()
		const { audio, calls } = provider(TRACK)
		expect(await findSoundtrack(JAWS, { store, audio, ...deps })).toEqual(TRACK)
		expect(calls).toEqual([JAWS])
		expect(store.data.questions).toEqual([soundtrackQuestion(JAWS, TRACK, deps)])
	})

	it('reuses a kept track without asking the provider again', async () => {
		const store = memoryStore()
		await store.putQuestion(soundtrackQuestion(JAWS, TRACK, deps))
		const { audio, calls } = provider(null)
		expect(await findSoundtrack(JAWS, { store, audio, ...deps })).toEqual(TRACK)
		expect(calls).toEqual([])
		expect(store.data.questions).toHaveLength(1)
	})

	it.each([
		['finds nothing', null],
		['fails', new Error('offline')],
	])('keeps nothing when the provider %s', async (_, answer) => {
		const store = memoryStore()
		expect(await findSoundtrack(JAWS, { store, audio: provider(answer).audio, ...deps })).toBeNull()
		expect(store.data.questions).toEqual([])
	})

	it("still plays the track when the bank can't be read or written", async () => {
		const broken = {
			questions: async () => {
				throw new Error('no table')
			},
			putQuestion: async () => {
				throw new Error('no table')
			},
		}
		expect(await findSoundtrack(JAWS, { store: broken, audio: provider(TRACK).audio, ...deps })).toEqual(TRACK)
	})
})
