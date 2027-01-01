import { describe, expect, it } from 'vitest'
import { defaultOptions } from '../game'
import { attentionKey, padStep, stageCard, stakes, turnStage, tvLine } from '../narrate'
import type { Snapshot } from '../types'

const guess = (extra: Partial<NonNullable<Snapshot['guess']>> = {}): Snapshot['guess'] => ({
	msg: '',
	triesLeft: 2,
	canHint: true,
	canOpen: true,
	hinting: false,
	stealable: true,
	worth: 3,
	...extra,
})

function snapshot(extra: Partial<Snapshot> = {}): Snapshot {
	const teams = ['Rojos', 'Azules', 'Verdes'].map((name, id) => ({ id, name, color: '#fff', avatar: 'a', score: 0, steals: 2, timeline: [], pads: 1 }))
	return { v: 1, room: 'TEST1', phase: 'guess', opts: defaultOptions(), teams, turn: 0, owner: 0, actor: 0, kind: 'turn', guess: guess(), ...extra }
}

describe('TV line', () => {
	it.each([
		['the team in turn guessing', snapshot(), 'Adivina Rojos · vale 3'],
		['a rebound', snapshot({ actor: 1, kind: 'rebound', guess: guess({ worth: 2 }) }), 'Rebote para Azules · vale 2'],
		['a steal', snapshot({ actor: 2, kind: 'steal', guess: guess({ worth: 3 }) }), '¡Verdes roba! · vale 3 · −2 si falla'],
		['the moviola running', snapshot({ guess: guess({ hinting: true, worth: 1 }) }), 'Moviola en marcha · vale 1'],
		['«¡Lo sé!»', snapshot({ guess: guess({ claimed: true }) }), '¡Rojos lo sabe! Escuchad su respuesta'],
		['the uncovered title', snapshot({ guess: guess({ claimed: true, answer: { title: 'Tiburón' } }) }), '«Tiburón» · ¿lo ha dicho bien Rojos?'],
		['the uncovered title of a saga', snapshot({ guess: guess({ claimed: true, answer: { title: 'Tiburón 2', saga: 'Tiburón' } }) }), '«Tiburón 2» (saga Tiburón) · ¿lo ha dicho bien Rojos?'],
		['the pass screen', snapshot({ phase: 'pass', guess: undefined }), 'Le toca a Rojos: que pulse «¡Acción!»'],
		['the pass screen counting down', snapshot({ phase: 'pass', guess: undefined, autoPress: { total: 3000, paused: false } }), 'Le toca a Rojos: ¡acción en 3 segundos!'],
		['the reveal', snapshot({ phase: 'reveal', guess: undefined, reveal: { title: 'Tiburón', year: 1975, log: [], last: false } }), 'Era «Tiburón» (1975)'],
		['«Era esta película»', snapshot({ phase: 'answer', guess: undefined, solution: { title: 'Tiburón' } }), 'Era «Tiburón» · ahora coloca Rojos'],
		[
			'a lightning question',
			snapshot({ phase: 'lightning', guess: undefined, lightning: { index: 1, total: 5, question: { kind: 'year', text: '¿Año?', options: ['1', '2', '3', '4'] }, answered: [] } }),
			'Ronda relámpago · pregunta 2 de 5 · responded todos a la vez',
		],
		[
			'the end of a lightning round',
			snapshot({
				phase: 'lightning',
				guess: undefined,
				lightning: { ...{ index: 1, total: 5, question: { kind: 'year', text: '¿Año?', options: ['1', '2', '3', '4'] }, answered: [] }, done: { right: [3, 1, 0], bonus: 0, fastest: 0 } },
			}),
			'Fin de la ronda relámpago · bonus para Rojos',
		],
		[
			'a lightning round nobody won',
			snapshot({
				phase: 'lightning',
				guess: undefined,
				lightning: { ...{ index: 1, total: 5, question: { kind: 'year', text: '¿Año?', options: ['1', '2', '3', '4'] }, answered: [] }, done: { right: [0, 0, 0], bonus: null, fastest: null } },
			}),
			'Fin de la ronda relámpago · nadie acertó',
		],
	])('says what is happening during %s', (_, s, text) => {
		expect(tvLine(s)?.text).toBe(text)
	})

	it.each([
		['a drawing waiting for its artist', snapshot({ clue: { kind: 'draw', acting: false, strokes: [] } }), 'Rojos: ¿quién dibuja? Que lo pulse en su móvil'],
		['a mime waiting for its actor', snapshot({ clue: { kind: 'mime', acting: false } }), 'Rojos: ¿quién hace la mímica? Que lo pulse en su móvil'],
		['a drawing under way', snapshot({ clue: { kind: 'draw', acting: true, strokes: [] } }), 'Dibuja alguien de Rojos: ¡adivinadla! · vale 3'],
		['a mime under way', snapshot({ clue: { kind: 'mime', acting: true } }), 'Mímica de Rojos, sin hablar: ¡adivinadla! · vale 3'],
		['a rebound on a drawing', snapshot({ actor: 1, kind: 'rebound', clue: { kind: 'draw', acting: true, strokes: [] }, guess: guess({ worth: 2 }) }), 'Rebote para Azules · vale 2'],
	])('on a performed turn, says what is happening during %s', (_, s, text) => {
		expect(tvLine(s)?.text).toBe(text)
	})

	it.each([
		['a failed guess', 'bad', '✗ Rojos falla: -1 · ahora coloca Rojos'],
		['a right guess', 'good', '✓ Rojos acierta la película: +3 · ahora coloca Rojos'],
		['«No lo sé»', 'info', 'Rojos no la sabe · ahora coloca Rojos'],
	] as const)('keeps the movie result on screen while the team places, after %s', (_, tone, text) => {
		const msg = `${text.replace(/^[✓✗] /, '').replace(' · ahora coloca Rojos', '')}.` // the log line ends with a period
		const s = snapshot({ phase: 'place', guess: undefined, place: { msg, tone, help: '', line: [] } })
		expect(tvLine(s)).toEqual({ text, tone })
	})

	it('puts the title first once the guessing is over', () => {
		const s = snapshot({ phase: 'place', guess: undefined, place: { msg: 'Rojos no la sabe.', tone: 'info', help: '', line: [], title: 'Tiburón' } })
		expect(tvLine(s)?.text).toBe('«Tiburón» · Rojos no la sabe · ahora coloca Rojos')
	})

	it('says who places a line rebound', () => {
		const s = snapshot({ phase: 'place', actor: 1, kind: 'lineRebound', guess: undefined, place: { msg: 'Rojos la coloca mal: -1.', tone: 'bad', help: '', line: [] } })
		expect(tvLine(s)?.text).toBe('✗ Rojos la coloca mal: -1 · rebote de línea para Azules')
	})

	it.each([
		['right', 'good', '«Tiburón» · ✓ Rojos la pone antes de 1990: bien, +1 y se la queda'],
		['wrong', 'bad', '«Tiburón» · ✗ Rojos la pone antes de 1990: mal, -1'],
	] as const)('during the verdict on a %s gap, says the verdict and not who places next', (_, tone, text) => {
		const msg = tone === 'good' ? 'Rojos la pone antes de 1990: bien, +1 y se la queda.' : 'Rojos la pone antes de 1990: mal, -1.'
		const s = snapshot({ phase: 'place', guess: undefined, place: { msg, tone, help: '', line: [], title: 'Tiburón', aim: 0, result: { slot: 0, ok: tone === 'good' } } })
		expect(tvLine(s)).toEqual({ text, tone })
	})

	it.each([['lobby'], ['end']] as const)('says nothing in the %s', (phase) => {
		expect(tvLine(snapshot({ phase, guess: undefined }))).toBeNull()
	})
})

