// Arranque: pantalla de inicio, y según el caso, pantalla de juego (crea la sala y ejecuta
// el motor) o mando/espectador (se une a una sala y solo pinta lo que publica la pantalla).
import './legacy' // first: mqtt.js needs what it fills in on older TVs
import './style.css'
import {
	ApiError,
	createRoom,
	DEMO,
	emailPoster,
	fetchBankQuestions,
	fetchContentFilms,
	fetchEmojiPlot,
	fetchInvite,
	fetchTurnQuestions,
	fetchYearHints,
	joinRoom,
	makeSoundtrack,
	makeTmdb,
	type Session,
	sendBankVotes,
	sendMessage,
} from './api'
import { characterSvg } from './characters'
import { clone } from './clone'
import { turnClip } from './clues'
import { deviceName, joinMessage } from './device'
import { Game, MAX_TEAMS, type PlayedMovies, type QuestionBank } from './game'
import { GUARD_MS } from './guard'
import { openGuide } from './guideView'
import { formatJoinCode, INVITE_REFRESH_MS, INVITE_RETRY_MS, parseJoinCode } from './invite'
import { type Channel, openChannel } from './realtime'
import { browserReloadEnv, buildLabel, offersReload, reloadLatest, versionLabel } from './reload'
import { demoScenes, SCENES } from './scenes/catalog'
import { newPadId, seal, unseal } from './seal'
import { closedSnapshot, closingReply, readSavedHost, readSavedPad, startupPlan } from './session'
import { playClip, stopClip, unlockSound } from './sound'
import type { SouvenirActions } from './souvenirView'
import { arrowDirection, nearestInDirection } from './spatial'
import { cachedDiscover } from './tmdbCache'
import type { Options, PadMessage, Sealed, Snapshot } from './types'
import { createUi } from './ui'

const app = document.getElementById('app')!
const params = new URLSearchParams(location.search)
const OPTIONS_KEY = 'moviolaOptions'
/** In the tab's sessionStorage: survives a reload, not closing the tab, which suits a room token */
const HOST_KEY = 'moviolaHost'
/** Also in the tab: a phone that reloads goes back in with its token, as its invite has expired by then */
const PAD_SESSION_KEY = 'moviolaPadSession'
const PLAYED_KEY = 'moviolaPlayed'
const SOLO_BEST_KEY = 'moviolaSoloBest'
/** Enough for many evenings; past it the oldest are forgotten first */
const PLAYED_LIMIT = 3000
/** Bank questions this screen showed lately, so the next games ask others */
const BANK_SEEN_KEY = 'moviolaBankSeen'
const BANK_SEEN_LIMIT = 300
const HEARTBEAT_MS = 4000
/** Set by a TV that closed its room for a new one, so the next page load opens a fresh room */
const FRESH_ROOM_KEY = 'moviolaFreshRoom'
/** Time for the closing snapshot to leave before the channel is shut */
const CLOSE_FLUSH_MS = 600
const PAD_HELLO_MS = 15000
const PAD_TIMEOUT_MS = 40000
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// In the footer of every screen, so a TV and a phone can be checked against the latest release at a glance
document.getElementById('buildVersion')!.textContent = versionLabel(import.meta.env.VITE_VERSION, import.meta.env.VITE_BUILD_TIME)

// ── Remote control ──────────────────────────────────────────────────────────

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/**
 * The arrows move focus to the nearest control that way, as a TV's own menus do: many TV browsers don't
 * move focus between the controls of a web page, and a remote has nothing else. Keys something else
 * already took (the «¿Cómo se juega?» popup) are left alone, and in a text field left and right move the
 * caret.
 */
