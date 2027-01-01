// Plain words for what is happening, so nobody in the room has to work it out. The TV line is the
// same for everyone; the phone step depends on whose move it is. Pure: reads only the snapshot.
import { POINTS } from './game'
import type { Snapshot, Tone } from './types'

export interface Narration {
	text: string
	tone: Tone
}

const info = (text: string): Narration => ({ text, tone: 'info' })
/** The button is about to press itself: nobody asked to wait */
const counting = (s: Snapshot) => s.autoPress?.paused === false
const seconds = (s: Snapshot) => Math.round((s.autoPress?.total ?? 0) / 1000)

export function tvLine(s: Snapshot): Narration | null {
	const actor = s.teams[s.actor]?.name ?? ''
	if (s.phase === 'pass') return info(counting(s) ? `Le toca a ${actor}: ¡acción en ${seconds(s)} segundos!` : `Le toca a ${actor}: que pulse «¡Acción!»`)
	if (s.phase === 'lightning' && s.lightning) {
		const l = s.lightning
		if (l.done && s.teams.length === 1) return info(l.done.perfect ? 'Fin de la ronda relámpago · ¡pleno! +1' : `Fin de la ronda relámpago · ${l.done.right[0] ?? 0} de ${l.total}`)
		if (s.teams.length === 1) return info(`Ronda relámpago · pregunta ${l.index + 1} de ${l.total}`)
		if (l.done) return info(l.done.bonus === null ? 'Fin de la ronda relámpago · nadie acertó' : `Fin de la ronda relámpago · bonus para ${s.teams[l.done.bonus]?.name ?? ''}`)
		return info(`Ronda relámpago · pregunta ${l.index + 1} de ${l.total} · responded todos a la vez`)
	}
	if (s.phase === 'loading') return info(s.error ? s.error : 'Preparando la película…')
	if (s.phase === 'reveal' && s.reveal) return info(`Era «${s.reveal.title}» (${s.reveal.year})`)
	if (s.phase === 'answer' && s.solution) return info(`Era «${s.solution.title}» · ahora coloca ${actor}`)
	if (s.phase === 'rebound' && s.offer) {
		return info(
			s.offer.kind === 'rebound'
				? `¡Rebote! El primer equipo que lo pida se lo lleva · vale ${POINTS.rebound}`
				: `«${s.offer.title ?? ''}» · ¡Rebote de línea! El primer equipo que lo pida la coloca en la suya`,
		)
	}
	if (s.phase === 'place' && s.place) {
		// The movie's result stays up while the card is placed: a fail shouldn't vanish with the card
		const mark = s.place.tone === 'good' ? '✓ ' : s.place.tone === 'bad' ? '✗ ' : ''
		const result = s.place.msg.replace(/\.$/, '') // the log line's period would sit oddly before «·»
		const title = s.place.title ? `«${s.place.title}» · ` : ''
		// While the gap just placed in shows its verdict, the verdict is the news: who places next comes after it
		if (s.place.result) return { text: `${title}${mark}${result}`, tone: s.place.tone }
		const next = s.kind === 'lineRebound' ? `rebote de línea para ${actor}` : `ahora coloca ${actor}`
		return { text: `${title}${mark}${result ? `${result} · ` : ''}${next}`, tone: s.place.tone }
	}
	if (s.phase === 'guess' && s.guess) {
		const g = s.guess
		const solo = s.teams.length === 1
		if (g.answer) return info(`«${g.answer.title}»${g.answer.saga ? ` (saga ${g.answer.saga})` : ''} · ${solo ? '¿la has acertado? Sé sincero' : `¿lo ha dicho bien ${actor}?`}`)
		if (g.claimed) return info(solo ? '¡La sabes! Dila en voz alta y destápala' : `¡${actor} lo sabe! Escuchad su respuesta`)
		const worth = g.worth != null ? ` · vale ${g.worth}` : ''
		if (g.hinting) return info(`Moviola en marcha${worth}`)
		if (s.kind === 'rebound') return info(`Rebote para ${actor}${worth}`)
		if (s.kind === 'steal') return info(`¡${actor} roba!${worth} · −${-POINTS.stealPenalty} si falla`)
		const clue = s.clue
		if (clue?.kind === 'draw' || clue?.kind === 'mime') {
			if (!clue.acting) return info(`${actor}: ¿quién ${clue.kind === 'draw' ? 'dibuja' : 'hace la mímica'}? Que lo pulse en su móvil`)
			return info(`${clue.kind === 'draw' ? `Dibuja alguien de ${actor}` : `Mímica de ${actor}, sin hablar`}: ¡adivinadla!${worth}`)
		}
		return info(`Adivina ${actor}${worth}`)
	}
	return null
}

