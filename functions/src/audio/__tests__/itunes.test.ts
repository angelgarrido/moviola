import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { itunesWith } from '../itunes'
import type { SoundtrackFilm } from '../port'

// Real iTunes answers (country=ES, 2026-12-28), trimmed to the fields the choice reads, keyed by what
// was asked: a song search, an album search or an album's lookup. A request not recorded answers empty.
const RECORDED: Record<string, string> = {
	'song:The Shawshank Redemption soundtrack': 'shaw',
	'song:Cadena perpetua soundtrack': 'shawes',
	'song:The Godfather Part II soundtrack': 'god2',
	'album:The Godfather Part II': 'a_god2',
	'lookup:1443090749': 'l_god2',
	'song:12 Angry Men soundtrack': 'angry',
	'album:12 Angry Men': 'a_angry',
	'song:Pulp Fiction soundtrack': 'pulp',
	'album:Pulp Fiction': 'a_pulp',
	'song:기생충 soundtrack': 'parasite',
	'song:君の名は。 soundtrack': 'yourname',
	'song:Your name soundtrack': 'yournameen',
	'song:火垂るの墓 soundtrack': 'grave',
	'album:火垂るの墓': 'a_grave',
	'song:La vita è bella soundtrack': 'vita',
	'album:La vita è bella': 'a_vita',
	'song:Nuovo Cinema Paradiso soundtrack': 'cinema',
	'album:Nuovo Cinema Paradiso': 'a_cinema',
	'lookup:486199369': 'l_cinema',
	'song:Project Hail Mary soundtrack': 'hail',
}

const fixture = (name: string) => readFileSync(new URL(`./fixtures/itunes/${name}.json`, import.meta.url), 'utf8')

function recordedGet(asked: string[]) {
	return async (url: string) => {
		const { pathname, searchParams } = new URL(url)
		const key = pathname === '/lookup' ? `lookup:${searchParams.get('id')}` : `${searchParams.get('entity')}:${searchParams.get('term')}`
		asked.push(key)
		const name = RECORDED[key]
		return new Response(name ? fixture(name) : '{"results":[]}')
	}
}

const plain = (text: string) =>
	` ${text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()} `

// The films the first prod run of `quiz:soundtracks` came back empty for, as the bank names them
const FOUND: [SoundtrackFilm, string][] = [
	[{ title: 'Cadena perpetua', original: 'The Shawshank Redemption', year: 1994 }, 'The Shawshank Redemption'],
	[{ title: 'El padrino II', original: 'The Godfather Part II', year: 1974 }, 'The Godfather, Part II (Motion Picture Soundtrack)'],
	[{ title: 'Parásitos', original: '기생충', year: 2019 }, 'Parasite (Original Soundtrack)'],
	[{ title: 'Your name', original: '君の名は。', year: 2016 }, 'Your Name.'],
	[{ title: 'Cinema Paradiso', original: 'Nuovo Cinema Paradiso', year: 1988 }, 'Nuovo cinema paradiso (Original Motion Picture Soundtrack)'],
	[{ title: 'Proyecto Salvación', original: 'Project Hail Mary', year: 2026 }, 'Project Hail Mary (Original Motion Picture Score)'],
]

// iTunes in Spain has no album of these films' own music: only covers, singles and other films
const NOT_IN_STORE: SoundtrackFilm[] = [
	{ title: 'Doce hombres sin piedad', original: '12 Angry Men', year: 1957 },
	{ title: 'Pulp Fiction', year: 1994 },
	{ title: 'La tumba de las luciérnagas', original: '火垂るの墓', year: 1988 },
	{ title: 'La vida es bella', original: 'La vita è bella', year: 1997 },
]

describe('finding a film soundtrack on recorded iTunes answers', () => {
	it.each(FOUND)('%o: three tracks of its own album, none naming the film', async (film, album) => {
		const tracks = await itunesWith(recordedGet([])).soundtracks(film)
		expect(tracks).toHaveLength(3)
		for (const track of tracks) {
			expect(track.album).toBe(album)
			// Neither the bank's titles nor the album's own name (Parasite, Your Name) are in what is shown
			// Nor without its article: "Shawshank Redemption" gives "The Shawshank Redemption" away
			const names = [film.title, film.original ?? '', album.replace(/\s*[([].*$/, '')].flatMap((name) => [plain(name), plain(name).replace(/^ (the|el|la|los|las|il) /, ' ')])
			for (const name of names.filter((name) => name.trim().length >= 2)) expect(plain(track.title)).not.toContain(name)
		}
	})

	it.each(NOT_IN_STORE)('%o: nothing, rather than a cover or another film', async (film) => {
		expect(await itunesWith(recordedGet([])).soundtracks(film)).toEqual([])
	})

	it('searches songs first and only looks albums up when no song is found', async () => {
		const asked: string[] = []
		await itunesWith(recordedGet(asked)).soundtracks({ title: 'Cadena perpetua', original: 'The Shawshank Redemption', year: 1994 })
		expect(asked).toEqual(['song:The Shawshank Redemption soundtrack'])
		asked.length = 0
		await itunesWith(recordedGet(asked)).soundtracks({ title: 'El padrino II', original: 'The Godfather Part II', year: 1974 })
		expect(asked).toEqual(['song:The Godfather Part II soundtrack', 'song:El padrino II soundtrack', 'album:The Godfather Part II', 'lookup:1443090749'])
	})

	it('drops the "(from …)" note that names the film from the title it keeps', async () => {
		const tracks = await itunesWith(recordedGet([])).soundtracks({ title: 'Proyecto Salvación', original: 'Project Hail Mary', year: 2026 })
		// «Amaze Amaze Amaze» comes in two variations, so it counts as the better-known piece
		expect(tracks.map((track) => track.title)).toEqual(['Amaze Amaze Amaze (Life on Erid)', 'Time Go Fishing', 'A Moment'])
	})

	it.each([
		[{ title: 'Cadena perpetua', original: 'The Shawshank Redemption', year: 1994 }, 'Shawshank Prison (Stoic Theme)'],
		[{ title: 'El padrino II', original: 'The Godfather Part II', year: 1974 }, 'Main Title / The Immigrant'],
		[{ title: 'Parásitos', original: '기생충', year: 2019 }, 'Opening'],
		[{ title: 'Your name', original: '君の名は。', year: 2016 }, 'Theme of Mitsuha'],
		[{ title: 'Cinema Paradiso', original: 'Nuovo Cinema Paradiso', year: 1988 }, "Tema d'amore (Love Theme)"],
	])('%o: the iconic piece comes first, the one the game plays', async (film, title) => {
		const [first] = await itunesWith(recordedGet([])).soundtracks(film)
		expect(first.title).toBe(title)
	})

	it('treats an answer that is not OK as an error', async () => {
		await expect(itunesWith(async () => new Response('', { status: 503 })).soundtracks({ title: 'X', year: 2000 })).rejects.toThrow('503')
	})
})
