import { describe, expect, it } from 'vitest'
import { htmlToText } from '../html'

describe('the text of a page, for the model to read', () => {
	it('keeps the words, drops tags, scripts, styles and navigation, and decodes entities', () => {
		const html = `<html><head><title>X</title><style>p{color:red}</style><script>alert("hola")</script></head>
			<body><nav><a href="/">Inicio</a></nav><h1>Tiburón</h1><p>Se rodó en Martha&#8217;s Vineyard &amp; costó <b>7&nbsp;millones</b>.</p>
			<footer>© 2026</footer><!-- comentario --></body></html>`
		expect(htmlToText(html)).toBe('Tiburón\nSe rodó en Martha’s Vineyard & costó 7 millones.')
	})

	it('cuts a long page at the limit', () => {
		expect(htmlToText(`<p>${'a'.repeat(100)}</p>`, 10)).toBe('a'.repeat(10))
	})
})

describe('entities', () => {
	it.each([
		['a hexadecimal one', 'Pel&#xED;cula', 'Película'],
		['a named one in capitals', 'A&AMP;B', 'A&B'],
		['an unknown name, kept as it is', 'a &foo; b', 'a &foo; b'],
		['a code out of range, dropped', 'x&#1114112;y', 'xy'],
	])('decodes %s', (_, html, text) => {
		expect(htmlToText(html)).toBe(text)
	})
})
