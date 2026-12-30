// The emoji step, for one film: its title and its plot, each in a few emojis, checked like every written
// question and stored as two guess-the-film questions (one per variant, each with its own id, votes and
// difficulty). It runs after the write step (workers.ts), from the film's identity and the story facts the
// bank already holds, and only for the variants the film lacks and has not tried with this prompt. The game plays them as turn clues, aloud.

import {
	CreatedBy,
	Domain,
	EmojiVariant,
	emojiVariant,
	type Question,
	QuestionCategory,
	QuestionKind,
	QuestionPurpose,
	QuestionStatus,
	QuestionType,
	type Source,
	Topic,
	validateBody,
} from './model.js'
import { runTask } from './router.js'
import type { EmojiAttemptItem, EntityItem } from './store.js'
import { QuizTask, TASKS } from './tasks.js'
import { sameText } from './text.js'
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from './usage.js'
import type { WriteDeps } from './write.js'

/** Story facts sent with the film, the most interesting first: enough to remind the model of the plot */
const STORY_FACTS = 5

/** How the check knows which variant it judges (emoji-check.v1.md has criteria for each) */
const LABELS: Record<EmojiVariant, string> = { [EmojiVariant.Title]: 'Título en emojis', [EmojiVariant.Plot]: 'Argumento en emojis' }

/** What happened to one variant the model answered */
export type EmojiVariantOutcome =
	| { outcome: 'done' | 'fixed'; emojis: string }
	/** The check said no (or scored it below the threshold); recorded, so it is not tried again with this prompt */
	| { outcome: 'rejected'; reason: string }
	/** The check fixed the emojis into something that is not this film's, or breaks the variant's rules; recorded like a rejection */
	| { outcome: 'fixFailed'; reason: string }

/** With `usage` once a call has answered, so the write summary can add it (write.ts) */
export type EmojiSummary =
	/** `exists`: the film has both variants already; `tried`: the rest were tried with this prompt and kept nothing. No call either way. */
	(
		| { outcome: 'nothing' | 'exists' | 'tried' | 'invalid' | 'failed' | 'disabled' }
		/** The check ran: what happened to each variant the film lacked and the model answered validly; `stored` of them kept */
		| { outcome: 'checked'; stored: number; variants: Partial<Record<EmojiVariant, EmojiVariantOutcome>> }
	) & { usage?: Usage }

/**
 * The variants a run asks for: those the film lacks, less those already tried with this emoji prompt
 * (a new prompt version, or `retryRejected`, tries them again). Shared with `npm run quiz:emojis`.
 */
export function untriedVariants(have: Set<EmojiVariant>, attempts: EmojiAttemptItem[], options: { prompt: string; retryRejected?: boolean }): EmojiVariant[] {
	const tried = new Set(options.retryRejected ? [] : attempts.filter((attempt) => attempt.prompt === options.prompt).map((attempt) => attempt.variant))
	return Object.values(EmojiVariant).filter((variant) => !have.has(variant) && !tried.has(variant))
}

