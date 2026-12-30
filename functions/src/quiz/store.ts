// What the question bank keeps, and the port to keep it. One DynamoDB table (ADR 0006) behind it in
// production (dynamoStore.ts); an in-memory one in the tests.

import { type EmojiVariant, EntityKind, type Question, type Source } from './model.js'
import type { Fact, FactPlan, YearEvent } from './outputs.js'
import type { Usage } from './usage.js'
import type { VoteCounts } from './votes.js'

/** Something questions can be about; its id is `<kind>:<canonical id>` (a TMDB id for films) */
export interface EntityItem {
	id: string
	kind: EntityKind
	name: string
	originalName?: string
	year?: number
	tmdbId?: number
	/** Entities above it (a film's saga, director and leads), copied onto its questions */
	related: string[]
	/** When the model was last asked for the film's famous songs, and with which prompt (famousSongs.ts): a rerun skips it */
	famousSearch?: { prompt: string; at: string }
}

export enum RunStatus {
	Queued = 'queued',
	Waiting = 'waiting',
	Done = 'done',
	Failed = 'failed',
}

/** The pipeline's record for one entity: what happened last, and whether to search it again */
export interface RunItem {
	entity: string
	status: RunStatus
	/** Runs in a row that found nothing new */
	misses: number
	/** Not searched again before this date, unless the admin asks */
	exhaustedUntil?: string
	/** The film had fewer TMDB votes than the collect floor (`MIN_VOTES`) when it last came: nothing was spent on it */
	belowFloor?: { votes: number; floor: number }
	queuedAt?: string
	lastRunAt?: string
	pagesRead: number
	factsFound: number
	/** What the last collect run spent */
	usage?: Usage
	/** Estimated dollars, every collect and write run added up (store.recordSpend) */
	costUsd?: number
	/** Estimated dollars of the last collect or write run */
	lastCostUsd?: number
}

/** One day's row (`bank / day#<date>`): the daily slots taken, and what the day's runs cost and stored */
export interface DayItem {
	day: string
	used: number
	costUsd: number
	questions: number
}

export interface FactItem extends Fact {
	id: string
	entity: string
	/** Every page that states it; more than one site ranks it higher */
	sources: Source[]
	model: string
	prompt: string
	createdAt: string
	/** How good a question it makes, decided once by the plan step (with the model and prompt that decided) */
	plan?: Omit<FactPlan, 'fact'> & { model: string; prompt: string }
	/** Content fingerprint (fingerprint.ts), set by the store on every put; older items get it on read */
	hash?: string
	/** Questions have been written from it; it is never written from again */
	used?: boolean
}

export enum SourceStatus {
	Used = 'used',
	NoFacts = 'no-facts',
	Blocked = 'blocked',
	Error = 'error',
}

/** A page the pipeline looked at; its text is never kept, only that it was read and what came of it */
export interface SourceItem {
	key: string
	url: string
	site: string
	entities: string[]
	status: SourceStatus
	fetchedAt: string
	facts: number
}

/**
 * A year's notable events (yearEvents.ts), for the hint under a «¿En qué año…?»: short Spanish phrases
 * that follow «ese año…», never naming the year or a film. One item per year.
 */
export interface YearEventsItem {
	year: number
	/** Bare strings in items written by yearEvents.v1.md, before the fame: read them with storedEvents */
	events: (YearEvent | string)[]
	/** The year's Spanish Wikipedia page they were picked from */
	source: Source
	model: string
	prompt: string
	createdAt: string
}

/**
 * The last try at one emoji variant of a film that kept nothing (emoji.ts): the check rejected it (or its
 * quality), its fix broke the rules, or the model's answer for it was invalid. A later run skips the
 * variant while the emoji prompt is the same, since it would most likely get the same answer. A model
 * failure or refusal is never recorded, so it is tried again.
 */
