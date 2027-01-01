// Pinta una instantánea del juego. La misma interfaz sirve para la pantalla, los mandos y
// los espectadores: solo cambia qué controles se muestran, según a quién le toca actuar.
import qrcode from 'qrcode-generator'
import { type Announcement, announce } from './announce'
import { imageUrl } from './api'
import { CATEGORIES } from './categories'
import { characterSvg, IDLE_ACTS, type Mood, pickMood } from './characters'
import { CLUE_KINDS, CLUE_WEIGHTS, EMOJI_KICKERS, emojiCount, MAX_WEIGHT } from './clues'
import { CREDITS, type Credit, SOUND_CREDITS, SPECIAL_THANKS } from './credits'
import { INK_COLORS, INK_WIDTHS, MAX_BATCH, MAX_INK, MAX_STROKES, PAPER } from './drawing'
import { confetti, MOTION, replay } from './fx'
import { type Game, MAX_TEAMS, POINTS, POSTER_MS } from './game'
import { TapGuard } from './guard'
import { openGuide } from './guideView'
import { lineRows } from './lineRows'
import { attentionKey, padStep, stageCard, stakes, turnStage, tvLine } from './narrate'
import { PendingOptions } from './pendingOptions'
import { phoneStage } from './phoneCard'
import type { ChannelStatus } from './realtime'
import { paintScene, preloadScenes, sceneHtml } from './scenes/view'
import { isMuted, onSoundChange, playSound, setMuted, soundOn, unlockSound } from './sound'
import { createSouvenirView, type SouvenirActions } from './souvenirView'
import { arrowDirection } from './spatial'
import { beat, clockTicks, REVEAL_DONE } from './tempo'
import type { Clue, ClueKind, Command, Fx, LineItem, Options, PerformerSecret, Role, Snapshot, Stroke, Team, Tmdb, TrackInfo } from './types'

export interface UiContext {
	role: Role
	/** Equipo del mando; null en la pantalla y en un espectador */
	team: number | null
	act: (team: number, cmd: Command) => void
	search: Tmdb
	/** Solo en la pantalla: acciones de sala de espera y corrección del marcador */
	host?: Game
	/** Only on the screen, once it has an invite: the QR's link and the code to type, both with the invite */
	joinUrl?: string
	joinCode?: string
	/** Controllers and viewers: play for `team` instead, or go back to the team picker when none is given */
	changeTeam?: (team?: number) => void
	/** What the results screen sends to the server: a message for us, the poster by email */
	souvenir: SouvenirActions
	/** Only on the screen: close the room for everyone, then open a new lobby or go to the home screen */
	closeRoom?: (next: 'lobby' | 'home') => void
	/** Only on the screen, on every stage but prod: «Recargar la última versión» */
	reload?: () => void
}

/** How long a lightning or «Quiz» verdict stays on the TV: shorter than the reveal, so the pace holds */
const VERDICT_MS = 1600

const esc = (text: unknown) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
/** The smallest an announcement's headline gets while it shrinks to fit the TV */
const MIN_HEADLINE_PX = 28

const SKELETON = `
<header class="marquee" id="marquee"></header>
<button class="sound-hint" id="soundHint" data-ui="soundUnlock" hidden>🔇 Sin sonido: pulsa OK o toca aquí para activarlo</button>
<div class="layout" id="layout">
	<section class="stage">
		<div class="tv-head"><div class="turn-stage" id="turnStage"></div><p class="stakes tv-stakes" id="stakes"></p></div>
		<p class="tv-line" id="tvLine" role="status"></p>
		<div class="screen-box"><div class="screen closed" id="screen">
			<div class="img" id="img"></div>
			<div class="clue" id="clue" hidden></div>
			<div class="big-line" id="bigLine" hidden></div>
			<div class="trailer" id="trailer"></div>
			<div class="curtain left"></div><div class="curtain right"></div>
			<div class="leader" id="leader" hidden><b id="leaderName"></b><span id="leaderNumber"></span></div>
			<div class="burn" id="burn" hidden></div>
		</div><div class="phone-card" id="phoneCard" hidden></div><div class="timebar" id="timebar" hidden><i></i></div></div>
	</section>
	<aside class="side">
		<section class="seats" id="seats"></section>
		<section class="panel" id="controls"></section>
	</aside>
</div>
<section class="full" id="full" hidden></section>
<div class="floats" id="floats"></div>
<div class="flash" id="flash" hidden></div>
<div class="announce" id="announce" role="status" hidden></div>
<section class="act" id="act" hidden></section>
<div class="toasts" id="toasts" aria-live="polite"></div>`

const KICKER: Record<string, string> = {
	'guess:turn': 'Adivina',
	'guess:rebound': 'Rebote para',
	'guess:steal': 'Roba',
	'place:turn': 'Coloca',
	'place:stealLine': 'Coloca su robo',
	'place:lineRebound': 'Rebote de línea para',
	'reveal:turn': 'Turno de',
	'pass:turn': 'Le toca a',
	'loading:turn': 'Le toca a',
	'lightning:turn': 'Ronda relámpago',
}

