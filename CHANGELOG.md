# Changelog

## 版本编号规则

版本号为 `0.<功能>.<补丁>`：

- **补丁位（最后一位，最小）**：图标、文案、样式等小改动，缺陷修复，以及只改发布元数据的整理；
- **功能位（中间一位）**：可见行为或能力发生变化；
- 仅图标类的小改动只提升补丁位，不提升功能位。此前的 `0.5.1`、`0.5.2`、`0.5.3` 三次图标调整
  都是补丁级；`0.8.2` 是仅版本号的补丁发布。

## 1.1.0 — 2026-12-23

- **Automatic session vault integrated into NORMAL/PRIVATE reconcile (default on).**
  - NORMAL physically moves private sessions (and sessions of private workspaces) out of
    `sessions/` into `privacy-mode/session-vault/files/…` before committing state; PRIVATE restores
    them. Manifest is transactional; same-volume atomic rename, cross-volume copy+verify+delete.
  - Side caches are quarantined/restored with the logs: `storages/session_projcache/sessions/<id>.json`
    per session, and `storages/dsh-context/overview-cache.v3` while any session is vaulted. If
    dsh-context regenerates its cache while vaulted, NORMAL removes the regenerated copy; on restore
    a newer regenerated cache is kept and the stale vault copy discarded (`superseded`).
  - While NORMAL + sessionVault, bundles that keep session overview caches (default:
    `dsh-context`, configurable via `sessionVaultGuardedPlugins`) are temporarily disabled — without
    changing their privacy classification — and restored in PRIVATE, so in-memory rows cannot be
    flushed back after the vault move. Set `sessionVault: false` to opt out.
  - Offline rescue: `scripts/session-vault.mjs status|vault|restore|restore-all [--home DSH_HOME] [--dry-run]`
    works without DSH or the plugin loaded; recovery never overwrites an existing original.
  - Isolated rc.4 full-system test (`_audit/dsh-test/vault-live`, copied real sessions + dsh-context
    0.99.0): baseline 2 sessions → mark workspace private → switch NORMAL auto-vaulted both sessions,
    removed overview cache, disabled dsh-context (`application: applied`), audit `session-vault` +
    `problems: []` → switch PRIVATE auto-restored sessions/projcache/overview cache and re-enabled
    dsh-context. Source `~/.dsh` was never modified.
- Checks: engine 118/118, client matrix green, TOTP 9/9.

## 1.0.1 — 2026-12-23

- **MFA enrolment now shows a scannable QR code** instead of the raw `otpauth://` link.
  The QR (SVG path, no canvas, no network) is generated locally from the `otpauth://` URI by
  vendoring MIT-licensed **qrcode-generator 2.0.4** by Kazuhiko Arase inside the client module
  (attribution in `docs/THIRD_PARTY_NOTICES.md`). A scan caption is localized; the manual setup
  key remains below for apps without a camera, and if generation ever fails the raw URI is shown
  as a fallback. QR generation verified against the sample URI (49×49 modules).
- TOTP validation logic unchanged; engine 118/118, client matrix green, TOTP 9/9.

## 1.0.0 — 2026-12-23

- **Mode-switch loading UI redesign.** While a mode switch is in flight the overlay now shows a
  centred, backdrop-blurred loading veil with a calm card and an inline SVG ring loader — adapted
  from the MIT-licensed **SVG Spinners "90-ring-with-bg"** by Utkarsh Verma (inline SVG + CSS, no
  new dependency; attribution and MIT text in `docs/THIRD_PARTY_NOTICES.md`). It names the target
  mode ("正在进入隐私模式…" / "正在返回常规模式…"), shows the waiting-for-turn message when
  applicable, blocks clicks on half-recomposed UI while switching, respects
  `prefers-reduced-motion`, and is announced with `role="status"` / `aria-busy="true"`.
- **Logic fix found during release review:** the old busy indicator only checked
  `job.status === 'running'`, so a `queued` switch showed no global feedback, and a stale
  `running` job could leave the indicator up indefinitely. The veil now uses the same predicate as
  the mode controls (`queued`, or `running` with `stale !== true`); stale jobs release the screen.
  Tests added for running overlay (title, hint, aria, loader), queued overlay, and single Hello
  button/MFA labels.
