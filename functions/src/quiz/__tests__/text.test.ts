import { describe, expect, it } from 'vitest'
import { aliasKey, cleanUrl, sameText, siteOf, sourceKey } from '../text'

describe('cleaning a URL so the same page is recorded once', () => {
	it.each([
		['lowercases the host and drops the fragment', 'https://WWW.Hola.com/cine/x#comentarios', 'https://www.hola.com/cine/x'],
		['drops tracking parameters and keeps the rest', 'https://www.hola.com/a?utm_source=x&id=7&fbclid=y&gclid=z', 'https://www.hola.com/a?id=7'],
		['keeps http as it is', 'http://example.org/a', 'http://example.org/a'],
	])('%s', (_, url, clean) => {
		expect(cleanUrl(url)).toBe(clean)
	})

	it.each([
		['not a URL', 'hola'],
		['another scheme', 'ftp://example.org/a'],
		['javascript', 'javascript:alert(1)'],
	])('refuses %s', (_, url) => {
		expect(cleanUrl(url)).toBeNull()
	})

	it('names the site without www', () => {
		expect(siteOf('https://www.hola.com/cine/x')).toBe('hola.com')
		expect(siteOf('https://es.wikipedia.org/wiki/X')).toBe('es.wikipedia.org')
	})

	it('keys a source by the hash of its clean URL, so tracking parameters make no new source', () => {
		expect(sourceKey('https://www.hola.com/a?utm_source=x')).toBe(sourceKey('https://WWW.hola.com/a#top'))
		expect(sourceKey('https://www.hola.com/a')).toMatch(/^[0-9a-f]{64}$/)
		expect(sourceKey('https://www.hola.com/b')).not.toBe(sourceKey('https://www.hola.com/a'))
	})
})

describe('comparing names and titles', () => {
	it('an alias ignores case, accents, punctuation and extra spaces', () => {
		expect(aliasKey('El laberinto del fauno', '2006')).toBe(aliasKey('  EL LABERINTO DEL FAUNO! ', '2006'))
		expect(aliasKey('Ágora')).toBe('agora')
		expect(aliasKey('Ocho apellidos vascos', '2014')).toBe('ocho apellidos vascos|2014')
	})

	it('two texts are the same when only case, accents or spaces differ', () => {
		expect(sameText('Steven  Spielberg', 'steven spielberg')).toBe(true)
		expect(sameText('Pedro Almodóvar', 'pedro almodovar')).toBe(true)
		expect(sameText('Alien', 'Aliens')).toBe(false)
	})
})
