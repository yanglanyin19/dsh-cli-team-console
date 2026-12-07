# Changelog

English | [中文](CHANGELOG.zh.md)

All notable changes to this package are recorded here. This package versions
independently of the upstream `cli-team-console` project; the upstream version
each release bundles is listed alongside it.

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
