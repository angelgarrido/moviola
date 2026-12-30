// The rules a famous line must pass before the collect step keeps it as a quote question. They are in
// code, not only in the prompt, because the prod review of 2026-12-30 found the model's picks raw: stage
// directions and speaker names inside the line, lines too long to read aloud, strong swearing, the same
// line twice in other words and, mostly, lines only a fan would place.

import { Difficulty } from './model.js'
import type { FoundQuote } from './outputs.js'
import { normalise } from './text.js'

/**
 * The lowest fame kept, on quote.v2.md's scale: 4 is a line most people who saw the film remember. A 3
 * is a line its fans recognise, and in a party room most players can't place it; those made most of the
 * 153 obscure quotes in prod.
 */
export const QUOTE_FAME_FLOOR = 4
/** The top of the scale: a line people quote without having seen the film, worth keeping in English when no dub is found */
export const TOP_QUOTE_FAME = 5
/** A film's quotes in the bank, held ones included: a film is one guess, and prod had films with twenty */
export const QUOTES_PER_FILM = 3
/** Longer than this, a line is a speech: too long to read aloud on the TV and still recognise */
export const MAX_QUOTE_CHARS = 140
/** Two lines sharing more than this share of the shorter one's words are the same line */
export const NEAR_DUPLICATE_SHARE = 0.6
/** Dub calls one film may make: one per quote it can keep, and one more for a line whose dub is missing */
export const DUB_CALLS_PER_FILM = QUOTES_PER_FILM + 1

/** «[camera zooms in]», «(laughs)» */
const STAGE_DIRECTION = /\[[^\]]*\]|\([^)]*\)/g
/** «Hedwig: », «Darth Vader: », at the start or after a sentence (a dialogue's second speaker); every word capitalised */
const SPEAKER = /(^|[.!?…]\s+)\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’.-]*){0,2}:\s+/gu

/**
 * Strong swearing and slurs, English and Spanish, as whole words. Mild words (damn, shit, mierda, bitch)
 * stay: famous lines have them, and a party room hears worse.
 */
const STRONG_SWEARING = new Set([
	'cunt',
	'cocksucker',
	'faggot',
	'nigger',
	'puta',
	'puto',
	'putas',
	'hijoputa',
	'joder',
	'jodido',
	'jodida',
	'jódete',
	'jodete',
	'coño',
	'cabrón',
	'cabron',
	'cabrona',
	'gilipollas',
	'polla',
	'cojones',
	'follar',
	'maricón',
	'maricon',
	'chingada',
	'chingar',
	'pendejo',
])

/** The line without stage directions or speaker names, and with single spaces */
export function cleanQuote(line: string): string {
	return line
		.replace(STAGE_DIRECTION, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(SPEAKER, '$1')
		.replace(/\s+([,.;:!?…])/g, '$1')
		.replace(/^[\s,;:—–-]+/, '')
		.trim()
}

export function hasStrongSwearing(line: string): boolean {
	return line
		.toLowerCase()
		.split(/[^\p{L}]+/u)
		.some((word) => word.includes('fuck') || STRONG_SWEARING.has(word))
}

/** Why a cleaned line can't be a quote, or null when it can */
export function quoteProblem(line: string): 'empty' | 'too long' | 'swearing' | null {
	if (!line) return 'empty'
	if (line.length > MAX_QUOTE_CHARS) return 'too long'
	if (hasStrongSwearing(line)) return 'swearing'
	return null
}

const wordsOf = (line: string) => new Set(normalise(line).split(' ').filter(Boolean))

/** Measured on the shorter line, so a cut of a longer line counts as the same line */
export function nearDuplicate(a: string, b: string): boolean {
	const [one, other] = [wordsOf(a), wordsOf(b)]
	const shorter = Math.min(one.size, other.size)
	if (!shorter) return false
	const shared = [...one].filter((word) => other.has(word)).length
	return shared / shorter > NEAR_DUPLICATE_SHARE
}

/** A famous line is easier the better known it is */
export function quoteDifficulty(fame: number): Difficulty {
	return fame >= TOP_QUOTE_FAME ? Difficulty.Easy : fame >= QUOTE_FAME_FLOOR ? Difficulty.Medium : Difficulty.Hard
}

/**
 * A film's candidate lines worth keeping, cleaned, the best known first: at or above the fame floor,
 * usable once cleaned, and not a near-duplicate of a line the film holds or of a better one. At equal
 * fame a line from a Spanish page goes first, as it needs no dub. The caller takes them in order.
 */
export function rankQuotes<T extends FoundQuote & { spanish: boolean }>(found: T[], held: string[]): T[] {
	const usable = found
		.map((candidate) => ({ ...candidate, quote: cleanQuote(candidate.quote) }))
		.filter((candidate) => candidate.fame >= QUOTE_FAME_FLOOR && !quoteProblem(candidate.quote))
		.sort((a, b) => b.fame - a.fame || Number(b.spanish) - Number(a.spanish))
	const kept: T[] = []
	for (const candidate of usable) {
		if ([...held, ...kept.map((other) => other.quote)].some((line) => nearDuplicate(line, candidate.quote))) continue
		kept.push(candidate)
	}
	return kept
}
