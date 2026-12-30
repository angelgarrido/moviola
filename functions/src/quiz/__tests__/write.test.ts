import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LlmLimitError } from '../llm/limits'
import type { LlmRequest } from '../llm/provider'
import { AnswerType, EntityKind, QuestionKind, QuestionPurpose, Topic } from '../model'
import { type FactItem, RunStatus } from '../store'
import { QuizTask, TASKS } from '../tasks'
import { describeBody, type WriteDeps, writeEntity, writeWithEmoji } from '../write'
import { clock, counter, memoryStore, scriptedProvider } from './fakes'

const choice = {
	fact: 0,
	kind: 'choice',
	text: '¿Cómo llamaba el equipo al tiburón mecánico?',
	answer: 'Bruce',
	options: ['Jaws', 'Moby', 'Steve'],
	number: 0,
	truth: false,
	truths: [],
	lie: '',
	difficulty: 'medium',
}
const number = { ...choice, kind: 'number', text: '¿En qué año se estrenó «Tiburón»?', answer: '', options: [], number: 1975, difficulty: 'easy' }

const fact = (id: string, statement: string, extra: Partial<FactItem> = {}): FactItem => ({
	id,
	entity: 'film:578',
	about: 'film:578',
	statement,
	topic: Topic.Production,
	interest: 4,
	refersTo: '1975',
	timeSensitive: false,
	citesSite: '',
	sources: [{ url: 'https://www.hola.com/x', site: 'hola.com' }],
	model: 'm',
	prompt: 'extract.v1.md',
	createdAt: '',
	...extra,
})

/** Plans every listed fact; `worth` decides from the fact's text */
function planAll(request: LlmRequest, worth: (line: string) => number, purpose = QuestionPurpose.AboutFilm) {
	const lines = request.user.split('\n').filter((line) => /^\d+\. /.test(line))
	return {
		plans: lines.map((line, i) => ({ fact: i, worth: worth(line), purpose, kinds: worth(line) >= 3 ? [QuestionKind.Choice, QuestionKind.Number] : [], answerType: AnswerType.Other, reason: '' })),
	}
}

async function setup(verdicts: unknown[], options: { worth?: (line: string) => number; purpose?: QuestionPurpose; questions?: unknown[] } = {}) {
	const store = memoryStore()
	await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, related: ['person:488'] })
	await store.putFact(fact('f1', 'El tiburón mecánico se llamaba Bruce.'))
	const provider = scriptedProvider({
		byPrompt: (request: LlmRequest) =>
			request.user.startsWith('Plan:')
				? planAll(request, options.worth ?? (() => 4), options.purpose)
				: request.user.startsWith('Entity:')
					? { questions: options.questions ?? [choice, number] }
					: { verdicts },
	})
	const templates: Record<string, string> = {
		plan: 'x\n<!-- user -->\nPlan: {{entity}}\n{{facts}}',
		write: 'x\n<!-- user -->\nEntity: {{entity}}\n{{facts}} {{lang}}',
		check: 'x\n<!-- user -->\nReview: {{entity}}\n{{questions}}',
	}
	const deps: WriteDeps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: (file) => templates[file.split('.')[0]], aiEnabled: async () => true },
		now: clock(),
		newId: counter('q'),
	}
	return { store, provider, deps }
}

const requestsFor = (provider: { requests: LlmRequest[] }, prefix: string) => provider.requests.filter((r) => r.user.startsWith(prefix))

