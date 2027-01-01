// Contrato entre la pantalla (que ejecuta el juego) y los mandos y espectadores (que lo pintan).

export type Role = 'host' | 'pad' | 'viewer'
/** `rebound`: a rebound is on offer and no team has asked for it yet (only with several rival teams) */
/** `lightning`: the «ronda relámpago», quick A–D questions both teams answer at once */
/** `answer`: the question is over and nobody guessed the film: «Era esta película», before placing it */
export type Phase = 'lobby' | 'loading' | 'guess' | 'rebound' | 'answer' | 'place' | 'reveal' | 'pass' | 'lightning' | 'end'
/** Por qué actúa el equipo que tiene el control ahora mismo */
export type ActorKind = 'turn' | 'rebound' | 'steal' | 'stealLine' | 'lineRebound'
export type Tone = 'good' | 'bad' | 'info'

/** How the film is shown for guessing: the classic frame or one of the quiz clues */
export type PosterEffect = 'blur' | 'tiles' | 'spotlight' | 'zoom' | 'duotone'
/** What an «Emojis» clue draws: the film's title (a rebus) or its plot */
export type EmojiVariant = 'title' | 'plot'

/** One of a film's emoji questions from the bank, as the screen gets it; `weight` is its votes so far */
export interface BankEmoji {
	id: string
	emojis: string
	variant: EmojiVariant
	weight: number
}

export type ClueKind = 'frame' | 'poster' | 'cast' | 'characters' | 'synopsis' | 'soundtrack' | 'emoji' | 'quiz' | 'curiosities' | 'draw' | 'mime' | 'scene'

/** One line of a «Dibújala» drawing: the phone's id for it, an ink and a width by index, and x,y pairs on the paper (see `drawing.ts`) */
export interface Stroke {
	id: number
	c: number
	w: number
	p: number[]
}

/** A soundtrack clip found for a film: the provider's streamed preview, who provides it and who wrote the music */
export interface SoundtrackClip {
	url: string
	/** For the attribution: «Vista previa cortesía de iTunes» */
	by: string
	composer?: string
	/** The bank question the track is stored as, for the votes at the end; missing when the bank couldn't keep it */
	question?: string
	/** What played, shown once the question is over; missing for tracks the API sent before it had it */
	track?: TrackInfo
}

/** A soundtrack track as the end of its question shows it: `artwork` is the album cover on the provider */
export interface TrackInfo {
	title: string
	artist: string
	album?: string
	artwork?: string
}

/**
 * A quiz clue as everyone sees it. It never carries the year, and the title only on a «Quiz» turn, whose
 * film is known: the question there is about the film, nobody guesses it.
 */
export type Clue =
	| { kind: 'poster'; path: string /** 2 is the blurriest, 0 almost clear */; blur: number /** How the timed poster hides itself this turn */; effect?: PosterEffect }
	| { kind: 'cast'; people: { name: string; photo?: string /** Only a voice in the film: animated, or credited as «(voice)» */; voice?: boolean }[] }
	| { kind: 'characters'; names: string[]; extra: string[] }
	| { kind: 'synopsis'; text: string; extra: string[] }
	/** Played on the screen only. No store link: its address names the album, and so the film. */
	| { kind: 'soundtrack'; audio: { url: string; by: string }; extra: string[] }
	/** The title or the plot in emojis, from the question bank; `variant` says which, for the kicker */
	| { kind: 'emoji'; emojis: string; variant: EmojiVariant; extra: string[] }
	/**
	 * «Quiz»: a bank question about the film, answered with one of the options (A–D, or fewer). `answer`,
	 * the right option's index, only once the team has answered (or, aloud, once a rival uncovers it).
	 */
	| { kind: 'quiz'; film: { title: string; poster?: string }; text: string; options: string[]; answer?: number }
	/** «Curiosidades»: bank curiosities to guess the film from, one more per level; title and year masked */
	| { kind: 'curiosities'; texts: string[]; extra: string[] }
	/**
	 * «Dibújala» and «Mímica»: a player of the team in turn draws or acts the film. `acting` once a phone
	 * has taken it; `ratio`, the paper's width over its height, from that phone. Never the title: only the
	 * performer's phone gets it, sealed for it (`Snapshot.secret`).
	 */
	| { kind: 'draw'; acting: boolean; ratio?: number; strokes: Stroke[] }
	| { kind: 'mime'; acting: boolean }
	/**
	 * «Escenas de sofá»: a famous scene acted out by the characters, drawn by every device from its number
	 * (`scenes/`). `level` opens it from a close-up (0) to the whole scene (2), which brings its hint.
	 */
	| { kind: 'scene'; scene: number; level: number; extra: string[] }

