import { describe, expect, it } from 'vitest'
import { CLUE_WEIGHTS, turnClip } from '../clues'
import { demoTmdb } from '../demo'
import { MAX_BATCH, MAX_INK, MAX_STROKES } from '../drawing'
import {
	ACT_MS,
	AUTO_PRESS_MS,
	type Deps,
	defaultOptions,
	Game,
	INK_EMIT_MS,
	LIGHTNING_ASK_MS,
	LIGHTNING_END_MS,
	LIGHTNING_SHOW_MS,
	lineItems,
	MAX_CAST,
	PLACED_MS,
	POINTS,
	POSTER_LEAD_MS,
	phoneOptions,
	REBOUND_OFFER_MS,
} from '../game'
import { GUARD_MS } from '../guard'
import type { BankCuriosity, BankQuestion, LightningFilm } from '../lightning'
import { AVATARS } from '../names'
import { DESIGN_IDS } from '../posters'
import type { Clue, ClueKind, Command, Options, Snapshot, Tmdb } from '../types'

/** Azar determinista para que cada prueba sea repetible */
/** These kinds at their default weight and every other kind off (weight 0) */
function only(...kinds: ClueKind[]): Options['weights'] {
	return Object.fromEntries(Object.entries(CLUE_WEIGHTS).map(([kind, weight]) => [kind, kinds.includes(kind as ClueKind) ? weight : 0])) as Options['weights']
}

function seeded(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296
		return seed / 4294967296
	}
}

/**
 * Time that never moves: sleeps wait forever, so a timed poster's clock stands still. Except the verdict
 * on a placed card, which is over at once: these tests are about what comes after it.
 */
const stillTime = () => ({ sleep: (ms: number) => (ms === PLACED_MS ? Promise.resolve() : new Promise<void>(() => {})), now: () => 0 })

/** Time that only moves when the test says so: `advance` wakes the sleeps that are due */
function steppedTime() {
	let now = 0
	let waiting: { at: number; wake: () => void }[] = []
	return {
		sleep: (ms: number) => new Promise<void>((wake) => waiting.push({ at: now + ms, wake })),
		now: () => now,
		async advance(ms: number) {
			now += ms
			const due = waiting.filter((sleeper) => sleeper.at <= now)
			waiting = waiting.filter((sleeper) => sleeper.at > now)
			for (const sleeper of due) sleeper.wake()
			await new Promise((resolve) => setTimeout(resolve, 0)) // let what woke up run
		},
	}
}

/**
 * Time that passes exactly as long as each sleep asks, and at once, so `sleep` and `now` agree. Except
 * the auto-press countdown, which never runs out: these tests press «Siguiente turno» and «¡Acción!»
 * themselves, and the auto-press has its own tests with stepped time.
 */
function instantTime() {
	let now = 0
	return { sleep: (ms: number) => (ms === AUTO_PRESS_MS ? new Promise<void>(() => {}) : Promise.resolve(void (now += ms))), now: () => now }
}

/**
 * Most tests are about answering, placing and scoring, not about «Era esta película» (the card between
 * a question nobody guessed and the timeline, which has its own tests): an order to place sent while it
 * shows presses «Continuar» first, as its countdown would.
 */
function pressingContinue(game: Game) {
	const command = game.command.bind(game)
	game.command = async (teamId, cmd, pad) => {
		if (game.snap.phase === 'answer' && (cmd.a === 'slot' || cmd.a === 'skip' || cmd.a === 'aim')) await command(game.snap.owner, { a: 'next' })
		return command(teamId, cmd, pad)
	}
	return game
}

async function newGame(options: Partial<Options> = {}, teams = 2, deps: Partial<Deps> = {}) {
	const snapshots: Snapshot[] = []
	const game = pressingContinue(new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(7), played: new Set(), onChange: (s) => snapshots.push(s), ...deps }, 'TEST1'))
	while (game.snap.teams.length < teams) game.addTeam()
	// The frame is the clue unless a test asks for another: these tests are about the turn rules
	// No lightning round unless a test asks for one: these tests are about the turns
	game.setOptions({ rounds: 3, aloud: false, weights: only('frame'), answerTime: 0, lightning: 0, ...options })
	await game.start()
	return { game, snapshots, s: game.snap }
}

/** La película secreta del turno, leída del estado privado solo para las pruebas */
const secret = (game: Game) => (game as any).current.movie as { id: number; title: string; year: number }
const wrongGuess = (game: Game) => ({ a: 'guess' as const, id: 9999, title: `No es ${secret(game).title}` })
const rightGuess = (game: Game) => ({ a: 'guess' as const, id: secret(game).id, title: secret(game).title })

function slotFor(game: Game, teamId: number, fits: boolean) {
	const { year } = secret(game)
	const line = game.snap.teams[teamId].timeline
	const right = line.filter((c) => c.year <= year).length
	if (fits) return right
	return right === 0 ? line.length : 0
}

describe('preparación', () => {
	it('crea equipos con nombre, color y personaje distintos', async () => {
		const { s } = await newGame({}, 4)
		expect(new Set(s.teams.map((t) => t.name)).size).toBe(4)
		expect(new Set(s.teams.map((t) => t.color)).size).toBe(4)
		expect(new Set(s.teams.map((t) => t.avatar)).size).toBe(4)
	})

	it('empieza con una carta por equipo y el primer equipo adivinando', async () => {
		const { s } = await newGame()
		expect(s.phase).toBe('guess')
		expect(s.teams.every((t) => t.timeline.length === 1 && t.steals === 2)).toBe(true)
		expect([s.owner, s.actor, s.kind]).toEqual([0, 0, 'turn'])
		expect(s.frame?.path).toBeTruthy()
	})

	it('no publica el título ni el año antes de revelar', async () => {
		const { game, snapshots } = await newGame()
		const { title } = secret(game)
		expect(JSON.stringify(snapshots.at(-1))).not.toContain(`"${title}"`)
	})
})

describe('default options', () => {
	it('start with the zoomed-in crop, so the first look at a frame is the hard one', async () => {
		expect(defaultOptions().zoom).toBe(true)
		const game = new Game({ tmdb: demoTmdb, ...stillTime(), random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		game.setOptions({ weights: only('frame') })
		await game.start()
		expect(game.snap.frame?.zoomed).toBe(true)
		expect([game.snap.phase, game.snap.guess?.canOpen]).toEqual(['guess', true])
	})
})

describe('turno normal', () => {
	it('acertar a la primera y colocar bien da 3 + 2 y la carta', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'turn'])
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.phase).toBe('reveal')
		expect(s.teams[0].score).toBe(POINTS.clean + POINTS.placed)
		expect(s.teams[0].timeline).toHaveLength(2)
		expect(s.reveal?.title).toBeTruthy()
	})

	it('ignora las órdenes de un equipo que no tiene el control', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(1, rightGuess(game))
		expect(s.phase).toBe('guess')
	})

	it('otra película de la misma saga asegura el punto de saga', async () => {
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, rounds: 12 })
		// avanza hasta un turno cuya película pertenezca a la saga de prueba (ids múltiplos de 4)
		while (secret(game).id % 4 !== 0) {
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'slot', i: slotFor(game, s.actor, false) })
			await game.command(0, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		const owner = s.owner
		const before = s.teams[owner].score
		const sibling = secret(game).id === 4 ? 8 : 4
		await game.command(owner, { a: 'guess', id: sibling, title: 'Otra de la saga' })
		expect(s.guess?.msg).toContain('misma saga')
		await game.command(owner, { a: 'giveup' })
		await game.command(owner, { a: 'slot', i: slotFor(game, owner, false) })
		expect(s.teams[owner].score).toBe(before + POINTS.saga + POINTS.misplaced)
	})
})

describe('rebote de película', () => {
	it('tras dos fallos el siguiente equipo tiene un intento que vale 2', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, wrongGuess(game))
		await game.command(0, wrongGuess(game))
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 1, 'rebound'])
		expect(s.teams[0].score).toBe(POINTS.wrong)
		await game.command(1, rightGuess(game))
		expect(s.teams[1].score).toBe(POINTS.rebound)
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'turn']) // el dueño del turno sigue colocando
	})

	it('si el rebote también falla nadie puntúa la película', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'giveup' })
		expect(s.teams.map((t) => t.score)).toEqual([0, 0])
		expect(s.phase).toBe('answer')
	})
})

describe('the saga point when the title is typed by a rebound team or a thief', () => {
	/** A typed game advanced to a turn whose film is in the test saga (ids divisible by 4) */
	const sagaTurn = async (options: Partial<Options>) => {
		const played = await newGame({ lineRebound: false, rounds: 12, ...options })
		const { game, s } = played
		while (secret(game).id % 4 !== 0) {
			await game.command(s.actor, { a: 'giveup' })
			if (s.kind === 'rebound') await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'slot', i: slotFor(game, s.actor, false) })
			await game.command(0, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		const scores = s.teams.map((team) => team.score)
		const sibling = { a: 'guess' as const, id: secret(game).id === 4 ? 8 : 4, title: 'Otra de la saga' }
		return { ...played, scores, sibling, owner: s.owner, rival: (s.owner + 1) % 2 }
	}

	it('a rebound team that types another film of the saga gets the saga point, not the penalty', async () => {
		const { game, s, scores, sibling, owner, rival } = await sagaTurn({ steal: false })
		await game.command(owner, { a: 'giveup' })
		expect([s.actor, s.kind]).toEqual([rival, 'rebound'])
		await game.command(rival, sibling)
		expect(s.teams[rival].score).toBe(scores[rival] + POINTS.saga)
		expect(s.teams[owner].score).toBe(scores[owner])
		// Its one attempt is spent: the team in turn places, as after any rebound
		expect([s.phase, s.actor, s.kind]).toEqual(['answer', owner, 'turn'])
	})

	it('a thief that types another film of the saga gets the saga point, not the −3, and the turn goes back', async () => {
		const { game, s, scores, sibling, owner, rival } = await sagaTurn({ rebound: false })
		const steals = s.teams[rival].steals
		await game.command(rival, { a: 'steal' })
		await game.command(rival, sibling)
		expect(s.teams[rival].score).toBe(scores[rival] + POINTS.saga)
		expect(s.teams[rival].steals).toBe(steals - 1)
		expect(s.teams[owner].score).toBe(scores[owner])
		// The title is still hidden, so the team in turn carries on guessing
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', owner, 'turn'])
		expect(JSON.stringify(s)).not.toContain(`"${secret(game).title}"`)
	})

	it.each([
		['a rebound team', { steal: false }, POINTS.wrong],
		['a thief', { rebound: false }, POINTS.stealPenalty],
	] as const)('a film from another saga is still a plain miss for %s', async (_, options, penalty) => {
		const { game, s, scores, owner, rival } = await sagaTurn(options)
		if (penalty === POINTS.wrong) await game.command(owner, { a: 'giveup' })
		else await game.command(rival, { a: 'steal' })
		await game.command(rival, { a: 'guess', id: secret(game).id + 1, title: 'Otra cualquiera' })
		expect(s.teams[rival].score).toBe(scores[rival] + penalty)
	})
})

describe('rebote de línea', () => {
	it('si el dueño coloca mal, el siguiente puede quedársela', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 1, 'lineRebound'])
		await game.command(1, { a: 'slot', i: slotFor(game, 1, true) })
		expect(s.phase).toBe('reveal')
		expect(s.teams[0].score).toBe(POINTS.clean + POINTS.misplaced) // keeps the guessing points, pays for the wrong gap
		expect(s.teams[1].score).toBe(POINTS.placed)
		expect(s.teams[1].timeline).toHaveLength(2)
	})
})

describe('robo', () => {
	it('el ladrón que acierta se lleva la película y coloca en su línea', async () => {
		const { game, s } = await newGame()
		await game.command(1, { a: 'steal' })
		expect([s.actor, s.kind, s.teams[1].steals]).toEqual([1, 'steal', 1])
		await game.command(0, rightGuess(game)) // el dueño ya no puede responder
		expect(s.phase).toBe('guess')
		await game.command(1, rightGuess(game))
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 1, 'stealLine'])
		await game.command(1, { a: 'slot', i: slotFor(game, 1, true) })
		// The film's value and 1 for placing it: less than the 3 + 2 the team in turn would have had
		expect(s.teams[1].score).toBe(3 + 1)
		expect(POINTS.clean + POINTS.stolenPlaced).toBeLessThan(POINTS.clean + POINTS.placed)
		expect(s.teams[0].score).toBe(0)
		expect(s.teams[1].timeline).toHaveLength(2)
	})

	it('a failed steal costs 2 and returns the turn to its owner with its tries', async () => {
		const { game, s } = await newGame()
		await game.command(0, wrongGuess(game))
		await game.command(1, { a: 'steal' })
		await game.command(1, wrongGuess(game))
		expect(s.teams[1].score).toBe(-2)
		expect([s.phase, s.actor, s.kind, s.guess?.triesLeft]).toEqual(['guess', 0, 'turn', 1])
	})

	it('a thief who places in the wrong gap loses 2 and the line rebounds to the next team', async () => {
		const { game, s } = await newGame()
		await game.command(1, { a: 'steal' })
		await game.command(1, rightGuess(game))
		await game.command(1, { a: 'slot', i: slotFor(game, 1, false) })
		expect(s.teams[1].score).toBe(3 - 2)
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'lineRebound'])
	})

	it('los robos se agotan y no se puede robar durante un rebote', async () => {
		const { game, s } = await newGame({ stealsPerTeam: 1 })
		await game.command(1, { a: 'steal' })
		await game.command(1, wrongGuess(game))
		await game.command(1, { a: 'steal' })
		expect([s.actor, s.teams[1].steals]).toEqual([0, 0])
		await game.command(0, { a: 'giveup' })
		expect(s.kind).toBe('rebound')
		expect(s.guess?.stealable).toBe(false)
	})

	it('tras un robo fallido el dueño puede fallar y sigue habiendo rebote', async () => {
		const { game, s } = await newGame()
		await game.command(1, { a: 'steal' })
		await game.command(1, { a: 'giveup' })
		await game.command(0, { a: 'giveup' })
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 1, 'rebound'])
	})
})

describe('voice mode: «¡Lo sé!» and a rival judges', () => {
	const voice = (options: Partial<Options> = {}, teams = 2) => newGame({ aloud: true, steal: false, ...options }, teams)
	const kinds = (snapshots: Snapshot[]) => (snapshots.at(-1)?.fx ?? []).map((fx) => fx.kind)

	it('«¡Lo sé!» tells the room the team knows, without putting the title in the snapshot', async () => {
		const { game, s, snapshots } = await voice()
		await game.command(0, rightGuess(game)) // typing doesn't count when answering aloud
		expect(s.guess?.claimed).toBeFalsy()
		await game.command(0, { a: 'know' })
		expect([s.phase, s.actor, s.guess?.claimed, s.guess?.answer]).toEqual(['guess', 0, true, undefined])
		expect(kinds(snapshots)).toEqual(['know'])
		expect(JSON.stringify(snapshots.at(-1))).not.toContain(`"${secret(game).title}"`)
	})

	it('only a rival uncovers the title, and only after «¡Lo sé!»', async () => {
		const { game, s, snapshots } = await voice()
		await game.command(1, { a: 'uncover' })
		expect(s.guess?.answer).toBeUndefined()
		await game.command(0, { a: 'know' })
		await game.command(0, { a: 'uncover' }) // the team that answers can't uncover it
		expect(s.guess?.answer).toBeUndefined()
		await game.command(1, { a: 'uncover' })
		expect(s.guess?.answer?.title).toBe(secret(game).title)
		expect(snapshots.at(-1)?.fx?.map((fx) => [fx.kind, fx.text])).toEqual([['uncover', secret(game).title]])
	})

	it.each([
		['right', POINTS.clean + POINTS.placed],
		['saga', POINTS.saga + POINTS.placed],
		['wrong', POINTS.wrong + POINTS.placed],
	] as const)('a rival judging %s scores the team in turn and goes straight to placing (no rebound once the title is out)', async (verdict, total) => {
		const { game, s } = await voice({}, 3)
		await game.command(0, { a: 'know' })
		await game.command(2, { a: 'uncover' })
		await game.command(0, { a: 'judge', v: 'right' }) // the answering team can't judge itself
		expect(s.phase).toBe('guess')
		await game.command(2, { a: 'judge', v: verdict })
		// Right goes on to the timeline; otherwise «Era esta película» comes first
		expect([s.phase, s.actor, s.kind]).toEqual([verdict === 'right' ? 'place' : 'answer', 0, 'turn'])
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams.map((t) => t.score)).toEqual([total, 0, 0])
	})

	it('after «¡Lo sé!» the team can no longer ask for help, give up or be robbed', async () => {
		const { game, s } = await voice({ steal: true, zoom: true })
		await game.command(0, { a: 'know' })
		expect([s.guess?.canHint, s.guess?.canOpen, s.guess?.stealable]).toEqual([false, false, false])
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'steal' })
		expect([s.phase, s.actor, s.kind, s.teams[1].steals]).toEqual(['guess', 0, 'turn', 2])
	})

	it('«No lo sé» costs nothing and gives the next team a rebound it plays aloud too', async () => {
		const { game, s, snapshots } = await voice()
		await game.command(0, { a: 'giveup' })
		expect([s.phase, s.actor, s.kind, s.teams[0].score]).toEqual(['guess', 1, 'rebound', 0])
		expect(kinds(snapshots)).toEqual(['rebound']) // not shown as a fail
		await game.command(1, { a: 'know' })
		await game.command(0, { a: 'uncover' })
		await game.command(0, { a: 'judge', v: 'wrong' })
		expect([s.phase, s.actor, s.teams[1].score]).toEqual(['answer', 0, POINTS.wrong])
	})

	it('a thief who claims and is judged wrong loses 3', async () => {
		const { game, s } = await voice({ steal: true })
		await game.command(1, { a: 'steal' })
		await game.command(1, { a: 'know' })
		await game.command(0, { a: 'uncover' })
		await game.command(0, { a: 'judge', v: 'wrong' })
		expect([s.phase, s.actor, s.teams[1].score]).toEqual(['answer', 0, POINTS.stealPenalty])
	})

	it.each([
		['an unknown verdict, like the old «rebound»', 'turn', 'rebound'],
		['a missing verdict', 'turn', undefined],
		['«saga» for a rebound when the film has no saga', 'rebound', 'saga'],
	])('ignores %s instead of counting it as wrong', async (_, kind, verdict) => {
		const { game, s } = await voice()
		if (kind === 'rebound') await game.command(0, { a: 'giveup' })
		const answering = s.actor
		const rival = answering === 0 ? 1 : 0
		await game.command(answering, { a: 'know' })
		await game.command(rival, { a: 'uncover' })
		await game.command(rival, { a: 'judge', v: verdict } as unknown as Command)
		expect([s.phase, s.actor, s.teams[answering].score]).toEqual(['guess', answering, 0])
	})

	it.each([
		['a rebound team', 'rebound', 1],
		['a thief', 'steal', 1],
	] as const)('«Solo la saga» for %s scores the saga point, with no penalty, and the guessing ends', async (_, kind, team) => {
		const { game, s } = await voice({ steal: true })
		;(game as any).current.movie.saga = { id: 1, name: 'Saga de Prueba' }
		if (kind === 'rebound') await game.command(0, { a: 'giveup' })
		else await game.command(1, { a: 'steal' })
		await game.command(team, { a: 'know' })
		await game.command(0, { a: 'uncover' })
		expect(s.guess?.answer?.saga).toBe('Saga de Prueba')
		await game.command(0, { a: 'judge', v: 'saga' })
		expect([s.phase, s.actor, s.kind, s.teams[team].score, s.teams[0].score]).toEqual(['answer', 0, 'turn', POINTS.saga, 0])
	})

	it('ignores «saga» when the movie has no saga', async () => {
		const { game, s } = await voice()
		expect((game as any).current.movie.saga).toBeFalsy() // the first demo movie has no saga
		await game.command(0, { a: 'know' })
		await game.command(1, { a: 'uncover' })
		await game.command(1, { a: 'judge', v: 'saga' })
		expect([s.phase, s.teams[0].score]).toEqual(['guess', 0])
	})

	it('with a single team there is no rival, so the team uncovers and judges itself', async () => {
		const game = new Game({ tmdb: demoTmdb, ...stillTime(), random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		game.removeLastTeam() // a game starts with two teams
		game.setOptions({ aloud: true, steal: false, answerTime: 0 }) // about judging, not the clock
		await game.start()
		const s = game.snap
		expect(s.teams).toHaveLength(1)
		await game.command(0, { a: 'know' })
		await game.command(0, { a: 'uncover' })
		await game.command(0, { a: 'judge', v: 'right' })
		expect([s.phase, s.actor]).toEqual(['place', 0])
	})
})

describe('scoring for wrong answers and «No lo sé»', () => {
	it('typing: one wrong title and then «No lo sé» costs nothing; only two wrong titles cost 1', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, wrongGuess(game))
		await game.command(0, { a: 'giveup' })
		expect([s.actor, s.kind, s.teams[0].score]).toEqual([1, 'rebound', 0])
	})

	it.each([
		['a wrong title', true, POINTS.wrong],
		['«Paso»', false, 0],
	])('the rebound team that answers with %s scores the matching points', async (_, answers, points) => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, answers ? wrongGuess(game) : { a: 'giveup' })
		expect([s.phase, s.actor, s.teams[1].score]).toEqual(['answer', 0, points])
	})

	it.each([
		['the team in turn', 'turn', [POINTS.clean + POINTS.misplaced, 0]],
		['a line rebound', 'lineRebound', [POINTS.clean + POINTS.misplaced, 0]], // the rebound team's wrong gap costs nothing
	] as const)('a wrong gap for %s scores the matching points', async (_, kind, scores) => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		if (kind === 'lineRebound') await game.command(1, { a: 'slot', i: slotFor(game, 1, false) })
		expect(s.teams.map((t) => t.score)).toEqual(scores)
	})
	it.each([
		['the team in turn', 'turn', [POINTS.clean, 0], ['place', 1, 'lineRebound']],
		['a line rebound', 'lineRebound', [POINTS.clean + POINTS.misplaced, 0], ['reveal', 0, 'turn']],
	] as const)('«No lo sé» on the timeline: %s scores nothing for the gap and moves on as after a wrong gap', async (_, kind, scores, next) => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		if (kind === 'lineRebound') await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		await game.command(s.actor, { a: 'skip' })
		expect(s.teams.map((t) => t.score)).toEqual(scores)
		expect([s.phase, s.actor, s.kind]).toEqual(next)
	})

	it('a thief who says «No lo sé» on the timeline keeps the stolen points and the line rebounds', async () => {
		const { game, s } = await newGame()
		await game.command(1, { a: 'steal' })
		await game.command(1, rightGuess(game))
		await game.command(1, { a: 'skip' })
		expect([s.phase, s.actor, s.kind, s.teams[1].score]).toEqual(['place', 0, 'lineRebound', POINTS.clean])
	})

	it('only the placing team can say «No lo sé» on the timeline', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(1, { a: 'skip' })
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'turn'])
	})
})

describe('pista y fin de partida', () => {
	it('la moviola deja el acierto en 1 punto', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, { a: 'hint' })
		expect(s.guess?.hinting).toBe(false)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams[0].score).toBe(POINTS.hinted + POINTS.placed)
	})

	it('pasa por la claqueta entre turnos y termina tras las rondas', async () => {
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, rounds: 1 })
		for (const team of [0, 1]) {
			expect(s.owner).toBe(team)
			await game.command(team, { a: 'giveup' })
			await game.command(team, { a: 'slot', i: 0 })
			await game.command(team, { a: 'next' })
			if (team === 0) {
				expect([s.phase, s.actor]).toEqual(['pass', 1])
				await game.command(1, { a: 'ready' })
			}
		}
		expect(s.phase).toBe('end')
	})
})

