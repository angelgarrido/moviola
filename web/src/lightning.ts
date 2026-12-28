// The lightning round («ronda relámpago»): quick A–D questions that both teams answer at once on their
// phones. These are built from what the game already knows about the films it has loaded (titles, years,
// original titles, casts, photos, frames, box office, ratings and directors, all from the one details
// call), so they need no network and no model. Only «which is NOT by» may use the director's other films,
// which the screen fetches before the round (`directorFilms`). The question bank adds its own
// (`fromBank`), which the screen fetches for the films seen so far.

import { isLiteralTitle } from './titleLiteral'

export type LightningKind = 'year' | 'first' | 'original' | 'spanish' | 'character' | 'actor' | 'face' | 'frame' | 'revenue' | 'rating' | 'director'

/** A film as the round needs it: what a game already has after loading it */
export interface LightningFilm {
	/** The TMDB id, which the question bank files its questions under; missing in older saves */
	id?: number
	title: string
	/** In the film's own language; only used when it differs from the title */
	original?: string
	year: number
	poster?: string
	/** `profile`: the actor's photo on TMDB, when there is one */
	cast: { name: string; character: string; profile?: string }[]
	/** Frames of the film other than the one its turn showed; the fields below are missing in older saves */
	frames?: string[]
	/** Box office in dollars; 0 when TMDB doesn't know it */
	revenue?: number
	/** The TMDB rating out of 10, and how many votes it rests on */
	rating?: number
	votes?: number
	director?: { id: number; name: string }
}

/** What everyone sees: never the answer, which stays with the screen until the reveal */
export interface LightningQuestion {
	kind: LightningKind | 'bank'
	text: string
	/** Shown above the question, so it is clear which film it is about; absent when several films are, or when the film is the answer */
	film?: { title: string; poster?: string }
	/** A famous line, big: as Spanish audiences heard it, and the original below when known */
	quote?: { line: string; original?: string }
	/** Two (a true-or-false) or four options */
	options: string[]
	/** A picture to answer about: an actor's photo or a frame. Only a path, so it gives nothing away */
	image?: { path: string; shape: 'face' | 'frame' }
	/** The bank question's id, so the phones can vote on it; only on questions from the bank */
	bank?: string
	/**
	 * Under a «¿En qué año…?»: one notable event of the answer's year («cayó el Muro de Berlín»), shown as
	 * «Pista: ese año…». Public like the question: the bank's checks keep the year and any film out of it.
	 */
	hint?: string
}

/**
 * A question from the bank as the API gives it to the screen, answer included: it never goes into the
 * snapshot as is. The same shape as `GameQuestion` in functions/src/quiz/forGame.ts (no shared code).
 */
export interface BankQuestion {
	id: string
	/** The TMDB id of the film it is about */
	film: number
	text: string
	weight: number
	answer:
		| { kind: 'choice'; right: string; wrong: string[] }
		| { kind: 'true-false'; value: boolean }
		| { kind: 'year'; year: number }
		| { kind: 'figure'; value: number }
		| { kind: 'lie'; lie: string; truths: string[] }
		/** The film is the answer; `wrong` are stored titles, used only when the game has too few other films */
		| { kind: 'film'; wrong: string[] }
	quote?: { line: string; original?: string }
	/** A year question's hints: events of that year, of which the round shows one */
	hints?: YearHint[]
}

/** An event of a year and how widely it is known: 3 everyone, 2 most, 1 some (the bank's `fame`) */
export interface YearHint {
	text: string
	fame: 1 | 2 | 3
}

/** A server from before the fame sent bare strings: they count as known by most */
const BARE_HINT_FAME = 2

/** The year hints in what the bank sent, tolerant of bare strings; anything else malformed is left out */
export function yearHintsOf(raw: unknown): YearHint[] {
	if (!Array.isArray(raw)) return []
	const hints: YearHint[] = []
	for (const hint of raw) {
		if (typeof hint === 'string') {
			if (hint) hints.push({ text: hint, fame: BARE_HINT_FAME })
		} else if (hint && typeof hint.text === 'string' && hint.text && (hint.fame === 1 || hint.fame === 2 || hint.fame === 3)) hints.push({ text: hint.text, fame: hint.fame })
	}
	return hints
}