export async function emojiEntity(job: { entity: string; retryRejected?: boolean }, deps: WriteDeps): Promise<EmojiSummary> {
	const film = await deps.store.entity(job.entity)
	if (!film?.tmdbId) return { outcome: 'nothing' }
	// One of each per film: a second set for the same title or plot would only repeat the first. Films
	// stored before titles existed have only a plot, so a later run adds the title alone.
	const have = new Set((await deps.store.questions(film.id)).flatMap((q) => (q.type === QuestionType.EmojiPlot && q.body.kind === QuestionKind.Emoji ? [emojiVariant(q.body)] : [])))
	if (Object.values(EmojiVariant).every((variant) => have.has(variant))) return { outcome: 'exists' }
	const prompt = TASKS[QuizTask.Emoji].prompt
	const missing = untriedVariants(have, await deps.store.emojiAttempts(film.id), { prompt, retryRejected: job.retryRejected })
	if (!missing.length) return { outcome: 'tried' }
	// Only a kept-nothing answer is remembered; a failure or refusal of the model is tried again next run
	const remember = (variant: EmojiVariant, outcome: EmojiAttemptItem['outcome'], reason: string) =>
		deps.store.putEmojiAttempt({ entity: film.id, variant, outcome, reason, at: deps.now().toISOString(), prompt })
	const story = (await deps.store.facts(film.id))
		.filter((fact) => fact.topic === Topic.Story)
		.sort((a, b) => b.interest - a.interest)
		.slice(0, STORY_FACTS)
	const extra = [film.originalName, film.year].filter(Boolean).join(', ')
	const saga = await sagaLine(film, deps)
	const vars = { film: `${film.name}${extra ? ` (${extra})` : ''}`, saga, facts: story.map((fact) => `- ${fact.statement}`).join('\n') || '(none)' }
	const result = await runTask(QuizTask.Emoji, vars, deps.router, null)
	if (!result.ok) {
		if (result.reason === 'invalid') for (const variant of missing) await remember(variant, 'invalid', result.detail)
		return { outcome: result.reason === 'provider' ? 'failed' : result.reason }
	}
	let usage = addUsage(emptyUsage(), result)
	const output = result.output
	const wanted = missing.filter((variant) => output[variant])
	for (const variant of missing.filter((variant) => !output[variant])) await remember(variant, 'invalid', 'missing or broken in the answer')
	if (!wanted.length) return { outcome: 'invalid', usage }

	// The check, like every written question: code can't tell a plot from a picture of the title (🦈 for «Tiburón»)
	const facts = story.map((fact) => fact.statement).join(' ') || '(solo la identidad de la película)'
	const review = wanted
		.map((variant, i) => `${i}. ${LABELS[variant]}: ${output[variant]?.emojis}\nDificultad: ${output[variant]?.difficulty}\nPelícula: ${vars.film}\nSaga: ${saga}\nHecho: ${facts}`)
		.join('\n\n')
	const checked = await runTask(QuizTask.EmojiCheck, { questions: review }, deps.router, wanted.length)
	if (!checked.ok) return { outcome: checked.reason === 'provider' ? 'failed' : checked.reason, usage }
	usage = addUsage(usage, checked)

	// TMDB for the film's identity, and the pages of the facts it was told
	const sources: Source[] = [{ url: `https://www.themoviedb.org/movie/${film.tmdbId}`, site: 'themoviedb.org' }]
	for (const source of story.flatMap((fact) => fact.sources)) if (!sources.some((s) => s.url === source.url)) sources.push(source)
	const variants: Partial<Record<EmojiVariant, EmojiVariantOutcome>> = {}
	const minQuality = (await deps.store.settings()).emojiMinQuality
	let stored = 0
	for (const [i, variant] of wanted.entries()) {
		const written = output[variant]
		const verdict = checked.output[i]
		if (!written) continue
		if (verdict.verdict === 'reject') {
			variants[variant] = { outcome: 'rejected', reason: verdict.reason }
			await remember(variant, 'rejected', verdict.reason)
			continue
		}
		// A weak clue is worse than none: the turn falls back to another kind. No score is a weak clue.
		if (verdict.quality === undefined || verdict.quality < minQuality) {
			const reason = verdict.quality === undefined ? 'quality missing' : `quality ${verdict.quality} < ${minQuality}`
			variants[variant] = { outcome: 'rejected', reason }
			await remember(variant, 'rejected', reason)
			continue
		}
		let body = { kind: QuestionKind.Emoji as const, emojis: written.emojis, answer: film.name, options: [], variant }
		let difficulty = written.difficulty
		if (verdict.verdict === 'fix') {
			// Only the pictures may change: still emojis, still this film, still within this variant's count
			const fixed = verdict.fixed
			const fixedBody = fixed?.body.kind === QuestionKind.Emoji ? fixed.body : null
			const candidate = fixedBody ? { ...body, emojis: fixedBody.emojis } : null
			if (!fixed || !fixedBody || !candidate || !sameText(fixedBody.answer, film.name) || validateBody(candidate).length) {
				variants[variant] = { outcome: 'fixFailed', reason: verdict.reason }
				await remember(variant, 'fixFailed', verdict.reason)
				continue
			}
			body = candidate
			difficulty = fixed.difficulty
		}
		const question: Question = {
			id: deps.newId(),
			domain: Domain.Film,
			about: film.id,
			related: film.related,
			lang: 'es',
			category: QuestionCategory.Cinema,
			type: QuestionType.EmojiPlot,
			topic: Topic.Story,
			difficulty,
			body,
			sources,
			timeSensitive: false,
			status: QuestionStatus.Active,
			createdBy: CreatedBy.Pipeline,
			model: result.model,
			prompt: result.prompt,
			...(story.length ? { facts: story.map((fact) => fact.id) } : {}),
			purpose: QuestionPurpose.GuessFilm,
			...(verdict.verdict === 'fix' ? { fixedByCheck: { reason: verdict.reason, prompt: checked.prompt } } : {}),
			quality: verdict.quality,
			createdAt: deps.now().toISOString(),
			shown: 0,
			asked: 0,
			correct: 0,
			likes: 0,
			dislikes: 0,
			wrong: 0,
		}
		await deps.store.putQuestion(question)
		stored++
		variants[variant] = { outcome: verdict.verdict === 'fix' ? 'fixed' : 'done', emojis: body.emojis }
	}
	return { outcome: 'checked', stored, variants, usage }
}

/**
 * The film's saga for the emoji call and its check: a plot that fits the saga's other films (any «La noche
 * de las bestias») is no clue. Its other titles from TMDB when the deps can look them up; the saga's name alone
 * when they can't; `none` when the film has no saga.
 */
async function sagaLine(film: EntityItem, deps: WriteDeps): Promise<string> {
	const sagaId = film.related.find((id) => id.startsWith('saga:'))
	const saga = sagaId ? await deps.store.entity(sagaId) : null
	if (!saga) return 'none'
	const films = saga.tmdbId && deps.sagaFilms ? await deps.sagaFilms(saga.tmdbId).catch(() => null) : null
	const others = (films ?? []).filter((other) => other.tmdbId !== film.tmdbId)
	if (!others.length) return `«${saga.name}» (other titles unknown)`
	return `«${saga.name}»: ${others.map((other) => `${other.title}${other.year ? ` (${other.year})` : ''}`).join('; ')}`
}

/**
 * A guess before a re-fill run: per film, one emoji call (the prompt with its counter-examples, the saga and
 * the facts, about 1,800 tokens in, and up to 1,500 out with Opus's thinking) and one emoji check call (its
 * prompt and the clues, about 2,500 in and 500 out)
 */
export function estimateEmojiCostUsd(films: number): number {
	const emoji = TASKS[QuizTask.Emoji].model
	const check = TASKS[QuizTask.EmojiCheck].model
	return estimateCostUsd({
		models: { [emoji]: { inputTokens: films * 1_800, outputTokens: films * 1_500 }, [check]: { inputTokens: films * 2_500, outputTokens: films * 500 } },
		searches: 0,
	})
}