describe('ending the game from a controller', () => {
	/** A one-round game played to its end */
	const finishedGame = async () => {
		const played = await newGame({ steal: false, rebound: false, lineRebound: false, rounds: 1 })
		const { game, s } = played
		for (const team of [0, 1]) {
			await game.command(team, { a: 'giveup' })
			await game.command(team, { a: 'slot', i: 0 })
			await game.command(team, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		expect(s.phase).toBe('end')
		return played
	}

	it.each([0, 1])("team %i's controller starts another game with the same teams and settings", async (team) => {
		const { game, s } = await finishedGame()
		const names = s.teams.map((t) => t.name)
		s.teams[0].score = 7
		await game.command(team, { a: 'again' })
		expect(s.phase).toBe('guess')
		expect(s.turn).toBe(0)
		expect(s.teams.map((t) => t.name)).toEqual(names)
		expect(s.teams.map((t) => [t.score, t.timeline.length])).toEqual([
			[0, 1],
			[0, 1],
		])
		expect(s.opts.rounds).toBe(1)
	})

	it('a controller sends everyone back to the lobby to change teams or settings', async () => {
		const { game, s } = await finishedGame()
		await game.command(1, { a: 'setup' })
		expect(s.phase).toBe('lobby')
		expect(s.reveal).toBeUndefined()
		expect(s.teams).toHaveLength(2)
	})

	it.each(['again', 'setup'] as const)('«%s» does nothing while a game is being played', async (order) => {
		const { game, s } = await newGame()
		const before = [s.phase, s.turn, s.actor]
		await game.command(0, { a: order })
		await game.command(1, { a: order })
		expect([s.phase, s.turn, s.actor]).toEqual(before)
	})

	it.each(['again', 'setup'] as const)('«%s» does nothing in the lobby', async (order) => {
		const game = new Game({ tmdb: demoTmdb, ...stillTime(), random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		await game.command(0, { a: order })
		expect(game.snap.phase).toBe('lobby')
	})

	it('only game buttons work at the end: any other order is ignored', async () => {
		const { game, s } = await finishedGame()
		await game.command(0, { a: 'next' })
		await game.command(0, { a: 'steal' })
		await game.command(0, { a: 'rename', name: 'Otro' })
		expect(s.phase).toBe('end')
	})

	it('a team that does not exist cannot restart the game', async () => {
		const { game, s } = await finishedGame()
		await game.command(7, { a: 'again' })
		expect(s.phase).toBe('end')
	})
})

describe('what the answer is worth right now', () => {
	it('starts at 3, drops to 2 with the wider shot and 1 with the moviola', async () => {
		const { game, s } = await newGame({ steal: false, zoom: true, weights: only('frame') })
		expect(s.guess?.worth).toBe(POINTS.clean)
		await game.command(0, { a: 'open' })
		expect(s.guess?.worth).toBe(POINTS.opened)
		await game.command(0, { a: 'hint' })
		expect(s.guess?.worth).toBe(POINTS.hinted)
	})

	it('a rebound is worth the rebound points', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, { a: 'giveup' })
		expect([s.kind, s.guess?.worth]).toEqual(['rebound', POINTS.rebound])
	})
})

/** A clock the test moves by hand: sleeps resolve only when `advance` passes their deadline */
function manualClock() {
	let now = 0
	const waits: { at: number; resolve: () => void }[] = []
	const flush = async () => {
		for (let i = 0; i < 20; i++) await Promise.resolve()
	}
	return {
		now: () => now,
		sleep: (ms: number) => new Promise<void>((resolve) => waits.push({ at: now + ms, resolve })),
		async advance(ms: number) {
			const target = now + ms
			// One deadline at a time, so each tick sees the time it was due at
			for (;;) {
				const due = waits.filter((w) => w.at <= target).sort((a, b) => a.at - b.at)[0]
				if (!due) break
				now = due.at
				waits.splice(waits.indexOf(due), 1)
				due.resolve()
				await flush()
			}
			now = target
			await flush()
		},
		/** Time passes but no timer has fired yet, as when the event loop is late */
		jump(ms: number) {
			now += ms
		},
	}
}

describe('timed hidden poster', () => {
	const timed = async (options: Partial<Options> = {}) => {
		const clock = manualClock()
		const game = await newGame({ weights: only('poster'), ...options }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(POSTER_LEAD_MS) // the curtain and countdown
		return { ...game, clock }
	}

	it('waits for the curtain and countdown before the clock starts', async () => {
		const clock = manualClock()
		const { s } = await newGame({ weights: only('poster') }, 2, { sleep: clock.sleep, now: clock.now })
		expect([s.timer?.running, s.timer?.elapsed, s.guess?.worth]).toEqual([false, 0, 3])
		await clock.advance(POSTER_LEAD_MS)
		expect(s.timer?.running).toBe(true)
	})

	it('a «¡Lo sé!» during the countdown keeps the clock from starting', async () => {
		const clock = manualClock()
		const { game, s } = await newGame({ weights: only('poster'), aloud: true }, 2, { sleep: clock.sleep, now: clock.now })
		await game.command(0, { a: 'know' })
		await clock.advance(POSTER_LEAD_MS + 20000)
		expect([s.phase, s.timer?.running, s.guess?.worth]).toEqual(['guess', false, 3])
	})

	it('starts the clock at 3 points and drops to 2 at 5 s and to 1 at 10 s, with no manual helps', async () => {
		const { s, clock } = await timed()
		expect([s.clue?.kind, s.timer?.running, s.timer?.total, s.guess?.worth]).toEqual(['poster', true, 15000, 3])
		expect([s.guess?.canOpen, s.guess?.canHint]).toEqual([false, false])
		await clock.advance(4999)
		expect(s.guess?.worth).toBe(3)
		await clock.advance(1)
		expect([s.guess?.worth, s.timer?.elapsed]).toEqual([2, 5000])
		await clock.advance(5000)
		expect(s.guess?.worth).toBe(1)
	})

	it('picks one of the hiding effects for the turn', async () => {
		const { s } = await timed()
		expect(['blur', 'tiles', 'spotlight', 'zoom', 'duotone']).toContain((s.clue as { effect?: string }).effect)
	})

	it('when time runs out it counts as «No lo sé»: no points, and the rebound sees the whole poster', async () => {
		const { s, clock } = await timed({ steal: false })
		await clock.advance(15000)
		expect([s.phase, s.actor, s.kind, s.teams[0].score]).toEqual(['guess', 1, 'rebound', 0])
		expect([s.unveil?.running, s.unveil?.elapsed, s.guess?.worth]).toEqual([false, 15000, POINTS.rebound])
		expect(s.timer).toBeUndefined() // «Sin límite»: the rebound has no clock of its own
	})

	it('«¡Lo sé!» stops the clock and locks what the answer is worth', async () => {
		const { game, s, clock } = await timed({ aloud: true, steal: false })
		await clock.advance(6000)
		await game.command(0, { a: 'know' })
		expect([s.timer?.running, s.timer?.elapsed, s.guess?.worth]).toEqual([false, 6000, 2])
		await clock.advance(20000)
		expect([s.phase, s.guess?.worth, s.timer?.elapsed]).toEqual(['guess', 2, 6000])
		await game.command(1, { a: 'uncover' })
		await game.command(1, { a: 'judge', v: 'right' })
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams[0].score).toBe(POINTS.opened + POINTS.placed)
	})

	it('typing: «¡Para!» stops the clock and the team types at the locked value', async () => {
		const { game, s, clock } = await timed({ steal: false })
		await clock.advance(11000)
		await game.command(0, { a: 'know' })
		expect([s.timer?.running, s.guess?.claimed, s.guess?.worth]).toEqual([false, undefined, 1])
		await clock.advance(20000)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams[0].score).toBe(POINTS.hinted + POINTS.placed)
	})

	it('a steal stops the clock for the thief, and a failed typed steal starts it again for the team in turn', async () => {
		const { game, s, clock } = await timed()
		await clock.advance(2000)
		await game.command(1, { a: 'steal' })
		expect([s.kind, s.unveil?.running, s.guess?.worth]).toEqual(['steal', false, 3])
		await clock.advance(20000)
		expect([s.kind, s.actor]).toEqual(['steal', 1]) // «Sin límite»: the thief has no clock
		await game.command(1, wrongGuess(game))
		expect([s.kind, s.actor, s.timer?.running, s.timer?.elapsed]).toEqual(['turn', 0, true, 2000])
		await clock.advance(3000)
		expect(s.guess?.worth).toBe(2)
	})

	it('a stop just past a step, before the late tick, scores the lower value', async () => {
		const { game, s, clock } = await timed({ aloud: true, steal: false })
		await clock.advance(4990)
		clock.jump(13) // 5.003 s, and the 5-second tick hasn't run yet
		await game.command(0, { a: 'know' })
		expect([s.timer?.elapsed, s.guess?.worth]).toEqual([5003, 2])
	})

	it('a steal that fails during the countdown leaves the clock to start when the curtain is open', async () => {
		const clock = manualClock()
		const { game, s } = await newGame({ weights: only('poster') }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(500)
		await game.command(1, { a: 'steal' })
		await game.command(1, wrongGuess(game))
		expect([s.kind, s.timer?.running]).toEqual(['turn', false])
		await clock.advance(POSTER_LEAD_MS - 500)
		expect([s.timer?.running, s.timer?.elapsed]).toEqual([true, 0])
	})

	it('typing: after «¡Para!» nobody can steal, so the clock stays stopped', async () => {
		const { game, s, clock } = await timed()
		await clock.advance(7000)
		await game.command(0, { a: 'know' })
		expect(s.guess?.stealable).toBe(false)
		await game.command(1, { a: 'steal' })
		expect([s.kind, s.actor, s.timer?.running]).toEqual(['turn', 0, false])
	})

	it('time running out while a typed answer is being checked counts once', async () => {
		const clock = manualClock()
		let release = () => {}
		const held = new Promise<void>((resolve) => {
			release = resolve
		})
		// The saga check of a typed title takes a while: answer it only when the test says so
		const slow: Tmdb = async (path, params) => (path === '/movie/9999' ? held.then(() => ({ belongs_to_collection: null })) : demoTmdb(path, params))
		const { game, s } = await newGame({ weights: only('poster'), steal: false }, 2, { sleep: clock.sleep, now: clock.now, tmdb: slow })
		;(game as any).current.movie.saga = { id: 1, name: 'Saga' } // so a wrong title is checked against it
		await clock.advance(POSTER_LEAD_MS + 14000)
		const answering = game.command(0, wrongGuess(game))
		await clock.advance(1000) // time is up while the check is pending
		release()
		await answering
		await clock.advance(100) // the clock waited for the check; now time is up
		expect([s.phase, s.actor, s.kind, s.teams[0].score]).toEqual(['guess', 1, 'rebound', 0])
		expect((game as any).current.log.length).toBe(1)
	})

	it('never puts the title in the snapshot while the clock runs', async () => {
		const { game, snapshots, clock } = await timed()
		await clock.advance(15000)
		for (const snapshot of snapshots) expect(JSON.stringify(snapshot)).not.toContain(`"${secret(game).title}"`)
	})
})

describe('keeping the game when the screen reloads', () => {
	/** A screen that reloaded: a new Game on the same deps, fed what the old one saved, through JSON as storage does */
	const reload = async (game: Game, deps: Partial<Deps> = {}) => {
		const snapshots: Snapshot[] = []
		const again = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(3), played: new Set(), onChange: (s) => snapshots.push(s), ...deps }, 'TEST1')
		const restored = await again.restore(JSON.parse(JSON.stringify(game.save())))
		return { again, restored, snapshots, s: again.snap }
	}

	it('carries on mid-turn with the same scores, timelines, turn and secret movie', async () => {
		const { game, s: before } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		await game.command(0, { a: 'next' })
		await game.command(1, { a: 'ready' })
		const { title } = secret(game)
		const { again, restored, s } = await reload(game)
		expect(restored).toBe(true)
		expect([s.phase, s.turn, s.owner, s.actor]).toEqual(['guess', 1, 1, 1])
		expect(s.teams.map((t) => [t.score, t.timeline.length])).toEqual(before.teams.map((t) => [t.score, t.timeline.length]))
		expect(secret(again).title).toBe(title)
		await again.command(1, rightGuess(again))
		expect([s.phase, s.actor]).toEqual(['place', 1])
	})

	it('sends a newer snapshot than any the phones have, without replaying old effects', async () => {
		const { game, snapshots: old } = await newGame({ steal: false })
		await game.command(0, wrongGuess(game)) // leaves effects in the last snapshot
		const { snapshots } = await reload(game)
		const restored = snapshots.at(-1)! // a new Game also emits while it sets up its first teams
		expect(restored.v).toBeGreaterThan(old.at(-1)!.v)
		expect(restored.fx).toBeUndefined()
	})

	it('a reload during the moviola ends it, keeping the lower value', async () => {
		const { game } = await newGame({ steal: false }, 2, stillTime()) // the moviola never finishes on its own
		void game.command(0, { a: 'hint' })
		await Promise.resolve()
		expect(game.snap.guess?.hinting).toBe(true)
		const { s } = await reload(game)
		expect([s.guess?.hinting, s.guess?.worth, s.guess?.canHint]).toEqual([false, POINTS.hinted, false])
	})

	it('a reload during the moviola ends it and starts the clock again', async () => {
		const clock = manualClock()
		const { game } = await newGame({ answerTime: 30, zoom: true, steal: false }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(POSTER_LEAD_MS + 5000)
		void game.command(0, { a: 'hint' })
		await clock.advance(0)
		const later = manualClock()
		const { s } = await reload(game, { sleep: later.sleep, now: later.now })
		expect([s.guess?.hinting, s.timer?.running, s.timer?.elapsed]).toEqual([false, true, 5000])
		await later.advance(25000)
		expect(s.kind).toBe('rebound')
	})

	it('refuses a save from before the time limits, whose clocks lack their length', async () => {
		const { game } = await newGame({ steal: false })
		const old = { ...JSON.parse(JSON.stringify(game.save())), version: 1 }
		const fresh = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(3), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(await fresh.restore(old)).toBe(false)
	})

	it('a running poster clock carries on from where it was', async () => {
		const clock = manualClock()
		const { game } = await newGame({ weights: only('poster') }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(POSTER_LEAD_MS + 6000)
		const later = manualClock() // the new page's clock starts again from zero
		const { s } = await reload(game, { sleep: later.sleep, now: later.now })
		expect([s.timer?.running, s.timer?.elapsed, s.guess?.worth]).toEqual([true, 6000, 2])
		await later.advance(4000)
		expect(s.guess?.worth).toBe(1)
	})

	it('a turn caught while loading its movie loads one again', async () => {
		const { game } = await newGame({ steal: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'giveup' })
		await game.command(0, { a: 'slot', i: 0 })
		await game.command(0, { a: 'next' })
		;(game as any).snap.phase = 'loading' // as if the screen reloaded while the next movie was on its way
		const { s } = await reload(game)
		expect(s.phase).toBe('guess')
	})

	it.each([
		[
			'a broken deck',
			(saved: any) => {
				saved.pool = 'oops'
			},
		],
		[
			'a broken turn',
			(saved: any) => {
				saved.current = 42
			},
		],
		[
			'broken counters',
			(saved: any) => {
				saved.fxId = 'x'
			},
		],
		[
			'no seen list',
			(saved: any) => {
				delete saved.seen
			},
		],
	])('refuses a save with %s, before touching the game', async (_, spoil) => {
		const { game } = await newGame({ steal: false })
		const saved = JSON.parse(JSON.stringify(game.save()))
		spoil(saved)
		const fresh = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(3), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(await fresh.restore(saved)).toBe(false)
		expect([fresh.snap.phase, fresh.snap.teams.length]).toEqual(['lobby', 2])
	})

	it.each([
		['nothing', null],
		['something else', { hello: 1 }],
		['another version', { version: 99 }],
	])('refuses to restore %s and stays in the lobby', async (_, saved) => {
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(3), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(await game.restore(saved)).toBe(false)
		expect(game.snap.phase).toBe('lobby')
	})
})

describe('time to answer', () => {
	const timedGame = async (options: Partial<Options> = {}) => {
		const clock = manualClock()
		const game = await newGame({ answerTime: 30, ...options }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(POSTER_LEAD_MS) // the curtain and countdown
		return { ...game, clock }
	}

	it('gives the team in turn the chosen time, after the curtain', async () => {
		const clock = manualClock()
		const { s } = await newGame({ answerTime: 30 }, 2, { sleep: clock.sleep, now: clock.now })
		expect([s.timer?.running, s.timer?.total]).toEqual([false, 30000])
		await clock.advance(POSTER_LEAD_MS)
		expect([s.timer?.running, s.timer?.total, s.guess?.worth]).toEqual([true, 30000, 3])
	})

	it.each([[20], [45]])('takes %i seconds when chosen', async (seconds) => {
		const { s } = await timedGame({ answerTime: seconds })
		expect(s.timer?.total).toBe(seconds * 1000)
	})

	it('when time runs out it is «No lo sé», and the rebound gets half the time', async () => {
		const { s, clock } = await timedGame({ steal: false })
		await clock.advance(29999)
		expect([s.kind, s.actor]).toEqual(['turn', 0])
		await clock.advance(1)
		expect([s.phase, s.kind, s.actor, s.teams[0].score]).toEqual(['guess', 'rebound', 1, 0])
		expect([s.timer?.running, s.timer?.total, s.timer?.elapsed]).toEqual([true, 15000, 0])
	})

	it('a rebound that runs out of time is «Paso»: no points, and the team in turn places', async () => {
		const { game, s, clock } = await timedGame({ steal: false })
		await game.command(0, { a: 'giveup' })
		await clock.advance(15000)
		expect([s.phase, s.actor, s.teams[1].score, s.timer]).toEqual(['answer', 0, 0, undefined])
		await game.command(0, { a: 'next' })
		expect([s.phase, s.timer?.total, s.timer?.running]).toEqual(['place', 30000, true]) // now the time to place
	})

	it('a thief gets half the time; running out fails the steal and the team in turn carries on where it was', async () => {
		const { game, s, clock } = await timedGame()
		await clock.advance(8000)
		await game.command(1, { a: 'steal' })
		expect([s.kind, s.timer?.total, s.timer?.running]).toEqual(['steal', 15000, true])
		await clock.advance(15000)
		expect([s.kind, s.actor, s.teams[1].score]).toEqual(['turn', 0, POINTS.stealPenalty])
		expect([s.timer?.total, s.timer?.elapsed, s.timer?.running]).toEqual([30000, 8000, true])
	})

	it('the moviola pauses the clock while it plays', async () => {
		const clock = manualClock()
		const { game, s } = await newGame({ answerTime: 30, trailer: false, steal: false }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(POSTER_LEAD_MS + 10000)
		const hint = game.command(0, { a: 'hint' })
		await clock.advance(0)
		expect([s.guess?.hinting, s.timer?.running, s.timer?.elapsed]).toEqual([true, false, 10000])
		await clock.advance(20000) // more than the frames of the moviola take
		await hint
		expect([s.guess?.hinting, s.timer?.running]).toEqual([false, true])
		expect(s.timer!.elapsed).toBe(10000)
		expect([s.kind, s.actor]).toEqual(['turn', 0])
	})

	it('«¡Lo sé!» stops the clock, for the team in turn and for a rebound', async () => {
		const { game, s, clock } = await timedGame({ aloud: true, steal: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'know' })
		await clock.advance(60000)
		expect([s.kind, s.actor, s.guess?.claimed, s.timer?.running]).toEqual(['rebound', 1, true, false])
	})

	it("typing: «¡Para!» can't freeze a plain deadline, only the hidden poster", async () => {
		const { game, s, clock } = await timedGame({ steal: false })
		await game.command(0, { a: 'know' })
		expect(s.timer?.running).toBe(true)
		await clock.advance(30000)
		expect(s.kind).toBe('rebound')
	})

	it('a moviola asked for during the curtain keeps the clock stopped until it ends', async () => {
		const clock = manualClock()
		const { game, s } = await newGame({ answerTime: 30, zoom: true, steal: false }, 2, { sleep: clock.sleep, now: clock.now })
		const hint = game.command(0, { a: 'hint' })
		await clock.advance(POSTER_LEAD_MS + 1)
		expect([s.guess?.hinting, s.timer?.running]).toEqual([true, false])
		await clock.advance(20000)
		await hint
		expect([s.guess?.hinting, s.timer?.running, s.timer?.elapsed]).toEqual([false, true, 0])
	})

	it('a steal that lands after the time was up, before its late tick, still ends the turn once the thief is done', async () => {
		const { game, s, clock } = await timedGame()
		clock.jump(30000) // time is up, but the tick hasn't run yet
		await game.command(1, { a: 'steal' })
		await clock.advance(15000) // the thief runs out too
		expect([s.kind, s.actor, s.teams[1].score]).toEqual(['rebound', 1, POINTS.stealPenalty])
	})

	it('«Sin límite» leaves the frame untimed, while the hidden poster keeps its 15 seconds', async () => {
		const { s } = await timedGame({ answerTime: 0 })
		expect(s.timer).toBeUndefined()
		const poster = await timedGame({ answerTime: 0, weights: only('poster') })
		expect(poster.s.timer?.total).toBe(15000)
	})

	it('after the hidden poster runs out, the rebound gets half the chosen time and still sees the whole poster', async () => {
		const { s, clock } = await timedGame({ weights: only('poster'), steal: false })
		await clock.advance(15000)
		expect([s.kind, s.timer?.total, s.timer?.running]).toEqual(['rebound', 15000, true])
		expect([s.unveil?.elapsed, s.unveil?.running]).toEqual([15000, false])
	})
})

describe('the original title next to the title', () => {
	/** Demo films where the Spanish title and the original one are the same, as with a Spanish film */
	const sameTitles: typeof demoTmdb = async (path, params) => {
		const data = await demoTmdb(path, params)
		if (path === '/discover/movie') return { ...data, results: data.results.map((m: any) => ({ ...m, original_title: ` ${m.title.toUpperCase()} ` })) }
		return data
	}

	it('the reveal carries the original title when it is a different one', async () => {
		const { game, s } = await newGame({ steal: false, lineRebound: false })
		const { title, original } = secret(game) as unknown as { title: string; original: string }
		expect(original).not.toBe(title)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.phase).toBe('reveal')
		expect(s.reveal?.original).toBe(original)
	})

	it('the uncovered answer carries it too, in voice mode', async () => {
		const { game, s } = await newGame({ aloud: true })
		const { original } = secret(game) as unknown as { original: string }
		await game.command(0, { a: 'know' })
		await game.command(1, { a: 'uncover' })
		expect(s.guess?.answer?.original).toBe(original)
	})

	it('never shows it before the title itself is out', async () => {
		const { game, s, snapshots } = await newGame({ aloud: true })
		const { original } = secret(game) as unknown as { original: string }
		await game.command(0, { a: 'open' })
		await game.command(0, { a: 'know' })
		for (const snapshot of snapshots) expect(JSON.stringify(snapshot)).not.toContain(original)
		expect(JSON.stringify(s)).not.toContain(original)
	})

	it('is left out when it is the same title, whatever the capitals or the spaces around it', async () => {
		const { game, s } = await newGame({ aloud: true, steal: false, lineRebound: false }, 2, { tmdb: sameTitles })
		await game.command(0, { a: 'know' })
		await game.command(1, { a: 'uncover' })
		expect(s.guess?.answer).toBeDefined()
		expect(s.guess?.answer?.original).toBeUndefined()
		await game.command(1, { a: 'judge', v: 'right' })
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.phase).toBe('reveal')
		expect(s.reveal?.original).toBeUndefined()
	})
})

describe('the title once the guessing ends', () => {
	it.each([
		[
			'nobody knew it',
			async (game: Game) => {
				await game.command(0, { a: 'giveup' })
				await game.command(1, { a: 'giveup' })
			},
		],
		[
			'the team in turn guessed it',
			async (game: Game) => {
				await game.command(0, rightGuess(game))
			},
		],
	])('shows the title while placing when %s, but never the year', async (_, play) => {
		const { game, s } = await newGame({ steal: false })
		const { title, year } = secret(game)
		await play(game)
		if (s.phase === 'answer') await game.command(0, { a: 'next' }) // past «Era esta película»
		expect([s.phase, s.place?.title]).toEqual(['place', title])
		expect(Object.keys(s.place!)).not.toContain('year')
		expect(JSON.stringify(s.place)).not.toContain(String(year))
	})

	it('keeps the title hidden while anyone can still guess', async () => {
		const { game, snapshots } = await newGame({ steal: false })
		await game.command(0, { a: 'giveup' }) // the rebound can still guess
		expect(JSON.stringify(snapshots.at(-1))).not.toContain(`"${secret(game).title}"`)
	})
})

describe('time to place', () => {
	/** Guesses right at once (typing), so the test starts on the timeline with the clock fresh */
	const placing = async (options: Partial<Options> = {}) => {
		const clock = manualClock()
		const game = await newGame({ answerTime: 30, steal: false, ...options }, 2, { sleep: clock.sleep, now: clock.now })
		await game.game.command(0, rightGuess(game.game))
		return { ...game, clock }
	}

	it('the placing team gets the chosen time', async () => {
		const { s } = await placing()
		expect([s.phase, s.timer?.total, s.timer?.running]).toEqual(['place', 30000, true])
	})

	it('when time runs out it is «No lo sé» on the timeline: the film points stay, and the line rebounds with half the time', async () => {
		const { s, clock } = await placing()
		await clock.advance(29999)
		expect(s.actor).toBe(0)
		await clock.advance(1)
		expect([s.phase, s.actor, s.kind, s.teams[0].score]).toEqual(['place', 1, 'lineRebound', POINTS.clean])
		expect([s.timer?.total, s.timer?.running]).toEqual([15000, true])
	})

	it('a line rebound that runs out of time moves on to the reveal, scoring nothing', async () => {
		const { s, clock } = await placing()
		await clock.advance(30000 + 15000)
		expect([s.phase, s.teams[1].score, s.timer]).toEqual(['reveal', 0, undefined])
	})

	it('placing in time stops the clock for good', async () => {
		const { game, s, clock } = await placing()
		await clock.advance(10000)
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		await clock.advance(PLACED_MS) // the verdict on the gap
		await game.command(1, { a: 'wait' }) // so the reveal stays put while time goes by
		await clock.advance(60000)
		expect([s.phase, s.teams[0].score, s.timer]).toEqual(['reveal', POINTS.clean + POINTS.placed, undefined])
	})

	it('a thief places with the full time', async () => {
		const clock = manualClock()
		const { game, s } = await newGame({ answerTime: 20 }, 2, { sleep: clock.sleep, now: clock.now })
		await game.command(1, { a: 'steal' })
		await game.command(1, rightGuess(game))
		expect([s.kind, s.timer?.total]).toEqual(['stealLine', 20000])
	})

	it('«Sin límite» leaves placing untimed', async () => {
		const { s } = await placing({ answerTime: 0 })
		expect([s.phase, s.timer]).toEqual(['place', undefined])
	})
})

describe('choosing a gap before placing', () => {
	it('the placing team aims at a gap and everyone sees it, without placing yet', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'aim', i: 1 })
		expect([s.phase, s.actor, s.place?.aim]).toEqual(['place', 0, 1])
		expect(s.teams[0].timeline).toHaveLength(1)
		expect(s.teams[0].score).toBe(0)
	})

	it.each([
		['another team', 1, 0],
		['a gap before the first', 0, -1],
		['a gap past the end', 0, 2],
	])('ignores an aim from %s', async (_, team, slot) => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(team, { a: 'aim', i: slot })
		expect(s.place?.aim).toBeUndefined()
	})

	it('the aim starts empty again when the line rebounds, and the next team aims on its own line', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'aim', i: slotFor(game, 0, false) })
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		expect([s.phase, s.actor, s.kind, s.place?.aim]).toEqual(['place', 1, 'lineRebound', undefined])
		await game.command(0, { a: 'aim', i: 0 }) // the team that just failed can't aim any more
		expect(s.place?.aim).toBeUndefined()
		await game.command(1, { a: 'aim', i: 1 })
		expect(s.place?.aim).toBe(1)
	})

	it('placing uses the gap chosen in the command, not the one aimed at', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'aim', i: slotFor(game, 0, false) })
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect([s.phase, s.teams[0].score, s.teams[0].timeline.length]).toEqual(['reveal', POINTS.clean + POINTS.placed, 2])
	})

	it('ignores an aim while the team is still guessing', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, { a: 'aim', i: 0 })
		expect([s.phase, s.place]).toEqual(['guess', undefined])
	})

	it('ignores an aim at a gap the line does not offer (between two cards of the same year)', async () => {
		const { game, s } = await newGame({ steal: false })
		s.teams[0].timeline = [
			{ year: 1990, title: 'A' },
			{ year: 1990, title: 'B' },
		]
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'aim', i: 1 })
		expect(s.place?.aim).toBeUndefined()
	})

	it('a thief who guessed right aims on its own line', async () => {
		const { game, s } = await newGame()
		await game.command(1, { a: 'steal' })
		await game.command(1, rightGuess(game))
		await game.command(1, { a: 'aim', i: 1 })
		expect([s.phase, s.actor, s.kind, s.place?.aim]).toEqual(['place', 1, 'stealLine', 1])
	})

	it('aiming at the same gap again sends nothing new', async () => {
		const { game, snapshots } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'aim', i: 0 })
		const before = snapshots.length
		await game.command(0, { a: 'aim', i: 0 })
		expect(snapshots).toHaveLength(before)
	})
})

describe('effects for the TV', () => {
	const kinds = (snapshots: Snapshot[]) => (snapshots.at(-1)?.fx ?? []).map((fx) => fx.kind)

	it('a right guess and a right placement are told apart', async () => {
		const { game, snapshots } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		expect(kinds(snapshots)).toEqual(['correct'])
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(kinds(snapshots)).toEqual(['score', 'placed'])
	})

	it('a wrong placement is a misplacement, followed by the line rebound once its verdict is over', async () => {
		const { game, snapshots } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		expect(kinds(snapshots.slice(0, -1))).toEqual(['score', 'misplaced'])
		expect(kinds(snapshots)).toEqual(['rebound'])
		expect(snapshots.at(-1)?.fx?.at(-1)?.team).toBe(1)
	})
})

describe('huecos de la línea de tiempo', () => {
	it('no ofrece hueco entre dos cartas del mismo año', () => {
		const labels = lineItems([
			{ year: 2020, title: 'A' },
			{ year: 2020, title: 'B' },
			{ year: 2021, title: 'C' },
		]).flatMap((item) => ('slot' in item ? [item.label] : []))
		expect(labels).toEqual(['Antes de 2020', 'Entre 2020 y 2021', 'Después de 2021'])
	})
})