document.addEventListener('keydown', (event) => {
	if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
	const direction = arrowDirection(event)
	if (!direction) return
	const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
	if ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && (direction === 'left' || direction === 'right')) return
	const controls = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0)
	const from = active && controls.includes(active) ? active : null
	const target = from
		? controls[
				nearestInDirection(
					from.getBoundingClientRect(),
					controls.map((el) => el.getBoundingClientRect()),
					direction,
				)
			]
		: controls[0]
	if (!target) return
	event.preventDefault()
	target.focus()
	target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
})

function withParams(extra: Record<string, string>) {
	const next = new URLSearchParams(DEMO && params.has('demo') ? { demo: '' } : {})
	for (const [key, value] of Object.entries(extra)) next.set(key, value)
	return `${location.origin}${location.pathname}?${next}`.replace(/=(&|$)/g, '$1')
}

function showMessage(title: string, text: string, action?: { label: string; href: string }) {
	app.innerHTML = `<div class="home"><h1><img src="/logo.svg" alt="Robaplanos"></h1><div class="panel"><h2>${esc(title)}</h2><p>${esc(text)}</p>${action ? `<a href="${action.href}"><button class="primary wide">${esc(action.label)}</button></a>` : ''}</div></div>`
}

const HOST_CODE_KEY = 'moviolaHostCode'

/** The host code typed on this device before, so the TV only asks for it once */
function savedHostCode(): string {
	try {
		return localStorage.getItem(HOST_CODE_KEY) ?? ''
	} catch {
		return '' // site data blocked: the code is asked for every time
	}
}

function saveHostCode(code: string) {
	try {
		if (code) localStorage.setItem(HOST_CODE_KEY, code)
		else localStorage.removeItem(HOST_CODE_KEY)
	} catch {
		// nothing to do: without storage the code is simply asked for again
	}
}

// ── Inicio ──────────────────────────────────────────────────────────────────

// The first tap or key press anywhere, on any screen, unlocks the sound. On the TV, «Crear partida» is
// often the only one it ever gets, since a phone can start the game; a listener added with the game's
// screen came too late for it. Captured, so no handler can swallow it.
document.addEventListener('pointerdown', unlockSound, true)
document.addEventListener('keydown', unlockSound, true)

