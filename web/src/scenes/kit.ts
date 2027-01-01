// The props box of «Escenas de sofá»: what the scenes are built from. Every scene is drawn on a stage of
// 1600 × 900 as plain SVG markup, with no filters, masks or newer SVG, because old TV browsers draw it too.
import { type Character, characterSvg, type Mood } from '../characters'

/** A camera position: the left, the top and the width of what it shows, always at 16:9 */
export type View = [x: number, y: number, width: number]

/** `views`: the close-up and the wider shot the turn opens with; the third is always the whole stage */
export interface Scene {
	views: [View, View]
	draw: () => string
}

export const INK = '#0b0f18'
export const WHITE = '#f4f7fb'
export const BLUE = '#4da3ff'
export const ORANGE = '#ff8c42'
export const TEAL = '#2ec4b6'
export const PURPLE = '#b57bff'
export const PINK = '#ff7ac6'
export const GREEN = '#a3d94a'
export const RED = '#e5484d'
export const AMBER = '#f6b93b'
export const WOOD = '#8a5a34'
export const DARK_WOOD = '#5a3823'
export const SKIN = '#f2c79b'

// ── Basics ───────────────────────────────────────────────────────────────────

export const at = (x: number, y: number, content: string, scale: number | string = 1, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})">${content}</g>`
export const fade = (opacity: number, content: string) => `<g opacity="${opacity}">${content}</g>`
export const path = (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
export const line = (d: string, color: string, width = 6, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
export const box = (x: number, y: number, w: number, h: number, fill: string, round = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" fill="${fill}" ${more}/>`
export const dot = (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`
export const oval = (x: number, y: number, rx: number, ry: number, fill: string, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`
export const repeat = (times: number, draw: (i: number) => string) => Array.from({ length: times }, (_, i) => draw(i)).join('')
export const shadow = (x: number, y: number, rx: number) => oval(x, y, rx, rx * 0.11, '#000', 'opacity=".28"')
/** Words on a prop (a sign, a screen): short, and never the film's */
export const words = (x: number, y: number, size: number, text: string, fill = INK, turn = 0) =>
	`<text x="${x}" y="${y}" font-family="'Bebas Neue',Impact,sans-serif" font-size="${size}" text-anchor="middle" fill="${fill}"${turn ? ` transform="rotate(${turn} ${x} ${y})"` : ''}>${text}</text>`

let gradients = 0
/** A vertical gradient, defined next to where it is used: `[markup, paint]` */
function gradient(colors: string[], opacities?: number[], radial = false): [string, string] {
	const id = `scn${++gradients}`
	const stops = colors.map((color, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${color}"${opacities ? ` stop-opacity="${opacities[i]}"` : ''}/>`).join('')
	return [radial ? `<radialGradient id="${id}">${stops}</radialGradient>` : `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>`, `url(#${id})`]
}
/** A shape painted from top to bottom with several colours */
export function shade(colors: string[], shape: (paint: string) => string) {
	const [defs, paint] = gradient(colors)
	return defs + shape(paint)
}
/** A round glow that fades to nothing */
export function glow(x: number, y: number, r: number, color: string, strength = 0.7) {
	const [defs, paint] = gradient([color, color, color], [strength, strength * 0.35, 0], true)
	return defs + dot(x, y, r, paint)
}

/** The same scattered values on every device and every time, so nothing jumps between two paints */
export function scatter(seed: number) {
	let value = seed * 7919 + 17
	return () => {
		value = (value * 16807) % 2147483647
		return value / 2147483647
	}
}

type Move = 'swing' | 'bob' | 'spin' | 'drop' | 'glow' | 'shake' | 'rise' | 'drift' | 'rain' | 'flicker' | 'stretch' | 'sway'
/** Moves `content` with one of the animations in `scenes.css`, around a point of the stage */
export const move = (kind: Move, x: number, y: number, content: string, seconds?: number, delay = 0) =>
	`<g class="scn-${kind}" style="transform-origin:${x}px ${y}px${seconds ? `;animation-duration:${seconds}s` : ''}${delay ? `;animation-delay:-${delay}s` : ''}">${content}</g>`

// ── Characters ───────────────────────────────────────────────────────────────

interface Look {
	turn?: number
	/** Mirrored */
	flip?: boolean
	/** Over the face, in the character's own 64-unit box: eyes at 24 and 40 by 31, mouth at 45, feet at 60 */
	wear?: string
	/** Behind the body, in the same box */
	behind?: string
	opacity?: number
}

/** A character with its feet at (x, y). It is about 40 units wide and 50 tall, times `scale` */
export function actor(kind: Character, color: string, mood: Mood, x: number, y: number, scale: number, { turn = 0, flip = false, wear = '', behind = '', opacity = 1 }: Look = {}) {
	const inner = characterSvg(kind, color, mood)
		.replace(/^<svg[^>]*>/, '')
		.replace(/<\/svg>$/, '')
	return `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${flip ? -scale : scale} ${scale}) translate(-32 -60)"${opacity < 1 ? ` opacity="${opacity}"` : ''}>${behind}${inner}${wear}</g>`
}

/** An arm or a leg, in stage units */
export const limb = (d: string, color: string, width = 24) => line(d, color, width)
/** Two short legs under a character, for `behind`: the actor then stands 12 units higher */
export const legs = (color: string, shoes = INK) => `${box(20, 56, 8, 13, color, 2)}${box(36, 56, 8, 13, color, 2)}${box(16, 67, 13, 6, shoes, 3)}${box(35, 67, 13, 6, shoes, 3)}`

// Costumes, all in the character's box
export const suit = (color = INK, tie = RED) => `${path('M12 50 L26 50 L32 60 L38 50 L52 50 V61 H12Z', color)}${path('M26 50 H38 L32 60Z', WHITE)}${path('M30.5 51 h3 l1.5 7 -3 3 -3 -3z', tie)}`
export const bowTie = (color = INK) => path('M32 53 L24 49 V57Z M32 53 L40 49 V57Z', color) + dot(32, 53, 1.8, color)
export const jacket = (color: string, shirt = WHITE) => path('M12 48 H27 L29 61 H12Z M52 48 H37 L35 61 H52Z', color) + box(27, 50, 10, 11, shirt)
export const dress = (color: string) => path('M14 50 H50 L62 74 H2Z', color)
export const gown = (color: string, trim = WHITE) => `${path('M14 49 Q32 54 50 49 Q52 60 70 82 H-6 Q12 60 14 49Z', color)}${line('M14 50 Q32 55 50 50', trim, 2.5)}`
export const cape = (color: string) => path('M14 30 Q32 24 50 30 L62 66 H2Z', color)
export const longHair = (color: string) => path('M10 62 V28 Q10 6 32 6 T54 28 V62 H47 V30 Q46 17 32 17 T17 30 V62Z', color)
export const bob = (color: string) => path('M9 42 V27 Q10 5 32 5 T55 27 V42 H47 V28 Q40 18 32 19 T17 28 V42Z', color)
export const curls = (color: string) => [14, 20, 27, 35, 43, 50].map((x, i) => dot(x, [20, 13, 9, 9, 13, 20][i], 6.5, color)).join('') + dot(11, 28, 5, color) + dot(53, 28, 5, color)
export const quiff = (color: string) => path('M13 22 Q12 8 26 7 Q44 0 52 9 Q55 16 51 22 Q44 13 32 15 Q20 14 13 22Z', color)
export const bun = (color: string) => dot(32, 3, 8, color) + path('M12 26 Q13 8 32 8 T52 26 Q44 15 32 15 T12 26Z', color)
export const plaits = (color: string, bow = BLUE) =>
	`${path('M12 26 Q13 8 32 8 T52 26 Q42 15 32 12 Q22 15 12 26Z', color)}${line('M11 28 Q5 38 8 50 M53 28 Q59 38 56 50', color, 6)}${path('M8 50 l-6 -4 v8z M8 50 l6 -4 v8z M56 50 l-6 -4 v8z M56 50 l6 -4 v8z', bow)}`
export const topHat = (color = INK, band = RED) => `${box(19, -8, 26, 21, color, 2)}${box(19, 7, 26, 5, band)}${oval(32, 13, 21, 3.4, color)}`
export const bowler = (color = INK) => path('M18 13 Q18 -3 32 -3 T46 13Z', color) + oval(32, 13, 20, 3, color)
export const fedora = (color: string, band = INK) => `${path('M19 13 L22 0 Q32 5 42 0 L45 13Z', color)}${path('M20 13 l1 -5 h22 l1 5z', band)}${oval(32, 14, 24, 4, color)}`
export const strawHat = () => path('M20 13 Q20 2 32 2 T44 13Z', '#e8c46a') + box(20, 9, 24, 4, RED) + oval(32, 14, 23, 3.6, '#e8c46a')
export const pointedHat = (color: string) => path('M16 16 L34 -16 L48 16Z', color) + oval(32, 16, 23, 3.8, color)
export const crown = (color = AMBER) => path('M18 14 V0 L25 7 L32 -3 L39 7 L46 0 V14Z', color) + dot(32, 9, 2, RED)
export const chefHat = () => dot(23, 2, 8, WHITE) + dot(41, 2, 8, WHITE) + dot(32, -2, 10, WHITE) + box(20, 3, 24, 11, WHITE)
export const sailorHat = () => path('M17 13 L20 4 H44 L47 13Z', WHITE) + box(16, 11, 32, 4, '#2f5fae', 2)
export const santaHat = () => path('M15 14 Q24 -12 54 2 Q44 2 49 14Z', RED) + box(13, 11, 38, 6, WHITE, 3) + dot(55, 3, 4.5, WHITE)
export const cap = (color: string) => path('M14 18 Q14 6 32 6 T50 18Z', color) + path('M44 14 Q58 14 62 19 H44Z', color)
export const headband = (color = RED) => box(12, 17, 40, 5, color)
export const roundGlasses = (color = INK) => `<g fill="none" stroke="${color}" stroke-width="2"><circle cx="24" cy="31" r="7.5"/><circle cx="40" cy="31" r="7.5"/><path d="M31.5 31h1"/></g>`
export const darkGlasses = () => `${box(15, 26, 16, 10, INK, 4)}${box(33, 26, 16, 10, INK, 4)}${box(30, 28, 4, 3, INK)}${line('M19 29l3 4M37 29l3 4', WHITE, 1.4, 'opacity=".6"')}`
export const moustache = (color = INK) => path('M32 40 Q24 36 18 42 Q26 45 32 42 Q38 45 46 42 Q40 36 32 40Z', color)
export const smallMoustache = (color = INK) => path('M28 41 L29.5 37.5 H34.5 L36 41Z', color)
export const beard = (color: string) => path('M12 36 Q16 40 22 39 Q32 34 42 39 Q48 40 52 36 Q54 64 32 70 Q10 64 12 36Z M26 44 Q32 49 38 44 Q32 42 26 44Z', color, 'fill-rule="evenodd"')
export const redNose = (r = 4) => dot(32, 38, r, RED)
export const ears = (color: string, inner: string) => dot(13, 11, 8, color) + dot(51, 11, 8, color) + dot(13, 11, 4, inner) + dot(51, 11, 4, inner)
export const pointyEars = (color: string, inner = PINK) => path('M14 24 L-4 4 L24 12Z M50 24 L68 4 L40 12Z', color) + path('M13 20 L2 8 L20 13Z M51 20 L62 8 L44 13Z', inner)
export const horns = (color = '#efe2c4') => path('M17 16 Q4 12 6 -4 Q12 6 24 11Z M47 16 Q60 12 58 -4 Q52 6 40 11Z', color)
export const mane = (color: string) => repeat(14, (i) => dot(32 + Math.cos((i / 14) * 6.283) * 23, 32 + Math.sin((i / 14) * 6.283) * 24, 8.5, color))
export const astronaut = () =>
	`${box(6, 2, 52, 50, '#cfe0ef', 24, 'opacity=".28"')}<rect x="6" y="2" width="52" height="50" rx="24" fill="none" stroke="${WHITE}" stroke-width="3.5"/>${line('M14 14 Q18 8 25 7', WHITE, 3)}${box(10, 50, 44, 11, WHITE, 4)}${dot(24, 55, 2.2, RED)}${dot(32, 55, 2.2, BLUE)}${dot(40, 55, 2.2, GREEN)}`
export const bow = (color: string, x = 46, y = 12) => path(`M${x} ${y} l-10 -6 v12z M${x} ${y} l10 -6 v12z`, color) + dot(x, y, 3, color)
export const scarf = (color: string) => box(11, 49, 42, 7, color, 3) + path('M40 53 h9 l3 15 h-9z', color)
export const necklace = (color = WHITE) => repeat(7, (i) => dot(18 + i * 4.7, 51 + Math.sin((i / 6) * 3.14) * 4, 2.2, color))
export const apron = (color = WHITE) => path('M20 50 H44 L48 62 H16Z', color)
export const overalls = (color: string) => path('M12 54 H21 V49 H25 V54 H39 V49 H43 V54 H52 V61 H12Z', color)
export const stripes = (a: string, b: string) => box(12, 48, 40, 13, a) + repeat(3, (i) => box(12, 50.5 + i * 4, 40, 2, b))

// ── Skies and grounds ────────────────────────────────────────────────────────

export const sky = (...colors: string[]) => (colors.length < 2 ? box(0, 0, 1600, 900, colors[0]) : shade(colors, (paint) => box(0, 0, 1600, 900, paint)))
export function stars(count = 60, bottom = 600, color = WHITE) {
	const next = scatter(count)
	return fade(
		0.85,
		repeat(count, () => dot(next() * 1600, next() * bottom, 1.5 + next() * 2.8, color)),
	)
}
export const moon = (x: number, y: number, r: number, color = '#fdf3cf') =>
	`${glow(x, y, r * 1.6, color, 0.35)}${dot(x, y, r, color)}${fade(0.12, dot(x - r * 0.35, y - r * 0.2, r * 0.2, INK) + dot(x + r * 0.3, y + r * 0.35, r * 0.26, INK) + dot(x + r * 0.35, y - r * 0.4, r * 0.12, INK))}`
export const sun = (x: number, y: number, r: number, color = '#ffe27a') => glow(x, y, r * 2, color, 0.6) + dot(x, y, r, color)
export const cloud = (x: number, y: number, s = 1, color = WHITE) =>
	at(x, y, `<g fill="${color}"><ellipse cx="0" cy="0" rx="90" ry="30"/><circle cx="-34" cy="-20" r="32"/><circle cx="16" cy="-32" r="42"/><circle cx="56" cy="-12" r="26"/></g>`, s)
export const hills = (y: number, color: string, height = 60) => path(`M0 ${y} Q200 ${y - height} 430 ${y} T860 ${y - height * 0.3} T1240 ${y - height * 0.5} T1600 ${y - height * 0.2} V900 H0Z`, color)
export const mountains = (y: number, color: string, snow = WHITE) =>
	[
		[150, 300],
		[520, 380],
		[900, 260],
		[1280, 400],
		[1600, 280],
	]
		.map(
			([x, h]) =>
				path(`M${x - h * 1.05} ${y} L${x} ${y - h} L${x + h * 1.05} ${y}Z`, color) +
				path(`M${x - h * 0.3} ${y - h * 0.72} L${x} ${y - h} L${x + h * 0.3} ${y - h * 0.72} L${x + h * 0.1} ${y - h * 0.62} L${x} ${y - h * 0.74} L${x - h * 0.13} ${y - h * 0.6}Z`, snow),
		)
		.join('')
export const ground = (y: number, color: string, edge?: string) => box(0, y, 1600, 900 - y, color) + (edge ? box(0, y, 1600, 12, edge) : '')
export const waves = (y: number, color: string, depth = 900 - y) => path(`M0 ${y} ${repeat(8, () => 'q50 -26 100 0 t100 0 ')} V${y + depth} H0Z`, color)
export const sea = (y: number, top = '#3b7fb5', bottom = '#12365e') =>
	shade([top, bottom], (paint) => waves(y, paint)) +
	fade(
		0.35,
		repeat(9, (i) => line(`M${60 + i * 175} ${y + 50 + (i % 3) * 60} q35 -16 70 0`, WHITE, 6)),
	)
export function skyline(y: number, color: string, lit = '#ffd98f', seed = 3, low = 120, high = 420) {
	const next = scatter(seed)
	let x = -20
	let out = ''
	while (x < 1600) {
		const w = 80 + next() * 90
		const h = low + next() * (high - low)
		out += box(x, y - h, w, h + 10, color)
		for (let wy = y - h + 22; wy < y - 24; wy += 42) for (let wx = x + 14; wx < x + w - 20; wx += 30) if (next() > 0.45) out += box(wx, wy, 14, 20, lit, 2, 'opacity=".75"')
		x += w + 6
	}
	return out
}
/** An indoor set: a wall with its skirting, and a floor of boards */
export const room = (wall: string, floor: string, y = 690) =>
	`${box(0, 0, 1600, y, wall)}${box(0, y - 26, 1600, 26, '#000', 0, 'opacity=".18"')}${box(0, y, 1600, 900 - y, floor)}${fade(
		0.16,
		repeat(9, (i) => line(`M${800 + (i - 4) * 190} ${y} L${800 + (i - 4) * 420} 900`, INK, 4)),
	)}`
export function stones(color: string, joint = 'rgba(0,0,0,.35)', w = 200, h = 110, bottom = 900) {
	const rows = Math.ceil(bottom / h)
	return (
		box(0, 0, 1600, bottom, color) +
		`<g stroke="${joint}" stroke-width="7">${repeat(rows, (r) => `<path d="M0 ${r * h}H1600"/>${repeat(Math.ceil(1600 / w) + 1, (c) => `<path d="M${c * w + (r % 2 ? w / 2 : 0)} ${r * h}v${h}"/>`)}`)}</g>`
	)
}
export const tiles = (x: number, y: number, w: number, h: number, size: number, color: string, joint = 'rgba(0,0,0,.14)') =>
	`${box(x, y, w, h, color)}<g stroke="${joint}" stroke-width="4">${repeat(Math.floor(w / size) + 1, (i) => `<path d="M${x + i * size} ${y}v${h}"/>`)}${repeat(Math.floor(h / size) + 1, (i) => `<path d="M${x} ${y + i * size}h${w}"/>`)}</g>`
export function rain(color = '#bcd9ff', slant = -14) {
	const next = scatter(5)
	const drops = repeat(70, () => {
		const x = next() * 1700
		const y = next() * 900
		return `M${x.toFixed(0)} ${y.toFixed(0)}l${slant} 46`
	})
	return fade(0.55, move('rain', 0, 0, line(drops, color, 4) + at(0, -900, line(drops, color, 4))))
}
export function snow(count = 70) {
	const next = scatter(9)
	const flakes = repeat(count, () => dot(next() * 1600, next() * 900, 4 + next() * 5, WHITE))
	return fade(0.9, move('rain', 0, 0, flakes + at(0, -900, flakes), 14))
}
export const curtains = (color = '#a3161f', dark = '#5c0a10') =>
	`${box(0, 0, 1600, 90, dark)}${repeat(2, (side) => `<g${side ? ' transform="translate(1600 0) scale(-1 1)"' : ''}>${path('M0 0 H330 Q300 500 120 640 Q190 760 170 900 H0Z', color)}${line('M70 90 Q90 500 40 880 M150 90 Q150 480 80 640 M240 90 Q220 420 110 620', dark, 12)}</g>`)}`

// ── Props: each at its base point, usually the middle of its bottom edge ─────

export const popcorn = (x: number, y: number, r: number, turn = 0) =>
	at(
		x,
		y,
		`${path('M-10 0a6.2 6.2 0 0 1 7 -8a6 6 0 0 1 10.5 2.5a6 6 0 0 1 -2 10.5a6.2 6.2 0 0 1 -11 1a5 5 0 0 1 -4.5 -6z', '#fff3cf', 'stroke="#d9a441" stroke-width=".9"')}${line('M-2.5 1q2.5 3.5 5.5 -.5', '#e8b64c', 1.6)}`,
		r / 10,
		turn,
	)
export const popcornBox = (x: number, y: number, s = 1) =>
	at(
		x,
		y,
		`${repeat(12, (i) => popcorn(-62 + (i % 5) * 31 + (i > 4 ? 14 : 0) + (i > 8 ? 16 : 0), -116 - Math.floor(i / 5) * 20, 24, i * 50))}${path('M-86 -110 H86 L64 0 H-64Z', WHITE)}${path('M-86 -110 h34 l10 110 h-22z M-18 -110 h36 l-3 110 h-30z M52 -110 h34 l-22 110 h-22z', RED)}`,
		s,
	)
export const sofa = (x: number, y: number, s = 1, color = '#a63c49', dark = '#7a2733') =>
	at(
		x,
		y,
		`${path('M-330 -190 Q-330 -270 -240 -270 H240 Q330 -270 330 -190 V-30 H-330Z', dark)}${box(-290, -140, 286, 110, color, 18)}${box(4, -140, 286, 110, color, 18)}${path('M-390 -150 q0 -44 50 -44 t50 44 V-20 H-390Z M290 -150 q0 -44 50 -44 t50 44 V-20 H290Z', color)}${box(-340, -44, 680, 44, dark, 8)}`,
		s,
	)
export const remote = (x: number, y: number, s = 1, turn = 0) =>
	at(
		x,
		y,
		`${box(-40, -86, 80, 172, '#1b2130', 22, 'stroke="#3c465f" stroke-width="5"')}${dot(0, -56, 11, RED)}${repeat(6, (i) => dot(-18 + (i % 3) * 18, -24 + Math.floor(i / 3) * 20, 7, WHITE))}${dot(0, 36, 22, AMBER)}${dot(0, 36, 9, '#1b2130')}`,
		s,
		turn,
	)
/** A television with something on: `screen` is drawn in a 300 × 190 box centred on it */
export const tv = (x: number, y: number, s: number, screen: string, color = '#3a2d28') =>
	at(
		x,
		y,
		`${box(-190, -270, 380, 250, color, 26)}${box(-165, -248, 330, 206, '#10161f', 20)}${screen}${line('M-120 -18 l-20 20 M120 -18 l20 20', color, 14)}${line('M-20 -270 L-90 -350 M20 -270 L80 -340', '#9aa4b2', 6)}`,
		s,
	)
export const table = (x: number, y: number, w: number, h = 170, color = WOOD, dark = DARK_WOOD) =>
	`${box(x - w / 2 + 30, y - h, 24, h, dark)}${box(x + w / 2 - 54, y - h, 24, h, dark)}${box(x - w / 2, y - h - 14, w, 30, color, 8)}`
export const cloth = (x: number, y: number, w: number, h = 190, color = WHITE) =>
	path(`M${x - w / 2} ${y - h} H${x + w / 2} L${x + w / 2 + 24} ${y} ${repeat(6, () => `q${-(w + 48) / 24} 20 ${-(w + 48) / 12} 0 t${-(w + 48) / 12} 0 `)}Z`, color) +
	oval(x, y - h, w / 2, 22, color, 'stroke="rgba(0,0,0,.12)" stroke-width="5"')
export const windowPane = (x: number, y: number, w: number, h: number, outside: string, frame = WHITE) =>
	`${box(x, y, w, h, outside)}<g fill="none" stroke="${frame}" stroke-width="16"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/><path d="M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}"/></g>`
export const door = (x: number, y: number, w: number, h: number, color: string, trim = 'rgba(0,0,0,.25)') =>
	`${box(x - w / 2 - 14, y - h - 14, w + 28, h + 14, trim)}${box(x - w / 2, y - h, w, h, color)}<g fill="none" stroke="${trim}" stroke-width="8"><rect x="${x - w * 0.34}" y="${y - h * 0.92}" width="${w * 0.68}" height="${h * 0.36}"/><rect x="${x - w * 0.34}" y="${y - h * 0.46}" width="${w * 0.68}" height="${h * 0.36}"/></g>${dot(x + w * 0.4, y - h * 0.5, 10, AMBER)}`
export const bed = (x: number, y: number, s = 1, blanket = '#3c6fb0', frame = DARK_WOOD) =>
	at(
		x,
		y,
		`${box(-330, -290, 40, 290, frame, 10)}${box(290, -190, 36, 190, frame, 10)}${box(-300, -130, 600, 70, WHITE, 12)}${box(-280, -176, 150, 62, '#e6edf7', 26)}${path('M-120 -150 Q100 -180 296 -140 V-50 H-120Z', blanket)}${box(-300, -66, 600, 26, frame)}`,
		s,
	)
export const bench = (x: number, y: number, w = 620, color = WOOD) =>
	`${box(x - w / 2, y - 210, w, 34, color, 6)}${box(x - w / 2, y - 162, w, 34, color, 6)}${box(x - w / 2 - 10, y - 96, w + 20, 32, color, 6)}${line(`M${x - w / 2 + 50} ${y - 220} V${y} M${x + w / 2 - 50} ${y - 220} V${y}`, '#2b303b', 18)}`
export const streetLamp = (x: number, y: number, h = 560, light = '#ffe08a') =>
	`${glow(x, y - h, 220, light, 0.6)}${line(`M${x} ${y} V${y - h + 40}`, '#1c2230', 20)}${box(x - 40, y - 20, 80, 22, '#1c2230', 6)}${path(`M${x - 34} ${y - h + 44} L${x - 46} ${y - h - 36} H${x + 46} L${x + 34} ${y - h + 44}Z`, light)}${path(`M${x - 58} ${y - h - 34} L${x} ${y - h - 80} L${x + 58} ${y - h - 34}Z`, '#1c2230')}`
export const tree = (x: number, y: number, s = 1, leaf = '#4f8f3f', dark = '#3b7030') =>
	at(x, y, `${path('M-20 0 L-12 -150 H14 L24 0Z', DARK_WOOD)}${dot(-60, -180, 74, dark)}${dot(64, -184, 70, dark)}${dot(0, -240, 92, leaf)}${dot(-34, -196, 62, leaf)}`, s)
export const pine = (x: number, y: number, s = 1, color = '#2f6b4a', trunk = DARK_WOOD) =>
	at(x, y, `${box(-13, -44, 26, 44, trunk)}${path('M0 -300 L66 -180 H34 L90 -100 H46 L112 -26 H-112 L-46 -100 H-90 L-34 -180 H-66Z', color)}`, s)
export const bareTree = (x: number, y: number, s = 1, color = '#17131c') =>
	at(
		x,
		y,
		line('M0 0 Q-10 -120 6 -210', color, 26) +
			line('M0 -110 Q-60 -170 -110 -180 M-60 -160 Q-70 -210 -60 -240 M4 -190 Q60 -240 110 -236 M52 -226 Q60 -270 84 -300 M4 -200 Q-20 -270 -14 -320', color, 11),
		s,
	)
export const palm = (x: number, y: number, s = 1) =>
	at(
		x,
		y,
		`${line('M0 0 Q-26 -150 24 -290', '#9a6a3c', 26)}${['M24 -290 Q-60 -360 -140 -280 Q-60 -310 24 -290', 'M24 -290 Q-40 -400 -100 -400 Q-20 -380 24 -290', 'M24 -290 Q60 -400 130 -392 Q60 -360 24 -290', 'M24 -290 Q110 -350 180 -270 Q100 -300 24 -290', 'M24 -290 Q90 -290 120 -210 Q60 -260 24 -290', 'M24 -290 Q-30 -280 -60 -200 Q-20 -250 24 -290'].map((d) => path(d, '#3f9a55')).join('')}${dot(10, -276, 13, '#6b4226')}${dot(36, -272, 13, '#6b4226')}`,
		s,
	)
export const bush = (x: number, y: number, s = 1, color = '#3f7d3a') =>
	at(x, y, `<g fill="${color}"><circle cx="-60" cy="-34" r="44"/><circle cx="0" cy="-56" r="58"/><circle cx="62" cy="-34" r="46"/><rect x="-100" y="-36" width="206" height="36" rx="16"/></g>`, s)
export const flower = (x: number, y: number, s = 1, color = RED) =>
	at(x, y, `${line('M0 0 V-50', '#3f7d3a', 6)}${repeat(5, (i) => dot(Math.cos(i * 1.257) * 13, -58 + Math.sin(i * 1.257) * 13, 10, color))}${dot(0, -58, 8, AMBER)}`, s)
export const grass = (y: number, color = '#3f7d3a', seed = 4) => {
	const next = scatter(seed)
	return line(
		repeat(46, () => `M${(next() * 1600).toFixed(0)} ${(y + next() * 30).toFixed(0)}l${(next() * 16 - 8).toFixed(0)} -${(18 + next() * 22).toFixed(0)}`),
		color,
		6,
	)
}
export const wheel = (x: number, y: number, r: number, rim = '#c8d0db') => dot(x, y, r, '#171b24') + dot(x, y, r * 0.55, rim) + dot(x, y, r * 0.18, '#171b24')
/** A car from the side, about 560 wide, nose to the right */
export const car = (x: number, y: number, s: number | string, color: string, dark: string, open = false) =>
	at(
		x,
		y,
		`${open ? path('M60 -140 L110 -206 H122 L96 -138Z', '#bfe3ef') : `${path('M-170 -138 L-110 -226 H60 L140 -138Z', dark)}${path('M-144 -142 L-98 -210 H-34 V-142Z M-18 -142 V-210 H50 L112 -142Z', '#bfe3ef')}`}${path('M-280 -60 Q-290 -136 -220 -142 H150 Q270 -136 282 -76 V-36 H-280Z', color)}${box(-280, -58, 562, 24, dark, 8)}${oval(262, -98, 13, 17, '#fff2b8')}${box(-284, -116, 16, 30, RED, 5)}${wheel(-166, -36, 48)}${wheel(170, -36, 48)}`,
		s,
	)
export const bike = (x: number, y: number, s: number | string, color = INK) =>
	at(
		x,
		y,
		`<g fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><circle cx="-110" cy="-70" r="66"/><circle cx="120" cy="-70" r="66"/><path d="M-110 -70 L-50 -180 H76 L0 -70 H-110 M0 -70 L-50 -180 M-56 -196 h-26 h46 M120 -70 L70 -214 h34"/></g>${dot(0, -70, 13, color)}`,
		s,
	)
export const balloon = (x: number, y: number, s: number, color: string, string = 150) =>
	at(
		x,
		y,
		`${line(`M0 52 Q14 ${52 + string / 2} 0 ${52 + string}`, 'rgba(20,20,30,.5)', 3)}${path('M0 52 L-9 64 H9Z', color)}${oval(0, 0, 43, 53, color)}${oval(-14, -20, 9, 14, WHITE, 'opacity=".5"')}`,
		s,
	)
export const umbrella = (x: number, y: number, s = 1, color = RED, dark = '#a8272c', turn = 0) =>
	at(
		x,
		y,
		`${line('M0 -230 V-20 q0 26 -24 22', DARK_WOOD, 9)}${path('M-170 -160 Q-160 -300 0 -310 Q160 -300 170 -160 Q142 -188 113 -160 Q85 -188 57 -160 Q28 -188 0 -160 Q-28 -188 -57 -160 Q-85 -188 -113 -160 Q-142 -188 -170 -160Z', color)}${path('M0 -310 Q-60 -260 -57 -160 Q-28 -188 0 -160 Q28 -188 57 -160 Q60 -260 0 -310Z', dark)}${line('M0 -308 v-18', DARK_WOOD, 8)}`,
		s,
		turn,
	)
/** A sword of light or steel, its hand at (x, y), pointing up */
export const blade = (x: number, y: number, length: number, color: string, turn = 0, hilt = '#8d99a8') =>
	at(x, y, `${glow(0, -length / 2, length * 0.5, color, 0.3)}${line(`M0 -34 V-${length}`, color, 20)}${line(`M0 -34 V-${length}`, WHITE, 9)}${box(-10, -32, 20, 70, hilt, 6)}`, 1, turn)
export const sword = (x: number, y: number, length: number, turn = 0) =>
	at(
		x,
		y,
		`${path(`M-10 -20 L-8 -${length - 20} L0 -${length} L8 -${length - 20} L10 -20Z`, '#dfe6ee')}${line(`M0 -24 V-${length - 24}`, '#9aa7b5', 3)}${box(-36, -26, 72, 13, AMBER, 6)}${box(-8, -14, 16, 50, DARK_WOOD, 6)}`,
		1,
		turn,
	)
export const flame = (x: number, y: number, s = 1) =>
	at(
		x,
		y,
		`${path('M0 0 C-70 -10 -62 -80 -24 -110 C-26 -80 -4 -80 -6 -160 C50 -120 76 -50 46 -14 Q30 2 0 0Z', '#ff7a2f')}${path('M4 -2 C-34 -8 -30 -50 -6 -70 C-4 -50 10 -56 12 -96 C40 -60 42 -20 24 -6Z', '#ffd24a')}`,
		s,
	)
export const candle = (x: number, y: number, h = 90) =>
	`${glow(x, y - h - 24, 90, '#ffc861', 0.6)}${box(x - 13, y - h, 26, h, '#fff3d8', 5)}${move('flicker', x, y - h, path(`M${x} ${y - h - 46} q20 30 0 44 q-20 -14 0 -44z`, '#ffb02e'))}`
export const smoke = (x: number, y: number, s = 1, color = '#cfd6df') =>
	at(x, y, `<g fill="${color}" opacity=".8"><circle cx="0" cy="-20" r="26"/><circle cx="28" cy="-58" r="34"/><circle cx="-12" cy="-98" r="40"/><circle cx="32" cy="-144" r="48"/></g>`, s)
export const dust = (x: number, y: number, s = 1, color = '#d9c3a0') =>
	at(x, y, `<g fill="${color}" opacity=".85"><circle cx="-60" cy="-22" r="26"/><circle cx="-20" cy="-36" r="36"/><circle cx="30" cy="-28" r="30"/><circle cx="68" cy="-16" r="20"/></g>`, s)
export const speed = (x: number, y: number, w = 120, color = WHITE) => fade(0.6, line(`M${x} ${y}h${w}M${x - 30} ${y + 50}h${w * 0.7}M${x + 20} ${y + 100}h${w * 0.85}`, color, 9))
export const splash = (x: number, y: number, s = 1, color = '#cfeeff') =>
	at(
		x,
		y,
		`${path('M-130 0 Q-120 -70 -90 -30 Q-80 -120 -46 -44 Q-20 -160 10 -46 Q40 -130 60 -34 Q100 -80 120 0Z', color)}${dot(-100, -96, 11, color)}${dot(-30, -176, 13, color)}${dot(60, -148, 10, color)}${dot(106, -94, 12, color)}`,
		s,
	)
export const drop = (x: number, y: number, s = 1, color = '#7fd3ff') => at(x, y, path('M0 -26 q22 34 0 50 q-22 -16 0 -50z', color), s)
export const note = (x: number, y: number, s = 1, color = AMBER) => at(x, y, `<g fill="${color}"><ellipse cx="0" cy="0" rx="20" ry="14"/><path d="M12 0v-80l46 14v22l-34 -10V0z"/></g>`, s)
export const heart = (x: number, y: number, s = 1, color = '#ff5d7a') => at(x, y, path('M0 30 Q-50 -4 -34 -30 Q-14 -46 0 -18 Q14 -46 34 -30 Q50 -4 0 30Z', color), s)
export const spark = (x: number, y: number, s = 1, color = AMBER) => at(x, y, path('M0 -34 L8 -8 L34 0 L8 8 L0 34 L-8 8 L-34 0 L-8 -8Z', color), s)
export const clock = (x: number, y: number, r: number, hour: number, minute: number, face = '#fffaf0', rim = INK) => {
	const hand = (turn: number, length: number, width: number) => line(`M${x} ${y} L${(x + Math.sin(turn) * length).toFixed(1)} ${(y - Math.cos(turn) * length).toFixed(1)}`, INK, width)
	return `${dot(x, y, r, face, `stroke="${rim}" stroke-width="${r * 0.13}"`)}${repeat(12, (i) => dot(x + Math.sin(i * 0.5236) * r * 0.78, y - Math.cos(i * 0.5236) * r * 0.78, r * 0.045, INK))}${hand(((hour % 12) + minute / 60) * 0.5236, r * 0.48, r * 0.09)}${hand(minute * 0.10472, r * 0.7, r * 0.06)}${dot(x, y, r * 0.07, RED)}`
}
export const book = (x: number, y: number, s = 1, color = '#8c2f3c') =>
	at(
		x,
		y,
		`${path('M0 -8 Q-60 -40 -130 -20 V-110 Q-60 -130 0 -98 Q60 -130 130 -110 V-20 Q60 -40 0 -8Z', color)}${path('M0 -18 Q-58 -46 -118 -30 V-112 Q-60 -130 0 -98 Q60 -130 118 -112 V-30 Q58 -46 0 -18Z', '#fff6e0')}${line('M0 -98 V-18 M-96 -94 q40 -6 74 10 M-96 -68 q40 -6 74 10 M96 -94 q-40 -6 -74 10 M96 -68 q-40 -6 -74 10', '#c9b48c', 4)}`,
		s,
	)
export const plane = (x: number, y: number, s: number | string, color = '#dfe6ee', dark = '#9aa7b5') =>
	at(
		x,
		y,
		`${path('M-210 -10 Q-190 -46 -60 -50 H110 Q196 -42 220 0 Q190 34 90 36 H-90 Q-190 30 -210 -10Z', color)}${path('M-206 -14 L-250 -110 H-196 L-130 -38Z', dark)}${path('M-20 6 L-120 96 H-60 L76 10Z', dark)}${path('M130 -44 Q180 -34 196 -12 H130Z', '#5f86a8')}${repeat(5, (i) => dot(-90 + i * 42, -16, 10, '#5f86a8'))}`,
		s,
	)
/** A biplane with its propeller, nose to the left */
export const biplane = (x: number, y: number, s: number | string, color = RED, dark = '#9c2a30') =>
	at(
		x,
		y,
		`${box(-90, -104, 190, 18, dark, 9)}${line('M-60 -90 L-50 20 M60 -90 L50 20', '#3a2d28', 6)}${path('M-120 -34 Q-110 -56 -60 -56 H60 L200 -36 V-10 L40 28 H-70 Q-124 20 -120 -34Z', color)}${path('M160 -36 L214 -92 V-16Z', dark)}${box(-90, 8, 190, 18, dark, 9)}${dot(-60, 56, 20, INK)}${line('M-60 50 V24', INK, 7)}${oval(-136, -14, 7, 76, '#e9eef5', 'opacity=".75"')}${dot(-130, -14, 11, INK)}`,
		s,
	)
export const boat = (x: number, y: number, s: number | string, color = WOOD, dark = DARK_WOOD) =>
	at(x, y, `${path('M-240 -90 Q0 -60 240 -90 Q210 10 130 20 H-130 Q-210 10 -240 -90Z', color)}${line('M-226 -58 Q0 -30 226 -58 M-204 -22 Q0 4 204 -22', dark, 7)}`, s)
export const stairs = (x: number, y: number, steps: number, w: number, h: number, color: string, edge: string, depth = 900) =>
	repeat(steps, (i) => box(x + i * w, y - (i + 1) * h, depth, h + 2, color) + box(x + i * w, y - (i + 1) * h, depth, h * 0.24, edge))
export const ghostly = (x: number, y: number, s: number, mood: Mood, color = '#bfe3ff') => actor('fantasma', color, mood, x, y, s, { opacity: 0.82 })
export const cake = (x: number, y: number, s = 1) =>
	at(
		x,
		y,
		`${box(-90, -70, 180, 70, '#ffd9e6', 12)}${path('M-90 -58 q0 -26 30 -26 h120 q30 0 30 26 q-15 26 -30 0 q-15 26 -30 0 q-15 26 -30 0 q-15 26 -30 0 q-15 26 -30 0 q-15 26 -30 0z', WHITE)}${repeat(3, (i) => dot(-50 + i * 50, -92, 12, RED))}`,
		s,
	)
export const frame = (x: number, y: number, w: number, h: number, inside: string, color = AMBER) =>
	box(x - w / 2 - 14, y - h / 2 - 14, w + 28, h + 28, color, 6) + box(x - w / 2, y - h / 2, w, h, inside)
export const basketOf = (x: number, y: number, s = 1) => at(x, y, `${path('M-60 -70 H60 L46 0 H-46Z', '#c99352')}${line('M-54 -46 H54 M-50 -22 H50', DARK_WOOD, 5)}`, s)
export const sign = (x: number, y: number, w: number, h: number, text: string, color = '#fff6e0', ink = INK, post = 120) =>
	`${box(x - 9, y - post, 18, post, DARK_WOOD)}${box(x - w / 2, y - post - h, w, h, color, 10)}${words(x, y - post - h / 2 + h * 0.24, h * 0.66, text, ink)}`
export const spotlight = (x: number, top: number, y: number, rx: number, color = '#fff2c2') => fade(0.22, path(`M${x} ${top} L${x - rx} ${y} H${x + rx}Z`, color) + oval(x, y, rx, rx * 0.16, color))
