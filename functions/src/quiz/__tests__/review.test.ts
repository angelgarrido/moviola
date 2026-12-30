import { describe, expect, it } from 'vitest'
import { questionHash } from '../fingerprint'
import { CreatedBy, Difficulty, Domain, EntityKind, type Question, type QuestionBody, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, Topic } from '../model'
import { type ApplyRow, guardedUpdate, isEnglishQuote, looksEnglish, parseApplyLine, reviewChange, reviewDiff, reviewRows, unchangedSince } from '../review'
import type { EntityItem } from '../store'

const NOW = '2026-12-30T10:00:00.000Z'
const JAWS: EntityItem = { id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: [] }

const question = (extra: Partial<Question> = {}): Question => {
	const q: Question = {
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
		shown: 4,
		asked: 4,
		correct: 2,
		likes: 1,
		dislikes: 0,
		wrong: 0,
		...extra,
	}
	return { ...q, hash: questionHash(q) }
}

const englishQuote = (extra: Partial<Question> = {}) =>
	question({
		id: 'q2',
		type: QuestionType.Quote,
		topic: Topic.Quote,
		lang: 'en',
		purpose: QuestionPurpose.GuessFilm,
		body: { kind: QuestionKind.Quote, quote: "You're gonna need a bigger boat.", answer: 'Tiburón', options: [] },
		...extra,
	})

const applyRow = (before: Question, extra: Partial<ApplyRow> = {}): ApplyRow => ({
	pk: `entity#${before.about}`,
	sk: `q#${before.id}`,
	action: 'edit',
	reason: 'Hecho mal contado',
	hash: before.hash as string,
	updatedAt: before.updatedAt ?? null,
	...extra,
})

const changed = (result: ReturnType<typeof reviewChange>) => {
	if ('problem' in result) throw new Error(result.problem)
	return result
}

describe('looksEnglish', () => {
	it.each([
		["You're gonna need a bigger boat.", true],
		['Here’s looking at you, kid.', true],
		['I am your father.', true],
		['Vas a necesitar un barco más grande.', false],
		['¿Hablas conmigo?', false],
		['Que la Fuerza te acompañe.', false],
		['Rosebud', false],
	])('%s → %s', (text, english) => {
		expect(looksEnglish(text)).toBe(english)
	})
})

describe('isEnglishQuote', () => {
	it('finds a quote with no dubbed line, by its lang or by how it reads', () => {
		expect(isEnglishQuote(englishQuote())).toBe(true)
		expect(isEnglishQuote(englishQuote({ lang: 'es' }))).toBe(true)
	})
	it('leaves dubbed quotes and other kinds out', () => {
		const dubbed = englishQuote({
			lang: 'es',
			body: { kind: QuestionKind.Quote, quote: 'Vas a necesitar un barco más grande.', original: "You're gonna need a bigger boat.", answer: 'Tiburón', options: [] },
		})
		expect(isEnglishQuote(dubbed)).toBe(false)
		expect(isEnglishQuote(question({ lang: 'en' }))).toBe(false)
	})
})

