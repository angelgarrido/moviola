// Small text helpers: URLs recorded once, names compared without case or accents.

import { createHash } from 'node:crypto'

const TRACKING = /^(utm_.*|fbclid|gclid|dclid|mc_cid|mc_eid|igshid|_ga|ref_src|ocid)$/i

/** The URL as it is recorded: lowercase host, no fragment, no tracking parameters; null if it isn't http(s) */
export function cleanUrl(raw: string): string | null {
	let url: URL
	try {
		url = new URL(raw)
	} catch {
		return null
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
	url.hash = ''
	for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key)
	return url.toString()
}

/** The site a page belongs to, as shown on screen («hola.com») */
export function siteOf(raw: string): string {
	return new URL(raw).hostname.toLowerCase().replace(/^www\./, '')
}

/** A page's key in the inventory of sources: the hash of its clean URL */
export function sourceKey(raw: string): string {
	return createHash('sha256')
		.update(cleanUrl(raw) ?? raw)
		.digest('hex')
}

/** Lowercase, no accents, no punctuation, single spaces */
export function normalise(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
}

/** The key that finds an entity again by its name (and, for a film, its year) */
export function aliasKey(...parts: string[]): string {
	return parts.map(normalise).join('|')
}

export function sameText(a: string, b: string): boolean {
	return normalise(a) === normalise(b)
}
