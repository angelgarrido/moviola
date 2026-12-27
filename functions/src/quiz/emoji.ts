// The emoji step, for one film: its plot in 3–6 emojis, stored once as a guess-the-film question. It runs
// after the write step (workers.ts), from the film's identity and the story facts the bank already holds;
// the film is the answer and the game takes the wrong options from the other films in play.

import { CreatedBy, Difficulty, Domain, type Question, QuestionCategory, QuestionKind, QuestionPurpose, QuestionStatus, QuestionType, type Source, Topic } from './model.js'
import { runTask } from './router.js'
import { QuizTask } from './tasks.js'
import type { WriteDeps } from './write.js'

/** Story facts sent with the film, the most interesting first: enough to remind the model of the plot */
const STORY_FACTS = 5

export type EmojiSummary = { outcome: 'nothing' | 'exists' | 'invalid' | 'failed' | 'disabled' } | { outcome: 'done'; emojis: string }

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
		body: { kind: QuestionKind.Emoji, emojis: result.output.emojis, answer: film.name, options: [] },
		sources,
		timeSensitive: false,
		status: QuestionStatus.Active,
		createdBy: CreatedBy.Pipeline,
		model: result.model,
		prompt: result.prompt,
		...(story.length ? { facts: story.map((fact) => fact.id) } : {}),
		purpose: QuestionPurpose.GuessFilm,
		createdAt: deps.now().toISOString(),
		shown: 0,
		asked: 0,
		correct: 0,
		likes: 0,
		dislikes: 0,
		wrong: 0,
	}
	await deps.store.putQuestion(question)
	return { outcome: 'done', emojis: result.output.emojis }
}
