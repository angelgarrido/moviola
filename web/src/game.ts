// Motor del juego. Solo lo ejecuta la pantalla: recibe órdenes (de sus propios botones o de
// los mandos), cambia el estado y avisa con una instantánea que todos los dispositivos pintan.
// No toca el DOM ni la red directamente: todo entra por `Deps`, así se puede probar entero.

import { fitsDeck } from './catalog'
import { CATEGORIES } from './categories'
import { clone } from './clone'
import { ACTED_KINDS, buildClue, CLUE_KINDS, CLUE_WEIGHTS, clueWeights, curiosityClue, emojiClue, givesYearAway, maskYear, POSTER_EFFECTS, pickWeighted, sceneClue, soundtrackClue } from './clues'
import { addBatch, paperRatio, removeStroke } from './drawing'
import { GUARDED_ACTS, situationKey } from './guard'
import {
	type BankCuriosity,
	type BankQuestion,
	type Built,
	buildLightning,
	countFilm,
	fromBank,
	LIGHTNING_QUESTIONS,
	type LightningFilm,
	perFilmCap,
	pickBank,
	textKey,
	type YearHint,
	yearHintsOf,
} from './lightning'
import { AVATARS, freshAvatar, funnyName, TEAM_COLORS } from './names'
import { firstDesign, nextDesign } from './posters'
import type {
	ActorKind,
	BankEmoji,
	Card,
	Clue,
	ClueKind,
	Command,
	Fx,
	Heist,
	LineItem,
	LogLine,
	Options,
	PerformerSecret,
	PlaceAttempt,
	PlayedQuestion,
	Snapshot,
	SoundtrackClip,
	Stroke,
	Team,
	Tmdb,
	Tone,
	TrackInfo,
} from './types'

/** «No lo sé» never costs anything: only a wrong answer or a wrong gap does, and a failed steal the most */
export const POINTS = {
	clean: 3,
	opened: 2,
	hinted: 1,
	saga: 1,
	rebound: 2,
	placed: 2,
	wrong: -1,
	misplaced: -1,
	/** A thief who places the stolen card right: less than the team in turn gets, so a steal never pays more than playing your own turn */
	stolenPlaced: 1,
	stealPenalty: -2,
	lightning: 1,
	lightningBonus: 1,
	lightningFastest: 1,
	lightningPerfect: 1,
}
export const MAX_TEAMS = 6
const TRIES_PER_TURN = 2
/** Past this, a draw replays a played movie rather than keep the screen waiting on more pages */
const REFILLS_PER_DRAW = 5
/** How many films a turn draws past one of a saga already played before it gives up and plays it */
const SAGA_REDRAWS = 5
/** Listed films a turn checks against the chosen categories (a details call each) before it draws as usual */
const LISTED_TRIES = 6
const HINT_FRAME_MS = 1000
/** The timed poster reveals itself over this long; its value drops a point every third of it */
export const POSTER_MS = 15000
/** How long a rebound stays on offer when several teams could take it. Fixed, so it ends even with «Sin límite». */
export const REBOUND_OFFER_MS = 10000
/** How long the reveal and the clapperboard wait before their button presses itself */
export const AUTO_PRESS_MS = 3000
/**
 * How long the gap a team placed in stays lit with its verdict before the game goes on. The TV's
 * «¡Fuera de sitio!» card covers the line for its first 2 s (`CARD_MS` in ui.ts), so this leaves the line in
 * view for a moment after it.
 */
export const PLACED_MS = 3500
/** Lightning round: time to answer each question, how long its answer stays up, and the round's summary */
export const LIGHTNING_ASK_MS = 15000
export const LIGHTNING_SHOW_MS = 3000
export const LIGHTNING_END_MS = 5000
/** Bank questions in a round of five; the generated ones fill the rest */
const BANK_PER_ROUND = 2
/** The most names the poster has room for, in letters */
export const MAX_CAST = 90
/** The most questions the API takes in one request of counts (`MAX_QUESTIONS` in functions/src/quiz/votes.ts) */
const VOTES_PER_REQUEST = 20
/** Fewer questions than this and the round is skipped: early in a game there may be too few films */
const LIGHTNING_MIN = 3
/**
 * «Dibújala» and «Mímica» bring their own minute, «Sin límite» or not: like the hidden poster, its value
 * drops a point every third of it. It starts once someone has taken the performance and the curtain is up.
 */
export const ACT_MS = 60000
/**
 * A drawing sends the whole snapshot to the room on every batch. The phone batches every 120 ms, but
 * only the screen can make sure a phone (a hostile one, too) never makes it publish more often than this.
 */
export const INK_EMIT_MS = 100
/** Longer than any id this game makes (`main.ts`): more is not a phone's id */
const MAX_PAD_ID = 64
/** The screens open the curtain and count 3-2-1 first: the clock waits for them */
export const POSTER_LEAD_MS = 2000
const BUSY_RETRY_MS = 100
const TRAILER_MS = 6200

export interface Deps {
	tmdb: Tmdb
	sleep: (ms: number) => Promise<void>
	random: () => number
	/** Milliseconds from any fixed point, for the timed poster's clock */
	now: () => number
	/**
	 * How long an order that changes the turn or the score (`GUARDED_ACTS`) is refused after the situation
	 * that offers it changed; see `guard.ts`. The screen sets `GUARD_MS`; without it nothing waits.
	 */
	tapGuardMs?: number
	/** Movies already played on this screen, in this game or earlier ones. A `Set` will do. */
	played: PlayedMovies
	onChange: (snapshot: Snapshot) => void
	/** A clip from the film's soundtrack, or null. Without it no turn is a soundtrack turn. */
	soundtrack?: (film: { id: number; title: string; original?: string; year: number }) => Promise<SoundtrackClip | null>
	/**
	 * The film's emoji questions from the question bank (its title, its plot, or both), each with its bank
	 * id to count its showing; empty or null when it has none. The turn picks one by weight.
	 * Without it no turn is an «Emojis» turn.
	 */
	emojis?: (film: { id: number }) => Promise<BankEmoji[] | null>
	/**
	 * The TMDB ids of the films the bank has content for, per looked-up kind. With it, an «Emojis», «Quiz»
	 * or «Curiosidades» turn draws one of them that fits the chosen categories: few films have that content, and a film
	 * drawn at random almost never does. Asked once per game, with the chosen categories, for the API's log.
	 */
	contentFilms?: (cats: number[]) => Promise<ContentFilms>
	/**
	 * The bank's questions about the film for a «Quiz» turn and its curiosities for a «Curiosidades» turn,
	 * answers included (they only ever reach the screen). Without it neither kind is played.
	 */
	turnQuestions?: (film: { id: number }) => Promise<{ quiz: BankQuestion[]; curiosities: BankCuriosity[] }>
	/**
	 * The drawn scenes («Escenas de sofá») by the TMDB id of their film: the scene's number and the hint
	 * that comes with the whole of it. Without it no turn is a scene turn.
	 */
	scenes?: ReadonlyMap<number, { scene: number; hint: string }>
	/** The question bank, for the lightning round; without it the round is all generated questions */
	bank?: QuestionBank
	/** The solo player's best score on this screen; without it a solo game keeps no record */
	soloBest?: { get(): number | null; set(score: number): void }
	/** Today, as the souvenir poster prints it; without it the poster has no date */
	today?: () => string
}

/** The films the bank lists per looked-up kind; the same shape as `ContentFilms` in functions/src/quiz/forGame.ts */
export interface ContentFilms {
	emoji: number[]
	quiz: number[]
	curiosities: number[]
}

/** The kinds a turn can draw a listed film for: those the bank lists (`Deps.contentFilms`), and the drawn scenes (`Deps.scenes`) */
type BankListedKind = keyof ContentFilms
type ListedKind = BankListedKind | 'scene'
const LISTED_KINDS: ClueKind[] = ['emoji', 'quiz', 'curiosities', 'scene']
/** The kinds whose material needs a lookup while the turn loads */
const LOOKED_UP: ClueKind[] = ['soundtrack', ...LISTED_KINDS]
/** At most one curiosity per level */
const CURIOSITY_LEVELS = 3
const MIN_CURIOSITIES = 2

/**
 * A turn's clue levels as looked up: `quiz`, the right option of a «Quiz» turn, which stays private;
 * `used`, the bank questions and texts it shows, which the game's lightning rounds must not ask again.
 * `review`: the bank content it shows, to count its showing and list it in the results; `counted` when
 * the API counted it already (a soundtrack track).
 */
interface Picked {
	levels: Clue[]
	quiz?: { answer: number }
	track?: TrackInfo
	used?: { ids: string[]; keys: string[] }
	review?: { id: string; text: string; counted?: boolean }[]
}

export interface QuestionBank {
	/** The stored questions about these films, answers included (they only ever reach the screen) */
	questions(tmdbIds: number[]): Promise<BankQuestion[]>
	/** What a game showed, once it is over */
	votes(counts: BankVoteCounts[]): void
	/** Bank questions this screen showed lately, so the next games skip them */
	recent: { has(id: string): boolean; add(id: string): void }
	/** Notable events per year, for the hint under the round's generated «¿En qué año…?»; without it, no hint */
	/** Bare strings come from a server before the fame (yearHintsOf reads both) */
	yearHints?(years: number[]): Promise<Record<number, (YearHint | string)[]>>
}

export interface BankVoteCounts {
	id: string
	film: number
	shown: number
	likes: number
	dislikes: number
	wrong: number
}

export interface PlayedMovies {
	has(id: number): boolean
	add(id: number): void
	clear(): void
	readonly size: number
}

interface Movie extends Card {
	id: number
	original: string
	poster?: string
	backdrop: string
	saga?: { id: number; name: string } | null
}

/** How many of a film's other frames the lightning round keeps, so a save stays small */
const LIGHTNING_FRAMES = 3
/** How many of a director's films to keep for «which is NOT by»: the best known, which people may have seen */
const DIRECTOR_FILMS = 8
/** How many films beyond the ones seen a lightning round loads, so its five questions can be about five films */
const EXTRA_FILMS = 12
/** How many unread pages of the chosen categories the extra films are drawn from */
const EXTRA_PAGES = 3

/**
 * A film as the lightning round needs it: from the movie and, when it loaded, its details with the cast,
 * crew, images, box office and rating. `shown` are the frames its turn used, which a «which film is this
 * frame from» must not repeat; if every frame was shown, any but the main one will do.
 */
function filmFor(movie: Movie, detail: any, shown: string[]): LightningFilm {
	const cast = Array.isArray(detail?.credits?.cast) ? detail.credits.cast : []
	const crew = Array.isArray(detail?.credits?.crew) ? detail.credits.crew : []
	const director = crew.find((p: any) => p?.job === 'Director' && typeof p.id === 'number' && typeof p.name === 'string')
	const backdrops: string[] = (detail?.images?.backdrops ?? []).filter((b: any) => !b?.iso_639_1 && typeof b?.file_path === 'string').map((b: any) => b.file_path)
	const unseen = backdrops.filter((path) => !shown.includes(path))
	const frames = (unseen.length ? unseen : backdrops.filter((path) => path !== shown[0])).slice(0, LIGHTNING_FRAMES)
	const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
	return {
		id: movie.id,
		title: movie.title,
		original: movie.original,
		year: movie.year,
		poster: movie.poster,
		cast: cast
			.filter((p: any) => typeof p?.name === 'string' && typeof p?.character === 'string')
			.slice(0, 8)
			.map((p: any) => ({ name: p.name, character: p.character, ...(typeof p.profile_path === 'string' ? { profile: p.profile_path } : {}) })),
		frames,
		revenue: number(detail?.revenue),
		rating: number(detail?.vote_average),
		votes: number(detail?.vote_count),
		...(director ? { director: { id: director.id, name: director.name } } : {}),
	}
}

/** The film's title in its own language, when TMDB gives one and it is not the title already shown */
function originalTitle(movie: Movie): string | undefined {
	const original = movie.original?.trim()
	return original && norm(original) !== norm(movie.title) ? original : undefined
}

/** Lo que la pantalla sabe del turno y nadie más debe ver hasta el final */
interface Turn {
	movie: Movie
	/** The three levels of this turn's quiz clue; null on a frame turn */
	clue: Clue[] | null
	/** A «Quiz» turn's right option: the film is known, the team answers the question. Missing in older saves. */
	quiz?: { answer: number } | null
	/** A soundtrack turn's track, shown once the question is over */
	track?: TrackInfo
	main: string
	extra: string[]
	pos: string
	tries: number
	hintUsed: boolean
	opened: boolean
	sagaHit: boolean
	/** The team in turn's clock: the poster's reveal, or the time to answer; null when untimed */
	clock: Clock | null
	/** The rebound team's or the thief's clock, with half the time to answer */
	guest: Clock | null
	/** The time to place the card on the timeline: the full time, or half for a line rebound */
	placeClock: Clock | null
	/** Puntos de película que el dueño del turno cobrará al colocar */
	ownerPoints: number
	busy: boolean
	log: LogLine[]
	/**
	 * «Dibújala» and «Mímica»: the phone performing (null until one takes it), which alone gets the title,
	 * and the drawing so far. The phone's id is the key to its sealed title, so it never goes out.
	 */
	act?: { kind: 'draw' | 'mime'; pad: string | null; ratio?: number; strokes: Stroke[] } | null
	/** The texts from the bank this turn shows when there are several, the scores when it started and who answered right or wrong, for the results. Missing in older saves. */
	shown?: string[]
	/** The turn's content came from the bank, which counts its showings itself */
	fromBank?: boolean
	/** The team whose steal guessed the film */
	thief?: number
	scores?: number[]
	answers?: Record<number, boolean>
	/** Every try at placing the card this turn, for the reveal. Missing in older saves. */
	attempts?: PlaceAttempt[]
}

/** Running since `since` (null when stopped) on top of `base`; `run` cancels a superseded tick */
interface Clock {
	total: number
	/** The hidden poster: its value drops at each third of the time */
	reveals: boolean
	base: number
	since: number | null
	run: number
	/** The curtain is open: until then nothing may start the clock but the lead-in */
	ready: boolean
	/** Typing: the team pressed «¡Para!» and answers now; nothing restarts the clock or steals */
	held: boolean
	/** Names the clock on the screens (`Snapshot.timer.id`); missing in older saves */
	id?: number
}

