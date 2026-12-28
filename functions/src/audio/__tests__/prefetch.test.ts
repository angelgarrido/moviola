import { describe, expect, it } from 'vitest'
import { memoryStore } from '../../quiz/__tests__/fakes'
import { QuestionKind } from '../../quiz/model'
import { soundtrackQuestion } from '../bank'
import type { AudioProvider, SoundtrackTrack } from '../port'
import { MAX_TRACKS, prefetchSoundtracks } from '../prefetch'

const track = (id: string): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title: `Piece ${id}`,
	artist: 'John Williams',
	album: 'Jaws (Soundtrack)',
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/1?i=${id}`,
})
const JAWS = { id: 578, title: 'Tiburón', original: 'Jaws', year: 1975 }
const ALIEN = { id: 348, title: 'Alien, el octavo pasajero', original: 'Alien', year: 1979 }
const MUTE = { id: 1, title: 'Película muda', year: 1920 }
const BROKEN = { id: 2, title: 'Rota', year: 2000 }

function counted() {
	let n = 0
	return { newId: () => `q${++n}`, now: () => new Date('2026-12-28T10:00:00Z') }
}

/** iTunes as a table of answers by film id; an Error fails that film */
function provider(answers: Record<number, SoundtrackTrack[] | Error>) {
	const asked: number[] = []
	const audio: AudioProvider = {
		async soundtracks(film) {
			const id = (film as unknown as { id: number }).id
			asked.push(id)
			const answer = answers[id] ?? []
			if (answer instanceof Error) throw answer
			return answer
		},
	}
	return { audio, asked }
}

const trackIds = (store: ReturnType<typeof memoryStore>) => store.data.questions.map((q) => [q.about, q.body.kind === QuestionKind.Audio ? q.body.track.id : null])

describe('prefetching soundtracks into the bank', () => {
	it('stores up to three tracks per film and counts found, none and failed', async () => {
		const store = memoryStore()
		const { audio } = provider({ 578: ['1', '2', '3', '4'].map(track), 2: new Error('rate limited') })
		const summary = await prefetchSoundtracks([JAWS, MUTE, BROKEN], { store, audio, ...counted() })
		expect(MAX_TRACKS).toBe(3)
		expect(summary).toEqual({ found: [{ film: 578, tracks: 3 }], already: [], none: [1], failed: [{ film: 2, error: 'rate limited' }] })
		expect(trackIds(store)).toEqual([
			['film:578', '1'],
			['film:578', '2'],
			['film:578', '3'],
		])
	})

	it('skips films that already have a kept track, without asking iTunes, so a run can resume', async () => {
		const store = memoryStore()
		const ids = counted()
		await store.putQuestion(soundtrackQuestion(JAWS, track('1'), ids))
		const { audio, asked } = provider({ 348: [track('9')] })
		const summary = await prefetchSoundtracks([JAWS, ALIEN], { store, audio, ...ids })
		expect(asked).toEqual([348])
		expect(summary).toEqual({ found: [{ film: 348, tracks: 1 }], already: [578], none: [], failed: [] })
	})

	it('writes nothing on a dry run, but still reports what it would keep', async () => {
		const store = memoryStore()
		const { audio } = provider({ 578: [track('1'), track('2')] })
		const summary = await prefetchSoundtracks([JAWS], { store, audio, ...counted() }, { dryRun: true })
		expect(summary.found).toEqual([{ film: 578, tracks: 2 }])
		expect(store.data.questions).toEqual([])
	})

	it('counts only the tracks the duplicate guard let in', async () => {
		const store = memoryStore()
		// The fingerprint is film + provider + track id: the same track twice for one film is a duplicate
		const { audio } = provider({ 578: [track('1'), track('1')] })
		const summary = await prefetchSoundtracks([JAWS], { store, audio, ...counted() })
		expect(summary.found).toEqual([{ film: 578, tracks: 1 }])
		expect(store.data.questions).toHaveLength(1)
	})

	it('reports each film as it goes', async () => {
		const lines: string[] = []
		const { audio } = provider({ 578: [track('1')], 2: new Error('rate limited') })
		await prefetchSoundtracks([JAWS, MUTE, BROKEN], { store: memoryStore(), audio, ...counted(), log: (line) => lines.push(line) })
		expect(lines).toEqual(['film:578 Tiburón: 1 track(s)', 'film:1 Película muda: none', 'film:2 Rota: failed (rate limited)'])
	})
})
