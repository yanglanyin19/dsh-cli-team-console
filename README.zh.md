# dsh-cli-team-console

[English](README.md) | 中文

一个 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件：把本机已安装的编程 CLI 组成一支可以在一块面板里指挥的团队。

主控 Agent 保持当前对话。插件负责启动、监督并汇总外部 CLI 会话——Claude Code、Codex、CodeBuddy、QwenCode、豆包 CLI、Kimi Code、Step Code、OpenCode、Antigravity 与 Qoder CLI——各自独立运行。

## 提供什么

- **三个入口**，指向同一个控制台：
  - **左侧边栏** —— 与「插件」「插件市场」并列的面板图标；点选后控制台作为主面板打开。
  - **右侧边栏** —— 「开始」页上的一张卡片；点选后在对话右侧打开控制台。
  - **插件页** —— 一个 `CLI 团队控制台` 标签页，插件的发现入口。
- **11 个面向模型的工具**，Agent 可以直接派发与监督任务，无需你在多个窗口间复制输出。
- **独立数据目录**，与其它宿主互不干扰同一份任务存储。

## 环境要求

- **DeepSeek Harness 0.2.3-alpha.4 或更新版本。** 本构建基于该版本的 Client slot 契约：面板注册进插件页的 `plugins.tab` 列表 slot。DSH 0.2.2 及更早版本用的是 `settings.plugins.tab`，因此本版本在那些版本上不会出现。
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
dsh plugin --profile <你的 profile> add ./dsh-cli-team-console-0.13.0.tgz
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

`team_snapshot`、`team_task_detail`、`team_delegate`、`team_wait`、`team_send`、`team_cancel`、`team_approve`、`team_provider_models`、`team_skill_catalog`、`team_provider_probe`、`team_provider_check_updates`。

完整目录仍可在面板内访问。若把所有工具都桥接过去，每个请求都会背上庞大的 schema 前缀，而这些操作面板已经覆盖；因此默认只桥接 Agent 真正会驱动的派发流程，需要更多时用 `tools` 键扩展。

运行中的 MCP server 未提供的工具会被跳过并告警，而不是让插件激活失败——因此上游移除某个工具不会拖垮面板。

## 技能

包内在 `skills/` 下附带 `cli-team` 技能，MCP server 从自己的包根读取它。它教会 Agent 派发流程：先取快照、把工作拆成可独立验证的任务、写任务优先使用隔离的 Git worktree、绝不读取凭证、绝不代替用户批准 CLI 的权限请求。

## 安全边界

- 插件**绝不**读取或打印 API Key、OAuth Token 或登录缓存。
- 插件**绝不**自行批准 CLI 的权限提示；审批始终由你在面板中完成。
- 插件**不会**自动提交、推送、合并或删除 worktree。
- 写任务默认使用隔离的 Git worktree；非 Git 目录则串行执行。
- 面板与其 JSON 桥接服务于 Harness 自身源。桥接拒绝缺少 `x-cli-team-console` 头的请求，因此跨站表单提交无法触达工具。

## 开发

本包内嵌上游 `cli-team-console` MCP server 的构建产物，并将其 UI 编译到 DSH 专用的宿主桥接上。

```sh
npm install
npm run build     # 读取 ../dist/server.mjs 与 ../src/ui，写出 lib/ 与 dist/
npm run verify    # 清单、导出、语言文件、图标与产物校验
```

`scripts/build.mjs` 是唯一读取上游源码的地方。构建把上游的 `src/ui/bridge.js` 别名到 `src/client/bridge.ts`——后者走插件自己的 HTTP 桥接，而不是 DSH 不提供的 MCP Apps `postMessage` 协议。上游源码从不被修改。

### 本包改动了上游多少

上游是**原样采用**的，只替换了一个模块，且仅因 DSH 无法提供上游所期望的宿主：

| 输入 | 处理方式 |
|---|---|
| `dist/server.mjs`（MCP server） | 逐字节复制为 `lib/server.mjs` |
| `skills/**` | 原样复制 |
| `assets/icons/**` | 原样复制 |
| `src/ui/**` | 原样编译，**唯独** `src/ui/bridge.ts` 例外 |
| `src/ui/bridge.ts` | 构建时替换为 `src/client/bridge.ts`——上游走 MCP Apps `postMessage`，DSH 没有这种宿主，因此本包改用同源 HTTP 桥接 |

控制台的其余部分——任务流画布、会话面板、设置——都是上游代码，通过那一个被替换的模块与宿主通信。

### 版本策略

本包的版本**独立于**上游 `cli-team-console`。上游变动很少，插件侧的修复不应被迫等待一次上游发版。

`dist/build.json` 把两条版本线分开记录：`version` 是内嵌 server 的版本（MCP server 会读取它向宿主上报自身版本）；`pluginVersion` 是产出这些产物的本包版本。若 `pluginVersion` 与 `package.json` 不一致，`npm run verify` 会失败，因此升版本号后必须重新构建才能发布。

## 已知限制

- **面板是内嵌文档，不是 React 重写。** 控制台是约 250 KiB 专门编写的 DOM 与 SVG 画布代码；面板内嵌这份已发布的文档，并在其外围报告连接状态。因此它在框内不继承 DSH 的主题令牌。文档跟随系统浅色/深色偏好与自身的界面设置。
- **工具 schema 是转发的，不是翻译的。** 工具注册表支持的 JSON Schema 子集之外的键会在注册前被丢弃，因此若某个工具的输入 schema 依赖不受支持的关键字，其表单可能比 MCP server 声明的更窄。
- **每个 Harness 一个 server 进程。** 插件自行启动 MCP server；再加一个指向同一数据目录的条目会争抢同一份任务存储。
- **模型发现只报告本机实际存在的东西。** 每个 provider 的模型列表来自该 CLI 自己的配置文件，以及（在支持的情况下）实时的 `--list-models` 命令。未安装的 CLI 没有可读取的模型；插件会显式标注这种情况（`notInstalled: true` 加一句「CLI 未安装」），而不是沿用上游那句读起来像发现功能坏了的「未在已知配置或缓存中发现模型」。安装并登录该 CLI 后其模型就会出现。

## 许可证

**GNU General Public License v3.0 only**（`GPL-3.0-only`）。见 [LICENSE](LICENSE)。

本包再分发 `cli-team-console` 项目，该项目本身是 GPL-3.0-only：`lib/server.mjs` 是其 MCP server 构建产物的逐字节副本，`dist/app.*` 是其控制台 UI 针对本包 DSH 桥接编译的结果。因此这些文件同样是 GPL-3.0-only，本包自身代码也以相同条款发布，使整个作品保持单一许可证。

安装前值得了解的影响：

- 以任何目的运行都是允许的，包括在公司内使用。
- **再分发**它或其修改版，你必须传递同样的自由，并以 GPL-3.0 提供对应源码。不允许将其嵌入闭源产品。
- 它链接到以 MIT 许可的 DeepSeek Harness。MIT 与 GPL-3.0 兼容，因此组合可以分发，但组合作品受 GPL-3.0 约束。

对应源码：[cli-team-console](https://github.com/yanglanyin19/cli-team-console)。完整的组件清单与内嵌产物对应的上游版本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
