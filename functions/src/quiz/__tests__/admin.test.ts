import { describe, expect, it } from 'vitest'
import {
	ADMIN_PAGE_SIZE,
	AdminKind,
	AdminSort,
	adminKind,
	editQuestion,
	listQuestions,
	listSoundtracks,
	parseListQuery,
	parseSoundtrackQuery,
	questionDetail,
	readFeedbackRow,
	setQuestionStatus,
	setTrackPlay,
	sortFeedback,
} from '../admin'
import { questionHash } from '../fingerprint'
import { AudioProvider, CreatedBy, Difficulty, Domain, EmojiVariant, EntityKind, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, Topic } from '../model'
import { feedbackUpdate } from '../votes'
import { memoryAdminStore, memoryStore } from './fakes'

const NOW = '2026-12-28T10:00:00.000Z'

const question = (extra: Partial<Question> = {}): Question => ({
	id: 'q1',
	domain: Domain.Film,
	about: 'film:578',
	related: [],
	lang: 'es',
	category: QuestionCategory.Cinema,
	type: QuestionType.Trivia,
	topic: Topic.Production,
	difficulty: Difficulty.Easy,
	body: { kind: QuestionKind.Choice, text: '¿Cómo llamaban al tiburón en el rodaje?', answer: 'Bruce', options: ['Jaws', 'Moby', 'Rex'] },
	sources: [{ url: 'https://example.com/jaws', site: 'example.com' }],
	timeSensitive: false,
	status: QuestionStatus.Active,
	createdBy: CreatedBy.Pipeline,
	createdAt: '2026-12-01T00:00:00.000Z',
	shown: 0,
	asked: 0,
	correct: 0,
	likes: 0,
	dislikes: 0,
	wrong: 0,
	...extra,
})

async function bankWith(...questions: Question[]) {
	const store = memoryStore()
	await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', tmdbId: 578, related: [] })
	await store.putEntity({ id: 'film:603', kind: EntityKind.Film, name: 'Matrix', tmdbId: 603, related: [] })
	for (const q of questions) expect(await store.putQuestion(q)).toBe(true)
	return { store, admin: memoryAdminStore(store) }
}

describe('adminKind', () => {
	it.each([
		[question(), AdminKind.Trivia],
		[question({ purpose: QuestionPurpose.GuessFilm }), AdminKind.Curiosity],
		[question({ type: QuestionType.Quote }), AdminKind.Quote],
		[question({ type: QuestionType.Soundtrack }), AdminKind.Soundtrack],
		[question({ type: QuestionType.EmojiPlot }), AdminKind.EmojiPlot],
	])('sorts a question into the kind the page filters by (%#)', (q, kind) => {
		expect(adminKind(q)).toBe(kind)
	})
})

describe('parseListQuery', () => {
	it('reads every filter, and defaults to the most disliked, first page, every status', () => {
		expect(parseListQuery(new URLSearchParams(''))).toEqual({ sort: AdminSort.Dislikes, page: 1 })
		expect(parseListQuery(new URLSearchParams('film=578&kind=quote&status=retired&q=bruce&sort=newest&page=3'))).toEqual({
			film: '578',
			kind: AdminKind.Quote,
			status: 'retired',
			search: 'bruce',
			sort: AdminSort.Newest,
			page: 3,
		})
	})

	it.each(['kind=poema', 'status=borrada', 'sort=alfabetico', 'page=0', 'page=dos', 'otro=1', `q=${'x'.repeat(201)}`])('refuses %s', (query) => {
		expect(parseListQuery(new URLSearchParams(query))).toBeNull()
	})
})