function home() {
	app.innerHTML = `<div class="home">
		<h1><img src="/logo.svg" alt="Robaplanos"></h1>
		<p class="muted">Adivina la película por un fotograma, colócala en tu línea de tiempo y roba cuando puedas.</p>
		<button class="ghost wide" id="guide" data-guide-open>¿Cómo se juega?</button>
		<div class="panel">
			<h2>Crear partida</h2>
			<p class="muted">Este dispositivo será la pantalla: ponlo en la tele o donde lo vea todo el mundo.</p>
			<label id="hostCodeField" hidden><span><span class="beta">BETA</span> Código de anfitrión</span>
				<span class="code-row"><input id="hostCode" type="password" autocomplete="off" autocapitalize="none" spellcheck="false">
				<button type="button" class="ghost small" id="showCode" aria-label="Enseñar el código" aria-pressed="false">👁</button></span>
				<small class="muted">Robaplanos está en beta: para crear una partida hace falta un código.</small></label>
			<button class="primary wide big" id="create">Crear partida</button>
			<p class="bad" id="createError" hidden></p>
		</div>
		<form class="panel" id="joinForm">
			<h2>Unirse a una partida</h2>
			<p class="muted">Desde un móvil: escribe el código que enseña la tele, o escanea su QR.</p>
			<label>Código de la tele<input id="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="BCDFG-K7MPQX"></label>
			<button class="wide">Unirse</button>
			<p class="bad" id="joinError" hidden></p>
		</form>
		${DEMO ? '<p class="muted">Modo demostración: películas inventadas y sin servidor. Abre el enlace de unirse en otra pestaña de este navegador.</p>' : ''}
		<p class="muted version">${esc(buildLabel(import.meta.env.VITE_BUILD_TIME))}
			${offersReload(import.meta.env.VITE_STAGE) ? '<button class="ghost small" id="reload">Recargar la última versión</button>' : ''}</p>
	</div>`
	document.getElementById('guide')!.addEventListener('click', openGuide)
	const reload = document.getElementById('reload') as HTMLButtonElement | null
	reload?.addEventListener('click', () => {
		reload.disabled = true
		reload.textContent = 'Recargando…'
		void reloadLatest(browserReloadEnv())
	})
	const create = document.getElementById('create') as HTMLButtonElement
	// The remote starts on the main action, so the first press of OK creates the game
	create.focus({ preventScroll: true })
	const codeField = document.getElementById('hostCodeField') as HTMLElement
	const codeInput = document.getElementById('hostCode') as HTMLInputElement
	const createError = document.getElementById('createError')!
	// The eye shows what was typed, so a code typed with a remote can be checked before creating the game
	const showCode = document.getElementById('showCode') as HTMLButtonElement
	showCode.addEventListener('click', () => {
		const visible = codeInput.type === 'password'
		codeInput.type = visible ? 'text' : 'password'
		showCode.setAttribute('aria-pressed', String(visible))
		showCode.setAttribute('aria-label', visible ? 'Ocultar el código' : 'Enseñar el código')
	})
	const askForCode = (message: string) => {
		codeField.hidden = false
		createError.textContent = message
		createError.hidden = !message
		codeInput.focus()
	}
	// Demo mode has no server, so nobody to ask for a code
	if (!DEMO && !savedHostCode()) codeField.hidden = false
	// Enter (the OK key on a TV keyboard) creates the game straight from the code field
	codeInput.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return
		event.preventDefault()
		create.click()
	})
	create.addEventListener('click', async () => {
		const code = DEMO ? '' : codeInput.value.trim() || savedHostCode()
		if (!DEMO && !code) return askForCode('Escribe el código de anfitrión.')
		create.disabled = true
		// Shows at once that the press was taken: creating the room takes a moment
		create.textContent = 'Creando partida…'
		try {
			const session = await createRoom(code)
			saveHostCode(code)
			await host(session)
		} catch (error) {
			create.disabled = false
			create.textContent = 'Crear partida'
			if (error instanceof ApiError && error.status === 403) {
				// The saved code no longer works (it was changed, or mistyped): ask again
				saveHostCode('')
				codeInput.value = ''
				return askForCode(error.message)
			}
			createError.textContent = error instanceof Error ? error.message : 'No se ha podido crear la partida.'
			createError.hidden = false
		}
	})
	document.getElementById('joinForm')!.addEventListener('submit', (event) => {
		event.preventDefault()
		const code = parseJoinCode((document.getElementById('code') as HTMLInputElement).value)
		if (code) {
			location.href = withParams({ sala: code.room, inv: code.invite })
			return
		}
		const joinError = document.getElementById('joinError')!
		joinError.textContent = 'Escribe el código completo que sale en la tele, por ejemplo BCDFG-K7MPQX.'
		joinError.hidden = false
	})
}

// ── Pantalla ────────────────────────────────────────────────────────────────

