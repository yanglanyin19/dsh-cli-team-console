# 更新日志

[English](CHANGELOG.md) | 中文

本包所有值得记录的变更都写在这里。本包版本独立于上游 `cli-team-console` 项目，每次发布所内嵌的上游版本一并列出。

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
