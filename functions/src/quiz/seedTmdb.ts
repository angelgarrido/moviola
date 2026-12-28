// The seed's TMDB port over the network, shared by scripts/quiz-seed.ts and the weekly job. The token is
// only ever sent as the Bearer header, never logged or put in an error.

import type { SeedTmdb } from './seed.js'

const TIMEOUT_MS = 15_000
const RETRIES = 5

export function seedTmdb(token: string): SeedTmdb {
	return async (path, params = {}) => {
		const url = new URL(`https://api.themoviedb.org/3${path}`)
		for (const [key, value] of Object.entries({ language: 'es-ES', ...params })) url.searchParams.set(key, String(value))
		for (let attempt = 0; ; attempt++) {
			const response = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
			if (response.ok) return response.json()
			// Rate limited: wait and try again; anything else is a real failure
			if (response.status !== 429 || attempt >= RETRIES) throw new Error(`TMDB ${path}: ${response.status}`)
			await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)))
		}
	}
}
