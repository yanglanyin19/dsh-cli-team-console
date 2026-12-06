# Third-party notices

## Bundled upstream code

This package is a DeepSeek Harness distribution of the **cli-team-console**
project. Two shipped artifacts contain that upstream code:

| File | Origin | Licence |
|---|---|---|
| `lib/server.mjs` | The upstream MCP server, vendored verbatim | MIT |
| `dist/app.js`, `dist/app.css`, `dist/app.html` | The upstream console UI, compiled against this package's DSH bridge | MIT |

The upstream sources live in the parent `cli-team-console` repository and are
licensed under the MIT Licence, Copyright (c) 2026 cli-team-console
contributors. `scripts/build.mjs` reads those sources to produce the artifacts
above; it never modifies them. Bundling them here does not change their licence,
and this package's own MIT terms apply to the same code.

## Artwork

- Provider icons and task-board avatars under `dist/assets/icons/` are original
  SVG artwork authored for the upstream project and redistributed here under
  the MIT Licence.
- `icon.svg` and `docs/preview.svg` are original artwork for this package.
- No third-party character artwork, product logos, or screenshot pixels are
  embedded.

## Vendor CLIs

Claude Code, Codex CLI, CodeBuddy Code, QwenCode, 豆包 CLI, Kimi Code, Step
Code, OpenCode, Google Antigravity CLI, and Qoder CLI are external programs.
This package does not bundle, redistribute, authenticate, or modify them. It
invokes whichever of them already exist on the machine, and only when a task is
dispatched. Names and install commands identify the respective tools; all
trademarks belong to their owners.

## Build-only dependency

`esbuild` (MIT) is a `devDependency`. It compiles the UI at build time and is
not included in the published package.

## DeepSeek Harness

This package is a third-party plugin for DeepSeek Harness. It ships none of the
Harness itself. Its Host half depends only on Node.js built-ins; its Client half
declares Harness package names in `dsh.client.inject` so the running installation
supplies the shared instances at runtime.
