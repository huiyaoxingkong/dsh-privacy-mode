/**
 * The `privacy_mode` tool: present in both modes, but what it may do depends on the
 * live mode.
 *
 *  - NORMAL: read-only. `enter` is refused with `verification-required`; a conversation
 *    can never switch the profile into PRIVATE by itself — that takes the shield dialog
 *    (PIN, Windows Hello / Touch ID or an authenticator code) answered by the person.
 *    Refusing immediately (no waiting, no promise that could hang) is what keeps a
 *    NORMAL conversation from deadlocking on a verification it cannot perform.
 *  - PRIVATE: `leave` asks to switch the profile back to NORMAL. The request is queued
 *    and returns at once; the engine waits for the calling turn to end before it
 *    recomposes the profile, so the call cannot deadlock its own turn.
 *  - PRIVATE only: the ROOT development conversation. `root` marks the calling
 *    conversation as ROOT (never hidden in NORMAL), `unroot` clears it, and
 *    `root-private` / `root-public` set whether ROOT counts as private. In NORMAL those
 *    actions are refused: ROOT is displayed normally and can only be changed in PRIVATE.
 */
import { defaultDataDir, PrivacyStore } from './lib/store.js'

export const name = 'dsh-privacy-mode/tools'

export const inject = ['tools']

const ACTIONS = ['status', 'enter', 'leave', 'root', 'unroot', 'root-private', 'root-public', 'child-private', 'child-public']

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    action: { type: 'string' },
    message: { type: 'string' },
    mode: { type: 'string' },
    privateBundles: { type: 'array', items: { type: 'string' } },
    privateWorkspaces: { type: 'integer' },
    privateSessions: { type: 'integer' },
    archived: { type: 'integer' },
    hasPin: { type: 'boolean' },
    rootSession: { type: 'string' },
    rootPrivate: { type: 'boolean' },
    child: { type: 'string' },
  },
  required: ['mode', 'privateBundles', 'privateWorkspaces', 'privateSessions', 'archived', 'hasPin'],
  additionalProperties: false,
}

/**
 * Register the tool through a tools service the caller already holds.
 * @param {{ tools: object, dataDir?: string, engine?: object }} options
 * @returns {() => void} disposer
 */
