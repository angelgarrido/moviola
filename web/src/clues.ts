// Quiz clues: other ways to guess the film besides a frame. Each one is built from the film's
// TMDB details and has three levels, from hardest to easiest, worth 3, 2 and 1 points like the
// frame, its wider shot and the moviola. Pure: no DOM, no network, no randomness.
import type { BankQuestion } from './lightning'
import type { Clue, ClueKind, EmojiVariant, PosterEffect, Snapshot, SoundtrackClip } from './types'

export const CLUE_KINDS: { id: ClueKind; name: string }[] = [
	{ id: 'frame', name: 'Fotograma' },
	{ id: 'poster', name: 'Póster oculto' },
	{ id: 'cast', name: 'Reparto' },
	{ id: 'characters', name: 'Personajes' },
	{ id: 'synopsis', name: 'Sinopsis' },
	{ id: 'soundtrack', name: 'Banda sonora' },
	{ id: 'emoji', name: 'Emojis' },
	{ id: 'quiz', name: 'Quiz' },
	{ id: 'curiosities', name: 'Curiosidades' },
	{ id: 'draw', name: 'Dibújala' },
	{ id: 'mime', name: 'Mímica' },
	{ id: 'scene', name: 'Escenas de sofá' },
]

/** The default for how often each kind comes up; 0 leaves it out. The pictures are the heart of the game */
export const CLUE_WEIGHTS: Record<ClueKind, number> = { frame: 6, poster: 3, cast: 1, characters: 1, synopsis: 1, soundtrack: 1, emoji: 3, quiz: 2, curiosities: 2, draw: 2, mime: 2, scene: 3 }

/**
 * The kinds a player performs, drawing or acting the film for their own team. They need someone to
 * perform with a phone (the title reaches only that phone) and someone else to guess.
 */
export const ACTED_KINDS: ClueKind[] = ['draw', 'mime']

/** The highest weight a kind can have: one digit, so a remote's − / + steps through it quickly */
export const MAX_WEIGHT = 9

/**
 * Every kind's weight from a (possibly saved, possibly older) change: a whole number from 0 to
 * `MAX_WEIGHT`. A kind it leaves out gets its default, so a kind added after the options were saved
 * comes up as often as for everyone else; a kind the game doesn't know is dropped.
 */
export function clueWeights(change: unknown): Record<ClueKind, number> {
	const given = (change && typeof change === 'object' ? change : {}) as Record<string, unknown>
	const weights = { ...CLUE_WEIGHTS }
	for (const { id } of CLUE_KINDS) {
		const value = given[id]
		if (typeof value === 'number' && Number.isFinite(value)) weights[id] = Math.min(MAX_WEIGHT, Math.max(0, Math.round(value)))
	}
	return weights
}

/** One of `items` by weight, for a draw `r` in [0, 1) */
export function pickWeighted<T>(items: T[], weight: (item: T) => number, r: number): T {
	const total = items.reduce((sum, item) => sum + weight(item), 0)
	let point = r * total
	for (const item of items) {
		point -= weight(item)
		if (point < 0) return item
	}
	return items[items.length - 1]
}

/**
 * How a timed poster hides itself, one drawn per turn. Each runs as one 15-second reveal that the three
 * levels (3, 2 and 1 points) cut into thirds, so it needs a clearly hard start, a middle and an easy end:
 * - blur: a heavy blur that sharpens;
 * - tiles: a grid of shutters that fall one by one;
 * - spotlight: a small light wandering over a black poster, which grows;
 * - zoom: a close-up of one detail that pulls back to the whole poster;
 * - duotone: a black-and-white silhouette (only shapes) that gains its greys and then its colour.
 * No mosaic: players found its blocks the least fun to guess from. The poster is always one without a
 * language (`buildClue`), so no effect can show a printed title, early or late.
 */
export const POSTER_EFFECTS: PosterEffect[] = ['blur', 'tiles', 'spotlight', 'zoom', 'duotone']