export interface Card {
	year: number
	title: string
}

export interface Team {
	id: number
	name: string
	color: string
	avatar: string
	score: number
	/** Robos que le quedan en la partida */
	steals: number
	timeline: Card[]
	/** Mandos conectados: si hay alguno, sus controles no salen en la pantalla */
	pads: number
}

/** A successful steal: the film `thief` took from `from` (team ids) and the points it brought */
export interface Heist {
	thief: number
	from: number
	title: string
	points: number
}

/** The night's poster, on the results screen: every device draws the same one from this and the teams (`posters.ts`) */
export interface Souvenir {
	/** One of `DESIGN_IDS` */
	design: string
	/** The day of the game, as the poster prints it */
	date: string
	/** Who played, as any team's phone types it */
	cast: string
	/** The best steal of the game, if there was one */
	heist?: Heist
}

export interface Options {
	cats: number[]
	/** How often each clue kind comes up, from 0 (never) to 9; each turn draws one of them by weight */
	weights: Record<ClueKind, number>
	rounds: number
	zoom: boolean
	aloud: boolean
	trailer: boolean
	rebound: boolean
	lineRebound: boolean
	steal: boolean
	stealsPerTeam: number
	/** How many TMDB pages (20 movies each, by vote count) each category draws from: fewer means better-known movies */
	depth: number
	/** Seconds the team in turn has to answer (the rebound team and a thief get half); 0 for no limit */
	answerTime: number
	/** Leaves out movies under 30 minutes, so shorts don't slip into the deck */
	noShorts: boolean
	/** A lightning round after every this many rounds; 0 for none (missing in older saved options: none) */
	lightning?: number
}

export interface LogLine {
	text: string
	tone: Tone
}

/** Un hueco o una carta de la línea de tiempo del equipo que coloca */
export type LineItem = { slot: number; label: string } | { card: Card }

