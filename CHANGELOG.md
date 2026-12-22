# Changelog

English | [中文](CHANGELOG.zh.md)

All notable changes to this package are recorded here. The release number
follows the upstream `cli-team-console` release it bundles; the upstream version
each release carries is listed alongside it.

## 0.24.0 — 2026-12-22

Bundles upstream `cli-team-console` **0.24.0**. Targets DeepSeek Harness
**0.3.0-rc.1**.

### Changed

- **Tracks upstream 0.24.0 (0.23.0 + 0.24.0).** The vendored MCP server,
  console UI, skill bundle and icons were rebuilt from upstream 0.24.0. The
  server stays a 35-chunk microkernel bundle (`lib/server.mjs` 12 KiB); the UI
  grows to `dist/app.js` 374 KiB and `dist/app.css` 103 KiB. Only
  `src/ui/bridge.ts` is still substituted.
- **DSH bridge raised to the 0.24 contract.** The shim now exports
  `configFailureLabel` (imported by the new settings / command-palette UI),
  reads the runtime nonce from `globalThis.__CLI_TEAM_NONCE__` with the meta tag
  as fallback, and mirrors upstream's single `_appNonce` retry when a host
  strips `_meta` from an app-only write. DSH's own bridge forwards `_meta`
  intact, so the primary path is unchanged; `sessionExpired` and
  `eventStreamHealthy` keep their DSH values (never expired, no SSE → polling).
- **Upstream 0.23/0.24 features reach the panel.** Unified master-detail
  settings hub, four material themes, `Ctrl/Cmd+K` command palette, sanitised
  session/run export, event filtering, foldable per-file diffs with a context
  watermark, takeover relay preview bound to `contextDigest`, session-isolated
  snapshot bodies with `crossSessionSlots`, plain-language receipt strips,
  audit-log rotation and store/perf decoupling. Upstream also fixed the CLI
  update chain: self-updating CLIs no longer get their own name passed as a
  prompt, update checks go through `team_provider_probe(checkUpdate=true)`, and
  npm retries once without an invalid userconfig header.
- **No bridged tool changes.** The default stays at the eleven dispatch tools.
  `team_provider_check_updates` remains bridged for compatibility although
  upstream marks it deprecated in favour of `team_provider_probe(checkUpdate=true)`;
  both are in the default set. App-only writes (`team_provider_update`,
  `team_provider_install`, approvals, takeover, merge, chat close) stay
  panel-driven and nonce-fenced.

### Documentation

- Both READMEs, both changelogs and `THIRD_PARTY_NOTICES.md` move to 0.24.0,
  with refreshed artifact sizes and a note on the deprecated update-check tool.

## 0.22.1 — 2026-12-18

Bundles upstream `cli-team-console` **0.22.1**. Targets DeepSeek Harness
**0.3.0-rc.1**.

### Changed

- **Tracks upstream 0.22.1.** The vendored MCP server, console UI, skill bundle
  and icons were rebuilt from upstream 0.22.1. The server is a microkernel
  esbuild bundle now split into 35 hashed chunks — `lib/server.mjs` (11 KiB)
  plus its `chunk-*`, `core-*`, `models-*`, `task-*`, `adapters-*` and other
  siblings. Only `src/ui/bridge.ts` is still substituted.
- **DSH bridge raised to the 0.22 contract.** Upstream 0.21/0.22 extended the
  bridge with an event-driven refresh signal (`onTeamChanged`), a terminal
  standalone session state (`sessionExpired` / `onSessionExpired`) and
  `eventStreamHealthy`. The DSH bridge now matches that public API: it declares
  both callbacks, reports `sessionExpired: false` (a framed DSH panel is torn
  down with the page and never idles out) and `eventStreamHealthy: false` (DSH
  hosts no SSE channel, so the panel keeps its 1s/4s polling fallback), and
  `callTool` now throws on an `isError` result exactly as upstream does.
- **Upstream 0.21/0.22 features reach the panel.** The console gains a
  plain-text token / cache HUD (`cacheHitRate`, with verified / partial /
  unreported states), a disk read-only write guard, a notify-only watchdog that
  logs a signal snapshot and asks "keep waiting / extend / terminate" through
  the new app-only `team_watchdog_decision` tool, the standalone session-expiry
  guide, and the incremental, `epoch`-checked snapshot path. All of these travel
  over the same HTTP bridge and none changes the model-facing tool surface.
- **No bridged tool changes.** The default stays at the eleven dispatch tools.
  `team_watchdog_decision`, `team_doctor` and the playbook tools stay reachable
  through `config.tools` or the panel; app-only, nonce-fenced writes remain
  panel-driven on purpose.

### Documentation

- Both READMEs, both changelogs and `THIRD_PARTY_NOTICES.md` move to 0.22.1,
  with refreshed artifact sizes (`dist/app.js` 292 → 333 KiB, `dist/app.css`
  83 → 87 KiB, `lib/server.mjs` 273 → 11 KiB plus 35 chunks).