- **MFA enrolment click fix (found on the live rc.4 instance).** `CodeRow` (the 6/8-digit code
  input) uses `React.useState` but was called directly as a plain function from `Manager`,
  `PinPrompt` and `RecoverPrompt`. After `/totp/begin` succeeded, the conditional insertion of
  its hook changed the parent's hook order and React threw error #310, so clicking "用验证器 App
  开启 MFA" appeared to do nothing. All three sites now render it as a real component via
  `h(CodeRow, …)`, keeping hook order stable; this also fixes TOTP unlock prompts. The live
  audit's `client-error` entry confirmed the stack (`CodeRow → Manager`).
- **Runtime verification marker:** `RUNTIME_VERIFIED` now lists `0.3.0-rc.1` and `0.3.0-rc.4`
  (rc.4 was exercised on the real desktop instance: boot audit problems [], PIN reject/unlock,
  PRIVATE→NORMAL switch, vault reinstall, unarchive and `privacy_mode status`). Other builds remain
  declared candidates only.
- Final 1.0.0 checks: engine 118/118, client matrix green, TOTP 9/9, lock smoke OK, presets PASS
  against the installed rc.4 standard preset (24 rows).

## 0.11.13 — 2026-12-23

- **Fix duplicate "用 Windows Hello 开启" buttons in 指纹 / 安全密钥.** On a Windows desktop where
  both the browser WebAuthn API and the native Windows Hello host verifier were available and
  neither was enrolled, the settings section rendered two identical "开启" buttons (WebAuthn
  registration + native `/native/enroll`). Now:
  - when the host-native verifier is available (`state.native.available === true`), it is the
    single enrollment control ("用 {method} 开启"); the WebAuthn registration button is not
    rendered (it remains the fallback only when no native verifier is available, or as the
    existing "移除" control if a browser credential was already enrolled);
  - the WebAuthn-only localhost/IP hint is not shown when native Hello is available and no
    browser credential is present.
- **Clarify TOTP as MFA.** 中文分组标题改为「MFA（验证器 App · 动态验证码）」；英文为
  `MFA (authenticator app · 6-digit code)`；对应说明/按钮文案补上 MFA 字样，功能与校验逻辑不变。
- Tests: `check-client.mjs` adds a native+WebAuthn dual-availability scenario (exactly one
  Windows Hello enable button, it calls `/native/enroll`, no WebAuthn create call) and MFA label
  checks; engine 118/118, client matrix green, TOTP 9/9.

## 0.11.12 — 2026-12-21

