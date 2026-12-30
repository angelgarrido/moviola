import { describe, expect, it } from 'vitest'
import { newPadId, seal, unseal } from '../seal'

const secret = { turn: 3, title: 'El Faro Rojo', original: 'The Red Lighthouse' }

describe('a secret sealed for one phone', () => {
	it('opens on that phone, in that room', async () => {
		const sealed = await seal('ROOM1', 'pad-a', secret)
		expect(await unseal('ROOM1', 'pad-a', sealed)).toEqual(secret)
	})

	it('never shows the title in what travels', async () => {
		const sealed = await seal('ROOM1', 'pad-a', secret)
		expect(JSON.stringify(sealed)).not.toContain('Faro')
		expect(Object.keys(sealed).sort()).toEqual(['box', 'iv'])
	})

	it('comes out different every time, so two turns of the same film look unrelated', async () => {
		const [one, two] = await Promise.all([seal('ROOM1', 'pad-a', secret), seal('ROOM1', 'pad-a', secret)])
		expect(one.box).not.toBe(two.box)
		expect(one.iv).not.toBe(two.iv)
	})

	it.each([
		['another phone', 'ROOM1', 'pad-b'],
		['the same phone id in another room', 'ROOM2', 'pad-a'],
	])('does not open on %s', async (_, room, pad) => {
		const sealed = await seal('ROOM1', 'pad-a', secret)
		expect(await unseal(room, pad, sealed)).toBeNull()
	})

	it.each([
		['a tampered box', (s: { iv: string; box: string }) => ({ ...s, box: `${s.box[0] === 'A' ? 'B' : 'A'}${s.box.slice(1)}` })],
		['a missing iv', (s: { iv: string; box: string }) => ({ box: s.box })],
		['text that is not base64', () => ({ iv: '***', box: '***' })],
		['nothing at all', () => null],
		['a number', () => 42],
	])('gives nothing for %s', async (_, damage) => {
		const sealed = await seal('ROOM1', 'pad-a', secret)
		expect(await unseal('ROOM1', 'pad-a', damage(sealed) as never)).toBeNull()
	})

	it('only opens to a secret with a turn and a title', async () => {
		const odd = await seal('ROOM1', 'pad-a', { turn: 'x', title: 7 } as never)
		expect(await unseal('ROOM1', 'pad-a', odd)).toBeNull()
	})
})

describe("a phone's id", () => {
	it("is 32 hex digits from the browser's random source, so nobody can guess another phone's key", () => {
		const ids = new Set(Array.from({ length: 50 }, () => newPadId()))
		expect(ids.size).toBe(50)
		for (const id of ids) expect(id).toMatch(/^[0-9a-f]{32}$/)
	})
})
