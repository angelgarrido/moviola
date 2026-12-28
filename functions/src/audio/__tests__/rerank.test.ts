import { describe, expect, it } from 'vitest'
import { soundtrackQuestion } from '../bank'
import type { SoundtrackTrack } from '../port'
import { rerankStored } from '../rerank'

const track = (id: string, title: string): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title,
	artist: 'Lady Gaga',
	album: 'A Star Is Born Soundtrack',
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/1?i=${id}`,
})
const STAR = { id: 332562, title: 'Ha nacido una estrella', original: 'A Star Is Born', year: 2018 }
const BLACK_EYES = track('1434371874', 'Black Eyes')
const SHALLOW = track('1434371887', 'Shallow')
const ALRIGHT = track('1434372059', 'Is That Alright?')

/** The tracks as the bank kept them: one after another, 20 ms apart, as prod did */
function kept(tracks: SoundtrackTrack[]) {
	let n = 0
	return tracks.map((t, i) => soundtrackQuestion(STAR, t, { newId: () => `q${++n}`, now: () => new Date(Date.UTC(2026, 11, 28, 18, 20, 2, 848 + i * 20)) }))
}
const deps = { newId: () => 'new', now: () => new Date('2026-12-29T10:00:00Z') }

describe('re-ranking the kept soundtrack tracks of a film', () => {
	it('moves the fresh best track, already kept, ahead of the one played until now', () => {
		const questions = kept([BLACK_EYES, SHALLOW, ALRIGHT])
		const change = rerankStored(STAR, questions, [SHALLOW, BLACK_EYES], deps)
		expect(change).toEqual({ question: { ...questions[1], createdAt: '2026-12-28T18:20:02.847Z' }, isNew: false })
	})

	it('keeps the fresh best track as a new question when it was never kept', () => {
		const questions = kept([BLACK_EYES, ALRIGHT])
		const change = rerankStored(STAR, questions, [SHALLOW], deps)
		expect(change?.isNew).toBe(true)
		expect(change?.question).toMatchObject({ id: 'new', about: 'film:332562', createdAt: '2026-12-28T18:20:02.847Z', body: { track: { id: SHALLOW.id, title: 'Shallow' } } })
	})

	it("keeps a new best track's album cover with it", () => {
		const covered = { ...SHALLOW, artwork: 'https://is1-ssl.mzstatic.com/image/shallow/300x300bb.jpg' }
		const change = rerankStored(STAR, kept([BLACK_EYES]), [covered], deps)
		expect(change?.question.body).toMatchObject({ track: { id: SHALLOW.id, artwork: covered.artwork } })
	})

	it.each([
		['the best track is already the one played', [SHALLOW, BLACK_EYES], [SHALLOW]],
		['iTunes finds nothing now', [BLACK_EYES], []],
		['the film has no kept track to fix', [], [SHALLOW]],
	])('changes nothing when %s', (_, stored, fresh) => {
		expect(rerankStored(STAR, kept(stored), fresh, deps)).toBeNull()
	})
})
