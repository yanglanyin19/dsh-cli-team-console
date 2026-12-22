# dsh-cli-team-console

English | [中文](README.zh.md)

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that turns the local coding CLIs already installed on your machine into a team you can address from one panel.

The main agent keeps the conversation. The plugin starts, supervises, and summarises external CLI sessions — Claude Code, Codex, CodeBuddy, QwenCode, Doubao CLI, Kimi Code, Step Code, OpenCode, Antigravity, and Qoder CLI — each in its own run.

## What it gives you

- **Three ways in**, all showing the same console:
  - **Left sidebar** — a panel launcher beside Plugins and the plugin market; selecting it opens the console as a main panel.
  - **Right sidebar** — a card on the right sidebar's start page; picking it opens the console beside the conversation.
  - **Plugins page** — a `CLI 团队控制台` tab where the bundle is discovered.
- **Eleven model-facing tools** so the agent can dispatch and supervise work without you copying output between windows — plus a host-side first pass over approval requests that keeps the final say with you.
- **Isolated data directory**, so this install never fights another host over the same task store.

## Requirements

- **DeepSeek Harness 0.3.0-rc.1 or newer.** This build targets that release's Client slot contract (`plugins.tab`) and webServer admission (named routes default to authenticated; the panel routes declare `anonymous`).
- Node.js >= 22 on the machine that runs the Harness.
- At least one supported coding CLI installed locally (Claude Code, Codex, CodeBuddy, QwenCode, Doubao CLI, Kimi Code, Step Code, OpenCode, Antigravity, or Qoder CLI).

## Install

### From a registry

```sh
dsh plugin --profile <your-profile> add dsh-cli-team-console
```

### From a tarball

```sh
npm pack
dsh plugin --profile <your-profile> add ./dsh-cli-team-console-0.24.0.tgz
```

### From a local directory

