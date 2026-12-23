/**
 * Cold-start and switch harness.
 *
 * It runs the real `lib/engine.js` against fake DSH services, in a throwaway
 * directory, and asserts the properties the acceptance list cares about that a live
 * profile cannot cheaply prove:
 *
 *  - a NORMAL profile keeps every marked-private bundle deselected and archives the
 *    sessions a marked workspace hides;
 *  - PRIVATE enables everything and restores exactly the sessions NORMAL archived;
 *  - a failing step rolls the whole switch back;
 *  - a cold start re-reads mode, markings and the PIN from disk, and relocks a
 *    PIN-guarded profile unless `keepPrivateAcrossRestart` says otherwise;
 *  - the PIN is stored as scrypt with a salt and never in plaintext anywhere;
 *  - the request path answers before a bundle toggle runs, one job at a time, and a
 *    toggle waits for the calling session's turn to end — the three properties that
 *    keep a switch from aborting the caller's own turn.
 *
 * Run: node scripts/selfcheck-coldstart.mjs
 */
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign as signData } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createEngine } from '../lib/engine.js'
import { guardSelfBundle } from '../lib/lock.js'
import { compareDshVersions, generationOf, classifyDshVersion, readInstalledDshVersion, STABLE_BUILDS } from '../lib/dsh-version.js'
import { PrivacyStore, verifyPin } from '../lib/store.js'
import { registerPrivacyTool } from '../tools.js'

const results = []
let failures = 0

