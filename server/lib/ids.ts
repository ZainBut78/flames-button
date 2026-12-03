import { randomBytes, randomInt } from 'node:crypto'

/** Crockford base32 without I, L, O, U — easy to read out over the phone. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** Public order reference, e.g. "FB-7K3QX9". ~1 billion combinations; collisions are retried. */
export function newOrderNumber(): string {
  let s = ''
  for (let i = 0; i < 6; i++) s += ALPHABET[randomInt(ALPHABET.length)]
  return `FB-${s}`
}

/** Secret for guest tracking links: 32 random bytes, base64url (43 chars). */
export function newTrackingToken(): string {
  return randomBytes(32).toString('base64url')
}