export interface Snapshot {
	/** Sube con cada cambio; los clientes descartan los atrasados */
	v: number
	room: string
	phase: Phase
	/** The screen has closed the room («Terminar partida», «Salir al inicio»): the last snapshot it sends */
	closed?: true
	opts: Options
	teams: Team[]
	turn: number
	/** Equipo dueño del turno */
	owner: number
	/** Equipo que tiene el control ahora */
	actor: number
	kind: ActorKind
	error?: string
	frame?: { path: string; zoomed: boolean; pos: string; n: number }
	/** Shown instead of the frame on a quiz turn */
	clue?: Clue
	trailer?: { key: string; start: number }
	guess?: {
		msg: string
		triesLeft: number
		canHint: boolean
		canOpen: boolean
		hinting: boolean
		stealable: boolean
		/** What a right answer scores now, so the screens can say what is at stake */
		worth?: number
		/** Voice mode: the acting team said «¡Lo sé!» and is saying the title aloud; a rival uncovers it */
		claimed?: boolean
		/** Voice mode: the title, once a rival has uncovered it so the room can judge the answer */
		/** `original`: the title in the film's own language, only when it is a different one */
		answer?: { title: string; original?: string; saga?: string }
	}
	/**
	 * A rebound up for grabs: any team but `from` may ask for it, and the first one gets it. `title`
	 * comes only with a line rebound, when the guessing is over; the year never does.
	 */
	offer?: { kind: 'rebound' | 'lineRebound'; from: number; title?: string }
	place?: {
		msg: string
		tone: Tone
		help: string
		line: LineItem[]
		/** The gap the placing team is pointing at, so the room can see and argue before it is placed */
		aim?: number
		/** The movie's title, public once the guessing is over; the year stays secret until the reveal */
		title?: string
		/** The gap just placed in and whether the card fits there, shown for a moment before the game goes on */
		result?: { slot: number; ok: boolean }
	}
	/**
	 * The film, from the end of its question to the reveal, however the question ended: title, poster and,
	 * on a soundtrack turn, the track that played. Never the year: the timeline is about it.
	 */
	solution?: { title: string; original?: string; poster?: string; track?: TrackInfo }
	/**
	 * The clock counting now (the bar and the ticking): the team in turn's, or the rebound's or thief's. Times in ms.
	 * `id` names the clock, so a new one (the time to place after the time to answer) never reads as the same one.
	 */
	timer?: { total: number; elapsed: number; running: boolean; id: number }
	/** How far the hidden poster has revealed itself; it stays after its clock, e.g. during a rebound */
	unveil?: { total: number; elapsed: number; running: boolean }
	/**
	 * On the reveal and the clapperboard, «Siguiente turno» and «¡Acción!» press themselves after `total`
	 * ms, because the room is looking at the TV, not at a phone. `paused` once a team asked to wait:
	 * then only the button goes on.
	 */
	autoPress?: { total: number; paused: boolean }
	reveal?: { title: string; original?: string; year: number; poster?: string; saga?: string; log: LogLine[]; last: boolean; attempts?: PlaceAttempt[] }
	/**
	 * The lightning round in course: the question as everyone sees it (never its answer, until `reveal`),
	 * who has answered, and at the end how many each team got right and who took the bonus.
	 */
	lightning?: {
		index: number
		total: number
		/**
		 * `bank`: the id of a question from the question bank, which the phones vote on in the results.
		 * `image`: an actor's photo or a frame to answer about, as a TMDB path only (it gives nothing away).
		 * `quote`: what a quote question shows instead of naming its film.
		 */
		question: {
			kind: string
			text: string
			film?: { title: string; poster?: string }
			image?: { path: string; shape: 'face' | 'frame' }
			quote?: { line: string; original?: string }
			options: string[]
			bank?: string
			/** Under a year question: an event of that year, never the year itself (see `LightningQuestion.hint`) */
			hint?: string
		}
		answered: number[]
		/** `picks`: each team's option by team id, null if it didn't answer; missing in older saves */
		reveal?: { answer: number; right: number[]; picks?: (number | null)[] }
		/** `perfect`: solo only, every answer right */
		done?: { right: number[]; bonus: number | null; fastest: number | null; perfect?: boolean }
	}
	/** A solo game's end: the best score on this screen (this one included) and whether this game set it */
	solo?: { best: number; record: boolean }
	/** The night's poster, in the `end` phase only */
	souvenir?: Souvenir
	/**
	 * The results screen's list of every question of the game in play order: each turn and each lightning
	 * question, with its answer and how each team did. Only in the `end` phase: it names every title.
	 */
	played?: PlayedQuestion[]
	/** Efectos del último cambio; cada cliente reproduce una sola vez los que no ha visto */
	fx?: Fx[]
	/**
	 * On a «Dibújala» or «Mímica» turn, the film for the performer's phone only, encrypted with a key that
	 * phone's id gives (`seal.ts`): every phone gets it, only that one can open it. Added by the screen on
	 * its way out, never by the engine, and never drawn on the TV.
	 */
	secret?: Sealed
}

/**
 * A team's try at placing the turn's card: its line as it was then (without the card), the gap it chose
 * (null for «No lo sé» or when time ran out) and whether the card fit. Only in the reveal, with the year.
 */
export interface PlaceAttempt {
	team: number
	line: Card[]
	slot: number | null
	ok: boolean
}

/** An encrypted message for one phone: AES-GCM, base64 */
export interface Sealed {
	iv: string
	box: string
}

/** What a sealed secret holds: the turn it is for, and the film to draw or act */
export interface PerformerSecret {
	turn: number
	title: string
	original?: string
}

