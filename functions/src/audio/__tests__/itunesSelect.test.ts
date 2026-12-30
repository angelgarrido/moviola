import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type ItunesSong, isThemeName, itunesSearchUrl, itunesTerms, otherFilmAlbum, pickSoundtrackAlbums, pickSoundtrackTrack, pickSoundtrackTracks } from '../itunesSelect'

const preview = (n: number) => `https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview112/v4/8a/mzaf_${n}.plus.aac.p.m4a`
const song = (trackId: number, trackName: string, collectionName: string, releaseDate: string, extra: Partial<ItunesSong> = {}): ItunesSong => ({
	wrapperType: 'track',
	kind: 'song',
	trackId,
	trackName,
	collectionName,
	artistName: 'John Williams',
	previewUrl: preview(trackId),
	trackViewUrl: `https://music.apple.com/es/album/x/1?i=${trackId}&uo=4`,
	releaseDate,
	...extra,
})

// The shape and order of a real answer to `term=jaws soundtrack&entity=song&country=ES` (2026-12-27), trimmed
const JAWS: ItunesSong[] = [
	song(1, 'Jaws - Main Title (2025 Mix)', 'Jaws (Original Motion Picture Score - Remastered)', '2025-06-20T12:00:00Z'),
	song(2, 'Jaws (From "Jaws")', 'Hollywood Directors - Steven Spielberg', '1997-01-01T12:00:00Z', { artistName: 'The City of Prague Philharmonic Orchestra' }),
	song(3, 'Jaws', 'Distance Between Dreams (Original Motion Picture Soundtrack)', '2016-12-02T12:00:00Z', { artistName: 'Junkie XL' }),
	song(4, 'Love Me Like You Do', 'Fifty Shades of Grey (Original Motion Picture Soundtrack)', '2015-01-07T12:00:00Z', { artistName: 'Ellie Goulding' }),
	song(5, 'Out to Sea', "Jaws (The Collector's Edition Soundtrack)", '1975-06-20T07:00:00Z'),
	song(6, 'Main Title and First Victim', "Jaws (The Collector's Edition Soundtrack)", '1975-06-20T07:00:00Z'),
	song(7, 'Jaws (Main Theme)', 'Jaws (Main Theme) - Single', '2012-10-03T12:00:00Z', { artistName: 'M.S. Art' }),
]
const jaws = { title: 'Tiburón', original: 'Jaws', year: 1975 }

describe('choosing an iTunes soundtrack track', () => {
	it("takes the main theme from the film's own soundtrack album, from the year it came out, never one named after the film", () => {
		expect(pickSoundtrackTrack(JAWS, jaws)).toEqual({
			provider: 'itunes',
			id: '6',
			title: 'Main Title and First Victim',
			artist: 'John Williams',
			album: "Jaws (The Collector's Edition Soundtrack)",
			previewUrl: preview(6),
			link: 'https://music.apple.com/es/album/x/1?i=6&uo=4',
			score: 6,
		})
	})

	it.each([
		[
			"takes the album cover from Apple's image host, at 300 px",
			'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/ab/cover.jpg/100x100bb.jpg',
			'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/ab/cover.jpg/300x300bb.jpg',
		],
		['leaves out a cover from any other host', 'https://example.com/cover/100x100bb.jpg', undefined],
		['leaves out a cover over plain http', 'http://is1-ssl.mzstatic.com/image/cover/100x100bb.jpg', undefined],
	])('%s', (_, artworkUrl100, artwork) => {
		const songs = JAWS.map((s) => ({ ...s, artworkUrl100 }))
		expect(pickSoundtrackTrack(songs, jaws)?.artwork).toBe(artwork)
	})

	it("falls back to a later soundtrack album when there is none from the film's year", () => {
		const later = [song(8, 'Out to Sea (2025 Mix)', 'Jaws (Original Motion Picture Score - Remastered)', '2025-06-20T12:00:00Z'), ...JAWS.filter((s) => s.trackId! < 5)]
		expect(pickSoundtrackTrack(later, jaws)?.id).toBe('8')
	})

	it.each([
		['a track named after the film', song(9, 'Jaws Theme', 'Jaws (Soundtrack)', '1975-01-01')],
		['an album not named after the film', song(9, 'Shark', 'Best of John Williams (Soundtrack)', '1975-01-01')],
		['an album that is not a soundtrack', song(9, 'Shark', 'Jaws (Main Theme) - Single', '1975-01-01')],
		['a preview from another host', song(9, 'Shark', 'Jaws (Soundtrack)', '1975-01-01', { previewUrl: 'https://example.com/a.m4a' })],
		['no preview', song(9, 'Shark', 'Jaws (Soundtrack)', '1975-01-01', { previewUrl: undefined })],
		['an album, not a song', song(9, 'Shark', 'Jaws (Soundtrack)', '1975-01-01', { wrapperType: 'collection' })],
		['an album from years before the film, so another film of that name', song(9, 'Shark', 'Jaws (Soundtrack)', '1960-01-01')],
		['an album named only after the film, released years later', song(9, 'Shark', 'Jaws', '2010-01-01')],
	])('finds nothing when the only result is %s', (_, result) => {
		expect(pickSoundtrackTrack([result], jaws)).toBeNull()
	})

	it('matches the Spanish title too, ignoring accents and case', () => {
		const found = pickSoundtrackTrack([song(10, 'La persecución', 'TIBURON (Banda Sonora Original)', '1975-01-01')], { title: 'Tiburón', year: 1975 })
		expect(found?.id).toBe('10')
	})

	it('searches the original title first, then the Spanish one, for its soundtrack', () => {
		expect(itunesTerms(jaws)).toEqual(['Jaws soundtrack', 'Tiburón soundtrack'])
		expect(itunesTerms({ title: 'Alien', original: 'Alien', year: 1979 })).toEqual(['Alien soundtrack'])
		const url = new URL(itunesSearchUrl('Jaws soundtrack'))
		expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search')
		expect(Object.fromEntries(url.searchParams)).toEqual({ term: 'Jaws soundtrack', media: 'music', entity: 'song', limit: '25', country: 'ES' })
	})
})

