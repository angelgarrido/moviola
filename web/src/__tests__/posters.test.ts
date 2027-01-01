import { describe, expect, it } from 'vitest'
import { AVATARS } from '../names'
import { DESIGN_IDS, DESIGNS, firstDesign, nextDesign, nightLine, posterSvg, wrapText } from '../posters'
import type { Card, Heist, Souvenir, Team } from '../types'

const card = (year: number, title = `Película de ${year}`) => ({ id: year, title, year }) as Card
const team = (id: number, score: number, name = `Equipo ${id}`, cards = 3): Team => ({
	id,
	name,
	color: '#f6b93b',
	avatar: AVATARS[id],
	score,
	steals: 0,
	timeline: Array.from({ length: cards }, (_, i) => card(1990 + i)),
	pads: 1,
})
const HEIST: Heist = { thief: 1, from: 0, title: 'El padrino', points: 5 }
const night = (souvenir: Partial<Souvenir> = {}): Souvenir => ({ design: 'robo', date: '1 de enero de 2027', cast: '', ...souvenir })

describe('the designs', () => {
	it.each([
		['one team', [team(0, 9)], undefined],
		['two teams', [team(0, 9), team(1, 12)], HEIST],
		['six teams and a long timeline', [0, 1, 2, 3, 4, 5].map((id) => team(id, id * 3, `Equipo ${id}`, 20)), HEIST],
		['teams with no films and no points', [team(0, 0, 'A', 0), team(1, -3, 'B', 0)], undefined],
	])('every one draws %s, with each team, the date and who played', (_, teams, heist) => {
		for (const design of DESIGN_IDS) {
			const svg = posterSvg({ teams, souvenir: night({ design, heist, cast: 'Ana y Luis' }) })
			expect(svg, design).not.toMatch(/undefined|NaN|Infinity/)
			for (const t of teams) expect(svg, design).toContain(`>${t.name.toUpperCase()}<`)
			expect(svg, design).toContain('1 DE ENERO DE 2027')
			expect(svg, design).toContain('Reparto: Ana y Luis')
			expect(svg, design).toContain(DESIGNS[design].title)
		}
	})

	it('what players write is text, never markup', () => {
		const evil = '<img src=x onerror="alert(1)">'
		for (const design of DESIGN_IDS) {
			const svg = posterSvg({ teams: [team(0, 5, evil), team(1, 2, evil)], souvenir: night({ design, cast: evil, date: evil, heist: { ...HEIST, title: evil } }) })
			expect(svg.toLowerCase(), design).not.toContain('<img')
		}
	})

	it('a line of two rows stays above the strip of films in every one', () => {
		const teams = [team(0, 7, 'Palomiteros Anónimos'), team(1, 7, 'Los Créditos Finales')]
		for (const design of DESIGN_IDS) {
			const art = posterSvg({ teams, souvenir: night({ design }) }).split('<rect x="0" y="1070"')[0] // what comes before the strip
			const rows = [...art.matchAll(/y="([\d.]+)" font-family="'DM Sans'[^>]*>([^<]*)</g)].filter(([, , text]) => text.length > 6)
			expect(rows.length, design).toBe(2)
			for (const [, y] of rows) expect(Number(y), design).toBeLessThanOrEqual(1056)
		}
	})

	it('no cast leaves no empty line, and an unknown design still draws one', () => {
		expect(posterSvg({ teams: [team(0, 5)], souvenir: night({ design: 'de-una-version-nueva' }) })).not.toContain('Reparto')
	})

	it.each([
		['a steal', [1, 2], HEIST, [] as string[]],
		['no steal', [1, 2], undefined, ['robo']],
		['a single team', [1], undefined, ['robo', 'marionetas']],
	])('a game with %s goes round every design that suits it', (_, teams, heist, left) => {
		const suited = DESIGN_IDS.filter((id) => !left.includes(id))
		const seen: string[] = [firstDesign(teams, heist, () => 0)]
		while (seen.length < suited.length) seen.push(nextDesign(seen.at(-1)!, teams, heist))
		expect([...seen].sort()).toEqual([...suited].sort())
		expect(nextDesign(seen.at(-1)!, teams, heist)).toBe(seen[0])
		expect(suited).toContain(firstDesign(teams, heist, () => 0.9999))
	})
})

describe("the night's line", () => {
	it.each([
		['solo', [team(0, 7, 'Ana')], undefined, 'Ana, a solas contra el cine: 7 puntos.'],
		['a tie', [team(0, 7, 'Ana'), team(1, 7, 'Luis')], HEIST, 'Ana y Luis, empatados a 7. Habrá segunda parte.'],
		['a steal', [team(0, 7, 'Ana'), team(1, 9, 'Luis')], HEIST, 'Luis robó «El padrino» a Ana: +5.'],
		['one point', [team(0, 7, 'Ana'), team(1, 8, 'Luis')], undefined, 'Luis gana por un punto. Ana pide la repetición.'],
		['a rout', [team(0, 20, 'Ana'), team(1, 3, 'Luis')], undefined, 'Ana no hizo prisioneros: 17 puntos de ventaja.'],
		['anything else', [team(0, 9, 'Ana'), team(1, 3, 'Luis')], undefined, 'Una noche, 2 equipos y un solo mando. Gana Ana.'],
	])('tells %s', (_, teams, heist, line) => {
		expect(nightLine(teams, { heist })).toBe(line)
	})
})

describe('wrapping text', () => {
	it('breaks between words and ends in «…» when it does not fit', () => {
		expect(wrapText('uno dos tres', 1000, 20, 2)).toEqual(['uno dos tres'])
		expect(wrapText('uno dos tres cuatro', 90, 20, 2)).toEqual(['uno dos', 'tres…'])
		expect(wrapText('supercalifragilístico', 90, 20, 2)).toEqual(['superca…'])
	})
})
