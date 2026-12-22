# 更新日志

[English](CHANGELOG.md) | 中文

本包所有值得记录的变更都写在这里。版本号跟随所内嵌的上游 `cli-team-console` 发布，每次发布所内嵌的上游版本一并列出。

## 0.24.0 — 2026-12-22

内嵌上游 `cli-team-console` **0.24.0**。目标 DeepSeek Harness **0.3.0-rc.1**。

### 变更

- **跟进上游 0.24.0（0.23.0 + 0.24.0）。** 内嵌的 MCP server、控制台 UI、技能包与图标均从上游 0.24.0 重新构建。server 仍是 35 个 chunk 的微内核产物（`lib/server.mjs` 12 KiB）；UI 增至 `dist/app.js` 374 KiB、`dist/app.css` 103 KiB。仍只替换 `src/ui/bridge.ts`。
- **DSH 桥接对齐 0.24 契约。** 桥接新增导出 `configFailureLabel`（新版设置页 / 命令面板 UI 会引用），运行期 nonce 优先读 `globalThis.__CLI_TEAM_NONCE__`、回退 meta 标签，并照上游在宿主剥离 `_meta` 时对 app-only 写操作以 `_appNonce` 参数重试一次。DSH 自己的桥接会原样透传 `_meta`，主路径不变；`sessionExpired` 与 `eventStreamHealthy` 保持 DSH 取值（永不过期、无 SSE 走轮询）。
- **上游 0.23/0.24 能力进入面板。** 统一 Master-Detail 设置中心、四套材质主题、`Ctrl/Cmd+K` 命令面板、脱敏会话/Run 导出、事件过滤、按文件折叠 Diff 与上下文水位条、绑定 `contextDigest` 的接盘接力预览、带 `crossSessionSlots` 的会话隔离快照、白话回执条、审计日志轮转与存储/性能解耦。上游同时修复了 CLI 更新链路：自更新 CLI 不再把自身命令名当提示词传入、更新检查改走 `team_provider_probe(checkUpdate=true)`、npm 命中非法 userconfig 头时自动重试一次。
- **桥接工具不变。** 默认仍为十一个派发工具。`team_provider_check_updates` 虽被上游标记弃用（推荐 `team_provider_probe(checkUpdate=true)`），仍保留桥接以兼容；两者都在默认集合内。app-only 写操作（`team_provider_update`、`team_provider_install`、审批、接盘、合并、关闭对话）依旧只由面板驱动并受 nonce 校验保护。

### 文档

- 中英 README、中英 CHANGELOG 与 `THIRD_PARTY_NOTICES.md` 同步到 0.24.0，并更新产物体积与弃用工具说明。

## 0.22.1 — 2026-12-18

内嵌上游 `cli-team-console` **0.22.1**。目标 DeepSeek Harness **0.3.0-rc.1**。

### 变更

- **跟进上游 0.22.1。** 内嵌的 MCP server、控制台 UI、技能包与图标均从上游 0.22.1 重新构建。server 是微内核 esbuild 产物，现拆为 35 个哈希化 chunk——`lib/server.mjs`（11 KiB）外加 `chunk-*`、`core-*`、`models-*`、`task-*`、`adapters-*` 等兄弟文件。仍只替换 `src/ui/bridge.ts`。
- **DSH 桥接对齐 0.22 契约。** 上游 0.21/0.22 给桥接新增了事件驱动刷新信号（`onTeamChanged`）、standalone 终态会话（`sessionExpired` / `onSessionExpired`）与 `eventStreamHealthy`。DSH 桥接现按同一公开 API 实现：声明两个回调；`sessionExpired` 恒为 `false`（DSH 中的面板是随页面一起拆除的内嵌文档，不会空闲过期），`eventStreamHealthy` 恒为 `false`（DSH 不托管 SSE 通道，面板继续走 1s/4s 轮询兜底）；`callTool` 遇到 `isError` 结果时与上游一致抛出。
- **上游 0.21/0.22 的能力进入面板。** 控制台新增纯文本 Token / 缓存 HUD（`cacheHitRate`，含 verified / partial / unreported 三态）、磁盘只读时的写保护、默认只提示的看门狗（写入信号快照并通过新的 app-only `team_watchdog_decision` 工具询问「继续等待 / 延长 / 终止」）、standalone 会话过期引导，以及按 `epoch` 校验的增量快照。以上均经同一 HTTP 桥接到达面板，均不改变面向模型的工具面。
- **桥接工具不变。** 默认仍为十一个派发工具。`team_watchdog_decision`、`team_doctor` 与 playbook 工具仍可经 `config.tools` 或面板使用；app-only、带 nonce 校验的写操作依旧只由面板驱动。

### 文档

- 中英 README、中英 CHANGELOG 与 `THIRD_PARTY_NOTICES.md` 同步到 0.22.1，并更新产物体积（`dist/app.js` 292 → 333 KiB，`dist/app.css` 83 → 87 KiB，`lib/server.mjs` 273 → 11 KiB 外加 35 个 chunk）。

