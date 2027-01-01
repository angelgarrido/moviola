// The camera of «Escenas de sofá»: what part of the stage each level shows, and the way from one to the next.
import type { Scene, View } from './kit'

const WHOLE: View = [0, 0, 1600]

/** What a level shows: 0 the close-up, 1 wider, 2 the whole stage */
export const shotAt = (scene: Scene, level: number): View => scene.views[level] ?? WHOLE

/** The shot `progress` of the way (0 to 1) between two, leaving and arriving gently */
export function between(from: View, to: View, progress: number): View {
	const t = Math.min(1, Math.max(0, progress))
	const eased = t * t * (3 - 2 * t)
	return [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * eased) as View
}

export const viewBox = ([x, y, width]: View) => `${x} ${y} ${width} ${(width * 9) / 16}`