describe('listQuestions', () => {
	const names = { 'film:578': 'Tiburón', 'film:603': 'Matrix' }
	const bank = [
		question({ id: 'a', dislikes: 1, wrong: 5, shown: 9, createdAt: '2026-12-02T00:00:00.000Z' }),
		question({
			id: 'b',
			about: 'film:603',
			type: QuestionType.Quote,
			body: { kind: QuestionKind.Quote, quote: 'Sígueme, conejo blanco', answer: 'Matrix', options: [] },
			dislikes: 4,
			wrong: 0,
			shown: 2,
			createdAt: '2026-12-03T00:00:00.000Z',
		}),
		question({ id: 'c', status: QuestionStatus.Hidden, dislikes: 2, wrong: 1, shown: 20, createdAt: '2026-12-01T00:00:00.000Z' }),
	]
	const ids = (filter: Parameters<typeof listQuestions>[2]) => listQuestions(bank, names, filter).rows.map((row) => row.id)

	it.each([
		[AdminSort.Dislikes, ['b', 'c', 'a']],
		[AdminSort.Wrong, ['a', 'c', 'b']],
		[AdminSort.Shown, ['c', 'a', 'b']],
		[AdminSort.Newest, ['b', 'a', 'c']],
	])('sorts by %s', (sort, expected) => {
		expect(ids({ sort, page: 1 })).toEqual(expected)
	})

	it.each([
		[{ film: '603' }, ['b']],
		[{ film: 'tibu' }, ['c', 'a']],
		[{ kind: AdminKind.Quote }, ['b']],
		[{ status: 'active' as const }, ['b', 'a']],
		[{ status: 'retired' as const }, ['c']],
		[{ search: 'CONEJO' }, ['b']],
		[{ search: 'bruce' }, ['c', 'a']],
		[{ search: 'nada de esto' }, []],
	])('filters by %o', (filter, expected) => {
		expect(ids({ sort: AdminSort.Dislikes, page: 1, ...filter })).toEqual(expected)
	})

	it('gives each row what the list shows: text, answer, kind, film, votes and the edited marker', () => {
		const [row] = listQuestions([question({ editedAt: NOW, editedBy: 'admin', likes: 3 })], names, { sort: AdminSort.Dislikes, page: 1 }).rows
		expect(row).toEqual({
			about: 'film:578',
			id: 'q1',
			kind: AdminKind.Trivia,
			status: QuestionStatus.Active,
			text: '¿Cómo llamaban al tiburón en el rodaje?',
			answer: 'Bruce',
			film: 'Tiburón',
			difficulty: Difficulty.Easy,
			shown: 0,
			likes: 3,
			dislikes: 0,
			wrong: 0,
			createdAt: '2026-12-01T00:00:00.000Z',
			edited: true,
		})
	})

	it('pages the list', () => {
		const many = Array.from({ length: ADMIN_PAGE_SIZE + 3 }, (_, i) => question({ id: `q${i}` }))
		const second = listQuestions(many, names, { sort: AdminSort.Dislikes, page: 2 })
		expect(second).toMatchObject({ total: ADMIN_PAGE_SIZE + 3, page: 2, pages: 2 })
		expect(second.rows).toHaveLength(3)
	})
})

describe('the emoji clues screen', () => {
	const names = { 'film:578': 'Tiburón' }
	const emoji = (id: string, variant: EmojiVariant | undefined, extra: Partial<Question> = {}) =>
		question({
			id,
			type: QuestionType.EmojiPlot,
			purpose: QuestionPurpose.GuessFilm,
			body: { kind: QuestionKind.Emoji, emojis: '🦈🏊🚤', answer: 'Tiburón', options: [], ...(variant ? { variant } : {}) },
			...extra,
		})
	const bank = [
		emoji('t', EmojiVariant.Title, { quality: 5 }),
		emoji('p', EmojiVariant.Plot, { quality: 3, fixedByCheck: { reason: 'dibujaba el título', prompt: 'check.v5.md' } }),
		emoji('old', undefined),
		question({ id: 'trivia' }),
	]
	const ids = (query: string) => {
		const filter = parseListQuery(new URLSearchParams(query))
		if (!filter) throw new Error(`refused: ${query}`)
		return listQuestions(bank, names, filter).rows.map((row) => row.id)
	}

	it.each([
		['kind=emoji-plot', ['t', 'p', 'old']],
		['variant=title', ['t']],
		['variant=plot', ['p', 'old']],
		['quality=3', ['p']],
		['quality=5', ['t', 'p']],
		['quality=none', ['old']],
		['variant=plot&quality=none', ['old']],
	])('filters by %s, and only emoji clues have a variant or a quality', (query, expected) => {
		expect(ids(query).sort()).toEqual([...expected].sort())
	})

	it.each(['variant=poster', 'quality=0', 'quality=6', 'quality=alta'])('refuses %s', (query) => {
		expect(parseListQuery(new URLSearchParams(query))).toBeNull()
	})

	it('gives each emoji row its variant, quality and whether the check fixed it; an older plot has neither score nor fix', () => {
		const rows = listQuestions(bank, names, { kind: AdminKind.EmojiPlot, sort: AdminSort.Dislikes, page: 1 }).rows
		const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
		expect(byId.t).toMatchObject({ text: '🦈🏊🚤', variant: EmojiVariant.Title, quality: 5, fixed: false })
		expect(byId.p).toMatchObject({ variant: EmojiVariant.Plot, quality: 3, fixed: true })
		expect(byId.old).toMatchObject({ variant: EmojiVariant.Plot, fixed: false })
		expect(byId.old).not.toHaveProperty('quality')
		// Other kinds carry none of it
		expect(listQuestions([question()], names, { sort: AdminSort.Dislikes, page: 1 }).rows[0]).not.toHaveProperty('fixed')
	})

	it.each([
		['a title of one emoji', EmojiVariant.Title, '🦈', 400],
		['a title of two', EmojiVariant.Title, '🦈🔊', 200],
		['a plot of two', EmojiVariant.Plot, '🦈🌊', 400],
		['a plot of three', EmojiVariant.Plot, '🦈🌊🚤', 200],
		['a plot of seven', EmojiVariant.Plot, '🦈🌊🚤🏊🎣🔫💥', 400],
		['letters', EmojiVariant.Title, 'JAWS', 400],
	])('an edit to the emojis follows the variant rules: %s', async (_, variant, emojis, status) => {
		const { store, admin } = await bankWith(emoji('q1', variant))
		expect((await editQuestion(admin, 'film:578', 'q1', { text: emojis }, NOW)).status).toBe(status)
		expect(store.data.questions[0].body).toMatchObject({ emojis: status === 200 ? emojis : '🦈🏊🚤', variant })
	})
})

