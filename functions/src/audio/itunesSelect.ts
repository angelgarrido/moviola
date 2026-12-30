// Which iTunes search result to play for a film. Pure, so it is tested on recorded results.
import type { SoundtrackFilm, SoundtrackTrack } from './port.js'

/** The fields of an iTunes Search API song (or album) result that the choice needs */
export interface ItunesSong {
	wrapperType?: string
	kind?: string
	trackId?: number
	collectionId?: number
	trackName?: string
	collectionName?: string
	artistName?: string
	previewUrl?: string
	trackViewUrl?: string
	/** The album's cover, 100 px; the same address serves other sizes */
	artworkUrl100?: string
	releaseDate?: string
	/** The track's place on its album: a score usually opens with its main theme */
	trackNumber?: number
	/** Which disc of a multi-disc album the track is on */
	discNumber?: number
}

const ALBUM_WORDS = ['soundtrack', 'motion picture', 'original score', 'banda sonora', 'film score', 'music from the film']
// Only previews from Apple's own host: the screen's CSP allows exactly this one for media
const PREVIEW_HOST = 'https://audio-ssl.itunes.apple.com/'
// Covers only from Apple's image hosts (is1-ssl.mzstatic.com…), the ones the screen's CSP allows for images
const ARTWORK_HOST = /^https:\/\/is\d+-ssl\.mzstatic\.com\//

/** The album's cover at 300 px, big enough for a TV, or nothing when it isn't from Apple's image hosts */
export function artworkOf(song: Pick<ItunesSong, 'artworkUrl100'>): string | undefined {
	const url = song.artworkUrl100
	return url && ARTWORK_HOST.test(url) ? url.replace(/\/100x100bb\./, '/300x300bb.') : undefined
}

const plain = (text: string) =>
	text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()

/** The search terms to try, in order: the original title first, since stores list soundtracks under it */
export function itunesTerms(film: SoundtrackFilm): string[] {
	return itunesAlbumTerms(film).map((title) => `${title} soundtrack`)
}

export function itunesSearchUrl(term: string): string {
	const query = new URLSearchParams({ term, media: 'music', entity: 'song', limit: '25', country: 'ES' })
	return `https://itunes.apple.com/search?${query}`
}

/**
 * The second way in, when the song search finds nothing: the film's albums by its bare titles. A song
 * search can rank songs that share a word with the title above every track of the album (none of The
 * Godfather Part II's in its first 25 results), while an album search lists the album itself.
 */
export function itunesAlbumTerms(film: SoundtrackFilm): string[] {
	const titles = [film.original, film.title].filter((title): title is string => !!title?.trim())
	return [...new Set(titles.map((title) => title.trim()))]
}

export function itunesAlbumSearchUrl(term: string): string {
	const query = new URLSearchParams({ term, media: 'music', entity: 'album', limit: '25', country: 'ES' })
	return `https://itunes.apple.com/search?${query}`
}

/** All the songs of one album */
export function itunesLookupUrl(collectionId: number): string {
	const query = new URLSearchParams({ id: String(collectionId), entity: 'song', country: 'ES' })
	return `https://itunes.apple.com/lookup?${query}`
}

// A version made by someone else, or for singing along: not the film's own music
const NOT_ORIGINAL = ['karaoke', 'tribute', 'cover', 'made famous', 'originally performed', 'in the style of']
// Names that say the track is the film's theme, which most players recognise first
const THEME_WORDS = ['main title', 'main titles', 'main theme', 'theme', 'opening', 'prologue', 'overture', 'tema principal']
// A note saying which film a track comes from, as in 'Time Go Fishing (from "Project Hail Mary")'. It
// names the film, so it is cut from the name before the name is checked or kept.
const FROM_NOTE = /\s*(\(from\s[^)]*\)|\[from\s[^\]]*\]|-\s+from\s.*$)/gi
// A track can drop the title's article: "Shawshank Redemption" still gives "The Shawshank Redemption" away
const ARTICLE = /^(the|a|an|el|la|los|las|il|le|les|der|die|das) /

