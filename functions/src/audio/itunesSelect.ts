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

// A version made by someone else, or for singing along: not the film's own music
const NOT_ORIGINAL = ['karaoke', 'tribute', 'cover', 'made famous', 'originally performed', 'in the style of']
// Names that say the track is the film's theme, which most players recognise first
const THEME_WORDS = ['main title', 'main theme', 'theme', 'opening', 'prologue', 'tema principal']

/** A track's name without its version: "Out to Sea (2025 Mix)" and "Out To Sea - Remastered" are one piece */
const piece = (name: string) => plain(name.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+-\s+.*$/, ''))

type Candidate = Required<Pick<ItunesSong, 'trackId' | 'trackName' | 'collectionName' | 'previewUrl'>> & ItunesSong

/**
 * Up to `max` distinct tracks from the film's own soundtrack albums, best first, or none. The album must
 * be named after the film and look like a soundtrack. A track named after the film is left out: its name
 * would give the answer away (the music itself is the clue). So are karaoke, covers and tributes, and a
 * second version of a piece already taken. A track from an album released the film's year, or the next,
 * ranks above a later reissue, and then the main theme above the other pieces; otherwise iTunes' order,
 * which roughly follows popularity.
 */
export function pickSoundtrackTracks(results: ItunesSong[], film: SoundtrackFilm, max = 3): SoundtrackTrack[] {
	const titles = [film.title, film.original]
		.filter((title): title is string => !!title)
		.map(plain)
		.filter((title) => title.length >= 2)
	const has = (text: string, words: string[]) => words.some((word) => ` ${plain(text)} `.includes(` ${word} `))
	const candidates: { song: Candidate; score: number }[] = []
	for (const song of results) {
		if (song.wrapperType !== 'track' || song.kind !== 'song' || !song.trackId || !song.trackName || !song.collectionName || !song.previewUrl?.startsWith(PREVIEW_HOST)) continue
		const album = plain(song.collectionName)
		if (!titles.some((title) => album.startsWith(title))) continue
		if (!ALBUM_WORDS.some((word) => album.includes(word))) continue
		if (has(song.trackName, titles)) continue
		if (has(`${song.trackName} ${song.collectionName} ${song.artistName ?? ''}`, NOT_ORIGINAL)) continue
		const released = Number(song.releaseDate?.slice(0, 4))
		const original = released === film.year || released === film.year + 1 ? 2 : 0
		const theme = has(song.trackName, THEME_WORDS) ? 1 : 0
		candidates.push({ song: song as Candidate, score: original + theme })
	}
	// A stable sort: equal scores keep iTunes' order
	candidates.sort((a, b) => b.score - a.score)
	const taken = new Set<string>()
	const tracks: SoundtrackTrack[] = []
	for (const { song } of candidates) {
		if (tracks.length >= max) break
		const name = piece(song.trackName)
		if (taken.has(name)) continue
		taken.add(name)
		tracks.push({
			provider: 'itunes',
			id: String(song.trackId),
			title: song.trackName,
			artist: song.artistName ?? '',
			album: song.collectionName,
			previewUrl: song.previewUrl,
			link: song.trackViewUrl ?? '',
		})
	}
	return tracks
}

/** The single best track (the main theme when there is one), or null */
export function pickSoundtrackTrack(results: ItunesSong[], film: SoundtrackFilm): SoundtrackTrack | null {
	return pickSoundtrackTracks(results, film, 1)[0] ?? null
}
