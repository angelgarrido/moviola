import { describe, expect, it } from 'vitest'
import { factHash, questionHash } from '../fingerprint'
import { AudioProvider, CreatedBy, Difficulty, Domain, EntityKind, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, Topic } from '../model'
import type { EntityItem, FactItem } from '../store'
import { exportLines, importLines, mergeDecision, parseLine, TRANSFER_VERSION } from '../transfer'
import { memoryStore } from './fakes'

const film: EntityItem = { id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488'] }
const director: EntityItem = { id: 'person:488', kind: EntityKind.Person, name: 'Steven Spielberg', tmdbId: 488, related: [] }

const question = (extra: Partial<Question> = {}): Question => ({
	id: 'q1',
	domain: Domain.Film,
	about: 'film:578',
	related: ['person:488'],
	lang: 'es',
	category: QuestionCategory.Cinema,
	type: QuestionType.Trivia,
	topic: Topic.Production,
	difficulty: Difficulty.Easy,
	body: { kind: QuestionKind.TrueFalse, text: '¿El tiburón se llamaba Bruce?', answer: true },
	sources: [{ url: 'https://example.com/jaws', site: 'example.com' }],
	timeSensitive: false,
	status: QuestionStatus.Active,
	createdBy: CreatedBy.Pipeline,
	createdAt: '2026-12-01T00:00:00.000Z',
	shown: 7,
	asked: 5,
	correct: 3,
	likes: 2,
	dislikes: 1,
	wrong: 1,
	...extra,
})

const fact = (extra: Partial<FactItem> = {}): FactItem => ({
	id: 'f1',
	entity: 'film:578',
	about: 'film:578',
	statement: 'El tiburón mecánico se llamaba Bruce.',
	topic: Topic.Production,
	interest: 4,
	refersTo: '1975',
	timeSensitive: false,
	citesSite: '',
	sources: [{ url: 'https://example.com/jaws', site: 'example.com' }],
	model: 'claude-haiku-5-5',
	prompt: 'extract.v1',
	createdAt: '2026-12-01T00:00:00.000Z',
	...extra,
})

/** A line as the export writes it: facts and questions carry their fingerprint */
const hashOf = (type: string, item: object) =>
	type === 'question' && 'body' in item ? questionHash(item as Question) : type === 'fact' && 'statement' in item ? factHash(item as FactItem) : undefined
const json = (type: string, item: object) => JSON.stringify({ v: TRANSFER_VERSION, type, hash: hashOf(type, item), item })
const hashedQ = (q: Question) => ({ ...q, hash: questionHash(q) })
const hashedF = (f: FactItem) => ({ ...f, hash: factHash(f) })

describe('building the export lines', () => {
	it('writes the entities first, then facts and questions, each tagged with its type and the format version', () => {
		const lines = exportLines({ entities: [film, director], facts: [fact()], questions: [question()] }, 'all')
		expect(lines.map((line) => JSON.parse(line).type)).toEqual(['entity', 'entity', 'fact', 'question'])
		expect(lines.every((line) => JSON.parse(line).v === TRANSFER_VERSION)).toBe(true)
		expect(JSON.parse(lines[3])).toEqual({ v: TRANSFER_VERSION, type: 'question', hash: questionHash(question()), item: question() })
		expect(JSON.parse(lines[2]).hash).toBe(factHash(fact()))
		expect(JSON.parse(lines[0]).hash).toBeUndefined()
	})

	it.each([
		['questions', ['entity', 'entity', 'question']],
		['facts', ['entity', 'fact']],
	] as const)('with %s it keeps only those and the entities they need', (what, types) => {
		const lines = exportLines({ entities: [film, director], facts: [fact()], questions: [question()] }, what)
		expect(lines.map((line) => JSON.parse(line).type)).toEqual(types)
	})

	it('reads an old question without category or type as the store does', () => {
		const { category: _c, type: _t, ...old } = question({ body: { kind: QuestionKind.Quote, quote: 'Necesitaremos un barco más grande.', answer: 'Tiburón', options: [] } })
		const [, , line] = exportLines({ entities: [film, director], facts: [], questions: [old as Question] }, 'questions')
		expect(JSON.parse(line).item).toMatchObject({ category: QuestionCategory.Cinema, type: QuestionType.Quote })
	})
})

describe('parsing one line', () => {
	it('returns the item of a valid question line with its verified hash', () => {
		expect(parseLine(json('question', question()))).toEqual({ ok: true, type: 'question', item: hashedQ(question()) })
	})

	it.each([
		['question', question(), { ...question(), body: { kind: QuestionKind.TrueFalse, text: '¿El tiburón se llamaba Bob?', answer: true } }],
		['fact', fact(), fact({ statement: 'El tiburón mecánico se llamaba Bob.' })],
	] as const)('refuses a %s line whose item was edited after export', (type, original, edited) => {
		const line = JSON.stringify({ v: TRANSFER_VERSION, type, hash: hashOf(type, original), item: edited })
		expect(parseLine(line)).toEqual({ ok: false, problems: ['hash: does not match the item (the file was edited or damaged)'] })
	})

	it('refuses a question line without a hash', () => {
		expect(parseLine(JSON.stringify({ v: TRANSFER_VERSION, type: 'question', item: question() })).ok).toBe(false)
	})

	it.each([
		['not JSON', '{nope'],
		['an unknown version', JSON.stringify({ v: 99, type: 'question', item: question() })],
		['an unknown type', json('run', { entity: 'film:578' })],
		['a question with a bad body', json('question', question({ body: { kind: QuestionKind.Choice, text: '¿Qué?', answer: 'A', options: ['A', 'B', 'C'] } }))],
		['a question without sources', json('question', question({ sources: [] }))],
		['a question with negative counts', json('question', question({ likes: -1 }))],
		['a question with an unknown status', json('question', question({ status: 'gone' as QuestionStatus }))],
		['a fact with an interest out of range', json('fact', fact({ interest: 9 }))],
		['a line without an item', JSON.stringify({ v: TRANSFER_VERSION, type: 'question' })],
		['a fact about another entity than its own', json('fact', fact({ about: 'film:1', entity: 'film:578' }))],
		['an entity with an id of another kind', json('entity', { ...film, id: 'person:578' })],
	])('refuses %s with a reason', (_, line) => {
		const parsed = parseLine(line)
		expect(parsed.ok).toBe(false)
		if (!parsed.ok) expect(parsed.problems.length).toBeGreaterThan(0)
	})

	it('accepts a question written by hand on the admin page without sources', () => {
		expect(parseLine(json('question', question({ sources: [], createdBy: CreatedBy.Admin }))).ok).toBe(true)
	})
})

describe('deciding what to do with an item the target may hold', () => {
	const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T00:00:00.000Z`
	it.each([
		['nothing held', [], { id: 'q1', hash: 'h1', createdAt: at(1) }, 'add'],
		['another id and content', [{ id: 'q2', hash: 'h2', createdAt: at(1) }], { id: 'q1', hash: 'h1', createdAt: at(1) }, 'add'],
		['same id, same date', [{ id: 'q1', hash: 'h1', createdAt: at(1) }], { id: 'q1', hash: 'h1', createdAt: at(1) }, 'skip'],
		['same id, older copy', [{ id: 'q1', hash: 'h1', createdAt: at(1), updatedAt: at(9) }], { id: 'q1', hash: 'h1', createdAt: at(1), updatedAt: at(5) }, 'skip'],
		['same id, changed later', [{ id: 'q1', hash: 'h1', createdAt: at(1) }], { id: 'q1', hash: 'h1', createdAt: at(1), updatedAt: at(5) }, 'update'],
		['another id, same content', [{ id: 'q2', hash: 'h1', createdAt: at(1) }], { id: 'q1', hash: 'h1', createdAt: at(1) }, 'duplicate'],
	] as const)('%s → %s', (_, held, incoming, decision) => {
		expect(mergeDecision([...held], incoming)).toBe(decision)
	})
})

describe('importing lines into a store', () => {
	const file = (...items: [string, object][]) => items.map(([type, item]) => json(type, item)).join('\n')
	const none = { entity: 0, fact: 0, question: 0 }

	it('adds entities, facts and questions, and resets the play counts', async () => {
		const store = memoryStore()
		const summary = await importLines(file(['entity', film], ['entity', director], ['fact', fact()], ['question', question()]), store, { keepCounts: false })
		expect(summary).toEqual({ added: { entity: 2, fact: 1, question: 1 }, updated: none, skipped: none, duplicate: none, duplicates: [], invalid: [] })
		expect(store.data.entities.get('film:578')).toEqual(film)
		expect(store.data.facts).toEqual([hashedF(fact())])
		expect(store.data.questions).toEqual([hashedQ({ ...question(), shown: 0, asked: 0, correct: 0, likes: 0, dislikes: 0, wrong: 0 })])
	})

	it('keeps the play counts when asked to', async () => {
		const store = memoryStore()
		await importLines(file(['entity', film], ['question', question()]), store, { keepCounts: true })
		expect(store.data.questions).toEqual([hashedQ(question())])
	})

	it('is idempotent: a second import of the same file adds nothing and duplicates nothing', async () => {
		const store = memoryStore()
		const text = file(['entity', film], ['fact', fact()], ['question', question()])
		await importLines(text, store, { keepCounts: false })
		const again = await importLines(text, store, { keepCounts: false })
		expect(again.added).toEqual(none)
		expect(again.skipped).toEqual({ entity: 1, fact: 1, question: 1 })
		expect(store.data.questions).toHaveLength(1)
		expect(store.data.facts).toHaveLength(1)
	})

	it('a copy changed later brings only its status: the content and the counts played here stay', async () => {
		const store = memoryStore()
		await store.putEntity(film)
		await store.putQuestion(question({ shown: 40, likes: 9 }))
		const hidden = question({ updatedAt: '2026-12-10T00:00:00.000Z', status: QuestionStatus.Hidden, shown: 7, likes: 2, difficulty: Difficulty.Hard })
		const summary = await importLines(file(['question', hidden]), store, { keepCounts: true })
		expect(summary.updated.question).toBe(1)
		expect(store.data.questions).toEqual([hashedQ({ ...question({ shown: 40, likes: 9 }), status: QuestionStatus.Hidden, updatedAt: '2026-12-10T00:00:00.000Z' })])
	})

	it.each([
		['question', question({ id: 'q-prod' }), question({ id: 'q-dev', body: { kind: QuestionKind.TrueFalse, text: '¿El  tiburon se llamaba BRUCE?', answer: true } })],
		['fact', fact({ id: 'f-prod' }), fact({ id: 'f-dev', statement: 'el tiburon mecanico se llamaba bruce' })],
	] as const)('skips a %s whose content the target holds under another id, and reports it', async (type, incoming, held) => {
		const store = memoryStore()
		await store.putEntity(film)
		if (type === 'question') await store.putQuestion(held as Question)
		else await store.putFact(held as FactItem)
		const summary = await importLines(file([type, incoming]), store, { keepCounts: false })
		expect(summary.added).toEqual(none)
		expect(summary.duplicate[type]).toBe(1)
		expect(summary.duplicates).toEqual([{ line: 1, type, id: incoming.id, sameAs: held.id }])
		expect(type === 'question' ? store.data.questions : store.data.facts).toEqual([held])
	})

	it('skips the second of two lines with the same content under different ids, also in a dry run', async () => {
		const twice = file(['entity', film], ['question', question({ id: 'a' })], ['question', question({ id: 'b' })])
		for (const dryRun of [false, true]) {
			const store = memoryStore()
			const summary = await importLines(twice, store, { keepCounts: false, dryRun })
			expect(summary.added.question).toBe(1)
			expect(summary.duplicates).toEqual([{ line: 3, type: 'question', id: 'b', sameAs: 'a' }])
		}
	})

	it('counts as a duplicate what the store refuses by fingerprint, even when its read did not show it', async () => {
		const store = memoryStore()
		await store.putEntity(film)
		store.data.hashes.set(`question#${questionHash(question())}`, 'q-elsewhere')
		const summary = await importLines(file(['question', question()]), store, { keepCounts: false })
		expect(summary.duplicates).toEqual([{ line: 1, type: 'question', id: 'q1', sameAs: undefined }])
		expect(store.data.questions).toEqual([])
	})

	it('never overwrites an entity the target already has', async () => {
		const store = memoryStore()
		await store.putEntity({ ...film, name: 'Tiburón (dev)' })
		const summary = await importLines(file(['entity', film]), store, { keepCounts: false })
		expect(summary.skipped.entity).toBe(1)
		expect(store.data.entities.get('film:578')?.name).toBe('Tiburón (dev)')
	})

	it('reports invalid lines by number, skips blank ones, and refuses an item whose entity is neither in the file nor the store', async () => {
		const store = memoryStore()
		const text = [json('entity', film), '', '{nope', json('question', question({ about: 'film:999' })), json('question', question())].join('\n')
		const summary = await importLines(text, store, { keepCounts: false })
		expect(summary.invalid.map((line) => line.line)).toEqual([3, 4])
		expect(summary.invalid[1].problems).toEqual(['about: entity film:999 is not in the file or the stage'])
		expect(summary.added).toEqual({ entity: 1, fact: 0, question: 1 })
		expect(store.data.questions.map((q) => q.about)).toEqual(['film:578'])
	})

	it('with a dry run counts the same but writes nothing', async () => {
		const store = memoryStore()
		const summary = await importLines(file(['entity', film], ['fact', fact()], ['question', question()]), store, { keepCounts: false, dryRun: true })
		expect(summary.added).toEqual({ entity: 1, fact: 1, question: 1 })
		expect(store.data.entities.size).toBe(0)
		expect(store.data.facts).toEqual([])
		expect(store.data.questions).toEqual([])
		expect(store.data.hashes.size).toBe(0)
	})
})

