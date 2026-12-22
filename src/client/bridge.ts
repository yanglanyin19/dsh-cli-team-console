/**
 * DSH host bridge — drop-in replacement for `src/ui/bridge.ts`.
 *
 * The upstream bridge speaks the MCP Apps protocol to `window.parent`. DSH
 * does not host MCP Apps panels, so this module keeps the exact same public
 * API and talks to the plugin's own HTTP bridge instead:
 *
 *   POST /cli-team-console/api  { name, arguments } -> { ok, result }
 *
 * The build aliases `src/ui/bridge.js` to this file, so every upstream UI
 * module (`app.ts`, `model.ts`, `components/settings.ts`) keeps working
 * unchanged. Upstream 0.21/0.22 extended the bridge with an event-driven
 * refresh signal (`onTeamChanged`), a terminal standalone session state
 * (`sessionExpired` / `onSessionExpired`) and `eventStreamHealthy`. DSH hosts
 * no SSE channel and no idle standalone session, so this file keeps the API
 * shape for parity but reports the DSH truth: no stream, never expired, and
 * the panel refreshes by polling.
 *
 * Upstream 0.24 reads the runtime nonce from `globalThis.__CLI_TEAM_NONCE__`
 * (falling back to the meta tag) and retries an app-only write once with
 * `_appNonce` in the arguments if a host stripped `_meta`. DSH's own bridge
 * forwards `_meta` intact, so the primary path is unchanged; the fallback is
 * kept for parity and in case the frame's meta is ever sanitised.
 */

import { asNumber, asString, isRecord } from "./dom.js"

export type ConnectionState = "connecting" | "connected" | "degraded" | "disconnected"

export interface HostContext {
  theme?: "light" | "dark"
  displayMode?: "inline" | "fullscreen" | "pip" | string
  locale?: string
  styles?: unknown
  availableDisplayModes?: string[]
  [key: string]: unknown
}

export interface HostInfo {
  name?: string
  version?: string
}

export interface HostCapabilities {
  [key: string]: unknown
}

export interface InitializeResult {
  protocolVersion?: string
  hostInfo?: HostInfo
  hostCapabilities?: HostCapabilities
  hostContext?: HostContext
}

export interface BridgeCallbacks {
  onConnection?: (state: ConnectionState, detail?: string) => void
  onHostContext?: (context: HostContext) => void
  onToolResult?: (result: unknown) => void
  onToolCancelled?: (params: unknown) => void
  /**
   * Upstream pushes a revision when the server-side team changed. DSH has no
   * such push channel, so this shim never fires it; the panel detects changes
   * by polling. Declared so the upstream callbacks object still matches.
   */
  onTeamChanged?: (revision: number) => void
  /** Standalone idle session expired. DSH has no standalone session to expire. */
  onSessionExpired?: (detail?: string) => void
  onTeardown?: () => void
}

export interface RequestOptions {
  timeoutMs?: number
  label?: string
}

export class BridgeError extends Error {
  readonly code: string
  readonly timeout: boolean
  readonly detail?: unknown

  constructor(message: string, code: string, timeout = false, detail?: unknown) {
    super(message)
    this.name = "BridgeError"
    this.code = code
    this.timeout = timeout
    this.detail = detail
  }
}

const API_ROUTE = "/cli-team-console/api"
const READ_TIMEOUT_MS = 30_000
const WRITE_TIMEOUT_MS = 120_000
/**
 * Upstream's panel checks every installed CLI for updates through
 * `team_provider_probe({ checkUpdate: true })` as a read call. A cold run
 * across ten CLIs already takes ~23s locally and can exceed the default read
 * budget on a slow network, so give that one probe a longer bridge timeout
 * (the host's MCP call budget is 120s).
 */
const UPDATE_CHECK_TIMEOUT_MS = 90_000

/**
 * Resolve the plugin's bridge endpoint against the document origin so the
 * request stays on the Harness origin even behind a path-prefixed deployment.
 */
function endpoint(): string {
  return new URL(API_ROUTE, window.location.origin).toString()
}

