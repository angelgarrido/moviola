import { describe, expect, it } from 'vitest'
import { counter, memoryStore } from '../../quiz/__tests__/fakes'
import { EntityKind, type Question, QuestionStatus } from '../../quiz/model'
import type { EntityItem } from '../../quiz/store'
import { drawStoredTrack, soundtrackQuestion, storedTracks } from '../bank'
import { MAX_FILM_TRACKS } from '../famousSongs'
import { filmsAwaitingFame } from '../newSoundtracks'
import type { SoundtrackTrack } from '../port'
import { albumReleased, applyRehome, matchAlbum, planRehome, switchedOff } from '../rehome'

const film = (tmdbId: number, name: string, year: number, { original = name, saga = '' } = {}): EntityItem => ({
	id: `film:${tmdbId}`,
	kind: EntityKind.Film,
	name,
	originalName: original,
	year,
	tmdbId,
	related: saga ? [saga, 'person:1'] : ['person:1'],
})

const ROCKY = film(1366, 'Rocky', 1976, { saga: 'saga:1575' })
const ROCKY_IV = film(1374, 'Rocky IV', 1985, { saga: 'saga:1575' })
const SUPERMAN_1978 = film(1924, 'Superman', 1978, { saga: 'saga:8537' })
const SUPERMAN_2025 = film(1061474, 'Superman', 2025)
const BATMAN = film(268, 'Batman', 1989, { saga: 'saga:120794' })
const BATMAN_BEGINS = film(272, 'Batman Begins', 2005, { saga: 'saga:263' })
const HUNGER_GAMES = film(70160, 'Los juegos del hambre', 2012, { original: 'The Hunger Games', saga: 'saga:131635' })
const MOCKINGJAY = film(131631, 'Los juegos del hambre: Sinsajo - Parte 1', 2014, { original: 'The Hunger Games: Mockingjay - Part 1', saga: 'saga:131635' })
const BLACK_PANTHER = film(284054, 'Black Panther', 2018, { saga: 'saga:529892' })
const HALLOWEEN_KILLS = film(610253, 'La noche de Halloween', 2021, { original: 'Halloween Kills', saga: 'saga:91361' })
const HALLOWEEN_2018 = film(424139, 'La noche de Halloween', 2018, { original: 'Halloween', saga: 'saga:91361' })
// Made up: a namesake of Halloween (2018) out the year before, in no saga
const HALLOWEEN_NAMESAKE = film(900001, 'Halloween', 2017)
// Made up: a namesake of Halloween (2018) out the same year, so only the saga tells them apart
const HALLOWEEN_TWIN = film(900004, 'Halloween', 2018)
// Made up: two films of a name, one the year before an album and one the year after it
const SOLARIS_A = film(900005, 'Solaris', 2000)
const SOLARIS_B = film(900006, 'Solaris', 2002)
const HAMLET_A = film(900002, 'Hamlet', 1990)
const HAMLET_B = film(900003, 'Hamlet', 1990)
const BANK = [
	ROCKY,
	ROCKY_IV,
	SUPERMAN_1978,
	SUPERMAN_2025,
	BATMAN,
	BATMAN_BEGINS,
	HUNGER_GAMES,
	MOCKINGJAY,
	BLACK_PANTHER,
	HALLOWEEN_KILLS,
	HALLOWEEN_2018,
	HALLOWEEN_NAMESAKE,
	SOLARIS_A,
	SOLARIS_B,
	HAMLET_A,
	HAMLET_B,
]