describe('every kind the bank stores survives an export and an import', () => {
	const options = ['Encuentros en la tercera fase', 'E.T.', 'Parque Jurásico']
	const track = (id: string, title: string) => ({
		provider: AudioProvider.ITunes,
		id,
		title,
		artist: 'John Williams',
		album: 'Jaws (Original Motion Picture Soundtrack)',
		preview: `https://audio.example.com/${id}.m4a`,
		link: `https://music.example.com/${id}`,
	})
	// As the soundtrack path writes it: no related ids, and no entity row for its film
	const soundtrack = (id: string, trackId: string, extra: Partial<Question> = {}) =>
		question({
			id,
			related: [],
			type: QuestionType.Soundtrack,
			topic: Topic.Soundtrack,
			difficulty: Difficulty.Medium,
			purpose: QuestionPurpose.GuessFilm,
			body: { kind: QuestionKind.Audio, track: track(trackId, trackId === 't1' ? 'Main Title' : 'Out to Sea'), answer: 'Tiburón', options: [] },
			sources: [{ url: `https://music.example.com/${trackId}`, site: 'music.example.com' }],
			...extra,
		})
	const quote = (extra: Partial<Question> = {}) => question({ type: QuestionType.Quote, topic: Topic.Quote, purpose: QuestionPurpose.GuessFilm, ...extra })
	const reset = { shown: 0, asked: 0, correct: 0, likes: 0, dislikes: 0, wrong: 0 }

	it.each<[string, Question]>([
		['choice', question({ body: { kind: QuestionKind.Choice, text: '¿Cómo se llamaba el tiburón mecánico?', answer: 'Bruce', options: ['Bob', 'Jaws', 'Willy'] } })],
		['open', question({ body: { kind: QuestionKind.Open, text: '¿Cómo se llamaba el tiburón mecánico?', answer: 'Bruce', options: [] } })],
		['number', question({ refersTo: '1975', body: { kind: QuestionKind.Number, text: '¿En qué año se estrenó?', answer: 1975 } })],
		['true or false', question()],
		[
			'truths',
			question({ body: { kind: QuestionKind.Truths, text: 'Dos verdades y una mentira', truths: ['El tiburón se llamaba Bruce.', 'Se rodó en Martha’s Vineyard.'], lie: 'Se rodó en un estudio.' } }),
		],
		[
			'an AFI quote',
			quote({ body: { kind: QuestionKind.Quote, quote: 'Vas a necesitar un barco más grande.', original: "You're gonna need a bigger boat.", speaker: 'Brody', answer: 'Tiburón', options } }),
		],
		[
			'a dubbed quote with its English',
			quote({ body: { kind: QuestionKind.Quote, quote: 'Vas a necesitar un barco más grande.', original: "You're gonna need a bigger boat.", answer: 'Tiburón', options: [] } }),
		],
		['an English-only quote', quote({ lang: 'en', body: { kind: QuestionKind.Quote, quote: "You're gonna need a bigger boat.", answer: 'Jaws', options: [] } })],
		[
			'an emoji plot',
			question({ type: QuestionType.EmojiPlot, topic: Topic.Story, purpose: QuestionPurpose.GuessFilm, body: { kind: QuestionKind.Emoji, emojis: '🦈🏖️🚤', answer: 'Tiburón', options: [] } }),
		],
		['a soundtrack track', soundtrack('q-t1', 't1')],
		['a question the check fixed', question({ model: 'claude-haiku-5-5', prompt: 'write.v3', facts: ['f1'], fixedByCheck: { reason: 'the text named the answer', prompt: 'check.v2' } })],
	])('%s: exported, parsed with its hash, imported equal with the counts reset', async (_, original) => {
		const lines = exportLines({ entities: [film, director], facts: [], questions: [original] }, 'questions')
		expect(parseLine(lines[lines.length - 1])).toEqual({ ok: true, type: 'question', item: hashedQ(original) })
		const store = memoryStore()
		const summary = await importLines(lines.join('\n'), store, { keepCounts: false })
		expect(summary.invalid).toEqual([])
		expect(summary.added.question).toBe(1)
		expect(store.data.questions).toEqual([hashedQ({ ...original, ...reset })])
	})

	it('imports a soundtrack track whose film has no entity row anywhere, and writes no entity for it', async () => {
		const lines = exportLines({ entities: [], facts: [], questions: [soundtrack('q-t1', 't1')] }, 'questions')
		const store = memoryStore()
		const summary = await importLines(lines.join('\n'), store, { keepCounts: false })
		expect(summary.invalid).toEqual([])
		expect(store.data.questions).toEqual([hashedQ({ ...soundtrack('q-t1', 't1'), ...reset })])
		expect(store.data.entities.size).toBe(0)
	})

	it('still refuses a trivia question whose entity is in neither the file nor the stage', async () => {
		const store = memoryStore()
		const summary = await importLines(json('question', question()), store, { keepCounts: false })
		expect(summary.invalid).toEqual([{ line: 1, problems: ['about: entity film:578 is not in the file or the stage'] }])
		expect(store.data.questions).toEqual([])
	})

	it('keeps two different tracks of one film and skips the same track twice as a duplicate', async () => {
		const store = memoryStore()
		const text = [soundtrack('q-t1', 't1'), soundtrack('q-t2', 't2'), soundtrack('q-again', 't1')].map((q) => json('question', q)).join('\n')
		const summary = await importLines(text, store, { keepCounts: false })
		expect(summary.added.question).toBe(2)
		expect(summary.duplicates).toEqual([{ line: 3, type: 'question', id: 'q-again', sameAs: 'q-t1' }])
		expect(store.data.questions.map((q) => q.id)).toEqual(['q-t1', 'q-t2'])
	})

	it('with the counts kept, each track keeps how often it was shown, so rotation carries over', async () => {
		const store = memoryStore()
		const text = [soundtrack('q-t1', 't1', { shown: 4 }), soundtrack('q-t2', 't2', { shown: 1 })].map((q) => json('question', q)).join('\n')
		await importLines(text, store, { keepCounts: true })
		expect(store.data.questions.map((q) => [q.id, q.shown])).toEqual([
			['q-t1', 4],
			['q-t2', 1],
		])
	})
})