describe('choosing several tracks of a film', () => {
	const album = "Jaws (The Collector's Edition Soundtrack)"
	it('puts the main theme first, then other pieces of the album, in iTunes order', () => {
		const results = [...JAWS, song(11, 'The Shark Cage Fugue', album, '1975-06-20T07:00:00Z'), song(12, 'Main Title (Theme From Jaws)', album, '1975-06-20T07:00:00Z')]
		// 12 is named after the film ("Theme From Jaws"): left out, so the theme is "Main Title and First Victim"
		expect(pickSoundtrackTracks(results, jaws).map((track) => track.id)).toEqual(['6', '5', '11'])
	})

	// On real scores the opening track is often a minor cue («Totally Fine», «Never an Absolution»)
	it("keeps iTunes' order on a score when no name says it is the theme, whatever the track number", () => {
		const results = [song(13, 'The Shark Cage Fugue', album, '1975-06-20', { trackNumber: 7 }), song(14, 'Ballet', album, '1975-06-20', { trackNumber: 1 })]
		expect(pickSoundtrackTracks(results, jaws).map((track) => track.id)).toEqual(['13', '14'])
	})

	it('still puts a named theme above an opening track, and the film-year album above both', () => {
		const results = [
			song(15, 'Shark Attack', 'Jaws (Original Motion Picture Score - Remastered)', '2025-06-20', { trackNumber: 1 }),
			song(16, 'Ballet', album, '1975-06-20', { trackNumber: 1 }),
			song(17, 'Main Theme', album, '1975-06-20', { trackNumber: 9 }),
		]
		expect(pickSoundtrackTracks(results, jaws).map((track) => track.id)).toEqual(['17', '16', '15'])
	})

	it.each(['Main Title', 'Main Titles', 'Theme of Mitsuha', 'Opening', 'Prologue', 'Tema principal', 'Overture'])('takes «%s» for a theme', (name) => {
		expect(isThemeName(name)).toBe(true)
	})

	it.each(['End Title', 'End Credits', 'Out to Sea'])('does not take «%s» for a theme', (name) => {
		expect(isThemeName(name)).toBe(false)
	})

	it('keeps at most the number asked for, three by default', () => {
		const many = [1, 2, 3, 4, 5].map((n) => song(20 + n, `Piece ${'abcde'[n - 1]}`, album, '1975-01-01'))
		expect(pickSoundtrackTracks(many, jaws)).toHaveLength(3)
		expect(pickSoundtrackTracks(many, jaws, 2).map((track) => track.id)).toEqual(['21', '22'])
	})

	it('keeps one version of a piece: the original over a later remix or remaster', () => {
		const results = [
			song(30, 'Out to Sea (2025 Mix)', 'Jaws (Original Motion Picture Score - Remastered)', '2025-06-20'),
			song(31, 'Out to Sea', album, '1975-06-20'),
			song(32, 'Out To Sea - Remastered', album, '1975-06-20'),
			song(33, 'Out to Sea (Alternate Version)', album, '1975-06-20'),
		]
		expect(pickSoundtrackTracks(results, jaws).map((track) => track.id)).toEqual(['31'])
	})

	// The real answer to `term=A Star Is Born soundtrack&entity=song&country=ES` (2026-12-28). The bank kept
	// «Black Eyes» first: it is track 2, and the opening-track bonus meant for scores outranked «Shallow»
	it('takes the best-known song of a song album, not its second track', () => {
		const results = JSON.parse(readFileSync(new URL('./fixtures/itunes/star.json', import.meta.url), 'utf8')).results as ItunesSong[]
		const star = { title: 'Ha nacido una estrella', original: 'A Star Is Born', year: 2018 }
		expect(pickSoundtrackTracks(results, star).map((track) => track.title)).toEqual(['Shallow', 'Always Remember Us This Way', "I'll Never Love Again (Film Version)"])
	})

	it('gives no bonus to the opening track of a song album', () => {
		const songs = 'Grease (Original Motion Picture Soundtrack)'
		const grease = { title: 'Grease', year: 1978 }
		const results = [
			song(50, 'Summer Nights', songs, '1978-01-01', { trackNumber: 5, artistName: 'John Travolta' }),
			song(51, 'Sandy', songs, '1978-01-01', { trackNumber: 2, artistName: 'Olivia Newton-John' }),
		]
		expect(pickSoundtrackTracks(results, grease).map((track) => track.id)).toEqual(['50', '51'])
	})

	it.each(['Out to Sea (Reprise)', 'Out to Sea (Demo)', 'Out to Sea (Dialogue)', 'Out to Sea (Instrumental)', 'Out to Sea - Live', 'Out to Sea (Remix)', 'Interlude'])(
		'puts «%s» below a plain piece',
		(name) => {
			const album = "Jaws (The Collector's Edition Soundtrack)"
			const results = [song(60, name, album, '1975-06-20', { trackNumber: 1 }), song(61, 'Shark Cage', album, '1975-06-20', { trackNumber: 8 })]
			expect(pickSoundtrackTracks(results, jaws).map((track) => track.id)).toEqual(['61', '60'])
		},
	)

	describe('a piece found in several versions or albums', () => {
		const grease = { title: 'Grease', year: 1978 }
		const songs = (artists: string[]) => [
			song(70, 'Sandy', 'Grease (Original Soundtrack)', '1978-01-01', { artistName: artists[0] }),
			song(71, 'Summer Nights', 'Grease (Original Soundtrack)', '1978-01-01', { artistName: artists[1] }),
			song(72, 'Summer Nights', 'Grease (Deluxe Soundtrack)', '1978-01-01', { artistName: artists[1] }),
		]

		it('ranks above one found once on a song album, as the better-known song', () => {
			expect(pickSoundtrackTracks(songs(['John Travolta', 'Olivia Newton-John']), grease).map((track) => track.id)).toEqual(['71', '70'])
		})

		it("gets no bonus on a score, where it is often a minor cue: iTunes' order stays", () => {
			expect(pickSoundtrackTracks(songs(['John Williams', 'John Williams']), grease).map((track) => track.id)).toEqual(['70', '71'])
		})
	})

	it.each([
		['a karaoke version', song(40, 'Out to Sea (Karaoke Version)', 'Jaws (Soundtrack)', '1975-01-01')],
		['a cover in the name', song(40, 'Out to Sea (Cover)', 'Jaws (Soundtrack)', '1975-01-01')],
		['a tribute album', song(40, 'Out to Sea', 'Jaws (Soundtrack Tribute)', '1975-01-01')],
		['a karaoke artist', song(40, 'Out to Sea', 'Jaws (Soundtrack)', '1975-01-01', { artistName: 'Karaoke Hits Band' })],
		['a track "made famous by" someone', song(40, 'Out to Sea (Made Famous by John Williams)', 'Jaws (Soundtrack)', '1975-01-01')],
	])('leaves out %s', (_, result) => {
		expect(pickSoundtrackTracks([result], jaws)).toEqual([])
	})
})

