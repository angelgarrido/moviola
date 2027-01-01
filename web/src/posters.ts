// The souvenir posters of the results screen: eighteen nods to the look of well-known film posters, each
// starring the winning team's character. Everything is drawn here: no film image, logo or original
// artwork is used. Pure text in, SVG text out, so the TV, the phones and the saved image all match.
import { characterArt, type Mood } from './characters'
import type { Souvenir, Team } from './types'

/** The game's name on the posters */
const GAME_NAME = 'Robaplanos'

export const POSTER_WIDTH = 1000
export const POSTER_HEIGHT = 1414

type PosterTeam = Pick<Team, 'name' | 'color' | 'avatar' | 'score' | 'timeline'>

export interface PosterData {
	teams: PosterTeam[]
	souvenir: Souvenir
}

/** What a design has to draw with: the winner, the other teams from best to worst, and the night's line */
interface Scene {
	star: PosterTeam
	rivals: PosterTeam[]
	ranking: PosterTeam[]
	tagline: string
}

/** The colours of the lower part, where the results go */
interface Ground {
	back: string
	ink: string
	strip: string
	stripInk: string
}

interface Design {
	title: string
	ground: Ground
	/** The upper part, from 0 to `ART_BOTTOM`; what goes past it is hidden behind the results */
	art: (scene: Scene) => string
	/** Left out of a game without what its joke is about */
	needs?: 'heist' | 'rivals'
}

const ART_BOTTOM = 1070
const INK = '#0b0f18'
const CREAM = '#fff1cc'

const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The best score first; a longer timeline breaks a tie, as on the results screen */
export const ranking = <T extends Pick<Team, 'score' | 'timeline'>>(teams: T[]): T[] => [...teams].sort((a, b) => b.score - a.score || b.timeline.length - a.timeline.length)

// ── Text ────────────────────────────────────────────────────────────────────

/** Bebas Neue's letter widths in ems, near enough to fit a line without measuring it on a page */
function displayWidth(text: string): number {
	let width = 0
	for (const letter of text.toUpperCase()) width += letter === ' ' ? 0.17 : 'I¡!.,:«»'.includes(letter) ? 0.2 : 'MW'.includes(letter) ? 0.54 : 0.405
	return width
}

const fitSize = (text: string, width: number, largest: number) => Math.min(largest, width / displayWidth(text))

interface TextStyle {
	fill: string
	anchor?: 'start' | 'middle' | 'end'
	extra?: string
}

const display = (text: string, x: number, y: number, size: number, { fill, anchor = 'start', extra = '' }: TextStyle) =>
	`<text x="${x}" y="${y}" font-family="'Bebas Neue','Arial Narrow',sans-serif" font-size="${size.toFixed(1)}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(text.toUpperCase())}</text>`

const body = (text: string, x: number, y: number, size: number, { fill, anchor = 'start', extra = '' }: TextStyle) =>
	`<text x="${x}" y="${y}" font-family="'DM Sans',system-ui,sans-serif" font-weight="700" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(text)}</text>`

/** Title lines stacked from `y`, the top of the first one, each as large as its width allows */
function title(lines: string[], x: number, y: number, width: number, largest: number, style: TextStyle): string {
	let top = y
	return lines
		.map((line) => {
			const size = fitSize(line, width, largest)
			top += size * 0.76
			const text = display(line, x, top, size, style)
			top += size * 0.1
			return text
		})
		.join('')
}

/** DM Sans bold, about 0.53 em a letter: splits by words, and the last line allowed ends in «…» when text is left over */
export function wrapText(text: string, width: number, size: number, maxLines: number): string[] {
	const room = Math.max(1, Math.floor(width / (size * 0.53)))
	const lines: string[] = []
	let line = ''
	for (const word of text.split(/\s+/)) {
		const next = line ? `${line} ${word}` : word
		if (next.length > room && line) {
			lines.push(line)
			line = word
		} else line = next
	}
	lines.push(line)
	const shown = lines.slice(0, maxLines).map((l) => (l.length > room ? `${l.slice(0, room - 1)}…` : l))
	if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1].slice(0, room - 1).replace(/[\s,.…]+$/, '')}…`
	return shown
}

const tagline = (text: string, x: number, y: number, width: number, style: TextStyle, size = 30) =>
	wrapText(text, width, size, 2)
		.map((line, i) => body(line, x, y + i * size * 1.22, size, style))
		.join('')

// ── Drawing ─────────────────────────────────────────────────────────────────

/** A team's character `width` wide with its top left corner at (x, y) */
function who(team: PosterTeam, mood: Mood, x: number, y: number, width: number, { turn = 0, color = team.color } = {}) {
	const scale = width / 64
	// The classes animate on the page; a poster is still
	const art = characterArt(team.avatar, color, mood).replace(/ class="[^"]*"/g, '')
	return `<g transform="translate(${x} ${y}) rotate(${turn} ${width / 2} ${(width * 68) / 128}) scale(${scale}) translate(0 6)">${art}</g>`
}

/** The height of a character that wide, from its top to its feet */
const tall = (width: number) => (width * 66) / 64

/** Up to five characters standing on `floor`, evenly spread between two edges */
function row(teams: PosterTeam[], mood: Mood, left: number, right: number, floor: number, largest: number) {
	const slot = (right - left) / Math.max(1, teams.length)
	const width = Math.min(largest, slot * 1.05)
	return teams.map((team, i) => who(team, mood, left + slot * (i + 0.5) - width / 2, floor - tall(width), width)).join('')
}

/** A repeatable scatter: the same poster has the same stars on every device */
function scatter(count: number, draw: (random: () => number, index: number) => string) {
	let seed = 7
	const random = () => {
		seed = (seed * 16807) % 2147483647
		return seed / 2147483647
	}
	return Array.from({ length: count }, (_, i) => draw(random, i)).join('')
}

const rect = (x: number, y: number, width: number, height: number, fill: string, extra = '') => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" ${extra}/>`
const circle = (x: number, y: number, radius: number, fill: string, extra = '') => `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}" ${extra}/>`
const shape = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`
const stroke = (d: string, color: string, width: number, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`
const fade = (id: string, stops: [number, string][], down = true) =>
	`<linearGradient id="${id}" x1="0" y1="0" x2="${down ? 0 : 1}" y2="${down ? 1 : 0}">${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}</linearGradient>`
