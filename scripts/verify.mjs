/**
 * Pre-publish checks for the DSH bundle.
 *
 * Verifies the things that fail silently in a live profile: a manifest export
 * pointing at a missing file, a `files` entry the packer would drop, a client
 * bundle the module loader cannot register, a malformed locale document, and
 * an icon outside the accepted limits.
 */

import { readFile, stat } from "node:fs/promises"
import { existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const failures = []
const notes = []

/**
 * @param {boolean} condition
 * @param {string} message
 */
function check(condition, message) {
  if (!condition) failures.push(message)
}

/** Expand the small glob subset the manifest uses (`*` in one segment). */
async function expand(pattern) {
  if (!pattern.includes("*")) return existsSync(path.join(packageDir, pattern)) ? [pattern] : []
  const directory = path.join(packageDir, path.dirname(pattern))
  if (!existsSync(directory)) return []
  const { readdir } = await import("node:fs/promises")
  const entries = await readdir(directory, { withFileTypes: true })
  const star = path.basename(pattern).indexOf("*")
  const prefix = star >= 0 ? path.basename(pattern).slice(0, star) : ""
  const suffix = star >= 0 ? path.basename(pattern).slice(star + 1) : path.basename(pattern)
  return entries
    .filter(entry => entry.isFile() && (star < 0 ? entry.name === path.basename(pattern) : entry.name.startsWith(prefix) && entry.name.endsWith(suffix)))
    .map(entry => path.join(path.dirname(pattern), entry.name))
}

const manifest = JSON.parse(await readFile(path.join(packageDir, "package.json"), "utf8"))

// ── manifest shape ──────────────────────────────────────────────────────────
check(typeof manifest.name === "string" && manifest.name.length > 0, "package.json: name is required")
check(manifest.private !== true, "package.json: private must be false to publish")
check(typeof manifest.version === "string" && /^\d+\.\d+\.\d+/.test(manifest.version), "package.json: version must be semver")
check(typeof manifest.license === "string" && manifest.license.length > 0, "package.json: license is required")
check(manifest.dsh?.bundle?.patch === "./cordis.patch.yml", "package.json: dsh.bundle.patch must point at cordis.patch.yml")
check(manifest.dsh?.client?.platform === "web", "package.json: dsh.client.platform must be web")
check(Array.isArray(manifest.dsh?.client?.inject), "package.json: dsh.client.inject must be an array")

// `engines.dsh` alone decides whether installation and activation accept this
// bundle. A missing range falls back to matching every `@deepseek-ai/dsh*`
// peer dependency, which this package does not declare, so the range is
// mandatory here rather than merely recommended.
const dshRange = manifest.engines?.dsh
check(typeof dshRange === "string" && dshRange.trim().length > 0, "package.json: engines.dsh is required")
if (typeof dshRange === "string") {
  check(!dshRange.startsWith("workspace:"), "package.json: engines.dsh must not be a workspace: range")
  // A prerelease lower bound keeps the running 0.3.0-rc.x releases inside the
  // range; `^0.3.0` alone would reject them.
  check(/^\^?\d+\.\d+\.\d+-/.test(dshRange), `package.json: engines.dsh "${dshRange}" should name a prerelease lower bound, e.g. ^0.3.0-rc.1`)
}
check(typeof manifest.engines?.node === "string", "package.json: engines.node is required")
check(typeof manifest.repository?.url === "string", "package.json: repository.url is required for npm metadata")
check(Array.isArray(manifest.dsh?.client?.inject) && manifest.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-sidebar-right"),
  "package.json: dsh.client.inject must name @deepseek-ai/dsh-client-ui-sidebar-right")

// ── licence ─────────────────────────────────────────────────────────────────
// The shipped server and UI come from a GPL-3.0-only upstream project, so the
// package must not claim anything else; a permissive declaration here would
// misrepresent the bundled code to every consumer.
check(manifest.license === "GPL-3.0-only", `package.json: license must be GPL-3.0-only (found ${manifest.license})`)
const licensePath = path.join(packageDir, "LICENSE")
if (!existsSync(licensePath)) {
  failures.push("LICENSE is missing")
} else {
  const licence = await readFile(licensePath, "utf8")
  check(licence.includes("GNU GENERAL PUBLIC LICENSE"), "LICENSE: must be the GNU General Public License")
  check(licence.includes("Version 3"), "LICENSE: must be version 3")
  check(licence.includes("END OF TERMS AND CONDITIONS"), "LICENSE: GPL text is truncated")
  check(!/\bMIT License\b/.test(licence), "LICENSE: still contains MIT wording")
  // The file must be the verbatim licence: a prepended copyright header makes
  // licence-detection tooling report NOASSERTION instead of GPL-3.0. The
  // copyright lives in package.json `author` and THIRD_PARTY_NOTICES.md.
  check(/^\s+GNU GENERAL PUBLIC LICENSE\r?\n/.test(licence),
    "LICENSE: must start with the GPL title, not a prepended copyright header")
}
const noticesPath = path.join(packageDir, "THIRD_PARTY_NOTICES.md")
check(existsSync(noticesPath), "THIRD_PARTY_NOTICES.md is missing")
if (existsSync(noticesPath)) {
  const notices = await readFile(noticesPath, "utf8")
  check(notices.includes("GPL-3.0-only"), "THIRD_PARTY_NOTICES.md: must state the GPL-3.0-only licence")
  check(notices.includes("Corresponding source"), "THIRD_PARTY_NOTICES.md: must name the corresponding source")
  check(!/licensed under the MIT Licence, Copyright \(c\) 2026 cli-team-console contributors/.test(notices),
    "THIRD_PARTY_NOTICES.md: still describes the upstream code as MIT")
}

// ── exports resolve to real files ───────────────────────────────────────────
for (const [key, target] of Object.entries(manifest.exports ?? {})) {
  if (key.includes("*")) continue
  const relative = typeof target === "string" ? target : target?.default
  if (!relative) { failures.push(`exports["${key}"]: no default target`); continue }
  check(existsSync(path.join(packageDir, relative)), `exports["${key}"] -> ${relative} does not exist`)
}

// ── every packed path exists ────────────────────────────────────────────────
for (const pattern of manifest.files ?? []) {
  const matches = await expand(pattern)
  if (matches.length === 0) failures.push(`files entry "${pattern}" matches nothing`)
}

// ── the packed set covers everything the vendored server loads ──────────────
// A link: install never filters by `files`, so a missing entry here breaks only
// the published tarball: `lib/server.mjs` or one of its splitting chunks would
// be left out and the installed plugin would fail to start.
const packed = new Set()
for (const pattern of manifest.files ?? []) {
  for (const match of await expand(pattern)) packed.add(match.replace(/\\/g, "/"))
}
check(packed.has("lib/server.mjs"), 'files must cover "lib/server.mjs"')
if (existsSync(path.join(packageDir, "lib/server.mjs"))) {
  const serverSource = await readFile(path.join(packageDir, "lib/server.mjs"), "utf8")
  for (const match of serverSource.matchAll(/from\s*["']\.\/([^"']+)["']/g)) {
    const relative = `lib/${match[1]}`
    check(packed.has(relative), `files must cover ${relative} (imported by lib/server.mjs)`)
  }
}

// ── patch parses and names the package ──────────────────────────────────────
const patchPath = path.join(packageDir, "cordis.patch.yml")
if (!existsSync(patchPath)) {
  failures.push("cordis.patch.yml is missing")
} else {
  const patch = await readFile(patchPath, "utf8")
  check(patch.includes("insert:"), "cordis.patch.yml: expected an insert list")
  check(patch.includes(`'${manifest.name}'`), `cordis.patch.yml: does not insert '${manifest.name}'`)
}

// ── host half loads and exports apply ───────────────────────────────────────
try {
  const host = await import(pathToFileURL(path.join(packageDir, "lib/host.js")).href)
  check(typeof host.apply === "function", "lib/host.js: must export an apply function")
  check(typeof host.API_ROUTE === "string", "lib/host.js: must export API_ROUTE")
} catch (error) {
  failures.push(`lib/host.js failed to load: ${error instanceof Error ? error.message : String(error)}`)
}

// ── client half registers a loader factory ──────────────────────────────────
const clientSource = await readFile(path.join(packageDir, "lib/client.js"), "utf8").catch(() => "")
if (!clientSource) {
  failures.push("lib/client.js is missing")
} else {
  check(clientSource.includes("__ModuleLoader__.load"), "lib/client.js: must call window.__ModuleLoader__.load")
  check(clientSource.includes(`id: '${manifest.name}'`), `lib/client.js: factory id must equal '${manifest.name}'`)
}

// ── vendored server and UI artifacts ────────────────────────────────────────
for (const file of ["lib/host.js", "lib/client.js", "lib/server.mjs", "dist/app.html", "dist/app.js", "dist/app.css", "dist/build.json"]) {
  check(existsSync(path.join(packageDir, file)), `${file} is missing; run npm run build`)
}
// Upstream 0.19.0 splits the server; every relative sibling it imports must ship.
if (existsSync(path.join(packageDir, "lib/server.mjs"))) {
  const { readFile: readServer } = await import("node:fs/promises")
  const source = await readServer(path.join(packageDir, "lib/server.mjs"), "utf8")
  for (const match of source.matchAll(/from\s*["']\.\/([^"']+)["']/g)) {
    check(existsSync(path.join(packageDir, "lib", match[1])),
      `lib/${match[1]} is missing: the vendored server imports it`)
  }
}

// `dist/build.json` carries two version lines: the vendored server's own
// version (the MCP server reports it to the host) and the plugin release that
// produced the artifacts. This package versions independently of upstream, so
// a mismatch between the file and package.json means someone bumped one and
// forgot to rebuild.
const buildManifestPath = path.join(packageDir, "dist/build.json")
if (existsSync(buildManifestPath)) {
  const build = JSON.parse(await readFile(buildManifestPath, "utf8"))
  check(typeof build.version === "string" && /^\d+\.\d+\.\d+/.test(build.version),
    "dist/build.json: version must be the vendored server's semver version")
  check(build.pluginVersion === manifest.version,
    `dist/build.json: pluginVersion ${build.pluginVersion} does not match package.json ${manifest.version}; run npm run build`)
  check(typeof build.builtAt === "string" && !Number.isNaN(Date.parse(build.builtAt)),
    "dist/build.json: builtAt must be an ISO timestamp")
  check(typeof build.fingerprint === "string" && build.fingerprint.length > 0,
    "dist/build.json: fingerprint is required so builtAt only moves when the artifacts change")
}

// ── locale documents ────────────────────────────────────────────────────────
for (const locale of ["en", "zh"]) {
  const file = path.join(packageDir, "locale", `${locale}.json`)
  if (!existsSync(file)) { failures.push(`locale/${locale}.json is missing`); continue }
  let parsed
  try {
    parsed = JSON.parse(await readFile(file, "utf8"))
  } catch (error) {
    failures.push(`locale/${locale}.json is not valid JSON`)
    continue
  }
  check(typeof parsed.meta?.title === "string" && parsed.meta.title.length > 0, `locale/${locale}.json: meta.title is required`)
  check(typeof parsed.meta?.description === "string" && parsed.meta.description.length > 0, `locale/${locale}.json: meta.description is required`)
  const detail = parsed.meta?.detail
  if (detail !== undefined) {
    check(typeof detail === "string" && detail.endsWith(".md"), `locale/${locale}.json: meta.detail must point at a .md file`)
    if (typeof detail === "string") {
      const detailPath = path.join(packageDir, detail)
      if (!existsSync(detailPath)) {
        failures.push(`locale/${locale}.json: meta.detail -> ${detail} does not exist`)
      } else {
        const detailSize = (await stat(detailPath)).size
        check(detailSize <= 1024 * 1024, `${detail} exceeds the 1 MiB detail limit (${detailSize} bytes)`)
        const body = await readFile(detailPath, "utf8")
        const lines = body.split("\n").filter(line => line.trim().length > 0)
        check(lines.length === 1 && /^!\[[^\]]+\]\([^)]+\)$/.test(lines[0].trim()), `${detail}: must contain exactly one image line`)
        const image = /^!\[[^\]]+\]\(([^)]+)\)$/.exec(lines[0]?.trim() ?? "")?.[1]
        if (image) {
          const imagePath = path.join(path.dirname(detailPath), image)
          check(existsSync(imagePath), `${detail}: image ${image} does not exist`)
          if (existsSync(imagePath)) {
            const imageSize = (await stat(imagePath)).size
            check(imageSize <= 5 * 1024 * 1024, `${detail}: image ${image} exceeds the 5 MiB limit (${imageSize} bytes)`)
            const markup = await readFile(imagePath, "utf8")
            check(!/<script|<foreignObject|<style/i.test(markup), `${detail}: image ${image} must not contain script, foreignObject, or style`)
            check(!/\son\w+=/i.test(markup), `${detail}: image ${image} must not contain event handler attributes`)
          }
        }
      }
    }
  }
}

// ── icon limits ─────────────────────────────────────────────────────────────
const iconPath = path.join(packageDir, "icon.svg")
if (!existsSync(iconPath)) {
  failures.push("icon.svg is missing")
} else {
  const info = await stat(iconPath)
  check(info.size <= 256 * 1024, `icon.svg exceeds 256 KiB (${info.size} bytes)`)
  const svg = await readFile(iconPath, "utf8")
  check(svg.trimStart().startsWith("<svg"), "icon.svg: does not start with <svg")
  check(!/<script|<foreignObject|<image|<style/i.test(svg), "icon.svg: must not contain script, foreignObject, image, or style")
  check(!/\son\w+=/i.test(svg), "icon.svg: must not contain event handler attributes")
}

// ── skills the server loads from <pluginRoot>/skills ────────────────────────
check(existsSync(path.join(packageDir, "skills", "cli-team", "SKILL.md")), "skills/cli-team/SKILL.md is missing")

// ── report ──────────────────────────────────────────────────────────────────
for (const note of notes) console.log(`note: ${note}`)
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed:`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}
console.log(`verify passed: ${manifest.name}@${manifest.version}`)
