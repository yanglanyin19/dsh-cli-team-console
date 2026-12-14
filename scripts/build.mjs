/**
 * Build the DSH bundle.
 *
 * Two inputs come from the sibling `cli-team-console` checkout at build time
 * (this file is a development tool, never shipped as logic):
 *   - `../dist/server.mjs`  the MCP server, vendored verbatim to `lib/`
 *   - `../src/ui/**`        the console UI, compiled against the DSH bridge
 *
 * Everything else is produced or copied here, so the published package runs
 * from its own files with no reference back to the source checkout.
 *
 * This package also ships as a standalone repository. There the sibling
 * sources do not exist, so the committed `lib/` and `dist/` artifacts are the
 * input: the script verifies they are present and skips the rebuild. That keeps
 * `npm pack` and `npm publish` working from a plain clone without requiring the
 * upstream checkout, which `publish` guidance requires of a distributed bundle.
 */

import { cp, mkdir, readFile, rm, stat, writeFile, copyFile } from "node:fs/promises"
import { existsSync, readdirSync } from "node:fs"
import { createHash } from "node:crypto"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const packageDir = path.resolve(here, "..")
const upstream = path.resolve(packageDir, "..")
const dist = path.join(packageDir, "dist")
const lib = path.join(packageDir, "lib")
const bridgeShim = path.join(packageDir, "src", "client", "bridge.ts")
const upstreamUi = path.join(upstream, "src", "ui")

/**
 * Redirect every `bridge.js` import inside the upstream UI tree to the DSH
 * bridge. This is the only source-level divergence from upstream, and it lives
 * entirely here: `../src/ui/**` is never modified.
 *
 * The DSH bridge lives outside the UI tree, so its own relative imports
 * (`./dom.js`) are resolved back into the upstream UI sources instead of
 * requiring a second copy of those helpers.
 */
const aliasBridge = {
  name: "dsh-bridge-alias",
  setup(context) {
    context.onResolve({ filter: /(^|\/)bridge\.js$/ }, (args) => {
      const fromUi = args.importer && path.resolve(args.importer).startsWith(upstreamUi + path.sep)
      if (!fromUi) return undefined
      return { path: bridgeShim }
    })
    context.onResolve({ filter: /^\.\/[a-z-]+\.js$/ }, (args) => {
      if (path.resolve(args.importer) !== bridgeShim) return undefined
      const candidate = path.join(upstreamUi, args.path.replace(/\.js$/, ".ts"))
      return existsSync(candidate) ? { path: candidate } : undefined
    })
  },
}

const ownManifest = JSON.parse(await readFile(path.join(packageDir, "package.json"), "utf8"))
const upstreamManifestPath = path.join(upstream, "package.json")
const hasUpstreamManifest = existsSync(upstreamManifestPath)

/**
 * This package versions independently of the upstream `cli-team-console`
 * project. Upstream rarely changes, so tying the two numbers together would
 * force a pointless upstream release for every plugin fix.
 *
 * The one place upstream's version still matters is `dist/build.json`: the
 * vendored MCP server reads `version` from that file and reports it as its own
 * version, so it must stay the server's version, never this package's.
 */
const pluginVersion = ownManifest.version
const upstreamVersion = hasUpstreamManifest
  ? JSON.parse(await readFile(upstreamManifestPath, "utf8")).version
  : pluginVersion

const ARTIFACTS = [
  path.join(lib, "server.mjs"),
  path.join(dist, "app.js"),
  path.join(dist, "app.html"),
]

/** Copy every extra esbuild splitting chunk the vendored server imports. */
async function copyServerChunks() {
  const upstreamDist = path.join(upstream, "dist")
  let copied = 0
  for (const name of readdirSync(upstreamDist)) {
    if (name === "server.mjs" || name === "server.js" || name === "app.js") continue
    if (!name.endsWith(".js")) continue
    await copyFile(path.join(upstreamDist, name), path.join(lib, name))
    copied += 1
  }
  return copied
}

/**
 * Standalone checkout: the published files are committed, so there is nothing
 * to rebuild and no upstream sources to read. Verify the artifacts exist and
 * stop, so packing a clone never needs the parent repository.
 */
if (!existsSync(path.join(upstream, "dist", "server.mjs")) || !existsSync(upstreamUi)) {
  const missing = ARTIFACTS.filter((file) => !existsSync(file))
  if (missing.length > 0) {
    throw new Error(
      `Upstream sources are absent and the shipped artifacts are incomplete:\n  ${missing.map((file) => path.relative(packageDir, file)).join("\n  ")}\n` +
      `Either build the parent cli-team-console checkout first, or restore the committed lib/ and dist/ files.`,
    )
  }
  const sizes = await Promise.all(ARTIFACTS.map(async (file) => [`  ${path.relative(packageDir, file).replace(/\\/g, "/")}`, (await stat(file)).size]))
  console.log(`dsh-cli-team-console ${ownManifest.version} — standalone checkout, keeping committed artifacts`)
  for (const [label, bytes] of sizes) console.log(`${label.padEnd(20)} ${(bytes / 1024).toFixed(0)} KiB`)
  process.exit(0)
}