const backdrop = (fill: string) => rect(0, 0, POSTER_WIDTH, POSTER_HEIGHT, fill)

/** A sofa `width` wide standing on `floor`: the game's own prop */
function sofa(x: number, floor: number, width: number, fill: string) {
	const u = width / 100
	return `<g transform="translate(${x} ${floor - 46 * u}) scale(${u})">${rect(8, 0, 84, 34, fill, 'rx="9"')}${rect(0, 14, 18, 28, fill, 'rx="8"')}${rect(82, 14, 18, 28, fill, 'rx="8"')}${rect(12, 24, 76, 17, fill, 'rx="5"')}${rect(10, 40, 7, 6, fill)}${rect(83, 40, 7, 6, fill)}</g>`
}

const PAPER: Ground = { back: CREAM, ink: INK, strip: INK, stripInk: '#eef2f7' }

export const DESIGNS = {
	robo: {
		title: 'El gran robo',
		needs: 'heist',
		ground: PAPER,
		art: ({ star, rivals, tagline: line }) =>
			`${backdrop('#f6b93b')}${title(['El gran robo'], 50, 60, 900, 260, { fill: INK })}${tagline(line, 54, 312, 890, { fill: INK })}
			${circle(500, 760, 330, CREAM)}${row(rivals.slice(0, 1), 'betrayed', 20, 300, 1090, 270)}${row(rivals.slice(1, 2), 'shocked', 700, 980, 1090, 270)}${who(star, 'sneaky', 230, 500, 540)}`,
	},
	marejada: {
		title: 'Marejada en el sofá',
		ground: { back: '#07263f', ink: '#eef2f7', strip: '#0f3e62', stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) =>
			`<defs>${fade('marejada-sea', [
				[0, '#58b7d4'],
				[0.45, '#1c6f9c'],
				[1, '#07263f'],
			])}</defs>${backdrop('#f4efe2')}${title(['Marejada', 'en el sofá'], 500, 46, 900, 190, { fill: '#d3232e', anchor: 'middle' })}
			${row(rivals, 'shocked', 250, 750, 500, 130)}
			${shape('M0 430 q50 -22 100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 V1414 H0 Z', 'url(#marejada-sea)', 'opacity=".93"')}
			${who(star, 'sneaky', 190, 600, 620)}${tagline(line, 500, 556, 820, { fill: '#fff', anchor: 'middle' }, 28)}
			${scatter(16, (r) => circle(Math.round(60 + r() * 880), Math.round(620 + r() * 420), Math.round(4 + r() * 10), '#fff', 'opacity=".3"'))}`,
	},
	espiral: {
		title: 'De entre los sofás',
		ground: { back: '#e6491d', ink: INK, strip: INK, stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) => {
			const arm = (from: number) =>
				Array.from({ length: 130 }, (_, i) => {
					const angle = from + i * 0.13
					const radius = 20 + i * 3.1
					return `${i ? 'L' : 'M'}${(500 + Math.cos(angle) * radius * 1.16).toFixed(1)} ${(700 + Math.sin(angle) * radius * 0.84).toFixed(1)}`
				}).join(' ')
			return `${backdrop('#e6491d')}${[0, 1, 2, 3].map((k) => stroke(arm((k * Math.PI) / 2), '#fff3df', 5)).join('')}
			${rivals[0] ? who(rivals[0], 'dizzy', 620, 760, 190, { turn: 38, color: '#fff3df' }) : ''}${who(star, 'shocked', 300, 520, 330, { turn: -24 })}
			${title(['De entre', 'los sofás'], 500, 44, 860, 176, { fill: INK, anchor: 'middle' })}${tagline(line, 500, 1012, 900, { fill: INK, anchor: 'middle', extra: 'stroke="#e6491d" stroke-width="14" paint-order="stroke" stroke-linejoin="round"' }, 28)}`
		},
	},
	anatomia: {
		title: 'Anatomía de una partida',
		ground: PAPER,
		art: ({ star, tagline: line }) => {
			const cuts = [
				{ area: '0,-12 64,-12 64,17 0,21', move: 'translate(34 -62) rotate(7 32 10)' },
				{ area: '0,21 33,19 31,64 0,64', move: 'translate(-62 8) rotate(-7 16 40)' },
				{ area: '33,19 64,17 64,40 32,42', move: 'translate(52 8) rotate(5 48 30)' },
				{ area: '32,42 64,40 64,64 31,64', move: 'translate(38 52) rotate(-6 48 52)' },
			]
			const art = characterArt(star.avatar, star.color, 'dizzy').replace(/ class="[^"]*"/g, '')
			const pieces = cuts
				.map(({ area, move }, i) => {
					// The gap between the pieces is in poster units, the cut in the character's own
					const [, dx, dy, rest] = /^translate\((-?\d+) (-?\d+)\)(.*)$/.exec(move)!
					return `<clipPath id="anatomia-${i}"><polygon points="${area}"/></clipPath><g transform="translate(${215 + Number(dx)} ${404 + Number(dy)}) scale(8.6)"><g transform="${rest.trim()}"><g clip-path="url(#anatomia-${i})">${art}</g></g></g>`
				})
				.join('')
			return `${backdrop('#f05a28')}${shape('M70 400 L926 372 L950 1052 L48 1076 Z', CREAM)}${pieces}
			${shape('M44 48 L952 32 L962 330 L30 352 Z', INK)}${title(['Anatomía', 'de una partida'], 500, 60, 820, 168, { fill: CREAM, anchor: 'middle' })}
			${tagline(line, 500, 1012, 820, { fill: INK, anchor: 'middle' }, 26)}`
		},
	},
	luna: {
		title: 'Mi sofá, mi casa',
		ground: { back: '#0a1330', ink: '#eef2f7', strip: '#1d2b5c', stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) =>
			`<defs>${fade('luna-sky', [
				[0, '#0a1330'],
				[0.75, '#2a4a9c'],
			])}</defs>${backdrop('url(#luna-sky)')}${scatter(70, (r) => circle(Math.round(r() * 1000), Math.round(r() * 900), 1 + r() * 2.4, '#fff'))}
			${circle(500, 560, 372, '#f7f3df')}${circle(360, 420, 52, '#e6e0c4')}${circle(660, 700, 74, '#e6e0c4')}${circle(640, 350, 30, '#e6e0c4')}${circle(330, 720, 34, '#e6e0c4')}
			<g transform="rotate(-9 500 560)">${who(star, 'starstruck', 392, 300, 190)}${rivals
				.slice(0, 2)
				.map((team, i) => who(team, 'nervous', i ? 560 : 286, 362, 128))
				.join('')}${sofa(262, 660, 440, INK)}</g>
			${shape('M0 940 L60 860 L110 930 L170 830 L240 935 L300 880 L370 950 L460 905 L540 955 L620 890 L690 945 L770 840 L840 935 L900 865 L1000 950 V1414 H0 Z', '#060b1f')}
			${title(['Mi sofá, mi casa'], 500, 34, 900, 150, { fill: '#fff', anchor: 'middle' })}${tagline(line, 500, 1012, 860, { fill: '#fff', anchor: 'middle' }, 28)}`,
	},
	galaxia: {
		title: 'La guerra de las butacas',
		ground: { back: '#05060f', ink: '#ffe14d', strip: '#1a1f3c', stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) =>
			`${backdrop('#05060f')}${scatter(130, (r) => circle(Math.round(r() * 1000), Math.round(r() * 1070), 0.8 + r() * 2.2, '#fff'))}
			${shape('M500 560 L140 130 L230 90 Z', '#9fd0ff', 'opacity=".22"')}${shape('M500 560 L860 130 L770 90 Z', '#9fd0ff', 'opacity=".22"')}
			${circle(500, 560, 250, star.color, 'opacity=".28"')}${stroke('M650 640 L812 250', '#fff', 20)}${stroke('M650 640 L812 250', star.color, 34, 'opacity=".45"')}
			${row(rivals.slice(0, 2), 'angry', 40, 340, 806, 170)}${row(rivals.slice(2), 'angry', 700, 980, 806, 150)}${who(star, 'proud', 320, 330, 400)}
			${shape('M618 650 l46 18 -16 40 -46 -18 z', '#c9d2e0')}
			${title(['La guerra de', 'las butacas'], 500, 828, 920, 122, { fill: '#ffe14d', anchor: 'middle' })}${tagline(line, 500, 66, 860, { fill: '#9fd0ff', anchor: 'middle' }, 28)}`,
	},
	manta: {
		title: 'Kill Manta',
		ground: { back: '#ffd60a', ink: INK, strip: INK, stripInk: '#ffd60a' },
		art: ({ star, rivals, tagline: line }) =>
			`${backdrop('#ffd60a')}${rect(770, 0, 62, 1414, INK)}${rect(854, 0, 30, 1414, INK)}
			${row(rivals, 'facepalm', 30, 330, 1086, 150)}${who(star, 'hate', 200, 480, 560)}${stroke('M120 1010 L900 470', '#eef2f7', 16)}${stroke('M120 1010 L210 948', '#a3161f', 34)}
			${title(['Kill', 'Manta'], 46, 44, 700, 236, { fill: INK })}${shape('M40 236 L700 172 L704 188 L44 254 Z', '#d3232e')}${tagline(line, 50, 476, 710, { fill: INK }, 25)}`,
	},
	numeros: {
		title: 'Sofaspotting',
		ground: { back: '#ff6a13', ink: '#fff', strip: '#fff', stripInk: INK },
		art: ({ ranking: teams, tagline: line }) => {
			const gap = 14
			const width = (900 - gap * (teams.length - 1)) / teams.length
			const moods: Mood[] = ['party', 'angry', 'dizzy', 'hate', 'crying', 'facepalm']
			return `${backdrop('#fff')}${teams
				.map((team, i) => {
					const x = 50 + i * (width + gap)
					// Wider than its panel, so each portrait is cropped close
					const size = Math.min(width * 1.45, 560)
					return `<svg x="${x}" y="370" width="${width}" height="680" viewBox="0 0 ${width} 680">${rect(0, 0, width, 680, '#dfe3e8')}${who(team, moods[i], (width - size) / 2, 690 - tall(size), size)}${rect(0, 0, width, 96, '#ff6a13')}${display(`${i + 1}`, 14, 84, 104, { fill: '#fff' })}</svg>`
				})
				.join('')}${title(['Sofaspotting'], 50, 46, 900, 260, { fill: '#ff6a13' })}${tagline(line, 50, 316, 900, { fill: INK }, 28)}`
		},
	},
	pulp: {
		title: 'Palomita Fiction',
		ground: { back: '#7a1218', ink: '#ffe14d', strip: INK, stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) =>
			`${backdrop('#7a1218')}${rect(26, 26, 948, 1060, '#c9262b')}${rect(26, 380, 948, 706, '#1e6f6a')}${row(rivals.slice(0, 2), 'gulp', 560, 960, 830, 180)}
			${sofa(120, 1120, 780, '#5a1a3a')}${who(star, 'cool', 150, 480, 480)}
			${shape('M330 1010 l150 -26 20 120 -150 26 z', '#ffe14d')}${shape('M346 1024 l116 -20 4 24 -116 20 z', '#c9262b')}
			${title(['Palomita', 'Fiction'], 56, 46, 700, 188, { fill: '#ffe14d', extra: `stroke="${INK}" stroke-width="14" paint-order="stroke" stroke-linejoin="round"` })}
			${circle(850, 190, 92, '#ffe14d')}${display(`${star.score}`, 850, 206, 104, { fill: INK, anchor: 'middle' })}${body('puntos', 850, 240, 24, { fill: INK, anchor: 'middle' })}
			${rect(26, 380, 948, 84, INK)}${tagline(line, 52, 414, 890, { fill: '#fff' }, 25)}
			${stroke('M40 60 L120 46 M880 1060 L950 1030 M910 1078 L966 1052 M44 980 L70 1070', '#f3d9b0', 4, 'opacity=".55"')}`,
	},
	huevo: {
		title: 'El octavo cojín',
		ground: { back: '#030604', ink: '#c8ff5a', strip: '#16261a', stripInk: '#eef2f7' },
		art: ({ star, tagline: line }) =>
			`<defs><radialGradient id="huevo-glow"><stop offset="0" stop-color="#c8ff5a" stop-opacity=".75"/><stop offset="1" stop-color="#c8ff5a" stop-opacity="0"/></radialGradient>${fade('huevo-shell', [
				[0, '#5b6b55'],
				[1, '#1b241c'],
			])}<clipPath id="huevo-crack"><path d="M330 620 L400 560 L440 610 L500 540 L560 612 L610 556 L672 626 L640 800 L560 770 L500 830 L440 768 L366 806 Z"/></clipPath></defs>
			${backdrop('#030604')}${Array.from({ length: 9 }, (_, i) => stroke(`M${i * 125} 1414 L${500 + (i * 125 - 500) * 0.3} 920`, '#274a2c', 3)).join('')}${[940, 980, 1036].map((y) => stroke(`M0 ${y} H1000`, '#274a2c', 3)).join('')}
			${circle(500, 690, 420, 'url(#huevo-glow)')}${shape('M500 330 C690 330 790 600 790 760 C790 920 660 1010 500 1010 C340 1010 210 920 210 760 C210 600 310 330 500 330 Z', 'url(#huevo-shell)')}
			${scatter(26, (r) => circle(Math.round(330 + r() * 340), Math.round(420 + r() * 540), Math.round(5 + r() * 12), '#0d140e', 'opacity=".5"'))}
			<g clip-path="url(#huevo-crack)">${rect(200, 500, 600, 400, '#c8ff5a')}${who(star, 'evil', 330, 470, 340)}</g>
			${display('El octavo cojín', 500, 190, 108, { fill: '#eef2f7', anchor: 'middle', extra: 'textLength="880" lengthAdjust="spacing"' })}${tagline(line, 500, 262, 820, { fill: '#c8ff5a', anchor: 'middle' }, 28)}`,
	},
	marionetas: {
		title: 'El Cojino',
		needs: 'rivals',
		ground: { back: '#0a0a0a', ink: '#f4f4f4', strip: '#2a2a2a', stripInk: '#f4f4f4' },
		art: ({ star, rivals, tagline: line }) => {
			const slot = 760 / Math.max(1, rivals.length)
			const width = Math.min(230, slot * 0.95)
			return `${backdrop('#0a0a0a')}${who(star, 'smug', 290, 300, 420)}${shape('M436 712 L500 736 L564 712 L558 764 L500 744 L442 764 Z', '#d3232e')}
			${stroke('M140 800 H860', '#f4f4f4', 18)}${stroke('M500 740 V860', '#f4f4f4', 18)}
			${rivals
				.map((team, i) => {
					const x = 120 + slot * (i + 0.5)
					const top = 1076 - tall(width)
					return `${stroke(`M${x - width * 0.3} 800 L${x - width * 0.22} ${top + 30} M${x + width * 0.3} 800 L${x + width * 0.22} ${top + 30}`, '#f4f4f4', 3)}${who(team, 'betrayed', x - width / 2, top, width, { turn: i % 2 ? 6 : -6 })}`
				})
				.join('')}${title(['El Cojino'], 500, 40, 880, 250, { fill: '#f4f4f4', anchor: 'middle' })}${tagline(line, 500, 290, 860, { fill: '#f4f4f4', anchor: 'middle' }, 28)}`
		},
	},
	regreso: {
		title: 'Regreso al sofá',
		ground: { back: '#170f33', ink: '#ffcf4a', strip: '#33225f', stripInk: '#eef2f7' },
		art: ({ star, tagline: line }) =>
			`<defs>${fade('regreso-sky', [
				[0, '#14103a'],
				[0.4, '#5b2a86'],
				[0.66, '#f0592a'],
				[0.74, '#ffcf4a'],
			])}${fade('regreso-type', [
				[0, '#ffe14d'],
				[1, '#f0431d'],
			])}</defs>${backdrop('url(#regreso-sky)')}${scatter(40, (r) => circle(Math.round(r() * 1000), Math.round(r() * 460), 1 + r() * 2, '#fff'))}
			${shape('M0 870 H1000 V1414 H0 Z', '#170f33')}${shape('M440 870 H560 L900 1414 H100 Z', '#2b2147')}
			${[0, 1].map((side) => shape(side ? 'M560 876 L590 872 L836 1120 L720 1120 Z' : 'M440 876 L410 872 L164 1120 L280 1120 Z', '#ff7a1a')).join('')}${[0, 1].map((side) => shape(side ? 'M566 880 L580 878 L800 1120 L746 1120 Z' : 'M434 880 L420 878 L200 1120 L254 1120 Z', '#ffe14d')).join('')}
			${who(star, 'shocked', 290, 520, 420)}${circle(690, 850, 46, '#eef2f7')}${circle(690, 850, 36, INK)}${stroke('M690 850 V826 M690 850 L708 858', '#ffcf4a', 6)}
			<g transform="rotate(-5 500 200) skewX(-10)">${title(['Regreso', 'al sofá'], 560, 50, 800, 215, { fill: 'url(#regreso-type)', anchor: 'middle', extra: 'stroke="#14103a" stroke-width="16" paint-order="stroke" stroke-linejoin="round"' })}</g>
			${tagline(line, 500, 478, 820, { fill: '#fff', anchor: 'middle' }, 28)}`,
	},
	duelo: {
		title: 'El bueno, el feo y el del mando',
		ground: { back: '#3a120b', ink: '#ffcf7a', strip: '#6b2412', stripInk: '#fff1cc' },
		art: ({ star, rivals, tagline: line }) => {
			const cast = [rivals[0], star, rivals[1]].filter((team): team is PosterTeam => !!team)
			const slot = 900 / cast.length
			return `<defs>${fade('duelo-sky', [
				[0, '#ffcf7a'],
				[0.6, '#e8481c'],
			])}</defs>${backdrop('url(#duelo-sky)')}${circle(500, 640, 260, '#fff1cc')}${shape('M0 800 L130 800 L160 690 L260 690 L290 800 L720 800 L744 730 L850 730 L880 800 H1000 V1414 H0 Z', '#a3321a')}${shape('M0 850 H1000 V1414 H0 Z', '#3a120b')}
			${cast
				.map((team, i) => {
					const width = team === star ? 300 : 220
					const x = 50 + slot * (i + 0.5)
					const floor = team === star ? 1000 : 930
					return `${shape(`M${x - width * 0.3} ${floor} H${x + width * 0.3} L${x + width * 0.3 + (x - 500) * 0.5} 1120 H${x - width * 0.3 + (x - 500) * 0.5} Z`, '#1d0804')}${who(team, team === star ? 'cool' : 'angry', x - width / 2, floor - tall(width), width)}`
				})
				.join('')}${title(['El bueno, el feo', 'y el del mando'], 500, 44, 900, 176, { fill: '#3a120b', anchor: 'middle' })}${tagline(line, 500, 372, 860, { fill: '#3a120b', anchor: 'middle' }, 28)}`
		},
	},
	lluvia: {
		title: 'Cantando bajo la manta',
		ground: { back: '#123a5c', ink: '#ffe14d', strip: '#0b263d', stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) =>
			`${backdrop('#1d5f8f')}${scatter(90, (r) => {
				const x = Math.round(r() * 1040)
				const y = Math.round(330 + r() * 720)
				return stroke(`M${x} ${y} l-12 44`, '#a9dcf5', 4, 'opacity=".55"')
			})}
			${shape('M196 470 L60 1080 H420 L284 470 Z', '#ffe14d', 'opacity=".3"')}${rect(228, 500, 24, 590, INK)}${shape('M196 470 H284 L268 396 H212 Z', '#ffe14d')}${shape('M200 396 H280 L240 356 Z', INK)}${rect(204, 1046, 72, 40, INK)}
			${row(rivals, 'bored', 690, 980, 1086, 150)}<g transform="rotate(8 540 800)">${stroke('M640 520 V900', INK, 14)}${shape('M400 560 Q420 340 640 330 Q860 340 880 560 Q820 510 760 560 Q700 510 640 560 Q580 510 520 560 Q460 510 400 560 Z', '#d3232e')}${who(star, 'dance', 370, 600, 360)}</g>
			${shape('M0 1050 H1000 V1414 H0 Z', '#123a5c', 'opacity=".55"')}${title(['Cantando', 'bajo la manta'], 500, 40, 900, 170, { fill: '#ffe14d', anchor: 'middle' })}${tagline(line, 620, 356, 700, { fill: '#fff', anchor: 'middle' }, 24)}`,
	},
	resplandor: {
		title: 'El resplandor del móvil',
		ground: { back: '#5c1a0e', ink: '#ffd9a0', strip: '#2b0b05', stripInk: '#ffd9a0' },
		art: ({ star, tagline: line }) => {
			const cells = Array.from({ length: 9 }, (_, r) =>
				Array.from({ length: 8 }, (_, c) => {
					const x = c * 150 + (r % 2 ? 75 : 0) - 40
					const y = r * 130
					const hex = (size: number) => `M${x} ${y - size} L${x + size * 0.87} ${y - size / 2} V${y + size / 2} L${x} ${y + size} L${x - size * 0.87} ${y + size / 2} V${y - size / 2} Z`
					return `${shape(hex(78), '#e8641b')}${shape(hex(54), '#5c1a0e')}${shape(hex(28), '#c22a1a')}`
				}).join(''),
			).join('')
			return `<defs><clipPath id="resplandor-hole"><path d="M330 560 L420 500 L452 540 L560 480 L600 530 L690 520 L706 700 L672 860 L560 900 L500 870 L400 896 L318 840 L350 700 Z"/></clipPath></defs>
			${backdrop('#5c1a0e')}${cells}${rect(196, 372, 608, 720, '#efe6d2')}${[0, 1].map((i) => rect(232 + i * 280, 408, 256, 620, 'none', 'stroke="#c9bb9a" stroke-width="10"')).join('')}
			<g clip-path="url(#resplandor-hole)">${rect(190, 460, 620, 460, '#120503')}${circle(510, 890, 250, '#9fd0ff', 'opacity=".5"')}${who(star, 'evil', 290, 500, 430)}</g>${stroke('M330 560 L420 500 L452 540 L560 480 L600 530 L690 520 L706 700 L672 860 L560 900 L500 870 L400 896 L318 840 L350 700 Z', '#a98d5c', 12)}
			${rect(0, 22, 1000, 336, '#ffd60a')}${title(['El resplandor', 'del móvil'], 500, 38, 900, 138, { fill: INK, anchor: 'middle' })}${tagline(line, 500, 306, 900, { fill: INK, anchor: 'middle' }, 24)}`
		},
	},
	atraco: {
		title: 'Reservoir Butacas',
		ground: { back: '#c4191f', ink: '#fff', strip: INK, stripInk: '#fff' },
		art: ({ ranking: teams, tagline: line }) => {
			const slot = 920 / teams.length
			const width = Math.min(330, slot * 1.1)
			const u = width / 64
			// The winner walks in the middle, as the leader of the gang
			const order = [...teams]
			const [leader] = order.splice(0, 1)
			order.splice(Math.floor(order.length / 2), 0, leader)
			return `${backdrop('#f3ead7')}${rect(0, 880, 1000, 534, '#d9cbb0')}${order
				.map((team, i) => {
					const x = 40 + slot * (i + 0.5) - width / 2
					const floor = team === leader ? 1030 : 980
					const top = floor - tall(width) - 34 * u
					const suit = `<g transform="translate(${x} ${top}) scale(${u})">${shape('M12 56 H52 V82 H49 V100 H34 V84 H30 V100 H15 V82 H12 Z', INK)}${shape('M23 56 H41 L32 76 Z', '#fff')}${shape('M30 56 H34 L35.5 70 L32 76 L28.5 70 Z', INK)}</g>`
					return `${shape(`M${x + width * 0.2} ${floor} H${x + width * 0.8} L${x + width * 1.1} 1110 H${x + width * 0.5} Z`, '#b9a888')}${who(team, team === leader ? 'cool' : 'smug', x, top, width)}${suit}`
				})
				.join('')}${title(['Reservoir', 'Butacas'], 50, 50, 900, 240, { fill: '#c4191f' })}${tagline(line, 54, 500, 880, { fill: INK })}`
		},
	},
	gigante: {
		title: 'El ataque del equipo gigante',
		ground: { back: '#23304a', ink: '#ffe14d', strip: '#0d1524', stripInk: '#eef2f7' },
		art: ({ star, rivals, tagline: line }) =>
			`<defs>${fade('gigante-sky', [
				[0, '#ffe14d'],
				[0.7, '#ff8a3c'],
			])}</defs>${backdrop('url(#gigante-sky)')}${scatter(13, (r, i) => {
				const height = Math.round(150 + r() * 250)
				return `${rect(i * 80 - 10, 1000 - height, 66, height, '#8a3b52')}${Array.from({ length: Math.floor(height / 46) }, (_, k) => rect(i * 80 + 4, 1016 - height + k * 46, 38, 16, '#ffe14d', 'opacity=".7"')).join('')}`
			})}
			${who(star, 'angry', 210, 400, 580)}${shape('M0 950 L1000 890 V1000 L0 1060 Z', '#4a5670')}${shape('M0 1000 L1000 940 V950 L0 1010 Z', '#ffe14d')}${shape('M0 1058 L1000 998 V1414 H0 Z', '#23304a')}
			${[90, 760].map((x, i) => `<g transform="translate(${x} ${i ? 882 : 930}) rotate(${i ? -3 : 170} 60 30)">${shape('M0 40 V22 L26 20 L42 2 H84 L100 20 L122 24 V40 Z', i ? '#eef2f7' : '#d3232e')}${circle(28, 42, 12, INK)}${circle(94, 42, 12, INK)}</g>`).join('')}
			${row(rivals, 'shocked', 280, 740, 1076, 110)}${title(['El ataque del', 'equipo gigante'], 500, 36, 920, 180, { fill: '#a3161f', anchor: 'middle' })}${tagline(line, 500, 366, 860, { fill: '#5c0a10', anchor: 'middle' }, 27)}`,
	},
	codigo: {
		title: 'Sofátrix',
		ground: { back: '#020a05', ink: '#5cff8f', strip: '#0d2b18', stripInk: '#d6ffe3' },
		art: ({ star, ranking: teams, tagline: line }) => {
			// The falling code is the years of the night's films
			const years = teams.flatMap((team) => team.timeline.map((card) => String(card.year))).join('') || '2001'
			return `${backdrop('#020a05')}${scatter(25, (r, column) => {
				const length = 8 + Math.floor(r() * 16)
				const top = Math.round(r() * 500)
				return Array.from({ length }, (_, k) => {
					const digit = years[(column * 7 + k) % years.length]
					return display(digit, 20 + column * 40, top + k * 42, 40, { fill: k === length - 1 ? '#eafff0' : '#2fd463', extra: `opacity="${(0.15 + (0.7 * k) / length).toFixed(2)}"` })
				}).join('')
			})}${circle(500, 690, 330, '#020a05', 'opacity=".72"')}${who(star, 'cool', 240, 400, 520)}${shape('M262 900 L340 800 H660 L738 900 L800 1120 H200 Z', '#16241b')}${shape('M450 800 L500 900 L550 800 Z', star.color)}
			${title(['Sofátrix'], 500, 60, 880, 280, { fill: '#5cff8f', anchor: 'middle' })}${tagline(line, 500, 322, 860, { fill: '#d6ffe3', anchor: 'middle' }, 28)}`
		},
	},
} satisfies Record<string, Design>

