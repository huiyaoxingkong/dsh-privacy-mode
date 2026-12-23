#!/usr/bin/env node
/**
 * Offline rescue / administration for the session vault. Does not load DSH or the plugin.
 *
 *   node scripts/session-vault.mjs status
 *   node scripts/session-vault.mjs vault <session-id>...
 *   node scripts/session-vault.mjs restore <session-id>...
 *   node scripts/session-vault.mjs restore-all        # rescue after a crash: put every vaulted session back
 *   [--home <DSH_HOME>] [--dry-run]
 */
import { vaultSessions, restoreSessions, vaultStatus } from '../lib/session-vault.js'
const args = process.argv.slice(2)
let home = process.env.DSH_HOME || ''
const dryRun = args.includes('--dry-run')
const hi = args.indexOf('--home')
if (hi >= 0) { home = args[hi + 1] || ''; args.splice(hi, 2) }
if (!home) { console.error('DSH_HOME is not set; pass --home <DSH_HOME>'); process.exit(2) }
const cmd = args.shift()
let out
if (cmd === 'status') out = vaultStatus(home)
else if (cmd === 'vault') out = vaultSessions(home, args, { dryRun })
else if (cmd === 'restore') out = restoreSessions(home, args, { dryRun })
else if (cmd === 'restore-all') out = restoreSessions(home, null, { dryRun })
else { console.error('usage: session-vault.mjs status|vault|restore|restore-all [ids...] [--home PATH] [--dry-run]'); process.exit(2) }
console.log(JSON.stringify(out, null, 2))
const bad = (out.errors?.length || 0) + (out.conflicts?.length || 0)
process.exit(bad > 0 ? 1 : 0)
