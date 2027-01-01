import { describe, expect, it } from 'vitest'
import {
	buildClue,
	CLUE_KINDS,
	CLUE_WEIGHTS,
	clueWeights,
	curiosityClue,
	emojiClue,
	emojiCount,
	firstSentence,
	givesYearAway,
	maskTitle,
	maskYear,
	POSTER_EFFECTS,
	pickWeighted,
	soundtrackClue,
} from '../clues'

const movie = { title: 'El Faro Rojo', original: 'The Red Lighthouse' }
const characters = ['Marina Vega', 'Himself', 'El farero de El Faro Rojo', 'Tomás Llor (uncredited)', 'Sí mismo', '', 'Doctora Paz']
const cast = ['Ana Uno', 'Luis Dos', 'Eva Tres', 'Iker Cuatro', 'Noa Cinco', 'Pau Seis', 'Mar Siete'].map((name, order) => ({
	name,
	order,
	character: characters[order],
	profile_path: `/p${order}.jpg`,
}))
const crew = [
	{ name: 'Rita Guion', job: 'Screenplay' },
	{ name: 'Lola Mar', job: 'Director' },
]
const detail = {
	release_date: '1987-03-12',
	overview:
		'Un farero llega a El Faro Rojo en pleno invierno. Allí descubre que la luz esconde un secreto que nadie del pueblo quiere contar, y que The Red Lighthouse fue su nombre en los mapas antiguos.',
	genres: [{ id: 9648, name: 'Misterio' }, { name: 'Drama' }, { name: 'Terror' }],
	credits: { cast, crew },
	images: {
		posters: [
			{ file_path: '/con-titulo.jpg', iso_639_1: 'es' },
			{ file_path: '/limpio.jpg', iso_639_1: null },
		],
	},
}

describe('maskTitle', () => {
	it.each([
		['Nadie vuelve de El Faro Rojo.', 'Nadie vuelve de ███.'],
		['EL FARO ROJO, la leyenda', '███, la leyenda'],
		['Conocida como The Red Lighthouse fuera de España', 'Conocida como ███ fuera de España'],
		['Sin mención alguna', 'Sin mención alguna'],
	])('hides the title in «%s»', (text, expected) => {
		expect(maskTitle(text, [movie.title, movie.original])).toBe(expected)
	})

	it('does not hide a short title inside a longer word', () => {
		expect(maskTitle('Subieron y Up empezó', ['Up'])).toBe('Subieron y ███ empezó')
		expect(maskTitle('Un grupo de amigos', ['Up'])).toBe('Un grupo de amigos')
	})

	it('copes with punctuation in the title and with empty titles', () => {
		expect(maskTitle('Vuelve ¿Qué pasa (ahora)? al cine', ['¿Qué pasa (ahora)?', ''])).toBe('Vuelve ███ al cine')
	})
})

describe('firstSentence', () => {
	it.each([
		['Primera frase. Segunda frase.', 'Primera frase.'],
		['¿Quién fue? Nadie lo sabe.', '¿Quién fue?'],
		['Solo una frase sin punto', 'Solo una frase sin punto'],
	])('takes the first sentence of «%s»', (text, expected) => {
		expect(firstSentence(text)).toBe(expected)
	})
})

/** The kinds built from the film's details alone: not the frame, nor the soundtrack, which needs a clip (`soundtrackClue`) */
const FROM_DETAILS = CLUE_KINDS.filter((kind) => !['frame', 'soundtrack', 'emoji', 'quiz', 'curiosities', 'draw', 'mime', 'scene'].includes(kind.id))

