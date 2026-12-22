# dsh-cli-team-console

[English](README.md) | 中文

一个 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件：把本机已安装的编程 CLI 组成一支可以在一块面板里指挥的团队。

主控 Agent 保持当前对话。插件负责启动、监督并汇总外部 CLI 会话——Claude Code、Codex、CodeBuddy、QwenCode、豆包 CLI、Kimi Code、Step Code、OpenCode、Antigravity 与 Qoder CLI——各自独立运行。

## 提供什么

- **三个入口**，指向同一个控制台：
  - **左侧边栏** —— 与「插件」「插件市场」并列的面板图标；点选后控制台作为主面板打开。
  - **右侧边栏** —— 「开始」页上的一张卡片；点选后在对话右侧打开控制台。
  - **插件页** —— 一个 `CLI 团队控制台` 标签页，插件的发现入口。
- **11 个面向模型的工具**，Agent 可以直接派发与监督任务，无需你在多个窗口间复制输出；另有一道宿主侧的一审，最终决定权仍在你手上。
- **独立数据目录**，与其它宿主互不干扰同一份任务存储。

## 环境要求

- **DeepSeek Harness 0.3.0-rc.1 或更新版本。** 本构建基于该版本的 Client slot 契约（`plugins.tab`）与 webServer 准入（命名路由默认需要认证；面板路由声明 `anonymous`）。
- 运行 Harness 的机器上需要 Node.js >= 22。
- 本机至少安装一个受支持的编程 CLI（Claude Code、Codex、CodeBuddy、QwenCode、豆包 CLI、Kimi Code、Step Code、OpenCode、Antigravity 或 Qoder CLI）。

## 安装

### 从 registry 安装

```sh
dsh plugin --profile <你的 profile> add dsh-cli-team-console
```

### 从 tarball 安装

```sh
npm pack
dsh plugin --profile <你的 profile> add ./dsh-cli-team-console-0.24.0.tgz
```

### 从本地目录安装

```sh
dsh plugin --profile <你的 profile> add <本包的绝对路径>
```

包内声明了 `dsh.bundle.patch`，因此 `dsh plugin add` 会把它追加进 `dsh.profile.bundles`，profile 在启动时合并该 patch，无需手工编辑 profile 文件。

若要手动安装而不走 CLI，在 profile 自己的 `cordis.patch.yml` 中加一行：

```yaml
- insert:
    - id: cli-team-console
      name: 'dsh-cli-team-console'
```

安装后重启 Harness（或把插件关闭再启用一次）。

## 配置

插件行在 `cordis.patch.yml` 的 `config` 下接受以下键，全部可选。

| 键 | 默认值 | 含义 |
|---|---|---|
| `serverPath` | 本包的 `lib/server.mjs` | MCP server 入口的绝对路径。 |
| `nodePath` | 运行 Harness 的 Node | 用于启动 server 的 Node（>= 22）。当 Harness 跑在更旧的 Node 上时设置它。 |
| `dataDir` | `$DSH_HOME/cli-team-console` | 配置、任务与 worktree。请与其它宿主的数据目录分开。 |
| `toolCallTimeoutMs` | `120000` | 单个 MCP 工具调用的超时。 |
| `startupTimeoutMs` | `60000` | MCP 握手与首次工具发现的预算。 |
| `tools` | 核心派发集 | 桥接到模型工具列表上的 MCP 工具。 |

## 暴露给模型的工具

`team_snapshot`、`team_task_detail`、`team_delegate`、`team_wait`、`team_send`、`team_cancel`、`team_host_review_approval`、`team_provider_models`、`team_skill_catalog`、`team_provider_probe`、`team_provider_check_updates`。

完整目录仍可在面板内访问。若把所有工具都桥接过去，每个请求都会背上庞大的 schema 前缀，而这些操作面板已经覆盖；因此默认只桥接 Agent 真正会驱动的派发流程，需要更多时用 `tools` 键扩展。

上游 0.23 已将 `team_provider_check_updates` 标记为弃用，推荐改用 `team_provider_probe(checkUpdate: true)`。两者都保持桥接：面板已经使用 `team_provider_probe`，旧名字保留用于兼容。

