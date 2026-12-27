// Draws the «¿Cómo se juega?» popup over whatever the TV shows. It lives outside #app, so the
// lobby's repaints never touch it, and closing it leaves the screen exactly as it was.
// All its text is constant (onboarding.ts), so nothing here needs escaping.
import { characterSvg } from './characters'
import { GUIDE_PAGES, type GuideAction, guideKey, movePage, primaryLabel } from './onboarding'

export function openGuide() {
	if (document.querySelector('.guide')) return
	const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
	const overlay = document.createElement('div')
	overlay.className = 'guide'
	overlay.innerHTML = `<div class="guide-card" role="dialog" aria-modal="true" aria-labelledby="guideTitle">
		<button class="ghost small guide-close" data-guide="close">Cerrar</button>
		<div class="guide-page" id="guidePage"></div>
		<div class="guide-dots" id="guideDots" aria-hidden="true">${GUIDE_PAGES.map(() => '<i></i>').join('')}</div>
		<div class="guide-nav">
			<button class="ghost big" data-guide="back">Anterior</button>
			<button class="primary big" data-guide="next"></button>
		</div>
	</div>`
	document.body.append(overlay)
	const pageBox = overlay.querySelector<HTMLElement>('#guidePage')!
	const dots = [...overlay.querySelectorAll<HTMLElement>('#guideDots i')]
	const back = overlay.querySelector<HTMLButtonElement>('[data-guide="back"]')!
	const next = overlay.querySelector<HTMLButtonElement>('[data-guide="next"]')!
	let page = 0

	function show() {
		const current = GUIDE_PAGES[page]
		// New nodes on every page, so their entrance animation plays again
		pageBox.innerHTML = `<div class="guide-chr">${characterSvg(current.character, current.color, current.mood)}</div>
			<h2 id="guideTitle">${current.title}</h2>
			<p>${current.text}</p>`
		dots.forEach((dot, i) => dot.classList.toggle('on', i === page))
		pageBox.setAttribute('aria-label', `Página ${page + 1} de ${GUIDE_PAGES.length}`)
		back.disabled = page === 0
		next.textContent = primaryLabel(page)
		// A disabled «Anterior» drops the focus: the remote must always have a button to press
		if (!overlay.contains(document.activeElement) || (document.activeElement === back && back.disabled)) next.focus()
	}

	function go(action: GuideAction) {
		const target = movePage(page, action)
		if (target === null) return close()
		page = target
		show()
	}

	function close() {
		document.removeEventListener('keydown', onKey, true)
		document.removeEventListener('focusin', keepFocus, true)
		overlay.remove()
		swallowHeldEnter()
		// The opener may have been repainted while the guide was open: fall back to its twin
		const restore = opener?.isConnected ? opener : document.querySelector<HTMLElement>('[data-guide-open]')
		restore?.focus()
	}

	function onKey(event: KeyboardEvent) {
		const action = guideKey(event)
		if (!action) return
		// Nothing behind the popup may react, and Backspace must not take the browser back
		event.preventDefault()
		event.stopPropagation()
		if (action === 'swallow') return
		if (action !== 'press') return go(action)
		const focused = document.activeElement
		if (focused instanceof HTMLButtonElement && overlay.contains(focused)) focused.click()
		else next.click()
	}

	/**
	 * The Enter that closed the guide may still be held: its repeats would press the opener, which
	 * has the focus back, and open the guide again. They are dropped until the key comes up.
	 */
	function swallowHeldEnter() {
		const drop = (event: KeyboardEvent) => {
			if (guideKey(event) !== 'swallow') return
			event.preventDefault()
			event.stopPropagation()
		}
		document.addEventListener('keydown', drop, true)
		document.addEventListener('keyup', () => document.removeEventListener('keydown', drop, true), { capture: true, once: true })
	}

	/** Focus stays in the popup while it is open */
	function keepFocus(event: FocusEvent) {
		if (!overlay.contains(event.target as Node)) next.focus()
	}

	overlay.addEventListener('click', (event) => {
		const button = (event.target as HTMLElement).closest<HTMLElement>('[data-guide]')
		if (button) go(button.dataset.guide as GuideAction)
	})
	document.addEventListener('keydown', onKey, true)
	document.addEventListener('focusin', keepFocus, true)
	show()
	next.focus()
}