describe('writing and checking questions for a film', () => {
	it('stores the questions the check passes, linked to the film, its fact, its sources, its purpose and the prompt that wrote them', async () => {
		const { store, provider, deps } = await setup([
			{ question: 0, verdict: 'pass', reason: '' },
			{ question: 1, verdict: 'reject', reason: 'demasiado fácil' },
		])
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ outcome: 'done', written: 2, passed: 1, rejected: 1, dropped: 0, reasons: ['demasiado fácil'] })
		expect(store.data.questions).toEqual([
			expect.objectContaining({
				id: 'q1',
				about: 'film:578',
				category: 'cinema',
				type: 'trivia',
				related: ['person:488'],
				lang: 'es',
				topic: Topic.Production,
				difficulty: 'medium',
				status: 'active',
				createdBy: 'pipeline',
				body: { kind: QuestionKind.Choice, text: choice.text, answer: 'Bruce', options: ['Jaws', 'Moby', 'Steve'] },
				sources: [{ url: 'https://www.hola.com/x', site: 'hola.com' }],
				refersTo: '1975',
				model: 'claude-opus-5-5',
				prompt: 'write.v7.md',
				facts: ['f1'],
				purpose: QuestionPurpose.AboutFilm,
				shown: 0,
				likes: 0,
				dislikes: 0,
				wrong: 0,
			}),
		])
		// The check sees the film, so it can judge the facts and the batch as a whole, and each question with its answer and the fact it came from
		const check = provider.requests.at(-1)!.user
		expect(check).toContain('Review: Tiburón (Jaws, 1975)')
		expect(check).toContain('0. ¿Cómo llamaba el equipo al tiburón mecánico?')
		expect(check).toContain('Respuesta: Bruce')
		expect(check).toContain('Hecho: El tiburón mecánico se llamaba Bruce.')
	})

	it('when the check fails to answer, nothing is stored', async () => {
		const { store, deps } = await setup([])
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ passed: 0, rejected: 2 })
		expect(store.data.questions).toHaveLength(0)
	})

	it('with no unused fact, it writes nothing and calls no model', async () => {
		const { store, provider, deps } = await setup([])
		await store.putFact({ ...(await store.facts('film:578'))[0], used: true })
		store.data.facts.splice(0, 1)
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toEqual({ outcome: 'nothing' })
		expect(provider.requests).toHaveLength(0)
	})
})

/** A corrected question as the check returns it: the write step's shape, without the fact */
const fixOf = (q: Record<string, unknown>, change: Record<string, unknown>) => {
	const { fact: _fact, ...rest } = q
	return { ...rest, emojis: '', ...change }
}

describe('the check fixes the form of a question, never its content', () => {
	it('stores a fixed question with its corrected text and a marker, and counts it as fixed', async () => {
		const better = fixOf(choice, { text: '¿Qué nombre le puso el equipo al tiburón mecánico?', options: ['Moby', 'Steve', 'Frank'] })
		const { store, deps } = await setup([
			{ question: 0, verdict: 'fix', reason: '6: «Jaws» es el título, no un nombre creíble', fixed: better },
			{ question: 1, verdict: 'pass', reason: '', fixed: null },
		])
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 2, passed: 1, fixed: 1, rejected: 0, fixFailed: 0 })
		expect(store.data.questions).toHaveLength(2)
		expect(store.data.questions[0]).toMatchObject({
			body: { kind: QuestionKind.Choice, text: '¿Qué nombre le puso el equipo al tiburón mecánico?', answer: 'Bruce', options: ['Moby', 'Steve', 'Frank'] },
			facts: ['f1'],
			about: 'film:578',
			fixedByCheck: { reason: '6: «Jaws» es el título, no un nombre creíble', prompt: TASKS[QuizTask.Check].prompt },
		})
		expect(store.data.questions[1]).not.toHaveProperty('fixedByCheck')
	})

	it('accepts a better kind for the same fact when the answer stays the same', async () => {
		const asChoice = fixOf(number, { kind: 'choice', answer: '1975', options: ['1973', '1977', '1979'] })
		const { store, deps } = await setup([
			{ question: 0, verdict: 'pass', reason: '', fixed: null },
			{ question: 1, verdict: 'fix', reason: '6: mejor con opciones', fixed: asChoice },
		])
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ passed: 1, fixed: 1, fixFailed: 0 })
		expect(store.data.questions[1].body).toEqual({ kind: QuestionKind.Choice, text: number.text, answer: '1975', options: ['1973', '1977', '1979'] })
	})

	it.each([
		['changes the right answer', choice, fixOf(choice, { answer: 'Steve', options: ['Jaws', 'Moby', 'Frank'] })],
		['changes the number', number, fixOf(number, { number: 1976 })],
		[
			'changes the lie of two truths and a lie',
			{ ...choice, kind: 'truths', text: 'Sobre el rodaje', truths: ['a', 'b'], lie: 'c', options: [] },
			fixOf({ ...choice, kind: 'truths', text: 'Sobre el rodaje', truths: ['a', 'c'], lie: 'b', options: [] }, {}),
		],
		['breaks a code rule (an option repeats the answer)', choice, fixOf(choice, { options: ['Bruce', 'Moby', 'Steve'] })],
		['is malformed', choice, { kind: 'choice' }],
		['is missing', choice, null],
	])('drops a fix that %s, and counts it', async (_, question, fixed) => {
		const { store, deps } = await setup([{ question: 0, verdict: 'fix', reason: '5: suena raro', fixed }], { questions: [question] })
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, passed: 0, fixed: 0, rejected: 0, fixFailed: 1 })
		expect(store.data.questions).toEqual([])
	})

	it('drops a fix that names the film when the film is the answer', async () => {
		const guess = { ...choice, text: '¿En qué película había un escualo mecánico llamado Bruce?', answer: 'Tiburón', options: ['Orca', 'Pirañas', 'Alien'] }
		const leak = fixOf(guess, { text: '¿Es Tiburón la película del escualo mecánico Bruce?' })
		const { store, deps } = await setup([{ question: 0, verdict: 'fix', reason: '5: suena raro', fixed: leak }], { purpose: QuestionPurpose.GuessFilm, questions: [guess] })
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, fixed: 0, fixFailed: 1 })
		expect(store.data.questions).toEqual([])
	})

	it('a rejected question is still lost, even with a correction attached, and its reason is logged', async () => {
		const { store, deps } = await setup([{ question: 0, verdict: 'reject', reason: '2: hay dos respuestas', fixed: fixOf(choice, {}) }], { questions: [choice] })
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({
			passed: 0,
			fixed: 0,
			rejected: 1,
			fixFailed: 0,
			reasons: ['2: hay dos respuestas'],
			rejectedByKind: { choice: 1 },
		})
		expect(store.data.questions).toEqual([])
	})
})

