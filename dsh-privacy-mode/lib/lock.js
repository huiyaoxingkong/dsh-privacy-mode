/**
 * Host-side guards on the plugin manager while the profile is NOT private.
 *
 *  1. The privacy-mode plugin's own switch: turning `dsh-privacy-mode` off tears down the
 *     plugin, its route and the shield — so it may only happen inside PRIVATE. The guarded
 *     call never reaches the real change and returns a failed ChangeResult with a diagnostic.
 *  2. Private bundles must not be force-loaded in NORMAL: enabling or (re)installing a bundle
 *     that the privacy state keeps private is refused while the mode is not PRIVATE. Only a
 *     verified switch into PRIVATE loads them again.
 *
 * The wrapper is installed by `apply` and removed again on dispose. If a method cannot be
 * wrapped (a frozen service object), the lock reports it through `log` rather than throwing.
 */
export function guardSelfBundle(manager, { locked, selfName = 'dsh-privacy-mode', protectedNames, protectedSpecs, log = () => {} } = {}) {
  if (manager === undefined || manager === null || typeof manager !== 'object') return () => {}
  const originals = new Map()

  const refuse = (diagnostic) => Promise.resolve({
    changed: false,
    application: 'failed',
    stage: 'enable',
    target: selfName,
    enabled: true,
    error: { code: 'operation-error', diagnostic },
  })

  const list = (fn) => {
    try {
      const value = fn?.()
      return Array.isArray(value) ? value : []
    } catch {
      return []
    }
  }

  const wrap = (method, decides) => {
    const original = manager[method]
    if (typeof original !== 'function') return
    try {
      manager[method] = function guarded(...args) {
        let diagnostic = ''
        try {
          if (locked() === true) diagnostic = decides(args) || ''
        } catch {
          diagnostic = ''
        }
        if (diagnostic !== '') {
          log(`${method} refused while the mode is not PRIVATE: ${diagnostic}`)
          return refuse(diagnostic)
        }
        return original.apply(manager, args)
      }
      originals.set(method, original)
    } catch (error) {
      log(`guard could not wrap ${method}: ${String(error)}`)
    }
  }

  // Turning the privacy-mode bundle off or uninstalling it is what the first guard is for.
  wrap('setBundleEnabled', (args) => {
    const [name, enabled] = args
    if (name === selfName && enabled === false) return 'the privacy-mode plugin can only be switched off in PRIVATE mode'
    if (enabled === true && list(protectedNames).includes(name)) return `private bundle "${name}" cannot be loaded in NORMAL mode`
    return ''
  })
  wrap('removeBundle', (args) => (args[0] === selfName ? 'the privacy-mode plugin can only be removed in PRIVATE mode' : ''))
  // Installing a private bundle by hand in NORMAL would load it at once: refuse it. It stays
  // in the vault and comes back only with the PRIVATE switch.
  wrap('installBundle', (args) => {
    const spec = typeof args[0] === 'string' ? args[0] : ''
    if (spec === '') return ''
    const protectedList = list(protectedNames)
    const specs = list(protectedSpecs)
    if (specs.includes(spec)) return 'private bundle cannot be installed in NORMAL mode'
    for (const name of protectedList) {
      if (spec === name || spec.startsWith(`${name}@`)) return `private bundle "${name}" cannot be installed in NORMAL mode`
    }
    return ''
  })

  return () => {
    for (const [method, original] of originals) {
      try {
        manager[method] = original
      } catch {
        // Nothing sensible to do: the guarded wrapper stays until the manager is disposed.
      }
    }
    originals.clear()
  }
}