## 0.20.0 — 2026-12-14

内嵌上游 `cli-team-console` **0.20.0**。目标 DeepSeek Harness **0.3.0-rc.1**。

### 变更

- **面板改为直接使用 MCP server 提供的 UI 资源。** 上游 0.20.0 给 app-only 写工具（`team_approve`、`team_approve_batch`、`team_task_retry`、`team_task_takeover`、`team_merge_apply`、`team_merge_undo`）加了运行期 `sessionNonce` 校验，而 nonce 只会随 server 渲染的 UI 文档下发。Host 现在直接服务 `ui://cli-team-console/dashboard.html`，不再自己内联 `dist/`，面板因此带上 nonce；本地内联保留为兜底。DSH 桥接从页面 meta 读出 nonce 并在每次调用时带 `_meta.sessionNonce`，HTTP 桥接原样透传给 MCP `tools/call`。
- **跟进上游 0.20.0。** 内嵌的 MCP server、控制台 UI、技能包与图标均从 0.20.0 重新构建。server 拆为微内核并分出 9 个 chunk；UI 新增 worktree diff 审查与合并、playbooks 与 `team_doctor` 环境诊断。仍只替换 `src/ui/bridge.ts`。
- **桥接工具集不变。** 默认仍是 11 个派发工具。新增的面向模型工具（`team_review_changes`、`team_merge_preview`、`team_playbook_list`、`team_playbook_run`、`team_doctor`）仍可通过 `config.tools` 自行开启；`team_merge_apply` / `team_merge_undo` 是 app-only 且有 nonce 栅栏，故意保持面板驱动。

### 文档

- 中英 README、中英 CHANGELOG 与 `THIRD_PARTY_NOTICES.md` 同步到 0.20.0，并更新产物体积。

## 0.19.5 — 2026-12-14

内嵌上游 `cli-team-console` **0.19.5**。目标 DeepSeek Harness **0.3.0-rc.1**。

### 变更

- **跟进上游 0.19.5。** 内嵌的 MCP server、控制台 UI、技能包与图标均从上游 0.19.5 重新构建。server 从 0.19.0 起启用 esbuild splitting，因此除 `lib/server.mjs` 外还携带哈希化的 `chunk-*.js`、`wsl-*.js`、`features-*.js`。仍只替换 `src/ui/bridge.ts`。
- **桥接 `resources/read` 并声明 `roots`。** 上游 0.19+ 通过 MCP `resources/read` 读取自定义头像，并向客户端请求 workspace roots。插件的 MCP 客户端现在会应答这两者；HTTP 面板桥接也会转发 `resources/read`。
- **DSH 0.3.0-rc.1。** `engines.dsh` 从 `^0.2.3-alpha.4` 调整为 `^0.3.0-rc.1`。0.3.0 起命名 webServer 路由默认需要认证，两条面板路由重新声明 `auth: 'anonymous'`；自定义 `x-cli-team-console` 请求头仍是 CSRF 栅栏。

### 新增

- 面向模型的工具跟随上游，仍通过 `config.tools` 扩展。默认仍是 11 个派发工具。App-only 工具（`team_task_retry`、`team_task_takeover`、`team_wsl_discover`、头像、安装/更新）依旧不桥接。

### 文档

- 中英 README 同步环境要求、tarball 文件名与产物体积。

## 0.15.0 — 2026-12-08

内嵌上游 `cli-team-console` **0.15.0**。

### 新增

- **对话标签页。** 控制台多了第二种使用 CLI 的方式：直接与单个 CLI 交谈，而不是派发任务。它走与派发相同的任务管理与适配层；基线不变时在轮次间保持一个 ACP 会话热复用；单轮覆写不会在你不知情时换掉模型。`generation` 世代号会丢弃被取消或超时轮次的迟到事件，避免串进下一轮。
- **多源技能，显式 opt-in。** 对话标签页可汇总本包内置、受信目录、宿主 Agent 与目标 CLI 全局目录的技能。所有来源默认全不勾选。全局读取限定 `<skills-root>/<single-subdir>/SKILL.md`，拒绝 symlink 逃逸与同级的配置、凭证文件。
- **只读 MCP 发现。** 对话标签页从白名单配置文件列出宿主 MCP server，路径剥离用户名，query 与密码脱敏。不执行任何内容。

### 变更

- **跟进上游 0.15.0。** 内嵌的 MCP server、控制台 UI、技能包与图标均从上游 0.15.0 重新构建，仍为逐字节副本（仅 `src/ui/bridge.ts` 被替换）。
- **桥接集仍为 11 个工具。** 上游新增的两个工具（`team_chat_resources`、`team_chat_close`）是 app-only，由对话标签页驱动，因此本次白名单无需改动。上游的桥接契约同样未变，DSH 桥接也无需改动。
- **产物继续变大。** 上游新增对话标签页、ACP 会话复用与 MCP 发现后，`lib/server.mjs` 从 300 KiB 增至 319 KiB，`dist/app.js` 从 266 KiB 增至 290 KiB，`dist/app.css` 从 98 KiB 增至 102 KiB。

