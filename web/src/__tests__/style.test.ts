import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// TVs run old browsers (LG webOS 22: Chrome 87) and drop the CSS they don't know without a word: a box
// sized only by `aspect-ratio` ends up with no height, so neither the curtain nor the frame shows.
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** What is inside the braces that follow `opening` */
function block(opening: string) {
	const start = css.indexOf(opening)
	if (start < 0) return ''
	let depth = 0
	for (let i = css.indexOf('{', start); i < css.length; i++) {
		if (css[i] === '{') depth++
		if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i)
	}
	return ''
}

const withRatio = [...css.matchAll(/([^{}]+)\{[^{}]*aspect-ratio:[^{}]*\}/g)].flatMap(([, selectors]) => selectors.split(',').map((selector) => selector.trim()))

describe('the stylesheet on older TV browsers', () => {
	it('finds the boxes sized by aspect-ratio', () => {
		expect(withRatio).toContain('.screen')
	})

	it.each(withRatio)('%s has a size without aspect-ratio (Chrome before 88)', (selector) => {
		const fallbacks = [...block('@supports not (aspect-ratio: 1)').matchAll(/([^{}]+)\{/g)].flatMap(([, selectors]) => selectors.split(',').map((one) => one.trim()))
		expect(fallbacks.some((one) => one === selector || one === `${selector}::before`)).toBe(true)
	})

	it('measures with --cqw and --cqh, which have a fallback, and not with container units (Chrome before 105)', () => {
		// `100cqw` and `100cqh` only size the film screen itself, over a width for older browsers
		const raw = [...css.matchAll(/[\d.]+cq[wh]/g)].map(([unit]) => unit).filter((unit) => !/^(1|100)cq/.test(unit))
		expect(raw).toEqual([])
		expect(block('@supports not (width: 1cqw)')).toMatch(/--cqw:[\s\S]*--cqh:/)
	})
})