- **Functional per-version testing + legacy preset adaptation.** All in isolated `_audit/dsh-test`
  envs (own DSH_HOME/profile/port); the real desktop instance stayed on 0.3.0-rc.1.
  - **Preset fix:** `cordis.patch.yml` now declares both `tool-document` (DSH ≥ 0.3.0-rc.1) and
    `tool-office` (0.2.2/0.2.3) rows, each enabled only when its package resolves via
    `createRequire(baseUrl).resolve(.../package.json)`. Before the fix legacy rc.5 diagnostics
    reported both privacy presets broken: `tool-document (@deepseek-ai/dsh-tool-document): never
    started`. After the fix `agentPresets.resolve` returns `found: true, broken: ""` for both
    presets on 0.2.2-rc.2, 0.2.2-rc.5 and 0.3.0-rc.1–rc.4.
  - `scripts/check-presets.mjs` normalizes the cross-generation rows (and tolerates the older
    standard's missing `tool-cordis` / disabled `tool-plugin-market`); PASS vs rc.1/rc.4 standard
    (24 rows) and rc.5 standard (23 rows).
  - **Real host operations** via the plugin HTTP routes on all six versions: set PIN → wrong PIN
    rejected (409 pin-mismatch) → correct PIN enters PRIVATE (job done, ok, problems []) → leave
    to NORMAL (job done, ok, problems [], leaks [], lastError ""). All PASS.
  - **Real browser UI** (Chrome 159 headless, playwright-core) on all six versions: footer shield
    renders in NORMAL → click opens PIN dialog → PIN submits → `data-mode="private"` → click
    returns to NORMAL; zero pageerrors / console errors. All PASS. (First-run DSH onboarding
    dialogs on rc.1/0.2.2-rc.2 were dismissed by the test and are not plugin faults.)
  - Still unverified per version: real `privacy_mode` tool invocation, vault with private bundles,
    marking workspaces/sessions + row-filter CSS + grouped sidebar, TOTP/native Windows Hello.
    `engines.dsh` unchanged. Details: `docs/DSH-STABLE-TEST-MATRIX.md`.
  - Checks: engine 118/118, client matrix green, TOTP 9/9.

## 0.11.11 — 2026-12-21

- **Per-version isolated smoke tests + fix for runtime version detection.** Added
  `docs/DSH-STABLE-TEST-MATRIX.md`.
  - Tested in `_audit/dsh-test/<ver>` with a separate `DSH_HOME`, profile and port using the npm
    `@deepseek-ai/dsh@<version>` runtimes on the bundled Node 24.22.3; the installed desktop
    instance stayed at 0.3.0-rc.1 and was not modified.
  - 0.3.0-rc.1 (isolated), rc.2, rc.3 and rc.4: plugin installs normally, boots, `/state` returns
    200 with the correct `dshVersion` / `dshGeneration: modern`, `bundlesReady: true`, no leaks and
    `boot problems: []`.
  - 0.2.2-rc.5 and 0.2.2-rc.2: engines refuses normal install; in the isolated profile only,
    `dsh plugin allow-version … --accept-risk` was used. With the plugin forced in, both boot,
    `/state` is 200 with `generation: legacy`, `bundlesReady: true`, no leaks, boot problems `[]`.
    Legacy tool registration / preset rows / real session composition remain unverified.
  - **Fix:** `readInstalledDshVersion` now prefers the `@deepseek-ai/dsh` manifest found next to
    the running entry script (`process.argv[1]`, source `argv:runtime`) over an inherited
    `DSH_INSTALL_DIR`; the first rc.4 isolated run wrongly reported 0.3.0-rc.1 (verified=true) from
    the parent environment. After the fix rc.4 reports 0.3.0-rc.4, rc.5 reports 0.2.2-rc.5, rc.22
    reports 0.2.2-rc.2. New assertion covers argv precedence; engine 118/118, client matrix green,
    TOTP 9/9.
  - `dshRuntimeVerified` remains true only for 0.3.0-rc.1 (full acceptance); rc.2–rc.4 have only
    passed the host boot smoke so far. `engines.dsh` unchanged.

## 0.11.10 — 2026-12-21

- **DSH version introspection + generation dispatch skeleton (supports the stable-only plan).**
  - Support attempt floor is now **0.2.2-rc.2** (user decision), running to the latest DSH. Only
    desktop stable builds are formally tested/supported (0.2.2-rc.5, 0.3.0-rc.1–rc.4); every other
    version (0.2.2-rc.2–rc.4, alpha, develop/nightly) may work but is untested. Source trees of
    0.2.2-rc.2/3/4 were checked: plugin-manager, workspace, slot-catalog and standard preset exist
    and they use `tool-office` (no `tool-document`), i.e. the same **legacy** generation as rc.5.
  - New `lib/dsh-version.js`: semver parse/compare, `generationOf` (`unsupported` <0.2.2-rc.2;
    `legacy` >=0.2.2-rc.2 <0.3.0-rc.1; `modern` >=0.3.0-rc.1 <0.4.0; `unknown` otherwise),
    `STABLE_BUILDS`, `RUNTIME_VERIFIED`, `classifyDshVersion`, and defensive
    `readInstalledDshVersion` (config override `dshVersion` → `DSH_VERSION` →
    `DSH_INSTALL_DIR/package.json` → Electron `resources/app/dsh/package.json` → `resources/app`).
  - `index.js` records the version at apply and passes it to the engine; `/state` snapshot now
    carries `dshVersion`, `dshGeneration` and `dshRuntimeVerified` for adapters and UI. No runtime
    behaviour changed on the current rc.1 host; `engines.dsh` stays `>=0.3.0-rc.1 <0.4.0` until the
    legacy adapter is implemented and tested on rc.2/rc.5.
  - Checks: engine 118/118 (5 new version tests); client matrix green.

## 0.11.9 — 2026-12-21

- **Scope narrowed to DSH desktop 正式版 (stable channel) only; docs/plan only, no behaviour
  change.** `docs/DSH-STABLE-COMPAT-PLAN.md` records: the official stable feed
  (`download.deepseek.com/dsh-desk/feeds/win-x64/stable.yml`) serves `0.3.0-rc.4`; `app-update.yml`
  on this machine is `channel: stable`; probing all 51 tags against the official stable binary
  directory returns 200 for exactly five versions — **0.2.2-rc.5, 0.3.0-rc.1, rc.2, rc.3, rc.4**
  (alpha/develop/nightly and other rc tags are not stable builds). Target: support these five,
  from the earliest stable 0.2.2-rc.5 to current rc.4; skip test builds.
  - rc.1–rc.4: rc.1 runtime-verified; rc.2–rc.4 static pass, need runtime smoke.
  - 0.2.2-rc.5: **not yet supported**. rc.1 is a large breaking boundary since rc.5 (Cordis
    4.0.0-rc.12, tool registry rewrite, client module/style isolation and DOM changes, session/agent
    API changes; 472 changed files on our surfaces). Preset rows also mismatch: rc.5 lacks
    `dsh-tool-document` and `dsh-plugin-market` and uses `tool-office` + `tool-fs.applyPatch:false`.
    Plan: obtain isolated rc.5 runtime → version-aware preset synthesis from installed standard →
    host/tool adapter → client DOM adapter → five-version stable CI matrix, then widen
    `engines.dsh` to `>=0.2.2-rc.5 <0.4.0`.

## 0.11.8 — 2026-12-20

- **DSH all-versions compatibility feasibility study (docs only; no behaviour change).** Added
  `docs/DSH-ALL-VERSIONS-FEASIBILITY.md`. Findings: DSH has 51 `dsh-v*` tags from 0.1.0-rc.7 to
  0.3.0-rc.4 (50 Releases; 0.1.5-rc.3 is tag-only). Literal all-version compatibility with one
  build is **not feasible**: releases up to 0.1.6-alpha.1 (17 + tag-only rc.3 = 18 versions) have
  no `plugin-manager`, which this bundle requires; 0.1.6-alpha.2 … 0.2.3-alpha.3 (27 releases)
  have the core methods and all five client slots, but the bundled presets drift against each
  version's standard preset (missing `tool-document`/`tool-cordis`/`tool-plugin-market`/
  `time-context`/`tool-schedule`; standard adds `tool-office`/`tool-ralph`/subagent rows) and the
  era also changed install-over-installed, `listBundles` fields, client module metadata, dynamic
  client packages, row package selection and agent preset config. Preset parity is zero from
  0.2.3-alpha.4 onward (0.2.3-alpha.4, 0.3.0-alpha.1, rc.1–rc.4). Recommended target:
  `>=0.2.3-alpha.4`, with rc.2–rc.4 runtime smoke tests first, then a version-aware preset
  generator and compatibility layer if the middle band is wanted.