// A lesser take of a piece, or not a piece at all: what players remember is the plain version
const LESSER_TAKE = ['reprise', 'demo', 'dialogue', 'instrumental', 'interlude', 'live', 'remix', 'commentary', 'acapella', 'a cappella']
const LESSER_PENALTY = 3

/** A track's name without its version: "Out to Sea (2025 Mix)" and "Out To Sea - Remastered" are one piece */
const piece = (name: string) => plain(name.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+-\s+.*$/, ''))

const has = (text: string, words: string[]) => words.some((word) => ` ${plain(text)} `.includes(` ${word} `))

/** Whether a track's name says it is a reprise, demo, dialogue or another lesser take of a piece */
export const isLesserTake = (name: string) => has(name, LESSER_TAKE)

/** Whether a track's name says it is the film's theme, the piece most players recognise first */
export const isThemeName = (name: string) => has(name, THEME_WORDS)

/** The film's titles in plain words. A title in another script (기생충) has none and is left out. */
function plainTitles(film: SoundtrackFilm): string[] {
	return [film.title, film.original]
		.filter((title): title is string => !!title)
		.map(plain)
		.filter((title) => title.length >= 2)
}

/**
 * Whether an album is the film's own music. Its name starts with one of the film's titles and says it
 * is a soundtrack, or it is named exactly after the film and came out with it (Thomas Newman's album is
 * just "The Shawshank Redemption"). When the original title is in another script, the Spanish one need
 * not be the album's ("Parásitos" against "Parasite (Original Soundtrack)"), so a soundtrack album out
 * with the film will do: it was the search for the original title that found it. An album from before
 * the film belongs to another film of that name, and so does one whose name or artist says so
 * (`otherFilmAlbum`: a sequel, another year, a video game).
 */
function isFilmAlbum(name: string, released: number, film: SoundtrackFilm, artist = ''): boolean {
	if (film.year && released && released < film.year - 1) return false
	if (otherFilmAlbum(name, artist, film)) return false
	const titles = plainTitles(film)
	const album = plain(name)
	const withFilm = !film.year || released === film.year || released === film.year + 1
	const soundtrack = ALBUM_WORDS.some((word) => album.includes(word))
	if (soundtrack && titles.some((title) => album.startsWith(title))) return true
	if (withFilm && titles.includes(album)) return true
	const otherScript = !!film.original?.trim() && plain(film.original) === ''
	return otherScript && soundtrack && withFilm
}

// What may follow a film's title in its album's name when the album is another film's. Each rule is
// narrow on purpose: a wrongly dropped album loses a film's music for good, while one let through still
// goes to the model's album check (albumCheck.ts).
const SEQUEL_NUMBER = /^([2-9]|ii|iii|iv|v|vi|vii|viii|ix)$/
const PART_WORDS = ['part', 'pt', 'parte', 'chapter', 'chapitre', 'capitulo', 'episode', 'episodio']
const PART_NUMBER = /^(\d|one|two|three|four|five|six|seven|eight|nine|i|ii|iii|iv|v|vi|vii|viii|ix)$/
// The words that start an album's "(Original Motion Picture Soundtrack)": a "Pt. 2" after them is a disc of the film's own album
const SOUNDTRACK_WORDS = ['original', 'soundtrack', 'score', 'motion', 'music', 'banda', 'ost']
const YEAR = /^(19|20)\d\d$/
// A reissue may name its own year («The Gold Rush (1942 Version)», Chaplin's new score for his 1925 film)
const REISSUE_WORDS = [
	'remaster',
	'remastered',
	'remasterizado',
	'reissue',
	'edition',
	'edicion',
	'anniversary',
	'aniversario',
	'deluxe',
	'expanded',
	'restored',
	'version',
	'rerecording',
	're recording',
]
const GAME_WORDS = ['game', 'video game', 'videogame', 'videojuego', 'gaming']
const GAME_STUDIOS = ['sega', 'nintendo', 'capcom', 'konami', 'square enix', 'bandai namco']

