import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { itunesWith } from '../itunes'
import type { SoundtrackFilm } from '../port'

// Real iTunes answers (country=ES, 2026-12-28) for the films a prod dry run of `quiz:soundtracks-rerank`
// wanted to change, trimmed to the fields the choice reads and keyed by the URL that was asked.
type Case = { film: SoundtrackFilm; responses: Record<string, unknown> }
const CASES = JSON.parse(readFileSync(new URL('./fixtures/itunes/rank-cases.json', import.meta.url), 'utf8')) as Record<string, Case>

async function firstTrack(key: string): Promise<string | undefined> {
	const { film, responses } = CASES[key]
	const audio = itunesWith(async (url) => new Response(JSON.stringify(responses[url] ?? { results: [] })))
	return (await audio.soundtracks(film))[0]?.title
}

describe('the track played first, on real iTunes answers', () => {
	// The pick players recognise. On a score that is iTunes' order (roughly popularity) or a named main
	// title; on a song album, the song found in several versions.
	it.each([
		['up', 'Married Life'],
		['inception', 'Time'],
		['titanic', 'Hymn to the Sea'],
		['endgame', 'Portals'],
		// The film's main title: a named theme on a score keeps its place
		['homealone', 'Main Title "Somewhere in My Memory" [Voice]'],
		['gotg2', "Guardians of the Frickin' Galaxy"],
		['coco', 'Recuérdame'],
		['darkknight', 'Why So Serious?'],
		['streetcar', 'Main Title'],
		['star', 'Shallow'],
	])('%s plays «%s»', async (key, title) => {
		expect(await firstTrack(key)).toBe(title)
	})

	// The minor cues the repeated-piece and opening-track bonuses promoted on single-artist scores
	it.each([
		['up', "We're In the Club Now"],
		['inception', 'We Built Our Own World'],
		['titanic', 'Never an Absolution'],
		['endgame', 'Totally Fine'],
		['gotg2', 'vs. the Abilisk'],
	])('%s does not play «%s»', async (key, title) => {
		expect(await firstTrack(key)).not.toBe(title)
	})
})
