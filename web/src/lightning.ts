// The lightning round («ronda relámpago»): quick A–D questions that both teams answer at once on their
// phones. These are built from what the game already knows about the films it has loaded (titles, years,
// original titles, casts), so they need no network and no model. The question bank adds its own
// (`fromBank`), which the screen fetches for the films seen so far.

export type LightningKind = 'year' | 'first' | 'original' | 'character'

/** A film as the round needs it: what a game already has after loading it */
export interface LightningFilm {
	/** The TMDB id, which the question bank files its questions under; missing in older saves */
	id?: number
	title: string
	/** In the film's own language; only used when it differs from the title */
	original?: string
	year: number
	poster?: string
	cast: { name: string; character: string }[]
}

/** What everyone sees: never the answer, which stays with the screen until the reveal */
export interface LightningQuestion {
	kind: LightningKind | 'bank'
	text: string
	/** Shown above the question, so it is clear which film it is about; absent when several films are, or when the film is the answer */
	film?: { title: string; poster?: string }
	/** A famous line, big: as Spanish audiences heard it, and the original below when known */
	quote?: { line: string; original?: string }
	/** The plot in emojis, big */
	emojis?: string
	/** Two (a true-or-false) or four options */
	options: string[]
	/** The bank question's id, so the phones can vote on it; only on questions from the bank */
	bank?: string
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
	emojis?: string
}

export const LIGHTNING_QUESTIONS = 5
const KINDS: LightningKind[] = ['year', 'first', 'original', 'character']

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

/** A character that doesn't give the film away and is a person on screen, not only a voice */
function usableCharacter(character: string, film: LightningFilm): string | null {
	const clean = character.replace(/\((voz|voice)\)/gi, '').trim()
	if (!clean || /\((voz|voice)\)/i.test(character) || plain(clean).includes(plain(film.title))) return null
	return clean
}

export type Built = { question: LightningQuestion; answer: number }

const header = (film: LightningFilm) => ({ title: film.title, ...(film.poster ? { poster: film.poster } : {}) })
const YEAR_OFFSETS = [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]

function build(kind: LightningKind, films: LightningFilm[], random: () => number): Built | null {
	switch (kind) {
		case 'year': {
			const withYear = films.filter((film) => film.year > 0)
			if (!withYear.length) return null
			const film = pick(withYear, random)
			const built = choice(
				String(film.year),
				YEAR_OFFSETS.map((offset) => String(film.year + offset)),
				random,
			)
			return built && { question: { kind, text: `¿En qué año se estrenó «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer }
		}
		case 'first': {
			const byYear = new Map<number, LightningFilm>()
			for (const film of shuffle(
				films.filter((f) => f.year > 0),
				random,
			))
				if (!byYear.has(film.year)) byYear.set(film.year, film)
			if (byYear.size < 4) return null
			const four = shuffle([...byYear.values()], random).slice(0, 4)
			const oldest = four.reduce((a, b) => (b.year < a.year ? b : a))
			const options = four.map((film) => film.title)
			return { question: { kind, text: '¿Cuál se estrenó antes?', options }, answer: options.indexOf(oldest.title) }
		}
		case 'original': {
			const candidates = films.filter(hasOriginal)
			if (candidates.length < 4) return null
			const film = pick(candidates, random)
			const built = choice(
				film.original!,
				candidates.filter((other) => other !== film).map((other) => other.original!),
				random,
			)
			return built && { question: { kind, text: `¿Cuál es el título original de «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer }
		}
		case 'character': {
			const usable = (film: LightningFilm) =>
				film.cast.map((person) => ({ name: person.name, character: usableCharacter(person.character, film) })).filter((p): p is { name: string; character: string } => !!p.character)
			const candidates = films.filter((film) => usable(film).length >= 4)
			if (!candidates.length) return null
			const film = pick(candidates, random)
			const people = usable(film)
			const person = pick(people.slice(0, 4), random) // a lead, so people may know them
			const built = choice(
				person.character,
				people.filter((p) => p !== person).map((p) => p.character),
				random,
			)
			return built && { question: { kind, text: `¿A quién da vida ${person.name} en «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer }
		}
	}
}

/** Up to `count` questions, mixing the kinds, none asked twice; fewer (or none) when the films can't support them */
export function buildLightning(films: LightningFilm[], random: () => number, options: { kinds?: LightningKind[]; count?: number } = {}): Built[] {
	const kinds = shuffle(options.kinds ?? KINDS, random)
	const count = options.count ?? LIGHTNING_QUESTIONS
	const out: Built[] = []
	const asked = new Set<string>()
	// A few tries per slot: a random pick can repeat a question or land on a film that can't support it
	for (let attempt = 0; out.length < count && attempt < count * 8; attempt++) {
		const kind = kinds[attempt % kinds.length] // each try moves to the next kind, so the round mixes them
		const built = build(kind, films, random)
		if (!built || asked.has(built.question.text)) continue
		asked.add(built.question.text)
		out.push(built)
	}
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
export function fromBank(q: BankQuestion, film: LightningFilm, random: () => number, films: LightningFilm[] = []): Built | null {
	if (q.answer?.kind === 'film') {
		const others = [...new Set(films.map((other) => other.title).filter((title) => plain(title) !== plain(film.title)))]
		const built = choice(film.title, others.length >= 3 ? others : q.answer.wrong, random)
		const shown = { ...(q.quote ? { quote: q.quote } : {}), ...(q.emojis ? { emojis: q.emojis } : {}) }
		return built && { question: { kind: 'bank', bank: q.id, text: q.text, ...shown, options: built.options }, answer: built.answer }
	}
	const ask = (options: string[], answer: number): Built => ({ question: { kind: 'bank', bank: q.id, text: q.text, film: header(film), options }, answer })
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
			return built && ask(built.options, built.answer)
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
export function pickBank(questions: BankQuestion[], count: number, used: (id: string) => boolean, random: () => number): BankQuestion[] {
	let left = questions.filter((q) => !used(q.id) && q.weight > 0)
	const out: BankQuestion[] = []
	while (out.length < count && left.length) {
		const total = left.reduce((sum, q) => sum + q.weight, 0)
		let target = random() * total
		const picked = left.find((q) => (target -= q.weight) < 0) ?? left[left.length - 1]
		out.push(picked)
		left = left.filter((q) => q.id !== picked.id)
	}
	return out
}