describe('buildClue', () => {
	it('gives three levels for every kind, from hardest to easiest', () => {
		for (const { id } of FROM_DETAILS) {
			const levels = buildClue(id, detail, movie)
			expect(levels, id).toHaveLength(3)
			expect(levels!.every((level) => level.kind === id)).toBe(true)
		}
	})

	it.each(FROM_DETAILS.map((kind) => kind.id))('never shows the title in a %s clue', (kind) => {
		const text = JSON.stringify(buildClue(kind, detail, movie))
		expect(text).not.toContain('El Faro Rojo')
		expect(text).not.toContain('The Red Lighthouse')
	})

	it('uses a poster without text and clears the blur step by step', () => {
		expect(buildClue('poster', detail, movie)).toEqual([
			{ kind: 'poster', path: '/limpio.jpg', blur: 2 },
			{ kind: 'poster', path: '/limpio.jpg', blur: 1 },
			{ kind: 'poster', path: '/limpio.jpg', blur: 0 },
		])
	})

	it('shows the cast from the supporting actors up to the lead', () => {
		const levels = buildClue('cast', detail, movie) as { people: { name: string }[] }[]
		const names = levels.map((level) => level.people.map((person) => person.name))
		expect(names[0]).toEqual(['Iker Cuatro', 'Noa Cinco', 'Pau Seis'])
		expect(names[1]).toEqual(['Luis Dos', 'Eva Tres', 'Iker Cuatro', 'Noa Cinco', 'Pau Seis'])
		expect(names[2]).toEqual(['Ana Uno', 'Luis Dos', 'Eva Tres', 'Iker Cuatro', 'Noa Cinco', 'Pau Seis'])
	})

	it('marks the roles tagged as a voice in the cast', () => {
		const voiced = cast.map((person, order) => ({ ...person, character: order === 3 ? 'Ratón (voice)' : order === 4 ? 'Gata (voz)' : person.character }))
		const [, , easiest] = buildClue('cast', { ...detail, credits: { cast: voiced } }, movie) as { people: { name: string; voice?: boolean }[] }[]
		expect(easiest.people.filter((person) => person.voice).map((person) => person.name)).toEqual(['Iker Cuatro', 'Noa Cinco'])
	})

	it('marks every voice in an animated film', () => {
		const animated = { ...detail, genres: [{ id: 16, name: 'Animación' }] }
		const [, , easiest] = buildClue('cast', animated, movie) as { people: { voice?: boolean }[] }[]
		expect(easiest.people.every((person) => person.voice === true)).toBe(true)
	})

	it('does not mark live-action roles as voices', () => {
		const [, , easiest] = buildClue('cast', detail, movie) as { people: { voice?: boolean }[] }[]
		expect(easiest.people.some((person) => 'voice' in person)).toBe(false)
	})

	it('shows two supporting characters, then the genres and director, then the lead', () => {
		const names = ['El farero de ███', 'Tomás Llor']
		const extra = ['Misterio, Drama', 'Dirigida por Lola Mar']
		expect(buildClue('characters', detail, movie)).toEqual([
			{ kind: 'characters', names, extra: [] },
			{ kind: 'characters', names, extra },
			{ kind: 'characters', names: ['Marina Vega', ...names], extra },
		])
	})

	it.each(['Himself', 'Herself', 'Themselves', 'Self', 'Sí mismo', 'Él mismo', 'Ella misma', 'Himself (uncredited)', 'Self (archive footage)', '  ', 'El Faro Rojo'])(
		'skips the character «%s», which says nothing about the film',
		(character) => {
			const withSelf = { ...detail, credits: { crew, cast: cast.map((person, order) => ({ ...person, character: order === 2 ? character : person.character })) } }
			const [hardest] = buildClue('characters', withSelf, movie) as { names: string[] }[]
			expect(hardest.names).toEqual(['Tomás Llor', 'Doctora Paz'])
		},
	)

	it('hides the «(voice)» tag in a character name', () => {
		const voiced = { ...detail, credits: { crew, cast: cast.map((person, order) => ({ ...person, character: order === 2 ? 'Ratón (voice)' : order === 3 ? 'Gata (voz)' : person.character })) } }
		expect((buildClue('characters', voiced, movie) as { names: string[] }[])[0].names).toEqual(['Ratón', 'Gata'])
	})

	it('skips a lead whose character is just the title and takes the next one', () => {
		const titled = { ...detail, credits: { crew, cast: cast.map((person, order) => ({ ...person, character: order === 0 ? 'The Red Lighthouse' : person.character })) } }
		const levels = buildClue('characters', titled, movie) as { names: string[] }[]
		expect(levels[0].names).toEqual(['Tomás Llor', 'Doctora Paz'])
		expect(levels[2].names).toEqual(['El farero de ███', 'Tomás Llor', 'Doctora Paz'])
	})

	it('shows each character once even when several actors play it', () => {
		const shared = { ...detail, credits: { crew, cast: cast.map((person, order) => ({ ...person, character: order === 3 ? 'El farero de El Faro Rojo' : person.character })) } }
		expect((buildClue('characters', shared, movie) as { names: string[] }[])[0].names).toEqual(['El farero de ███', 'Doctora Paz'])
	})

	// The year is what the timeline asks for, so not even its decade may show before the reveal
	it.each(['1987-03-12', '2004-05-05', '2023-01-20'])('gives no hint of the year released on %s', (date) => {
		const levels = buildClue('characters', { ...detail, release_date: date }, movie) as { names: string[]; extra: string[] }[]
		const text = JSON.stringify(levels)
		expect(text).not.toMatch(/Años|\d{4}/)
		expect(text).not.toContain(date.slice(2, 4))
	})

	it.each([
		['only the director when the genres are unknown', { genres: [] }, ['Dirigida por Lola Mar']],
		['only the genres when there is no director', { credits: { cast } }, ['Misterio, Drama']],
		['every director', { credits: { cast, crew: [...crew, { name: 'Jon Mar', job: 'Director' }] } }, ['Misterio, Drama', 'Dirigida por Lola Mar y Jon Mar']],
	])('the characters clue shows %s', (_name, change, extra) => {
		const [, opened] = buildClue('characters', { ...detail, ...change }, movie) as { extra: string[] }[]
		expect(opened.extra).toEqual(extra)
	})

	it('starts the synopsis with one sentence and then shows it whole', () => {
		const levels = buildClue('synopsis', detail, movie) as { text: string; extra: string[] }[]
		expect(levels[0]).toEqual({ kind: 'synopsis', text: 'Un farero llega a ███ en pleno invierno.', extra: [] })
		expect(levels[1].text).toContain('un secreto que nadie del pueblo quiere contar')
		expect(levels[1].extra).toEqual([])
		expect(levels[2].extra).toEqual(['Misterio, Drama', 'Con Ana Uno'])
	})

	it.each([
		['poster', { ...detail, images: { posters: [{ file_path: '/con-titulo.jpg', iso_639_1: 'es' }] } }],
		['poster', { ...detail, images: undefined }],
		['cast', { ...detail, credits: { cast: cast.slice(0, 5) } }],
		['characters', { ...detail, credits: { crew, cast: cast.map((person) => ({ ...person, character: 'Himself' })) } }],
		['characters', { ...detail, credits: { crew, cast: cast.slice(0, 3) } }],
		['characters', { ...detail, genres: undefined, credits: { cast } }],
		['synopsis', { ...detail, overview: 'Demasiado corta.' }],
		['frame', detail],
	] as const)('gives no %s clue when the film lacks the material', (kind, lacking) => {
		expect(buildClue(kind, lacking, movie)).toBeNull()
	})

	it('gives no clue at all for a film with no details', () => {
		for (const { id } of CLUE_KINDS) expect(buildClue(id, undefined, movie)).toBeNull()
	})
})

