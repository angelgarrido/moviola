// The iTunes implementation of the audio port. The Search API needs no key; Apple asks for about 20
// calls a minute at most, and a game asks once or twice per lightning round.
import { type ItunesSong, itunesSearchUrl, itunesTerms, pickSoundtrackTrack } from './itunesSelect.js'
import type { AudioProvider } from './port.js'

export const itunes: AudioProvider = {
	async soundtrack(film) {
		for (const term of itunesTerms(film)) {
			const response = await fetch(itunesSearchUrl(term), { signal: AbortSignal.timeout(4000) })
			if (!response.ok) return null
			const data = (await response.json()) as { results?: unknown }
			const track = pickSoundtrackTrack(Array.isArray(data.results) ? (data.results as ItunesSong[]) : [], film)
			if (track) return track
		}
		return null
	},
}
