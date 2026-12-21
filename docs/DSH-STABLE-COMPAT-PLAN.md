# DSH「正式版」兼容范围与开发计划（只支持正式版）

**2026-12-21 口径更新（用户决定）**：尝试支持的**起点改为 `0.2.2-rc.2`**，一直到最新；**只对正式版（桌面 stable 渠道构建）进行测试并声明支持**，其余版本（0.2.2-rc.2/rc.3/rc.4、alpha、develop/nightly 等）**可能可以支持但未测试**。
源码树抽查：`0.2.2-rc.2`、`rc.3`、`rc.4` 均已有 plugin-manager / workspace / slot-catalog / standard 预设，且都是 `tool-office`（无 `tool-document`）→ 与 `0.2.2-rc.5` 同属 **legacy 代际**，兼容层下限按 `0.2.2-rc.2` 设计。正式版（stable 目录实测）仍为：`0.2.2-rc.5`、`0.3.0-rc.1`–`rc.4`。

日期：2026-12-21。上一版可研（`DSH-ALL-VERSIONS-FEASIBILITY.md`）按全部 51 个 tag 评估；本文按收窄口径：**只支持用户多的正式版（desktop stable 渠道），测试版暂不支持；从 0.2.2-rc.2 起尝试支持到最新。**
本机现装 DSH `0.3.0-rc.1`（desktop，`app-update.yml` 的 channel 为 `stable`），插件 0.11.8。

## 一、哪些算 DSH「正式版」

DSH 的版本号即使带 `-rc` 也可以发布到桌面正式渠道；决定是否正式版的是**发布渠道**，不是 tag 后缀（官方升级指南 `desktop-stable-channel` / `desktop-channel-convergence` / `desktop-three-channels`：stable=正式版，develop=开发版，nightly=每日构建；官网只发布内置 `channel: stable` 的构建）。

证据（2026-12-21 实测官方下载源）：

1. `https://download.deepseek.com/dsh-desk/feeds/win-x64/stable.yml` → `version: 0.3.0-rc.4`，`releaseDate: 2026-12-17T12:00:43.452Z`，`stagingPercentage: 100`。
2. 本机 `resources/app-update.yml`：`url: https://download.deepseek.com/dsh-desk/feeds/win-x64/`、`channel: stable`；`resources/app/package.json`：`dshDesktopUpdateChannel: stable`、version `0.3.0-rc.1`。
3. 对全部 51 个 `dsh-v*` 版本逐个 `HEAD` 探测正式版二进制
   `https://download.deepseek.com/dsh-desk/bin/win-x64/stable/deepseek-harness-<version>-win-x64.exe`：
   **只有 5 个返回 200**，其余（含 0.2.2-rc.1–rc.4、0.2.3-alpha.*、0.3.0-alpha.1、全部 0.1.x、0.2.1-rc.5）均 404。

| 正式版（stable） | 日期 | 安装包大小 (win-x64) |
|---|---|---|
| **0.2.2-rc.5**（目前可确认的最早正式版） | 2026-11-18 | 299,594,368 |
| **0.3.0-rc.1** | 2026-12-12 | 311,474,648 |
| **0.3.0-rc.2** | 2026-12-14 | 312,603,688 |
| **0.3.0-rc.3** | 2026-12-16 | 312,768,240 |
| **0.3.0-rc.4**（当前 stable 最新） | 2026-12-17 | 312,770,288 |

结论：**正式版范围 = 这 5 个版本**；`0.2.3-alpha.*`、`0.3.0-alpha.1` 等为测试版，按要求暂不支持。最早正式版 0.2.2-rc.5（11-18）与本插件最初公开发布（v0.2.0，11-20/21）时间吻合。
（0.2.2-rc.5 之前是否有更早的正式版二进制：官方 stable 目录下 404；迁移指南显示正式渠道由 `latest` 更名而来，更早的 latest 安装包是否可公开下载未找到证据。若后续确认有更早正式版，再下探。）

## 二、这 5 个正式版的兼容现状

