// The lightning round («ronda relámpago»): quick A–D questions that both teams answer at once on their
// phones. These are built from what the game already knows about the films it has loaded (titles, years,
// original titles, casts), so they need no network and no model; the question bank adds its own later.

/** `soundtrack` needs a network lookup, so `buildLightning` never makes one: see `soundtrackQuestion` */
export type LightningKind = 'year' | 'first' | 'original' | 'character' | 'soundtrack'

/** A clip to play on the screen: the preview, and the provider's page its terms ask to link to */
export interface SoundtrackClip {
	url: string
	link: string
	/** Who provides it, for the attribution: «Vista previa cortesía de iTunes» */
	by: string
}

/** A film as the round needs it: what a game already has after loading it */
export interface LightningFilm {
	title: string
	/** In the film's own language; only used when it differs from the title */
	original?: string
	year: number
	poster?: string
	cast: { name: string; character: string }[]
}

/** What everyone sees: never the answer, which stays with the screen until the reveal */
export interface LightningQuestion {
	kind: LightningKind
	text: string
	/** Shown above the question, so it is clear which film it is about; absent when several films are */
	film?: { title: string; poster?: string }
	/** A soundtrack question's clip, which only the screen plays */
	audio?: SoundtrackClip
	options: string[]
}

export const LIGHTNING_QUESTIONS = 5
const KINDS: LightningKind[] = ['year', 'first', 'original', 'character']

const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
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

type Built = { question: LightningQuestion; answer: number }

function build(kind: LightningKind, films: LightningFilm[], random: () => number): Built | null {
	const header = (film: LightningFilm) => ({ title: film.title, ...(film.poster ? { poster: film.poster } : {}) })
	switch (kind) {
		case 'year': {
			const withYear = films.filter((film) => film.year > 0)
			if (!withYear.length) return null
			const film = pick(withYear, random)
			const offsets = shuffle([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5], random)
			const built = choice(String(film.year), offsets.map((offset) => String(film.year + offset)), random)
			return built && { question: { kind, text: `¿En qué año se estrenó «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer }
		}
		case 'first': {
			const byYear = new Map<number, LightningFilm>()
			for (const film of shuffle(films.filter((f) => f.year > 0), random)) if (!byYear.has(film.year)) byYear.set(film.year, film)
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
			const built = choice(film.original!, candidates.filter((other) => other !== film).map((other) => other.original!), random)
			return built && { question: { kind, text: `¿Cuál es el título original de «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer }
		}
		case 'character': {
			const usable = (film: LightningFilm) => film.cast.map((person) => ({ name: person.name, character: usableCharacter(person.character, film) })).filter((p): p is { name: string; character: string } => !!p.character)
			const candidates = films.filter((film) => usable(film).length >= 4)
			if (!candidates.length) return null
			const film = pick(candidates, random)
			const people = usable(film)
			const person = pick(people.slice(0, 4), random) // a lead, so people may know them
			const built = choice(person.character, people.filter((p) => p !== person).map((p) => p.character), random)
			return built && { question: { kind, text: `¿A quién da vida ${person.name} en «${film.title}»?`, film: header(film), options: built.options }, answer: built.answer }
		}
		case 'soundtrack':
			return null // needs a clip from the network: `soundtrackQuestion`
	}
}

/** A film to look up a soundtrack for: one whose title three other films can stand beside, or null */
export function soundtrackFilm(films: LightningFilm[], random: () => number): LightningFilm | null {
	const titles = new Set(films.map((film) => plain(film.title)))
	const candidates = films.filter((film) => film.year > 0)
	return titles.size >= 4 && candidates.length ? pick(candidates, random) : null
}

/** «¿De qué película es esta banda sonora?»: the film among three others, and no header, which would be the answer */
export function soundtrackQuestion(film: LightningFilm, clip: SoundtrackClip, films: LightningFilm[], random: () => number): Built | null {
	const built = choice(film.title, films.filter((other) => other !== film).map((other) => other.title), random)
	return built && { question: { kind: 'soundtrack', text: '¿De qué película es esta banda sonora?', audio: clip, options: built.options }, answer: built.answer }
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
