/**
 * Host half of the privacy bundle.
 *
 * Responsibility split:
 *  - this file wires the mode engine to the running DSH services;
 *  - `lib/engine.js` owns what NORMAL and PRIVATE mean and the transactional switch;
 *  - `lib/routes.js` is the browser half's only channel;
 *  - `tools.js` is a separate row mounted *only* inside the PRIVATE preset.
 *
 * The row declares no `Config` schema on purpose: every value below is boot-time
 * only, and an unvalidated row config keeps the bundle free of dependencies that a
 * profile-installed package cannot resolve (the shipped `@deepseek-ai/*` packages
 * are resolved by the Loader for plugin *rows*, not by Node for `import`).
 */
import { createEngine } from './lib/engine.js'
import { createNativeVerifier } from './lib/native-verify.js'
import { guardSelfBundle } from './lib/lock.js'
import { registerRoutes } from './lib/routes.js'
import { defaultDataDir, PrivacyStore } from './lib/store.js'
import { registerPrivacyTool } from './tools.js'
import { readInstalledDshVersion } from './lib/dsh-version.js'

export const name = 'dsh-privacy-mode'

/** Hard dependencies: without the manager or a workspace registry a switch is meaningless. */
export const inject = ['pluginManager', 'webServer', 'workspaceRegistry', 'tools']

/** Boot delay before the first reconciliation, so the Loader has settled. */
const BOOTSTRAP_DELAY_MS = 400