describe('planning each fact before writing', () => {
	it("plans the unused facts on the plan task's model, keeps each plan on its fact, and writes only the ones worth a question", async () => {
		const { store, provider, deps } = await setup(
			[
				{ question: 0, verdict: 'pass', reason: '' },
				{ question: 1, verdict: 'pass', reason: '' },
			],
			{ worth: (line) => (line.includes('aburrido') ? 1 : 4) },
		)
		await store.putFact(fact('f2', 'Un dato aburrido.'))
		const summary = await writeEntity({ entity: 'film:578', facts: ['f1', 'f2'] }, deps)
		const [plan] = requestsFor(provider, 'Plan:')
		expect(plan.model).toBe('claude-haiku-5-5')
		const stored = store.data.facts
		expect(stored.find((f) => f.id === 'f1')?.plan).toMatchObject({
			worth: 4,
			purpose: QuestionPurpose.AboutFilm,
			kinds: [QuestionKind.Choice, QuestionKind.Number],
			model: 'claude-haiku-5-5',
			prompt: 'plan.v2.md',
		})
		expect(stored.find((f) => f.id === 'f2')?.plan).toMatchObject({ worth: 1 })
		// The write step only sees the worthwhile one, with its plan
		const [write] = requestsFor(provider, 'Entity:')
		expect(write.user).toContain('Bruce')
		expect(write.user).not.toContain('aburrido')
		expect(write.user).toContain('purpose: about-film; kinds: choice, number')
		expect(summary).toMatchObject({
			planned: 2,
			skipped: 1,
			usage: {
				models: { 'claude-haiku-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-opus-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-sonnet-5-5': { inputTokens: 100, outputTokens: 50 } },
			},
		})
		// What was written from is used; what wasn't worth it stays planned, and neither is planned again
		expect(stored.find((f) => f.id === 'f1')?.used).toBe(true)
		expect(stored.find((f) => f.id === 'f2')?.used).toBeFalsy()
	})

	it('a fact already planned is not planned again, and a used fact is never written again', async () => {
		const { store, provider, deps } = await setup([
			{ question: 0, verdict: 'pass', reason: '' },
			{ question: 1, verdict: 'pass', reason: '' },
		])
		await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)
		const before = provider.requests.length
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toEqual({ outcome: 'nothing' })
		expect(provider.requests.length).toBe(before)
	})

	it('writes from at most twenty facts, the most worthwhile first', async () => {
		const { store, provider, deps } = await setup([], { worth: (line) => (/Dato (\d+)\./.exec(line) && Number(/Dato (\d+)\./.exec(line)![1]) < 5 ? 3 : 5) })
		for (let i = 0; i < 30; i++) await store.putFact(fact(`x${i}`, `Dato ${i}.`))
		await writeEntity({ entity: 'film:578', facts: [] }, deps)
		const listed = requestsFor(provider, 'Entity:')[0]
			.user.split('\n')
			.filter((line) => /^\d+\. /.test(line))
		expect(listed).toHaveLength(20)
		expect(listed.some((line) => /Dato [0-4]\./.test(line))).toBe(false) // the five worth 3 wait for a later run
	})

	it('drops a question meant to have the film as its answer when its text names the film', async () => {
		const giveaway = { ...choice, text: '¿Cómo se llamaba el tiburón de «Tiburón»?' }
		const fine = { ...choice, text: '¿En qué película el equipo llamaba Bruce a su escualo mecánico?', answer: 'Tiburón', options: ['Orca', 'Piraña', 'Alien'] }
		const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { purpose: QuestionPurpose.GuessFilm, questions: [giveaway, fine] })
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, passed: 1, dropped: 1 })
		expect(store.data.questions.map((q) => q.body.kind === QuestionKind.Choice && q.body.text)).toEqual([fine.text])
		expect(store.data.questions[0].purpose).toBe(QuestionPurpose.GuessFilm)
	})

	describe('code drops what the 2026-12-30 review found', () => {
		const guess = { ...choice, text: '¿En qué película había un escualo mecánico llamado Bruce?', answer: 'Tiburón', options: ['Orca', 'Pirañas', 'Alien'] }
		it.each([
			['a year in the text', { ...guess, text: '¿En qué película de 1975 había un escualo mecánico llamado Bruce?' }],
			['a year in an option', { ...guess, options: ['Orca (1977)', 'Pirañas', 'Alien'] }],
			['a year in a true or false statement', { ...guess, kind: 'true-false', text: 'Esta película de 1975 tenía un escualo mecánico.', answer: '', options: [], truth: true }],
		])('a question with the film as its answer and %s, which narrows the film down', async (_, leak) => {
			const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { purpose: QuestionPurpose.GuessFilm, questions: [leak, guess] })
			expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, passed: 1, dropped: 1 })
			expect(store.data.questions.map((q) => q.body.kind === QuestionKind.Choice && q.body.text)).toEqual([guess.text])
		})

		it.each([
			['its Spanish title', 'Tiburón'],
			['its original title, in another case and with spaces', ' JAWS '],
		])('a question about the film whose answer is %s: the film is the answer, so it is no question about it', async (_, answer) => {
			const own = { ...choice, text: '¿En qué película trabajó el equipo con un tiburón mecánico?', answer, options: ['Orca', 'Pirañas', 'Alien'] }
			const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { questions: [own, choice] })
			expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, passed: 1, dropped: 1 })
			expect(store.data.questions.map((q) => q.body.kind === QuestionKind.Choice && q.body.answer)).toEqual(['Bruce'])
		})

		it('a year anywhere in a question about the film is fine', async () => {
			const dated = { ...choice, text: 'En 1975, ¿cómo llamaba el equipo al tiburón mecánico?' }
			const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { questions: [dated] })
			expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, passed: 1, dropped: 0 })
			expect(store.data.questions).toHaveLength(1)
		})

		it('a fix that adds a year to a question with the film as its answer is dropped', async () => {
			const fix = fixOf(guess, { text: '¿En qué película de 1975 había un escualo mecánico llamado Bruce?' })
			const { store, deps } = await setup([{ question: 0, verdict: 'fix', reason: '5', fixed: fix }], { purpose: QuestionPurpose.GuessFilm, questions: [guess] })
			expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 1, fixed: 0, fixFailed: 1 })
			expect(store.data.questions).toEqual([])
		})
	})

	it("keeps a question of a playable kind its fact's plan only suggested other kinds for, and counts it as off-plan", async () => {
		// Plan kinds are a preference: the writer may pick another kind that fits the fact better
		const truths = { ...choice, kind: 'truths', text: 'Sobre el rodaje', truths: ['a', 'b'], lie: 'c', options: [] }
		const { store, deps } = await setup(
			[
				{ question: 0, verdict: 'pass', reason: '' },
				{ question: 1, verdict: 'pass', reason: '' },
				{ question: 2, verdict: 'reject', reason: 'la mentira es obvia' },
			],
			{ questions: [choice, number, truths] },
		)
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({
			written: 3,
			passed: 2,
			rejected: 1,
			dropped: 0,
			rejectedByKind: { truths: 1 },
			offPlan: { written: 1, rejected: 1 },
		})
		expect(store.data.questions.map((q) => q.body.kind)).toEqual([QuestionKind.Choice, QuestionKind.Number])
	})

	it('counts the check rejections by kind', async () => {
		const tf = { ...choice, kind: 'true-false', text: 'El tiburón se llamaba Bruce.', truth: true, options: [] }
		const { deps } = await setup(
			[
				{ question: 0, verdict: 'reject', reason: 'opciones absurdas' },
				{ question: 1, verdict: 'pass', reason: '' },
				{ question: 2, verdict: 'reject', reason: 'demasiado fácil' },
				{ question: 3, verdict: 'reject', reason: 'demasiado fácil' },
			],
			{ questions: [choice, number, tf, { ...tf, text: 'El tiburón no se llamaba Bruce.', truth: false }] },
		)
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({
			passed: 1,
			rejected: 3,
			rejectedByKind: { choice: 1, 'true-false': 2 },
			offPlan: { written: 2, rejected: 2 },
		})
	})

	it('drops a figure written as a number, even though the plan kinds are only a preference', async () => {
		const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { questions: [{ ...number, text: '¿Cuántos millones costó?', number: 9 }] })
		const plan = store.data.facts[0]
		plan.plan = { worth: 4, purpose: QuestionPurpose.AboutFilm, kinds: [QuestionKind.Choice], answerType: AnswerType.Number, reason: '', model: 'm', prompt: 'plan.v2.md' }
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ written: 0, dropped: 1 })
		expect(store.data.questions).toEqual([])
	})

	it.each([
		['a year', AnswerType.Year, [QuestionKind.Choice], 1],
		['a plan that asked for a number', AnswerType.Other, [QuestionKind.Number], 1],
		['anything else', AnswerType.Other, [QuestionKind.Choice], 0],
	])('keeps a number question only for %s', async (_, answerType, kinds, kept) => {
		const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { questions: [number] })
		store.data.facts[0].plan = { worth: 4, purpose: QuestionPurpose.AboutFilm, kinds, answerType, reason: '', model: 'm', prompt: 'plan.v2.md' }
		await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)
		expect(store.data.questions).toHaveLength(kept)
	})
})

