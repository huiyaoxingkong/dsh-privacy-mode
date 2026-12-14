/**
 * Lock the privacy-mode plugin's own switch while the mode is NORMAL.
 *
 * Turning `dsh-privacy-mode` off tears down the plug-in, its route and the shield —
 * so it may only happen inside PRIVATE. The lock is applied on the host's plugin-manager
 * instance: the guarded call never reaches the real change, and the caller receives a
 * failed ChangeResult with a diagnostic instead.
 *
 * The wrapper is installed by `apply` and removed again on dispose. If a method cannot
 * be wrapped (a frozen service object), the lock reports it through `log` rather than
 * throwing: the plugin keeps working, only the protection is absent.
 */
export function guardSelfBundle(manager, { locked, selfName = 'dsh-privacy-mode', log = () => {} } = {}) {
  if (manager === undefined || manager === null || typeof manager !== 'object') return () => {}
  const originals = new Map()

  const refuse = () => Promise.resolve({
    changed: false,
    application: 'failed',
    stage: 'enable',
    target: selfName,
    enabled: true,
    error: {
      code: 'operation-error',
      diagnostic: 'the privacy-mode plugin can only be switched off in PRIVATE mode',
    },
  })

  const wrap = (method, decides) => {
    const original = manager[method]
    if (typeof original !== 'function') return
    try {
      manager[method] = function guarded(...args) {
        let refuseNow = false
        try {
          refuseNow = decides(args) === true && locked() === true
        } catch {
          refuseNow = false
        }
        if (refuseNow) {
          log(`${method}(${selfName}) refused while the mode is not PRIVATE`)
          return refuse()
        }
        return original.apply(manager, args)
      }
      originals.set(method, original)
    } catch (error) {
      log(`self-switch lock could not wrap ${method}: ${String(error)}`)
    }
  }

  // Turning the bundle off, or uninstalling it, is what the lock is for; switching it
  // on is always allowed.
  wrap('setBundleEnabled', (args) => args[0] === selfName && args[1] === false)
  wrap('removeBundle', (args) => args[0] === selfName)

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
