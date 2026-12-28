// The emoji step, for one film: its plot in 3–6 emojis, checked like every written question and stored
// once as a guess-the-film question. It runs after the write step (workers.ts), from the film's identity
// and the story facts the bank already holds. The game plays it as a turn clue, guessed aloud.

import { CreatedBy, Difficulty, Domain, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, type Source, Topic } from './model.js'
import { runTask } from './router.js'
import { QuizTask } from './tasks.js'
import { sameText } from './text.js'
import { addUsage, emptyUsage, type Usage } from './usage.js'
import type { WriteDeps } from './write.js'

/** Story facts sent with the film, the most interesting first: enough to remind the model of the plot */
const STORY_FACTS = 5

/** With `usage` once a call has answered, so the write summary can add it (write.ts) */
export type EmojiSummary = (
	| { outcome: 'nothing' | 'exists' | 'invalid' | 'failed' | 'disabled' }
	/** The check said no; the film's next write run tries again */
	| { outcome: 'rejected'; reason: string }
	/** The check fixed the emojis into something that is not this film's plot; tried again like a rejection */
	| { outcome: 'fixFailed'; reason: string }
	| { outcome: 'done' | 'fixed'; emojis: string }
) & { usage?: Usage }

export async function emojiEntity(job: { entity: string }, deps: WriteDeps): Promise<EmojiSummary> {
	const film = await deps.store.entity(job.entity)
	if (!film?.tmdbId) return { outcome: 'nothing' }
	// One per film: a second set of emojis for the same plot would only repeat the first
	if ((await deps.store.questions(film.id)).some((q) => q.type === QuestionType.EmojiPlot)) return { outcome: 'exists' }
	const story = (await deps.store.facts(film.id))
		.filter((fact) => fact.topic === Topic.Story)
		.sort((a, b) => b.interest - a.interest)
		.slice(0, STORY_FACTS)
	const extra = [film.originalName, film.year].filter(Boolean).join(', ')
	const vars = { film: `${film.name}${extra ? ` (${extra})` : ''}`, facts: story.map((fact) => `- ${fact.statement}`).join('\n') || '(none)' }
	const result = await runTask(QuizTask.Emoji, vars, deps.router, null)
	if (!result.ok) return { outcome: result.reason === 'provider' ? 'failed' : result.reason }
	let usage = addUsage(emptyUsage(), result)

	// The check, like every written question: code can't tell a plot from a picture of the title (🦈 for «Tiburón»)
	const facts = story.map((fact) => fact.statement).join(' ') || '(solo la identidad de la película)'
	const review = `0. Argumento en emojis: ${result.output.emojis}\nPelícula: ${vars.film}\nHecho: ${facts}`
	const checked = await runTask(QuizTask.Check, { questions: review }, deps.router, 1)
	if (!checked.ok) return { outcome: checked.reason === 'provider' ? 'failed' : checked.reason, usage }
	usage = addUsage(usage, checked)
	const verdict = checked.output[0]
	if (verdict.verdict === 'reject') return { outcome: 'rejected', reason: verdict.reason, usage }
	let emojis = result.output.emojis
	if (verdict.verdict === 'fix') {
		// Only the pictures may change: still emojis, still this film
		const fixed = verdict.fixed?.body
		if (fixed?.kind !== QuestionKind.Emoji || !sameText(fixed.answer, film.name)) return { outcome: 'fixFailed', reason: verdict.reason, usage }
		emojis = fixed.emojis
	}

	// TMDB for the film's identity, and the pages of the facts it was told
	const sources: Source[] = [{ url: `https://www.themoviedb.org/movie/${film.tmdbId}`, site: 'themoviedb.org' }]
	for (const source of story.flatMap((fact) => fact.sources)) if (!sources.some((s) => s.url === source.url)) sources.push(source)
	const question: Question = {
		id: deps.newId(),
		domain: Domain.Film,
		about: film.id,
		related: film.related,
		lang: 'es',
		category: QuestionCategory.Cinema,
		type: QuestionType.EmojiPlot,
		topic: Topic.Story,
		difficulty: Difficulty.Medium,
		body: { kind: QuestionKind.Emoji, emojis, answer: film.name, options: [] },
		sources,
		timeSensitive: false,
		status: QuestionStatus.Active,
		createdBy: CreatedBy.Pipeline,
		model: result.model,
		prompt: result.prompt,
		...(story.length ? { facts: story.map((fact) => fact.id) } : {}),
		purpose: QuestionPurpose.GuessFilm,
		...(verdict.verdict === 'fix' ? { fixedByCheck: { reason: verdict.reason, prompt: checked.prompt } } : {}),
		createdAt: deps.now().toISOString(),
		shown: 0,
		asked: 0,
		correct: 0,
		likes: 0,
		dislikes: 0,
		wrong: 0,
	}
	await deps.store.putQuestion(question)
	return { outcome: verdict.verdict === 'fix' ? 'fixed' : 'done', emojis, usage }
}