describe('writing questions about a person', () => {
	const about = (text: string) => ({ ...choice, text, answer: 'Bruce', options: ['Jaws', 'Moby', 'Steve'] })
	async function personSetup(questions: unknown[], planned = QuestionPurpose.GuessFilm) {
		const { store, provider, deps } = await setup(
			questions.map((_, i) => ({ question: i, verdict: 'pass', reason: '' })),
			{ questions, purpose: planned },
		)
		store.data.facts.splice(0)
		await store.putEntity({ id: 'person:488', kind: EntityKind.Person, name: 'Steven Spielberg', year: 1946, related: ['film:578'] })
		await store.putFact(fact('p1', 'Spielberg llamaba Bruce al tiburón por su abogado.', { entity: 'person:488', about: 'person:488' }))
		return { store, provider, deps }
	}

	it('stores them with the about-person purpose, whatever the plan said, linked to the person and their films', async () => {
		const { store, provider, deps } = await personSetup([about('¿Cómo llamaba Steven Spielberg al tiburón mecánico?')])
		expect(await writeEntity({ entity: 'person:488', facts: ['p1'] }, deps)).toMatchObject({ outcome: 'done', passed: 1 })
		expect(store.data.questions).toEqual([expect.objectContaining({ about: 'person:488', related: ['film:578'], category: 'cinema', type: 'trivia', purpose: QuestionPurpose.AboutPerson })])
		expect(store.data.facts[0].plan?.purpose).toBe(QuestionPurpose.AboutPerson)
		// The writer is told the purpose that will be stored
		expect(requestsFor(provider, 'Entity:')[0].user).toContain('purpose: about-person')
	})

	it.each([
		['by the full name', '¿Cómo llamaba Steven Spielberg al tiburón?', 1],
		['by the surname', '¿Cómo llamaba Spielberg al tiburón?', 1],
		['not at all', '¿Cómo llamaba el director al tiburón?', 0],
	])('a question that names the person %s is kept only if it does', async (_, text, kept) => {
		const { store, deps } = await personSetup([about(text)])
		await writeEntity({ entity: 'person:488', facts: ['p1'] }, deps)
		expect(store.data.questions).toHaveLength(kept)
	})

	it('a film never gets the about-person purpose, even if the plan says so', async () => {
		const { store, deps } = await setup([{ question: 0, verdict: 'pass', reason: '' }], { purpose: QuestionPurpose.AboutPerson, questions: [choice] })
		await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)
		expect(store.data.questions[0].purpose).toBe(QuestionPurpose.AboutFilm)
	})
})