## 0.11.7 — 2026-12-20

- **DSH 0.3.0-rc.4 readiness (docs/metadata only; no behaviour change).** Reviewed the rc.2/rc.3/rc.4
  release notes, every rc.1→rc.4 upgrade guide (cua-bundle-retired, chat-tools,
  computer-use-skill, cua-default-enabled, cua-native-cleanup; none under rc.3), the 170-commit
  compare and the rc.1/rc.4 source trees, and audited each surface this plugin touches:
  - `pluginManager` and `workspaceRegistry` sources are unchanged in rc.4; `tools.register`,
    `sessionQuery.readTitleSnapshots`, `session/created` and the five client slots we use
    (`sidebar.workspaces`, `sidebar.footer.action`, `conversation.input.left`, `settings.section`,
    `shell.overlay`) are all still present in the rc.4 catalogs.
  - rc.4 adds an optional `allow` filter to `tool-registry-native`; only the built-in `chat`
    presets use it (`web_search`, `web_fetch`). Our `privacy-normal` / `privacy-private` rows and
    the rc.4 `standard.patch.yml` are unchanged — `scripts/check-presets.mjs` against the rc.4
    standard: PASS (24 rows).
  - `engines.dsh` stays `>=0.3.0-rc.1 <0.4.0`; semver check: `0.3.0-rc.4` satisfies it.
  - Notes for rc.4 users: Computer Use (`ui-cua`) is now enabled by default (a built-in plugin,
    not one of the privacy-managed bundles); in a `chat`-preset session `privacy_mode` and other
    non-web tools are not exposed (rc.4 design). Vendor bump cordis 4.2.1 etc. is not
    runtime-tested here — the installed DSH is still rc.1. Full matrix: `docs/RC4-READINESS.md`.

