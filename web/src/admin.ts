// The admin page (`/admin`): see and edit the question bank. Asks for the host code and the admin key,
// which go to the server once and are never kept; the short-lived token it gets back sits in
// sessionStorage, so closing the tab ends the session.
// Everything that comes from the bank is drawn with textContent, never as HTML: a question's text was
// written by a model from web pages, and the page holds a token that can edit the bank.

import './admin.css'
import { type AdminDetail, AdminError, type AdminFilter, type AdminKind, type AdminRow, type AdminSort, adminApi, DEMO, type Difficulty, type QuestionEdit } from './adminApi'
import { DEMO_CLIP, playClip, stopClip, unlockSound } from './sound'

const TOKEN_KEY = 'moviola.admin'

const KIND_LABELS: Record<AdminKind, string> = {
	trivia: 'Quiz',
	curiosity: 'Curiosidad',
	'emoji-plot': 'Emojis',
	quote: 'Frase',
	soundtrack: 'Banda sonora',
}
const SORT_LABELS: Record<AdminSort, string> = { dislikes: 'Más «no me gusta»', wrong: 'Más «incorrecta»', shown: 'Más vistas', newest: 'Más nuevas' }
/** What an emoji question draws; one without a variant is an older plot */
const EMOJI_VARIANT_LABELS: Record<'title' | 'plot', string> = { title: 'Título en emojis', plot: 'Argumento en emojis' }

const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' }
const FEEDBACK_KINDS: Record<string, string> = { frame: 'Fotograma', poster: 'Póster', cast: 'Reparto', tagline: 'Eslogan', synopsis: 'Sinopsis' }

type Props = { class?: string; text?: string; title?: string; type?: string; value?: string; placeholder?: string; href?: string }

/** An element with its text set as text: the only way this page puts data on screen */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag)
	if (props.class) node.className = props.class
	if (props.text !== undefined) node.textContent = props.text
	if (props.title) node.title = props.title
	if (props.type) node.setAttribute('type', props.type)
	if (props.placeholder) node.setAttribute('placeholder', props.placeholder)
	if (props.value !== undefined && 'value' in node) (node as HTMLInputElement).value = props.value
	// Only web links: a source URL from the bank must never become a `javascript:` link
	if (props.href && /^https?:\/\//.test(props.href)) {
		node.setAttribute('href', props.href)
		node.setAttribute('target', '_blank')
		node.setAttribute('rel', 'noopener noreferrer')
	}
	for (const child of children) if (child !== null) node.append(child)
	return node
}

function select<T extends string>(labels: Record<T, string>, value: string, empty?: string): HTMLSelectElement {
	const node = el('select')
	if (empty) node.append(el('option', { value: '', text: empty }))
	for (const [key, label] of Object.entries(labels) as [T, string][]) node.append(el('option', { value: key, text: label }))
	node.value = value
	return node
}

// ─── Session ─────────────────────────────────────────────────────────────────────────────────────

function storedToken(): string | null {
	try {
		const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { token: string; exp: number } | null
		return saved && saved.exp > Date.now() / 1000 + 30 ? saved.token : null
	} catch {
		return null
	}
}

function saveToken(token: string, exp: number) {
	try {
		sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp }))
	} catch {
		// Private mode: the session lasts until the page reloads
	}
}

function forgetToken() {
	try {
		sessionStorage.removeItem(TOKEN_KEY)
	} catch {}
}

const root = document.getElementById('admin') as HTMLElement
let token = storedToken()

/** Any 401 means the token expired or the key changed: back to the login */
function handle(error: unknown, where: HTMLElement) {
	if (error instanceof AdminError && error.status === 401) {
		forgetToken()
		token = null
		return showLogin('La sesión ha caducado. Vuelve a entrar.')
	}
	const message = error instanceof Error ? error.message : String(error)
	const problems = error instanceof AdminError ? error.problems : []
	where.replaceChildren(el('p', { class: 'error', text: message }), ...(problems.length ? [el('ul', { class: 'problems' }, ...problems.map((p) => el('li', { text: p })))] : []))
}

