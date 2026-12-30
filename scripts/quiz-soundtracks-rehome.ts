// Moves the soundtrack tracks the album check switched off to the film their album belongs to, when that
// film is in the bank too (functions/src/audio/rehome.ts): Rocky kept «Rocky IV (Original Motion Picture
// Soundtrack)», and Rocky IV is in the bank, so its tracks go there instead of being lost. An album goes to
// a film when its name is that film's title and soundtrack words only and the film came out with the
// album (its release year, from one iTunes lookup per album); the source's saga, then the year, settle
// two films of the same name. An album with no confident match stays where it is and is listed. A moved
// track is kept again under its film with no fame, so it never plays until it is judged, and the source
// track is hidden with `movedTo`. The film's cap (6 playable tracks) and a track the film has already
// are respected. No model call.
// Without --yes it is a dry run on any stage: it asks iTunes for the albums' years (free, paced) and
// prints the plan per film, writing nothing. With --yes it writes the moves.
// Afterwards judge the moved tracks: npm run quiz:soundtracks-pick -- --stage <stage> --yes (or leave them
// to the nightly job, which also checks their album against their new film).
// Run: npm run quiz:soundtracks-rehome -- --stage <dev|prod> [--yes] [film ids…]

import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Resource } from 'sst'
import { ITUNES_PACE, paced } from '../functions/src/audio/pace'
import { albumReleased, applyRehome, planRehome, type RehomeFilm, switchedOff } from '../functions/src/audio/rehome'
import { dynamoStore, scanBank } from '../functions/src/quiz/dynamoStore'
import { QuestionKind } from '../functions/src/quiz/model'
import { progressLine } from '../functions/src/quiz/progress'

const args = process.argv.slice(2)
const stage = process.env.QUIZ_STAGE ?? 'dev'
const yes = args.includes('--yes')
const ids = new Set(args.filter((arg) => /^\d+$/.test(arg)).map((id) => `film:${id}`))

const table = Resource.Data.name
const bank = await scanBank(table)
const off = bank.questions.filter((question) => switchedOff(question) && (!ids.size || ids.has(question.about)))

// One lookup per album name, from its first track's link
const links = new Map<string, string>()
for (const question of off) if (question.body.kind === QuestionKind.Audio && !links.has(question.body.track.album ?? '')) links.set(question.body.track.album ?? '', question.body.track.link ?? '')
const minutes = Math.ceil((links.size * ITUNES_PACE.gapMs) / 60_000)
console.log(`${stage}${yes ? '' : ' (dry run: nothing written; add --yes to move)'}: ${off.length} switched-off tracks in ${links.size} albums; asking iTunes their years, about ${minutes} min`)
const get = paced((url) => fetch(url, { signal: AbortSignal.timeout(10_000) }), { now: Date.now, sleep: (ms) => sleep(ms) })
const released = new Map<string, number | undefined>()
const failures: string[] = []
for (const [album, link] of links) {
	try {
		released.set(album, await albumReleased(link, get))
	} catch (error) {
		failures.push(`«${album}»: ${error instanceof Error ? error.message : String(error)} (left as it was)`)
	}
}

// Planned over the whole bank, so the cap counts every film's moves, then cut to the films asked
const plan = planRehome(bank, released).filter((film) => !ids.size || ids.has(film.film.id))
const said = (album: RehomeFilm['albums'][number]) => {
	const { match } = album
	if (match.found === 'film') return `→ ${match.film.id} ${match.film.name} (${match.film.year})`
	const why = {
		'no-year': 'left: iTunes gives no release year',
		'no-film': 'left: no bank film with that name and year',
		'own-film': 'left: named after this very film',
		ambiguous: 'left: ambiguous',
	}[match.found]
	return match.films?.length ? `${why} (${match.films.map((film) => `${film.id} ${film.year}`).join(', ')})` : why
}
const count = (outcome: string) => plan.reduce((sum, film) => sum + film.albums.reduce((n, album) => n + album.tracks.filter((track) => track.outcome === outcome).length, 0), 0)
for (const film of plan) {
	console.log(`${film.film.id} ${film.film.name} (${film.film.year}):`)
	for (const album of film.albums) {
		console.log(`  «${album.name}» (${album.released ?? 'year unknown'}), ${album.count} tracks ${said(album)}`)
		for (const { question, outcome } of album.tracks)
			if (question.body.kind === QuestionKind.Audio) console.log(`    ${outcome.padEnd(8)} «${question.body.track.title}» — ${question.body.track.artist}`)
	}
}
const left = plan.reduce((sum, film) => sum + film.albums.filter((album) => album.match.found !== 'film').reduce((n, album) => n + album.count, 0), 0)
console.log(
	`${yes ? 'Moving' : 'Would move'} ${count('move')} tracks; ${count('already')} already on their film (only marked), ${count('full')} past the film's cap and ${left} without a confident match (left as they were)`,
)
if (failures.length) {
	console.log('Albums iTunes failed on:')
	for (const failure of failures) console.log(`  ${failure}`)
}
if (!yes) process.exit(0)

const store = dynamoStore(table)
const now = () => new Date()
const todo = plan.filter((film) => film.albums.some((album) => album.tracks.some((track) => track.outcome !== 'full')))
const started = Date.now()
let moved = 0
let done = 0
for (const film of todo) {
	const result = await applyRehome(film, { store, newId: randomUUID, now })
	moved += result.moved
	done++
	console.log(`${film.film.id} ${film.film.name}: moved ${result.moved}, marked ${result.already}, past the cap ${result.full}`)
	console.log(progressLine(done, todo.length, Date.now() - started, new Date()))
}
console.log(`Moved ${moved} tracks. They wait for a fame and play only once judged: run npm run quiz:soundtracks-pick -- --stage ${stage} --yes (or leave them to the nightly job).`)