describe('step on each phone', () => {
	it.each([
		['the answering team, aloud', snapshot(), 0, 'Os toca. Si la sabéis, pulsad «¡Lo sé!» y decidla en voz alta; si no, «No lo sé».'],
		[
			'the answering team on a «Quiz» turn, aloud too',
			snapshot({ clue: { kind: 'quiz', film: { title: 'Tiburón' }, text: '¿Qué animal sale?', options: ['Un gato', 'Un perro'] } }),
			0,
			'Os toca: elegid la respuesta; si no la sabéis, «No lo sé».',
		],
		[
			'a rival on a «Quiz» turn',
			snapshot({ clue: { kind: 'quiz', film: { title: 'Tiburón' }, text: '¿Qué animal sale?', options: ['Un gato', 'Un perro'] }, guess: guess({ stealable: false }) }),
			1,
			'Responde Rojos. Esperad vuestro turno.',
		],
		['the answering team, typing', snapshot({ opts: { ...defaultOptions(), aloud: false } }), 0, 'Os toca: escribid el título y elegidlo de la lista.'],
		[
			'the team in turn while nobody draws yet',
			snapshot({ clue: { kind: 'draw', acting: false, strokes: [] } }),
			0,
			'Uno de vosotros dibuja la película: que pulse «Dibujo yo» y verá el título en su móvil. Los demás, a adivinar.',
		],
		[
			'the team in turn while nobody acts yet',
			snapshot({ clue: { kind: 'mime', acting: false } }),
			0,
			'Uno de vosotros hace la mímica: que pulse «Actúo yo» y verá el título en su móvil. Los demás, a adivinar.',
		],
		[
			'the guessers of a drawing, aloud',
			snapshot({ clue: { kind: 'draw', acting: true, strokes: [] } }),
			0,
			'Adivinad lo que dibuja vuestro compañero. Si la sabéis, «¡Lo sé!» y decidla en voz alta.',
		],
		[
			'the guessers of a mime, typing',
			snapshot({ clue: { kind: 'mime', acting: true }, opts: { ...defaultOptions(), aloud: false } }),
			0,
			'Adivinad la mímica de vuestro compañero y escribid el título.',
		],
		['the answering team after «¡Lo sé!»', snapshot({ guess: guess({ claimed: true }) }), 0, 'Decid la película en voz alta. Un rival la destapará.'],
		['the answering team once uncovered', snapshot({ guess: guess({ claimed: true, answer: { title: 'Tiburón' } }) }), 0, 'Un rival decide si la habéis acertado.'],
		['a rival after «¡Lo sé!»', snapshot({ guess: guess({ claimed: true }) }), 1, 'Escuchad a Rojos y, cuando la hayan dicho, pulsad «Destapar».'],
		['a rival once uncovered', snapshot({ guess: guess({ claimed: true, answer: { title: 'Tiburón' } }) }), 2, '¿La dijeron bien? Decidid: Acertó, Solo la saga o Falló.'],
		['a rival who can steal', snapshot(), 1, 'Responde Rojos. Si la sabéis, ¡robad! (−2 si falláis)'],
		["a rival who can't steal", snapshot({ guess: guess({ stealable: false }) }), 1, 'Responde Rojos. Esperad vuestro turno.'],
		['the placing team', snapshot({ phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] } }), 0, 'Colocad la película en vuestra línea: tocad un hueco y confirmad.'],
		['another team while placing', snapshot({ phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] } }), 2, 'Rojos está colocando la película.'],
		['the team on the pass screen', snapshot({ phase: 'pass', guess: undefined }), 0, 'Os toca: pulsad «¡Acción!» cuando estéis listos.'],
		[
			'the team on the pass screen counting down',
			snapshot({ phase: 'pass', guess: undefined, autoPress: { total: 3000, paused: false } }),
			0,
			'Os toca: empieza en 3 segundos. ¿No estáis listos? Pulsad «¡Esperad!».',
		],
		['another team on the pass screen counting down', snapshot({ phase: 'pass', guess: undefined, autoPress: { total: 3000, paused: false } }), 1, 'Le toca a Rojos: empieza en 3 segundos.'],
		['another team on the pass screen', snapshot({ phase: 'pass', guess: undefined }), 1, 'Le toca a Rojos.'],
		[
			'a team in a lightning question',
			snapshot({ phase: 'lightning', guess: undefined, lightning: { index: 1, total: 5, question: { kind: 'year', text: '¿Año?', options: ['1', '2', '3', '4'] }, answered: [] } }),
			2,
			'¡Ronda relámpago! Elegid la respuesta antes de que se acabe el tiempo.',
		],
		[
			'a team that already answered',
			snapshot({
				phase: 'lightning',
				guess: undefined,
				lightning: { ...{ index: 1, total: 5, question: { kind: 'year', text: '¿Año?', options: ['1', '2', '3', '4'] }, answered: [] }, answered: [2] },
			}),
			2,
			'Respuesta enviada. Esperad a los demás.',
		],
	])('tells %s what to do', (_, s, team, text) => {
		expect(padStep(s, team)?.text).toBe(text)
	})

	it.each([
		['the team in turn', 0, 'Era esta película. Pulsad «Continuar» para colocarla en vuestra línea.'],
		['another team', 1, 'Era esta película. Ahora la coloca Rojos.'],
	])('on «Era esta película» tells %s what comes next', (_, team, text) => {
		const s = snapshot({ phase: 'answer', guess: undefined, solution: { title: 'Tiburón' } })
		expect(padStep(s, team)?.text).toBe(text)
	})

	it('a rival without steals left is told to wait', () => {
		const s = snapshot()
		s.teams[1].steals = 0
		expect(padStep(s, 1)?.text).toBe('Responde Rojos. Esperad vuestro turno.')
	})

	it.each([0, 1])('during the verdict on a gap, phone %i reads the verdict instead of being asked to place', (team) => {
		const place = { msg: 'Rojos la pone antes de 1990: mal, -1.', tone: 'bad' as const, help: '', line: [], aim: 0, result: { slot: 0, ok: false } }
		expect(padStep(snapshot({ phase: 'place', guess: undefined, place }), team)).toEqual({ text: place.msg, tone: 'bad' })
	})

	it('says nothing to a phone that has not picked a team', () => {
		expect(padStep(snapshot(), null)).toBeNull()
	})
})