| 版本 | 当前插件 0.11.8 状态 | 依据 |
|---|---|---|
| 0.3.0-rc.1 | **已支持（运行期基线）** | 本机安装运行；引擎 113/113、客户端矩阵、TOTP 9/9、实机 ROOT/切换/vault 流程验证 |
| 0.3.0-rc.2 | 静态通过、待运行期烟测 | rc.1→rc.4 源码/指南/预设核对（`RC4-READINESS.md`） |
| 0.3.0-rc.3 | 静态通过、待运行期烟测 | 同上 |
| 0.3.0-rc.4 | 静态通过、待运行期烟测（当前 stable 最新） | 同上；rc.4 standard 预设漂移检查 PASS |
| **0.2.2-rc.5** | **未支持，需要单独兼容层** | 见下节：它与 rc.1 之间是一次大型破坏性升级，且我们的预设行在该版不存在 |

因此「从最早正式版支持到现在」= 需要攻克 **0.2.2-rc.5 → 0.3.0-rc.1** 这一个跨大版本的兼容边界（rc.1→rc.4 已验证/静态通过）。

## 三、0.2.2-rc.5 的差距（rc.1 发布说明「其他变更」+ 源码树对比）

`dsh-v0.3.0-rc.1` 的 Release 说明明确写明"汇总了自 v0.2.2-rc.5 以来的主要变更"，其中与插件开发直接相关的破坏性/行为变更：

1. **Cordis 上游升至 4.0.0-rc.12** 并适配 Loader/Include API、YAML 解析与配置校验；`ctx.emit()` 改为执行全部监听器后聚合抛错；HMR 只读已求值模块。
   → 本插件 0.2.2-rc.5 上用的是旧 Cordis；`ctx.effect / ctx.on / ctx.get / inject / !!js 表达式` 的语义需实机确认。
2. **同名插件加载规则**：按 Bundle 配置声明的依赖路径加载。→ 预设行引用 `@deepseek-ai/dsh-*` 的解析在 rc.5 与 rc.1 不同。
3. **移除 `agent-loop` 工厂方法和声明式 `agents` 配置**，统一经 `ctx.agents` 创建/恢复 Agent。
4. **Session 职责拆分**：生命周期/数据状态/前端投影调整，弃用 `Session.create` 等接口。
5. **工具扩展接口调整**：从"原工具执行器"改为可组合的 Native/PTC 注册表。rc.5 的 `tools.register(definition, options)` 签名与 rc.1 的 `register(tool)`、ToolDefinition 校验不完全相同；`privacy_mode` 工具（`parameters`/`output.render`）需逐版验证/适配。
6. **前端插件产物标准化**：样式由框架挂载时安装；Web 插件启用按包 JS/样式隔离，**依赖旧插槽 DOM 层级的选择器需要更新**，全局 Hook 也有变化。
   → 本插件客户端大量依赖：`slots.inject/register`、`sidebar.workspaces` 整表替换、底部/输入区/设置页/overlay 槽，以及**行过滤样式 `#dsh-privacy-mode-row-filter`（`[data-row-key="session:…"]` / `workspace:…` 选择器）**、UI 的 `data-row-key` 等 DOM 形态；rc.5 的 DOM/CSS 作用域可能不同，需适配与实测。
7. **工具/包重命名**：Office 工具改名为 `document_*`（包 `tool-office` → `tool-document`）；会话状态迁到 `dsh-client-ui-session-status`；Cordis 检查工具合并为 `cordis_inspect` 等。

源码树实测（rc.5 vs rc.1）：本插件表面范围内 **472 个文件改动**（`ui-conversation/src` 54、`session-persistence-sqlite` 等 session 系列 90+、`ui-workspace/src` 26、`session-controller/src` 26、`ui-plugin-manager/src` 20、`core/tools/src` 12、`plugin-manager/src` 8、`agent-loop` 6、web-app presets 5 ……），确属大版本升级。

**预设行直接不匹配（rc.5 的 standard.patch.yml）：**

