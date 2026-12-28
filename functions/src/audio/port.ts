// The audio provider port (ADR 0016): find a track from a film's soundtrack and give a playable
// preview. Each provider is one implementation behind it; the game only ever sees a `SoundtrackTrack`.

export interface SoundtrackFilm {
	title: string
	/** The title in the film's own language: music stores list most soundtracks under it */
	original?: string
	year: number
}

/** What a question stores and plays: which provider and track, never the audio itself */
export interface SoundtrackTrack {
	provider: 'itunes'
	id: string
	title: string
	artist: string
	album: string
	/** A short clip (iTunes: 30 s), streamed from the provider */
	previewUrl: string
	/** The track's page on the provider, which its terms ask to link to */
	link: string
	/** The album's cover on the provider, shown once the film is guessed; missing for tracks kept before it */
	artwork?: string
	/** Its place on the album, which the model weighs when it picks the iconic track; never stored */
	trackNumber?: number
	/** How the provider ranked it against the film's other tracks (higher is better); never stored */
	score?: number
}

export interface AudioProvider {
	/** A few distinct tracks of the film, best first (the main theme when there is one); none is `[]` */
	soundtracks(film: SoundtrackFilm): Promise<SoundtrackTrack[]>
}