describe('sortFeedback', () => {
	const rows = [
		{ kind: 'frame', film: 1, shown: 9, likes: 0, dislikes: 1, wrong: 3 },
		{ kind: 'poster', film: 2, shown: 1, likes: 0, dislikes: 5, wrong: 0 },
	]
	it.each([
		[AdminSort.Dislikes, [2, 1]],
		[AdminSort.Wrong, [1, 2]],
		[AdminSort.Shown, [1, 2]],
	])('sorts the TMDB turns votes by %s', (sort, films) => {
		expect(sortFeedback(rows, sort).map((row) => row.film)).toEqual(films)
	})
})

describe('questionDetail', () => {
	it('brings the question with its film and the facts it was written from', async () => {
		const { store, admin } = await bankWith(question({ facts: ['f1'] }))
		const base = { about: 'film:578', statement: 'x', sources: [], model: 'm', prompt: 'p', createdAt: NOW }
		store.data.facts.push({ ...base, id: 'f1', entity: 'film:578' } as never, { ...base, id: 'f2', entity: 'film:578' } as never)
		const detail = await questionDetail(admin, 'film:578', 'q1')
		expect(detail?.question.id).toBe('q1')
		expect(detail?.film?.name).toBe('Tiburón')
		expect(detail?.facts.map((fact) => fact.id)).toEqual(['f1'])
	})

	it('is null for a question that is not there', async () => {
		const { admin } = await bankWith()
		expect(await questionDetail(admin, 'film:578', 'nope')).toBeNull()
	})
})