describe('soundtrack turns («Banda sonora»)', () => {
	const CLIP = { url: 'https://audio-ssl.itunes.apple.com/a.m4a', by: 'iTunes', composer: 'Lola Compositora' }

	/** A game whose lookup records what it was asked for and answers `answer` */
	async function soundtrackGame(answer: () => Promise<typeof CLIP | null>, options: Partial<Options> = {}, random?: () => number) {
		const asked: { id: number; title: string; year: number }[] = []
		const soundtrack: Deps['soundtrack'] = (film) => {
			asked.push(film)
			return answer()
		}
		const game = await newGame({ weights: only('soundtrack'), ...options }, 2, { soundtrack, ...(random ? { random } : {}) })
		return { ...game, asked }
	}

	it("plays the film's clip on the screen, looked up by the film while the turn loads", async () => {
		const { game, s, asked } = await soundtrackGame(async () => CLIP)
		const film = secret(game)
		expect(asked).toEqual([expect.objectContaining({ id: film.id, title: film.title, year: film.year })])
		expect(s.phase).toBe('guess')
		expect(s.clue).toEqual({ kind: 'soundtrack', audio: { url: CLIP.url, by: 'iTunes' }, extra: [] })
		expect(s.frame).toBeUndefined()
	})

	it('gives the composer with «Más pista» and the leads too with the last clue, for 3, 2 and 1 points', async () => {
		const { game, s } = await soundtrackGame(async () => CLIP)
		expect([s.guess!.canOpen, s.guess!.canHint]).toEqual([true, true])
		await game.command(0, { a: 'open' })
		expect((s.clue as { extra: string[] }).extra).toEqual(['Música de Lola Compositora'])
		await game.command(0, { a: 'hint' })
		expect((s.clue as { extra: string[] }).extra).toEqual(['Música de Lola Compositora', expect.stringMatching(/^Con /)])
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams.map((t) => t.score)).toEqual([POINTS.hinted + POINTS.placed, 0])
	})

	it('never publishes the title or the year before the reveal', async () => {
		const { game, snapshots } = await soundtrackGame(async () => CLIP)
		const { title, year } = secret(game)
		await game.command(0, { a: 'open' })
		await game.command(0, { a: 'hint' })
		for (const snapshot of snapshots) {
			expect(JSON.stringify(snapshot)).not.toContain(`"${title}"`)
			expect(JSON.stringify(snapshot.clue ?? {})).not.toContain(String(year))
		}
	})

	it.each([
		['finds nothing', async () => null],
		[
			'fails',
			async () => {
				throw new Error('offline')
			},
		],
	])('picks another kind when the lookup %s', async (_, answer) => {
		// A draw this high picks the soundtrack, the last of the two kinds in the game's order
		const { s, asked } = await soundtrackGame(answer, { weights: only('soundtrack', 'synopsis') }, () => 0.99)
		expect(asked).toHaveLength(1)
		expect(s.phase).toBe('guess')
		expect(s.clue?.kind).toBe('synopsis')
	})

	it('falls back to the frame when the soundtrack was the only kind', async () => {
		const { s } = await soundtrackGame(async () => null)
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})

	it('is never chosen on a screen without a lookup', async () => {
		const { s } = await newGame({ weights: only('soundtrack') })
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})
})

describe('emoji turns («Emojis»)', () => {
	const PLOT = '🦈🩸🏖️👥'

	async function emojiGame(answer: () => Promise<string | null>, options: Partial<Options> = {}, random?: () => number) {
		const asked: number[] = []
		const emojis: Deps['emojis'] = (film) => {
			asked.push(film.id)
			return answer().then((plot) => (plot ? [{ id: `e${film.id}`, emojis: plot, variant: 'plot', weight: 1 }] : null))
		}
		const game = await newGame({ weights: only('emoji'), ...options }, 2, { emojis, ...(random ? { random } : {}) })
		return { ...game, asked }
	}

	it("shows the film's plot in emojis from the bank, looked up by the film while the turn loads", async () => {
		const { game, s, asked } = await emojiGame(async () => PLOT)
		expect(asked).toEqual([secret(game).id])
		expect(s.phase).toBe('guess')
		expect(s.clue).toEqual({ kind: 'emoji', emojis: PLOT, variant: 'plot', extra: [] })
		expect(s.frame).toBeUndefined()
	})

	describe("a film with its title and its plot in emojis: one is picked by the bank's weight", () => {
		const both: Deps['emojis'] = async (film) => [
			{ id: `t${film.id}`, emojis: '🦈', variant: 'title', weight: 1 },
			{ id: `p${film.id}`, emojis: PLOT, variant: 'plot', weight: 3 },
		]
		it.each([
			[0.1, 'title', '🦈'],
			[0.3, 'plot', PLOT],
			[0.99, 'plot', PLOT],
		] as const)('a draw of %s shows the %s', async (draw, variant, emojis) => {
			const { game, s } = await newGame({ weights: only('emoji'), rounds: 1 }, 2, { emojis: both, random: () => draw })
			expect(s.phase).toBe('guess')
			expect(s.clue).toEqual({ kind: 'emoji', emojis, variant, extra: [] })
			// The title travels only as emojis: never its text, nor the year, while it can be guessed
			const film = secret(game)
			expect(JSON.stringify(s)).not.toContain(film.title)
			expect(JSON.stringify(s.clue)).not.toContain(String(film.year))
		})

		it('a variant with no weight left is never picked, and an unknown variant is ignored', async () => {
			const odd: Deps['emojis'] = async (film) => [
				{ id: `t${film.id}`, emojis: '🦈', variant: 'title', weight: 0 },
				{ id: `x${film.id}`, emojis: '🦈🦈🦈', variant: 'poster' as never, weight: 5 },
				{ id: `p${film.id}`, emojis: PLOT, variant: 'plot', weight: 1 },
			]
			const { s } = await newGame({ weights: only('emoji'), rounds: 1 }, 2, { emojis: odd, random: () => 0.01 })
			expect(s.clue).toEqual({ kind: 'emoji', emojis: PLOT, variant: 'plot', extra: [] })
		})
	})

	it('adds the genres with «Más pista» and the lead with the last clue, for 3, 2 and 1 points, guessed as any turn', async () => {
		const { game, s } = await emojiGame(async () => PLOT)
		await game.command(0, { a: 'open' })
		expect((s.clue as { extra: string[] }).extra).toHaveLength(1)
		await game.command(0, { a: 'hint' })
		expect((s.clue as { extra: string[] }).extra).toEqual([expect.any(String), expect.stringMatching(/^Con /)])
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams.map((t) => t.score)).toEqual([POINTS.hinted + POINTS.placed, 0])
	})

	it('never publishes the title, the year or the decade before the reveal, at any level', async () => {
		const { game, snapshots } = await emojiGame(async () => PLOT)
		const { title, year } = secret(game)
		await game.command(0, { a: 'open' })
		await game.command(0, { a: 'hint' })
		const decade = String(year).slice(2, 3)
		for (const snapshot of snapshots) {
			expect(JSON.stringify(snapshot)).not.toContain(`"${title}"`)
			const clue = JSON.stringify(snapshot.clue ?? {})
			// No date hint at all, not even the decade: the timeline asks for the year
			expect(clue).not.toContain(String(year))
			expect(clue).not.toMatch(new RegExp(`\\b(19|20)?${decade}0s?\\b|años ${decade}0|\\bd[ée]cada\\b`, 'i'))
		}
	})

	it.each([
		['finds nothing', async () => null],
		[
			'fails',
			async () => {
				throw new Error('offline')
			},
		],
	])('picks another kind when the bank %s', async (_, answer) => {
		const { s, asked } = await emojiGame(answer, { weights: only('emoji', 'synopsis') }, () => 0.99)
		expect(asked).toHaveLength(1)
		expect(s.clue?.kind).toBe('synopsis')
	})

	it('is never chosen on a screen without the bank', async () => {
		const { s } = await newGame({ weights: only('emoji') })
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})
})

describe('drawing a film the bank has emojis for («Emojis»)', () => {
	const PLOT = '🦈🩸🏖️👥'

	/**
	 * A game whose bank lists one film with an emoji plot: the one at the bottom of the pool, which a
	 * plain draw would take last. A draw of 0.01 picks the first chosen kind, 0.99 the last.
	 */
	async function listedGame(options: { inPool?: boolean; draw?: number; fails?: boolean } = {}) {
		const asked: number[] = []
		let lists = 0
		let ref: { pool: { id: number }[] } | null = null
		let listed = -1
		const contentFilms: Deps['contentFilms'] = async () => {
			lists++
			if (options.fails) throw new Error('offline')
			listed = options.inPool === false ? 999999 : ref!.pool[0].id
			return { emoji: [listed], quiz: [], curiosities: [] }
		}
		const emojis: Deps['emojis'] = async (film) => {
			asked.push(film.id)
			return film.id === listed ? [{ id: `e${film.id}`, emojis: PLOT, variant: 'plot', weight: 1 }] : null
		}
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: () => options.draw ?? 0.99, played: new Set(), onChange: () => {}, emojis, contentFilms }, 'TEST1')
		ref = game as unknown as { pool: { id: number }[] }
		while (game.snap.teams.length < 2) game.addTeam()
		game.setOptions({ rounds: 3, aloud: false, weights: only('emoji', 'frame'), answerTime: 0, lightning: 0 })
		await game.start()
		return { game, s: game.snap, asked, listed: () => listed, lists: () => lists }
	}

	it('an «Emojis» turn takes a listed film from the pool, even when the plain draw would take another', async () => {
		const { game, s, asked, listed } = await listedGame()
		expect(secret(game).id).toBe(listed())
		expect(asked).toEqual([listed()])
		expect(s.clue).toEqual({ kind: 'emoji', emojis: PLOT, variant: 'plot', extra: [] })
		expect((game as unknown as { pool: { id: number }[] }).pool.some((movie) => movie.id === listed())).toBe(false)
	})

	it.each([
		['no listed film is in the pool', { inPool: false }],
		['the list cannot be read', { fails: true }],
	])('draws as usual when %s, and the turn falls back to the frame', async (_, options) => {
		const { s, game, listed } = await listedGame(options)
		expect(secret(game).id).not.toBe(listed())
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})

	it('draws as usual when the turn rolls another kind, without asking for the emojis', async () => {
		const { game, listed, asked } = await listedGame({ draw: 0.01 })
		expect(secret(game).id).not.toBe(listed())
		expect(asked).toEqual([])
	})
})

describe('the content-aware draw: a listed kind draws from every film the bank has it for', () => {
	const PLOT = '🦈🩸🏖️👥'
	/** Ten catalog pages of 20 films; the details of any of them, as TMDB gives them */
	const catalog = (pages: number, requested: number[] = []): Tmdb => {
		const discover = pagedTmdb(pages, requested)
		return async (path, params = {}) => {
			const detail = /^\/movie\/(\d+)$/.exec(path)
			if (!detail) return discover(path, params)
			const id = Number(detail[1])
			const page = Math.floor(id / 100)
			const n = id % 100
			if (page < 1 || page > pages || n >= 20) return demoTmdb('/movie/999999', params)
			return {
				...(await demoTmdb(`/movie/${(id % 40) + 1}`, params)),
				belongs_to_collection: null,
				title: `P${page}-${n}`,
				original_title: `P${page}-${n}`,
				release_date: `${1950 + n}-01-01`,
				backdrop_path: `demo:${id}:0`,
				vote_count: 5000,
				runtime: 100,
			}
		}
	}

	async function listedGame(listed: number[], options: Partial<Options> = {}, deps: Partial<Deps> = {}) {
		const emojis: Deps['emojis'] = async (film) => (listed.includes(film.id) ? [{ id: `e${film.id}`, emojis: PLOT, variant: 'plot', weight: 1 }] : null)
		const contentFilms: Deps['contentFilms'] = async () => ({ emoji: listed, quiz: [], curiosities: [] })
		return newGame({ rounds: 4, steal: false, rebound: false, lineRebound: false, weights: only('emoji'), ...options }, 2, { tmdb: catalog(10), emojis, contentFilms, ...deps })
	}

	async function playTurns(game: Game, turns: number) {
		const s = game.snap
		const films: { id: number; kind?: ClueKind }[] = []
		for (let turn = 0; turn < turns; turn++) {
			films.push({ id: secret(game).id, kind: s.clue?.kind })
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'skip' })
			await game.command(s.owner, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		return films
	}

	it('plays every listed film once, wherever it sits in the catalog, not only those in the pages fetched', async () => {
		// One film per page from page 3 on: the deck's first refill brings two pages, which hold none of them
		const listed = [305, 410, 515, 601, 707, 812, 903, 1019]
		const { game, s } = await listedGame(listed)
		const films = await playTurns(game, 8)
		expect(s.phase).toBe('end')
		expect(films.map((f) => f.kind)).toEqual(Array(8).fill('emoji'))
		expect(films.map((f) => f.id).sort((a, b) => a - b)).toEqual(listed)
	})

	it('never draws a listed film outside the chosen categories, and plays the turn with a film that fits', async () => {
		// «Acción» (genre 28): the catalog's details carry the demo genres, never 28, and the listed film is on no page read
		const { game, s } = await listedGame([905], { cats: [8], weights: only('emoji', 'frame') }, { random: () => 0.01 })
		expect(secret(game).id).not.toBe(905)
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})

	it('prefers listed films not played in earlier games, and replays one only when none is left', async () => {
		const played = new Set([305, 410])
		const { game } = await listedGame([305, 410, 515], {}, { played })
		const films = await playTurns(game, 3)
		expect(films.map((f) => [f.id, f.kind])).toEqual([
			[515, 'emoji'],
			[expect.any(Number), 'emoji'],
			[expect.any(Number), 'emoji'],
		])
		expect(new Set(films.map((f) => f.id))).toEqual(new Set([305, 410, 515]))
	})

	it('asks for the lists once per game, with the chosen categories', async () => {
		const asked: number[][] = []
		const contentFilms: Deps['contentFilms'] = async (cats) => {
			asked.push(cats)
			return { emoji: [305, 410, 515, 601], quiz: [], curiosities: [] }
		}
		const { game, s } = await listedGame([], { cats: [0] }, { contentFilms, emojis: async () => [{ id: 'e1', emojis: PLOT, variant: 'plot', weight: 1 }] })
		await playTurns(game, 8)
		expect(s.phase).toBe('end')
		await game.start()
		expect(asked).toEqual([[0], [0]])
	})
})

describe('scene turns («Escenas de sofá»): a famous scene acted out by the characters', () => {
	const HINT = 'Aquí manda quien tiene el mando.'
	/** The demo's 40 films all fit the chosen categories once their details carry votes and a frame */
	const withDetails: Tmdb = async (path, params) => {
		const data = await demoTmdb(path, params)
		const id = Number(/^\/movie\/(\d+)$/.exec(path)?.[1])
		return id ? { ...data, belongs_to_collection: null, title: `Película ${id}`, backdrop_path: `demo:${id}:0`, vote_count: 5000, runtime: 100 } : data
	}
	const scenesOf = (...films: number[]): Deps['scenes'] => new Map(films.map((film) => [film, { scene: film + 100, hint: HINT }]))
	const sceneGame = (films: number[], options: Partial<Options> = {}, deps: Partial<Deps> = {}) =>
		newGame({ weights: only('scene'), ...options }, 2, { tmdb: withDetails, scenes: scenesOf(...films), ...deps })

	it('opens from a close-up to the whole scene with a hint, for 3, 2 and 1 points', async () => {
		const { game, s } = await sceneGame([31, 32, 33])
		const scene = secret(game).id + 100
		expect(s.clue).toEqual({ kind: 'scene', scene, level: 0, extra: [] })
		expect(s.guess?.worth).toBe(3)
		await game.command(0, { a: 'open' })
		expect(s.clue).toEqual({ kind: 'scene', scene, level: 1, extra: [] })
		expect(s.guess?.worth).toBe(2)
		await game.command(0, { a: 'hint' })
		expect(s.clue).toEqual({ kind: 'scene', scene, level: 2, extra: [HINT] })
		expect(s.guess?.worth).toBe(1)
		expect(s.frame).toBeUndefined()
	})

	it('pays what the scene was worth when guessed, and keeps the title and the year out until then', async () => {
		const { game, s } = await sceneGame([31, 32, 33])
		const { id, title, year } = secret(game)
		const seen = JSON.stringify({ ...s, teams: undefined })
		expect(seen).not.toContain(title)
		expect(seen).not.toContain(String(year))
		await game.command(0, { a: 'open' })
		await game.command(0, { a: 'guess', id, title })
		await game.command(0, { a: 'skip' })
		expect(s.teams.map((team) => team.score)).toEqual([2, 0])
	})

	it('draws the films that have a scene, and each only once a game', async () => {
		const { game, s } = await sceneGame([31, 34, 37], { rounds: 1, steal: false, rebound: false, lineRebound: false })
		const first = secret(game).id
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'skip' })
		await game.command(0, { a: 'next' })
		await game.command(1, { a: 'ready' })
		const second = secret(game).id
		expect([31, 34, 37]).toEqual(expect.arrayContaining([first, second]))
		expect(second).not.toBe(first)
		expect(s.clue?.kind).toBe('scene')
	})

	it.each([
		['no film of the chosen categories has a scene', { scenes: new Map() }],
		['the screen has no scenes', { scenes: undefined }],
	])('plays another kind when %s', async (_, deps) => {
		const { s } = await sceneGame([], { weights: only('scene', 'synopsis') }, deps)
		expect(s.clue?.kind).toBe('synopsis')
	})

	it('is named in the results', async () => {
		const { game, s } = await sceneGame([31, 32, 33, 34, 35, 36], { rounds: 1, steal: false, rebound: false, lineRebound: false })
		for (let turn = 0; turn < 2; turn++) {
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'skip' })
			await game.command(s.owner, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		expect(s.played?.map((question) => question.kind)).toEqual(['Escenas de sofá', 'Escenas de sofá'])
	})
})

describe('a game with only the looked-up kinds («Banda sonora» and «Emojis»)', () => {
	const CLIP = { url: 'https://audio-ssl.itunes.apple.com/a.m4a', by: 'iTunes' }
	const PLOT = '🦈🩸🏖️👥'

	/** Both lookups recorded; a draw of 0.01 picks the first kind listed, 0.99 the last */
	async function lookedUpGame(clip: typeof CLIP | null, plot: string | null, draw: number) {
		const asked: string[] = []
		const soundtrack: Deps['soundtrack'] = async () => {
			asked.push('soundtrack')
			return clip
		}
		const emojis: Deps['emojis'] = async () => {
			asked.push('emoji')
			return plot ? [{ id: 'e1', emojis: plot, variant: 'plot', weight: 1 }] : null
		}
		const game = await newGame({ weights: only('soundtrack', 'emoji') }, 2, { soundtrack, emojis, random: () => draw })
		return { ...game, asked }
	}

	it.each([
		['the soundtrack', 'has no clip', null, PLOT, 0.01, ['soundtrack', 'emoji'], 'emoji'],
		['the emojis', 'have no plot', CLIP, null, 0.99, ['emoji', 'soundtrack'], 'soundtrack'],
	] as const)('when %s %s, the turn looks up the other kind instead of showing a frame', async (_, __, clip, plot, draw, lookups, kind) => {
		const { s, asked } = await lookedUpGame(clip, plot, draw)
		expect(asked).toEqual(lookups)
		expect(s.phase).toBe('guess')
		expect(s.clue?.kind).toBe(kind)
		expect(s.frame).toBeUndefined()
	})

	it('falls back to the frame only when neither lookup finds anything, asking each once', async () => {
		const { s, asked } = await lookedUpGame(null, null, 0.01)
		expect(asked).toEqual(['soundtrack', 'emoji'])
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})
})

/** The demo films' titles and years (demo.ts), which a fake bank writes into its texts as the real one does */
const demoFilm = (id: number) => ({ title: `Película ${id}`, original: `Movie ${id}`, year: 1974 + id })

describe('quiz turns («Quiz»): one bank question about a film everybody sees', () => {
	const cat = (film: number, change: Partial<BankQuestion> = {}): BankQuestion => ({
		id: `q${film}`,
		film,
		text: `¿Qué animal sale en «${demoFilm(film).title}»?`,
		weight: 1,
		answer: { kind: 'choice', right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] },
		...change,
	})

	async function quizGame(make: (film: number) => BankQuestion[] = (film) => [cat(film)], options: Partial<Options> = {}) {
		const asked: number[] = []
		const turnQuestions: Deps['turnQuestions'] = async (film) => {
			asked.push(film.id)
			return { quiz: make(film.id), curiosities: [] }
		}
		const game = await newGame({ weights: only('quiz'), ...options }, 2, { turnQuestions })
		const quiz = () => game.s.clue as Extract<Clue, { kind: 'quiz' }>
		const answer = () => quiz().options.indexOf('Un gato')
		return { ...game, asked, quiz, answer }
	}

	it('shows the film, the question and four options, never the right one, and no help, steal or rebound', async () => {
		const { game, s, quiz, asked } = await quizGame()
		const film = secret(game)
		expect(asked).toEqual([film.id])
		expect(s.phase).toBe('guess')
		expect(quiz()).toMatchObject({ kind: 'quiz', film: { title: film.title }, text: `¿Qué animal sale en «${film.title}»?` })
		expect([...quiz().options].sort()).toEqual(['Un caballo', 'Un gato', 'Un loro', 'Un perro'])
		expect(quiz().answer).toBeUndefined()
		expect(s.guess).toMatchObject({ canHint: false, canOpen: false, stealable: false, worth: POINTS.clean })
		expect(s.frame).toBeUndefined()
	})

	it('typing: the team picks A–D on the phone; right is worth 3 and then the card goes to the timeline as usual', async () => {
		const { game, s, quiz, answer } = await quizGame()
		await game.command(0, { a: 'pick', i: answer() })
		expect([s.phase, s.kind, s.actor]).toEqual(['place', 'turn', 0])
		expect(quiz().answer).toBe(answer())
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams.map((t) => t.score)).toEqual([POINTS.clean + POINTS.placed, 0])
	})

	it('a wrong pick scores 0, not −1, offers no rebound, shows the right answer and still places the card', async () => {
		const { game, s, quiz, answer } = await quizGame(undefined, { rebound: true })
		const wrong = (answer() + 1) % 4
		await game.command(0, { a: 'pick', i: wrong })
		expect([s.phase, s.actor]).toEqual(['place', 0])
		expect(s.offer).toBeUndefined()
		expect(quiz().answer).toBe(answer())
		expect(s.teams.map((t) => t.score)).toEqual([0, 0])
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		expect(s.teams.map((t) => t.score)).toEqual([POINTS.misplaced, 0])
	})

	it.each([
		['a rival picks', 1, { a: 'pick', i: 0 }],
		['a rival steals', 1, { a: 'steal' }],
		['the team types a title', 0, { a: 'guess', id: 1, title: 'Película 1' }],
		['the team asks for a help', 0, { a: 'hint' }],
		['the team pick is out of range', 0, { a: 'pick', i: 7 }],
	] as [string, number, Command][])('nothing happens when %s', async (_, team, cmd) => {
		const { game, s, quiz } = await quizGame()
		await game.command(team, cmd)
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 0, 'turn'])
		expect(s.teams.map((t) => t.steals)).toEqual([2, 2])
		expect(quiz().answer).toBeUndefined()
	})

	it('«No lo sé» scores 0 and goes to the timeline with the answer shown', async () => {
		const { game, s, quiz, answer } = await quizGame()
		await game.command(0, { a: 'giveup' })
		expect([s.phase, s.teams[0].score]).toEqual(['place', 0])
		expect(quiz().answer).toBe(answer())
	})

	describe('aloud too, the team picks A–D: the pick is final and nobody judges it', () => {
		it('a right pick is worth 3, and the right option is shown only after the pick', async () => {
			const { game, s, quiz, answer, snapshots } = await quizGame(undefined, { aloud: true })
			expect(snapshots.every((snap) => snap.clue?.kind !== 'quiz' || snap.clue.answer == null)).toBe(true)
			await game.command(0, { a: 'pick', i: answer() })
			expect([s.phase, s.kind, s.actor]).toEqual(['place', 'turn', 0])
			expect(quiz().answer).toBe(answer())
			await game.command(0, { a: 'skip' })
			expect(s.teams.map((t) => t.score)).toEqual([POINTS.clean, 0])
		})

		it('a wrong pick scores 0 and offers no rebound', async () => {
			const { game, s, quiz, answer } = await quizGame(undefined, { aloud: true, rebound: true })
			await game.command(0, { a: 'pick', i: (answer() + 1) % 4 })
			expect([s.phase, s.actor, s.offer]).toEqual(['place', 0, undefined])
			expect(quiz().answer).toBe(answer())
			await game.command(0, { a: 'skip' })
			expect(s.teams.map((t) => t.score)).toEqual([0, 0])
		})

		it.each([
			['a rival picks', 1, { a: 'pick', i: 0 }],
			['the team claims «¡Lo sé!»', 0, { a: 'know' }],
			['a rival uncovers', 1, { a: 'uncover' }],
			['a rival judges', 1, { a: 'judge', v: 'right' }],
		] as [string, number, Command][])('nothing happens when %s', async (_, team, cmd) => {
			const { game, s, quiz } = await quizGame(undefined, { aloud: true })
			await game.command(team, cmd)
			expect([s.phase, s.actor, s.kind, s.guess!.claimed]).toEqual(['guess', 0, 'turn', undefined])
			expect(quiz().answer).toBeUndefined()
			expect(s.teams.map((t) => t.score)).toEqual([0, 0])
		})

		it('alone, the player picks too', async () => {
			const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: [cat(film.id)], curiosities: [] })
			const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(7), played: new Set(), onChange: () => {}, turnQuestions }, 'TEST1')
			game.playSolo()
			game.setOptions({ rounds: 2, aloud: true, weights: only('quiz'), answerTime: 0, lightning: 0 })
			await game.start()
			const clue = game.snap.clue as Extract<Clue, { kind: 'quiz' }>
			await game.command(0, { a: 'pick', i: clue.options.indexOf('Un gato') })
			expect(game.snap.phase).toBe('place')
		})
	})

	it("never publishes the film's year before the reveal: masked in the text, and a question that would give it away is not asked", async () => {
		const { game, snapshots, quiz } = await quizGame((film) => {
			const { year } = demoFilm(film)
			return [
				cat(film, { id: 'release', text: '¿En qué año se estrenó?', answer: { kind: 'year', year } }),
				cat(film, { id: 'near', text: '¿En qué año se rodó la secuela?', answer: { kind: 'year', year: year + 3 } }),
				cat(film, { id: 'option', text: '¿Cuándo pasa?', answer: { kind: 'choice', right: `En ${year}`, wrong: ['Hoy', 'Ayer', 'Nunca'] } }),
				cat(film, { id: 'quote', text: '¿De qué película es esta frase?', answer: { kind: 'film', wrong: ['A', 'B', 'C'] } }),
				cat(film, { id: 'masked', text: `Rodada en ${year}, ¿qué animal sale?` }),
			]
		})
		const { year } = secret(game)
		expect(quiz().text).toBe('Rodada en ███, ¿qué animal sale?')
		await game.command(0, { a: 'giveup' })
		for (const snapshot of snapshots.filter((one) => one.phase !== 'reveal')) expect(JSON.stringify(snapshot)).not.toContain(String(year))
	})

	it.each([
		['has no question for the film', async () => ({ quiz: [], curiosities: [] })],
		[
			'cannot be reached',
			async () => {
				throw new Error('offline')
			},
		],
	] as [string, Deps['turnQuestions']][])('falls back to another kind when the bank %s', async (_, turnQuestions) => {
		const { s } = await newGame({ weights: only('quiz', 'synopsis') }, 2, { turnQuestions, random: () => 0.99 })
		expect(s.clue?.kind).toBe('synopsis')
	})

	it('is never chosen on a screen without the bank', async () => {
		const { s } = await newGame({ weights: only('quiz') })
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})

	it("its question never comes back in that game's lightning round", async () => {
		const { game } = await quizGame()
		const played = cat(secret(game).id)
		const blitz = game as unknown as { bankUsed: Set<string>; lightningAsked: Set<string> }
		expect(blitz.bankUsed.has(played.id)).toBe(true)
		expect(
			blitz.lightningAsked.has(
				`text:pelicula${secret(game).id}:${played.text
					.normalize('NFD')
					.replace(/[̀-ͯ]/g, '')
					.toLowerCase()
					.replace(/[^a-z0-9]/g, '')}`,
			),
		).toBe(true)
	})

	describe('every bank answer with options is picked on the controls, aloud too', () => {
		it.each([
			['choice', { kind: 'choice', right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] }, 4],
			['true-false', { kind: 'true-false', value: false }, 2],
			['year', { kind: 'year', year: 1925 }, 4],
			['figure', { kind: 'figure', value: 7 }, 4],
			['lie', { kind: 'lie', lie: 'Se rodó en Marte', truths: ['Se rodó en Almería', 'Duró tres horas'] }, 3],
		] as [string, BankQuestion['answer'], number][])('%s: no «¡Lo sé!», and the right pick is worth 3', async (_, answerOf, count) => {
			// The same seed deals the same options, so a first game shows which one is right
			const make = (film: number) => [cat(film, { answer: answerOf })]
			const peek = await quizGame(make, { aloud: true })
			expect(peek.quiz().options).toHaveLength(count)
			await peek.game.command(0, { a: 'giveup' })
			const right = peek.quiz().answer!
			const { game, s, quiz } = await quizGame(make, { aloud: true })
			await game.command(0, { a: 'know' })
			expect([s.phase, s.guess!.claimed, quiz().answer]).toEqual(['guess', undefined, undefined])
			await game.command(0, { a: 'pick', i: right })
			await game.command(0, { a: 'skip' })
			expect([quiz().answer, s.teams.map((t) => t.score)]).toEqual([right, [POINTS.clean, 0]])
		})
	})

	it('a «Quiz» turn takes a film the bank lists for it from the pool', async () => {
		let listed = -1
		const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: film.id === listed ? [cat(film.id)] : [], curiosities: [] })
		const game = new Game(
			{
				tmdb: demoTmdb,
				...instantTime(),
				random: () => 0.99,
				played: new Set(),
				onChange: () => {},
				turnQuestions,
				contentFilms: async () => {
					listed = (game as unknown as { pool: { id: number }[] }).pool[0].id
					return { emoji: [], quiz: [listed], curiosities: [] }
				},
			},
			'TEST1',
		)
		game.setOptions({ rounds: 3, aloud: false, weights: only('quiz', 'frame'), answerTime: 0, lightning: 0 })
		await game.start()
		expect(secret(game).id).toBe(listed)
		expect(game.snap.clue?.kind).toBe('quiz')
	})
})

