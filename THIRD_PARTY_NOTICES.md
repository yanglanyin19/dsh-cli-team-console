# Third-party notices

## Licence of this package

`dsh-cli-team-console` is licensed **GPL-3.0-only**. See [LICENSE](LICENSE).

Copyright (C) 2026 yanglanyin19.

`LICENSE` holds the verbatim GNU GPL v3 text, unmodified, so licence-detection
tooling recognises it; the copyright line lives here and in the manifest's
`author` field instead of being prepended to the licence text.

Two shipped artifacts contain code from the upstream **cli-team-console**
project, which is also GPL-3.0-only, so the whole package carries one licence:

| File | Origin | Licence |
|---|---|---|
| `lib/server.mjs` and every `lib/*.js` splitting chunk (`chunk-*`, `core-*`, `models-*`, `task-*`, `adapters-*`, …) | Verbatim copy of the upstream project's built MCP server (esbuild splitting chunks included) | GPL-3.0-only |
| `dist/app.js`, `dist/app.css`, `dist/app.html` | The upstream console UI, compiled against this package's DSH bridge | GPL-3.0-only |
| `skills/cli-team/**` | Task skill bundles loaded by that server | GPL-3.0-only |
| `dist/assets/icons/**` | Original SVG artwork authored for the upstream project | GPL-3.0-only |

Upstream copyright: **Copyright (C) 2026 yanglanyin19**.

`scripts/build.mjs` reads the upstream sources to produce those artifacts and
never modifies them. It aliases the upstream `src/ui/bridge.js` to this
package's `src/client/bridge.ts`, which speaks the plugin's HTTP bridge instead
of the MCP Apps `postMessage` protocol DeepSeek Harness does not host.

## Corresponding source

GPL-3.0 requires that whoever receives these binaries can obtain the source they
were built from.

- Repository: <https://github.com/yanglanyin19/cli-team-console> (public)
- Version of the bundled code: **cli-team-console 0.22.1**. The manifest at
  <https://github.com/yanglanyin19/cli-team-console/blob/main/package.json>
  declares `"version": "0.22.1"` and `"license": "GPL-3.0-only"`.
- This package versions independently of the upstream project, so the two
  numbers can differ. `dist/build.json` records both: `version` is the vendored
  server's version (the server reports it to the host) and `pluginVersion` is
  the release of this package that produced the artifacts.

If you redistribute this package, keep that pointer accurate and reachable.
Republishing the compiled files without offering the corresponding source is a
licence violation — and if the upstream repository ever stops being public, the
upstream `src/` tree must be added to this package instead.

## DeepSeek Harness itself

DeepSeek Harness is licensed **MIT** (Copyright (c) 2026 DeepSeek). This package
ships none of it.

The Host half (`lib/host.js`) depends only on Node.js built-ins. The Client half
declares Harness package names in `dsh.client.inject`; the running installation
supplies those shared instances at runtime. MIT is compatible with GPL-3.0, so
the combination may be distributed — but the combined work is governed by
GPL-3.0, and this package's own terms are GPL-3.0 to match.

## Vendor CLIs

Claude Code, Codex CLI, CodeBuddy Code, QwenCode, 豆包 CLI, Kimi Code, Step
Code, OpenCode, Google Antigravity CLI, and Qoder CLI are external programs.
This package does not bundle, redistribute, authenticate, or modify them. It
invokes whichever of them already exist on the machine, and only when a task is
dispatched. Names and install commands identify the respective tools; all
trademarks belong to their owners.

## Build-only dependencies

| Package | Licence | Scope |
|---|---|---|
| `esbuild` | MIT | `devDependency`; compiles the UI at build time, not shipped |
