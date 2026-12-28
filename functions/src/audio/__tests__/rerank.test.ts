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
/** A track as a fresh lookup ranks it */
const scored = (t: SoundtrackTrack, score: number): SoundtrackTrack => ({ ...t, score })

/** The tracks as the bank kept them: one after another, 20 ms apart, as prod did */
function kept(tracks: SoundtrackTrack[]) {
	let n = 0
	return tracks.map((t, i) => soundtrackQuestion(STAR, t, { newId: () => `q${++n}`, now: () => new Date(Date.UTC(2026, 11, 28, 18, 20, 2, 848 + i * 20)) }))
}
const deps = { newId: () => 'new', now: () => new Date('2026-12-29T10:00:00Z') }

describe('re-ranking the kept soundtrack tracks of a film', () => {
	it('moves the fresh best track, already kept, ahead of the one played until now', () => {
		const questions = kept([BLACK_EYES, SHALLOW, ALRIGHT])
		const change = rerankStored(STAR, questions, [scored(SHALLOW, 6), scored(BLACK_EYES, 4)], deps)
		expect(change).toEqual({ question: { ...questions[1], createdAt: '2026-12-28T18:20:02.847Z' }, isNew: false })
	})

	it('keeps the fresh best track as a new question when it was never kept', () => {
		const questions = kept([BLACK_EYES, ALRIGHT])
		const change = rerankStored(STAR, questions, [scored(SHALLOW, 6), scored(BLACK_EYES, 4)], deps)
		expect(change?.isNew).toBe(true)
		expect(change?.question).toMatchObject({ id: 'new', about: 'film:332562', createdAt: '2026-12-28T18:20:02.847Z', body: { track: { id: SHALLOW.id, title: 'Shallow' } } })
	})

	it("keeps a new best track's album cover with it", () => {
		const covered = { ...SHALLOW, artwork: 'https://is1-ssl.mzstatic.com/image/shallow/300x300bb.jpg' }
		const change = rerankStored(STAR, kept([BLACK_EYES]), [scored(covered, 6), scored(BLACK_EYES, 4)], deps)
		expect(change?.question.body).toMatchObject({ track: { id: SHALLOW.id, artwork: covered.artwork } })
	})

	it("moves a track that gives the title away under today's rules", () => {
		const questions = kept([track('1', 'A Star Is Born Overture'), SHALLOW])
		expect(rerankStored(STAR, questions, [scored(SHALLOW, 4), scored(ALRIGHT, 4)], deps)?.question.id).toBe('q2')
	})

	// A search holds 25 results: a track missing from one is not a worse track (Forrest Gump's «San Francisco»)
	it('keeps a track the lookup merely did not find this time', () => {
		const questions = kept([BLACK_EYES, SHALLOW])
		expect(rerankStored(STAR, questions, [scored(SHALLOW, 9), scored(ALRIGHT, 4)], deps)).toBeNull()
	})

	describe('only on a clear win over the track played now', () => {
		const questions = kept([BLACK_EYES, SHALLOW])
		it.each([
			['ties it', 4, 4, undefined, false],
			['beats it by less than the default margin of 2', 5, 4, undefined, false],
			['beats it by the default margin', 6, 4, undefined, true],
			['beats it by a margin asked for', 5, 4, 1, true],
			['ties it with no margin asked for', 4, 4, 0, true],
		])('when the fresh best %s', (_, best, playing, margin, changes) => {
			const fresh = [scored(SHALLOW, best), scored(BLACK_EYES, playing)]
			expect(rerankStored(STAR, questions, fresh, deps, margin === undefined ? {} : { margin }) !== null).toBe(changes)
		})
	})

	it("never moves a track ahead of the model's pick", () => {
		const questions = kept([BLACK_EYES, SHALLOW]).map((q, i) => (i === 0 ? { ...q, pickedBy: 'llm' as const } : q))
		expect(rerankStored(STAR, questions, [scored(SHALLOW, 9), scored(BLACK_EYES, 0)], deps)).toBeNull()
	})

	it.each([
		['the best track is already the one played', [SHALLOW, BLACK_EYES], [SHALLOW]],
		['iTunes finds nothing now', [BLACK_EYES], []],
		['the film has no kept track to fix', [], [SHALLOW]],
	])('changes nothing when %s', (_, stored, fresh) => {
		expect(rerankStored(STAR, kept(stored), fresh, deps)).toBeNull()
	})
})