describe('emojiClue', () => {
	it('shows the emojis alone, then the genres, then the lead too', () => {
		expect(emojiClue('🦈🩸🏖️👥', 'plot', detail)).toEqual([
			{ kind: 'emoji', emojis: '🦈🩸🏖️👥', variant: 'plot', extra: [] },
			{ kind: 'emoji', emojis: '🦈🩸🏖️👥', variant: 'plot', extra: ['Misterio, Drama'] },
			{ kind: 'emoji', emojis: '🦈🩸🏖️👥', variant: 'plot', extra: ['Misterio, Drama', 'Con Ana Uno'] },
		])
	})

	it('never carries the title or the year', () => {
		const text = JSON.stringify(emojiClue('🦈🩸🏖️👥', 'plot', detail))
		expect(text).not.toContain('1987')
		expect(text).not.toContain(movie.title)
	})

	it('is listed in the lobby as «Emojis»', () => {
		expect(CLUE_KINDS).toContainEqual({ id: 'emoji', name: 'Emojis' })
		expect(CLUE_WEIGHTS.emoji).toBeGreaterThan(0)
	})
})

describe('soundtrackClue', () => {
	const clip = { url: 'https://audio-ssl.itunes.apple.com/a.m4a', by: 'iTunes', composer: 'Lola Compositora' }

	it('plays the clip alone, then names the composer, then the two leads too', () => {
		const audio = { url: clip.url, by: 'iTunes' }
		expect(soundtrackClue(clip, detail, movie)).toEqual([
			{ kind: 'soundtrack', audio, extra: [] },
			{ kind: 'soundtrack', audio, extra: ['Música de Lola Compositora'] },
			{ kind: 'soundtrack', audio, extra: ['Música de Lola Compositora', 'Con Ana Uno y Luis Dos'] },
		])
	})

	it('gives the genres instead when the composer is unknown or is named after the film', () => {
		for (const composer of [undefined, 'El Faro Rojo']) {
			const levels = soundtrackClue({ ...clip, composer }, detail, movie)
			expect(levels[1].kind === 'soundtrack' && levels[1].extra).toEqual(['Misterio, Drama'])
		}
	})

	it("hides the title in the composer's name, and never carries the year", () => {
		const text = JSON.stringify(soundtrackClue({ ...clip, composer: 'The Red Lighthouse Orchestra' }, detail, movie))
		expect(text).toContain('Música de ███ Orchestra')
		expect(text).not.toContain('Red Lighthouse')
		expect(text).not.toContain('1987')
	})

	it('still has three levels for a film with no details', () => {
		const levels = soundtrackClue(clip, undefined, movie)
		expect(levels.map((level) => level.kind === 'soundtrack' && level.extra)).toEqual([[], ['Música de Lola Compositora'], ['Música de Lola Compositora']])
	})
})