| 项 | 本插件预设（rc.1 基线） | 0.2.2-rc.5 |
|---|---|---|
| `tool-document`（`@deepseek-ai/dsh-tool-document`） | 有（启用） | **包不存在**；该版是 `tool-office`（`@deepseek-ai/dsh-tool-office`，我们未包含） |
| `tool-cordis`（`@deepseek-ai/dsh-tool-cordis`） | 有 | 包存在但 standard 未列入（多出的行，影响小） |
| `tool-plugin-market` | 有（`disabled: true`） | 包不存在（已禁用，风险低） |
| `tool-fs` config | 无 config | standard 写 `applyPatch: false`（默认值变化见 `apply-patch-default-on`） |
| 其他行 | — | id/包名与 rc.1 基线一致的其余行匹配 |

结论：在 rc.5 上直接加载当前静态预设，至少 `tool-document` 行会解析失败/缺失工具；必须按版本自适应。

## 四、可行性判断

- **rc.1–rc.4（4/5 正式版）**：可行、成本低——补 rc.2–rc.4 的运行期烟测即可声明支持。
- **把 0.2.2-rc.5 纳入（覆盖全部 5 个正式版）**：**技术上可行，但不是小改**，需要一条针对 rc.5 的兼容层并做实机验证；因为只有一个下界版本，范围可控，明显比"全版本 51 个"理性，**建议尝试**。
- 风险点：Cordis 代际差异、客户端 DOM/样式隔离、工具注册接口；这三项若无运行期验证无法靠静态分析保证。

## 五、开发计划（下一版本起，按阶段交付）

**阶段 0：拿到 rc.5 运行期（必须先做）**
- 用官方 stable 链接下载 `deepseek-harness-0.2.2-rc.5-win-x64.exe`（299,594,368 字节，可校验大小/哈希）在隔离位置/独立 `DSH_HOME`、独立 profile 安装，避免影响当前 rc.1 环境与用户数据。
- 安装本插件（link 本地包），记录启动日志中 DSH 拒绝/加载信息；先跑 `privacy_mode status`、一条普通对话（标准预设）、现有自检。

**阶段 1：版本感知的预设生成（核心）**
- 宿主启动时读取当前 DSH 版本；不再把 rc.1 的 24 行写死进固定预设。
- **优先方案**：运行时读取已安装的 `standard.patch.yml` 行（DSH 包内安装路径），程序化合成 `privacy-normal`（= standard 行）与 `privacy-private`（= standard 行 + 本插件隐私行，按需关闭冲突工具），再注册/替换预设；这样 rc.5 自动用 `tool-office`、`tool-fs.applyPatch:false`，rc.1+ 自动用 `tool-document`。
- 备选：在 `cordis.patch.yml` 中按版本条件包含两套行（`tool-office` 与 `tool-document` 互斥、按 `ctx`/版本判断 disabled）；需确认旧 Loader 对 `!!js` 与缺失包 disabled 行的处理。
- 预设检查脚本升级：`check-presets --standard` 支持 rc.5 与 rc.4 两套基准，都要求 PASS。

**阶段 2：宿主与工具兼容层**
- `tools.register` 探测：rc.5 的 `(definition, options)` 与 rc.1 的注册表形态差异；封装 `registerPrivacyToolCompat(tools, …)`，工具输出/渲染 schema 分别验证。
- `ctx.effect / ctx.on / ctx.get / inject / ctx.agentPresets.select / controller.create` 在 rc.5 的可用性与签名；不可用处优雅降级（如临时会话/切换逻辑）。
- 切换、vault 卸载/重装、归档/删除、ROOT/开发者模式逐项在 rc.5 实测。

**阶段 3：客户端兼容层**
- 加载与槽：验证 `dsh.client` 产物在 rc.5（旧 Cordis/旧客户端外壳）能否加载；按需输出两份 client 入口或兼容包装。
- DOM 适配：`data-row-key` 行过滤在 rc.5 是否仍是同一属性/结构；若旧版 DOM 不同，按版本提供选择器；`sidebar.workspaces` 整表替换、底部/输入区/设置/overlay 槽逐一截图验证。
- CSS 隔离：rc.1 以后有按包 JS/样式隔离；旧版全局样式注入需验证不会泄漏/失效。