interface CategoryDeck {
	params: Record<string, string | number>
	minVotes: number
	pagesLeft?: number[]
	empty?: boolean
}

export const norm = (text: string | undefined) =>
	(text ?? '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '')

export const defaultOptions = (): Options => ({
	// En voz alta por defecto: es un juego de grupo, no de teclear cada uno en su móvil
	// The zoomed-in crop is the default difficulty; the whole frame is the easier choice
	cats: [0],
	weights: { ...CLUE_WEIGHTS },
	rounds: 8,
	zoom: true,
	aloud: true,
	trailer: false,
	rebound: true,
	lineRebound: true,
	steal: true,
	stealsPerTeam: 2,
	depth: 50,
	answerTime: 30,
	noShorts: true,
	lightning: 2,
})

/**
 * The values a phone may pick for each numeric setting: the ones the settings screen offers (`optionsHtml`
 * in ui.ts), so a phone can't ask for a game the TV couldn't set up.
 */
export const OPTION_CHOICES = {
	rounds: [5, 8, 12],
	answerTime: [20, 30, 45, 0],
	depth: [15, 50, 150],
	stealsPerTeam: [1, 2, 3],
	lightning: [0, 2, 3],
} satisfies Partial<Record<keyof Options, number[]>>

const SWITCHES = ['zoom', 'aloud', 'trailer', 'rebound', 'lineRebound', 'steal', 'noShorts'] as const satisfies (keyof Options)[]

/**
 * The part of a controller's settings change the screen accepts. It comes from a phone, so every value
 * is checked against what the settings screen offers and anything else is dropped: an unknown key, a
 * number the screen doesn't offer, a category that doesn't exist, or weights that turn every kind off.
 */
export function phoneOptions(change: unknown): Partial<Options> {
	if (!change || typeof change !== 'object') return {}
	const given = change as Record<string, unknown>
	const accepted: Record<string, unknown> = {}
	for (const [key, values] of Object.entries(OPTION_CHOICES)) {
		if (Object.hasOwn(given, key) && (values as unknown[]).includes(given[key])) accepted[key] = given[key]
	}
	for (const key of SWITCHES) if (typeof given[key] === 'boolean') accepted[key] = given[key]
	const { cats, weights } = given
	if (Array.isArray(cats) && cats.every((i) => Number.isInteger(i) && i >= 0 && i < CATEGORIES.length)) accepted.cats = [...new Set(cats)]
	if (Object.hasOwn(given, 'weights')) {
		const checked = clueWeights(weights)
		if (Object.values(checked).some((weight) => weight > 0)) accepted.weights = checked
	}
	return accepted as Partial<Options>
}

/** 2: clocks carry their length; saves from before the time limits are refused, not half-read */
const SAVE_VERSION = 2

/** What the screen keeps to pick the game up after a reload. Plain JSON; it never leaves that screen. */
export interface SavedGame {
	version: typeof SAVE_VERSION
	snap: Snapshot
	current: Turn | null
	/** A clock's start time means nothing on a new page: only whether it was running */
	clockRunning: boolean
	guestRunning: boolean
	placeRunning: boolean
	pool: Movie[]
	replays: Movie[]
	seen: number[]
	decks: CategoryDeck[]
	fxId: number
	frameId: number
	/** Films already seen in this game, for the lightning round; missing in older saves */
	films?: LightningFilm[]
	played?: PlayedQuestion[]
	heist?: Heist
	cast?: string
}

/** Checks the whole shape before anything is touched: a half-applied restore would leave the screen broken */
/** A clock whose value drops (the hidden poster, a performance) loses a point every third of it */
const stepOf = (clock: Clock) => clock.total / 3

const newClock = (total: number, reveals: boolean, id: number): Clock => ({ total, reveals, base: 0, since: null, run: 0, ready: false, held: false, id })

const isSavedGame = (value: unknown): value is SavedGame => {
	const saved = value as SavedGame | null
	if (!saved || saved.version !== SAVE_VERSION) return false
	if (typeof saved.snap?.phase !== 'string' || !Array.isArray(saved.snap.teams) || typeof saved.snap.v !== 'number') return false
	const turn = saved.current
	if (turn !== null && (typeof turn !== 'object' || typeof turn.movie?.title !== 'string' || !Array.isArray(turn.log))) return false
	const lists = [saved.pool, saved.replays, saved.seen, saved.decks]
	return lists.every(Array.isArray) && typeof saved.fxId === 'number' && typeof saved.frameId === 'number'
}

export class Game {
	readonly snap: Snapshot
	private current: Turn | null = null
	private pool: Movie[] = []
	/** Movies played in earlier games, kept apart so they only come back once nothing else is left */
	private replays: Movie[] = []
	private seen = new Set<number>()
	private decks: CategoryDeck[] = []
	private fxId = 0
	private pendingFx: Fx[] = []
	private frameId = 0
	/** Counts rebound offers, so a countdown only closes the offer it was started for */
	private offerId = 0
	/** Counts auto-press countdowns, so one only presses the button it was started for */
	private autoPressId = 0
	/** Names each clock, so the screens tell a new one from the one before (see `Snapshot.timer`) */
	private clockId = 0
	/** Goes up when a game is ended, so a film still on its way to the old game is dropped */
	private gameId = 0
	/**
	 * Films already seen in this game (each team's first card and every turn's film), which the lightning
	 * round asks about along with its `extraFilms`; never a film still in the deck, which could come up
	 * later with its year given away.
	 */
	private films: LightningFilm[] = []
	/** Every question of this game so far, in play order, for the results (`Snapshot.played`) */
	private played: PlayedQuestion[] = []
	/** The steal that brought the most points so far, for the souvenir poster */
	private heist: Heist | undefined
	/** Who plays, as typed on the last poster: «Jugar otra» is usually the same people */
	private cast = ''
	/** The best-known films of each director seen, by TMDB person id, fetched before a lightning round */
	private directorFilms = new Map<number, string[]>()
	/**
	 * Films of the chosen categories that are not in the game, for the next lightning round only, so its
	 * questions spread over more films than the few seen in the first rounds. Taken from a deck page the
	 * game hasn't fetched yet and marked as `seen`, so they never come up as a turn (their year would
	 * then be known). Not saved: a restored game asks about the films seen until the next round's.
	 */
	private extraFilms: LightningFilm[] = []
	/** The lightning round in course: its questions with their answers, and each team's picks and score */
	private blitz: {
		id: number
		questions: Built[]
		index: number
		askedAt: number
		picks: Map<number, { i: number; ms: number }>
		right: number[]
		ms: number[]
	} | null = null
	/**
	 * Everything from the bank shown in this game (lightning questions, a «Quiz» turn's question, curiosities,
	 * an emoji plot) or built from TMDB. `film` is its TMDB id. The counts leave once, when the results
	 * screen closes (`flushShown`).
	 */
	private bankShown = new Map<string, { film: number; counted?: boolean }>()
	private blitzId = 0
	/** Bank questions fetched for this game's films, the films already asked about, and the questions already played */
	private bankPool: BankQuestion[] = []
	private bankAsked = new Set<number>()
	private bankUsed = new Set<string>()
	/** The films' years asked for hints, and the events the bank had for them */
	private yearHints = new Map<number, YearHint[]>()
	/** The year events already shown this game, so none comes back */
	private usedYearHints = new Set<string>()
	/** The keys of every lightning question asked in this game (`Built.keys`), so none comes back in a later round */
	private lightningAsked = new Set<string>()
	/** The films and people this game's lightning rounds were about, so a later round asks about others while it can */
	private lightningAbout = new Set<string>()
	/** The TMDB collections (sagas) of the films played in this game's turns, so a game has one film of each */
	private sagasPlayed = new Set<number>()
	/** Goes up with every game, so the bank's answer for an earlier game is dropped */
	private bankGame = 0
	/** The films the bank has content for, per kind, asked for once per game (`Deps.contentFilms`) */
	private contentFilmIds: Promise<Record<BankListedKind, Set<number>>> | null = null
	/** Listed films this game found outside the chosen categories, or without what a turn needs */
	private listedRejected = new Set<number>()
	/** The buttons' situation last published, and when it changed (see `guard.ts`) */
	private situation = ''
	private situationAt = Number.NEGATIVE_INFINITY
	/** When the drawing last went out, and whether a later change is waiting for its turn (`emitInk`) */
	private inkSentAt = Number.NEGATIVE_INFINITY
	private inkWaiting = false

	constructor(
		private readonly deps: Deps,
		room: string,
	) {
		this.snap = { v: 0, room, phase: 'lobby', opts: defaultOptions(), teams: [], turn: 0, owner: 0, actor: 0, kind: 'turn' }
		this.addTeam()
		this.addTeam()
	}

	// ── Sala de espera ──────────────────────────────────────────────────────────

	addTeam() {
		const { teams } = this.snap
		if (this.snap.phase !== 'lobby' || teams.length >= MAX_TEAMS) return
		teams.push({
			id: teams.length,
			name: funnyName(
				teams.map((t) => t.name),
				this.deps.random,
			),
			color: TEAM_COLORS[teams.length % TEAM_COLORS.length],
			avatar: freshAvatar(
				teams.map((t) => t.avatar),
				this.deps.random,
			),
			score: 0,
			steals: this.snap.opts.stealsPerTeam,
			timeline: [],
			pads: 0,
		})
		this.emit()
	}

	/** «Modo solitario»: one player, so only the first team stays */
	playSolo() {
		if (this.snap.phase !== 'lobby') return
		this.snap.teams.length = 1
		this.emit()
	}

	removeLastTeam() {
		if (this.snap.phase !== 'lobby' || this.snap.teams.length <= 1) return
		this.snap.teams.pop()
		this.emit()
	}

	renameTeam(id: number, name: string) {
		const team = this.snap.teams[id]
		if (!team || !name.trim()) return
		team.name = name.trim().slice(0, 28)
		this.emit()
	}

	/** Cambia de personaje al siguiente de la lista */
	cycleAvatar(id: number) {
		const team = this.snap.teams[id]
		if (!team) return
		// The next character no other team has: two teams with the same one can't be told apart
		const taken = new Set(this.snap.teams.filter((other) => other.id !== id).map((other) => other.avatar))
		const start = AVATARS.indexOf(team.avatar)
		for (let step = 1; step < AVATARS.length; step++) {
			const next = AVATARS[(start + step) % AVATARS.length]
			if (taken.has(next)) continue
			team.avatar = next
			break
		}
		this.emit()
	}

	setOptions(change: Partial<Options>) {
		if (this.snap.phase !== 'lobby') return
		// Options saved before the weights replaced the on/off list of kinds (`clues`, `cluesKnown`) drop
		// that list: those screens start from the default weights
		const { clues, cluesKnown, weights, ...rest } = change as Partial<Options> & { clues?: unknown; cluesKnown?: unknown }
		Object.assign(this.snap.opts, rest)
		if (weights) this.snap.opts.weights = clueWeights({ ...this.snap.opts.weights, ...weights })
		this.emit()
	}

	/** Mandos conectados por equipo (lo calcula la pantalla con los saludos que recibe) */
	setPads(counts: Record<number, number>) {
		let changed = false
		for (const team of this.snap.teams) {
			const pads = counts[team.id] ?? 0
			if (team.pads !== pads) {
				team.pads = pads
				changed = true
			}
		}
		if (changed) this.emit()
	}

	get playedCount() {
		return this.deps.played.size
	}

	forgetPlayed() {
		this.deps.played.clear()
		this.emit()
	}

	// ── Reload ──────────────────────────────────────────────────────────────────

	save(): SavedGame {
		const current = this.current && clone(this.current)
		const { clock, guest, placeClock } = this.current ?? { clock: null, guest: null, placeClock: null }
		if (current?.clock && clock) current.clock = { ...current.clock, base: this.elapsed(clock), since: null }
		if (current?.guest && guest) current.guest = { ...current.guest, base: this.elapsed(guest), since: null }
		if (current?.placeClock && placeClock) current.placeClock = { ...current.placeClock, base: this.elapsed(placeClock), since: null }
		return clone({
			version: SAVE_VERSION,
			snap: { ...this.snap, fx: undefined },
			current,
			clockRunning: clock?.since != null,
			guestRunning: guest?.since != null,
			placeRunning: placeClock?.since != null,
			pool: this.pool,
			replays: this.replays,
			seen: [...this.seen],
			decks: this.decks,
			fxId: this.fxId,
			frameId: this.frameId,
			films: this.films,
			played: this.played,
			heist: this.heist,
			cast: this.cast,
		})
	}

	/**
	 * Picks up a game saved before a reload. What was in flight is settled: an unfinished moviola
	 * ends (its lower value stays), a running poster clock carries on, and a turn caught loading
	 * its movie loads one again. Returns false, and changes nothing, for anything it can't read.
	 */
	async restore(saved: unknown): Promise<boolean> {
		if (!isSavedGame(saved)) return false
		for (const key of Object.keys(this.snap)) delete (this.snap as unknown as Record<string, unknown>)[key]
		Object.assign(this.snap, saved.snap, { fx: undefined })
		this.current = saved.current
		this.pool = saved.pool
		this.replays = saved.replays
		this.seen = new Set(saved.seen)
		this.decks = saved.decks
		this.fxId = saved.fxId
		this.frameId = saved.frameId
		this.films = saved.films ?? []
		this.played = saved.played ?? []
		this.heist = saved.heist
		this.cast = saved.cast ?? ''
		this.pendingFx = []
		// A clock started after the reload must not take the id of one the screens still show
		const clocks = [saved.current?.clock, saved.current?.guest, saved.current?.placeClock]
		this.clockId = Math.max(saved.snap.timer?.id ?? 0, ...clocks.map((clock) => clock?.id ?? 0))
		// The lightning round's questions and picks died with the old page: the game goes on without the rest of it
		if (this.snap.phase === 'lightning') {
			this.snap.lightning = undefined
			this.snap.timer = undefined
			this.toNextTurn()
			return true
		}
		if (this.snap.phase === 'loading' && !this.snap.error) {
			await this.startTurn()
			return true
		}
		const turn = this.current
		if (turn) {
			turn.busy = false // a typed title's saga check died with the old page
			if (this.snap.guess?.hinting) {
				this.snap.guess.hinting = false
				this.snap.trailer = undefined
				this.showClue()
				this.refreshFlags()
				// The moviola had paused the clock: it ends here, so the clock carries on as it would have
				if (turn.clock?.ready && !turn.clock.held && this.snap.kind === 'turn') this.startClock(turn, turn.clock)
			}
			const guessing = this.snap.phase === 'guess'
			if (turn.clock && saved.clockRunning && guessing && this.snap.kind === 'turn') {
				if (turn.clock.ready) this.startClock(turn, turn.clock)
				else this.leadIn(turn)
			}
			// A performance caught in its curtain: the clock wasn't running yet, so it starts after the lead-in. Also
			// during a steal: the lead-in only marks the clock ready then, for the turn's return to its owner
			if (turn.act?.pad && turn.clock && !turn.clock.ready && guessing) this.leadIn(turn)
			if (turn.guest && saved.guestRunning && guessing && this.snap.kind !== 'turn') this.startClock(turn, turn.guest)
			if (turn.placeClock && saved.placeRunning && this.snap.phase === 'place') this.startClock(turn, turn.placeClock)
			// The verdict on a gap died with the old page: the game goes on from it at once
			if (this.snap.phase === 'place' && this.snap.place?.result) this.afterPlaced()
			// An offer's countdown died with the old page: it starts again, whole
			if (this.snap.phase === 'rebound' && this.snap.offer) this.armOffer()
		}
		// Same for the auto-press, unless a team had asked to wait
		if ((this.snap.phase === 'answer' || this.snap.phase === 'reveal' || this.snap.phase === 'pass') && !this.snap.autoPress?.paused) this.armAutoPress()
		this.emit()
		return true
	}

	/** Corrección manual del marcador desde la pantalla */
	adjustScore(id: number, delta: number) {
		const team = this.snap.teams[id]
		if (!team) return
		team.score += delta
		this.fx('score', id, signed(delta))
		this.emit()
	}

	async start() {
		const s = this.snap
		if (s.phase !== 'lobby' && s.phase !== 'end') return
		if (!s.opts.cats.length) return this.fail('Elige al menos una categoría.')
		this.flushShown()
		this.pool = []
		this.replays = []
		this.seen.clear()
		this.decks = s.opts.cats.map((i) => ({ params: CATEGORIES[i].params, minVotes: CATEGORIES[i].minVotes ?? 800 }))
		for (const team of s.teams) Object.assign(team, { score: 0, steals: s.opts.stealsPerTeam, timeline: [] })
		s.turn = 0
		s.phase = 'loading'
		s.error = undefined
		s.solo = undefined
		this.emit()
		const game = this.gameId
		this.bankPool = []
		this.bankAsked.clear()
		this.bankUsed.clear()
		this.played = []
		this.heist = undefined
		this.yearHints.clear()
		this.usedYearHints.clear()
		this.lightningAsked.clear()
		this.lightningAbout.clear()
		this.sagasPlayed.clear()
		this.contentFilmIds = null
		this.listedRejected.clear()
		this.directorFilms.clear()
		this.extraFilms = []
		this.bankGame++
		try {
			this.films = []
			for (const team of s.teams) {
				const first = await this.draw()
				team.timeline.push(toCard(first)) // each team starts with one card on its timeline
				this.films.push({ id: first.id, title: first.title, original: first.original, year: first.year, poster: first.poster, cast: [] })
			}
		} catch (error) {
			if (this.gameId !== game) return
			s.phase = 'lobby'
			return this.fail(messageOf(error))
		}
		if (this.gameId !== game) return
		await this.startTurn()
	}

	/** From the end of a game, or from the middle of one when the screen ends it */
	backToLobby() {
		this.flushShown()
		this.current = null
		this.blitz = null
		this.gameId++
		Object.assign(this.snap, {
			phase: 'lobby',
			frame: undefined,
			clue: undefined,
			timer: undefined,
			unveil: undefined,
			guess: undefined,
			offer: undefined,
			place: undefined,
			solution: undefined,
			reveal: undefined,
			trailer: undefined,
			error: undefined,
			autoPress: undefined,
			lightning: undefined,
		})
		this.emit()
	}

	// ── Órdenes ─────────────────────────────────────────────────────────────────

	/**
	 * Orden de un equipo, venga de un mando o de los botones de la pantalla. `pad`: the phone it came
	 * from, which only the performer's orders need; the screen's own buttons have none.
	 */
	async command(teamId: number, cmd: Command, pad?: string): Promise<void> {
		const s = this.snap
		const turn = this.current
		// The id comes from a phone: `s.teams['constructor']` would find something, so only integers count
		if (!Number.isInteger(teamId) || !s.teams[teamId]) return
		if (cmd.a === 'rename') {
			// The name arrives from a phone: only text, and only while the teams are being set up
			if (s.phase === 'lobby' && typeof cmd.name === 'string') this.renameTeam(teamId, cmd.name)
			return
		}
		if (cmd.a === 'avatar') {
			if (s.phase === 'lobby') this.cycleAvatar(teamId)
			return
		}
		// A tap meant for the button that was there a moment ago, from this phone or a teammate's
		if (GUARDED_ACTS.includes(cmd.a) && this.deps.now() - this.situationAt < (this.deps.tapGuardMs ?? 0)) return
		if (cmd.a === 'opts' || cmd.a === 'start') {
			// Any team's controller may set up and start the game, as the screen's own buttons do; only in the lobby
			if (s.phase !== 'lobby') return
			if (cmd.a === 'start') return this.start()
			const change = phoneOptions(cmd.change)
			if (Object.keys(change).length) this.setOptions(change)
			return
		}
		// A «next» meant for another phase is a repeat or a late tap: the phase it was for is over
		if (cmd.a === 'next' && cmd.at !== undefined && cmd.at !== s.phase) return
		if (cmd.a === 'again' || cmd.a === 'setup') {
			// With the game over nobody has the turn, so any team's controller may do what the screen's buttons do
			if (s.phase !== 'end') return
			return cmd.a === 'again' ? this.start() : this.backToLobby()
		}
		if (cmd.a === 'cast' || cmd.a === 'poster') {
			if (!s.souvenir) return
			return cmd.a === 'cast' ? this.setCast(cmd.text) : this.changePoster()
		}
		if (s.phase === 'lightning') return cmd.a === 'pick' ? this.pick(teamId, cmd.i) : cmd.a === 'next' ? this.skipLightningWait() : undefined
		if (s.phase === 'rebound') return cmd.a === 'rebound' ? this.takeRebound(teamId) : undefined
		if ((s.phase === 'answer' || s.phase === 'reveal' || s.phase === 'pass') && cmd.a === 'wait') return this.holdAutoPress()
		// Only the team about to place moves on (in solo that is the player): rivals can't rush the card
		if (s.phase === 'answer' && cmd.a === 'next') return teamId === s.owner ? this.afterAnswer() : undefined
		if (s.phase === 'reveal' && cmd.a === 'next') return this.next()
		if (s.phase === 'pass' && cmd.a === 'ready' && teamId === s.actor) return this.startTurn()
		if (s.phase === 'loading' && cmd.a === 'ready' && s.error) return this.startTurn() // reintento tras un error
		// While the gap just placed in shows its verdict, the line takes nothing more
		if (s.phase === 'place' && s.place?.result) return
		if (s.phase === 'place' && cmd.a === 'aim' && teamId === s.actor) return this.aim(cmd.i)
		if (s.phase === 'place' && cmd.a === 'slot' && teamId === s.actor) return this.place(cmd.i)
		if (s.phase === 'place' && cmd.a === 'skip' && teamId === s.actor) return this.skipPlace()
		if (s.phase !== 'guess' || !turn || !s.guess || turn.busy || s.guess.hinting) return
		if (cmd.a === 'perform' || cmd.a === 'stroke' || cmd.a === 'undo' || cmd.a === 'clear') return this.performerCommand(teamId, cmd, pad)

		// A «Quiz» turn is always answered with an option on the team's own controls, also aloud: the pick
		// is final, so there is no «¡Lo sé!», nothing to uncover and no verdict to give
		if (turn.quiz && (cmd.a === 'know' || cmd.a === 'uncover' || cmd.a === 'judge')) return
		// Voice mode: the answering team never uncovers or judges its own answer; a rival does
		if (cmd.a === 'uncover') return this.isRival(teamId) && s.guess.claimed && !s.guess.answer ? this.uncover() : undefined
		if (cmd.a === 'judge') return this.isRival(teamId) && s.guess.answer ? this.judge(cmd.v) : undefined
		if (cmd.a === 'steal') return this.steal(teamId)
		if (teamId !== s.actor) return
		// Before anyone draws or acts there is nothing to answer from, only «No lo sé»
		if (turn.act && !turn.act.pad && s.kind === 'turn' && cmd.a !== 'giveup') return
		if (s.guess.claimed) return // after «¡Lo sé!» only the rival's verdict can follow
		switch (cmd.a) {
			case 'guess':
				if (s.opts.aloud || turn.quiz) return
				return this.isExact(cmd) ? this.onCorrect() : this.onWrong(cmd)
			case 'pick':
				if (!turn.quiz || !Number.isInteger(cmd.i) || cmd.i < 0 || cmd.i >= this.quizOptions()) return
				return this.quizAnswered(cmd.i === turn.quiz.answer, true)
			case 'giveup':
				return this.onWrong(null)
			case 'hint':
				return s.kind === 'turn' && s.guess.canHint ? this.hint() : undefined
			case 'open':
				return s.kind === 'turn' && s.guess.canOpen ? this.openFrame() : undefined
			case 'know':
				if (s.opts.aloud) return this.claim()
				// Typing: on a timed poster «¡Para!» only stops the clock, then the team types
				if (turn.clock?.reveals && turn.clock.since != null) {
					turn.clock.held = true
					this.stopClock(turn, turn.clock)
					return this.emit()
				}
				return
		}
	}

	// ── Turno ───────────────────────────────────────────────────────────────────

	private async startTurn() {
		const s = this.snap
		this.current = null
		Object.assign(s, {
			phase: 'loading',
			owner: s.turn % s.teams.length,
			kind: 'turn',
			frame: undefined,
			clue: undefined,
			timer: undefined,
			unveil: undefined,
			guess: undefined,
			place: undefined,
			solution: undefined,
			reveal: undefined,
			trailer: undefined,
			error: undefined,
			autoPress: undefined,
		})
		s.actor = s.owner
		this.emit()
		const game = this.gameId
		try {
			// Only awaited for a turn that rolls a listed kind: a plain draw keeps its timing
			const kind = this.rollListedKind()
			const listed = kind ? await this.drawListedFilm(kind) : null
			const { movie, main, extra, detail } = listed ?? (await this.drawOutsidePlayedSagas())
			const picked = (listed && kind && (await this.lookUp(kind, movie, detail))) || (await this.lookUpClue(detail, movie))
			const r = this.deps.random
			// The hidden poster is a race against the clock, hidden a different way each turn
			const levels = picked?.levels ?? null
			const effect = levels?.[0].kind === 'poster' ? POSTER_EFFECTS[Math.floor(r() * POSTER_EFFECTS.length)] : undefined
			const clue = effect ? levels!.map((level) => ({ ...level, effect })) : levels
			const acted = levels?.[0].kind === 'draw' || levels?.[0].kind === 'mime' ? levels[0].kind : null
			// The poster brings its own 15 seconds and a performance its minute; any other kind gets the time chosen in the lobby
			const answerMs = (s.opts.answerTime ?? 0) * 1000
			const clock = effect ? newClock(POSTER_MS, true, ++this.clockId) : acted ? newClock(ACT_MS, true, ++this.clockId) : answerMs ? newClock(answerMs, false, ++this.clockId) : null
			if (this.gameId !== game) return
			for (const id of picked?.used?.ids ?? []) this.bankUsed.add(id)
			for (const key of picked?.used?.keys ?? []) this.lightningAsked.add(key)
			for (const { id, counted } of picked?.review ?? []) this.bankShown.set(id, { film: movie.id, counted })
			this.films.push(filmFor(movie, detail, [main, ...extra]))
			if (this.lightningAfter(s.turn)) {
				this.fetchBank()
				this.fetchDirectors()
				this.fetchExtraFilms()
			}
			this.current = {
				movie,
				clue,
				quiz: picked?.quiz ?? null,
				track: picked?.track,
				main,
				extra,
				pos: `${15 + r() * 70}% ${15 + r() * 70}%`,
				tries: 0,
				hintUsed: false,
				opened: false,
				sagaHit: false,
				clock,
				guest: null,
				placeClock: null,
				ownerPoints: 0,
				busy: false,
				log: [],
				fromBank: !!picked?.review?.length,
				shown: picked?.review && picked.review.length > 1 ? picked.review.map((item) => item.text) : undefined,
				scores: s.teams.map((team) => team.score),
				answers: {},
				attempts: [],
				act: acted ? { kind: acted, pad: null, strokes: [] } : null,
			}
		} catch (error) {
			if (this.gameId !== game) return
			return this.fail(messageOf(error))
		}
		s.phase = 'guess'
		this.showClue()
		this.setGuess('', TRIES_PER_TURN)
		// A performance's clock waits for its performer (see `performerCommand`)
		if (this.current.clock && !this.current.act) this.leadIn(this.current)
		this.emit()
	}

	/**
	 * The phone performing this turn and what it is to perform, for the screen to seal for that phone
	 * alone (`Snapshot.secret`); null when there is nothing secret to send. Only while the film can
	 * still be guessed: from the end of the question on, the title is public anyway.
	 */
	performer(): ({ pad: string } & PerformerSecret) | null {
		const turn = this.current
		if (this.snap.phase !== 'guess' || !turn?.act?.pad) return null
		return { pad: turn.act.pad, turn: this.snap.turn, title: turn.movie.title, ...(turn.movie.original ? { original: turn.movie.original } : {}) }
	}

	/**
	 * «Dibujo yo» / «Actúo yo» and the drawing. Taking the performance needs a phone of the team in turn
	 * (the TV is in everyone's view) and nobody else performing yet; it starts the clock. The drawing then
	 * comes only from that phone, and only while the clock runs: not before the curtain, not once the team
	 * says it knows, not while a rival steals or rebounds.
	 */
	private performerCommand(teamId: number, cmd: Extract<Command, { a: 'perform' | 'stroke' | 'undo' | 'clear' }>, pad: string | undefined) {
		const s = this.snap
		const turn = this.current!
		const act = turn.act
		if (!act || typeof pad !== 'string' || !pad || pad.length > MAX_PAD_ID) return
		if (cmd.a === 'perform') {
			if (act.pad !== null || teamId !== s.owner || s.kind !== 'turn') return
			act.pad = pad
			if (act.kind === 'draw') act.ratio = paperRatio(cmd.ratio)
			this.showClue()
			this.refreshFlags()
			this.leadIn(turn)
			return this.emit()
		}
		if (pad !== act.pad || act.kind !== 'draw' || s.kind !== 'turn' || turn.clock?.since == null) return
		const changed = cmd.a === 'stroke' ? addBatch(act.strokes, cmd) : cmd.a === 'undo' ? removeStroke(act.strokes, cmd.id) : act.strokes.splice(0).length > 0
		if (!changed) return
		this.showClue()
		this.emitInk()
	}

	/** At most one snapshot per `INK_EMIT_MS` for the drawing: changes in between go out together */
	private emitInk() {
		if (this.inkWaiting) return
		const wait = this.inkSentAt + INK_EMIT_MS - this.deps.now()
		if (wait <= 0) {
			this.inkSentAt = this.deps.now()
			return this.emit()
		}
		this.inkWaiting = true
		const turn = this.current
		void this.deps.sleep(wait).then(() => {
			this.inkWaiting = false
			if (this.current !== turn) return // the turn moved on, and its own changes went out already
			this.inkSentAt = this.deps.now()
			this.emit()
		})
	}

	private isExact(cmd: { id: number; title: string }) {
		const movie = this.current!.movie
		const title = norm(cmd.title) // mismo título cuenta como acierto (remakes, ediciones duplicadas)
		return cmd.id === movie.id || title === norm(movie.title) || title === norm(movie.original)
	}

	/** Valor de acertar ahora, según las ayudas ya usadas */
	private filmValue() {
		const turn = this.current!
		return turn.hintUsed ? POINTS.hinted : turn.opened ? POINTS.opened : POINTS.clean
	}

	private onCorrect() {
		const s = this.snap
		const turn = this.current!
		const actor = s.teams[s.actor]
		this.fx('correct', actor.id)
		if (s.kind === 'steal') {
			turn.thief = actor.id
			this.award(actor, this.filmValue())
			this.log(`¡Robo! ${actor.name} la adivina y se queda la película.`, 'good')
			return this.endQuestion({ team: actor.id, kind: 'stealLine' })
		}
		if (s.kind === 'rebound') {
			this.award(actor, POINTS.rebound)
			this.log(`¡Rebote! ${actor.name} la adivina: +${POINTS.rebound}.`, 'good')
		} else {
			turn.ownerPoints = this.filmValue()
			this.log(`${actor.name} acierta la película: +${turn.ownerPoints}.`, 'good')
		}
		this.endQuestion({ team: s.owner, kind: 'turn' })
	}

	/**
	 * A wrong answer: a typed title (`guess`), or one said aloud and judged wrong by a rival
	 * (`judgedWrong`). With neither, it is «No lo sé» / «Paso», which costs nothing except for a thief.
	 */
	private async onWrong(guess: { id: number; title: string } | null, judgedWrong = false) {
		const s = this.snap
		const turn = this.current!
		if (turn.quiz) return this.quizAnswered(false, judgedWrong)
		const actor = s.teams[s.actor]
		const revealed = !!s.guess!.answer
		const answered = !!guess || judgedWrong
		// A rebound team or a thief that types another film of the saga: the saga point and no penalty,
		// the same as «Solo la saga» gives them in voice mode
		if (guess && s.kind !== 'turn' && (await this.isSameSaga(guess.id))) {
			if (this.current !== turn) return
			this.award(actor, POINTS.saga)
			this.log(`«${guess.title}» es de la misma saga: ${actor.name} se lleva +${POINTS.saga}.`, 'good')
			if (s.kind === 'rebound') return this.endQuestion(null)
			return this.backToOwner(`${actor.name} acierta la saga. Sigue ${s.teams[s.owner].name}.`)
		}
		if (this.current !== turn) return
		if (answered || s.kind === 'steal') this.fx('wrong', actor.id)

		if (s.kind === 'steal') {
			this.award(actor, POINTS.stealPenalty)
			this.log(`Robo fallido de ${actor.name}: ${POINTS.stealPenalty}.`, 'bad')
			if (revealed) return this.endQuestion(null) // con el título a la vista ya nadie puede adivinar
			return this.backToOwner(`Robo fallido de ${actor.name}. Sigue ${s.teams[s.owner].name}.`)
		}
		if (s.kind === 'rebound') {
			if (answered) this.award(actor, POINTS.wrong)
			this.log(answered ? `${actor.name} tampoco la acierta: ${POINTS.wrong}.` : `${actor.name} pasa.`, answered ? 'bad' : 'info')
			return this.endQuestion(null)
		}

		turn.tries++
		if (guess && (await this.isSameSaga(guess.id))) turn.sagaHit = true
		if (this.current !== turn) return
		const outOfTries = !guess || revealed || turn.tries >= TRIES_PER_TURN
		if (outOfTries) return this.ownerMisses(guess?.title, revealed, answered)
		this.setGuess(turn.sagaHit ? `Casi: «${guess.title}» es de la misma saga. Punto de saga asegurado; queda un intento.` : `No es «${guess.title}». Queda un intento.`, TRIES_PER_TURN - turn.tries)
		this.emit()
	}

	/**
	 * A «Quiz» turn ends with the team's one answer: right is worth the clean 3, anything else 0, since
	 * the question was never about guessing the film. No rebound and no steal: the film is known, so they
	 * would only hand the same question, its answer now out, to another team. The card is placed as usual.
	 * `answered`: an answer was given (picked or judged), not «No lo sé» or the clock.
	 */
	private quizAnswered(right: boolean, answered: boolean) {
		const s = this.snap
		const turn = this.current!
		const owner = s.teams[s.owner]
		const clue = turn.clue![0] as Extract<Clue, { kind: 'quiz' }>
		const answer = clue.options[turn.quiz!.answer]
		turn.clue = [{ ...clue, answer: turn.quiz!.answer }]
		this.showClue()
		turn.ownerPoints = right ? POINTS.clean : 0
		if (right || answered) {
			this.fx(right ? 'correct' : 'wrong', owner.id)
			this.verdict(owner.id, right, POINTS.clean)
		}
		if (right) this.log(`${owner.name} acierta la pregunta («${answer}»): +${POINTS.clean}.`, 'good')
		else this.log(`${answered ? `${owner.name} falla la pregunta` : `${owner.name} no la sabe`}: era «${answer}».`, answered ? 'bad' : 'info')
		this.endQuestion(right ? { team: s.owner, kind: 'turn' } : null)
	}

	/** How many options this turn's «Quiz» question has */
	private quizOptions() {
		const clue = this.current?.clue?.[0]
		return clue?.kind === 'quiz' ? clue.options.length : 0
	}

	/** `answered`: the team ran out by answering wrong (−1), not by saying «No lo sé» (0) */
	private ownerMisses(title: string | undefined, revealed: boolean, answered: boolean) {
		const s = this.snap
		const turn = this.current!
		this.stopClock(turn, turn.clock) // its time is over, whatever comes next
		const owner = s.teams[s.owner]
		turn.ownerPoints = turn.sagaHit ? POINTS.saga : 0
		const what = title ? `${owner.name} falla («${title}»)` : answered ? `${owner.name} falla` : `${owner.name} no la sabe`
		if (turn.sagaHit) this.log(`${what}, pero acierta la saga: +${POINTS.saga}.`, 'good')
		else if (answered) this.log(`${what}: ${POINTS.wrong}.`, 'bad')
		else this.log(`${what}.`, 'info')
		if (answered && !turn.sagaHit) this.award(owner, POINTS.wrong)
		if (!s.opts.rebound || s.teams.length < 2 || revealed) return this.endQuestion(null)
		if (this.severalRivals()) return this.offerRebound('rebound', s.owner)
		this.giveFilmRebound(this.nextTeam(s.owner))
	}

	/** After a steal that did not take the film, with the title still hidden: the team in turn carries on */
	private backToOwner(msg: string) {
		const s = this.snap
		const turn = this.current!
		this.setActor(s.owner, 'turn')
		this.setGuess(msg, TRIES_PER_TURN - turn.tries)
		this.endGuestClock(turn)
		// The team in turn carries on against its clock, once the curtain is open
		if (turn.clock?.ready && !turn.clock.held) this.startClock(turn, turn.clock)
		this.emit()
	}

	// ── The turn's shell ────────────────────────────────────────────────────────
	// Every regular turn goes through the same steps, whatever its kind: the clue is presented and its
	// clock starts (`startTurn`); a team answers (a title, a pick, «¡Lo sé!» judged, «No lo sé» or the
	// clock), with steals and rebounds in between; the question ends (`endQuestion`); the card is placed
	// on a fresh clock (`toPlace`) and scored (`place`); then the reveal. A kind only plugs in how it
	// presents, which answers count and what they score: `endQuestion` is the only way out of the
	// question, so no kind can leave a clock running or skip showing the film.

	/**
	 * The question is over: every guessing clock stops at once and the film is out (`solution`). A team
	 * that got it right places it straight away; otherwise the room first sees «Era esta película», which
	 * goes on by itself, as the reveal does, unless a team asks to wait.
	 */
	private endQuestion(guessed: { team: number; kind: ActorKind } | null) {
		const s = this.snap
		const turn = this.current!
		this.stopClock(turn, turn.clock) // typing the right title doesn't need «¡Para!» first
		this.endGuestClock(turn)
		s.timer = undefined
		s.guess = undefined
		s.trailer = undefined
		const { movie } = turn
		s.solution = { title: movie.title, original: originalTitle(movie), poster: movie.poster, ...(turn.track ? { track: turn.track } : {}) }
		if (guessed) return this.toPlace(guessed.team, guessed.kind)
		// A «Quiz» turn showed the film all along, and its right option is on screen now: no card to add
		if (turn.quiz) return this.toPlace(s.owner, 'turn')
		s.phase = 'answer'
		this.setActor(s.owner, 'turn')
		this.armAutoPress()
		this.emit()
	}

	/** «Continuar» on «Era esta película», or its countdown: the team in turn places the card */
	private afterAnswer() {
		this.autoPressId++
		this.toPlace(this.snap.owner, 'turn')
	}

	// ── Rebounds ────────────────────────────────────────────────────────────────
	// A rebound goes to one team, once. With a single rival it passes on by itself. With several,
	// it is offered: the first team to ask gets it, and if nobody asks in time there is none.

	private severalRivals() {
		return this.snap.teams.length > 2
	}

	private giveFilmRebound(teamId: number) {
		const s = this.snap
		const rebounder = s.teams[teamId]
		s.phase = 'guess'
		this.setActor(rebounder.id, 'rebound')
		this.fx('rebound', rebounder.id, '¡Rebote!')
		this.setGuess(`${rebounder.name}: un intento para llevaros ${POINTS.rebound} puntos.`, 1)
		this.startGuestClock(this.current!)
		this.emit()
	}

	private giveLineRebound(teamId: number) {
		this.fx('rebound', teamId, '¡Rebote!')
		this.toPlace(teamId, 'lineRebound')
	}

	private offerRebound(kind: 'rebound' | 'lineRebound', from: number) {
		const s = this.snap
		s.phase = 'rebound'
		s.guess = undefined
		s.place = undefined
		s.trailer = undefined
		// The title is public once the guessing is over, which a line rebound always is
		s.offer = kind === 'lineRebound' ? { kind, from, title: this.current!.movie.title } : { kind, from }
		this.armOffer()
		this.emit()
	}

	/** Starts the offer's countdown. A newer offer, or a team taking this one, leaves the old timer behind. */
	private armOffer() {
		const turn = this.current!
		const id = ++this.offerId
		this.snap.timer = { total: REBOUND_OFFER_MS, elapsed: 0, running: true, id: ++this.clockId }
		void this.deps.sleep(REBOUND_OFFER_MS).then(() => {
			if (this.current === turn && this.offerId === id && this.snap.phase === 'rebound') this.nobodyTakesRebound()
		})
	}

	private closeOffer() {
		const offer = this.snap.offer!
		this.offerId++
		this.snap.offer = undefined
		this.snap.timer = undefined
		return offer
	}

	private takeRebound(teamId: number) {
		const s = this.snap
		if (!s.offer || teamId === s.offer.from) return
		const { kind } = this.closeOffer()
		if (kind === 'rebound') this.giveFilmRebound(teamId)
		else this.giveLineRebound(teamId)
	}

	private nobodyTakesRebound() {
		const { kind } = this.closeOffer()
		this.log('Nadie pide el rebote.', 'info')
		if (kind === 'rebound') this.endQuestion(null)
		else this.reveal()
	}

	private steal(teamId: number) {
		const s = this.snap
		const thief = s.teams[teamId]
		if (!s.guess!.stealable || teamId === s.actor || thief.steals < 1) return
		thief.steals--
		this.setActor(teamId, 'steal')
		this.fx('steal', teamId, '¡Robo!')
		const turn = this.current!
		this.stopClock(turn, turn.clock) // the thief answers at the value it stole it at
		this.setGuess(`${thief.name} roba el turno: un intento. Si falla, ${POINTS.stealPenalty}.`, 1)
		this.startGuestClock(turn)
		this.emit()
	}

	private async isSameSaga(movieId: number) {
		const turn = this.current!
		if (!turn.movie.saga) return false
		turn.busy = true
		try {
			const detail = await this.deps.tmdb(`/movie/${movieId}`, { language: 'es-ES' })
			return detail.belongs_to_collection?.id === turn.movie.saga.id
		} catch {
			return false
		} finally {
			turn.busy = false
		}
	}

	// ── Ayudas ──────────────────────────────────────────────────────────────────

	private openFrame() {
		const turn = this.current!
		turn.opened = true
		this.showClue()
		this.setGuess(`${turn.clue ? 'Más pista' : 'Plano abierto'}: acertar ahora vale ${POINTS.opened}.`, this.snap.guess!.triesLeft)
		this.emit()
	}

	/** La moviola: 5 segundos de tráiler o una ráfaga de fotogramas a imagen completa */
	private async hint() {
		const s = this.snap
		const turn = this.current!
		turn.hintUsed = true
		if (turn.clue) {
			// A quiz clue has no moviola to play: its easiest level simply appears
			this.showClue()
			this.setGuess(`Última pista: acertar ahora vale ${POINTS.hinted}.`, s.guess!.triesLeft)
			return this.emit()
		}
		this.setGuess(`Moviola en marcha… acertar ahora vale ${POINTS.hinted}.`, s.guess!.triesLeft, true)
		this.stopClock(turn, turn.clock) // nobody can answer while it plays, so those seconds don't count
		this.emit()

		const trailer = s.opts.trailer ? await this.findTrailer(turn.movie.id) : null
		if (this.current !== turn) return
		if (trailer) {
			s.trailer = { key: trailer, start: 20 + Math.floor(this.deps.random() * 60) } // evita logos iniciales y el rótulo final
			this.emit()
			await this.deps.sleep(TRAILER_MS)
			if (this.current !== turn) return
			s.trailer = undefined
		} else {
			for (const path of turn.extra.length ? turn.extra : [turn.main]) {
				s.frame = { path, zoomed: false, pos: turn.pos, n: ++this.frameId }
				this.emit()
				await this.deps.sleep(turn.extra.length ? HINT_FRAME_MS : 5 * HINT_FRAME_MS)
				if (this.current !== turn) return
			}
		}
		this.showMainFrame()
		this.setGuess(`Se acabó la pista: acertar ahora vale ${POINTS.hinted}.`, s.guess!.triesLeft)
		if (turn.clock?.ready && !turn.clock.held) this.startClock(turn, turn.clock)
		this.emit()
	}

	private async findTrailer(movieId: number): Promise<string | null> {
		try {
			const data = await this.deps.tmdb(`/movie/${movieId}/videos`, { language: 'es-ES', include_video_language: 'es,en,null' })
			const videos = (data.results ?? []).filter((v: any) => v.site === 'YouTube' && v.key)
			return (videos.find((v: any) => v.type === 'Trailer') ?? videos.find((v: any) => v.type === 'Teaser'))?.key ?? null
		} catch {
			return null
		}
	}

	// ── Voz alta ────────────────────────────────────────────────────────────────

	/** Any team but the one answering; with a single team there is nobody else, so it judges itself */
	private isRival(teamId: number) {
		return teamId !== this.snap.actor || this.snap.teams.length === 1
	}

	private claim() {
		const s = this.snap
		this.stopActiveClock(this.current!)
		s.guess!.claimed = true
		this.refreshFlags()
		this.fx('know', s.actor)
		this.emit()
	}

	private uncover() {
		const s = this.snap
		const { movie } = this.current!
		s.guess!.answer = { title: movie.title, original: originalTitle(movie), saga: movie.saga?.name }
		this.fx('uncover', s.actor, movie.title) // the title is public from here on
		this.emit()
	}

	private judge(verdict: 'right' | 'wrong' | 'saga') {
		const s = this.snap
		const turn = this.current!
		if (verdict === 'right') return this.onCorrect()
		if (verdict === 'wrong') return this.onWrong(null, true)
		// The saga point needs a movie that has a saga; anything else, such as a verdict from an older
		// pad, is ignored rather than counted as a fail
		if (verdict !== 'saga' || !turn.movie.saga) return
		if (s.kind === 'turn') {
			turn.sagaHit = true
			return this.onWrong(null) // the title is out, so this ends the guessing with the saga point
		}
		// A rebound team or a thief: the saga point and no penalty, and with the title out the team in turn places
		const actor = s.teams[s.actor]
		this.award(actor, POINTS.saga)
		this.log(`${actor.name} acierta la saga: +${POINTS.saga}.`, 'good')
		return this.endQuestion(null)
	}

	// ── Clocks ──────────────────────────────────────────────────────────────────
	// The team in turn's clock is the hidden poster's reveal or the time to answer; the rebound team
	// and a thief get a guest clock with half the time. `timer` is whichever is counting now, for the
	// bar and the ticking; `unveil` is how far the poster has revealed itself, which outlives its clock.

	private elapsed(clock: Clock) {
		return Math.min(clock.total, clock.base + (clock.since == null ? 0 : this.deps.now() - clock.since))
	}

	private showClock(clock: Clock) {
		const state = { total: clock.total, elapsed: this.elapsed(clock), running: clock.since != null, id: clock.id ?? 0 }
		this.snap.timer = state
		if (clock.reveals) this.snap.unveil = { ...state }
	}

	/** Shows the clock full and starts it once the curtain is open */
	private leadIn(turn: Turn) {
		const clock = turn.clock!
		this.showClock(clock)
		void this.deps.sleep(POSTER_LEAD_MS).then(() => {
			const s = this.snap
			clock.ready = true
			// Not if the turn moved on, or a team already claimed or stole it during the countdown
			// Nor during a moviola: it starts the clock itself when it ends
			if (this.current !== turn || s.phase !== 'guess' || s.kind !== 'turn' || s.guess?.claimed || s.guess?.hinting || clock.run > 0) return
			this.startClock(turn, clock)
			this.emit()
		})
	}

	private startClock(turn: Turn, clock: Clock) {
		if (clock.since != null) return
		if (clock.base >= clock.total) {
			// It ran out while stopped, e.g. a steal landed just after the deadline: time is up now
			void Promise.resolve().then(() => {
				const s = this.snap
				if (this.current === turn && s.phase === 'guess' && (clock === turn.clock) === (s.kind === 'turn')) void this.timeUp(turn, clock)
			})
			return
		}
		clock.since = this.deps.now()
		this.showClock(clock)
		void this.tickClock(turn, clock, ++clock.run)
	}

	private stopClock(turn: Turn, clock: Clock | null) {
		if (!clock || clock.since == null) return
		clock.base = this.elapsed(clock)
		clock.since = null
		clock.run++ // the pending tick wakes up to a newer run and stops
		this.showClock(clock)
		if (!clock.reveals) return
		// The poster's value follows the time on its clock, even when its tick is running late
		turn.opened = clock.base >= stepOf(clock)
		turn.hintUsed = clock.base >= 2 * stepOf(clock)
		this.showClue()
		if (this.snap.guess) this.refreshFlags()
	}

	/** Whoever is answering now: the team in turn, or the rebound team or thief */
	private stopActiveClock(turn: Turn) {
		this.stopClock(turn, this.snap.kind === 'turn' ? turn.clock : turn.guest)
	}

	/** Half the time to answer for the rebound team or a thief; none with «Sin límite» */
	private startGuestClock(turn: Turn) {
		this.endGuestClock(turn)
		const ms = (this.snap.opts.answerTime ?? 0) * 500
		if (!ms) {
			this.snap.timer = undefined
			return
		}
		turn.guest = { ...newClock(ms, false, ++this.clockId), ready: true }
		this.startClock(turn, turn.guest)
	}

	private endGuestClock(turn: Turn) {
		if (turn.guest) {
			turn.guest.since = null
			turn.guest.run++
		}
		turn.guest = null
		this.snap.timer = turn.clock ? { total: turn.clock.total, elapsed: this.elapsed(turn.clock), running: turn.clock.since != null, id: turn.clock.id ?? 0 } : undefined
	}

	/** Wakes when time is up, and on the hidden poster (or a performance) at each step too: its value drops 3 → 2 → 1 */
	private async tickClock(turn: Turn, clock: Clock, run: number) {
		for (;;) {
			const before = this.elapsed(clock)
			const due = clock.reveals ? Math.min(clock.total, (Math.floor(before / stepOf(clock)) + 1) * stepOf(clock)) : clock.total
			await this.deps.sleep(due - before)
			const placing = clock === turn.placeClock
			if (this.current !== turn || clock.run !== run || this.snap.phase !== (placing ? 'place' : 'guess')) return
			// A guessing clock only counts while its team is the one answering
			if (!placing && (clock === turn.clock) !== (this.snap.kind === 'turn')) return
			// A typed title is being checked: let that answer land before time can run out
			if (turn.busy) {
				await this.deps.sleep(BUSY_RETRY_MS)
				continue
			}
			const now = this.elapsed(clock)
			if (now < due) continue // woke early: sleep the rest
			if (now >= clock.total) return this.timeUp(turn, clock)
			turn.opened = now >= stepOf(clock)
			turn.hintUsed = now >= 2 * stepOf(clock)
			this.showClue()
			this.showClock(clock)
			this.refreshFlags()
			this.emit()
		}
	}

	/**
	 * Nobody answered in time: for the team in turn it is «No lo sé», for a rebound «Paso», and a
	 * thief fails its steal. After the poster, whoever comes next sees all of it.
	 */
	private timeUp(turn: Turn, clock: Clock) {
		this.stopClock(turn, clock)
		if (clock === turn.placeClock) return this.skipPlace() // «No lo sé» on the timeline
		if (clock.reveals) {
			turn.opened = true
			turn.hintUsed = true
			this.showClue()
		}
		return this.onWrong(null)
	}

	// ── Línea de tiempo ─────────────────────────────────────────────────────────

	/** Placing, on a fresh clock: once the question is over (see `endQuestion`), or a line rebound */
	private toPlace(teamId: number, kind: ActorKind) {
		const s = this.snap
		const turn = this.current!
		s.phase = 'place'
		s.autoPress = undefined
		this.setActor(teamId, kind)
		const { log } = this.current!
		const last = log[log.length - 1]
		const help =
			kind === 'stealLine'
				? `Colocadla en vuestra línea: +${POINTS.stolenPlaced} si encaja, ${POINTS.stealPenalty} si no. «No lo sé» no resta.`
				: kind === 'lineRebound'
					? `Rebote de línea: si encaja en la vuestra, os la quedáis y +${POINTS.placed}. Fallar no resta.`
					: `Colocadla en vuestra línea de tiempo por año de estreno: +${POINTS.placed} si encaja, ${POINTS.misplaced} si no. «No lo sé» no resta.`
		// The guessing is over, so the title can be said; the year is what the timeline is about
		s.place = { msg: last?.text ?? '', tone: last?.tone ?? 'info', help, line: lineItems(s.teams[teamId].timeline), title: turn.movie.title }
		this.startPlaceClock(turn, kind)
		this.emit()
	}

	/** The time chosen for answering, or half for a line rebound; nothing with «Sin límite» */
	private startPlaceClock(turn: Turn, kind: ActorKind) {
		this.endPlaceClock(turn)
		const ms = (this.snap.opts.answerTime ?? 0) * (kind === 'lineRebound' ? 500 : 1000)
		if (!ms) return
		turn.placeClock = { ...newClock(ms, false, ++this.clockId), ready: true }
		this.startClock(turn, turn.placeClock)
	}

	private endPlaceClock(turn: Turn) {
		if (turn.placeClock) {
			turn.placeClock.since = null
			turn.placeClock.run++
		}
		turn.placeClock = null
		this.snap.timer = undefined
	}

	private aim(slot: number) {
		const place = this.snap.place!
		if (place.aim === slot) return // a mashed button shouldn't republish the snapshot
		if (!place.line.some((item) => 'slot' in item && item.slot === slot)) return // only gaps on offer
		place.aim = slot
		this.emit()
	}

	private place(slot: number) {
		const s = this.snap
		const turn = this.current!
		const team = s.teams[s.actor]
		// Only a gap the line offers: the number comes from a phone, and anything else (null, 0.5, a gap
		// between two cards of the same year) would count as a fit and put the card out of order
		if (!s.place!.line.some((item) => 'slot' in item && item.slot === slot)) return
		this.endPlaceClock(turn)
		const year = turn.movie.year
		const before = team.timeline[slot - 1]
		const after = team.timeline[slot]
		const fits = (!before || before.year <= year) && (!after || year <= after.year)
		this.recordAttempt(turn, team, slot, fits)
		// Named in the log, so the next team (on a line rebound) and the reveal can see where it went
		const gap = lineItems(team.timeline).find((item) => 'slot' in item && item.slot === slot)
		const where = gap && 'label' in gap ? `${team.name} la pone ${gap.label.charAt(0).toLowerCase()}${gap.label.slice(1)}` : team.name
		if (s.kind === 'turn') {
			this.award(team, turn.ownerPoints + (fits ? POINTS.placed : POINTS.misplaced))
			this.log(fits ? `${where}: bien, +${POINTS.placed} y se la queda.` : `${where}: mal, ${POINTS.misplaced}.`, fits ? 'good' : 'bad')
		} else if (s.kind === 'stealLine') {
			this.award(team, fits ? POINTS.stolenPlaced : POINTS.stealPenalty)
			this.log(fits ? `${where}: bien, +${POINTS.stolenPlaced}.` : `${where}: mal, ${POINTS.stealPenalty}.`, fits ? 'good' : 'bad')
		} else {
			if (fits) this.award(team, POINTS.placed)
			this.log(fits ? `Rebote de línea: ${where}, se la queda, +${POINTS.placed}.` : `Rebote de línea: ${where}, tampoco encaja.`, fits ? 'good' : 'bad')
		}
		this.fx(fits ? 'placed' : 'misplaced', team.id)
		// The gap stays lit with its verdict for a moment, so the room sees where the card went
		const result = { slot, ok: fits }
		const said = turn.log[turn.log.length - 1]
		s.place = { ...s.place!, msg: said.text, tone: said.tone, aim: slot, result }
		this.emit()
		void this.deps.sleep(PLACED_MS).then(() => {
			if (this.current !== turn || s.phase !== 'place' || s.place?.result !== result) return
			this.afterPlaced()
		})
	}

	/**
	 * The verdict on the gap is over: a card that fits joins the line (only now, since the line carries
	 * the year) and the reveal follows; one that doesn't rebounds as usual
	 */
	private afterPlaced() {
		const s = this.snap
		const turn = this.current!
		const team = s.teams[s.actor]
		const { slot, ok } = s.place!.result!
		if (!ok) return this.missedLine(team.id)
		team.timeline.splice(slot, 0, toCard(turn.movie))
		this.reveal()
	}

	/** A try at placing the card, with the line as it was, for the reveal */
	private recordAttempt(turn: Turn, team: Team, slot: number | null, ok: boolean) {
		turn.attempts ??= []
		turn.attempts.push({ team: team.id, line: clone(team.timeline), slot, ok })
	}

	/** «No lo sé» on the timeline: no points for the gap, but the line rebounds as after a wrong one */
	private skipPlace() {
		const s = this.snap
		const team = s.teams[s.actor]
		this.endPlaceClock(this.current!)
		this.recordAttempt(this.current!, team, null, false)
		if (s.kind === 'turn') this.award(team, this.current!.ownerPoints) // the movie points are still earned
		this.log(`${team.name} no la coloca.`, 'info')
		this.missedLine(team.id)
	}

	/** The card didn't go in: the next team may try it on its own line, once */
	private missedLine(teamId: number) {
		const s = this.snap
		const canRebound = s.kind !== 'lineRebound' && s.opts.lineRebound && s.teams.length > 1
		if (!canRebound) return this.reveal()
		if (this.severalRivals()) return this.offerRebound('lineRebound', teamId)
		this.giveLineRebound(this.nextTeam(teamId))
	}

	private reveal() {
		const s = this.snap
		const { movie, main, pos, log } = this.current!
		this.recordTurn(this.current!)
		s.phase = 'reveal'
		s.place = undefined
		s.solution = undefined
		s.timer = undefined
		s.actor = s.owner
		s.kind = 'turn'
		s.clue = undefined
		s.frame = { path: main, zoomed: false, pos, n: ++this.frameId }
		const { attempts } = this.current!
		s.reveal = { title: movie.title, original: originalTitle(movie), year: movie.year, poster: movie.poster, saga: movie.saga?.name, log, last: s.turn + 1 >= s.opts.rounds * s.teams.length, attempts }
		this.armAutoPress()
		this.emit()
	}

	private next() {
		const s = this.snap
		s.turn++
		if (s.turn >= s.opts.rounds * s.teams.length) {
			Object.assign(s, { phase: 'end', frame: undefined, clue: undefined, reveal: undefined, autoPress: undefined })
			s.played = structuredClone(this.played)
			const { heist, cast } = this
			s.souvenir = { design: firstDesign(s.teams, heist, this.deps.random), date: this.deps.today?.() ?? '', cast, ...(heist ? { heist } : {}) }
			this.current = null
			this.keepSoloBest()
			this.fx('end')
			return this.emit()
		}
		const every = s.opts.lightning ?? 0
		if (every > 0 && s.turn % (every * s.teams.length) === 0) return this.startLightning()
		this.toNextTurn()
	}

	/** The clapperboard of the next turn, or the turn itself with a single team */
	private toNextTurn() {
		const s = this.snap
		if (s.teams.length < 2) return void this.startTurn()
		Object.assign(s, { phase: 'pass', owner: s.turn % s.teams.length, kind: 'turn', frame: undefined, clue: undefined, reveal: undefined })
		s.actor = s.owner
		this.current = null
		this.armAutoPress()
		this.emit()
	}

	// ── Ronda relámpago ─────────────────────────────────────────────────────────

	/** A solo game ends against the player's best on this screen, the only rival there is */
	private keepSoloBest() {
		const store = this.deps.soloBest
		if (!store || this.snap.teams.length !== 1) return
		const score = this.snap.teams[0].score
		const before = store.get()
		const record = before === null || score > before
		if (record) store.set(score)
		this.snap.solo = { best: record ? score : before, record }
	}

	/** Whether a lightning round comes right after turn `turn` (the same rule as `next`) */
	private lightningAfter(turn: number) {
		const s = this.snap
		const every = s.opts.lightning ?? 0
		const next = turn + 1
		return every > 0 && next < s.opts.rounds * s.teams.length && next % (every * s.teams.length) === 0
	}

	/**
	 * Asks the bank about the films seen so far and not asked about yet, during the turn before a round,
	 * so the answer is in by the time the round starts. Never waited for: a slow or failed bank only
	 * means a round of generated questions.
	 */
	private fetchBank(films = this.films) {
		const bank = this.deps.bank
		const ids = [...new Set(films.flatMap((film) => (film.id && !this.bankAsked.has(film.id) ? [film.id] : [])))]
		if (!bank || !ids.length) return
		for (const id of ids) this.bankAsked.add(id)
		const game = this.bankGame
		bank.questions(ids).then(
			(questions) => {
				if (this.bankGame !== game || !Array.isArray(questions)) return
				this.bankPool.push(...questions.filter((q) => ids.includes(q?.film)))
			},
			() => {},
		)
		this.fetchYearHints(films)
	}

	/** The events of the films' years not asked yet, like the bank: never waited for, a failure only means no hint */
	private fetchYearHints(films: LightningFilm[]) {
		const bank = this.deps.bank
		const years = [...new Set(films.map((film) => film.year))].filter((year) => year > 0 && !this.yearHints.has(year))
		if (!bank?.yearHints || !years.length) return
		for (const year of years) this.yearHints.set(year, [])
		const game = this.bankGame
		bank.yearHints(years).then(
			(found) => {
				if (this.bankGame !== game || !found) return
				for (const year of years) if (Array.isArray(found[year])) this.yearHints.set(year, yearHintsOf(found[year]))
			},
			() => {},
		)
	}

	/**
	 * Asks TMDB for the other films of the directors seen so far, for «which is NOT by», during the turn
	 * before a round, like the bank. Once per director and game; a failure only leaves that kind out.
	 */
	private fetchDirectors() {
		const game = this.bankGame
		for (const film of this.films) {
			const id = film.director?.id
			if (!id || this.directorFilms.has(id)) continue
			this.directorFilms.set(id, [])
			this.deps.tmdb(`/person/${id}/movie_credits`, { language: 'es-ES' }).then(
				(credits: any) => {
					if (this.bankGame !== game) return
					const crew: any[] = Array.isArray(credits?.crew) ? credits.crew : []
					const titles = crew
						.filter((c) => c?.job === 'Director' && typeof c.title === 'string' && c.release_date)
						.sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0)) // the best known first, so people may know them
						.slice(0, DIRECTOR_FILMS)
						.map((c) => c.title as string)
					this.directorFilms.set(id, titles)
				},
				() => {},
			)
		}
	}

	/**
	 * Loads up to `EXTRA_FILMS` films for the next round (`extraFilms`), during the turn before it, like
	 * the bank: drawn at random from a few pages of the chosen categories' decks not fetched yet, and each film's details
	 * (the call a turn makes, so the cache keeps it), then the bank's questions about them. Never waited
	 * for: a failure only means a round about the films seen.
	 */
	private fetchExtraFilms() {
		const random = this.deps.random
		this.extraFilms = []
		// Up to `EXTRA_PAGES` unread pages, drawn from every chosen category's, so the films spread over the
		// catalogue rather than one page of neighbours by vote count. Only read, not taken: the deck still
		// fetches those pages later, and skips the films marked seen here.
		const unread = this.decks.flatMap((deck) => (deck.pagesLeft ?? []).map((page) => ({ deck, page })))
		if (!unread.length) return
		const pages = shuffle(unread, random).slice(0, EXTRA_PAGES)
		const game = this.bankGame
		const loadOne = async (movie: Movie) => {
			const detail = await this.deps.tmdb(`/movie/${movie.id}`, { language: 'es-ES', append_to_response: 'images,credits', include_image_language: 'null' })
			return filmFor(movie, detail, [movie.backdrop])
		}
		const load = async () => {
			const read = await Promise.allSettled(pages.map(({ deck, page }) => this.deps.tmdb('/discover/movie', { ...this.discoverParams(deck), page })))
			if (this.bankGame !== game) return
			const results = read.flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value?.results) ? r.value.results : []))
			const ids = new Set<number>()
			const fresh = results.filter((m: any) => Number.isInteger(m?.id) && m.release_date && m.backdrop_path && !this.seen.has(m.id) && !ids.has(m.id) && ids.add(m.id))
			const chosen: Movie[] = shuffle(fresh, random)
				.slice(0, EXTRA_FILMS)
				.map((m: any) => ({ id: m.id, title: m.title, original: m.original_title, year: Number(m.release_date.slice(0, 4)), poster: m.poster_path ?? undefined, backdrop: m.backdrop_path }))
			// Marked at once, before the details come back: a refill meanwhile must not put them in the deck
			for (const movie of chosen) this.seen.add(movie.id)
			const loaded = await Promise.allSettled(chosen.map(loadOne))
			if (this.bankGame !== game) return
			this.extraFilms = loaded.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
			this.fetchBank(this.extraFilms)
		}
		load().catch(() => {})
	}

	/** Up to two bank questions about films seen in this game, by weight; none played in this game or lately on this screen */
	private bankRound(perFilm: Map<string, number>): Built[] {
		const recent = this.deps.bank?.recent
		const candidates = pickBank(this.bankPool, this.bankPool.length, (id) => this.bankUsed.has(id) || !!recent?.has(id), this.deps.random)
		const out: Built[] = []
		// A film with many bank questions would otherwise take both places: first one per film, then any
		const films = this.roundFilms()
		for (const [pass, most] of [1, perFilmCap(films.length)].entries()) {
			for (const q of candidates) {
				if (out.length >= BANK_PER_ROUND) break
				const film = films.find((f) => f.id === q.film)
				// The first pass also leaves out the films earlier rounds were about
				const before = pass === 0 && this.lightningAbout.has(film?.title ?? '')
				if (!film || before || (perFilm.get(film.title) ?? 0) >= most || out.some((built) => built.question.bank === q.id)) continue
				const built = fromBank(q, film, this.deps.random, films, this.usedYearHints)
				// The bank may keep the same question twice under different ids, or one the game asked already
				if (!built || built.keys.some((key) => this.lightningAsked.has(key))) continue
				for (const key of built.keys) this.lightningAsked.add(key)
				countFilm(perFilm, built.film)
				out.push(built)
				if (built.film) this.lightningAbout.add(built.film)
			}
		}
		return out
	}

	/** The films a round may ask about: those seen in this game and the round's extra ones */
	private roundFilms() {
		return [...this.films, ...this.extraFilms]
	}

	private startLightning() {
		// The round's questions about each film, the bank's and the generated ones, so no film takes it
		const perFilm = new Map<string, number>()
		const bank = this.bankRound(perFilm)
		const generated = buildLightning(this.roundFilms(), this.deps.random, {
			count: LIGHTNING_QUESTIONS - bank.length,
			directorFilms: this.directorFilms,
			asked: this.lightningAsked,
			before: this.lightningAbout,
			perFilm,
			yearHints: this.yearHints,
			usedHints: this.usedYearHints,
		})
		const questions = shuffle([...bank, ...generated], this.deps.random)
		if (questions.length < LIGHTNING_MIN) return this.toNextTurn()
		const teams = this.snap.teams.length
		this.current = null
		this.blitz = { id: ++this.blitzId, questions, index: 0, askedAt: 0, picks: new Map(), right: Array(teams).fill(0), ms: Array(teams).fill(0) }
		Object.assign(this.snap, { frame: undefined, clue: undefined, reveal: undefined, autoPress: undefined })
		this.askLightning()
	}

	private askLightning() {
		const blitz = this.blitz!
		const { id, index } = blitz
		blitz.picks = new Map()
		blitz.askedAt = this.deps.now()
		const { question } = blitz.questions[index]
		const banked = question.bank
		if (banked) {
			const film = this.bankPool.find((q) => q.id === banked)!.film
			this.bankShown.set(banked, { film })
			this.bankUsed.add(banked)
			this.deps.bank?.recent.add(banked)
		}
		Object.assign(this.snap, { phase: 'lightning', timer: { total: LIGHTNING_ASK_MS, elapsed: 0, running: true, id: ++this.clockId }, autoPress: undefined })
		this.snap.lightning = { index, total: blitz.questions.length, question: blitz.questions[index].question, answered: [] }
		this.emit()
		void this.deps.sleep(LIGHTNING_ASK_MS).then(() => {
			if (this.blitz?.id === id && this.blitz.index === index && !this.snap.lightning?.reveal) this.revealLightning()
		})
	}

	private pick(teamId: number, choice: number) {
		const blitz = this.blitz
		const l = this.snap.lightning
		if (!blitz || !l || l.reveal || l.done || !Number.isInteger(choice) || choice < 0 || choice >= l.question.options.length) return
		if (blitz.picks.has(teamId)) return // one answer per team and question
		blitz.picks.set(teamId, { i: choice, ms: this.deps.now() - blitz.askedAt })
		l.answered = [...l.answered, teamId]
		if (blitz.picks.size >= this.snap.teams.length) return this.revealLightning()
		this.emit()
	}

	private revealLightning() {
		const blitz = this.blitz!
		const { id, index } = blitz
		const answer = blitz.questions[index].answer
		const right: number[] = []
		// Speed over the round counts every question: one not answered costs the whole time
		for (const team of this.snap.teams) blitz.ms[team.id] += blitz.picks.get(team.id)?.ms ?? LIGHTNING_ASK_MS
		for (const [teamId, pick] of blitz.picks) {
			if (pick.i !== answer) continue
			right.push(teamId)
			blitz.right[teamId]++
			this.award(this.snap.teams[teamId], POINTS.lightning)
		}
		// The TV's check or cross for every team that answered, now that the answers are judged
		for (const [teamId, pick] of [...blitz.picks].sort(([a], [b]) => a - b)) this.verdict(teamId, pick.i === answer, POINTS.lightning)
		// Who chose what, only now: while asked, a team could copy another's answer
		const picks = this.snap.teams.map((team) => blitz.picks.get(team.id)?.i ?? null)
		this.snap.lightning!.reveal = { answer, right: right.sort((a, b) => a - b), picks }
		this.recordLightning(blitz.questions[index])
		this.snap.timer = undefined
		const wait = LIGHTNING_SHOW_MS
		// The phones draw this countdown on their «Siguiente», which skips it (`skipLightningWait`)
		this.snap.autoPress = { total: wait, paused: false }
		this.emit()
		void this.deps.sleep(wait).then(() => {
			if (this.blitz?.id === id && this.blitz.index === index && !this.snap.lightning?.done) this.afterReveal()
		})
	}

	/** From a revealed answer to the next question, or to the summary after the last one */
	private afterReveal() {
		const blitz = this.blitz!
		if (blitz.index + 1 < blitz.questions.length) {
			blitz.index++
			this.askLightning()
		} else this.endLightning()
	}

	/**
	 * «Siguiente» from any team: the revealed answer or the summary moves on now instead of after its
	 * wait. The waits check the question and the round, so the one skipped does nothing when it ends.
	 */
	private skipLightningWait() {
		const l = this.snap.lightning
		if (!this.blitz || !l) return
		if (l.done) return this.closeLightning()
		if (l.reveal) this.afterReveal()
	}

	/** The summary goes and the game carries on */
	private closeLightning() {
		this.blitz = null
		this.snap.lightning = undefined
		this.snap.autoPress = undefined
		this.toNextTurn()
	}

	/**
	 * Two bonuses: one for the most right answers, one for the fastest round among teams that got any
	 * right. Each goes to a single team; a tie gives it to nobody. A player alone would always take both,
	 * so solo has neither: instead, a perfect round (every question right) earns one point.
	 */
	private endLightning() {
		const blitz = this.blitz!
		const id = blitz.id
		const only = (scores: number[], best: number) => {
			const leaders = scores.flatMap((score, teamId) => (score === best ? [teamId] : []))
			return leaders.length === 1 ? leaders[0] : null
		}
		const best = Math.max(...blitz.right)
		const bonus = best > 0 ? only(blitz.right, best) : null
		const scorers = blitz.ms.map((ms, teamId) => (blitz.right[teamId] > 0 ? ms : Infinity))
		const quickest = Math.min(...scorers)
		const fastest = Number.isFinite(quickest) ? only(scorers, quickest) : null
		const solo = this.snap.teams.length === 1
		const perfect = solo && blitz.right[0] === blitz.questions.length
		if (perfect) this.award(this.snap.teams[0], POINTS.lightningPerfect)
		if (bonus !== null && !solo) this.award(this.snap.teams[bonus], POINTS.lightningBonus)
		if (fastest !== null && !solo) this.award(this.snap.teams[fastest], POINTS.lightningFastest)
		this.snap.lightning!.done = solo ? { right: [...blitz.right], bonus: null, fastest: null, perfect } : { right: [...blitz.right], bonus, fastest }
		const wait = LIGHTNING_END_MS
		this.snap.autoPress = { total: wait, paused: false }
		this.emit()
		void this.deps.sleep(wait).then(() => {
			if (this.blitz?.id === id) this.closeLightning()
		})
	}

	/** Who played, typed on a phone while the poster shows it: text only, on one line and no longer than it has room for */
	private setCast(text: unknown) {
		if (typeof text !== 'string') return
		this.cast = text.replace(/\s+/g, ' ').trimStart().slice(0, MAX_CAST)
		this.snap.souvenir!.cast = this.cast
		this.emit()
	}

	private changePoster() {
		const souvenir = this.snap.souvenir!
		souvenir.design = nextDesign(souvenir.design, this.snap.teams, souvenir.heist)
		this.emit()
	}

	/** Once per game, when the results close (or the game is ended early): what it showed, so the bank can vary it */
	private flushShown() {
		const counts = [...this.bankShown].map(([id, { film, counted }]) => ({ id, film, shown: counted ? 0 : 1, likes: 0, dislikes: 0, wrong: 0 }))
		this.bankShown.clear()
		this.snap.played = undefined
		this.snap.souvenir = undefined
		for (let from = 0; from < counts.length; from += VOTES_PER_REQUEST) this.deps.bank?.votes(counts.slice(from, from + VOTES_PER_REQUEST))
	}

	/**
	 * Presses the reveal's or the clapperboard's button after a short wait: the room watches the TV and
	 * forgets the phone. Pressing the button, or a newer countdown, leaves this one behind.
	 */
	private armAutoPress() {
		const s = this.snap
		const id = ++this.autoPressId
		const { phase, turn } = s
		s.autoPress = { total: AUTO_PRESS_MS, paused: false }
		void this.deps.sleep(AUTO_PRESS_MS).then(() => {
			if (this.autoPressId !== id || s.phase !== phase || s.turn !== turn || s.autoPress?.paused !== false) return
			if (phase === 'answer') this.afterAnswer()
			else if (phase === 'reveal') this.next()
			else void this.startTurn()
		})
	}

	/** A team isn't ready: the countdown stops, and only the button goes on */
	private holdAutoPress() {
		const auto = this.snap.autoPress
		if (!auto || auto.paused) return
		this.autoPressId++
		auto.paused = true
		this.emit()
	}

	// ── Mazo ────────────────────────────────────────────────────────────────────

	/** Añade al mazo una página de películas conocidas de cada categoría elegida */
	private async refill() {
		const { tmdb, random } = this.deps
		for (const deck of shuffle(
			this.decks.filter((d) => !d.empty),
			random,
		)) {
			const base = this.discoverParams(deck)
			if (!deck.pagesLeft) {
				const first = await tmdb('/discover/movie', { ...base, page: 1 })
				if (!first.total_results) {
					deck.empty = true
					continue
				}
				deck.pagesLeft = shuffle(
					Array.from({ length: Math.min(first.total_pages || 1, this.snap.opts.depth) }, (_, i) => i + 1),
					random,
				)
			}
			const pages = this.decks.length > 1 ? 1 : 2
			for (let n = 0; n < pages && deck.pagesLeft.length; n++) {
				const data = await tmdb('/discover/movie', { ...base, page: deck.pagesLeft.pop()! })
				for (const m of data.results ?? []) {
					if (!m.backdrop_path || !m.release_date || this.seen.has(m.id)) continue
					this.seen.add(m.id)
					const movie = { id: m.id, title: m.title, original: m.original_title, year: Number(m.release_date.slice(0, 4)), poster: m.poster_path ?? undefined, backdrop: m.backdrop_path }
					;(this.deps.played.has(m.id) ? this.replays : this.pool).push(movie)
				}
			}
			if (!deck.pagesLeft.length) deck.empty = true
		}
		shuffle(this.pool, random)
		shuffle(this.replays, random)
	}

	/** The /discover/movie parameters of a deck's pages, but the page */
	private discoverParams(deck: CategoryDeck) {
		return {
			language: 'es-ES',
			include_adult: false,
			sort_by: 'vote_count.desc',
			'vote_count.gte': deck.minVotes,
			// Missing counts as on: a game saved before the option existed should leave shorts out too
			...(this.snap.opts.noShorts !== false ? { 'with_runtime.gte': 30 } : {}),
			...deck.params,
		}
	}

	private async draw(): Promise<Movie> {
		// A page can bring only played movies, so keep fetching: up to a few pages while a replay is
		// available, and for as long as it takes when there is nothing at all to show
		for (let refills = 0; this.pool.length < 2 && this.decks.some((d) => !d.empty); refills++) {
			if (refills >= REFILLS_PER_DRAW && this.pool.length + this.replays.length > 0) break
			await this.refill()
		}
		const movie = this.pool.pop() ?? this.replays.pop()
		if (!movie) throw new Error(this.seen.size ? 'Se han acabado las películas de estas categorías.' : 'No hay películas suficientes en las categorías elegidas.')
		this.deps.played.add(movie.id)
		return movie
	}

	/**
	 * A film and its frames, drawing again while it belongs to a collection already played in this game:
	 * a page of the most voted films can bring a whole saga («Jungla de cristal» 1 to 5). The collection
	 * is only known from the details, so each redraw costs a details call; after a few the film plays anyway.
	 * Only the turns' films count: the first cards are drawn without their details.
	 */
	private async drawOutsidePlayedSagas() {
		for (let redraws = 0; ; redraws++) {
			const movie = await this.draw()
			const frames = await this.loadFrames(movie)
			const saga = movie.saga?.id
			if (saga !== undefined && this.sagasPlayed.has(saga) && redraws < SAGA_REDRAWS) {
				this.replays.unshift(movie) // not lost: it comes back, last of all, once nothing else is left
				continue
			}
			if (saga !== undefined) this.sagasPlayed.add(saga)
			return { movie, ...frames }
		}
	}

	/** The kinds in play: those whose weight isn't 0, and a performance only when someone can perform it */
	private chosenKinds(): ClueKind[] {
		return CLUE_KINDS.map((kind) => kind.id).filter((kind) => this.snap.opts.weights[kind] > 0 && (!ACTED_KINDS.includes(kind) || this.canPerform()))
	}

	/** A performer needs a phone in the team in turn, and someone else in the room to guess: never solo */
	private canPerform() {
		const s = this.snap
		return s.teams.length > 1 && (s.teams[s.owner]?.pads ?? 0) > 0
	}

	/** Whether this screen can look up a kind's material: the looked-up kinds need their `Deps` */
	private canLookUp(kind: ClueKind) {
		if (kind === 'soundtrack') return !!this.deps.soundtrack
		if (kind === 'emoji') return !!this.deps.emojis
		if (kind === 'quiz' || kind === 'curiosities') return !!this.deps.turnQuestions
		if (kind === 'scene') return !!this.deps.scenes
		return true
	}

	/**
	 * The listed kind this turn rolls, so it draws a film from the pool that the bank has that content
	 * for; null to draw as usual. The kind is rolled with the same weights as the clue itself, so each
	 * comes up as often as it would if every film had its content. Only for the kinds this screen has a list for.
	 */
	private rollListedKind(): ListedKind | null {
		const chosen = this.chosenKinds()
		const listed = (kind: ClueKind) => LISTED_KINDS.includes(kind) && this.canLookUp(kind) && (kind === 'scene' || !!this.deps.contentFilms)
		if (!chosen.some(listed)) return null
		const kind = pickWeighted(chosen, (k) => this.snap.opts.weights[k], this.deps.random())
		return listed(kind) ? (kind as ListedKind) : null
	}

	/**
	 * A film for a listed kind, drawn uniformly from every film listed for it that belongs to the
	 * chosen categories, wherever it sits in the catalog. Before, only the films in the pool (the one or
	 * two pages fetched so far) could be drawn, so a game kept landing on the few listed films those pages
	 * held. Never a film this game played; one played in earlier games only when no other is left. Whether
	 * a film fits the categories is only known from its details, the call a turn makes anyway, so a film
	 * that doesn't is remembered for the game; after a few misses the turn draws as usual.
	 */
	private async drawListedFilm(kind: ListedKind) {
		const listed = kind === 'scene' ? [...this.deps.scenes!.keys()] : await this.bankFilms(kind)
		const inGame = new Set(this.films.map((film) => film.id))
		const open = listed.filter((id) => !inGame.has(id) && !this.listedRejected.has(id))
		const unplayed = open.filter((id) => !this.deps.played.has(id))
		const candidates = unplayed.length ? unplayed : open
		for (let tries = 0; tries < LISTED_TRIES && candidates.length; tries++) {
			const [id] = candidates.splice(Math.floor(this.deps.random() * candidates.length), 1)
			const drawn = await this.takeListed(id)
			if (drawn) return drawn
			this.listedRejected.add(id)
		}
		return null
	}

	/** The films the bank lists for a kind, asked for once per game */
	private async bankFilms(kind: BankListedKind): Promise<number[]> {
		const empty = () => ({ emoji: new Set<number>(), quiz: new Set<number>(), curiosities: new Set<number>() })
		const ids = (list: unknown) => new Set(Array.isArray(list) ? list.filter((id): id is number => Number.isInteger(id)) : [])
		this.contentFilmIds ??= this.deps.contentFilms!(this.snap.opts.cats).then(
			(films) => ({ emoji: ids(films?.emoji), quiz: ids(films?.quiz), curiosities: ids(films?.curiosities) }),
			() => {
				// Not kept: a later turn asks again
				this.contentFilmIds = null
				return empty()
			},
		)
		return [...(await this.contentFilmIds)[kind]]
	}

	/** A listed film with its frames when it fits the chosen categories and no saga this game played; null when not */
	private async takeListed(id: number) {
		const fetched = this.pool.find((movie) => movie.id === id) ?? this.replays.find((movie) => movie.id === id)
		let detail: any
		try {
			detail = await this.detailsOf(id)
		} catch {
			return null
		}
		const year = Number(String(detail?.release_date ?? '').slice(0, 4))
		const movie: Movie | null =
			fetched ??
			(detail?.backdrop_path && year && detail.title
				? { id, title: detail.title, original: detail.original_title, year, poster: detail.poster_path ?? undefined, backdrop: detail.backdrop_path }
				: null)
		if (!movie) return null
		// A film read from a chosen category's page belongs to it, whatever its details say
		const fits = this.seen.has(id) || this.decks.some((deck) => fitsDeck(detail, deck, this.snap.opts.noShorts !== false) === true)
		if (!fits) return null
		const frames = await this.loadFrames(movie, detail)
		const saga = movie.saga?.id
		if (saga !== undefined && this.sagasPlayed.has(saga)) return null
		if (saga !== undefined) this.sagasPlayed.add(saga)
		this.pool = this.pool.filter((other) => other.id !== id)
		this.replays = this.replays.filter((other) => other.id !== id)
		// Marked seen, so a page fetched later doesn't put it back in the deck
		this.seen.add(id)
		this.deps.played.add(id)
		return { movie, ...frames }
	}

	/** A film's details with its images and credits: the one call a turn makes for its film */
	private detailsOf(id: number) {
		return this.deps.tmdb(`/movie/${id}`, { language: 'es-ES', append_to_response: 'images,credits', include_image_language: 'null' })
	}

	/** Ficha (para la saga) e imágenes en una llamada. Solo fotogramas sin texto. */
	private async loadFrames(movie: Movie, known?: unknown) {
		let paths: string[] = []
		let detail: any
		try {
			// The credits come along for the quiz clues, in the same call
			detail = known ?? (await this.detailsOf(movie.id))
			paths = (detail.images?.backdrops ?? []).filter((b: any) => !b.iso_639_1).map((b: any) => b.file_path)
			const collection = detail.belongs_to_collection
			movie.saga = collection ? { id: collection.id, name: collection.name } : null
		} catch {
			// sin ficha seguimos con el fotograma principal
		}
		// El fotograma principal de TMDB suele ser el más icónico: se evita si hay alternativas
		const alternatives = paths.filter((p) => p !== movie.backdrop)
		if (alternatives.length >= 2) paths = alternatives
		if (!paths.length) paths = [movie.backdrop]
		shuffle(paths, this.deps.random)
		return { main: paths[0], extra: paths.slice(1, 6), detail }
	}

	/**
	 * One of the chosen clue kinds that this film has material for; a null clue means the frame. The
	 * looked-up kinds come back without their levels: whether there is any is only known after a lookup.
	 */
	private pickClue(detail: unknown, movie: Movie, without: ClueKind[] = []): { kind: ClueKind; clue: Clue[] | null } {
		const kinds = this.chosenKinds()
		const chosen = kinds.length ? kinds : ['frame' as const]
		const options: { kind: ClueKind; clue: Clue[] | null }[] = []
		for (const kind of chosen) {
			if (without.includes(kind)) continue
			if (LOOKED_UP.includes(kind)) {
				if (this.canLookUp(kind)) options.push({ kind, clue: null })
				continue
			}
			const clue = kind === 'frame' ? null : ACTED_KINDS.includes(kind) ? [actClue(kind as 'draw' | 'mime', null)] : buildClue(kind, detail, movie)
			if (kind === 'frame' || clue) options.push({ kind, clue })
		}
		// With nothing to choose from there is no draw, so a frames-only game uses no extra randomness
		if (options.length < 2) return options[0] ?? { kind: 'frame', clue: null }
		return pickWeighted(options, (option) => this.snap.opts.weights[option.kind], this.deps.random())
	}

	/**
	 * The turn's clue levels, or null for the frame. The looked-up kinds need a lookup; when one finds
	 * nothing the draw is made again without it, so a miss can still land on another looked-up kind.
	 * Before, the redraw took the other one without its lookup, which showed a frame: a game with only
	 * those kinds then never played them on a film missing the first.
	 */
	private async lookUpClue(detail: unknown, movie: Movie): Promise<Picked | null> {
		const missed: ClueKind[] = []
		for (;;) {
			const { kind, clue } = this.pickClue(detail, movie, missed)
			if (!LOOKED_UP.includes(kind)) return clue && { levels: clue }
			const picked = await this.lookUp(kind, movie, detail)
			if (picked) return picked
			missed.push(kind)
		}
	}

	/** A looked-up kind's levels for this film, or null when there is nothing for it or the lookup fails */
	private async lookUp(kind: ClueKind, movie: Movie, detail: unknown): Promise<Picked | null> {
		try {
			if (kind === 'soundtrack') {
				const clip = await this.deps.soundtrack!({ id: movie.id, title: movie.title, original: movie.original, year: movie.year })
				if (!clip) return null
				const review = clip.question ? [{ id: clip.question, text: `Banda sonora${clip.composer ? ` (${clip.composer})` : ''}`, counted: true }] : []
				return { levels: soundtrackClue(clip, detail, movie), review, ...(clip.track ? { track: clip.track } : {}) }
			}
			if (kind === 'emoji') {
				const found = await this.deps.emojis!({ id: movie.id })
				const fit = (Array.isArray(found) ? found : []).filter((e) => typeof e?.emojis === 'string' && (e.variant === 'title' || e.variant === 'plot'))
				// One of the film's variants by weight (its votes), as every bank question is drawn
				const [plot] = pickBank(fit, 1, () => false, this.deps.random)
				return plot ? { levels: emojiClue(plot.emojis, plot.variant, detail), review: [{ id: plot.id, text: plot.emojis }] } : null
			}
			if (kind === 'scene') {
				const found = this.deps.scenes!.get(movie.id)
				return found ? { levels: sceneClue(found.scene, found.hint) } : null
			}
			const found = await this.deps.turnQuestions!({ id: movie.id })
			return kind === 'quiz' ? this.quizLevels(movie, found?.quiz) : this.curiosityLevels(movie, detail, found?.curiosities)
		} catch {
			return null
		}
	}

	/**
	 * A «Quiz» turn: one of the film's bank questions, asked with options under its title and poster, as
	 * the lightning round would ask it. Never one whose answer is the film (a quote), one that would give
	 * the year away, or one this game asked already; the year is masked in its text.
	 */
	private quizLevels(movie: Movie, questions: BankQuestion[] | undefined): Picked | null {
		const film: LightningFilm = { id: movie.id, title: movie.title, original: movie.original, year: movie.year, poster: movie.poster, cast: [] }
		const fit = (Array.isArray(questions) ? questions : []).filter((q) => q?.film === movie.id && q.answer && q.answer.kind !== 'film' && !givesYearAway(q, movie.year))
		for (const q of pickBank(fit, fit.length, (id) => this.bankUsed.has(id), this.deps.random)) {
			const built = fromBank(q, film, this.deps.random)
			if (!built || built.keys.some((key) => this.lightningAsked.has(key))) continue
			const { question } = built
			const clue: Clue = { kind: 'quiz', film: question.film ?? { title: movie.title }, text: maskYear(question.text, movie.year), options: question.options }
			const review = [{ id: q.id, text: clue.text }]
			return { levels: [clue], quiz: { answer: built.answer }, used: { ids: [q.id], keys: built.keys }, review }
		}
		return null
	}

	/** A «Curiosidades» turn: up to three of the film's curiosities, by weight, none this game showed already */
	private curiosityLevels(movie: Movie, detail: unknown, curiosities: BankCuriosity[] | undefined): Picked | null {
		const keyOf = (c: BankCuriosity) => textKey(movie.title, c.text)
		const fit = (Array.isArray(curiosities) ? curiosities : []).filter((c) => c?.film === movie.id && typeof c.text === 'string' && c.text.trim() && !this.lightningAsked.has(keyOf(c)))
		const chosen = pickBank(fit, CURIOSITY_LEVELS, (id) => this.bankUsed.has(id), this.deps.random)
		if (chosen.length < MIN_CURIOSITIES) return null
		return {
			levels: curiosityClue(
				chosen.map((c) => c.text),
				detail,
				movie,
			),
			used: { ids: chosen.map((c) => c.id), keys: chosen.map(keyOf) },
			review: chosen.map((c) => ({ id: c.id, text: c.text })),
		}
	}

	// ── Utilidades de estado ────────────────────────────────────────────────────

	private nextTeam(id: number) {
		return (id + 1) % this.snap.teams.length
	}

	private setActor(teamId: number, kind: ActorKind) {
		this.snap.actor = teamId
		this.snap.kind = kind
	}

	/** Puts this turn's clue on screen at the level the helps used so far allow */
	private showClue() {
		const turn = this.current!
		if (turn.act) {
			this.snap.clue = actClue(turn.act.kind, turn.act)
			return
		}
		if (!turn.clue) return this.showMainFrame()
		this.snap.clue = turn.clue[turn.hintUsed ? 2 : turn.opened ? 1 : 0]
	}

	private showMainFrame() {
		const turn = this.current!
		this.snap.frame = { path: turn.main, zoomed: this.snap.opts.zoom && !turn.opened, pos: turn.pos, n: ++this.frameId }
	}

	private setGuess(msg: string, triesLeft: number, hinting = false) {
		this.snap.guess = { msg, triesLeft, hinting, canHint: false, canOpen: false, stealable: false, answer: undefined }
		this.refreshFlags()
	}

	/** Qué botones tienen sentido ahora mismo */
	private refreshFlags() {
		const s = this.snap
		const turn = this.current!
		const g = s.guess!
		const ownersMove = s.kind === 'turn' && !g.hinting && !g.answer && !g.claimed
		const timed = !!turn.clock?.reveals // time gives the clues on the hidden poster
		// A «Quiz» turn is one question with no levels, and nothing to steal: see `quizAnswered`
		const quiz = !!turn.quiz
		g.canHint = ownersMove && !timed && !quiz && !turn.hintUsed && (!!turn.clue || s.opts.trailer || turn.extra.length > 0 || s.opts.zoom)
		g.canOpen = ownersMove && !timed && !quiz && (!!turn.clue || s.opts.zoom) && !turn.opened && !turn.hintUsed
		// Before anyone performs there is nothing to steal from
		const performing = !turn.act || turn.act.pad !== null
		g.stealable = ownersMove && !quiz && performing && s.opts.steal && s.teams.length > 1 && !turn.clock?.held
		g.worth = s.kind === 'rebound' ? POINTS.rebound : this.filmValue()
	}

	private award(team: Team, points: number) {
		if (!points) return
		team.score += points
		this.fx('score', team.id, signed(points))
	}

	private log(text: string, tone: Tone) {
		this.current!.log.push({ text, tone })
	}

	/** A turn for the results, at its reveal: its answer, and each team's verdict and points over the turn */
	private recordTurn(turn: Turn) {
		const s = this.snap
		const { movie } = turn
		const kind = turn.clue?.[0].kind ?? 'frame'
		const film = `${movie.title} (${movie.year})`
		const quiz = turn.clue?.[0].kind === 'quiz' ? turn.clue[0] : null
		const results = s.teams.flatMap((team) => {
			const ok = turn.answers?.[team.id] ?? null
			const points = turn.scores ? team.score - (turn.scores[team.id] ?? 0) : 0
			return ok !== null || points ? [{ team: team.id, ok, points }] : []
		})
		const name = CLUE_KINDS.find((k) => k.id === kind)?.name ?? kind
		const points = turn.thief !== undefined && turn.scores ? s.teams[turn.thief].score - turn.scores[turn.thief] : 0
		if (turn.thief !== undefined && points > (this.heist?.points ?? 0)) this.heist = { thief: turn.thief, from: s.owner, title: movie.title, points }
		if (!turn.fromBank) this.countTmdb(kind, movie.id)
		this.played.push({
			round: 'turn',
			kind: name,
			text: quiz ? quiz.text : '¿Qué película es?',
			answer: quiz && turn.quiz ? `${quiz.options[turn.quiz.answer]} · ${film}` : film,
			results,
			...(turn.shown ? { shown: turn.shown } : {}),
		})
	}

	/**
	 * Counts a showing of what the game built from TMDB, like the bank's content: one id per kind and film
	 * (`tmdb-<kind>-<film>`), which the API keeps as its own feedback row. Film 0: about no one film.
	 */
	private countTmdb(kind: string, film: number) {
		this.bankShown.set(`tmdb-${kind}-${film}`, { film })
	}

	/** A lightning question for the results, once judged: every team, right, wrong or without an answer */
	private recordLightning(built: Built) {
		const { question, answer } = built
		const picks = this.snap.lightning!.reveal!.picks ?? []
		const text = question.quote ? `${question.text} «${question.quote.line}»` : question.text
		const results = picks.map((pick, team) => ({ team, ok: pick === null ? null : pick === answer, points: pick === answer ? POINTS.lightning : 0 }))
		// A generated question is about the film it names, if one
		const title = built.film ?? question.film?.title
		const film = this.films.find((f) => f.title === title)?.id ?? 0
		if (!question.bank) this.countTmdb(`blitz_${question.kind}`, film)
		this.played.push({ round: 'lightning', kind: 'Ronda relámpago', text, answer: question.options[answer], results })
	}

	/** An answer judged, for the TV's check or cross: the team, and the points it earned with it */
	private verdict(teamId: number, right: boolean, points: number) {
		this.pendingFx.push({ id: ++this.fxId, kind: 'verdict', team: teamId, ok: right, text: right ? signed(points) : '0' })
	}

	/** Los efectos se acumulan y viajan juntos en la siguiente instantánea */
	private fx(kind: Fx['kind'], team?: number, text?: string) {
		// A turn's verdicts for the results; a right answer after a wrong try counts as right
		const answers = this.current?.answers
		if (answers && team != null && (kind === 'correct' || kind === 'wrong')) answers[team] = answers[team] === true || kind === 'correct'
		this.pendingFx.push({ id: ++this.fxId, kind, team, text })
	}

	private fail(message: string) {
		this.snap.error = message
		this.emit()
	}

	private emit() {
		const situation = situationKey(this.snap)
		if (situation !== this.situation) {
			this.situation = situation
			this.situationAt = this.deps.now()
		}
		this.snap.v++
		if (this.pendingFx.length) this.snap.fx = this.pendingFx
		this.pendingFx = []
		this.deps.onChange(clone(this.snap))
	}
}