describe('how often each kind comes up', () => {
	const all = ['frame', 'poster', 'cast', 'characters', 'synopsis'] as const

	it('weighs the frame most, then the poster, the emojis and the scenes, then the quiz, the curiosities, the drawing and the mime, then the rest', () => {
		expect(CLUE_WEIGHTS).toEqual({ frame: 6, poster: 3, cast: 1, characters: 1, synopsis: 1, soundtrack: 1, emoji: 3, quiz: 2, curiosities: 2, draw: 2, mime: 2, scene: 3 })
	})

	it.each([
		[0, 'frame'],
		[0.49, 'frame'], // 6 of 12
		[0.5, 'poster'],
		[0.74, 'poster'], // 3 of 12
		[0.76, 'cast'],
		[0.83, 'cast'], // 1 of 12
		[0.84, 'characters'],
		[0.91, 'characters'], // 1 of 12
		[0.92, 'synopsis'],
		[0.999, 'synopsis'], // 1 of 12
	])('with every kind on, a draw of %f picks %s', (r, kind) => {
		expect(pickWeighted([...all], (k) => CLUE_WEIGHTS[k], r)).toBe(kind)
	})

	it('shares the weight among the kinds left, such as when a film has no poster', () => {
		const left = ['frame', 'cast'] as const
		expect([0.85, 0.86].map((r) => pickWeighted([...left], (k) => CLUE_WEIGHTS[k], r))).toEqual(['frame', 'cast'])
	})
})

describe('clue weights from the options (saved, possibly by an older version)', () => {
	it.each([
		['nothing saved', undefined],
		['not an object', 'frame'],
		['an empty object', {}],
	])('%s gives the defaults', (_, saved) => {
		expect(clueWeights(saved)).toEqual(CLUE_WEIGHTS)
	})

	it('keeps the weights given, 0 included, and fills the kinds left out with their default', () => {
		expect(clueWeights({ frame: 0, emoji: 9 })).toEqual({ ...CLUE_WEIGHTS, frame: 0, emoji: 9 })
	})

	it.each([
		[-2, 0],
		[12, 9],
		[2.6, 3],
		[Number.NaN, CLUE_WEIGHTS.poster],
		['5', CLUE_WEIGHTS.poster],
	])('turns a weight of %j into %j', (given, weight) => {
		expect(clueWeights({ poster: given }).poster).toBe(weight)
	})

	it('drops kinds the game does not know', () => {
		expect(clueWeights({ riddle: 4, tagline: 2 })).toEqual(CLUE_WEIGHTS)
	})
})