export interface EmojiAttemptItem {
	entity: string
	variant: EmojiVariant
	outcome: 'rejected' | 'fixFailed' | 'invalid'
	reason: string
	/** ISO date of the try */
	at: string
	/** The emoji prompt file that answered (`emoji.v2.md`): a new version tries again */
	prompt: string
}

export interface BankSettings {
	/** The kill switch: off stops every model call */
	aiEnabled: boolean
	/** Entities processed per day, all triggers together */
	dailyCap: number
	/** Films one game may queue */
	perGame: number
	/** Active questions after which an entity is not queued again */
	targets: Partial<Record<EntityKind, number>>
	/** Estimated dollars a calendar month (UTC) may spend; once reached, calls stop until the 1st (spend.ts) */
	monthlyBudgetUsd: number
	/** Set when the provider said the account is out of credit or over a limit: no calls before it */
	pausedUntil?: string
	/** The lowest `quality` (1–5) the check may give an emoji clue for it to be kept (emoji.ts) */
	emojiMinQuality: number
}

export const DEFAULT_SETTINGS: BankSettings = {
	aiEnabled: true,
	// 20, not 100: one batch of 100 films spent about $170 in a day (2026-12-28)
	dailyCap: 20,
	perGame: 5,
	targets: { [EntityKind.Film]: 5, [EntityKind.Saga]: 10, [EntityKind.Person]: 20 },
	monthlyBudgetUsd: 150,
	emojiMinQuality: 3,
}

export interface BankStore {
	settings(): Promise<BankSettings>
	/** Takes one of the day's slots; false once `cap` are taken. Atomic, so two workers can't both take the last one. */
	reserveDailySlot(day: string, cap: number): Promise<boolean>
	entity(id: string): Promise<EntityItem | null>
	putEntity(entity: EntityItem): Promise<void>
	run(entity: string): Promise<RunItem | null>
	putRun(run: RunItem): Promise<void>
	/** Adds a run's cost to its entity's run record and to the day's row, atomically, so concurrent runs never overwrite each other */
	recordSpend(spend: { entity: string; day: string; costUsd: number; questions: number }): Promise<void>
	/** The day rows from `from` to `to` (YYYY-MM-DD, both included), oldest first */
	days(from: string, to: string): Promise<DayItem[]>
	/** Sets or (null) clears the pause */
	setPausedUntil(until: string | null): Promise<void>
	facts(entity: string): Promise<FactItem[]>
	/**
	 * Stores a fact or a question together with its fingerprint's `hash#` item, in one transaction that
	 * fails when that fingerprint already belongs to another id: false then, and nothing is written. So
	 * the same content is never kept twice, whichever writer (pipeline, import) gets there second.
	 */
	putFact(fact: FactItem): Promise<boolean>
	questions(entity: string): Promise<Question[]>
	putQuestion(question: Question): Promise<boolean>
	/** Adds a round's counts to a stored question, atomically; its counts after, or null when there is no such question */
	addVotes(about: string, votes: VoteCounts): Promise<Pick<Question, 'shown' | 'likes' | 'dislikes' | 'wrong'> | null>
	/** Adds the votes on something the game built from TMDB (see `feedbackUpdate`) to its feedback row, atomically */
	addFeedback(kind: string, film: number, votes: VoteCounts): Promise<void>
	hideQuestion(about: string, id: string): Promise<void>
	source(key: string): Promise<SourceItem | null>
	putSource(source: SourceItem): Promise<void>
	waitingRuns(limit: number): Promise<RunItem[]>
	/** The film's recorded emoji attempts, one per variant at most */
	emojiAttempts(entity: string): Promise<EmojiAttemptItem[]>
	/** Records an attempt, replacing the variant's earlier one */
	putEmojiAttempt(attempt: EmojiAttemptItem): Promise<void>
	yearEvents(year: number): Promise<YearEventsItem | null>
	putYearEvents(item: YearEventsItem): Promise<void>
}