export type DesignId = keyof typeof DESIGNS
export const DESIGN_IDS = Object.keys(DESIGNS) as DesignId[]

/** The designs that suit a game: some need a steal, others a rival */
function suited(teams: unknown[], heist: unknown): DesignId[] {
	return DESIGN_IDS.filter((id) => {
		const { needs }: Design = DESIGNS[id]
		return needs === 'heist' ? !!heist : needs === 'rivals' ? teams.length > 1 : true
	})
}

export function firstDesign(teams: unknown[], heist: unknown, random: () => number): DesignId {
	const designs = suited(teams, heist)
	return designs[Math.floor(random() * designs.length)]
}

/** The one after `current`, round and round */
export function nextDesign(current: string, teams: unknown[], heist: unknown): DesignId {
	const designs = suited(teams, heist)
	return designs[(designs.indexOf(current as DesignId) + 1) % designs.length]
}

// ── The results under the picture ───────────────────────────────────────────

const STRIP_TOP = 1070
const STRIP_HEIGHT = 158
/** More cards than this don't fit legibly; the rest are counted */
const MAX_CARDS = 16

/** The winner's timeline as a strip of film, in one or two rows */
function strip({ star }: Scene, { strip: back, stripInk: ink, back: paper }: Ground) {
	const cards = star.timeline.slice(0, MAX_CARDS)
	const perRow = cards.length > 8 ? Math.ceil(cards.length / 2) : Math.max(1, cards.length)
	const rows = Math.ceil(cards.length / perRow)
	const width = 920 / perRow
	const height = (STRIP_HEIGHT - 44) / Math.max(1, rows)
	const yearSize = Math.min(rows > 1 ? 32 : 54, width * 0.5)
	const nameSize = rows > 1 ? 12 : 17
	const holes = Array.from({ length: 26 }, (_, i) => `M${12 + i * 39} 0 h18 v9 h-18 z`).join('')
	const items = cards
		.map((card, i) => {
			const x = 40 + (i % perRow) * width
			const y = STRIP_TOP + 22 + Math.floor(i / perRow) * height
			const name = wrapText(card.title, width - 16, nameSize, rows > 1 ? 1 : 2)
			return `${display(String(card.year), x + 8, y + yearSize * 0.86, yearSize, { fill: ink })}${name.map((line, k) => body(line, x + 8, y + yearSize * 0.86 + nameSize * 1.3 * (k + 1), nameSize, { fill: ink })).join('')}`
		})
		.join('')
	return `${rect(0, STRIP_TOP, POSTER_WIDTH, STRIP_HEIGHT, back)}<g fill="${paper}"><path transform="translate(0 ${STRIP_TOP + 6})" d="${holes}"/><path transform="translate(0 ${STRIP_TOP + STRIP_HEIGHT - 15})" d="${holes}"/></g>${items}`
}