describe('the year in bank texts («Quiz» and «Curiosidades»)', () => {
	it('masks the year as a whole number only', () => {
		expect(maskYear('¿Qué película de 2006 costó 20061 dólares?', 2006)).toBe('¿Qué película de ███ costó 20061 dólares?')
	})

	it.each([
		['a year near the release', { kind: 'year', year: 2010 }, true],
		['a year far from it', { kind: 'year', year: 1980 }, false],
		['a year-like figure near it', { kind: 'figure', value: 2001 }, true],
		['a figure', { kind: 'figure', value: 120 }, false],
		['an option with the year', { kind: 'choice', right: 'En 2006', wrong: ['a', 'b', 'c'] }, true],
		['a statement with the year', { kind: 'lie', lie: 'x', truths: ['Rodada en 2006', 'y'] }, true],
		['plain options', { kind: 'choice', right: 'Un gato', wrong: ['a', 'b', 'c'] }, false],
		['a true-or-false', { kind: 'true-false', value: true }, false],
	])('%s: gives the year away is %s', (_, answer, gives) => {
		expect(givesYearAway({ id: 'q', film: 1, text: '¿?', weight: 1, answer: answer as never }, 2006)).toBe(gives)
	})
})

describe('curiosityClue', () => {
	const texts = ['¿Qué película de 1999 es El Faro Rojo?', 'The Red Lighthouse se rodó en un mes.', 'Su faro era de cartón.']

	it('shows one more curiosity per level, with the titles and the year masked', () => {
		const levels = curiosityClue(texts, detail, { ...movie, year: 1999 })
		expect(levels.map((level) => (level as { texts: string[] }).texts.length)).toEqual([1, 2, 3])
		expect(levels[2]).toEqual({ kind: 'curiosities', texts: ['¿Qué película de ███ es ███?', '███ se rodó en un mes.', 'Su faro era de cartón.'], extra: [] })
	})

	it('with two, the last level adds the genres and the lead', () => {
		const levels = curiosityClue(texts.slice(0, 2), detail, { ...movie, year: 1999 })
		expect(levels[1]).toMatchObject({ extra: [] })
		expect((levels[2] as { extra: string[] }).extra).toEqual([expect.any(String), expect.stringMatching(/^Con /)])
	})
})

describe('the hidden poster effects', () => {
	it('no longer draws the mosaic, the effect players liked least, and adds the zoom-out and the duotone', () => {
		expect(POSTER_EFFECTS).toEqual(['blur', 'tiles', 'spotlight', 'zoom', 'duotone'])
		expect(POSTER_EFFECTS).not.toContain('pixels')
	})

	it('only uses a poster without a language, which carries no title in print', () => {
		const detail = {
			images: {
				posters: [
					{ file_path: '/es.jpg', iso_639_1: 'es' },
					{ file_path: '/en.jpg', iso_639_1: 'en' },
					{ file_path: '/clean.jpg', iso_639_1: null },
				],
			},
		}
		expect(buildClue('poster', detail, movie)?.map((level) => level.kind === 'poster' && level.path)).toEqual(['/clean.jpg', '/clean.jpg', '/clean.jpg'])
		expect(buildClue('poster', { images: { posters: [{ file_path: '/es.jpg', iso_639_1: 'es' }] } }, movie)).toBeNull()
	})
})

describe('emojiCount', () => {
	it.each([
		['👦👦🍾🔫🚓💥', 6],
		['🌊🗼👻', 3],
		['👨‍👩‍👧 🦈', 2], // a family joined with zero-width joiners is one emoji; the space is not one
		['❤️🔥', 2], // an emoji with its variation selector
		['', 0],
	])('counts %s as %i', (text, count) => {
		expect(emojiCount(text)).toBe(count)
	})
})
