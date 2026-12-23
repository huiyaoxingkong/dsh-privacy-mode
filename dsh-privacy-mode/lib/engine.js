/**
 * The mode engine: one function decides what NORMAL and PRIVATE mean, and the
 * switch is a transaction with a rollback that restores every step it applied.
 *
 * Two planes are driven from one mode value:
 *
 *  - Plugins. A bundle marked private is *deselected* in the profile, so its rows
 *    never load: no tools, no prompt sections, no plugin-list row. That is a
 *    profile-level fact, which is exactly what the requirement asks for.
 *  - Visibility. A session marked private, and every session of a workspace
 *    marked private, is archived through DSH's own registry. Archiving writes one
 *    id into the registry's archived set, never the session file, and unarchiving
 *    restores the recording position exactly.
 *
 * Everything here goes through injected callbacks rather than importing DSH
 * services, so the same engine runs against real services in the Host and against
 * fakes in the cold-start harness (`scripts/selfcheck-coldstart.mjs`).
 */
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { vaultSessions, restoreSessions } from './session-vault.js'
import os from 'node:os'
import path from 'node:path'
import { hashPin, verifyPin } from './store.js'
import { generateSecret, otpauthUri, verifyTotp } from './totp.js'
import { createChallenge, verifyAssertion, verifyRegistration } from './webauthn.js'

/** Our own bundle never becomes part of its own private set: that would unload the switch. */
export const SELF_BUNDLE = 'dsh-privacy-mode'

/** `listBundles()` is the expensive call in a poll, so its answer is reused briefly. */
const BUNDLE_CACHE_MS = 5000

/** Titles are decoration; a profile with hundreds of sessions must not pay for them.
 *  Each request fills in a bounded slice, so the rest arrive on the next one. */
const TITLE_LIMIT = 25
const TITLE_TTL_MS = 60_000

/** A switch waits this long for the calling session to finish its turn.
 *  Toggling a bundle recomposes the profile and disposes live agents, so a switch
 *  fired from a running turn would kill the turn it was asked from. Two minutes
 *  covers an ordinary turn; the cap only exists so a runaway agent loop cannot park
 *  the queue forever, and the audit records when the cap was hit. */
const IDLE_WAIT_MS = 120_000
const IDLE_POLL_MS = 250

// Binary since 0.10: everything is either private or public (the mode it was created
// in). There is no "unclassified" bucket any more.
const CLASSIFICATIONS = new Set(['private', 'public'])

function unique(list) {
  return [...new Set(list.filter((item) => typeof item === 'string' && item.trim() !== ''))]
}

function without(list, value) {
  return list.filter((item) => item !== value)
}

function push(list, value) {
  return list.includes(value) ? list : [...list, value]
}

function messageOf(error) {
  if (error === null || error === undefined) return 'unknown error'
  if (typeof error === 'string') return error
  if (typeof error === 'object' && typeof error.message === 'string') return error.message
  return String(error)
}

/**
 * A failed plugin-manager change, in one line for `problems` and the audit.
 * ManagementError carries a `code` (and sometimes `message`); pnpm's own output sits
 * in `packageResult` and is the only place a real reason shows up.
 */
function describeChange(result) {
  if (result === null || typeof result !== 'object') return 'no result'
  const parts = [String(result.application ?? 'unknown'), String(result.stage ?? '')].filter((part) => part !== '')
  const error = result.error
  if (error !== undefined && error !== null) {
    if (typeof error === 'string') parts.push(error)
    else parts.push(String(error.diagnostic ?? error.code ?? error.message ?? JSON.stringify(error).slice(0, 200)))
  }
  const output = result.packageResult?.output ?? result.packageResult?.stderr ?? result.packageResult?.stdout ?? ''
  if (typeof output === 'string' && output.trim() !== '') parts.push(output.trim().split(/\r?\n/u).slice(-3).join(' ').slice(0, 400))
  if (typeof result.packageResult?.logPath === 'string') parts.push(result.packageResult.logPath)
  return parts.join(' / ')
}

/**
 * The spec to reinstall a bundle from, recorded before NORMAL uninstalls it.
 * Local links keep their `link:`/`file:` source; registry packages pin the exact
 * version that was installed, so a restore never silently upgrades.
 */
function restoreSpec(bundle) {
  const source = typeof bundle?.source === 'string' ? bundle.source : ''
  if (/^(?:link:|file:|git\+|github:|gitlab:|https?:|\.{1,2}[\\/]|[A-Za-z]:\\)/u.test(source)) return source
  if (typeof bundle?.version === 'string' && bundle.version !== '') return `${bundle.name}@${bundle.version}`
  return source !== '' ? source : bundle.name
}


/**
 * @param {object} options
 * @param {import('./store.js').PrivacyStore} options.store
 * @param {object} options.config resolved plugin config
 * @param {object} options.services DSH services, all optional except the manager and registry
 * @param {(message: string) => void} [options.log]
 */
