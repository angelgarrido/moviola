// A secret for one phone, sent on the channel every phone hears. On a «Dibújala» or «Mímica» turn the
// performer's phone needs the title and nobody else may see it, but the screen only has one topic to
// talk on (every phone subscribes to `state`). Each phone's id, though, only ever travels from that
// phone to the screen, on the `cmd` topic that only the screen may read (functions/src/topics.ts), and
// never goes into the snapshot. So the id is a secret the two already share: the screen encrypts the
// title with a key derived from it, and every phone tries; only the performer's opens it. No new topic,
// grant or token. Uses Web Crypto, which browsers offer only on HTTPS and localhost.
import type { PerformerSecret, Sealed } from './types'

const subtle = () => globalThis.crypto.subtle
const encoder = new TextEncoder()

/** AES-GCM's usual 96-bit nonce, fresh for every message */
const IV_BYTES = 12
/** Names the scheme in the key, so a key made for anything else never opens these */
const INFO = encoder.encode('moviola-seal-v1')

/** A key from the phone's id, salted with the room: the same phone in another room gets another key */
async function keyFor(room: string, pad: string) {
	const material = await subtle().importKey('raw', encoder.encode(pad), 'HKDF', false, ['deriveKey'])
	return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(room), info: INFO }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

export async function seal(room: string, pad: string, secret: PerformerSecret): Promise<Sealed> {
	const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES))
	const box = await subtle().encrypt({ name: 'AES-GCM', iv }, await keyFor(room, pad), encoder.encode(JSON.stringify(secret)))
	return { iv: toBase64(iv), box: toBase64(new Uint8Array(box)) }
}

/** The secret, when it was sealed for this phone in this room; null for anyone else's, or anything damaged */
export async function unseal(room: string, pad: string, sealed: Sealed | null | undefined): Promise<PerformerSecret | null> {
	if (!sealed || typeof sealed.iv !== 'string' || typeof sealed.box !== 'string') return null
	try {
		const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(sealed.iv) }, await keyFor(room, pad), fromBase64(sealed.box))
		const secret = JSON.parse(new TextDecoder().decode(plain))
		return Number.isInteger(secret?.turn) && typeof secret.title === 'string' ? secret : null
	} catch {
		return null // not this phone's: the authentication tag doesn't match
	}
}

/**
 * A new phone's id: 128 random bits, which nobody can guess. It used to be `Math.random`, which is
 * predictable; now it is also the key to the performer's title.
 */
export function newPadId(): string {
	return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