describe('editQuestion', () => {
	it('saves a valid edit, marks it edited by the admin and moves the fingerprint to the new content', async () => {
		const { store, admin } = await bankWith(question())
		const oldHash = questionHash(question())
		const result = await editQuestion(admin, 'film:578', 'q1', { text: '¿Qué nombre tenía el tiburón?', options: ['Jaws', 'Moby', 'Willy'], difficulty: 'medium' }, NOW)
		expect(result.status).toBe(200)
		const saved = store.data.questions[0]
		expect(saved.body).toEqual({ kind: QuestionKind.Choice, text: '¿Qué nombre tenía el tiburón?', answer: 'Bruce', options: ['Jaws', 'Moby', 'Willy'] })
		expect(saved).toMatchObject({ difficulty: Difficulty.Medium, editedAt: NOW, editedBy: 'admin', updatedAt: NOW, hash: questionHash(saved) })
		expect(store.data.hashes.get(`question#${questionHash(saved)}`)).toBe('q1')
		expect(store.data.hashes.has(`question#${oldHash}`)).toBe(false)
	})

	it('keeps the counters and the status as they were', async () => {
		const { store, admin } = await bankWith(question({ shown: 4, dislikes: 2, status: QuestionStatus.Hidden }))
		await editQuestion(admin, 'film:578', 'q1', { answer: 'Bruno' }, NOW)
		expect(store.data.questions[0]).toMatchObject({ shown: 4, dislikes: 2, status: QuestionStatus.Hidden })
	})

	it('refuses an edit whose content another question already has, and writes nothing', async () => {
		const other = question({ id: 'q2', body: { kind: QuestionKind.Choice, text: 'Otra pregunta', answer: 'Bruce', options: ['Jaws', 'Moby', 'Rex'] } })
		const { store, admin } = await bankWith(question(), other)
		const result = await editQuestion(admin, 'film:578', 'q1', { text: 'Otra pregunta' }, NOW)
		expect(result).toMatchObject({ status: 409 })
		expect(store.data.questions[0].body).toEqual(question().body)
		expect(store.data.questions[0].editedAt).toBeUndefined()
		expect(store.data.hashes.get(`question#${questionHash(question())}`)).toBe('q1')
	})

	it.each([
		['an empty text', { text: '  ' }, 'text: required'],
		['an option equal to the answer', { options: ['Bruce', 'Moby', 'Rex'] }, 'options: one repeats the answer'],
		['two options', { options: ['Moby', 'Rex'] }, 'options: expected 3'],
		['a text that is too long', { text: 'x'.repeat(201) }, 'text: required, up to 200 characters'],
	])('refuses %s with the pipeline rules', async (_, edit, problem) => {
		const { store, admin } = await bankWith(question())
		const result = await editQuestion(admin, 'film:578', 'q1', edit, NOW)
		expect(result.status).toBe(400)
		expect((result.body as { problems: string[] }).problems.join(' ')).toContain(problem)
		expect(store.data.questions[0].body).toEqual(question().body)
	})

	it.each([
		['an unknown field', { status: 'active' }],
		['a wrong difficulty', { difficulty: 'imposible' }],
		['no change at all', {}],
		['options that are not a list of text', { options: 'a,b,c' }],
		['not an object', 'texto'],
	])('refuses %s as a bad request', async (_, edit) => {
		const { admin } = await bankWith(question())
		expect((await editQuestion(admin, 'film:578', 'q1', edit, NOW)).status).toBe(400)
	})

	it.each([
		['a number question', { kind: QuestionKind.Number, text: '¿Cuántos tiburones?', answer: 3 }, { answer: 4 }, { answer: 4 }],
		['a true-or-false', { kind: QuestionKind.TrueFalse, text: 'Era mecánico.', answer: true }, { answer: false }, { answer: false }],
		[
			'a quote, whose text is the line',
			{ kind: QuestionKind.Quote, quote: 'Necesitará un barco más grande', answer: 'Tiburón', options: [] },
			{ text: 'Va a necesitar un barco más grande' },
			{ quote: 'Va a necesitar un barco más grande' },
		],
		['an emoji plot, whose text is the emojis', { kind: QuestionKind.Emoji, emojis: '🦈🏖️🚤', answer: 'Tiburón', options: [] }, { text: '🦈🚤🩸' }, { emojis: '🦈🚤🩸' }],
		['two truths and a lie, whose answer is the lie', { kind: QuestionKind.Truths, text: '¿Cuál es mentira?', truths: ['Uno', 'Dos'], lie: 'Tres' }, { answer: 'Cuatro' }, { lie: 'Cuatro' }],
	])('edits %s in the field it has', async (_, body, edit, expected) => {
		const { store, admin } = await bankWith(question({ body: body as Question['body'] }))
		expect((await editQuestion(admin, 'film:578', 'q1', edit, NOW)).status).toBe(200)
		expect(store.data.questions[0].body).toMatchObject(expected)
	})

	it('refuses to edit the text of a soundtrack question: the clip is the question', async () => {
		const track = { provider: AudioProvider.ITunes, id: '1', title: 'Main Title', artist: 'John Williams', preview: 'https://audio-ssl.itunes.apple.com/x.m4a' }
		const { admin } = await bankWith(question({ type: QuestionType.Soundtrack, body: { kind: QuestionKind.Audio, track, answer: 'Tiburón', options: [] } }))
		expect(await editQuestion(admin, 'film:578', 'q1', { text: 'otra cosa' }, NOW)).toMatchObject({ status: 400 })
	})

	it('is a 404 for a question that is not there', async () => {
		const { admin } = await bankWith()
		expect((await editQuestion(admin, 'film:578', 'q1', { text: 'Hola' }, NOW)).status).toBe(404)
	})
})