/** What the phone of `team` should do now; null for a phone that hasn't picked a team */
export function padStep(s: Snapshot, team: number | null): Narration | null {
	if (team == null || !s.teams[team]) return null
	const ours = team === s.actor
	const actor = s.teams[s.actor]?.name ?? ''
	if (s.phase === 'lightning' && s.lightning && !s.lightning.reveal && !s.lightning.done) {
		return info(s.lightning.answered.includes(team) ? 'Respuesta enviada. Esperad a los demás.' : '¡Ronda relámpago! Elegid la respuesta antes de que se acabe el tiempo.')
	}
	if (s.phase === 'pass' && counting(s))
		return info(ours ? `Os toca: empieza en ${seconds(s)} segundos. ¿No estáis listos? Pulsad «¡Esperad!».` : `Le toca a ${actor}: empieza en ${seconds(s)} segundos.`)
	if (s.phase === 'pass') return info(ours ? 'Os toca: pulsad «¡Acción!» cuando estéis listos.' : `Le toca a ${actor}.`)
	if (s.phase === 'rebound' && s.offer) {
		if (team === s.offer.from) return info('El rebote está en juego: a ver quién lo pide.')
		return info(s.offer.kind === 'rebound' ? 'Si la sabéis, pulsad «¡Rebote!»: solo se lo lleva el primero.' : 'Si creéis que encaja en vuestra línea, pulsad «¡Rebote!»: solo el primero.')
	}
	if (s.phase === 'answer') return info(ours ? 'Era esta película. Pulsad «Continuar» para colocarla en vuestra línea.' : `Era esta película. Ahora la coloca ${actor}.`)
	if (s.phase === 'place' && s.place?.result) return { text: s.place.msg, tone: s.place.tone }
	if (s.phase === 'place') return info(ours ? 'Colocad la película en vuestra línea: tocad un hueco y confirmad.' : `${actor} está colocando la película.`)
	if (s.phase !== 'guess' || !s.guess) return null
	const g = s.guess
	// Alone, the player answers and judges: nobody else is in the room to do it
	if (ours && s.teams.length === 1) {
		if (g.answer) return info('¿Era esa? Sé sincero: Acertó, Solo la saga o Falló.')
		if (g.claimed) return info('Dila en voz alta y pulsa «Destapar».')
	}
	if (ours) {
		if (g.answer) return info('Un rival decide si la habéis acertado.')
		if (g.claimed) return info('Decid la película en voz alta. Un rival la destapará.')
		// A «Quiz» turn is answered with an option, also aloud: there is no «¡Lo sé!»
		if (s.clue?.kind === 'quiz') return info('Os toca: elegid la respuesta; si no la sabéis, «No lo sé».')
		// The performer's own phone shows the title and the paper instead (ui.ts): these are for the rest of the team
		const clue = s.clue
		if (clue?.kind === 'draw' || clue?.kind === 'mime') {
			const draw = clue.kind === 'draw'
			if (!clue.acting)
				return info(`Uno de vosotros ${draw ? 'dibuja la película' : 'hace la mímica'}: que pulse «${draw ? 'Dibujo yo' : 'Actúo yo'}» y verá el título en su móvil. Los demás, a adivinar.`)
			const what = draw ? 'Adivinad lo que dibuja vuestro compañero' : 'Adivinad la mímica de vuestro compañero'
			return info(s.opts.aloud ? `${what}. Si la sabéis, «¡Lo sé!» y decidla en voz alta.` : `${what} y escribid el título.`)
		}
		return info(s.opts.aloud ? 'Os toca. Si la sabéis, pulsad «¡Lo sé!» y decidla en voz alta; si no, «No lo sé».' : 'Os toca: escribid el título y elegidlo de la lista.')
	}
	if (g.answer) return info('¿La dijeron bien? Decidid: Acertó, Solo la saga o Falló.')
	if (g.claimed) return info(`Escuchad a ${actor} y, cuando la hayan dicho, pulsad «Destapar».`)
	if (g.stealable && s.teams[team].steals > 0) return info(`Responde ${actor}. Si la sabéis, ¡robad! (−${-POINTS.stealPenalty} si falláis)`)
	return info(`Responde ${actor}. Esperad vuestro turno.`)
}

/**
 * Something for this team's phone to do right now, as a key that stays the same while the moment
 * lasts: the phone buzzes when it changes, not on every snapshot. Null when there is nothing to do.
 */
export function attentionKey(s: Snapshot, team: number | null): string | null {
	if (team == null || !s.teams[team]) return null
	const moment = `${s.turn}:${s.phase}:${s.kind}`
	// A rebound on offer is for every team but the one that missed
	if (s.phase === 'rebound') return s.offer && team !== s.offer.from ? `offer:${s.turn}:${s.offer.kind}` : null
	if (team === s.actor && (s.phase === 'guess' || s.phase === 'place' || s.phase === 'pass')) {
		// Once it has claimed, the team is talking, not reading its phone
		return s.phase === 'guess' && s.guess?.claimed ? null : `act:${moment}`
	}
	// A rival is asked to uncover the answer, and then judge it: one buzz for both
	if (s.phase === 'guess' && s.guess?.claimed && team !== s.actor) return `judge:${moment}`
	return null
}

