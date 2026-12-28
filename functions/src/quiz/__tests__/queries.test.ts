import { describe, expect, it } from 'vitest'
import { EntityKind } from '../model'
import { queriesFor } from '../queries'

describe('search queries, built in code and never by the LLM', () => {
	it('a film gets Spanish and English queries with its title and year', () => {
		const queries = queriesFor({ kind: EntityKind.Film, name: 'Tiburón', originalName: 'Jaws', year: 1975 })
		expect(queries).toContain('"Tiburón" 1975 curiosidades')
		expect(queries).toContain('"Jaws" 1975 behind the scenes trivia')
		expect(queries.every((q) => q.length < 120)).toBe(true)
	})

	it('a person gets gossip and career queries', () => {
		const queries = queriesFor({ kind: EntityKind.Person, name: 'Penélope Cruz' })
		expect(queries).toContain('"Penélope Cruz" anécdotas')
		expect(queries.some((q) => q.includes('entrevista'))).toBe(true)
	})

	it("a person's queries never carry their birth year", () => {
		const queries = queriesFor({ kind: EntityKind.Person, name: 'Penélope Cruz', year: 1974 })
		expect(queries).toContain('"Penélope Cruz" curiosidades')
		expect(queries.some((q) => q.includes('1974'))).toBe(false)
	})

	it('quotes are looked for on their own', () => {
		expect(queriesFor({ kind: EntityKind.Film, name: 'Casablanca', year: 1942 }, 'quotes')).toEqual(['"Casablanca" 1942 frases célebres', '"Casablanca" 1942 quotes'])
	})

	it('a film without an original title or year still gets queries, with no doubled words', () => {
		const queries = queriesFor({ kind: EntityKind.Film, name: 'Mar adentro' })
		expect(queries).toContain('"Mar adentro" curiosidades')
		expect(new Set(queries).size).toBe(queries.length)
	})

	it('an entity kind with no templates gets none', () => {
		expect(queriesFor({ kind: EntityKind.Song, name: 'x' })).toEqual([])
	})
})