function results(scene: Scene, { souvenir }: PosterData, ground: Ground) {
	const { ink } = ground
	// Up to three teams in one large row; more go in two smaller ones, so their names stay readable
	const perRow = Math.min(scene.ranking.length, 3)
	const crowded = scene.ranking.length > 3
	const slot = 920 / perRow
	const size = crowded ? 42 : 58
	const scores = scene.ranking
		.map((team, i) => {
			const x = 40 + slot * (i % perRow)
			const y = crowded ? 1268 + Math.floor(i / perRow) * 40 : 1284
			const number = String(team.score)
			const numberWidth = displayWidth(number) * size + 10
			return `${display(number, x, y, size, { fill: ink })}${display(team.name, x + numberWidth, y, fitSize(team.name, slot - numberWidth - 16, crowded ? 26 : 30), { fill: ink })}`
		})
		.join('')
	const cast = souvenir.cast.trim()
	const castLines = cast ? wrapText(`Reparto: ${cast}`, 920, 20, 2) : []
	return `${rect(0, STRIP_TOP, POSTER_WIDTH, POSTER_HEIGHT - STRIP_TOP, ground.back)}${strip(scene, ground)}${scores}
	${castLines.map((line, i) => body(line, 500, (crowded ? 1340 : 1326) + i * 24, 20, { fill: ink, anchor: 'middle' })).join('')}
	${display(GAME_NAME, 40, 1390, 34, { fill: ink })}${display(souvenir.date, 960, 1390, 28, { fill: ink, anchor: 'end' })}`
}

