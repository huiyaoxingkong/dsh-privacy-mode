/**
 * Session vault — physical isolation for private session logs.
 *
 * NORMAL: the session directory `sessions/<encoded-cwd>/<session-id>/` is moved into
 * `privacy-mode/session-vault/files/<encoded-cwd>/<session-id>/`; other host plugins
 * that scan the sessions directory can no longer see or index it.
 * PRIVATE: the directory is moved back to its original path.
 *
 * The manifest is written transactionally (temp + rename) and every move records the
 * original relative path, so restore can run without DSH or this plugin being loaded.
 * Same-volume rename is atomic; cross-volume copy verifies file count before deleting
 * the source. No file is ever overwritten on restore: a conflicting original is left
 * untouched and reported as an error for manual rescue.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export function vaultPaths(home) {
  const base = path.join(home, 'privacy-mode', 'session-vault')
  return { base, files: path.join(base, 'files'), manifest: path.join(base, 'manifest.json'), sessions: path.join(home, 'sessions') }
}
function readManifest(p) {
  try { const m = JSON.parse(readFileSync(p, 'utf8')); return m && typeof m === 'object' && m.entries ? m : { version: 1, entries: {} } } catch { return { version: 1, entries: {} } }
}
function writeManifest(p, m) {
  mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmp, JSON.stringify(m, null, 2) + '\n', 'utf8')
  renameSync(tmp, p)
}
function countFiles(dir) { let n = 0; for (const e of readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? countFiles(path.join(dir, e.name)) : e.isFile() ? 1 : 0; return n }
function copyDir(src, dest) { mkdirSync(dest, { recursive: true }); for (const e of readdirSync(src, { withFileTypes: true })) { const s = path.join(src, e.name), d = path.join(dest, e.name); if (e.isDirectory()) copyDir(s, d); else if (e.isFile()) copyFileSync(s, d) } }
function moveFile(src, dest) { mkdirSync(path.dirname(dest), { recursive: true }); try { renameSync(src, dest) } catch (error) { if (!['EXDEV', 'EPERM', 'EACCES'].includes(error?.code)) throw error; copyFileSync(src, dest); rmSync(src, { force: true }) } }
function moveDir(src, dest, expectFiles) {
  mkdirSync(path.dirname(dest), { recursive: true })
  try { renameSync(src, dest); return 'rename' } catch (error) {
    if (!['EXDEV', 'EPERM', 'EACCES'].includes(error?.code)) throw error
    if (existsSync(dest)) throw new Error(`destination exists: ${dest}`)
    copyDir(src, dest)
    if (countFiles(src) !== expectFiles || countFiles(dest) !== expectFiles) throw new Error(`copy verification failed: ${src}`)
    rmSync(src, { recursive: true, force: true })
    return 'copy+delete'
  }
}

/** Find session directories by id, at most two levels under sessionsDir (encoded cwd / session id). */
export function findSessionDirs(sessionsDir, ids) {
  const out = []
  if (!existsSync(sessionsDir)) return out
  const wanted = new Set(ids)
  for (const ws of readdirSync(sessionsDir, { withFileTypes: true })) {
    if (!ws.isDirectory()) continue
    const wsDir = path.join(sessionsDir, ws.name)
    let children = []
    try { children = readdirSync(wsDir, { withFileTypes: true }) } catch { continue }
    for (const s of children) if (s.isDirectory() && wanted.has(s.name)) out.push({ sessionId: s.name, rel: path.join(ws.name, s.name), abs: path.join(wsDir, s.name) })
  }
  return out
}