/**
 * Where the turn is, for the header on the TV and the phones: whose turn it is, which of its two steps
 * (guess the film, then place it on the timeline) is on, and, when another team is the one acting, why.
 * Rebounds and steals hand the turn around, and the room lost track of who was placing.
 */
export interface TurnStage {
	owner: number
	step: 'guess' | 'place' | 'done'
	note: string | null
	/** One player: no team to name, and nobody else ever acts */
	solo: boolean
}

export function turnStage(s: Snapshot): TurnStage | null {
	const actor = s.teams[s.actor]?.name ?? ''
	const stage = (step: TurnStage['step'], note: string | null = null): TurnStage => ({ owner: s.owner, step, note, solo: s.teams.length === 1 })
	if (s.phase === 'guess') {
		if (s.kind === 'steal') return stage('guess', `Robo de ${actor}`)
		if (s.kind === 'rebound') return stage('guess', `Rebote: juega ${actor}`)
		return stage('guess')
	}
	if (s.phase === 'rebound') return s.offer?.kind === 'lineRebound' ? stage('place', '¡Rebote de línea en juego!') : stage('guess', '¡Rebote en juego!')
	if (s.phase === 'answer') return stage('guess')
	if (s.phase === 'place') {
		if (s.kind === 'stealLine') return stage('place', `${actor} robó la película`)
		if (s.kind === 'lineRebound') return stage('place', `Rebote de línea: coloca ${actor}`)
		return stage('place')
	}
	if (s.phase === 'reveal') return stage('done')
	return null
}

export interface StageCard {
	/** Changes when another team takes the card, so the card shows once per team that places */
	key: string
	headline: string
	detail: string
	team: number
}

/**
 * The card that opens the timeline, on the TV and the phones: says that the guessing is over and who
 * places now, in its colour. `team`: the phone's own team, which is told it is its move; null on the TV.
 */
export function stageCard(s: Snapshot, team: number | null): StageCard | null {
	if (s.phase !== 'place' || !s.place || s.place.result) return null
	const actor = s.teams[s.actor]?.name ?? ''
	const card = (headline: string, detail: string): StageCard => ({ key: `${s.turn}:${s.kind}:${s.actor}`, headline, detail, team: s.actor })
	// One player: spoken to as «tú», with no team name, as the rest of the solo game does
	if (s.teams.length === 1) return team === s.actor ? card('¡Te toca colocar!', 'En tu línea de tiempo') : card('Línea de tiempo', 'Colócala en tu línea')
	if (team === s.actor) {
		if (s.kind === 'stealLine') return card('¡Os toca colocar!', 'La habéis robado: a vuestra línea')
		if (s.kind === 'lineRebound') return card('¡Os toca colocar!', 'Rebote de línea: en vuestra línea')
		return card('¡Os toca colocar!', 'En vuestra línea de tiempo')
	}
	if (s.kind === 'stealLine') return card('Línea de tiempo', `${actor} robó la película: la coloca en su línea`)
	if (s.kind === 'lineRebound') return card('Rebote de línea', `Ahora coloca ${actor}`)
	return card('Línea de tiempo', `Coloca ${actor}`)
}

/**
 * What the move in play is worth, in a few words for a badge on the TV and the phones, so everyone
 * knows what is at stake: «Jugáis por 3 puntos», «Robo por 3 · −2 si falla», «Colocar: +2 · −1 si falla».
 * Nothing while a verdict is showing or between turns.
 */
/** `team`: the phone's own team; null on the TV, which speaks to the team in turn */
export function stakes(s: Snapshot, team: number | null = null): string | null {
	if (s.phase === 'guess' && s.guess?.worth != null) {
		const worth = s.guess.worth
		if (s.kind === 'steal') return `Robo por ${worth} · ${minus(POINTS.stealPenalty)} si falla`
		if (s.kind === 'rebound') return `Rebote por ${worth}`
		const points = `${worth} ${worth === 1 ? 'punto' : 'puntos'}`
		// Another team's phone is only told what is at stake: it is not the one playing
		if (team != null && team !== s.actor) return `Por ${points}`
		// Spoken to the team in turn: «jugáis», or «juegas» to the one player
		return `${s.teams.length === 1 ? 'Juegas' : 'Jugáis'} por ${points}`
	}
	if (s.phase === 'place' && s.place && !s.place.result) {
		if (s.kind === 'stealLine') return `Colocar: +${POINTS.stolenPlaced} · ${minus(POINTS.stealPenalty)} si falla`
		if (s.kind === 'lineRebound') return `Colocar: +${POINTS.placed} · fallar no resta`
		return `Colocar: +${POINTS.placed} · ${minus(POINTS.misplaced)} si falla`
	}
	return null
}

/** A penalty with a real minus sign, as the rest of the screen writes it */
const minus = (points: number) => `−${Math.abs(points)}`
