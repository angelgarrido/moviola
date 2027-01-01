// Seeds a stage's question bank with the hundred AFI famous quotes (functions/src/quiz/famousQuotes.ts): reads
// Wikipedia's table, finds each film on TMDB and its Spanish line on Wikiquote, and stores a quote
// question per line. Runs inside `sst shell`, which gives it the stage's table and secrets:
// `npm run quiz:seed-quotes -- --stage prod` (dev by default). It spends money: one model call per quote whose film has a Spanish Wikiquote
// page (about a hundred at most). A second run skips what is stored and calls the model only for the rest.

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { seedFamousQuotes, type TmdbSearchResult } from '../functions/src/quiz/famousQuotes'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import { promptLoader } from '../functions/src/quiz/prompts'
import { FILM_SITES } from '../functions/src/quiz/sites'
import { filmFromTmdb } from '../functions/src/quiz/tmdb'

/** The same bot name the workers use, so sites can find us and block us in their robots.txt */
const USER_AGENT = 'RobaplanosQuizBot/1.0 (+https://robaplanos.agp.cat)'
const TIMEOUT_MS = 15_000

const store = dynamoStore(Resource.Data.name)
const tmdb = (path: string) =>
	fetch(`https://api.themoviedb.org/3${path}`, {
		headers: { authorization: `Bearer ${Resource.SecretTmdbToken.value}`, accept: 'application/json' },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	})

const summary = await seedFamousQuotes({
	store,
	router: {
		providers: { anthropic: anthropicProvider(Resource.SecretAnthropicKey.value) },
		loadPrompt: promptLoader(join(process.cwd(), 'functions', 'prompts')),
		aiEnabled: async () => (await store.settings()).aiEnabled,
	},
	fetchText: async (url) => {
		try {
			const response = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/plain' }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) })
			return { status: response.status, body: await response.text() }
		} catch {
			return null
		}
	},
	// In English, so the titles compare with Wikipedia's; no year filter, the matcher allows a year off
	searchFilms: async (title) => {
		const response = await tmdb(`/search/movie?language=en-US&query=${encodeURIComponent(title)}`)
		return response.ok ? (((await response.json()) as { results?: TmdbSearchResult[] }).results ?? []) : []
	},
	// In Spanish: the answer is the title Spanish players know
	resolveFilm: async (id) => {
		const response = await tmdb(`/movie/${id}?language=es-ES&append_to_response=credits`)
		return response.ok ? filmFromTmdb(await response.json()) : null
	},
	now: () => new Date(),
	newId: randomUUID,
	sites: FILM_SITES,
})
console.log(JSON.stringify(summary))
