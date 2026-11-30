/**
 * Feasibility checks for the authenticator-app (TOTP) path.
 *
 * The oracle is RFC 6238 / RFC 4226: if the host produces the published vectors, any
 * standards-compliant app (Google Authenticator, Microsoft Authenticator, 1Password,
 * Bitwarden, Aegis, …) shows the same code for the same secret and time.
 *
 * Run: node scripts/check-totp.mjs
 */
import assert from 'node:assert/strict'

import { decodeBase32, generateSecret, hotp, otpauthUri, totp, verifyTotp } from '../lib/totp.js'

let failures = 0
const results = []

function check(name, fn) {
  try {
    fn()
    results.push({ name, ok: true })
  } catch (error) {
    failures += 1
    results.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

// RFC 4226 appendix D: the ASCII secret "12345678901234567890".
const RFC_KEY_ASCII = '12345678901234567890'
const RFC_KEY_BASE32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

check('base32 decodes the RFC key', () => {
  assert.equal(decodeBase32(RFC_KEY_BASE32).toString('utf8'), RFC_KEY_ASCII)
  assert.equal(decodeBase32(RFC_KEY_BASE32.toLowerCase()).toString('utf8'), RFC_KEY_ASCII)
  assert.equal(decodeBase32('GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ').toString('utf8'), RFC_KEY_ASCII)
  assert.equal(decodeBase32(`${RFC_KEY_BASE32}====`).toString('utf8'), RFC_KEY_ASCII)
  assert.throws(() => decodeBase32('GEZD1NBV'), /not base32/u)
  assert.throws(() => decodeBase32(''), /empty/u)
})

check('HOTP matches RFC 4226 appendix D', () => {
  const key = decodeBase32(RFC_KEY_BASE32)
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489']
  expected.forEach((code, counter) => assert.equal(hotp(key, counter, 6), code, `counter ${counter}`))
})

check('TOTP matches RFC 6238 appendix B (SHA-1, 8 digits)', () => {
  const cases = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ]
  for (const [seconds, code] of cases) {
    assert.equal(totp(RFC_KEY_BASE32, { atSeconds: seconds, digits: 8 }), code, `t=${seconds}`)
  }
})

check('a six-digit code is the eight-digit code modulo 10^6', () => {
  for (const seconds of [59, 1111111109, 2000000000]) {
    const eight = totp(RFC_KEY_BASE32, { atSeconds: seconds, digits: 8 })
    const six = totp(RFC_KEY_BASE32, { atSeconds: seconds, digits: 6 })
    assert.equal(six, eight.slice(-6))
  }
})

check('verification accepts the current code and one step either side', () => {
  const at = 1_800_000_000
  const current = totp(RFC_KEY_BASE32, { atSeconds: at })
  assert.equal(verifyTotp(RFC_KEY_BASE32, current, { atSeconds: at }).ok, true)
  const previous = totp(RFC_KEY_BASE32, { atSeconds: at - 30 })
  const next = totp(RFC_KEY_BASE32, { atSeconds: at + 30 })
  assert.equal(verifyTotp(RFC_KEY_BASE32, previous, { atSeconds: at }).ok, true)
  assert.equal(verifyTotp(RFC_KEY_BASE32, next, { atSeconds: at }).ok, true)
  const distant = totp(RFC_KEY_BASE32, { atSeconds: at + 300 })
  assert.equal(verifyTotp(RFC_KEY_BASE32, distant, { atSeconds: at }).ok, false)
})

check('verification refuses a reused code inside its own window', () => {
  const at = 1_800_000_000
  const current = totp(RFC_KEY_BASE32, { atSeconds: at })
  const first = verifyTotp(RFC_KEY_BASE32, current, { atSeconds: at })
  assert.equal(first.ok, true)
  const again = verifyTotp(RFC_KEY_BASE32, current, { atSeconds: at, lastStep: first.step })
  assert.equal(again.ok, false)
  assert.equal(again.reason, 'replayed')
})

check('verification refuses malformed input without throwing', () => {
  assert.equal(verifyTotp(RFC_KEY_BASE32, '12345', {}).reason, 'malformed')
  assert.equal(verifyTotp(RFC_KEY_BASE32, 'abcdef', {}).reason, 'malformed')
  assert.equal(verifyTotp(RFC_KEY_BASE32, '', {}).reason, 'malformed')
  assert.match(String(verifyTotp('not-base32!', '123456', {}).reason), /secret/u)
})

check('a generated secret round-trips through base32 and the code', () => {
  for (let index = 0; index < 25; index += 1) {
    const secret = generateSecret()
    assert.match(secret, /^[A-Z2-7]+$/u)
    assert.equal(decodeBase32(secret).length, 20)
    const at = 1_700_000_000 + index * 7919
    const code = totp(secret, { atSeconds: at })
    assert.equal(verifyTotp(secret, code, { atSeconds: at }).ok, true, `secret ${secret}`)
  }
})

check('the otpauth URI carries the parameters an app needs', () => {
  const raw = otpauthUri({ secret: 'jbswy3dpehpk3pxp', account: 'dsh@localhost', issuer: 'DeepSeek Harness' })
  assert.ok(raw.startsWith('otpauth://totp/DeepSeek%20Harness:dsh%40localhost?'), raw)
  const uri = new URL(raw)
  assert.equal(uri.protocol, 'otpauth:')
  assert.equal(uri.host, 'totp')
  // The colon between issuer and account stays literal: apps split the label on it.
  assert.equal(uri.pathname, '/DeepSeek%20Harness:dsh%40localhost')
  assert.equal(uri.searchParams.get('secret'), 'JBSWY3DPEHPK3PXP')
  assert.equal(uri.searchParams.get('algorithm'), 'SHA1')
  assert.equal(uri.searchParams.get('digits'), '6')
  assert.equal(uri.searchParams.get('period'), '30')
  assert.equal(uri.searchParams.get('issuer'), 'DeepSeek Harness')
})

for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.ok ? '' : `\n      ${result.error}`}`)
}
console.log(`\n${results.length - failures}/${results.length} checks passed`)
process.exit(failures === 0 ? 0 : 1)
