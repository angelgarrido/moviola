import { describe, expect, it } from 'vitest'
import { type ItunesSong, itunesSearchUrl, itunesTerms, pickSoundtrackTrack } from '../itunesSelect'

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
	it("takes a track from the film's own soundtrack album, from the year it came out, never one named after the film", () => {
		expect(pickSoundtrackTrack(JAWS, jaws)).toEqual({
			provider: 'itunes',
			id: '5',
			title: 'Out to Sea',
			artist: 'John Williams',
			album: "Jaws (The Collector's Edition Soundtrack)",
			previewUrl: preview(5),
			link: 'https://music.apple.com/es/album/x/1?i=5&uo=4',
		})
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