describe('curiosity turns («Curiosidades»): guess the film from bank curiosities', () => {
	const curiosity = (film: number, n: number): BankCuriosity => {
		const { title, year } = demoFilm(film)
		return { id: `c${film}-${n}`, film, text: `¿Qué película de ${year} es «${title}» (curiosidad ${n})?`, weight: 1 }
	}

	async function curiosityGame(count = 3, options: Partial<Options> = {}) {
		const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: [], curiosities: Array.from({ length: count }, (_, n) => curiosity(film.id, n + 1)) })
		const game = await newGame({ weights: only('curiosities'), ...options }, 2, { turnQuestions })
		const clue = () => game.s.clue as Extract<Clue, { kind: 'curiosities' }>
		return { ...game, clue }
	}

	it('shows one curiosity, a second with «Más pista» and a third with the last clue, for 3, 2 and 1 points', async () => {
		const { game, s, clue } = await curiosityGame()
		expect(s.phase).toBe('guess')
		expect(clue().texts).toHaveLength(1)
		await game.command(0, { a: 'open' })
		expect(clue().texts).toHaveLength(2)
		await game.command(0, { a: 'hint' })
		expect(clue()).toMatchObject({ kind: 'curiosities', extra: [] })
		expect(clue().texts).toHaveLength(3)
		expect(new Set(clue().texts).size).toBe(3)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams.map((t) => t.score)).toEqual([POINTS.hinted + POINTS.placed, 0])
	})

	it('with only two curiosities, the last clue adds the genres and the lead', async () => {
		const { game, clue } = await curiosityGame(2)
		await game.command(0, { a: 'hint' })
		expect(clue().texts).toHaveLength(2)
		expect(clue().extra).toEqual([expect.any(String), expect.stringMatching(/^Con /)])
	})

	it('masks the title and the year in every text, and never publishes either before they are due', async () => {
		const { game, snapshots, clue } = await curiosityGame()
		const { title, year } = secret(game)
		expect(clue().texts[0]).toMatch(/^¿Qué película de ███ es «███» \(curiosidad \d\)\?$/)
		await game.command(0, { a: 'hint' })
		await game.command(0, { a: 'giveup' })
		for (const snapshot of snapshots.filter((one) => one.phase === 'guess' || one.phase === 'loading')) {
			expect(JSON.stringify(snapshot)).not.toContain(`"${title}"`)
			expect(JSON.stringify(snapshot)).not.toContain(String(year))
		}
	})

	it('falls back to another kind with fewer than two curiosities', async () => {
		const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: [], curiosities: [curiosity(film.id, 1)] })
		const { s } = await newGame({ weights: only('curiosities', 'synopsis') }, 2, { turnQuestions, random: () => 0.99 })
		expect(s.clue?.kind).toBe('synopsis')
	})

	it("its curiosities never come back in that game's lightning round", async () => {
		const { game, clue } = await curiosityGame(2)
		const id = secret(game).id
		const blitz = game as unknown as { bankUsed: Set<string>; lightningAsked: Set<string> }
		expect([...blitz.bankUsed].sort()).toEqual([`c${id}-1`, `c${id}-2`])
		expect(blitz.lightningAsked.size).toBe(2)
		expect(clue().texts).toHaveLength(1)
	})

	it('can be stolen like any guessing turn', async () => {
		const { game, s } = await curiosityGame(3, { steal: true })
		expect(s.guess!.stealable).toBe(true)
		await game.command(1, { a: 'steal' })
		expect([s.actor, s.kind]).toEqual([1, 'steal'])
	})
})

describe('quiz clues', () => {
	const QUIZ_KINDS: ClueKind[] = ['poster', 'cast', 'characters', 'synopsis']

	it.each(QUIZ_KINDS)('a %s turn shows that clue instead of the frame', async (kind) => {
		const { s } = await newGame({ weights: only(kind) })
		expect(s.phase).toBe('guess')
		expect(s.clue?.kind).toBe(kind)
		expect(s.frame).toBeUndefined()
	})

	it.each(QUIZ_KINDS)('a %s clue never publishes the title before the reveal', async (kind) => {
		const { game, snapshots } = await newGame({ weights: only(kind) })
		const { title } = secret(game)
		await game.command(0, { a: 'open' })
		await game.command(0, { a: 'hint' })
		for (const snapshot of snapshots) expect(JSON.stringify(snapshot)).not.toContain(`"${title}"`)
		expect(JSON.stringify(snapshots.at(-1)!.clue)).not.toContain(title)
	})

	it('each extra clue lowers what the film is worth: 3, then 2, then 1', async () => {
		const { game, s } = await newGame({ weights: only('cast') })
		const people = () => (s.clue as { people: unknown[] }).people.length
		expect([people(), s.guess!.canOpen, s.guess!.canHint]).toEqual([3, true, true])
		await game.command(0, { a: 'open' })
		expect([people(), s.guess!.canOpen, s.guess!.canHint]).toEqual([5, false, true])
		await game.command(0, { a: 'hint' })
		expect([people(), s.guess!.canOpen, s.guess!.canHint]).toEqual([6, false, false])
		expect(s.guess!.hinting).toBe(false)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams[0].score).toBe(POINTS.hinted + POINTS.placed)
	})

	it.each([
		['no extra clue', [], POINTS.clean],
		['one extra clue', ['open'], POINTS.opened],
		['the last clue straight away', ['hint'], POINTS.hinted],
	] as const)('guessing with %s is worth the matching points', async (_name, helps, points) => {
		const { game, s } = await newGame({ weights: only('synopsis') })
		for (const help of helps) await game.command(0, { a: help })
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams[0].score).toBe(points + POINTS.placed)
	})

	it('only the team whose turn it is can ask for more clues', async () => {
		const { game, s } = await newGame({ weights: only('characters') })
		await game.command(1, { a: 'open' })
		await game.command(1, { a: 'hint' })
		expect((s.clue as { extra: string[] }).extra).toEqual([])
	})

	it('the reveal shows the frame and the title, and the clue goes away', async () => {
		const { game, s } = await newGame({ weights: only('poster'), lineRebound: false }, 2, stillTime()) // the poster's clock stands still: this is about the clue
		const { title } = secret(game)
		await game.command(0, rightGuess(game))
		expect(s.clue?.kind).toBe('poster') // still on screen while the film is placed
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.phase).toBe('reveal')
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
		expect(s.reveal?.title).toBe(title)
	})

	it('the next turn starts without the previous clue', async () => {
		const { game, s, snapshots } = await newGame({ weights: only('poster'), lineRebound: false }, 2, stillTime()) // the poster's clock stands still: this is about the clue
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		await game.command(0, { a: 'next' })
		expect(s.phase).toBe('pass')
		expect(s.clue).toBeUndefined()
		await game.command(1, { a: 'ready' })
		expect((s.clue as { blur: number }).blur).toBe(2)
		expect(snapshots.filter((snapshot) => snapshot.phase === 'loading').every((snapshot) => !snapshot.clue)).toBe(true)
	})

	it('mixes the chosen kinds over a game, the frame and the poster most of all', async () => {
		const { game, s } = await newGame({ weights: only('frame', 'poster', 'cast', 'characters', 'synopsis'), rounds: 12, lineRebound: false, rebound: false }, 2, stillTime())
		const seen: string[] = []
		for (let turn = 0; turn < 24; turn++) {
			const team = s.owner
			expect(s.phase).toBe('guess')
			seen.push(s.clue?.kind ?? 'frame')
			// Exactly one of the two is on screen
			expect(Boolean(s.clue)).not.toBe(Boolean(s.frame))
			await game.command(team, rightGuess(game))
			await game.command(team, { a: 'slot', i: slotFor(game, team, true) })
			await game.command(team, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		expect(s.phase).toBe('end')
		const pictures = seen.filter((kind) => kind === 'frame' || kind === 'poster').length
		expect(seen).toContain('frame')
		expect(seen).toContain('poster')
		expect(pictures).toBeGreaterThan(seen.length - pictures)
		expect(seen.some((kind) => kind !== 'frame' && kind !== 'poster')).toBe(true)
	})

	it('falls back to the frame when the film has no material for the chosen kind', async () => {
		const bare: typeof demoTmdb = async (path, params) => {
			const data = await demoTmdb(path, params)
			return /^\/movie\/\d+$/.test(path) ? { ...data, overview: '', credits: undefined, images: { backdrops: data.images.backdrops } } : data
		}
		const game = new Game({ tmdb: bare, ...instantTime(), random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		game.setOptions({ weights: only('poster', 'cast', 'characters', 'synopsis') })
		await game.start()
		expect(game.snap.clue).toBeUndefined()
		expect(game.snap.frame?.path).toBeTruthy()
	})

	it('plays with frames when every weight is 0', async () => {
		const { s } = await newGame({ weights: only() })
		expect(s.clue).toBeUndefined()
		expect(s.frame?.path).toBeTruthy()
	})

	it('weighs the kinds with the defaults', () => {
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(1), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(game.snap.opts.weights).toEqual({ frame: 6, poster: 3, cast: 1, characters: 1, synopsis: 1, soundtrack: 1, emoji: 3, quiz: 2, curiosities: 2, draw: 2, mime: 2, scene: 3 })
	})

	it('options saved before the weights existed load with the default weights', () => {
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(1), played: new Set(), onChange: () => {} }, 'TEST1')
		game.setOptions({ rounds: 5, clues: ['frame'], cluesKnown: ['frame'] } as unknown as Partial<Options>)
		expect(game.snap.opts.weights).toEqual(CLUE_WEIGHTS)
		expect(game.snap.opts.rounds).toBe(5)
		expect(game.snap.opts).not.toHaveProperty('clues')
		expect(game.snap.opts).not.toHaveProperty('cluesKnown')
	})

	it('a change to some weights keeps the others and cleans what it is given', () => {
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(1), played: new Set(), onChange: () => {} }, 'TEST1')
		game.setOptions({ weights: { frame: 0, emoji: 42 } as Options['weights'] })
		expect(game.snap.opts.weights).toEqual({ ...CLUE_WEIGHTS, frame: 0, emoji: 9 })
		game.setOptions({ weights: { cast: 4 } as Options['weights'] })
		expect(game.snap.opts.weights).toEqual({ ...CLUE_WEIGHTS, frame: 0, emoji: 9, cast: 4 })
	})

	it.each(['poster', 'cast', 'characters', 'synopsis'] as const)('a weight of 0 leaves %s out of every turn, while the others still come up', async (off) => {
		const seen = new Set<ClueKind>()
		for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
			const { s } = await newGame({ weights: { ...only('frame', 'poster', 'cast', 'characters', 'synopsis'), [off]: 0 } }, 2, { random: seeded(seed) })
			seen.add(s.clue?.kind ?? 'frame')
		}
		expect(seen.has(off)).toBe(false)
		expect(seen.size).toBeGreaterThan(1)
	})

	it('custom weights change the draw: the same roll lands on another kind', async () => {
		// Frame 6 and cast 1 put a roll of 0.8 on the frame; frame 1 and cast 9 put it on the cast
		const plain = await newGame({ weights: only('frame', 'cast') }, 2, { random: () => 0.8 })
		const heavy = await newGame({ weights: { ...only(), frame: 1, cast: 9 } }, 2, { random: () => 0.8 })
		expect(plain.s.clue).toBeUndefined()
		expect(heavy.s.clue?.kind).toBe('cast')
	})
})

/** TMDB with `pages` pages of 20 movies, whose ids are `page * 100 + n`. Records each page asked for. */
function pagedTmdb(pages: number, requested: number[] = []): Tmdb {
	return async (path, params = {}) => {
		if (path !== '/discover/movie') return demoTmdb(path, params)
		const page = Number(params.page ?? 1)
		requested.push(page)
		const results = Array.from({ length: 20 }, (_, n) => ({
			id: page * 100 + n,
			title: `P${page}-${n}`,
			original_title: `P${page}-${n}`,
			release_date: `${1950 + n}-01-01`,
			backdrop_path: `demo:${page * 100 + n}:0`,
		}))
		return { total_pages: pages, total_results: pages * 20, results: page <= pages ? results : [] }
	}
}

const startingTitles = (s: Snapshot) => s.teams.flatMap((t) => t.timeline.map((c) => c.title)).sort()

describe('movie variety', () => {
	it('never plays two films of the same TMDB collection in one game while others are left', async () => {
		// Half the demo films share one collection, so a few turns would otherwise surely bring two
		const tmdb: Tmdb = async (path, params = {}) => {
			const data = await demoTmdb(path, params)
			const detail = /^\/movie\/(\d+)$/.exec(path)
			return detail ? { ...data, belongs_to_collection: Number(detail[1]) % 2 ? null : { id: 42, name: 'Saga' } } : data
		}
		const { game, s } = await newGame({ rounds: 4, steal: false, rebound: false, lineRebound: false }, 2, { tmdb })
		const turnFilms: number[] = []
		for (let turn = 0; turn < 8; turn++) {
			turnFilms.push(secret(game).id)
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'skip' })
			await game.command(s.owner, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		expect(s.phase).toBe('end')
		expect(new Set(turnFilms).size).toBe(8)
		expect(turnFilms.filter((id) => id % 2 === 0)).toHaveLength(1)
	})

	it('a new game skips the movies played in earlier games', async () => {
		const played = new Set<number>()
		await newGame({}, 2, { tmdb: pagedTmdb(3), played })
		const earlier = new Set(played)
		expect(earlier.size).toBe(3) // two starting cards and the first turn
		const { game } = await newGame({}, 2, { tmdb: pagedTmdb(3), played })
		expect(earlier.has(secret(game).id)).toBe(false)
		expect(played.size).toBe(6) // the same seed would draw the same three movies without the memory
	})

	it('prefers unplayed movies and replays played ones only when none are left', async () => {
		const played = new Set(Array.from({ length: 38 }, (_, i) => i + 1)) // demo movies 1–38
		const { game, s } = await newGame({}, 2, { played })
		expect(startingTitles(s)).toEqual(['Película 39', 'Película 40'])
		expect(secret(game).id).toBeLessThanOrEqual(38)
		expect([s.phase, s.error]).toEqual(['guess', undefined])
	})

	it('keeps fetching pages while they only bring played movies', async () => {
		const played = new Set(Array.from({ length: 9 * 20 }, (_, i) => (Math.floor(i / 20) + 1) * 100 + (i % 20))) // pages 1–9
		const { game, s } = await newGame({}, 2, { tmdb: pagedTmdb(10), played })
		expect(startingTitles(s).every((title) => title.startsWith('P10-'))).toBe(true)
		expect(secret(game).id).toBeGreaterThanOrEqual(1000)
	})

	it('replays a played movie after a few pages instead of fetching every page in one draw', async () => {
		const requested: number[] = []
		const played = new Set(Array.from({ length: 40 * 20 }, (_, i) => (Math.floor(i / 20) + 1) * 100 + (i % 20))) // all 40 pages
		const { s } = await newGame({}, 2, { tmdb: pagedTmdb(40, requested), played })
		expect(s.phase).toBe('guess')
		expect(requested.length).toBeLessThan(41) // fetching every page would be 1 + 40 requests
	})

	it('says there are no movies when the categories bring none', async () => {
		const empty: Tmdb = async (path, params) => (path === '/discover/movie' ? { total_pages: 0, total_results: 0, results: [] } : demoTmdb(path, params))
		const { s } = await newGame({}, 2, { tmdb: empty })
		expect([s.phase, s.error]).toEqual(['lobby', 'No hay películas suficientes en las categorías elegidas.'])
	})

	it('says the movies have run out when a game uses them all', async () => {
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, rounds: 12 }, 2, { tmdb: pagedTmdb(1) })
		while (!s.error) {
			// 20 movies: two starting cards and 18 turns, then nothing left
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'slot', i: 0 })
			await game.command(0, { a: 'next' })
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
		}
		expect([s.phase, s.turn, s.error]).toEqual(['loading', 18, 'Se han acabado las películas de estas categorías.'])
	})

	it.each([15, 50, 150])('with depth %i it draws only from that many pages', async (depth) => {
		const requested: number[] = []
		const { game } = await newGame({ depth }, 2, { tmdb: pagedTmdb(500, requested) })
		const pagesLeft: number[] = (game as any).decks[0].pagesLeft
		expect(Math.max(...requested, ...pagesLeft)).toBeLessThanOrEqual(depth)
		expect(requested.length - 1 + pagesLeft.length).toBe(depth) // the first request only counts the pages
	})

	// Options saved before «Sin cortos» existed have no `noShorts`: they must still leave shorts out
	it.each([
		['on by default, even for options saved without it', {}, 30],
		['off', { noShorts: false }, undefined],
	] as [string, Partial<Options>, number | undefined][])('with «Sin cortos» %s, every discover request asks for that minimum runtime', async (_, options, runtime) => {
		const discovered: Record<string, unknown>[] = []
		const recording: Tmdb = async (path, params = {}) => {
			if (path === '/discover/movie') discovered.push(params)
			return pagedTmdb(3)(path, params)
		}
		const { s } = await newGame(options, 2, { tmdb: recording })
		expect(s.phase).toBe('guess')
		expect(discovered.length).toBeGreaterThan(1)
		for (const params of discovered) expect(params['with_runtime.gte']).toBe(runtime)
		if (runtime === undefined) expect(discovered.every((params) => !('with_runtime.gte' in params))).toBe(true)
	})

	it('forgetting the played movies empties the memory and repaints the lobby', async () => {
		const played = new Set<number>()
		const { game, snapshots } = await newGame({}, 2, { played })
		expect(game.playedCount).toBe(3)
		const before = snapshots.length
		game.forgetPlayed()
		expect([played.size, game.playedCount]).toEqual([0, 0])
		expect(snapshots).toHaveLength(before + 1)
	})
})

describe('a rebound with several rival teams goes to whoever asks first', () => {
	/** Three teams, nobody's clock running, and time that only moves when the test advances it */
	const threeTeams = async (options: Partial<Options> = {}) => {
		const time = steppedTime()
		return { ...(await newGame(options, 3, time)), time }
	}

	it('with one rival the film rebound still passes on by itself', async () => {
		const { game, s, snapshots } = await newGame()
		await game.command(0, { a: 'giveup' })
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 1, 'rebound'])
		expect(snapshots.some((snapshot) => snapshot.phase === 'rebound')).toBe(false)
	})

	it('with two rivals the film rebound is offered, and nobody is answering yet', async () => {
		const { game, s } = await threeTeams()
		const { title } = secret(game)
		await game.command(0, { a: 'giveup' })
		expect(s.phase).toBe('rebound')
		expect(s.offer).toEqual({ kind: 'rebound', from: 0 })
		expect(s.guess).toBeUndefined()
		expect(s.timer).toEqual({ total: REBOUND_OFFER_MS, elapsed: 0, running: true, id: expect.any(Number) })
		expect(JSON.stringify(s)).not.toContain(title) // the film is still to be guessed
	})

	it('the first team to ask gets the one attempt, and the other is too late', async () => {
		const { game, s } = await threeTeams()
		await game.command(0, { a: 'giveup' })
		await game.command(2, { a: 'rebound' })
		expect([s.phase, s.actor, s.kind, s.guess?.triesLeft]).toEqual(['guess', 2, 'rebound', 1])
		expect(s.offer).toBeUndefined()
		await game.command(1, { a: 'rebound' })
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 2, 'rebound'])
		await game.command(2, rightGuess(game))
		expect(s.teams.map((team) => team.score)).toEqual([0, 0, POINTS.rebound])
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'turn'])
	})

	it('the team that missed cannot ask for its own rebound', async () => {
		const { game, s } = await threeTeams()
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'rebound' })
		expect(s.phase).toBe('rebound')
		expect(s.offer?.from).toBe(0)
	})

	it('there is only one rebound: when the team that took it fails, nobody else gets a go', async () => {
		const { game, s, snapshots } = await threeTeams()
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'rebound' })
		const offers = () => snapshots.filter((snapshot) => snapshot.phase === 'rebound').length
		const before = offers()
		await game.command(1, wrongGuess(game))
		expect([s.phase, s.actor, s.kind]).toEqual(['answer', 0, 'turn'])
		expect(s.teams.map((team) => team.score)).toEqual([0, POINTS.wrong, 0])
		expect(offers()).toBe(before)
	})

	it('if nobody asks in time there is no rebound and the team in turn places the film', async () => {
		const { game, s, time } = await threeTeams()
		await game.command(0, { a: 'giveup' })
		await time.advance(REBOUND_OFFER_MS - 1)
		expect(s.phase).toBe('rebound')
		await time.advance(1)
		expect([s.phase, s.actor, s.kind]).toEqual(['answer', 0, 'turn'])
		expect(s.offer).toBeUndefined()
		expect(s.teams.map((team) => team.score)).toEqual([0, 0, 0])
		// Too late now
		await game.command(1, { a: 'rebound' })
		expect([s.phase, s.actor]).toEqual(['answer', 0])
	})

	it('a rebound taken just in time is not cancelled by the offer running out', async () => {
		const { game, s, time } = await threeTeams()
		await game.command(0, { a: 'giveup' })
		await time.advance(REBOUND_OFFER_MS - 1)
		await game.command(2, { a: 'rebound' })
		await time.advance(REBOUND_OFFER_MS)
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 2, 'rebound'])
	})

	it('only a rebound on offer can be asked for', async () => {
		const { game, s } = await threeTeams()
		await game.command(1, { a: 'rebound' })
		expect([s.phase, s.actor, s.kind]).toEqual(['guess', 0, 'turn'])
	})

	it('with one rival the line rebound still passes on by itself', async () => {
		const { game, s, snapshots } = await newGame()
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 1, 'lineRebound'])
		expect(snapshots.some((snapshot) => snapshot.phase === 'rebound')).toBe(false)
	})

	it('with two rivals the line rebound is offered with the title, never the year', async () => {
		const { game, s, time } = await threeTeams()
		const { title, year } = secret(game)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		await time.advance(PLACED_MS)
		expect(s.phase).toBe('rebound')
		expect(s.offer).toEqual({ kind: 'lineRebound', from: 0, title })
		expect(s.place).toBeUndefined()
		expect(JSON.stringify(s.offer)).not.toContain(String(year))
	})

	it('the first team to ask places the film on its own line, once', async () => {
		const { game, s, time } = await threeTeams()
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		await time.advance(PLACED_MS)
		await game.command(2, { a: 'rebound' })
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 2, 'lineRebound'])
		await game.command(1, { a: 'rebound' })
		expect(s.actor).toBe(2)
		// It misses too: the film is revealed, with no second line rebound
		await game.command(2, { a: 'slot', i: slotFor(game, 2, false) })
		await time.advance(PLACED_MS)
		expect(s.phase).toBe('reveal')
		expect(s.teams.map((team) => team.score)).toEqual([POINTS.clean + POINTS.misplaced, 0, 0])
	})

	it('a line rebound nobody asks for ends in the reveal', async () => {
		const { game, s, time } = await threeTeams()
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, false) })
		await time.advance(PLACED_MS) // the verdict on the gap, then the offer's own countdown
		await time.advance(REBOUND_OFFER_MS)
		expect(s.phase).toBe('reveal')
		expect(s.offer).toBeUndefined()
		expect(s.timer).toBeUndefined()
	})

	it('a thief who misplaces offers the line to everyone else, the team in turn included', async () => {
		const { game, s, time } = await threeTeams()
		await game.command(1, { a: 'steal' })
		await game.command(1, rightGuess(game))
		await game.command(1, { a: 'slot', i: slotFor(game, 1, false) })
		await time.advance(PLACED_MS)
		expect(s.offer?.from).toBe(1)
		await game.command(0, { a: 'rebound' })
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'lineRebound'])
	})

	it('a screen that reloads during an offer still closes it on time', async () => {
		const { game, time } = await threeTeams()
		await game.command(0, { a: 'giveup' })
		const again = steppedTime()
		const restored = new Game({ tmdb: demoTmdb, ...again, random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(await restored.restore(game.save())).toBe(true)
		expect(restored.snap.phase).toBe('rebound')
		await again.advance(REBOUND_OFFER_MS)
		expect([restored.snap.phase, restored.snap.actor]).toEqual(['answer', 0])
		void time
	})
})

describe('renaming a team from its controller', () => {
	const lobbyGame = () => {
		const snapshots: Snapshot[] = []
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(7), played: new Set(), onChange: (s) => snapshots.push(s) }, 'TEST1')
		return { game, snapshots, s: game.snap }
	}

	it('a controller renames its own team in the lobby, and only its own', () => {
		const { game, s, snapshots } = lobbyGame()
		const other = s.teams[0].name
		const published = snapshots.length
		void game.command(1, { a: 'rename', name: 'Los del Sofá' })
		expect(s.teams[1].name).toBe('Los del Sofá')
		expect(s.teams[0].name).toBe(other)
		expect(snapshots.length).toBe(published + 1)
	})

	it.each([
		['  Butaca Rota  ', 'Butaca Rota'],
		['x'.repeat(40), 'x'.repeat(28)],
	])('tidies the name «%s»', (typed, kept) => {
		const { game, s } = lobbyGame()
		void game.command(0, { a: 'rename', name: typed })
		expect(s.teams[0].name).toBe(kept)
	})

	it.each([[''], ['   '], [undefined], [42]])('ignores a name that is not text (%j)', (name) => {
		const { game, s } = lobbyGame()
		const before = s.teams[0].name
		void game.command(0, { a: 'rename', name: name as unknown as string })
		expect(s.teams[0].name).toBe(before)
	})

	it('ignores a team that does not exist', () => {
		const { game, s } = lobbyGame()
		const names = s.teams.map((team) => team.name)
		void game.command(5, { a: 'rename', name: 'Fantasmas' })
		expect(s.teams.map((team) => team.name)).toEqual(names)
	})

	it('does not rename once the game has started', async () => {
		const { game, s } = await newGame()
		const before = s.teams[0].name
		await game.command(0, { a: 'rename', name: 'Tramposos' })
		expect(s.teams[0].name).toBe(before)
		expect(s.phase).toBe('guess')
	})
})