describe('when a phone should buzz', () => {
	it.each([
		['its team guesses', snapshot(), 0, true],
		['another team guesses', snapshot(), 1, false],
		["it must uncover a rival's answer", snapshot({ guess: guess({ claimed: true }) }), 1, true],
		['it is the team that claimed', snapshot({ guess: guess({ claimed: true }) }), 0, false],
		['it places', snapshot({ phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] } }), 0, true],
		['its team is on the pass screen', snapshot({ phase: 'pass', guess: undefined }), 0, true],
		['the game is in the lobby', snapshot({ phase: 'lobby', guess: undefined }), 0, false],
		['the phone has no team', snapshot(), null, false],
	])('knows whether the phone has something to do when %s', (_, s, team, buzz) => {
		expect(attentionKey(s, team) != null).toBe(buzz)
	})

	it('changes when the team gets the control again in a new way, so the phone buzzes again', () => {
		const turn = attentionKey(snapshot(), 1)
		const rebound = attentionKey(snapshot({ actor: 1, kind: 'rebound' }), 1)
		const placing = attentionKey(snapshot({ actor: 1, phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] } }), 1)
		expect(turn).toBeNull()
		expect(new Set([rebound, placing]).size).toBe(2)
	})

	it('stays the same while the moment lasts, so it buzzes once and not on every snapshot', () => {
		expect(attentionKey(snapshot({ v: 1 }), 0)).toBe(attentionKey(snapshot({ v: 9, guess: guess({ worth: 2 }) }), 0))
		const uncover = attentionKey(snapshot({ guess: guess({ claimed: true }) }), 1)
		expect(attentionKey(snapshot({ guess: guess({ claimed: true, answer: { title: 'X' } }) }), 1)).toBe(uncover)
	})
})

