# dsh-cli-team-console

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that turns the local coding CLIs already installed on your machine into a team you can address from one panel.

The main agent keeps the conversation. The plugin starts, supervises, and summarises external CLI sessions — Claude Code, Codex, CodeBuddy, QwenCode, Doubao CLI, Kimi Code, Step Code, OpenCode, Antigravity, and Qoder CLI — each in its own run.

## What it gives you

- **Three ways in**, all showing the same console:
  - **Left sidebar** — a panel launcher beside Plugins and the plugin market; selecting it opens the console as a main panel.
  - **Session header** — a `CLI 团队` button in the conversation's action row that opens the console in the right sidebar, beside the conversation.
  - **Plugins page** — a `CLI 团队控制台` tab where the bundle is discovered.
- **Eleven model-facing tools** so the agent can dispatch and supervise work without you copying output between windows.
- **Isolated data directory**, so this install never fights another host over the same task store or meeting lease.

## Requirements

- **DeepSeek Harness 0.2.3-alpha.4 or newer.** This build targets that release's Client slot contract: the panel registers into the Plugins page's `plugins.tab` list slot. DSH 0.2.2 and earlier used `settings.plugins.tab` instead, so this version will not appear on those releases.
- Node.js >= 22 on the machine that runs the Harness.
- At least one supported coding CLI installed locally (Claude Code, Codex, CodeBuddy, QwenCode, Doubao CLI, Kimi Code, Step Code, OpenCode, Antigravity, or Qoder CLI).

## Install

### From the local directory

```sh
dsh plugin --profile <your-profile> add <absolute-path-to-this-package>
```

### From a tarball

```sh
npm pack
dsh plugin --profile <your-profile> add ./dsh-cli-team-console-0.12.0.tgz
```

### From a registry

```sh
dsh plugin --profile <your-profile> add dsh-cli-team-console
```

The package declares `dsh.bundle.patch`, so `dsh plugin add` appends it to `dsh.profile.bundles` and the profile merges the patch at boot. No profile file edits are needed.

To install manually instead of through the CLI, add one row to the profile's own `cordis.patch.yml`:

```yaml
- insert:
    - id: cli-team-console
      name: 'dsh-cli-team-console'
```

Restart the Harness (or toggle the plugin off and on) after installing.

## Configuration

The row accepts these keys under `config` in `cordis.patch.yml`; every one is optional.

| Key | Default | Meaning |
|---|---|---|
| `serverPath` | `lib/server.mjs` in this package | Absolute path to the MCP server entry point. |
| `nodePath` | the Node running the Harness | Node (>= 22) used to spawn the server. Set it when the Harness runs on an older Node. |
| `dataDir` | `$DSH_HOME/cli-team-console` | Config, tasks, meetings and worktrees. Keep it separate from another host's directory. |
| `toolCallTimeoutMs` | `120000` | Per-call timeout for one MCP tool. |
| `startupTimeoutMs` | `60000` | Budget for the MCP handshake and first tool discovery. |
| `tools` | the core dispatch set | Which MCP tools to bridge onto the model's tool list. |

## Tools exposed to the model

`team_snapshot`, `team_task_detail`, `team_delegate`, `team_wait`, `team_send`, `team_cancel`, `team_approve`, `team_provider_models`, `team_skill_catalog`, `team_meeting_list`, `team_meeting_detail`.

The full catalog stays reachable from the panel. Bridging every tool would put a large schema prefix on every request for operations the panel already covers, so the default is the dispatch workflow an agent actually drives; extend it with the `tools` key when you need more.

## Skills

The bundle ships the `cli-team` skill under `skills/`, which the MCP server reads from its own package root. It teaches the agent the dispatch workflow: snapshot first, split work into independently verifiable tasks, prefer isolated Git worktrees for write tasks, never read credentials, never approve a CLI's permission request on the user's behalf.

## Security boundaries

- The plugin **never** reads or prints API keys, OAuth tokens, or login caches.
- It **never** approves a CLI permission prompt itself; approvals stay with you in the panel.
- It does **not** commit, push, merge, or delete worktrees automatically.
- Write tasks default to an isolated Git worktree; non-Git directories run serially.
- The panel and its JSON bridge are served on the Harness's own origin. The bridge refuses requests without its `x-cli-team-console` header, so a cross-site form post cannot reach a tool.