## 0.11.6 — 2026-12-15

- **ROOT stays visible and usable in NORMAL.** Reconcile now always gives the ROOT conversation
  back if the workspace registry has it archived — whether it was archived by an older build, by
  a manual action or by DSH itself — and never records it as archived again. `setRoot` also asks
  the registry to unarchive the session unconditionally. The ROOT conversation keeps its
  classification, is excluded from the archive list in NORMAL and is not frosted there; the
  composer chip still shows `· 已 ROOT` in developer mode. (Two new engine checks: an archived
  ROOT is restored on the next reconcile in NORMAL, and a following reconcile does not archive
  it again.)
- **Root cause found for "ROOT conversation not reachable in the sidebar".** Besides archiving,
  NORMAL hides private rows of the shipped sidebar with an injected stylesheet
  (`#dsh-privacy-mode-row-filter` → `display:none!important` on `data-row-key` rows). That filter
  also hid the ROOT conversation (it is classified private) and, when ROOT's workspace was
  private, its workspace heading too. The filter now always exempts the ROOT session, and keeps
  the heading of a private workspace that holds ROOT (its other sessions are still hidden).
  Verified live: the ROOT row is back in the shipped sidebar in NORMAL, with real height and
  clickable, while private non-ROOT rows stay hidden.
- Checks: 113 engine cases.

## 0.11.5 — 2026-12-15

- **ROOT 标识.** The ROOT conversation now carries an explicit **「已 ROOT」** badge next to its
  name in the manager's privacy/regular list, and the composer chip of that conversation reads
  `… · 已 ROOT`. Both appear only in developer mode (and only for the ROOT conversation itself).
  The row button reads 「取消 ROOT」 for the ROOT conversation and 「设为 ROOT」 for the others.
- 版本说明：0.11.5 是对 0.11.0 功能的完善（开发者模式、ROOT 按钮、仅根对话列出等），取代先前的
  0.12.0 编号；功能内容与已发布的 0.12.0 相同并多了 ROOT 标识。
- **Privacy/regular list shows root conversations only.** Only sessions whose header carries no
  `parentSession` are listed; child / sub-agent conversations no longer appear as rows. The
  "未命名对话" rows came from the fallback title for sessions DSH itself never titled — mostly
  sub-agent child sessions (82 of 202 stored sessions on this machine have `origin: subagent`
  and no title) plus older root sessions that never got a generated title. Children are now
  hidden from the list; an untitled root still shows `未命名对话 <last 8 of id>`.
- **Developer mode (default ON on this machine).** `state.developerMode`, snapshot
  `developerMode`; `setDeveloperMode` works only in PRIVATE (`/developer`). ROOT controls are
  visible only in developer mode: the standalone ROOT panel is replaced by a 「设为 ROOT」 /
  「ROOT ✓」 button on every root conversation row, next to its privacy/regular select. At the
  very bottom of the settings dialog a 「关闭开发者模式（隐藏 ROOT）」 button turns it off; when
  off, no ROOT button or footer is rendered at all (no empty space; the dialog is shorter).
  Turn it on again by clicking the dialog title 「隐私模式」 five times quickly inside PRIVATE.
  With developer mode off, ROOT cannot be set and ROOT tool powers are inactive
  (`developer-mode-required`); reclassifying ROOT still releases ROOT and removes its status.
- **No privacy settings surfaces in NORMAL.** The composer settings chip, the sidebar footer
  settings button and the `settings.section` entry are registered only while PRIVATE is on and
  disposed in NORMAL, so the settings sidebar shows no privacy option there (the shield toggle
  stays).
- Checks: 111 engine cases; client matrix green.

## 0.11.0 — 2026-12-15

- **ROOT management area in the manager (PRIVATE).** A "ROOT 开发对话" section shows the ROOT
  conversation's title and whether it counts as private; it can set the current conversation as
  ROOT, toggle ROOT private/regular, or clear ROOT. Changing ROOT back to an ordinary private or
  regular conversation (manager, `/root/privacy`, tool `root-private`/`root-public`, bulk) applies
  that classification and **removes the ROOT status** (`rootSession` becomes empty).
- **`privacy_mode` tool registration fixed.** `tools` is now a declared dependency and read via
  `ctx.tools`; the tool is actually registered from `apply` in both modes.
