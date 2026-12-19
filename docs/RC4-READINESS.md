# DSH 0.3.0-rc.4 升级准备（rc.1 → rc.4）

检查日期：2026-12-20。基线：本机安装的 DSH `0.3.0-rc.1` 与仓库 `dsh-privacy-mode` 0.11.6。
目标：`deepseek-ai/deepseek-harness` 的 `dsh-v0.3.0-rc.4`（2026-12-17 发布）。
**本机 DSH 仍是 rc.1，未安装 rc.4；以下是基于官方发布说明、升级指南与 rc.1/rc.4 源码树的静态核对。**

## 一、rc.4 之前（rc.1 → rc.4）改了什么

三个版本的官方发布说明（GitHub Release）：

- **rc.2**（2026-12-14）
  - 新增：Computer Use（`cua`）可在插件页的「内置插件配置」开启（`ui-cua.enabled`，默认关）；新增 `cua-mcp` profile 模板。
  - 修复：npm 发布的 CUA 辅助程序签名；旧 profile 里已弃用的 `agents` 启动配置不再导致启动失败；会话面板展开行为。
- **rc.3**（2026-12-16）
  - **Computer Use 默认启用**（`ui-cua.enabled` 默认 `true`），投屏预览加虚拟指针；技能与引导调整。
  - 修复：**聊天模式在启用插件时会带入非预期工具** → 内置 `chat` 预设现在只保留 `web_search`、`web_fetch`，并省略工作目录提示；Windows CUA 按键/鼠标释放、截图窗口判定修复。
  - 其他：供应商库整体小版本升级（cordis 4.2.1、cosmokit 1.10.1、element 0.3.2、hmr 1.2.1、http 1.6.2、loader 1.2.1、schemastery 3.20.1、timer 1.3.1 等）。
- **rc.4**（2026-12-17）
  - 仅一项：Bash 工具的参数兼容性，`description` 可省略直接执行命令。

GitHub compare `dsh-v0.3.0-rc.1...dsh-v0.3.0-rc.4`：170 个提交。代码移动集中在 Computer Use：
`packages/experimental/{cua,cua-macos,cua-windows,cua-animations,app-cast,cua-bundle,cua-mcp,…}` → `packages/computer-use/*`，
`frame-forwarding` → `packages/shared-texture/frame-forwarding`；旧 `@deepseek-ai/dsh-cua-bundle` 移除。

## 二、官方升级指南（rc.1 → rc.4 全部 5 篇，位于 rc.4 源码树）

| 目录（描述从该版本升到下一个） | 主题 | 对本插件 |
|---|---|---|
| `v0.3.0-rc.1/cua-bundle-retired` | CUA 从可选 bundle 移入内置插件配置 `ui-cua.enabled`；旧 `@deepseek-ai/dsh-cua-bundle` 移除 | 不适用：本插件与预设未引用 CUA 包 |
| `v0.3.0-rc.2/chat-tools` | 内置 `chat` 预设只给网页搜索/抓取，省略工作目录提示 | 不适用：只改内置 `chat`；本插件用自带的 `privacy-normal` / `privacy-private` |
| `v0.3.0-rc.2/computer-use-skill` | CUA 默认提供 `computer-use` skill | 不适用：无同名 skill、未启用 CUA 配置 |
| `v0.3.0-rc.2/cua-default-enabled` | `ui-cua.enabled` 默认 `true`，未显式关闭的配置会加载 CUA 工具与预览 | 需知晓：CUA 是内置插件，不是本插件管理的隐私 bundle；如不想加载需在 profile 设 `ui-cua.enabled: false` |
| `v0.3.0-rc.2/cua-native-cleanup` | 源码构建清理旧 `packages/experimental` 产物 | 不适用 |

`v0.3.0-rc.3/` 下无新增指南。

## 三、逐面核对（rc.1 vs rc.4 源码）