export function registerPrivacyTool(options = {}) {
  const { tools, engine } = options
  if (tools === undefined || typeof tools.register !== 'function') {
    throw new Error('the DSH tools service is unavailable')
  }
  const dir = typeof options.dataDir === 'string' && options.dataDir !== '' ? options.dataDir : defaultDataDir()
  const store = new PrivacyStore({ dir })
  const read = () => (engine !== undefined && typeof engine.state === 'function' ? engine.state() : store.read())

  return tools.register({
    name: 'privacy_mode',
    description:
      'Report the profile visibility mode and, in some modes, adjust it. In NORMAL the tool cannot switch by itself: action enter asks for the verification dialog for the user, and the mode stays NORMAL until it is answered. Exception: when the calling conversation is the ROOT development conversation (highest privilege, meant only for developing and testing this plugin), enter switches directly without the dialog. In PRIVATE it can ask the profile to leave to NORMAL (queued; the call returns at once). PRIVATE only: manage ROOT (setting ROOT is done by the person in the manager; ROOT may unroot or turn itself back into an ordinary private/regular conversation with root-private / root-public); and, from ROOT itself, child-private / child-public with target=<child conversation id> sets the mode of one child (sub-agent) conversation for testing. root-private or root-public turn ROOT back into an ordinary private or regular conversation and remove the ROOT status. ROOT is always displayed normally in NORMAL; its classification can only be changed in PRIVATE. A regular (public) conversation may only use status or enter; every other action answers regular-conversation-not-allowed.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ACTIONS, description: 'status (default), enter, leave, root, unroot, root-private, root-public, child-private, child-public' },
        target: { type: 'string', description: 'child (sub-agent) conversation id; only for child-private / child-public called from ROOT' },
      },
      additionalProperties: false,
    },
    output: {
      schema: OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    async execute(args, exec) {
      const action = typeof args?.action === 'string' && ACTIONS.includes(args.action) ? args.action : 'status'
      const current = read()
      const sessionId = typeof exec?.agent?.session?.id === 'string' ? exec.agent.session.id : ''
      const isRoot = engine !== undefined && typeof engine.isRootSession === 'function' && engine.isRootSession(sessionId)
      let outcome = { ok: true }
      // A regular (public) conversation may only read the state or ask for the verification
      // dialog. It cannot leave PRIVATE, manage ROOT or control children. A conversation
      // classified private inside PRIVATE may additionally ask to leave. ROOT may do all.
      const callerPrivate = current.mode === 'private' && Array.isArray(current.privateSessions) && current.privateSessions.includes(sessionId)
      const isRegular = !isRoot && !callerPrivate
      if (isRegular && action !== 'status' && action !== 'enter') {
        outcome = { ok: false, message: 'regular-conversation-not-allowed' }
      } else if (action === 'status') {
        outcome = { ok: true, message: 'status' }
      } else if (action === 'enter') {
        if (current.mode === 'private') outcome = { ok: true, message: 'already-private' }
        else if (isRoot && typeof engine.requestSwitch === 'function') {
          // ROOT has the highest privilege and exists only to develop and test this plugin:
          // it may switch straight into PRIVATE without the verification dialog.
          try {
            const requested = engine.requestSwitch('private', { actor: 'agent', origin: 'tool:root', sessionId, unlocked: true })
            outcome = requested.ok ? { ok: true, message: 'switch-requested' } : { ok: false, message: String(requested.error ?? 'refused') }
          } catch (error) {
            outcome = { ok: false, message: error instanceof Error ? error.message : String(error) }
          }
        } else if (engine !== undefined && typeof engine.requestUnlock === 'function') {
          const asked = engine.requestUnlock({ sessionId, actor: 'agent', origin: 'tool' })
          outcome = asked.ok
            ? { ok: true, message: 'verification-requested: the verification dialog is being opened for the user; the mode stays NORMAL until it is answered' }
            : { ok: false, message: 'verification-required: the verification dialog could not be requested' }
        } else {
          outcome = { ok: false, message: 'verification-required: entering private mode requires the verification dialog (PIN, Windows Hello / Touch ID or authenticator code); ask the user to use the shield' }
        }
      } else if (action === 'leave') {
        if (current.mode !== 'private') outcome = { ok: false, message: 'not-in-private' }
        else if (engine === undefined || typeof engine.requestSwitch !== 'function') outcome = { ok: false, message: 'unavailable' }
        else {
          try {
            const requested = engine.requestSwitch('normal', { actor: 'agent', origin: 'tool', sessionId })
            outcome = requested.ok ? { ok: true, message: 'switch-requested' } : { ok: false, message: String(requested.error ?? 'refused') }
          } catch (error) {
            outcome = { ok: false, message: error instanceof Error ? error.message : String(error) }
          }
        }
      } else if (action === 'root' || action === 'unroot') {
        if (current.mode !== 'private') outcome = { ok: false, message: 'private-mode-required' }
        else if (!isRoot) outcome = { ok: false, message: 'root-only' }
        else if (engine === undefined || typeof engine.setRoot !== 'function') outcome = { ok: false, message: 'unavailable' }
        else if (action === 'root' && sessionId === '') outcome = { ok: false, message: 'no-session' }
        else {
          const result = engine.setRoot(action === 'root' ? sessionId : null, { actor: 'agent', origin: 'tool' })
          outcome = result.ok ? { ok: true, message: action === 'root' ? 'root-set' : 'root-cleared' } : { ok: false, message: String(result.error ?? 'refused') }
        }
      } else if (action === 'root-private' || action === 'root-public') {
        if (current.mode !== 'private') outcome = { ok: false, message: 'private-mode-required' }
        else if (!isRoot) outcome = { ok: false, message: 'root-only' }
        else if (engine === undefined || typeof engine.setRootPrivate !== 'function') outcome = { ok: false, message: 'unavailable' }
        else {
          const result = engine.setRootPrivate(action === 'root-private', { actor: 'agent', origin: 'tool' })
          outcome = result.ok ? { ok: true, message: 'root-released: the ROOT status is removed; the conversation is now an ordinary ' + (action === 'root-private' ? 'private' : 'regular') + ' conversation' } : { ok: false, message: String(result.error ?? 'refused') }
        }
      } else if (action === 'child-private' || action === 'child-public') {
        const target = typeof args?.target === 'string' ? args.target : ''
        if (current.mode !== 'private') outcome = { ok: false, message: 'private-mode-required' }
        else if (!isRoot) outcome = { ok: false, message: 'root-only' }
        else if (target === '') outcome = { ok: false, message: 'no-child' }
        else if (engine === undefined || typeof engine.setChildMode !== 'function') outcome = { ok: false, message: 'unavailable' }
        else {
          const result = engine.setChildMode(sessionId, target, action === 'child-private', { actor: 'agent', origin: 'tool:root' })
          outcome = result.ok
            ? { ok: true, message: 'child-mode-set', child: target }
            : { ok: false, message: String(result.error ?? 'refused') }
        }
      }
      const after = read()
      return {
        ok: outcome.ok !== false,
        action,
        message: String(outcome.message ?? ''),
        mode: after.mode,
        privateBundles: [...after.privateBundles],
        privateWorkspaces: after.privateWorkspaces.length,
        privateSessions: after.privateSessions.length,
        archived: after.archived.length,
        hasPin: after.pin !== null,
        rootSession: typeof after.rootSession === 'string' ? after.rootSession : '',
        rootPrivate: typeof after.rootSession === 'string' && after.rootSession !== '' && after.privateSessions.includes(after.rootSession),
        child: typeof outcome.child === 'string' ? outcome.child : '',
      }
    },
  })
}

/** Kept for a profile that still mounts `dsh-privacy-mode/tools` as its own row. */
export function apply(ctx, rawConfig) {
  const config = rawConfig !== null && typeof rawConfig === 'object' ? rawConfig : {}
  ctx.effect(() => registerPrivacyTool({ tools: ctx.tools, dataDir: config.dataDir }), 'privacy-mode: privacy_mode tool')
}