describe('setQuestionStatus', () => {
	it.each([
		['retires', QuestionStatus.Active, 'retired', QuestionStatus.Hidden],
		['restores', QuestionStatus.Hidden, 'active', QuestionStatus.Active],
		['restores a deleted one', QuestionStatus.Deleted, 'active', QuestionStatus.Active],
	])('%s a question and leaves its fingerprint where it was', async (_, from, to, expected) => {
		const { store, admin } = await bankWith(question({ status: from }))
		expect((await setQuestionStatus(admin, 'film:578', 'q1', { status: to }, NOW)).status).toBe(200)
		expect(store.data.questions[0]).toMatchObject({ status: expected, updatedAt: NOW })
		expect(store.data.hashes.get(`question#${questionHash(question())}`)).toBe('q1')
	})

	it('refuses an unknown status and a missing question', async () => {
		const { admin } = await bankWith(question())
		expect((await setQuestionStatus(admin, 'film:578', 'q1', { status: 'deleted' }, NOW)).status).toBe(400)
		expect((await setQuestionStatus(admin, 'film:578', 'zz', { status: 'active' }, NOW)).status).toBe(404)
	})
})

describe('readFeedbackRow', () => {
	it('reads a row exactly as feedbackUpdate writes it', () => {
		const update = feedbackUpdate('tabla', 'frame', 603, { id: 'tmdb-frame-603', film: 603, shown: 1, likes: 2, dislikes: 1, wrong: 3 })
		const values = update.ExpressionAttributeValues
		// What DynamoDB stores after that update on a new row: the key, the SET fields and the ADDed counters
		const stored = {
			...update.Key,
			type: values[':type'],
			kind: values[':kind'],
			film: values[':film'],
			shown: values[':shown'],
			likes: values[':likes'],
			dislikes: values[':dislikes'],
			wrong: values[':wrong'],
		}
		expect(readFeedbackRow(stored)).toEqual({ kind: 'frame', film: 603, shown: 1, likes: 2, dislikes: 1, wrong: 3 })
	})

	it('falls back to the key, and to 0 for a missing counter', () => {
		expect(readFeedbackRow({ pk: 'feedback', sk: 'poster#578', likes: 4 })).toEqual({ kind: 'poster', film: 578, shown: 0, likes: 4, dislikes: 0, wrong: 0 })
	})

	it('lists the rows the game votes stored, through the admin port', async () => {
		const store = memoryStore()
		await store.addFeedback('cast', 680, { id: 'tmdb-cast-680', film: 680, shown: 1, likes: 0, dislikes: 2, wrong: 0 })
		expect(await memoryAdminStore(store).feedback()).toEqual([{ kind: 'cast', film: 680, shown: 1, likes: 0, dislikes: 2, wrong: 0 }])
	})
})