| 本插件依赖 | rc.4 状态 | 结论 |
|---|---|---|
| `pluginManager`：`listBundles` / `setBundleEnabled` / `installBundle` / `removeBundle`（含本插件对实例方法的包装） | `packages/boot/plugin-manager` **源码零改动**（仅 README/package.json） | 兼容 |
| `workspaceRegistry`：`list` / `get` / `archivedSessionIds` / `archiveSession` / `unarchiveSession` / `readSessionHeader` / `detachSession` | `packages/workspace` **源码零改动**（仅 README/package.json） | 兼容 |
| `session/created` 事件、会话头 `parentSession` / `origin`、`sessionQuery.readTitleSnapshots` | `packages/session`、`session-query` 相关实现无功能改动（`session-projection*`、`working-directory` 仅注释）；api-catalog 仍含 `session/created`、`readTitleSnapshots` | 兼容 |
| `tools.register`（`privacy_mode` 工具） | `packages/core/tools/src/contracts.ts` 仅注释改动；api-catalog 仍有 `tools.register` | 兼容 |
| `core/tool-registry-native` | rc.4 **新增可选 `config.allow`**（按名称过滤工具）；省略时行为与 rc.1 相同，仅内置 `chat` 预设设置 `allow: [web_search, web_fetch]` | 本插件预设不含该行且非 chat，兼容；注意 rc.4 的 chat 会话里 `privacy_mode` 等工具不可见（rc.4 设计如此） |
| `core/agent-loop` | 旧 `agents` 配置改为忽略并告警（原为启动失败） | 无影响 |
| 客户端 slots：`sidebar.workspaces`、`sidebar.footer.action`、`conversation.input.left`、`settings.section`、`shell.overlay` | rc.4 `slot-catalog.ts` 五个全部仍存在（移除项均为 CUA 旧 key） | 兼容 |
| `sidebar.workspaces` 行 DOM `data-row-key`、`ui-workspace` / `ui-sidebar` / `ui-conversation` / `ui-settings` 槽契约 | 这些包在 rc.4 仅 README/package.json 或注释改动；`ui-plugin-manager` 新增 `plugins.item.control` 槽与 `openItem` 属新增能力 | 兼容（本插件未用 `plugins.*` 槽） |
| 预设行清单（`cordis.patch.yml` 中 `privacy-normal` / `privacy-private` 的 24 行） | rc.4 `packages/bundle/web-app/presets/standard.patch.yml` 未改；仅 `chat.patch.yml`（web-app 与 sdk-preset）改动。用 rc.4 standard 跑 `scripts/check-presets.mjs`：**PASS，both presets match standard (24 rows)** | 无需改预设 |
| `engines.dsh` | `>=0.3.0-rc.1 <0.4.0`；semver 实测 `0.3.0-rc.4` → **true**，`0.4.0` → false | 保留，不需放宽 |
| 供应商库升级（cordis 4.2.1 / hmr / http / loader 等） | rc.4 自带；升级指南未列出本插件所用 API 的破坏性变化 | 静态无阻断；**需在真正装上 rc.4 后做一次运行期验证** |

本次 rc.1→rc.4 的 20 个非文档/测试源码改动里，与本插件界面/服务相关的只有 `tool-registry-native`、`agent-loop`、`ui-plugin-manager` 三处为功能性改动（见上），其余为注释或 CUA 专属。

## 四、rc.4 准备结论与升级后的验证清单

1. **无需改代码/预设即可安装 rc.4**（基于源码核对）；本版本只做文档与兼容性记录，版本号补丁位 +1。
2. 升级到 rc.4 重启后按顺序验证：
   - `privacy_mode {action:"status"}` 返回 `mode`、`rootSession`、`privateSessions` 等字段；
   - 常规模式侧边栏 ROOT 行可见；`#dsh-privacy-mode-row-filter` 不含 `session:<rootSession>`；
   - 进/出隐私模式各一次：私有 bundle 卸载进 vault、返回重装，审计 `boot problems=0`；
   - 预设漂移检查（`scripts/check-presets.mjs --standard <rc4 安装的 standard.patch.yml>`，本次已用 rc.4 源码版 PASS）；
   - 引擎自检 113/113、客户端矩阵、TOTP 9/9；
   - 若出现插件被拒载，先看启动日志中 `dsh: skipping profile bundle "dsh-privacy-mode"` 的原因，再决定是否放宽 `engines.dsh`（不要用版本豁免代替修复）。
3. 行为注意：
   - rc.4 起 CUA 默认启用，会额外加载 `cua` 工具；它不属于本插件的隐私 bundle，NORMAL/PRIVATE 都会加载，除非用户在 profile 关闭 `ui-cua.enabled`；
   - rc.4 的 `chat` 预设只允许 `web_search`、`web_fetch`，在 `chat` 会话中 `privacy_mode` 工具不会被暴露；本插件的隐私预设继承 `standard` 工具集，不受影响。

## 五、未验证项

- 未安装 rc.4 做运行期冒烟；以上为发布说明 + 官方升级指南 + rc.1/rc.4 源码/目录/catalog 对照 + rc.4 `standard.patch.yml` 漂移检查。
- cordis 4.2.1 等供应商升级的运行时细节未逐包审计（官方升级指南未列相关破坏性变更）。