// The previous manifest is read before `dist/` is cleared, so a rebuild can
// keep its timestamp when the produced bytes are unchanged.
const buildManifestPath = path.join(dist, "build.json")
let previousBuild
if (existsSync(buildManifestPath)) {
  try {
    previousBuild = JSON.parse(await readFile(buildManifestPath, "utf8"))
  } catch { /* an unreadable manifest is simply rewritten */ }
}

await rm(dist, { recursive: true, force: true })
await mkdir(dist, { recursive: true })
await mkdir(lib, { recursive: true })
// Drop hashed splitting chunks from a previous upstream build so a stale
// `chunk-*.js` cannot linger after the hashes change.
for (const name of readdirSync(lib)) {
  if (name === "client.js" || name === "host.js") continue
  if (name.endsWith(".js")) await rm(path.join(lib, name), { force: true })
}

// 1. Vendor the MCP server. Upstream 0.19.0 enables esbuild `splitting`, so
// `server.mjs` imports hashed `chunk-*.js` siblings that must travel with it.
await copyFile(path.join(upstream, "dist", "server.mjs"), path.join(lib, "server.mjs"))
const chunkCount = await copyServerChunks()
const vendoredServer = await readFile(path.join(lib, "server.mjs"), "utf8")
for (const match of vendoredServer.matchAll(/from\s*["']\.\/([^"']+)["']/g)) {
  const relative = match[1]
  if (!existsSync(path.join(lib, relative))) {
    throw new Error(`Vendored server imports ./${relative}, which was not copied from upstream dist/`)
  }
}

// 2. Compile the console UI against the DSH bridge.
// `esbuild` is a devDependency, imported here rather than at the top of the
// file so the standalone path above can exit without it: a clone that only
// packs the committed artifacts has no `node_modules` installed.
const { build } = await import("esbuild")
await build({
  entryPoints: [path.join(upstreamUi, "main.ts")],
  outfile: path.join(dist, "app.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: ["chrome120"],
  minify: true,
  sourcemap: false,
  loader: { ".svg": "dataurl", ".png": "dataurl", ".webp": "dataurl" },
  plugins: [aliasBridge],
})

// 3. Copy the HTML shell; keep inlining placeholders intact.
await copyFile(path.join(upstreamUi, "app.html"), path.join(dist, "app.html"))

// 4. Bundle icon assets the UI may reference.
const iconSource = path.join(upstream, "assets", "icons")
if (existsSync(iconSource)) {
  await cp(iconSource, path.join(dist, "assets", "icons"), { recursive: true })
}

// 5. Skill bundle the MCP server loads from `<pluginRoot>/skills`.
const skillsSource = path.join(upstream, "skills")
if (existsSync(skillsSource)) {
  await rm(path.join(packageDir, "skills"), { recursive: true, force: true })
  await cp(skillsSource, path.join(packageDir, "skills"), { recursive: true })
}

// 6. Build manifest read by the MCP server for its reported version.
// `version` is the vendored server's own version, which the server reports to
// the host; `pluginVersion` records which release of this package produced the
// artifacts, so the two version lines stay traceable to each other.
//
// `builtAt` moves only when the shipped bytes change. `npm pack` runs this
// script through `prepack` on every publish, so an unconditional timestamp
// would dirty the repository each time without recording anything new;
// `fingerprint` is what makes that comparison possible.
const fingerprint = createHash("sha256")
const chunkNames = readdirSync(lib)
  .filter((name) => name.endsWith(".js") && name !== "client.js" && name !== "host.js")
  .sort()
  .map((name) => `lib/${name}`)
for (const file of ["lib/server.mjs", ...chunkNames, "dist/app.js", "dist/app.css", "dist/app.html"]) {
  fingerprint.update(await readFile(path.join(packageDir, file)))
}
const contentHash = fingerprint.digest("hex").slice(0, 16)
let builtAt = new Date().toISOString()
if (previousBuild?.fingerprint === contentHash && typeof previousBuild.builtAt === "string") {
  builtAt = previousBuild.builtAt
}
await writeFile(
  buildManifestPath,
  JSON.stringify({
    version: upstreamVersion,
    builtAt,
    pluginVersion,
    fingerprint: contentHash,
    upstream: { name: "cli-team-console", version: upstreamVersion },
  }, null, 2),
)

const appJs = await stat(path.join(dist, "app.js"))
const appCss = await stat(path.join(dist, "app.css")).catch(() => undefined)
const server = await stat(path.join(lib, "server.mjs"))
console.log(`dsh-cli-team-console ${pluginVersion} built (vendored cli-team-console ${upstreamVersion})`)
console.log(`  dist/app.js      ${(appJs.size / 1024).toFixed(0)} KiB`)
console.log(`  dist/app.css     ${appCss ? `${(appCss.size / 1024).toFixed(0)} KiB` : "missing"}`)
console.log(`  lib/server.mjs   ${(server.size / 1024).toFixed(0)} KiB`)
if (chunkCount > 0) console.log(`  lib/chunk-*.js   ${chunkCount} splitting chunk(s)`)