```sh
dsh plugin --profile <your-profile> add <absolute-path-to-this-package>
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
| `dataDir` | `$DSH_HOME/cli-team-console` | Config, tasks and worktrees. Keep it separate from another host's directory. |
| `toolCallTimeoutMs` | `120000` | Per-call timeout for one MCP tool. |
| `startupTimeoutMs` | `60000` | Budget for the MCP handshake and first tool discovery. |
| `tools` | the core dispatch set | Which MCP tools to bridge onto the model's tool list. |

## Tools exposed to the model

`team_snapshot`, `team_task_detail`, `team_delegate`, `team_wait`, `team_send`, `team_cancel`, `team_host_review_approval`, `team_provider_models`, `team_skill_catalog`, `team_provider_probe`, `team_provider_check_updates`.

The full catalog stays reachable from the panel. Bridging every tool would put a large schema prefix on every request for operations the panel already covers, so the default is the dispatch workflow an agent actually drives; extend it with the `tools` key when you need more.

Upstream 0.23 marks `team_provider_check_updates` deprecated in favour of `team_provider_probe(checkUpdate: true)`. Both stay bridged: the panel already uses `team_provider_probe`, and the old name remains available for compatibility.

`team_approve` and `team_approve_batch` are **not** bridged by default, and that is deliberate. Upstream marks both as app-only and pins `actor: "user"` on them, because they replay a decision the user already made in the console. Bridging either would hand the model the user's authority and let it clear its own approval queue — the exact escalation upstream's high-risk fence exists to prevent. `team_host_review_approval` is the model's side of that fence: it may allow low-risk in-workspace work and deny anything, but the server refuses a host `allow` on a high-risk request and forces it to you.

A tool the running MCP server does not offer is skipped with a warning rather than failing activation, so a tool removed upstream never breaks the panel.

## Approvals

A CLI that asks for permission parks the task in `waiting_approval`. You decide in the panel; the agent decides nothing on your behalf unless you let it.

The agent can pre-review a request with `team_host_review_approval`, which classifies it first and records an audit entry at `<dataDir>/audit/approvals.jsonl` before anything is written back to the CLI:

| Risk | Agent may | Outcome |
|---|---|---|
| Low — in-workspace reads, builds, tests, edits | allow, deny, or escalate | Cleared or refused directly |
| High — outside the workspace, `git push`, history rewrite, `rm -rf`, global installs, credentials | deny or escalate **only** | An `allow` is refused by the server and logged as blocked |

A request with no recognisable command, or one arriving over the stdin channel with nothing to inspect, is classified high-risk by default. When several requests queue up, the panel shows them as a stack and `team_approve_batch` clears the batch in one step — after checking the batch digest it displays, so a stale confirmation cannot approve a request you never saw.

## Skills

The bundle ships the `cli-team` skill under `skills/`, which the MCP server reads from its own package root. It teaches the agent the dispatch workflow: snapshot first, split work into independently verifiable tasks, prefer isolated Git worktrees for write tasks, never read credentials, and never approve a high-risk request on the user's behalf — escalate it instead.

The console's own **Chat** tab can also pull skills from several sources at once — the ones bundled here, your trusted directories, the host agent's skills, and the target CLI's global skills. Every source starts **unchecked**, so nothing is injected into a chat turn unless you tick it. Reading a global directory is restricted to `<skills-root>/<single-subdir>/SKILL.md`; symlink escapes and sibling config or credential files are rejected.

## Chat tab

Besides dispatching tasks, the panel has a **Chat** tab that talks to one CLI directly, through the same task manager and adapters as dispatch — not a second code path. It keeps one ACP session hot between turns and reuses the process while its baseline (`cwd`, profile, mode, model, reasoning effort, skills, extra directories) is unchanged; changing any of those tears the process down and rebuilds it. A per-turn override of model, reasoning effort, context window, skills or mode applies to that turn only, and an unknown model is refused rather than silently swapped. Changing `cwd` starts a new session and offers to carry the summary over.

Each turn carries a `generation` number, so a late `session/update` or permission request from a cancelled or timed-out turn is dropped instead of leaking into the next one. `team_chat_close` (or idle timeout, or server shutdown) reclaims the process.

The Chat tab also lists MCP servers found in the host's own configuration, read-only. Only a whitelisted set of config files is read; paths are printed with the user name stripped and any query string or password replaced by `<REDACTED>`. Nothing is executed or written.

## Security boundaries

- The plugin **never** reads or prints API keys, OAuth tokens, or login caches.
- It **never** approves a high-risk CLI permission prompt itself. Low-risk in-workspace requests may be cleared by the agent on your behalf; anything outside that boundary is refused by the server even if the agent tries, and reaches you instead.
- Every approval decision is written to an audit log before it is sent to the CLI. If that write fails, the decision is not delivered.
- The MCP server list in the Chat tab is **read-only and redacted**: only whitelisted config files are read, user names are stripped from paths, and query strings and passwords become `<REDACTED>`. Nothing from those files is executed.
- It does **not** commit, push, merge, or delete worktrees automatically.
- Write tasks default to an isolated Git worktree; non-Git directories run serially.
- The panel and its JSON bridge are served on the Harness's own origin. The bridge refuses requests without its `x-cli-team-console` header, so a cross-site form post cannot reach a tool.

## Develop

This package vendors a build of the upstream `cli-team-console` MCP server (including its esbuild splitting chunks) and compiles its UI against a DSH-specific host bridge.

```sh
npm install
npm run build     # reads ../dist/server.mjs and ../src/ui, writes lib/ and dist/
npm run verify    # manifest, exports, locales, icon and artifact checks
```

`scripts/build.mjs` is the only place where upstream sources are read. The build aliases the upstream `src/ui/bridge.js` to `src/client/bridge.ts`, which speaks the plugin's own HTTP bridge instead of the MCP Apps `postMessage` protocol that DSH does not host. Upstream sources are never modified.

### How much of upstream this package changes

Upstream is adopted **as-is**, with exactly one module substituted, and only because DSH cannot host what upstream expects:

| Input | Treatment |
|---|---|
| `dist/server.mjs` (MCP server) | Copied byte-for-byte to `lib/server.mjs`, with its hashed splitting chunks copied beside it |
| `skills/**` | Copied unchanged |
| `assets/icons/**` | Copied unchanged |
| `src/ui/**` | Compiled unchanged, **except** `src/ui/bridge.ts` |
| `src/ui/bridge.ts` | Replaced by `src/client/bridge.ts` at build time — upstream speaks MCP Apps `postMessage`; DSH has no such host, so this package talks to its own same-origin HTTP bridge instead |

Everything else in the console — task flow canvas, session panes, settings — is upstream code reaching the host through that one swapped module.

### Versioning

This package's release number follows the upstream `cli-team-console` release it bundles: 0.24.0 carries upstream 0.24.0. A plugin-side fix that needs no upstream change ships on its own patch number instead, so it never waits for an upstream release.

`dist/build.json` keeps the two lines apart: `version` is the vendored server's version, which the MCP server reports to the host; `pluginVersion` is the release of this package that produced the artifacts. `npm run verify` fails if `pluginVersion` drifts from `package.json`, so a version bump must be rebuilt before it can be published.

## Known limitations

- **The panel is a framed document, not a React re-implementation.** The console is ~374 KiB of purpose-built DOM and SVG canvas code; the panel embeds the shipped document and reports its connection state around it. It therefore does not inherit DSH theme tokens inside the frame. The document follows the system light/dark preference and its own appearance settings.
- **Tool schemas are forwarded, not translated.** Keys outside the tool registry's supported JSON Schema subset are dropped before registration, so a tool whose input schema relies on an unsupported keyword may present a narrower form than the MCP server declares.
- **One writable server process per data directory.** The plugin spawns the MCP server itself. A second live process pointed at the same `dataDir` detects the first through `writer.lock.json` and drops to read-only rather than contending for the task store, so it will refuse to dispatch but still shows the shared state.
- **Model discovery reports what exists on this machine.** Each provider's model list comes from that CLI's own config files and, where supported, a live `--list-models` command. A CLI that is not installed has no models to read; the plugin labels that case explicitly (`notInstalled: true` plus a "CLI is not installed" detail) instead of the upstream "no models found in known config or cache", which read like a broken discovery. Install and sign in to the CLI to make its models appear.

## Licence

**GNU General Public License v3.0 only** (`GPL-3.0-only`). See [LICENSE](LICENSE).

This package redistributes the `cli-team-console` project, which is GPL-3.0-only: `lib/server.mjs` is a verbatim copy of its built MCP server and `dist/app.*` is its console UI compiled against this package's DSH bridge. Those files are therefore GPL-3.0-only too, and this package's own code is released under the same terms to keep one licence across the whole work.

Consequences worth knowing before you install it:

- Running it for any purpose is permitted, including in a company.
- **Distributing** it, or a modified version of it, obliges you to pass on the same freedoms and to make the corresponding source available under GPL-3.0. Embedding it in a closed-source product is not permitted.
- It links to DeepSeek Harness, which is MIT-licensed. MIT is compatible with GPL-3.0, so the combination is distributable, but the combined work is governed by GPL-3.0.

Corresponding source: [cli-team-console](https://github.com/yanglanyin19/cli-team-console). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the full component breakdown and the upstream version the shipped artifacts were built from.