## Requirements

- DeepSeek Harness 0.2.3-alpha.4 or newer. This build targets that release's Client slot contract: the panel registers into the Plugins page's `plugins.tab` list slot. DSH 0.2.2 and earlier used `settings.plugins.tab` instead, so this version will not appear there.
- Node.js >= 22 on the machine that runs the Harness.

## Develop

This package vendors a build of the upstream `cli-team-console` MCP server and compiles its UI against a DSH-specific host bridge.

```sh
npm install
npm run build     # reads ../dist/server.mjs and ../src/ui, writes lib/ and dist/
npm run verify    # manifest, exports, locales, icon and artifact checks
```

`scripts/build.mjs` is the only place where upstream sources are read. The build aliases the upstream `src/ui/bridge.js` to `src/client/bridge.ts`, which speaks the plugin's own HTTP bridge instead of the MCP Apps `postMessage` protocol that DSH does not host. Upstream sources are never modified.

### How much of upstream this package changes

Upstream is adopted **as-is**, with exactly one module substituted, and only
because DSH cannot host what upstream expects:

| Input | Treatment |
|---|---|
| `dist/server.mjs` (MCP server) | Copied byte-for-byte to `lib/server.mjs` |
| `skills/**` | Copied unchanged |
| `assets/icons/**` | Copied unchanged |
| `src/ui/**` | Compiled unchanged, **except** `src/ui/bridge.ts` |
| `src/ui/bridge.ts` | Replaced by `src/client/bridge.ts` at build time — upstream speaks MCP Apps `postMessage`; DSH has no such host, so this package talks to its own same-origin HTTP bridge instead |

Everything else in the console (task flow canvas, session panes, meeting board,
settings) is upstream code reaching the host through that one swapped module.

### Versioning

This package versions **independently** of upstream `cli-team-console`. Upstream
changes rarely, so a plugin-side fix must not require an upstream release.

`dist/build.json` keeps the two lines apart: `version` is the vendored server's
version, which the MCP server reports to the host; `pluginVersion` is the release
of this package that produced the artifacts. `npm run verify` fails if
`pluginVersion` drifts from `package.json`, so a version bump must be rebuilt
before it can be published.

## Known limitations

- **The panel is a framed document, not a React re-implementation.** The console is ~300 KiB of purpose-built DOM and SVG canvas code; the panel embeds the shipped document and reports its connection state around it. It therefore does not inherit DSH theme tokens inside the frame. The document follows the system light/dark preference and its own appearance settings.
- **Tool schemas are forwarded, not translated.** Keys outside the tool registry's supported JSON Schema subset are dropped before registration, so a tool whose input schema relies on an unsupported keyword may present a narrower form than the MCP server declares.
- **One server process per Harness.** The plugin spawns the MCP server itself; adding a second entry that points at the same data directory will contend for the meeting lease file.
- **Model discovery reports what exists on this machine.** Each provider's model list comes from that CLI's own config files and, where supported, a live `--list-models` command. A CLI that is not installed has no models to read; the plugin labels that case explicitly (`notInstalled: true` plus a "CLI is not installed" detail) instead of the upstream "no models found in known config or cache", which read like a broken discovery. Install and sign in to the CLI to make its models appear.

## Licence

**GNU General Public License v3.0 only** (`GPL-3.0-only`). See [LICENSE](LICENSE).

This package redistributes the `cli-team-console` project, which is GPL-3.0-only:
`lib/server.mjs` is a verbatim copy of its built MCP server and `dist/app.*` is
its console UI compiled against this package's DSH bridge. Those files are
therefore GPL-3.0-only too, and this package's own code is released under the
same terms to keep one licence across the whole work.

Consequences worth knowing before you install it:

- Running it for any purpose is permitted, including in a company.
- **Distributing** it, or a modified version of it, obliges you to pass on the
  same freedoms and to make the corresponding source available under GPL-3.0.
  Embedding it in a closed-source product is not permitted.
- It links to DeepSeek Harness, which is MIT-licensed. MIT is compatible with
  GPL-3.0, so the combination is distributable, but the combined work is
  governed by GPL-3.0.

Corresponding source: [DeepSeekHarness CLI team console](https://github.com/yanglanyin19/cli-team-console).
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the full component
breakdown and the commit the shipped artifacts were built from.