## 0.20.0 — 2026-12-14

Bundles upstream `cli-team-console` **0.20.0**. Targets DeepSeek Harness
**0.3.0-rc.1**.

### Changed

- **The panel is now the MCP server's own UI resource.** Upstream 0.20.0
  enforces a per-process `sessionNonce` on the app-only write tools
  (`team_approve`, `team_approve_batch`, `team_task_retry`,
  `team_task_takeover`, `team_merge_apply`, `team_merge_undo`), and the nonce
  reaches a host only inside the server-rendered UI document. The Host now
  serves `ui://cli-team-console/dashboard.html` instead of inlining `dist/`
  itself, so the panel carries the nonce; the local inlining remains as a
  fallback. The DSH bridge reads the nonce meta and forwards
  `_meta.sessionNonce` on every call, which the HTTP bridge passes through to
  MCP `tools/call`.
- **Tracks upstream 0.20.0.** The vendored MCP server, console UI, skill bundle
  and icons were rebuilt from 0.20.0. The server is now a microkernel split
  into 9 chunks; the UI gains worktree diff review and merge, playbooks and
  the environment doctor. Only `src/ui/bridge.ts` is still substituted.
- **No bridged tool changes.** The default stays at the eleven dispatch tools.
  The new model-facing tools (`team_review_changes`, `team_merge_preview`,
  `team_playbook_list`, `team_playbook_run`, `team_doctor`) stay available
  through `config.tools`; `team_merge_apply` / `team_merge_undo` are app-only
  and nonce-fenced, so they remain panel-driven on purpose.

### Documentation

- Both READMEs, both changelogs and `THIRD_PARTY_NOTICES.md` move to 0.20.0,
  with refreshed artifact sizes.

## 0.19.5 — 2026-12-14

Bundles upstream `cli-team-console` **0.19.5**. Targets DeepSeek Harness
**0.3.0-rc.1**.

### Changed

- **Tracks upstream 0.19.5.** The vendored MCP server, console UI, skill bundle
  and icons were rebuilt from upstream 0.19.5. The server now ships as an
  esbuild splitting bundle: `lib/server.mjs` plus its hashed `chunk-*.js`,
  `wsl-*.js` and `features-*.js` siblings. Only `src/ui/bridge.ts` is still
  substituted.
- **Bridges `resources/read` and advertises `roots`.** Upstream 0.19+ reads
  custom avatars through MCP `resources/read` and asks the client for workspace
  roots. The plugin's MCP client now handles both; the HTTP panel bridge
  forwards `resources/read` so the Chat tab's custom avatars load.
- **DSH 0.3.0-rc.1.** `engines.dsh` moves from `^0.2.3-alpha.4` to
  `^0.3.0-rc.1`. Named webServer routes now default to authenticated
  admission, so both panel routes declare `auth: 'anonymous'` again; the
  custom `x-cli-team-console` header remains the CSRF fence.

### Added

- Model-facing tools follow upstream and stay opt-in through `config.tools`.
  The default set is unchanged at the eleven dispatch tools. App-only tools
  (`team_task_retry`, `team_task_takeover`, `team_wsl_discover`, avatars,
  install/update) remain unbridged.

### Documentation

- Refreshed the requirement line, tarball filename and artifact sizes in both
  READMEs.

## 0.15.0 — 2026-12-08

Bundles upstream `cli-team-console` **0.15.0**.

### Added

- **Chat tab.** The console gains a second way to use a CLI: talk to one
  directly instead of dispatching a task. It runs through the same task manager
  and adapters as dispatch, keeps one ACP session hot across turns while its
  baseline is unchanged, and applies per-turn overrides without swapping a model
  behind your back. A `generation` counter drops late events from cancelled or
  timed-out turns so they cannot leak into the next one.
- **Multi-source skills, opt-in.** The Chat tab can gather skills from the
  bundle, trusted directories, the host agent and the target CLI's global
  directory. Every source starts unchecked. Global reads are confined to
  `<skills-root>/<single-subdir>/SKILL.md`, rejecting symlink escapes and
  sibling config or credential files.
- **Read-only MCP discovery.** Host MCP servers are listed in the Chat tab from
  a whitelisted set of config files, with user names stripped and query strings
  and passwords redacted. Nothing is executed.

### Changed

- **Tracks upstream 0.15.0.** The vendored MCP server, console UI, skill bundle
  and icons were rebuilt from upstream 0.15.0 and remain byte-identical copies
  (only `src/ui/bridge.ts` is substituted).
- **The bridged set is unchanged at eleven tools.** Upstream's two new tools
  (`team_chat_resources`, `team_chat_close`) are app-only — the Chat tab drives
  them — so the whitelist needed no edit this time. Upstream's bridge contract
  also did not change, so the DSH bridge again needed no edit.
