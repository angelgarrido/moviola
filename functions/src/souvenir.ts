// What the players send from the results screen: a message for us, and the poster to an email address.
// Pure apart from the ports, so every rule here has a test. Anyone in a room may send, so each room has
// a small allowance, and what an email says is written here: a caller only chooses where it goes and
// which picture it carries.

export const MAX_MESSAGE = 1000
/** An address can't be longer (RFC 5321) */
const MAX_ADDRESS = 254
/** A poster as the phones make it is well under this; the Function URL takes 6 MB at most */
const MAX_IMAGE_BYTES = 2_000_000
export const MESSAGES_PER_ROOM = 20
export const EMAILS_PER_ROOM = 10
/** A room's token lasts twelve hours: a day later nobody can still be counted under it */
const ALLOWANCE_SECONDS = 24 * 60 * 60

export type Allowance = 'message' | 'email'

export interface StoredMessage {
	id: string
	text: string
	createdAt: string
}

export interface SouvenirStore {
	addMessage(message: StoredMessage): Promise<void>
	/** The newest first */
	messages(limit: number): Promise<StoredMessage[]>
	/** Takes one from the room's allowance, atomically; false when none is left */
	take(kind: Allowance, room: string, max: number, expiresAt: number): Promise<boolean>
	/** Keeps an address that asked for the merchandise, once however often it asks */
	addMerchAddress(email: string, now: string): Promise<void>
}

export interface PosterEmail {
	to: string
	subject: string
	text: string
	image: Uint8Array
}

export type SendPoster = (email: PosterEmail) => Promise<void>

interface Result {
	status: number
	body: { ok: true } | { error: string }
}

const refuse = (status: number, error: string): Result => ({ status, body: { error } })
const DONE: Result = { status: 200, body: { ok: true } }
const expiry = (now: Date) => Math.floor(now.getTime() / 1000) + ALLOWANCE_SECONDS

export async function leaveMessage(store: SouvenirStore, room: string, input: unknown, { id, now }: { id: string; now: Date }): Promise<Result> {
	const raw = (input as { text?: unknown } | null)?.text
	const text = typeof raw === 'string' ? raw.trim() : ''
	if (!text) return refuse(400, 'Escribid algo antes de enviar.')
	if (text.length > MAX_MESSAGE) return refuse(400, `El mensaje es demasiado largo: ${MAX_MESSAGE} letras como mucho.`)
	if (!(await store.take('message', room, MESSAGES_PER_ROOM, expiry(now)))) return refuse(429, 'Ya habéis enviado muchos mensajes desde esta sala.')
	await store.addMessage({ id, text, createdAt: now.toISOString() })
	return DONE
}

/** One plain address: no name, no list, nothing that could add a header or a second recipient */
function parseAddress(value: unknown): string | null {
	const address = typeof value === 'string' ? value.trim() : ''
	return address.length <= MAX_ADDRESS && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(address) ? address : null
}

/** A JPEG in base64, checked by its first bytes so the attachment is what its name says */
function parseJpeg(value: unknown): Uint8Array | null {
	if (typeof value !== 'string' || value.length > (MAX_IMAGE_BYTES * 4) / 3 + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null
	const bytes = Buffer.from(value, 'base64')
	return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null
}

const POSTER_TEXT = 'Aquí tenéis el póster de vuestra partida, listo para imprimir o para presumir en el grupo.'
const MERCH_TEXT = 'También habéis pedido nuestro merchandising de nicho: os escribiremos a esta dirección.'

/** `merch`: whether they ticked the box that asks for the merchandise. Without it the address is not kept. */
export async function emailPoster(store: SouvenirStore, send: SendPoster, room: string, input: unknown, now: Date): Promise<Result> {
	const body = (input ?? {}) as { email?: unknown; image?: unknown; merch?: unknown }
	const to = parseAddress(body.email)
	if (!to) return refuse(400, 'Esa dirección de correo no parece correcta.')
	const image = parseJpeg(body.image)
	if (!image) return refuse(400, 'Imagen no válida')
	if (!(await store.take('email', room, EMAILS_PER_ROOM, expiry(now)))) return refuse(429, 'Ya habéis enviado muchos correos desde esta sala.')
	const merch = body.merch === true
	await send({ to, subject: 'El póster de vuestra partida', text: merch ? `${POSTER_TEXT}\n\n${MERCH_TEXT}` : POSTER_TEXT, image })
	if (merch) await store.addMerchAddress(to.toLowerCase(), now.toISOString())
	return DONE
}
