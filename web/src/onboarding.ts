// The «¿Cómo se juega?» guide on the TV: its pages and how a remote moves through them.
// Pure logic only; the popup itself is drawn by guideView.ts. It never opens on its own.
import type { Character, Mood } from './characters'
import { defaultOptions, POINTS } from './game'

export interface GuidePage {
	title: string
	text: string
	character: Character
	mood: Mood
	/** The character's body colour, one of the team colours */
	color: string
}

/** Points as players read them: «+2», «−1» (a real minus sign) */
const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`)

// The numbers come from the rules, so the guide can't drift from the game
export const GUIDE_PAGES: readonly GuidePage[] = [
	{ title: 'Adivina la peli', text: 'Un fotograma, un póster o un reparto. Vuestro equipo tiene que decir qué película es.', character: 'robot', mood: 'thinking', color: '#4da3ff' },
	{ title: 'Vuestro móvil es el mando', text: 'Escanead el QR de la tele, elegid equipo y ya está. No hay que instalar nada.', character: 'alien', mood: 'happy', color: '#3ecf8e' },
	{
		title: '¡Lo sé!',
		text: `Pulsadlo y decidlo en voz alta. Un rival destapa el título y dice si acertasteis. ${POINTS.clean} puntos sin ayuda, ${POINTS.opened} con el plano abierto, ${POINTS.hinted} con la moviola.`,
		character: 'mago',
		mood: 'idea',
		color: '#c77dff',
	},
	{
		title: 'A vuestra línea del tiempo',
		text: `Colocad la peli antes o después de las vuestras según su año. Hueco correcto: ${signed(POINTS.placed)} y os la quedáis; hueco equivocado: ${signed(POINTS.misplaced)}.`,
		character: 'dino',
		mood: 'proud',
		color: '#ffb347',
	},
	{
		title: 'Rebotes y robos',
		text: `Si falláis, otro equipo puede rebotar. Y mientras otro equipo adivina, podéis pulsar ¡Robo! (${defaultOptions().stealsPerTeam} por partida): si acertáis, os la lleváis; si falláis, ${signed(POINTS.stealPenalty)}.`,
		character: 'ninja',
		mood: 'sneaky',
		color: '#ff5d5d',
	},
	{ title: 'Más puntos, gana', text: '«No lo sé» nunca resta. Gana el equipo con más puntos al acabar las rondas.', character: 'vaquero', mood: 'party', color: '#ff7ac6' },
]

export type GuideAction = 'next' | 'back' | 'close'

/** The page after `action`, or null when the guide closes. Going past the last page closes it; back stops at the first. */
export function movePage(page: number, action: GuideAction): number | null {
	const last = GUIDE_PAGES.length - 1
	if (action === 'close') return null
	if (action === 'back') return Math.max(0, page - 1)
	return page >= last ? null : page + 1
}

export function primaryLabel(page: number) {
	return page >= GUIDE_PAGES.length - 1 ? '¡A jugar!' : 'Siguiente'
}

/** The Back key of TV remotes: LG webOS (461) and Samsung Tizen (10009) */
const REMOTE_BACK = [461, 10009]

/**
 * What a key does while the guide is open; null leaves it to the browser. Old TV browsers may send
 * no `key` at all (or «Unidentified»), so the key code is checked too.
 */
export function guideKey(event: { key: string; keyCode: number; repeat?: boolean }): GuideAction | 'press' | 'swallow' | null {
	const { key, keyCode, repeat } = event
	if (key === 'ArrowRight' || key === 'Right' || keyCode === 39) return 'next'
	if (key === 'ArrowLeft' || key === 'Left' || keyCode === 37) return 'back'
	// A held Enter repeats: only the first press counts, or it would race through the pages and, once the guide
	// closes, press the button that opened it
	if (key === 'Enter' || keyCode === 13) return repeat ? 'swallow' : 'press'
	if (key === 'Escape' || key === 'Esc' || key === 'Backspace' || keyCode === 27 || keyCode === 8 || REMOTE_BACK.includes(keyCode)) return 'close'
	return null
}
