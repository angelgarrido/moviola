// The LLM task registry: every model call the question bank makes is one of these tasks, and its
// profile (provider, model, budget, prompt version, output schema) lives here and nowhere else.
// Changing a model is one line and a deploy; a new prompt version is a new file plus one line.

import { type Effort, LlmProviderCode } from './llm/provider.js'
import {
	ALBUM_CHECK_SCHEMA,
	CHECK_SCHEMA,
	DUB_SCHEMA,
	EMOJI_SCHEMA,
	EXTRACT_SCHEMA,
	FAMOUS_SONGS_SCHEMA,
	PLAN_SCHEMA,
	parseAlbumCheck,
	parseCheck,
	parseDub,
	parseEmoji,
	parseExtract,
	parseFamousSongs,
	parsePlan,
	parseQuotes,
	parseSoundtrackFame,
	parseWrite,
	parseYearEvents,
	QUOTE_SCHEMA,
	SOUNDTRACK_FAME_SCHEMA,
	WRITE_SCHEMA,
	YEAR_EVENTS_SCHEMA,
} from './outputs.js'

export enum QuizTask {
	Extract = 'extract',
	Plan = 'plan',
	Write = 'write',
	Check = 'check',
	Quote = 'quote',
	/** Which Spanish line on a Wikiquote page is the dub of a famous original one */
	Dub = 'dub',
	/** A film's title and its plot, each in a few emojis */
	Emoji = 'emoji',
	/** The emoji clues' own check: the trivia check's rules don't apply to them, and its prompt versions move on their own */
	EmojiCheck = 'emoji-check',
	/** A year's notable events, picked from its Wikipedia page, for the hint under a year question */
	YearEvents = 'yearEvents',
	/** How recognisable each of a film's kept soundtrack tracks is (0–3), for the soundtrack turn's draw */
	SoundtrackPick = 'soundtrack-pick',
	/** A film's best-known songs or themes: picked from its album's tracklist, or named when the album lacks them */
	SoundtrackFamous = 'soundtrack-famous',
	/** Whether each album found for a film by its title is that film's own, not a remake's, a sequel's or a namesake's */
	SoundtrackAlbumCheck = 'soundtrack-album-check',
}

interface TaskProfile<Context, Output> {
	provider: LlmProviderCode
	model: string
	effort: Effort
	maxOutputTokens: number
	timeoutMs: number
	/** File in functions/prompts; its version is part of the name */
	prompt: string
	schema: Record<string, unknown>
	parse(json: unknown, context: Context): Output | null
}

const profile = <C, O>(p: TaskProfile<C, O>) => p

const OPUS = 'claude-opus-5-5'
/** Classifying short facts: a fortieth of Opus's price. To compare with Opus before trusting it (docs/design/question-bank.md). */
const HAIKU = 'claude-haiku-5-5'
/** Half Opus's price, for steps that read and judge rather than create (extract, check) */
const SONNET = 'claude-sonnet-5-5'