- **Archive and permanent delete (PRIVATE only).** Session rows in the manager get 归档 and, for
  archived conversations, 彻底删除. Archiving keeps the conversation's classification exactly as
  it was and does not add it to the switch-managed archive list. Archived conversations can no
  longer be adjusted (`mark` / `markMany` answer `archived-session`, including through a group).
  Permanent deletion is for archived conversations only, refuses ROOT, removes the session's log
  directory under `<DSH_HOME>/sessions`, detaches it from its workspace and forgets it in the
  privacy state (`archive-first` for unarchived ones).
- **Conversation titles are readable again.** `readTitleSnapshots` answers with settled results
  (`{ sessionId, status, value: { session, title } }`); the old reader looked for the title at the
  wrong depth, so every row fell back to its raw id. Titles are now extracted properly; without a
  generated title the row reads `未命名对话 <last 8 of id>`.
- **Windows Hello / platform authenticator enrolment.** The credential section reflects the real
  state: `用 Windows Hello 开启` raises the system dialog once (`/native/enroll`) and persists
  `nativeEnrolled`; afterwards the section shows it as on, the prompt offers it alongside the
  password, and it can be turned off again. The wording is now "都可以用它" (both the password
  and the platform authenticator can be used), not "都用它".
- **Regular conversations cannot drive the privacy plugin.** In the tool, a regular (public)
  conversation may only use `status` or `enter` (the verification-dialog request); every other
  action answers `regular-conversation-not-allowed`. Conversations classified private inside
  PRIVATE may additionally ask to `leave`. ROOT alone may manage ROOT (`unroot`, `root-private`,
  `root-public`) and children (`child-*`); a conversation can no longer make itself ROOT through
  the tool — ROOT is assigned by the person in the manager.
- **NORMAL cannot force-load private bundles.** The plugin-manager guard now also refuses, while
  the mode is not PRIVATE, `setBundleEnabled(name, true)` and `installBundle(spec)` for any bundle
  the privacy state keeps private (private list or vault). Only the verified PRIVATE switch loads
  them again.
- Checks: 109 engine cases.

## 0.10.0 — 2026-12-15

- **Two classes only; everything is decided when it is created.** A conversation — opened by
  hand, started by the agent, or a child / sub-agent conversation — a workspace and an installed
  plugin belongs to the mode it was created in: PRIVATE creation is private, NORMAL creation is
  ordinary. The "unclassified" bucket is gone (marking something unclassified is refused; the
  manager no longer shows it). Sessions are classified from the host's `session/created` event;
  unknown workspaces and bundles are adopted on the next scan.
- **Conversation groups move together.** A group is the parent conversation plus every child /
  sub-agent conversation under it (lineage from the session header `parentSession`). Marking
  any member private or public marks the entire group; the manager lists one row per group and
  shows how many conversations it covers. Children created while PRIVATE are private; children
  created while NORMAL are public.
- **ROOT development conversation.** `privacy_mode` with `action: "root"` marks the calling
  conversation as ROOT; `root-private` / `root-public` change whether it counts as private;
  `unroot` clears it. ROOT can only be set or changed in PRIVATE. In NORMAL the ROOT
  conversation is displayed and used normally — never hidden, archived or frosted — with the
  plugins composed for NORMAL (private bundles are uninstalled then; in PRIVATE every bundle is
  loaded). Only ROOT itself is exempt: its child conversations keep their own classification, so
  a sub-agent can be exercised in either mode.
- **The `privacy_mode` tool exists in both modes but follows the mode.** In NORMAL `enter`
  does not switch anything: it opens the verification dialog for the user (PIN, Windows Hello /
  Touch ID, authenticator) and returns at once. The mode stays NORMAL until the dialog is
  answered; declining it consumes the request. A conversation can never force PRIVATE and never
  waits on a verification it cannot perform. In PRIVATE, `leave` queues the switch back to
  NORMAL and returns immediately; the engine waits for the calling turn to end before it
  recomposes.
- **ROOT is the highest privilege, only for developing and testing this plugin.** ROOT may call
  `enter` in NORMAL to switch straight into PRIVATE without the verification dialog, and — from
  PRIVATE — `child-private` / `child-public` with `target=<child conversation id>` to set the mode
  of one child (sub-agent) conversation (its own descendants follow) without moving ROOT. No
  other conversation gets these powers: they still only raise the verification dialog.
