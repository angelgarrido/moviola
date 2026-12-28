// The write step, for one entity: plan the unused facts (is each worth a question, for what purpose, in
// which kinds), write questions from the most worthwhile ones following their plans, have a second call
// check each question, and store what passes. Facts written from are marked used; planned facts keep
// their plan, so nothing is planned or written twice.

import type { WriteJob } from './collect.js'
import { CreatedBy, Domain, EntityKind, type Question, type QuestionBody, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType } from './model.js'
import { WORTH_WRITING } from './outputs.js'
import { type RouterDeps, runTask } from './router.js'
import { selectFacts } from './select.js'
import type { BankStore, EntityItem, FactItem } from './store.js'
import { QuizTask } from './tasks.js'
import { normalise } from './text.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from './usage.js'

/** Facts one plan call rates, the most interesting first; the rest wait for the next run */
export const PLAN_FACTS = 40
/** Facts a film's questions are written from in one go, the most worthwhile first */
export const WRITE_FACTS = 20
/** Rejection reasons kept in the summary, so the logs show why the check said no */
const REASONS_LOGGED = 10

export interface WriteDeps {
	store: BankStore
	router: RouterDeps
	now(): Date
	newId(): string
}

export type WriteSummary =
	| { outcome: 'nothing' | 'failed' }
	| { outcome: 'done'; planned: number; skipped: number; written: number; passed: number; rejected: number; dropped: number; reasons: string[]; usage: Usage; costUsd: number }

/** How a question reads for the check: its text, its answer and its options */
export function describeBody(body: QuestionBody): string {
	switch (body.kind) {
		case QuestionKind.Open:
		case QuestionKind.Choice:
			return `${body.text}\nRespuesta: ${body.answer}${body.options.length ? `\nOpciones incorrectas: ${body.options.join(' | ')}` : ''}`
		case QuestionKind.Number:
			return `${body.text}\nRespuesta: ${body.answer}`
		case QuestionKind.TrueFalse:
			return `${body.text}\nRespuesta: ${body.answer ? 'verdadero' : 'falso'}`
		case QuestionKind.Truths:
			return `${body.text}\nVerdades: ${body.truths.join(' | ')}\nMentira: ${body.lie}`
		case QuestionKind.Quote:
			return `«${body.quote}»\nRespuesta: ${body.answer}`
		case QuestionKind.Audio:
			return `${body.track.title} (${body.track.artist})\nRespuesta: ${body.answer}`
		case QuestionKind.Emoji:
			return `${body.emojis}\nRespuesta: ${body.answer}`
	}
}

/** Everything a question shows before its answer, to check it never names the film it asks for */
function shownText(body: QuestionBody): string {
	switch (body.kind) {
		case QuestionKind.Truths:
			return [body.text, ...body.truths, body.lie].join(' ')
		case QuestionKind.Choice:
		case QuestionKind.Open:
			return [body.text, ...body.options].join(' ')
		case QuestionKind.Quote:
			return body.quote
		case QuestionKind.Audio:
		case QuestionKind.Emoji:
			return ''
		default:
			return body.text
	}
}

const titleOf = (entity: EntityItem) => [entity.name, [entity.originalName, entity.year].filter(Boolean).join(', ')].filter(Boolean).join(' (') + (entity.originalName || entity.year ? ')' : '')

/** A question that should have the film as its answer gives it away if it names the film */
function namesFilm(body: QuestionBody, entity: EntityItem): boolean {
	const text = ` ${normalise(shownText(body))} `
	return [entity.name, entity.originalName].filter((name): name is string => !!name).some((name) => text.includes(` ${normalise(name)} `))
}

/**
 * A person's questions are always about them; a film's never are. Code decides it from the entity, so a
 * plan that picks the other purpose can't send a person's fact into a guess-the-film question.
 */
function purposeFor(entity: EntityItem, planned: QuestionPurpose): QuestionPurpose {
	if (entity.kind === EntityKind.Person) return QuestionPurpose.AboutPerson
	return planned === QuestionPurpose.AboutPerson ? QuestionPurpose.AboutFilm : planned
}

/** A question about a person must say who it is about: their full name or their surname */
function namesPerson(body: QuestionBody, entity: EntityItem): boolean {
	const text = ` ${normalise(shownText(body))} `
	const surname = entity.name.trim().split(/\s+/).at(-1) ?? entity.name
	return [entity.name, surname].some((name) => text.includes(` ${normalise(name)} `))
}

