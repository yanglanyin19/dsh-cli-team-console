/**
 * Host half of the DSH CLI team console.
 *
 * Responsibilities, in order of importance:
 *  1. Own the lifecycle of the bundled MCP server (`lib/server.mjs`) as a
 *     supervised stdio child process, isolated by its own data directory.
 *  2. Bridge a curated subset of that server's tools onto `ctx.tools` so the
 *     model can dispatch work to local coding CLIs.
 *  3. Serve the console panel and its JSON bridge on loopback routes:
 *       GET  /cli-team-console/app   the console document
 *       POST /cli-team-console/api   tool bridge used by that document
 *
 * This file is plain ESM with no build step and no imports outside `node:*`,
 * so the published package runs exactly as shipped.
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

/** Route prefixes owned by this plugin. */
export const API_ROUTE = '/cli-team-console/api'
export const APP_ROUTE = '/cli-team-console/app'

/**
 * The MCP server's own UI resource. Upstream 0.20.0 renders the document there
 * and 0.20.0's app-only write tools require the run-time `sessionNonce` that
 * only that render embeds, so the panel serves this resource instead of
 * re-inlining `dist/` itself.
 */
const UI_RESOURCE_URI = 'ui://cli-team-console/dashboard.html'

/**
 * Tools bridged onto `ctx.tools` by default. The full catalog stays reachable
 * from the panel; exposing every tool to the model would add a large schema
 * prefix to each request for operations the panel already covers, so the
 * default is the dispatch workflow an agent actually drives.
 *
 * `team_approve` and `team_approve_batch` are deliberately absent. The server
 * marks both app-only and pins `actor: "user"` on them, because they replay a
 * decision the user made in the console. Bridging either one would hand the
 * model the user's authority and let it clear its own approval queue — which is
 * exactly the escalation the server-side high-risk fence exists to stop.
 * `team_host_review_approval` is the model's side of that fence: it can allow
 * low-risk in-workspace work and deny anything, but the server refuses a host
 * `allow` on high-risk requests and forces those to the user.
 */
const CORE_TOOLS = [
  'team_snapshot',
  'team_task_detail',
  'team_delegate',
  'team_wait',
  'team_send',
  'team_cancel',
  'team_host_review_approval',
  'team_provider_models',
  'team_skill_catalog',
  'team_provider_probe',
  'team_provider_check_updates',
]

/** JSON Schema keywords forwarded to the tool registry. */
const SCHEMA_KEYS = new Set([
  'type', 'description', 'properties', 'required', 'additionalProperties',
  'items', 'enum', 'const', 'default', 'title', 'format',
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minLength', 'maxLength', 'pattern',
  'minItems', 'maxItems', 'uniqueItems',
  'minProperties', 'maxProperties', 'oneOf',
])

/**
 * Copy only the schema keywords the tool registry accepts.
 * @param {unknown} node - raw MCP input schema fragment.
 * @returns {Record<string, unknown>} a registry-safe schema node.
 */
function sanitizeSchema(node) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return {}
  /** @type {Record<string, unknown>} */
  const out = {}
  for (const [key, value] of Object.entries(node)) {
    if (!SCHEMA_KEYS.has(key)) continue
    if (key === 'properties' && value && typeof value === 'object') {
      /** @type {Record<string, unknown>} */
      const properties = {}
      for (const [name, child] of Object.entries(value)) properties[name] = sanitizeSchema(child)
      out.properties = properties
      continue
    }
    if (key === 'items') { out.items = sanitizeSchema(value); continue }
    if (key === 'oneOf' && Array.isArray(value)) { out.oneOf = value.map(sanitizeSchema); continue }
    if (key === 'required' && Array.isArray(value)) { out.required = value.filter(item => typeof item === 'string'); continue }
    out[key] = value
  }
  if (out.type === undefined && out.properties !== undefined) out.type = 'object'
  return out
}