function normalizeConfig(raw) {
  const config = raw !== null && typeof raw === 'object' ? raw : {}
  const presets = config.presets !== null && typeof config.presets === 'object' ? config.presets : {}
  return {
    defaultMode: config.defaultMode === 'private' ? 'private' : 'normal',
    requirePin: config.requirePin !== false,
    keepPrivateAcrossRestart: config.keepPrivateAcrossRestart === true,
    hideWorkspaceRows: config.hideWorkspaceRows !== false,
    adoptDefaultPreset: config.adoptDefaultPreset === true,
    // Default: a private bundle is uninstalled in NORMAL (absent from DSH's listings)
    // and reinstalled from the vault in PRIVATE. `false` keeps it installed, switched off.
    vaultPrivateBundles: config.vaultPrivateBundles !== false,
    // Session vault: physically move private session logs + side caches in NORMAL and restore in PRIVATE.
    // On by default; `sessionVault: false` keeps the old archive/row-filter-only behaviour.
    sessionVault: config.sessionVault !== false,
    basePreset: typeof config.basePreset === 'string' ? config.basePreset : 'standard',
    dataDir: typeof config.dataDir === 'string' && config.dataDir !== '' ? config.dataDir : defaultDataDir(),
    presets: {
      normal: typeof presets.normal === 'string' ? presets.normal : 'privacy-normal',
      private: typeof presets.private === 'string' ? presets.private : 'privacy-private',
    },
  }
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const log = (message) => {
    try {
      ctx.logger?.debug?.(`[privacy-mode] ${message}`)
    } catch {
      // A logging failure never changes the outcome of a switch.
    }
  }
  const store = new PrivacyStore({
    dir: config.dataDir,
    defaultMode: config.defaultMode,
    log,
  })
  const services = {
    pluginManager: ctx.pluginManager,
    workspaceRegistry: ctx.get('workspaceRegistry'),
    sessionQuery: ctx.get('sessionQuery'),
    sessionController: ctx.get('sessionController'),
    agentPresets: ctx.get('agentPresets'),
    agents: ctx.get('agents'),
    workingDirectory: ctx.get('workingDirectory'),
    settings: ctx.get('settings'),
  }
  // The OS dialog is a host capability, not a browser one: this is what still works
  // when the page has no PublicKeyCredential.
  const native = createNativeVerifier({ log })
  // Which DSH is this? Recorded once at apply; adapters use it together with capability probes.
  const dshVersion = readInstalledDshVersion({ configured: rawConfig?.dshVersion })
  log(`DSH runtime ${dshVersion.version || 'unknown'} (${dshVersion.generation})${dshVersion.source ? ` from ${dshVersion.source}` : ''}`)
  const engine = createEngine({ store, config, services, log, native, dshVersion })
  void engine.probeNative()

  ctx.effect(() => registerRoutes(ctx, { engine, log }), 'privacy-mode: routes')

  // The privacy-mode plugin's own switch is locked while NORMAL is on: switching it off
  // would take the shield with it. PRIVATE may switch it off like any other bundle.
  ctx.effect(() => guardSelfBundle(services.pluginManager, {
    locked: () => { try { return engine.state().mode !== 'private' } catch { return true } },
    // Private bundles (and anything waiting in the vault) must not be force-loaded in NORMAL.
    protectedNames: () => {
      try {
        const current = engine.state()
        return [...current.privateBundles, ...current.vault.map((item) => item.name)]
      } catch { return [] }
    },
    protectedSpecs: () => {
      try { return engine.state().vault.map((item) => item.spec) } catch { return [] }
    },
    log,
  }), 'privacy-mode: self switch lock')

  // Another writer (the Plugins page, the tools API, a retry of our own toggle) can
  // change the bundle list at any time; the cached listing stops being true then.
  ctx.effect(() => {
    if (typeof ctx.on !== 'function') return () => {}
    const dispose = ctx.on('plugin-manager/changed', () => engine.invalidateBundles())
    return () => {
      if (typeof dispose === 'function') dispose()
    }
  }, 'privacy-mode: bundle cache')

  // The `privacy_mode` tool is present in both modes. What it may do depends on the
  // live mode: in NORMAL it is read-only and cannot enter PRIVATE (that needs the
  // verification dialog), in PRIVATE it can ask to leave or manage the ROOT session.
  ctx.effect(() => {
    const tools = ctx.tools ?? ctx.get('tools')
    if (tools === undefined || typeof tools.register !== 'function') return () => {}
    let disposeTool = null
    try {
      disposeTool = registerPrivacyTool({ tools, dataDir: config.dataDir, engine })
    } catch (error) {
      log(`privacy_mode tool registration failed: ${String(error)}`)
    }
    return () => {
      if (disposeTool !== null) {
        try { disposeTool() } catch { /* unloading is the end of the row either way */ }
        disposeTool = null
      }
    }
  }, 'privacy-mode: privacy_mode tool')

  // Every new session — opened by hand, started by the agent, or a child / sub-agent
  // conversation — belongs to the mode it was created in. `session/created` is
  // announced before anything can append to the session.
  ctx.effect(() => {
    if (typeof ctx.on !== 'function') return () => {}
    const dispose = ctx.on('session/created', (session) => {
      try {
        const id = typeof session?.id === 'string' ? session.id : ''
        if (id !== '') engine.noteSessionCreated(session)
      } catch (error) {
        log(`session classification failed: ${String(error)}`)
      }
    })
    return () => { if (typeof dispose === 'function') dispose() }
  }, 'privacy-mode: session creation')

  // A bundle installed in PRIVATE is a private bundle from the start; installed in
  // NORMAL it is an ordinary one. No bundle is toggled at install time — this only
  // records what the next switch should do.
  ctx.effect(() => {
    if (typeof ctx.on !== 'function') return () => {}
    const dispose = ctx.on('plugin-manager/operation', (operation) => {
      try {
        if (operation?.phase !== 'settled' || operation?.reason !== 'install') return
        if (operation?.application === 'failed' || operation?.application === 'cancelled') return
        if (typeof operation?.target !== 'string') return
        const result = engine.classifyInstalled(operation.target)
        if (result.ok && result.unchanged !== true) {
          engine.invalidateBundles()
          log(`installed bundle ${operation.target} classified ${result.classification}`)
        }
      } catch (error) {
        log(`install classification failed: ${String(error)}`)
      }
    })
    return () => {
      if (typeof dispose === 'function') dispose()
    }
  }, 'privacy-mode: install classification')

  /**
   * Run `fn` outside any HMR transaction context inherited from the apply call.
   *
   * A timer scheduled while this plugin is being applied keeps the HMR transaction's
   * AsyncLocalStorage store. The boot reconcile then calls the plugin manager, whose
   * reload enters `hmr.runExclusive` — which refuses a store that is already inside
   * a transaction ("HMR transactions cannot be nested"). Leaving the context here is
   * the same `AsyncLocalStorage.exit` the HMR service uses for its own watchers.
   */
  const leaveHmrContext = (fn) => {
    try {
      const hmr = ctx.get('hmr')
      const storage = hmr?.executing
      if (storage !== undefined && typeof storage.exit === 'function') return storage.exit(fn)
    } catch {
      // No hmr service, or a shape that no longer exposes the storage: run as is.
    }
    return fn()
  }

  ctx.effect(() => {
    const timer = setTimeout(() => {
      leaveHmrContext(() => {
        engine.bootstrap().then(
          (report) => {
            if (report.problems?.length > 0) log(`bootstrap reported: ${report.problems.join('; ')}`)
          },
          (error) => log(`bootstrap failed: ${String(error)}`),
        )
      })
    }, BOOTSTRAP_DELAY_MS)
    return () => clearTimeout(timer)
  }, 'privacy-mode: bootstrap')

  log(`state at ${store.statePath}, mode ${store.read().mode}`)
}

/** Exported for the cold-start harness; not part of the plugin contract. */
export { createEngine, PrivacyStore }