function header(): HTMLElement {
	const out = el('button', { class: 'ghost', text: 'Salir', type: 'button' })
	out.onclick = () => {
		forgetToken()
		token = null
		showLogin()
	}
	return el('header', { class: 'top' }, el('h1', { text: 'Moviola · Banco de preguntas' }), DEMO ? el('span', { class: 'tag', text: 'demo' }) : null, token ? out : null)
}

function showLogin(message = '') {
	stopClip()
	const code = el('input', { type: 'password', placeholder: 'Código de anfitrión' })
	const key = el('input', { type: 'password', placeholder: 'Clave de administración' })
	code.autocomplete = 'off'
	key.autocomplete = 'off'
	const status = el('p', { class: 'error', text: message })
	const submit = el('button', { type: 'submit', text: 'Entrar' })
	const form = el('form', { class: 'login' }, el('label', { text: 'Código de anfitrión' }, code), el('label', { text: 'Clave de administración' }, key), submit, status)
	form.onsubmit = async (event) => {
		event.preventDefault()
		submit.disabled = true
		status.textContent = ''
		try {
			const session = await adminApi.login(code.value, key.value)
			token = session.token
			saveToken(session.token, session.exp)
			showBank()
		} catch (error) {
			status.textContent = error instanceof Error ? error.message : String(error)
		} finally {
			// The values are not kept anywhere: cleared even when the login worked
			code.value = ''
			key.value = ''
			submit.disabled = false
		}
	}
	root.replaceChildren(header(), form)
	code.focus()
}

// ─── The bank ────────────────────────────────────────────────────────────────────────────────────

const filter: AdminFilter = { sort: 'dislikes', page: 1, kind: '', status: '', film: '', q: '' }
/** The «Emojis» screen's own filters: always emoji clues, newest first unless asked */
const emojiFilter: AdminFilter = { sort: 'newest', page: 1, kind: 'emoji-plot', status: '', film: '', q: '', variant: '', quality: '' }
/** Which screen the list, its pager and an edit's refresh belong to */
let view: 'questions' | 'emojis' = 'questions'
const currentFilter = () => (view === 'emojis' ? emojiFilter : filter)

/** The two screens, as tabs under the header */
function tabs(): HTMLElement {
	const nav = el('nav', { class: 'tabs' })
	for (const [to, label, show] of [
		['questions', 'Preguntas', showBank],
		['emojis', 'Emojis', showEmojis],
	] as const) {
		const button = el('button', { class: view === to ? '' : 'ghost', type: 'button', text: label })
		button.onclick = show
		nav.append(button)
	}
	return nav
}

function showBank() {
	view = 'questions'
	const list = el('section', { class: 'list' })
	const detail = el('section', { class: 'detail' }, el('p', { class: 'muted', text: 'Elige una pregunta para verla y editarla.' }))
	const feedback = el('section', { class: 'feedback' })
	const film = el('input', { type: 'search', placeholder: 'Película o id de TMDB', value: filter.film })
	const search = el('input', { type: 'search', placeholder: 'Buscar en el texto', value: filter.q })
	const kind = select(KIND_LABELS, filter.kind ?? '', 'Todos los tipos')
	const status = select({ active: 'Activas', retired: 'Retiradas' }, filter.status ?? '', 'Activas y retiradas')
	const sort = select(SORT_LABELS, filter.sort)
	const apply = () => {
		Object.assign(filter, { film: film.value, q: search.value, kind: kind.value, status: status.value, sort: sort.value as AdminSort, page: 1 })
		void loadList(list, detail)
	}
	for (const control of [kind, status, sort]) control.onchange = apply
	const form = el('form', { class: 'filters' }, film, search, kind, status, sort, el('button', { type: 'submit', text: 'Filtrar' }))
	form.onsubmit = (event) => {
		event.preventDefault()
		apply()
	}
	const feedbackButton = el('button', { class: 'ghost', type: 'button', text: 'Votos en turnos de TMDB' })
	feedbackButton.onclick = () => void loadFeedback(feedback)
	root.replaceChildren(header(), tabs(), form, el('main', { class: 'panes' }, list, detail), el('div', { class: 'below' }, feedbackButton, feedback))
	void loadList(list, detail)
}