async function host(session: Session, saved?: unknown) {
	let channel: Channel | null = null
	let ui: ReturnType<typeof createUi> | null = null
	const pads = new Map<string, { team: number | null; seen: number; device?: string }>()

	// Saving starts once the game exists: its constructor already publishes while it sets up its teams
	let save: (() => void) | null = null
	// A soundtrack turn's clip plays on the screen only: again with each new level, and it stops as soon
	// as the film can no longer be guessed (see `turnClip`), however the question ended
	let clipKey = ''
	const playTurnClip = (snapshot: Snapshot) => {
		const url = turnClip(snapshot)
		const extra = snapshot.clue?.kind === 'soundtrack' ? snapshot.clue.extra.length : 0
		const key = url ? `${snapshot.turn}:${extra}:${url}` : ''
		if (key === clipKey) return
		clipKey = key
		if (url) playClip(url)
		else stopClip()
	}
	// Once the room is closed nothing more goes out, and nothing is saved for a reload to resume
	let closing = false
	// The performer's title, sealed for its phone alone (seal.ts). Sealing takes a moment, so the first
	// snapshots of a performance go without it and the sealed one follows; the TV's own copy never has it.
	let sealed: { key: string; secret: Sealed } | null = null
	let sealing = ''
	const outgoing = (snapshot: Snapshot): Snapshot => {
		const performer = game.performer()
		if (!performer) return snapshot
		const { pad, ...secret } = performer
		const key = JSON.stringify(performer)
		if (sealed?.key === key) return { ...snapshot, secret: sealed.secret }
		if (sealing !== key) {
			sealing = key
			// Without Web Crypto (a plain-http page) it fails, and the performer never gets the title
			void seal(snapshot.room, pad, secret)
				.then((box) => {
					sealed = { key, secret: box }
					if (!closing) channel?.publish(outgoing(clone(game.snap)))
				})
				.catch(() => {})
		}
		return snapshot
	}
	const publish = (snapshot: Snapshot) => {
		if (closing) return
		ui?.update(snapshot)
		playTurnClip(snapshot)
		// Not while the game is being built (its constructor publishes already): there is no channel yet
		if (channel) channel.publish(outgoing(snapshot))
		if (snapshot.phase === 'lobby') saveOptions(snapshot.opts)
		save?.()
	}
	const tmdb = DEMO ? makeTmdb(session.token) : cachedDiscover(makeTmdb(session.token), browserStorage())
	const game = new Game(
		{
			tmdb,
			sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
			now: () => performance.now(),
			tapGuardMs: GUARD_MS,
			random: Math.random,
			played: playedMovies(),
			onChange: publish,
			soundtrack: makeSoundtrack(session.token),
			emojis: (film) => fetchEmojiPlot(session, film.id),
			contentFilms: (cats) => fetchContentFilms(session, cats),
			turnQuestions: (film) => fetchTurnQuestions(session, film.id),
			scenes: DEMO ? demoScenes(40) : SCENES,
			bank: questionBank(session),
			soloBest: soloBest(),
			today: () => new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }),
		},
		session.room,
	)
	save = () => saveHost(session, game.save())
	game.setOptions(loadOptions())
	// Back from a reload: the same room, scores, turn and movie
	if (saved) {
		// A save it can't use (an older format, a damaged one) must not break the screen on every reload
		const restored = await game.restore(saved).catch(() => false)
		if (!restored) forgetHost()
	}
	if (DEMO) Object.assign(window, { moviola: game }) // para curiosear y para las pruebas de navegador

	const countPads = () => {
		const counts: Record<number, number> = {}
		const now = Date.now()
		for (const [id, pad] of pads) {
			if (now - pad.seen > PAD_TIMEOUT_MS) pads.delete(id)
			else if (pad.team != null) counts[pad.team] = (counts[pad.team] ?? 0) + 1
		}
		game.setPads(counts)
	}

	const onPadMessage = (message: PadMessage) => {
		if (!message || typeof message.pad !== 'string') return
		if (closing) {
			const reply = closingReply(message, game.snap)
			if (reply) channel?.publish(reply)
			return
		}
		if (message.t === 'hello') {
			// Hellos repeat every few seconds: only a new phone, or one that switched team, gets a bubble
			const known = pads.get(message.pad)
			const announced = known?.device != null
			if (message.device != null && (!announced || known.team !== message.team)) {
				const team = message.team == null ? null : game.snap.teams[message.team]?.name
				if (message.team == null || team) ui?.toast(joinMessage(message.device, team ?? null))
			}
			pads.set(message.pad, { team: message.team, seen: Date.now(), device: message.device })
			countPads()
			channel?.publish(outgoing(clone(game.snap))) // quien acaba de llegar necesita el estado ya
		} else if (message.t === 'addTeam') {
			game.addTeam() // the engine ignores it outside the lobby or with the room full
		} else if (message.t === 'cmd') {
			pads.set(message.pad, { ...pads.get(message.pad), team: message.team, seen: Date.now() }) // keeps its name, so no second bubble
			void game.command(message.team, message.cmd, message.pad) // the pad: only a performer's orders need it
		}
	}

	app.innerHTML = ''
	// The QR and the typed code appear once the first invite arrives
	/**
	 * Rooms are signed tokens with no server state, so closing one means the screen stops: a last
	 * `closed` snapshot tells the phones, then no heartbeat, no channel and no saved game. The page then
	 * loads again, as a new room (`FRESH_ROOM_KEY`) or as the home screen.
	 */
	const closeRoom = async (next: 'lobby' | 'home') => {
		if (closing) return
		closing = true
		clearInterval(heartbeat)
		forgetHost()
		channel?.publish(closedSnapshot(game.snap))
		await new Promise((resolve) => setTimeout(resolve, CLOSE_FLUSH_MS))
		channel?.close()
		if (next === 'lobby') markFreshRoom()
		location.replace(withParams({}))
	}
	const reload = offersReload(import.meta.env.VITE_STAGE) ? () => void reloadLatest(browserReloadEnv()) : undefined
	ui = createUi(app, {
		role: 'host',
		team: null,
		host: game,
		search: makeTmdb(session.token),
		act: (team, cmd) => void game.command(team, cmd),
		closeRoom: (next) => void closeRoom(next),
		souvenir: souvenirActions(session),
		reload,
	})
	channel = openChannel(session, onPadMessage, (status) => ui?.setStatus(status))
	ui.update(clone(game.snap))
	keepInviteFresh(session, (invite) => ui?.setJoin(withParams({ sala: session.room, inv: invite }), formatJoinCode(session.room, invite)))

	// El latido repara mensajes perdidos y pone al día a los espectadores, que no pueden pedir el estado
	const heartbeat = setInterval(() => {
		countPads()
		channel?.publish(outgoing(clone(game.snap)))
	}, HEARTBEAT_MS)
	addEventListener('beforeunload', (event) => {
		if (!closing && game.snap.phase !== 'lobby' && game.snap.phase !== 'end') event.preventDefault()
	})
}