/**
 * Runtime nonce injected by the server's rendered document. Upstream 0.24
 * puts it on `globalThis` as well as in the meta tag because some hosts strip
 * `<meta>`; read the global first, then the meta tag.
 */
function readRuntimeNonce(): string {
  const fromGlobal = (globalThis as { __CLI_TEAM_NONCE__?: unknown }).__CLI_TEAM_NONCE__
  if (typeof fromGlobal === "string" && fromGlobal.trim()) return fromGlobal.trim()
  if (typeof document !== "undefined") {
    return document.querySelector('meta[name="cli-team-nonce"]')?.getAttribute("content")?.trim() ?? ""
  }
  return ""
}

export class HostBridge {
  private readonly callbacks: BridgeCallbacks
  /**
   * app-only write tools that had to fall back to the `_appNonce` argument
   * after the server reported a missing runtime nonce.
   */
  private readonly argNonceTools = new Set<string>()
  private disposed = false
  private initialized = false
  private state: ConnectionState = "connecting"
  private hostInfo: HostInfo = {}
  private capabilities: HostCapabilities = { serverTools: {}, openLinks: true, downloadFile: true }
  private context: HostContext = {}
  private stateDetail = ""

  constructor(callbacks: BridgeCallbacks) {
    this.callbacks = callbacks
  }

  /**
   * Upstream 0.19+ branches avatar loads on this flag. DSH is never the
   * standalone HTTP host, so the panel keeps using the MCP/resources path.
   */
  get isStandalone(): boolean {
    return false
  }

  get connectionState(): ConnectionState {
    return this.state
  }

  get connectionDetail(): string {
    return this.stateDetail
  }

  get hostContext(): HostContext {
    return this.context
  }

  get hostCapabilities(): HostCapabilities {
    return this.capabilities
  }

  get host(): HostInfo {
    return this.hostInfo
  }

  get sessionId(): string | undefined {
    for (const key of ["sessionId", "threadId", "conversationId", "chatId"]) {
      const value = this.context[key]
      if (typeof value === "string" && value.trim()) return value.trim().slice(0, 200)
    }
    return undefined
  }

  get isConnected(): boolean {
    return this.initialized && !this.disposed
  }

  /**
   * DSH has no terminal standalone session: the panel is a framed document in
   * the Harness page and is torn down with it. Always false, so upstream's
   * "session expired" overlay never shows and polling keeps running.
   */
  get sessionExpired(): boolean {
    return false
  }

  /**
   * DSH does not host the standalone SSE channel. Reporting the stream as
   * unhealthy keeps upstream's event-driven fast path off and falls back to the
   * 1s/4s poll the panel already implements.
   */
  get eventStreamHealthy(): boolean {
    return false
  }

  hasCapability(name: string): boolean {
    return Boolean(this.capabilities[name])
  }

  /**
   * Probe the bridge so a broken connection surfaces before the UI renders its
   * empty state.
   *
   * This deliberately does NOT throw when the probe fails. The upstream UI
   * treats a thrown `initialize()` as "no host at all" and renders its
   * MCP Apps fatal panel, which hides every control — including the model
   * discovery the settings page performs. A failed probe now marks the bridge
   * `degraded` and returns normally, so the UI renders and its own retry path
   * (and its own error text) take over.
   */
  async initialize(): Promise<InitializeResult> {
    if (this.disposed) throw new BridgeError("页面已拆除", "teardown")
    this.setConnection("connecting", "正在连接 CLI 团队控制台服务")
    const prefersLight = window.matchMedia?.("(prefers-color-scheme: light)")?.matches === true
    this.context = {
      theme: prefersLight ? "light" : "dark",
      displayMode: "fullscreen",
      availableDisplayModes: ["fullscreen"],
      locale: navigator.language || "zh-CN",
      platform: "desktop",
    }
    this.hostInfo = { name: "DeepSeek Harness", version: "1" }
    const result: InitializeResult = {
      protocolVersion: "2026-01-26",
      hostInfo: this.hostInfo,
      hostCapabilities: this.capabilities,
      hostContext: this.context,
    }
    // Mark the bridge usable before probing: every later call goes through the
    // same transport, so a probe failure is a connection state, not a reason
    // to make the whole panel unreachable.
    this.initialized = true
    try {
      await this.invoke("team_snapshot", {}, READ_TIMEOUT_MS, "team_snapshot")
      this.setConnection("connected", "已连接 CLI 团队控制台服务")
    } catch (error) {
      this.setConnection("degraded", errorText(error))
    }
    this.callbacks.onHostContext?.(this.context)
    return result
  }