const QUALITY_LABELS = { '1': 'Calidad 1', '2': 'Calidad ≤ 2', '3': 'Calidad ≤ 3', '4': 'Calidad ≤ 4', '5': 'Calidad ≤ 5', none: 'Sin calidad' }

/** Every emoji clue, to see them at a glance and edit or retire them: the same detail and edit as any question */
function showEmojis() {
	view = 'emojis'
	stopClip()
	const list = el('section', { class: 'list' })
	const detail = el('section', { class: 'detail' }, el('p', { class: 'muted', text: 'Elige una pista para verla y editarla.' }))
	const film = el('input', { type: 'search', placeholder: 'Película o id de TMDB', value: emojiFilter.film })
	const variant = select({ title: 'Título', plot: 'Argumento' }, emojiFilter.variant ?? '', 'Título y argumento')
	const status = select({ active: 'Activas', retired: 'Retiradas' }, emojiFilter.status ?? '', 'Activas y retiradas')
	const quality = select(QUALITY_LABELS, emojiFilter.quality ?? '', 'Cualquier calidad')
	const sort = select(SORT_LABELS, emojiFilter.sort)
	const apply = () => {
		Object.assign(emojiFilter, { film: film.value, variant: variant.value, status: status.value, quality: quality.value, sort: sort.value as AdminSort, page: 1 })
		void loadList(list, detail)
	}
	for (const control of [variant, status, quality, sort]) control.onchange = apply
	const form = el('form', { class: 'filters' }, film, variant, status, quality, sort, el('button', { type: 'submit', text: 'Filtrar' }))
	form.onsubmit = (event) => {
		event.preventDefault()
		apply()
	}
	root.replaceChildren(header(), tabs(), form, el('main', { class: 'panes' }, list, detail))
	void loadList(list, detail)
}

async function loadList(list: HTMLElement, detail: HTMLElement) {
	if (!token) return showLogin()
	list.replaceChildren(el('p', { class: 'muted', text: 'Cargando…' }))
	try {
		const shown = currentFilter()
		const page = await adminApi.list(token, shown)
		const headings = view === 'emojis' ? ['Emojis', 'Película', 'Variante', 'Detalles', '👍', '👎', '✗', 'Vista'] : ['Pregunta', 'Respuesta', 'Tipo', 'Película', '👍', '👎', '✗', 'Vista']
		const table = el('table', {}, el('thead', {}, el('tr', {}, ...headings.map((h) => el('th', { text: h })))))
		const body = el('tbody')
		for (const row of page.rows) body.append(view === 'emojis' ? emojiRow(row, detail, list) : listRow(row, detail, list))
		table.append(body)
		const pager = el('nav', { class: 'pager' }, el('span', { text: `${page.total} ${view === 'emojis' ? 'pistas' : 'preguntas'} · página ${page.page} de ${page.pages}` }))
		for (const [label, to] of [
			['‹ Anterior', page.page - 1],
			['Siguiente ›', page.page + 1],
		] as const) {
			const button = el('button', { class: 'ghost', type: 'button', text: label })
			button.disabled = to < 1 || to > page.pages
			button.onclick = () => {
				shown.page = to
				void loadList(list, detail)
			}
			pager.append(button)
		}
		list.replaceChildren(page.rows.length ? table : el('p', { class: 'muted', text: `Ninguna ${view === 'emojis' ? 'pista' : 'pregunta'} con estos filtros.` }), pager)
	} catch (error) {
		handle(error, list)
	}
}