export function createEngine({ store, config, services, log = () => {}, native = null, dshVersion = null }) {
  const presets = config.presets
  const titleCache = new Map()
  /** id -> { parent, origin }: who created a session (subagent child, side fork, plain). */
  const sessionParents = new Map()
  // The first scan of a process adopts everything that already existed as ordinary (public):
  // nothing is hidden retroactively just because the upgrade happened in PRIVATE. After that
  // baseline, items first seen are classified by the mode they appear in.
  let absorbBaseline = false
  let lastError = ''
  let unlockedAt = 0
  /**
   * The one switch that may be in flight. The HTTP surface answers before the work
   * starts: a toggle deselects or reselects a bundle, which recomposes the profile
   * and disposes the live agents — including the caller's own turn when the request
   * came from inside it. Answering first keeps the browser honest and keeps a tool
   * call from being aborted under the client; the poll shows the result.
   */
  let job = null
  let queue = Promise.resolve()
  /** Set while a job holds its toggle back for a running turn, so the UI can say so. */
  let idleWait = null
  /** A newer request asks the current job to stop before it touches any bundle. */
  let cancelRequested = false
  /**
   * Past this age without progress a "running" job is treated as abandoned, not as a
   * reason to refuse. A vault install/remove runs pnpm and can take ten seconds per
   * bundle, so the clock restarts on every step the engine reports through `noteProgress`.
   */
  const STALE_JOB_MS = Number.isFinite(config.staleJobMs) && config.staleJobMs > 0 ? config.staleJobMs : 90_000

  function jobStale(record) {
    return record !== null && record.status === 'running' && Date.now() - (record.lastProgressAt ?? record.startedAt) > STALE_JOB_MS
  }

  /** Record that the running job moved on to another long step. */
  function noteProgress(step) {
    if (job === null || job.status !== 'running') return
    job = { ...job, lastProgressAt: Date.now(), step }
  }

  function jobSummary() {
    if (job === null) return null
    const summary = { ...job, result: job.result === undefined ? undefined : { ...job.result } }
    if (idleWait !== null) summary.waiting = { sessionId: idleWait.sessionId, ms: Date.now() - idleWait.startedAt }
    if (cancelRequested && job.status === 'running') summary.cancelling = true
    if (jobStale(job)) summary.stale = true
    return summary
  }

  function scheduleJob(kind, task) {
    const record = {
      id: `${kind}-${Date.now().toString(36)}`,
      kind,
      status: 'queued',
      startedAt: Date.now(),
    }
    job = record
    // Every write below is guarded by the id: a job the stale watchdog abandoned keeps
    // running in the background, and when it finally settles it must not overwrite the
    // status or the result of the job that replaced it.
    const settle = (patch) => {
      if (job === null || job.id !== record.id) return
      job = { ...job, ...patch }
    }
    const run = queue.then(async () => {
      settle({ status: 'running', startedAt: Date.now() })
      cancelRequested = false
      try {
        const result = await task()
        const failed = result !== null && typeof result === 'object' && result.ok === false
        settle({
          status: failed ? 'failed' : 'done',
          finishedAt: Date.now(),
          timings: Array.isArray(result?.timings) ? result.timings : [],
          ...failed ? { error: result.error ?? 'failed' } : {},
          result: summarizeResult(result),
        })
        return result
      } catch (error) {
        settle({ status: 'failed', finishedAt: Date.now(), error: messageOf(error) })
        return { ok: false, error: messageOf(error) }
      } finally {
        cancelRequested = false
      }
    })
    queue = run.then(() => undefined, () => undefined)
    return { ...record }
  }

  /**
   * Take the place of a job that stopped making progress.
   *
   * A recomposition can tear down the very promise a job is waiting on, which would
   * otherwise leave it "running" forever — and a running job used to block the next
   * request, which is how an exit button turns into a dead end. An abandoned job is
   * left to unwind on its own while the queue moves on.
   */
  function abandonStaleJob() {
    if (!jobStale(job)) return false
    job = { ...job, status: 'abandoned', finishedAt: Date.now(), error: 'stale' }
    cancelRequested = true
    queue = Promise.resolve()
    return true
  }

  /** What the poll may see about a finished job: no internal objects, no secrets. */
  function summarizeResult(result) {
    if (result === null || typeof result !== 'object') return {}
    const summary = {
      ok: result.ok !== false,
      mode: result.mode,
      bundles: Array.isArray(result.bundles) ? result.bundles : [],
      archived: Array.isArray(result.archived) ? result.archived : [],
      unarchived: Array.isArray(result.unarchived) ? result.unarchived : [],
      problems: Array.isArray(result.problems) ? result.problems : [],
    }
    if (typeof result.tempSessionId === 'string') summary.tempSessionId = result.tempSessionId
    if (typeof result.error === 'string') summary.error = result.error
    return summary
  }

  /**
   * Let the calling session finish its turn before a profile recomposition runs.
   * The check is the same turn boundary `openTempSession` reads; a session that is
   * not live has nothing to interrupt.
   */
  async function awaitIdle(sessionId) {
    const agents = services.agents
    if (agents === undefined || typeof sessionId !== 'string' || sessionId === '') return { idle: true, waited: 0 }
    const started = Date.now()
    idleWait = { sessionId, startedAt: started }
    try {
      for (;;) {
        // A newer request supersedes this one; bail out before any bundle moves.
        if (cancelRequested) return { idle: true, waited: Date.now() - started, cancelled: true }
        let open = false
        try {
          const agent = agents.get(sessionId)
          if (agent !== undefined) open = agents.turnBoundaryOf(agent.session).openTurnStartSeq !== null
        } catch {
          open = false
        }
        const waited = Date.now() - started
        if (!open) return { idle: true, waited }
        if (waited >= IDLE_WAIT_MS) return { idle: false, waited }
        await new Promise((resolve) => setTimeout(resolve, IDLE_POLL_MS))
      }
    } finally {
      idleWait = null
    }
  }

  /**
   * Bundles that should be invisible in NORMAL but are composed right now.
   * Empty is the only healthy answer; a non-empty list is surfaced in the UI.
   */
  function leaksNow() {
    const current = state()
    if (current.mode === 'private') return []
    const cached = bundlesNow()
    if (!Array.isArray(cached) || cached.length === 0) return []
    return current.privateBundles.filter((name) => {
      const bundle = cached.find((item) => item.name === name)
      return bundle !== undefined && bundle.enabled === true
    })
  }

  function state() {
    return store.read()
  }

  /** One-shot WebAuthn handshakes, keyed by the challenge the client must echo back. */
  const challenges = new Map()
  const CHALLENGE_TTL_MS = 120_000

  function pruneChallenges() {
    const now = Date.now()
    for (const [key, record] of challenges) if (record.expiresAt <= now) challenges.delete(key)
  }

  function issueChallenge(kind) {
    pruneChallenges()
    const challenge = createChallenge()
    challenges.set(challenge.value, { kind, expiresAt: challenge.expiresAt })
    return challenge.value
  }

  function takeChallenge(value, kind) {
    const key = String(value ?? '')
    const record = challenges.get(key)
    if (record === undefined) return false
    challenges.delete(key)
    return record.kind === kind && record.expiresAt > Date.now()
  }

  function publicCredential(credential) {
    if (credential === null || credential === undefined) return null
    return { id: credential.id, label: credential.label, createdAt: credential.createdAt }
  }

  /** Listeners told about the persisted mode; the tool row is mounted from here. */
  const modeListeners = new Set()

  function emitMode(mode) {
    for (const listener of [...modeListeners]) {
      try {
        listener(mode)
      } catch (error) {
        log(`mode listener failed: ${messageOf(error)}`)
      }
    }
  }

  /** A failure the browser half caught (render error, dead listener); recorded, never fatal. */
  function noteClientError({ message, actor = 'ui', origin = '' } = {}) {
    const text = String(message ?? '').slice(0, 1800)
    if (text !== '') audit(actor, origin, 'client-error', { message: text })
    return { ok: true }
  }

  /** Subscribe to mode changes; the listener runs once with the current mode. */
  function subscribeMode(listener) {
    modeListeners.add(listener)
    try {
      listener(state().mode)
    } catch (error) {
      log(`mode listener failed: ${messageOf(error)}`)
    }
    return () => modeListeners.delete(listener)
  }

  function actorRecord(actor, origin) {
    return { actor: actor || 'ui', origin: origin || '' }
  }

  function audit(actor, origin, action, detail) {
    return store.audit({ ...actorRecord(actor, origin), action, detail })
  }

  function hiddenSessionIds(current) {
    // The ROOT development conversation and every child conversation under it are never
    // hidden: they stay visible in NORMAL whatever their classification.
    const rootGroup = new Set(current.rootSession ? [current.rootSession] : [])
    const ids = unique(current.privateSessions).filter((id) => !rootGroup.has(id))
    const registry = services.workspaceRegistry
    if (registry === undefined) return ids
    for (const workspaceId of current.privateWorkspaces) {
      const workspace = registry.get(workspaceId)
      if (workspace === undefined) continue
      for (const sessionId of workspace.sessionIds ?? []) {
        if (!rootGroup.has(sessionId)) ids.push(sessionId)
      }
    }
    return unique(ids)
  }

  /** The top-most ancestor of a conversation in its group (follows parentSession). */
  function groupRootOf(id) {
    let cursor = id
    const seen = new Set([id])
    for (let depth = 0; depth < 32; depth += 1) {
      const parent = sessionParents.get(cursor)?.parent
      if (typeof parent !== 'string' || parent === '' || seen.has(parent)) break
      seen.add(parent)
      cursor = parent
    }
    return cursor
  }

  /** The whole conversation group: the parent conversation plus every descendant. */
  function groupMembersOf(id) {
    if (typeof id !== 'string' || id === '') return []
    const root = groupRootOf(id)
    const members = new Set([root, id])
    let grew = true
    while (grew) {
      grew = false
      for (const [sessionId, info] of sessionParents) {
        if (typeof info.parent === 'string' && info.parent !== '' && members.has(info.parent) && !members.has(sessionId)) {
          members.add(sessionId)
          grew = true
        }
      }
    }
    return [...members]
  }

  function archivedByRegistry() {
    const registry = services.workspaceRegistry
    if (registry === undefined) return []
    const ids = registry.archivedSessionIds
    return Array.isArray(ids) ? ids : []
  }

  /**
   * The desired plugin enablement for one bundle.
   *
   * The rule is deliberately narrow: this plugin only ever changes a bundle it is
   * responsible for — one marked private, or one it deselected itself. Everything
   * else keeps whatever selection the user gave it, so a NORMAL reconciliation can
   * never turn on a bundle the user turned off.
   */
  function desiredBundleEnabled(current, bundle) {
    if (bundle.name === SELF_BUNDLE) return bundle.enabled
    if (current.privateBundles.includes(bundle.name)) return current.mode === 'private'
    if (current.disabledByMode.includes(bundle.name)) return true
    return bundle.enabled
  }

  let bundleCache = { at: 0, value: [] }
  let bundleRefresh = null

  /**
   * `listBundles()` costs seconds in this profile, and the browser half polls the
   * state every few seconds, so a poll never waits for it: the cache answers, and a
   * stale cache refreshes in the background.
   */
  async function bundleSnapshot({ fresh = false } = {}) {
    if (services.pluginManager === undefined) return []
    if (!fresh) {
      if (bundleCache.at === 0) return refreshBundles()
      if (Date.now() - bundleCache.at > BUNDLE_CACHE_MS) void refreshBundles()
      return bundleCache.value
    }
    return refreshBundles()
  }

  /**
   * The answer a poll is allowed to get: whatever is cached, with a refresh started
   * in the background. `listBundles()` is a multi-second call in a loaded profile and
   * a poll must never inherit that latency.
   */
  function bundlesNow() {
    if (services.pluginManager === undefined) return []
    if (bundleCache.at === 0 || Date.now() - bundleCache.at > BUNDLE_CACHE_MS) void refreshBundles()
    return bundleCache.value
  }

  function invalidateBundles() {
    bundleCache = { at: 0, value: [] }
  }

  async function refreshBundles() {
    if (bundleRefresh !== null) return bundleRefresh
    const manager = services.pluginManager
    if (manager === undefined) return []
    bundleRefresh = (async () => {
      try {
        const bundles = await manager.listBundles()
        const value = bundles
          .filter((bundle) => bundle !== null && typeof bundle === 'object')
          .filter((bundle) => bundle.installed !== false && bundle.availability !== 'missing')
          .map((bundle) => ({
            name: bundle.name,
            version: bundle.version ?? '',
            enabled: bundle.enabled === true,
            removable: bundle.removable === true,
            // Where the bundle came from, so NORMAL can uninstall it and PRIVATE can
            // put it back from the same place.
            source: typeof bundle.source === 'string' ? bundle.source : '',
            rowCount: Array.isArray(bundle.rows) ? bundle.rows.length : 0,
            title: localized(bundle.meta?.title) || bundle.name,
            self: bundle.name === SELF_BUNDLE,
          }))
        bundleCache = { at: Date.now(), value }
        return value
      } catch (error) {
        log(`bundle listing failed: ${messageOf(error)}`)
        return bundleCache.value
      } finally {
        bundleRefresh = null
      }
    })()
    return bundleRefresh
  }

  function localized(value) {
    if (typeof value === 'string') return value
    if (value !== null && typeof value === 'object') {
      return typeof value['zh-CN'] === 'string' ? value['zh-CN'] : typeof value.en === 'string' ? value.en : ''
    }
    return ''
  }

  function workspaceSnapshot() {
    const registry = services.workspaceRegistry
    if (registry === undefined) return []
    let workspaces = []
    try {
      workspaces = registry.list()
    } catch (error) {
      log(`workspace listing failed: ${messageOf(error)}`)
      return []
    }
    return workspaces.map((workspace) => ({
      id: workspace.id,
      title: workspace.title || workspace.path || workspace.id,
      path: workspace.path ?? '',
      sessionCount: Array.isArray(workspace.sessionIds) ? workspace.sessionIds.length : 0,
      sessionIds: Array.isArray(workspace.sessionIds) ? [...workspace.sessionIds] : [],
    }))
  }

  async function sessionSnapshot(current, withTitles = false) {
    const registry = services.workspaceRegistry
    if (registry === undefined) return []
    const byId = new Map()
    for (const workspace of workspaceSnapshot()) {
      for (const sessionId of workspace.sessionIds) {
        byId.set(sessionId, { id: sessionId, workspaceId: workspace.id, workspaceTitle: workspace.title })
      }
    }
    for (const sessionId of current.privateSessions) {
      if (!byId.has(sessionId)) byId.set(sessionId, { id: sessionId, workspaceId: '', workspaceTitle: '' })
    }
    // Parent/child lineage comes from the persisted session header (parentSession / origin).
    // Sub-agent and side conversations name their parent there.
    if (typeof registry.readSessionHeader === 'function') {
      const need = [...byId.keys()].filter((id) => !sessionParents.has(id))
      for (const id of need.slice(0, 60)) {
        try {
          const header = await registry.readSessionHeader(id)
          if (header !== null && typeof header === 'object') {
            sessionParents.set(id, {
              parent: typeof header.parentSession === 'string' ? header.parentSession : null,
              origin: typeof header.origin === 'string' ? header.origin : '',
            })
          }
        } catch {
          // A session without a readable header is simply its own group.
        }
      }
    }
    const titles = new Map()
    const query = services.sessionQuery
    if (withTitles && query !== undefined && typeof query.readTitleSnapshots === 'function') {
      const ids = [...byId.keys()]
      const missing = ids.filter((id) => {
        const cached = titleCache.get(id)
        return cached === undefined || Date.now() - cached.at > TITLE_TTL_MS
      })
      const batch = missing.slice(0, TITLE_LIMIT)
      if (batch.length > 0) {
        try {
          const snapshots = await query.readTitleSnapshots(batch)
          for (const result of snapshots ?? []) {
            if (result === null || typeof result !== 'object') continue
            const id = result.sessionId ?? result?.value?.session?.id ?? result?.id
            if (typeof id !== 'string') continue
            if (result.status === 'rejected') {
              titleCache.set(id, { at: Date.now(), title: '' })
              continue
            }
            const value = result.value ?? result
            const raw = value?.title
            const title = typeof raw === 'string'
              ? raw
              : typeof raw?.title === 'string'
                ? raw.title
                : typeof value?.session?.title === 'string' ? value.session.title : ''
            titleCache.set(id, { at: Date.now(), title })
          }
        } catch (error) {
          log(`session titles unavailable: ${messageOf(error)}`)
        }
        // A read that returned nothing for an id still counts as "asked", so a poll
        // never re-asks for the same rows.
        for (const id of batch) {
          const cached = titleCache.get(id)
          if (cached === undefined || Date.now() - cached.at > TITLE_TTL_MS) {
            titleCache.set(id, { at: Date.now(), title: '' })
          }
        }
      }
    }
    for (const id of byId.keys()) {
      const cached = titleCache.get(id)
      if (cached !== undefined && cached.title !== '') titles.set(id, cached.title)
    }
    const archived = new Set(archivedByRegistry())
    const rootGroup = new Set(current.rootSession ? [current.rootSession] : [])
    const groupSizes = new Map()
    for (const id of byId.keys()) {
      const root = groupRootOf(id)
      groupSizes.set(root, (groupSizes.get(root) ?? 0) + 1)
    }
    return [...byId.values()].map((entry) => {
      const parent = sessionParents.get(entry.id)?.parent ?? null
      const root = groupRootOf(entry.id)
      return {
        ...entry,
        title: titles.get(entry.id) ?? `未命名对话 ${String(entry.id).slice(-8)}`,
        archived: archived.has(entry.id),
        parentSession: typeof parent === 'string' ? parent : '',
        origin: sessionParents.get(entry.id)?.origin ?? '',
        groupRoot: root,
        groupSize: groupSizes.get(root) ?? 1,
        parentListed: typeof parent === 'string' && byId.has(parent),
        inRootGroup: rootGroup.has(entry.id),
      }
    })
  }

  /** Was this conversation archived (by the mode switch or by the user's own archive action)? */
  function isSessionArchived(sessionId) {
    try { if (archivedByRegistry().includes(sessionId)) return true } catch { /* registry optional */ }
    const current = state()
    return (current.archived ?? []).some((record) => record.sessionId === sessionId)
  }

  function classify(privateList, publicList, id) {
    if (privateList.includes(id)) return 'private'
    // Anything not marked private is ordinary (public). The third state is gone.
    return 'public'
  }

  /**
   * Auto-classification at creation: a conversation (manually opened, started by the
   * agent, or a child/sub-agent conversation), a workspace or an installed plugin
   * belongs to the mode it was created in. The first moment the engine sees an unknown
   * item it decides from the current mode; there is no "unclassified" bucket.
   */
  function absorbNew({ reason = 'auto', actor = 'system', origin = '' } = {}) {
    const current = state()
    const privateMode = absorbBaseline && current.mode === 'private'
    const firstScan = !absorbBaseline
    absorbBaseline = true
    const next = { ...current }
    const added = { bundles: [], workspaces: [], sessions: [] }
    const known = (priv, pub, id) => priv.includes(id) || pub.includes(id)
    const put = (privKey, pubKey, id) => {
      if (privateMode) next[privKey] = push(next[privKey], id)
      else next[pubKey] = push(next[pubKey], id)
    }
    for (const bundle of bundleCache.value) {
      if (bundle.self === true) continue
      if (known(next.privateBundles, next.publicBundles, bundle.name)) continue
      put('privateBundles', 'publicBundles', bundle.name)
      added.bundles.push(bundle.name)
    }
    const workspaces = workspaceSnapshot()
    for (const workspace of workspaces) {
      if (known(next.privateWorkspaces, next.publicWorkspaces, workspace.id)) continue
      put('privateWorkspaces', 'publicWorkspaces', workspace.id)
      added.workspaces.push(workspace.id)
    }
    for (const workspace of workspaces) {
      for (const sessionId of workspace.sessionIds ?? []) {
        if (known(next.privateSessions, next.publicSessions, sessionId)) continue
        put('privateSessions', 'publicSessions', sessionId)
        added.sessions.push(sessionId)
      }
    }
    if (added.bundles.length + added.workspaces.length + added.sessions.length === 0) {
      return { changed: false, ...added, mode: current.mode }
    }
    store.write(next)
    audit(actor, origin, 'auto-classified', { mode: current.mode, classification: privateMode ? 'private' : 'public', reason: firstScan ? 'baseline-public' : reason, ...added })
    return { changed: true, ...added, mode: current.mode }
  }

  /**
   * `session/created` from the host: a session was just created (the store announces it
   * before anything can append). It is private when the profile is in PRIVATE right now,
   * public otherwise — this covers manual chats, agent-started chats and child sessions.
   */
  function noteSessionCreated(sessionOrId, { actor = 'system', origin = 'session/created' } = {}) {
    const session = sessionOrId !== null && typeof sessionOrId === 'object' ? sessionOrId : null
    const sessionId = session !== null ? session.id : sessionOrId
    if (typeof sessionId !== 'string' || sessionId === '') return { ok: false, error: 'no-session' }
    if (session !== null) {
      const header = session.header !== null && typeof session.header === 'object' ? session.header : session
      const parent = typeof header.parentSession === 'string' ? header.parentSession : null
      const kind = typeof header.origin === 'string' ? header.origin : ''
      if (parent !== null || kind !== '') sessionParents.set(sessionId, { parent, origin: kind })
    }
    const current = state()
    if (current.privateSessions.includes(sessionId) || current.publicSessions.includes(sessionId)) {
      return { ok: true, unchanged: true }
    }
    const classification = current.mode === 'private' ? 'private' : 'public'
    const key = classification === 'private' ? 'privateSessions' : 'publicSessions'
    store.write({ ...current, [key]: push(current[key], sessionId) })
    audit(actor, origin, 'auto-classified', { mode: current.mode, classification, reason: 'session-created', sessions: [sessionId] })
    return { ok: true, classification }
  }

  /**
   * The ROOT development conversation. It is never hidden in NORMAL; its privacy
   * classification can only be changed from PRIVATE.
   */
  function setRoot(sessionId, { actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'private-mode-required' }
    if (current.developerMode === false) return { ok: false, error: 'developer-mode-required' }
    if (sessionId === null || sessionId === undefined || sessionId === '') {
      store.write({ ...current, rootSession: null })
      audit(actor, origin, 'root-set', { root: null })
      return { ok: true, root: null }
    }
    if (typeof sessionId !== 'string') return { ok: false, error: 'missing-id' }
    const archived = (current.archived ?? []).find((record) => record.sessionId === sessionId)
    let unarchived = false
    try {
      const registry = services.workspaceRegistry
      if (registry !== undefined && archivedByRegistry().includes(sessionId)) {
        // Fire and forget here (setRoot is synchronous); reconcile repeats it and reports problems.
        try { void Promise.resolve(registry.unarchiveSession(sessionId)).catch(() => {}) } catch { /* handled by reconcile */ }
        unarchived = true
      }
    } catch {
      unarchived = false
    }
    store.write({
      ...current,
      rootSession: sessionId,
      archived: (current.archived ?? []).filter((record) => record.sessionId !== sessionId),
    })
    audit(actor, origin, 'root-set', { root: sessionId, unarchived })
    return { ok: true, root: sessionId, classification: current.privateSessions.includes(sessionId) ? 'private' : 'public' }
  }

  /**
   * A conversation asked to enter PRIVATE. Nothing switches here: the request only makes
   * the browser open the verification dialog (PIN / Windows Hello / authenticator). The
   * mode changes when — and only when — that dialog is answered. Returns at once.
   */
  function requestUnlock({ sessionId = '', actor = 'agent', origin = 'tool' } = {}) {
    const current = state()
    if (current.mode === 'private') return { ok: true, already: true }
    const id = createChallenge().value
    store.write({ ...current, unlockRequest: { id, at: Date.now(), sessionId: typeof sessionId === 'string' ? sessionId : '' } })
    audit(actor, origin, 'unlock-requested', { sessionId: typeof sessionId === 'string' ? sessionId : '' })
    return { ok: true, requested: true, id }
  }

  /** Consume a pending unlock request (dialog closed, or the mode changed). */
  function clearUnlockRequest({ id, actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.unlockRequest === null || current.unlockRequest === undefined) return { ok: true }
    if (typeof id === 'string' && id !== '' && current.unlockRequest.id !== id) return { ok: true, stale: true }
    store.write({ ...current, unlockRequest: null })
    audit(actor, origin, 'unlock-request-cleared', {})
    return { ok: true }
  }

  /** Developer mode: ON by default on this machine; toggled from PRIVATE settings. */
  function setDeveloperMode(enabled, { actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'private-mode-required' }
    const next = enabled === true
    if ((current.developerMode !== false) === next) return { ok: true, unchanged: true, developerMode: next }
    store.write({ ...current, developerMode: next })
    audit(actor, origin, 'developer-mode', { enabled: next })
    return { ok: true, developerMode: next }
  }

  /** Is this the ROOT development conversation? It is the only caller with direct powers. */
  function isRootSession(sessionId) {
    const current = state()
    if (current.developerMode === false) return false
    return typeof current.rootSession === 'string' && current.rootSession !== '' && sessionId === current.rootSession
  }

  /** Every child conversation under `id` (children, grandchildren, ...), never `id` itself. */
  function descendantsOf(id) {
    const out = new Set()
    let grew = true
    while (grew) {
      grew = false
      for (const [sessionId, info] of sessionParents) {
        if (typeof info.parent === 'string' && info.parent !== '' && (info.parent === id || out.has(info.parent)) && !out.has(sessionId)) {
          out.add(sessionId)
          grew = true
        }
      }
    }
    return [...out]
  }

  /**
   * ROOT only, PRIVATE only: set the mode of one child (sub-agent) conversation — and its
   * own descendants — for testing the plugin. ROOT itself is not touched; the whole-group
   * rule of mark() stays in force for every normal adjustment.
   */
  function setChildMode(rootId, childId, isPrivate, { actor = 'agent', origin = 'tool:root' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'private-mode-required' }
    if (typeof current.rootSession !== 'string' || current.rootSession === '' || rootId !== current.rootSession) return { ok: false, error: 'root-only' }
    if (typeof childId !== 'string' || childId === '' || childId === rootId) return { ok: false, error: 'no-child' }
    if (!descendantsOf(rootId).includes(childId)) return { ok: false, error: 'not-a-child-of-root' }
    const targets = [childId, ...descendantsOf(childId)]
    const next = { ...current }
    for (const target of targets) {
      next.privateSessions = without(next.privateSessions, target)
      next.publicSessions = without(next.publicSessions, target)
    }
    for (const target of targets) {
      if (isPrivate) next.privateSessions = push(next.privateSessions, target)
      else next.publicSessions = push(next.publicSessions, target)
    }
    store.write(next)
    audit(actor, origin, 'root-child-mode', { root: rootId, child: childId, classification: isPrivate ? 'private' : 'public', sessions: targets })
    return { ok: true, child: childId, classification: isPrivate ? 'private' : 'public', sessions: targets }
  }

  /** Change whether the ROOT conversation counts as private. PRIVATE mode only. */
  function setRootPrivate(isPrivate, { actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'private-mode-required' }
    if (typeof current.rootSession !== 'string' || current.rootSession === '') return { ok: false, error: 'no-root' }
    return mark('session', current.rootSession, isPrivate === true ? 'private' : 'public', { actor, origin })
  }

  /**
   * Everything the UI needs in one payload; no secrets, no plaintext PIN.
   * Session titles are opt-in because reading them is the one expensive part; the
   * polling surface does not need them, the management list asks once.
   */
  async function snapshot(options = {}) {
    // First sight of an unknown bundle/workspace/session makes it belong to the mode the
    // profile is in right now (no unclassified bucket any more).
    try { absorbNew({ reason: 'snapshot' }) } catch (error) { log(`absorb failed: ${messageOf(error)}`) }
    const current = state()
    const withTitles = options.titles === true
    // `wait` is for the management page, which needs the real list on first paint.
    // The polling surface takes the cached answer and lets the refresh land later.
    const bundles = options.wait === true ? await bundleSnapshot() : bundlesNow()
    const sessions = await sessionSnapshot(current, withTitles)
    const workspaces = workspaceSnapshot()
    return {
      mode: current.mode,
      hasPin: current.pin !== null,
      hasCredential: current.credential !== null,
      hasTotp: current.totp !== null,
      /**
       * Private bundles that are still composed while NORMAL is on; empty is healthy.
       * Computed from the listing this call already awaited, not from the cache, so a
       * failed toggle cannot be missed.
       */
      leaks: current.mode === 'private'
        ? []
        : current.privateBundles.filter((name) => bundles.some((bundle) => bundle.name === name && bundle.enabled === true)),
      /** Bundles NORMAL uninstalled; PRIVATE puts them back. */
      vault: current.vault.map((item) => item.name),
      /** The ROOT development conversation: never hidden in NORMAL. */
      rootSession: current.rootSession ?? null,
      rootPrivate: current.rootSession != null && current.privateSessions.includes(current.rootSession),
      /** ROOT together with every child conversation under it: always visible in NORMAL. */
      rootGroup: current.rootSession != null ? [current.rootSession] : [],
      /** Developer mode (ROOT controls visible). Default on for this machine. */
      developerMode: current.developerMode !== false,
      /** DSH runtime reported by the host at apply time ('' when it could not be read). */
      dshVersion: typeof dshVersion?.version === 'string' ? dshVersion.version : '',
      /** `legacy` (>=0.2.2-rc.2, <0.3.0-rc.1) | `modern` (>=0.3.0-rc.1) | `unknown`. */
      dshGeneration: typeof dshVersion?.generation === 'string' ? dshVersion.generation : 'unknown',
      /** True only for desktop stable builds that this code has actually been run against. */
      dshRuntimeVerified: dshVersion?.runtimeVerified === true,
      /** A conversation asked for the verification dialog; the browser opens it once per id. */
      unlockRequest: current.unlockRequest !== null && current.unlockRequest !== undefined ? current.unlockRequest.id : '',
      /** Whether the host can raise the system dialog without the browser. */
      native: { ...nativeCache, enrolled: current.nativeEnrolled === true },
      credential: publicCredential(current.credential),
      /** The classification page is only reachable — and only accepted — in PRIVATE. */
      settingsEditable: current.mode === 'private',
      job: jobSummary(),
      bundlesReady: bundleCache.at !== 0,
      requirePin: config.requirePin === true,
      unlocked: current.mode === 'private' && (current.pin === null || unlockedAt > 0),
      config: {
        presets,
        keepPrivateAcrossRestart: config.keepPrivateAcrossRestart === true,
        hideWorkspaceRows: config.hideWorkspaceRows !== false,
        adoptDefaultPreset: config.adoptDefaultPreset === true,
      },
      sets: {
        privateBundles: current.privateBundles,
        publicBundles: current.publicBundles,
        privateWorkspaces: current.privateWorkspaces,
        publicWorkspaces: current.publicWorkspaces,
        privateSessions: current.privateSessions,
        publicSessions: current.publicSessions,
      },
      bundles: bundles.map((bundle) => ({
        ...bundle,
        classification: classify(current.privateBundles, current.publicBundles, bundle.name),
      })),
      workspaces: workspaces.map((workspace) => ({
        ...workspace,
        classification: classify(current.privateWorkspaces, current.publicWorkspaces, workspace.id),
      })),
      sessions: sessions.map((session) => ({
        ...session,
        classification: classify(current.privateSessions, current.publicSessions, session.id),
      })),
      archived: current.archived,
      auditPath: store.auditPath,
      statePath: store.statePath,
      lastError,
    }
  }

  /**
   * Reconcile the profile with the stored mode. Idempotent: it applies only the
   * differences, and rolls back the bundle selections it changed when a later
   * step fails. Used by a switch, by a marking change, and by a cold start.
   */
  /**
   * Archive one session through the registry.
   *
   * DSH 0.3 refuses with `WorkspaceActiveSessionError` while the session still has work
   * running (its own turn, a job, a subagent, an active schedule). A private session
   * must not stay visible in NORMAL, so when that refusal arrives the work is stopped
   * the way the user's own stop action does (`stopActivity: true`) and the archive is
   * retried. The caller records which kinds of activity were stopped.
   */
  async function archiveOne(sessionId) {
    const registry = services.workspaceRegistry
    try {
      await registry.archiveSession(sessionId)
      return { stopped: null }
    } catch (error) {
      if (error?.name !== 'WorkspaceActiveSessionError') throw error
      const activity = Array.isArray(error.activity)
        ? error.activity.map((entry) => String(entry?.kind ?? 'unknown'))
        : []
      await registry.archiveSession(sessionId, { stopActivity: true })
      return { stopped: activity }
    }
  }

  async function reconcile({ actor = 'system', origin = '', reason = 'reconcile', sessionId } = {}) {
    try { absorbNew({ reason, actor: 'system', origin }) } catch (error) { log(`absorb failed: ${messageOf(error)}`) }
    const current = state()
    const manager = services.pluginManager
    const registry = services.workspaceRegistry
    const applied = []
    const archivedNow = []
    const activityStopped = []
    const unarchived = []
    const problems = []
    /** Vault entries installed / uninstalled during this reconcile, for the audit and rollback. */
    const installedNow = []
    const removedNow = []
    let rollbackVault = [...current.vault]
    const next = { ...current }
    // Timing is diagnostic, not decoration: a profile reload per bundle is the one
    // step that can make a switch feel like a hang.
    const startedAt = Date.now()
    const timings = []
    noteProgress('await-idle')
    // A bundle toggle disposes live agents, so the calling session gets to finish its
    // turn first. Bounded: a long agent run must not park the queue forever.
    const idle = await awaitIdle(sessionId)
    if (idle.waited > 0) timings.push({ step: 'await-idle', ms: idle.waited })
    if (idle.cancelled === true) {
      // Nothing was toggled yet, so a superseding request can take over cleanly.
      return { ok: false, cancelled: true, error: 'superseded', mode: current.mode, problems: [], timings }
    }

    try {
      if (manager !== undefined) {
        const listingAt = Date.now()
        let bundles = await bundleSnapshot({ fresh: true })
        timings.push({ step: 'listBundles', ms: Date.now() - listingAt })

        // PRIVATE: bring back what NORMAL uninstalled. With vaulting switched off
        // (vaultPrivateBundles: false) a leftover vault is drained in any mode instead:
        // the bundle is reinstalled and NORMAL then only switches it off.
        if ((next.mode === 'private' || config.vaultPrivateBundles === false) && next.vault.length > 0 && typeof manager.installBundle === 'function') {
          const restored = []
          for (const item of next.vault) {
            if (cancelRequested) throw new Error('superseded by a newer request')
            if (bundles.some((bundle) => bundle.name === item.name && bundle.installed === true)) {
              restored.push(item.name)
              continue
            }
            const installAt = Date.now()
            noteProgress(`install:${item.name}`)
            try {
              const result = await manager.installBundle(item.spec)
              timings.push({ step: `install:${item.name}`, ms: Date.now() - installAt })
              const application = result?.application ?? 'unknown'
              if (application === 'failed' || application === 'cancelled') {
                problems.push(`reinstall ${item.name}: ${application}`)
                continue
              }
              restored.push(item.name)
              installedNow.push(item)
            } catch (error) {
              timings.push({ step: `install:${item.name}`, ms: Date.now() - installAt })
              problems.push(`reinstall ${item.name}: ${messageOf(error)}`)
            }
          }
          if (restored.length > 0) {
            next.vault = next.vault.filter((item) => !restored.includes(item.name))
            store.write(next)
            bundles = await bundleSnapshot({ fresh: true })
          }
        }

        let disabledByMode = [...current.disabledByMode]
        for (const bundle of bundles) {
          // A newer request supersedes this one; stop before moving another bundle and
          // let the rollback put back what this one already changed.
          if (cancelRequested) throw new Error('superseded by a newer request')
          const baseWant = desiredBundleEnabled(current, bundle)
          const guardList = Array.isArray(config.sessionVaultGuardedPlugins) ? config.sessionVaultGuardedPlugins : ['dsh-context']
          const want = config.sessionVault === true && next.mode === 'normal' && guardList.includes(bundle.name) ? false : baseWant
          if (want === bundle.enabled) continue
          const stepAt = Date.now()
          noteProgress(`${want ? 'enable' : 'disable'}:${bundle.name}`)
          const result = await manager.setBundleEnabled(bundle.name, want)
          timings.push({ step: `${want ? 'enable' : 'disable'}:${bundle.name}`, ms: Date.now() - stepAt })
          const application = result?.application ?? 'unknown'
          applied.push({ name: bundle.name, to: want, application })
          if (application === 'failed' || application === 'cancelled') {
            throw new Error(`bundle "${bundle.name}" ${want ? 'enable' : 'disable'} ${application}`)
          }
          if (application === 'restart-required') {
            problems.push(`${bundle.name}: saved, needs a restart (${result.restartReason ?? 'unknown'})`)
          }
          disabledByMode = want ? without(disabledByMode, bundle.name) : push(disabledByMode, bundle.name)
        }
        next.disabledByMode = disabledByMode
        // Refill the cache from the listing that was just read plus the toggles that
        // were just applied. Invalidating here would make the immediate state read
        // pay a second multi-second `listBundles()` for information already in hand.
        if (applied.length > 0) {
          const toggled = new Map(applied.map((item) => [item.name, item.to]))
          bundleCache = {
            at: Date.now(),
            value: bundleCache.value.map((bundle) => toggled.has(bundle.name)
              ? { ...bundle, enabled: toggled.get(bundle.name) }
              : bundle),
          }
        }

        // NORMAL: a disabled bundle is still installed, and DSH 0.3.0 keeps listing it
        // in the Plugins page and in @-mentions. To be truly absent, uninstall it into
        // the vault; PRIVATE reinstalls from the recorded spec. Opt out with
        // `vaultPrivateBundles: false`, which only switches the bundle off.
        if (config.vaultPrivateBundles !== false && next.mode === 'normal' && typeof manager.removeBundle === 'function') {
          let removedAny = false
          for (const bundle of bundles) {
            if (!next.privateBundles.includes(bundle.name)) continue
            const enabledNow = applied.find((item) => item.name === bundle.name)?.to ?? bundle.enabled
            if (bundle.installed === false || enabledNow === true || bundle.removable !== true) continue
            if (cancelRequested) throw new Error('superseded by a newer request')
            const removeAt = Date.now()
            noteProgress(`remove:${bundle.name}`)
            try {
              const result = await manager.removeBundle(bundle.name)
              timings.push({ step: `remove:${bundle.name}`, ms: Date.now() - removeAt })
              const application = result?.application ?? 'unknown'
              if (application === 'failed' || application === 'cancelled') {
                problems.push(`remove ${bundle.name}: ${describeChange(result)}`)
                continue
              }
            } catch (error) {
              timings.push({ step: `remove:${bundle.name}`, ms: Date.now() - removeAt })
              problems.push(`remove ${bundle.name}: ${messageOf(error)}`)
              continue
            }
            const item = {
              name: bundle.name,
              spec: restoreSpec(bundle),
              version: typeof bundle.version === 'string' ? bundle.version : '',
              removedAt: new Date().toISOString(),
            }
            if (!next.vault.some((entry) => entry.name === bundle.name)) next.vault = [...next.vault, item]
            removedNow.push(item)
            // Persist at once: a crash after the uninstall must not lose the spec that
            // brings the bundle back.
            store.write(next)
            removedAny = true
          }
          if (removedAny) bundleCache = { at: 0, value: [] }
        }
      } else {
        problems.push('pluginManager is unavailable, so no plugin was switched')
      }

      if (registry !== undefined) {
        const hidden = hiddenSessionIds(current)
        const already = new Set(archivedByRegistry())
        // The ROOT development conversation must stay visible and usable in NORMAL. Whatever
        // archived it (an older build, DSH itself), give it back on every reconcile.
        const rootId = typeof current.rootSession === 'string' && current.rootSession !== '' ? current.rootSession : ''
        let rootRestored = false
        if (rootId !== '' && already.has(rootId)) {
          try {
            await registry.unarchiveSession(rootId)
            already.delete(rootId)
            rootRestored = true
            unarchived.push(rootId)
            audit('system', 'root', 'root-unarchived', { sessionId: rootId })
          } catch (error) {
            problems.push(`unarchive ROOT ${rootId}: ${messageOf(error)}`)
          }
        }
        // Records we created are ours to restore. A session the user archived by hand
        // is remembered only so a later switch does not try to restore it.
        const owned = current.archived.filter((record) => record.reason !== 'already-archived')
        const foreign = current.archived.filter((record) => record.reason === 'already-archived')

        if (current.mode === 'private') {
          for (const record of owned) {
            try {
              if (already.has(record.sessionId)) await registry.unarchiveSession(record.sessionId)
              unarchived.push(record.sessionId)
            } catch (error) {
              problems.push(`unarchive ${record.sessionId}: ${messageOf(error)}`)
            }
          }
          next.archived = []
        } else {
          const keep = foreign.filter((record) => hidden.includes(record.sessionId))
          // A marking that was removed while NORMAL must give the session back.
          for (const record of owned) {
            if (hidden.includes(record.sessionId)) {
              keep.push(record)
              continue
            }
            try {
              if (already.has(record.sessionId)) await registry.unarchiveSession(record.sessionId)
              unarchived.push(record.sessionId)
            } catch (error) {
              problems.push(`restore ${record.sessionId}: ${messageOf(error)}`)
            }
          }
          for (const sessionId of hidden) {
            if (keep.some((record) => record.sessionId === sessionId)) continue
            if (already.has(sessionId)) {
              keep.push({ sessionId, archivedAt: new Date().toISOString(), reason: 'already-archived' })
              continue
            }
            const stepAt = Date.now()
            try {
              const outcome = await archiveOne(sessionId)
              keep.push({ sessionId, archivedAt: new Date().toISOString(), reason: 'private' })
              archivedNow.push(sessionId)
              if (outcome.stopped !== null) activityStopped.push({ sessionId, activity: outcome.stopped })
            } catch (error) {
              problems.push(`archive ${sessionId}: ${messageOf(error)}`)
            }
            timings.push({ step: `archive:${sessionId}`, ms: Date.now() - stepAt })
          }
          next.archived = keep
        }
        if (rootId !== '') next.archived = next.archived.filter((record) => record.sessionId !== rootId)
      } else {
        problems.push('workspaceRegistry is unavailable, so no session was archived')
      }

      if (config.sessionVault === true) {
        // NORMAL physically moves private session logs + their caches into the session vault;
        // PRIVATE moves every vaulted session back. Runs before the state write commits.
        const vaultHome = path.dirname(store.dir)
        try {
          if (next.mode === 'private') {
            const report = restoreSessions(vaultHome)
            for (const item of [...(report.errors ?? []), ...(report.conflicts ?? [])]) problems.push(`session-vault restore ${item.id ?? item.kind ?? ''}: ${item.error}`)
            for (const item of (report.caches ?? []).filter((entry) => entry.error)) problems.push(`session-vault cache ${item.id ?? item.kind ?? ''}: ${item.error}`)
            audit(actor, origin, 'session-vault', { mode: 'private', restored: (report.restored ?? []).map((item) => item.id), conflicts: report.conflicts?.length ?? 0, errors: report.errors?.length ?? 0 })
          } else {
            const report = vaultSessions(vaultHome, hiddenSessionIds(next))
            for (const item of report.errors ?? []) problems.push(`session-vault ${item.id ?? ''}: ${item.error}`)
            for (const item of (report.caches ?? []).filter((entry) => entry.error)) problems.push(`session-vault cache ${item.id ?? item.kind ?? ''}: ${item.error}`)
            audit(actor, origin, 'session-vault', { mode: 'normal', moved: (report.moved ?? []).map((item) => item.id), missing: (report.missing ?? []).length, errors: report.errors?.length ?? 0 })
          }
        } catch (error) {
          problems.push(`session-vault: ${messageOf(error)}`)
        }
      }

      store.write(next)
      emitMode(next.mode)
      timings.push({ step: 'total', ms: Date.now() - startedAt })
      audit(actor, origin, reason, {
        mode: next.mode,
        bundles: applied,
        archived: archivedNow,
        unarchived,
        problems,
        timings,
        ...activityStopped.length > 0 ? { activityStopped } : {},
        ...installedNow.length > 0 ? { reinstalled: installedNow.map((item) => item.name) } : {},
        ...removedNow.length > 0 ? { uninstalled: removedNow.map((item) => item.name) } : {},
        ...idle.waited > 0 ? { idle } : {},
      })
      lastError = problems.length === 0 ? '' : problems.join('; ')
      return {
        ok: true,
        mode: next.mode,
        bundles: applied,
        archived: archivedNow,
        unarchived,
        problems,
        timings,
        ...activityStopped.length > 0 ? { activityStopped } : {},
        ...installedNow.length > 0 ? { reinstalled: installedNow.map((item) => item.name) } : {},
        ...removedNow.length > 0 ? { uninstalled: removedNow.map((item) => item.name) } : {},
      }
    } catch (error) {
      // Undo the vault moves this attempt made: a bundle NORMAL uninstalled goes back
      // in, and one PRIVATE reinstalled is removed again. Whatever could not be put
      // back stays recorded in the vault so the next attempt can finish the job.
      for (const item of [...removedNow].reverse()) {
        try {
          await services.pluginManager.installBundle(item.spec)
        } catch (rollbackError) {
          problems.push(`rollback reinstall ${item.name}: ${messageOf(rollbackError)}`)
        }
      }
      for (const item of [...installedNow].reverse()) {
        try {
          await services.pluginManager.removeBundle(item.name)
        } catch (rollbackError) {
          // Still installed after a failed rollback: keep it out of the vault.
          rollbackVault = rollbackVault.filter((entry) => entry.name !== item.name)
          problems.push(`rollback remove ${item.name}: ${messageOf(rollbackError)}`)
        }
      }
      for (const step of [...applied].reverse()) {
        try {
          await services.pluginManager.setBundleEnabled(step.name, !step.to)
        } catch (rollbackError) {
          problems.push(`rollback ${step.name}: ${messageOf(rollbackError)}`)
        }
      }
      for (const sessionId of archivedNow) {
        try {
          await registry.unarchiveSession(sessionId)
        } catch (rollbackError) {
          problems.push(`rollback unarchive ${sessionId}: ${messageOf(rollbackError)}`)
        }
      }
      for (const sessionId of unarchived) {
        try {
          await registry.archiveSession(sessionId)
        } catch (rollbackError) {
          problems.push(`rollback archive ${sessionId}: ${messageOf(rollbackError)}`)
        }
      }
      store.write({ ...current, vault: rollbackVault })
      emitMode(current.mode)
      lastError = messageOf(error)
      // The thrown error is a problem too: callers retry on a non-empty list, and a
      // failed toggle that only reached `lastError` used to end the attempt silently.
      if (!problems.some((item) => item.includes(lastError))) problems.push(lastError)
      audit(actor, origin, `${reason}-failed`, { error: lastError, problems })
      return { ok: false, rolledBack: true, mode: current.mode, error: lastError, problems, timings }
    }
  }

  /** Create or reuse the one-shot session that carries a mode into a started conversation. */
  async function openTempSession(target, sessionId) {
    const controller = services.sessionController
    const agents = services.agents
    if (controller === undefined || agents === undefined) return { skipped: 'no agent services' }
    if (typeof sessionId !== 'string' || sessionId === '') return { skipped: 'no session' }
    let agent
    try {
      agent = agents.get(sessionId)
    } catch {
      agent = undefined
    }
    if (agent === undefined) return { skipped: 'session is not live' }

    let started = false
    try {
      const boundary = agents.turnBoundaryOf(agent.session)
      started = boundary.openTurnStartSeq !== null || boundary.lastTurn > 0
    } catch {
      started = false
    }
    const presetId = target === 'private' ? presets.private : presets.normal

    if (!started) {
      try {
        const applied = await services.agentPresets?.select(agent, presetId)
        return { selectedPreset: applied ?? presetId }
      } catch (error) {
        return { skipped: `preset select refused: ${messageOf(error)}` }
      }
    }

    let cwd
    try {
      cwd = services.workingDirectory?.get(agent.session)
    } catch {
      cwd = undefined
    }
    try {
      const created = await controller.create({ cwd, agentPreset: presetId })
      const tempSessionId = created?.sessionId
      if (typeof tempSessionId !== 'string') return { skipped: 'create returned no session id' }
      const current = state()
      const previous = current.tempSessions.filter((id) => id !== tempSessionId)
      for (const stale of previous) {
        try {
          await archiveOne(stale)
        } catch (error) {
          log(`temp session ${stale} not archived: ${messageOf(error)}`)
        }
      }
      store.write({ ...current, tempSessions: [tempSessionId] })
      return { tempSessionId, archivedPrevious: previous }
    } catch (error) {
      return { skipped: `temp session failed: ${messageOf(error)}` }
    }
  }

  /**
   * Switch the profile-wide mode. `pin` is required to enter PRIVATE when a PIN is
   * stored and `requirePin` is on; leaving never asks, because leaving is what
   * hides things again.
   */
  async function switchTo(target, { pin, sessionId, actor = 'ui', origin = '', unlocked = false } = {}) {
    if (target !== 'normal' && target !== 'private') return { ok: false, error: `unknown mode "${target}"` }
    const current = state()
    if (target === 'private' && config.requirePin === true && current.pin !== null && unlocked !== true) {
      if (!verifyPin(String(pin ?? ''), current.pin)) {
        audit(actor, origin, 'switch-rejected', { target, reason: 'pin' })
        return { ok: false, error: 'pin-mismatch' }
      }
      unlockedAt = Date.now()
    }
    // No `busy` latch here on purpose: the job queue is what serializes switches, and a
    // latch set by a job whose promise a recomposition orphaned would refuse every
    // later switch — the same dead end the exit button had.
    store.write({ ...current, mode: target })
    const result = await reconcile({ actor, origin, reason: `switch-${target}`, sessionId })
    if (!result.ok) {
      store.write({ ...state(), mode: current.mode })
      return result
    }
    // A mode with a PIN never survives a restart unlocked unless asked to.
    if (target === 'private') unlockedAt = Date.now()
    else unlockedAt = 0
    const temp = await openTempSession(target, sessionId)
    return { ...result, ...temp }
  }

  /**
   * The job that is still going to do something, or null. A job that has been
   * "running" for longer than any switch can take is abandoned first: an exit button
   * must never be blocked forever by a promise a recomposition orphaned.
   */
  function pendingJob() {
    if (job === null) return null
    if (job.status === 'running' && jobStale(job)) {
      abandonStaleJob()
      return null
    }
    return job.status === 'queued' || job.status === 'running' ? job : null
  }

  /**
   * Accept a switch and return before it runs.
   *
   * The route answers 202 and the browser poll sees the result, because the switch
   * itself recomposes the profile: doing that under a live request is what aborted
   * the caller's own tool call in the first place. The PIN is still checked here, on
   * the request path, so a wrong PIN never becomes a queued job.
   *
   * A request that arrives while another job runs is queued (and the running one is
   * asked to stand down before it touches a bundle) instead of being refused: a
   * refusal left the user clicking a button that could never do anything.
   */
  function requestSwitch(target, { pin, sessionId, actor = 'ui', origin = '', unlocked = false } = {}) {
    if (target !== 'normal' && target !== 'private') return { ok: false, error: `unknown mode "${target}"` }
    const pending = pendingJob()
    if (pending !== null && pending.kind === `switch-${target}`) {
      return { ok: true, accepted: true, duplicate: true, job: jobSummary() }
    }
    const current = state()
    if (target === 'private' && config.requirePin === true && current.pin !== null && unlocked !== true) {
      if (!verifyPin(String(pin ?? ''), current.pin)) {
        audit(actor, origin, 'switch-rejected', { target, reason: 'pin' })
        return { ok: false, error: 'pin-mismatch' }
      }
    }
    const accepted = scheduleJob(`switch-${target}`, () => switchTo(target, { pin, sessionId, actor, origin, unlocked }))
    // Ask the job ahead of us to stop at its idle wait; scheduling it first means a
    // task that starts immediately clears the flag again.
    if (pending !== null) cancelRequested = true
    return { ok: true, accepted: true, queued: pending !== null, mode: target, job: accepted }
  }

  /** Accept a reconcile (a marking change, a manual retry) without waiting for it. */
  function requestReconcile({ reason = 'mark', sessionId, actor = 'ui', origin = '' } = {}) {
    const pending = pendingJob()
    const accepted = scheduleJob(reason, () => reconcile({ actor, origin, reason, sessionId }))
    if (pending !== null) cancelRequested = true
    return { ok: true, accepted: true, queued: pending !== null, job: accepted }
  }

  function mark(kind, id, classification, { actor = 'ui', origin = '' } = {}) {
    if (!CLASSIFICATIONS.has(classification)) return { ok: false, error: `unknown classification "${classification}"` }
    if (typeof id !== 'string' || id === '') return { ok: false, error: 'missing id' }
    if (kind === 'bundle' && id === SELF_BUNDLE) return { ok: false, error: 'this bundle cannot be marked private' }
    const current = state()
    const pairs = {
      bundle: ['privateBundles', 'publicBundles'],
      workspace: ['privateWorkspaces', 'publicWorkspaces'],
      session: ['privateSessions', 'publicSessions'],
    }
    const pair = pairs[kind]
    if (pair === undefined) return { ok: false, error: `unknown kind "${kind}"` }
    // A conversation is adjusted as a whole group only: changing the parent (or any
    // member) moves every child conversation with it.
    const group = kind === 'session' ? groupMembersOf(id) : [id]
    if (kind === 'session' && current.rootSession && group.includes(current.rootSession) && current.mode !== 'private') {
      return { ok: false, error: 'private-mode-required' }
    }
    // An archived conversation keeps the mode it had when it was archived, and is no
    // longer adjustable (neither alone nor through its group).
    if (kind === 'session' && group.some((target) => isSessionArchived(target))) {
      return { ok: false, error: 'archived-session' }
    }
    const [privateKey, publicKey] = pair
    let priv = current[privateKey]
    let pub = current[publicKey]
    for (const target of group) {
      priv = without(priv, target)
      pub = without(pub, target)
    }
    for (const target of group) {
      if (classification === 'private') priv = push(priv, target)
      else pub = push(pub, target)
    }
    // Changing ROOT back to an ordinary private or regular conversation removes its
    // ROOT status: it is just a conversation of that class afterwards.
    const releasesRoot = kind === 'session' && typeof current.rootSession === 'string' && current.rootSession !== '' && group.includes(current.rootSession)
    store.write({ ...current, [privateKey]: priv, [publicKey]: pub, ...(releasesRoot ? { rootSession: null } : {}) })
    audit(actor, origin, 'mark', { kind, id, classification, ...(group.length > 1 ? { group } : {}), ...(releasesRoot ? { releasedRoot: current.rootSession } : {}) })
    if (releasesRoot) audit(actor, origin, 'root-released', { root: current.rootSession, classification })
    return { ok: true, ...(group.length > 1 ? { group } : {}), ...(releasesRoot ? { releasedRoot: current.rootSession } : {}) }
  }

  /**
   * Recovering a forgotten password.
   *
   * The authority is the computer itself: a platform-authenticator gesture
   * (Windows Hello, which accepts the PC PIN or a fingerprint) either matches the
   * registered credential or registers one on the spot. A successful gesture issues
   * a single-use token that lets the caller replace the password without the old
   * one. Nothing here weakens the normal path: without a gesture there is no token.
   */
  const recoveryTokens = new Map()
  const RECOVERY_TTL_MS = 5 * 60_000

  function issueRecovery() {
    const now = Date.now()
    for (const [token, expiresAt] of recoveryTokens) if (expiresAt <= now) recoveryTokens.delete(token)
    const token = createChallenge().value
    recoveryTokens.set(token, now + RECOVERY_TTL_MS)
    return token
  }

  function consumeRecovery(token) {
    const key = String(token ?? '')
    if (key === '') return false
    const expiresAt = recoveryTokens.get(key)
    if (expiresAt === undefined) return false
    recoveryTokens.delete(key)
    return expiresAt > Date.now()
  }

  function setPin(pin, { confirm, currentPin, recovery, actor = 'ui', origin = '' } = {}) {
    const current = state()
    const text = typeof pin === 'string' ? pin : ''
    // Validate before redeeming anything: a malformed request must not burn a
    // single-use recovery token.
    if (text.length < 4) return { ok: false, error: 'pin-too-short' }
    // The confirmation is checked here as well as in the form: a second field the
    // server ignores is a field that can be dropped by any caller.
    if (confirm !== undefined && String(confirm) !== text) return { ok: false, error: 'pin-confirm-mismatch' }
    const recovered = current.pin !== null && consumeRecovery(recovery)
    if (current.pin !== null && !recovered && !verifyPin(String(currentPin ?? ''), current.pin)) {
      return { ok: false, error: 'current-pin-mismatch' }
    }
    store.write({ ...current, pin: hashPin(text) })
    audit(actor, origin, recovered ? 'pin-recovered' : 'pin-set', { algorithm: 'scrypt', ...recovered ? { via: 'platform-authenticator' } : {} })
    return { ok: true, recovered }
  }

  function clearPin({ currentPin, actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.pin !== null && !verifyPin(String(currentPin ?? ''), current.pin)) {
      return { ok: false, error: 'current-pin-mismatch' }
    }
    store.write({ ...current, pin: null })
    audit(actor, origin, 'pin-cleared', {})
    return { ok: true }
  }

  /* ------------------------------------------------------------------ authenticator app
   *
   * The WebAuthn path needs the browser to expose PublicKeyCredential. Some builds do
   * not, and there the only unlock was the password. A TOTP seed is checked here
   * instead: the browser only has to send six digits.
   *
   * The seed is a shared secret — whoever reads the state file can mint codes — so this
   * is an additional factor, never the only one, and attempts are throttled.
   */

  const TOTP_WINDOW_MS = 60_000
  const TOTP_MAX_PER_WINDOW = 5
  const TOTP_MAX_FAILURES = 10
  const TOTP_LOCK_MS = 5 * 60_000
  /** An enrolment secret lives in memory until a code proves the app imported it. */
  let pendingTotp = null
  let totpAttempts = { windowStart: 0, inWindow: 0, failures: 0, lockedUntil: 0 }

  function totpGate(now) {
    if (totpAttempts.lockedUntil > now) {
      return { ok: false, error: 'totp-locked', retryInMs: totpAttempts.lockedUntil - now }
    }
    if (now - totpAttempts.windowStart > TOTP_WINDOW_MS) {
      totpAttempts.windowStart = now
      totpAttempts.inWindow = 0
    }
    if (totpAttempts.inWindow >= TOTP_MAX_PER_WINDOW) {
      return { ok: false, error: 'totp-throttled', retryInMs: TOTP_WINDOW_MS - (now - totpAttempts.windowStart) }
    }
    totpAttempts.inWindow += 1
    return { ok: true }
  }

  function noteTotpFailure(now) {
    totpAttempts.failures += 1
    if (totpAttempts.failures >= TOTP_MAX_FAILURES) totpAttempts.lockedUntil = now + TOTP_LOCK_MS
  }

  function resetTotpFailures() {
    totpAttempts = { windowStart: Date.now(), inWindow: 0, failures: 0, lockedUntil: 0 }
  }

  /** Start an enrolment: returns the seed and the otpauth URI to import. */
  function beginTotp({ digits = 6, stepSeconds = 30, account = '', actor = 'ui', origin = '' } = {}) {
    if (state().mode !== 'private') return { ok: false, error: 'settings-locked' }
    const secret = generateSecret()
    const shape = { digits: digits === 8 ? 8 : 6, stepSeconds: stepSeconds === 60 ? 60 : 30 }
    pendingTotp = { secret, ...shape, at: Date.now() }
    audit(actor, origin, 'totp-begun', { digits: shape.digits, period: shape.stepSeconds })
    return {
      ok: true,
      secret,
      digits: shape.digits,
      stepSeconds: shape.stepSeconds,
      uri: otpauthUri({
        secret,
        account: typeof account === 'string' && account !== '' ? account : 'private-mode',
        issuer: 'DeepSeek Harness',
        digits: shape.digits,
        stepSeconds: shape.stepSeconds,
      }),
    }
  }

  /**
   * Finish an enrolment with one code from the app.
   *
   * The code is checked in the same step it is imported with `lastStep`, so the very
   * first window cannot be replayed afterwards.
   */
  function enableTotp({ code, account = '', actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'settings-locked' }
    const pending = pendingTotp
    if (pending === null) return { ok: false, error: 'totp-not-started' }
    const now = Date.now()
    const gate = totpGate(now)
    if (!gate.ok) {
      audit(actor, origin, 'totp-enable-throttled', { error: gate.error })
      return gate
    }
    const result = verifyTotp(pending.secret, code, {
      digits: pending.digits,
      stepSeconds: pending.stepSeconds,
      window: 1,
      lastStep: null,
    })
    if (!result.ok) {
      noteTotpFailure(now)
      audit(actor, origin, 'totp-enable-rejected', { reason: result.reason })
      return { ok: false, error: `totp-${result.reason}` }
    }
    store.write({
      ...current,
      totp: {
        secret: pending.secret,
        digits: pending.digits,
        stepSeconds: pending.stepSeconds,
        lastStep: result.step,
        createdAt: new Date().toISOString(),
      },
    })
    pendingTotp = null
    resetTotpFailures()
    audit(actor, origin, 'totp-enabled', { digits: pending.digits, period: pending.stepSeconds })
    return { ok: true, verified: true }
  }

  /**
   * Check a code for `verify` (prove it works), `recover` (issue a reset token) or
   * `unlock` (the default: drop the barrier and switch to PRIVATE).
   */
  function finishTotp({ purpose = 'unlock', code, actor = 'ui', origin = '', sessionId } = {}) {
    const current = state()
    if (current.totp === null) return { ok: false, error: 'no-totp' }
    const now = Date.now()
    const gate = totpGate(now)
    if (!gate.ok) {
      audit(actor, origin, 'totp-throttled', { error: gate.error, purpose })
      return gate
    }
    const result = verifyTotp(current.totp.secret, code, {
      digits: current.totp.digits,
      stepSeconds: current.totp.stepSeconds,
      window: 1,
      lastStep: current.totp.lastStep,
    })
    if (!result.ok) {
      noteTotpFailure(now)
      const error = result.reason === 'replayed' ? 'totp-replayed' : 'totp-invalid'
      audit(actor, origin, purpose === 'recover' ? 'totp-recover-rejected' : 'totp-rejected', { reason: result.reason })
      return { ok: false, error }
    }
    store.write({
      ...current,
      totp: { ...current.totp, lastStep: result.step },
    })
    resetTotpFailures()
    if (purpose === 'verify') {
      audit(actor, origin, 'totp-verified', {})
      return { ok: true, verified: true }
    }
    if (purpose === 'recover') {
      audit(actor, origin, 'totp-recovery', {})
      return { ok: true, recovery: issueRecovery() }
    }
    unlockedAt = Date.now()
    audit(actor, origin, 'unlock-totp', {})
    return { ...requestSwitch('private', { actor, origin, sessionId, unlocked: true }), unlocked: true }
  }

  function clearTotp({ currentPin, actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.pin !== null && !verifyPin(String(currentPin ?? ''), current.pin)) {
      return { ok: false, error: 'current-pin-mismatch' }
    }
    store.write({ ...current, totp: null })
    pendingTotp = null
    audit(actor, origin, 'totp-cleared', {})
    return { ok: true }
  }

  /* ---------------------------------------------------------- the OS's own prompt
   *
   * When the page cannot reach `PublicKeyCredential`, the host can still raise the
   * system dialog itself (Windows Hello via WinRT, Touch ID via Electron). That
   * verdict is a boolean, not a signed assertion, so it is a front lock rather than a
   * cryptographic factor — but it is a real system control, which the password alone
   * is not.
   */

  let nativeCache = {
    platform: native?.platform ?? 'unknown',
    label: native?.label ?? 'system verification',
    available: false,
    reason: 'unprobed',
  }

  async function probeNative() {
    if (native === null || typeof native.status !== 'function') {
      nativeCache = { ...nativeCache, available: false, reason: 'unsupported' }
      return nativeCache
    }
    try {
      const result = await native.status()
      nativeCache = {
        platform: result?.platform ?? nativeCache.platform,
        label: result?.label ?? nativeCache.label,
        available: result?.available === true,
        reason: String(result?.reason ?? ''),
      }
    } catch (error) {
      log(`native probe failed: ${messageOf(error)}`)
      nativeCache = { ...nativeCache, available: false, reason: 'probe-failed' }
    }
    return nativeCache
  }

  function nativeStatus() {
    return nativeCache
  }

  /** Switch the platform-authenticator unlock off again. */
  function clearNativeEnrollment({ actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.nativeEnrolled !== true) return { ok: true, unchanged: true }
    store.write({ ...current, nativeEnrolled: false })
    audit(actor, origin, 'native-cleared', {})
    return { ok: true }
  }

  /** PRIVATE only: archive a conversation by hand. Its classification is left as it was. */
  async function archiveSession(sessionId, { actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'private-mode-required' }
    if (typeof sessionId !== 'string' || sessionId === '') return { ok: false, error: 'missing-id' }
    if (sessionId === current.rootSession) return { ok: false, error: 'root-protected' }
    const registry = services.workspaceRegistry
    if (registry === undefined || typeof registry.archiveSession !== 'function') return { ok: false, error: 'unavailable' }
    try {
      try {
        await registry.archiveSession(sessionId)
      } catch (error) {
        await registry.archiveSession(sessionId, { stopActivity: true })
      }
    } catch (error) {
      return { ok: false, error: `archive-failed: ${messageOf(error)}` }
    }
    audit(actor, origin, 'session-archived', { sessionId })
    return { ok: true, sessionId, archived: true }
  }

  /**
   * PRIVATE only, archived conversations only: delete one conversation for good.
   * DSH 0.3.0 has no public session-delete API, so this removes the session's stored log
   * directory under <DSH_HOME>/sessions, detaches it from its workspace record, and
   * forgets it in the privacy state. ROOT cannot be deleted.
   */
  async function deleteSession(sessionId, { actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.mode !== 'private') return { ok: false, error: 'private-mode-required' }
    if (typeof sessionId !== 'string' || sessionId === '') return { ok: false, error: 'missing-id' }
    if (sessionId === current.rootSession) return { ok: false, error: 'root-protected' }
    if (!isSessionArchived(sessionId)) return { ok: false, error: 'archive-first' }
    const registry = services.workspaceRegistry
    const removed = []
    try {
      const workspaces = registry !== undefined && typeof registry.list === 'function' ? registry.list() : []
      for (const workspace of workspaces) {
        if (!Array.isArray(workspace.sessionIds) || !workspace.sessionIds.includes(sessionId)) continue
        const entity = typeof registry.get === 'function' ? registry.get(workspace.id) : undefined
        if (entity !== undefined && typeof entity.detachSession === 'function') await entity.detachSession(sessionId)
      }
    } catch (error) {
      log(`detach during delete failed: ${messageOf(error)}`)
    }
    const home = process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : path.join(os.homedir(), '.dsh')
    const sessionsRoot = path.join(home, 'sessions')
    try {
      if (existsSync(sessionsRoot)) {
        for (const group of readdirSync(sessionsRoot, { withFileTypes: true })) {
          if (!group.isDirectory()) continue
          const candidate = path.join(sessionsRoot, group.name, sessionId)
          if (existsSync(candidate)) {
            rmSync(candidate, { recursive: true, force: true })
            removed.push(candidate)
          }
        }
      }
    } catch (error) {
      return { ok: false, error: `delete-failed: ${messageOf(error)}` }
    }
    if (removed.length === 0) return { ok: false, error: 'nothing-on-disk' }
    const after = state()
    const next = { ...after }
    for (const key of ['privateSessions', 'publicSessions']) next[key] = after[key].filter((id) => id !== sessionId)
    next.archived = (after.archived ?? []).filter((record) => record.sessionId !== sessionId)
    store.write(next)
    audit(actor, origin, 'session-deleted', { sessionId, removed: removed.length })
    return { ok: true, sessionId, deleted: true }
  }

  /** Raise the system dialog and act on the verdict, like the other unlock paths. */
  async function finishNative({ purpose = 'unlock', sessionId, actor = 'ui', origin = '' } = {}) {
    if (native === null || typeof native.verify !== 'function') return { ok: false, error: 'native-unavailable' }
    const message = purpose === 'recover'
      ? 'DSH 隐私模式：找回密码'
      : purpose === 'enroll' ? 'DSH 隐私模式：开启系统解锁（Windows Hello / 指纹 / 安全密钥）'
        : purpose === 'verify' ? 'DSH 隐私模式：验证系统凭据' : 'DSH 隐私模式：进入隐私模式'
    let verdict
    try {
      verdict = await native.verify(message)
    } catch (error) {
      log(`native verify threw: ${messageOf(error)}`)
      verdict = { ok: false, reason: 'prompt-failed' }
    }
    if (verdict?.ok !== true) {
      const reason = String(verdict?.reason ?? 'unknown')
      audit(actor, origin, 'native-rejected', { reason, purpose })
      return { ok: false, error: `native-${reason}` }
    }
    if (purpose === 'enroll') {
      // One system verification turns the platform authenticator on: from now on it can
      // be used (alongside the password) to enter PRIVATE mode.
      store.write({ ...state(), nativeEnrolled: true })
      audit(actor, origin, 'native-enrolled', { label: nativeCache.label })
      return { ok: true, enrolled: true }
    }
    if (purpose === 'verify') {
      audit(actor, origin, 'native-verified', {})
      return { ok: true, verified: true }
    }
    if (purpose === 'recover') {
      audit(actor, origin, 'native-recovery', {})
      return { ok: true, recovery: issueRecovery() }
    }
    unlockedAt = Date.now()
    audit(actor, origin, 'unlock-native', {})
    return { ...requestSwitch('private', { actor, origin, sessionId, unlocked: true }), unlocked: true }
  }

  /**
   * Classify many items in one write.
   *
   * A per-item loop over `/mark` would queue one reconcile per item, and the queue
   * refuses a second job — so a "set all" button would silently do nothing after the
   * first item. This applies the whole set, writes once, audits once, and leaves the
   * single reconcile to the caller.
   */
  function markMany(items, { actor = 'ui', origin = '' } = {}) {
    if (!Array.isArray(items) || items.length === 0) return { ok: false, error: 'nothing-to-apply' }
    if (items.length > 1000) return { ok: false, error: 'too-many-items' }
    const pairs = {
      bundle: ['privateBundles', 'publicBundles'],
      workspace: ['privateWorkspaces', 'publicWorkspaces'],
      session: ['privateSessions', 'publicSessions'],
    }
    const next = { ...state() }
    const counts = { private: 0, public: 0 }
    let applied = 0
    for (const item of items) {
      const pair = pairs[item?.kind]
      if (pair === undefined) continue
      const id = typeof item?.id === 'string' ? item.id : ''
      if (id === '') continue
      if (item.kind === 'bundle' && id === SELF_BUNDLE) continue
      // ROOT is changed from PRIVATE only, bulk included.
      if (item.kind === 'session' && next.rootSession === id && next.mode !== 'private') continue
      // Binary classification: anything that is not explicitly private or public is
      // ignored instead of being reset to a third state.
      if (item.classification !== 'private' && item.classification !== 'public') continue
      const classification = item.classification
      const [privateKey, publicKey] = pair
      const targets = item.kind === 'session' ? groupMembersOf(id) : [id]
      if (item.kind === 'session' && next.rootSession && targets.includes(next.rootSession) && next.mode !== 'private') continue
      if (item.kind === 'session' && targets.some((target) => isSessionArchived(target))) continue
      // ROOT changed back to private or public through a bulk action loses its ROOT status too.
      if (item.kind === 'session' && next.rootSession && targets.includes(next.rootSession)) next.rootSession = null
      for (const target of targets) {
        next[privateKey] = without(next[privateKey], target)
        next[publicKey] = without(next[publicKey], target)
        if (classification === 'private') {
          next[privateKey] = push(next[privateKey], target)
          counts.private += 1
        } else {
          next[publicKey] = push(next[publicKey], target)
          counts.public += 1
        }
      }
      applied += 1
    }
    if (applied === 0) return { ok: false, error: 'nothing-to-apply' }
    store.write(next)
    audit(actor, origin, 'mark-bulk', { applied, ...counts })
    return { ok: true, applied, counts }
  }

  /**
   * Fingerprint / passkey unlock.
   *
   * The fingerprint never reaches the Host: the browser asks the platform
   * authenticator for an assertion, and `lib/webauthn.js` checks it against the
   * public key stored at registration time. A verified assertion unlocks the same
   * front lock the PIN opens, then queues the PRIVATE switch like any other request.
   */
  function beginRegistration() {
    return {
      challenge: issueChallenge('register'),
      user: { name: 'dsh-privacy-mode', displayName: 'DSH 隐私模式' },
      rp: { name: 'DeepSeek Harness' },
    }
  }

  function finishRegistration({
    challenge, clientDataJSON, attestationObject, host, purpose,
    actor = 'ui', origin = '',
  } = {}) {
    if (!takeChallenge(challenge, 'register')) return { ok: false, error: 'challenge-expired' }
    let parsed
    try {
      parsed = verifyRegistration({ attestationObject, clientDataJSON, challenge, host })
    } catch (error) {
      audit(actor, origin, 'credential-rejected', { reason: messageOf(error) })
      return { ok: false, error: messageOf(error) }
    }
    const credential = { ...parsed, createdAt: new Date().toISOString(), label: 'platform' }
    store.write({ ...state(), credential })
    audit(actor, origin, 'credential-set', { id: `${String(credential.id).slice(0, 12)}…` })
    // The gesture that registered the credential is the same PC-PIN check that
    // recovery asks for, so it may authorize a password reset.
    if (purpose === 'recover') return { ok: true, credential: publicCredential(credential), recovery: issueRecovery() }
    return { ok: true, credential: publicCredential(credential) }
  }

  function beginAssertion() {
    const current = state()
    if (current.credential === null) return { ok: false, error: 'no-credential' }
    return {
      ok: true,
      challenge: issueChallenge('assert'),
      allowCredentials: [{ type: 'public-key', id: current.credential.id }],
    }
  }

  function finishAssertion({
    challenge, clientDataJSON, authenticatorData, signature, host, purpose,
    actor = 'ui', origin = '', sessionId,
  } = {}) {
    const current = state()
    if (current.credential === null) return { ok: false, error: 'no-credential' }
    if (!takeChallenge(challenge, 'assert')) return { ok: false, error: 'challenge-expired' }
    let signCount
    try {
      ({ signCount } = verifyAssertion({
        credential: current.credential,
        authenticatorData,
        clientDataJSON,
        signature,
        challenge,
        host,
      }))
    } catch (error) {
      const action = purpose === 'recover'
        ? 'recover-rejected'
        : purpose === 'verify' ? 'credential-verify-rejected' : 'unlock-rejected'
      audit(actor, origin, action, { reason: messageOf(error) })
      return { ok: false, error: messageOf(error) }
    }
    store.write({ ...current, credential: { ...current.credential, signCount } })
    if (purpose === 'verify') {
      // "Turn it on" runs this: the system dialog answered, so the credential works.
      audit(actor, origin, 'credential-verified', { signCount })
      return { ok: true, verified: true, signCount }
    }
    if (purpose === 'recover') {
      audit(actor, origin, 'recover-verified', {})
      return { ok: true, recovery: issueRecovery() }
    }
    unlockedAt = Date.now()
    audit(actor, origin, 'unlock-credential', {})
    return { ...requestSwitch('private', { actor, origin, sessionId, unlocked: true }), unlocked: true }
  }

  /**
   * A bundle installed now belongs to the mode it was installed in: installed in
   * PRIVATE it is a private plugin (and disappears when the profile returns to
   * NORMAL), installed in NORMAL it is an ordinary one. No bundle is toggled here —
   * the classification only changes what a later switch does.
   */
  function classifyInstalled(name) {
    if (typeof name !== 'string' || name.trim() === '' || name === SELF_BUNDLE) {
      return { ok: false, error: 'not-classifiable' }
    }
    const current = state()
    // A bundle already marked private stays private: reinstalling it (draining the vault
    // after an upgrade, or installing it by hand) must not turn it into a public one.
    if (current.privateBundles.includes(name) || current.vault.some((item) => item.name === name)) {
      return { ok: true, classification: 'private', unchanged: true }
    }
    const classification = current.mode === 'private' ? 'private' : 'public'
    const key = classification === 'private' ? 'privateBundles' : 'publicBundles'
    const otherKey = classification === 'private' ? 'publicBundles' : 'privateBundles'
    if (current[key].includes(name)) return { ok: true, classification, unchanged: true }
    const next = {
      ...current,
      [key]: push(current[key], name),
      [otherKey]: without(current[otherKey], name),
    }
    store.write(next)
    audit('system', 'install', 'install-classified', { bundle: name, classification })
    return { ok: true, classification }
  }

  function clearCredential({ actor = 'ui', origin = '' } = {}) {
    const current = state()
    if (current.credential === null) return { ok: false, error: 'no-credential' }
    store.write({ ...current, credential: null })
    audit(actor, origin, 'credential-cleared', {})
    return { ok: true }
  }

  /**
   * Read-only self-description for the acceptance checks: whether each mode preset
   * composed, and what the mode currently owns. Never mutates anything.
   */
  async function diagnostics() {
    const current = state()
    const registry = services.agentPresets
    const presetReport = []
    for (const [mode, id] of Object.entries(presets)) {
      const entry = { mode, id, broken: '', found: false }
      if (registry === undefined) {
        entry.broken = 'agentPresets is unavailable'
        presetReport.push(entry)
        continue
      }
      try {
        const resolved = await registry.resolve(id)
        entry.found = true
        entry.broken = typeof resolved?.broken === 'string' ? resolved.broken : ''
      } catch (error) {
        entry.broken = messageOf(error)
      }
      presetReport.push(entry)
    }
    return {
      mode: current.mode,
      presets: presetReport,
      marked: {
        privateBundles: current.privateBundles,
        privateWorkspaces: current.privateWorkspaces,
        privateSessions: current.privateSessions,
        disabledByMode: current.disabledByMode,
      },
      archived: current.archived.length,
      hasPin: current.pin !== null,
      hasCredential: current.credential !== null,
      statePath: store.statePath,
      auditPath: store.auditPath,
      lastError,
    }
  }

  /**
   * Cold start: a profile that was left in PRIVATE comes back NORMAL when a PIN
   * guards it, because an unlocked private profile after a restart is a leak, not
   * a convenience. `keepPrivateAcrossRestart` opts out.
   */
  /**
   * Boot reconciliation, retried.
   *
   * Disabling a bundle goes through the plugin manager, and at boot that call can fail
   * once (`bundle "x" disable failed`) while the profile is still settling. A single
   * attempt then left a private bundle *enabled* in NORMAL — the one thing this plugin
   * promises never happens. So the boot path retries, and reports what is still wrong
   * instead of logging and moving on.
   */
  async function bootstrap() {
    const current = state()
    if (current.mode === 'private' && current.pin !== null && config.keepPrivateAcrossRestart !== true) {
      store.write({ ...current, mode: 'normal' })
      audit('system', 'boot', 'boot-relock', { from: 'private', reason: 'pin-guarded-private-does-not-survive-restart' })
    }
    unlockedAt = 0
    const attempts = 3
    let report = await reconcile({ actor: 'system', origin: 'boot', reason: 'boot' })
    for (let index = 1; index < attempts && report.problems.length > 0; index += 1) {
      log(`bootstrap retry ${index}/${attempts - 1}: ${report.problems.join('; ')}`)
      await new Promise((resolve) => setTimeout(resolve, 900 * index))
      report = await reconcile({ actor: 'system', origin: 'boot', reason: 'boot-retry' })
    }
    const leaked = leaksNow()
    if (leaked.length > 0) {
      // Do not pretend: the mode says NORMAL but these are composed anyway.
      lastError = `被标记为隐私、但在常规模式下仍然启用的插件：${leaked.join(', ')}`
      audit('system', 'boot', 'reconcile-incomplete', { bundles: leaked })
    }
    return report
  }

  return {
    state,
    snapshot,
    reconcile,
    switchTo,
    requestSwitch,
    requestReconcile,
    job: jobSummary,
    mark,
    markMany,
    setPin,
    clearPin,
    beginTotp,
    enableTotp,
    finishTotp,
    clearTotp,
    probeNative,
    nativeStatus,
    finishNative,
    beginRegistration,
    finishRegistration,
    beginAssertion,
    finishAssertion,
    clearCredential,
    classifyInstalled,
    /** Whether entering PRIVATE has a lock at all. */
    requiresPin: () => config.requirePin === true,
    subscribeMode,
    bootstrap,
    diagnostics,
    invalidateBundles,
    noteClientError,
    setDeveloperMode,
    requestUnlock,
    clearUnlockRequest,
    clearNativeEnrollment,
    archiveSession,
    deleteSession,
    isRootSession,
    setChildMode,
    absorbNew,
    noteSessionCreated,
    setRoot,
    setRootPrivate,
    auditTail: (limit) => store.auditTail(limit),
    auditPath: store.auditPath,
    statePath: store.statePath,
    hiddenSessionIds,
    bundleSnapshot,
    workspaceSnapshot,
  }
}
