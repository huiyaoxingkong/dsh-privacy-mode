/**
 * Which DSH is this plugin running on?
 *
 * The plugin is prepared for DSH desktop stable builds from 0.2.2-rc.2 onwards. Two interface
 * generations exist in that range:
 *
 *  - `legacy`:  >= 0.2.2-rc.2  and < 0.3.0-rc.1  (old tool registration shape, old presets such
 *               as `tool-office`; compatibility layer in progress, not runtime-verified yet)
 *  - `modern`:  >= 0.3.0-rc.1  and < 0.4.0       (current implementation)
 *
 * Everything is read defensively: an unknown or unreadable version never throws, it simply
 * reports `unknown` so callers can fall back to capability probing.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** First DSH version this plugin attempts to support. */
export const DSH_FLOOR = '0.2.2-rc.2'
/** First version of the current ("modern") interface generation. */
export const DSH_MODERN_FROM = '0.3.0-rc.1'
/** Exclusive upper bound of the 0.3 line this plugin is written for. */
export const DSH_NEXT_MAJOR = '0.4.0'

/**
 * Desktop stable-channel builds observed in the official download directory on 2026-12-21
 * (`/dsh-desk/bin/win-x64/stable/deepseek-harness-<version>-win-x64.exe`). Only official
 * stable builds are formally tested / supported; every other version is "may work, untested".
 */
export const STABLE_BUILDS = Object.freeze(['0.2.2-rc.5', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4'])

/** Stable builds on which this code has actually been executed and verified. */
export const RUNTIME_VERIFIED = Object.freeze(['0.3.0-rc.1', '0.3.0-rc.4'])

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u

/** Parse a version into comparable parts; returns null when it is not a semver string. */
export function parseDshVersion(value) {
  if (typeof value !== 'string') return null
  const match = SEMVER.exec(value.trim())
  if (match === null) return null
  const pre = match[4] === undefined ? [] : match[4].split('.')
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), pre }
}

function compareIdentifiers(a, b) {
  const aNumeric = /^\d+$/u.test(a)
  const bNumeric = /^\d+$/u.test(b)
  if (aNumeric && bNumeric) return Number(a) - Number(b)
  if (aNumeric) return -1
  if (bNumeric) return 1
  return a < b ? -1 : a > b ? 1 : 0
}

/** Standard semver precedence (a release outranks its prereleases). Returns -1, 0 or 1. */
export function compareDshVersions(a, b) {
  const x = typeof a === 'string' ? parseDshVersion(a) : a
  const y = typeof b === 'string' ? parseDshVersion(b) : b
  if (x === null || y === null) return 0
  for (const key of ['major', 'minor', 'patch']) {
    if (x[key] !== y[key]) return x[key] < y[key] ? -1 : 1
  }
  if (x.pre.length === 0 && y.pre.length === 0) return 0
  if (x.pre.length === 0) return 1
  if (y.pre.length === 0) return -1
  const length = Math.max(x.pre.length, y.pre.length)
  for (let index = 0; index < length; index += 1) {
    if (x.pre[index] === undefined) return -1
    if (y.pre[index] === undefined) return 1
    const order = compareIdentifiers(x.pre[index], y.pre[index])
    if (order !== 0) return order < 0 ? -1 : 1
  }
  return 0
}

/** `unsupported` | `legacy` | `modern` | `unknown` (unparseable or a future line). */
export function generationOf(version) {
  const parsed = parseDshVersion(version)
  if (parsed === null) return 'unknown'
  if (compareDshVersions(parsed, DSH_FLOOR) < 0) return 'unsupported'
  if (compareDshVersions(parsed, DSH_NEXT_MAJOR) >= 0) return 'unknown'
  if (compareDshVersions(parsed, DSH_MODERN_FROM) >= 0) return 'modern'
  return 'legacy'
}

