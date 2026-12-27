// The readable text of a web page, for the model: no markup, scripts, styles or navigation.

const DROP = /<(head|script|style|noscript|svg|nav|footer|header|form|iframe|template)\b[\s\S]*?<\/\1\s*>/gi
const BLOCK = /<\/?(p|div|h[1-6]|li|ul|ol|br|tr|td|th|table|section|article|blockquote|dd|dt|dl|figcaption|main|aside)\b[^>]*>/gi
const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	laquo: '«',
	raquo: '»',
	hellip: '…',
	mdash: '—',
	ndash: '–',
	rsquo: '’',
	lsquo: '‘',
	ldquo: '“',
	rdquo: '”',
}

function decode(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
		if (code[0] === '#') {
			const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
			return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
		}
		return NAMED[code.toLowerCase()] ?? entity
	})
}

export function htmlToText(html: string, maxChars = 60_000): string {
	const text = decode(
		html
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(DROP, ' ')
			.replace(BLOCK, '\n')
			.replace(/<[^>]+>/g, ''),
	)
	const lines = text
		.split('\n')
		.map((line) => line.replace(/[ \t ]+/g, ' ').trim())
		.filter(Boolean)
	return lines.join('\n').slice(0, maxChars)
}