describe('reviewRows', () => {
	const matrix = question({ id: 'q3', about: 'film:603', createdAt: '2026-12-20T00:00:00.000Z', type: QuestionType.EmojiPlot, quality: 3, prompt: 'emoji.v2', updatedAt: '2026-12-21T00:00:00.000Z' })
	const bank = { entities: [JAWS], questions: [matrix, englishQuote(), question()] }

	it('writes one row per question with its keys, its entity and its guard', () => {
		const rows = reviewRows(bank, {})
		expect(rows.map((row) => row.sk)).toEqual(['q#q1', 'q#q2', 'q#q3'])
		expect(rows[0]).toMatchObject({ pk: 'entity#film:578', sk: 'q#q1', title: 'Tiburón', originalTitle: 'Jaws', year: 1975, type: 'trivia', status: 'active', hash: question().hash, updatedAt: null })
		expect(rows[0].votes).toEqual({ shown: 4, likes: 1, dislikes: 0, wrong: 0 })
		expect(rows[2]).toMatchObject({ title: null, year: null, quality: 3, prompt: 'emoji.v2', updatedAt: '2026-12-21T00:00:00.000Z' })
	})

	it.each([
		[{ since: '2026-12-15' }, ['q#q3']],
		[{ type: QuestionType.Quote }, ['q#q2']],
		[{ film: '603' }, ['q#q3']],
		[{ film: 'film:578' }, ['q#q1', 'q#q2']],
		[{ englishQuotes: true }, ['q#q2']],
	])('filters by %o', (filter, sks) => {
		expect(reviewRows(bank, filter).map((row) => row.sk)).toEqual(sks)
	})

	describe('unreviewed', () => {
		const reviewed = question({ id: 'q4', createdAt: '2026-12-25T00:00:00.000Z', reviewedAt: '2026-12-26T00:00:00.000Z', reviewReason: 'ok' })
		const hidden = question({ id: 'q5', createdAt: '2026-12-25T00:00:00.000Z', status: QuestionStatus.Hidden })
		const fresh = question({ id: 'q6', createdAt: '2026-12-25T00:00:00.000Z' })
		const withReviews = { entities: [JAWS], questions: [...bank.questions, reviewed, hidden, fresh] }

		it.each([
			[{ unreviewed: true }, ['q#q1', 'q#q2', 'q#q6', 'q#q3']],
			[{ unreviewed: true, since: '2026-12-22' }, ['q#q6']],
			[{ unreviewed: true, type: QuestionType.Quote }, ['q#q2']],
			[{ unreviewed: true, film: '578', since: '2026-12-22' }, ['q#q6']],
			[{ since: '2026-12-22' }, ['q#q4', 'q#q5', 'q#q6']],
		])('keeps only active questions never reviewed, with %o', (filter, sks) => {
			expect(reviewRows(withReviews, filter).map((row) => row.sk)).toEqual(sks)
		})
	})
})

describe('parseApplyLine', () => {
	const good = { pk: 'entity#film:578', sk: 'q#q1', action: 'hide', reason: 'Dato dudoso', hash: 'abc', updatedAt: null }

	it('reads a valid hide and a valid edit', () => {
		expect(parseApplyLine(JSON.stringify(good))).toEqual({ row: good })
		const edit = { ...good, action: 'edit', difficulty: 'hard', updatedAt: '2026-12-01T00:00:00.000Z' }
		expect(parseApplyLine(JSON.stringify(edit))).toEqual({ row: edit })
	})

	it('reads an ok row, with or without a reason', () => {
		const ok = { pk: 'entity#film:578', sk: 'q#q1', action: 'ok', hash: 'abc', updatedAt: null }
		expect(parseApplyLine(JSON.stringify(ok))).toEqual({ row: ok })
		expect(parseApplyLine(JSON.stringify({ ...ok, reason: 'Bien' }))).toEqual({ row: { ...ok, reason: 'Bien' } })
	})

	it.each([
		[{ body: { kind: 'true-false', text: '¿Sí?', answer: true } }, 'ok: no body or difficulty'],
		[{ difficulty: 'hard' }, 'ok: no body or difficulty'],
		[{ hash: undefined }, 'hash: copy it from the export row'],
	])('refuses an ok row with %o', (extra, problem) => {
		const parsed = parseApplyLine(JSON.stringify({ pk: 'entity#film:578', sk: 'q#q1', action: 'ok', hash: 'abc', updatedAt: null, ...extra }))
		expect('problems' in parsed && parsed.problems).toContain(problem)
	})

	it.each([
		['not json', 'not JSON'],
		['[1]', 'not an object'],
		[JSON.stringify({ ...good, extra: 1 }), 'unknown fields: extra'],
		[JSON.stringify({ ...good, pk: 'film:578' }), 'pk: entity#<id>'],
		[JSON.stringify({ ...good, sk: 'fact#1' }), 'sk: q#<id>'],
		[JSON.stringify({ ...good, reason: ' ' }), 'reason: required, up to 300 characters'],
		[JSON.stringify({ ...good, hash: undefined }), 'hash: copy it from the export row'],
		[JSON.stringify({ ...good, updatedAt: undefined }), 'updatedAt: copy it from the export row (null when it has none)'],
		[JSON.stringify({ ...good, action: 'delete' }), 'action: edit, hide or ok'],
		[JSON.stringify({ ...good, difficulty: 'easy' }), 'hide: no body or difficulty'],
		[JSON.stringify({ ...good, action: 'edit' }), 'edit: a body, a difficulty or both'],
		[JSON.stringify({ ...good, action: 'edit', body: 'texto' }), 'body: an object'],
		[JSON.stringify({ ...good, action: 'edit', difficulty: 'brutal' }), 'difficulty: easy, medium or hard'],
	])('refuses %s', (text, problem) => {
		const parsed = parseApplyLine(text)
		expect('problems' in parsed && parsed.problems).toContain(problem)
	})
})

