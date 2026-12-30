// The write step, for one entity: plan the unused facts (is each worth a question, for what purpose, in
// which kinds), write questions from the most worthwhile ones guided by their plans, have a second call
// check each question, and store what passes. A plan's kinds are a suggestion: the writer may pick another
// playable kind that fits the fact better, and the check judges whether the kind fits. Facts written from are marked used; planned facts keep
// their plan, so nothing is planned or written twice.

import { bookSpend, type WriteJob } from './collect.js'
import { type EmojiSummary, type EmojiVariantOutcome, emojiEntity } from './emoji.js'
import {
	AnswerType,
	CreatedBy,
	Domain,
	type EmojiVariant,
	EntityKind,
	type Question,
	type QuestionBody,
	QuestionCategory,
	QuestionKind,
	QuestionPurpose,
	QuestionStatus,
	QuestionType,
} from './model.js'
import { type CheckVerdict, type FactPlan, WORTH_WRITING } from './outputs.js'
import { type RouterDeps, runTask } from './router.js'
import { selectFacts } from './select.js'
import { handlePause, leaveWaiting, type StopReason } from './spend.js'
import type { BankStore, EntityItem, FactItem } from './store.js'
import { QuizTask } from './tasks.js'
import { normalise } from './text.js'
import type { SagaFilm } from './tmdb.js'
import { addUsage, emptyUsage, estimateCostUsd, mergeUsage, type Usage } from './usage.js'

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
	/** The films of a saga (TMDB collection id), for the emoji step; without it the step names the saga only */
	sagaFilms?(sagaTmdbId: number): Promise<SagaFilm[]>
}

export type WriteSummary =
	| { outcome: 'nothing' | 'failed' }
	/** Calls are stopped (the month's budget, or a provider limit): the film waits for the nightly job */
	| { outcome: StopReason }
	| {
			outcome: 'done'
			planned: number
			skipped: number
			written: number
			/** Stored as written */
			passed: number
			/** Stored with the form the check corrected (marked `fixedByCheck`) */
			fixed: number
			rejected: number
			/** Fixes code turned down: a changed answer, a broken rule or a malformed question */
			fixFailed: number
			dropped: number
			reasons: string[]
			/** Check rejections per question kind, to see whether some kinds fail more */
			rejectedByKind: Partial<Record<QuestionKind, number>>
			/** Questions in a kind their plan did not suggest, and how many of them the check rejected */
			offPlan: { written: number; rejected: number }
			usage: Usage
			costUsd: number
	  }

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
export function namesFilm(body: QuestionBody, entity: EntityItem): boolean {
	const text = ` ${normalise(shownText(body))} `
	return [entity.name, entity.originalName].filter((name): name is string => !!name).some((name) => text.includes(` ${normalise(name)} `))
}

/** A year from 1800 on, as four digits: in a question whose answer is the film, it narrows the film down */
const YEAR = /\b(18|19|20)\d{2}\b/

/** A question that should have the film as its answer gives it away if it names the year, too («¿En qué película de 2003…?») */
const namesYear = (body: QuestionBody) => YEAR.test(shownText(body))

/**
 * A question about the entity whose answer is the entity itself (a film's own title, a person's own
 * name) asks for what the players already know; for a film it is a guess-the-film question written under
 * the wrong purpose, which skipped that purpose's rules (no title, no year).
 */