describe('which bank film a switched-off album belongs to', () => {
	it.each([
		['a sequel by its number', ROCKY, 'Rocky IV (Original Motion Picture Soundtrack)', 1985, ROCKY_IV],
		['the original of a remake, by the album’s year', SUPERMAN_2025, 'Superman: The Movie (Original Motion Picture Soundtrack)', 1978, SUPERMAN_1978],
		['the remake of an original, by the album’s year', SUPERMAN_1978, 'Superman (Original Motion Picture Soundtrack)', 2025, SUPERMAN_2025],
		['a score out the year before its film', SUPERMAN_1978, 'Superman (Original Score)', 2024, SUPERMAN_2025],
		['another film of the saga by its full title', BATMAN, 'Batman Begins (Original Motion Picture Soundtrack)', 2005, BATMAN_BEGINS],
		['a part the store shortens to «Pt.»', HUNGER_GAMES, 'The Hunger Games: Mockingjay, Pt. 1 (Original Motion Picture Score)', 2014, MOCKINGJAY],
		['the same name and year twice, told apart by the source’s saga', HALLOWEEN_KILLS, 'Halloween (Original Motion Picture Soundtrack)', 2018, HALLOWEEN_2018, [...BANK, HALLOWEEN_TWIN]],
		['the same name twice outside the saga, told apart by the closest year', ROCKY, 'Halloween (Original Motion Picture Soundtrack)', 2018, HALLOWEEN_2018],
		['a film the year before the album over one the year after it', ROCKY, 'Solaris (Original Motion Picture Soundtrack)', 2001, SOLARIS_A],
	])('finds %s', (_, source, name, released, target, films = BANK) => {
		expect(matchAlbum({ name, released }, source, films)).toEqual({ found: 'film', film: target })
	})

	it.each([
		['a namesake no bank film is', BLACK_PANTHER, 'Black Panther: Wakanda Forever (Original Score)', 2022, 'no-film'],
		['a reissue decades after every film of the name', SUPERMAN_2025, 'Superman: The Movie (Original Motion Picture Soundtrack)', 2000, 'no-film'],
		['an album with more than the title and soundtrack words', SUPERMAN_2025, 'Superman: The Ultimate Collection', 1978, 'no-film'],
		['an album with no release year', ROCKY, 'Rocky IV (Original Motion Picture Soundtrack)', undefined, 'no-year'],
		['an album named after the very film that kept it, out with it', ROCKY, 'Rocky (Original Motion Picture Score)', 1976, 'own-film'],
		['two films of the same name and year, with no saga to choose', ROCKY, 'Hamlet (Original Soundtrack)', 1990, 'ambiguous'],
	])('leaves alone %s', (_, source, name, released, found) => {
		const match = matchAlbum({ name, ...(released ? { released } : {}) }, source, BANK)
		expect(match.found).toBe(found)
		expect(match).not.toHaveProperty('film')
	})
})

const track = (id: string, album: string, collection = 100): SoundtrackTrack => ({
	provider: 'itunes',
	id,
	title: `Track ${id}`,
	artist: 'Bill Conti',
	album,
	previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/${id}.m4a`,
	link: `https://music.apple.com/es/album/x/${collection}?i=${id}`,
})

const OFF: Partial<Question> = {
	playable: false,
	albumCheck: { belongs: false, reason: 'A sequel’s number after the title.', by: 'rule', prompt: 'soundtrack-album-check.v2', at: '2026-12-30T09:00:00Z' },
}
const JUDGED: Partial<Question> = { fame: 2, fameReason: 'Known.', prompt: 'soundtrack-pick.v1', model: 'claude-haiku-5-5' }
const ROCKY_IV_ALBUM = 'Rocky IV (Original Motion Picture Soundtrack)'

/** A track kept under `owner`, with what the test sets on its question; kept a second apart, in order */
function kept(owner: EntityItem, which: SoundtrackTrack, marks: Partial<Question> = {}, n = 0): Question {
	const bankFilm = { id: owner.tmdbId as number, title: owner.name, original: owner.originalName, year: owner.year as number }
	const question = soundtrackQuestion(bankFilm, which, { newId: () => `${owner.id}#${which.id}`, now: () => new Date(Date.UTC(2026, 11, 28, 10, 0, n)) })
	return { ...question, ...marks }
}