/** What goes under the title, told from how the game went */
export function nightLine(teams: PosterTeam[], { heist }: Pick<Souvenir, 'heist'>): string {
	const [first, second] = ranking(teams)
	if (!second) return `${first.name}, a solas contra el cine: ${first.score} puntos.`
	if (first.score === second.score) return `${first.name} y ${second.name}, empatados a ${first.score}. Habrá segunda parte.`
	if (heist && teams[heist.thief] && teams[heist.from]) return `${teams[heist.thief].name} robó «${heist.title}» a ${teams[heist.from].name}: +${heist.points}.`
	const gap = first.score - second.score
	if (gap <= 2) return `${first.name} gana por ${gap === 1 ? 'un punto' : 'dos puntos'}. ${second.name} pide la repetición.`
	if (gap >= 10) return `${first.name} no hizo prisioneros: ${gap} puntos de ventaja.`
	return `Una noche, ${teams.length} equipos y un solo mando. Gana ${first.name}.`
}

/**
 * The whole poster as an SVG document. `fonts`: CSS with the fonts inside, which an image needs and a page
 * doesn't. `width`: the size it is drawn at, for an image larger than the page shows.
 */
export function posterSvg(data: PosterData, { fonts = '', width = POSTER_WIDTH } = {}): string {
	const { souvenir, teams } = data
	// A phone may still run an older version than the TV and not know its newest design
	const design: Design = DESIGNS[souvenir.design as DesignId] ?? DESIGNS.robo
	const ordered = ranking(teams)
	const scene: Scene = { star: ordered[0], rivals: ordered.slice(1), ranking: ordered, tagline: nightLine(teams, souvenir) }
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${POSTER_WIDTH} ${POSTER_HEIGHT}" width="${width}" height="${Math.round((width * POSTER_HEIGHT) / POSTER_WIDTH)}" role="img" aria-label="${esc(`Póster de la partida: ${design.title}`)}">${fonts ? `<style>${fonts}</style>` : ''}<svg width="${POSTER_WIDTH}" height="${ART_BOTTOM}" viewBox="0 0 ${POSTER_WIDTH} ${ART_BOTTOM}">${design.art(scene)}</svg>${results(scene, data, design.ground)}</svg>`
}
