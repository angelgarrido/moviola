// The sites the question bank may search and read. A site is here only if its robots.txt lets the AI
// agents in (robots.ts), since its text goes to Claude; the worker checks robots.txt again before
// every page, because a site can close a section or change its mind. Checked 2026-12-27, root path.
// To move to the settings item when the admin screen can edit it.

export const FILM_SITES: readonly string[] = [
	// Reference and quotes
	'es.wikipedia.org',
	'en.wikipedia.org',
	'es.wikiquote.org',
	'en.wikiquote.org',
	// Film press and databases
	'sensacine.com',
	'sensacine.com.mx',
	'espinof.com',
	'ecartelera.com',
	'cinemascomics.com',
	'mubi.com',
	'rottentomatoes.com',
	'slashfilm.com',
	'mentalfloss.com',
	'the-numbers.com',
	// Gossip and TV
	'hola.com',
	'bekia.es',
	'telecinco.es',
	// News
	'eldiario.es',
	'infobae.com',
]

/**
 * Their robots.txt lets the AI agents in, but Anthropic's web search refuses them («not accessible to our
 * user agent», first run on dev, 2026-12-27), and one refused site fails the whole search.
 */
export const REFUSED_BY_SEARCH: readonly string[] = ['antena3.com', 'clarin.com', 'europapress.es', 'lasexta.com', 'lavozdegalicia.es', 'ondacero.es', 'rtve.es']

/** The domains named in a web search's «not accessible to our user agent» error; none for any other error */
export function refusedDomains(message: string): string[] {
	const list = /not accessible to our user agent:\s*\[([^\]]*)\]/.exec(message)?.[1] ?? ''
	return [...list.matchAll(/'([^']+)'/g)].map((match) => match[1])
}

/** Checked the same day and left out: their robots.txt shuts out one or more AI agents */
export const BLOCKED_FILM_SITES: readonly string[] = [
	'imdb.com',
	'letterboxd.com',
	'fotogramas.es',
	'screenrant.com',
	'cbr.com',
	'boxofficemojo.com',
	'collider.com',
	'empireonline.com',
	'vanityfair.com',
	'hollywoodreporter.com',
	'variety.com',
	'deadline.com',
	'indiewire.com',
	'lavanguardia.com',
	'elmundo.es',
	'abc.es',
	'20minutos.es',
	'elconfidencial.com',
	'cope.es',
]

/** Whether a page's site is on the list (subdomains of a listed site count) */
export function isAllowedSite(site: string, allowed: readonly string[] = FILM_SITES): boolean {
	return allowed.some((entry) => site === entry || site.endsWith(`.${entry}`))
}