`team_approve` 与 `team_approve_batch` **默认不桥接**，这是刻意的。上游把二者标为 app-only，并在服务端把 `actor` 固定为 `"user"`，因为它们回放的是用户已经在控制台做出的决定。桥接其中任何一个，都等于把用户的权限交给模型，让它清空自己的审批队列——这正是上游高危栅栏要拦住的越权。`team_host_review_approval` 才是模型在这一侧的职责：它可以放行工作区内的低风险操作、可以驳回任何请求，但对高危请求服务端拒绝宿主的 `allow`，强制转交给你。

运行中的 MCP server 未提供的工具会被跳过并告警，而不是让插件激活失败——因此上游移除某个工具不会拖垮面板。

## 审批

CLI 请求权限时任务会停在 `waiting_approval`。由你在面板中决定；除非你授权，Agent 不替你决定任何事。

Agent 可以先用 `team_host_review_approval` 做一审：服务端先定级，并在把任何内容写回 CLI 之前，先落盘一条审计记录到 `<dataDir>/audit/approvals.jsonl`：

| 风险 | Agent 可执行 | 结果 |
|---|---|---|
| 低危 —— 工作区内读取、构建、测试、编辑 | allow、deny 或 escalate | 直接放行或拒绝 |
| 高危 —— 工作区外路径、`git push`、改写历史、`rm -rf`、全局安装、凭证 | **只能** deny 或 escalate | `allow` 会被服务端拒绝并记为拦截 |

无法识别出明确命令的请求，以及走 stdin 通道、没有可检视内容的请求，一律按高危处理。多个请求排队时面板以堆叠方式展示，`team_approve_batch` 可一次清空整批——它先校验面板上显示的批次摘要，因此过期的确认无法批准你没见过的请求。

## 技能

包内在 `skills/` 下附带 `cli-team` 技能，MCP server 从自己的包根读取它。它教会 Agent 派发流程：先取快照、把工作拆成可独立验证的任务、写任务优先使用隔离的 Git worktree、绝不读取凭证、绝不代替用户放行高危请求——遇到高危应升级给你。

控制台的**对话**标签页还能同时汇总多个来源的技能——本包内置的、你配置的受信目录、宿主 Agent 的技能，以及目标 CLI 的全局技能。所有来源**默认全不勾选**，你不勾选就不会有任何技能被注入对话轮次。读取全局目录严格限定 `<skills-root>/<single-subdir>/SKILL.md` 子路径；symlink 逃逸与同级的配置、凭证文件一律拒绝。

## 对话标签页

除了派发任务，面板还有一个**对话**标签页，直接与单个 CLI 交谈——走的是与派发相同的任务管理与适配层，而不是第二套代码路径。它在轮次之间保持一个 ACP 会话热复用：只要基线（`cwd`、profile、模式、模型、思考强度、技能、附加目录）不变就复用既有子进程，任一基线变化则销毁旧进程重建。单轮的模型、思考强度、上下文窗口、技能或模式覆写只作用于该轮，未知模型会被硬拒绝而不是静默替换。切换 `cwd` 会新开会话，并提供带入摘要的选项。

每一轮都带 `generation` 世代号，因此被取消或超时的轮次迟到的 `session/update` 或权限请求会被丢弃，不会串进下一轮。`team_chat_close`（或空闲超时、服务端退出）会回收该进程。

对话标签页还会以**只读**方式列出宿主自身配置里的 MCP server。只读取白名单内的配置文件；路径输出时剥离用户名，query 与密码一律替换为 `<REDACTED>`。不执行也不写入任何内容。

## 安全边界

- 插件**绝不**读取或打印 API Key、OAuth Token 或登录缓存。
- 插件**绝不**自行放行高危的 CLI 权限提示。工作区内的低风险请求可由 Agent 代你放行；超出这条边界的一律由服务端拒绝，即使 Agent 尝试放行也会被拦截并转交给你。
- 每一条审批决定都在送达 CLI 之前先写入审计日志；写盘失败则决定不予下发。
- 对话标签页中的 MCP server 列表是**只读且脱敏**的：只读取白名单配置文件，路径剥离用户名，query 与密码变为 `<REDACTED>`。这些文件中的任何内容都不会被执行。
- 插件**不会**自动提交、推送、合并或删除 worktree。
- 写任务默认使用隔离的 Git worktree；非 Git 目录则串行执行。
- 面板与其 JSON 桥接服务于 Harness 自身源。桥接拒绝缺少 `x-cli-team-console` 头的请求，因此跨站表单提交无法触达工具。

## 开发

本包内嵌上游 `cli-team-console` MCP server 的构建产物，并将其 UI 编译到 DSH 专用的宿主桥接上。

