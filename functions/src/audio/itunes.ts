// The iTunes implementation of the audio port. The Search API needs no key; Apple asks for about 20
// calls a minute at most, and a game asks once or twice per lightning round. The prefetch script asks
// for many films in a row, so it builds its provider on a paced `get` (pace.ts).
import { type ItunesSong, itunesSearchUrl, itunesTerms, pickSoundtrackTracks } from './itunesSelect.js'
import type { AudioProvider } from './port.js'

type Get = (url: string) => Promise<Response>

/**
 * iTunes searched through `get`. An answer that is not OK is an error, not "no soundtrack": the game
 * treats both the same, but the prefetch reports them apart and can try a failed film again.
 */
export function itunesWith(get: Get): AudioProvider {
	return {
		async soundtracks(film) {
			for (const term of itunesTerms(film)) {
				const response = await get(itunesSearchUrl(term))
				if (!response.ok) throw new Error(`iTunes answered ${response.status}`)
				const data = (await response.json()) as { results?: unknown }
				const tracks = pickSoundtrackTracks(Array.isArray(data.results) ? (data.results as ItunesSong[]) : [], film)
				if (tracks.length) return tracks
			}
			return []
		},
	}
}

export const itunes: AudioProvider = itunesWith((url) => fetch(url, { signal: AbortSignal.timeout(4000) }))