/**
 * Why an album's name or artist says it is another film's or a game's, or null when nothing says so:
 * a sequel's number or part right after the film's title («Rocky II», «The Hunger Games: Mockingjay,
 * Pt. 1»), another year right after it («Scarface (1983 …)»), a longer word that starts with it
 * («Aliens» for «Alien»), or a video game's music. A later reissue of the film's own music is not
 * dropped: a year with a reissue word, or a «Pt. 2» after the soundtrack words, is left alone.
 */
export function otherFilmAlbum(name: string, artist: string, film: SoundtrackFilm): string | null {
	const album = plain(name)
	const titles = plainTitles(film)
	const inTitle = (words: string[]) => titles.some((title) => has(title, words))
	if (!inTitle(GAME_WORDS) && has(album, GAME_WORDS)) return 'a video game’s music'
	if (has(artist, GAME_STUDIOS)) return 'music by a video game studio'
	const own = titles.filter((title) => album === title || album.startsWith(`${title} `)).sort((a, b) => b.length - a.length)[0]
	if (own === undefined) return titles.some((title) => album.startsWith(title)) ? 'a longer word that starts with the title' : null
	const rest = album.slice(own.length).trim().split(' ').filter(Boolean)
	if (rest.length && SEQUEL_NUMBER.test(rest[0])) return `a sequel’s number after the title («${rest[0]}»)`
	const soundtrackAt = rest.findIndex((word) => SOUNDTRACK_WORDS.includes(word))
	const named = soundtrackAt < 0 ? rest : rest.slice(0, soundtrackAt)
	const part = named.findIndex((word, i) => PART_WORDS.includes(word) && PART_NUMBER.test(named[i + 1] ?? ''))
	if (part >= 0) return `another part of the saga («${named.slice(part, part + 2).join(' ')}»)`
	if (rest.length && YEAR.test(rest[0]) && film.year && Math.abs(Number(rest[0]) - film.year) > 1 && !has(album, REISSUE_WORDS)) return `another year after the title («${rest[0]}»)`
	return null
}

// The words of "(Music from the Motion Picture)", "(Banda sonora original de la película)" and the like
const PLAIN_ALBUM_WORDS = ['original', 'motion', 'picture', 'soundtrack', 'score', 'music', 'from', 'the', 'film', 'movie', 'banda', 'sonora', 'de', 'la', 'pelicula', 'ost']

/** Whether an album's name is one of the film's titles and nothing more than soundtrack words: «Titanic (Music from the Motion Picture)» */
export function namedOnlyAfterFilm(name: string, film: SoundtrackFilm): boolean {
	const album = plain(name)
	return plainTitles(film).some((title) => {
		if (album !== title && !album.startsWith(`${title} `)) return false
		return album
			.slice(title.length)
			.split(' ')
			.filter(Boolean)
			.every((word) => PLAIN_ALBUM_WORDS.includes(word))
	})
}

/** Whether a track's name holds the film's title or its album's, even without the article: it would give the answer away */
export function givesTitleAway(name: string, album: string, film: SoundtrackFilm): boolean {
	const giveaways = [...plainTitles(film), piece(album)].filter((title) => title.length >= 2).flatMap((title) => [title, title.replace(ARTICLE, '')])
	return has(name, giveaways)
}

const yearOf = (result: ItunesSong) => Number(result.releaseDate?.slice(0, 4))

/** The ids of the film's own albums in an album search, the one closest to the film's year first */
export function pickSoundtrackAlbums(results: ItunesSong[], film: SoundtrackFilm, max = 2): number[] {
	const albums = results.filter(
		(album) =>
			album.wrapperType === 'collection' &&
			!!album.collectionId &&
			!!album.collectionName &&
			!has(`${album.collectionName} ${album.artistName ?? ''}`, NOT_ORIGINAL) &&
			isFilmAlbum(album.collectionName, yearOf(album), film, album.artistName),
	)
	const distance = (album: ItunesSong) => Math.abs(yearOf(album) - film.year)
	// A stable sort: equally close albums keep iTunes' order
	albums.sort((a, b) => distance(a) - distance(b))
	return albums.slice(0, max).map((album) => album.collectionId!)
}

