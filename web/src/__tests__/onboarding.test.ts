import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '../characters'
import { GUIDE_PAGES, guideKey, movePage, primaryLabel } from '../onboarding'

describe('guide pages', () => {
	it('has the six pages in order, each with its own character', () => {
		expect(GUIDE_PAGES.map((page) => [page.title, page.character])).toEqual([
			['Adivina la peli', 'robot'],
			['Vuestro móvil es el mando', 'alien'],
			['¡Lo sé!', 'mago'],
			['A vuestra línea del tiempo', 'dino'],
			['Rebotes y robos', 'ninja'],
			['Más puntos, gana', 'vaquero'],
		])
	})

	it('only uses characters that can be drawn, and every page has a text', () => {
		for (const page of GUIDE_PAGES) {
			expect(CHARACTERS).toContain(page.character)
			expect(page.text.length).toBeGreaterThan(20)
		}
	})

	it('keeps the points it quotes in the owner\'s wording', () => {
		expect(GUIDE_PAGES[2].text).toBe('Pulsadlo y decidlo en voz alta. Un rival destapa el título y dice si acertasteis. 3 puntos sin ayuda, 2 con el plano abierto, 1 con la moviola.')
		expect(GUIDE_PAGES[4].text).toContain('si falla, −3.')
		expect(GUIDE_PAGES[5].text).toBe('«No lo sé» nunca resta. Gana el equipo con más puntos al acabar las rondas.')
	})
})

describe('moving through the guide', () => {
	const last = GUIDE_PAGES.length - 1

	it.each([
		{ page: 0, action: 'next', expected: 1 },
		{ page: 3, action: 'next', expected: 4 },
		{ page: last - 1, action: 'next', expected: last },
		{ page: 3, action: 'back', expected: 2 },
		{ page: 1, action: 'back', expected: 0 },
		{ page: 0, action: 'back', expected: 0 },
	] as const)('$action from page $page goes to page $expected', ({ page, action, expected }) => {
		expect(movePage(page, action)).toBe(expected)
	})

	it.each([
		{ page: last, action: 'next' },
		{ page: 0, action: 'close' },
		{ page: 2, action: 'close' },
		{ page: last, action: 'close' },
	] as const)('$action on page $page closes the guide', ({ page, action }) => {
		expect(movePage(page, action)).toBeNull()
	})

	it('says «¡A jugar!» on the last page and «Siguiente» on every other one', () => {
		expect(GUIDE_PAGES.map((_, page) => primaryLabel(page))).toEqual(['Siguiente', 'Siguiente', 'Siguiente', 'Siguiente', 'Siguiente', '¡A jugar!'])
	})
})

describe('TV remote keys', () => {
	it.each([
		{ key: 'ArrowRight', keyCode: 39, action: 'next' },
		{ key: 'Right', keyCode: 39, action: 'next' },
		{ key: 'ArrowLeft', keyCode: 37, action: 'back' },
		{ key: 'Left', keyCode: 37, action: 'back' },
		{ key: 'Enter', keyCode: 13, action: 'press' },
		{ key: 'Escape', keyCode: 27, action: 'close' },
		{ key: 'Esc', keyCode: 27, action: 'close' },
		{ key: 'Backspace', keyCode: 8, action: 'close' },
		// The remote's Back key: LG webOS and Samsung Tizen give it no standard `key`
		{ key: 'Unidentified', keyCode: 461, action: 'close' },
		{ key: 'XF86Back', keyCode: 10009, action: 'close' },
		// Older TV browsers leave `key` empty: the code alone decides
		{ key: '', keyCode: 39, action: 'next' },
		{ key: 'Unidentified', keyCode: 37, action: 'back' },
		{ key: 'Unidentified', keyCode: 13, action: 'press' },
	])('$key ($keyCode) means $action', ({ key, keyCode, action }) => {
		expect(guideKey({ key, keyCode })).toBe(action)
	})

	it.each([
		{ key: 'ArrowUp', keyCode: 38 },
		{ key: 'ArrowDown', keyCode: 40 },
		{ key: 'Tab', keyCode: 9 },
		{ key: 'a', keyCode: 65 },
		{ key: ' ', keyCode: 32 },
	])('$key ($keyCode) is left alone', ({ key, keyCode }) => {
		expect(guideKey({ key, keyCode })).toBeNull()
	})
})