- Checks: 101 engine cases.

## 0.9.1 — 2026-12-15

- 版本整理（补丁级，无代码变化）：补建缺失的 GitHub Release（v0.4.0、v0.5.1、v0.5.3、v0.5.4、
  v0.7.0、v0.8.0、v0.8.1），使每个 tag 都有对应的发布说明；本文件补充版本编号规则。


## 0.9.0 — 2026-12-14

- **The privacy-mode plugin's own switch is locked in NORMAL.** Turning `dsh-privacy-mode` off in
  NORMAL would take its routes and the shield with it. The host now guards the plugin manager's
  `setBundleEnabled` / `removeBundle` for this bundle while the mode is not PRIVATE: the call never
  reaches the real change and the caller gets a failed result with a diagnostic. Inside PRIVATE
  the switch works as usual. The lock is installed by `apply` and removed on dispose.
- **Private bundles are uninstalled in NORMAL again (default).** 0.8.0–0.8.2 had switched them off
  and left them installed; the default is once more: NORMAL uninstalls each private bundle into
  `state.vault` (after switching it off) and PRIVATE reinstalls it from the recorded spec —
  registry packages pinned to the exact version, `link:`/`file:` sources verbatim.
  `vaultPrivateBundles: false` keeps the installed-but-disabled behaviour.
- The privacy-mode plugin itself is unchanged: an ordinary installed plugin, never hidden.
- Checks: 74 engine cases.

## 0.8.2 — 2026-12-14

- Version-only release; behaviour and code are 0.8.1. The privacy-mode plugin itself
  (`dsh-privacy-mode`) stays an ordinary installed plugin and is never hidden by the mode.

## 0.8.1 — 2026-12-14

- An install event no longer classifies a bundle as public when it is already marked private (or
  waiting in the vault). Draining the vault in NORMAL re-triggers the install hook; without this
  guard a restored private bundle was briefly reclassified `public` before the reconcile wrote
  its own state back.

## 0.8.0 — 2026-12-14

- **Policy change: private bundles stay installed.** NORMAL switches a private bundle off and
  leaves it in the Plugins list (greyed); it is no longer uninstalled. Uninstalling is opt-in with
  `vaultPrivateBundles: true`. A vault left by 0.7.0 is drained on the next reconcile — the bundle
  is reinstalled from its recorded spec and then switched off, in either mode.
- **The dialog layer heals itself.** A render error in a slot entry could make the host drop the
  entry for good: the shield and chip then wrote to a store nobody rendered, and the only way in
  was reloading the page. The overlay is now wrapped in an error boundary that retries on the next
  ui change, `setUi` isolates listener failures, and a caught error is posted to
  `POST /.dsh-privacy-mode/client-error` and recorded as a `client-error` audit line.
- Checks: 72 engine cases.

## 0.7.1 — 2026-12-14

- Boot reconcile runs outside the HMR transaction context it inherited from `apply`: the plugin
  manager's reload refused with "HMR transactions cannot be nested", so removal (and any toggle)
  from the boot path failed. It now uses the HMR service's own `AsyncLocalStorage.exit`, the same
  escape the service uses for its watchers.
- The job watchdog restarts its clock on every reported step (`lastProgressAt`), because a
  `pnpm remove`/`pnpm add` of one bundle takes about ten seconds and a switch moves two; the
  default window is 90 s so one slow `pnpm add` is never mistaken for a hung job.
- Failed plugin-manager changes report the underlying diagnostic and pnpm output instead of just
  `failed`.
- Checks: 71 engine cases.

## 0.7.0 — 2026-12-14

- **Private bundles are uninstalled in NORMAL, not only disabled.** DSH 0.3.0 keeps a disabled
  bundle installed: it still appears in Plugins → 已安装插件 (greyed) and in the `@`-mention
  suggestions. "Disable" therefore did not satisfy "does not exist". NORMAL now uninstalls each
  private bundle into a vault (`state.vault`: name + the spec it came from) and PRIVATE reinstalls
  it from that spec — registry packages pinned to the exact installed version, local ones from
  their `link:`/`file:` source. Vault entries are written before anything else, rollback puts
  back what a failed attempt moved, and a failed reinstall is reported in `problems` and retried
  on the next reconcile.
- Checks: 70 engine cases (NORMAL uninstalls → PRIVATE reinstalls from spec → leaving uninstalls
  again).