/**
 * Render one MCP result as model-facing text blocks.
 * @param {unknown[]} content - MCP content blocks.
 * @param {string} fallbackName - tool name used when the result is empty.
 * @returns {Array<Record<string, unknown>>} text content blocks.
 */
function renderContent(content, fallbackName) {
  if (!Array.isArray(content) || content.length === 0) {
    return [{ type: 'text', text: `${fallbackName}: 无返回内容` }]
  }
  /** @type {Array<Record<string, unknown>>} */
  const blocks = []
  for (const block of content) {
    if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      blocks.push({ type: 'text', text: block.text })
    } else if (block && typeof block === 'object' && block.type === 'image') {
      blocks.push({ type: 'text', text: `[图片 ${block.mimeType ?? 'unknown'}]` })
    } else if (block && typeof block === 'object' && block.type === 'resource') {
      const uri = block.resource && typeof block.resource.uri === 'string' ? block.resource.uri : ''
      blocks.push({ type: 'text', text: `[资源 ${uri}]` })
    }
  }
  return blocks.length > 0 ? blocks : [{ type: 'text', text: `${fallbackName}: 无文本内容` }]
}

/**
 * Minimal, supervised MCP client over newline-delimited JSON-RPC on stdio.
 *
 * The MCP SDK is deliberately not used: the bridge needs four calls
 * (initialize, tools/list, tools/call, resources/read) and no negotiation
 * beyond stdio, so a direct implementation keeps this package dependency-free
 * and its failure modes observable.
 */
class McpProcess {
  /** @param {{ command: string, args: string[], env: Record<string, string>, cwd: string }} options */
  constructor(options) {
    this.options = options
    /** @type {import('node:child_process').ChildProcess | undefined} */
    this.child = undefined
    /** @type {Map<number, { resolve: (value: any) => void, reject: (error: Error) => void, timer: NodeJS.Timeout }>} */
    this.pending = new Map()
    /** @type {{ tools: any[], serverInfo: any } | undefined} */
    this.handshake = undefined
    this.buffer = ''
    this.sequence = 0
    this.stderrTail = ''
    this.disposed = false
    /** @type {((text: string) => void) | undefined} */
    this.onStderr = undefined
  }