describe('the plan over the bank', () => {
	const released = new Map([[ROCKY_IV_ALBUM, 1985]])

	it('takes only the tracks the album check switched off, not an admin’s, a hidden one, a playable one or one without a preview', () => {
		const questions = [
			kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF),
			kept(ROCKY, track('2', ROCKY_IV_ALBUM), { ...OFF, manual: true }),
			kept(ROCKY, track('3', ROCKY_IV_ALBUM), { ...OFF, status: QuestionStatus.Hidden }),
			kept(ROCKY, track('4', ROCKY_IV_ALBUM), { playable: false }),
			kept(ROCKY, track('5', 'Rocky (Original Motion Picture Score)'), JUDGED),
			kept(ROCKY, { ...track('6', ROCKY_IV_ALBUM), previewUrl: '' }, OFF),
		]
		expect(questions.map(switchedOff)).toEqual([true, false, false, false, false, false])
	})

	it('moves a sequel’s tracks to the sequel, and lists an unmatched album with its count and no tracks', () => {
		const questions = [
			kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF, 1),
			kept(ROCKY, track('2', 'Rocky Balboa: The Best of Rocky', 200), OFF, 2),
			kept(ROCKY, track('3', ROCKY_IV_ALBUM), OFF, 3),
			kept(ROCKY, track('4', 'Rocky (Original Motion Picture Score)'), JUDGED, 4),
		]
		const plan = planRehome({ entities: BANK, questions }, released)
		expect(plan).toHaveLength(1)
		expect(plan[0].film).toBe(ROCKY)
		expect(plan[0].albums.map(({ name, released, match, count, tracks }) => ({ name, released, found: match.found, count, tracks: tracks.map((t) => [t.question.id, t.outcome]) }))).toEqual([
			{
				name: ROCKY_IV_ALBUM,
				released: 1985,
				found: 'film',
				count: 2,
				tracks: [
					['film:1366#1', 'move'],
					['film:1366#3', 'move'],
				],
			},
			{ name: 'Rocky Balboa: The Best of Rocky', released: undefined, found: 'no-year', count: 1, tracks: [] },
		])
	})

	it.each([
		['the film keeps the most tracks already', MAX_FILM_TRACKS, ['full', 'full']],
		['one place is left under the cap', MAX_FILM_TRACKS - 1, ['move', 'full']],
		['the film’s switched-off tracks don’t count towards the cap', 0, ['move', 'move']],
	])('respects the cap when %s', (_, own, outcomes) => {
		const ownTracks = Array.from({ length: MAX_FILM_TRACKS }, (_, i) => kept(ROCKY_IV, track(`iv${i}`, 'Rocky IV (Original Score)', 300), i < own ? JUDGED : OFF, i))
		const questions = [...ownTracks, kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF, 10), kept(ROCKY, track('2', ROCKY_IV_ALBUM), OFF, 11)]
		const plan = planRehome({ entities: BANK, questions }, released)
		const rocky = plan.find((entry) => entry.film === ROCKY)
		expect(rocky?.albums[0].tracks.map((t) => t.outcome)).toEqual(outcomes)
	})

	it('never copies a track the film has already, even hidden there, nor the same track twice from two films', () => {
		const questions = [
			kept(ROCKY_IV, track('1', ROCKY_IV_ALBUM), { ...JUDGED, status: QuestionStatus.Hidden }),
			kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF, 1),
			kept(ROCKY, track('2', ROCKY_IV_ALBUM), OFF, 2),
			kept(SUPERMAN_1978, track('2', ROCKY_IV_ALBUM), OFF, 3),
		]
		const plan = planRehome({ entities: BANK, questions }, released)
		expect(plan.flatMap((entry) => entry.albums.flatMap((album) => album.tracks.map((t) => [t.question.id, t.outcome])))).toEqual([
			['film:1366#1', 'already'],
			['film:1366#2', 'move'],
			['film:1924#2', 'already'],
		])
	})

	it('counts the tracks planned for a film from other films against its cap', () => {
		const ownTracks = Array.from({ length: MAX_FILM_TRACKS - 1 }, (_, i) => kept(ROCKY_IV, track(`iv${i}`, 'Rocky IV (Original Score)', 300), JUDGED, i))
		const questions = [...ownTracks, kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF, 10), kept(SUPERMAN_1978, track('2', ROCKY_IV_ALBUM), OFF, 11)]
		const plan = planRehome({ entities: BANK, questions }, released)
		expect(plan.map((entry) => [entry.film.id, entry.albums[0].tracks.map((t) => t.outcome)])).toEqual([
			['film:1366', ['move']],
			['film:1924', ['full']],
		])
	})

	it('swaps two films’ albums: each goes to the other', () => {
		const questions = [
			kept(SUPERMAN_1978, track('1', 'Superman (Original Motion Picture Soundtrack)', 400), OFF, 1),
			kept(SUPERMAN_2025, track('2', 'Superman: The Movie (Original Motion Picture Soundtrack)', 500), OFF, 2),
		]
		const years = new Map([
			['Superman (Original Motion Picture Soundtrack)', 2025],
			['Superman: The Movie (Original Motion Picture Soundtrack)', 1978],
		])
		const plan = planRehome({ entities: BANK, questions }, years)
		expect(plan.map((entry) => [entry.film.id, entry.albums[0].match.found === 'film' && entry.albums[0].match.film.id, entry.albums[0].tracks.map((t) => t.outcome)])).toEqual([
			['film:1924', 'film:1061474', ['move']],
			['film:1061474', 'film:1924', ['move']],
		])
	})
})