/** Describe how a version relates to the attempted range and to the formally tested builds. */
export function classifyDshVersion(version) {
  const parsed = parseDshVersion(version)
  if (parsed === null) return { version: '', generation: 'unknown', inAttemptRange: false, stableBuild: false, runtimeVerified: false }
  const normalized = version.trim().replace(/^v/u, '')
  const generation = generationOf(normalized)
  return {
    version: normalized,
    generation,
    inAttemptRange: generation === 'legacy' || generation === 'modern',
    stableBuild: STABLE_BUILDS.includes(normalized),
    runtimeVerified: RUNTIME_VERIFIED.includes(normalized),
  }
}

function readVersionFile(filename) {
  try {
    if (typeof filename !== 'string' || filename === '' || !existsSync(filename)) return ''
    const manifest = JSON.parse(readFileSync(filename, 'utf8'))
    const version = manifest !== null && typeof manifest === 'object' ? manifest.version : undefined
    return typeof version === 'string' && parseDshVersion(version) !== null ? version.trim() : ''
  } catch {
    return ''
  }
}

/** Walk up from the running DSH entry script and read the `@deepseek-ai/dsh` manifest beside it. */
function readRuntimeFromArgv(argv) {
  if (!Array.isArray(argv) || typeof argv[1] !== 'string' || argv[1] === '') return ''
  try {
    let dir = path.dirname(argv[1])
    for (let depth = 0; depth < 10; depth += 1) {
      const manifestPath = path.join(dir, 'package.json')
      if (existsSync(manifestPath)) {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        if (manifest !== null && typeof manifest === 'object' && manifest.name === '@deepseek-ai/dsh') {
          return typeof manifest.version === 'string' && parseDshVersion(manifest.version) !== null ? manifest.version.trim() : ''
        }
      }
      const parent = path.dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  } catch {}
  return ''
}

/**
 * Find the installed DSH version. Order: explicit override, DSH_VERSION env, the runtime manifest
 * next to the running entry script (`process.argv[1]`, the most accurate inside a CLI/embedded
 * host), DSH_INSTALL_DIR, then the Electron resources path of the desktop app. Returns
 * `{ version, generation, source, ...classification }`; `version` is '' when nothing was found.
 */
export function readInstalledDshVersion(options = {}) {
  const env = options.env !== undefined ? options.env : (typeof process !== 'undefined' ? process.env : {})
  const argv = options.argv !== undefined ? options.argv : (typeof process !== 'undefined' ? process.argv : [])
  const resourcesPath = options.resourcesPath !== undefined
    ? options.resourcesPath
    : (typeof process !== 'undefined' && typeof process.resourcesPath === 'string' ? process.resourcesPath : '')
  const candidates = []
  if (typeof options.configured === 'string') candidates.push(['config', options.configured])
  if (typeof env.DSH_VERSION === 'string') candidates.push(['env:DSH_VERSION', env.DSH_VERSION])
  const fromArgv = readRuntimeFromArgv(argv)
  if (fromArgv !== '') candidates.push(['argv:runtime', fromArgv])
  if (typeof env.DSH_INSTALL_DIR === 'string' && env.DSH_INSTALL_DIR !== '') {
    candidates.push(['DSH_INSTALL_DIR', path.join(env.DSH_INSTALL_DIR, 'package.json')])
  }
  if (resourcesPath !== '') {
    candidates.push(['resources/app/dsh', path.join(resourcesPath, 'app', 'dsh', 'package.json')])
    candidates.push(['resources/app', path.join(resourcesPath, 'app', 'package.json')])
  }
  for (const [source, candidate] of candidates) {
    const looksLikeFile = candidate.toLowerCase().endsWith('.json') || candidate.includes('/') || candidate.includes('\\')
    const version = looksLikeFile ? readVersionFile(candidate) : (parseDshVersion(candidate) !== null ? candidate.trim() : '')
    if (version !== '') return { ...classifyDshVersion(version), source }
  }
  return { ...classifyDshVersion(''), source: '' }
}