/**
 * The invite lasts only minutes, so the screen asks for a new one before the one shown runs out, and
 * at once when it comes back into view (a hidden tab's timers are slowed down). A reloaded screen
 * comes through here too, so its invite is always fresh, never one kept from before.
 */
function keepInviteFresh(session: Session, show: (invite: string) => void) {
	let timer = 0
	let asking = false
	const refresh = async () => {
		if (asking) return
		clearTimeout(timer)
		let delay = INVITE_REFRESH_MS
		if (!document.hidden) {
			asking = true
			try {
				show(await fetchInvite(session))
			} catch {
				delay = INVITE_RETRY_MS // the code on screen is still good for a while: try again soon
			}
			asking = false
		}
		timer = window.setTimeout(refresh, delay)
	}
	document.addEventListener('visibilitychange', () => {
		if (!document.hidden) void refresh()
	})
	void refresh()
}

function loadOptions(): Partial<Options> {
	try {
		// The game drops what older versions saved for the kinds (`clues`) and cleans the weights
		return JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}')
	} catch {
		return {}
	}
}
/** Some browsers throw on merely reading `localStorage` when site data is blocked */
function browserStorage(): Storage | null {
	try {
		return localStorage
	} catch {
		return null
	}
}

const souvenirActions = (session: Session): SouvenirActions => ({
	sendMessage: (text) => sendMessage(session, text),
	// Sharing is switched off in infra/mail.ts for now; `VITE_POSTER_EMAIL=on npm run demo` shows it
	...(import.meta.env.VITE_POSTER_EMAIL === 'on' ? { emailPoster: (email, image, merch) => emailPoster(session, email, image, merch) } : {}),
})

