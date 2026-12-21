# dsh-privacy-mode

[![checks](https://github.com/huiyaoxingkong/dsh-privacy-mode/actions/workflows/checks.yml/badge.svg)](https://github.com/huiyaoxingkong/dsh-privacy-mode/actions/workflows/checks.yml)
[![license](https://img.shields.io/github/license/huiyaoxingkong/dsh-privacy-mode)](LICENSE)
[![release](https://img.shields.io/github/v/release/huiyaoxingkong/dsh-privacy-mode)](https://github.com/huiyaoxingkong/dsh-privacy-mode/releases)

Asymmetric visibility modes for [DeepSeek Harness](https://github.com/deepseek-ai): in **NORMAL**
the plugins, workspaces and chats you marked private do not exist; in **PRIVATE** the whole
profile is visible again and reading comes back.

[中文说明](dsh-privacy-mode/README.md) · [Bundle source](dsh-privacy-mode/) · MIT

```
NORMAL   marked bundle -> not composed at all (no row, no tools, no prompt text)
         marked workspace/session -> archived and out of the sidebar
PRIVATE  everything composed again; private chats readable, tagged and listed by group
```

[![Demo](media/cover.png)](media/promo.mp4)

[▶ Watch the 26-second demo](media/promo.mp4) · [Bilibili copy and storyboard](media/script.md)

## What it does

- **One switch, three planes.** A bundle marked private is uninstalled in NORMAL — DSH 0.3.0
  keeps a disabled bundle in the Plugins list, so disabling alone is not enough — and reinstalled
  from the recorded spec on entry to PRIVATE. Its tools never reach the tool catalog while NORMAL
  is on. (`vaultPrivateBundles: false` opts out and only switches it off.) Workspaces and sessions
  of a private workspace are archived through DSH's own registry, never deleted.
- **Locked entry.** A password (scrypt, no plaintext), the operating system's own dialog, or an
  authenticator app's six-digit code gates PRIVATE. The OS dialog is raised by the **host** when the
  page cannot: Windows Hello through WinRT `UserConsentVerifier`, Touch ID through Electron's
  `systemPreferences.promptTouchID` — so a browser without `PublicKeyCredential` still gets a real
  system prompt. Turning that on verifies through the dialog immediately (or, for the authenticator
  app, with the first code), and a refused check undoes the enrolment.
- **Per-chat privacy.** The button under the composer marks *this* conversation: it leaves the
  workspace tree, and its content stays frosted outside PRIVATE.
- **Grouped navigation.** Inside PRIVATE the workspace list is split into 常规工作区 and 隐私工作区,
  both collapsible.
- **Self-protection.** The privacy-mode plugin's own switch is locked while NORMAL is on: turning
  it off would take the shield with it, so the host refuses that change until PRIVATE is entered.
- **Bulk classification.** Each section gets "all private / all regular" in one write, one audit
  line and one reconcile.
- **Two classes, decided at creation.** A conversation (opened by hand, started by the agent, or
  a child / sub-agent conversation), a workspace or an installed plugin created in PRIVATE is
  private; created in NORMAL it is ordinary. The "unclassified" bucket is gone: whatever is not
  private is public.
- **Conversations are adjusted as a whole group.** A group is the parent conversation plus
  every child / sub-agent conversation under it. Changing the classification of any member
  (manager row, composer chip or bulk) moves the whole group together; the manager lists one
  row per group. Children created while PRIVATE are private, children created while NORMAL are
  ordinary.
- **ROOT development conversation.** From PRIVATE, the `privacy_mode` tool with `action: "root"`
  marks the calling conversation as ROOT; `root-private` / `root-public` set whether it counts as
  private, `unroot` clears it. ROOT can only be made or changed in PRIVATE. In NORMAL the ROOT
  conversation is displayed and used normally — never hidden, archived or frosted — with exactly
  the plugins composed for that mode (private bundles are uninstalled in NORMAL, loaded in
  PRIVATE). Only ROOT itself is exempt; its child conversations keep their own classification.
- **ROOT has the highest privilege — development and testing only.** Called from ROOT, `enter`
  switches straight into PRIVATE without the verification dialog, and `child-private` /
  `child-public` with `target=<child conversation id>` sets the mode of one child (sub-agent)
  conversation for testing; ROOT itself is not moved by that. Every other conversation only
  raises the verification dialog.
- **The tool follows the mode, switch only after verification.** `privacy_mode` exists in both
  modes. In NORMAL `action: "enter"` opens the verification dialog for the user (PIN, Windows
  Hello / Touch ID or authenticator) and returns at once: the mode stays NORMAL until the dialog
  is answered, so a conversation can never force PRIVATE and never blocks on it. In PRIVATE,
  `action: "leave"` asks the profile to return to NORMAL; the call returns at once and the switch
  waits for the calling turn to end.

## Install

```bash
plugin_manager install_bundle {"target": "github:huiyaoxingkong/dsh-privacy-mode#path:dsh-privacy-mode"}
plugin_manager set_bundle    {"target": "dsh-privacy-mode", "enabled": true}
```

Requires DSH `>=0.3.0-rc.1 <0.4.0`. Checked against DSH `0.3.0-rc.1` at runtime and prepared
for `0.3.0-rc.4` by source/upgrade-guide review (see [docs/RC4-READINESS.md](docs/RC4-READINESS.md)).
All-version compatibility feasibility (51 DSH tags, 0.1.0-rc.7 → 0.3.0-rc.4) is assessed in
[docs/DSH-ALL-VERSIONS-FEASIBILITY.md](docs/DSH-ALL-VERSIONS-FEASIBILITY.md). Compatibility work
starts at **0.2.2-rc.2** and runs to the latest DSH; only desktop **stable** builds are formally
tested/supported (0.2.2-rc.5, 0.3.0-rc.1–rc.4), other versions may work but are untested. The
manifest still declares the verified range `>=0.3.0-rc.1 <0.4.0` until the legacy adapter is
implemented and tested — see [docs/DSH-STABLE-COMPAT-PLAN.md](docs/DSH-STABLE-COMPAT-PLAN.md).
First isolated per-version smoke results are recorded in
[docs/DSH-STABLE-TEST-MATRIX.md](docs/DSH-STABLE-TEST-MATRIX.md).
Enabling or disabling the bundle recomposes the profile; a running turn can be interrupted,
which is why the switch itself answers before it runs.

## Market index

This repository publishes its own index for the DSH Discover page:

```
https://huiyaoxingkong.github.io/dsh-privacy-mode/index.json
```

Add it under Settings → Plugins → Market indexes.

## Privacy boundary

The plugin changes **visibility and composition only**. It does not encrypt or migrate
`~/.dsh/sessions` or the workspace registry, it makes no network requests, and it sends no
telemetry. A private chat is archived, not wiped: anyone with the filesystem can still read it —
the lock is a front lock against the person at the screen, not disk encryption.

## Development

```bash
node dsh-privacy-mode/scripts/selfcheck-coldstart.mjs   # 58 checks: mode semantics, rollback, PIN, WebAuthn, queue, recovery
node dsh-privacy-mode/scripts/check-client.mjs          # renders the client half without a browser
node dsh-privacy-mode/scripts/check-presets.mjs         # preset drift against the installed standard preset
```

CI runs the first two on every push (the preset check skips itself without a DSH installation).

## License

MIT © 2026 huiyaoxingkong