export function createUi(root: HTMLElement, ctx: UiContext) {
	root.innerHTML = SKELETON
	root.classList.add(`role-${ctx.role}`)
	preloadScenes()
	const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!
	let snap: Snapshot | null = null
	let status: ChannelStatus = 'online'
	let lastFx = 0
	let lastFrame = 0
	let leaderRunning = false
	let trailerKey = ''
	let searchTimer = 0
	let searchSeq = 0
	const lastHtml = new Map<string, string>()
	/** Expresiones pasajeras tras un efecto (alegría, enfado…), por equipo */
	const flashes = new Map<number, { mood: Mood; until: number }>()
	const FLASH_MS = 2600

	const chr = (team: Team, mood: Mood) => characterSvg(team.avatar, team.color, mood)

	/** Cómo se siente un equipo ahora mismo, según lo que pasa en la partida */
	function moodOf(team: Team, s: Snapshot): Mood {
		const flash = flashes.get(team.id)
		if (flash && flash.until > Date.now()) return flash.mood
		const acting = team.id === s.actor
		// Semilla estable mientras dura la situación: la cara no cambia en cada repintado,
		// pero sí de un turno a otro y de un equipo a otro
		const seed = s.turn * 7 + team.id * 3
		if (s.phase === 'lobby') return pickMood('lobby', team.id)
		if (s.phase === 'end') {
			const best = Math.max(...s.teams.map((t) => t.score))
			return pickMood(team.score === best ? 'winner' : 'loser', team.id + team.score)
		}
		if (s.phase === 'loading' || s.phase === 'pass') return acting ? pickMood('eager', seed) : pickMood('waiting', seed)
		if (s.phase === 'guess' && s.guess) {
			if (!acting) {
				if (s.kind === 'steal' && team.id === s.owner) return pickMood('resentful', seed)
				return s.guess.stealable && team.steals > 0 ? pickMood('plotting', seed) : pickMood('waiting', seed)
			}
			if (leaderRunning || s.guess.hinting) return pickMood('nervous', seed)
			if (s.kind === 'steal') return pickMood('stealing', seed)
			if (s.kind === 'rebound') return pickMood('eager', seed)
			return s.guess.triesLeft < 2 ? pickMood('nervous', seed + 1) : pickMood('thinking', seed)
		}
		// A rebound on offer: every team but the one that missed is itching to press
		if (s.phase === 'rebound') return team.id === s.offer?.from ? pickMood('waiting', seed) : pickMood('eager', seed)
		if (s.phase === 'place') return acting ? (s.kind === 'lineRebound' ? pickMood('eager', seed) : pickMood('thinking', seed + 1)) : pickMood('waiting', seed + 2)
		return team.score < 0 ? pickMood('loser', seed) : pickMood('waiting', seed + 4)
	}

	function flash(teamId: number, mood: Mood) {
		flashes.set(teamId, { mood, until: Date.now() + FLASH_MS })
		setTimeout(() => snap && renderSeats(snap), FLASH_MS + 60)
	}

	/** Solo toca el DOM si el HTML cambia: así no se pierden el foco ni las animaciones */
	function setHtml(id: string, html: string) {
		if (lastHtml.get(id) === html) return false
		const target = $(id)
		const typing = target.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.keep === '1'
		if (typing) return false // se repinta al salir del campo (ver focusout)
		const focused = target.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
		lastHtml.set(id, html)
		target.innerHTML = html
		if (focused) refocus(target, focused)
		return true
	}

	/**
	 * After a repaint, focus goes back to the new copy of the control that had it, so a TV remote stays
	 * where it was instead of jumping to the top of the page. A toggle's value flips when pressed, so
	 * without an exact twin the same setting will do.
	 */
	function refocus(within: HTMLElement, old: HTMLElement) {
		const d = old.dataset
		// Quoted attribute values, not CSS.escape: some older TV browsers don't have it
		const quote = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`
		const attrs = (keys: string[]) =>
			keys
				.filter((k) => d[k] != null)
				.map((k) => `[data-${k}=${quote(d[k]!)}]`)
				.join('')
		const exact = attrs(['ui', 'act', 'team', 'opt', 'value', 'i', 'kind', 'step'])
		const loose = attrs(['ui', 'act', 'team', 'opt'])
		const find = (selector: string) => (selector ? within.querySelector<HTMLElement>(selector) : null)
		const twin = find(exact) ?? find(loose) ?? find(old.id ? `[id=${quote(old.id)}]` : '')
		twin?.focus({ preventScroll: true })
	}
	/** The TV starts the start screen on «Jugar», so one OK plays, and the settings on their first row
	/** The TV starts each lobby step on its main button, so OK on the remote goes on */
	function focusLobbyStep() {
		if (ctx.role !== 'host') return
		const main = root.querySelector<HTMLElement>(lobbyStep === 'start' ? '[data-ui="start"]' : '[data-ui="weight"]')
		main?.focus({ preventScroll: true })
	}

	/** ¿Puede este dispositivo actuar por ese equipo? La pantalla actúa por los equipos sin mando. */
	const mine = (team: Team) => (ctx.role === 'pad' ? ctx.team === team.id : ctx.role === 'host' ? team.pads === 0 : false)

	// ── Cabecera ────────────────────────────────────────────────────────────────

	/**
	 * The TV asks before ending a game or leaving to the home screen: one stray press must not throw
	 * away everyone's scores or close the room. In the page, not a browser dialog, so a remote can answer it.
	 */
	let confirming: 'end' | 'home' | null = null
	/** A phone's «ⓘ» details under the header: the room, the settings, the connection, the version */
	let infoOpen = false

	function hostMenuHtml(inGame: boolean) {
		if (!ctx.host) return ''
		if (confirming === 'end') {
			return `<span class="confirm-end">¿Terminar la partida? Se pierden los puntos y se abre una sala nueva.
			<button class="primary small" data-ui="endGameYes">Sí, terminar</button><button class="ghost small" data-ui="confirmNo">Seguir jugando</button></span>`
		}
		if (confirming === 'home') {
			return `<span class="confirm-end">¿Salir al inicio? Se cierra la sala${inGame ? ' y se pierden los puntos' : ''}.
			<button class="primary small" data-ui="homeYes">Sí, salir</button><button class="ghost small" data-ui="confirmNo">${inGame ? 'Seguir jugando' : 'Quedarse'}</button></span>`
		}
		return `${inGame ? '<button class="ghost small" data-ui="endGame">Terminar partida</button>' : ''}
			<button class="ghost small" data-ui="home">Salir al inicio</button>
			${inGame && ctx.reload ? '<button class="ghost small" data-ui="reload">Recargar la última versión</button>' : ''}`
	}

	/** What the phone leaves out to fit one screen, for whoever wants to check it */
	function padInfoHtml(s: Snapshot, me: Team | null) {
		const o = s.opts
		const rows: [string, string][] = [
			['Sala', `<b>${esc(s.room)}</b>`],
			['Vuestro equipo', me ? esc(me.name) : '—'],
			['Escena', `${s.turn + 1} de ${o.rounds * s.teams.length} · ${o.rounds} rondas por equipo`],
			['Respuesta', o.aloud ? 'En voz alta' : 'Escribir el título'],
			['Tiempo para responder', o.answerTime ? `${o.answerTime} s` : 'Sin límite'],
			['Robos', o.steal ? `${o.stealsPerTeam} por equipo` : 'Sin robos'],
			['Conexión', status === 'online' ? 'Conectado' : 'Sin conexión'],
			['Versión', esc(document.getElementById('buildVersion')?.textContent || 'local')],
		]
		return `<dl class="pad-info">${rows.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('')}</dl>`
	}

	/**
	 * The TV says so when it can't play sound: a browser only allows it after a tap or a key press on the
	 * page, and a TV that reloaded mid-game, or whose game a phone started, may have had none. Trying here
	 * works where the browser remembers an earlier gesture; where not, the first OK or tap unlocks it.
	 */
	function renderSoundHint(s: Snapshot) {
		const blocked = ctx.role === 'host' && s.phase !== 'lobby' && s.phase !== 'end' && !isMuted() && !soundOn()
		if (blocked) unlockSound()
		$('soundHint').hidden = !blocked
	}
	onSoundChange(() => {
		if (snap) renderSoundHint(snap)
	})

	function renderMarquee(s: Snapshot) {
		const actor = s.teams[s.actor]
		const inGame = s.phase !== 'lobby' && s.phase !== 'end'
		const myTurn = ctx.role === 'pad' && inGame && ctx.team === s.actor
		const kicker = myTurn ? '¡Os toca!' : (KICKER[`${s.phase}:${s.kind}`] ?? '')
		const me = ctx.role === 'pad' && ctx.team != null ? s.teams[ctx.team] : null
		const round = inGame ? `<span class="round">Ronda ${Math.floor(s.turn / s.teams.length) + 1} de ${s.opts.rounds}</span>` : ''
		if (!inGame && confirming === 'end') confirming = null
		const info = ctx.role === 'pad' && inGame
		setHtml(
			'marquee',
			`
			<img class="brand" src="/logo.svg" alt="Robaplanos">
			${
				s.phase === 'rebound'
					? '<div class="turn"><span class="kicker">¡Rebote!</span><span class="who">¿Quién lo pide?</span></div>'
					: inGame && actor
						? `<div class="turn${myTurn ? ' mine' : ''}"><span class="kicker">${esc(kicker)}</span><span class="who"><span class="ava">${chr(actor, moodOf(actor, s))}</span>${esc(actor.name)}</span></div>`
						: '<div class="turn"></div>'
			}
			<div class="meta">
				${me ? `<span class="me" style="--c:${me.color}">${esc(me.name)}</span>` : ''}
				${round}<span class="room">Sala <b>${esc(s.room)}</b></span>
				<span class="dot ${status}" title="${status === 'online' ? 'Conectado' : 'Sin conexión'}"></span>
				${info ? `<button class="ghost small info-btn" data-ui="info" aria-expanded="${infoOpen}" aria-label="Más detalles" title="Más detalles">${infoOpen ? '✕' : 'i'}</button>` : ''}
				${ctx.changeTeam ? `<button class="ghost small" data-ui="changeTeam">${ctx.role === 'viewer' ? 'Elegir equipo' : 'Cambiar de equipo'}</button>` : ''}
				${ctx.role === 'host' && s.phase === 'lobby' ? '<button class="ghost small" data-ui="guide" data-guide-open>¿Cómo se juega?</button>' : ''}
				${ctx.role === 'host' ? `<button class="ghost small" data-ui="sound">${isMuted() ? 'Activar sonido' : 'Silenciar'}</button>` : ''}
				${ctx.role === 'host' && 'requestFullscreen' in document.documentElement ? '<button class="ghost small" data-ui="fullscreen">Pantalla completa</button>' : ''}
				${hostMenuHtml(inGame)}
			</div>
			${info && infoOpen ? padInfoHtml(s, me) : ''}`,
		)
	}

	// ── Escenario ───────────────────────────────────────────────────────────────

	async function runLeader() {
		leaderRunning = true
		// The curtain says which game is about to start: a poster, a song, a drawing…
		const kind = snap?.clue?.kind ?? 'frame'
		$('leaderName').textContent = CLUE_KINDS.find((k) => k.id === kind)?.name ?? ''
		$('leader').hidden = false
		if (ctx.role === 'host') playSound('reel')
		for (const n of [3, 2, 1]) {
			$('leaderNumber').textContent = String(n)
			if (ctx.role === 'host') playSound('tick')
			await wait(330)
		}
		$('leader').hidden = true
		leaderRunning = false
		if (snap) {
			renderSeats(snap)
			renderMarquee(snap)
		}
		if (snap && snap.phase !== 'loading' && snap.phase !== 'pass') $('screen').classList.remove('closed')
	}

	const POSTER_SECONDS = POSTER_MS / 1000
	/** How long one cover takes to lift; the same as `tileOff` in style.css */
	const TILE_LIFT_SECONDS = 0.5

	/** Covers that lift one by one, in an order every screen agrees on because it comes from the poster's path */
	/**
	 * Where the zoom-out starts, picked from the poster's path so every screen zooms on the same spot.
	 * In the middle band, away from the edges where a poster puts its credits and the detail is often bare.
	 */
	function zoomFocus(path: string) {
		const seed = [...path].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7)
		return `${30 + (seed % 41)}% ${25 + ((seed >>> 8) % 41)}%`
	}

	function tilesHtml(path: string) {
		const COUNT = 35
		let seed = [...path].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7)
		const order = Array.from({ length: COUNT }, (_, i) => i)
		for (let i = COUNT - 1; i > 0; i--) {
			seed = (seed * 1664525 + 1013904223) >>> 0
			const j = seed % (i + 1)
			;[order[i], order[j]] = [order[j], order[i]]
		}
		// The last tile lifts when the reveal is done (see REVEAL_DONE), half a second before it has gone
		const spread = POSTER_SECONDS * REVEAL_DONE - TILE_LIFT_SECONDS
		return `<div class="tiles">${order.map((rank) => `<i style="--d:${((rank / (COUNT - 1)) * spread).toFixed(2)}s"></i>`).join('')}</div>`
	}

	/** The letter on each option, so the room can say «la B» across the sofa */
	const LETTERS = ['A', 'B', 'C', 'D']

	/**
	 * On the screen: the question big, the film it is about above it, A–D below, and who has answered.
	 * On a phone's card (`phone`) only the film and the question: the options are its buttons below,
	 * and the picture goes with them.
	 */
	function lightningStageHtml(s: Snapshot, phone = false) {
		const l = s.lightning!
		if (l.done) {
			const rows = s.teams
				.map(
					(team) =>
						`<li style="--c:${team.color}"><b>${esc(team.name)}</b><span>${l.done!.right[team.id] ?? 0} ${l.done!.right[team.id] === 1 ? 'acierto' : 'aciertos'}${l.done!.bonus === team.id ? ' · +1 más aciertos' : ''}${l.done!.fastest === team.id ? ' · +1 más rápidos' : ''}${l.done!.perfect ? ' · +1 ¡pleno!' : ''}</span></li>`,
				)
				.join('')
			return `<div class="blitz"><p class="clue-kind">Ronda relámpago</p><p class="blitz-q">Fin de la ronda</p><ul class="blitz-score">${rows}</ul></div>`
		}
		const q = l.question
		const film = q.film ? `<div class="blitz-film">${q.film.poster ? `<img alt="" src="${esc(imageUrl(q.film.poster, 'w185'))}">` : ''}<b>${esc(q.film.title)}</b></div>` : ''
		// On the reveal each team's character pops in on the option it chose, one by one (`--i` staggers them),
		// and only then is the answer coloured: the CSS delays it, so the room sees who chose what first
		const pickers = (i: number) =>
			s.teams
				.filter((team) => l.reveal?.picks?.[team.id] === i)
				.map((team) => `<i class="blitz-chip${l.reveal!.right.includes(team.id) ? ' hit' : ''}" style="--i:${team.id}" title="${esc(team.name)}">${chr(team, 'happy')}</i>`)
				.join('')
		const options = q.options
			.map((option, i) => {
				const state = l.reveal ? (i === l.reveal.answer ? ' right' : ' dim') : ''
				const chips = l.reveal ? `<span class="blitz-chips">${pickers(i)}</span>` : ''
				return `<li class="blitz-opt${state}"><span>${LETTERS[i]}</span>${esc(option)}${chips}</li>`
			})
			.join('')
		const teams = s.teams
			.map((team) => {
				const mark = l.reveal ? (l.reveal.right.includes(team.id) ? '✓' : '✗') : l.answered.includes(team.id) ? '●' : '…'
				return `<span class="blitz-team" style="--c:${team.color}">${esc(team.name)} ${mark}</span>`
			})
			.join('')
		// A frame shows big, as on a turn; a face as a portrait
		const picture = q.image ? `<img class="blitz-img ${q.image.shape}" alt="" src="${esc(imageUrl(q.image.path, q.image.shape === 'frame' ? 'w1280' : 'h632'))}">` : ''
		// A quote shows the line as dubbed, the original smaller below
		const quote = q.quote ? `<blockquote class="blitz-quote">«${esc(q.quote.line)}»${q.quote.original ? `<small>${esc(q.quote.original)}</small>` : ''}</blockquote>` : ''
		if (phone) return `<div class="blitz"><p class="clue-kind">Ronda relámpago · ${l.index + 1}/${l.total}</p>${film}<p class="blitz-q">${esc(q.text)}</p>${hintHtml(q.hint)}${quote}</div>`
		return `<div class="blitz"><p class="clue-kind">Ronda relámpago · ${l.index + 1}/${l.total}</p>${film}${picture}<p class="blitz-q">${esc(q.text)}</p>${hintHtml(q.hint)}${quote}<ol class="blitz-options${l.reveal ? ' revealing' : ''}">${options}</ol><p class="blitz-teams">${teams}</p></div>`
	}

	/** Under a year question: one event of that year, on the TV and on the phones */
	const hintHtml = (hint?: string) => (hint ? `<p class="blitz-hint">Pista: ese año ${esc(hint)}</p>` : '')

	/** On a phone (and on the screen for teams without one): A–D to tap, then how it went */
	function lightningControlsHtml(s: Snapshot) {
		return lightningAnswersHtml(s) + lightningNextHtml(s)
	}

	/**
	 * After an answer and on the summary: «Siguiente» for whoever has read it, with the bar of the wait
	 * that would press it anyway. From any team playing here, in solo and in a group alike.
	 */
	function lightningNextHtml(s: Snapshot) {
		const l = s.lightning!
		if (!l.reveal && !l.done) return ''
		const team = ctx.role === 'pad' ? (ctx.team ?? null) : (s.teams.find(mine)?.id ?? (ctx.role === 'host' ? 0 : null))
		if (team == null) return ''
		const auto = autoPress(s)
		const label = l.done ? 'Seguir jugando' : l.index + 1 < l.total ? 'Siguiente' : 'Ver resumen'
		return actButton(team, 'next', label, `primary wide${auto.cls}`, `${auto.button} data-at="lightning"`)
	}

	/** A team's answer buttons, one per option: the lightning round's and a «Quiz» turn's are the same */
	function picksHtml(team: number, options: string[], attrs = '') {
		return `<div class="blitz-picks">${options.map((option, i) => actButton(team, 'pick', `<b>${LETTERS[i]}</b> ${esc(option)}`, 'blitz-pick', `data-i="${i}" ${attrs}`)).join('')}</div>`
	}

	function lightningAnswersHtml(s: Snapshot) {
		const l = s.lightning!
		const playing = ctx.role === 'pad' ? s.teams.filter((team) => team.id === ctx.team) : s.teams.filter(mine)
		if (!playing.length) return '<p class="muted">Ronda relámpago: los equipos responden en sus móviles.</p>'
		// A phone's card above already shows the summary
		if (l.done) return ctx.role === 'pad' ? '' : `<p class="status">Fin de la ronda relámpago.</p>`
		return playing
			.map((team) => {
				const label = playing.length > 1 || ctx.role === 'host' ? `<p class="blitz-who" style="color:${team.color}">${esc(team.name)}</p>` : ''
				if (l.reveal) {
					const right = l.reveal.right.includes(team.id)
					// A small copy of the TV's reveal: this team's pick marked, then the answer coloured
					const pick = l.reveal.picks?.[team.id]
					const options = l.question.options
						.map((option, i) => `<li class="blitz-opt${i === l.reveal!.answer ? ' right' : ' dim'}${i === pick ? ' mine' : ''}"><span>${LETTERS[i]}</span>${esc(option)}</li>`)
						.join('')
					return `${label}<ol class="blitz-options mini revealing">${options}</ol><p class="${right ? 'good' : 'bad'}">${right ? '¡Acierto! +1' : `Era la ${LETTERS[l.reveal.answer]}: ${esc(l.question.options[l.reveal.answer])}`}</p>`
				}
				if (l.answered.includes(team.id)) return `${label}<p class="status">Respuesta enviada</p>`
				// Small on a phone too, for whoever sits far from the TV
				const picture =
					ctx.role === 'pad' && l.question.image ? `<img class="blitz-pad-img" alt="" src="${esc(imageUrl(l.question.image.path, l.question.image.shape === 'frame' ? 'w780' : 'w185'))}">` : ''
				// On a phone the hint is in the card above, with the question
				return `${label}${picture}${ctx.role === 'pad' ? '' : hintHtml(l.question.hint)}${picksHtml(team.id, l.question.options)}`
			})
			.join('')
	}

	/** A clue as the screen shows it; on a phone's card (`phone`) a «Quiz» question leaves its options to the buttons */
	function clueHtml(clue: Clue, phone = false) {
		// An «Emojis» clue says what its emojis draw, the title or the plot (older snapshots have no variant)
		const name = clue.kind === 'emoji' ? (EMOJI_KICKERS[clue.variant] ?? EMOJI_KICKERS.plot) : CLUE_KINDS.find((kind) => kind.id === clue.kind)?.name
		if (clue.kind === 'scene') return sceneHtml(esc(name ?? ''))
		const kicker = `<p class="clue-kind">${esc(name ?? '')}</p>`
		if (clue.kind === 'poster') {
			const src = esc(imageUrl(clue.path, 'w780'))
			if (!clue.effect) return `${kicker}<div class="clue-poster blur-${clue.blur}"><img alt="" src="${src}"></div>`
			// Timed: the same markup for the whole turn; the reveal runs as animations synced to the clock
			const cover = clue.effect === 'tiles' ? tilesHtml(clue.path) : clue.effect === 'spotlight' ? '<div class="spot"></div>' : ''
			const focus = clue.effect === 'zoom' ? ` style="transform-origin: ${zoomFocus(clue.path)}"` : ''
			return `${kicker}<div class="clue-poster timed fx-${clue.effect} blur-${clue.blur}"><img alt="" src="${src}"${focus}>${cover}</div>`
		}
		if (clue.kind === 'cast') {
			const person = (p: { name: string; photo?: string; voice?: boolean }) =>
				`<li>${p.photo ? `<img alt="" src="${esc(imageUrl(p.photo, 'w185'))}">` : '<span class="no-photo"></span>'}${p.voice ? '<small class="voice">Voz</small>' : ''}<b>${esc(p.name)}</b></li>`
			return `${kicker}<ul class="clue-cast" data-count="${clue.people.length}">${clue.people.map(person).join('')}</ul>`
		}
		if (clue.kind === 'draw' || clue.kind === 'mime') {
			const draw = clue.kind === 'draw'
			// The paper only once someone draws; its lines are painted on it apart (`paintInk`), so this markup stays put
			if (draw && clue.acting) return `${kicker}<div class="ink-box"><canvas class="ink-view" data-ratio="${clue.ratio ?? 0.75}"></canvas></div>`
			const wait = draw ? '¿Quién dibuja? Que lo pulse en su móvil' : '¿Quién hace la mímica? Que lo pulse en su móvil'
			return `${kicker}<p class="clue-act" aria-hidden="true">${draw ? '✏️' : '🎭'}</p><p class="clue-extra"><span>${clue.acting ? 'Sin hablar ni hacer ruidos' : wait}</span></p>`
		}
		if (clue.kind === 'quiz') {
			// Like a lightning question: the film above, A–D below, the right one lit once it is answered
			const poster = clue.film.poster ? `<img alt="" src="${esc(imageUrl(clue.film.poster, 'w185'))}">` : ''
			if (phone) return `${kicker}<div class="blitz blitz-quiz"><p class="blitz-film">${poster}${esc(clue.film.title)}</p><p class="clue-text">${esc(clue.text)}</p></div>`
			const options = clue.options.map((option, i) => `<li class="blitz-opt${clue.answer == null ? '' : i === clue.answer ? ' right' : ' dim'}"><span>${LETTERS[i]}</span>${esc(option)}</li>`).join('')
			return `${kicker}<div class="blitz blitz-quiz"><p class="blitz-film">${poster}${esc(clue.film.title)}</p><p class="clue-text">${esc(clue.text)}</p><ol class="blitz-options${clue.answer == null ? '' : ' revealing'}">${options}</ol></div>`
		}
		const extra = clue.extra.length ? `<p class="clue-extra">${clue.extra.map((line) => `<span>${esc(line)}</span>`).join('')}</p>` : ''
		if (clue.kind === 'characters') {
			return `${kicker}<ul class="clue-characters">${clue.names.map((name) => `<li>${esc(name)}</li>`).join('')}</ul>${extra}`
		}
		if (clue.kind === 'curiosities') return `${kicker}<ul class="clue-curiosities">${clue.texts.map((text) => `<li>${esc(text)}</li>`).join('')}</ul>${extra}`
		if (clue.kind === 'emoji') return `${kicker}<p class="clue-emojis" aria-label="Emojis" style="--n:${emojiCount(clue.emojis)}">${esc(clue.emojis)}</p>${extra}`
		if (clue.kind === 'soundtrack') {
			// Apple's terms for iTunes previews: say who provides it
			return `${kicker}<p class="clue-music" aria-hidden="true">🎵</p>${extra}<p class="clue-credit">Vista previa cortesía de ${esc(clue.audio.by)}</p>`
		}
		return `${kicker}<p class="clue-text clue-${clue.kind}">${esc(clue.text)}</p>${extra}`
	}

	// ── Clocks ──────────────────────────────────────────────────────────────────

	/** A local estimate of one of the screen's clocks: the last elapsed time it sent, plus what has passed since */
	function localClock() {
		let key = ''
		let base = 0
		let since = 0
		let running = false
		return {
			now: () => base + (running ? performance.now() - since : 0),
			isRunning: () => running,
			/** Takes the screen's latest reading; true when it changed. The heartbeat repeats the same one. */
			update(turn: number, clock: (Snapshot['unveil'] & { id?: number }) | undefined) {
				// The id tells a new clock from the last one, even when it starts on the same numbers
				const next = clock ? `${turn}:${clock.id ?? ''}:${clock.total}:${clock.elapsed}:${clock.running}` : ''
				if (next === key) return false
				key = next
				base = clock?.elapsed ?? 0
				since = performance.now()
				running = !!clock?.running
				return true
			},
		}
	}

	const unveilClock = localClock()
	const answerClock = localClock()
	let tickTimer = 0
	let clockBeats = 0

	/**
	 * Lines the poster's reveal and the time bar up with the screen's clocks, and pauses them when
	 * someone stops a clock. Only when a clock changes, so animations aren't pulled back.
	 */
	function syncClocks(s: Snapshot) {
		const unveil = s.unveil
		if (unveilClock.update(s.turn, unveil)) {
			const box = $('clue')
			if (unveil) {
				box.style.setProperty('--elapsed', `${-unveil.elapsed}ms`)
				box.style.setProperty('--clock', unveil.running ? 'running' : 'paused')
				// Restart the animations so they read the new delay
				for (const el of box.querySelectorAll('.timed img, .timed .spot, .tiles i')) replay(el, 'go')
			}
		}
		const timer = s.timer
		const wasRunning = answerClock.isRunning()
		if (answerClock.update(s.turn, timer)) {
			const bar = $('timebar')
			bar.hidden = !timer
			if (timer) {
				bar.style.setProperty('--total', `${timer.total}ms`)
				bar.style.setProperty('--elapsed', `${-timer.elapsed}ms`)
				bar.style.setProperty('--clock', timer.running ? 'running' : 'paused')
				replay(bar.firstElementChild, 'go')
			}
			// A tick rings when a clock starts or resumes; a resync mid-run keeps the cadence
			if (ctx.role === 'host') scheduleTick(timer, !wasRunning)
		}
	}

	/** Tension under the clock: a clock's tic-tac that speeds up as time runs out, an alarm at the very end */
	function scheduleTick(timer: Snapshot['timer'], ring = true) {
		clearTimeout(tickTimer)
		if (!timer?.running) return
		const left = timer.total - answerClock.now()
		if (left <= 0) return
		const { gap, alarm } = beat(left, timer.total)
		// The beat count alternates the clock's «tic» and «tac»
		if (ring && snap && clockTicks(snap)) playSound(alarm ? 'alarm' : 'clock', ++clockBeats)
		tickTimer = window.setTimeout(() => scheduleTick(snap?.timer), gap)
	}

	function renderStage(s: Snapshot, previous: Snapshot | null) {
		const screen = $('screen')
		const img = $('img')
		// Coming back from a rebound offer is the same film: no curtain, no countdown
		const enteringGuess = s.phase === 'guess' && previous?.phase !== 'guess' && previous?.phase !== 'place' && previous?.phase !== 'rebound'
		if (ctx.role === 'host' && s.phase === 'pass' && previous && previous.phase !== 'pass') playSound('clapper')
		if (s.phase === 'loading' || s.phase === 'pass') screen.classList.add('closed')
		else if (enteringGuess && MOTION && previous) void runLeader()
		else if (!leaderRunning) screen.classList.remove('closed')

		if (s.frame && s.frame.n !== lastFrame) {
			lastFrame = s.frame.n
			img.style.backgroundImage = `url("${imageUrl(s.frame.path, 'w1280')}")`
			img.style.backgroundSize = s.frame.zoomed ? '260%' : 'cover'
			img.style.backgroundPosition = s.frame.zoomed ? s.frame.pos : 'center'
			replay(img, 'in')
		}
		if (!s.frame) {
			img.style.backgroundImage = 'none'
			lastFrame = 0
		}

		// On the TV, placing the card is its own stage: the screen becomes the placing team's timeline
		const bigLine = $('bigLine')
		const bigLineMarkup = ctx.role !== 'pad' && s.phase === 'place' && s.place ? bigLineHtml(s) : ''
		if (bigLine.dataset.html !== bigLineMarkup) {
			bigLine.dataset.html = bigLineMarkup
			bigLine.innerHTML = bigLineMarkup
		}
		bigLine.hidden = !bigLineMarkup

		const clue = $('clue')
		// The lightning round's question takes the clue's place on the screen
		const clueMarkup = s.phase === 'lightning' && s.lightning ? lightningStageHtml(s) : s.clue ? clueHtml(s.clue) : ''
		// Repainting only on change keeps the poster from flickering on every heartbeat
		if (clue.dataset.html !== clueMarkup) {
			clue.dataset.html = clueMarkup
			clue.innerHTML = clueMarkup
		}
		clue.hidden = !clueMarkup
		if (ctx.role === 'pad') renderPhoneCard(s)
		if (s.clue?.kind === 'scene') void paintScene(clue, s.clue)
		paintInk(s)
		syncClocks(s)

		const key = s.trailer ? `${s.trailer.key}:${s.trailer.start}` : ''
		if (key !== trailerKey) {
			trailerKey = key
			// Sin sonido y recortado: el recorte tapa el título que YouTube pinta sobre el vídeo
			$('trailer').innerHTML = s.trailer
				? `<iframe title="Pista de vídeo" allow="autoplay; encrypted-media" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.trailer.key)}?autoplay=1&mute=1&controls=0&disablekb=1&playsinline=1&rel=0&iv_load_policy=3&start=${s.trailer.start}"></iframe>`
				: ''
		}
	}

	/** A phone swaps the TV's 16:9 copy for a card that wraps when the stage is words (see `phoneStage`) */
	function renderPhoneCard(s: Snapshot) {
		const stage = phoneStage(s)
		const card = $('phoneCard')
		const markup = stage !== 'card' ? '' : s.phase === 'lightning' && s.lightning ? lightningStageHtml(s, true) : s.clue ? clueHtml(s.clue, true) : ''
		if (card.dataset.html !== markup) {
			card.dataset.html = markup
			card.innerHTML = markup
		}
		card.hidden = !markup
		$('screen').hidden = stage !== 'screen'
	}

	// ── Butacas (marcador)──────────────────────────────────────────────────────

	function renderSeats(s: Snapshot) {
		const html = s.teams
			.map((team) => {
				const pips = s.opts.steal
					? `<span class="pips" title="Robos que le quedan">${'<i class="on"></i>'.repeat(team.steals)}${'<i></i>'.repeat(Math.max(0, s.opts.stealsPerTeam - team.steals))}</span>`
					: ''
				const adjust = (delta: number, label: string) =>
					ctx.host
						? `<button class="adjust" data-ui="adjust" data-team="${team.id}" data-delta="${delta}" aria-label="${delta > 0 ? 'Sumar' : 'Quitar'} un punto a ${esc(team.name)}">${label}</button>`
						: ''
				return `<div class="seat${team.id === s.actor && s.phase !== 'end' ? ' on' : ''}" data-seat="${team.id}" style="--c:${team.color}">
				<div class="token">${chr(team, moodOf(team, s))}</div>
				<div class="who"><b>${esc(team.name)}</b><small>${team.timeline.length} en su línea${team.pads ? ` · ${team.pads} mando${team.pads > 1 ? 's' : ''}` : ''}</small>${pips}</div>
				${adjust(-1, '−')}<strong class="score">${team.score}</strong>${adjust(1, '+')}
			</div>`
			})
			.join('')
		setHtml('seats', html)
	}

	// ── Controles ───────────────────────────────────────────────────────────────

	const tapGuard = new TapGuard()

	/** A button that does not take taps yet looks it: dim, and coming up to full as its wait runs out */
	function showGuarded() {
		const now = performance.now()
		for (const button of root.querySelectorAll<HTMLElement>('#controls button[data-act]')) {
			const left = tapGuard.left(button.dataset.act ?? '', button.dataset.team ?? '', now)
			if (!left) continue
			button.classList.add('arming')
			button.style.setProperty('--arming', `${Math.round(left)}ms`)
		}
	}

	const actButton = (team: number, act: string, label: string, cls = 'ghost', extra = '') => `<button class="${cls}" data-act="${act}" data-team="${team}" ${extra}>${label}</button>`

	/** A rebound up for grabs: one big button for each team this device plays for, except the one that missed */
	function offerHtml(s: Snapshot) {
		const offer = s.offer
		if (!offer) return ''
		const what =
			offer.kind === 'rebound'
				? `El primero que lo pida tiene un intento por ${POINTS.rebound} puntos.`
				: `El primero que lo pida la coloca en su línea: +${POINTS.placed} si encaja, y fallar no resta.`
		const buttons = s.teams
			.filter((team) => team.id !== offer.from && mine(team))
			.map(
				(team) =>
					`<button class="steal" data-act="rebound" data-team="${team.id}" style="--c:${team.color}"><b>¡Rebote!</b><small>${ctx.role === 'host' ? esc(team.name) : 'Pedidlo antes que nadie'}</small></button>`,
			)
			.join('')
		return `<p class="status">Rebote en juego${offer.title ? `: «${esc(offer.title)}»` : ''}.</p><p class="muted">${what}</p>${buttons ? `<div class="steals">${buttons}</div>` : ''}`
	}

	function stealButtons(s: Snapshot) {
		if (!s.guess?.stealable) return ''
		return s.teams
			.filter((team) => team.id !== s.actor && team.steals > 0 && mine(team))
			.map(
				(team) =>
					`<button class="steal" data-act="steal" data-team="${team.id}" style="--c:${team.color}"><b>¡Robo!</b><small>${ctx.role === 'host' ? `${esc(team.name)} · ` : ''}${team.steals === 1 ? 'queda 1' : `quedan ${team.steals}`} · ${POINTS.stealPenalty} si falláis</small></button>`,
			)
			.join('')
	}

	/**
	 * The rival this device judges for: a phone's own team. The TV only stands in when no rival has
	 * a phone, so the people with a phone in hand are the ones who judge. Alone, the team itself.
	 */
	function judgeTeam(s: Snapshot): Team | undefined {
		const rivals = s.teams.length === 1 ? s.teams : s.teams.filter((team) => team.id !== s.actor)
		if (ctx.role === 'host' && rivals.some((team) => team.pads > 0)) return undefined
		return rivals.find((team) => mine(team))
	}

	/** The title in the film's own language, small, under the title: half the room may know it by that one */
	const akaHtml = (original: string | undefined) => (original ? `<p class="aka">Título original: ${esc(original)}</p>` : '')

	/** Voice mode after «¡Lo sé!»: the same on every device, with the buttons only where a rival can use them */
	function claimedHtml(s: Snapshot) {
		const g = s.guess!
		const actor = s.teams[s.actor]
		const judge = judgeTeam(s)
		const who = `<b style="color:${actor.color}">${esc(actor.name)}</b>`
		if (!g.answer) {
			return `<p class="status">¡${who} lo sabe! Que lo diga en voz alta.</p>
				${judge ? actButton(judge.id, 'uncover', 'Destapar', 'primary wide') : '<p class="muted">Cuando lo hayan dicho, un rival destapa la respuesta.</p>'}`
		}
		// Whoever answered, naming another film of the saga is worth the saga point
		const sagaButton = g.answer.saga && judge ? actButton(judge.id, 'judge', 'Solo la saga', 'ghost', 'data-v="saga"') : ''
		return `<p class="answer">${esc(g.answer.title)}</p>${akaHtml(g.answer.original)}${g.answer.saga ? `<p class="muted">Saga: ${esc(g.answer.saga)}</p>` : ''}
			${
				judge
					? `<p>¿Lo ha dicho bien ${who}?</p><div class="row">${actButton(judge.id, 'judge', 'Acertó', 'primary', 'data-v="right"')}${sagaButton}${actButton(judge.id, 'judge', 'Falló', 'ghost', 'data-v="wrong"')}</div>`
					: `<p class="muted">Un rival decide si ${who} lo ha dicho bien.</p>`
			}`
	}

	function guessHtml(s: Snapshot) {
		const g = s.guess!
		const actor = s.teams[s.actor]
		if (s.opts.aloud && g.claimed) return `${claimedHtml(s)}<p class="msg" id="msg"></p>`
		const steals = stealButtons(s)
		if (!mine(actor)) {
			const where = actor.pads && ctx.role !== 'pad' ? ' desde su mando' : ''
			return `<p class="status">${s.kind === 'steal' ? 'Roba' : 'Responde'} <b style="color:${actor.color}">${esc(actor.name)}</b>${where}.</p><p class="msg" id="msg"></p>${steals ? `<div class="steals">${steals}</div>` : ''}`
		}
		const t = actor.id
		const busy = g.hinting ? 'disabled' : ''
		// Against the clock, the button to stop it is the biggest thing on the phone
		// Aloud, «¡Lo sé!» stops any clock; typing, «¡Para!» only freezes the hidden poster's reveal
		const stop = !s.timer?.running
			? ''
			: s.opts.aloud
				? actButton(t, 'know', '¡Lo sé! ¡Para!', 'primary wide stop', busy)
				: s.unveil?.running
					? actButton(t, 'know', '¡Para!', 'primary wide stop', busy)
					: ''
		// «Dibújala» and «Mímica» start with one of the team taking the performance on their own phone
		const act = s.clue?.kind === 'draw' || s.clue?.kind === 'mime' ? s.clue : undefined
		if (act && !act.acting && s.kind === 'turn' && ctx.role === 'pad') {
			const draw = act.kind === 'draw'
			return `${actButton(t, 'perform', draw ? 'Dibujo yo' : 'Actúo yo', 'primary wide')}<p class="muted">Verás el título en tu móvil: que no lo vea nadie más.</p>
				<p class="msg" id="msg"></p><div class="row">${actButton(t, 'giveup', 'No lo sé', 'ghost')}</div>${steals ? `<div class="steals">${steals}</div>` : ''}`
		}
		// A «Quiz» turn is answered with an option, not a title
		const quiz = s.clue?.kind === 'quiz' ? s.clue : undefined
		const options = quiz && picksHtml(t, quiz.options, busy)
		const typing =
			options ||
			`<label>¿Qué película es?<input id="guess" type="text" autocomplete="off" placeholder="Escribe el título y elige de la lista" data-team="${t}" ${busy}></label><ul class="sugg" id="sugg"></ul>`
		// Aloud too: the options are picked, never said and judged (see `quizAnswered`)
		const body = quiz ? options : s.opts.aloud ? `<p>Si lo sabéis, pulsad y decidlo en voz alta.</p>${stop || actButton(t, 'know', '¡Lo sé!', 'primary wide', busy)}` : `${stop}${typing}`
		const helps = `${g.canOpen ? actButton(t, 'open', s.clue ? 'Más pista' : 'Abrir plano') : ''}${g.canHint ? actButton(t, 'hint', s.clue ? 'Última pista' : '¡A la moviola!') : ''}${actButton(t, 'giveup', s.kind === 'turn' ? 'No lo sé' : 'Paso', 'ghost', busy)}`
		return `${body}<p class="msg" id="msg"></p><div class="row">${helps}</div>${steals ? `<div class="steals">${steals}</div>` : ''}`
	}

	function placeHtml(s: Snapshot) {
		const p = s.place!
		const actor = s.teams[s.actor]
		const can = mine(actor)
		const aimed = p.line.find((item) => 'slot' in item && item.slot === p.aim)
		// Nobody can guess any more, so the room may know which film it was; the year is still to place
		const placeTitle = p.title ? `<p class="place-title">«${esc(p.title)}»</p>${trackHtml(s.solution?.track)}` : ''
		const aimLabel = aimed && 'label' in aimed ? aimed.label : ''
		// Just placed: the gap shows its verdict for a moment, on every screen, and takes no more taps
		const verdict = p.result ? (p.result.ok ? 'ok' : 'ko') : ''
		const verdictMark = p.result ? (p.result.ok ? '✓' : '✗') : '?'
		if (!can || p.result) {
			// The whole line at a glance, with the gap the team is pointing at and the years either side of it lit
			const aimedAt = p.line.findIndex((item) => 'slot' in item && item.slot === p.aim)
			const row = p.line
				.map((item, i) =>
					'card' in item
						? `<div class="chip${aimedAt >= 0 && Math.abs(i - aimedAt) === 1 ? ' near' : ''}"><b>${item.card.year}</b><small>${esc(item.card.title)}</small></div>`
						: `<div class="mark${item.slot === p.aim ? ` aimed ${verdict}` : ''}">${item.slot === p.aim ? `<i>${verdictMark}</i>` : ''}</div>`,
				)
				.join('')
			const who = p.result ? '' : `<p class="muted">Coloca <b style="color:${actor.color}">${esc(actor.name)}</b>${actor.pads && ctx.role !== 'pad' ? ' desde su mando' : ''}.</p>`
			return `${placeTitle}<p class="${p.tone}">${esc(p.msg)}</p>
				${who}
				${aimLabel ? `<p class="aim-label ${verdict}" style="--c:${actor.color}">${p.result ? `${verdictMark} ${esc(aimLabel)}` : `¿${esc(aimLabel)}?`}</p>` : ''}
				<div class="line-row" style="--c:${actor.color}">${row}</div>`
		}
		const line = p.line
			.map((item) =>
				'card' in item
					? `<div class="card"><span class="year">${item.card.year}</span><span>${esc(item.card.title)}</span></div>`
					: `<button class="slot${item.slot === p.aim ? ' aimed' : ''}" data-act="aim" data-team="${actor.id}" data-i="${item.slot}" aria-pressed="${item.slot === p.aim}">${esc(item.label)}</button>`,
			)
			.join('')
		const confirm =
			p.aim != null
				? actButton(actor.id, 'slot', 'Colocar aquí', 'primary wide', `data-i="${p.aim}"`)
				: '<p class="muted">Tocad un hueco para elegirlo; la pantalla lo enseña a todos antes de colocar.</p>'
		// «No lo sé» above the line, away from the gaps, so a tap meant for a gap never skips the card.
		// `data-line`: whose line this is, so a repaint keeps its scroll only for the same line
		return `${placeTitle}<p class="${p.tone}">${esc(p.msg)}</p>
			<p class="muted">${esc(p.help)}</p>
			<div class="row">${actButton(actor.id, 'skip', 'No lo sé', 'ghost')}</div>
			<div class="strip" data-line="${s.turn}:${s.kind}:${actor.id}" style="--c:${actor.color}">${line}</div>
			${confirm}`
	}

	/**
	 * The placing team's timeline across the whole TV screen, for the room to argue over from the sofa:
	 * big years, the gap the team is pointing at, and its verdict once placed. The title is public from
	 * the placement on (`place.title`); the year never shows before the reveal.
	 */
	function bigLineHtml(s: Snapshot) {
		const p = s.place!
		const actor = s.teams[s.actor]
		const verdict = p.result ? (p.result.ok ? ' ok' : ' ko') : ''
		const mark = p.result ? (p.result.ok ? '✓' : '✗') : '?'
		// A long line goes on two or three rows, so the years keep a size that reads (see lineRows.ts)
		const rows = lineRows(p.line)
		const perRow = Math.max(1, ...rows.map((row) => row.filter((item) => 'card' in item).length))
		const rowHtml = (row: LineItem[]) =>
			row
				.map((item) =>
					'card' in item
						? `<div class="big-chip"><b>${item.card.year}</b><small>${esc(item.card.title)}</small></div>`
						: `<div class="big-gap${item.slot === p.aim ? ` aimed${verdict}` : ''}">${item.slot === p.aim ? `<i>${mark}</i>` : ''}</div>`,
				)
				.join('')
		const what = p.title ? `«${esc(p.title)}»` : 'la película'
		return `<div class="big-line-in" style="--c:${actor.color};--per:${perRow};--rows:${rows.length}">
			<p class="big-line-title">¿Dónde va ${what}?</p>
			<div class="big-rows">${rows.map((row) => `<div class="big-row">${rowHtml(row)}</div>`).join('')}</div>
			<p class="big-line-who">Coloca <b>${esc(actor.name)}</b></p>
		</div>`
	}

	/**
	 * In the reveal, each team's try at placing the card: its line with the card where it belongs, and
	 * where the team put it when that was wrong. The year is public by now.
	 */
	function attemptsHtml(s: Snapshot) {
		const r = s.reveal!
		return (r.attempts ?? [])
			.map((attempt) => {
				const team = s.teams[attempt.team]
				if (!team) return ''
				const belongs = attempt.ok && attempt.slot != null ? attempt.slot : attempt.line.filter((card) => card.year <= r.year).length
				const chip = (year: number, title: string, cls = '') => `<div class="chip${cls}"><b>${year}</b><small>${esc(title)}</small></div>`
				const items: string[] = []
				for (let i = 0; i <= attempt.line.length; i++) {
					if (!attempt.ok && attempt.slot === i) items.push('<div class="mark aimed ko"><i>✗</i></div>')
					if (i === belongs) items.push(chip(r.year, r.title, attempt.ok ? ' new ok' : ' new'))
					const card = attempt.line[i]
					if (card) items.push(chip(card.year, card.title))
				}
				const said = attempt.slot == null ? 'no la colocó' : attempt.ok ? 'la colocó bien' : 'la puso en ✗; su sitio es el resaltado'
				return `<div class="attempt"><p class="muted"><b style="color:${team.color}">${esc(team.name)}</b> ${said}</p>
					<div class="line-row" style="--c:${team.color}">${items.join('')}</div></div>`
			})
			.join('')
	}

	/**
	 * While the reveal's or the clapperboard's button is about to press itself: a bar fills the button,
	 * and anyone playing here can stop it with «¡Esperad!». Once stopped, only the button goes on.
	 */
	function autoPress(s: Snapshot) {
		const auto = s.autoPress
		const counting = auto?.paused === false
		// The TV asks for the team in turn; a phone for its own team
		const team = ctx.role === 'pad' ? ctx.team : ctx.role === 'host' ? s.owner : null
		const canWait = counting && team != null
		return {
			/** Goes on the button that will press itself */
			button: counting ? `style="--auto:${auto.total}ms"` : '',
			cls: counting ? ' auto' : '',
			wait: canWait ? `<div class="row">${actButton(team, 'wait', '¡Esperad!', 'ghost')}</div>` : '',
		}
	}

	/** A soundtrack turn's track once its question is over: name, artist and the album's cover */
	function trackHtml(track: TrackInfo | undefined) {
		if (!track) return ''
		const cover = track.artwork ? `<img alt="" src="${esc(track.artwork)}">` : ''
		return `<p class="track">${cover}<span>«${esc(track.title)}» · ${esc(track.artist)}${track.album ? `<small>${esc(track.album)}</small>` : ''}</span></p>`
	}

	/** «Era esta película»: nobody guessed it, so the room sees the film before the team in turn places it */
	function answerHtml(s: Snapshot) {
		const a = s.solution
		if (!a) return ''
		const owner = s.teams[s.owner]
		const canGo = ctx.role === 'host' || mine(owner)
		const auto = autoPress(s)
		return `<div class="reveal">${a.poster ? `<img alt="" src="${imageUrl(a.poster, 'w185')}">` : ''}
			<div><p class="muted">Era esta película</p><h2>${esc(a.title)}</h2>${akaHtml(a.original)}${trackHtml(a.track)}</div></div>
			${canGo ? actButton(owner.id, 'next', 'Continuar', `primary wide${auto.cls}`, `${auto.button} data-at="answer"`) : ''}
			${auto.wait}`
	}

	function revealHtml(s: Snapshot) {
		const r = s.reveal!
		const owner = s.teams[s.owner]
		const canNext = ctx.role === 'host' || mine(owner)
		const auto = autoPress(s)
		return `<div class="reveal">${r.poster ? `<img alt="" src="${imageUrl(r.poster, 'w185')}">` : ''}
			<div><h2>${esc(r.title)}</h2>${akaHtml(r.original)}<p class="muted">Estrenada en ${r.year}${r.saga ? ` · ${esc(r.saga)}` : ''}</p>
			${r.log.map((line) => `<p class="${line.tone}">${esc(line.text)}</p>`).join('')}</div></div>
			${attemptsHtml(s)}
			${canNext ? actButton(owner.id, 'next', r.last ? 'Ver resultado' : 'Siguiente turno', `primary wide${auto.cls}`, `${auto.button} data-at="reveal"`) : ''}
			${auto.wait}`
	}

	function passHtml(s: Snapshot) {
		const actor = s.teams[s.actor]
		const auto = autoPress(s)
		return `<div class="clap"><div class="clap-top"></div><div class="clap-body"><small>Escena ${s.turn + 1} · le toca a</small><strong style="color:${actor.color}">${esc(actor.name)}</strong></div></div>
			${mine(actor) ? actButton(actor.id, 'ready', '¡Acción!', `primary wide${auto.cls}`, auto.button) : `<p class="status">${s.autoPress?.paused === false ? `${esc(actor.name)} empieza en un momento…` : `Esperando a que ${esc(actor.name)} diga acción…`}</p>`}
			${auto.wait}`
	}

	/**
	 * The phone's timeline scrolls in its own box, and every tap on a gap repaints it: without this it
	 * would jump back to the top, away from the gap just chosen. Then the chosen gap is kept in view.
	 */
	function keepStripScroll(before: { line?: string; top: number } | null) {
		const strip = root.querySelector<HTMLElement>('#controls .strip')
		if (!strip) return
		if (before && before.line === strip.dataset.line) strip.scrollTop = before.top
		const aimed = strip.querySelector<HTMLElement>('.aimed')
		if (!aimed) return
		const box = strip.getBoundingClientRect()
		const gap = aimed.getBoundingClientRect()
		if (gap.top < box.top) strip.scrollTop -= box.top - gap.top
		else if (gap.bottom > box.bottom) strip.scrollTop += gap.bottom - box.bottom
	}

	function renderControls(s: Snapshot) {
		let html = ''
		if (s.error) html = `<p class="bad">${esc(s.error)}</p>${ctx.role === 'host' ? actButton(s.actor, 'ready', 'Reintentar', 'primary wide') : ''}`
		else if (s.phase === 'loading') html = '<div class="loading"><div class="reel"></div><p class="muted">Preparando la película…</p></div>'
		else if (s.phase === 'guess') html = guessHtml(s)
		else if (s.phase === 'rebound') html = offerHtml(s)
		else if (s.phase === 'answer') html = answerHtml(s)
		else if (s.phase === 'place') html = placeHtml(s)
		else if (s.phase === 'reveal') html = revealHtml(s)
		else if (s.phase === 'pass') html = passHtml(s)
		else if (s.phase === 'lightning') html = lightningControlsHtml(s)
		// On a phone, the first thing to read is what your team should do now
		const step = ctx.role === 'pad' && !s.error ? padStep(s, ctx.team) : null
		if (step) html = `<p class="step ${step.tone}">${esc(step.text)}</p>${html}`
		// What the move in play is worth, so the whole team knows what it is going for
		const stake = ctx.role === 'pad' && !s.error ? stakes(s, ctx.team) : null
		if (stake) html = `<p class="stakes">${esc(stake)}</p>${html}`
		tapGuard.shown(html, performance.now())
		const strip = root.querySelector<HTMLElement>('#controls .strip')
		const stripScroll = strip ? { line: strip.dataset.line, top: strip.scrollTop } : null
		const repainted = setHtml('controls', html)
		if (repainted) keepStripScroll(stripScroll)
		if (repainted) showGuarded()
		const msg = root.querySelector('#msg')
		if (msg) msg.textContent = s.guess?.msg ?? ''
		if (repainted && ctx.role !== 'viewer') root.querySelector<HTMLInputElement>('#guess:not([disabled])')?.focus({ preventScroll: true })
	}

	// ── Sala de espera y final ──────────────────────────────────────────────────

	/**
	 * The game's settings as rows of big buttons, never dropdowns: a TV remote moves along buttons and
	 * presses them, while a dropdown opens a tiny native list that is hard to read and to use from the sofa.
	 */
	function optionsHtml(o: Options) {
		const pressed = (on: boolean) => `aria-pressed="${on}"`
		const choice = (key: keyof Options, label: string, options: [string | number | boolean, string][]) =>
			`<div class="opt" role="group" aria-label="${label}"><span class="opt-label">${label}</span><div class="seg">${options
				.map(([value, text]) => `<button class="pick" data-ui="opt" data-opt="${key}" data-value="${value}" ${pressed(String(o[key]) === String(value))}>${text}</button>`)
				.join('')}</div></div>`
		// Missing counts as on for «Sin cortos»: a game saved before the option existed leaves shorts out too
		const isOn = (key: keyof Options) => (key === 'noShorts' ? o[key] !== false : !!o[key])
		const toggle = (key: keyof Options, label: string) => `<button class="pick" data-ui="opt" data-opt="${key}" data-value="${!isOn(key)}" ${pressed(isOn(key))}>${label}</button>`
		// The steal switch and how many: one row, «Sin robo» or a number
		const steals = `<div class="opt" role="group" aria-label="Robos por equipo"><span class="opt-label">Robos por equipo</span><div class="seg">
			<button class="pick" data-ui="steals" data-value="off" ${pressed(!o.steal)}>Sin robo</button>
			${[1, 2, 3].map((n) => `<button class="pick" data-ui="steals" data-value="${n}" ${pressed(o.steal && o.stealsPerTeam === n)}>${n}</button>`).join('')}</div></div>`
		return `<div class="config">
			<div class="config-weights">
				<p class="opt-title">Qué se adivina<small>← → peso · OK sí o no</small></p>
				${weightsHtml(o)}
			</div>
			<div class="config-picks">
				<p class="opt-title">Categorías<small>se mezclan las que elijas</small></p>
				<div class="picks">${CATEGORIES.map((c, i) => `<button class="pick" data-ui="cat" data-i="${i}" ${pressed(o.cats.includes(i))}>${esc(c.name)}</button>`).join('')}</div>
			</div>
			<div class="config-opts">
				${choice('rounds', 'Rondas por equipo', [
					[5, '5'],
					[8, '8'],
					[12, '12'],
				])}
				${choice('answerTime', 'Tiempo para responder', [
					[20, '20 s'],
					[30, '30 s'],
					[45, '45 s'],
					[0, 'Sin límite'],
				])}
				${choice('aloud', 'Respuesta', [
					[true, 'En voz alta'],
					[false, 'Escribir el título'],
				])}
				${choice('zoom', 'Dificultad', [
					[true, 'Recorte ampliado'],
					[false, 'Fotograma completo'],
				])}
				${choice('depth', 'Películas', [
					[15, 'Muy conocidas'],
					[50, 'Conocidas'],
					[150, 'Para cinéfilos'],
				])}
				${choice('trailer', 'Pista de 5 segundos', [
					[false, 'Ráfaga de fotogramas'],
					[true, 'Trozo del tráiler'],
				])}
				${lightningOption(o)}
				${steals}
				<div class="opt" role="group" aria-label="Reglas"><span class="opt-label">Reglas</span><div class="seg">
					${toggle('rebound', 'Rebote de película')}${toggle('lineRebound', 'Rebote de línea')}${toggle('noShorts', 'Sin cortos')}</div></div>
			</div>
		</div>`
	}

	/**
	 * The weight a kind had before it was turned off, to bring back when it is turned on again. Only on
	 * this screen: after a reload an off kind comes back at its default.
	 */
	const keptWeights = new Map<ClueKind, number>()
	const shownWeight = (o: Options, kind: ClueKind) => o.weights[kind] || keptWeights.get(kind) || CLUE_WEIGHTS[kind]

	/**
	 * One row per clue kind, a single control each, made for a remote: left and right change the weight
	 * (1 to `MAX_WEIGHT`), OK turns the kind on or off. Off is weight 0 for the game, while the row keeps
	 * the number it will come back with, dimmed. The last kind on can't be turned off, so a game always
	 * has something to guess from. With a mouse or a finger, the ‹ and › inside the row step the weight.
	 */
	function weightsHtml(o: Options) {
		const isDefault = CLUE_KINDS.every((kind) => o.weights[kind.id] === CLUE_WEIGHTS[kind.id])
		const rows = CLUE_KINDS.map((kind) => {
			const on = o.weights[kind.id] > 0
			const weight = shownWeight(o, kind.id)
			return `<button class="weight${on ? '' : ' off'}" data-ui="weight" data-kind="${kind.id}" role="switch" aria-checked="${on}" aria-label="${esc(kind.name)}: ${on ? `peso ${weight}` : 'apagado'}">
				<span class="weight-name">${esc(kind.name)}</span>
				<span class="weight-steps"><span class="weight-step" data-delta="-1" aria-hidden="true">‹</span><b class="weight-value">${weight}</b><span class="weight-step" data-delta="1" aria-hidden="true">›</span></span>
				<span class="weight-state">${on ? 'Sí' : 'No'}</span>
			</button>`
		}).join('')
		return `<div class="weights">${rows}</div>
			<button class="ghost" data-ui="resetWeights"${isDefault ? ' disabled' : ''}>Restablecer valores por defecto</button>`
	}

	/**
	 * A change to the settings: the screen makes it itself, a team's controller asks the screen for it
	 * (the screen checks it, see `phoneOptions`). Viewers have no settings to change.
	 */
	function setOptions(change: Partial<Options>) {
		if (ctx.host) return ctx.host.setOptions(change)
		if (ctx.role !== 'pad' || ctx.team == null || !snap) return
		// The phone shows the change at once and builds the next one on it (see `pendingOptions.ts`)
		pendingOpts.change(snap.opts, change, performance.now())
		ctx.act(ctx.team, { a: 'opts', change })
		setHtml('full', lobbyHtml(snap))
	}

	const pendingOpts = new PendingOptions()
	/** The settings as this device should draw them: on a controller, with its own changes still on their way */
	const lobbyOpts = (s: Snapshot) => (ctx.host ? s.opts : pendingOpts.current(s.opts, performance.now()))

	/** Steps a kind's weight by `delta`, within 1 to `MAX_WEIGHT`; an off kind keeps it for when it comes back */
	function stepWeight(o: Options, kind: ClueKind, delta: number) {
		const weight = Math.min(MAX_WEIGHT, Math.max(1, shownWeight(o, kind) + delta))
		if (o.weights[kind] > 0) setOptions({ weights: { ...o.weights, [kind]: weight } })
		else {
			keptWeights.set(kind, weight)
			if (snap) setHtml('full', lobbyHtml(snap))
		}
	}

	/** OK on a row: off keeps the weight to bring back; on brings it back. Never the last kind on. */
	function toggleWeight(o: Options, kind: ClueKind) {
		const weight = o.weights[kind]
		if (weight > 0) {
			if (CLUE_KINDS.filter((k) => o.weights[k.id] > 0).length === 1) return
			keptWeights.set(kind, weight)
			return setOptions({ weights: { ...o.weights, [kind]: 0 } })
		}
		setOptions({ weights: { ...o.weights, [kind]: shownWeight(o, kind) } })
		keptWeights.delete(kind)
	}

	/** The settings in a few lines, for the start screen: what a game with no changes will be */
	function summaryHtml(o: Options) {
		const kinds = CLUE_KINDS.filter((kind) => o.weights[kind.id] > 0)
			.map((kind) => `${esc(kind.name)} ${o.weights[kind.id]}`)
			.join(' · ')
		const cats = o.cats
			.map((i) => CATEGORIES[i]?.name)
			.filter(Boolean)
			.map(esc)
			.join(', ')
		const time = o.answerTime ? `${o.answerTime} s para responder` : 'sin límite de tiempo'
		const rules = [
			o.aloud ? 'en voz alta' : 'escribiendo el título',
			time,
			o.steal ? `${o.stealsPerTeam} robo${o.stealsPerTeam > 1 ? 's' : ''} por equipo` : 'sin robo',
			o.lightning ? `relámpago cada ${o.lightning} rondas` : 'sin ronda relámpago',
		]
		return `<dl class="summary">
			<dt>Rondas</dt><dd>${o.rounds} por equipo · ${rules.join(' · ')}</dd>
			<dt>Categorías</dt><dd>${cats || 'Todas'}</dd>
			<dt>Qué se adivina</dt><dd>${kinds}</dd>
		</dl>`
	}

	/** «Ronda relámpago: Sí / No», and how often only when it is on, so switching it off is plain to see */
	function lightningOption(o: Options) {
		const every = o.lightning ?? 0
		const button = (value: number, text: string, on: boolean) => `<button class="pick" data-ui="opt" data-opt="lightning" data-value="${value}" aria-pressed="${on}">${text}</button>`
		const onOff = `<div class="opt" role="group" aria-label="Ronda relámpago"><span class="opt-label">Ronda relámpago</span><div class="seg">${button(every || 2, 'Sí', every > 0)}${button(0, 'No', every === 0)}</div></div>`
		if (!every) return onOff
		return `${onOff}<div class="opt" role="group" aria-label="Cada cuántas rondas"><span class="opt-label">Cada cuántas rondas</span><div class="seg">${button(2, 'Cada 2', every === 2)}${button(3, 'Cada 3', every === 3)}</div></div>`
	}

	function qrSvg(url: string) {
		const qr = qrcode(0, 'M')
		qr.addData(url)
		qr.make()
		return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true })
	}

	/** The lobby opens on the start screen, so one OK plays; «Editar partida» opens every setting */
	let lobbyStep: 'start' | 'config' = 'start'

	function lobbyHtml(s: Snapshot) {
		const teams = s.teams
			.map(
				(team) => `<div class="seat" style="--c:${team.color}">
				${ctx.host ? `<button class="token" data-ui="avatar" data-team="${team.id}" title="Cambiar personaje">${chr(team, 'happy')}</button>` : `<div class="token">${chr(team, 'happy')}</div>`}
				${ctx.host ? `<input class="name" data-keep="1" data-ui="name" data-team="${team.id}" value="${esc(team.name)}" maxlength="28" aria-label="Nombre del equipo">` : `<div class="who"><b>${esc(team.name)}</b></div>`}
				<small>${team.pads ? `${team.pads} mando${team.pads > 1 ? 's' : ''}` : 'sin mando'}</small>
			</div>`,
			)
			.join('')
		if (!ctx.host) {
			const me = ctx.team != null ? s.teams[ctx.team] : null
			// A controller names its own team here; `data-keep` stops a repaint from eating the typing
			// and picks its character: each tap on it brings the next one
			const naming = me
				? `<div class="team-me" style="--c:${me.color}">
				<button class="token" data-ui="avatar" data-team="${me.id}" title="Cambiar personaje" aria-label="Cambiar personaje">${chr(me, 'happy')}</button>
				<label class="team-name">El nombre de vuestro equipo
				<input class="name" data-keep="1" data-ui="name" data-team="${me.id}" value="${esc(me.name)}" maxlength="28"></label></div>
				<p class="muted team-me-hint">Tocad el personaje para cambiarlo.</p>`
				: ''
			// The other teams are buttons: one tap moves this phone there, for whoever picked the wrong one
			const others = ctx.changeTeam
				? s.teams
						.filter((team) => team.id !== me?.id)
						.map(
							(team) => `<button class="seat switch" data-ui="switchTeam" data-team="${team.id}" style="--c:${team.color}">
				<span class="token">${chr(team, 'happy')}</span><span class="who"><b>${esc(team.name)}</b><small>Tocad para ${me ? 'cambiaros' : 'jugar'} aquí</small></span></button>`,
						)
						.join('')
				: ''
			// A team's controller can set up and start the game too: easier with a phone in hand than a remote
			if (me && ctx.role === 'pad' && lobbyStep === 'config') {
				return `<div class="panel pad-config">
					<div class="config-head"><h2>Editar partida</h2><button class="primary" data-ui="step" data-step="start">Listo</button></div>
					${optionsHtml(lobbyOpts(s))}
					${s.error ? `<p class="bad">${esc(s.error)}</p>` : ''}
				</div>`
			}
			const setup =
				me && ctx.role === 'pad'
					? `${summaryHtml(lobbyOpts(s))}
				<div class="row play-row">${actButton(me.id, 'start', 'Jugar', 'primary big')}<button class="ghost big" data-ui="step" data-step="config">Editar partida</button></div>
				${s.error ? `<p class="bad">${esc(s.error)}</p>` : ''}`
					: ''
			return `<div class="panel"><h2>Sala ${esc(s.room)}</h2>
				<p>${me ? `Sois <b style="color:${me.color}">${esc(me.name)}</b>. ` : ''}${setup ? 'Pulsad «Jugar» aquí o en la pantalla cuando estéis todos.' : 'Esperando a que empiece la partida en la pantalla…'}</p>
				${naming}
				${setup}
				${others ? `<p class="muted">${me ? '¿No es vuestro equipo?' : 'Para jugar, elegid equipo:'}</p><div class="seats">${others}</div>` : `<div class="seats">${teams}</div>`}</div>`
		}
		// The full settings are a screen of their own, so the start screen stays one look and one OK
		if (lobbyStep === 'config') {
			return `<div class="lobby one-step">
				<div class="panel">
					<div class="config-head"><h2>Editar partida</h2><button class="primary big" data-ui="step" data-step="start">Listo</button></div>
					${optionsHtml(s.opts)}
					${playedHtml(ctx.host.playedCount)}
					${s.error ? `<p class="bad">${esc(s.error)}</p>` : ''}
				</div>
			</div>`
		}
		return `<div class="lobby">
			<div class="panel join">
				<h2>Unirse con el móvil</h2>
				<div class="qr">${ctx.joinUrl ? qrSvg(ctx.joinUrl) : ''}</div>
				<p class="code">${esc(ctx.joinCode ?? s.room)}</p>
				<p class="muted">Escanead el QR o entrad en <b>${esc((ctx.joinUrl ?? '').replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</b> y escribid este código. Cambia cada pocos minutos. Cada móvil elige ser mando de un equipo o espectador.</p>
				<p class="muted">Los equipos sin mando juegan desde esta pantalla.</p>
			</div>
			<div class="panel">
				<h2>La partida</h2>
				${summaryHtml(s.opts)}
				<div class="row play-row"><button class="primary big" data-ui="start">Jugar</button>
				<button class="ghost big" data-ui="step" data-step="config">Editar partida</button></div>
				<h2>Equipos</h2>
				<div class="seats">${teams}</div>
				<div class="row">
					<button class="ghost" data-ui="addTeam"${s.teams.length >= MAX_TEAMS ? ' disabled' : ''}>Añadir equipo</button>
					<button class="ghost" data-ui="removeTeam"${s.teams.length <= 1 ? ' disabled' : ''}>Quitar el último</button>
					<button class="ghost" data-ui="solo"${s.teams.length === 1 ? ' disabled' : ''}>Modo solitario</button>
				</div>
				${s.teams.length === 1 ? '<p class="muted">Modo solitario: juegas tú solo contra tu récord. Sin robos ni rebotes; tú destapas y dices si acertaste.</p>' : ''}
				<p class="muted">Cada equipo puede cambiar su nombre desde su mando.</p>
				${s.error ? `<p class="bad">${esc(s.error)}</p>` : ''}
			</div>
		</div>`
	}

	function playedHtml(count: number) {
		if (!count) return ''
		const movies = count === 1 ? '1 película' : `${count} películas`
		return `<p class="muted">Ya se han jugado ${movies} en esta pantalla: no se repiten mientras queden otras.
			<button class="ghost small" data-ui="forget">Olvidar películas jugadas</button></p>`
	}

	/**
	 * The results screen's souvenir. The TV gives its orders only when no team has a phone: with phones it
	 * just shows the poster they change.
	 */
	const souvenir = createSouvenirView(root, (s) => (ctx.role === 'pad' ? ctx.team : ctx.host && s.teams.every((t) => !t.pads) ? s.teams[0].id : null), ctx.act, ctx.souvenir)
	const device = ctx.host ? 'tv' : 'phone'

	/** Whether this screen has unfolded «Todas las preguntas»; a new game folds it again */
	let questionsOpen = false

	/** Every question of the game in play order (each turn, each lightning question): what it was, the right answer and how each team did */
	function questionsHtml(s: Snapshot) {
		if (!s.played?.length) return ''
		const items = s.played.map((q) => {
			const results = q.results.length
				? q.results
						.map(({ team, ok, points }) => {
							const t = s.teams[team]
							const mark = ok === true ? '✓' : ok === false ? '✗' : '–'
							const tone = ok === true ? 'ok' : ok === false ? 'ko' : 'none'
							const pts = ok === null && !points ? 'sin responder' : points > 0 ? `+${points}` : String(points)
							return `<span class="played-result ${tone}" style="--c:${t?.color ?? 'var(--amber)'}">${mark} ${esc(t?.name ?? '')} · ${pts}</span>`
						})
						.join('')
				: '<span class="muted">Nadie la acertó</span>'
			const shown = (q.shown ?? []).map((text) => `<p class="played-sub">${esc(text)}</p>`).join('')
			return `<li><p class="played-kind">${esc(q.kind)}</p><p class="played-text">${esc(q.text)}</p>${shown}<p>Respuesta: <b>${esc(q.answer)}</b></p><div class="played-results">${results}</div></li>`
		})
		// Folded by default: the night is about the poster and the scores, the list is there for whoever asks
		const toggle = `<button class="ghost wide" data-ui="questions" aria-expanded="${questionsOpen}">${questionsOpen ? 'Ocultar las preguntas' : `Ver todas las preguntas (${items.length})`}</button>`
		return `<div class="played">${toggle}${questionsOpen ? `<ol class="played-list">${items.join('')}</ol>` : ''}</div>`
	}

	function endHtml(s: Snapshot) {
		const sorted = [...s.teams].sort((a, b) => b.score - a.score || b.timeline.length - a.timeline.length)
		const top = Math.max(1, ...sorted.map((t) => t.score))
		const tie = sorted.length > 1 && sorted[0].score === sorted[1].score && sorted[0].timeline.length === sorted[1].timeline.length
		const title = s.solo?.record ? '¡Nuevo récord!' : sorted.length < 2 ? 'Fin de la partida' : tie ? '¡Empate!' : `Gana ${esc(sorted[0].name)}`
		const podium = `<div class="podium">${sorted.map((team, i) => `<div class="bar" style="--c:${team.color};--w:${Math.max(6, Math.round((Math.max(0, team.score) / top) * 100))}%;--d:${i * 0.15}s"><i></i><div><span class="pos">${i + 1}º</span><span class="token">${chr(team, i === 0 && !tie ? 'party' : tie ? 'happy' : 'sulk')}</span><span><b>${esc(team.name)}</b> · ${team.score} puntos · ${team.timeline.length} películas</span></div></div>`).join('')}</div>`
		return `<div class="panel end">
			<h2 class="winner" style="color:${tie ? 'inherit' : sorted[0].color}">${title}</h2>
			${s.solo ? `<p class="muted">Tu récord en esta pantalla: <b>${s.solo.best} puntos</b></p>` : ''}
			<div class="end-night">
				${souvenir.posterHtml(s, device)}
				<div class="end-side">
					${ctx.role === 'pad' && ctx.team != null ? `<div class="end-actions">${actButton(ctx.team, 'again', 'Jugar otra', 'primary wide big')}${actButton(ctx.team, 'setup', 'Cambiar equipos o ajustes', 'ghost wide')}</div>` : ''}
					${ctx.host ? '<div class="row"><button class="primary" data-ui="start">Jugar otra</button><button class="ghost" data-ui="lobby">Cambiar equipos o ajustes</button></div>' : ''}
					${podium}
					<h2>Líneas de tiempo</h2>
					${s.teams.map((team) => `<p><b style="color:${team.color}">${esc(team.name)}</b><br><span class="muted">${team.timeline.map((c) => `${c.year} ${esc(c.title)}`).join(' · ')}</span></p>`).join('')}
					${souvenir.messageHtml(s, device)}
				</div>
			</div>
			${questionsHtml(s)}
			${creditsHtml()}
		</div>`
	}

	/** Who the game owes what to, at the end of every game, like a film's closing credits */
	function creditsHtml() {
		const line = (credit: Credit) => `<li><b>${esc(credit.what)}:</b> ${esc(credit.who)}${credit.note ? ` <span class="muted">· ${esc(credit.note)}</span>` : ''}</li>`
		const thanks = SPECIAL_THANKS.length ? `<p class="thanks"><b>Agradecimientos especiales:</b> ${SPECIAL_THANKS.map(esc).join(', ')}</p>` : ''
		return `<section class="credits"><h3>Créditos</h3><ul>${[...CREDITS, ...SOUND_CREDITS].map(line).join('')}</ul>${thanks}</section>`
	}

	// ── Efectos ─────────────────────────────────────────────────────────────────

	function playFx(s: Snapshot, effects: Fx[]) {
		showVerdicts(
			s,
			effects.filter((fx) => fx.kind === 'verdict'),
		)
		for (const fx of effects) {
			const team = fx.team != null ? s.teams[fx.team] : undefined
			const seat = fx.team != null ? root.querySelector<HTMLElement>(`[data-seat="${fx.team}"]`) : null
			const good = fx.kind === 'correct' || fx.kind === 'placed'
			const bad = fx.kind === 'wrong' || fx.kind === 'misplaced'
			if (fx.kind === 'correct') confetti(70, team?.color)
			if (good) replay(seat, 'jump')
			if (bad) replay(seat, 'shake')
			// La cara acompaña, con una variante distinta cada vez. El id del efecto hace de semilla,
			// así todos los dispositivos ven la misma.
			if (team && good) flash(team.id, pickMood('correct', fx.id))
			if (team && bad) flash(team.id, pickMood('wrong', fx.id))
			if (team && fx.kind === 'rebound') flash(team.id, pickMood('eager', fx.id))
			if (team && fx.kind === 'score' && fx.text?.startsWith('-')) flash(team.id, pickMood('penalty', fx.id))
			if (fx.kind === 'steal' && s.owner !== fx.team) flash(s.owner, pickMood('robbed', fx.id))
			if (fx.kind === 'end') confetti(180)
			if (fx.kind === 'score' && seat && fx.text) {
				replay(seat.querySelector('.score'), 'bump')
				if (!MOTION) continue
				const box = seat.getBoundingClientRect()
				const float = document.createElement('span')
				float.className = `float${fx.text.startsWith('-') ? ' neg' : ''}`
				float.textContent = fx.text
				float.style.left = `${box.right - 70}px`
				float.style.top = `${box.top}px`
				$('floats').append(float)
				setTimeout(() => float.remove(), 1300)
			}
		}
	}

	/**
	 * A judged lightning or «Quiz» answer: a check or a cross per team, with its name and points, on the
	 * TV (and viewers) for a moment, and one short sound for the lot. Phones show the answer already.
	 */
	function showVerdicts(s: Snapshot, verdicts: Fx[]) {
		if (!verdicts.length || ctx.role === 'pad') return
		const box = document.createElement('div')
		box.className = 'verdicts'
		box.setAttribute('role', 'status')
		box.innerHTML = verdicts
			.map((fx) => {
				const team = fx.team != null ? s.teams[fx.team] : undefined
				const label = fx.ok ? 'Acierto' : 'Fallo'
				return `<div class="verdict ${fx.ok ? 'ok' : 'ko'}" style="--c:${team?.color ?? 'var(--amber)'}"><span class="mark" aria-label="${label}">${fx.ok ? '✓' : '✗'}</span><b>${esc(team?.name ?? '')}</b><span class="pts">${esc(fx.text ?? '')}</span></div>`
			})
			.join('')
		$('floats').append(box)
		// A timer rather than animationend: with reduced motion there is no animation to end
		setTimeout(() => box.remove(), VERDICT_MS)
		if (ctx.role === 'host') playSound(verdicts.some((fx) => fx.ok) ? 'right' : 'miss')
	}

	// ── Phone nudge ─────────────────────────────────────────────────────────────

	let lastAttention: string | null = null

	/** Buzzes once when the team has something new to do: vibrates, or chimes where it can't (iPhones) */
	function nudge(s: Snapshot) {
		const key = attentionKey(s, ctx.team)
		if (key === lastAttention) return
		lastAttention = key
		if (!key) return
		const vibrated = 'vibrate' in navigator && navigator.vibrate([140, 70, 140])
		if (!vibrated) playSound('turn')
	}

	// ── Announcer card ──────────────────────────────────────────────────────────

	const CARD_MS = 2000
	let cardTimer = 0

	/** One big card for what just happened, so the whole room can follow from across the room */
	/**
	 * A long title must get smaller, never run off the TV: the headline shrinks until the card fits
	 * the screen's height and no word is wider than the card. Words only break as a last resort.
	 */
	function fitHeadline(card: HTMLElement) {
		const headline = card.querySelector<HTMLElement>('strong')
		if (!headline) return
		headline.style.fontSize = ''
		headline.style.overflowWrap = 'normal'
		const limit = window.innerHeight * 0.9
		const fits = () => card.scrollHeight <= limit && headline.scrollWidth <= headline.clientWidth + 1
		let size = parseFloat(getComputedStyle(headline).fontSize)
		while (!fits() && size > MIN_HEADLINE_PX) {
			size = Math.max(MIN_HEADLINE_PX, size * 0.9)
			headline.style.fontSize = `${size}px`
		}
		if (!fits()) headline.style.overflowWrap = ''
	}

	/** When the card on screen goes away: a stage card waits for it rather than cover the news */
	let cardUntil = 0

	/** Puts a card up for `CARD_MS`, replacing any card already up */
	function openCard(html: string) {
		const box = $('announce')
		box.innerHTML = html
		box.hidden = false
		fitHeadline(box.firstElementChild as HTMLElement)
		replay(box.firstElementChild, 'pop')
		clearTimeout(cardTimer)
		cardUntil = performance.now() + CARD_MS
		// A timer rather than animationend: with reduced motion there is no animation to end
		cardTimer = window.setTimeout(() => {
			box.hidden = true
		}, CARD_MS)
	}

	/** A burst of gold stars behind a right answer's card; none with reduced motion */
	function starsHtml() {
		if (!MOTION) return ''
		const stars = Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg;--d:${(i % 4) * 70}ms">★</i>`).join('')
		return `<div class="stars" aria-hidden="true">${stars}</div>`
	}

	function showAnnouncement(s: Snapshot, card: Announcement) {
		const face = card.team != null ? s.teams[card.team] : undefined
		const moodSet = card.tone === 'good' ? 'correct' : card.tone === 'bad' ? 'wrong' : card.kind === 'steal' ? 'stealing' : 'eager'
		// Right is gold and wrong is red whatever the team: a team's colour never reads as a verdict.
		// The team is still there, in its character's colour.
		const color = card.tone === 'good' ? 'var(--gold)' : card.tone === 'bad' ? 'var(--red)' : (face?.color ?? 'var(--amber)')
		openCard(`<div class="card-in ${card.tone} act-${card.kind}" style="--c:${color}">
			${card.tone === 'good' ? starsHtml() : ''}
			${face ? `<div class="hero">${chr(face, pickMood(moodSet, card.id))}</div>` : ''}
			<strong>${esc(card.headline)}</strong>
			${card.detail ? `<span>${esc(card.detail)}</span>` : ''}
		</div>`)

		if (MOTION && card.big) {
			const wash = $('flash')
			wash.style.setProperty('--c', color)
			wash.hidden = false
			replay(wash, 'wash')
			setTimeout(() => {
				wash.hidden = true
			}, 700)
		}
		if (MOTION && card.kind === 'wrong') {
			const burn = $('burn')
			burn.hidden = false
			replay(burn, 'burning')
			setTimeout(() => {
				burn.hidden = true
			}, 1500)
		}
		if (ctx.role === 'host') playSound(card.kind, card.id)
	}

	let lastStageKey = ''
	let stageTimer = 0

	/**
	 * Opens the timeline with a card that says who places now, once per team that takes the card: the
	 * team in turn, a thief, or a line rebound. It waits for the verdict card on screen to go first.
	 */
	function showStage(s: Snapshot) {
		const mine = ctx.role === 'pad' ? ctx.team : null
		const card = stageCard(s, mine)
		if (!card || card.key === lastStageKey) return
		lastStageKey = card.key
		clearTimeout(stageTimer)
		stageTimer = window.setTimeout(
			function open() {
				// Only if the same team is still about to place: a quick placement makes it old news
				if (!snap || stageCard(snap, mine)?.key !== card.key) return
				// Another card came up while this one waited: wait for that one too
				const left = cardUntil - performance.now()
				if (left > 0) {
					stageTimer = window.setTimeout(open, left)
					return
				}
				const face = snap.teams[card.team]
				openCard(`<div class="card-in info act-stage" style="--c:${face.color}">
					<div class="hero">${chr(face, pickMood('eager', snap.turn))}</div>
					<strong>${esc(card.headline)}</strong>
					<span>${esc(card.detail)}</span>
				</div>`)
			},
			Math.max(0, cardUntil - performance.now()),
		)
	}

	/** Whose turn it is, which of its two steps is on, and who acts when it is another team */
	function turnStageHtml(s: Snapshot) {
		const stage = turnStage(s)
		const owner = stage ? s.teams[stage.owner] : undefined
		if (!stage || !owner) return ''
		const order = ['guess', 'place', 'done']
		const step = (id: 'guess' | 'place', label: string) => {
			const at = order.indexOf(stage.step) - order.indexOf(id)
			const [number, name] = label.split(' · ')
			return `<li class="${at === 0 ? 'on' : at > 0 ? 'done' : ''}">${number}<span class="step-name"> · ${name}</span></li>`
		}
		const actor = s.teams[s.actor]
		const note = stage.note ? `<span class="note" style="--n:${s.phase === 'rebound' ? 'var(--amber)' : (actor?.color ?? 'var(--amber)')}">${esc(stage.note)}</span>` : ''
		// The team in turn, in its colour; «Turno de» only where there is room for it (see style.css)
		const whose = stage.solo ? '' : `<b><span class="whose">Turno de </span>${esc(owner.name)}</b>`
		// The TV has room to say what each step is; a phone keeps them short
		const [guess, place] = ctx.role === 'pad' ? ['1 · Adivinar', '2 · Colocar'] : ['1 · Adivina la peli', '2 · Colócala en la línea']
		return `<div class="turn-stage-in${note ? ' noted' : ''}" style="--c:${owner.color}">${whose}<ol>${step('guess', guess)}${step('place', place)}</ol>${note}</div>`
	}

	// ── «Dibújala» and «Mímica» ─────────────────────────────────────────────────
	// The drawing is painted on a canvas: on the TV and on every phone's copy of it from the snapshot,
	// and on the performer's phone from its own lines, which it sends to the screen in small batches.

	/** The title for this phone to perform, when it is the performer's (opened by main.ts, see seal.ts) */
	let secret: PerformerSecret | null = null

	/** This phone is performing now: it has the turn's title, and the team in turn is still guessing */
	function performing(s: Snapshot) {
		const clue = s.clue
		return ctx.role === 'pad' && !!secret && secret.turn === s.turn && s.phase === 'guess' && (clue?.kind === 'draw' || clue?.kind === 'mime') && clue.acting
	}

	/** Sizes a canvas to the largest box of the paper's shape that fits its parent; false while the parent has no size */
	function fitPaper(canvas: HTMLCanvasElement, ratio: number) {
		const box = canvas.parentElement
		if (!box || !box.clientWidth || !box.clientHeight) return false
		const width = Math.min(box.clientWidth, box.clientHeight * ratio)
		const height = width / ratio
		const dpr = window.devicePixelRatio || 1
		canvas.style.width = `${Math.floor(width)}px`
		canvas.style.height = `${Math.floor(height)}px`
		const pixels = [Math.round(width * dpr), Math.round(height * dpr)]
		if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) [canvas.width, canvas.height] = pixels
		return true
	}

	function strokePath(g: CanvasRenderingContext2D, canvas: HTMLCanvasElement, stroke: Stroke, from = 0) {
		const sx = canvas.width / PAPER
		const sy = canvas.height / PAPER
		g.lineWidth = Math.max(1, ((INK_WIDTHS[stroke.w] ?? INK_WIDTHS[0]) / PAPER) * canvas.width)
		g.strokeStyle = INK_COLORS[stroke.c] ?? INK_COLORS[0]
		g.lineCap = 'round'
		g.lineJoin = 'round'
		g.beginPath()
		const start = Math.max(0, from - 2)
		g.moveTo(stroke.p[start] * sx, stroke.p[start + 1] * sy)
		// A single point is a dot: a line of no length draws nothing without the nudge
		if (stroke.p.length === 2) g.lineTo(stroke.p[0] * sx + 0.01, stroke.p[1] * sy)
		for (let i = start + 2; i < stroke.p.length; i += 2) g.lineTo(stroke.p[i] * sx, stroke.p[i + 1] * sy)
		g.stroke()
	}

	function paintStrokes(canvas: HTMLCanvasElement, strokes: Stroke[]) {
		const g = canvas.getContext('2d')
		if (!g) return
		g.fillStyle = '#fbf8f1'
		g.fillRect(0, 0, canvas.width, canvas.height)
		for (const stroke of strokes) if (stroke.p.length >= 2) strokePath(g, canvas, stroke)
	}

	/** The drawing as the screen has it, on the TV and on the phones' copies; the heartbeat's repeats are skipped */
	let inkKey = ''
	function paintInk(s: Snapshot, force = false) {
		const clue = s.clue?.kind === 'draw' ? s.clue : null
		if (!clue) {
			inkKey = ''
			return
		}
		const key = `${s.v}:${s.turn}`
		if (key === inkKey && !force) return
		inkKey = key
		for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas.ink-view')) {
			if (fitPaper(canvas, Number(canvas.dataset.ratio) || 0.75)) paintStrokes(canvas, clue.strokes)
		}
	}

	/**
	 * The shape of paper this phone can show biggest: the screen less the title above and the tools and
	 * buttons below (see `.act` in style.css). Sent with «Dibujo yo», so the TV draws the same shape.
	 */
	function paperRatioHere() {
		const width = window.innerWidth - 16
		const height = Math.max(200, window.innerHeight - 250)
		return Math.round((width / height) * 100) / 100
	}

	// The performer's own drawing: its lines, the one being drawn, and the points not sent yet
	let actKey = ''
	let lines: Stroke[] = []
	let drawingLine: Stroke | null = null
	let unsent: { stroke: Stroke; points: number[] } | null = null
	let nextLine = 0
	let ink = { c: 0, w: 0 }
	/** How often the points drawn so far leave: often enough to look live, few enough for IoT Core's rate */
	const SEND_MS = 120
	/** Points closer than this to the last one (in paper units) add nothing but bytes */
	const MIN_STEP = 4

	const inkUsed = () => lines.reduce((sum, line) => sum + line.p.length, 0)

	/** The screen only takes lines while its clock runs (see `performerCommand` in game.ts) */
	const canDraw = (s: Snapshot) => s.kind === 'turn' && !!s.timer?.running && !s.guess?.claimed

	function sendUnsent() {
		if (!unsent?.points.length || !snap) return
		const { stroke, points } = unsent
		ctx.act(ctx.team ?? snap.owner, { a: 'stroke', id: stroke.id, c: stroke.c, w: stroke.w, p: points })
		unsent = drawingLine === stroke ? { stroke, points: [] } : null
	}
	setInterval(sendUnsent, SEND_MS)

	function repaintMine() {
		const canvas = root.querySelector<HTMLCanvasElement>('#ink')
		const clue = snap?.clue
		if (!canvas || clue?.kind !== 'draw') return
		if (fitPaper(canvas, clue.ratio ?? 0.75)) paintStrokes(canvas, lines)
	}

	function useInkTool(tool: string, i: number) {
		if (!snap || !performing(snap)) return
		if (tool === 'color' && INK_COLORS[i]) ink = { ...ink, c: i }
		if (tool === 'width' && INK_WIDTHS[i]) ink = { ...ink, w: i }
		if ((tool === 'undo' || tool === 'clear') && canDraw(snap)) {
			sendUnsent()
			drawingLine = null
			const team = ctx.team ?? snap.owner
			if (tool === 'undo') {
				const last = lines.pop()
				if (last) ctx.act(team, { a: 'undo', id: last.id })
			} else {
				lines = []
				ctx.act(team, { a: 'clear' })
			}
			repaintMine()
		}
		renderActTools()
	}

	function renderActTools() {
		const tools = root.querySelector('#actTools')
		if (!tools) return
		const colors = INK_COLORS.map(
			(color, i) => `<button class="ink-color" data-ink="color" data-i="${i}" style="--pen:${color}" aria-pressed="${ink.c === i}" aria-label="${['Negro', 'Rojo', 'Azul'][i] ?? 'Color'}"></button>`,
		).join('')
		const widths = INK_WIDTHS.map((_, i) => `<button class="ink-width" data-ink="width" data-i="${i}" aria-pressed="${ink.w === i}">${i === 0 ? 'Fino' : 'Grueso'}</button>`).join('')
		tools.innerHTML = `${colors}${widths}<button class="ghost" data-ink="undo">Deshacer</button><button class="ghost" data-ink="clear">Borrar</button>`
	}

	/** What the performer sees under the paper: the time, what it is worth, and «¡Lo sé!» or «No lo sé» */
	function actControlsHtml(s: Snapshot) {
		const g = s.guess
		const team = ctx.team ?? s.owner
		const draw = s.clue?.kind === 'draw'
		let status = ''
		if (s.kind !== 'turn') status = `${s.kind === 'steal' ? 'Roba' : 'Rebote para'} ${esc(s.teams[s.actor]?.name ?? '')}: ${draw ? 'deja de dibujar' : 'para'} un momento.`
		else if (g?.claimed) status = '¡Dicen que lo saben! A ver si aciertan.'
		else if (!s.timer?.running) status = 'Prepárate…'
		else status = `Si lo adivinan ahora: ${g?.worth ?? ''} puntos.`
		const ours = s.kind === 'turn' && !g?.claimed
		const know = ours && s.opts.aloud && s.timer?.running ? actButton(team, 'know', '¡Lo han dicho!', 'primary') : ''
		const giveup = ours ? actButton(team, 'giveup', 'No lo sé', 'ghost') : ''
		return `<p class="act-status">${status}</p><div class="row">${know}${giveup}</div>`
	}

	function updateActClock() {
		const clock = root.querySelector('#actClock')
		if (!clock || !snap?.timer) return
		clock.textContent = `${Math.max(0, Math.ceil((snap.timer.total - answerClock.now()) / 1000))} s`
	}
	setInterval(updateActClock, 250)

	/**
	 * The performer's phone, the whole screen: the title, and for a drawing the biggest paper that fits,
	 * its tools and the buttons. Built once per turn so the paper is never wiped by a repaint; only its
	 * status and buttons follow the snapshot.
	 */
	function renderAct(s: Snapshot) {
		const box = $('act')
		const on = performing(s)
		document.documentElement.classList.toggle('performing', on)
		box.hidden = !on
		if (!on || !secret) {
			actKey = ''
			drawingLine = null
			return
		}
		const clue = s.clue as Extract<Clue, { kind: 'draw' | 'mime' }>
		const draw = clue.kind === 'draw'
		const key = `${s.turn}:${clue.kind}`
		if (key !== actKey) {
			actKey = key
			// Back after a reload: the lines the screen already has are this phone's own
			lines = draw ? clue.strokes.map((line) => ({ ...line, p: [...line.p] })) : []
			nextLine = lines.reduce((top, line) => Math.max(top, line.id + 1), 0)
			drawingLine = null
			unsent = null
			const original = secret.original && secret.original !== secret.title ? `<p class="act-original">${esc(secret.original)}</p>` : ''
			box.innerHTML = `<div class="act-head"><p class="act-kicker">${draw ? 'Dibuja esta película' : 'Haz la mímica de esta película'}</p>
				<p class="act-title">${esc(secret.title)}</p>${original}<p class="act-clock" id="actClock"></p></div>
				${draw ? '<div class="act-paper"><canvas id="ink"></canvas></div><div class="act-tools" id="actTools"></div>' : '<p class="act-rules">Sin hablar ni hacer ruidos. Vale señalar, contar palabras con los dedos y actuar escenas.</p>'}
				<div class="act-controls" id="actControls"></div>`
			lastHtml.delete('actControls')
			if (draw) {
				renderActTools()
				attachPaper()
				requestAnimationFrame(repaintMine)
			}
		}
		box.classList.toggle('paused', !canDraw(s))
		setHtml('actControls', actControlsHtml(s))
		updateActClock()
	}

	/** Paper coordinates of a pointer: whole units, kept on the paper */
	function toPaper(canvas: HTMLCanvasElement, event: PointerEvent) {
		const rect = canvas.getBoundingClientRect()
		const clamp = (n: number) => Math.min(PAPER, Math.max(0, Math.round(n)))
		return [clamp(((event.clientX - rect.left) / rect.width) * PAPER), clamp(((event.clientY - rect.top) / rect.height) * PAPER)]
	}

	function attachPaper() {
		const canvas = root.querySelector<HTMLCanvasElement>('#ink')
		if (!canvas) return
		canvas.addEventListener('pointerdown', (event) => {
			if (!snap || !performing(snap) || !canDraw(snap) || inkUsed() + 2 > MAX_INK || lines.length >= MAX_STROKES) return
			event.preventDefault()
			canvas.setPointerCapture(event.pointerId)
			sendUnsent()
			const line: Stroke = { id: nextLine++, c: ink.c, w: ink.w, p: toPaper(canvas, event) }
			lines.push(line)
			drawingLine = line
			unsent = { stroke: line, points: [...line.p] }
			const g = canvas.getContext('2d')
			if (g) strokePath(g, canvas, line)
		})
		canvas.addEventListener('pointermove', (event) => {
			const line = drawingLine
			if (!line || !unsent) return
			event.preventDefault()
			const from = line.p.length
			const events = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event]
			for (const each of events.length ? events : [event]) {
				const [x, y] = toPaper(canvas, each)
				const [lx, ly] = line.p.slice(-2)
				if (Math.abs(x - lx) + Math.abs(y - ly) < MIN_STEP) continue
				if (inkUsed() + 2 > MAX_INK) break // out of ink: «Borrar» gives it back
				line.p.push(x, y)
				unsent.points.push(x, y)
				if (unsent.points.length >= MAX_BATCH) sendUnsent()
			}
			const g = canvas.getContext('2d')
			if (g && line.p.length > from) strokePath(g, canvas, line, from)
		})
		const lift = () => {
			if (!drawingLine) return
			drawingLine = null
			sendUnsent()
			repaintMine() // in one pass: the pieces painted while moving leave faint joints
		}
		canvas.addEventListener('pointerup', lift)
		canvas.addEventListener('pointercancel', lift)
	}

	// While performing, a finger on the screen draws: the page must not scroll, bounce or zoom under it
	const holdStill = (event: Event) => {
		if (document.documentElement.classList.contains('performing')) event.preventDefault()
	}
	document.addEventListener('touchmove', holdStill, { passive: false })
	document.addEventListener('gesturestart', holdStill)
	addEventListener('resize', () => {
		if (!snap) return
		paintInk(snap, true)
		repaintMine()
	})

	// ── Entrada del usuario ─────────────────────────────────────────────────────

	// Left and right on a clue kind's row change its weight instead of moving on; taken before the
	// arrows' focus moving (in main.ts), which leaves a key alone once it is handled
	root.addEventListener('keydown', (event) => {
		const row = (event.target as HTMLElement).closest<HTMLElement>('[data-ui="weight"]')
		const direction = row && snap ? arrowDirection(event) : null
		if (!row || !snap || (direction !== 'left' && direction !== 'right')) return
		event.preventDefault()
		stepWeight(snap.opts, row.dataset.kind as ClueKind, direction === 'left' ? -1 : 1)
	})

	root.addEventListener('click', (event) => {
		const button = (event.target as HTMLElement).closest<HTMLElement>('button')
		if (!button || !snap) return
		const data = button.dataset
		if (data.act) {
			const team = Number(data.team)
			// A button that has just appeared where another one was: the tap was meant for the old one
			if (tapGuard.blocks(data.act, team, performance.now())) return
			const cmd = (
				data.act === 'guess'
					? { a: 'guess', id: Number(data.id), title: data.title ?? '' }
					: data.act === 'slot' || data.act === 'aim' || data.act === 'pick'
						? { a: data.act, i: Number(data.i) }
						: data.act === 'judge'
							? { a: 'judge', v: data.v }
							: data.act === 'perform'
								? { a: 'perform', ratio: paperRatioHere() }
								: data.act === 'next'
									? { a: 'next', at: data.at }
									: { a: data.act }
			) as Command
			return ctx.act(team, cmd)
		}
		const host = ctx.host
		if (data.ui === 'soundUnlock') {
			unlockSound()
			return renderSoundHint(snap)
		}
		if (data.ui === 'sound') {
			setMuted(!isMuted())
			return renderMarquee(snap)
		}
		if (data.ui === 'info') {
			infoOpen = !infoOpen
			return renderMarquee(snap)
		}
		if (data.ui === 'guide') return openGuide() // only the TV draws this button
		if (data.ink) return useInkTool(data.ink, Number(data.i))
		if (data.ui === 'questions') {
			questionsOpen = !questionsOpen
			return setHtml('full', endHtml(snap))
		}
		if (data.ui === 'changeTeam') return ctx.changeTeam?.()
		if (data.ui === 'switchTeam') return ctx.changeTeam?.(Number(data.team))
		if (data.ui === 'step') {
			lobbyStep = data.step === 'config' ? 'config' : 'start'
			setHtml('full', lobbyHtml(snap))
			return focusLobbyStep()
		}
		if (data.ui === 'fullscreen') {
			const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
			return void done.catch(() => {})
		}
		// The settings: on the screen, and on a team's controller in the lobby
		if (data.ui === 'opt') {
			const value = data.value === 'true' ? true : data.value === 'false' ? false : Number(data.value)
			return setOptions({ [data.opt as keyof Options]: value })
		}
		if (data.ui === 'steals') return setOptions(data.value === 'off' ? { steal: false } : { steal: true, stealsPerTeam: Number(data.value) })
		if (data.ui === 'cat') {
			const index = Number(data.i)
			const { cats: now } = lobbyOpts(snap)
			const cats = now.includes(index) ? now.filter((c) => c !== index) : [...now, index]
			return setOptions({ cats })
		}
		if (data.ui === 'weight') {
			const delta = (event.target as HTMLElement).closest<HTMLElement>('[data-delta]')?.dataset.delta
			if (delta) stepWeight(lobbyOpts(snap), data.kind as ClueKind, Number(delta))
			else toggleWeight(lobbyOpts(snap), data.kind as ClueKind)
			return
		}
		if (data.ui === 'resetWeights') {
			keptWeights.clear()
			return setOptions({ weights: { ...CLUE_WEIGHTS } })
		}
		// A controller changes its own team's character; the screen changes any team's below
		if (data.ui === 'avatar' && !host) return ctx.role === 'pad' && ctx.team != null ? ctx.act(ctx.team, { a: 'avatar' }) : undefined
		if (!host) return
		if (data.ui === 'endGame' || data.ui === 'home' || data.ui === 'confirmNo') {
			const opener = confirming === 'home' ? 'home' : 'endGame'
			confirming = data.ui === 'confirmNo' ? null : data.ui === 'home' ? 'home' : 'end'
			renderMarquee(snap)
			// The remote lands on the safe answer when asked, and back on the button when it says no
			const next = confirming ? '[data-ui="confirmNo"]' : `[data-ui="${opener}"]`
			return root.querySelector<HTMLElement>(next)?.focus({ preventScroll: true })
		}
		if (data.ui === 'endGameYes' || data.ui === 'homeYes') {
			confirming = null
			// Ends the game first, so what it showed is counted, then closes the room
			host.backToLobby()
			return ctx.closeRoom?.(data.ui === 'endGameYes' ? 'lobby' : 'home')
		}
		if (data.ui === 'reload') return ctx.reload?.()
		if (data.ui === 'adjust') host.adjustScore(Number(data.team), Number(data.delta))
		if (data.ui === 'avatar') host.cycleAvatar(Number(data.team))
		if (data.ui === 'addTeam') host.addTeam()
		if (data.ui === 'removeTeam') host.removeLastTeam()
		if (data.ui === 'solo') host.playSolo()
		if (data.ui === 'start') void host.start()
		if (data.ui === 'lobby') host.backToLobby()
		if (data.ui === 'forget') host.forgetPlayed()
	})

	// Tapping a team name selects it whole: the made-up name is there to be replaced, not edited
	root.addEventListener('focusin', (event) => {
		const field = event.target as HTMLInputElement
		if (field.dataset?.ui === 'name') field.select()
	})

	root.addEventListener('change', (event) => {
		const field = event.target as HTMLInputElement | HTMLSelectElement
		if (field.dataset.ui === 'name') {
			const team = Number(field.dataset.team)
			if (ctx.host) return ctx.host.renameTeam(team, field.value)
			// A controller may only name the team it plays for
			if (ctx.role === 'pad' && team === ctx.team) ctx.act(team, { a: 'rename', name: field.value })
			return
		}
	})

	// Un campo de nombre con foco aplaza el repintado: se pone al día al salir de él
	root.addEventListener('focusout', () => setTimeout(() => snap && paint(snap, snap), 0))

	root.addEventListener('input', (event) => {
		const input = event.target as HTMLInputElement
		if (input.id !== 'guess') return
		clearTimeout(searchTimer)
		const query = input.value.trim()
		const list = root.querySelector('#sugg')
		if (query.length < 2) {
			if (list) list.innerHTML = ''
			return
		}
		searchTimer = window.setTimeout(async () => {
			const seq = ++searchSeq
			const data = await ctx.search('/search/movie', { query, language: 'es-ES', include_adult: false }).catch(() => ({ results: [] }))
			const target = root.querySelector('#sugg')
			if (seq !== searchSeq || !target) return
			const seen = new Set<string>()
			// Sin año en la lista: sería una pista para la línea de tiempo
			target.innerHTML = (data.results ?? [])
				.filter((m: any) => m.title && !seen.has(m.title.toLowerCase()) && seen.add(m.title.toLowerCase()))
				.slice(0, 5)
				.map(
					(m: any) =>
						`<li><button data-act="guess" data-team="${esc(input.dataset.team)}" data-id="${m.id}" data-title="${esc(m.title)}">${esc(m.title)}${m.original_title && m.original_title.trim().toLowerCase() !== m.title.trim().toLowerCase() ? `<small class="aka">${esc(m.original_title)}</small>` : ''}</button></li>`,
				)
				.join('')
		}, 300)
	})

	// Vida propia: cada poco, un personaje tranquilo hace un gesto al azar
	setInterval(() => {
		const idle = [
			...root.querySelectorAll('.seat .chr.mood-calm, .seat .chr.mood-plotting, .seat .chr.mood-happy, .seat .chr.mood-thinking, .seat .chr.mood-bored, .seat .chr.mood-hmm, .seat .chr.mood-smug'),
		]
		const pick = idle[Math.floor(Math.random() * idle.length)]
		if (!pick) return
		const act = IDLE_ACTS[Math.floor(Math.random() * IDLE_ACTS.length)]
		pick.classList.add(act)
		setTimeout(() => pick.classList.remove(act), 1700)
	}, 2300)

	// ── Pintado ─────────────────────────────────────────────────────────────────

	function paint(s: Snapshot, previous: Snapshot | null) {
		const actor = s.teams[s.actor]
		const inGame = s.phase !== 'lobby' && s.phase !== 'end'
		root.style.setProperty('--team', inGame && actor ? actor.color : 'var(--amber)')
		root.dataset.phase = s.phase
		// The TV (and a viewer on another screen) fits the game in one screen; see `html.tv-game` in style.css
		document.documentElement.classList.toggle('tv-game', inGame && ctx.role !== 'pad')
		// A team's phone is only a controller: one screen, no scrolling; see `html.pad-game` in style.css
		document.documentElement.classList.toggle('pad-game', inGame && ctx.role === 'pad')
		root.classList.toggle('my-turn', ctx.role === 'pad' && inGame && s.phase !== 'rebound' && ctx.team === s.actor) // on an offer it is nobody's turn yet
		if (ctx.role === 'pad') nudge(s)
		$('layout').hidden = !inGame
		$('full').hidden = inGame
		renderMarquee(s)
		renderSoundHint(s)
		if (inGame) {
			questionsOpen = false // the next results start folded
			setHtml('turnStage', turnStageHtml(s))
			const line = tvLine(s)
			setHtml('tvLine', line ? `<span class="${line.tone}">${esc(line.text)}</span>` : '')
			const stake = stakes(s)
			setHtml('stakes', stake ? esc(stake) : '')
			renderStage(s, previous)
			renderSeats(s)
			renderControls(s)
			renderAct(s)
		} else {
			renderAct(s)
			$('screen').classList.add('closed')
			// A new visit to the lobby (after a game) starts again from the game's settings
			if (s.phase !== 'lobby') lobbyStep = 'start'
			setHtml('full', s.phase === 'lobby' ? lobbyHtml(s) : endHtml(s))
			souvenir.update(s)
			// Arriving in the lobby (a new room, or back from a game) with nothing focused yet
			if (s.phase === 'lobby' && (!document.activeElement || document.activeElement === document.body)) focusLobbyStep()
			lastHtml.delete('controls')
		}
	}

	return {
		update(s: Snapshot) {
			if (snap && s.room === snap.room && s.v < snap.v) return // llegó atrasada
			const previous = snap
			snap = s
			paint(s, previous)
			const fresh = (s.fx ?? []).filter((fx) => fx.id > lastFx)
			if (fresh.length) {
				lastFx = Math.max(...fresh.map((fx) => fx.id))
				if (previous) {
					// al entrar a mitad de partida no se reproducen efectos viejos
					playFx(s, fresh)
					const card = announce(s, fresh)
					if (card) showAnnouncement(s, card)
				}
			}
			// After the verdict's card, which it waits for
			showStage(s)
		},
		/** The screen's new invite: only the lobby shows it, so only the lobby is drawn again */
		setJoin(joinUrl: string, joinCode: string) {
			ctx.joinUrl = joinUrl
			ctx.joinCode = joinCode
			if (snap?.phase === 'lobby') setHtml('full', lobbyHtml(snap))
		},
		/** A short bubble in a corner of the screen, such as a phone joining a team */
		toast(text: string) {
			const bubble = document.createElement('p')
			bubble.className = 'toast'
			bubble.textContent = text // the device name comes from the phone: text, never HTML
			$('toasts').append(bubble)
			setTimeout(() => bubble.remove(), 4500)
		},
		setStatus(next: ChannelStatus) {
			status = next
			if (snap) renderMarquee(snap)
		},
		/** The title this phone is to draw or act, once it opened the turn's secret; null when it isn't the performer */
		setSecret(next: PerformerSecret | null) {
			if (JSON.stringify(next) === JSON.stringify(secret)) return
			secret = next
			if (snap) paint(snap, snap)
		},
	}
}