### 文档

- 中英 README 补充对话标签页、多源技能与只读 MCP 发现说明，并写明脱敏覆盖的范围。
- 更新已知限制章节中引用的产物体积。

## 0.14.0 — 2026-12-07

内嵌上游 `cli-team-console` **0.14.0**。

### 变更

- **跟进上游 0.14.0。** 内嵌的 MCP server、控制台 UI、技能包与图标均从上游 0.14.0 重新构建，仍为逐字节副本（仅 `src/ui/bridge.ts` 被替换）。
- **`team_host_review_approval` 进入桥接集，`team_approve` 退出。** 上游把审批拆成两半：面向面板的决定回放（`team_approve`、`team_approve_batch`，服务端固定 `actor: "user"`）与面向模型的宿主一审（`team_host_review_approval`，受服务端栅栏约束）。若继续桥接前者，模型就能以用户身份批准自己的请求，绕过上游本次新增的栅栏，因此它不再出现在默认白名单中。工具数量仍为 11 个。
- **产物变大。** 上游新增审批控制面、能力矩阵与同 CLI 并发支持后，`lib/server.mjs` 从 263 KiB 增至 300 KiB，`dist/app.js` 从 251 KiB 增至 266 KiB，`dist/app.css` 则从 105 KiB 降至 98 KiB。
- **并发宿主降级为只读，而非争抢。** 上游新增单写入者锁，同一数据目录上的第二个活跃进程现在会降级为只读，不再争抢任务存储。README 的已知限制已同步说明。

### 文档

- 中英 README 补充审批边界说明：Agent 可代放行什么（工作区内低风险）、只能驳回或升级什么（高危与工作区外），以及服务端会拒绝宿主对后者的 `allow`。
- 更新已知限制章节中引用的产物体积。

## 0.13.0 — 2026-12-07

内嵌上游 `cli-team-console` **0.13.0**。

### 变更

- **跟进上游 0.13.0。** 内嵌的 MCP server、控制台 UI、技能包与图标均从上游 0.13.0 重新构建，仍为逐字节副本（仅 `src/ui/bridge.ts` 被替换）。
- **桥接工具集跟随上游。** `team_provider_probe` 与 `team_provider_check_updates` 加入，面向模型的工具共 11 个。
- **产物更小。** 上游移除可视化会议模块后，`dist/app.js` 降至 251 KiB、`dist/app.css` 降至 105 KiB、`lib/server.mjs` 降至 263 KiB。
- **缺失工具不再拖垮激活。** 运行中的 server 未提供的工具会被跳过并告警，而不是让插件激活失败。

### 移除

- **会议工具。** 上游移除了可视化会议模块，因此 `team_meeting_list` 与 `team_meeting_detail` 不再存在。二者的条目已从桥接白名单中删除；本机已有的 `meetings/` 目录保持不动，但不再被读取。

### 文档

- 新增中文 README（`README.zh.md`），与英文版并列。
- 从两份语言文件与 README 中移除会议相关措辞。
- 修正 README 中重复的「环境要求」章节与过时的 tarball 文件名。

## 0.12.1 — 2026-12-07

内嵌上游 `cli-team-console` **0.12.1**。

### 新增

- **默认拒绝的仓库策略。** 只跟踪发布必需的文件；个人笔记、密钥、测试与决策记录一律不进 git。
- **许可证识别。** `LICENSE` 存放 GNU GPL v3 逐字全文，使工具报告 `GPL-3.0` 而非 `NOASSERTION`。
- **中文 README** 与发布 tag。

### 变更

- **许可证纠正为 GPL-3.0-only。** 早期构建以内嵌 GPL-3.0-only 上游代码却按 MIT 发布。现在整个作品使用单一许可证。
- **版本与上游解耦。** `dist/build.json` 分别记录内嵌 server 版本与本包版本，插件侧的修复不再被迫等待上游发版。
- **构建时间戳仅在产物变化时更新**，`npm pack` 不再弄脏仓库。

### 修复

- **工具侧的模型发现。** 未安装的 CLI 在工具输出中仍报「未在已知配置或缓存中发现模型」，而面板已显示「CLI 未安装」。现在两处一致。

## 0.12.0 — 2026-12-06

首个 DeepSeek Harness 版本。内嵌上游 `cli-team-console` **0.12.1**。

### 新增

- 四个面板入口：左侧边栏图标、右侧边栏卡片、会话 View 标签、插件页标签。
- 11 个面向模型的工具，经同源 HTTP 桥接。
- `$DSH_HOME/cli-team-console` 下的独立数据目录。