type Candidate = Required<Pick<ItunesSong, 'trackId' | 'trackName' | 'collectionName' | 'previewUrl'>> & ItunesSong

/**
 * Up to `max` distinct tracks from the film's own soundtrack albums (see `isFilmAlbum`), best first, or
 * none. A track named after the film or its album, even without the article, is left out: its name
 * would give the answer away (the music itself is the clue). So are karaoke, covers and tributes, and a
 * second version of a piece already taken. The score, highest first:
 * - an album released the film's year, or the next, above a later reissue (4);
 * - on a score (one artist plays most of the album, see `scoreAlbums`), a name that says it is the main theme (2);
 * - on a song album (several artists), a piece the results hold in more than one version or album,
 *   which is how a hit shows up (1): «Recuérdame», «Shallow»;
 * - a reprise, demo, dialogue, instrumental, live take or remix goes down (−3).
 * Ties keep iTunes' order, which roughly follows popularity and is the best guide on a score. Neither
 * the repeated-piece bonus nor an opening-track bonus counts on a score: on real answers they put minor
 * cues first («We're In the Club Now» over «Married Life», «Totally Fine» over «Portals»).
 * Each track carries its score, so a re-rank can tell a clear win from a tie (rerank.ts). The game only
 * ever plays the first (bank.ts).
 */
export function pickSoundtrackTracks(results: ItunesSong[], film: SoundtrackFilm, max = 3): SoundtrackTrack[] {
	const kept: { song: Candidate; name: string }[] = []
	for (const song of results) {
		if (song.wrapperType !== 'track' || song.kind !== 'song' || !song.trackId || !song.trackName || !song.collectionName || !song.previewUrl?.startsWith(PREVIEW_HOST)) continue
		if (!isFilmAlbum(song.collectionName, yearOf(song), film, song.artistName)) continue
		const name = song.trackName.replace(FROM_NOTE, '').trim()
		if (!name || givesTitleAway(name, song.collectionName, film)) continue
		if (has(`${song.trackName} ${song.collectionName} ${song.artistName ?? ''}`, NOT_ORIGINAL)) continue
		kept.push({ song: song as Candidate, name })
	}
	const versions = countBy(kept, ({ name }) => piece(name))
	const scores = scoreAlbums(kept.map(({ song }) => song))
	const candidates = kept.map(({ song, name }) => {
		const released = yearOf(song)
		const isScore = scores.has(song.collectionName)
		const original = released === film.year || released === film.year + 1 ? 4 : 0
		const theme = isScore && isThemeName(name) ? 2 : 0
		const known = !isScore && (versions.get(piece(name)) ?? 0) > 1 ? 1 : 0
		const lesser = isLesserTake(name) ? LESSER_PENALTY : 0
		return { song, name, score: original + theme + known - lesser }
	})
	// A stable sort: equal scores keep iTunes' order
	candidates.sort((a, b) => b.score - a.score)
	const taken = new Set<string>()
	const tracks: SoundtrackTrack[] = []
	for (const { song, name, score } of candidates) {
		if (tracks.length >= max) break
		const key = piece(name)
		if (taken.has(key)) continue
		taken.add(key)
		tracks.push({
			provider: 'itunes',
			id: String(song.trackId),
			title: name,
			artist: song.artistName ?? '',
			album: song.collectionName,
			previewUrl: song.previewUrl,
			link: song.trackViewUrl ?? '',
			...(artworkOf(song) ? { artwork: artworkOf(song) } : {}),
			...(song.trackNumber ? { trackNumber: song.trackNumber } : {}),
			score,
		})
	}
	return tracks
}

/**
 * The albums that are a score: one artist plays more than half of their tracks among the results. A
 * composer's album can credit a guest on a track or two (Parasite's «Soju One Glass»), while a song
 * album («Coco», «A Star Is Born») spreads its tracks over several singers.
 */