describe('a rebound on offer', () => {
	const film = snapshot({ phase: 'rebound', guess: undefined, offer: { kind: 'rebound', from: 0 } })
	const line = snapshot({ phase: 'rebound', guess: undefined, offer: { kind: 'lineRebound', from: 1, title: 'Tiburón' } })

	it.each([
		['the film', film, '¡Rebote! El primer equipo que lo pida se lo lleva · vale 2'],
		['the line, with the title already out', line, '«Tiburón» · ¡Rebote de línea! El primer equipo que lo pida la coloca en la suya'],
	])('the TV says %s is up for grabs', (_, s, text) => {
		expect(tvLine(s)).toEqual({ text, tone: 'info' })
	})

	it.each([
		['a rival, for the film', film, 1, 'Si la sabéis, pulsad «¡Rebote!»: solo se lo lleva el primero.'],
		['a rival, for the line', line, 2, 'Si creéis que encaja en vuestra línea, pulsad «¡Rebote!»: solo el primero.'],
		['the team that missed the film', film, 0, 'El rebote está en juego: a ver quién lo pide.'],
		['the team that missed the gap', line, 1, 'El rebote está en juego: a ver quién lo pide.'],
	])('the phone tells %s what to do', (_, s, team, text) => {
		expect(padStep(s, team)).toEqual({ text, tone: 'info' })
	})

	it('buzzes every phone that can ask for it, and not the team that missed', () => {
		expect(attentionKey(film, 1)).not.toBeNull()
		expect(attentionKey(film, 2)).toBe(attentionKey(film, 1))
		expect(attentionKey(film, 0)).toBeNull()
		expect(attentionKey(line, 1)).toBeNull()
		expect(attentionKey(line, 0)).not.toBeNull()
	})
})