describe('ending a game from the screen', () => {
	it('mid-turn goes back to the lobby with the same teams, and the running clock no longer counts', async () => {
		const clock = manualClock()
		const { game, s } = await newGame({ answerTime: 30, steal: false }, 2, { sleep: clock.sleep, now: clock.now })
		await clock.advance(POSTER_LEAD_MS + 5000)
		const teams = s.teams.map((team) => team.name)
		game.backToLobby()
		expect(s.phase).toBe('lobby')
		expect(s.teams.map((team) => team.name)).toEqual(teams)
		expect([s.frame, s.clue, s.guess, s.timer, s.offer, s.place, s.reveal]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined])
		await clock.advance(60000)
		expect(s.phase).toBe('lobby')
		expect(s.teams.map((team) => team.score)).toEqual([0, 0])
	})

	it('during a rebound offer drops the offer, and its countdown does nothing later', async () => {
		const time = steppedTime()
		const { game, s } = await newGame({}, 3, time)
		await game.command(0, { a: 'giveup' })
		expect(s.phase).toBe('rebound')
		game.backToLobby()
		expect([s.phase, s.offer]).toEqual(['lobby', undefined])
		await time.advance(REBOUND_OFFER_MS)
		expect([s.phase, s.place]).toEqual(['lobby', undefined])
	})

	it('while the next film is loading, the film arriving late does not start the turn', async () => {
		let release: () => void = () => {}
		let hold = false
		const slowTmdb: Tmdb = async (path, params) => {
			if (hold && path.startsWith('/movie/'))
				await new Promise<void>((resolve) => {
					release = resolve
				})
			return demoTmdb(path, params)
		}
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false }, 2, { tmdb: slowTmdb })
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'skip' })
		await game.command(0, { a: 'next' })
		expect(s.phase).toBe('pass')
		hold = true
		const loading = game.command(s.actor, { a: 'ready' })
		await Promise.resolve()
		expect(s.phase).toBe('loading')
		game.backToLobby()
		release()
		await loading
		expect([s.phase, s.frame, s.guess]).toEqual(['lobby', undefined, undefined])
	})
})

describe('old browsers', () => {
	// LG TVs run an old Chromium (webOS 5 to 23: Chrome 79 to 94), without `structuredClone` (Chrome 98)
	// or `Array.prototype.at` (Chrome 92). The screen runs the engine, so a whole turn must work without them.
	it('plays a whole turn without structuredClone or Array.prototype.at', async () => {
		const { structuredClone: realClone } = globalThis
		const realAt = Array.prototype.at
		delete (globalThis as any).structuredClone
		delete (Array.prototype as any).at
		try {
			const { game, snapshots, s } = await newGame({ weights: only('characters') })
			await game.command(0, rightGuess(game))
			expect(s.phase).toBe('place')
			expect(s.place?.msg).toContain('acierta la película')
			await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
			expect(s.phase).toBe('reveal')
			expect(s.teams[0].score).toBe(POINTS.clean + POINTS.placed)
			// What goes out is a copy: changing the game afterwards must not change a snapshot already sent
			const sent = snapshots[snapshots.length - 1]
			s.teams[0].score = 99
			expect(sent.teams[0].score).toBe(POINTS.clean + POINTS.placed)
			expect(game.save().snap.teams[0].score).toBe(99)
		} finally {
			globalThis.structuredClone = realClone
			Array.prototype.at = realAt
		}
	})

	it('reaches the results with their list of questions without structuredClone', async () => {
		const { structuredClone: realClone } = globalThis
		delete (globalThis as any).structuredClone
		try {
			const { game, s } = await newGame({ weights: only('characters'), steal: false, rebound: false, lineRebound: false, rounds: 1 })
			for (let turn = 0; turn < 2; turn++) {
				await game.command(s.actor, rightGuess(game))
				await game.command(s.actor, { a: 'slot', i: slotFor(game, s.actor, true) })
				await game.command(s.actor, { a: 'next' })
				if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
			}
			expect(s.phase).toBe('end')
			expect(s.played).toHaveLength(2)
		} finally {
			globalThis.structuredClone = realClone
		}
	})

	it("takes a phone's settings without Object.hasOwn (Chrome 93)", () => {
		const realHasOwn = Object.hasOwn
		delete (Object as any).hasOwn
		try {
			const accepted = phoneOptions({ rounds: 5, weights: only('characters'), constructor: 1 })
			expect(accepted.weights).toEqual(only('characters'))
			expect(Object.keys(accepted)).not.toContain('constructor')
		} finally {
			Object.hasOwn = realHasOwn
		}
	})
})

describe('a command whose team id is not a team', () => {
	// The id arrives from a phone over the network, so it can be anything
	it.each([['constructor'], ['length'], ['0'], [1.5], [-1], [99], [null], [undefined]])('ignores team %s without throwing or changing the game', async (team) => {
		const { game } = await newGame()
		const before = JSON.stringify(game.snap)
		await expect(game.command(team as unknown as number, { a: 'steal' })).resolves.toBeUndefined()
		await expect(game.command(team as unknown as number, { a: 'rename', name: 'Intrusos' } as Command)).resolves.toBeUndefined()
		expect(JSON.stringify(game.snap)).toBe(before)
	})
})

describe('«¡Acción!» and «Siguiente turno» press themselves unless a team asks to wait', () => {
	/** Two teams, no answer clock, time that only moves when the test says so; the turn ends on a give-up */
	const toReveal = async () => {
		const time = steppedTime()
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false }, 2, time)
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'skip' })
		return { game, s, time }
	}

	it('the reveal moves on to the clapperboard by itself, then the clapperboard starts the turn', async () => {
		const { s, time } = await toReveal()
		expect(s.phase).toBe('reveal')
		expect(s.autoPress).toEqual({ total: AUTO_PRESS_MS, paused: false })
		await time.advance(AUTO_PRESS_MS - 1)
		expect(s.phase).toBe('reveal')
		await time.advance(1)
		expect([s.phase, s.turn, s.actor]).toEqual(['pass', 1, 1])
		expect(s.autoPress).toEqual({ total: AUTO_PRESS_MS, paused: false })
		await time.advance(AUTO_PRESS_MS)
		expect([s.phase, s.turn, s.owner, s.actor]).toEqual(['guess', 1, 1, 1])
		expect(s.autoPress).toBeUndefined()
	})

	it.each([
		['the team in turn', 1],
		['another team', 0],
	])('on the clapperboard, %s can ask to wait, and then only «¡Acción!» starts the turn', async (_, waiter) => {
		const { game, s, time } = await toReveal()
		await time.advance(AUTO_PRESS_MS)
		await game.command(waiter, { a: 'wait' })
		expect(s.autoPress).toEqual({ total: AUTO_PRESS_MS, paused: true })
		await time.advance(AUTO_PRESS_MS * 10)
		expect([s.phase, s.actor]).toEqual(['pass', 1])
		await game.command(0, { a: 'ready' }) // not its turn
		expect(s.phase).toBe('pass')
		await game.command(1, { a: 'ready' })
		expect([s.phase, s.actor]).toEqual(['guess', 1])
	})

	it('a paused reveal waits for «Siguiente turno», and the clapperboard after it counts down again', async () => {
		const { game, s, time } = await toReveal()
		await game.command(1, { a: 'wait' })
		await time.advance(AUTO_PRESS_MS * 10)
		expect(s.phase).toBe('reveal')
		await game.command(0, { a: 'next' })
		expect(s.phase).toBe('pass')
		expect(s.autoPress).toEqual({ total: AUTO_PRESS_MS, paused: false })
	})

	it('pressing the button in time is not followed by a second press when the countdown runs out', async () => {
		const { game, s, time } = await toReveal()
		await time.advance(AUTO_PRESS_MS - 1)
		await game.command(0, { a: 'next' }) // to the clapperboard, whose own countdown starts now
		await time.advance(1) // the reveal's countdown would have run out here
		expect([s.phase, s.turn]).toEqual(['pass', 1])
		await time.advance(AUTO_PRESS_MS - 2) // the clapperboard's countdown is 1 ms from its end
		expect(s.phase).toBe('pass')
	})

	it('asking to wait does nothing outside the reveal and the clapperboard', async () => {
		const time = steppedTime()
		const { game, s } = await newGame({ steal: false }, 2, time)
		await game.command(1, { a: 'wait' })
		expect([s.phase, s.actor, s.autoPress]).toEqual(['guess', 0, undefined])
	})

	it('the last reveal moves on to the final score by itself', async () => {
		const time = steppedTime()
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, rounds: 1 }, 2, time)
		for (const team of [0, 1]) {
			await game.command(team, { a: 'giveup' })
			await game.command(team, { a: 'skip' })
			if (team === 0)
				for (const screen of ['reveal', 'pass']) {
					expect(s.phase).toBe(screen)
					await time.advance(AUTO_PRESS_MS)
				}
		}
		expect(s.reveal?.last).toBe(true)
		await time.advance(AUTO_PRESS_MS)
		expect([s.phase, s.autoPress]).toEqual(['end', undefined])
	})

	it('a screen that reloads on the clapperboard counts down again, but stays paused if a team asked to wait', async () => {
		for (const paused of [false, true]) {
			const { game, time } = await toReveal()
			await time.advance(AUTO_PRESS_MS)
			if (paused) await game.command(0, { a: 'wait' })
			const later = steppedTime()
			const again = new Game({ tmdb: demoTmdb, ...later, random: seeded(3), played: new Set(), onChange: () => {} }, 'TEST1')
			await again.restore(JSON.parse(JSON.stringify(game.save())))
			expect(again.snap.autoPress).toEqual({ total: AUTO_PRESS_MS, paused })
			await later.advance(AUTO_PRESS_MS)
			expect(again.snap.phase).toBe(paused ? 'pass' : 'guess')
		}
	})
})

describe('the lightning round («ronda relámpago»)', () => {
	/** Two teams, no answer clock, time that only moves when the test says so */
	async function lightningGame(options: Partial<Options> = {}, deps: Partial<Deps> = {}) {
		const time = steppedTime()
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, lightning: 1, rounds: 3, ...options }, 2, { ...time, ...deps })
		/** Plays the turn in course to its end: «No lo sé», no placing, then «Siguiente turno» */
		const finishTurn = async () => {
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'skip' })
			await game.command(s.owner, { a: 'next' })
		}
		const answerOf = () => (game as any).blitz.questions[s.lightning!.index].answer as number
		return { game, s, time, finishTurn, answerOf }
	}

	it('comes after every N rounds, with five A–D questions both teams answer at once, then the game goes on', async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		expect(s.phase).toBe('pass') // one round is two turns with two teams
		await game.command(1, { a: 'ready' })
		await finishTurn()
		expect(s.phase).toBe('lightning')
		expect(s.lightning).toMatchObject({ index: 0, total: 5, answered: [] })
		expect(s.lightning!.question.options).toHaveLength(4)
		expect(s.timer).toEqual({ total: LIGHTNING_ASK_MS, elapsed: 0, running: true, id: expect.any(Number) })
		for (let i = 0; i < 5; i++) {
			const right = answerOf()
			await game.command(0, { a: 'pick', i: right })
			expect(s.lightning).toMatchObject({ index: i, answered: [0] })
			expect(s.lightning!.reveal).toBeUndefined() // still waiting for team 1
			await game.command(1, { a: 'pick', i: (right + 1) % 4 })
			expect(s.lightning!.reveal).toEqual({ answer: right, right: [0], picks: [right, (right + 1) % 4] }) // everyone answered: shown at once
			await time.advance(LIGHTNING_SHOW_MS)
		}
		expect(s.lightning!.done).toEqual({ right: [5, 0], bonus: 0, fastest: 0 })
		expect(s.teams.map((t) => t.score)).toEqual([5 * POINTS.lightning + POINTS.lightningBonus + POINTS.lightningFastest, 0])
		await time.advance(LIGHTNING_END_MS)
		expect([s.phase, s.turn, s.owner]).toEqual(['pass', 2, 0])
		expect(s.lightning).toBeUndefined()
	})

	it('keeps from each film seen its other frames, cast photos, box office, rating and director', async () => {
		const { game, s, finishTurn } = await lightningGame({ lightning: 0 })
		const main = s.frame!
		const seen = secret(game)
		await finishTurn()
		const film = ((game as any).films as LightningFilm[]).at(-1)! // the first is the card the timelines start with
		expect(film.id).toBe(seen.id)
		expect(film.frames!.length).toBeGreaterThan(0)
		expect(film.frames).not.toContain(main)
		expect(film.cast[0].profile).toBe(`demo:${seen.id}:actor`)
		expect(film.revenue).toBeGreaterThan(0)
		expect(film.rating).toBeGreaterThan(0)
		expect(film.votes).toBeGreaterThan(0)
		expect(film.director).toEqual({ id: expect.any(Number), name: expect.any(String) })
	})

	it('asks TMDB for the directors’ other films during the turn before the round, once per director', async () => {
		const calls: string[] = []
		const tmdb: Deps['tmdb'] = async (path, params) => {
			calls.push(`${path} ${JSON.stringify(params)}`)
			if (/^\/person\/\d+\/movie_credits$/.test(path))
				return {
					crew: [
						{ job: 'Director', title: 'Otra', release_date: '2001-01-01', vote_count: 9 },
						{ job: 'Writer', title: 'Guion' },
					],
				}
			return demoTmdb(path, params)
		}
		const { game, s, finishTurn } = await lightningGame({}, { tmdb })
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		expect(s.phase).toBe('lightning')
		const person = calls.filter((call) => call.startsWith('/person/'))
		expect(person.length).toBeGreaterThan(0)
		expect(new Set(person).size).toBe(person.length)
		expect(person[0]).toMatch(/^\/person\/\d+\/movie_credits \{"language":"es-ES"\}$/)
		const fetched = [...((game as any).directorFilms as Map<number, string[]>).values()]
		expect(fetched.every((titles) => titles.join() === 'Otra')).toBe(true)
	})

	describe('films beyond the ones played', () => {
		/** A catalogue of 200 films over 10 pages, so the decks have pages left when the round comes; details as in the demo */
		/** `failExtras`: every discover call fails once the turn's details are asked for, so only the round's page fails */
		const wideTmdb = (calls: string[] = [], failExtras = false): Deps['tmdb'] => {
			let turnLoaded = false
			return async (path, params = {}) => {
				calls.push(`${path} ${JSON.stringify(params)}`)
				if (path.startsWith('/movie/')) turnLoaded = true
				if (path === '/discover/movie') {
					if (failExtras && turnLoaded) throw new Error('TMDB caído')
					const page = Number(params.page ?? 1)
					const results = Array.from({ length: 20 }, (_, i) => (page - 1) * 20 + i + 1).map((id) => ({
						id,
						title: `Película ${id}`,
						original_title: `Movie ${id}`,
						release_date: `${1950 + (id % 70)}-06-01`,
						poster_path: `demo:${id}:poster`,
						backdrop_path: `demo:${id}:0`,
					}))
					return { total_pages: 10, total_results: 200, results }
				}
				return demoTmdb(path, params)
			}
		}
		/** Solo, a round after the first turn: only two films seen, the first card and the turn's */
		async function soloRound(tmdb: Deps['tmdb'], options: Partial<Options> = {}) {
			const game = pressingContinue(new Game({ tmdb, ...steppedTime(), random: seeded(11), played: new Set(), onChange: () => {} }, 'TEST1'))
			game.playSolo()
			game.setOptions({ rounds: 3, aloud: true, weights: only('frame'), answerTime: 0, lightning: 1, ...options })
			await game.start()
			const s = game.snap
			const finishTurn = async () => {
				await game.command(s.actor, { a: 'giveup' })
				await game.command(s.actor, { a: 'skip' })
				await game.command(s.owner, { a: 'next' })
			}
			return { game, s, finishTurn }
		}

		it('a round after one solo turn asks about at least four different films', async () => {
			const { game, s, finishTurn } = await soloRound(wideTmdb())
			expect((game as any).films).toHaveLength(2)
			await finishTurn()
			expect(s.phase).toBe('lightning')
			const questions = (game as any).blitz.questions as { film?: string; question: { options: string[] } }[]
			expect(questions).toHaveLength(5)
			// A question is about its film, or, comparing films («which came first»), about those in its options
			const titles = new Set([...(game as any).films, ...(game as any).extraFilms].map((f: LightningFilm) => f.title))
			const about = new Set(questions.flatMap((q) => (q.film ? [q.film] : q.question.options.filter((o) => titles.has(o)))))
			expect(about.size).toBeGreaterThanOrEqual(4)
		})

		it('takes the extra films from pages of the chosen categories, never a film still in the deck, and keeps them out of later turns', async () => {
			const calls: string[] = []
			const { game, s, finishTurn } = await soloRound(wideTmdb(calls), { cats: [8] })
			const deckBefore = new Set([...((game as any).pool as { id: number }[])].map((m) => m.id))
			const turnFilm = secret(game).id
			await finishTurn()
			expect(s.phase).toBe('lightning')
			const extras = (game as any).extraFilms as LightningFilm[]
			expect(extras.length).toBeGreaterThanOrEqual(3)
			expect(extras.length).toBeLessThanOrEqual(12)
			for (const extra of extras) {
				expect(deckBefore.has(extra.id!)).toBe(false)
				expect(extra.id).not.toBe(turnFilm)
				expect((game as any).seen.has(extra.id)).toBe(true) // so no refill brings it as a turn
				expect(extra.cast.length).toBeGreaterThan(0) // from its details call
			}
			const discovers = calls.filter((call) => call.startsWith('/discover/movie '))
			expect(discovers.at(-1)).toContain('"with_genres":28') // the chosen category's deck
			// The round over, no later turn plays an extra film
			const extraIds = new Set(extras.map((f) => f.id))
			const pool = [...((game as any).pool as { id: number }[]), ...((game as any).replays as { id: number }[])]
			expect(pool.some((m) => extraIds.has(m.id))).toBe(false)
		})

		it('draws the extra films from several unread pages of the chosen categories, not one', async () => {
			const { game, s, finishTurn } = await soloRound(wideTmdb())
			await finishTurn()
			expect(s.phase).toBe('lightning')
			const extras = (game as any).extraFilms as LightningFilm[]
			expect(extras.length).toBeGreaterThan(6)
			// Their ids say which page they come from (20 a page): more than one
			expect(new Set(extras.map((f) => Math.ceil(f.id! / 20))).size).toBeGreaterThanOrEqual(2)
		})

		it('a later round asks about films no earlier round was about', async () => {
			const time = steppedTime()
			const game = pressingContinue(new Game({ tmdb: wideTmdb(), ...time, random: seeded(11), played: new Set(), onChange: () => {} }, 'TEST1'))
			game.playSolo()
			game.setOptions({ rounds: 4, aloud: true, weights: only('frame'), answerTime: 0, lightning: 1 })
			await game.start()
			const s = game.snap
			const titles = () => new Set([...(game as any).films, ...(game as any).extraFilms].map((f: LightningFilm) => f.title))
			const about = () => {
				const known = titles()
				return ((game as any).blitz.questions as { film?: string; answer: number; question: { kind: string; options: string[] } }[]).flatMap((q) =>
					q.film ? [q.film] : q.question.options.filter((o) => known.has(o)),
				)
			}
			const playRound = async () => {
				for (let i = 0; i < 5; i++) {
					await game.command(0, { a: 'pick', i: 0 })
					await time.advance(LIGHTNING_SHOW_MS)
				}
				await time.advance(LIGHTNING_END_MS)
			}
			const finishTurn = async () => {
				await game.command(s.actor, { a: 'giveup' })
				await game.command(s.actor, { a: 'skip' })
				await game.command(s.owner, { a: 'next' })
			}
			await finishTurn()
			expect(s.phase).toBe('lightning')
			const first = new Set(about())
			await playRound()
			if (s.phase !== 'lightning') await finishTurn()
			expect(s.phase).toBe('lightning')
			for (const title of about()) expect(first.has(title)).toBe(false)
		})

		it('falls back to the films seen when the extra films fail to load', async () => {
			const { game, s, finishTurn } = await soloRound(wideTmdb([], true))
			const seen = new Set(((game as any).films as LightningFilm[]).map((f) => f.title))
			await finishTurn()
			expect((game as any).extraFilms).toEqual([])
			expect(s.phase).toBe('lightning')
			const films = ((game as any).blitz.questions as { film?: string }[]).map((q) => q.film).filter(Boolean)
			expect(films.every((title) => seen.has(title!))).toBe(true)
		})
	})

	it('never shows the answer before the reveal', async () => {
		const { s, finishTurn, game } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		expect(JSON.stringify(s.lightning)).not.toContain('"answer"')
	})

	it('a team answers once: a second pick, a pick out of range or outside the round changes nothing', async () => {
		const { game, s, finishTurn, answerOf } = await lightningGame()
		await game.command(0, { a: 'pick', i: 0 }) // not in a lightning round
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		const right = answerOf()
		await game.command(0, { a: 'pick', i: 7 })
		expect(s.lightning!.answered).toEqual([])
		await game.command(0, { a: 'pick', i: (right + 1) % 4 })
		await game.command(0, { a: 'pick', i: right })
		await game.command(1, { a: 'pick', i: right })
		expect(s.lightning!.reveal).toEqual({ answer: right, right: [1], picks: [(right + 1) % 4, right] })
	})

	it("keeps every team's pick out of the snapshot until the reveal, then shows who chose what", async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		const wrong = (answerOf() + 2) % 4
		await game.command(0, { a: 'pick', i: wrong })
		expect(s.lightning!.answered).toEqual([0])
		expect(JSON.stringify(s.lightning)).not.toContain('"picks"')
		expect(JSON.stringify(s)).not.toContain(`"i":${wrong}`)
		await time.advance(LIGHTNING_ASK_MS)
		// Team 1 never answered: null, not a made-up option
		expect(s.lightning!.reveal).toEqual({ answer: answerOf(), right: [], picks: [wrong, null] })
	})

	it("when time runs out the answer is shown, and a team that didn't answer scores nothing", async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		await game.command(1, { a: 'pick', i: answerOf() })
		await time.advance(LIGHTNING_ASK_MS - 1)
		expect(s.lightning!.reveal).toBeUndefined()
		await time.advance(1)
		expect(s.lightning!.reveal).toMatchObject({ right: [1] })
		expect(s.timer).toBeUndefined()
	})

	it('a tie on right answers gives nobody that bonus, and the fastest round gets its own', async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		for (let i = 0; i < 5; i++) {
			// Both always right; team 1 always answers first
			await time.advance(100)
			await game.command(1, { a: 'pick', i: answerOf() })
			await time.advance(900)
			await game.command(0, { a: 'pick', i: answerOf() })
			await time.advance(LIGHTNING_SHOW_MS)
		}
		expect(s.lightning!.done).toEqual({ right: [5, 5], bonus: null, fastest: 1 })
		expect(s.teams.map((t) => t.score)).toEqual([5, 5 + POINTS.lightningFastest])
	})

	it('an unanswered question counts as the whole time for speed', async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		for (let i = 0; i < 5; i++) {
			await time.advance(1000)
			await game.command(0, { a: 'pick', i: answerOf() }) // team 1 never answers
			await time.advance(LIGHTNING_ASK_MS)
			await time.advance(LIGHTNING_SHOW_MS)
		}
		expect(s.lightning!.done).toMatchObject({ bonus: 0, fastest: 0 })
	})

	it('nobody right means no bonus', async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		for (let i = 0; i < 5; i++) {
			await game.command(0, { a: 'pick', i: (answerOf() + 1) % 4 })
			await game.command(1, { a: 'pick', i: (answerOf() + 2) % 4 })
			await time.advance(LIGHTNING_SHOW_MS)
		}
		expect(s.lightning!.done).toEqual({ right: [0, 0], bonus: null, fastest: null })
		expect(s.teams.map((t) => t.score)).toEqual([0, 0])
	})

	it.each([
		['switched off', { lightning: 0 }],
		['the last round, where the game ends instead', { rounds: 1 }],
	])('does not come when %s', async (_, options) => {
		const { game, s, finishTurn } = await lightningGame(options)
		await finishTurn()
		if (s.phase === 'pass') {
			await game.command(1, { a: 'ready' })
			await finishTurn()
		}
		expect(s.phase).not.toBe('lightning')
	})

	it('after each answer and on the summary, any team can press «Siguiente» instead of waiting', async () => {
		const { game, s, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		await game.command(0, { a: 'next' }) // not yet: nobody has answered
		expect(s.lightning).toMatchObject({ index: 0, answered: [] })
		expect(s.autoPress).toBeUndefined()
		for (let i = 0; i < 5; i++) {
			await game.command(0, { a: 'pick', i: answerOf() })
			await game.command(1, { a: 'pick', i: answerOf() })
			// The countdown the phones draw on «Siguiente», then the press skips it
			expect(s.autoPress).toEqual({ total: LIGHTNING_SHOW_MS, paused: false })
			await game.command(1, { a: 'next' })
		}
		expect(s.lightning!.done).toEqual({ right: [5, 5], bonus: null, fastest: null })
		expect(s.autoPress).toEqual({ total: LIGHTNING_END_MS, paused: false })
		await game.command(0, { a: 'next' })
		expect([s.phase, s.turn, s.owner, s.lightning, s.autoPress]).toEqual(['pass', 2, 0, undefined, { total: AUTO_PRESS_MS, paused: false }]) // the clapperboard's own countdown
		expect(s.teams.map((t) => t.score)).toEqual([5, 5]) // the summary's points were given once
	})

	it('a «Siguiente» pressed early leaves no stale wait behind to skip a later question', async () => {
		const { game, s, time, finishTurn, answerOf } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		await game.command(0, { a: 'pick', i: answerOf() })
		await game.command(1, { a: 'pick', i: answerOf() })
		await game.command(0, { a: 'next' })
		expect(s.lightning).toMatchObject({ index: 1, answered: [] })
		await time.advance(LIGHTNING_SHOW_MS) // when the first reveal's wait would have run out
		expect(s.lightning).toMatchObject({ index: 1, answered: [] })
		expect(s.lightning!.reveal).toBeUndefined()
	})

	it('a screen that reloads during the round skips the rest of it and carries on', async () => {
		const { game, finishTurn } = await lightningGame()
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		const later = steppedTime()
		const again = new Game({ tmdb: demoTmdb, ...later, random: seeded(3), played: new Set(), onChange: () => {} }, 'TEST1')
		await again.restore(JSON.parse(JSON.stringify(game.save())))
		expect([again.snap.phase, again.snap.turn]).toEqual(['pass', 2])
		expect(again.snap.lightning).toBeUndefined()
	})
})

/** The bank's own items, without what the game built from TMDB (`tmdb-…`) */
const bankOnly = <T extends { id: string }>(list: T[] | undefined) => list?.filter((q) => !q.id.startsWith('tmdb-'))
const bankOnlySent = (sent: unknown[]) => (sent as { id: string }[][]).map((batch) => bankOnly(batch)!)

