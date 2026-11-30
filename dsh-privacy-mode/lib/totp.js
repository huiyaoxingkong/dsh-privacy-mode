/**
 * TOTP (RFC 6238) over a base32 secret, for "authenticator app" second factors.
 *
 * This module is a feasibility spike: it is deliberately dependency-free and holds no
 * state of its own, so the engine can call it from the unlock, recovery or "turn on"
 * paths without new services. Verification follows the rules an authenticator app's
 * code expects:
 *
 *  - the shared secret is base32 (case-insensitive, padding and spaces tolerated);
 *  - the counter is `floor(unixSeconds / 30)`, HMAC-SHA1, dynamic truncation;
 *  - a ±window step tolerance covers clock skew between phone and host;
 *  - a code is accepted once: the accepted step is remembered, so a shoulder-surfed
 *    code cannot be replayed within its own window.
 *
 * What this module does NOT do: keep the secret secret. A TOTP seed has to be readable
 * to compute the code, so it lives in the plugin state file beside the scrypt PIN —
 * anyone with the file can mint codes. That is a property of TOTP, not of this code,
 * and it is the main trade-off against the WebAuthn path (which stores only a public
 * key).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const DEFAULT_STEP_SECONDS = 30
const DEFAULT_DIGITS = 6
/** Apps and hosts disagree by a few seconds; one step either way is the usual fix. */
export const DEFAULT_WINDOW = 1

/**
 * Decode an RFC 4648 base32 secret.
 * @param {string} input secret as shown by an authenticator app
 * @returns {Buffer} raw key bytes
 */
export function decodeBase32(input) {
  const text = String(input ?? '').toUpperCase().replace(/[\s-]/gu, '').replace(/=+$/u, '')
  if (text === '') throw new Error('the secret is empty')
  let bits = 0
  let value = 0
  const out = []
  for (const character of text) {
    const index = BASE32_ALPHABET.indexOf(character)
    if (index < 0) throw new Error(`the secret contains "${character}", which is not base32`)
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out.push((value >>> bits) & 0xff)
    }
  }
  if (out.length === 0) throw new Error('the secret is too short')
  return Buffer.from(out)
}

/**
 * The code for one counter value.
 * @param {Buffer} key raw secret
 * @param {number} counter time step
 * @param {number} digits 6 or 8
 * @returns {string} zero-padded code
 */
export function hotp(key, counter, digits = DEFAULT_DIGITS) {
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', key).update(buffer).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff)
  return String(binary % 10 ** digits).padStart(digits, '0')
}

/**
 * The code an authenticator app shows right now.
 * @param {string} secret base32 secret
 * @param {object} [options] `atSeconds`, `stepSeconds`, `digits`
 * @returns {string} the current code
 */
export function totp(secret, { atSeconds = Math.floor(Date.now() / 1000), stepSeconds = DEFAULT_STEP_SECONDS, digits = DEFAULT_DIGITS } = {}) {
  const key = decodeBase32(secret)
  return hotp(key, Math.floor(atSeconds / stepSeconds), digits)
}

/**
 * Check a code, remembering the step that was accepted.
 *
 * @param {string} secret base32 secret
 * @param {string} code what the user typed
 * @param {object} [options] `atSeconds`, `stepSeconds`, `digits`, `window`, `lastStep`
 * @returns {{ ok: boolean, step?: number, reason?: string }}
 *   `step` is the accepted time step, which the caller must persist as `lastStep`.
 */
export function verifyTotp(secret, code, {
  atSeconds = Math.floor(Date.now() / 1000),
  stepSeconds = DEFAULT_STEP_SECONDS,
  digits = DEFAULT_DIGITS,
  window = DEFAULT_WINDOW,
  lastStep = null,
} = {}) {
  const text = String(code ?? '').replace(/\s/gu, '')
  if (!new RegExp(`^[0-9]{${digits}}$`, 'u').test(text)) return { ok: false, reason: 'malformed' }
  let key
  try {
    key = decodeBase32(secret)
  } catch (error) {
    return { ok: false, reason: `secret: ${error.message}` }
  }
  const current = Math.floor(atSeconds / stepSeconds)
  for (let delta = -window; delta <= window; delta += 1) {
    const step = current + delta
    if (step < 0) continue
    // Accepting a step already used would let a captured code work twice.
    if (lastStep !== null && step <= lastStep) continue
    const expected = Buffer.from(hotp(key, step, digits), 'utf8')
    const given = Buffer.from(text, 'utf8')
    if (expected.length === given.length && timingSafeEqual(expected, given)) {
      return { ok: true, step }
    }
  }
  return { ok: false, reason: lastStep !== null && current <= lastStep ? 'replayed' : 'mismatch' }
}

/**
 * The `otpauth://` URI an authenticator app imports (manual entry or QR).
 * @param {{ secret: string, account: string, issuer: string }} options labels to embed
 * @returns {string} otpauth URI
 */
export function otpauthUri({ secret, account, issuer, digits = DEFAULT_DIGITS, stepSeconds = DEFAULT_STEP_SECONDS }) {
  // Key Uri Format: `issuer:account` with the colon literal — apps split the label on it.
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`
  const query = new URLSearchParams({
    secret: String(secret).toUpperCase(),
    issuer,
    algorithm: 'SHA1',
    digits: String(digits),
    period: String(stepSeconds),
  })
  return `otpauth://totp/${label}?${query.toString()}`
}

/** A fresh 160-bit secret, base32, as apps expect. */
export function generateSecret(bytes = 20) {
  const raw = randomBytes(bytes)
  let bits = 0
  let value = 0
  let text = ''
  for (const byte of raw) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      text += BASE32_ALPHABET[(value >>> bits) & 0x1f]
    }
  }
  if (bits > 0) text += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f]
  return text
}