/** The question bank through the API, with what this screen showed lately kept in the browser */
function questionBank(session: Session): QuestionBank {
	const ids = new Set<string>()
	try {
		const stored = JSON.parse(localStorage.getItem(BANK_SEEN_KEY) ?? '[]')
		if (Array.isArray(stored)) for (const id of stored) if (typeof id === 'string') ids.add(id)
	} catch {
		// nothing remembered: every question is new
	}
	return {
		questions: (films) => fetchBankQuestions(session, films),
		yearHints: (years) => fetchYearHints(session, years),
		votes: (counts) => void sendBankVotes(session, counts).catch(() => {}), // lost counts only cost a little variety
		recent: {
			has: (id) => ids.has(id),
			add: (id) => {
				ids.delete(id)
				ids.add(id) // a Set keeps insertion order: the oldest are forgotten first
				for (const oldest of ids) {
					if (ids.size <= BANK_SEEN_LIMIT) break
					ids.delete(oldest)
				}
				try {
					localStorage.setItem(BANK_SEEN_KEY, JSON.stringify([...ids]))
				} catch {
					// without storage they are only remembered until the page closes
				}
			},
		},
	}
}

/** The solo player's best score on this screen; without storage it lasts until the page closes */
function soloBest() {
	let best: number | null = null
	try {
		const stored = Number.parseInt(localStorage.getItem(SOLO_BEST_KEY) ?? '', 10)
		if (Number.isInteger(stored)) best = stored
	} catch {
		// nothing remembered: the first solo game sets the record
	}
	return {
		get: () => best,
		set(score: number) {
			best = score
			try {
				localStorage.setItem(SOLO_BEST_KEY, String(score))
			} catch {
				// kept in memory only
			}
		},
	}
}

/** Movies played on this screen, kept in the browser so the next games skip them */
function playedMovies(): PlayedMovies {
	if (DEMO) return new Set() // demo ids would clash with real TMDB ids
	const ids = new Set<number>()
	try {
		const stored = JSON.parse(localStorage.getItem(PLAYED_KEY) ?? '[]')
		if (Array.isArray(stored)) for (const id of stored) if (Number.isInteger(id)) ids.add(id)
	} catch {
		// nothing remembered: every movie is new
	}
	const save = () => {
		try {
			localStorage.setItem(PLAYED_KEY, JSON.stringify([...ids])) // a Set keeps insertion order, oldest first
		} catch {
			// without storage they are only remembered until the page closes
		}
	}
	return {
		has: (id) => ids.has(id),
		add: (id) => {
			ids.delete(id) // re-adding moves a replayed movie to the end, so it is not among the first forgotten
			ids.add(id)
			for (const oldest of ids) {
				if (ids.size <= PLAYED_LIMIT) break
				ids.delete(oldest)
			}
			save()
		},
		clear: () => {
			ids.clear()
			save()
		},
		get size() {
			return ids.size
		},
	}
}

function saveHost(session: Session, game: unknown) {
	try {
		sessionStorage.setItem(HOST_KEY, JSON.stringify({ session, game }))
	} catch {
		// full or blocked: a reload will start from the home screen, as before
	}
}

function forgetHost() {
	try {
		sessionStorage.removeItem(HOST_KEY)
	} catch {
		// nothing stored, nothing to forget
	}
}

function markFreshRoom() {
	try {
		sessionStorage.setItem(FRESH_ROOM_KEY, '1')
	} catch {
		// without storage the TV opens on the home screen instead of a new lobby
	}
}

/** Whether the TV asked for a new room before this load; asked only once */
function takeFreshRoom(): boolean {
	try {
		const fresh = sessionStorage.getItem(FRESH_ROOM_KEY) === '1'
		sessionStorage.removeItem(FRESH_ROOM_KEY)
		return fresh
	} catch {
		return false
	}
}