describe('solo mode', () => {
	const alone = (extra: Partial<Snapshot> = {}) => {
		const s = snapshot(extra)
		return { ...s, teams: s.teams.slice(0, 1) }
	}
	const question = { index: 1, total: 5, question: { kind: 'year', text: '¿Año?', options: ['1', '2', '3', '4'] }, answered: [] }

	it.each([
		['«¡Lo sé!»', alone({ guess: guess({ claimed: true }) }), '¡La sabes! Dila en voz alta y destápala'],
		['the uncovered title', alone({ guess: guess({ claimed: true, answer: { title: 'Tiburón' } }) }), '«Tiburón» · ¿la has acertado? Sé sincero'],
		['a lightning question', alone({ phase: 'lightning', guess: undefined, lightning: question }), 'Ronda relámpago · pregunta 2 de 5'],
		[
			'a perfect lightning round',
			alone({ phase: 'lightning', guess: undefined, lightning: { ...question, done: { right: [5], bonus: null, fastest: null, perfect: true } } }),
			'Fin de la ronda relámpago · ¡pleno! +1',
		],
		[
			'a lightning round with misses',
			alone({ phase: 'lightning', guess: undefined, lightning: { ...question, done: { right: [3], bonus: null, fastest: null, perfect: false } } }),
			'Fin de la ronda relámpago · 3 de 5',
		],
	])('the TV speaks to the player alone: %s', (_, s, text) => {
		expect(tvLine(s)?.text).toBe(text)
	})

	it.each([
		['«¡Lo sé!»', alone({ guess: guess({ claimed: true }) }), 'Dila en voz alta y pulsa «Destapar».'],
		['the uncovered title', alone({ guess: guess({ claimed: true, answer: { title: 'Tiburón' } }) }), '¿Era esa? Sé sincero: Acertó, Solo la saga o Falló.'],
	])('the phone tells the player alone to judge: %s', (_, s, text) => {
		expect(padStep(s, 0)?.text).toBe(text)
	})
})