/** A performance's clue as the screens see it: never the title, nor which phone performs */
function actClue(kind: 'draw' | 'mime', act: Turn['act'] | null): Clue {
	const acting = !!act?.pad
	if (kind === 'mime') return { kind, acting }
	return { kind, acting, ...(act?.ratio ? { ratio: act.ratio } : {}), strokes: act?.strokes ?? [] }
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n))
const toCard = (movie: Card): Card => ({ year: movie.year, title: movie.title })
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Algo ha fallado al hablar con TMDB.')

function shuffle<T>(items: T[], random: () => number): T[] {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[items[i], items[j]] = [items[j], items[i]]
	}
	return items
}

/** Cartas y huecos de una línea. Entre dos cartas del mismo año no se ofrece hueco. */
export function lineItems(timeline: Card[]): LineItem[] {
	const items: LineItem[] = []
	for (let slot = 0; slot <= timeline.length; slot++) {
		const before = timeline[slot - 1]
		const after = timeline[slot]
		if (!(before && after && before.year === after.year)) {
			const label = !before ? (after ? `Antes de ${after.year}` : 'Aquí') : !after ? `Después de ${before.year}` : `Entre ${before.year} y ${after.year}`
			items.push({ slot, label })
		}
		if (after) items.push({ card: after })
	}
	return items
}