describe('bank questions in the lightning round, and the count of their showings', () => {
	/** A bank that has, for every film it is asked about, the questions `make` gives */
	function fakeBank(
		make: (film: number) => BankQuestion[] = (film) => [
			{ id: `c${film}`, film, text: `¿Pregunta sobre ${film}?`, weight: 1, answer: { kind: 'choice', right: 'Sí', wrong: ['No', 'Quizá', 'Nunca'] } },
		],
	) {
		const asked: number[][] = []
		const sent: unknown[] = []
		const recent = new Set<string>()
		return { asked, sent, recent, deps: { questions: async (ids: number[]) => (asked.push(ids), ids.flatMap(make)), votes: (counts: unknown) => void sent.push(counts), recent } }
	}

	async function bankGame(bank: NonNullable<Deps['bank']>, options: Partial<Options> = {}) {
		const time = steppedTime()
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, lightning: 1, rounds: 3, ...options }, 2, { ...time, bank })
		const finishTurn = async () => {
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'skip' })
			await game.command(s.owner, { a: 'next' })
		}
		const toRound = async () => {
			await finishTurn()
			await game.command(1, { a: 'ready' })
			await finishTurn()
		}
		const answerOf = () => (game as any).blitz.questions[s.lightning!.index].answer as number
		const films = () => (game as any).films as { id?: number; title: string }[]
		/** Both teams answer, so the question is revealed at once */
		const answerBoth = async () => {
			await game.command(0, { a: 'pick', i: answerOf() })
			await game.command(1, { a: 'pick', i: 0 })
		}
		const revealMs = () => LIGHTNING_SHOW_MS
		return { game, s, time, finishTurn, toRound, answerOf, films, answerBoth, revealMs }
	}

	it("asks the bank for the films' years too, and a generated year question shows one of its year's events", async () => {
		const bank = fakeBank(() => [])
		const askedYears: number[][] = []
		const yearHints = async (years: number[]) => {
			askedYears.push(years)
			// Five events a year, more than a round's questions, so every year question has one left
			return Object.fromEntries(years.map((year) => [year, ['a', 'b', 'c', 'd', 'e'].map((event) => ({ text: `pasó ${event} notable`, fame: 2 as const }))]))
		}
		const { s, toRound, films, game } = await bankGame({ ...bank.deps, yearHints })
		await toRound()
		expect(askedYears).toEqual([[...new Set((films() as unknown as { year: number }[]).map((film) => film.year))]])
		const questions = (game as any).blitz.questions as { question: { kind: string; hint?: string } }[]
		expect(questions.some(({ question }) => question.kind === 'year')).toBe(true)
		for (const { question } of questions) {
			if (question.kind === 'year') expect(question.hint).toMatch(/^pasó [a-e] notable$/)
			else expect(question.hint).toBeUndefined()
		}
		expect(s.lightning).toBeDefined()
	})

	it('never shows the same year event twice in a game, and a new game starts with all of them again', async () => {
		const bank = fakeBank(() => [])
		// One event for every year, as bare strings (a server from before the fame): it can only show once
		const yearHints = async (years: number[]) => Object.fromEntries(years.map((year) => [year, ['pasó algo notable']]))
		const { s, toRound, game } = await bankGame({ ...bank.deps, yearHints })
		await toRound()
		const questions = (game as any).blitz.questions as { question: { kind: string; hint?: string } }[]
		const years = questions.filter(({ question }) => question.kind === 'year')
		expect(years.length).toBeGreaterThan(0)
		expect(questions.filter(({ question }) => question.hint === 'pasó algo notable')).toHaveLength(1)
		expect([...(game as any).usedYearHints]).toEqual(['pasó algo notable'])
		s.phase = 'end'
		await game.start()
		expect((game as any).usedYearHints.size).toBe(0)
	})

	it('a bank without year hints leaves the round as it was', async () => {
		const bank = fakeBank()
		const { s, toRound } = await bankGame(bank.deps)
		await toRound()
		expect(s.lightning!.question).not.toHaveProperty('hint')
	})

	it("a film with many heavy bank questions takes one of the round's bank places, not both", async () => {
		let favourite: number | null = null
		const bank = fakeBank((film) => {
			favourite ??= film // the first film asked about has three questions that weigh far more
			const choice = { kind: 'choice' as const, right: 'Sí', wrong: ['No', 'Quizá', 'Nunca'] }
			if (film !== favourite) return [{ id: `c${film}`, film, text: `¿Pregunta sobre ${film}?`, weight: 1, answer: choice }]
			return [1, 2, 3].map((n) => ({ id: `h${film}-${n}`, film, text: `¿Pregunta ${n} sobre ${film}?`, weight: 100, answer: choice }))
		})
		const { game, s, toRound } = await bankGame(bank.deps)
		await toRound()
		expect(s.phase).toBe('lightning')
		const banked = ((game as any).blitz.questions as { question: { bank?: string } }[]).flatMap((q) => (q.question.bank ? [q.question.bank] : []))
		expect(banked).toHaveLength(2)
		expect(banked.filter((id) => id.startsWith('h'))).toHaveLength(1)
	})

	it('asks the bank once, during the turn before the round, for the films seen so far', async () => {
		const bank = fakeBank()
		const { s, toRound, films } = await bankGame(bank.deps)
		await toRound()
		expect(s.phase).toBe('lightning')
		expect(bank.asked).toEqual([films().map((film) => film.id)])
		expect(bank.asked[0]).toHaveLength(4) // two first cards and two turns
	})

	it("plays two bank questions among the five, with the film's title above, and never their answer before the reveal", async () => {
		const bank = fakeBank()
		const { s, time, toRound, films, answerBoth, revealMs } = await bankGame(bank.deps)
		await toRound()
		const seen: { bank?: string; text: string }[] = []
		for (let i = 0; i < 5; i++) {
			const q = s.lightning!.question
			seen.push(q)
			if (q.bank) {
				const film = films().find((f) => q.text === `¿Pregunta sobre ${f.id}?`)!
				expect(q.film?.title).toBe(film.title)
				expect(JSON.stringify(s.lightning)).not.toMatch(/"answer"|"right"|"weight"/)
			}
			await answerBoth()
			await time.advance(revealMs())
		}
		expect(s.lightning!.done).toBeDefined()
		expect(seen.filter((q) => q.bank)).toHaveLength(2)
		expect(new Set(seen.map((q) => q.text)).size).toBe(5)
	})

	it('a famous quote from the bank shows the line, not the film, and its options are the films in the game; the summary names it', async () => {
		const line = { line: 'Francamente, querida, me importa un bledo.', original: "Frankly, my dear, I don't give a damn." }
		const bank = fakeBank((film) => [{ id: `f${film}`, film, text: '¿De qué película es esta frase?', weight: 1, quote: line, answer: { kind: 'film', wrong: [] } }])
		const { game, s, time, toRound, answerOf, films } = await bankGame(bank.deps)
		await toRound()
		while (!s.lightning!.question.bank) {
			await game.command(0, { a: 'pick', i: 0 })
			await game.command(1, { a: 'pick', i: 0 })
			await time.advance(LIGHTNING_SHOW_MS)
		}
		const q = s.lightning!.question
		const film = films().find((f) => `f${f.id}` === q.bank)!
		expect(q).toMatchObject({ text: '¿De qué película es esta frase?', quote: line })
		expect(q.film).toBeUndefined()
		expect([...q.options].sort()).toEqual(
			films()
				.map((f) => f.title)
				.sort(),
		)
		expect(q.options[answerOf()]).toBe(film.title)
		expect(JSON.stringify(s.lightning)).not.toMatch(/"answer"|"right"|"weight"/)
		await game.command(0, { a: 'pick', i: answerOf() })
		await game.command(1, { a: 'pick', i: (answerOf() + 1) % 4 })
		expect(s.lightning!.reveal).toEqual({ answer: answerOf(), right: [0], picks: [answerOf(), (answerOf() + 1) % 4] })
	})

	it('a true-or-false from the bank has two options, and a pick beyond them is ignored', async () => {
		const bank = fakeBank((film) => [{ id: `t${film}`, film, text: `¿Verdad ${film}?`, weight: 1, answer: { kind: 'true-false', value: false } }])
		const { game, s, time, toRound, answerOf } = await bankGame(bank.deps)
		await toRound()
		while (!s.lightning!.question.bank) {
			await game.command(0, { a: 'pick', i: 0 })
			await game.command(1, { a: 'pick', i: 0 })
			await time.advance(LIGHTNING_SHOW_MS)
		}
		expect(s.lightning!.question.options).toEqual(['Verdadero', 'Falso'])
		expect(answerOf()).toBe(1)
		await game.command(0, { a: 'pick', i: 2 })
		expect(s.lightning!.answered).toEqual([])
		await game.command(0, { a: 'pick', i: 1 })
		await game.command(1, { a: 'pick', i: 0 })
		expect(s.lightning!.reveal).toEqual({ answer: 1, right: [0], picks: [1, 0] })
	})

	it('when the bank fails the generated questions fill the round', async () => {
		const { s, toRound } = await bankGame({ questions: () => Promise.reject(new Error('sin red')), votes: () => {}, recent: new Set() })
		await toRound()
		expect(s.lightning).toMatchObject({ index: 0, total: 5 })
		expect(s.lightning!.question.bank).toBeUndefined()
	})

	it('never plays a bank question twice in a game, nor one this screen showed lately, and remembers the ones it shows', async () => {
		const bank = fakeBank()
		const { s, time, toRound, finishTurn, answerBoth, revealMs, game, films } = await bankGame(bank.deps, { rounds: 4 })
		bank.recent.add(`c${films()[0].id}`)
		const shown: string[] = []
		const playRound = async () => {
			for (let i = 0; i < 5; i++) {
				if (s.lightning!.question.bank) shown.push(s.lightning!.question.bank)
				await answerBoth()
				await time.advance(revealMs())
			}
			await time.advance(LIGHTNING_END_MS)
		}
		await toRound()
		await playRound()
		await game.command(0, { a: 'ready' })
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		expect(s.phase).toBe('lightning')
		await playRound()
		expect(bank.asked).toHaveLength(2)
		expect(new Set(shown).size).toBe(shown.length)
		expect(shown).not.toContain(`c${films()[0].id}`)
		expect(shown).toHaveLength(4)
		for (const id of shown) expect(bank.recent.has(id)).toBe(true)
	})

	it.each([1, 2, 3, 4, 5, 6])('two stored copies of one bank question (other ids, the same text but for case and spaces) are never both in a round (seed %i)', async (seed) => {
		// Only one film has questions in the bank, and they are the two copies
		let only: number | undefined
		const bank = fakeBank((film) =>
			(only ??= film) !== film
				? []
				: [
						{ id: `a${film}`, film, text: `¿Quién compuso la música de ${film}?`, weight: 1, answer: { kind: 'choice', right: 'Sí', wrong: ['No', 'Quizá', 'Nunca'] } },
						{ id: `b${film}`, film, text: ` ¿quién compuso la  música de ${film}?`, weight: 1, answer: { kind: 'choice', right: 'Sí', wrong: ['No', 'Quizá', 'Nunca'] } },
					],
		)
		const time = steppedTime()
		const { game, s } = await newGame({ steal: false, rebound: false, lineRebound: false, lightning: 1, rounds: 3 }, 2, { ...time, random: seeded(seed), bank: bank.deps })
		const finishTurn = async () => {
			await game.command(s.actor, { a: 'giveup' })
			await game.command(s.actor, { a: 'skip' })
			await game.command(s.owner, { a: 'next' })
		}
		await finishTurn()
		await game.command(1, { a: 'ready' })
		await finishTurn()
		expect(s.phase).toBe('lightning')
		const banked = ((game as any).blitz.questions as { question: { bank?: string; text: string } }[]).filter((q) => q.question.bank)
		expect(banked).toHaveLength(1)
		expect((game as any).blitz.questions).toHaveLength(5) // a generated question takes the copy's place
	})

	describe('what the game showed is counted once it is over', () => {
		/** Plays the whole game (two rounds of five, two bank questions each), noting the bank questions asked */
		async function playToEnd(bank = fakeBank(), options: Partial<Options> = {}) {
			const g = await bankGame(bank.deps, options)
			const { game, s, time, finishTurn, answerBoth, revealMs } = g
			const played: { id: string; text: string; answer: string }[] = []
			for (let step = 0; s.phase !== 'end' && step < 200; step++) {
				if (s.phase === 'lightning' && s.lightning!.done) await time.advance(LIGHTNING_END_MS)
				else if (s.phase === 'lightning') {
					const q = s.lightning!.question
					if (q.bank) played.push({ id: q.bank, text: q.text, answer: q.options[g.answerOf()] })
					await answerBoth()
					await time.advance(revealMs())
				} else if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
				else await finishTurn()
			}
			expect(s.phase).toBe('end')
			return { ...g, bank, played }
		}

		it('a quote names its film as the answer in the results', async () => {
			const line = { line: 'Francamente, querida, me importa un bledo.' }
			const bank = fakeBank((film) => [{ id: `f${film}`, film, text: '¿De qué película es esta frase?', weight: 1, quote: line, answer: { kind: 'film', wrong: [] } }])
			const { s, played, films } = await playToEnd(bank)
			expect(played.length).toBeGreaterThan(0)
			const quotes = s.played!.filter((q) => q.text.includes(line.line))
			expect(quotes.map((q) => q.answer)).toEqual(played.map((q) => films().find((f) => `f${f.id}` === q.id)!.title))
		})

		it.each([
			['«Jugar otra»', (game: Game) => game.command(0, { a: 'again' })],
			['«Cambiar equipos o ajustes»', (game: Game) => game.command(1, { a: 'setup' })],
		])('sends the counts once, when the results screen closes with %s, and starts the next game afresh', async (_, close) => {
			const { game, s, bank, played } = await playToEnd()
			expect(bank.sent).toEqual([]) // not at the end of a round, nor on the results screen
			await close(game)
			expect(bank.sent).toHaveLength(1)
			expect(bankOnlySent(bank.sent)[0]).toEqual(played.map((q) => ({ id: q.id, film: Number(q.id.slice(1)), shown: 1, likes: 0, dislikes: 0, wrong: 0 })))
			expect(s.played).toBeUndefined()
			await game.backToLobby()
			expect(bank.sent).toHaveLength(1)
		})

		it('a game ended early still sends what was shown, once', async () => {
			const bank = fakeBank()
			const { game, s, time, toRound, answerBoth, revealMs } = await bankGame(bank.deps)
			await toRound()
			while (!s.lightning!.question.bank) {
				await answerBoth()
				await time.advance(revealMs())
			}
			await game.backToLobby()
			await game.backToLobby()
			expect(bankOnlySent(bank.sent)).toEqual([[{ id: s.lightning?.question.bank ?? expect.any(String), film: expect.any(Number), shown: 1, likes: 0, dislikes: 0, wrong: 0 }]])
		})

		it('without bank questions only what the game built from TMDB is counted', async () => {
			const sent: unknown[] = []
			const g = await playToEnd({ asked: [], sent, recent: new Set(), deps: { questions: async () => [], votes: (c: unknown) => void sent.push(c), recent: new Set() } })
			expect(g.played).toEqual([])
			await g.game.command(0, { a: 'again' })
			expect(bankOnlySent(sent as { id: string }[][])).toEqual([[]])
		})
	})

	it("a bank question's reveal and the summary take the usual time", async () => {
		const bank = fakeBank()
		const { s, time, toRound, answerBoth } = await bankGame(bank.deps)
		await toRound()
		for (let i = 0; i < 5; i++) {
			await answerBoth()
			await time.advance(LIGHTNING_SHOW_MS - 1)
			expect(s.lightning!.index).toBe(i)
			await time.advance(1)
		}
		await time.advance(LIGHTNING_END_MS - 1)
		expect(s.phase).toBe('lightning')
		await time.advance(1)
		expect(s.phase).toBe('pass')
	})
})

describe('solo mode («Modo solitario»)', () => {
	/** A one-player game: «Modo solitario» in the lobby leaves a single team */
	async function soloGame(options: Partial<Options> = {}, deps: Partial<Deps> = {}) {
		const snapshots: Snapshot[] = []
		const time = steppedTime()
		const game = pressingContinue(new Game({ tmdb: demoTmdb, ...time, random: seeded(7), played: new Set(), onChange: (s) => snapshots.push(s), ...deps }, 'TEST1'))
		game.addTeam()
		game.addTeam()
		game.playSolo()
		game.setOptions({ rounds: 2, aloud: true, weights: only('frame'), answerTime: 0, lightning: 0, ...options })
		await game.start()
		/** «No lo sé», no placing, then «Siguiente turno» */
		const finishTurn = async () => {
			await game.command(0, { a: 'giveup' })
			await game.command(0, { a: 'skip' })
			await game.command(0, { a: 'next' })
		}
		return { game, s: game.snap, snapshots, time, finishTurn }
	}

	/** A personal best kept in memory, as the TV keeps it in its storage */
	function memoryBest(start: number | null) {
		const kept = { best: start }
		return { kept, soloBest: { get: () => kept.best, set: (score: number) => void (kept.best = score) } }
	}

	it('«Modo solitario» leaves exactly one team, and only in the lobby', async () => {
		const { game, s } = await soloGame()
		expect(s.teams).toHaveLength(1)
		expect([s.phase, s.owner, s.actor]).toEqual(['guess', 0, 0])
		game.addTeam() // ignored once the game is on, and so is going solo again
		game.playSolo()
		expect(s.teams).toHaveLength(1)
	})

	it('a player alone can never steal, and a miss has no rebound: the player still places the card', async () => {
		const { game, s } = await soloGame({ steal: true, rebound: true, lineRebound: true })
		expect(s.guess!.stealable).toBe(false)
		await game.command(0, { a: 'steal' })
		expect([s.kind, s.teams[0].steals]).toEqual(['turn', 2])
		await game.command(0, { a: 'giveup' })
		expect([s.phase, s.kind, s.actor, s.teams[0].score]).toEqual(['answer', 'turn', 0, 0])
		await game.command(0, { a: 'skip' })
		expect(s.phase).toBe('reveal') // no line rebound either
		expect(s.offer).toBeUndefined()
	})

	it('aloud, the player uncovers and judges honestly, and scores like a group turn', async () => {
		const { game, s, time } = await soloGame()
		await game.command(0, { a: 'know' })
		await game.command(0, { a: 'uncover' })
		await game.command(0, { a: 'judge', v: 'right' })
		expect([s.phase, s.actor]).toEqual(['place', 0])
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		await time.advance(PLACED_MS)
		expect(s.teams[0].score).toBe(POINTS.clean + POINTS.placed)
		expect(s.teams[0].timeline).toHaveLength(2)
	})

	it('a wrong answer costs the same as in a group, with nobody to take the rebound', async () => {
		const { game, s } = await soloGame()
		await game.command(0, { a: 'know' })
		await game.command(0, { a: 'uncover' })
		await game.command(0, { a: 'judge', v: 'wrong' })
		expect([s.phase, s.kind, s.teams[0].score]).toEqual(['answer', 'turn', POINTS.wrong])
	})

	it('the next turn starts at once, without a clapperboard, and the game ends after the rounds', async () => {
		const { s, time, finishTurn } = await soloGame({ rounds: 2 })
		await finishTurn()
		expect([s.phase, s.turn]).toEqual(['loading', 1]) // straight to the next film, no «pass»
		await time.advance(POSTER_LEAD_MS)
		expect(s.phase).toBe('guess')
		await finishTurn()
		expect(s.phase).toBe('end')
	})

	it.each([
		['with no best yet', null, 0, { best: 0, record: true }, 0],
		['with a new best', 2, 3, { best: 3, record: true }, 3],
		['below the best', 5, 3, { best: 5, record: false }, 5],
		['equal to the best', 3, 3, { best: 3, record: false }, 3],
	])('at the end the TV keeps the personal best, %s', async (_, start, score, solo, kept) => {
		const best = memoryBest(start)
		const { game, s, finishTurn } = await soloGame({ rounds: 1 }, { soloBest: best.soloBest })
		s.teams[0].score = score // the scoring itself is tested above
		await finishTurn()
		expect(s.phase).toBe('end')
		expect(s.solo).toEqual(solo)
		expect(best.kept.best).toBe(kept)
		await game.start() // «Jugar otra»: the record line goes with the old game
		expect(s.solo).toBeUndefined()
	})

	it('a group game keeps no personal best', async () => {
		const best = memoryBest(1)
		const { game, s } = await newGame({ rounds: 1, steal: false, rebound: false, lineRebound: false }, 2, { soloBest: best.soloBest })
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'skip' })
		await game.command(0, { a: 'next' })
		await game.command(1, { a: 'ready' })
		await game.command(1, { a: 'giveup' })
		await game.command(1, { a: 'skip' })
		await game.command(1, { a: 'next' })
		expect(s.phase).toBe('end')
		expect(s.solo).toBeUndefined()
		expect(best.kept.best).toBe(1)
	})

	it.each([
		['all five right', 5, 5 * POINTS.lightning + POINTS.lightningPerfect, true],
		['four right', 4, 4 * POINTS.lightning, false],
		['none right', 0, 0, false],
	])('lightning alone: +1 a right answer and no «most right» or «fastest» bonus; %s', async (_, rightCount, points, perfect) => {
		const { game, s, time, finishTurn } = await soloGame({ lightning: 1, rounds: 3 })
		await finishTurn()
		expect(s.phase).toBe('lightning')
		for (let i = 0; i < 5; i++) {
			const answer = (game as any).blitz.questions[s.lightning!.index].answer as number
			await game.command(0, { a: 'pick', i: i < rightCount ? answer : (answer + 1) % 4 })
			expect(s.lightning!.reveal).toBeDefined() // the only player answered: shown at once
			await time.advance(LIGHTNING_SHOW_MS)
		}
		expect(s.lightning!.done).toMatchObject({ right: [rightCount], bonus: null, fastest: null, perfect })
		expect(s.teams[0].score).toBe(points)
	})

	it('in a solo lightning round the player moves on with «Siguiente» too', async () => {
		const { game, s, finishTurn } = await soloGame({ lightning: 1, rounds: 3 })
		await finishTurn()
		expect(s.phase).toBe('lightning')
		await game.command(0, { a: 'pick', i: 0 })
		expect(s.autoPress).toEqual({ total: LIGHTNING_SHOW_MS, paused: false })
		await game.command(0, { a: 'next' })
		expect(s.lightning).toMatchObject({ index: 1, answered: [] })
		expect(s.lightning!.reveal).toBeUndefined()
	})

	it('a solo game never puts the title or the year in the snapshot while the player can guess', async () => {
		const { game, snapshots } = await soloGame()
		const { title, year } = secret(game)
		await game.command(0, { a: 'know' })
		for (const snapshot of snapshots) {
			expect(JSON.stringify(snapshot)).not.toContain(`"${title}"`)
			expect(JSON.stringify(snapshot)).not.toContain(`"year":${year}`)
		}
	})
})

describe('the bank content of the turns is counted, and each curiosity listed in the results', () => {
	/** Every turn given up and its card skipped, until the results screen; the films played, in order */
	async function playTurnsToEnd(game: Game, s: Snapshot) {
		const played: { id: number; title: string }[] = []
		for (let step = 0; s.phase !== 'end' && step < 200; step++) {
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
			else {
				if (played.at(-1)?.id !== secret(game).id) played.push(secret(game))
				await game.command(s.actor, { a: 'giveup' })
				await game.command(s.actor, { a: 'skip' })
				await game.command(s.owner, { a: 'next' })
			}
		}
		expect(s.phase).toBe('end')
		return played
	}
	const cat = (film: number): BankQuestion[] => [
		{ id: `q${film}`, film, text: '¿Qué animal sale?', weight: 1, answer: { kind: 'choice', right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] } },
	]
	const threeCuriosities = (film: number): BankCuriosity[] => [1, 2, 3].map((n) => ({ id: `c${film}-${n}`, film, text: `Curiosidad ${n} de ${film}`, weight: 1 }))

	function turnBank(quiz: (film: number) => BankQuestion[], curiosities: (film: number) => BankCuriosity[]) {
		const sent: unknown[][] = []
		const bank: Deps['bank'] = { questions: async () => [], votes: (counts) => void sent.push(counts), recent: new Set() }
		const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: quiz(film.id), curiosities: curiosities(film.id) })
		return { sent, deps: { bank, turnQuestions } }
	}

	it("counts a «Quiz» turn's question when the results close", async () => {
		const { sent, deps } = turnBank(cat, () => [])
		const { game, s } = await newGame({ weights: only('quiz'), rounds: 1 }, 2, deps)
		const films = await playTurnsToEnd(game, s)
		await game.command(0, { a: 'again' })
		expect(sent).toEqual([films.map((f) => ({ id: `q${f.id}`, film: f.id, shown: 1, likes: 0, dislikes: 0, wrong: 0 }))])
	})

	it('lists each curiosity a «Curiosidades» turn showed, with its film as the answer', async () => {
		const { deps } = turnBank(() => [], threeCuriosities)
		const { game, s } = await newGame({ weights: only('curiosities'), rounds: 1 }, 1, deps)
		const films = await playTurnsToEnd(game, s)
		expect(s.played).toHaveLength(films.length)
		for (const [i, q] of s.played!.entries()) {
			expect([...q.shown!].sort()).toEqual([1, 2, 3].map((n) => `Curiosidad ${n} de ${films[i].id}`))
			expect(q.answer).toContain(films[i].title)
		}
	})

	it("counts an «Emojis» turn's plot, and lists no text for it: a single one is the turn itself", async () => {
		const sent: unknown[][] = []
		const bank: Deps['bank'] = { questions: async () => [], votes: (counts) => void sent.push(counts), recent: new Set() }
		const emojis: Deps['emojis'] = async (film) => [{ id: `e${film.id}`, emojis: '🦈🩸🏖️👥', variant: 'plot', weight: 1 }]
		const { game, s } = await newGame({ weights: only('emoji'), rounds: 1 }, 1, { bank, emojis })
		const films = await playTurnsToEnd(game, s)
		expect(s.played!.map((q) => q.shown)).toEqual(films.map(() => undefined))
		await game.command(0, { a: 'again' })
		expect(sent).toEqual([films.map((f) => ({ id: `e${f.id}`, film: f.id, shown: 1, likes: 0, dislikes: 0, wrong: 0 }))])
	})

	it('a turn without bank content (a frame) is counted as its TMDB kind and film', async () => {
		const { sent, deps } = turnBank(
			() => [],
			() => [],
		)
		const { game, s } = await newGame({ rounds: 1 }, 2, deps)
		const films = await playTurnsToEnd(game, s)
		await game.command(0, { a: 'again' })
		expect(sent).toEqual([films.map((f) => ({ id: `tmdb-frame-${f.id}`, film: f.id, shown: 1, likes: 0, dislikes: 0, wrong: 0 }))])
	})

	it('sends the counts in batches of at most 20, the most the API takes in one request', async () => {
		const { sent, deps } = turnBank(() => [], threeCuriosities)
		const { game, s } = await newGame({ weights: only('curiosities'), rounds: 4 }, 2, deps)
		await playTurnsToEnd(game, s)
		await game.command(0, { a: 'again' })
		expect(sent.map((batch) => batch.length)).toEqual([20, 4])
	})
})

describe('the verdict on the TV after an answer is judged («verdict» effect)', () => {
	const verdicts = (snapshots: Snapshot[]) => snapshots.flatMap((snap) => (snap.fx ?? []).filter((fx) => fx.kind === 'verdict'))

	it('a lightning answer: one verdict per team that answered, right or wrong, with its points, only at the reveal', async () => {
		const time = steppedTime()
		const { game, s, snapshots } = await newGame({ steal: false, rebound: false, lineRebound: false, lightning: 1, rounds: 3 }, 3, { ...time })
		for (let step = 0; s.phase !== 'lightning' && step < 50; step++) {
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
			else {
				await game.command(s.actor, { a: 'giveup' })
				await game.command(s.actor, { a: 'skip' })
				await game.command(s.owner, { a: 'next' })
			}
		}
		expect(s.phase).toBe('lightning')
		const answer = (game as any).blitz.questions[0].answer as number
		const before = snapshots.length
		await game.command(0, { a: 'pick', i: answer })
		await game.command(1, { a: 'pick', i: (answer + 1) % s.lightning!.question.options.length })
		expect(verdicts(snapshots.slice(before))).toEqual([]) // answered, not judged yet: a third team can still answer
		await time.advance(LIGHTNING_ASK_MS) // team 2 never answers
		expect(s.lightning!.reveal).toBeDefined()
		expect(verdicts(snapshots.slice(before))).toEqual([
			{ id: expect.any(Number), kind: 'verdict', team: 0, ok: true, text: `+${POINTS.lightning}` },
			{ id: expect.any(Number), kind: 'verdict', team: 1, ok: false, text: '0' },
		])
	})

	describe('a «Quiz» turn', () => {
		const quiz = (film: number): BankQuestion[] => [
			{ id: `q${film}`, film, text: '¿Qué animal sale?', weight: 1, answer: { kind: 'choice', right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] } },
		]
		const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: quiz(film.id), curiosities: [] })
		const right = (s: Snapshot) => (s.clue as Extract<Clue, { kind: 'quiz' }>).options.indexOf('Un gato')

		it.each([
			['a right pick', true, false, `+${POINTS.clean}`],
			['a wrong pick', false, false, '0'],
			['a right pick, aloud', true, true, `+${POINTS.clean}`],
			['a wrong pick, aloud', false, true, '0'],
		])('%s shows the verdict for the team in turn, and only once it is picked', async (_, ok, aloud, points) => {
			const { game, s, snapshots } = await newGame({ weights: only('quiz'), aloud }, 2, { turnQuestions })
			expect(verdicts(snapshots)).toEqual([])
			const i = ok ? right(s) : (right(s) + 1) % 4
			await game.command(0, { a: 'pick', i })
			expect(verdicts(snapshots)).toEqual([{ id: expect.any(Number), kind: 'verdict', team: 0, ok, text: points }])
		})

		it('«No lo sé» is no answer: no verdict', async () => {
			const { game, snapshots } = await newGame({ weights: only('quiz') }, 2, { turnQuestions })
			await game.command(0, { a: 'giveup' })
			expect(verdicts(snapshots)).toEqual([])
		})
	})
})