describe('where the turn is', () => {
	const placing = (extra: Partial<Snapshot> = {}) => snapshot({ phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] }, ...extra })

	it.each([
		['the team in turn guessing', snapshot(), { owner: 0, step: 'guess', note: null, solo: false }],
		['a steal', snapshot({ actor: 2, kind: 'steal' }), { owner: 0, step: 'guess', note: 'Robo de Verdes', solo: false }],
		['a film rebound', snapshot({ actor: 1, kind: 'rebound' }), { owner: 0, step: 'guess', note: 'Rebote: juega Azules', solo: false }],
		['a rebound on offer', snapshot({ phase: 'rebound', guess: undefined, offer: { kind: 'rebound', from: 0 } }), { owner: 0, step: 'guess', note: '¡Rebote en juego!', solo: false }],
		[
			'a line rebound on offer',
			snapshot({ phase: 'rebound', guess: undefined, offer: { kind: 'lineRebound', from: 0, title: 'Tiburón' } }),
			{ owner: 0, step: 'place', note: '¡Rebote de línea en juego!', solo: false },
		],
		['«Era esta película»', snapshot({ phase: 'answer', guess: undefined, solution: { title: 'Tiburón' } }), { owner: 0, step: 'guess', note: null, solo: false }],
		['the team in turn placing', placing(), { owner: 0, step: 'place', note: null, solo: false }],
		['a thief placing', placing({ actor: 2, kind: 'stealLine' }), { owner: 0, step: 'place', note: 'Verdes robó la película', solo: false }],
		['a line rebound', placing({ actor: 1, kind: 'lineRebound' }), { owner: 0, step: 'place', note: 'Rebote de línea: coloca Azules', solo: false }],
		['the reveal', snapshot({ phase: 'reveal', guess: undefined, reveal: { title: 'Tiburón', year: 1975, log: [], last: false } }), { owner: 0, step: 'done', note: null, solo: false }],
	] as const)('%s', (_, s, stage) => {
		expect(turnStage(s)).toEqual(stage)
	})

	it.each(['lobby', 'pass', 'loading', 'lightning', 'end'] as const)('has no turn to show in %s', (phase) => {
		expect(turnStage(snapshot({ phase, guess: undefined }))).toBeNull()
	})
})

describe('the turn and its card in solo mode', () => {
	const solo = (extra: Partial<Snapshot> = {}) => {
		const s = snapshot({ phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] }, ...extra })
		return { ...s, teams: s.teams.slice(0, 1) }
	}

	it('the card speaks to the one player, without a team name', () => {
		expect(stageCard(solo(), null)).toEqual({ key: '0:turn:0', headline: 'Línea de tiempo', detail: 'Colócala en tu línea', team: 0 })
		expect(stageCard(solo(), 0)).toEqual({ key: '0:turn:0', headline: '¡Te toca colocar!', detail: 'En tu línea de tiempo', team: 0 })
	})

	it('the header shows the steps with no team to name', () => {
		expect(turnStage(solo())).toEqual({ owner: 0, step: 'place', note: null, solo: true })
	})
})