function scoreAlbums(songs: Candidate[]): Set<string> {
	const scores = new Set<string>()
	for (const [album, tracks] of countBy(songs, (song) => song.collectionName)) {
		const top = Math.max(
			...countBy(
				songs.filter((song) => song.collectionName === album),
				(song) => song.artistName ?? '',
			).values(),
		)
		if (top * 2 > tracks) scores.add(album)
	}
	return scores
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
	const counts = new Map<string, number>()
	for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1)
	return counts
}

/** The single best track (the main theme when there is one), or null */
export function pickSoundtrackTrack(results: ItunesSong[], film: SoundtrackFilm): SoundtrackTrack | null {
	return pickSoundtrackTracks(results, film, 1)[0] ?? null
}

// A note naming the film the song comes from, anywhere in brackets: «My Heart Will Go On (Love Theme
// from "Titanic")», «Gonna Fly Now (Theme From "Rocky")». It would give the film away, so it is cut.
const FILM_NOTE = /\s*(\([^)]*\bfrom\b[^)]*\)|\[[^\]]*\bfrom\b[^\]]*\])/gi

/** Whether two track names are the same piece, whatever version or note each carries */
export const samePiece = (a: string, b: string) => piece(a) === piece(b)

/**
 * The film's own recording of a song the model named, from a song search for it, or null. The same rules
 * as `pickSoundtrackTracks`: on an album of the film, with a preview from Apple's host, its name not
 * giving the title away, not a cover, karaoke or tribute, and not a lesser take (a remix, a live or a
 * dialogue version). Stricter on the album's year: out with the film or the year after, since a sequel's
 * album starts with the same title (Rocky's «Eye of the Tiger» is on Rocky III's and IV's, not Rocky's).
 * Among several, the first in iTunes' order, which roughly follows popularity.
 */
export function pickFamousSong(results: ItunesSong[], film: SoundtrackFilm, song: { title: string }): SoundtrackTrack | null {
	for (const result of results) {
		const released = yearOf(result)
		if (film.year && released !== film.year && released !== film.year + 1) continue
		const track = filmSong(result, film)
		if (track && samePiece(result.trackName as string, song.title)) return track
	}
	return null
}

/**
 * The playable pieces of the film's album, from its lookup, in the album's order: the list the model picks
 * the famous ones from. The same rules as `pickFamousSong`, but not its year: the album was chosen as the
 * film's own (`pickSoundtrackAlbums`), even when only a later reissue is in the store. A second version
 * of a piece is left out.
 */
export function albumTracklist(results: ItunesSong[], film: SoundtrackFilm): SoundtrackTrack[] {
	const tracks: SoundtrackTrack[] = []
	const ordered = results.filter((result) => result.wrapperType === 'track').sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0))
	for (const result of ordered) {
		const track = filmSong(result, film)
		if (track && !tracks.some((other) => samePiece(other.title, track.title))) tracks.push(track)
	}
	return tracks
}

/** One store result as the film's own playable song, or null: see `pickFamousSong` for the rules */
function filmSong(result: ItunesSong, film: SoundtrackFilm): SoundtrackTrack | null {
	if (result.wrapperType !== 'track' || result.kind !== 'song' || !result.trackId || !result.trackName || !result.collectionName || !result.previewUrl?.startsWith(PREVIEW_HOST)) return null
	if (!isFilmAlbum(result.collectionName, yearOf(result), film, result.artistName)) return null
	if (isLesserTake(result.trackName)) return null
	if (has(`${result.trackName} ${result.collectionName} ${result.artistName ?? ''}`, NOT_ORIGINAL)) return null
	const name = result.trackName.replace(FROM_NOTE, '').replace(FILM_NOTE, '').trim()
	if (!name || givesTitleAway(name, result.collectionName, film)) return null
	return {
		provider: 'itunes',
		id: String(result.trackId),
		title: name,
		artist: result.artistName ?? '',
		album: result.collectionName,
		previewUrl: result.previewUrl,
		link: result.trackViewUrl ?? '',
		...(artworkOf(result) ? { artwork: artworkOf(result) } : {}),
	}
}