describe('how a question reads for the check', () => {
	it.each([
		['an open question without options', { kind: QuestionKind.Open, text: '¿Dónde?', answer: 'Malta', options: [] }, '¿Dónde?\nRespuesta: Malta'],
		['a choice', { kind: QuestionKind.Choice, text: '¿Quién?', answer: 'A', options: ['B', 'C', 'D'] }, '¿Quién?\nRespuesta: A\nOpciones incorrectas: B | C | D'],
		['a number', { kind: QuestionKind.Number, text: '¿Cuántos?', answer: 11 }, '¿Cuántos?\nRespuesta: 11'],
		['a true statement', { kind: QuestionKind.TrueFalse, text: 'Es así.', answer: true }, 'Es así.\nRespuesta: verdadero'],
		['a false statement', { kind: QuestionKind.TrueFalse, text: 'No es así.', answer: false }, 'No es así.\nRespuesta: falso'],
		['two truths and a lie', { kind: QuestionKind.Truths, text: 'Sobre X', truths: ['a', 'b'], lie: 'c' }, 'Sobre X\nVerdades: a | b\nMentira: c'],
		['a quote', { kind: QuestionKind.Quote, quote: 'Hola', answer: 'F', options: [] }, '«Hola»\nRespuesta: F'],
		['a music clip', { kind: QuestionKind.Audio, track: { provider: 'itunes', id: '1', title: 'Tema', artist: 'J. Williams' }, answer: 'F', options: [] }, 'Tema (J. Williams)\nRespuesta: F'],
	])('%s', (_, body, text) => {
		expect(describeBody(body as never)).toBe(text)
	})
})