/** One question of the game, as the results screen lists it */
export interface PlayedQuestion {
	round: 'turn' | 'lightning'
	/** The turn's clue kind («Fotograma», «Quiz»…) or «Ronda relámpago» */
	kind: string
	text: string
	answer: string
	/**
	 * The teams that answered, or that scored in the turn: `ok` null for no answer (a lightning team that
	 * didn't pick, a team that only placed the card); `points`, what the question or turn earned it.
	 */
	results: { team: number; ok: boolean | null; points: number }[]
	/** Every text a «Curiosidades» turn showed: several for one question */
	shown?: string[]
}

/** One-off effect: confetti, the announcer card, points that jump… */
export interface Fx {
	id: number
	/**
	 * `correct` and `wrong` are about the movie; `placed` and `misplaced` about the timeline. `verdict`: a
	 * lightning or «Quiz» answer once judged, right or not (`ok`), with the points it earned in `text`.
	 */
	kind: 'correct' | 'wrong' | 'placed' | 'misplaced' | 'know' | 'uncover' | 'steal' | 'rebound' | 'score' | 'end' | 'verdict'
	team?: number
	text?: string
	ok?: boolean
}

export type Command =
	| { a: 'guess'; id: number; title: string }
	| { a: 'giveup' }
	| { a: 'hint' }
	| { a: 'open' }
	| { a: 'steal' }
	/** Asks for the rebound on offer; the first team to ask gets it */
	| { a: 'rebound' }
	/** Voice mode: the acting team knows it and says it aloud */
	| { a: 'know' }
	/** Voice mode: a rival puts the title on screen to judge the answer */
	| { a: 'uncover' }
	/** Voice mode: a rival's verdict on the answer it just heard */
	| { a: 'judge'; v: 'right' | 'wrong' | 'saga' }
	/** «No lo sé» on the timeline: the team doesn't place the card */
	| { a: 'skip' }
	| { a: 'aim'; i: number }
	| { a: 'slot'; i: number }
	/**
	 * «Continuar», «Siguiente turno», the lightning round's «Siguiente». `at`: the phase the button was
	 * pressed in, so a repeated message or a double tap can't press the next phase's button too.
	 * Missing from older phones, which are taken at their word.
	 */
	| { a: 'next'; at?: Phase }
	/** Lightning round: a team's answer, the option's index; one per question */
	| { a: 'pick'; i: number }
	| { a: 'ready' }
	/** On the reveal or the clapperboard, from any team: stop the countdown that would press the button by itself */
	| { a: 'wait' }
	/** End of the game only, from any team's controller: who played, sent while it is typed, and another poster */
	| { a: 'cast'; text: string }
	| { a: 'poster' }
	/** End of the game only, from any team's controller: play another game, or go back to the lobby */
	| { a: 'again' }
	| { a: 'setup' }
	/** Lobby only: a controller renames its own team */
	| { a: 'rename'; name: string }
	/** Lobby only: a controller moves its own team on to the next character */
	| { a: 'avatar' }
	/** Lobby only, from any team's controller: a change to the settings, checked by the screen (see `phoneOptions`) */
	| { a: 'opts'; change: Partial<Options> }
	/** Lobby only, from any team's controller: «Jugar» */
	| { a: 'start' }
	/** «Dibujo yo» / «Actúo yo»: this phone draws or acts the film; `ratio`, its paper's width over its height */
	| { a: 'perform'; ratio?: number }
	/** «Dibújala», from the performer's phone only: more of stroke `id` (see `drawing.ts`) */
	| { a: 'stroke'; id: number; c: number; w: number; p: number[] }
	/** «Deshacer»: takes stroke `id` away */
	| { a: 'undo'; id: number }
	/** «Borrar»: a clean sheet */
	| { a: 'clear' }

/** Lo que viaja de un mando a la pantalla */
export type PadMessage =
	| { t: 'hello'; pad: string; team: number | null /** A friendly name for the TV's join bubble (untrusted) */; device?: string }
	| { t: 'cmd'; pad: string; team: number; cmd: Command }
	/** From the team picker, before the phone belongs to any team, so it cannot be a team's `Command` */
	| { t: 'addTeam'; pad: string }

export type Tmdb = (path: string, params?: Record<string, string | number | boolean>) => Promise<any>
