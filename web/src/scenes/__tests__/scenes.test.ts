import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { between, shotAt, viewBox } from '../camera'
import { demoScenes, SCENE_CARDS, SCENES } from '../catalog'
import { scenes as to020 } from '../drawings/scenes-001-020'
import { scenes as to040 } from '../drawings/scenes-021-040'
import { scenes as to060 } from '../drawings/scenes-041-060'
import { scenes as to080 } from '../drawings/scenes-061-080'
import { scenes as to100 } from '../drawings/scenes-081-100'

const drawn = { ...to020, ...to040, ...to060, ...to080, ...to100 }
const numbers = Object.keys(drawn).map(Number)

/** The films' titles, in the scenes' order: a hint may not use any of their words */
const TITLES = [
	...['El rey león', 'Titanic', 'En busca del arca perdida', 'Misión: Imposible', 'Ghost', 'E.T., el extraterrestre', 'Tiburón', 'Parque Jurásico', 'El Imperio contraataca', 'Psicosis'],
	...[
		'King Kong',
		'Cantando bajo la lluvia',
		'El mago de Oz',
		'Mary Poppins',
		'Casablanca',
		'Lo que el viento se llevó',
		'La dama y el vagabundo',
		'Blancanieves y los siete enanitos',
		'La Cenicienta',
		'La bella y la bestia',
	],
	...['La sirenita', 'Aladdin', 'Toy Story', 'Buscando a Nemo', 'Up', 'Ratatouille', 'WALL·E', 'Frozen: El reino del hielo', 'Shrek', 'Monstruos, S.A.'],
	...['101 dálmatas', 'Peter Pan', 'El libro de la selva', 'Pinocho', 'Dumbo', 'Matrix', 'Forrest Gump', 'Pulp Fiction', 'El padrino', 'El silencio de los corderos'],
	...[
		'Terminator 2: El juicio final',
		'Alien, el octavo pasajero',
		'Regreso al futuro',
		'Los cazafantasmas',
		'Gremlins',
		'Los Goonies',
		'Karate Kid',
		'Rocky',
		'Dirty Dancing',
		'Fiebre del sábado noche',
	],
	...['Flashdance', 'Pretty Woman', 'Love Actually', 'Solo en casa', 'Eduardo Manostijeras', 'Pesadilla antes de Navidad', 'Crepúsculo', 'El resplandor', 'El exorcista', 'It'],
	...[
		'La máscara',
		'Señora Doubtfire, papá de por vida',
		'Jumanji',
		'Harry Potter y la piedra filosofal',
		'El señor de los anillos: La comunidad del anillo',
		'Gladiator (El gladiador)',
		'300',
		'Piratas del Caribe: La maldición de la Perla Negra',
		'El gran Lebowski',
		'Trainspotting',
	],
	...[
		'Amélie',
		'El laberinto del fauno',
		'Origen',
		'Del revés (Inside Out)',
		'2001: Una odisea del espacio',
		'El planeta de los simios',
		'Encuentros en la tercera fase',
		'Independence Day',
		'Men in Black (Hombres de negro)',
		'El show de Truman',
	],
	...[
		'Atrapado en el tiempo',
		'El sexto sentido',
		'Joker',
		'La La Land (La ciudad de las estrellas)',
		'Spider-Man',
		'Superman',
		'Mad Max: Furia en la carretera',
		'Speed (Máxima potencia)',
		'Thelma & Louise',
		'La tentación vive arriba',
	],
	...[
		'Desayuno con diamantes',
		'Los pájaros',
		'El gran dictador',
		'Náufrago',
		'Coco',
		'Mi vecino Totoro',
		'El club de los poetas muertos',
		'Jungla de cristal',
		'Sonrisas y lágrimas',
		'El doctor Frankenstein',
	],
]
const SMALL_WORDS = ['a', 's', 'el', 'la', 'los', 'las', 'de', 'del', 'en', 'y', 'e', 't', 'lo', 'que', 'se']
const wordsOf = (text: string) =>
	text
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.split(/[^a-z0-9]+/)
		.filter((word) => word && !SMALL_WORDS.includes(word))

describe('the catalog of scenes', () => {
	it('gives every drawn scene a film, each of its own', () => {
		expect(SCENE_CARDS.map((card) => card.scene)).toEqual(numbers)
		expect(SCENES.size).toBe(SCENE_CARDS.length)
		expect(TITLES).toHaveLength(SCENE_CARDS.length)
	})

	it.each(SCENE_CARDS)("scene $scene's hint keeps the title and the year to itself", ({ scene, hint }) => {
		const title = wordsOf(TITLES[scene - 1])
		expect(wordsOf(hint).filter((word) => title.includes(word))).toEqual([])
		expect(hint).not.toMatch(/\d/)
		// More than two lines would cover the scene on the TV
		expect(hint.length).toBeLessThanOrEqual(80)
	})

	it('gives every made-up film of the demo a scene, in order and round again', () => {
		const demo = demoScenes(SCENE_CARDS.length + 1)
		expect(demo.get(1)?.scene).toBe(1)
		expect(demo.get(SCENE_CARDS.length)?.scene).toBe(SCENE_CARDS.length)
		expect(demo.get(SCENE_CARDS.length + 1)?.scene).toBe(1)
	})
})

describe('the drawings', () => {
	const moves = new Set([...readFileSync(new URL('../scenes.css', import.meta.url), 'utf8').matchAll(/\.(scn-\w+)/g)].map(([, name]) => name))

	it.each(numbers)('scene %i draws whole, the same every time, with known animations only', (n) => {
		// The gradients' ids go up with every scene drawn
		const draw = () => drawn[n].draw().replace(/scn\d+/g, 'scn')
		const svg = draw()
		expect(svg).not.toMatch(/undefined|NaN|null/)
		// The same on the TV and on the phones
		expect(draw() === svg).toBe(true)
		expect(svg.match(/<g[ >]/g)?.length ?? 0).toBe(svg.match(/<\/g>/g)?.length ?? 0)
		expect([...svg.matchAll(/class="(scn-\w+)"/g)].map(([, name]) => name).filter((name) => !moves.has(name))).toEqual([])
		// Old TVs draw neither well
		expect(svg).not.toMatch(/<filter|<mask|<foreignObject/)
	})

	it.each(numbers)('scene %i opens from close to whole without leaving the stage', (n) => {
		const shots = [0, 1, 2].map((level) => shotAt(drawn[n], level))
		for (const [x, y, width] of shots) {
			expect(x).toBeGreaterThanOrEqual(0)
			expect(y).toBeGreaterThanOrEqual(0)
			expect(x + width).toBeLessThanOrEqual(1600)
			expect(y + (width * 9) / 16).toBeLessThanOrEqual(900)
		}
		expect(shots[0][2]).toBeLessThan(shots[1][2])
		expect(shots[1][2]).toBeLessThan(shots[2][2])
	})
})

describe('the camera', () => {
	it.each([
		[0, [100, 200, 300]],
		[0.5, [150, 150, 650]],
		[1, [200, 100, 1000]],
		[1.4, [200, 100, 1000]],
	])('at %d of the way it is at %j', (progress, shot) => {
		expect(between([100, 200, 300], [200, 100, 1000], progress)).toEqual(shot)
	})

	it('always looks at 16:9', () => {
		expect(viewBox([10, 20, 320])).toBe('10 20 320 180')
	})
})

describe('the stylesheet on older TV browsers', () => {
	it('uses nothing they drop', () => {
		const css = readFileSync(new URL('../scenes.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
		expect(css).not.toMatch(/aspect-ratio|inset|filter|[^-]gap:|[\d.]cq[wh]/)
	})
})
