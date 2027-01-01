import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The build rewrites newer syntax for the oldest TV we support (LG webOS 6: Chrome 79), but it adds no
// missing functions: calling one of these throws on that TV, in the middle of a game.
const TOO_NEW: [string, RegExp][] = [
	['replaceAll (Chrome 85)', /\.replaceAll\(/],
	['Promise.any (Chrome 85)', /Promise\.any\(/],
	['replaceChildren (Chrome 86)', /\.replaceChildren\(/],
	['Array and String at (Chrome 92)', /\.at\(/],
	['randomUUID (Chrome 92)', /\.randomUUID\(/],
	['Object.hasOwn (Chrome 93)', /Object\.hasOwn\(/],
	['findLast (Chrome 97)', /\.findLast(Index)?\(/],
	['structuredClone (Chrome 98)', /\bstructuredClone\(/],
	['AbortSignal.timeout (Chrome 103)', /AbortSignal\.(timeout|any)\(/],
	['toSorted and the like (Chrome 110)', /\.(toSorted|toReversed|toSpliced|with)\(/],
	['Object.groupBy (Chrome 117)', /(Object|Map)\.groupBy\(/],
]

const src = new URL('../', import.meta.url)
// The admin page is for a computer, not for a TV
const files = (readdirSync(src, { recursive: true }) as string[]).filter((file) => file.endsWith('.ts') && !file.includes('__tests__') && !file.startsWith('admin'))
const code = (file: string) => readFileSync(new URL(file, src), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')

describe('the game on older TV browsers', () => {
	it('reads the source of the game', () => {
		expect(files).toContain('game.ts')
	})

	it.each(TOO_NEW)('does not call %s', (_, call) => {
		expect(files.filter((file) => call.test(code(file)))).toEqual([])
	})
})