  /**
   * Call one MCP tool through the plugin's HTTP bridge.
   * Kept for API parity with the MCP Apps bridge.
   */
  request<T = unknown>(method: string, params: unknown, options: RequestOptions = {}): Promise<T> {
    if (this.disposed) return Promise.reject(new BridgeError("页面已拆除，无法继续调用", "teardown"))
    const label = options.label ?? method
    const timeoutMs = options.timeoutMs ?? READ_TIMEOUT_MS
    // The MCP Apps bridge addressed tools by method name; DSH only needs tools.
    const args = isRecord(params) ? params : {}
    return this.invoke<T>(method, args, timeoutMs, label)
  }

  async callTool<T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
    mode: "read" | "write" = "read",
  ): Promise<T> {
    const timeoutMs = mode === "write"
      ? WRITE_TIMEOUT_MS
      : name === "team_provider_probe" && args.checkUpdate === true
        ? UPDATE_CHECK_TIMEOUT_MS
        : READ_TIMEOUT_MS
    const nonce = readRuntimeNonce()
    const send = async (useArgFallback: boolean): Promise<T> => {
      const payloadArgs = useArgFallback && nonce ? { ...args, _appNonce: nonce } : args
      const meta = !useArgFallback && nonce ? { _meta: { sessionNonce: nonce } } : null
      const result = await this.invoke<T>(name, payloadArgs, timeoutMs, `tools/call ${name}`, meta)
      // Upstream 0.22 throws on an `isError` result so callers that do not
      // re-inspect it still surface the failure. Keep the same contract.
      const toolError = extractCallToolError(result)
      if (toolError) throw new BridgeError(toolError, "tool_error", false, result)
      return result
    }
    const useArg = mode === "write" && !this.isStandalone && this.argNonceTools.has(name) && Boolean(nonce)
    try {
      return await send(useArg)
    } catch (error) {
      // Some MCP Apps hosts strip custom `_meta` from iframe tool calls. Retry
      // once with `_appNonce` only when the server explicitly reported a
      // missing runtime nonce (not a wrong value, not a timeout, zero side
      // effects).
      if (
        !useArg &&
        mode === "write" &&
        !this.isStandalone &&
        Boolean(nonce) &&
        error instanceof BridgeError &&
        error.code === "tool_error" &&
        /需要有效的运行期 sessionNonce/.test(error.message)
      ) {
        this.argNonceTools.add(name)
        return await send(true)
      }
      throw error
    }
  }

  async openLink(url: string): Promise<boolean> {
    if (!/^https?:/i.test(url)) return false
    window.open(url, "_blank", "noopener,noreferrer")
    return true
  }

  async downloadFile(filename: string, mimeType: string, text: string): Promise<boolean> {
    try {
      const blob = new Blob([text], { type: mimeType })
      const href = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = href
      anchor.download = filename
      anchor.rel = "noopener"
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(href), 4000)
      return true
    } catch {
      return false
    }
  }

  notify(_method?: string, _params?: unknown): void {
    /* Notifications have no DSH counterpart; the panel polls instead. */
  }

  markDegraded(detail: string): void {
    if (!this.initialized || this.disposed) return
    this.setConnection("degraded", detail)
  }

  markConnected(detail = "快照已同步"): void {
    if (!this.initialized || this.disposed) return
    if (this.state !== "connected" || this.stateDetail !== detail) this.setConnection("connected", detail)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.setConnection("disconnected", "页面已拆除")
  }

  private setConnection(state: ConnectionState, detail = ""): void {
    const changed = this.state !== state || this.stateDetail !== detail
    this.state = state
    this.stateDetail = detail
    if (changed) this.callbacks.onConnection?.(state, detail)
  }

  private async invoke<T>(
    name: string,
    args: Record<string, unknown>,
    timeoutMs: number,
    label: string,
    meta: { _meta?: { sessionNonce: string } } | null = this.requestMeta(),
  ): Promise<T> {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(endpoint(), {
        method: "POST",
        headers: { "content-type": "application/json", "x-cli-team-console": "1" },
        body: JSON.stringify({ name, arguments: args, ...(meta ?? {}) }),
        signal: controller.signal,
        credentials: "same-origin",
      })
      if (!response.ok) {
        throw new BridgeError(`${label} 返回 HTTP ${response.status}`, "http_error", false, response.status)
      }
      const payload: unknown = await response.json()
      if (!isRecord(payload)) throw new BridgeError(`${label} 返回了无效响应`, "bad_response", false, payload)
      if (payload.ok !== true) {
        throw new BridgeError(asString(payload.error) || `${label} 调用失败`, "tool_error", false, payload)
      }
      return payload.result as T
    } catch (error) {
      if (controller.signal.aborted) {
        throw new BridgeError(`${label} 在 ${Math.round(timeoutMs / 1000)} 秒内未返回`, "timeout", true)
      }
      if (error instanceof BridgeError) throw error
      throw new BridgeError(errorText(error), "network_error", false, error)
    } finally {
      window.clearTimeout(timer)
    }
  }

  /**
   * Upstream 0.20.0 embeds a per-process `sessionNonce` in the panel document
   * and requires it on every app-only write (approve / retry / takeover / merge
   * / undo). The document is served by the Host, so the value is read from its
   * meta tag at call time and forwarded as `_meta.sessionNonce`.
   */
  private requestMeta(): { _meta?: { sessionNonce: string } } {
    const nonce = readRuntimeNonce()
    return nonce ? { _meta: { sessionNonce: nonce } } : {}
  }
}