function listRow(row: AdminRow, detail: HTMLElement, list: HTMLElement): HTMLTableRowElement {
	const text = el(
		'td',
		{ class: 'text' },
		row.text,
		row.edited ? el('span', { class: 'tag', text: 'editada' }) : null,
		row.status !== 'active' ? el('span', { class: 'tag off', text: 'retirada' }) : null,
	)
	const tr = el(
		'tr',
		{ class: row.status === 'active' ? '' : 'retired' },
		text,
		el('td', { text: row.answer }),
		el('td', { text: row.variant ? EMOJI_VARIANT_LABELS[row.variant] : (KIND_LABELS[row.kind] ?? row.kind) }),
		el('td', { text: row.film }),
		el('td', { class: 'n', text: String(row.likes) }),
		el('td', { class: 'n', text: String(row.dislikes) }),
		el('td', { class: 'n', text: String(row.wrong) }),
		el('td', { class: 'n', text: String(row.shown) }),
	)
	return openable(tr, row, detail, list)
}

/** Clicking a row, or Enter on it, opens it in the detail pane */
function openable(tr: HTMLTableRowElement, row: AdminRow, detail: HTMLElement, list: HTMLElement): HTMLTableRowElement {
	tr.tabIndex = 0
	const open = () => {
		for (const other of list.querySelectorAll('tr.open')) other.classList.remove('open')
		tr.classList.add('open')
		void loadDetail(row.about, row.id, detail, list)
	}
	tr.onclick = open
	tr.onkeydown = (event) => {
		if (event.key === 'Enter') open()
	}
	return tr
}

/** One emoji clue: the emojis big, its film (a link to TMDB), what it draws, and the check's score and fix */
function emojiRow(row: AdminRow, detail: HTMLElement, list: HTMLElement): HTMLTableRowElement {
	const tmdb = /^film:(\d+)$/.exec(row.about)?.[1]
	const filmCell = el('td', {}, tmdb ? el('a', { href: `https://www.themoviedb.org/movie/${tmdb}`, text: row.film }) : row.film)
	// The link opens TMDB, not the row
	filmCell.querySelector('a')?.addEventListener('click', (event) => event.stopPropagation())
	const details = [DIFFICULTY_LABELS[row.difficulty] ?? row.difficulty, row.quality !== undefined ? `calidad ${row.quality}` : 'sin calidad'].join(' · ')
	const tr = el(
		'tr',
		{ class: row.status === 'active' ? '' : 'retired' },
		el(
			'td',
			{ class: 'text' },
			el('span', { class: 'emojis', text: row.text }),
			row.fixed ? el('span', { class: 'tag', text: 'arreglada', title: 'La revisión cambió los emojis antes de guardarla' }) : null,
			row.edited ? el('span', { class: 'tag', text: 'editada' }) : null,
			row.status !== 'active' ? el('span', { class: 'tag off', text: 'retirada' }) : null,
		),
		filmCell,
		el('td', { text: row.variant === 'title' ? 'Título' : 'Argumento' }),
		el('td', { text: details }),
		el('td', { class: 'n', text: String(row.likes) }),
		el('td', { class: 'n', text: String(row.dislikes) }),
		el('td', { class: 'n', text: String(row.wrong) }),
		el('td', { class: 'n', text: String(row.shown) }),
	)
	return openable(tr, row, detail, list)
}

async function loadDetail(about: string, id: string, detail: HTMLElement, list: HTMLElement) {
	if (!token) return showLogin()
	stopClip()
	detail.replaceChildren(el('p', { class: 'muted', text: 'Cargando…' }))
	try {
		const found = await adminApi.detail(token, about, id)
		detail.replaceChildren(...detailView(found, detail, list))
		detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
	} catch (error) {
		handle(error, detail)
	}
}