describe('the results list every question of the game in play order, with its answer and how each team did', () => {
	/** Gives up every turn (or lets `play` decide it) until the results screen; the films played, in order */
	async function playOut(game: Game, s: Snapshot, play?: (team: number) => Promise<boolean>, time?: ReturnType<typeof steppedTime>) {
		const films: { id: number; title: string; year: number }[] = []
		for (let step = 0; s.phase !== 'end' && step < 400; step++) {
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
			else if (s.phase === 'lightning') {
				if (s.lightning!.done) await time!.advance(LIGHTNING_END_MS)
				else if (s.lightning!.reveal) await time!.advance(LIGHTNING_SHOW_MS)
				else {
					const answer = (game as any).blitz.questions[s.lightning!.index].answer as number
					await game.command(0, { a: 'pick', i: answer })
					await game.command(1, { a: 'pick', i: (answer + 1) % s.lightning!.question.options.length })
					await time!.advance(LIGHTNING_ASK_MS)
				}
			} else if (s.phase === 'reveal' || s.phase === 'answer') await game.command(s.owner, { a: 'next' })
			else if (s.phase === 'place') await game.command(s.actor, { a: 'skip' })
			else if (s.phase === 'loading')
				await new Promise((resolve) => setTimeout(resolve, 0)) // a solo game loads the next turn at once
			else {
				if (films.at(-1)?.id !== secret(game).id) films.push(secret(game))
				if (!(await play?.(s.actor))) await game.command(s.actor, { a: 'giveup' })
			}
		}
		expect(s.phase).toBe('end')
		return films
	}

	it('lists each turn with its kind, the film and year, and the team that got it with its points; nothing before the end', async () => {
		const { game, s, snapshots } = await newGame({ rounds: 1, steal: false, rebound: false, lineRebound: false }, 2)
		const films = await playOut(game, s, async (team) => {
			if (team !== 0) return false
			await game.command(0, rightGuess(game))
			await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
			return true
		})
		expect(s.played).toEqual([
			{
				round: 'turn',
				kind: 'Fotograma',
				text: '¿Qué película es?',
				answer: `${films[0].title} (${films[0].year})`,
				results: [{ team: 0, ok: true, points: POINTS.clean + POINTS.placed }],
			},
			{ round: 'turn', kind: 'Fotograma', text: '¿Qué película es?', answer: `${films[1].title} (${films[1].year})`, results: [] },
		])
		for (const snap of snapshots.filter((snap) => snap.phase !== 'end')) expect(snap.played).toBeUndefined()
		await game.command(0, { a: 'again' })
		expect(s.played).toBeUndefined()
	})

	it('a wrong answer is listed as wrong with the points it cost', async () => {
		const { game, s } = await newGame({ rounds: 1, steal: false, rebound: false, lineRebound: false }, 2)
		await playOut(game, s, async (team) => {
			for (let i = 0; i < 5 && s.phase === 'guess'; i++) await game.command(team, wrongGuess(game))
			return s.phase !== 'guess'
		})
		expect(s.played?.map((q) => q.results)).toEqual([[{ team: 0, ok: false, points: POINTS.wrong }], [{ team: 1, ok: false, points: POINTS.wrong }]])
	})

	it('lists the lightning questions where they were played, with every team: right, wrong or no answer', async () => {
		const time = steppedTime()
		const { game, s } = await newGame({ rounds: 2, steal: false, rebound: false, lineRebound: false, lightning: 1 }, 3, { ...time })
		await playOut(game, s, undefined, time)
		const rounds = s.played!.map((q) => q.round)
		expect(rounds).toEqual(['turn', 'turn', 'turn', 'lightning', 'lightning', 'lightning', 'lightning', 'lightning', 'turn', 'turn', 'turn'])
		for (const q of s.played!.filter((q) => q.round === 'lightning')) {
			expect(q.kind).toBe('Ronda relámpago')
			expect(q.answer).toEqual(expect.any(String))
			expect(q.results).toEqual([
				{ team: 0, ok: true, points: POINTS.lightning },
				{ team: 1, ok: false, points: 0 },
				{ team: 2, ok: null, points: 0 },
			])
		}
	})

	it('a soundtrack turn is sent as its bank track with no showing: the API counted it already', async () => {
		const sent: unknown[][] = []
		const bank: Deps['bank'] = { questions: async () => [], votes: (counts) => void sent.push(counts), recent: new Set() }
		const soundtrack: Deps['soundtrack'] = async (film) => ({ url: 'demo:tune', by: 'iTunes', composer: 'Alguien', question: `t${film.id}` })
		const { game, s } = await newGame({ weights: only('soundtrack'), rounds: 1 }, 2, { bank, soundtrack })
		const films = await playOut(game, s)
		expect(s.played?.map((q) => q.kind)).toEqual(films.map(() => 'Banda sonora'))
		await game.command(0, { a: 'again' })
		expect(sent).toEqual([films.map((f) => ({ id: `t${f.id}`, film: f.id, shown: 0, likes: 0, dislikes: 0, wrong: 0 }))])
	})

	it('a soundtrack track the bank could not keep is counted as a TMDB turn', async () => {
		const sent: { id: string }[][] = []
		const bank: Deps['bank'] = { questions: async () => [], votes: (counts) => void sent.push(counts), recent: new Set() }
		const soundtrack: Deps['soundtrack'] = async () => ({ url: 'demo:tune', by: 'iTunes' })
		const { game, s } = await newGame({ weights: only('soundtrack'), rounds: 1 }, 2, { bank, soundtrack })
		const films = await playOut(game, s)
		await game.command(0, { a: 'again' })
		expect(sent.map((batch) => batch.map((q) => q.id))).toEqual([films.map((f) => `tmdb-soundtrack-${f.id}`)])
	})

	it('a «Quiz» turn lists its question and right option', async () => {
		const quiz = (film: number): BankQuestion[] => [
			{ id: `q${film}`, film, text: '¿Qué animal sale?', weight: 1, answer: { kind: 'choice', right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] } },
		]
		const turnQuestions: Deps['turnQuestions'] = async (film) => ({ quiz: quiz(film.id), curiosities: [] })
		const { game, s } = await newGame({ weights: only('quiz'), rounds: 1 }, 2, { turnQuestions })
		const films = await playOut(game, s, async (team) => {
			await game.command(team, { a: 'pick', i: (s.clue as Extract<Clue, { kind: 'quiz' }>).options.indexOf('Un gato') })
			return true
		})
		expect(s.played).toEqual(
			films.map((film, i) => ({
				round: 'turn',
				kind: 'Quiz',
				text: '¿Qué animal sale?',
				answer: `Un gato · ${film.title} (${film.year})`,
				results: [{ team: i, ok: true, points: POINTS.clean }],
			})),
		)
	})
})

describe('the turn shell: every regular turn ends its question the same way', () => {
	const TRACK = { title: 'Tema principal', artist: 'Lola Compositora', album: 'Banda sonora original', artwork: 'https://is1-ssl.mzstatic.com/image/a/300x300bb.jpg' }
	const CLIP = { url: 'https://audio-ssl.itunes.apple.com/a.m4a', by: 'iTunes', track: TRACK }
	const soundtrack: Deps['soundtrack'] = async () => CLIP
	const emojis: Deps['emojis'] = async () => [{ id: 'e1', emojis: '🦈🌊🚤', variant: 'plot', weight: 1 }]
	const turnQuestions: Deps['turnQuestions'] = async (film) => ({
		quiz: [{ id: `q${film.id}`, film: film.id, text: '¿Qué animal sale?', weight: 1, answer: { kind: 'choice', right: 'Un gato', wrong: ['Un perro', 'Un loro', 'Un caballo'] } }],
		curiosities: [],
	})
	type Time = ReturnType<typeof steppedTime>

	/** A timed game (30 s to answer) on stepped time, past the curtain, so the clock is running */
	async function timedGame(options: Partial<Options> = {}, teams = 2, deps: Partial<Deps> = {}) {
		const time = steppedTime()
		const snapshots: Snapshot[] = []
		const game = new Game({ tmdb: demoTmdb, ...time, random: seeded(7), played: new Set(), onChange: (s) => snapshots.push(s), soundtrack, emojis, turnQuestions, ...deps }, 'TEST1')
		while (game.snap.teams.length < Math.max(teams, 2)) game.addTeam()
		if (teams === 1) game.playSolo()
		game.setOptions({ rounds: 3, aloud: false, weights: only('frame'), answerTime: 30, lightning: 0, steal: false, ...options })
		await game.start()
		await time.advance(POSTER_LEAD_MS)
		return { game, s: game.snap, snapshots, time }
	}
	const quizAnswer = (s: Snapshot) => (s.clue as Extract<Clue, { kind: 'quiz' }>).options.indexOf('Un gato')

	it('solo «Emojis»: «No lo sé» stops the clock at once, shows «Era esta película», then places with a fresh clock', async () => {
		const { game, s, snapshots, time } = await timedGame({ weights: only('emoji'), aloud: true }, 1)
		expect([s.clue?.kind, s.timer?.running]).toEqual(['emoji', true])
		await time.advance(5000)
		await game.command(0, { a: 'giveup' })
		const { title, year } = secret(game)
		expect([s.phase, s.timer, s.guess]).toEqual(['answer', undefined, undefined])
		expect(s.solution).toMatchObject({ title })
		expect(s.solution?.poster).toBeTruthy()
		expect(JSON.stringify(snapshots.at(-1))).not.toContain(`"year":${year}`)
		expect(s.autoPress).toEqual({ total: AUTO_PRESS_MS, paused: false })
		// The stopped clock never runs out behind the card
		await time.advance(AUTO_PRESS_MS - 1)
		expect(s.phase).toBe('answer')
		await time.advance(1)
		expect([s.phase, s.actor, s.kind]).toEqual(['place', 0, 'turn'])
		expect([s.timer?.total, s.timer?.elapsed, s.timer?.running]).toEqual([30000, 0, true])
		await time.advance(29999)
		expect(s.phase).toBe('place')
	})

	it.each([
		['a «Quiz» pick', { weights: only('quiz') }, (game: Game) => game.command(0, { a: 'pick', i: quizAnswer(game.snap) })],
		['a typed title', {}, (game: Game) => game.command(0, rightGuess(game))],
		[
			'«No lo sé», once the answer card goes',
			{},
			async (game: Game) => {
				await game.command(0, { a: 'giveup' })
				await game.command(0, { a: 'next' })
			},
		],
	] as [string, Partial<Options>, (game: Game) => Promise<void>][])('after %s the time to place is a new clock the screens can tell from the guessing one', async (_, options, answer) => {
		const { game, s } = await timedGame({ rebound: false, ...options })
		const guessing = s.timer!
		await answer(game)
		expect(s.phase).toBe('place')
		expect([s.timer?.total, s.timer?.elapsed, s.timer?.running]).toEqual([30000, 0, true])
		expect(s.timer).not.toEqual(guessing)
		expect(s.timer!.id).not.toBe(guessing.id)
	})

	it.each([
		['a quick right guess', (game: Game) => game.command(0, rightGuess(game))],
		['«No lo sé»', (game: Game) => game.command(0, { a: 'giveup' })],
		[
			'two wrong titles',
			async (game: Game) => {
				await game.command(0, wrongGuess(game))
				await game.command(0, wrongGuess(game))
			},
		],
		['the time running out', (_: Game, time: Time) => time.advance(30000)],
		['the end of the game from the screen', async (game: Game) => game.backToLobby()],
	] as [string, (game: Game, time: Time) => Promise<void>][])('«Banda sonora»: the clip stops when the question ends by %s', async (_, end) => {
		const { game, s, time } = await timedGame({ weights: only('soundtrack'), rebound: false })
		expect(turnClip(s)).toBe(CLIP.url)
		expect(s.solution).toBeUndefined()
		await end(game, time)
		expect(turnClip(s)).toBeNull()
		expect(s.timer?.running ?? false).toBe(s.phase === 'place') // only the time to place may count now
	})

	it('«Banda sonora»: the track, its artist and its cover come out with the film once the question is over, never before', async () => {
		const { game, s, snapshots } = await timedGame({ weights: only('soundtrack'), rebound: false })
		expect(snapshots.some((snap) => JSON.stringify(snap).includes(TRACK.title) || JSON.stringify(snap).includes(TRACK.artwork))).toBe(false)
		await game.command(0, rightGuess(game))
		expect(s.phase).toBe('place')
		expect(s.solution).toMatchObject({ title: secret(game).title, poster: expect.any(String), track: TRACK })
		expect(s.solution).not.toHaveProperty('year')
	})

	it('the clip keeps playing while a rebound is on offer and taken: the film can still be guessed', async () => {
		const { game, s } = await timedGame({ weights: only('soundtrack'), rebound: true }, 3)
		await game.command(0, { a: 'giveup' })
		expect(s.phase).toBe('rebound')
		expect(turnClip(s)).toBe(CLIP.url)
		await game.command(1, { a: 'rebound' })
		expect(turnClip(s)).toBe(CLIP.url)
	})

	it.each([
		[
			'the team in turn says «No lo sé» and the rebound passes',
			{ rebound: true },
			2,
			async (game: Game) => {
				await game.command(0, { a: 'giveup' })
				await game.command(1, { a: 'giveup' })
			},
		],
		[
			'two wrong titles with no rebound',
			{ rebound: false },
			2,
			async (game: Game) => {
				await game.command(0, wrongGuess(game))
				await game.command(0, wrongGuess(game))
			},
		],
		['the time runs out with no rebound', { rebound: false }, 2, (_: Game, time: Time) => time.advance(30000)],
		[
			'nobody asks for the rebound on offer',
			{ rebound: true },
			3,
			async (game: Game, time: Time) => {
				await game.command(0, { a: 'giveup' })
				await time.advance(REBOUND_OFFER_MS)
			},
		],
	] as [string, Partial<Options>, number, (game: Game, time: Time) => Promise<void>][])('when %s, «Era esta película» shows the film before anyone places it', async (_, options, teams, end) => {
		const { game, s, snapshots, time } = await timedGame(options, teams)
		await end(game, time)
		const { title, year } = secret(game)
		expect([s.phase, s.actor, s.kind, s.timer, s.offer]).toEqual(['answer', 0, 'turn', undefined, undefined])
		expect(s.solution?.title).toBe(title)
		expect(snapshots.some((snap) => snap.phase === 'place')).toBe(false)
		expect(JSON.stringify(snapshots)).not.toContain(`"year":${year}`)
		await game.command(0, { a: 'next', at: 'answer' }) // «Continuar», from the team in turn
		expect([s.phase, s.actor, s.kind, s.solution?.title]).toEqual(['place', 0, 'turn', title])
	})

	it.each([
		['a wrong pick', (game: Game) => game.command(0, { a: 'pick', i: (quizAnswer(game.snap) + 1) % 4 })],
		['«No lo sé»', (game: Game) => game.command(0, { a: 'giveup' })],
	] as [string, (game: Game) => Promise<void>][])('a «Quiz» turn after %s goes straight to placing: its clue showed the film all along', async (_, end) => {
		const { game, s, snapshots } = await timedGame({ weights: only('quiz') })
		await end(game)
		expect(snapshots.some((snap) => snap.phase === 'answer')).toBe(false)
		expect([s.phase, s.actor, s.solution?.title, (s.clue as Extract<Clue, { kind: 'quiz' }>).answer]).toEqual(['place', 0, secret(game).title, quizAnswer(s)])
		expect([s.timer?.elapsed, s.timer?.running]).toEqual([0, true])
	})

	it('a repeated or late «next» meant for an earlier phase is ignored: the reveal is never skipped', async () => {
		const { game, s, time } = await timedGame({ rebound: false, answerTime: 0 })
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'next', at: 'answer' })
		expect(s.phase).toBe('place')
		await game.command(0, { a: 'next', at: 'answer' }) // the same tap, delivered again
		expect(s.phase).toBe('place')
		await game.command(0, { a: 'slot', i: 0 })
		await time.advance(PLACED_MS)
		expect(s.phase).toBe('reveal')
		await game.command(0, { a: 'next', at: 'answer' })
		await game.command(1, { a: 'next', at: 'place' })
		expect([s.phase, s.turn]).toEqual(['reveal', 0])
		await game.command(0, { a: 'next', at: 'reveal' })
		expect([s.phase, s.turn]).toEqual(['pass', 1])
	})

	it('only the team in turn presses «Continuar»: a rival cannot rush «Era esta película»', async () => {
		const { game, s } = await timedGame({ rebound: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'next', at: 'answer' })
		expect(s.phase).toBe('answer')
		await game.command(0, { a: 'next', at: 'answer' })
		expect(s.phase).toBe('place')
	})

	it('alone, the player presses «Continuar»', async () => {
		const { game, s } = await timedGame({ rebound: false }, 1)
		await game.command(0, { a: 'giveup' })
		await game.command(0, { a: 'next', at: 'answer' })
		expect(s.phase).toBe('place')
	})

	it('a right answer goes straight to placing, with the film out', async () => {
		const { game, s, snapshots } = await timedGame()
		await game.command(0, rightGuess(game))
		expect(snapshots.some((snap) => snap.phase === 'answer')).toBe(false)
		expect([s.phase, s.solution?.title]).toEqual(['place', secret(game).title])
	})

	it('«¡Esperad!» holds «Era esta película» until someone presses «Continuar»', async () => {
		const { game, s, time } = await timedGame({ rebound: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'wait' })
		expect(s.autoPress).toEqual({ total: AUTO_PRESS_MS, paused: true })
		await time.advance(AUTO_PRESS_MS * 3)
		expect(s.phase).toBe('answer')
		await game.command(0, { a: 'next' })
		expect(s.phase).toBe('place')
	})

	it('a screen that reloads on «Era esta película» counts down again, then places on a clock of its own', async () => {
		const { game, s } = await timedGame({ rebound: false })
		const guessing = s.timer!.id
		await game.command(0, { a: 'giveup' })
		const shown = s.solution
		const again = steppedTime()
		const restored = new Game({ tmdb: demoTmdb, ...again, random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(await restored.restore(game.save())).toBe(true)
		expect([restored.snap.phase, restored.snap.solution]).toEqual(['answer', shown])
		await again.advance(AUTO_PRESS_MS)
		expect([restored.snap.phase, restored.snap.timer?.running]).toEqual(['place', true])
		expect(restored.snap.timer!.id).toBeGreaterThan(guessing)
	})

	it('nothing of the film is in the snapshot while it can still be guessed, and the reveal clears it', async () => {
		const { game, s, snapshots, time } = await timedGame({ rebound: false })
		expect(snapshots.every((snap) => snap.solution === undefined)).toBe(true)
		await game.command(0, rightGuess(game))
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		await time.advance(PLACED_MS)
		expect([s.phase, s.solution]).toEqual(['reveal', undefined])
	})
})