export async function writeEntity(job: WriteJob, deps: WriteDeps): Promise<WriteSummary> {
	const entity = await deps.store.entity(job.entity)
	if (!entity) return { outcome: 'nothing' }
	// Every unused fact, not only the job's: good facts left over by earlier runs are written too
	const unused = (await deps.store.facts(job.entity)).filter((fact) => !fact.used && (!fact.plan || fact.plan.worth >= WORTH_WRITING))
	if (!unused.length) return { outcome: 'nothing' }
	let usage = emptyUsage()

	// 1. Plan the facts that have no plan yet
	const toPlan = selectFacts(
		unused.filter((fact) => !fact.plan),
		PLAN_FACTS,
	)
	let planned = 0
	if (toPlan.length) {
		const list = toPlan.map((fact, i) => `${i}. [${[fact.topic, fact.refersTo].filter(Boolean).join(', ')}] ${fact.statement}`).join('\n')
		const result = await runTask(QuizTask.Plan, { entity: titleOf(entity), facts: list }, deps.router, toPlan.length)
		if (!result.ok && result.reason !== 'invalid') return { outcome: 'failed' }
		if (result.ok) {
			usage = addUsage(usage, result)
			for (const [i, plan] of result.output.entries()) {
				if (!plan) continue // no valid plan: tried again next time
				const { fact: _index, ...rest } = plan
				toPlan[i].plan = { ...rest, purpose: purposeFor(entity, rest.purpose), model: result.model, prompt: result.prompt }
				await deps.store.putFact(toPlan[i])
				planned++
			}
		}
	}
	const worthwhile = unused.filter((fact) => fact.plan && fact.plan.worth >= WORTH_WRITING)
	const skipped = toPlan.filter((fact) => fact.plan && fact.plan.worth < WORTH_WRITING).length
	const facts = selectFacts(worthwhile, WRITE_FACTS, (fact) => fact.plan!.worth)
	const done = (counts: { written: number; passed: number; dropped: number; reasons: string[] }) => ({
		outcome: 'done' as const,
		planned,
		skipped,
		...counts,
		rejected: counts.written - counts.passed,
		usage,
		costUsd: estimateCostUsd(usage),
	})
	if (!facts.length) return done({ written: 0, passed: 0, dropped: 0, reasons: [] })

	// 2. Write, following each fact's plan
	const factList = facts
		.map(
			(fact, i) =>
				`${i}. [${[fact.topic, fact.refersTo, fact.timeSensitive ? 'time-sensitive' : ''].filter(Boolean).join(', ')}] ${fact.statement}\n   → purpose: ${purposeFor(entity, fact.plan!.purpose)}; kinds: ${fact.plan!.kinds.join(', ')}; answer: ${fact.plan!.answerType}`,
		)
		.join('\n')
	const written = await runTask(QuizTask.Write, { lang: 'español', entity: titleOf(entity), facts: factList }, deps.router, facts.length)
	if (!written.ok) return { outcome: 'failed' }
	usage = addUsage(usage, written)
	// Code holds the plan: the kinds it asked for, never the film's name when the film is the answer, and
	// always the person's name when the question is about a person
	const questions = written.output.questions.filter((q) => {
		const plan = facts[q.fact].plan!
		const purpose = purposeFor(entity, plan.purpose)
		if (!plan.kinds.includes(q.body.kind)) return false
		if (purpose === QuestionPurpose.GuessFilm) return !namesFilm(q.body, entity)
		if (purpose === QuestionPurpose.AboutPerson) return namesPerson(q.body, entity)
		return true
	})
	const dropped = written.output.dropped + written.output.questions.length - questions.length
	for (const fact of facts) await deps.store.putFact({ ...fact, used: true })
	if (!questions.length) return done({ written: 0, passed: 0, dropped, reasons: [] })

	// 3. Check each question against its fact
	const review = questions.map((q, i) => `${i}. ${describeBody(q.body)}\nHecho: ${facts[q.fact].statement}`).join('\n\n')
	const checked = await runTask(QuizTask.Check, { questions: review }, deps.router, questions.length)
	if (checked.ok) usage = addUsage(usage, checked)
	const verdicts = checked.ok ? checked.output : questions.map(() => ({ ok: false, reason: 'check failed' }))

	// 4. Store what passed
	let passed = 0
	for (const [i, q] of questions.entries()) {
		if (!verdicts[i].ok) continue
		const fact = facts[q.fact]
		const question: Question = {
			id: deps.newId(),
			domain: Domain.Film,
			about: entity.id,
			related: entity.related,
			lang: 'es',
			category: QuestionCategory.Cinema,
			type: QuestionType.Trivia,
			topic: fact.topic,
			difficulty: q.difficulty,
			body: q.body,
			sources: fact.sources,
			...(fact.refersTo ? { refersTo: fact.refersTo } : {}),
			timeSensitive: fact.timeSensitive,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Pipeline,
			model: written.model,
			prompt: written.prompt,
			facts: [fact.id],
			purpose: purposeFor(entity, fact.plan!.purpose),
			createdAt: deps.now().toISOString(),
			shown: 0,
			asked: 0,
			correct: 0,
			likes: 0,
			dislikes: 0,
			wrong: 0,
		}
		await deps.store.putQuestion(question)
		passed++
	}
	const reasons = verdicts
		.filter((verdict) => !verdict.ok)
		.map((verdict) => verdict.reason)
		.slice(0, REASONS_LOGGED)
	return done({ written: questions.length, passed, dropped, reasons })
}