/** Which of the body's fields the form edits as «text» and «answer», as the server maps them */
function editable(body: AdminDetail['question']['body']) {
	const textField = body.kind === 'quote' ? 'quote' : body.kind === 'emoji' ? 'emojis' : body.kind === 'audio' ? null : 'text'
	const answerField = body.kind === 'truths' ? 'lie' : 'answer'
	return { textField, answerField, hasOptions: Array.isArray(body.options) }
}

function detailView({ question, film, facts }: AdminDetail, detail: HTMLElement, list: HTMLElement): Node[] {
	const body = question.body
	const { textField, answerField, hasOptions } = editable(body)
	const message = el('div', { class: 'message' })
	const nodes: Node[] = [
		el('h2', { text: film ? `${film.name}${film.year ? ` (${film.year})` : ''}` : question.about }),
		el(
			'p',
			{ class: 'meta' },
			`${question.type} · ${body.kind} · ${question.status === 'active' ? 'activa' : 'retirada'} · 👍 ${question.likes} · 👎 ${question.dislikes} · ✗ ${question.wrong} · vista ${question.shown}`,
			question.editedAt ? el('span', { class: 'tag', text: `editada ${question.editedAt.slice(0, 10)}` }) : null,
		),
	]
	if (body.kind === 'emoji') {
		nodes.push(el('p', { class: 'emojis big', text: String(body.emojis) }))
		nodes.push(el('p', { class: 'meta', text: question.quality !== undefined ? `Calidad según la revisión: ${question.quality} de 5` : 'Sin calidad (anterior a la puntuación)' }))
		if (question.fixedByCheck) nodes.push(el('p', { class: 'meta', text: `La revisión la arregló: ${question.fixedByCheck.reason}` }))
	}

	if (body.kind === 'audio') {
		const track = body.track as { title: string; artist: string; preview?: string; link?: string }
		nodes.push(el('p', { text: `${track.title} — ${track.artist}` }))
		if (track.preview) nodes.push(previewButton(track.preview))
		if (track.link) nodes.push(el('a', { href: track.link, text: 'Ver en el proveedor' }))
	}

	const form = el('form', { class: 'edit' })
	const text = textField ? el('textarea', { value: String(body[textField] ?? '') }) : null
	const answer = answerFieldInput(body, answerField)
	const options = hasOptions ? el('textarea', { value: (body.options as string[]).join('\n'), placeholder: 'Una opción por línea (ninguna o tres)' }) : null
	const difficulty = select(DIFFICULTY_LABELS, question.difficulty)
	if (text) form.append(el('label', { text: textField === 'quote' ? 'Frase' : textField === 'emojis' ? EMOJI_VARIANT_LABELS[body.variant === 'title' ? 'title' : 'plot'] : 'Pregunta' }, text))
	if (answer) form.append(el('label', { text: answerField === 'lie' ? 'Mentira' : 'Respuesta' }, answer))
	if (body.kind === 'truths') form.append(el('p', { class: 'muted', text: `Verdades: ${(body.truths as string[]).join(' · ')}` }))
	if (options) form.append(el('label', { text: 'Opciones incorrectas' }, options))
	form.append(el('label', { text: 'Dificultad' }, difficulty))
	const save = el('button', { type: 'submit', text: 'Guardar' })
	const retired = question.status !== 'active'
	const toggle = el('button', { class: 'ghost', type: 'button', text: retired ? 'Restaurar' : 'Retirar' })
	form.append(el('div', { class: 'actions' }, save, toggle), message)

	const refresh = async (note: string) => {
		await loadDetail(question.about, question.id, detail, list)
		await loadList(list, detail)
		detail.querySelector('.message')?.replaceChildren(el('p', { class: 'ok', text: note }))
	}
	form.onsubmit = async (event) => {
		event.preventDefault()
		if (!token) return showLogin()
		const edit: QuestionEdit = { difficulty: difficulty.value as Difficulty }
		if (text && textField) edit.text = text.value
		if (answer) edit.answer = readAnswer(body.kind, answer)
		if (options)
			edit.options = options.value
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean)
		save.disabled = true
		try {
			await adminApi.edit(token, question.about, question.id, edit)
			await refresh('Guardada.')
		} catch (error) {
			handle(error, message)
		} finally {
			save.disabled = false
		}
	}
	toggle.onclick = async () => {
		if (!token) return showLogin()
		try {
			await adminApi.setStatus(token, question.about, question.id, retired ? 'active' : 'retired')
			await refresh(retired ? 'Restaurada.' : 'Retirada: ya no sale en las partidas.')
		} catch (error) {
			handle(error, message)
		}
	}
	nodes.push(form)

	if (question.sources.length) nodes.push(el('h3', { text: 'Fuentes' }), el('ul', {}, ...question.sources.map((s) => el('li', {}, el('a', { href: s.url, text: s.site || s.url })))))
	if (facts.length) nodes.push(el('h3', { text: 'Datos de los que sale' }), el('ul', {}, ...facts.map((f) => el('li', { text: f.statement }))))
	return nodes
}