describe('unchangedSince', () => {
	it('holds only while the fingerprint and updatedAt are those exported', () => {
		const q = question()
		expect(unchangedSince(q, { hash: q.hash as string, updatedAt: null })).toBe(true)
		expect(unchangedSince({ ...q, updatedAt: NOW }, { hash: q.hash as string, updatedAt: null })).toBe(false)
		expect(unchangedSince(q, { hash: 'other', updatedAt: null })).toBe(false)
	})
})

describe('reviewChange', () => {
	it('marks an ok question as reviewed and changes nothing else, not even updatedAt', () => {
		const before = question({ updatedAt: '2026-12-02T00:00:00.000Z' })
		const { after, fields } = changed(reviewChange(before, applyRow(before, { action: 'ok', reason: undefined }), JAWS, NOW))
		expect(fields).toEqual({ reviewedAt: NOW, reviewReason: 'ok' })
		expect(after).toEqual({ ...before, reviewedAt: NOW, reviewReason: 'ok' })
		expect(reviewDiff(before, after)).toEqual([])
	})

	it('marks a hidden question ok too, keeping it hidden', () => {
		const before = question({ status: QuestionStatus.Hidden })
		const { fields } = changed(reviewChange(before, applyRow(before, { action: 'ok' }), JAWS, NOW))
		expect(fields).toEqual({ reviewedAt: NOW, reviewReason: 'ok' })
	})

	it('hides like the admin page and keeps what it replaced', () => {
		const before = question()
		const { after, fields } = changed(reviewChange(before, applyRow(before, { action: 'hide', reason: ' Dato falso ' }), JAWS, NOW))
		expect(fields).toEqual({
			status: QuestionStatus.Hidden,
			updatedAt: NOW,
			reviewedAt: NOW,
			reviewReason: 'Dato falso',
			previous: { body: before.body, difficulty: Difficulty.Easy, status: QuestionStatus.Active },
		})
		expect(after.status).toBe(QuestionStatus.Hidden)
		expect(after.body).toEqual(before.body)
		expect(after.hash).toBe(before.hash)
	})

	it('edits the body, moves the fingerprint and marks it as reviewed, leaving the votes alone', () => {
		const before = question()
		const body: QuestionBody = { kind: QuestionKind.Choice, text: '¿Qué apodo le pusieron al tiburón mecánico en el rodaje?', answer: 'Bruce', options: ['Jaws', 'Moby', 'Rex'] }
		const { after, fields } = changed(reviewChange(before, applyRow(before, { body, difficulty: Difficulty.Medium }), JAWS, NOW))
		expect(fields).toMatchObject({ body, difficulty: Difficulty.Medium, lang: 'es', editedAt: NOW, editedBy: 'review', updatedAt: NOW, reviewedAt: NOW })
		expect(fields.previous).toEqual({ body: before.body, difficulty: Difficulty.Easy, status: QuestionStatus.Active })
		expect(fields.hash).toBe(questionHash({ about: before.about, body }))
		expect(fields.hash).not.toBe(before.hash)
		expect(Object.keys(fields)).not.toContain('shown')
		expect(after.shown).toBe(4)
	})

	it('changes only the difficulty without calling it a content edit', () => {
		const before = question()
		const { fields } = changed(reviewChange(before, applyRow(before, { difficulty: Difficulty.Hard }), JAWS, NOW))
		expect(fields.difficulty).toBe(Difficulty.Hard)
		expect(fields.editedAt).toBeUndefined()
		expect(fields.hash).toBe(before.hash)
	})

	it('dubs an English quote: the Spanish line shown, the English kept as original, lang es', () => {
		const before = englishQuote()
		const body: QuestionBody = { kind: QuestionKind.Quote, quote: 'Vas a necesitar un barco más grande.', original: "You're gonna need a bigger boat.", answer: 'Tiburón', options: [] }
		const { fields } = changed(reviewChange(before, applyRow(before, { body }), JAWS, NOW))
		expect(fields).toMatchObject({ body, lang: 'es', editedBy: 'review' })
	})

	const quoteBody = (quote: string): QuestionBody => ({ kind: QuestionKind.Quote, quote, original: 'x', answer: 'Tiburón', options: [] })
	it.each<[string, Question, Partial<ApplyRow>, string]>([
		['a hidden question again', question({ status: QuestionStatus.Hidden }), { action: 'hide' }, 'already retired (hidden)'],
		['another kind', question(), { body: { kind: QuestionKind.TrueFalse, text: '¿Bruce?', answer: true } }, 'body: the kind stays choice'],
		['a body that breaks a rule', question(), { body: { kind: QuestionKind.Choice, text: '¿Bruce?', answer: 'Bruce', options: ['Bruce', 'Moby', 'Rex'] } }, 'options: one repeats the answer'],
		['a quote that names its film', englishQuote(), { body: quoteBody('Esto no es Tiburón, es otra cosa.') }, 'body: names the film it asks for'],
		[
			'a soundtrack body',
			question({
				type: QuestionType.Soundtrack,
				body: { kind: QuestionKind.Audio, track: { provider: 'itunes' as never, id: '1', title: 'Main Title', artist: 'John Williams' }, answer: 'Tiburón', options: [] },
			}),
			{ body: { kind: QuestionKind.Audio, track: { provider: 'itunes' as never, id: '2', title: 'Other', artist: 'John Williams' }, answer: 'Tiburón', options: [] } },
			'body: a soundtrack question only changes its difficulty',
		],
		['the same body and difficulty', question(), { difficulty: Difficulty.Easy }, 'nothing changes'],
	])('refuses %s', (_, before, extra, problem) => {
		const result = reviewChange(before, applyRow(before, extra), JAWS, NOW)
		expect('problem' in result && result.problem).toBe(problem)
	})
})