/**
 * One of the year's events not shown yet in this game (`used`, which it adds to), drawn with its fame as
 * the weight, so the famous ones come up more but the rest still vary; undefined when none is left.
 */
export function pickYearHint(hints: unknown, random: () => number, used: Set<string>): string | undefined {
	const left = yearHintsOf(hints).filter((hint) => !used.has(hint.text))
	if (!left.length) return undefined
	let target = random() * left.reduce((sum, hint) => sum + hint.fame, 0)
	const picked = left.find((hint) => (target -= hint.fame) < 0) ?? left[left.length - 1]
	used.add(picked.text)
	return picked.text
}

/**
 * A bank question whose answer is the film, for a «Curiosidades» turn: only its text, which may name
 * the film and its year (the screen masks both). The same shape as `GameCuriosity` in forGame.ts.
 */
export interface BankCuriosity {
	id: string
	film: number
	text: string
	weight: number
}

export const LIGHTNING_QUESTIONS = 5
const KINDS: LightningKind[] = ['year', 'first', 'original', 'spanish', 'character', 'actor', 'face', 'frame', 'revenue', 'rating', 'director']
/** Fewer votes than this and a TMDB rating says little, so the film stays out of «which is rated higher» */
export const MIN_VOTES = 500
/** Only the first few of the cast: people may know a lead, rarely the fifth name in the credits */
const LEADS = 4

const plain = (text: string) =>
	text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '')
const pick = <T>(items: T[], random: () => number): T => items[Math.floor(random() * items.length)]