function answerFieldInput(body: AdminDetail['question']['body'], field: string): HTMLInputElement | HTMLSelectElement | null {
	if (body.kind === 'true-false') return select({ true: 'Verdadero', false: 'Falso' }, String(body.answer))
	if (body[field] === undefined) return null
	const input = el('input', { type: body.kind === 'number' ? 'number' : 'text', value: String(body[field]) })
	if (body.kind === 'number') input.step = 'any'
	return input
}

/** The answer as the kind stores it: a number, true or false, or text */
function readAnswer(kind: string, input: HTMLInputElement | HTMLSelectElement): string | number | boolean {
	if (kind === 'true-false') return input.value === 'true'
	if (kind === 'number') return input.value.trim() === '' ? Number.NaN : Number(input.value)
	return input.value
}

let playing: HTMLAudioElement | null = null

/** Plays the stored preview; the CSP allows media only from Apple's preview host */
function previewButton(url: string): HTMLButtonElement {
	const button = el('button', { class: 'ghost', type: 'button', text: '▶ Escuchar' })
	button.onclick = () => {
		if (playing) {
			playing.pause()
			playing = null
			button.textContent = '▶ Escuchar'
			return
		}
		if (url === DEMO_CLIP) {
			unlockSound()
			return playClip(url)
		}
		playing = new Audio(url)
		playing.onended = () => {
			playing = null
			button.textContent = '▶ Escuchar'
		}
		void playing.play().catch(() => {
			playing = null
			button.textContent = 'No se puede reproducir'
		})
		button.textContent = '■ Parar'
	}
	return button
}

async function loadFeedback(where: HTMLElement) {
	if (!token) return showLogin()
	where.replaceChildren(el('p', { class: 'muted', text: 'Cargando…' }))
	try {
		const rows = await adminApi.feedback(token, filter.sort)
		if (!rows.length) return where.replaceChildren(el('p', { class: 'muted', text: 'Aún no hay votos en turnos de TMDB.' }))
		const table = el(
			'table',
			{},
			el('thead', {}, el('tr', {}, ...['Turno', 'Película (TMDB)', '👍', '👎', '✗', 'Visto'].map((h) => el('th', { text: h })))),
			el(
				'tbody',
				{},
				...rows.map((row) =>
					el(
						'tr',
						{},
						el('td', { text: FEEDBACK_KINDS[row.kind] ?? row.kind }),
						el('td', {}, el('a', { href: `https://www.themoviedb.org/movie/${row.film}`, text: String(row.film) })),
						el('td', { class: 'n', text: String(row.likes) }),
						el('td', { class: 'n', text: String(row.dislikes) }),
						el('td', { class: 'n', text: String(row.wrong) }),
						el('td', { class: 'n', text: String(row.shown) }),
					),
				),
			),
		)
		where.replaceChildren(table)
	} catch (error) {
		handle(error, where)
	}
}

if (token) showBank()
else showLogin()