```sh
npm install
npm run build     # 读取 ../dist/server.mjs 与 ../src/ui，写出 lib/ 与 dist/（含 splitting chunk）
npm run verify    # 清单、导出、语言文件、图标与产物校验
```

`scripts/build.mjs` 是唯一读取上游源码的地方。构建把上游的 `src/ui/bridge.js` 别名到 `src/client/bridge.ts`——后者走插件自己的 HTTP 桥接，而不是 DSH 不提供的 MCP Apps `postMessage` 协议。上游源码从不被修改。

### 本包改动了上游多少

上游是**原样采用**的，只替换了一个模块，且仅因 DSH 无法提供上游所期望的宿主：

| 输入 | 处理方式 |
|---|---|
| `dist/server.mjs`（MCP server） | 逐字节复制为 `lib/server.mjs`，连同其哈希化 splitting chunk |
| `skills/**` | 原样复制 |
| `assets/icons/**` | 原样复制 |
| `src/ui/**` | 原样编译，**唯独** `src/ui/bridge.ts` 例外 |
| `src/ui/bridge.ts` | 构建时替换为 `src/client/bridge.ts`——上游走 MCP Apps `postMessage`，DSH 没有这种宿主，因此本包改用同源 HTTP 桥接 |

控制台的其余部分——任务流画布、会话面板、设置——都是上游代码，通过那一个被替换的模块与宿主通信。

### 版本策略

本包的版本号跟随所内嵌的上游 `cli-team-console` 发布：0.24.0 内嵌上游 0.24.0。插件侧修复若不需要上游改动，则在当前发布上递增补丁号，不必等待上游发版。

`dist/build.json` 把两条版本线分开记录：`version` 是内嵌 server 的版本（MCP server 会读取它向宿主上报自身版本）；`pluginVersion` 是产出这些产物的本包版本。若 `pluginVersion` 与 `package.json` 不一致，`npm run verify` 会失败，因此升版本号后必须重新构建才能发布。

## 已知限制

- **面板是内嵌文档，不是 React 重写。** 控制台是约 374 KiB 专门编写的 DOM 与 SVG 画布代码；面板内嵌这份已发布的文档，并在其外围报告连接状态。因此它在框内不继承 DSH 的主题令牌。文档跟随系统浅色/深色偏好与自身的界面设置。
- **工具 schema 是转发的，不是翻译的。** 工具注册表支持的 JSON Schema 子集之外的键会在注册前被丢弃，因此若某个工具的输入 schema 依赖不受支持的关键字，其表单可能比 MCP server 声明的更窄。
- **每个数据目录只有一个可写 server 进程。** 插件自行启动 MCP server。若第二个活跃进程指向同一 `dataDir`，它会通过 `writer.lock.json` 感知到前者并降级为只读，而不是争抢任务存储——因此它会拒绝派发，但仍能看到共享状态。
- **模型发现只报告本机实际存在的东西。** 每个 provider 的模型列表来自该 CLI 自己的配置文件，以及（在支持的情况下）实时的 `--list-models` 命令。未安装的 CLI 没有可读取的模型；插件会显式标注这种情况（`notInstalled: true` 加一句「CLI 未安装」），而不是沿用上游那句读起来像发现功能坏了的「未在已知配置或缓存中发现模型」。安装并登录该 CLI 后其模型就会出现。

## 许可证

**GNU General Public License v3.0 only**（`GPL-3.0-only`）。见 [LICENSE](LICENSE)。

本包再分发 `cli-team-console` 项目，该项目本身是 GPL-3.0-only：`lib/server.mjs` 是其 MCP server 构建产物的逐字节副本，`dist/app.*` 是其控制台 UI 针对本包 DSH 桥接编译的结果。因此这些文件同样是 GPL-3.0-only，本包自身代码也以相同条款发布，使整个作品保持单一许可证。

安装前值得了解的影响：

- 以任何目的运行都是允许的，包括在公司内使用。
- **再分发**它或其修改版，你必须传递同样的自由，并以 GPL-3.0 提供对应源码。不允许将其嵌入闭源产品。
- 它链接到以 MIT 许可的 DeepSeek Harness。MIT 与 GPL-3.0 兼容，因此组合可以分发，但组合作品受 GPL-3.0 约束。

对应源码：[cli-team-console](https://github.com/yanglanyin19/cli-team-console)。完整的组件清单与内嵌产物对应的上游版本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