## 0.6.0 — 2026-12-14

Compatibility with **DSH 0.3.0-rc.1**. `engines.dsh` moves to `>=0.3.0-rc.1 <0.4.0`; the 0.3 line
renamed a tool package and changed archive admission, so 0.2.x is no longer claimed.

- **Privacy presets follow the 0.3.0 standard preset.** `tool-office` was renamed to
  `tool-document` (the old package no longer exists), `tool-cordis` was added, and `tool-fs` no
  longer pins `applyPatch: false`. A preset replaces the whole child list, so a stale copy meant
  privacy conversations lost the renamed/new tools. Both presets now match the installed
  standard row for row (24 rows). The installed standard on this machine had been rewritten at
  runtime by dsh-purge; only the structural delta was applied, so no third-party prompt text is
  copied into this bundle.
- **A private session with work running is still hidden.** 0.3.0's registry refuses
  `archiveSession` with `WorkspaceActiveSessionError` while a turn, job, subagent or schedule is
  active — this is what kept a scheduled session visible in NORMAL. The engine now retries with
  `{ stopActivity: true }`, which archives and then stops that work the way the user's own stop
  action does, and records `activityStopped` in the audit.
- Checks: 67 engine cases (active-session archive added), the client matrix, 9 TOTP cases.

## 0.5.4 — 2026-11-30

- **Frosted background behind every privacy dialog.** The scrim now blurs the page behind it
  (`backdrop-filter: blur(14px) saturate(120%)`, `-webkit-` prefixed, solid tint when unsupported),
  so the workspace list and the chat behind cannot compete with the text in front. The panel itself
  stays opaque, which keeps the copy crisp.
- **A leak is reported, not swallowed.** When a boot reconcile could not disable a private bundle,
  the failure only reached `lastError` and the attempt ended silently — the bundle stayed composed
  in NORMAL. The thrown error is now a problem, boot retries three times 900 ms apart, and
  `state.leaks` lists anything still enabled, with a red banner and a "resync" button in settings.

## 0.5.3 — 2026-11-30

- **The spinner is round again.** It is a `<span>`, which is inline: `width`, `height` and
  `border-radius` were ignored, so the borders collapsed into a small box. It is now
  `display: inline-block` with `border-box`, so it renders as the ordinary ring with one
  brand-coloured arc.
- **Settings uses the standard cog.** The previous glyph (a ring with eight short spokes) read as a
  sun; it is now Lucide/Feather's `settings` path — eight teeth and a hub — turning 60° on hover.

## 0.5.2 — 2026-11-30

- Spinner polish: the square carries two brand-coloured sides (one lit side read as a stray
  tick), a natural easing curve, and an 18px variant for the sidebar toggle.
- Sun polish: rays moved closer to the disc and lengthened, so it reads as light at 16px; it turns
  45° when the button is hovered, and both animations stand down under
  `prefers-reduced-motion`.

## 0.5.1 — 2026-11-30

- The loading indicator is a spinning **square** instead of a circle, in both places it appears
  (the sidebar toggle during a switch, and the busy toast).
- The settings entry draws a **sun** (filled disc with eight even rays) rather than a gear-like
  ring, so it no longer reads as a machine part.

## 0.5.0 — 2026-11-30

- **The host raises the system dialog when the page cannot.** Browsers that never expose
  `PublicKeyCredential` (some DSH desktop builds) used to leave the password as the only way in.
  The Host now asks the operating system directly: Windows Hello through WinRT
  `UserConsentVerifier` (PIN, fingerprint or face), Touch ID through Electron's
  `systemPreferences.promptTouchID`, and "unavailable" on platforms with neither. The verdict is a
  boolean, so this is a front lock rather than a cryptographic factor — stated as such in the UI.
- **Authenticator apps are wired in.** `beginTotp` / `enableTotp` / `finishTotp` / `clearTotp` with
  `POST /totp/begin`, `/totp/enable`, `/totp/verify`, `/totp/remove`; the settings page shows the
  base32 secret and the `otpauth://` link, and the unlock and recovery dialogs accept six digits.
  Codes are throttled (5 per minute, 5-minute lock after 10 failures) and single-use.
- Checks: 64 engine cases (native purposes, refusal, absence; TOTP enrolment, replay, throttle) and
  the client matrix, including a browser without `PublicKeyCredential`.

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
