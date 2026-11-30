/**
 * The operating system's own verification prompt, raised without the browser.
 *
 * Some DSH builds render the Web UI in a browser that never exposes
 * `PublicKeyCredential`; the page then has no way to ask for Windows Hello. The host
 * does: Windows exposes `UserConsentVerifier` (the same dialog the Start menu uses for
 * PIN, fingerprint and face) to any process, and macOS exposes `promptTouchID` through
 * Electron's `systemPreferences`.
 *
 * What this gives and what it does not:
 *
 *  - It is a real system dialog: the OS decides the user is present, and the plugin
 *    only reads the verdict (`Verified`, `Canceled`, `DeviceNotPresent`, …).
 *  - It is **not** a cryptographic factor. Anything running as this user can call the
 *    same API, and the answer is a boolean the host trusts. Treat it exactly like the
 *    password prompt: a front lock for the person at the screen. The authenticator-app
 *    code (`lib/totp.js`) stays the only second factor that proves a secret.
 */
import { execFile } from 'node:child_process'

const WINDOWS_POWERSHELL = 'powershell.exe'
const PROBE_TTL_MS = 5 * 60_000
const DIALOG_TIMEOUT_MS = 60_000

/** WinRT calls need Windows PowerShell 5.1; `pwsh` 7 does not project those types. */
const WINRT_PRELUDE = `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
`

function awaitBlock(typeName) {
  return `
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
$task = $asTask.MakeGenericMethod([Windows.Security.Credentials.UI.${typeName}]).Invoke($null, @($op))
`
}

function runPowerShell(script, timeoutMs) {
  return new Promise((resolve) => {
    execFile(
      WINDOWS_POWERSHELL,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 },
      (error, stdout) => resolve({ error, stdout: String(stdout ?? '').trim() }),
    )
  })
}

function parseResult(stdout) {
  const match = /result=([A-Za-z]+)/u.exec(stdout)
  return match === null ? '' : match[1]
}

const RESULT_MAP = {
  Verified: { ok: true },
  Canceled: { ok: false, reason: 'cancelled' },
  RetriesExhausted: { ok: false, reason: 'retries-exhausted' },
  DeviceNotPresent: { ok: false, reason: 'not-present' },
  NotConfiguredForUser: { ok: false, reason: 'not-configured' },
  DisabledByPolicy: { ok: false, reason: 'policy' },
  DeviceBusy: { ok: false, reason: 'busy' },
}

/**
 * @param {object} [options]
 * @param {NodeJS.Platform} [options.platform] defaults to `process.platform`
 * @param {(message: string) => void} [options.log]
 */
export function createNativeVerifier({ platform = process.platform, log = () => {} } = {}) {
  const label = platform === 'win32' ? 'Windows Hello' : platform === 'darwin' ? 'Touch ID' : 'system verification'
  let cache = { checkedAt: 0, available: false, reason: 'unprobed' }

  async function probeWindows() {
    const script = `${WINRT_PRELUDE}$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()${awaitBlock('UserConsentVerifierAvailability')}$null = $task.Wait(5000)
if ($task.IsCompleted) { "result=$($task.Result)" } else { 'result=Timeout' }`
    const { error, stdout } = await runPowerShell(script, 8000)
    if (error !== null && stdout === '') {
      log(`native probe failed: ${String(error?.message ?? error)}`)
      return { available: false, reason: 'probe-failed' }
    }
    const verdict = parseResult(stdout)
    return verdict === 'Available'
      ? { available: true, reason: 'available' }
      : { available: false, reason: verdict === '' ? 'probe-failed' : verdict.toLowerCase() }
  }

  async function probeMac() {
    try {
      const electron = await import('electron')
      const preferences = electron?.systemPreferences
      if (typeof preferences?.promptTouchID !== 'function') return { available: false, reason: 'no-prompt' }
      return { available: true, reason: 'available' }
    } catch (error) {
      log(`native probe: electron unavailable (${String(error?.message ?? error)})`)
      return { available: false, reason: 'no-electron' }
    }
  }

  /** Never shows a dialog: only asks whether one could be shown. */
  async function status({ force = false } = {}) {
    const now = Date.now()
    if (!force && now - cache.checkedAt < PROBE_TTL_MS) return { ...cache, platform, label }
    let next
    if (platform === 'win32') next = await probeWindows()
    else if (platform === 'darwin') next = await probeMac()
    else next = { available: false, reason: 'unsupported' }
    cache = { checkedAt: now, ...next }
    return { ...cache, platform, label }
  }

  /**
   * Raise the dialog and wait for the verdict.
   * @param {string} message shown inside the system prompt
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async function verify(message) {
    const ready = await status()
    if (!ready.available) return { ok: false, reason: ready.reason }

    if (platform === 'darwin') {
      try {
        const electron = await import('electron')
        const approved = await electron.systemPreferences.promptTouchID(String(message ?? 'Verify'))
        return approved === true ? { ok: true } : { ok: false, reason: 'cancelled' }
      } catch (error) {
        log(`native prompt failed: ${String(error?.message ?? error)}`)
        return { ok: false, reason: 'prompt-failed' }
      }
    }

    const safe = String(message ?? 'Verify').replace(/['`]/gu, '')
    const script = `${WINRT_PRELUDE}$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('${safe}')${awaitBlock('UserConsentVerificationResult')}$finished = $task.Wait(${DIALOG_TIMEOUT_MS})
if ($finished) { "result=$($task.Result)" } else { 'result=Timeout' }`
    const { error, stdout } = await runPowerShell(script, DIALOG_TIMEOUT_MS + 5000)
    const verdict = parseResult(stdout)
    if (verdict === '' ) {
      log(`native prompt failed: ${String(error?.message ?? error ?? 'no output')}`)
      return { ok: false, reason: 'prompt-failed' }
    }
    if (verdict === 'Timeout') return { ok: false, reason: 'timeout' }
    return RESULT_MAP[verdict] ?? { ok: false, reason: verdict.toLowerCase() }
  }

  return { status, verify, platform, label }
}