export const TASKS = {
	// Sonnet: it pulls facts already on the page, and the code checks each against its sources
	[QuizTask.Extract]: profile({
		provider: LlmProviderCode.Anthropic,
		model: SONNET,
		effort: 'medium',
		maxOutputTokens: 16000,
		timeoutMs: 120_000,
		prompt: 'extract.v4.md',
		schema: EXTRACT_SCHEMA,
		parse: (json, context: { entities: string[]; knownCount: number }) => parseExtract(json, context.entities, context.knownCount),
	}),
	[QuizTask.Plan]: profile({
		provider: LlmProviderCode.Anthropic,
		model: HAIKU,
		effort: 'low',
		maxOutputTokens: 8000,
		timeoutMs: 60_000,
		prompt: 'plan.v2.md',
		schema: PLAN_SCHEMA,
		parse: (json, factCount: number) => parsePlan(json, factCount),
	}),
	[QuizTask.Write]: profile({
		provider: LlmProviderCode.Anthropic,
		// Medium, not high: on 2026-12-28 a hundred films cost about $170, most of it here and in check
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 16000,
		timeoutMs: 180_000,
		prompt: 'write.v7.md',
		schema: WRITE_SCHEMA,
		parse: (json, factCount: number) => parseWrite(json, factCount),
	}),
	// Sonnet: judging a written question against its fact is a reading task
	[QuizTask.Check]: profile({
		provider: LlmProviderCode.Anthropic,
		model: SONNET,
		effort: 'medium',
		maxOutputTokens: 8000,
		timeoutMs: 120_000,
		prompt: 'check.v6.md',
		schema: CHECK_SCHEMA,
		parse: (json, questionCount: number) => parseCheck(json, questionCount),
	}),
	[QuizTask.Quote]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 8000,
		timeoutMs: 120_000,
		prompt: 'quote.v2.md',
		schema: QUOTE_SCHEMA,
		parse: (json, context: { page: string; entities: string[] }) => parseQuotes(json, context.page, context.entities),
	}),
	// Opus, not Haiku: a dub is often a loose translation, and picking the wrong line puts a wrong quote in
	// the bank that no code check catches (the verbatim check only proves the line is on the page). It runs
	// once per AFI quote (about a hundred calls, once) and, in the collect step, once per English line a film
	// may keep (at most DUB_CALLS_PER_FILM, quotes.ts).
	[QuizTask.Dub]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 2000,
		timeoutMs: 120_000,
		prompt: 'dub.v1.md',
		schema: DUB_SCHEMA,
		parse: (json, page: string) => parseDub(json, page),
	}),
	// Opus: a creative task. A plot in pictures that is guessable but not obvious is where a cheaper model
	// is weakest, and it is one short call per film.
	[QuizTask.Emoji]: profile({
		provider: LlmProviderCode.Anthropic,
		model: OPUS,
		effort: 'medium',
		maxOutputTokens: 2000,
		timeoutMs: 60_000,
		prompt: 'emoji.v3.md',
		schema: EMOJI_SCHEMA,
		parse: (json, _context: null) => parseEmoji(json),
	}),
	// Sonnet, like the trivia check: judging a few emojis against the film is a reading task. The same
	// verdicts (pass, fix, reject, a 1–5 quality), so the emoji step reads them as before.
	[QuizTask.EmojiCheck]: profile({
		provider: LlmProviderCode.Anthropic,
		model: SONNET,
		effort: 'medium',
		maxOutputTokens: 4000,
		timeoutMs: 120_000,
		prompt: 'emoji-check.v1.md',
		schema: CHECK_SCHEMA,
		parse: (json, questionCount: number) => parseCheck(json, questionCount),
	}),
	// Haiku: it picks and shortens lines that are already on the page, and the code checks them (no year,
	// no cinema, key words on the page, a fame of 1–3), so a slip is dropped, not kept. About 127 calls in all, once.
	[QuizTask.YearEvents]: profile({
		provider: LlmProviderCode.Anthropic,
		model: HAIKU,
		effort: 'low',
		// Up to 20 events with their fame: about 1,000 tokens out, so room to spare
		maxOutputTokens: 3000,
		timeoutMs: 60_000,
		prompt: 'yearEvents.v2.md',
		schema: YEAR_EVENTS_SCHEMA,
		parse: (json, context: { year: number; page: string }) => parseYearEvents(json, context),
	}),
	// Haiku: it rates a film's tracks (up to six since the famous songs step), and the code checks there is
	// one whole 0–3 per track. One short call per film. The answer's room fits six reasons of 200 characters
	// with margin: at 500 tokens every film with 4–6 tracks came back cut off and invalid (prod, 2026-12-30).
	// Output is billed as used, so the room costs nothing.
	[QuizTask.SoundtrackPick]: profile({
		provider: LlmProviderCode.Anthropic,
		model: HAIKU,
		effort: 'low',
		maxOutputTokens: 1500,
		timeoutMs: 60_000,
		prompt: 'soundtrack-pick.v2.md',
		schema: SOUNDTRACK_FAME_SCHEMA,
		parse: (json, trackCount: number) => parseSoundtrackFame(json, trackCount),
	}),
	// Haiku: it picks the famous pieces from the film's album by number, which the code checks are on the
	// list, and may name up to two others, kept only if iTunes has each on the film's own album
	// (famousSongs.ts). One short call per film with tracks, once.
	[QuizTask.SoundtrackFamous]: profile({
		provider: LlmProviderCode.Anthropic,
		model: HAIKU,
		effort: 'low',
		maxOutputTokens: 2000, // six picks and two named songs, each with a reason: 800 could cut the answer off
		timeoutMs: 60_000,
		prompt: 'soundtrack-famous.v2.md',
		schema: FAMOUS_SONGS_SCHEMA,
		parse: (json, trackCount: number) => parseFamousSongs(json, trackCount),
	}),
	// Haiku: telling a film's album from a namesake's is a short classification from the composer, the
	// decade and the track names. One call per film whose albums the code rules leave open (albumCheck.ts).
	// About 40 tokens a verdict; the room fits six albums with margin, and output is billed as used.
	[QuizTask.SoundtrackAlbumCheck]: profile({
		provider: LlmProviderCode.Anthropic,
		model: HAIKU,
		effort: 'low',
		maxOutputTokens: 1500,
		timeoutMs: 60_000,
		prompt: 'soundtrack-album-check.v2.md',
		schema: ALBUM_CHECK_SCHEMA,
		parse: (json, albumCount: number) => parseAlbumCheck(json, albumCount),
	}),
}

/** The search step: Claude's web search on the allowed sites; only the result URLs are kept */
export const SEARCH = { provider: LlmProviderCode.Anthropic, model: OPUS, maxUses: 3, timeoutMs: 60_000 }

export type TaskContext<T extends QuizTask> = Parameters<(typeof TASKS)[T]['parse']>[1]
export type TaskOutput<T extends QuizTask> = NonNullable<ReturnType<(typeof TASKS)[T]['parse']>>
