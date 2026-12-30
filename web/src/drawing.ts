// «Dibújala»: the drawing a player makes on their phone, as the screen keeps it. The performer's phone
// sends its strokes in small batches; the screen checks each one and keeps them in the snapshot, which
// the TV and the phones draw. Pure: no DOM, no network.
import type { Stroke } from './types'

/** The paper is this many units across and down, whatever its shape (`ratio` in the clue): whole numbers travel short */
export const PAPER = 1000
/** The inks on the phone's palette, by index; the screen draws them the same */
export const INK_COLORS = ['#15171c', '#d93a3a', '#2a64d6']
/** Fine and thick, in paper units across */
export const INK_WIDTHS = [8, 24]
/** The most numbers (x and y each count) one batch may carry; a phone sends a batch every fraction of a second */
export const MAX_BATCH = 200
/**
 * The most numbers a whole drawing may hold. At up to 5 characters each that is about 40 KB, well under
 * IoT Core's 128 KB message, with room for the rest of the snapshot. Past it the ink runs out until «Borrar».
 */
export const MAX_INK = 8000
/**
 * The most strokes a drawing may hold: each costs some 30 bytes beyond its points, so a drawing of
 * dots alone would outgrow the message long before it ran out of ink
 */
export const MAX_STROKES = 300
/** Stroke ids are the phone's own count; a bound keeps a bad one from being anything but a number */
const MAX_STROKE_ID = 100_000

export interface StrokeBatch {
	id: unknown
	c: unknown
	w: unknown
	p: unknown
}

const isIndex = (value: unknown, length: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < length

/** Whether a batch from a phone can be drawn: a known ink and width, and whole points on the paper */
function isValid(batch: StrokeBatch): batch is { id: number; c: number; w: number; p: number[] } {
	const { id, c, w, p } = batch
	if (!isIndex(id, MAX_STROKE_ID) || !isIndex(c, INK_COLORS.length) || !isIndex(w, INK_WIDTHS.length)) return false
	if (!Array.isArray(p) || p.length < 2 || p.length % 2 !== 0 || p.length > MAX_BATCH) return false
	return p.every((n) => Number.isInteger(n) && n >= 0 && n <= PAPER)
}

const inkOf = (strokes: Stroke[]) => strokes.reduce((sum, stroke) => sum + stroke.p.length, 0)

/**
 * Adds a batch to the drawing: a new stroke, or more of the one with its id (whose ink and width stay,
 * so a late batch can't recolour it). Batches carry the stroke's id rather than «this starts a new
 * line», so a lost batch only leaves a gap instead of joining two strokes. False when it is refused.
 */
export function addBatch(strokes: Stroke[], batch: StrokeBatch): boolean {
	if (!isValid(batch) || inkOf(strokes) + batch.p.length > MAX_INK) return false
	const stroke = strokes.find((s) => s.id === batch.id)
	if (stroke) stroke.p.push(...batch.p)
	else if (strokes.length >= MAX_STROKES) return false
	else strokes.push({ id: batch.id, c: batch.c, w: batch.w, p: [...batch.p] })
	return true
}

/** «Deshacer»: removes the stroke with that id; false when there is none */
export function removeStroke(strokes: Stroke[], id: unknown): boolean {
	const index = strokes.findIndex((s) => s.id === id)
	if (index < 0) return false
	strokes.splice(index, 1)
	return true
}

/** The shape of the paper (width over height) a phone asked for, kept between a tall phone's and a wide one's */
export const RATIO_RANGE = { min: 0.4, max: 2.5, fallback: 0.75 }

export function paperRatio(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return RATIO_RANGE.fallback
	return Math.min(RATIO_RANGE.max, Math.max(RATIO_RANGE.min, Math.round(value * 100) / 100))
}