export function extractCallToolError(result: unknown): string | null {
  if (!isRecord(result)) return null
  if (result.isError !== true) return null
  const content = result.content
  if (Array.isArray(content)) {
    for (const block of content) {
      if (isRecord(block) && block.type === "text" && typeof block.text === "string") return block.text
    }
  }
  if (isRecord(result.error) && typeof result.error.message === "string") return result.error.message
  return "工具返回 isError=true"
}

export function unwrapStructured(result: unknown): unknown {
  if (!isRecord(result)) return result
  if (isRecord(result.structuredContent)) return result.structuredContent
  if (Array.isArray(result.content)) {
    for (const block of result.content) {
      if (isRecord(block) && block.type === "text" && typeof block.text === "string") {
        const text = block.text.trim()
        if (text.startsWith("{") || text.startsWith("[")) {
          try {
            return JSON.parse(text) as unknown
          } catch {
            return text
          }
        }
        return text
      }
    }
  }
  return result
}

export function errorText(error: unknown): string {
  if (error instanceof BridgeError) {
    if (error.timeout) return `未确认：${error.message}。已停止本次请求，未自动重试。`
    return error.message
  }
  if (error instanceof Error) return error.message
  if (isRecord(error) && typeof error.message === "string") return error.message
  return typeof error === "string" ? error : "未知错误"
}

export function errorIsTimeout(error: unknown): boolean {
  return error instanceof BridgeError && error.timeout
}

/** Turn a "saved successfully" label (e.g. 「模型设置已保存」) into a natural failure title. */
export function configFailureLabel(label: string): string {
  if (label === "已自动保存") return "自动保存失败"
  if (label.endsWith("已保存")) return `${label.slice(0, -3)}保存失败`
  if (label.endsWith("已开启")) return `${label.slice(0, -3)}开启失败`
  if (label.endsWith("已关闭")) return `${label.slice(0, -3)}关闭失败`
  if (label.includes("已切换为")) return `${label.replace("已切换为", "切换为")}失败`
  if (label.includes("已恢复")) return `${label.replace("已恢复", "恢复")}失败`
  if (label.startsWith("已")) return `${label.slice(1)}失败`
  return `${label}失败`
}

export function resultRevision(result: unknown): number {
  if (isRecord(result) && isRecord(result.structuredContent)) {
    return asNumber(result.structuredContent.revision)
  }
  return -1
}
