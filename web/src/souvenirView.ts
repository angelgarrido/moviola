// The results screen's souvenir: the night's poster, who played (typed on a phone, and on the TV's poster
// as it is typed), «Otro póster», «Guardar», «Compartir» and the box to leave us a message.
// Its fields stay out of the HTML `ui.ts` repaints, so a repaint never loses what someone is writing.
import { MAX_CAST } from './game'
import { mailedPoster, savePoster } from './posterImage'
import { type PosterData, posterSvg } from './posters'
import type { Command, Snapshot } from './types'

export interface SouvenirActions {
	sendMessage: (text: string) => Promise<void>
	/** `image`: a JPEG in base64; `merch`: they ticked the box that asks for the merchandise. Missing: no «Compartir». */
	emailPoster?: (email: string, image: string, merch: boolean) => Promise<void>
}

/** Typing reaches the TV at most this often */
const TYPING_MS = 200
/** How long what was just typed here wins over the snapshots still on their way */
const OWN_TEXT_MS = 1500
/** Mirrors `MAX_MESSAGE` in functions/src/souvenir.ts */
const MAX_MESSAGE = 1000

/**
 * `team`: the one this device gives orders for on the results screen, or null when it only looks
 * (the TV while there are phones, a viewer).
 */
export function createSouvenirView(root: HTMLElement, team: (s: Snapshot) => number | null, act: (team: number, cmd: Command) => void, actions: SouvenirActions) {
	const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-souvenir="${name}"]`)
	let snap: Snapshot | null = null
	let typed = ''
	let typedAt = Number.NEGATIVE_INFINITY
	let typingTimer = 0
	let sharing = false
	let drafts = { email: '', message: '' }

	const shareHtml = `<form class="share" data-souvenir="shareForm" novalidate hidden>
				<p><b>Os lo mandamos por correo.</b> Y además del póster, ¡merchandising de nicho!</p>
				<label>Correo electrónico<input type="email" data-souvenir="email" data-keep="1" autocomplete="email" inputmode="email" placeholder="nombre@correo.com"></label>
				<label class="check"><input type="checkbox" data-souvenir="merch">Sí, quiero recibir también el merchandising</label>
				<p class="muted">Solo guardamos la dirección si marcáis la casilla, y solo para eso.</p>
				<button class="primary" type="submit">Enviar el póster</button>
				<p data-souvenir="shared" role="status"></p>
			</form>`

	/** The poster and its controls */
	function posterHtml(s: Snapshot, device: 'tv' | 'phone') {
		if (!s.souvenir) return ''
		const writes = team(s) !== null
		if (device === 'tv' && !writes)
			return `<div class="souvenir"><div class="poster" data-souvenir="poster"></div><p class="muted">Desde el móvil podéis escribir quién ha jugado, guardar el póster y dejarnos un mensaje.</p></div>`
		const cast = writes ? `<label>¿Quién ha jugado?<input type="text" data-souvenir="cast" data-keep="1" maxlength="${MAX_CAST}" autocomplete="off" placeholder="Ana, Luis, la abuela…"></label>` : ''
		return `<div class="souvenir"><div class="poster" data-souvenir="poster"></div>
			${cast}
			<div class="souvenir-actions">${writes ? '<button class="ghost" data-souvenir="another">Otro póster</button>' : ''}<button data-souvenir="save">Guardar</button>${actions.emailPoster ? '<button data-souvenir="share" aria-expanded="false">Compartir</button>' : ''}</div>
			<p class="muted" data-souvenir="saved" role="status"></p>
			${actions.emailPoster ? shareHtml : ''}</div>`
	}

	/** One box for anything they want to tell us */
	function messageHtml(s: Snapshot, device: 'tv' | 'phone') {
		if (!s.souvenir || (device === 'tv' && team(s) === null)) return ''
		return `<form class="message-box" data-souvenir="messageForm">
			<h2>¿Qué os ha parecido?</h2>
			<textarea data-souvenir="message" data-keep="1" rows="3" maxlength="${MAX_MESSAGE}" aria-label="Vuestro mensaje" placeholder="Lo que os ha gustado, lo que falla, lo que echáis de menos…"></textarea>
			<button type="submit">Enviar mensaje</button>
			<p data-souvenir="messaged" role="status"></p>
		</form>`
	}

	/** What the poster shows here: this device's own text while it is being typed, the room's otherwise */
	function posterData(s: Snapshot): PosterData {
		const field = find<HTMLInputElement>('cast')
		const own = field && (field === document.activeElement || performance.now() - typedAt < OWN_TEXT_MS)
		return { teams: s.teams, souvenir: { ...s.souvenir!, ...(own ? { cast: field.value } : {}) } }
	}

	function drawPoster() {
		const box = find('poster')
		if (!snap?.souvenir || !box) return
		const svg = posterSvg(posterData(snap))
		if (box.dataset.drawn === svg) return
		box.dataset.drawn = svg
		box.innerHTML = svg
	}

	function update(s: Snapshot) {
		snap = s
		if (!s.souvenir) {
			sharing = false
			drafts = { email: '', message: '' }
			return
		}
		const cast = find<HTMLInputElement>('cast')
		if (cast && cast !== document.activeElement && performance.now() - typedAt >= OWN_TEXT_MS) cast.value = s.souvenir.cast
		for (const name of ['email', 'message'] as const) {
			const field = find<HTMLInputElement>(name)
			if (field && !field.value && field !== document.activeElement) field.value = drafts[name]
		}
		showShare()
		drawPoster()
	}

	function showShare() {
		const form = find('shareForm')
		if (!form) return
		form.hidden = !sharing
		find('share')!.setAttribute('aria-expanded', String(sharing))
	}

	function sendCast() {
		clearTimeout(typingTimer)
		typingTimer = 0
		const from = snap && team(snap)
		if (from != null) act(from, { a: 'cast', text: typed })
	}

	/** Runs a button's work with the button off, and says how it went under it */
	async function work(button: HTMLButtonElement, status: HTMLElement, doing: string, done: string, job: () => Promise<void>) {
		button.disabled = true
		status.className = 'muted'
		status.textContent = doing
		try {
			await job()
			status.className = 'good'
			status.textContent = done
			return true
		} catch (error) {
			status.className = 'bad'
			status.textContent = error instanceof Error && !(error instanceof DOMException) ? error.message : 'No ha salido. Probad otra vez.'
			return false
		} finally {
			button.disabled = false
		}
	}

	root.addEventListener('input', (event) => {
		const field = event.target as HTMLInputElement
		const name = field.dataset?.souvenir
		if (name === 'email' || name === 'message') drafts[name] = field.value
		if (name !== 'cast') return
		typed = field.value
		typedAt = performance.now()
		drawPoster()
		typingTimer ||= window.setTimeout(sendCast, TYPING_MS)
	})

	root.addEventListener('keydown', (event) => {
		const field = event.target as HTMLElement
		if (event.key === 'Enter' && field.dataset?.souvenir === 'cast') field.blur() // hides the phone's keyboard, so the poster is in view
	})

	root.addEventListener('click', (event) => {
		const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-souvenir]')
		if (!button || !snap?.souvenir) return
		const what = button.dataset.souvenir
		if (what === 'another') {
			const from = team(snap)
			if (from !== null) act(from, { a: 'poster' })
		}
		if (what === 'save') {
			const data = posterData(snap)
			void work(button, find('saved')!, 'Preparando el póster…', 'Póster listo.', () => savePoster(data))
		}
		if (what === 'share') {
			sharing = !sharing
			showShare()
			if (sharing) find('email')!.focus()
		}
	})

	root.addEventListener('submit', (event) => {
		const form = event.target as HTMLFormElement
		const name = form.dataset.souvenir
		if (!name || !snap?.souvenir) return
		event.preventDefault()
		const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
		if (name === 'messageForm') {
			const field = find<HTMLTextAreaElement>('message')!
			const text = field.value.trim()
			if (!text) return field.focus()
			void work(button, find('messaged')!, 'Enviando…', 'Mensaje enviado. ¡Gracias!', () => actions.sendMessage(text)).then((sent) => {
				if (!sent) return
				drafts.message = ''
				field.value = ''
			})
		}
		const { emailPoster } = actions
		if (name === 'shareForm' && emailPoster) {
			const field = find<HTMLInputElement>('email')!
			const status = find('shared')!
			if (!field.value.trim() || !field.checkValidity()) {
				status.className = 'bad'
				status.textContent = 'Escribid una dirección de correo.'
				return field.focus()
			}
			const email = field.value.trim()
			const merch = find<HTMLInputElement>('merch')!.checked
			const data = posterData(snap)
			void work(button, status, 'Enviando…', `Enviado a ${email}.`, async () => emailPoster(email, await mailedPoster(data), merch))
		}
	})

	return { posterHtml, messageHtml, update }
}