describe('the write and check prompts', () => {
	const read = (file: string) => readFileSync(join(__dirname, '..', '..', '..', 'prompts', file), 'utf8')

	it('the writer treats the plan kinds as a suggestion', () => {
		expect(TASKS[QuizTask.Write].prompt).toBe('write.v7.md')
		expect(read('write.v7.md')).toMatch(/not an order/)
		expect(read('write.v7.md')).not.toMatch(/and no others/)
	})

	it('the writer follows the rules the 2026-12-30 review asked for', () => {
		const prompt = read('write.v7.md')
		expect(prompt).toMatch(/never put a year/i) // in a question whose answer is the film
		expect(prompt).toMatch(/only about this entity/)
		expect(prompt).toMatch(/as spoken in Spain/)
		expect(prompt).toContain('«camarógrafo»')
		expect(prompt).toContain('«Verdadero o falso:»')
		expect(prompt).toMatch(/At most two questions on the same sub-topic/)
		expect(prompt).toMatch(/never `easy`/)
		expect(prompt).toMatch(/same form and length as the answer/)
	})

	it('the check judges whether the kind fits and whether the wrong options are plausible', () => {
		expect(TASKS[QuizTask.Check].prompt).toBe('check.v6.md')
		const prompt = read('check.v6.md')
		expect(prompt).toMatch(/Its kind fits the fact/)
		expect(prompt).toMatch(/same magnitude/)
		expect(prompt).toMatch(/lie sounds just as likely/)
		expect(prompt).toMatch(/quote never names the film/i)
	})

	it('the check rejects content problems and fixes only the form, keeping the answer', () => {
		const prompt = read('check.v6.md')
		for (const verdict of ['`pass`', '`fix`', '`reject`']) expect(prompt).toContain(verdict)
		expect(prompt).toMatch(/more than one right answer/)
		expect(prompt).toMatch(/Keep the same fact and the same answer/)
	})

	it('the check uses its own knowledge of well-known facts and judges the batch as a whole', () => {
		const prompt = read('check.v6.md')
		expect(prompt).toMatch(/your own knowledge/)
		expect(prompt).toMatch(/confident/)
		expect(prompt).toMatch(/same as another question in the batch/)
		expect(prompt).toMatch(/more than two questions on the same sub-topic/)
		expect(prompt).toMatch(/contradicts another question/)
		expect(prompt).toContain('{{entity}}')
	})
})