describe('the card that opens the timeline', () => {
	const placing = (extra: Partial<Snapshot> = {}) => snapshot({ phase: 'place', guess: undefined, place: { msg: '', tone: 'info', help: '', line: [] }, ...extra })

	it.each([
		['the team in turn', placing(), null, { headline: 'Línea de tiempo', detail: 'Coloca Rojos', team: 0 }],
		['a thief', placing({ actor: 2, kind: 'stealLine' }), null, { headline: 'Línea de tiempo', detail: 'Verdes robó la película: la coloca en su línea', team: 2 }],
		['a line rebound', placing({ actor: 1, kind: 'lineRebound' }), null, { headline: 'Rebote de línea', detail: 'Ahora coloca Azules', team: 1 }],
		['the placing team, on its phone', placing(), 0, { headline: '¡Os toca colocar!', detail: 'En vuestra línea de tiempo', team: 0 }],
		['a thief, on its phone', placing({ actor: 2, kind: 'stealLine' }), 2, { headline: '¡Os toca colocar!', detail: 'La habéis robado: a vuestra línea', team: 2 }],
		['a line rebound, on its phone', placing({ actor: 1, kind: 'lineRebound' }), 1, { headline: '¡Os toca colocar!', detail: 'Rebote de línea: en vuestra línea', team: 1 }],
		['another team, on its phone', placing({ actor: 1, kind: 'lineRebound' }), 0, { headline: 'Rebote de línea', detail: 'Ahora coloca Azules', team: 1 }],
	] as const)('names who places: %s', (_, s, team, card) => {
		expect(stageCard(s, team)).toEqual({ key: `${s.turn}:${s.kind}:${s.actor}`, ...card })
	})

	it('comes again when the card passes to another team, not on every repaint', () => {
		const first = stageCard(placing(), null)
		expect(stageCard(placing({ v: 9 }), null)?.key).toBe(first?.key)
		expect(stageCard(placing({ actor: 1, kind: 'lineRebound' }), null)?.key).not.toBe(first?.key)
	})

	it.each([
		['while the gap just placed shows its verdict', placing({ place: { msg: '', tone: 'bad', help: '', line: [], result: { slot: 1, ok: false } } })],
		['while guessing', snapshot()],
		['on the reveal', snapshot({ phase: 'reveal', guess: undefined })],
	])('shows nothing %s', (_, s) => {
		expect(stageCard(s, null)).toBeNull()
	})
})

describe('what is at stake', () => {
	it('speaks to the team in turn only on its own phone: another team is told what is at stake', () => {
		expect([stakes(snapshot(), 0), stakes(snapshot(), 1), stakes(snapshot(), null)]).toEqual(['Jugáis por 3 puntos', 'Por 3 puntos', 'Jugáis por 3 puntos'])
	})

	const place = { msg: '', tone: 'info' as const, help: '', line: [] }
	it.each([
		['a clean guess', snapshot(), 'Jugáis por 3 puntos'],
		['after a help', snapshot({ guess: guess({ worth: 2 }) }), 'Jugáis por 2 puntos'],
		['the last help', snapshot({ guess: guess({ worth: 1 }) }), 'Jugáis por 1 punto'],
		['the answer being judged', snapshot({ guess: guess({ claimed: true }) }), 'Jugáis por 3 puntos'],
		['one player', { ...snapshot(), teams: snapshot().teams.slice(0, 1) }, 'Juegas por 3 puntos'],
		['a steal', snapshot({ actor: 2, kind: 'steal', guess: guess({ worth: 3 }) }), 'Robo por 3 · −2 si falla'],
		['a film rebound', snapshot({ actor: 1, kind: 'rebound', guess: guess({ worth: 2 }) }), 'Rebote por 2'],
		['placing on the own turn', snapshot({ phase: 'place', guess: undefined, place }), 'Colocar: +2 · −1 si falla'],
		['a thief placing', snapshot({ phase: 'place', guess: undefined, actor: 2, kind: 'stealLine', place }), 'Colocar: +1 · −2 si falla'],
		['a line rebound', snapshot({ phase: 'place', guess: undefined, actor: 1, kind: 'lineRebound', place }), 'Colocar: +2 · fallar no resta'],
	] as const)('%s', (_, s, text) => {
		expect(stakes(s)).toBe(text)
	})

	it.each([
		['a guess with no value yet', snapshot({ guess: guess({ worth: undefined }) })],
		['the verdict on a gap', snapshot({ phase: 'place', guess: undefined, place: { ...place, result: { slot: 0, ok: true } } })],
		['the reveal', snapshot({ phase: 'reveal', guess: undefined })],
		['the lobby', snapshot({ phase: 'lobby', guess: undefined })],
	])('says nothing during %s', (_, s) => {
		expect(stakes(s)).toBeNull()
	})
})
