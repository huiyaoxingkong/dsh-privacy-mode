# Changelog

## 0.4.1 — 2026-11-30

- Turning the verifier on rolls back if the confirming system check is refused: the credential
  is removed again, so the UI never shows "on" after reporting a failure.

## 0.4.0 — 2026-11-30

- The verifier is the operating system's own dialog, named for the platform it runs on:
  Windows Hello on Windows, Touch ID on macOS, the system fingerprint on Android, and a
  cross-platform security key when no built-in verifier exists
  (`isUserVerifyingPlatformAuthenticatorAvailable`).
- Turning it on in settings now runs a system verification immediately, so the feature reports
  "on" only after the dialog answered; the host records `credential-verified` for it.
- A failed platform registration falls back to a security key once, instead of reporting the raw
  browser error.
- Checks: 59 engine cases (verification does not switch modes or mint tokens) and client coverage
  for both the platform and the security-key path.

## 0.3.0 — 2026-11-30

Documentation and demo release; no behaviour change against 0.2.0.

- A 26-second promo clip (`media/promo.mp4`) with a reproducible renderer
  (`media/render-promo.py`), a 16:9 cover, and ready-to-paste Bilibili copy.
- Root README rewritten for a public audience: what the three planes are, install, market index,
  privacy boundary, development commands, CI and license badges.
- CI for the engine self-check and the client render check on Node 22 and 24.
- Market index regenerated for this version.

## 0.2.0 — 2026-11-21

First published release.

- Mode engine: NORMAL deselects the marked bundles (absent, not disabled), PRIVATE composes them
  again; workspaces and sessions of a private workspace are archived through DSH's registry.
- Transactional switch with rollback, a serialized job queue, a 30-second stale watchdog, and a
  superseded job that stands down before it touches another bundle.
- Front lock: scrypt PIN with two-field confirmation, platform-authenticator unlock (ES256 verified
  on the host), and a single-use recovery token issued by a verified gesture.
- Per-conversation privacy: the composer button marks the current chat, which leaves the workspace
  tree and stays frosted outside PRIVATE; the card offers the way back.
- Grouped workspace list inside PRIVATE (regular / private), collapsible, with a hidden-chats list
  and a control that restores the built-in list.
- Bulk classification per section in one write, one audit line and one reconcile.
- `privacy_mode` tool registered only while the mode is PRIVATE.
- Checks: 58 engine cases, an offline client renderer matrix, and a preset drift check.
