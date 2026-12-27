// The write step: one entity's new facts become questions (write), and a second call with another
// prompt reviews each one (check). Only what passes is stored, with the sources of its fact.

import { CreatedBy, Domain, QuestionKind, QuestionStatus, type Question, type QuestionBody } from './model.js'
import { runTask, type RouterDeps } from './router.js'
import type { BankStore } from './store.js'
import { QuizTask } from './tasks.js'
import type { WriteJob } from './collect.js'

export interface WriteDeps {
	store: BankStore
	router: RouterDeps
	now(): Date
	newId(): string
}

export type WriteSummary = { outcome: 'nothing' | 'failed' } | { outcome: 'done'; written: number; passed: number; rejected: number; dropped: number }

/** How a question reads for the check: its text, its answer and its options */
export function describeBody(body: QuestionBody): string {
	switch (body.kind) {
		case QuestionKind.Open: case QuestionKind.Choice:
			return `${body.text}\nRespuesta: ${body.answer}${body.options.length ? `\nOpciones incorrectas: ${body.options.join(' | ')}` : ''}`
		case QuestionKind.Number: return `${body.text}\nRespuesta: ${body.answer}`
		case QuestionKind.TrueFalse: return `${body.text}\nRespuesta: ${body.answer ? 'verdadero' : 'falso'}`
		case QuestionKind.Truths: return `${body.text}\nVerdades: ${body.truths.join(' | ')}\nMentira: ${body.lie}`
		case QuestionKind.Quote: return `«${body.quote}»\nRespuesta: ${body.answer}`
		case QuestionKind.Audio: return `${body.track.title} (${body.track.artist})\nRespuesta: ${body.answer}`
	}
}

export async function writeEntity(job: WriteJob, deps: WriteDeps): Promise<WriteSummary> {
	const entity = await deps.store.entity(job.entity)
	const facts = (await deps.store.facts(job.entity)).filter((fact) => job.facts.includes(fact.id))
	if (!entity || !facts.length) return { outcome: 'nothing' }

	const name = [entity.name, [entity.originalName, entity.year].filter(Boolean).join(', ')].filter(Boolean).join(' (') + (entity.originalName || entity.year ? ')' : '')
	const factList = facts.map((fact, i) => `${i}. [${[fact.topic, fact.refersTo, fact.timeSensitive ? 'time-sensitive' : ''].filter(Boolean).join(', ')}] ${fact.statement}`).join('\n')
	const written = await runTask(QuizTask.Write, { lang: 'español', entity: name, facts: factList }, deps.router, facts.length)
	if (!written.ok) return { outcome: 'failed' }
	const questions = written.output.questions
	if (!questions.length) return { outcome: 'done', written: 0, passed: 0, rejected: 0, dropped: written.output.dropped }

	const review = questions.map((q, i) => `${i}. ${describeBody(q.body)}\nHecho: ${facts[q.fact].statement}`).join('\n\n')
	const checked = await runTask(QuizTask.Check, { questions: review }, deps.router, questions.length)
	const verdicts = checked.ok ? checked.output : questions.map(() => ({ ok: false, reason: 'check failed' }))

	let passed = 0
	for (const [i, q] of questions.entries()) {
		if (!verdicts[i].ok) continue
		const fact = facts[q.fact]
		const question: Question = {
			id: deps.newId(), domain: Domain.Film, about: entity.id, related: entity.related, lang: 'es', topic: fact.topic, difficulty: q.difficulty,
			body: q.body, sources: fact.sources, ...(fact.refersTo ? { refersTo: fact.refersTo } : {}), timeSensitive: fact.timeSensitive,
			status: QuestionStatus.Active, createdBy: CreatedBy.Pipeline, model: written.model, prompt: written.prompt, createdAt: deps.now().toISOString(),
			shown: 0, asked: 0, correct: 0, likes: 0, dislikes: 0, wrong: 0,
		}
		await deps.store.putQuestion(question)
		passed++
	}
	return { outcome: 'done', written: questions.length, passed, rejected: questions.length - passed, dropped: written.output.dropped }
}