describe('carrying out a film’s plan', () => {
	const released = new Map([[ROCKY_IV_ALBUM, 1985]])
	const at = () => new Date('2026-12-30T12:00:00Z')

	async function bankWith(questions: Question[]) {
		const store = memoryStore()
		for (const entity of BANK) await store.putEntity(entity)
		for (const question of questions) await store.putQuestion(question)
		return store
	}

	it('keeps the track again under its film, unjudged, and hides the source with where it went', async () => {
		const source = kept(ROCKY, track('1', ROCKY_IV_ALBUM), { ...OFF, shown: 3, likes: 1 })
		const store = await bankWith([source])
		const [plan] = planRehome({ entities: BANK, questions: store.data.questions }, released)
		const result = await applyRehome(plan, { store, newId: counter('new'), now: at })
		expect(result).toEqual({ film: 'film:1366', moved: 1, already: 0, full: 0 })

		const copy = (await store.questions('film:1374'))[0]
		expect(copy).toMatchObject({ id: 'new1', about: 'film:1374', status: QuestionStatus.Active, movedFrom: 'film:1366', shown: 0, likes: 0, createdAt: '2026-12-30T12:00:00.000Z' })
		expect(copy.body).toMatchObject({ kind: 'audio', answer: 'Rocky IV', track: { id: '1', album: ROCKY_IV_ALBUM } })
		for (const field of ['fame', 'playable', 'albumCheck', 'pickedBy', 'prompt', 'manual', 'movedTo']) expect(copy).not.toHaveProperty(field)
		// Unjudged, so it never plays until judged, and the nightly job (or quiz:soundtracks-pick) takes the film
		expect(drawStoredTrack(storedTracks([copy]), () => 0)).toBeNull()
		expect(filmsAwaitingFame(store.data.questions)).toEqual(['film:1374'])

		const [hidden] = await store.questions('film:1366')
		expect(hidden).toMatchObject({ id: source.id, status: QuestionStatus.Hidden, movedTo: 'film:1374', updatedAt: '2026-12-30T12:00:00.000Z', shown: 3, likes: 1 })
		expect(storedTracks(await store.questions('film:1366'))).toEqual([])
		// A rerun finds nothing left to move
		expect(planRehome({ entities: BANK, questions: store.data.questions }, released)).toEqual([])
	})

	it('only marks the source of a track the film has, and leaves a track past the cap where it was', async () => {
		const ownTracks = Array.from({ length: MAX_FILM_TRACKS - 1 }, (_, i) => kept(ROCKY_IV, track(`iv${i}`, 'Rocky IV (Original Score)', 300), JUDGED, i))
		const questions = [...ownTracks, kept(ROCKY_IV, track('1', ROCKY_IV_ALBUM), JUDGED, 9), kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF, 10), kept(ROCKY, track('2', ROCKY_IV_ALBUM), OFF, 11)]
		const store = await bankWith(questions)
		const [plan] = planRehome({ entities: BANK, questions: store.data.questions }, released).filter((entry) => entry.film === ROCKY)
		const result = await applyRehome(plan, { store, newId: counter('new'), now: at })
		expect(result).toEqual({ film: 'film:1366', moved: 0, already: 1, full: 1 })
		expect(await store.questions('film:1374')).toHaveLength(MAX_FILM_TRACKS)
		const rocky = await store.questions('film:1366')
		expect(rocky.map((q) => [q.id, q.status, q.movedTo])).toEqual([
			['film:1366#1', QuestionStatus.Hidden, 'film:1374'],
			['film:1366#2', QuestionStatus.Active, undefined],
		])
	})

	it('after a run cut off between the copy and the source, only marks the source on the rerun', async () => {
		const source = kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF)
		const store = await bankWith([source])
		const [plan] = planRehome({ entities: BANK, questions: store.data.questions }, released)
		// The copy was put, then the run stopped
		let puts = 0
		const cut = { putQuestion: async (question: Question) => (++puts === 1 ? store.putQuestion(question) : Promise.reject(new Error('cut off'))) }
		await expect(applyRehome(plan, { store: cut, newId: counter('new'), now: at })).rejects.toThrow('cut off')

		const [again] = planRehome({ entities: BANK, questions: store.data.questions }, released)
		expect(again.albums[0].tracks.map((t) => t.outcome)).toEqual(['already'])
		expect(await applyRehome(again, { store, newId: counter('other'), now: at })).toEqual({ film: 'film:1366', moved: 0, already: 1, full: 0 })
		expect((await store.questions('film:1374')).map((q) => q.id)).toEqual(['new1'])
	})

	it('writes nothing for an album that matched no film', async () => {
		const store = await bankWith([kept(ROCKY, track('1', ROCKY_IV_ALBUM), OFF)])
		const [plan] = planRehome({ entities: BANK, questions: store.data.questions }, new Map())
		expect(await applyRehome(plan, { store, newId: counter('new'), now: at })).toEqual({ film: 'film:1366', moved: 0, already: 0, full: 0 })
		expect(store.data.questions).toHaveLength(1)
		expect(store.data.questions[0].status).toBe(QuestionStatus.Active)
	})
})

describe('the album’s release year', () => {
	const get =
		(body: unknown, status = 200) =>
		async (url: string) => {
			expect(url).toContain('id=100')
			return new Response(JSON.stringify(body), { status })
		}

	it.each([
		['the store’s year for the album', { results: [{ wrapperType: 'collection', releaseDate: '1985-11-01T08:00:00Z' }, { wrapperType: 'track' }] }, 1985],
		['nothing when the store no longer lists it', { results: [] }, undefined],
		['nothing when it has no date', { results: [{ wrapperType: 'collection' }] }, undefined],
	])('is %s', async (_, body, year) => {
		expect(await albumReleased('https://music.apple.com/es/album/x/100?i=1', get(body))).toBe(year)
	})

	it('asks nothing for a link without an album id', async () => {
		expect(await albumReleased('https://example.com/track', () => Promise.reject(new Error('asked')))).toBeUndefined()
	})

	it('fails on a store error, for the caller to report', async () => {
		await expect(albumReleased('https://music.apple.com/es/album/x/100?i=1', get({}, 503))).rejects.toThrow('503')
	})
})
