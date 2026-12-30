// The iTunes implementation of the audio port. The Search API needs no key; Apple asks for about 20
// calls a minute at most, and a game asks once or twice per lightning round. The prefetch script asks
// for many films in a row, so it builds its provider on a paced `get` (pace.ts).
import { albumTracklist, type ItunesSong, itunesAlbumSearchUrl, itunesAlbumTerms, itunesLookupUrl, itunesSearchUrl, itunesTerms, pickSoundtrackAlbums, pickSoundtrackTracks } from './itunesSelect.js'
import type { AudioProvider, SoundtrackFilm, SoundtrackTrack } from './port.js'

export type Get = (url: string) => Promise<Response>

/** The results of one iTunes request; an answer that is not OK is an error */
export async function itunesResults(get: Get, url: string): Promise<ItunesSong[]> {
	const response = await get(url)
	if (!response.ok) throw new Error(`iTunes answered ${response.status}`)
	const data = (await response.json()) as { results?: unknown }
	return Array.isArray(data.results) ? (data.results as ItunesSong[]) : []
}

/** The film's album as the store lists it, with its playable pieces in album order */
export interface FilmAlbum {
	name: string
	artist: string
	/** The year the store released it */
	released?: number
	tracks: SoundtrackTrack[]
}

/**
 * The film's own album: an album search by each of its bare titles, the album closest to the film's year
 * (`pickSoundtrackAlbums`) and its lookup. Null when no album of the film with playable pieces is found.
 */
export async function filmAlbum(get: Get, film: SoundtrackFilm): Promise<FilmAlbum | null> {
	for (const term of itunesAlbumTerms(film)) {
		const results = await itunesResults(get, itunesAlbumSearchUrl(term))
		const [id] = pickSoundtrackAlbums(results, film, 1)
		if (!id) continue
		const tracks = albumTracklist(await itunesResults(get, itunesLookupUrl(id)), film)
		if (!tracks.length) continue
		const row = results.find((result) => result.collectionId === id) as ItunesSong
		const released = Number(row.releaseDate?.slice(0, 4))
		return { name: row.collectionName as string, artist: row.artistName ?? '', ...(released ? { released } : {}), tracks }
	}
	return null
}

/**
 * iTunes searched through `get`: songs by title first, then the film's albums and their tracks. An
 * answer that is not OK is an error, not "no soundtrack": the game treats both the same, but the
 * prefetch reports them apart and can try a failed film again. `max` is how many tracks to give: the
 * re-rank asks for every candidate, to find the score of the one the bank plays now.
 */
export function itunesWith(get: Get, { max = 3 }: { max?: number } = {}): AudioProvider {
	const results = (url: string) => itunesResults(get, url)
	return {
		async soundtracks(film) {
			for (const term of itunesTerms(film)) {
				const tracks = pickSoundtrackTracks(await results(itunesSearchUrl(term)), film, max)
				if (tracks.length) return tracks
			}
			for (const term of itunesAlbumTerms(film)) {
				for (const album of pickSoundtrackAlbums(await results(itunesAlbumSearchUrl(term)), film)) {
					const tracks = pickSoundtrackTracks(await results(itunesLookupUrl(album)), film, max)
					if (tracks.length) return tracks
				}
			}
			return []
		},
	}
}

export const itunes: AudioProvider = itunesWith((url) => fetch(url, { signal: AbortSignal.timeout(4000) }))
