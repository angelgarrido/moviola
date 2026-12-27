// Which iTunes search result to play for a film. Pure, so it is tested on recorded results.
import type { SoundtrackFilm, SoundtrackTrack } from './port.js'

/** The fields of an iTunes Search API song result that the choice needs */
export interface ItunesSong {
	wrapperType?: string
	kind?: string
	trackId?: number
	trackName?: string
	collectionName?: string
	artistName?: string
	previewUrl?: string
	trackViewUrl?: string
	releaseDate?: string
}

const ALBUM_WORDS = ['soundtrack', 'motion picture', 'original score', 'banda sonora', 'film score', 'music from the film']
// Only previews from Apple's own host: the screen's CSP allows exactly this one for media
const PREVIEW_HOST = 'https://audio-ssl.itunes.apple.com/'

const plain = (text: string) =>
	text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()

/** The search terms to try, in order: the original title first, since stores list soundtracks under it */
export function itunesTerms(film: SoundtrackFilm): string[] {
	const titles = [film.original, film.title].filter((title): title is string => !!title?.trim())
	return [...new Set(titles.map((title) => title.trim()))].map((title) => `${title} soundtrack`)
}

export function itunesSearchUrl(term: string): string {
	const query = new URLSearchParams({ term, media: 'music', entity: 'song', limit: '25', country: 'ES' })
	return `https://itunes.apple.com/search?${query}`
}

/**
 * The best track from the film's own soundtrack album, or null. The album must be named after the film
 * and look like a soundtrack. A track named after the film is left out: its name would give the answer
 * away (the music itself is the clue). An album released the film's year, or the next, wins over a
 * later reissue; otherwise the first match in iTunes' order.
 */
export function pickSoundtrackTrack(results: ItunesSong[], film: SoundtrackFilm): SoundtrackTrack | null {
	const titles = [film.title, film.original]
		.filter((title): title is string => !!title)
		.map(plain)
		.filter((title) => title.length >= 2)
	const namedAfter = (text: string) => titles.some((title) => ` ${plain(text)} `.includes(` ${title} `))
	let best: { track: SoundtrackTrack; score: number } | null = null
	for (const song of results) {
		if (song.wrapperType !== 'track' || song.kind !== 'song' || !song.trackId || !song.trackName || !song.collectionName || !song.previewUrl?.startsWith(PREVIEW_HOST)) continue
		const album = plain(song.collectionName)
		if (!titles.some((title) => album.startsWith(title))) continue
		if (!ALBUM_WORDS.some((word) => album.includes(word))) continue
		if (namedAfter(song.trackName)) continue
		const released = Number(song.releaseDate?.slice(0, 4))
		const score = released === film.year || released === film.year + 1 ? 1 : 0
		if (best && best.score >= score) continue
		best = {
			score,
			track: {
				provider: 'itunes',
				id: String(song.trackId),
				title: song.trackName,
				artist: song.artistName ?? '',
				album: song.collectionName,
				previewUrl: song.previewUrl,
				link: song.trackViewUrl ?? '',
			},
		}
	}
	return best?.track ?? null
}