describe('the soundtrack screen', () => {
	const audio = (id: string, title: string, extra: Partial<Question> = {}, about = 'film:578'): Question =>
		question({
			id,
			about,
			type: QuestionType.Soundtrack,
			topic: Topic.Soundtrack,
			createdAt: `2026-12-0${id.slice(1)}T00:00:00.000Z`,
			body: {
				kind: QuestionKind.Audio,
				track: {
					provider: AudioProvider.ITunes,
					id,
					title,
					artist: 'Survivor',
					album: 'Rocky',
					preview: `https://audio-ssl.itunes.apple.com/${id}.m4a`,
					link: 'https://music.apple.com/x',
					artwork: 'https://is1-ssl.mzstatic.com/a.jpg',
				},
				answer: 'Tiburón',
				options: [],
			},
			...extra,
		})

	it('groups the tracks by film, in the order they were kept, with their fame and whether a turn plays each', async () => {
		const { admin } = await bankWith(
			audio('t2', 'Eye of the Tiger', { fame: 3, fameReason: 'A hit.' }),
			audio('t1', 'Going the Distance', { fame: 0, fameReason: 'A cue.' }),
			audio('t3', 'Burning Heart', { fame: 0, manual: true, playable: true }),
			audio('t4', 'Main Title', {}, 'film:603'),
			audio('t5', 'Clubbed to Death', {}, 'film:603'),
			question({ id: 'q9' }),
		)
		const { questions, names } = await admin.scan()
		const page = listSoundtracks(questions, names, { page: 1 })
		expect(page).toMatchObject({ total: 2, page: 1, pages: 1 })
		expect(page.films.map((film) => [film.film, film.tracks.map((t) => [t.title, t.fame, t.plays, t.manual])])).toEqual([
			// Matrix's tracks are not judged: only the one the kept order plays
			[
				'Matrix',
				[
					['Main Title', undefined, true, false],
					['Clubbed to Death', undefined, false, false],
				],
			],
			[
				'Tiburón',
				[
					['Going the Distance', 0, false, false],
					['Eye of the Tiger', 3, true, false],
					['Burning Heart', 0, true, true],
				],
			],
		])
		expect(page.films[1].tracks[1]).toEqual({
			about: 'film:578',
			id: 't2',
			status: QuestionStatus.Active,
			title: 'Eye of the Tiger',
			artist: 'Survivor',
			album: 'Rocky',
			artwork: 'https://is1-ssl.mzstatic.com/a.jpg',
			preview: 'https://audio-ssl.itunes.apple.com/t2.m4a',
			link: 'https://music.apple.com/x',
			fame: 3,
			fameReason: 'A hit.',
			plays: true,
			manual: false,
			shown: 0,
			likes: 0,
			dislikes: 0,
			createdAt: '2026-12-02T00:00:00.000Z',
		})
		expect(listSoundtracks(questions, names, { film: 'tibu', page: 1 }).films.map((f) => f.about)).toEqual(['film:578'])
		expect(listSoundtracks(questions, names, { film: '603', page: 1 }).films.map((f) => f.about)).toEqual(['film:603'])
		expect(listSoundtracks(questions, names, { page: 2 }).films).toEqual([])
	})

	it.each([
		['nothing', '', { page: 1 }],
		['a film and a page', 'film=Rocky&page=2', { film: 'Rocky', page: 2 }],
		['an unknown parameter', 'kind=trivia', null],
		['a page that is no number', 'page=0', null],
		['a film name too long', `film=${'x'.repeat(201)}`, null],
	])('reads its filters from %s', (_, query, expected) => {
		expect(parseSoundtrackQuery(new URLSearchParams(query))).toEqual(expected)
	})

	it.each([
		['switches a track off', { playable: false }, { playable: false }],
		['switches a track on', { playable: true }, { playable: true }],
		['sets its fame', { fame: 0 }, { fame: 0 }],
		['sets both', { fame: 2, playable: true }, { fame: 2, playable: true }],
	])('%s by hand, marks it manual and leaves its fingerprint', async (_, change, expected) => {
		const { store, admin } = await bankWith(audio('t1', 'Eye of the Tiger', { fame: 3, fameReason: 'A hit.' }))
		const hash = questionHash(store.data.questions[0])
		expect((await setTrackPlay(admin, 'film:578', 't1', change, NOW)).status).toBe(200)
		expect(store.data.questions[0]).toMatchObject({ ...expected, manual: true, updatedAt: NOW, fameReason: 'A hit.' })
		expect(store.data.questions[0].editedAt).toBeUndefined()
		expect(store.data.hashes.get(`question#${hash}`)).toBe('t1')
	})

	it.each([
		['nothing', {}],
		['a fame of 4', { fame: 4 }],
		['a fame that is not whole', { fame: 1.5 }],
		['a fame as text', { fame: '2' }],
		['a switch as text', { playable: 'yes' }],
		['another field', { fame: 1, manual: false }],
		['no object', [1]],
		['null', null],
	])('refuses a change with %s and writes nothing', async (_, change) => {
		const { store, admin } = await bankWith(audio('t1', 'Eye of the Tiger'))
		const before = structuredClone(store.data.questions)
		expect((await setTrackPlay(admin, 'film:578', 't1', change, NOW)).status).toBe(400)
		expect(store.data.questions).toEqual(before)
	})

	it('refuses a question that is no soundtrack track, and a missing one', async () => {
		const { store, admin } = await bankWith(question())
		expect((await setTrackPlay(admin, 'film:578', 'q1', { fame: 1 }, NOW)).status).toBe(400)
		expect(store.data.questions[0].manual).toBeUndefined()
		expect((await setTrackPlay(admin, 'film:578', 'zz', { fame: 1 }, NOW)).status).toBe(404)
	})
})