function shuffle<T>(items: T[], random: () => number): T[] {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

/** The right option among three wrong ones, shuffled; null unless there are three distinct wrong ones */
function choice(right: string, wrong: string[], random: () => number): { options: string[]; answer: number } | null {
	const distinct = [...new Set(wrong.filter((option) => plain(option) !== plain(right)))]
	if (distinct.length < 3) return null
	const options = shuffle([right, ...shuffle(distinct, random).slice(0, 3)], random)
	return { options, answer: options.indexOf(right) }
}

const hasOriginal = (film: LightningFilm) => !!film.original && plain(film.original) !== plain(film.title)

/**
 * The films a title question may ask about: those whose Spanish title changed the meaning, which only
 * knowing the film answers, or all of them when none did. A literal one still serves as a wrong option.
 */
function titleQuestionFilms(candidates: LightningFilm[]): LightningFilm[] {
	const loose = candidates.filter((film) => !isLiteralTitle(film.original!, film.title))
	return loose.length ? loose : candidates
}

/** A character that doesn't give the film away and is a person on screen, not only a voice */
function usableCharacter(character: string, film: LightningFilm): string | null {
	const clean = character.replace(/\((voz|voice)\)/gi, '').trim()
	if (!clean || /\((voz|voice)\)/i.test(character) || plain(clean).includes(plain(film.title))) return null
	return clean
}

/**
 * A question as asked, with its answer and `keys`: what makes it the same as another (see `keysOf`).
 * `film`: the title of the one film it is about, and `person` the one person (actor or director) it is
 * about or answers with, when it is about one, so a round can spread them. `compared`: the films a
 * question that compares several («which came first») is about, which count as used as well.
 */
export type Built = { question: LightningQuestion; answer: number; keys: string[]; film?: string; person?: string; compared?: string[] }
type Unkeyed = Omit<Built, 'keys'>

/**
 * What makes two questions the same, so a game never asks one twice: their text, but for accents, case
 * and spaces, under the same film (or quote); and, with `asks`, what they ask about that film, so a bank
 * year question and a generated one count as one, as do two «who plays…» about one film.
 */
function keysOf(question: LightningQuestion, asks?: string): string[] {
	const about = question.film?.title ?? question.quote?.line ?? ''
	return [textKey(about, question.text), ...(asks && question.film ? [`${asks}:${plain(about)}`] : [])]
}

/** The key of a question's text under what it is about (`keysOf`), also for a turn's bank texts the round must not repeat */
export const textKey = (about: string, text: string) => `text:${plain(about)}:${plain(text)}`
const keyed = (built: Unkeyed, asks?: string): Built => ({ ...built, keys: keysOf(built.question, asks) })

const header = (film: LightningFilm) => ({ title: film.title, ...(film.poster ? { poster: film.poster } : {}) })
const YEAR_OFFSETS = [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]
/** One of the year's events (pickYearHint) as the question's hint; nothing when none is left */
const yearHint = (hints: YearHint[] | undefined, random: () => number, used: Set<string>) => {
	const hint = pickYearHint(hints, random, used)
	return hint ? { hint } : {}
}

/** Characters that can be asked about in this film, with who plays them */
const usableCast = (film: LightningFilm) =>
	film.cast.map((person) => ({ name: person.name, character: usableCharacter(person.character, film) })).filter((p): p is { name: string; character: string } => !!p.character)

/**
 * Four films and the one with the most of `value` (box office, rating), for «which … more». Only films
 * with a value, and distinct values, so there is exactly one right answer.
 */
function most(films: LightningFilm[], value: (film: LightningFilm) => number | undefined, random: () => number): { options: string[]; answer: number } | null {
	const byValue = new Map<number, LightningFilm>()
	for (const film of shuffle(films, random)) {
		const v = value(film)
		if (v && !byValue.has(v)) byValue.set(v, film)
	}
	if (byValue.size < 4) return null
	const four = shuffle([...byValue.entries()], random).slice(0, 4)
	const best = four.reduce((a, b) => (b[0] > a[0] ? b : a))
	const options = four.map(([, film]) => film.title)
	return { options, answer: options.indexOf(best[1].title) }
}

/**
 * `open` narrows the films a one-film question may be about to those that still have room in the round,
 * or leaves them all when none has (or none, while the round still looks for another kind); `openPeople`
 * does the same for the actor or director a question is about.
 */
function build(
	kind: LightningKind,
	films: LightningFilm[],
	random: () => number,
	directorFilms: Map<number, string[]>,
	open: (films: LightningFilm[]) => LightningFilm[],
	openPeople: <T extends { name: string }>(people: T[]) => T[],
	yearHints: Map<number, YearHint[]>,
	usedHints: Set<string>,
): Unkeyed | null {
	switch (kind) {
		case 'year': {
			const withYear = films.filter((film) => film.year > 0)
			if (!withYear.length) return null
			const film = pick(open(withYear), random)
			if (!film) return null
			const built = choice(
				String(film.year),
				YEAR_OFFSETS.map((offset) => String(film.year + offset)),
				random,
			)
			return (
				built && {
					question: { kind, text: `¿En qué año se estrenó «${film.title}»?`, film: header(film), options: built.options, ...yearHint(yearHints.get(film.year), random, usedHints) },
					answer: built.answer,
					film: film.title,
				}
			)
		}
		case 'first': {
			const byYear = new Map<number, LightningFilm>()
			for (const film of shuffle(open(films.filter((f) => f.year > 0)), random)) if (!byYear.has(film.year)) byYear.set(film.year, film)
			if (byYear.size < 4) return null
			const four = shuffle([...byYear.values()], random).slice(0, 4)
			const oldest = four.reduce((a, b) => (b.year < a.year ? b : a))
			const options = four.map((film) => film.title)
			return { question: { kind, text: '¿Cuál se estrenó antes?', options }, answer: options.indexOf(oldest.title), compared: options }
		}
		case 'original': {
			const candidates = films.filter(hasOriginal)
			if (candidates.length < 4) return null
			const film = pick(open(titleQuestionFilms(candidates)), random)
			if (!film) return null
			const built = choice(
				film.original!,
				candidates.filter((other) => other !== film).map((other) => other.original!),
				random,
			)
			return built && { question: { kind, text: `¿Cuál es el título original de «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer, film: film.title }
		}
		case 'spanish': {
			// The reverse of `original`; the film is the answer, so no header names it
			const candidates = films.filter(hasOriginal)
			if (candidates.length < 4) return null
			const film = pick(open(titleQuestionFilms(candidates)), random)
			if (!film) return null
			const built = choice(
				film.title,
				candidates.filter((other) => other !== film).map((other) => other.title),
				random,
			)
			return built && { question: { kind, text: `¿Cómo se tituló en España «${film.original}»?`, options: built.options }, answer: built.answer, film: film.title }
		}
		case 'actor': {
			const candidates = films.filter((film) => usableCast(film).length >= 4)
			if (!candidates.length) return null
			const film = pick(open(candidates), random)
			if (!film) return null
			const people = usableCast(film)
			const person = pick(openPeople(people.slice(0, LEADS)), random)
			if (!person) return null
			const built = choice(
				person.name,
				film.cast.filter((p) => p.name !== person.name).map((p) => p.name),
				random,
			)
			return (
				built && {
					question: { kind, text: `¿Quién da vida a ${person.character} en «${film.title}»?`, film: header(film), options: built.options },
					answer: built.answer,
					film: film.title,
					person: person.name,
				}
			)
		}
		case 'face': {
			// The wrong names come from the same film, so the film above the photo doesn't settle it
			const candidates = films.filter((film) => film.cast.length >= 4 && film.cast.slice(0, LEADS).some((p) => p.profile))
			if (!candidates.length) return null
			const film = pick(open(candidates), random)
			if (!film) return null
			const person = pick(openPeople(film.cast.slice(0, LEADS).filter((p) => p.profile)), random)
			if (!person) return null
			const built = choice(
				person.name,
				film.cast.filter((p) => p !== person).map((p) => p.name),
				random,
			)
			return (
				built && {
					question: { kind, text: '¿Quién sale en esta foto?', film: header(film), image: { path: person.profile!, shape: 'face' }, options: built.options },
					answer: built.answer,
					film: film.title,
					person: person.name,
				}
			)
		}
		case 'frame': {
			// The film is the answer, so no header; the frame is never the one its turn showed
			if (films.length < 4) return null
			const candidates = films.filter((film) => film.frames?.length)
			if (!candidates.length) return null
			const film = pick(open(candidates), random)
			if (!film) return null
			const built = choice(
				film.title,
				films.filter((other) => other !== film).map((other) => other.title),
				random,
			)
			return (
				built && {
					question: { kind, text: '¿De qué película es este fotograma?', image: { path: pick(film.frames!, random), shape: 'frame' }, options: built.options },
					answer: built.answer,
					film: film.title,
				}
			)
		}
		case 'revenue': {
			const built = most(open(films), (film) => film.revenue, random)
			return built && { question: { kind, text: '¿Cuál recaudó más?', options: built.options }, answer: built.answer, compared: built.options }
		}
		case 'rating': {
			// Rounded as TMDB shows it, so two films that look tied are never both in the question
			const built = most(open(films), (film) => ((film.votes ?? 0) >= MIN_VOTES && film.rating ? Math.round(film.rating * 10) / 10 : undefined), random)
			return built && { question: { kind, text: '¿Cuál tiene mejor nota en TMDB?', options: built.options }, answer: built.answer, compared: built.options }
		}
		case 'director': {
			// Three films by one director (seen in this game or fetched for the round) and one seen film that isn't
			const directors = new Map<number, { name: string; titles: string[] }>()
			for (const film of films) {
				if (!film.director) continue
				const entry = directors.get(film.director.id) ?? { name: film.director.name, titles: [...(directorFilms.get(film.director.id) ?? [])] }
				// A film of the game another question is about stays out of the options while the round has others
				if (open([film]).length) entry.titles.push(film.title)
				directors.set(film.director.id, entry)
			}
			const usable = [...directors.entries()].flatMap(([id, entry]) => {
				const titles = [...new Map(entry.titles.map((title) => [plain(title), title])).values()]
				const odd = open(films.filter((film) => film.director && film.director.id !== id && !titles.some((title) => plain(title) === plain(film.title))))
				return titles.length >= 3 && odd.length ? [{ name: entry.name, titles, odd }] : []
			})
			if (!usable.length) return null
			const director = pick(openPeople(usable), random)
			if (!director) return null
			const odd = pick(director.odd, random).title
			const options = shuffle([odd, ...shuffle(director.titles, random).slice(0, 3)], random)
			// The director's films in the game count as used too: they are what the question is about
			const compared = options.filter((title) => films.some((film) => film.title === title))
			return { question: { kind, text: `¿Cuál NO es de ${director.name}?`, options }, answer: options.indexOf(odd), person: director.name, compared }
		}
		case 'character': {
			const candidates = films.filter((film) => usableCast(film).length >= 4)
			if (!candidates.length) return null
			const film = pick(open(candidates), random)
			if (!film) return null
			const people = usableCast(film)
			const person = pick(openPeople(people.slice(0, LEADS)), random) // a lead, so people may know them
			if (!person) return null
			const built = choice(
				person.character,
				people.filter((p) => p !== person).map((p) => p.character),
				random,
			)
			return (
				built && {
					question: { kind, text: `¿A quién da vida ${person.name} en «${film.title}»?`, film: header(film), options: built.options },
					answer: built.answer,
					film: film.title,
					person: person.name,
				}
			)
		}
	}
}

/**
 * How many questions of a round may be about one film: the round shared out over the films seen, so
 * the film with the most data (a turn's, with its cast and frames) doesn't take every question.
 */
export const perFilmCap = (films: number) => Math.ceil(LIGHTNING_QUESTIONS / Math.max(1, films))

/** Counts one more question about `film` in `perFilm` */
export function countFilm(perFilm: Map<string, number>, film: string | undefined) {
	if (film) perFilm.set(film, (perFilm.get(film) ?? 0) + 1)
}

/**
 * Up to `count` questions, mixing the kinds, none asked twice; fewer (or none) when the films can't support
 * them. `asked` holds the keys of what the game has asked already (earlier rounds, this round's bank
 * questions), and gets the keys of these. `perFilm` counts the round's questions about each film so far
 * (its bank questions), and gets these: no film is in two questions while the films allow it, and none
 * goes over `perFilmCap` while another still has room.
 */
export function buildLightning(
	films: LightningFilm[],
	random: () => number,
	/** `yearHints`: events per year, for the hint under a year question (the bank's, fetched before the round); `usedHints`: the events shown this game, never shown again */
	options: {
		kinds?: LightningKind[]
		count?: number
		directorFilms?: Map<number, string[]>
		asked?: Set<string>
		perFilm?: Map<string, number>
		yearHints?: Map<number, YearHint[]>
		usedHints?: Set<string>
		/** The films and people earlier rounds of the game were about; gets this round's. Kept clear of while the pool allows */
		before?: Set<string>
	} = {},
): Built[] {
	const kinds = shuffle(options.kinds ?? KINDS, random)
	const count = options.count ?? LIGHTNING_QUESTIONS
	const out: Built[] = []
	const asked = options.asked ?? new Set<string>()
	const perFilm = options.perFilm ?? new Map<string, number>()
	const cap = perFilmCap(films.length)
	const perPerson = new Map<string, number>()
	// The people a question can be about: the leads and the directors of the films seen
	const people = new Set(films.flatMap((film) => [...film.cast.slice(0, LEADS).map((p) => p.name), ...(film.director ? [film.director.name] : [])]))
	const personCap = perFilmCap(people.size)
	// First only films no question is about yet, so each question is about films of its own while the pool
	// allows; then films with room under `perFilmCap`, so a kind that only one film supports gives way to
	// another kind; then, if the round is still short, any film, as there is nothing else to ask
	// The first counts the films a question compares too (`inRound`); the others only what a question is
	// about (`perFilm`), as comparing four films out of a handful would otherwise use them all up
	const before = options.before ?? new Set<string>()
	const inRound = new Map(perFilm)
	for (const name of before) inRound.set(name, (inRound.get(name) ?? 0) + 1)
	const peopleInRound = new Map([...before].map((name) => [name, 1]))
	const levels = [
		{ used: inRound, films: 1, usedPeople: peopleInRound, people: 1 },
		{ used: perFilm, films: cap, usedPeople: perPerson, people: personCap },
		{ used: perFilm, films: Infinity, usedPeople: perPerson, people: Infinity },
	]
	for (const level of levels) {
		const open = (candidates: LightningFilm[]) => candidates.filter((film) => (level.used.get(film.title) ?? 0) < level.films)
		const openPeople = <T extends { name: string }>(candidates: T[]) => candidates.filter((person) => (level.usedPeople.get(person.name) ?? 0) < level.people)
		// A few tries per slot: a random pick can repeat a question or land on a film that can't support it
		for (let attempt = 0; out.length < count && attempt < count * 8; attempt++) {
			const kind = kinds[attempt % kinds.length] // each try moves to the next kind, so the round mixes them
			const unkeyed = build(kind, films, random, options.directorFilms ?? new Map(), open, openPeople, options.yearHints ?? new Map(), options.usedHints ?? new Set())
			const built = unkeyed && keyed(unkeyed, kind)
			if (!built || built.keys.some((key) => asked.has(key))) continue
			for (const key of built.keys) asked.add(key)
			countFilm(perFilm, built.film)
			for (const film of new Set([...(built.film ? [built.film] : []), ...(built.compared ?? [])])) countFilm(inRound, film)
			countFilm(perPerson, built.person)
			countFilm(peopleInRound, built.person)
			out.push(built)
		}
	}
	for (const built of out) for (const name of [built.film, built.person, ...(built.compared ?? [])]) if (name) before.add(name)
	return out
}

/** Up to 20, a figure is a count and its wrong options are nearby whole numbers */
const SMALL_COUNT = 20
/** Larger figures go up and down in proportional steps; the right one is the 1 */
const LADDER = [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2]

/** Spanish digits: dots between thousands, a comma before the decimals (at most one) */
function digits(value: number): string {
	const [whole, decimals] = (Math.round(value * 10) / 10).toFixed(1).split('.')
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
	return decimals === '0' ? grouped : `${grouped},${decimals}`
}

/** «150 millones», «1,2 millones», «2,5 mil millones», «4.500»; with the unit the question asks in */
function formatFigure(value: number, text: string): string {
	const scaled = (unit: number) => digits(value / unit >= 10 ? Math.round(value / unit) : value / unit)
	const number = value >= 1e9 ? `${scaled(1e9)} mil millones` : value >= 1e6 ? `${scaled(1e6)} millones` : digits(value)
	const asks = plain(text)
	if (/dolares/.test(asks) || text.includes('$')) return `${number}${value >= 1e6 ? ' de' : ''} dólares`
	if (/minutos/.test(asks)) return `${number} minutos`
	return number
}

/** As many significant figures as the right answer has (2 or 3), so no option looks rounder than it */
function significant(value: number): number {
	const figures = String(value).replace('.', '').replace(/^0+/, '').replace(/0+$/, '').length
	return Math.min(3, Math.max(2, figures))
}
const roundTo = (value: number, figures: number) => Number(value.toPrecision(figures))

/**
 * Four options for a figure that isn't a year: the right one and three believable neighbours. Where the
 * right one sits among them (lowest, highest or in between) is drawn at random, so its place gives
 * nothing away, except that no option is ever negative: 0 is always the lowest.
 */
export function figureOptions(value: number, text: string, random: () => number): { options: string[]; answer: number } {
	let values: number[]
	if (Number.isInteger(value) && value <= SMALL_COUNT) {
		const step = Math.max(1, Math.round(value / 4))
		const rank = Math.floor(random() * (Math.min(3, Math.floor(value / step)) + 1))
		values = [0, 1, 2, 3].map((i) => value + (i - rank) * step)
	} else {
		const rank = Math.floor(random() * 4)
		const figures = significant(value)
		values = LADDER.slice(3 - rank, 7 - rank).map((factor) => (factor === 1 ? value : roundTo(value * factor, figures)))
	}
	const right = formatFigure(value, text)
	const options = shuffle(
		values.map((v) => formatFigure(v, text)),
		random,
	)
	return { options, answer: options.indexOf(right) }
}

/**
 * A bank question as the round plays it, under its film's title and poster; null when it can't be played.
 * When the film is the answer, no title goes above it, and the wrong options are other films in the
 * game (`films`), which the players have seen, or else the ones the question brought.
 */
export function fromBank(q: BankQuestion, film: LightningFilm, random: () => number, films: LightningFilm[] = [], usedHints = new Set<string>()): Built | null {
	const built = unkeyedFromBank(q, film, random, films, usedHints)
	// A year from the bank asks what the generated year question asks; the others only match by text
	return built && { ...keyed(built, q.answer?.kind === 'year' ? 'year' : undefined), film: film.title }
}

function unkeyedFromBank(q: BankQuestion, film: LightningFilm, random: () => number, films: LightningFilm[], usedHints: Set<string>): Unkeyed | null {
	if (q.answer?.kind === 'film') {
		const others = [...new Set(films.map((other) => other.title).filter((title) => plain(title) !== plain(film.title)))]
		const built = choice(film.title, others.length >= 3 ? others : q.answer.wrong, random)
		return built && { question: { kind: 'bank', bank: q.id, text: q.text, ...(q.quote ? { quote: q.quote } : {}), options: built.options }, answer: built.answer }
	}
	const ask = (options: string[], answer: number): Unkeyed => ({ question: { kind: 'bank', bank: q.id, text: q.text, film: header(film), options }, answer })
	switch (q.answer?.kind) {
		case 'choice': {
			const built = choice(q.answer.right, q.answer.wrong, random)
			return built && ask(built.options, built.answer)
		}
		case 'true-false':
			// Always in this order, so «la A» is always «Verdadero»
			return ask(['Verdadero', 'Falso'], q.answer.value ? 0 : 1)
		case 'year': {
			const { year } = q.answer
			const built = choice(
				String(year),
				YEAR_OFFSETS.map((offset) => String(year + offset)),
				random,
			)
			if (!built) return null
			const asked = ask(built.options, built.answer)
			return { ...asked, question: { ...asked.question, ...yearHint(q.hints, random, usedHints) } }
		}
		case 'figure': {
			const built = figureOptions(q.answer.value, q.text, random)
			return ask(built.options, built.answer)
		}
		case 'lie': {
			// Three options, A–C: the lie is the answer
			const options = shuffle([q.answer.lie, ...q.answer.truths], random)
			return ask(options, options.indexOf(q.answer.lie))
		}
		default:
			return null
	}
}

/**
 * Up to `count` bank questions, drawn at random by weight and without repeats, skipping any `used`. The
 * same draw as `pickWeighted` in functions/src/quiz/ranking.ts, which the web can't import.
 */
export function pickBank<Q extends { id: string; weight: number }>(questions: Q[], count: number, used: (id: string) => boolean, random: () => number): Q[] {
	let left = questions.filter((q) => !used(q.id) && q.weight > 0)
	const out: Q[] = []
	while (out.length < count && left.length) {
		const total = left.reduce((sum, q) => sum + q.weight, 0)
		let target = random() * total
		const picked = left.find((q) => (target -= q.weight) < 0) ?? left[left.length - 1]
		out.push(picked)
		left = left.filter((q) => q.id !== picked.id)
	}
	return out
}