**阶段 4：正式版矩阵 CI 与发布**
- 只测 5 个正式版：0.2.2-rc.5、0.3.0-rc.1..rc.4（测试版不测、不声明支持）。
- 每个版本：隔离 profile 安装 → 启动 → 自检/烟测 → 归档结果；ci 不再盲目覆盖 alpha。
- 全部通过后把 `engines.dsh` 放开为 `>=0.2.2-rc.5 <0.4.0`（先窄后宽：rc.1–rc.4 通过后先 `>=0.3.0-rc.1`，rc.5 适配完成再改下界）。
- 文档/README/市场说明写清：支持正式版 5 个；测试版（alpha/develop/nightly）暂不支持。

## 六、当前不能声称的

- 0.2.2-rc.5 上尚未实际安装运行插件，以上差距来自 rc.1 发布说明与源码树对比；阶段 0 前不能声明"支持 0.2.2-rc.5"。
- 0.3.0-rc.2–rc.4 仍待运行期烟测（静态核对通过）。
- 本机正式实例仍为 0.3.0-rc.1、用户 profile 未改动。2026-12-21 已在 `_audit/dsh-test/` 用独立 `DSH_HOME`/独立端口完成首轮隔离实测（官方 npm 包）：rc.2–rc.4 主机冒烟通过；rc.5 与 0.2.2-rc.2 需隔离 profile 的 `allow-version` 豁免后主机冒烟通过（legacy 工具/预设/会话组合仍未验证）。结果见 `DSH-STABLE-TEST-MATRIX.md`。本次未下载桌面安装包二进制。

## 七、按版本号选择接口（0.11.10 已落地骨架）

可行，且已开始实施：**版本号门控 + 能力探测**两层，按 DSH 版本选择对应实现。

- 新增 `lib/dsh-version.js`（无第三方依赖，纯函数可测）：
  - `parseDshVersion / compareDshVersions`：完整 semver 预发布优先级（rc.2 < rc.5 < rc.10 < 0.3.0-alpha.1 < rc.1 < 0.3.0）；
  - `generationOf(version)`：
    - `< 0.2.2-rc.2` → `unsupported`
    - `>= 0.2.2-rc.2 且 < 0.3.0-rc.1` → `legacy`（旧工具注册形态、`tool-office` 预设等）
    - `>= 0.3.0-rc.1 且 < 0.4.0` → `modern`（当前实现）
    - 无法解析或 `>= 0.4.0` → `unknown`（交给能力探测）
  - `STABLE_BUILDS = [0.2.2-rc.5, 0.3.0-rc.1, rc.2, rc.3, rc.4]`（正式版，需测试支持）；
    `RUNTIME_VERIFIED = [0.3.0-rc.1]`（真正跑过验收的版本）。其它版本 `inAttemptRange` 可能为 true 但 `stableBuild/runtimeVerified` 为 false（未测试）。
  - `readInstalledDshVersion({configured?, env?, resourcesPath?})`：依次尝试显式配置 `rawConfig.dshVersion` → `DSH_VERSION` → `DSH_INSTALL_DIR/package.json` → Electron `resources/app/dsh/package.json` → `resources/app/package.json`；读不到不抛错，返回 `unknown`。
- Host 接入：`index.js` 在 `apply` 读取一次版本并传入 `createEngine({ dshVersion })`；快照新增
  `dshVersion`（如 `0.3.0-rc.1`）、`dshGeneration`（`modern|legacy|unknown`）、`dshRuntimeVerified`（布尔）。
  后续适配器以 `generation` 选择实现，并在分支内再做 `typeof` 能力探测（防止版本号与能力不等价）。
- 尚未做的：`legacy` 分支的真实实现（旧 `tools.register(definition, options)` 适配、按已安装 standard 生成旧版预设行、旧客户端 DOM/产物形态）与 rc.2/rc.5 实机测试；在这些完成前 `engines.dsh` 仍为 `>=0.3.0-rc.1 <0.4.0`，不会把未验证的 rc.2 纳入安装范围。全部通过后将放开为 `>=0.2.2-rc.2 <0.4.0`。
- 自检：新增 5 项版本测试（排序、代际映射、正式版/已测集合、读取容错、快照字段），引擎 118/118。