function answersItself(body: QuestionBody, entity: EntityItem): boolean {
	if (body.kind !== QuestionKind.Choice && body.kind !== QuestionKind.Open) return false
	const answer = normalise(body.answer)
	return [entity.name, entity.originalName].some((name) => !!name && normalise(name) === answer)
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

/**
 * Only a year may be a `number` question: a figure is always `choice` (see `figuresAsChoice` in
 * outputs.ts). Since plan kinds are only a suggestion, code holds this here too: a `number` is kept when
 * the answer is a year, or when the plan itself asked for one (the plan already turned figures away).
 */
function numberAllowed(plan: Pick<FactPlan, 'answerType' | 'kinds'>): boolean {
	return plan.answerType === AnswerType.Year || plan.kinds.includes(QuestionKind.Number)
}

/** The rules code holds on every written question, and again on one the check fixed */
function allowedByCode(body: QuestionBody, plan: Pick<FactPlan, 'purpose' | 'answerType' | 'kinds'>, entity: EntityItem): boolean {
	const purpose = purposeFor(entity, plan.purpose)
	if (body.kind === QuestionKind.Emoji) return false // written only by the emoji step
	if (body.kind === QuestionKind.Number && !numberAllowed(plan)) return false
	if (purpose === QuestionPurpose.GuessFilm) return !namesFilm(body, entity) && !namesYear(body)
	if (answersItself(body, entity)) return false
	if (purpose === QuestionPurpose.AboutPerson) return namesPerson(body, entity)
	return true
}

/**
 * What a question's content comes down to: the right answer, the number, or the lie. A fix may change
 * the kind (a year as a number or as a choice), so a number and the same text compare alike.
 */
function answerKey(body: QuestionBody): string {
	switch (body.kind) {
		case QuestionKind.Number:
			return normalise(String(body.answer))
		case QuestionKind.TrueFalse:
			// The statement is what is judged: only the same kind and verdict can keep it
			return `true-false:${body.answer}`
		case QuestionKind.Truths:
			return normalise(body.lie)
		default:
			return normalise(body.answer)
	}
}

/** The check may fix the form of a question, never its content: a fix keeps the answer or it is dropped */
export function keepsAnswer(original: QuestionBody, fixed: QuestionBody): boolean {
	return answerKey(original) === answerKey(fixed)
}

export async function writeEntity(job: WriteJob, deps: WriteDeps, spent = { usage: emptyUsage() }): Promise<WriteSummary> {
	const entity = await deps.store.entity(job.entity)
	if (!entity) return { outcome: 'nothing' }
	// Every unused fact, not only the job's: good facts left over by earlier runs are written too
	const unused = (await deps.store.facts(job.entity)).filter((fact) => !fact.used && (!fact.plan || fact.plan.worth >= WORTH_WRITING))
	if (!unused.length) return { outcome: 'nothing' }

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
			spent.usage = addUsage(spent.usage, result)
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
	const done = (counts: {
		written: number
		passed: number
		fixed?: number
		fixFailed?: number
		dropped: number
		reasons: string[]
		rejectedByKind?: Partial<Record<QuestionKind, number>>
		offPlan?: { written: number; rejected: number }
	}) => ({
		outcome: 'done' as const,
		planned,
		skipped,
		fixed: 0,
		fixFailed: 0,
		rejectedByKind: {},
		offPlan: { written: 0, rejected: 0 },
		...counts,
		rejected: counts.written - counts.passed - (counts.fixed ?? 0) - (counts.fixFailed ?? 0),
		usage: spent.usage,
		costUsd: estimateCostUsd(spent.usage),
	})
	if (!facts.length) return done({ written: 0, passed: 0, dropped: 0, reasons: [] })

	// 2. Write, guided by each fact's plan
	const factList = facts
		.map(
			(fact, i) =>
				`${i}. [${[fact.topic, fact.refersTo, fact.timeSensitive ? 'time-sensitive' : ''].filter(Boolean).join(', ')}] ${fact.statement}\n   → purpose: ${purposeFor(entity, fact.plan!.purpose)}; kinds: ${fact.plan!.kinds.join(', ')}; answer: ${fact.plan!.answerType}`,
		)
		.join('\n')
	const written = await runTask(QuizTask.Write, { lang: 'español', entity: titleOf(entity), facts: factList }, deps.router, facts.length)
	if (!written.ok) return { outcome: 'failed' }
	spent.usage = addUsage(spent.usage, written)
	// Code holds what the plan can't leave to the writer: only years as `number`, never the film's name or a
	// year when the film is the answer, never the film as the answer of a question about it, and always the
	// person's name when the question is about a person
	const questions = written.output.questions.filter((q) => allowedByCode(q.body, facts[q.fact].plan!, entity))
	const dropped = written.output.dropped + written.output.questions.length - questions.length
	for (const fact of facts) await deps.store.putFact({ ...fact, used: true })
	if (!questions.length) return done({ written: 0, passed: 0, dropped, reasons: [] })

	// 3. Check each question against its fact
	const review = questions.map((q, i) => `${i}. ${describeBody(q.body)}\nHecho: ${facts[q.fact].statement}`).join('\n\n')
	// The film too, so the check can judge a fact from what it knows and the batch as a whole (check.v6.md)
	const checked = await runTask(QuizTask.Check, { entity: titleOf(entity), questions: review }, deps.router, questions.length)
	if (checked.ok) spent.usage = addUsage(spent.usage, checked)
	const verdicts: CheckVerdict[] = checked.ok ? checked.output : questions.map(() => ({ verdict: 'reject', reason: 'check failed' }))

	// 4. Store what passed, and what the check fixed if code still allows it: the same fact (a fix carries
	// none), the same answer, and every rule a written question is held to. No second call: a bad fix is lost.
	let passed = 0
	let fixed = 0
	let fixFailed = 0
	const reasons: string[] = []
	const rejectedByKind: Partial<Record<QuestionKind, number>> = {}
	const offPlan = { written: 0, rejected: 0 }
	for (const [i, q] of questions.entries()) {
		const fact = facts[q.fact]
		const verdict = verdicts[i]
		const suggested = fact.plan!.kinds.includes(q.body.kind)
		if (!suggested) offPlan.written++
		if (verdict.verdict === 'reject') {
			rejectedByKind[q.body.kind] = (rejectedByKind[q.body.kind] ?? 0) + 1
			if (!suggested) offPlan.rejected++
			reasons.push(verdict.reason)
			continue
		}
		let final = { body: q.body, difficulty: q.difficulty }
		if (verdict.verdict === 'fix') {
			if (!verdict.fixed || !keepsAnswer(q.body, verdict.fixed.body) || !allowedByCode(verdict.fixed.body, fact.plan!, entity)) {
				fixFailed++
				reasons.push(`fix dropped: ${verdict.reason}`)
				continue
			}
			final = verdict.fixed
		}
		const question: Question = {
			id: deps.newId(),
			domain: Domain.Film,
			about: entity.id,
			related: entity.related,
			lang: 'es',
			category: QuestionCategory.Cinema,
			type: QuestionType.Trivia,
			topic: fact.topic,
			difficulty: final.difficulty,
			body: final.body,
			sources: fact.sources,
			...(fact.refersTo ? { refersTo: fact.refersTo } : {}),
			timeSensitive: fact.timeSensitive,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Pipeline,
			model: written.model,
			prompt: written.prompt,
			facts: [fact.id],
			purpose: purposeFor(entity, fact.plan!.purpose),
			...(verdict.verdict === 'fix' && checked.ok ? { fixedByCheck: { reason: verdict.reason, prompt: checked.prompt } } : {}),
			createdAt: deps.now().toISOString(),
			shown: 0,
			asked: 0,
			correct: 0,
			likes: 0,
			dislikes: 0,
			wrong: 0,
		}
		await deps.store.putQuestion(question)
		if (verdict.verdict === 'fix') fixed++
		else passed++
	}
	return done({ written: questions.length, passed, fixed, fixFailed, dropped, reasons: reasons.slice(0, REASONS_LOGGED), rejectedByKind, offPlan })
}

/**
 * What the write worker runs: the write step, then the emoji step (once per film, after its story facts
 * are in), with both steps' spend in one summary and booked on the film and the day. A stop (budget or
 * provider limit) ends it early, books what was spent and leaves the film waiting.
 */
export async function writeWithEmoji(job: WriteJob, deps: WriteDeps): Promise<WriteSummary & { emoji?: EmojiSummary['outcome']; emojiVariants?: Partial<Record<EmojiVariant, EmojiVariantOutcome>> }> {
	const spent = { usage: emptyUsage() }
	try {
		const summary = await writeEntity(job, deps, spent)
		if (summary.outcome !== 'done') return summary
		const emoji = await emojiEntity(job, deps)
		const usage = mergeUsage(summary.usage, emoji.usage ?? emptyUsage())
		const emojiStored = emoji.outcome === 'checked' ? emoji.stored : 0
		const costUsd = await bookSpend(deps, job.entity, usage, summary.passed + summary.fixed + emojiStored)
		return { ...summary, usage, costUsd, emoji: emoji.outcome, ...(emoji.outcome === 'checked' ? { emojiVariants: emoji.variants } : {}) }
	} catch (error) {
		const stopped = await handlePause(error, deps.store, deps.now())
		if (!stopped) throw error
		await leaveWaiting(deps.store, job.entity)
		await bookSpend(deps, job.entity, spent.usage, 0)
		return { outcome: stopped }
	}
}