describe('what a write run spent, the emoji step included', () => {
	async function setupWithEmoji() {
		const { store, provider, deps } = await setup([{ question: 0, verdict: 'pass', reason: '', quality: 4 }], { questions: [choice] })
		await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, tmdbId: 578, related: ['person:488'] })
		const templates: Record<string, string> = {
			plan: 'x\n<!-- user -->\nPlan: {{entity}}\n{{facts}}',
			write: 'x\n<!-- user -->\nEntity: {{entity}}\n{{facts}} {{lang}}',
			check: 'x\n<!-- user -->\nReview: {{entity}}\n{{questions}}',
			'emoji-check': 'x\n<!-- user -->\n{{questions}}',
			emoji: 'x\n<!-- user -->\nFilm: {{film}}\n{{facts}}',
		}
		const withEmoji = {
			...provider,
			complete: (request: LlmRequest) =>
				request.user.startsWith('Film:')
					? Promise.resolve({ json: { plot: { emojis: '🦈🏊🚤', difficulty: 'medium' } }, stopReason: 'end_turn', inputTokens: 100, outputTokens: 50 })
					: provider.complete(request),
		}
		return { store, deps: { ...deps, router: { ...deps.router, providers: { anthropic: withEmoji }, loadPrompt: (file: string) => templates[file.split('.')[0]] } } }
	}

	it('adds the emoji calls to the summary and the cost, and books the cost on the film and the day', async () => {
		const { store, deps } = await setupWithEmoji()
		const summary = await writeWithEmoji({ entity: 'film:578', facts: ['f1'] }, deps)
		// Plan on Haiku; write and emoji on Opus; both checks on Sonnet; 100 in and 50 out each
		const usage = {
			models: { 'claude-haiku-5-5': { inputTokens: 100, outputTokens: 50 }, 'claude-opus-5-5': { inputTokens: 200, outputTokens: 100 }, 'claude-sonnet-5-5': { inputTokens: 200, outputTokens: 100 } },
			searches: 0,
		}
		const cost = (200 * 4 + 100 * 20 + 200 * 2 + 100 * 10 + 100 * 0.1 + 50 * 0.5) / 1_000_000
		expect(summary).toMatchObject({ outcome: 'done', passed: 1, emoji: 'checked', emojiVariants: { plot: { outcome: 'done' } }, usage })
		expect(summary.outcome === 'done' && summary.costUsd).toBeCloseTo(cost)
		expect(store.data.runs.get('film:578')?.lastCostUsd).toBeCloseTo(cost)
		expect(store.data.runs.get('film:578')?.costUsd).toBeCloseTo(cost)
		// Two questions stored: the written one and the emoji plot
		const [day] = await store.days('2026-12-27', '2026-12-27')
		expect(day).toMatchObject({ day: '2026-12-27', used: 0, questions: 2 })
		expect(day.costUsd).toBeCloseTo(cost)
	})

	it('nothing to write books nothing', async () => {
		const { store, deps } = await setupWithEmoji()
		expect(await writeWithEmoji({ entity: 'film:999', facts: [] }, deps)).toMatchObject({ outcome: 'nothing' })
		expect(await store.days('2026-12-01', '2026-12-31')).toEqual([])
	})

	it('a spent budget stops the write before any call: nothing used, nothing booked, the film left waiting', async () => {
		const { store, deps } = await setupWithEmoji()
		await store.putRun({ entity: 'film:578', status: RunStatus.Done, misses: 1, pagesRead: 0, factsFound: 0 })
		const stopped = { ...deps, router: { ...deps.router, stopped: async () => 'budget' as const } }
		expect(await writeWithEmoji({ entity: 'film:578', facts: ['f1'] }, stopped)).toEqual({ outcome: 'budget' })
		expect((await store.facts('film:578')).every((f) => !f.used && !f.plan)).toBe(true)
		expect(store.data.runs.get('film:578')).toMatchObject({ status: RunStatus.Waiting, misses: 1 })
	})

	it('a credit limit from the provider pauses the bank and leaves the film waiting', async () => {
		const { store, deps } = await setupWithEmoji()
		const broke = {
			...deps,
			router: {
				...deps.router,
				providers: {
					anthropic: {
						complete: async () => {
							throw new LlmLimitError('credit', 'credit balance is too low')
						},
						search: async () => [],
					},
				},
			},
		}
		expect(await writeWithEmoji({ entity: 'film:578', facts: ['f1'] }, broke)).toEqual({ outcome: 'limit' })
		expect((await store.settings()).pausedUntil).toBe('2027-01-01T00:00:00.000Z')
		expect(store.data.runs.get('film:578')?.status).toBe(RunStatus.Waiting)
	})
})
