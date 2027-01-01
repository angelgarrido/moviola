import { describe, expect, it } from 'vitest'
import { type Allowance, EMAILS_PER_ROOM, emailPoster, leaveMessage, MAX_MESSAGE, MESSAGES_PER_ROOM, type PosterEmail, type SouvenirStore, type StoredMessage } from '../souvenir'

const NOW = new Date('2027-01-01T20:00:00Z')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')

function setup() {
	const messages: StoredMessage[] = []
	const merch: string[] = []
	const sent: PosterEmail[] = []
	const used = new Map<string, number>()
	const store: SouvenirStore = {
		addMessage: async (message) => void messages.push(message),
		messages: async (limit) => messages.slice(-limit).reverse(),
		take: async (kind: Allowance, room, max) => {
			const count = used.get(kind + room) ?? 0
			if (count >= max) return false
			used.set(kind + room, count + 1)
			return true
		},
		addMerchAddress: async (email) => void merch.push(email),
	}
	return { store, messages, merch, sent, send: async (email: PosterEmail) => void sent.push(email) }
}

describe('a message from the results screen', () => {
	const leave = (store: SouvenirStore, input: unknown, room = 'BCDFG') => leaveMessage(store, room, input, { id: 'm1', now: NOW })

	it('is kept trimmed, with its date and nothing about the room', async () => {
		const { store, messages } = setup()
		expect(await leave(store, { text: '  Más pelis de los 80\n¡por favor! ' })).toEqual({ status: 200, body: { ok: true } })
		expect(messages).toEqual([{ id: 'm1', text: 'Más pelis de los 80\n¡por favor!', createdAt: NOW.toISOString() }])
	})

	it.each([
		['empty', { text: '  \n ' }],
		['not text', { text: ['hola'] }],
		['missing', null],
		['too long', { text: 'a'.repeat(MAX_MESSAGE + 1) }],
	])('is refused when %s', async (_, input) => {
		const { store, messages } = setup()
		expect((await leave(store, input)).status).toBe(400)
		expect(messages).toEqual([])
	})

	it('is refused once the room has used its allowance, and other rooms still can', async () => {
		const { store, messages } = setup()
		for (let i = 0; i < MESSAGES_PER_ROOM; i++) await leave(store, { text: 'hola' })
		expect((await leave(store, { text: 'hola' })).status).toBe(429)
		expect(messages).toHaveLength(MESSAGES_PER_ROOM)
		expect((await leave(store, { text: 'hola' }, 'HJKLM')).status).toBe(200)
	})
})

describe('the poster by email', () => {
	it('goes to the address with our own text, and the address is not kept', async () => {
		const { store, send, sent, merch } = setup()
		expect((await emailPoster(store, send, 'BCDFG', { email: ' ana@example.com ', image: JPEG, text: 'spam', subject: 'spam' }, NOW)).status).toBe(200)
		expect(sent).toHaveLength(1)
		expect(sent[0].to).toBe('ana@example.com')
		expect(Buffer.from(sent[0].image).toString('base64')).toBe(JPEG)
		expect(JSON.stringify([sent[0].subject, sent[0].text])).not.toContain('spam')
		expect(sent[0].text).not.toContain('merchandising')
		expect(merch).toEqual([])
	})

	it('keeps the address only when they ask for the merchandise', async () => {
		const { store, send, sent, merch } = setup()
		await emailPoster(store, send, 'BCDFG', { email: 'Ana@Example.com', image: JPEG, merch: 'yes' }, NOW)
		expect(merch).toEqual([])
		await emailPoster(store, send, 'BCDFG', { email: 'Ana@Example.com', image: JPEG, merch: true }, NOW)
		expect(merch).toEqual(['ana@example.com'])
		expect(sent[1].text).toContain('merchandising')
	})

	it('does not keep the address when the email could not be sent', async () => {
		const { store, merch } = setup()
		const broken = async () => Promise.reject(new Error('sandbox'))
		await expect(emailPoster(store, broken, 'BCDFG', { email: 'ana@example.com', image: JPEG, merch: true }, NOW)).rejects.toThrow('sandbox')
		expect(merch).toEqual([])
	})

	it.each([
		['no address', undefined, JPEG],
		['two addresses', 'a@example.com,b@example.com', JPEG],
		['a name and an address', 'Ana <a@example.com>', JPEG],
		['a line break', 'a@example.com\nBcc: b@example.com', JPEG],
		['no domain', 'ana@', JPEG],
		['an endless address', `${'a'.repeat(250)}@example.com`, JPEG],
		['no image', 'a@example.com', undefined],
		['a picture that is not a JPEG', 'a@example.com', Buffer.from('<svg/>').toString('base64')],
		['something that is not base64', 'a@example.com', '/9j/ <script>'],
		['a huge picture', 'a@example.com', `/9j/${'A'.repeat(3_000_000)}`],
	])('is refused with %s', async (_, email, image) => {
		const { store, send, sent } = setup()
		expect((await emailPoster(store, send, 'BCDFG', { email, image }, NOW)).status).toBe(400)
		expect(sent).toEqual([])
	})

	it('is refused once the room has used its allowance', async () => {
		const { store, send, sent } = setup()
		for (let i = 0; i < EMAILS_PER_ROOM; i++) await emailPoster(store, send, 'BCDFG', { email: 'a@example.com', image: JPEG }, NOW)
		expect((await emailPoster(store, send, 'BCDFG', { email: 'a@example.com', image: JPEG }, NOW)).status).toBe(429)
		expect(sent).toHaveLength(EMAILS_PER_ROOM)
	})
})