describe('«Dibújala» and «Mímica» turns', () => {
	/** A game whose every team has one phone, so the team in turn can always have a performer */
	async function actGame(kind: 'draw' | 'mime', options: Partial<Options> = {}) {
		const clock = manualClock()
		const snapshots: Snapshot[] = []
		const game = pressingContinue(new Game({ tmdb: demoTmdb, sleep: clock.sleep, now: clock.now, random: seeded(7), played: new Set(), onChange: (s) => snapshots.push(s) }, 'TEST1'))
		game.setOptions({ rounds: 3, aloud: false, weights: only(kind), answerTime: 0, lightning: 0, ...options })
		game.setPads({ 0: 1, 1: 1 })
		await game.start()
		return { game, s: game.snap, snapshots, clock }
	}
	/** The team in turn's phone takes the performance, and the curtain's countdown passes */
	async function performing(kind: 'draw' | 'mime', options: Partial<Options> = {}) {
		const played = await actGame(kind, options)
		await played.game.command(0, { a: 'perform', ratio: 0.6 }, 'padA')
		await played.clock.advance(POSTER_LEAD_MS)
		return played
	}
	const stroke = (id: number, p: number[], c = 0, w = 0): Command => ({ a: 'stroke', id, c, w, p })
	const strokesOf = (s: Snapshot) => (s.clue as Extract<Clue, { kind: 'draw' }>).strokes
	const actingOf = (s: Snapshot) => (s.clue as Extract<Clue, { kind: 'draw' | 'mime' }>).acting

	it('come up with a default weight of 2 each', () => {
		expect([CLUE_WEIGHTS.draw, CLUE_WEIGHTS.mime]).toEqual([2, 2])
	})

	it.each([
		['the team in turn has no phone', false, 2],
		['a solo game has nobody else to guess', true, 1],
	])('are not played when %s: the turn is a frame instead', async (_, pads, teams) => {
		const game = new Game({ tmdb: demoTmdb, ...stillTime(), random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		if (teams === 1) game.playSolo()
		game.setOptions({ weights: only('draw', 'mime'), lightning: 0 })
		if (pads) game.setPads({ 0: 1 })
		await game.start()
		expect([game.snap.phase, game.snap.clue, !!game.snap.frame]).toEqual(['guess', undefined, true])
	})

	it.each(['draw', 'mime'] as const)('%s: the turn waits for a performer, with no clock, nothing to steal and no title anywhere', async (kind) => {
		const { game, s, snapshots, clock } = await actGame(kind)
		await clock.advance(POSTER_LEAD_MS + ACT_MS)
		expect([s.phase, s.clue?.kind, actingOf(s), s.timer, s.frame]).toEqual(['guess', kind, false, undefined, undefined])
		expect([s.guess?.stealable, s.guess?.canOpen, s.guess?.canHint, s.guess?.worth]).toEqual([false, false, false, POINTS.clean])
		expect(game.performer()).toBeNull()
		for (const snapshot of snapshots) expect(JSON.stringify(snapshot)).not.toContain(`"${secret(game).title}"`)
	})

	it('«Dibujo yo» from a phone of the team in turn makes it the performer: only that phone is told the title, never the snapshot', async () => {
		const { game, s, snapshots } = await actGame('draw')
		await game.command(0, { a: 'perform', ratio: 0.6 }, 'padA')
		expect(s.clue).toEqual({ kind: 'draw', acting: true, ratio: 0.6, strokes: [] })
		expect(game.performer()).toEqual({ pad: 'padA', turn: s.turn, title: secret(game).title, original: `Movie ${secret(game).id}` })
		const published = JSON.stringify(snapshots.at(-1))
		expect(published).not.toContain(`"${secret(game).title}"`)
		expect(published).not.toContain('padA') // the phone's id is the key to its title: it never goes out
	})

	it.each([
		['from a rival team', 1, 'padB'],
		['from the TV, which everyone sees', 0, undefined],
	])('a performer is refused %s', async (_, team, pad) => {
		const { game, s } = await actGame('draw')
		await game.command(team, { a: 'perform' }, pad)
		expect([actingOf(s), game.performer()]).toEqual([false, null])
	})

	it('the first phone to take the performance keeps it', async () => {
		const { game } = await actGame('mime')
		await game.command(0, { a: 'perform' }, 'padA')
		await game.command(0, { a: 'perform' }, 'padC')
		expect(game.performer()?.pad).toBe('padA')
	})

	it.each([
		[0.6, 0.6],
		[0.1, 0.4],
		[9, 2.5],
		[Number.NaN, 0.75],
		[undefined, 0.75],
	])('the drawing keeps the shape its phone sent (%s), within bounds (%s)', async (ratio, kept) => {
		const { game, s } = await actGame('draw')
		await game.command(0, { a: 'perform', ratio }, 'padA')
		expect((s.clue as Extract<Clue, { kind: 'draw' }>).ratio).toBe(kept)
	})

	it('a perform on a frame turn does nothing', async () => {
		const { game, s } = await newGame()
		await game.command(0, { a: 'perform' }, 'padA')
		expect([s.clue, game.performer()]).toEqual([undefined, null])
	})

	it('the minute starts after the curtain, and a right answer is worth 3, then 2, then 1, a third of it each', async () => {
		const { game, s, clock } = await actGame('draw')
		await game.command(0, { a: 'perform' }, 'padA')
		expect([s.timer?.total, s.timer?.running]).toEqual([ACT_MS, false])
		await clock.advance(POSTER_LEAD_MS)
		expect([s.timer?.running, s.guess?.worth, s.guess?.stealable]).toEqual([true, POINTS.clean, true])
		await clock.advance(ACT_MS / 3)
		expect(s.guess?.worth).toBe(POINTS.opened)
		await clock.advance(ACT_MS / 3)
		expect(s.guess?.worth).toBe(POINTS.hinted)
	})

	it('a right answer scores what it is worth then, and the film is placed as on any turn', async () => {
		const { game, s, clock } = await performing('draw', { steal: false })
		await clock.advance(ACT_MS / 3 + 1000)
		await game.command(0, rightGuess(game))
		expect([s.phase, s.actor, s.kind, s.place?.title]).toEqual(['place', 0, 'turn', secret(game).title])
		expect(game.performer()).toBeNull() // the title is public now: no secret left to keep
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		await clock.advance(PLACED_MS)
		expect([s.phase, s.teams[0].score, s.teams[1].score]).toEqual(['reveal', POINTS.opened + POINTS.placed, 0])
	})

	it('aloud: «¡Lo sé!» stops the clock, and a rival uncovers and judges, as on any turn', async () => {
		const { game, s, clock } = await performing('mime', { aloud: true, steal: false })
		await clock.advance(5000)
		await game.command(0, { a: 'know' }, 'padA')
		await clock.advance(ACT_MS)
		expect([s.phase, s.timer?.running, s.guess?.worth]).toEqual(['guess', false, POINTS.clean])
		await game.command(1, { a: 'uncover' })
		await game.command(1, { a: 'judge', v: 'right' })
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect(s.teams[0].score).toBe(POINTS.clean + POINTS.placed)
	})

	it('when the minute runs out it is «No lo sé»: no points, and the rebound team guesses from the same drawing', async () => {
		const { game, s, clock } = await performing('draw', { steal: false })
		await game.command(0, stroke(0, [10, 10, 500, 500]), 'padA')
		await clock.advance(ACT_MS)
		expect([s.phase, s.actor, s.kind, s.teams[0].score, s.guess?.worth]).toEqual(['guess', 1, 'rebound', 0, POINTS.rebound])
		expect(strokesOf(s)).toHaveLength(1)
	})

	it("the performer's strokes reach the screen, in batches that carry on a stroke by its id", async () => {
		const { game, s } = await performing('draw')
		await game.command(0, stroke(0, [10, 20, 30, 40], 1, 1), 'padA')
		await game.command(0, stroke(0, [50, 60], 2, 0), 'padA') // a later batch keeps the stroke's colour and width
		await game.command(0, stroke(1, [900, 900]), 'padA')
		expect(strokesOf(s)).toEqual([
			{ id: 0, c: 1, w: 1, p: [10, 20, 30, 40, 50, 60] },
			{ id: 1, c: 0, w: 0, p: [900, 900] },
		])
	})

	it.each([
		['another phone of the team', 0, 'padC'],
		['a rival phone', 1, 'padB'],
		['the TV', 0, undefined],
	])('strokes from %s are ignored', async (_, team, pad) => {
		const { game, s } = await performing('draw')
		const before = s.v
		await game.command(team, stroke(0, [10, 10]), pad)
		expect([strokesOf(s), s.v]).toEqual([[], before])
	})

	it.each([
		['an odd number of coordinates', stroke(0, [10, 10, 10])],
		['a point off the paper', stroke(0, [10, 1001])],
		['a negative point', stroke(0, [-1, 10])],
		['a fractional point', stroke(0, [10.5, 10])],
		['no points', stroke(0, [])],
		['points that are not a list', { a: 'stroke', id: 0, c: 0, w: 0, p: 'x' } as unknown as Command],
		['an unknown colour', stroke(0, [10, 10], 9)],
		['an unknown width', stroke(0, [10, 10], 0, 5)],
		['a bad stroke id', stroke(-1, [10, 10])],
		[
			'a batch over the limit',
			stroke(
				0,
				Array.from({ length: MAX_BATCH + 2 }, () => 5),
			),
		],
	])('a stroke with %s is ignored', async (_, cmd) => {
		const { game, s } = await performing('draw')
		await game.command(0, cmd, 'padA')
		expect(strokesOf(s)).toEqual([])
	})

	it('the ink runs out at its limit, so a snapshot never outgrows a message; «Borrar» gives it back', async () => {
		const { game, s } = await performing('draw')
		const batch = Array.from({ length: MAX_BATCH }, () => 5)
		for (let id = 0; id < MAX_INK / MAX_BATCH; id++) await game.command(0, stroke(id, batch), 'padA')
		const full = s.v
		await game.command(0, stroke(999, [1, 1]), 'padA')
		expect([s.v, strokesOf(s).length]).toEqual([full, MAX_INK / MAX_BATCH])
		await game.command(0, { a: 'clear' }, 'padA')
		await game.command(0, stroke(999, [1, 1]), 'padA')
		expect(strokesOf(s)).toEqual([{ id: 999, c: 0, w: 0, p: [1, 1] }])
	})

	it('a drawing of many dots runs out of strokes too, since each stroke costs bytes of its own', async () => {
		const { game, s, clock } = await performing('draw')
		for (let id = 0; id < MAX_STROKES + 1; id++) await game.command(0, stroke(id, [1, 1]), 'padA')
		expect(strokesOf(s)).toHaveLength(MAX_STROKES)
		await clock.advance(INK_EMIT_MS)
		// The biggest drawing allowed fits IoT Core's 128 KB message, with the rest of the snapshot
		const longest = {
			...s,
			clue: {
				kind: 'draw',
				acting: true,
				ratio: 0.75,
				strokes: Array.from({ length: MAX_STROKES }, (_, id) => ({ id: 99999 - id, c: 2, w: 1, p: Array.from({ length: Math.floor(MAX_INK / MAX_STROKES / 2) * 2 }, () => 1000) })),
			},
		}
		expect(JSON.stringify(longest).length).toBeLessThan(100_000)
	})

	it('strokes coming fast go out together, one snapshot at most every 100 ms', async () => {
		const { game, s, snapshots, clock } = await performing('draw')
		const before = snapshots.length
		for (const id of [0, 1, 2]) await game.command(0, stroke(id, [id, id]), 'padA')
		expect(snapshots.length - before).toBe(1) // the first at once, the rest held back
		await clock.advance(INK_EMIT_MS)
		expect(snapshots.length - before).toBe(2)
		expect((snapshots.at(-1)!.clue as Extract<Clue, { kind: 'draw' }>).strokes).toHaveLength(3)
		expect(strokesOf(s)).toHaveLength(3)
	})

	it('«Deshacer» removes that stroke and «Borrar» wipes the drawing, only from the performer', async () => {
		const { game, s } = await performing('draw')
		for (const id of [0, 1, 2]) await game.command(0, stroke(id, [id, id]), 'padA')
		await game.command(0, { a: 'undo', id: 1 }, 'padA')
		expect(strokesOf(s).map((x) => x.id)).toEqual([0, 2])
		await game.command(0, { a: 'undo', id: 2 }, 'padB')
		await game.command(0, { a: 'clear' }, 'padB')
		expect(strokesOf(s)).toHaveLength(2)
		await game.command(0, { a: 'clear' }, 'padA')
		expect(strokesOf(s)).toEqual([])
	})

	it.each([
		['before the curtain opens', false, async () => {}],
		['once the team says «¡Lo sé!»', true, async (game: Game) => game.command(0, { a: 'know' })],
		['while a rival steals', true, async (game: Game) => game.command(1, { a: 'steal' })],
	])('no drawing %s: only while the clock runs', async (_, curtainUp, act) => {
		const { game, s, clock } = await actGame('draw', { aloud: true })
		await game.command(0, { a: 'perform' }, 'padA')
		if (curtainUp) await clock.advance(POSTER_LEAD_MS)
		await act(game)
		await game.command(0, stroke(0, [10, 10]), 'padA')
		expect(strokesOf(s)).toEqual([])
	})

	it('a mime turn has no drawing to send', async () => {
		const { game, s } = await performing('mime')
		await game.command(0, stroke(0, [10, 10]), 'padA')
		expect(s.clue).toEqual({ kind: 'mime', acting: true })
	})

	it('a steal takes the value at that moment; a failed steal gives the clock back to the drawing team', async () => {
		const { game, s, clock } = await performing('draw')
		await clock.advance(ACT_MS / 3 + 1)
		await game.command(1, { a: 'steal' })
		expect(s.guess?.worth).toBe(POINTS.opened)
		await game.command(1, wrongGuess(game))
		expect([s.actor, s.kind, s.timer?.running, s.teams[1].score]).toEqual([0, 'turn', true, POINTS.stealPenalty])
		await game.command(0, stroke(0, [10, 10]), 'padA')
		expect(strokesOf(s)).toHaveLength(1)
	})

	it('the title never goes out in a snapshot while the team can still guess', async () => {
		const { game, snapshots, clock } = await performing('draw', { aloud: true })
		await game.command(0, stroke(0, [10, 10]), 'padA')
		await clock.advance(ACT_MS / 2)
		await game.command(0, { a: 'know' })
		for (const snapshot of snapshots) expect(JSON.stringify(snapshot)).not.toContain(`"${secret(game).title}"`)
	})

	it('a reload keeps the performer, the drawing and the running clock', async () => {
		const { game, clock } = await performing('draw', { steal: false })
		await game.command(0, stroke(0, [10, 10]), 'padA')
		await clock.advance(ACT_MS / 3 + 1)
		const again = new Game({ tmdb: demoTmdb, sleep: clock.sleep, now: clock.now, random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		expect(await again.restore(JSON.parse(JSON.stringify(game.save())))).toBe(true)
		expect(again.performer()?.pad).toBe('padA')
		expect([again.snap.timer?.running, again.snap.guess?.worth, strokesOf(again.snap).length]).toEqual([true, POINTS.opened, 1])
		await again.command(0, stroke(1, [20, 20]), 'padA')
		expect(strokesOf(again.snap)).toHaveLength(2)
	})

	it('a reload during the curtain starts the clock once it is up', async () => {
		const { game, clock } = await actGame('mime')
		await game.command(0, { a: 'perform' }, 'padA')
		const again = new Game({ tmdb: demoTmdb, sleep: clock.sleep, now: clock.now, random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		await again.restore(JSON.parse(JSON.stringify(game.save())))
		expect(again.snap.timer?.running).toBe(false)
		await clock.advance(POSTER_LEAD_MS)
		expect(again.snap.timer?.running).toBe(true)
	})

	it('a reload while a rival steals during the curtain still starts the clock once the turn is back', async () => {
		const { game, clock } = await actGame('draw')
		await game.command(0, { a: 'perform' }, 'padA')
		await clock.advance(500)
		await game.command(1, { a: 'steal' })
		const again = new Game({ tmdb: demoTmdb, sleep: clock.sleep, now: clock.now, random: seeded(7), played: new Set(), onChange: () => {} }, 'TEST1')
		await again.restore(JSON.parse(JSON.stringify(game.save())))
		await clock.advance(POSTER_LEAD_MS)
		await again.command(1, wrongGuess(game))
		expect([again.snap.kind, again.snap.timer?.running]).toEqual(['turn', true])
	})

	it.each([
		['a typed title', { aloud: false }, (game: Game) => rightGuess(game)],
		['«¡Lo sé!»', { aloud: true }, () => ({ a: 'know' }) as Command],
	])('before anyone performs there is nothing to answer from: %s is ignored', async (_, options, cmd) => {
		const { game, s } = await actGame('draw', options)
		await game.command(0, cmd(game))
		expect([s.phase, s.guess?.claimed, actingOf(s)]).toEqual(['guess', undefined, false])
		await game.command(0, { a: 'giveup' }) // «No lo sé» still moves the turn on
		expect([s.kind, s.actor]).toEqual(['rebound', 1])
		await game.command(1, cmd(game)) // and the rebound team may answer
		expect(s.phase === 'place' || s.guess?.claimed === true).toBe(true)
	})

	it('the results list the turn by its kind', async () => {
		const { game } = await performing('mime', { steal: false, lineRebound: false })
		await game.command(0, { a: 'giveup' })
		await game.command(1, { a: 'giveup' })
		await game.command(0, { a: 'skip' })
		expect(game.snap.phase).toBe('reveal')
		expect((game as unknown as { played: { kind: string }[] }).played.map((q) => q.kind)).toEqual(['Mímica'])
	})
})

describe('setting up and starting the game from a controller', () => {
	const lobbyGame = () => {
		const snapshots: Snapshot[] = []
		const game = new Game({ tmdb: demoTmdb, ...instantTime(), random: seeded(7), played: new Set(), onChange: (s) => snapshots.push(s) }, 'TEST1')
		game.setOptions({ weights: only('frame'), lightning: 0, answerTime: 0 })
		return { game, snapshots, s: game.snap }
	}

	it.each([0, 1])("team %i's controller changes the settings in the lobby", async (team) => {
		const { game, s, snapshots } = lobbyGame()
		const published = snapshots.length
		await game.command(team, { a: 'opts', change: { rounds: 12, aloud: false, cats: [1, 2], weights: { ...only('frame'), poster: 4 } } })
		expect([s.opts.rounds, s.opts.aloud, s.opts.cats, s.opts.weights.poster, s.opts.weights.frame]).toEqual([12, false, [1, 2], 4, CLUE_WEIGHTS.frame])
		expect(snapshots.length).toBe(published + 1)
	})

	it.each([
		['a number of rounds the settings do not offer', { rounds: 7 }],
		['rounds as text', { rounds: '8' }],
		['an answer time below zero', { answerTime: -5 }],
		['a huge depth', { depth: 1e9 }],
		['too many steals', { stealsPerTeam: 9 }],
		['a lightning round every 5 rounds', { lightning: 5 }],
		['a switch that is not true or false', { aloud: 'yes' }],
		['a category that does not exist', { cats: [0, 999] }],
		['a category that is not a whole number', { cats: [0.5] }],
		['categories that are not a list', { cats: '0' }],
		['every clue kind off', { weights: only() }],
		['a setting the game does not have', { room: 'HACK1' }],
		['no change at all', null],
	])('ignores %s', async (_, change) => {
		const { game, s, snapshots } = lobbyGame()
		const before = structuredClone(s.opts)
		const published = snapshots.length
		await game.command(0, { a: 'opts', change: change as unknown as Partial<Options> })
		expect(s.opts).toEqual(before)
		expect(s.room).toBe('TEST1')
		expect(snapshots.length).toBe(published)
	})

	it('keeps the valid settings of a change and drops the rest', async () => {
		const { game, s } = lobbyGame()
		await game.command(0, { a: 'opts', change: { rounds: 5, depth: 3 } as Partial<Options> })
		expect([s.opts.rounds, s.opts.depth]).toEqual([5, defaultOptions().depth])
	})

	it('does not change the settings once the game has started', async () => {
		const { game, s } = await newGame({ rounds: 3 })
		await game.command(0, { a: 'opts', change: { rounds: 12 } })
		expect(s.opts.rounds).toBe(3)
	})

	it('a controller starts the game from the lobby', async () => {
		const { game, s } = lobbyGame()
		await game.command(1, { a: 'start' })
		expect([s.phase, s.turn, s.owner, s.actor]).toEqual(['guess', 0, 0, 0])
		expect(s.teams.map((team) => team.timeline.length)).toEqual([1, 1])
	})

	it('«start» does nothing once the game is under way', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		const timelines = s.teams.map((team) => [...team.timeline])
		await game.command(1, { a: 'start' })
		expect([s.phase, s.turn]).toEqual(['place', 0])
		expect(s.teams.map((team) => team.timeline)).toEqual(timelines)
	})
	it("a controller changes its own team's character, only in the lobby", async () => {
		const { game, s } = lobbyGame()
		const before = s.teams.map((team) => team.avatar)
		await game.command(1, { a: 'avatar' })
		expect(s.teams[0].avatar).toBe(before[0])
		expect(s.teams[1].avatar).not.toBe(before[1])
		const chosen = s.teams[1].avatar
		// However many taps, never the character another team already has
		for (let i = 0; i < AVATARS.length * 2; i++) {
			await game.command(1, { a: 'avatar' })
			expect(s.teams[1].avatar).not.toBe(s.teams[0].avatar)
		}
		await game.command(1, { a: 'start' })
		const started = s.teams[1].avatar
		await game.command(1, { a: 'avatar' })
		expect(s.teams[1].avatar).toBe(started)
		expect(chosen).not.toBe(before[1])
	})
})

describe('a tap that changes the turn or the score waits for the screen to settle', () => {
	/**
	 * Several people tap at once on a team's phones: whoever is a moment late must not land on the button
	 * that took the place of the one they meant. The wait counts on the screen, from the moment the
	 * situation changed, whichever phone sent the tap and however late its copy of the state arrived.
	 */
	const guarded = async (options: Partial<Options> = {}) => {
		let t = 0
		const clock = { now: () => t, at: (ms: number) => void (t = ms) }
		const { game, s } = await newGame({ aloud: true, steal: false, ...options }, 2, { now: clock.now, tapGuardMs: GUARD_MS })
		return { game, s, clock }
	}

	it('«Destapar» right after «¡Lo sé!» is ignored, and taken once the wait is over', async () => {
		const { game, s, clock } = await guarded()
		clock.at(10_000)
		await game.command(0, { a: 'know' })
		clock.at(10_000 + GUARD_MS - 1)
		await game.command(1, { a: 'uncover' })
		expect(s.guess?.answer).toBeUndefined()
		clock.at(10_000 + GUARD_MS)
		await game.command(1, { a: 'uncover' })
		expect(s.guess?.answer?.title).toBe(secret(game).title)
	})

	it('a verdict tapped right after the title is uncovered scores nothing', async () => {
		const { game, s, clock } = await guarded()
		clock.at(10_000)
		await game.command(0, { a: 'know' })
		clock.at(20_000)
		await game.command(1, { a: 'uncover' })
		clock.at(20_500) // a second phone of the rival team, still tapping for «Destapar»
		await game.command(1, { a: 'judge', v: 'wrong' })
		expect([s.phase, s.teams[0].score, s.guess?.answer?.title]).toEqual(['guess', 0, secret(game).title])
		clock.at(20_000 + GUARD_MS)
		await game.command(1, { a: 'judge', v: 'right' })
		expect([s.phase, s.actor]).toEqual(['place', 0])
	})

	it('«No lo sé» right after a steal does not throw the steal away', async () => {
		const { game, s, clock } = await guarded({ steal: true })
		clock.at(10_000)
		await game.command(1, { a: 'steal' })
		clock.at(10_300)
		await game.command(1, { a: 'giveup' })
		expect([s.phase, s.actor, s.kind, s.teams[1].score]).toEqual(['guess', 1, 'steal', 0])
	})

	it('«Última pista» right after «Más pista» is ignored, so the film keeps its value', async () => {
		const { game, s, clock } = await guarded({ zoom: true })
		clock.at(10_000)
		await game.command(0, { a: 'open' })
		clock.at(10_200)
		await game.command(0, { a: 'hint' })
		expect(s.guess?.worth).toBe(POINTS.opened)
	})

	it('«Colocar aquí» never waits: the team already chose the gap by aiming at it', async () => {
		const { game, s, clock } = await guarded({ aloud: false })
		clock.at(10_000)
		await game.command(0, rightGuess(game))
		expect(s.phase).toBe('place')
		clock.at(10_100)
		await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
		expect([s.phase, s.teams[0].score]).toEqual(['reveal', POINTS.clean + POINTS.placed])
	})

	it('«¡Lo sé!» and «¡Robo!» are races: they are never held back', async () => {
		const { game, s, clock } = await guarded({ steal: true })
		clock.at(10_000)
		await game.command(1, { a: 'steal' })
		clock.at(10_001)
		await game.command(1, { a: 'know' })
		expect([s.actor, s.kind, s.guess?.claimed]).toEqual([1, 'steal', true])
	})
})

describe('seeing the gap a team chose', () => {
	/** The gap's label on a team's line, as the controls show it («Antes de 1999») */
	const gapLabel = (game: Game, teamId: number, slot: number) => {
		const gap = lineItems(game.snap.teams[teamId].timeline).find((item) => 'slot' in item && item.slot === slot)
		return gap && 'label' in gap ? gap.label : ''
	}
	const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

	it('a wrong gap is named in the log, so the rebound team and the reveal see where it went', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		const slot = slotFor(game, 0, false)
		const label = lower(gapLabel(game, 0, slot))
		await game.command(0, { a: 'slot', i: slot })
		const line = `${s.teams[0].name} la pone ${label}: mal, ${POINTS.misplaced}.`
		expect([s.phase, s.kind, s.place?.msg, s.place?.tone]).toEqual(['place', 'lineRebound', line, 'bad'])
		await game.command(1, { a: 'slot', i: slotFor(game, 1, true) })
		expect(s.reveal?.log.map((l) => l.text)).toContain(line)
	})

	it('a right gap is named in the log too', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		const slot = slotFor(game, 0, true)
		const label = lower(gapLabel(game, 0, slot))
		await game.command(0, { a: 'slot', i: slot })
		expect(s.reveal?.log.at(-1)).toEqual({ text: `${s.teams[0].name} la pone ${label}: bien, +${POINTS.placed} y se la queda.`, tone: 'good' })
	})

	describe('the chosen gap stays on screen for a moment with its verdict', () => {
		const placing = async () => {
			const clock = manualClock()
			const game = await newGame({ steal: false }, 2, { sleep: clock.sleep, now: clock.now })
			await game.game.command(0, rightGuess(game.game))
			return { ...game, clock }
		}

		it.each([
			['right', true],
			['wrong', false],
		])('a %s gap: the line shows the verdict on it, then the game goes on', async (_, fits) => {
			const { game, s, clock } = await placing()
			const slot = slotFor(game, 0, fits)
			await game.command(0, { a: 'slot', i: slot })
			expect([s.phase, s.actor, s.kind, s.place?.result]).toEqual(['place', 0, 'turn', { slot, ok: fits }])
			expect(s.place?.aim).toBe(slot)
			expect([s.place?.msg, s.place?.tone]).toEqual([expect.stringMatching(fits ? /: bien, / : /: mal, /), fits ? 'good' : 'bad'])
			// Never the year before the reveal: a right card joins the line only once the verdict is over
			expect(s.teams[0].timeline).toHaveLength(1)
			expect(s.reveal).toBeUndefined()
			await clock.advance(PLACED_MS - 1)
			expect(s.phase).toBe('place')
			await clock.advance(1)
			expect([s.phase, s.actor, s.kind]).toEqual(fits ? ['reveal', 0, 'turn'] : ['place', 1, 'lineRebound'])
			expect(s.teams[0].timeline).toHaveLength(fits ? 2 : 1)
		})

		it.each<[string, Command]>([
			['another gap', { a: 'slot', i: 0 }],
			['«No lo sé»', { a: 'skip' }],
			['another aim', { a: 'aim', i: 0 }],
		])('ignores %s while the verdict shows', async (_, cmd) => {
			const { game, s, clock } = await placing()
			const slot = slotFor(game, 0, false)
			await game.command(0, { a: 'slot', i: slot })
			const score = s.teams[0].score
			await game.command(0, cmd)
			expect([s.teams[0].score, s.place?.result, s.place?.aim]).toEqual([score, { slot, ok: false }, slot])
			await clock.advance(PLACED_MS)
			expect([s.phase, s.actor, s.kind]).toEqual(['place', 1, 'lineRebound'])
		})

		it('a game ended during the verdict stays in the lobby', async () => {
			const { game, s, clock } = await placing()
			await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
			game.backToLobby()
			await clock.advance(PLACED_MS)
			expect([s.phase, s.reveal]).toEqual(['lobby', undefined])
		})

		it('a screen reloaded during the verdict carries on', async () => {
			const { game } = await placing()
			await game.command(0, { a: 'slot', i: slotFor(game, 0, true) })
			const again = new Game({ tmdb: demoTmdb, ...stillTime(), random: seeded(3), played: new Set(), onChange: () => {} }, 'TEST1')
			expect(await again.restore(JSON.parse(JSON.stringify(game.save())))).toBe(true)
			expect([again.snap.phase, again.snap.teams[0].timeline.length, again.snap.teams[0].score]).toEqual(['reveal', 2, POINTS.clean + POINTS.placed])
		})
	})

	it('the reveal lists every attempt: the line it was tried on, the gap and whether it fit', async () => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		const wrong = slotFor(game, 0, false)
		const ownLine = structuredClone(s.teams[0].timeline)
		await game.command(0, { a: 'slot', i: wrong })
		const right = slotFor(game, 1, true)
		const rivalLine = structuredClone(s.teams[1].timeline)
		await game.command(1, { a: 'slot', i: right })
		expect(s.phase).toBe('reveal')
		expect(s.reveal?.attempts).toEqual([
			{ team: 0, line: ownLine, slot: wrong, ok: false },
			{ team: 1, line: rivalLine, slot: right, ok: true },
		])
	})

	it.each([[null], ['x'], [0.5], [undefined], [-1], [9]])('ignores a gap that is not one the line offers (%j)', async (slot) => {
		const { game, s } = await newGame({ steal: false })
		await game.command(0, rightGuess(game))
		const line = structuredClone(s.teams[0].timeline)
		const score = s.teams[0].score
		await game.command(0, { a: 'slot', i: slot as unknown as number })
		expect([s.phase, s.actor, s.teams[0].score, s.place?.result, s.place?.aim]).toEqual(['place', 0, score, undefined, undefined])
		expect(s.teams[0].timeline).toEqual(line)
	})

	it('ignores a gap between two cards of the same year, which the line does not offer', async () => {
		const { game, s } = await newGame({ steal: false })
		s.teams[0].timeline = [
			{ year: 1990, title: 'A' },
			{ year: 1990, title: 'B' },
		]
		await game.command(0, rightGuess(game))
		const score = s.teams[0].score
		await game.command(0, { a: 'slot', i: 1 })
		expect([s.phase, s.actor, s.kind, s.teams[0].score, s.place?.result]).toEqual(['place', 0, 'turn', score, undefined])
	})

	it('«No lo sé» is an attempt with no gap', async () => {
		const { game, s } = await newGame({ steal: false, lineRebound: false })
		await game.command(0, rightGuess(game))
		const line = structuredClone(s.teams[0].timeline)
		await game.command(0, { a: 'skip' })
		expect(s.reveal?.attempts).toEqual([{ team: 0, line, slot: null, ok: false }])
	})
})

describe("the night's poster on the results screen", () => {
	/** Plays to the end; on the turns in `steals`, the rival steals the film (and places it, if `place`) */
	async function playNight(steals: { turn: number; place: boolean }[], deps: Partial<Deps> = {}, teams = 2) {
		const g = await newGame({ rounds: 2, rebound: false, lineRebound: false }, teams, deps)
		const { game, s } = g
		const titles: string[] = []
		for (let step = 0; s.phase !== 'end' && step < 200; step++) {
			if (s.phase === 'pass') await game.command(s.actor, { a: 'ready' })
			else if (s.phase === 'reveal') await game.command(s.owner, { a: 'next' })
			else {
				const phase = () => s.phase as Snapshot['phase'] // it changes under each command
				const steal = steals.find((x) => x.turn === s.turn)
				titles[s.turn] = secret(game).title
				if (steal && s.kind === 'turn' && s.phase === 'guess') {
					const thief = 1 - s.owner
					await game.command(thief, { a: 'steal' })
					expect([s.kind, s.actor]).toEqual(['steal', thief])
					await game.command(thief, rightGuess(game))
					await game.command(thief, steal.place ? { a: 'slot', i: slotFor(game, thief, true) } : { a: 'skip' })
				} else {
					await game.command(s.actor, { a: 'giveup' })
					if (phase() !== 'reveal' && phase() !== 'pass') await game.command(s.actor, { a: 'skip' })
				}
			}
		}
		expect(s.phase).toBe('end')
		return { ...g, titles }
	}

	it('exists only at the end, with the day and a design, and goes when another game starts', async () => {
		const { game, s, snapshots } = await playNight([], { today: () => '1 de enero de 2027' })
		expect(s.souvenir).toEqual({ design: expect.any(String), date: '1 de enero de 2027', cast: '' })
		expect(DESIGN_IDS).toContain(s.souvenir!.design)
		for (const snap of snapshots.filter((snap) => snap.phase !== 'end')) expect(snap.souvenir).toBeUndefined()
		await game.command(0, { a: 'again' })
		expect(s.souvenir).toBeUndefined()
	})

	it('remembers the steal that brought the most points, not the last one', async () => {
		const { s, titles } = await playNight([
			{ turn: 1, place: true },
			{ turn: 2, place: false },
		])
		expect(s.souvenir!.heist).toEqual({ thief: 0, from: 1, title: titles[1], points: POINTS.clean + POINTS.stolenPlaced })
	})

	it('a game restored halfway keeps its best steal', async () => {
		const { game, s } = await playNight([{ turn: 0, place: true }])
		const heist = s.souvenir!.heist
		expect(heist).toMatchObject({ thief: 1, from: 0 })
		expect(JSON.parse(JSON.stringify(game.save())).heist).toEqual(heist)
	})

	it('a new game forgets the last steal and keeps who plays', async () => {
		const { game } = await playNight([{ turn: 0, place: true }])
		await game.command(0, { a: 'cast', text: 'Ana y Luis' })
		await game.command(0, { a: 'again' })
		const saved = JSON.parse(JSON.stringify(game.save()))
		expect([saved.heist, saved.cast]).toEqual([undefined, 'Ana y Luis'])
	})

	it.each([
		['as it is typed, with the space before the next word', 'Ana, Luis ', 'Ana, Luis '],
		['on one line', ' Ana\n\nLuis', 'Ana Luis'],
		['no longer than the poster has room for', 'a'.repeat(500), 'a'.repeat(MAX_CAST)],
		['only text', { evil: true }, ''],
	])('any team writes who played, %s', async (_, text, cast) => {
		const { game, s } = await playNight([])
		await game.command(1, { a: 'cast', text: text as string })
		expect(s.souvenir!.cast).toBe(cast)
	})

	it('nobody writes who played before the end', async () => {
		const { game, s } = await newGame({}, 2)
		await game.command(0, { a: 'cast', text: 'Ana' })
		await game.command(0, { a: 'poster' })
		expect(s.souvenir).toBeUndefined()
		expect(JSON.parse(JSON.stringify(game.save())).cast).toBe('')
	})

	it('«Otro póster» goes through every design that suits the game and back to the first', async () => {
		const { game, s } = await playNight([])
		const first = s.souvenir!.design
		const seen = [first]
		for (let i = 0; i < DESIGN_IDS.length; i++) {
			await game.command(i % 2, { a: 'poster' })
			if (s.souvenir!.design === first) break
			seen.push(s.souvenir!.design)
		}
		expect(s.souvenir!.design).toBe(first)
		expect(seen.sort()).toEqual(DESIGN_IDS.filter((id) => id !== 'robo').sort()) // nobody stole
	})
})
