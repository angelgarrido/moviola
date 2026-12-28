import type { ClueKind, Snapshot } from './types'

/**
 * What a team's phone draws above its controls:
 * - `screen`: the small 16:9 copy of the TV, for what is a picture (a frame, a poster, faces, emojis)
 * - `card`: the question as text that wraps at the phone's width, never cut off by a 16:9 box
 * - `none`: nothing, because the controls below already say it all
 *
 * The TV shows the question and its options to the room; the phone needs the whole question and its
 * own answer buttons, so the options never go in the card (see `ui.ts`).
 */
export type PhoneStage = 'screen' | 'card' | 'none'

/** Clues that are words: at a phone's width the TV's 16:9 box would clip them */
const TEXT_CLUES: ClueKind[] = ['quiz', 'curiosities', 'synopsis', 'characters']

export function phoneStage(s: Snapshot): PhoneStage {
	// «Era esta película»: the controls are the solution card (poster, title, «Continuar») and need the room
	if (s.phase === 'answer') return 'none'
	// The question, its film and, at the end, the summary: all text, and the timer bar stays below it
	if (s.phase === 'lightning' && s.lightning) return 'card'
	const kind = s.clue?.kind
	if (!kind || !TEXT_CLUES.includes(kind)) return 'screen'
	// Once a «Quiz» question is answered the controls say how it went and what is next
	if (kind === 'quiz') return s.phase === 'guess' ? 'card' : 'none'
	// Placing, the timeline needs the room; the screen copy gives way on its own when it is short
	return s.phase === 'place' ? 'screen' : 'card'
}