const MASK = '███'
const CAST_SIZE = 6
/** A shorter overview is usually a placeholder and gives nothing to guess from */
const MIN_SYNOPSIS_LENGTH = 80
const GENRES_SHOWN = 2
const ANIMATION_GENRE = 16
/** Two supporting characters to start with and the lead for the last level */
const CHARACTERS_SHOWN = 3
/** «(voice)», «(uncredited)», «(archive footage)»…: credit notes, not part of the character */
const CREDIT_NOTE = /\s*\([^)]*\)/g
const VOICE_NOTE = /\((voice|voz)\)/i
/** People playing themselves: the name says nothing about the film */
const SELF = /^(himself|herself|themselves|self|s[ií] mism[oa]|[ée]l mismo|ella misma)$/iu

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Hides the film's titles in a text. Whole words only, so «Up» does not blank out «grupo». */
export function maskTitle(text: string, titles: (string | undefined)[]): string {
	let masked = text
	for (const title of titles) {
		if (!title?.trim()) continue
		masked = masked.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(title.trim())}(?![\\p{L}\\p{N}])`, 'giu'), MASK)
	}
	return masked
}

export function firstSentence(text: string): string {
	return /^.*?[.!?…](?=\s|$)/s.exec(text.trim())?.[0] ?? text.trim()
}

interface Titles {
	title: string
	original?: string
}

function genresOf(detail: any): string {
	return (detail.genres ?? [])
		.map((genre: any) => genre.name)
		.filter(Boolean)
		.slice(0, GENRES_SHOWN)
		.join(', ')
}

/** Extra lines that make a text clue easier: the genres first, then the lead */
function extras(detail: any): string[][] {
	const genres = genresOf(detail)
	const lead = billedCast(detail)[0]?.name
	const withGenres = genres ? [genres] : []
	return [[], withGenres, lead ? [...withGenres, `Con ${lead}`] : withGenres]
}

function billedCast(detail: any): { name: string; photo?: string; character: string }[] {
	return [...(detail.credits?.cast ?? [])]
		.filter((person: any) => person.name)
		.sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
		.map((person: any) => ({ name: person.name, photo: person.profile_path ?? undefined, character: String(person.character ?? '') }))
}

/** Characters worth showing, by billing: without credit notes, self-references, repeats or bare titles */
function usableCharacters(detail: any, titles: (string | undefined)[]): string[] {
	const names: string[] = []
	for (const { character } of billedCast(detail)) {
		const name = maskTitle(character.replace(CREDIT_NOTE, '').trim(), titles)
		if (!name || name === MASK || SELF.test(name) || names.includes(name)) continue
		names.push(name)
	}
	return names
}

function directedBy(detail: any): string | undefined {
	const directors = (detail.credits?.crew ?? []).filter((person: any) => person.job === 'Director' && person.name).map((person: any) => person.name)
	const unique = [...new Set<string>(directors)]
	if (!unique.length) return undefined
	return `Dirigida por ${unique.length > 1 ? `${unique.slice(0, -1).join(', ')} y ${unique[unique.length - 1]}` : unique[0]}`
}

/**
 * The three levels of a clue for this film, or null when the film lacks the material (no poster
 * without text, a short cast, too few characters…) and when `kind` is the frame, which the engine handles.
 */
export function buildClue(kind: ClueKind, detail: any, movie: Titles): Clue[] | null {
	if (!detail) return null
	const titles = [movie.title, movie.original]
	if (kind === 'poster') {
		// Posters tagged with a language carry the title in print
		const path = (detail.images?.posters ?? []).find((poster: any) => !poster.iso_639_1)?.file_path
		return path ? [2, 1, 0].map((blur) => ({ kind, path, blur })) : null
	}
	if (kind === 'cast') {
		const cast = billedCast(detail).slice(0, CAST_SIZE)
		if (cast.length < CAST_SIZE) return null
		// Players looking at a face should know it is only a voice in the film
		const animated = (detail.genres ?? []).some((genre: any) => genre.id === ANIMATION_GENRE)
		const people = cast.map(({ name, photo, character }) => ({ name, photo, ...(animated || VOICE_NOTE.test(character) ? { voice: true } : {}) }))
		return [3, 1, 0].map((from) => ({ kind, people: people.slice(from) }))
	}
	if (kind === 'characters') {
		const characters = usableCharacters(detail, titles).slice(0, CHARACTERS_SHOWN)
		// Never the decade: the year is what the timeline asks for, so it stays hidden until the reveal
		const extra = [genresOf(detail), directedBy(detail)].filter((line): line is string => Boolean(line))
		if (characters.length < CHARACTERS_SHOWN || !extra.length) return null
		const [lead, ...supporting] = characters
		return [
			{ kind, names: supporting, extra: [] },
			{ kind, names: supporting, extra },
			{ kind, names: [lead, ...supporting], extra },
		]
	}
	if (kind === 'synopsis') {
		const overview = String(detail.overview ?? '').trim()
		if (overview.length < MIN_SYNOPSIS_LENGTH) return null
		const text = maskTitle(overview, titles)
		const [, , easiest] = extras(detail)
		return [
			{ kind, text: firstSentence(text), extra: [] },
			{ kind, text, extra: [] },
			{ kind, text, extra: easiest },
		]
	}
	return null
}

/**
 * The three levels of a soundtrack turn: the clip alone, then who wrote the music (or the genres when
 * that is unknown or gives the film away), then the two leads as well. The clip plays on every level.
 * Never the album's year or the track's name: the year is the timeline's question, the name may be the film's.
 */
export function soundtrackClue(clip: SoundtrackClip, detail: any, movie: Titles): Clue[] {
	const titles = [movie.title, movie.original]
	const audio = { url: clip.url, by: clip.by }
	const composer = clip.composer?.trim() ? maskTitle(clip.composer.trim(), titles) : ''
	const genres = detail ? genresOf(detail) : ''
	const second = composer && composer !== MASK ? [`Música de ${composer}`] : genres ? [genres] : []
	const leads = detail
		? billedCast(detail)
				.slice(0, 2)
				.map((person) => person.name)
		: []
	const third = leads.length ? [...second, `Con ${leads.join(' y ')}`] : second
	return [
		{ kind: 'soundtrack', audio, extra: [] },
		{ kind: 'soundtrack', audio, extra: second },
		{ kind: 'soundtrack', audio, extra: third },
	]
}

/**
 * The levels of an «Emojis» turn: the emojis alone, then the genres, then the lead too. The emojis come
 * from the question bank: a plot, which its check keeps from picturing the title, or the title itself as
 * a rebus (a picture, never its text); never the year.
 */
export function emojiClue(emojis: string, variant: EmojiVariant, detail: any): Clue[] {
	return extras(detail ?? {}).map((extra) => ({ kind: 'emoji' as const, emojis, variant, extra }))
}

/** The levels of an «Escenas de sofá» turn: a close-up, a wider view, and the whole scene with its hint */
export function sceneClue(scene: number, hint: string): Clue[] {
	return [0, 1, 2].map((level) => ({ kind: 'scene' as const, scene, level, extra: level === 2 ? [hint] : [] }))
}

/** The kicker an «Emojis» clue shows on the TV and the phones, so players know what the emojis draw */
export const EMOJI_KICKERS: Record<EmojiVariant, string> = { title: 'Título en emojis', plot: 'Argumento en emojis' }

/** Hides the film's year in a text, as a whole number only: the timeline asks for it */
export function maskYear(text: string, year: number): string {
	return text.replace(new RegExp(`(?<!\\d)${year}(?!\\d)`, 'g'), MASK)
}

/**
 * How near a year asked about may be to the film's: a year question's options are the right one and
 * nearby years, so «¿En qué año se rodó la secuela?» close to the release narrows the timeline down.
 */
const YEAR_SPREAD = 10
const FIRST_YEAR = 1880
const LAST_YEAR = 2100

/**
 * Whether asking this question on a «Quiz» turn would give away the film's year before the reveal: its
 * options or answer name the year, or a year or year-like figure near it. The text is masked instead.
 */
export function givesYearAway(q: BankQuestion, year: number): boolean {
	const answer = q.answer
	if (answer?.kind === 'year') return Math.abs(answer.year - year) <= YEAR_SPREAD
	if (answer?.kind === 'figure') return Number.isInteger(answer.value) && answer.value >= FIRST_YEAR && answer.value <= LAST_YEAR && Math.abs(answer.value - year) <= YEAR_SPREAD
	const options = answer?.kind === 'choice' ? [answer.right, ...answer.wrong] : answer?.kind === 'lie' ? [answer.lie, ...answer.truths] : []
	return options.some((option) => maskYear(option, year) !== option)
}

/**
 * The levels of a «Curiosidades» turn: one curiosity, then a second, then a third. With only two, the
 * last level adds the genres and the lead instead, as the synopsis does. Titles and the year masked:
 * many curiosities read «¿Qué película de 2006…?».
 */
export function curiosityClue(texts: string[], detail: any, movie: Titles & { year: number }): Clue[] {
	const masked = texts.map((text) => maskYear(maskTitle(text, [movie.title, movie.original]), movie.year))
	if (masked.length >= 3) return [1, 2, 3].map((shown) => ({ kind: 'curiosities' as const, texts: masked.slice(0, shown), extra: [] }))
	const [, , easiest] = extras(detail ?? {})
	return [
		{ kind: 'curiosities', texts: masked.slice(0, 1), extra: [] },
		{ kind: 'curiosities', texts: masked.slice(0, 2), extra: [] },
		{ kind: 'curiosities', texts: masked.slice(0, 2), extra: easiest },
	]
}

/**
 * The soundtrack clip the screen should be playing: only while the film can still be guessed, in the
 * question or while its rebound is on offer. However the question ends (a guess, «No lo sé», the clock,
 * the end of the game), the phase moves on and the clip stops with it.
 */
export function turnClip(s: Pick<Snapshot, 'phase' | 'clue' | 'offer'>): string | null {
	if (s.clue?.kind !== 'soundtrack') return null
	const guessing = s.phase === 'guess' || (s.phase === 'rebound' && s.offer?.kind === 'rebound')
	return guessing ? s.clue.audio.url : null
}

/**
 * How many emojis a clue shows, as the eye counts them: a family joined with zero-width joiners is one,
 * and spaces are none. The screens size the row by it, so every emoji fits. Without `Intl.Segmenter`
 * (some older TV browsers) it counts code points, which can only make the row smaller, never cut it.
 */
export function emojiCount(text: string): number {
	const Segmenter = (Intl as { Segmenter?: new () => { segment(text: string): Iterable<{ segment: string }> } }).Segmenter
	const parts = Segmenter ? Array.from(new Segmenter().segment(text), (part) => part.segment) : Array.from(text)
	return parts.filter((part) => part.trim() && !/^[‍️]$/.test(part)).length
}