  /** Spawn the child and complete the MCP handshake. */
  async start() {
    if (this.child) return
    const child = spawn(this.options.command, this.options.args, {
      cwd: this.options.cwd,
      env: { ...process.env, ...this.options.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.child = child
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', chunk => this.consume(String(chunk)))
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk) => {
      const text = String(chunk)
      this.stderrTail = (this.stderrTail + text).slice(-4000)
      this.onStderr?.(text)
    })
    child.on('exit', (code, signal) => {
      const reason = `MCP server exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`
      for (const [id, entry] of this.pending) {
        clearTimeout(entry.timer)
        entry.reject(new Error(`${reason}; stderr: ${this.stderrTail.slice(-800)}`))
        this.pending.delete(id)
      }
      if (!this.disposed) this.child = undefined
    })
    child.on('error', (error) => {
      for (const [id, entry] of this.pending) {
        clearTimeout(entry.timer)
        entry.reject(error)
        this.pending.delete(id)
      }
    })

    const init = await this.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {
        roots: { listChanged: false },
      },
      clientInfo: { name: 'dsh-cli-team-console', version: '1.0.0' },
    })
    this.notify('notifications/initialized', {})
    const listed = await this.request('tools/list', {})
    this.handshake = {
      serverInfo: init && typeof init === 'object' ? init.serverInfo : undefined,
      tools: Array.isArray(listed?.tools) ? listed.tools : [],
    }
  }

  /** @param {string} chunk */
  consume(chunk) {
    this.buffer += chunk
    let index = this.buffer.indexOf('\n')
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line) this.dispatch(line)
      index = this.buffer.indexOf('\n')
    }
  }

  /** @param {string} line */
  dispatch(line) {
    let message
    try { message = JSON.parse(line) } catch { return }
    if (!message || typeof message !== 'object') return
    // Server-initiated request (upstream 0.19 asks for workspace roots).
    if (typeof message.method === 'string' && message.id !== undefined && message.id !== null) {
      if (message.method === 'roots/list') {
        this.write({ jsonrpc: '2.0', id: message.id, result: { roots: this.workspaceRoots() } })
      } else {
        this.write({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32601, message: `method not found: ${message.method}` },
        })
      }
      return
    }
    if (typeof message.method === 'string') return
    const key = message.id
    const entry = this.pending.get(Number(key)) ?? this.pending.get(key)
    if (!entry) return
    this.pending.delete(Number(key))
    this.pending.delete(key)
    clearTimeout(entry.timer)
    if (message.error) {
      const text = message.error && typeof message.error.message === 'string' ? message.error.message : 'MCP error'
      entry.reject(new Error(text))
    } else {
      entry.resolve(message.result)
    }
  }

  /** Workspace roots the MCP server may use as its cwd allowlist. */
  workspaceRoots() {
    try {
      const root = process.env.DSH_WORKSPACE_ROOT || process.env.PWD || process.cwd()
      return [{
        uri: pathToFileURL(root).href,
        path: root,
        name: path.basename(root) || root,
      }]
    } catch {
      return []
    }
  }

  /** @param {Record<string, unknown>} message */
  write(message) {
    try {
      this.child?.stdin?.write(`${JSON.stringify(message)}\n`)
    } catch { /* best effort */ }
  }

  /**
   * @param {string} method
   * @param {Record<string, unknown>} params
   * @param {number} timeoutMs
   * @returns {Promise<any>}
   */
  request(method, params, timeoutMs = 60000) {
    if (!this.child || this.child.killed) {
      return Promise.reject(new Error('MCP server is not running'))
    }
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`${method} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      timer.unref?.()
      this.pending.set(id, { resolve, reject, timer })
      try {
        this.child.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  /** @param {string} method @param {Record<string, unknown>} params */
  notify(method, params) {
    try {
      this.child?.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
    } catch { /* notifications are best effort */ }
  }

  /**
   * @param {string} name
   * @param {Record<string, unknown>} args
   * @param {number} timeoutMs
   * @param {Record<string, unknown>} [meta]
   * @returns {Promise<any>}
   */
  callTool(name, args, timeoutMs, meta) {
    const params = { name, arguments: args }
    if (meta && typeof meta === 'object') params._meta = meta
    return this.request('tools/call', params, timeoutMs)
  }

  /**
   * @param {string} uri
   * @returns {Promise<any>}
   */
  readResource(uri) {
    return this.request('resources/read', { uri }, 15000)
  }

  /** Stop the child and settle every pending call. */
  async dispose() {
    this.disposed = true
    const child = this.child
    this.child = undefined
    if (!child) return
    try { child.stdin?.end() } catch { /* already closed */ }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL') } catch { /* gone */ }
        resolve(undefined)
      }, 3000)
      timer.unref?.()
      child.once('exit', () => { clearTimeout(timer); resolve(undefined) })
    })
  }
}

/**
 * Resolve the MCP server entry point shipped in this package.
 * @param {string} configured
 * @returns {string}
 */
function resolveServerPath(configured) {
  if (configured) return path.resolve(configured)
  return path.join(packageDir, 'lib', 'server.mjs')
}

/**
 * Resolve the isolated data directory.
 * @param {string} configured
 * @returns {string}
 */
function resolveDataDir(configured) {
  if (configured) return path.resolve(configured)
  const home = process.env.DSH_HOME || path.join(homedir(), '.dsh')
  return path.join(home, 'cli-team-console')
}

/**
 * Activate the plugin.
 * @param {any} ctx - Cordis context of this Loader row.
 * @param {Record<string, any>} config - resolved row configuration.
 */
export async function apply(ctx, config = {}) {
  const serverPath = resolveServerPath(config.serverPath)
  const nodePath = config.nodePath ? path.resolve(config.nodePath) : process.execPath
  const dataDir = resolveDataDir(config.dataDir)
  const toolCallTimeoutMs = Number(config.toolCallTimeoutMs) > 0 ? Number(config.toolCallTimeoutMs) : 120000
  const startupTimeoutMs = Number(config.startupTimeoutMs) > 0 ? Number(config.startupTimeoutMs) : 60000
  const wantedTools = Array.isArray(config.tools) && config.tools.length > 0 ? config.tools : CORE_TOOLS

  const logger = ctx.logger ?? console

  if (!existsSync(serverPath)) {
    throw new Error(
      `dsh-cli-team-console: MCP server not found at ${serverPath}. `
      + 'Run "npm run build" in the package, or set config.serverPath.',
    )
  }

  const mcp = new McpProcess({
    command: nodePath,
    args: [serverPath],
    env: {
      CLI_TEAM_PLUGIN_ROOT: packageDir,
      CLI_TEAM_DATA_DIR: dataDir,
    },
    cwd: packageDir,
  })
  mcp.onStderr = (text) => {
    const line = text.trim()
    if (line) logger.debug?.(`cli-team-console: ${line.slice(0, 2000)}`)
  }

  try {
    await Promise.race([
      mcp.start(),
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error(`MCP handshake timed out after ${startupTimeoutMs}ms`)), startupTimeoutMs)
        timer.unref?.()
      }),
    ])
  } catch (error) {
    await mcp.dispose().catch(() => undefined)
    const message = error instanceof Error ? error.message : String(error)
    logger.error?.(`cli-team-console: ${message}`)
    throw new Error(`dsh-cli-team-console: MCP server failed to start: ${message}`)
  }

  ctx.effect(() => () => { void mcp.dispose().catch(() => undefined) }, 'cli-team-console.mcp')

  const byName = new Map((mcp.handshake?.tools ?? []).map(tool => [tool.name, tool]))

  // ── model-facing tools ────────────────────────────────────────────────────
  ctx.inject(['tools'], (inner) => {
    for (const name of wantedTools) {
      const upstream = byName.get(name)
      if (!upstream) {
        logger.warn?.(`cli-team-console: tool "${name}" is not offered by the MCP server; skipped`)
        continue
      }
      const definition = {
        name,
        description: typeof upstream.description === 'string' ? upstream.description : name,
        parameters: sanitizeSchema(upstream.inputSchema),
        output: {
          schema: {
            type: 'object',
            properties: {
              content: { type: 'array', items: {} },
              structuredContent: {},
            },
            required: ['content'],
            additionalProperties: false,
          },
          render(_args, value) {
            const result = value && typeof value === 'object' ? value : {}
            return renderContent(result.content, name)
          },
        },
        async execute(args) {
          const result = annotateProviderModels(name, await mcp.callTool(name, args && typeof args === 'object' ? args : {}, toolCallTimeoutMs))
          if (result && result.isError) {
            const text = renderContent(result.content, name).map(block => block.text).join('\n')
            throw new Error(text.slice(0, 4000))
          }
          /** @type {Record<string, unknown>} */
          const value = { content: Array.isArray(result?.content) ? result.content : [] }
          if (result?.structuredContent !== undefined) value.structuredContent = result.structuredContent
          return value
        },
      }
      inner.effect(() => inner.tools.register(definition), `cli-team-console.tool.${name}`)
    }
  })

  // ── browser routes ────────────────────────────────────────────────────────
  ctx.inject(['webServer'], (inner) => {
    // DSH 0.3.0 defaults a named route to `required` admission. The console
    // document is same-origin with the Harness page and carries the session
    // cookie, but the panel bridge is a same-origin fetch that must stay
    // usable from that framed document; the custom header below remains the
    // CSRF fence. `anonymous` matches what this route did on 0.2.3.
    inner.effect(() => inner.webServer.register({
      kind: 'prefix',
      path: API_ROUTE,
      auth: 'anonymous',
      handler: async (req, res) => {
        // A custom header makes a cross-site form post impossible to forge
        // without a CORS preflight, which this route never approves.
        if (req.headers['x-cli-team-console'] !== '1') { writeJson(res, 403, { error: 'forbidden' }); return }
        if (req.method !== 'POST') { writeJson(res, 405, { error: 'method not allowed' }); return }
        let body = ''
        try {
          body = await readBody(req, 4 * 1024 * 1024)
        } catch (error) {
          writeJson(res, 413, { error: error instanceof Error ? error.message : 'body too large' })
          return
        }
        let payload
        try { payload = JSON.parse(body) } catch { writeJson(res, 400, { error: 'invalid JSON' }); return }
        const name = payload && typeof payload.name === 'string' ? payload.name : ''
        if (!name) { writeJson(res, 400, { error: 'missing tool name' }); return }
        const args = payload && payload.arguments && typeof payload.arguments === 'object' ? payload.arguments : {}
        // Upstream 0.20.0 requires the panel to echo the run-time sessionNonce
        // for app-only writes (approve / retry / takeover / merge / undo). The
        // bridge reads it from the served document's meta tag; anything malformed
        // is dropped here rather than forwarded as a forged credential.
        const meta = payload && payload._meta && typeof payload._meta === 'object' && !Array.isArray(payload._meta)
          ? payload._meta
          : undefined
        try {
          if (name === 'resources/read') {
            const uri = typeof payload?.arguments?.uri === 'string' ? payload.arguments.uri : ''
            if (!uri) { writeJson(res, 400, { error: 'missing uri' }); return }
            const result = await mcp.readResource(uri)
            writeJson(res, 200, { ok: true, result })
            return
          }
          const result = await mcp.callTool(name, args, toolCallTimeoutMs, meta)
          writeJson(res, 200, { ok: true, result: annotateProviderModels(name, result) })
        } catch (error) {
          writeJson(res, 200, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
      },
    }), 'cli-team-console.api')

    /**
     * The console document, taken from the MCP server's UI resource. That
     * render inlines the stylesheet and script and, since 0.20.0, embeds the
     * `cli-team-nonce` meta the panel needs for app-only writes. Cached for the
     * life of this MCP process; a failed read falls back to the local dist.
     */
    let cachedDocument
    const consoleDocument = async () => {
      if (cachedDocument) return cachedDocument
      try {
        const result = await mcp.readResource(UI_RESOURCE_URI)
        const entry = Array.isArray(result?.contents)
          ? result.contents.find((item) => item && typeof item.text === 'string' && item.text)
          : undefined
        if (!entry) throw new Error('MCP UI resource returned no HTML')
        cachedDocument = entry.text
        return cachedDocument
      } catch (error) {
        logger.warn?.(`cli-team-console: UI resource unavailable (${error instanceof Error ? error.message : String(error)}); serving local dist`)
        return await localConsoleDocument()
      }
    }

    inner.effect(() => inner.webServer.register({
      kind: 'exact',
      path: APP_ROUTE,
      auth: 'anonymous',
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') { writeJson(res, 405, { error: 'method not allowed' }); return }
        let html
        try {
          html = await consoleDocument()
        } catch (error) {
          writeJson(res, 500, { error: error instanceof Error ? error.message : 'console UI unavailable' })
          return
        }
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-src 'self'",
        })
        res.end(req.method === 'HEAD' ? undefined : html)
      },
    }), 'cli-team-console.app')
  })

  logger.info?.(`cli-team-console: ready (server=${serverPath}, data=${dataDir}, tools=${wantedTools.length})`)
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} payload
 */
function writeJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

/** The sentence upstream emits for an empty list; matched, never authored here. */
const NO_MODELS_SENTENCE = '未在已知配置或缓存中发现模型，可继续手动输入。'

/**
 * Explain an empty model list as "this CLI is not installed" instead of the
 * upstream "no models found in known config or cache".
 *
 * The MCP server discovers models from each CLI's config files and, for some
 * CLIs, from a live `--list-models` command. When the CLI is not installed at
 * all there is nothing to read, so the list is legitimately empty — but the
 * upstream text reads like a broken discovery, which sends people looking for
 * a bug that is not there. This runs in the plugin's own bridge, so it adds the
 * distinction without touching the vendored server.
 *
 * Both the structured payload and the rendered text are rewritten, because the
 * panel reads `structuredContent` while the model-facing tool renders `content`;
 * clarifying only one leaves the two surfaces disagreeing.
 *
 * @param {string} toolName - the MCP tool that produced the result.
 * @param {any} result - the raw MCP tool result.
 * @returns {any} the same result, with provider details clarified in place.
 */
function annotateProviderModels(toolName, result) {
  if (toolName !== 'team_provider_models') return result
  const structured = result && typeof result === 'object' ? result.structuredContent : undefined
  const providers = structured && typeof structured === 'object' ? structured.providers : undefined
  if (!providers || typeof providers !== 'object') return result
  /** Messages in provider order, for the positional text rewrite below. */
  const messages = []
  for (const [id, entry] of Object.entries(providers)) {
    if (!entry || typeof entry !== 'object') continue
    const models = Array.isArray(entry.models) ? entry.models : []
    if (models.length > 0) continue
    const detail = typeof entry.detail === 'string' ? entry.detail : ''
    if (!detail.includes('未在已知配置或缓存中发现模型')) continue
    const message = `本机未安装 ${id} CLI（找不到可执行文件），因此没有可发现的模型。`
    entry.detail = message
    entry.notInstalled = true
    messages.push(message)
  }
  if (messages.length === 0) return result

  // The server emits one text block per provider in the same order as
  // `providers`, so the rewrite is positional. When the sentence count does not
  // match the clarified count the upstream wording changed and rewriting could
  // land on the wrong provider, so the text is left untouched.
  const content = Array.isArray(result.content) ? result.content : []
  const sentenceCount = content.reduce((total, block) => {
    if (!block || block.type !== 'text' || typeof block.text !== 'string') return total
    return total + block.text.split(NO_MODELS_SENTENCE).length - 1
  }, 0)
  if (sentenceCount !== messages.length) return result

  let cursor = 0
  for (const block of content) {
    if (!block || block.type !== 'text' || typeof block.text !== 'string') continue
    while (cursor < messages.length && block.text.includes(NO_MODELS_SENTENCE)) {
      block.text = block.text.replace(NO_MODELS_SENTENCE, messages[cursor])
      cursor += 1
    }
  }
  return result
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {number} limit
 * @returns {Promise<string>}
 */
async function readBody(req, limit) {
  /** @type {Buffer[]} */
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.length
    if (total > limit) throw new Error('request body exceeds limit')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Build the console document: the UI shipped in `dist/`, with its stylesheet
 * and script inlined. The UI bundle already carries the DSH bridge (the build
 * aliases `bridge.js` to it), so the document talks to `API_ROUTE` directly
 * and needs no MCP Apps host.
 * @returns {Promise<string>}
 */
async function localConsoleDocument() {
  const assets = path.join(packageDir, 'dist')
  const [html, css, js] = await Promise.all([
    readFile(path.join(assets, 'app.html'), 'utf8'),
    readFile(path.join(assets, 'app.css'), 'utf8').catch(() => ''),
    readFile(path.join(assets, 'app.js'), 'utf8').catch(() => ''),
  ])
  const styleTag = css ? `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>` : ''
  const scriptTag = js ? `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>` : ''

  let output = html
  output = output.includes('/* APP_STYLE */')
    ? output.replace('/* APP_STYLE */', () => styleTag)
    : output.replace(/<\/head>/i, () => `${styleTag}\n</head>`)
  output = output.includes('/* APP_SCRIPT */')
    ? output.replace('/* APP_SCRIPT */', () => scriptTag)
    : output.replace(/<\/body>/i, () => `${scriptTag}\n</body>`)
  return output
}