/** A new room straight away, with the host code this TV already gave; the home screen if that fails */
async function hostNewRoom() {
	showMessage('Nueva partida', 'Abriendo una sala nueva…')
	try {
		await host(await createRoom(DEMO ? '' : savedHostCode()))
	} catch {
		home()
	}
}

function savedHost() {
	try {
		return readSavedHost(sessionStorage.getItem(HOST_KEY))
	} catch {
		return null
	}
}

function saveOptions(options: Options) {
	try {
		localStorage.setItem(OPTIONS_KEY, JSON.stringify(options))
	} catch {
		// sin almacenamiento, simplemente no se recuerdan
	}
}

// ── Mando y espectador ──────────────────────────────────────────────────────

/** The phone's room session: the one saved in this tab, so a reload needs no new invite, or a new one with `invite` */
async function padSession(room: string, invite: string | undefined): Promise<Session> {
	const saved = readSavedPad(sessionStorage.getItem(PAD_SESSION_KEY), room)
	if (saved) return saved
	if (!invite) throw new Error('Escanea el QR de la tele o escribe el código completo que sale en ella.')
	const session = await joinRoom(room, invite)
	sessionStorage.setItem(PAD_SESSION_KEY, JSON.stringify(session))
	return session
}

async function join(room: string, invite: string | undefined) {
	showMessage(`Sala ${room}`, 'Conectando…')
	let session: Session
	try {
		session = await padSession(room, invite)
	} catch (error) {
		return showMessage('No se ha podido entrar', error instanceof Error ? error.message : 'Revisa el código de sala.', { label: 'Volver', href: withParams({}) })
	}
	// The id is also the key to a performer's title (seal.ts): it only ever goes to the screen, never shown
	// An id kept from before (a short Math.random one) would make a weak key: such a tab gets a new one
	const kept = sessionStorage.getItem('moviolaPad')
	const padId = kept && /^[0-9a-f]{32}$/.test(kept) ? kept : newPadId()
	sessionStorage.setItem('moviolaPad', padId)
	const teamKey = `moviolaTeam:${room}`
	const stored = sessionStorage.getItem(teamKey)
	let choice: number | null | undefined = stored == null ? undefined : stored === 'viewer' ? null : Number(stored)
	let latest: Snapshot | null = null
	/** The screen closed the room: everything this phone still has running ignores what comes */
	let closed = false
	let ui: ReturnType<typeof createUi> | null = null

	/** Every phone tries the turn's secret; only the performer's opens it (seal.ts) */
	let triedBox = ''
	const openSecret = (snapshot: Snapshot) => {
		const box = snapshot.secret?.box ?? ''
		if (box === triedBox || choice == null) return
		triedBox = box
		if (!snapshot.secret) return ui?.setSecret(null)
		void unseal(snapshot.room, padId, snapshot.secret).then((secret) => {
			if (triedBox === box) ui?.setSecret(secret)
		})
	}

	const device = deviceName(navigator.userAgent)
	// The name goes only once the phone has chosen a team or to watch: before that it isn't a viewer yet
	const hello = () => channel.publish({ t: 'hello', pad: padId, team: choice ?? null, device: choice === undefined ? undefined : device } satisfies PadMessage)

	function startUi() {
		app.innerHTML = ''
		const team = choice ?? null
		ui = createUi(app, {
			role: team == null ? 'viewer' : 'pad',
			team,
			search: makeTmdb(session.token),
			changeTeam,
			act: (teamId, cmd) => channel.publish({ t: 'cmd', pad: padId, team: teamId, cmd } satisfies PadMessage),
			souvenir: souvenirActions(session),
		})
		if (latest) ui.update(latest)
		hello()
	}

	function showPicker(snapshot: Snapshot) {
		// A team can only be added while the teams are being set up, and up to the room's limit
		const canAdd = snapshot.phase === 'lobby' && snapshot.teams.length < MAX_TEAMS
		app.innerHTML = `<div class="home"><h1><img src="/logo.svg" alt="Robaplanos"></h1><div class="panel"><h2>Sala ${esc(room)}</h2><p>¿Con qué equipo jugáis?</p>
			<div class="teams-pick">${snapshot.teams.map((t) => `<button class="team-pick" data-team="${t.id}" style="--c:${t.color}"><span class="token">${characterSvg(t.avatar, t.color, 'happy')}</span>${esc(t.name)}</button>`).join('')}
			${canAdd ? '<button class="ghost" data-add-team>Añadir otro equipo</button>' : ''}
			<button data-team="viewer">Solo mirar (espectador)</button></div>
			<p class="muted">Después podréis cambiar el nombre del equipo, o cambiar de equipo.</p></div></div>`
	}

	/**
	 * Plays for another team, or goes back to the picker when none is given. A reload is the simplest
	 * way to drop the running screen and its listeners; the stored team is what it comes back as.
	 */
	function changeTeam(team?: number) {
		if (team === undefined) sessionStorage.removeItem(teamKey)
		else sessionStorage.setItem(teamKey, String(team))
		location.reload()
	}

	app.addEventListener('click', (event) => {
		if (ui) return
		if ((event.target as HTMLElement).closest('[data-add-team]')) return channel.publish({ t: 'addTeam', pad: padId } satisfies PadMessage)
		const button = (event.target as HTMLElement).closest<HTMLElement>('[data-team]')
		if (!button) return
		unlockSound() // this tap is what lets an iPhone play the «your turn» chime later
		choice = button.dataset.team === 'viewer' ? null : Number(button.dataset.team)
		sessionStorage.setItem(teamKey, choice == null ? 'viewer' : String(choice))
		startUi()
	})

	const channel = openChannel(
		session,
		(snapshot: Snapshot) => {
			if (closed || !snapshot || snapshot.room !== room) return
			if (snapshot.closed) return roomClosed()
			latest = snapshot
			if (ui) {
				ui.update(snapshot)
				return openSecret(snapshot)
			}
			if (choice !== undefined && (choice === null || snapshot.teams[choice])) return startUi()
			showPicker(snapshot)
		},
		(status) => {
			if (closed) return
			ui?.setStatus(status)
			if (status === 'online') hello()
		},
	)

	/**
	 * The screen closed the room: this phone stops (channel, hellos, the «not found» check) and forgets
	 * it, and the address loses the room and invite, so a reload or a heartbeat can't bring it back.
	 */
	function roomClosed() {
		if (closed) return
		closed = true
		clearInterval(helloTimer)
		clearTimeout(notFoundTimer)
		channel.close()
		history.replaceState(null, '', withParams({}))
		ui = null
		try {
			sessionStorage.removeItem(PAD_SESSION_KEY)
			sessionStorage.removeItem(teamKey)
		} catch {
			// nothing stored, nothing to forget
		}
		showMessage('La partida ha terminado', 'La tele ha cerrado la sala. Para jugar otra, escanea el QR nuevo que sale en ella.', { label: 'Volver al inicio', href: withParams({}) })
	}

	const helloTimer = setInterval(hello, PAD_HELLO_MS)
	const notFoundTimer = setTimeout(() => {
		if (!latest) showMessage('No encuentro esa sala', `Comprueba el código ${room} y que la pantalla tenga la partida abierta.`, { label: 'Volver', href: withParams({}) })
	}, 8000)
}

const room = params.get('sala')?.trim().toUpperCase()
const plan = startupPlan(room, room ? null : savedHost(), !room && takeFreshRoom())
if (plan.kind === 'join') void join(plan.room, params.get('inv')?.trim().toUpperCase())
else if (plan.kind === 'newRoom') void hostNewRoom()
else if (plan.kind === 'resume') void host(plan.saved.session, plan.saved.game)
else home()