- **Artifacts grew again.** `lib/server.mjs` 300 → 319 KiB, `dist/app.js`
  266 → 290 KiB, `dist/app.css` 98 → 102 KiB, as upstream added the Chat tab,
  ACP session reuse and MCP discovery.

### Documentation

- Documented the Chat tab, multi-source skills and read-only MCP discovery in
  both READMEs, including what the redaction covers.
- Refreshed the artifact size quoted in the known-limitations section.

## 0.14.0 — 2026-12-07

Bundles upstream `cli-team-console` **0.14.0**.

### Changed

- **Tracks upstream 0.14.0.** The vendored MCP server, console UI, skill bundle
  and icons were rebuilt from upstream 0.14.0 and remain byte-identical copies
  (only `src/ui/bridge.ts` is substituted).
- **`team_host_review_approval` joins the bridged set; `team_approve` leaves
  it.** Upstream split approvals into two halves: an app-only decision replay
  (`team_approve`, `team_approve_batch`) that is pinned to `actor: "user"`, and
  a model-facing first pass (`team_host_review_approval`) that is fenced by the
  server. Bridging the app-only half would have let the model approve its own
  requests as the user, defeating the fence upstream added in this release, so
  it is no longer in the default whitelist. The count stays at eleven.
- **Artifacts grew.** `lib/server.mjs` went from 263 KiB to 300 KiB and
  `dist/app.js` from 251 KiB to 266 KiB, while `dist/app.css` dropped from
  105 KiB to 98 KiB, as upstream added the approval control plane, capability
  matrix and same-CLI concurrency support.
- **Concurrent hosts are read-only, not contended.** Upstream added a single
  writer lock, so a second live process on the same data directory now degrades
  to read-only instead of fighting over the task store. The README's limitation
  entry says so.

### Documentation

- Documented the approval boundary in both READMEs: what the agent may clear
  (low-risk, in-workspace), what it may only refuse or escalate (high-risk and
  out-of-workspace), and that the server refuses a host `allow` on the latter.
- Refreshed the artifact sizes quoted in the known-limitations section.

## 0.13.0 — 2026-12-07

Bundles upstream `cli-team-console` **0.13.0**.

### Changed

- **Tracks upstream 0.13.0.** The vendored MCP server, console UI, skill bundle
  and icons were rebuilt from upstream 0.13.0 and remain byte-identical copies
  (only `src/ui/bridge.ts` is substituted).
- **Bridged tool set follows upstream.** `team_provider_probe` and
  `team_provider_check_updates` join the eleven model-facing tools.
- **Smaller artifacts.** Removing the visual meeting module upstream cut
  `dist/app.js` to 251 KiB, `dist/app.css` to 105 KiB and `lib/server.mjs` to
  263 KiB.
- **Missing tools no longer break activation.** A tool the running server does
  not offer is skipped with a warning instead of failing the plugin.

### Removed

- **Meeting tools.** Upstream removed the visual meeting module, so
  `team_meeting_list` and `team_meeting_detail` are gone. Their entries were
  dropped from the bridged whitelist; any local `meetings/` directory is left
  untouched but is no longer read.

### Documentation

- Added a Chinese README (`README.zh.md`) beside the English one.
- Removed meeting wording from both locale files and from the README.
- Fixed a duplicated Requirements section and a stale tarball filename in the
  README.

## 0.12.1 — 2026-12-07

Bundles upstream `cli-team-console` **0.12.1**.

### Added

- **Default-deny repository.** Only files a released bundle needs are tracked;
  personal notes, secrets, tests and decision records stay out of git.
- **Licence detection.** `LICENSE` holds the verbatim GNU GPL v3 text so tooling
  reports `GPL-3.0` instead of `NOASSERTION`.
- **Chinese README** and a release tag.

### Changed

- **Licence corrected to GPL-3.0-only.** Earlier builds shipped under MIT while
  bundling GPL-3.0-only upstream code. The package now carries one licence
  across the whole work.
- **Version decoupled from upstream.** `dist/build.json` records the vendored
  server version and this package's version separately, so a plugin fix no
  longer waits on an upstream release.
- **Build timestamp only moves when artifacts change**, so `npm pack` no longer
  dirties the repository.

### Fixed

- **Model discovery on the tool path.** A CLI that is not installed was reported
  as "no models found in known config or cache" on the tool surface while the
  panel already said "CLI is not installed". Both surfaces now agree.

## 0.12.0 — 2026-12-06

First DeepSeek Harness release. Bundles upstream `cli-team-console` **0.12.1**.

### Added

- Four panel entry points: left sidebar launcher, right sidebar card, Session
  View tab, and a Plugins page tab.
- Eleven model-facing tools bridged over a same-origin HTTP bridge.
- Isolated data directory under `$DSH_HOME/cli-team-console`.
