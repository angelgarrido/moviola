// Quiz clues: other ways to guess the film besides a frame. Each one is built from the film's
// TMDB details and has three levels, from hardest to easiest, worth 3, 2 and 1 points like the
// frame, its wider shot and the moviola. Pure: no DOM, no network, no randomness.
import type { Clue, ClueKind, SoundtrackClip } from './types'

export const CLUE_KINDS: { id: ClueKind; name: string }[] = [
	{ id: 'frame', name: 'Fotograma' },
	{ id: 'poster', name: 'Póster oculto' },
	{ id: 'cast', name: 'Reparto' },
	{ id: 'characters', name: 'Personajes' },
	{ id: 'synopsis', name: 'Sinopsis' },
	{ id: 'soundtrack', name: 'Banda sonora' },
	{ id: 'emoji', name: 'Emojis' },
]

/**
 * The kinds that existed before saved settings recorded which ones they knew (`cluesKnown`). «Personajes»
 * counts as known: it only renamed the tagline, which the game maps on its own.
 */
const KINDS_BEFORE_RECORD: ClueKind[] = ['frame', 'poster', 'cast', 'characters', 'synopsis']

/**
 * The clue kinds to start the lobby with from the settings a screen saved: what was chosen, plus every
 * kind added since they were saved, which the host never had the chance to turn on. Without it, a TV
 * that saved its settings before «Banda sonora» and «Emojis» would never draw them. Undefined when
 * nothing was saved, so the game's defaults stand.
 */
export function savedClues(saved: { clues?: ClueKind[]; cluesKnown?: ClueKind[] }): ClueKind[] | undefined {
	if (!Array.isArray(saved.clues)) return undefined
	const known = Array.isArray(saved.cluesKnown) ? saved.cluesKnown : KINDS_BEFORE_RECORD
	const added = CLUE_KINDS.map((kind) => kind.id).filter((kind) => !known.includes(kind) && !saved.clues!.includes(kind))
	return [...saved.clues, ...added]
}

/** How often each kind comes up when chosen: the pictures are the heart of the game */
export const CLUE_WEIGHTS: Record<ClueKind, number> = { frame: 4, poster: 3, cast: 1, characters: 1, synopsis: 2, soundtrack: 1, emoji: 1 }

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
 * The levels of an «Emojis» turn: the plot in emojis alone, then the genres, then the lead too. The
 * emojis come from the question bank, whose check refuses a literal picture of the title; never the year.
 */
export function emojiClue(emojis: string, detail: any): Clue[] {
	return extras(detail ?? {}).map((extra) => ({ kind: 'emoji' as const, emojis, extra }))
}