describe("an album whose name says it is another film's", () => {
	const film = (title: string, year: number, original = title) => ({ title, original, year })
	const hunger = film('Los juegos del hambre', 2012, 'The Hunger Games')
	const scarface = film('Scarface, el terror del hampa', 1932, 'Scarface')
	const sonic = film('Sonic. La película', 2020, 'Sonic the Hedgehog')

	it.each([
		['a sequel number right after the title', 'Rocky II (Original Motion Picture Score)', 'Bill Conti', film('Rocky', 1976)],
		['a sequel number in digits', 'Toy Story 2 (Original Soundtrack)', 'Randy Newman', film('Toy Story', 1995)],
		['a part of a saga before its soundtrack words', 'The Hunger Games: Mockingjay, Pt. 1 (Original Motion Picture Soundtrack)', 'Various Artists', hunger],
		['a chapter of a saga', 'It Chapter Two (Original Motion Picture Soundtrack)', 'Benjamin Wallfisch', film('It', 2017)],
		['another year right after the title', 'Scarface (1983 Original Motion Picture Soundtrack)', 'Giorgio Moroder', scarface],
		['another year in brackets after the title', 'Blackmail (1973) [Original Motion Picture Soundtrack]', 'Kalyanji-Anandji', film('La muchacha de Londres', 1929, 'Blackmail')],
		['a later film named with its year', 'Blade Runner 2049 (Original Motion Picture Soundtrack)', 'Hans Zimmer', film('Blade Runner', 1982)],
		['a longer word that starts with the title', 'Aliens (Original Motion Picture Soundtrack)', 'James Horner', film('Alien, el octavo pasajero', 1979, 'Alien')],
		['a video game', 'Sonic the Hedgehog (Original Video Game Soundtrack)', 'Various Artists', sonic],
		['a game soundtrack', 'Sonic the Hedgehog 3 & Knuckles (Original Game Soundtrack)', 'Various Artists', sonic],
		["a game studio's music", 'Sonic the Hedgehog (Original Soundtrack)', 'SEGA SOUND TEAM', sonic],
	])('takes %s for another film: «%s» by %s', (_, name, artist, which) => {
		expect(otherFilmAlbum(name, artist, which)).toEqual(expect.any(String))
	})

	it.each([
		["the film's own album", 'Rocky (Original Motion Picture Score)', 'Bill Conti', film('Rocky', 1976)],
		['a film whose title has the number', 'Rocky II (Original Motion Picture Score)', 'Bill Conti', film('Rocky II', 1979)],
		['a remaster years later', 'Modern Times (Original Motion Picture Soundtrack) [Remastered 2003]', 'Charlie Chaplin', film('Tiempos modernos', 1936, 'Modern Times')],
		["the composer's own later version, named with its year", 'The Gold Rush (1942 Version)', 'Charlie Chaplin', film('La quimera del oro', 1925, 'The Gold Rush')],
		["the film's year in the name", 'City Lights (1931)', 'Charlie Chaplin', film('Luces de la ciudad', 1931, 'City Lights')],
		['a title that starts with a year', '2001: A Space Odyssey (Original Motion Picture Soundtrack)', 'Various Artists', film('2001: Una odisea del espacio', 1968, '2001: A Space Odyssey')],
		['a part of a score album, after its soundtrack words', 'Interstellar (Original Motion Picture Soundtrack) [Pt. 2]', 'Hans Zimmer', film('Interstellar', 2014)],
		["a saga's songs album for its first film", 'The Hunger Games: Songs from District 12 and Beyond', 'Various Artists', hunger],
		['a film about a game', 'The Game (Original Motion Picture Soundtrack)', 'Howard Shore', film('The Game', 1997)],
		['the plural of a word in the title', 'The Hunger Games (Original Score)', 'James Newton Howard', hunger],
		['an album with a subtitle (left for the model to judge)', 'Black Panther: Wakanda Forever - Music From and Inspired By', 'Various Artists', film('Black Panther', 2018)],
	])('keeps %s: «%s» by %s', (_, name, artist, which) => {
		expect(otherFilmAlbum(name, artist, which)).toBeNull()
	})

	it("leaves another film's album out of the film's album search", () => {
		const album = (collectionId: number, collectionName: string, releaseDate: string): ItunesSong => ({
			wrapperType: 'collection',
			collectionId,
			collectionName,
			artistName: 'Bill Conti',
			releaseDate,
		})
		const results = [album(1, 'Rocky II (Original Motion Picture Score)', '1979-06-15'), album(2, 'Rocky (Original Motion Picture Score)', '1976-11-21')]
		expect(pickSoundtrackAlbums(results, { title: 'Rocky', year: 1976 }, 2)).toEqual([2])
	})
})