/** Side caches that repeat private session data. Quarantine them together with the session logs. */
function vaultSideCaches(home, p, m, movedIds) {
  const released = []
  for (const id of movedIds) {
    const src = path.join(home, 'storages', 'session_projcache', 'sessions', `${id}.json`)
    if (!existsSync(src)) continue
    const rel = path.join('session_projcache', 'sessions', `${id}.json`)
    const dest = path.join(p.base, 'caches', rel)
    try {
      mkdirSync(path.dirname(dest), { recursive: true })
      moveFile(src, dest)
      m.cacheEntries = m.cacheEntries || {}
      m.cacheEntries[id] = { kind: 'session_projcache', rel }
      released.push({ id, kind: 'session_projcache' })
      writeManifest(p.manifest, m)
    } catch (error) { released.push({ id, kind: 'session_projcache', error: String(error?.message ?? error) }) }
  }
  // dsh-context's overview cache is a shard directory shared by all sessions; move it whole
  // (it rebuilds from the sessions still visible). Only while at least one session is vaulted.
  const shared = m.sharedCaches = m.sharedCaches || {}
  for (const [name, rel] of [['dsh-context-overview', path.join('dsh-context', 'overview-cache.v3')]]) {
    const src = path.join(home, 'storages', rel), dest = path.join(p.base, 'shared', name)
    if (shared[name]?.state === 'vaulted') {
      // A still-running observer may regenerate its cache after the first move; remove the
      // regenerated copy so it cannot keep leaking private rows while NORMAL is active.
      if (existsSync(src)) rmSync(src, { recursive: true, force: true })
      continue
    }
    if (!existsSync(src)) continue
    try { moveDir(src, dest, countFiles(src) || 1); shared[name] = { rel, state: 'vaulted' }; released.push({ kind: name }); writeManifest(p.manifest, m) } catch (error) { released.push({ kind: name, error: String(error?.message ?? error) }) }
  }
  return released
}
function restoreSideCaches(home, p, m, restoredIds) {
  const out = []
  for (const id of restoredIds) {
    const c = m.cacheEntries?.[id]
    if (!c || c.state === 'restored') continue
    const src = path.join(p.base, 'caches', c.rel), dest = path.join(home, 'storages', c.rel)
    if (!existsSync(src)) continue
    try { if (existsSync(dest)) throw new Error(`cache original exists: ${dest}`); moveFile(src, dest); c.state = 'restored'; out.push({ id, kind: c.kind }); writeManifest(p.manifest, m) } catch (error) { out.push({ id, error: String(error?.message ?? error) }) }
  }
  // Restore shared overview cache only when no session remains vaulted.
  const stillVaulted = Object.values(m.entries).some((e) => e.state === 'vaulted')
  if (!stillVaulted) for (const [name, c] of Object.entries(m.sharedCaches || {})) {
    if (c.state !== 'vaulted') continue
    const src = path.join(p.base, 'shared', name), dest = path.join(home, 'storages', c.rel)
    if (!existsSync(src)) continue
    try { if (existsSync(dest)) { rmSync(src, { recursive: true, force: true }); c.state = 'restored'; c.restoredAs = 'regenerated'; out.push({ kind: name, superseded: true }); writeManifest(p.manifest, m); continue } moveDir(src, dest, countFiles(src) || 1); c.state = 'restored'; out.push({ kind: name }); writeManifest(p.manifest, m) } catch (error) { out.push({ kind: name, error: String(error?.message ?? error) }) }
  }
  return out
}

/** Move the listed sessions into the vault. Returns a report; already-vaulted ids are skipped. */
export function vaultSessions(home, sessionIds, { dryRun = false } = {}) {
  const p = vaultPaths(home), m = readManifest(p.manifest), report = { moved: [], skipped: [], missing: [], errors: [] }
  for (const id of [...new Set(sessionIds)]) {
    const existing = m.entries[id]
    if (existing && existing.state === 'vaulted') { report.skipped.push(id); continue }
    const found = findSessionDirs(p.sessions, [id])[0]
    if (!found) { report.missing.push(id); continue }
    const destRel = existing?.rel ?? found.rel
    const dest = path.join(p.files, destRel)
    const files = countFiles(found.abs)
    if (dryRun) { report.moved.push({ id, rel: found.rel, files, dryRun: true }); continue }
    try {
      const method = moveDir(found.abs, dest, files)
      m.entries[id] = { sessionId: id, rel: destRel, state: 'vaulted', files, movedAt: new Date().toISOString(), method }
      writeManifest(p.manifest, m)
      report.moved.push({ id, rel: destRel, files, method })
    } catch (error) { report.errors.push({ id, error: String(error?.message ?? error) }) }
  }
  if (!dryRun) report.caches = vaultSideCaches(home, p, m, report.moved.map((x) => x.id))
  return report
}

/** Restore vaulted sessions (all when sessionIds is omitted). Safe to run offline. */
export function restoreSessions(home, sessionIds = null, { dryRun = false } = {}) {
  const p = vaultPaths(home), m = readManifest(p.manifest), report = { restored: [], skipped: [], conflicts: [], errors: [] }
  const ids = sessionIds === null ? Object.keys(m.entries) : [...new Set(sessionIds)]
  for (const id of ids) {
    const e = m.entries[id]
    if (!e || e.state !== 'vaulted') { report.skipped.push(id); continue }
    const src = path.join(p.files, e.rel), dest = path.join(p.sessions, e.rel)
    if (!existsSync(src)) { report.errors.push({ id, error: `vault copy missing: ${src}` }); continue }
    if (existsSync(dest)) { report.conflicts.push({ id, error: `original already exists: ${dest}`, vaultCopy: src }); continue }
    if (dryRun) { report.restored.push({ id, rel: e.rel, dryRun: true }); continue }
    try {
      const files = countFiles(src)
      const method = moveDir(src, dest, files)
      m.entries[id] = { ...e, state: 'restored', restoredAt: new Date().toISOString(), restoreMethod: method }
      writeManifest(p.manifest, m)
      report.restored.push({ id, rel: e.rel, files, method })
    } catch (error) { report.errors.push({ id, error: String(error?.message ?? error) }) }
  }
  if (!dryRun) report.caches = restoreSideCaches(home, p, m, report.restored.map((x) => x.id))
  return report
}

export function vaultStatus(home) {
  const p = vaultPaths(home), m = readManifest(p.manifest)
  const entries = Object.values(m.entries)
  return { paths: p, vaulted: entries.filter((e) => e.state === 'vaulted').length, restored: entries.filter((e) => e.state === 'restored').length, entries }
}