function check(name, fn) {
  try {
    fn()
    results.push({ name, ok: true })
  } catch (error) {
    failures += 1
    results.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

async function checkAsync(name, fn) {
  try {
    await fn()
    results.push({ name, ok: true })
  } catch (error) {
    failures += 1
    results.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

function makeWorld({ failOnDisable = null, listDelayMs = 0, toggleDelayMs = 0 } = {}) {
  const bundles = new Map([
    ['beta-plugin', { name: 'beta-plugin', version: '1.0.0', enabled: true, installed: true, rows: [{}, {}] }],
    ['gamma-plugin', { name: 'gamma-plugin', version: '2.0.0', enabled: true, installed: true, rows: [{}] }],
    ['delta-plugin', { name: 'delta-plugin', version: '3.0.0', enabled: false, installed: true, rows: [{}] }],
    ['dsh-privacy-mode', { name: 'dsh-privacy-mode', version: '0.1.0', enabled: true, installed: true, rows: [{}] }],
  ])
  const calls = []
  let listBundlesCalls = 0
  const pluginManager = {
    async listBundles() {
      listBundlesCalls += 1
      if (listDelayMs > 0) await sleep(listDelayMs)
      return [...bundles.values()].map((bundle) => ({ ...bundle }))
    },
    async setBundleEnabled(name, enabled) {
      calls.push({ name, enabled, at: Date.now() })
      if (toggleDelayMs > 0) await sleep(toggleDelayMs)
      if (failOnDisable !== null && name === failOnDisable && enabled === false) {
        throw new Error(`injected failure disabling ${name}`)
      }
      const bundle = bundles.get(name)
      if (bundle === undefined) throw new Error(`unknown bundle ${name}`)
      bundle.enabled = enabled
      return { changed: true, application: 'applied', stage: 'enable', target: name, enabled }
    },
  }

  const workspaces = new Map([
    ['ws-public', { id: 'ws-public', path: '/tmp/public', title: 'Public', sessionIds: ['s-pub-1', 's-pub-2'] }],
    ['ws-private', { id: 'ws-private', path: '/tmp/private', title: 'Private', sessionIds: ['s-priv-1', 's-priv-2'] }],
  ])
  const archived = new Set(['s-user-archived'])
  const workspaceRegistry = {
    list() {
      return [...workspaces.values()].map((workspace) => ({ ...workspace, sessionIds: [...workspace.sessionIds] }))
    },
    get(id) {
      const workspace = workspaces.get(id)
      return workspace === undefined ? undefined : { ...workspace, sessionIds: [...workspace.sessionIds] }
    },
    get archivedSessionIds() {
      return [...archived]
    },
    async archiveSession(sessionId) {
      archived.add(sessionId)
    },
    async unarchiveSession(sessionId) {
      archived.delete(sessionId)
    },
  }

  const sessionQuery = {
    async readTitleSnapshots(ids) {
      return ids.map((id) => ({ sessionId: id, title: id }))
    },
  }

  return {
    pluginManager,
    workspaceRegistry,
    sessionQuery,
    bundles,
    archived,
    calls,
    get listBundlesCalls() {
      return listBundlesCalls
    },
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Wait for the engine's queue to drain; the routes answer before it does. */
async function settle(engine, timeoutMs = 8000) {
  const started = Date.now()
  for (;;) {
    const current = engine.job()
    const pending = current !== null && (current.status === 'queued' || current.status === 'running')
    if (!pending) return current
    if (Date.now() - started > timeoutMs) throw new Error('the switch job never settled')
    await sleep(20)
  }
}

/** A fake `agents` service: one session whose turn is open or closed on demand. */
function makeAgents() {
  const model = { open: false, live: true }
  return {
    model,
    service: {
      get() {
        return model.live ? { session: { id: 's-live' } } : undefined
      },
      turnBoundaryOf() {
        return { openTurnStartSeq: model.open ? 7 : null, lastTurn: model.open ? 1 : 0 }
      },
    },
  }
}

/* --------------------------------------------------------------------------
 * A WebAuthn authenticator, in about sixty lines.
 *
 * The Host verifier is the part that must be right, and it can be exercised
 * without a browser: generate an ES256 key, build the CBOR an authenticator would
 * send, and sign the assertion the way a platform authenticator signs it.
 * ------------------------------------------------------------------------ */

function b64u(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '')
}

/** CBOR map with one text key `authData` holding the authenticator data bytes. */
function attestationObject(authData) {
  const key = Buffer.from('authData', 'utf8')
  const length = authData.length
  const header = length < 24
    ? Buffer.from([0x40 | length])
    : length < 256
      ? Buffer.from([0x58, length])
      : Buffer.from([0x59, length >> 8, length & 0xff])
  return Buffer.concat([Buffer.from([0xa1, 0x60 | key.length]), key, header, authData])
}

/** COSE_Key for an ES256 P-256 public key, as an authenticator encodes it. */
function coseKey(jwk) {
  const x = Buffer.from(jwk.x.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  const y = Buffer.from(jwk.y.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  return Buffer.concat([
    Buffer.from([0xa5]),
    Buffer.from([0x01, 0x02]),
    Buffer.from([0x03, 0x26]),
    Buffer.from([0x20, 0x01]),
    Buffer.from([0x21, 0x58, x.length]), x,
    Buffer.from([0x22, 0x58, y.length]), y,
  ])
}

function registrationAuthData({ host, credentialId, jwk, userVerified = true }) {
  const rpIdHash = createHash('sha256').update(host).digest()
  const flags = Buffer.from([0x41 | (userVerified ? 0x04 : 0x00)])
  const signCount = Buffer.alloc(4)
  const aaguid = Buffer.alloc(16)
  const idLength = Buffer.alloc(2)
  idLength.writeUInt16BE(credentialId.length, 0)
  return Buffer.concat([rpIdHash, flags, signCount, aaguid, idLength, credentialId, coseKey(jwk)])
}

function assertionAuthData({ host, signCount = 1, userVerified = true }) {
  const rpIdHash = createHash('sha256').update(host).digest()
  const flags = Buffer.from([0x01 | (userVerified ? 0x04 : 0x00)])
  const counter = Buffer.alloc(4)
  counter.writeUInt32BE(signCount, 0)
  return Buffer.concat([rpIdHash, flags, counter])
}

/** Sign `authenticatorData || SHA-256(clientDataJSON)`, exactly as an authenticator does. */
function signAssertion({ privateKey, authenticatorData, clientDataJSON }) {
  const clientHash = createHash('sha256').update(Buffer.from(clientDataJSON, 'utf8')).digest()
  return signData('sha256', Buffer.concat([authenticatorData, clientHash]), { key: privateKey, dsaEncoding: 'der' })
}

function config(overrides = {}) {
  return {
    defaultMode: 'normal',
    requirePin: true,
    keepPrivateAcrossRestart: false,
    hideWorkspaceRows: true,
    adoptDefaultPreset: false,
    basePreset: 'standard',
    presets: { normal: 'privacy-normal', private: 'privacy-private' },
    ...overrides,
  }
}

function workspace() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsh-privacy-mode-'))
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

async function main() {
  // ---- 1. NORMAL deselects marked bundles and archives hidden sessions ----------
  const box1 = workspace()
  const world1 = makeWorld()
  const store1 = new PrivacyStore({ dir: box1.dir, defaultMode: 'normal' })
  const engine1 = createEngine({ store: store1, config: config(), services: world1 })

  engine1.mark('bundle', 'beta-plugin', 'private')
  engine1.mark('workspace', 'ws-private', 'private')
  engine1.mark('session', 's-pub-2', 'private')
  const normalReport = await engine1.reconcile({ actor: 'harness', reason: 'boot' })

  await checkAsync('NORMAL: marked bundle is deselected', async () => {
    assert.equal(normalReport.ok, true, JSON.stringify(normalReport.problems))
    assert.equal(world1.bundles.get('beta-plugin').enabled, false)
    assert.equal(world1.bundles.get('gamma-plugin').enabled, true)
  })
  await checkAsync('NORMAL: marked workspace and session are archived', async () => {
    assert.deepEqual([...world1.archived].sort(), ['s-priv-1', 's-priv-2', 's-pub-2', 's-user-archived'])
    const state = store1.read()
    assert.equal(state.archived.length, 3)
  })
  await checkAsync('NORMAL: a session the user archived by hand is not claimed', async () => {
    const state = store1.read()
    assert.equal(state.archived.some((record) => record.sessionId === 's-user-archived'), false)
  })
  await checkAsync('NORMAL: a bundle the user turned off is left alone', async () => {
    assert.equal(world1.bundles.get('delta-plugin').enabled, false)
    assert.deepEqual(store1.read().disabledByMode, ['beta-plugin'])
  })

  // ---- 2. PRIVATE is a superset and restores exactly what NORMAL hid -----------
  const switchPrivate = await engine1.switchTo('private', { actor: 'harness' })
  await checkAsync('PRIVATE: every bundle is enabled again', async () => {
    assert.equal(switchPrivate.ok, true, JSON.stringify(switchPrivate.problems))
    assert.equal(world1.bundles.get('beta-plugin').enabled, true)
  })
  await checkAsync('PRIVATE: only the sessions NORMAL archived are unarchived', async () => {
    assert.deepEqual([...world1.archived], ['s-user-archived'])
    assert.equal(store1.read().archived.length, 0)
    assert.equal(store1.read().mode, 'private')
  })

  const switchNormal = await engine1.switchTo('normal', { actor: 'harness' })
  await checkAsync('back to NORMAL: the same sessions are archived again', async () => {
    assert.equal(switchNormal.ok, true, JSON.stringify(switchNormal.problems))
    assert.deepEqual([...world1.archived].sort(), ['s-priv-1', 's-priv-2', 's-pub-2', 's-user-archived'])
  })
  await checkAsync('the switch never marked our own bundle private', async () => {
    assert.equal(world1.bundles.get('dsh-privacy-mode').enabled, true)
    assert.equal(store1.read().privateBundles.includes('dsh-privacy-mode'), false)
  })
  box1.cleanup()

  // ---- 2b. Dropping a marking gives the session back; a user archive stays --------
  const box4 = workspace()
  const world4 = makeWorld()
  world4.archived.add('s-priv-2') // the user archived this one by hand before we ran
  const store4 = new PrivacyStore({ dir: box4.dir, defaultMode: 'normal' })
  const engine4 = createEngine({ store: store4, config: config(), services: world4 })
  engine4.mark('workspace', 'ws-private', 'private')
  const firstPass = await engine4.reconcile({ actor: 'harness', reason: 'boot' })
  await checkAsync('marking a workspace archives only what it must', async () => {
    assert.equal(firstPass.ok, true, JSON.stringify(firstPass.problems))
    assert.deepEqual([...world4.archived].sort(), ['s-priv-1', 's-priv-2', 's-user-archived'])
  })
  engine4.mark('workspace', 'ws-private', 'public')
  const restored = await engine4.reconcile({ actor: 'harness', reason: 'mark' })
  await checkAsync('dropping the marking in NORMAL unarchives the session we archived', async () => {
    assert.equal(restored.ok, true, JSON.stringify(restored.problems))
    assert.deepEqual([...world4.archived].sort(), ['s-priv-2', 's-user-archived'])
    assert.equal(store4.read().archived.length, 0)
  })
  store4.write({ ...store4.read(), mode: 'private' })
  await engine4.reconcile({ actor: 'harness', reason: 'switch-private' })
  await checkAsync('PRIVATE never unarchives a session the user archived', async () => {
    assert.deepEqual([...world4.archived].sort(), ['s-priv-2', 's-user-archived'])
  })
  box4.cleanup()

  // ---- 3. A failing step rolls the switch back --------------------------------
  const box2 = workspace()
  const world2 = makeWorld({ failOnDisable: 'gamma-plugin' })
  const store2 = new PrivacyStore({ dir: box2.dir, defaultMode: 'private' })
  const engine2 = createEngine({ store: store2, config: config(), services: world2 })
  engine2.mark('bundle', 'gamma-plugin', 'private')
  store2.write({ ...store2.read(), mode: 'private' })
  const rollback = await engine2.switchTo('normal', { actor: 'harness' })
  await checkAsync('a failing disable rolls the switch back', async () => {
    assert.equal(rollback.ok, false)
    assert.equal(rollback.rolledBack, true)
    assert.equal(world2.bundles.get('beta-plugin').enabled, true, 'first disable was undone')
    assert.equal(store2.read().mode, 'private', 'mode is unchanged after a rollback')
  })
  await checkAsync('a failed switch is recorded in the audit log', async () => {
    const entries = store2.auditTail(10)
    assert.equal(entries.some((entry) => entry.action === 'switch-normal-failed'), true)
  })
  box2.cleanup()

  // ---- 4. The PIN -------------------------------------------------------------
  const box3 = workspace()
  const world3 = makeWorld()
  const store3 = new PrivacyStore({ dir: box3.dir, defaultMode: 'normal' })
  const engine3 = createEngine({ store: store3, config: config(), services: world3 })
  const tooShort = engine3.setPin('abc')
  const set = engine3.setPin('4821')
  const wrong = await engine3.switchTo('private', { pin: '0000', actor: 'harness' })
  const modeAfterWrong = store3.read().mode
  const right = await engine3.switchTo('private', { pin: '4821', actor: 'harness' })

  check('PIN: a short PIN is refused', () => assert.equal(tooShort.ok, false))
  check('PIN: stored as scrypt with a salt', () => {
    assert.equal(set.ok, true)
    const pin = store3.read().pin
    assert.equal(pin.algo, 'scrypt')
    assert.equal(typeof pin.salt, 'string')
    assert.equal(pin.salt.length, 32)
    assert.equal(pin.hash.length, 64)
  })
  await checkAsync('PIN: a wrong PIN is refused and the mode does not move', async () => {
    assert.equal(wrong.ok, false)
    assert.equal(wrong.error, 'pin-mismatch')
    assert.equal(modeAfterWrong, 'normal')
  })
  await checkAsync('PIN: the right PIN enters PRIVATE', async () => {
    assert.equal(right.ok, true, JSON.stringify(right))
    assert.equal(store3.read().mode, 'private')
  })
  check('PIN: no plaintext PIN anywhere on disk', () => {
    const state = readFileSync(store3.statePath, 'utf8')
    const audit = existsSync(store3.auditPath) ? readFileSync(store3.auditPath, 'utf8') : ''
    assert.equal(state.includes('4821'), false)
    assert.equal(audit.includes('4821'), false)
  })

  // ---- 5. Cold start ----------------------------------------------------------
  const coldEngine = createEngine({ store: new PrivacyStore({ dir: box3.dir, defaultMode: 'normal' }), config: config(), services: world3 })
  const boot = await coldEngine.bootstrap()
  await checkAsync('cold start: a PIN-guarded PRIVATE profile relocks to NORMAL', async () => {
    assert.equal(boot.ok, true, JSON.stringify(boot.problems))
    assert.equal(coldEngine.state().mode, 'normal')
    assert.equal(world3.bundles.get('beta-plugin').enabled, true)
  })
  check('cold start: markings and PIN survive', () => {
    const state = coldEngine.state()
    assert.equal(state.pin !== null, true)
    assert.equal(Array.isArray(state.privateBundles), true)
  })
  check('cold start: the relock is audited', () => {
    const entries = coldEngine.auditTail(20)
    assert.equal(entries.some((entry) => entry.action === 'boot-relock'), true)
  })

  const keepBox = workspace()
  const keepWorld = makeWorld()
  const keepStore = new PrivacyStore({ dir: keepBox.dir, defaultMode: 'normal' })
  const keepEngine = createEngine({ store: keepStore, config: config({ keepPrivateAcrossRestart: true }), services: keepWorld })
  keepEngine.setPin('4821')
  keepStore.write({ ...keepStore.read(), mode: 'private' })
  const keepBoot = await keepEngine.bootstrap()
  await checkAsync('cold start: keepPrivateAcrossRestart keeps PRIVATE', async () => {
    assert.equal(keepBoot.ok, true, JSON.stringify(keepBoot.problems))
    assert.equal(keepEngine.state().mode, 'private')
  })

  // ---- 6. Snapshot shape ------------------------------------------------------
  const snapshot = await keepEngine.snapshot({ wait: true })
  check('snapshot: classifications and sets are present', () => {
    assert.equal(typeof snapshot.mode, 'string')
    assert.equal(Array.isArray(snapshot.bundles), true)
    assert.equal(snapshot.bundles.some((bundle) => bundle.classification === 'public'), true)
    assert.equal(typeof snapshot.auditPath, 'string')
    assert.equal(JSON.stringify(snapshot).includes('4821'), false)
  })
  box3.cleanup()
  keepBox.cleanup()

  // ---- 7. The request path never waits for a profile recomposition ------------
  // Regression guard for the aborts: a bundle toggle recomposes the profile and
  // disposes live agents, so the HTTP surface answers `accepted` and the poll reads
  // the result. Nothing on the request path may await `setBundleEnabled`.
  const box5 = workspace()
  const world5 = makeWorld()
  const store5 = new PrivacyStore({ dir: box5.dir, defaultMode: 'normal' })
  const engine5 = createEngine({ store: store5, config: config(), services: world5 })
  engine5.mark('bundle', 'beta-plugin', 'private')

  const listingBefore = world5.listBundlesCalls
  const ack = engine5.requestReconcile({ reason: 'mark' })
  check('a marking is accepted before any bundle is toggled', () => {
    assert.equal(ack.accepted, true)
    assert.equal(world5.calls.length, 0, 'no bundle was toggled on the request path')
  })
  const settled5 = await settle(engine5)
  await checkAsync('the accepted marking still applies', async () => {
    assert.equal(settled5.status, 'done')
    assert.equal(world5.bundles.get('beta-plugin').enabled, false)
  })
  check('one listBundles per reconcile, not two', () => {
    assert.equal(world5.listBundlesCalls - listingBefore, 1)
  })
  const warm = await engine5.snapshot()
  check('the poll is answered from cache and reports the job', () => {
    assert.equal(warm.bundlesReady, true)
    assert.equal(warm.bundles.length, 4)
    assert.equal(warm.job.status, 'done')
    assert.equal(typeof warm.job.finishedAt, 'number')
  })
  box5.cleanup()

  // ---- 7b. One job at a time, and the answer comes before the work ------------
  const box6 = workspace()
  const world6 = makeWorld({ toggleDelayMs: 200 })
  const store6 = new PrivacyStore({ dir: box6.dir, defaultMode: 'normal' })
  const engine6 = createEngine({ store: store6, config: config(), services: world6 })
  engine6.mark('bundle', 'gamma-plugin', 'private')
  const first = engine6.requestReconcile({ reason: 'mark' })
  const second = engine6.requestSwitch('private')
  await settle(engine6)
  check('a second request queues behind the running one instead of dead-ending', () => {
    assert.equal(first.accepted, true)
    assert.equal(second.ok, true, JSON.stringify(second))
    assert.equal(second.queued, true)
  })
  await checkAsync('the queued switch still runs', async () => {
    assert.equal(store6.read().mode, 'private')
  })
  box6.cleanup()

  const box7 = workspace()
  const world7 = makeWorld({ toggleDelayMs: 120 })
  const store7 = new PrivacyStore({ dir: box7.dir, defaultMode: 'normal' })
  const engine7 = createEngine({ store: store7, config: config(), services: world7 })
  const answeredAt = Date.now()
  const ackSwitch = engine7.requestSwitch('private')
  const answerMs = Date.now() - answeredAt
  check('a switch answers before the recomposition runs', () => {
    assert.equal(ackSwitch.accepted, true)
    assert.ok(answerMs < 50, `answered in ${answerMs}ms`)
  })
  const done7 = await settle(engine7)
  await checkAsync('the accepted switch finished with a mode and timings', async () => {
    assert.equal(done7.status, 'done')
    assert.equal(store7.read().mode, 'private')
    assert.equal(Array.isArray(done7.timings), true)
  })
  box7.cleanup()

  // ---- 7c. A toggle waits for the calling session's turn to end ---------------
  const box8 = workspace()
  const world8 = makeWorld()
  const agents = makeAgents()
  agents.model.open = true
  const store8 = new PrivacyStore({ dir: box8.dir, defaultMode: 'normal' })
  const engine8 = createEngine({ store: store8, config: config(), services: { ...world8, agents: agents.service } })
  engine8.mark('bundle', 'beta-plugin', 'private')
  const idleStartedAt = Date.now()
  const pendingIdle = engine8.reconcile({ sessionId: 's-live', reason: 'mark' })
  setTimeout(() => { agents.model.open = false }, 260)
  const idleReport = await pendingIdle
  const idleWaited = Date.now() - idleStartedAt
  await checkAsync('a toggle waits for the calling session to go idle', async () => {
    assert.equal(idleReport.ok, true, JSON.stringify(idleReport.problems))
    assert.ok(idleWaited >= 240, `only waited ${idleWaited}ms`)
    assert.equal(world8.calls.length, 1)
    assert.ok(world8.calls[0].at - idleStartedAt >= 240, 'the toggle ran while the turn was open')
    assert.equal(idleReport.timings.some((step) => step.step === 'await-idle'), true)
  })
  box8.cleanup()

  // ---- 8. First-run password rule and the fingerprint unlock ------------------
  const box9 = workspace()
  const world9 = makeWorld()
  const store9 = new PrivacyStore({ dir: box9.dir, defaultMode: 'normal' })
  const engine9 = createEngine({ store: store9, config: config(), services: world9 })

  const mismatched = engine9.setPin('1234', { confirm: '1235' })
  check('PIN: the two entries must match', () => {
    assert.equal(mismatched.ok, false)
    assert.equal(mismatched.error, 'pin-confirm-mismatch')
    assert.equal(store9.read().pin, null, 'a mismatched setup stores nothing')
  })
  const confirmed = engine9.setPin('1234', { confirm: '1234' })
  check('PIN: two identical entries are stored', () => {
    assert.equal(confirmed.ok, true)
    assert.equal(typeof store9.read().pin.hash, 'string')
  })

  const host = 'localhost'
  const origin = `http://${host}:59806`
  const credentialId = Buffer.from('credential-1', 'utf8')
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = publicKey.export({ format: 'jwk' })

  const beginReg = engine9.beginRegistration()
  const registration = engine9.finishRegistration({
    challenge: beginReg.challenge,
    clientDataJSON: b64u(JSON.stringify({ type: 'webauthn.create', challenge: beginReg.challenge, origin })),
    attestationObject: b64u(attestationObject(registrationAuthData({ host, credentialId, jwk }))),
    host,
  })
  check('fingerprint: a registration is verified and stored', () => {
    assert.equal(registration.ok, true, JSON.stringify(registration))
    const stored = store9.read().credential
    assert.equal(typeof stored.id, 'string')
    assert.equal(stored.id, b64u(credentialId))
    assert.equal(stored.publicKey.kty, 'EC')
  })
  check('fingerprint: only the public key reaches the state file', () => {
    const text = readFileSync(store9.statePath, 'utf8')
    assert.equal(text.includes(String(jwk.d ?? 'no-private-part')), false)
  })

  const beginAssert = engine9.beginAssertion()
  const assertClientData = JSON.stringify({ type: 'webauthn.get', challenge: beginAssert.challenge, origin })
  const authData = assertionAuthData({ host, signCount: 1 })
  const signature = signAssertion({ privateKey, authenticatorData: authData, clientDataJSON: assertClientData })
  const unlocked = engine9.finishAssertion({
    challenge: beginAssert.challenge,
    clientDataJSON: b64u(assertClientData),
    authenticatorData: b64u(authData),
    signature: b64u(signature),
    host,
  })
  await settle(engine9)
  await checkAsync('fingerprint: a valid assertion unlocks and switches to PRIVATE', async () => {
    assert.equal(unlocked.ok, true, JSON.stringify(unlocked))
    assert.equal(unlocked.accepted, true)
    assert.equal(store9.read().mode, 'private', 'PRIVATE is reached without typing the PIN')
  })

  const replay = engine9.finishAssertion({
    challenge: beginAssert.challenge,
    clientDataJSON: b64u(assertClientData),
    authenticatorData: b64u(authData),
    signature: b64u(signature),
    host,
  })
  check('fingerprint: a challenge cannot be replayed', () => {
    assert.equal(replay.ok, false)
    assert.equal(replay.error, 'challenge-expired')
  })

  const forged = (() => {
    const begin = engine9.beginAssertion()
    const clientData = JSON.stringify({ type: 'webauthn.get', challenge: begin.challenge, origin })
    const data = assertionAuthData({ host })
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey
    return engine9.finishAssertion({
      challenge: begin.challenge,
      clientDataJSON: b64u(clientData),
      authenticatorData: b64u(data),
      signature: b64u(signAssertion({ privateKey: other, authenticatorData: data, clientDataJSON: clientData })),
      host,
    })
  })()
  check('fingerprint: a forged signature is refused', () => {
    assert.equal(forged.ok, false)
    assert.match(String(forged.error), /does not verify/u)
  })

  const unverified = (() => {
    const begin = engine9.beginAssertion()
    const clientData = JSON.stringify({ type: 'webauthn.get', challenge: begin.challenge, origin })
    const data = assertionAuthData({ host, userVerified: false })
    return engine9.finishAssertion({
      challenge: begin.challenge,
      clientDataJSON: b64u(clientData),
      authenticatorData: b64u(data),
      signature: b64u(signAssertion({ privateKey, authenticatorData: data, clientDataJSON: clientData })),
      host,
    })
  })()
  check('fingerprint: an assertion without user verification is refused', () => {
    assert.equal(unverified.ok, false)
    assert.match(String(unverified.error), /did not verify the user/u)
  })

  const foreignOrigin = (() => {
    const begin = engine9.beginAssertion()
    const clientData = JSON.stringify({ type: 'webauthn.get', challenge: begin.challenge, origin: 'http://evil.example:59806' })
    const data = assertionAuthData({ host })
    return engine9.finishAssertion({
      challenge: begin.challenge,
      clientDataJSON: b64u(clientData),
      authenticatorData: b64u(data),
      signature: b64u(signAssertion({ privateKey, authenticatorData: data, clientDataJSON: clientData })),
      host,
    })
  })()
  check('fingerprint: an assertion from another origin is refused', () => {
    assert.equal(foreignOrigin.ok, false)
    assert.match(String(foreignOrigin.error), /evil\.example/u)
  })

  const cleared = engine9.clearCredential()
  check('fingerprint: the credential can be removed', () => {
    assert.equal(cleared.ok, true)
    assert.equal(store9.read().credential, null)
  })
  box9.cleanup()

  // ---- 9. Password recovery through the platform authenticator ----------------
  const box10 = workspace()
  const world10 = makeWorld()
  const store10 = new PrivacyStore({ dir: box10.dir, defaultMode: 'normal' })
  const engine10 = createEngine({ store: store10, config: config(), services: world10 })
  engine10.setPin('1111', { confirm: '1111' })

  const key10 = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk10 = key10.publicKey.export({ format: 'jwk' })
  const beginReg10 = engine10.beginRegistration()
  engine10.finishRegistration({
    challenge: beginReg10.challenge,
    clientDataJSON: b64u(JSON.stringify({ type: 'webauthn.create', challenge: beginReg10.challenge, origin })),
    attestationObject: b64u(attestationObject(registrationAuthData({ host, credentialId: Buffer.from('cred-2'), jwk: jwk10 }))),
    host,
  })

  const beginRecover = engine10.beginAssertion()
  const recoverClientData = JSON.stringify({ type: 'webauthn.get', challenge: beginRecover.challenge, origin })
  const recoverData = assertionAuthData({ host, signCount: 2 })
  const recovered = engine10.finishAssertion({
    challenge: beginRecover.challenge,
    clientDataJSON: b64u(recoverClientData),
    authenticatorData: b64u(recoverData),
    signature: b64u(signAssertion({ privateKey: key10.privateKey, authenticatorData: recoverData, clientDataJSON: recoverClientData })),
    host,
    purpose: 'recover',
  })

  // Turning the verifier on runs the same assertion with purpose 'verify': it proves
  // the system dialog answered, and must neither switch the mode nor mint a token.
  const beginVerify = engine10.beginAssertion()
  const verifyClientData = JSON.stringify({ type: 'webauthn.get', challenge: beginVerify.challenge, origin })
  const verifyData = assertionAuthData({ host, signCount: 3 })
  const verified = engine10.finishAssertion({
    challenge: beginVerify.challenge,
    clientDataJSON: b64u(verifyClientData),
    authenticatorData: b64u(verifyData),
    signature: b64u(signAssertion({ privateKey: key10.privateKey, authenticatorData: verifyData, clientDataJSON: verifyClientData })),
    host,
    purpose: 'verify',
  })
  check('verify: turning it on proves the system dialog works', () => {
    assert.equal(verified.ok, true, JSON.stringify(verified))
    assert.equal(verified.verified, true)
    assert.equal(verified.recovery, undefined, 'a verification is not a recovery')
    assert.equal(store10.read().mode, 'normal', 'a verification never switches the mode')
    assert.equal(store10.read().credential.signCount, 3)
  })
  check('recovery: a verified gesture returns a one-time token and does not switch', () => {
    assert.equal(recovered.ok, true, JSON.stringify(recovered))
    assert.equal(typeof recovered.recovery, 'string')
    assert.equal(store10.read().mode, 'normal')
  })
  const rejectedReset = engine10.setPin('1', { recovery: recovered.recovery })
  check('recovery: an invalid request does not burn the token', () => {
    assert.equal(rejectedReset.ok, false)
    assert.equal(rejectedReset.error, 'pin-too-short')
  })
  const reset = engine10.setPin('2222', { confirm: '2222', recovery: recovered.recovery })
  check('recovery: the token replaces the forgotten password', () => {
    assert.equal(reset.ok, true)
    assert.equal(reset.recovered, true)
  })
  const replayRecovery = engine10.setPin('3333', { confirm: '3333', recovery: recovered.recovery })
  check('recovery: the token is single use', () => {
    assert.equal(replayRecovery.ok, false)
    assert.equal(replayRecovery.error, 'current-pin-mismatch')
  })
  check('recovery: the old password no longer works', () => {
    assert.equal(verifyPin('1111', store10.read().pin), false)
  })
  box10.cleanup()

  // ---- 10. An install belongs to the mode it happened in ----------------------
  const box11 = workspace()
  const world11 = makeWorld()
  const store11 = new PrivacyStore({ dir: box11.dir, defaultMode: 'normal' })
  const engine11 = createEngine({ store: store11, config: config(), services: world11 })

  const inNormal = engine11.classifyInstalled('fresh-in-normal')
  check('install: in NORMAL a new bundle is an ordinary one', () => {
    assert.equal(inNormal.ok, true)
    assert.equal(inNormal.classification, 'public')
    assert.equal(store11.read().publicBundles.includes('fresh-in-normal'), true)
  })
  await engine11.requestSwitch('private')
  await settle(engine11)
  const inPrivate = engine11.classifyInstalled('fresh-in-private')
  check('install: in PRIVATE a new bundle is a private one', () => {
    assert.equal(inPrivate.ok, true)
    assert.equal(inPrivate.classification, 'private')
    assert.equal(store11.read().privateBundles.includes('fresh-in-private'), true)
  })
  check('install: this bundle never classifies itself', () => {
    assert.equal(engine11.classifyInstalled('dsh-privacy-mode').ok, false)
  })
  box11.cleanup()

  // ---- 11. The privacy_mode tool follows the mode, not a preset ----------------
  // A conversation keeps the preset it was composed with, so a preset-only row could
  // never reach the session the user is talking to. This mirrors what index.js wires:
  // register on entry, dispose on exit.
  const box12 = workspace()
  const world12 = makeWorld()
  const store12 = new PrivacyStore({ dir: box12.dir, defaultMode: 'normal' })
  const engine12 = createEngine({ store: store12, config: config(), services: world12 })
  const registered = []
  const toolsService = {
    register(definition) {
      registered.push(definition.name)
      return () => {
        const index = registered.indexOf(definition.name)
        if (index >= 0) registered.splice(index, 1)
      }
    },
  }
  let disposeTool = null
  const off = engine12.subscribeMode((mode) => {
    if (mode === 'private') {
      if (disposeTool === null) disposeTool = registerPrivacyTool({ tools: toolsService, dataDir: box12.dir })
      return
    }
    if (disposeTool !== null) {
      disposeTool()
      disposeTool = null
    }
  })
  check('tool: absent from a NORMAL catalog', () => {
    assert.deepEqual(registered, [])
  })
  await engine12.switchTo('private')
  await checkAsync('tool: present once the mode is PRIVATE', async () => {
    assert.deepEqual(registered, ['privacy_mode'])
  })
  await engine12.switchTo('normal')
  await checkAsync('tool: disposed again after leaving PRIVATE', async () => {
    assert.deepEqual(registered, [])
  })
  off()
  box12.cleanup()

  // ---- 12. Bulk classification is one write, one audit, one reconcile ---------
  const box13 = workspace()
  const world13 = makeWorld()
  const store13 = new PrivacyStore({ dir: box13.dir, defaultMode: 'private' })
  const engine13 = createEngine({ store: store13, config: config(), services: world13 })
  const bulkReport = engine13.markMany([
    { kind: 'bundle', id: 'beta-plugin', classification: 'private' },
    { kind: 'bundle', id: 'gamma-plugin', classification: 'private' },
    { kind: 'bundle', id: 'dsh-privacy-mode', classification: 'private' },
    { kind: 'workspace', id: 'ws-private', classification: 'public' },
  ])
  check('bulk: one call applies every item it can', () => {
    assert.equal(bulkReport.ok, true, JSON.stringify(bulkReport))
    assert.equal(bulkReport.applied, 3, 'the bundle itself is never classified')
    assert.deepEqual([...store13.read().privateBundles].sort(), ['beta-plugin', 'gamma-plugin'])
    assert.deepEqual(store13.read().publicWorkspaces, ['ws-private'])
  })
  check('bulk: the audit carries one entry for the batch', () => {
    const entries = store13.auditTail(10)
    assert.equal(entries.filter((entry) => entry.action === 'mark-bulk').length, 1)
  })
  check('bulk: an empty request is refused', () => {
    assert.equal(engine13.markMany([]).ok, false)
  })
  box13.cleanup()

  // ---- 13. A failed job never latches the door shut ---------------------------
  // The old switch kept a `busy` flag that a job whose promise was orphaned by a
  // recomposition could leave set forever, refusing every later switch. A failed job
  // must instead leave the next one free to run.
  const box14 = workspace()
  const world14 = makeWorld({ failOnDisable: 'gamma-plugin' })
  const store14 = new PrivacyStore({ dir: box14.dir, defaultMode: 'private' })
  const engine14 = createEngine({ store: store14, config: config(), services: world14 })
  engine14.mark('bundle', 'gamma-plugin', 'private')
  store14.write({ ...store14.read(), mode: 'private' })
  const failed = await engine14.switchTo('normal', { actor: 'harness' })
  await checkAsync('a failed switch does not block the next one', async () => {
    assert.equal(failed.ok, false)
    // Same state directory, healthy services: the next attempt must simply work.
    const engineRetry = createEngine({ store: store14, config: config(), services: makeWorld() })
    const retry = await engineRetry.switchTo('normal', { actor: 'harness' })
    assert.equal(retry.ok, true, JSON.stringify(retry.problems))
    assert.equal(store14.read().mode, 'normal')
  })
  box14.cleanup()

  // ---- 14. An abandoned job cannot overwrite the job that replaced it ----------
  const box15 = workspace()
  const world15 = makeWorld()
  const toggle = world15.pluginManager.setBundleEnabled.bind(world15.pluginManager)
  const hung = { release: null }
  let hangOnce = true
  world15.pluginManager.setBundleEnabled = (name, enabled) => {
    if (hangOnce && name === 'beta-plugin') {
      hangOnce = false
      return new Promise((resolve) => { hung.release = () => { toggle(name, enabled).then(resolve) } })
    }
    return toggle(name, enabled)
  }
  const store15 = new PrivacyStore({ dir: box15.dir, defaultMode: 'normal' })
  const engine15 = createEngine({ store: store15, config: config({ staleJobMs: 40 }), services: world15 })
  engine15.mark('bundle', 'beta-plugin', 'private')
  engine15.requestReconcile({ reason: 'mark' })
  await sleep(70)
  const replaced = engine15.requestSwitch('private')
  await sleep(30)
  if (typeof hung.release === 'function') hung.release()
  await settle(engine15, 6000)
  check('a late abandoned job cannot overwrite the current one', () => {
    assert.equal(replaced.accepted, true)
    const current = engine15.job()
    assert.equal(current.kind, 'switch-private', `current job is ${current.kind}`)
    assert.equal(current.status, 'done', `current job is ${current.status}`)
  })
  box15.cleanup()

  // ---- 16. the operating system's own dialog --------------------------------
  // The engine takes the verifier as a dependency so this section never touches the
  // real Hello dialog; it asserts the wiring, the purposes and the refusal path.
  const world16 = makeWorld()
  const box16 = workspace()
  const store16 = new PrivacyStore({ dir: box16.dir, defaultMode: 'normal' })
  let nativeVerdict = { ok: true }
  const nativeCalls = []
  const nativeFake = {
    platform: 'win32',
    label: 'Windows Hello',
    status: async () => ({ platform: 'win32', label: 'Windows Hello', available: true, reason: 'available' }),
    verify: async (message) => {
      nativeCalls.push(message)
      return nativeVerdict
    },
  }
  const engine16 = createEngine({ store: store16, config: config(), services: world16, native: nativeFake })
  const probed = await engine16.probeNative()
  check('native: the host reports the system dialog it can raise', () => {
    assert.equal(probed.available, true, JSON.stringify(probed))
    assert.equal(probed.label, 'Windows Hello')
    assert.equal(engine16.nativeStatus().available, true)
  })

  const nativeVerify = await engine16.finishNative({ purpose: 'verify' })
  check('native: a verdict can prove the dialog works without switching', () => {
    assert.equal(nativeVerify.ok, true, JSON.stringify(nativeVerify))
    assert.equal(nativeVerify.verified, true)
    assert.equal(store16.read().mode, 'normal')
    assert.equal(store16.read().credential, null, 'the native dialog stores no credential')
  })

  nativeVerdict = { ok: false, reason: 'cancelled' }
  const nativeRefused = await engine16.finishNative({ purpose: 'verify' })
  check('native: a cancelled dialog unlocks nothing', () => {
    assert.equal(nativeRefused.ok, false)
    assert.equal(nativeRefused.error, 'native-cancelled')
    assert.equal(engine16.state().mode, 'normal')
  })

  nativeVerdict = { ok: true }
  const nativeRecover = await engine16.finishNative({ purpose: 'recover' })
  check('native: a verified dialog can issue a recovery token', () => {
    assert.equal(nativeRecover.ok, true, JSON.stringify(nativeRecover))
    assert.equal(typeof nativeRecover.recovery, 'string')
  })

  const noNative = createEngine({ store: store16, config: config(), services: world16 })
  const missing = await noNative.finishNative({ purpose: 'verify' })
  const missingProbe = await noNative.probeNative()
  check('native: without a verifier the feature reports unavailable', () => {
    assert.equal(missing.ok, false)
    assert.equal(missing.error, 'native-unavailable')
    assert.equal(missingProbe.available, false)
    assert.equal(missingProbe.reason, 'unsupported')
  })
  box16.cleanup()

  // ---- 17. boot keeps trying, and says so when it cannot --------------------
  // A single failed disable used to leave a private bundle enabled in NORMAL.
  const flakyWorld = makeWorld()
  const flakyBox = workspace()
  const flakyStore = new PrivacyStore({ dir: flakyBox.dir, defaultMode: 'normal' })
  const flakyEngine = createEngine({ store: flakyStore, config: config(), services: flakyWorld })
  flakyEngine.mark('bundle', 'beta-plugin', 'private')
  let failuresLeft = 2
  const honestToggle = flakyWorld.pluginManager.setBundleEnabled.bind(flakyWorld.pluginManager)
  flakyWorld.pluginManager.setBundleEnabled = (name, enabled) => {
    if (name === 'beta-plugin' && enabled === false && failuresLeft > 0) {
      failuresLeft -= 1
      throw new Error('injected transient failure')
    }
    return honestToggle(name, enabled)
  }
  // The bundle starts enabled because the store says NORMAL and the profile kept it.
  await flakyEngine.bootstrap()
  check('boot retries a failed disable instead of leaking the bundle', () => {
    assert.equal(failuresLeft, 0, 'the retries should have burned both failures')
    assert.equal(flakyWorld.bundles.get('beta-plugin').enabled, false, 'the private bundle is still enabled')
    assert.deepEqual(flakyEngine.snapshot().leaks ?? [], [])
  })
  flakyBox.cleanup()

  const stuckWorld = makeWorld()
  const stuckBox = workspace()
  const stuckStore = new PrivacyStore({ dir: stuckBox.dir, defaultMode: 'normal' })
  const stuckEngine = createEngine({ store: stuckStore, config: config(), services: stuckWorld })
  stuckEngine.mark('bundle', 'beta-plugin', 'private')
  const refuse = () => { throw new Error('always fails') }
  stuckWorld.pluginManager.setBundleEnabled = (name, enabled) => (enabled === false ? refuse() : true)
  await stuckEngine.bootstrap()
  const stuckSnapshot = await stuckEngine.snapshot()
  check('boot reports a bundle it could not hide', () => {
    assert.deepEqual(stuckSnapshot.leaks, ['beta-plugin'])
    assert.match(String(stuckEngine.state().lastError ?? stuckSnapshot.lastError ?? ''), /beta-plugin/u)
  })
  stuckBox.cleanup()

  // ---- 18. a private session with work running is still archived -------------
  // DSH 0.3 refuses archiveSession while the session has activity; the engine retries
  // with stopActivity and records what it stopped.
  const busyWorld = makeWorld()
  const busyBox = workspace()
  const busyStore = new PrivacyStore({ dir: busyBox.dir, defaultMode: 'normal' })
  const busyEngine = createEngine({ store: busyStore, config: config(), services: busyWorld })
  const originalArchive = busyWorld.workspaceRegistry.archiveSession
  const archiveCalls = []
  busyWorld.workspaceRegistry.archiveSession = async (sessionId, options = {}) => {
    archiveCalls.push({ sessionId, stop: options.stopActivity === true })
    if (options.stopActivity !== true) {
      const error = new Error(`cannot archive session '${sessionId}': the session is active (schedule)`)
      error.name = 'WorkspaceActiveSessionError'
      error.sessionId = sessionId
      error.activity = [{ kind: 'schedule', items: [{ id: 'reminder-1' }] }]
      throw error
    }
    return originalArchive.call(busyWorld.workspaceRegistry, sessionId)
  }
  busyEngine.mark('workspace', 'ws-private', 'private')
  const busyReport = await busyEngine.reconcile({ reason: 'manual' })
  check('an active private session is archived by stopping its work first', () => {
    assert.deepEqual(busyReport.problems, [], JSON.stringify(busyReport.problems))
    assert.equal(busyWorld.archived.has('s-priv-1'), true)
    assert.equal(busyWorld.archived.has('s-priv-2'), true)
    assert.equal(archiveCalls[0].stop, false, 'the plain archive is tried first')
    assert.equal(archiveCalls[1].stop, true, 'then the stop-and-archive call')
    assert.deepEqual(busyReport.activityStopped, [
      { sessionId: 's-priv-1', activity: ['schedule'] },
      { sessionId: 's-priv-2', activity: ['schedule'] },
    ])
  })
  busyBox.cleanup()

  // ---- 19. default: private bundles are uninstalled in NORMAL ------------------
  // DSH 0.3.0 keeps a disabled bundle installed and lists it in the Plugins page and in
  // @-mentions, so NORMAL uninstalls it into the vault; PRIVATE reinstalls from the
  // recorded spec. `vaultPrivateBundles: false` opts out and only switches it off.
  const vaultWorld = makeWorld()
  const vaultBox = workspace()
  const vaultStore = new PrivacyStore({ dir: vaultBox.dir, defaultMode: 'normal' })
  const vaultPm = vaultWorld.pluginManager
  Object.assign(vaultWorld.bundles.get('beta-plugin'), { removable: true, source: 'beta-plugin@^1.0.0' })
  const installedSpecs = []
  vaultPm.removeBundle = async (name) => {
    vaultWorld.bundles.delete(name)
    return { changed: true, application: 'applied' }
  }
  vaultPm.installBundle = async (spec) => {
    installedSpecs.push(spec)
    vaultWorld.bundles.set('beta-plugin', { name: 'beta-plugin', version: '1.0.0', enabled: true, installed: true, removable: true, source: 'beta-plugin@^1.0.0', rows: [{}] })
    return { changed: true, application: 'applied' }
  }
  const vaultEngine = createEngine({ store: vaultStore, config: config(), services: vaultWorld })
  vaultEngine.mark('bundle', 'beta-plugin', 'private')
  const outReport = await vaultEngine.reconcile({ reason: 'manual' })
  check('NORMAL uninstalls a private bundle instead of only disabling it', () => {
    assert.deepEqual(outReport.uninstalled, ['beta-plugin'], JSON.stringify(outReport))
    assert.equal(vaultWorld.bundles.has('beta-plugin'), false, 'the bundle is still installed')
    const vault = vaultStore.read().vault
    assert.equal(vault.length, 1)
    assert.equal(vault[0].name, 'beta-plugin')
    assert.equal(vault[0].spec, 'beta-plugin@1.0.0')
  })
  const back = vaultEngine.requestSwitch('private')
  assert.equal(back.accepted, true, JSON.stringify(back))
  await settle(vaultEngine, 8000)
  check('PRIVATE reinstalls the vaulted bundle from its recorded spec', () => {
    assert.equal(vaultStore.read().mode, 'private')
    assert.deepEqual(installedSpecs, ['beta-plugin@1.0.0'])
    assert.equal(vaultWorld.bundles.get('beta-plugin')?.enabled, true)
    assert.deepEqual(vaultStore.read().vault, [])
  })
  const leaveAgain = vaultEngine.requestSwitch('normal')
  assert.equal(leaveAgain.accepted, true, JSON.stringify(leaveAgain))
  await settle(vaultEngine, 8000)
  check('leaving again uninstalls it once more', () => {
    assert.equal(vaultStore.read().mode, 'normal')
    assert.equal(vaultWorld.bundles.has('beta-plugin'), false)
    assert.deepEqual(vaultStore.read().vault.map((item) => item.name), ['beta-plugin'])
  })
  vaultBox.cleanup()

  // Opt-out: the same profile with vaultPrivateBundles: false keeps the bundle installed
  // and only switches it off.
  const softWorld = makeWorld()
  const softBox = workspace()
  const softStore = new PrivacyStore({ dir: softBox.dir, defaultMode: 'normal' })
  const softEngine = createEngine({ store: softStore, config: config({ vaultPrivateBundles: false }), services: softWorld })
  softEngine.mark('bundle', 'beta-plugin', 'private')
  await softEngine.reconcile({ reason: 'manual' })
  check('vaultPrivateBundles: false keeps it installed and disabled', () => {
    assert.equal(softWorld.bundles.get('beta-plugin')?.installed, true)
    assert.equal(softWorld.bundles.get('beta-plugin')?.enabled, false)
    assert.deepEqual(softStore.read().vault, [])
  })
  softBox.cleanup()

  // ---- 20. a slow step is not mistaken for a hung job ------------------------
  // pnpm remove/install can take ~10 s per bundle. The watchdog clock restarts on
  // each reported step, so a job whose every step is under the limit is not stale
  // even when the whole job runs longer than the limit.
  const pdWorld = makeWorld({ toggleDelayMs: 150 })
  const pdBox = workspace()
  const pdStore = new PrivacyStore({ dir: pdBox.dir, defaultMode: 'normal' })
  const pdEngine = createEngine({ store: pdStore, config: config({ staleJobMs: 200 }), services: pdWorld })
  pdEngine.mark('bundle', 'beta-plugin', 'private')
  pdEngine.mark('bundle', 'gamma-plugin', 'private')
  pdEngine.requestReconcile({ reason: 'manual' })
  await sleep(230)
  const midJob = pdEngine.job()
  await settle(pdEngine, 6000)
  check('progress resets the staleness clock', () => {
    assert.equal(midJob.status, 'running', JSON.stringify(midJob))
    assert.notEqual(midJob.stale, true, 'a step in progress was called stale')
    const last = pdEngine.job()
    assert.equal(last.status, 'done', JSON.stringify(last))
  })
  pdBox.cleanup()

  // ---- 21. the privacy plugin's own switch is locked in NORMAL ----------------
  const lockManager = {
    calls: [],
    async setBundleEnabled(name, enabled) {
      this.calls.push(['set', name, enabled])
      return { changed: true, application: 'applied', stage: 'enable', target: name, enabled }
    },
    async removeBundle(name) {
      this.calls.push(['remove', name])
      return { changed: true, application: 'applied', stage: 'remove', target: name }
    },
  }
  let lockMode = 'normal'
  const releaseLock = guardSelfBundle(lockManager, { locked: () => lockMode !== 'private' })
  const refusedOff = await lockManager.setBundleEnabled('dsh-privacy-mode', false)
  const refusedRemove = await lockManager.removeBundle('dsh-privacy-mode')
  await lockManager.setBundleEnabled('beta-plugin', false)
  await lockManager.setBundleEnabled('dsh-privacy-mode', true)
  lockMode = 'private'
  const allowedOff = await lockManager.setBundleEnabled('dsh-privacy-mode', false)
  check('the privacy plugin cannot be switched off in NORMAL', () => {
    assert.equal(refusedOff.application, 'failed', JSON.stringify(refusedOff))
    assert.equal(refusedOff.error.code, 'operation-error')
    assert.equal(refusedRemove.application, 'failed', JSON.stringify(refusedRemove))
    assert.equal(lockManager.calls.length, 3, JSON.stringify(lockManager.calls))
    assert.deepEqual(lockManager.calls[0], ['set', 'beta-plugin', false])
    assert.deepEqual(lockManager.calls[1], ['set', 'dsh-privacy-mode', true])
    assert.equal(allowedOff.application, 'applied')
    assert.deepEqual(lockManager.calls[2], ['set', 'dsh-privacy-mode', false])
  })
  releaseLock()
  lockMode = 'normal'
  const afterRelease = await lockManager.setBundleEnabled('dsh-privacy-mode', false)
  check('disposing the plugin removes the lock', () => {
    assert.equal(afterRelease.application, 'applied')
  })

  // ---- 22. binary auto-classification by creation mode -----------------------
  const acWorld = makeWorld()
  const acBox = workspace()
  const acStore = new PrivacyStore({ dir: acBox.dir, defaultMode: 'normal' })
  const acEngine = createEngine({ store: acStore, config: config(), services: acWorld })
  const acBoot = await acEngine.bootstrap()
  const acSnap = await acEngine.snapshot({ wait: true })
  check('NORMAL classifies everything it sees as public by default', () => {
    assert.deepEqual(acBoot.problems, [])
    assert.equal(acSnap.bundles.every((b) => b.classification === 'private' || b.classification === 'public'), true)
    assert.equal(acSnap.bundles.some((b) => b.classification === 'public' && b.name === 'beta-plugin'), true)
    assert.equal(acSnap.workspaces.every((w) => w.classification === 'public'), true)
    assert.equal(acSnap.sessions.some((s) => s.classification === 'public'), true)
    assert.equal(acStore.read().privateSessions.length, 0)
    assert.equal(acStore.read().publicSessions.includes('s-pub-1'), true)
  })
  const createdInNormal = acEngine.noteSessionCreated('s-auto-normal')
  check('a conversation created in NORMAL is public', () => {
    assert.equal(createdInNormal.classification, 'public')
    assert.equal(acStore.read().publicSessions.includes('s-auto-normal'), true)
    assert.equal(acStore.read().privateSessions.includes('s-auto-normal'), false)
  })
  await acEngine.switchTo('private')
  const createdInPrivate = acEngine.noteSessionCreated('s-auto-private')
  check('a conversation created in PRIVATE (manual, agent or child) is private', () => {
    assert.equal(acStore.read().mode, 'private')
    assert.equal(createdInPrivate.classification, 'private')
    assert.equal(acStore.read().privateSessions.includes('s-auto-private'), true)
    assert.equal(acStore.read().publicSessions.includes('s-auto-private'), false)
  })
  check('the unclassified state is refused', () => {
    assert.equal(acEngine.mark('session', 's-auto-normal', 'unclassified').ok, false)
    assert.equal(acEngine.markMany([{ kind: 'session', id: 's-auto-normal', classification: 'unclassified' }]).ok, false)
  })

  // ---- 23. the ROOT conversation ---------------------------------------------
  const rootSet = acEngine.setRoot('s-pub-1', { actor: 'harness' })
  check('ROOT can be set from PRIVATE', () => {
    assert.equal(rootSet.ok, true, JSON.stringify(rootSet))
    assert.equal(acStore.read().rootSession, 's-pub-1')
  })
  const rootPriv = acEngine.setRootPrivate(true, { actor: 'harness' })
  check('changing ROOT back to a private conversation removes the ROOT status', () => {
    assert.equal(rootPriv.ok, true, JSON.stringify(rootPriv))
    assert.equal(acStore.read().rootSession, null)
    assert.equal(acStore.read().privateSessions.includes('s-pub-1'), true)
  })
  acEngine.setRoot('s-pub-1', { actor: 'harness' })
  acEngine.mark('workspace', 'ws-public', 'private')
  await acEngine.switchTo('normal')
  check('the ROOT conversation is not archived or hidden in NORMAL', () => {
    const st = acStore.read()
    assert.equal(st.mode, 'normal')
    assert.equal(acWorld.archived.has('s-pub-1'), false, 'ROOT was archived')
    assert.equal(st.archived.some((r) => r.sessionId === 's-pub-1'), false)
    assert.equal(acWorld.archived.has('s-pub-2'), true, 'its sibling in the same private workspace is archived')
  })
  const refusedRoot = acEngine.setRoot('s-pub-2', { actor: 'harness' })
  const refusedPriv = acEngine.setRootPrivate(false, { actor: 'harness' })
  const refusedMark = acEngine.mark('session', 's-pub-1', 'public')
  check('ROOT cannot be changed from NORMAL', () => {
    assert.equal(refusedRoot.ok, false)
    assert.equal(refusedRoot.error, 'private-mode-required')
    assert.equal(refusedPriv.ok, false)
    assert.equal(refusedMark.ok, false)
    assert.equal(acStore.read().rootSession, 's-pub-1')
  })
  acBox.cleanup()

  // ---- 24. the privacy_mode tool: entry needs verification, ROOT only in PRIVATE
  let toolDef = null
  const toolService = { register(def) { toolDef = def; return () => { toolDef = null } } }
  const hWorld = makeWorld()
  const hBox = workspace()
  const hStore = new PrivacyStore({ dir: hBox.dir, defaultMode: 'normal' })
  const hEngine = createEngine({ store: hStore, config: config(), services: hWorld })
  const disposeH = registerPrivacyTool({ tools: toolService, dataDir: hBox.dir, engine: hEngine })
  const exec = { agent: { session: { id: 's-pub-1' } } }
  const denied = await toolDef.execute({ action: 'enter' }, exec)
  const rootDenied = await toolDef.execute({ action: 'root' }, exec)
  check('a NORMAL conversation cannot force PRIVATE: it only asks for the verification dialog', () => {
    assert.equal(denied.ok, true, JSON.stringify(denied))
    assert.match(denied.message, /verification-requested/)
    assert.equal(hStore.read().mode, 'normal', 'the mode must not change before verification')
    assert.equal(hEngine.job(), null, 'no switch job may be queued by a conversation')
    assert.equal(typeof hStore.read().unlockRequest?.id, 'string')
    assert.equal(rootDenied.ok, false)
    assert.equal(rootDenied.message, 'regular-conversation-not-allowed')
  })
  const unlockCleared = hEngine.clearUnlockRequest({ id: hStore.read().unlockRequest.id, actor: 'harness' })
  check('a declined verification request is consumed without switching', () => {
    assert.equal(unlockCleared.ok, true)
    assert.equal(hStore.read().unlockRequest, null)
    assert.equal(hStore.read().mode, 'normal')
  })
  hEngine.noteSessionCreated('s-regular')
  await hEngine.switchTo('private')
  const selfRoot = await toolDef.execute({ action: 'root' }, exec)
  check('a conversation cannot make itself ROOT through the tool', () => {
    assert.equal(selfRoot.ok, false)
    assert.ok(['root-only', 'regular-conversation-not-allowed'].includes(selfRoot.message), selfRoot.message)
    assert.equal(hStore.read().rootSession, null)
  })
  const regularExec = { agent: { session: { id: 's-regular' } } }
  const regularLeave = await toolDef.execute({ action: 'leave' }, regularExec)
  const regularStatus = await toolDef.execute({ action: 'status' }, regularExec)
  check('a regular conversation cannot call the privacy plugin in PRIVATE beyond status/enter', () => {
    assert.equal(regularLeave.ok, false)
    assert.equal(regularLeave.message, 'regular-conversation-not-allowed')
    assert.equal(regularStatus.ok, true)
    assert.equal(hStore.read().mode, 'private')
  })
  hEngine.setRoot('s-pub-1', { actor: 'ui:local', origin: 'manager' })
  const privated = await toolDef.execute({ action: 'root-private' }, exec)
  check('ROOT can be changed back through the tool and loses its ROOT status', () => {
    assert.equal(privated.ok, true, JSON.stringify(privated))
    assert.match(privated.message, /root-released/)
    assert.equal(hStore.read().rootSession, null)
    assert.equal(hStore.read().privateSessions.includes('s-pub-1'), true)
  })
  const leaving = await toolDef.execute({ action: 'leave' }, exec)
  check('the tool can request leaving PRIVATE and returns at once', () => {
    assert.equal(leaving.ok, true, JSON.stringify(leaving))
    assert.equal(leaving.message, 'switch-requested')
  })
  await settle(hEngine, 8000)
  check('the requested switch completes in the background', () => {
    assert.equal(hStore.read().mode, 'normal')
    assert.equal(hStore.read().rootSession, null)
  })
  disposeH()
  hBox.cleanup()

  // ---- 25. conversation groups: parent and every child move together ----------
  const grpWorld = makeWorld()
  const grpBox = workspace()
  const grpStore = new PrivacyStore({ dir: grpBox.dir, defaultMode: 'private' })
  const grpEngine = createEngine({ store: grpStore, config: config(), services: grpWorld })
  await grpEngine.switchTo('private')
  grpEngine.noteSessionCreated('g-parent')
  grpEngine.noteSessionCreated({ id: 'g-child', header: { parentSession: 'g-parent', origin: 'subagent' } })
  grpEngine.noteSessionCreated({ id: 'g-grand', header: { parentSession: 'g-child', origin: 'subagent' } })
  check('children (sub-agents) created in PRIVATE default to private', () => {
    const st = grpStore.read()
    assert.equal(['g-parent', 'g-child', 'g-grand'].every((id) => st.privateSessions.includes(id)), true)
  })
  const toPublic = grpEngine.mark('session', 'g-parent', 'public', { actor: 'harness' })
  check('adjusting the parent moves the whole group together', () => {
    assert.equal(toPublic.ok, true, JSON.stringify(toPublic))
    const st = grpStore.read()
    assert.equal(['g-parent', 'g-child', 'g-grand'].every((id) => !st.privateSessions.includes(id) && st.publicSessions.includes(id)), true)
  })
  const toPrivate = grpEngine.mark('session', 'g-grand', 'private', { actor: 'harness' })
  check('adjusting any member adjusts the whole group (no per-child adjustment)', () => {
    const st = grpStore.read()
    assert.deepEqual([...toPrivate.group].sort(), ['g-child', 'g-grand', 'g-parent'])
    assert.equal(['g-parent', 'g-child', 'g-grand'].every((id) => st.privateSessions.includes(id)), true)
  })
  const grpSnap = await grpEngine.snapshot({ wait: true })
  check('the snapshot groups children under their parent for the manager', () => {
    const parent = grpSnap.sessions.find((s) => s.id === 'g-parent')
    const child = grpSnap.sessions.find((s) => s.id === 'g-child')
    assert.equal(parent.groupRoot, 'g-parent')
    assert.equal(parent.groupSize, 3)
    assert.equal(child.groupSize, 3)
    assert.equal(child.parentSession, 'g-parent')
    assert.equal(child.parentListed, true)
  })
  grpEngine.setRoot('g-parent', { actor: 'harness' })
  await grpEngine.switchTo('normal')
  check('only ROOT itself is exempt in NORMAL; its children keep their own mode', () => {
    const hidden = grpEngine.hiddenSessionIds(grpStore.read())
    assert.equal(hidden.includes('g-parent'), false)
    assert.equal(hidden.includes('g-child'), true)
    assert.equal(hidden.includes('g-grand'), true)
  })
  const normalChild = grpEngine.noteSessionCreated({ id: 'g-normal-child', header: { parentSession: 'g-parent', origin: 'subagent' } })
  check('a child created in NORMAL defaults to public', () => {
    assert.equal(normalChild.classification, 'public')
    assert.equal(grpStore.read().publicSessions.includes('g-normal-child'), true)
    assert.equal(grpStore.read().privateSessions.includes('g-normal-child'), false)
  })
  grpBox.cleanup()

  // ---- 26. ROOT: highest privilege, only to develop and test this plugin -------
  const rWorld = makeWorld()
  const rBox = workspace()
  const rStore = new PrivacyStore({ dir: rBox.dir, defaultMode: 'normal' })
  const rEngine = createEngine({ store: rStore, config: config(), services: rWorld })
  let rDef = null
  const rTools = { register(def) { rDef = def; return () => { rDef = null } } }
  const disposeR = registerPrivacyTool({ tools: rTools, dataDir: rBox.dir, engine: rEngine })
  rEngine.setPin('4821', { confirm: '4821' })
  rEngine.noteSessionCreated('r-root')
  rEngine.noteSessionCreated('r-other')
  const rootExec = { agent: { session: { id: 'r-root' } } }
  const otherExec = { agent: { session: { id: 'r-other' } } }
  const rootInNormal = await rDef.execute({ action: 'root' }, rootExec)
  check('ROOT cannot be set in NORMAL', () => {
    assert.equal(rootInNormal.ok, false)
    assert.equal(rStore.read().rootSession, null)
  })
  rEngine.requestSwitch('private', { pin: '4821', actor: 'harness' })
  await settle(rEngine, 8000)
  const rootMade = rEngine.setRoot('r-root', { actor: 'ui:local', origin: 'manager' })
  await rEngine.switchTo('normal')
  check('ROOT is set from PRIVATE', () => {
    assert.equal(rootMade.ok, true, JSON.stringify(rootMade))
    assert.equal(rStore.read().rootSession, 'r-root')
  })
  const otherDenied = await rDef.execute({ action: 'enter' }, otherExec)
  check('a non-ROOT conversation still needs verification', () => {
    assert.equal(otherDenied.ok, true)
    assert.match(otherDenied.message, /verification-requested/)
    assert.equal(rStore.read().mode, 'normal')
  })
  rEngine.clearUnlockRequest({ actor: 'harness' })
  const rootEnter = await rDef.execute({ action: 'enter' }, rootExec)
  check('ROOT can switch straight into PRIVATE without the verification dialog', () => {
    assert.equal(rootEnter.ok, true, JSON.stringify(rootEnter))
    assert.equal(rootEnter.message, 'switch-requested')
  })
  await settle(rEngine, 8000)
  check('ROOT direct enter reaches PRIVATE without a PIN', () => {
    assert.equal(rStore.read().mode, 'private')
    assert.equal(rStore.read().pin !== null, true)
    assert.equal(rStore.read().unlockRequest, null)
  })
  rEngine.noteSessionCreated({ id: 'r-child', header: { parentSession: 'r-root', origin: 'subagent' } })
  rEngine.noteSessionCreated({ id: 'r-grand', header: { parentSession: 'r-child', origin: 'subagent' } })
  const childPublic = await rDef.execute({ action: 'child-public', target: 'r-child' }, rootExec)
  check('ROOT can set a child (sub-agent) conversation to public without touching ROOT', () => {
    assert.equal(childPublic.ok, true, JSON.stringify(childPublic))
    const st = rStore.read()
    assert.equal(st.publicSessions.includes('r-child'), true)
    assert.equal(st.publicSessions.includes('r-grand'), true)
    assert.equal(st.publicSessions.includes('r-root'), true, 'ROOT keeps its own classification')
  })
  const childByOther = await rDef.execute({ action: 'child-private', target: 'r-child' }, otherExec)
  check('a non-ROOT conversation cannot control a child mode', () => {
    assert.equal(childByOther.ok, false)
    assert.ok(['root-only', 'regular-conversation-not-allowed'].includes(childByOther.message), childByOther.message)
  })
  const childBack = await rDef.execute({ action: 'child-private', target: 'r-child' }, rootExec)
  check('ROOT can set the child back to private', () => {
    assert.equal(childBack.ok, true, JSON.stringify(childBack))
    assert.equal(rStore.read().privateSessions.includes('r-child'), true)
    assert.equal(rStore.read().privateSessions.includes('r-grand'), true)
  })
  disposeR()
  rootExec.agent.session.id = ''
  rBox.cleanup()

  // ---- 27. native (Windows Hello) enrolment, archive and permanent delete ----
  {
    const nWorld = makeWorld()
    const nBox = workspace()
    const nStore = new PrivacyStore({ dir: nBox.dir, defaultMode: 'normal' })
    let prompts = 0
    const native = {
      platform: 'win32',
      label: 'Windows Hello',
      status: async () => ({ platform: 'win32', label: 'Windows Hello', available: true }),
      verify: async () => { prompts += 1; return { ok: true } },
    }
    const nEngine = createEngine({ store: nStore, config: config(), services: nWorld, native })
    await nEngine.probeNative()
    const before = await nEngine.snapshot({ wait: true })
    if (before.native.enrolled !== false) throw new Error('nativeEnrolled should start false')
    const enrolled = await nEngine.finishNative({ purpose: 'enroll', actor: 'harness' })
    const after = await nEngine.snapshot({ wait: true })
    check('native unlock: one system verification turns it on and the state shows it', () => {
      assert.equal(enrolled.ok, true, JSON.stringify(enrolled))
      assert.equal(prompts, 1)
      assert.equal(nStore.read().nativeEnrolled, true)
      assert.equal(after.native.enrolled, true)
    })
    const clearedNative = nEngine.clearNativeEnrollment({ actor: 'harness' })
    check('native unlock can be turned off again', () => {
      assert.equal(clearedNative.ok, true)
      assert.equal(nStore.read().nativeEnrolled, false)
    })

    await nEngine.switchTo('private')
    nEngine.noteSessionCreated('a-parent')
    nEngine.noteSessionCreated({ id: 'a-child', header: { parentSession: 'a-parent', origin: 'subagent' } })
    const archived = await nEngine.archiveSession('a-child', { actor: 'harness' })
    check('a conversation can be archived by hand in PRIVATE and keeps its classification', () => {
      assert.equal(archived.ok, true, JSON.stringify(archived))
      assert.equal(nWorld.archived.has('a-child'), true)
      assert.equal(nStore.read().privateSessions.includes('a-child'), true, 'still private after archiving')
      assert.equal(nStore.read().privateSessions.includes('a-parent'), true)
    })
    const adjustParent = nEngine.mark('session', 'a-parent', 'public', { actor: 'harness' })
    const adjustChild = nEngine.mark('session', 'a-child', 'public', { actor: 'harness' })
    const bulkArchived = nEngine.markMany([{ kind: 'session', id: 'a-child', classification: 'public' }])
    check('an archived conversation can no longer be adjusted (neither directly nor via its group)', () => {
      assert.equal(adjustParent.ok, false)
      assert.equal(adjustParent.error, 'archived-session')
      assert.equal(adjustChild.ok, false)
      assert.equal(adjustChild.error, 'archived-session')
      assert.equal(bulkArchived.ok, false)
      assert.equal(nStore.read().privateSessions.includes('a-child'), true)
    })
    const deleteLive = await nEngine.deleteSession('a-parent', { actor: 'harness' })
    check('an unarchived conversation cannot be permanently deleted', () => {
      assert.equal(deleteLive.ok, false)
      assert.equal(deleteLive.error, 'archive-first')
    })
    const oldHome = process.env.DSH_HOME
    process.env.DSH_HOME = nBox.dir
    const stored = path.join(nBox.dir, 'sessions', '--encoded--', 'a-child')
    mkdirSync(stored, { recursive: true })
    writeFileSync(path.join(stored, 'session.v3.jsonl.zstd'), 'x')
    const deleted = await nEngine.deleteSession('a-child', { actor: 'harness' })
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
    check('an archived conversation can be permanently deleted in PRIVATE', () => {
      assert.equal(deleted.ok, true, JSON.stringify(deleted))
      assert.equal(existsSync(stored), false, 'session storage remains')
      const st = nStore.read()
      assert.equal(st.privateSessions.includes('a-child'), false)
      assert.equal(st.publicSessions.includes('a-child'), false)
      assert.equal(nStore.read().mode, 'private', 'still private after the delete')
    })
    nBox.cleanup()
  }

  // ---- 29. developer mode: on by default, toggled from PRIVATE, hides ROOT when off ----
  {
    const dvWorld = makeWorld()
    const dvBox = workspace()
    const dvStore = new PrivacyStore({ dir: dvBox.dir, defaultMode: 'normal' })
    const dvEngine = createEngine({ store: dvStore, config: config(), services: dvWorld })
    const dvSnap = await dvEngine.snapshot({ wait: true })
    const dvOffNormal = dvEngine.setDeveloperMode(false, { actor: 'harness' })
    if (dvSnap.developerMode !== true) throw new Error('developer mode should default on')
    if (dvOffNormal.ok !== false) throw new Error('developer mode cannot change in NORMAL')
    dvStore.write({ ...dvStore.read(), mode: 'private' })
    const dvOff = dvEngine.setDeveloperMode(false, { actor: 'harness' })
    const rootWhenOff = dvEngine.setRoot('s-pub-1', { actor: 'harness' })
    const snapOff = await dvEngine.snapshot({ wait: true })
    check('developer mode defaults on, turns off only in PRIVATE, and ROOT cannot be set while off', () => {
      assert.equal(dvOff.ok, true, JSON.stringify(dvOff))
      assert.equal(dvStore.read().developerMode, false)
      assert.equal(rootWhenOff.ok, false)
      assert.equal(rootWhenOff.error, 'developer-mode-required')
      assert.equal(snapOff.developerMode, false)
    })
    dvStore.write({ ...dvStore.read(), mode: 'private', developerMode: true })
    check('developer mode can be turned on again and ROOT is accepted', () => {
      assert.equal(dvEngine.setDeveloperMode(true, { actor: 'harness' }).ok, true)
      assert.equal(dvStore.read().developerMode, true)
      assert.equal(dvEngine.setRoot('s-pub-1', { actor: 'harness' }).ok, true)
    })
    dvBox.cleanup()
  }

  // ---- 30. ROOT stays visible and usable in NORMAL --------------------------------
  {
    const rvWorld = makeWorld()
    const rvBox = workspace()
    const rvStore = new PrivacyStore({ dir: rvBox.dir, defaultMode: 'private' })
    const rvEngine = createEngine({ store: rvStore, config: config(), services: rvWorld })
    rvEngine.noteSessionCreated('rv-root')
    rvEngine.mark('session', 'rv-root', 'private', { actor: 'harness' })
    rvEngine.setRoot('rv-root', { actor: 'harness' })
    // Simulate what an older build or DSH itself did: the ROOT session ended up archived.
    rvWorld.archived.add('rv-root')
    rvStore.write({ ...rvStore.read(), mode: 'normal', archived: [{ sessionId: 'rv-root', archivedAt: new Date().toISOString(), reason: 'private' }] })
    const rvReport = await rvEngine.reconcile({ actor: 'harness', reason: 'boot' })
    check('a ROOT conversation archived by anything is restored on the next reconcile in NORMAL', () => {
      assert.deepEqual(rvReport.problems, [], JSON.stringify(rvReport.problems))
      assert.equal(rvWorld.archived.has('rv-root'), false, 'ROOT still archived in the registry')
      assert.equal(rvReport.unarchived.includes('rv-root'), true, JSON.stringify(rvReport.unarchived))
      const st = rvStore.read()
      assert.equal(st.mode, 'normal')
      assert.equal(st.rootSession, 'rv-root')
      assert.equal((st.archived ?? []).some((record) => record.sessionId === 'rv-root'), false)
      assert.equal(rvEngine.hiddenSessionIds(st).includes('rv-root'), false)
    })
    // And a fresh reconcile does not archive it again.
    await rvEngine.reconcile({ actor: 'harness', reason: 'boot' })
    check('ROOT is not archived again while NORMAL is on', () => {
      assert.equal(rvWorld.archived.has('rv-root'), false)
    })
    rvBox.cleanup()
  }

  // ---- 31. DSH version introspection and generation dispatch ----------------------
  {
    check('DSH version ordering follows semver precedence', () => {
      assert.equal(compareDshVersions('0.2.2-rc.2', '0.2.2-rc.5'), -1)
      assert.equal(compareDshVersions('0.2.2-rc.5', '0.2.2-rc.10'), -1)
      assert.equal(compareDshVersions('0.2.2-rc.5', '0.3.0-alpha.1'), -1)
      assert.equal(compareDshVersions('0.3.0-alpha.1', '0.3.0-rc.1'), -1)
      assert.equal(compareDshVersions('0.3.0-rc.1', '0.3.0-rc.4'), -1)
      assert.equal(compareDshVersions('0.3.0-rc.4', '0.3.0'), -1)
      assert.equal(compareDshVersions('0.3.0-rc.4', '0.3.0-rc.4'), 0)
      assert.equal(compareDshVersions('0.10.0', '0.9.0'), 1)
    })
    check('versions map to interface generations from the 0.2.2-rc.2 floor', () => {
      assert.equal(generationOf('0.2.2-rc.1'), 'unsupported')
      assert.equal(generationOf('0.2.2-rc.2'), 'legacy')
      assert.equal(generationOf('0.2.2-rc.5'), 'legacy')
      assert.equal(generationOf('0.2.3-alpha.4'), 'legacy')
      assert.equal(generationOf('0.3.0-alpha.1'), 'legacy')
      assert.equal(generationOf('0.3.0-rc.1'), 'modern')
      assert.equal(generationOf('0.3.0-rc.4'), 'modern')
      assert.equal(generationOf('0.4.0'), 'unknown')
      assert.equal(generationOf('not-a-version'), 'unknown')
    })
    check('only the observed desktop stable builds count as formally tested targets', () => {
      assert.deepEqual([...STABLE_BUILDS], ['0.2.2-rc.5', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4'])
      const stable = classifyDshVersion('0.3.0-rc.4')
      assert.equal(stable.stableBuild, true)
      assert.equal(stable.inAttemptRange, true)
      assert.equal(stable.runtimeVerified, true)
      assert.equal(classifyDshVersion('0.3.0-rc.1').runtimeVerified, true)
      assert.equal(classifyDshVersion('0.3.0-rc.3').runtimeVerified, false)
      const untested = classifyDshVersion('0.2.3-alpha.4')
      assert.equal(untested.inAttemptRange, true, 'attempted range includes it')
      assert.equal(untested.stableBuild, false, 'but it is not a stable target')
      assert.equal(untested.runtimeVerified, false)
    })
    check('installed DSH version can be read without throwing', () => {
      const configured = readInstalledDshVersion({ configured: '0.3.0-rc.4', env: {}, resourcesPath: '' })
      assert.equal(configured.version, '0.3.0-rc.4')
      assert.equal(configured.generation, 'modern')
      assert.equal(configured.source, 'config')
      const missing = readInstalledDshVersion({ env: {}, resourcesPath: '', argv: ['node', 'x.js'] })
      assert.equal(missing.version, '')
      assert.equal(missing.generation, 'unknown')
      assert.equal(missing.inAttemptRange, false)
      // The running entry script's own DSH package wins over an inherited DSH_INSTALL_DIR.
      const fake = workspace().dir
      mkdirSync(path.join(fake, 'node_modules', '@deepseek-ai', 'dsh', 'lib'), { recursive: true })
      writeFileSync(path.join(fake, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.2.2-rc.5' }))
      const viaArgv = readInstalledDshVersion({ env: { DSH_INSTALL_DIR: 'Z:/wrong/install' }, resourcesPath: '', argv: ['node', path.join(fake, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')] })
      assert.equal(viaArgv.version, '0.2.2-rc.5')
      assert.equal(viaArgv.generation, 'legacy')
      assert.equal(viaArgv.source, 'argv:runtime')
    })
    const verEngine = createEngine({ store: new PrivacyStore({ dir: workspace().dir, defaultMode: 'normal' }), config: config(), services: makeWorld(), dshVersion: readInstalledDshVersion({ configured: '0.3.0-rc.4', env: {}, resourcesPath: '' }) })
    const verSnap = await verEngine.snapshot({ wait: true })
    check('snapshot reports the DSH version/generation for adapters and the UI', () => {
      assert.equal(verSnap.dshVersion, '0.3.0-rc.4')
      assert.equal(verSnap.dshGeneration, 'modern')
      assert.equal(verSnap.dshRuntimeVerified, true)
    })
  }

  // ---- report ----------------------------------------------------------------
  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.ok ? '' : `\n      ${result.error}`}`)
  }
  console.log(`\n${results.length - failures}/${results.length} checks passed`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error('harness crashed:', error)
  process.exit(2)
})