describe('reviewDiff', () => {
	it('names every field that moves, and only those', () => {
		const before = englishQuote()
		const body: QuestionBody = { kind: QuestionKind.Quote, quote: 'Vas a necesitar un barco más grande.', original: "You're gonna need a bigger boat.", answer: 'Tiburón', options: [] }
		const { after } = changed(reviewChange(before, applyRow(before, { body, difficulty: Difficulty.Medium }), JAWS, NOW))
		expect(reviewDiff(before, after)).toEqual([
			'body.quote: "You\'re gonna need a bigger boat." → "Vas a necesitar un barco más grande."',
			'difficulty: "easy" → "medium"',
			'lang: "en" → "es"',
			'body.original: (none) → "You\'re gonna need a bigger boat."',
		])
	})
})

describe('guardedUpdate', () => {
	it('sets only the given fields, guarded by the exported hash and updatedAt', () => {
		const update = guardedUpdate({ status: QuestionStatus.Hidden, updatedAt: NOW }, { hash: 'abc', updatedAt: '2026-12-01T00:00:00.000Z' })
		expect(update).toEqual({
			UpdateExpression: 'SET #f0 = :f0, #f1 = :f1',
			ConditionExpression: 'attribute_exists(#pk) AND (attribute_not_exists(#hash) OR #hash = :expectedHash) AND #updatedAt = :expectedUpdatedAt',
			ExpressionAttributeNames: { '#pk': 'pk', '#hash': 'hash', '#updatedAt': 'updatedAt', '#f0': 'status', '#f1': 'updatedAt' },
			ExpressionAttributeValues: { ':expectedHash': 'abc', ':expectedUpdatedAt': '2026-12-01T00:00:00.000Z', ':f0': 'hidden', ':f1': NOW },
		})
	})

	it('requires no updatedAt when the export had none', () => {
		const update = guardedUpdate({ difficulty: Difficulty.Hard }, { hash: 'abc', updatedAt: null })
		expect(update.ConditionExpression).toMatch(/AND attribute_not_exists\(#updatedAt\)$/)
		expect(update.ExpressionAttributeValues).not.toHaveProperty(':expectedUpdatedAt')
	})
})
