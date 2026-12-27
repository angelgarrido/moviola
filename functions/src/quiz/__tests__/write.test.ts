import { describe, expect, it } from 'vitest'
import type { LlmRequest } from '../llm/provider'
import { EntityKind, QuestionKind, Topic } from '../model'
import { describeBody, writeEntity, type WriteDeps } from '../write'
import { clock, counter, memoryStore, scriptedProvider } from './fakes'

const choice = { fact: 0, kind: 'choice', text: '¿Cómo llamaba el equipo al tiburón mecánico?', answer: 'Bruce', options: ['Jaws', 'Moby', 'Steve'], number: 0, truth: false, truths: [], lie: '', difficulty: 'medium' }
const number = { ...choice, kind: 'number', text: '¿En qué año se estrenó «Tiburón»?', answer: '', options: [], number: 1975, difficulty: 'easy' }

async function setup(verdicts: unknown[]) {
	const store = memoryStore()
	await store.putEntity({ id: 'film:578', kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975, related: ['person:488'] })
	await store.putFact({ id: 'f1', entity: 'film:578', about: 'film:578', statement: 'El tiburón mecánico se llamaba Bruce.', topic: Topic.Production, interest: 4, refersTo: '1975', timeSensitive: false, citesSite: '', sources: [{ url: 'https://www.hola.com/x', site: 'hola.com' }], model: 'm', prompt: 'extract.v1.md', createdAt: '' })
	const provider = scriptedProvider({ byPrompt: (request: LlmRequest) => (request.user.startsWith('Entity:') ? { questions: [choice, number] } : { verdicts }) })
	const deps: WriteDeps = {
		store,
		router: { providers: { anthropic: provider }, loadPrompt: (file) => (file.startsWith('write') ? 'x\n<!-- user -->\nEntity: {{entity}}\n{{facts}} {{lang}}' : 'x\n<!-- user -->\n{{questions}}'), aiEnabled: async () => true },
		now: clock(),
		newId: counter('q'),
	}
	return { store, provider, deps }
}

describe('writing and checking questions for a film', () => {
	it('stores the questions the check passes, linked to the film, its fact\'s sources and the prompt that wrote them', async () => {
		const { store, provider, deps } = await setup([{ question: 0, ok: true, reason: '' }, { question: 1, ok: false, reason: 'demasiado fácil' }])
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ outcome: 'done', written: 2, passed: 1, rejected: 1, dropped: 0, reasons: ['demasiado fácil'] })
		expect(store.data.questions).toEqual([expect.objectContaining({
			id: 'q1', about: 'film:578', related: ['person:488'], lang: 'es', topic: Topic.Production, difficulty: 'medium', status: 'active', createdBy: 'pipeline',
			body: { kind: QuestionKind.Choice, text: choice.text, answer: 'Bruce', options: ['Jaws', 'Moby', 'Steve'] },
			sources: [{ url: 'https://www.hola.com/x', site: 'hola.com' }], refersTo: '1975', model: 'claude-opus-5-5', prompt: 'write.v2.md', facts: ['f1'],
			shown: 0, likes: 0, dislikes: 0, wrong: 0,
		})])
		// The check sees each question with its answer and the fact it came from
		const check = provider.requests[1].user
		expect(check).toContain('0. ¿Cómo llamaba el equipo al tiburón mecánico?')
		expect(check).toContain('Respuesta: Bruce')
		expect(check).toContain('Hecho: El tiburón mecánico se llamaba Bruce.')
	})

	it('a fact list it cannot find writes nothing', async () => {
		const { store, provider, deps } = await setup([])
		expect(await writeEntity({ entity: 'film:578', facts: ['f9'] }, deps)).toEqual({ outcome: 'nothing' })
		expect(provider.requests).toHaveLength(0)
		expect(store.data.questions).toHaveLength(0)
	})

	it('when the check fails to answer, nothing is stored', async () => {
		const { store, deps } = await setup([])
		expect(await writeEntity({ entity: 'film:578', facts: ['f1'] }, deps)).toMatchObject({ passed: 0, rejected: 2 })
		expect(store.data.questions).toHaveLength(0)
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

describe('which facts the write step uses', () => {
	it('writes from the best ten facts only, and reports what it spent', async () => {
		const { store, provider, deps } = await setup([{ question: 0, ok: true, reason: '' }, { question: 1, ok: true, reason: '' }])
		const ids: string[] = []
		for (let i = 0; i < 14; i++) {
			const id = `x${i}`
			ids.push(id)
			await store.putFact({ id, entity: 'film:578', about: 'film:578', statement: `Dato ${i}.`, topic: Topic.Trivia, interest: i < 4 ? 2 : 4, refersTo: '', timeSensitive: false, citesSite: '', sources: [{ url: 'https://www.hola.com/x', site: 'hola.com' }], model: 'm', prompt: 'p', createdAt: '' })
		}
		const summary = await writeEntity({ entity: 'film:578', facts: ids }, deps)
		const listed = provider.requests[0].user.split('\n').filter((line) => /^\d+\. /.test(line))
		expect(listed).toHaveLength(10)
		expect(listed.some((line) => /Dato [0-3]\./.test(line))).toBe(false) // the four rated 2 are left for later
		expect(summary).toMatchObject({ usage: { models: { 'claude-opus-5-5': { inputTokens: 200, outputTokens: 100 } } } })
	})
})
