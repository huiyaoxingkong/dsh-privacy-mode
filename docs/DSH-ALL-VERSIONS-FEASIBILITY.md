# DSH 全版本兼容可行性评估（dsh-privacy-mode）

> **2026-12-21 范围更新**：按最新口径只支持桌面正式版（stable 渠道：0.2.2-rc.5、0.3.0-rc.1–rc.4），测试版暂不支持。
> 请以 [DSH-STABLE-COMPAT-PLAN.md](DSH-STABLE-COMPAT-PLAN.md) 为准；本文保留为全版本背景资料。

日期：2026-12-20。目的：为下一版本开发评估"dsh-privacy-mode 是否能兼容全部 DSH 版本、要做到需要什么"。
本机现装 DSH：**0.3.0-rc.1**（`@deepseek-ai/dsh-desktop` / `dsh-desktop-runtime`），插件 0.11.7。
本评估为**静态可研**：基于 DSH 官方 GitHub Release 说明、升级指南、各版本源码树与源码符号；未在旧版 DSH 上实际安装运行插件。

## 一、版本宇宙（截至 2026-12-20）

- `deepseek-ai/deepseek-harness` 共 **51 个 `dsh-v*` tag**：`dsh-v0.1.0-rc.7`（2026-08-17）→ `dsh-v0.3.0-rc.4`（2026-12-17）。
- 其中 **50 个有 GitHub Release 说明**；`dsh-v0.1.5-rc.3` 只有 tag、无 Release。
- 版本序列：0.1.0-rc.7/rc.8 → 0.1.1-rc.1/2 → 0.1.2-alpha.1–5、rc.1 → 0.1.3-alpha.1/2 → 0.1.5-alpha.1/2、rc.1–3 → 0.1.6-alpha.1/2 → 0.1.7-alpha.1/2、rc.1/2 → 0.2.0-rc.1/2 → 0.2.1-alpha.1–5、rc.1–5 → 0.2.2-alpha.2/3、rc.1–5 → 0.2.3-alpha.1–4 → 0.3.0-alpha.1、rc.1–4。
- 历史上官方升级指南覆盖 v0.1.7-rc.2 至 v0.3.0-rc.2（共 20 个版本目录、数百篇），其中与本插件表面相关的已逐项阅读（plugin-manager、engines、client module、bundle row、declarative-agent-config、conditional-tools、cordis 事件等）。

## 二、结论摘要

**"全版本（51 个）都用同一个构建直接兼容"不可行**，至少不是低成本可达到的目标；需要分档、分层投入：

| 档位 | 版本范围 | Release 数 | 现状 | 判定 |
|---|---|---|---|---|
| **A** | `0.3.0-rc.1` … `0.3.0-rc.4` | 4 | rc.1 运行期已验证；rc.4 静态核对通过并写入 `docs/RC4-READINESS.md`；rc.2/rc.3 仅发布说明与源码核对 | **可行、成本低**：补一次 rc.2–rc.4 运行期烟测即可正式声明支持 |
| **B** | `0.2.3-alpha.4` … `0.3.0-alpha.1` | 2（另 alpha.3 未采样） | 预设行与 standard 零漂移；核心服务方法、5 个客户端槽在源码中都有；运行期未验证 | **很可能可行，需实测**：预计少量适配 + 每个版本一次烟测 |
| **C** | `0.1.6-alpha.2` … `0.2.3-alpha.3`（含 0.2.3-alpha.2 等） | 27 | plugin-manager/服务方法/槽文本都在，但**预设行漂移**（缺 `tool-document`、`tool-cordis`、`tool-plugin-market`、`time-context`、`tool-schedule` 等，standard 多出 `tool-office`、`tool-ralph`、`tool-subagent-*`）；期间还有 plugin-manager 行为、client bundle 格式、动态插件包、agent preset 配置等多次变化 | **有条件可行，成本高**：需要按版本生成/选择预设、客户端兼容变体与行为分差处理，并逐版本实测；风险中高 |
| **D** | `0.1.0-rc.7` … `0.1.6-alpha.1` | 17（再加无 Release 的 0.1.5-rc.3 共 18 个版本） | 仓库树中**没有 `plugin-manager` 包**（最早出现在 0.1.6-alpha.2）；本插件硬依赖 `inject: ['pluginManager', ...]`，无 bundle 安装/开关模型 | **以当前架构不可行**：需另写一套不依赖 plugin-manager 的集成/手工安装路径，价值低 |

> 合计：50 个 Release = A 4 + B 2 + C 27 + D 17；加无 Release 的 tag 共 51。

## 三、证据与检查方法

1. **发布说明**：抓取全部 50 个 Release（`_audit/dsh-releases.json`），rc.1→rc.4 逐条阅读并总结（见 `docs/RC4-READINESS.md`）；更早版本以官方升级指南为准。
2. **升级指南**：从 rc.4 源码树提取全部 `docs/upgrade-guide/v*/.../guide.md`（20 个版本目录），按关键词筛出与本插件表面相关的 20 篇读取（plugin-install-over-installed、plugin-engines-dsh、conditional-tools、plugin-update-method、client-module-metadata、client-packages-dynamic-plugins、bundle-row-package-selection、declarative-agent-config、cordis-emit-error-isolation 等）。
3. **源码树对比**：对 19 个代表性 tag 抓取完整 git tree（recursive，未截断），定位以下表面并抓取原始源码做符号检查：

| 表面 | 检查内容 | 最早出现的抽样版本 | 抽样结果 |
|---|---|---|---|
| `pluginManager` | `packages/boot/plugin-manager/src/index.ts` 存在及 `listBundles / setBundleEnabled / installBundle / removeBundle / setPluginEnabled` | **0.1.6-alpha.2**（0.1.6-alpha.1 无） | 0.1.6-alpha.2 起全部抽样版本符号齐全 |
| `workspaceRegistry` | `archiveSession / unarchiveSession / archivedSessionIds / readSessionHeader / detachSession` | 0.1.0-rc.7 即有 `packages/workspace/workspace`，抽样 0.1.6-alpha.2 起符号齐全；`detachSession` 在抽查源码中未命中（删除会话时按可选能力处理，不存在则跳过 detach） | 兼容面基本稳定 |
| 客户端槽 | `slot-catalog.ts` 含 `sidebar.workspaces / sidebar.footer.action / conversation.input.left / settings.section / shell.overlay` | 0.1.6-alpha.2 起抽样全部 **Y**（rc.1/rc.4 同样） | 槽名稳定 |
| 会话头字段 | session `types.ts` 含 `parentSession`、`origin` | 抽样 0.1.6-alpha.2 起 **Y** | 兼容 |
| `tools.register` | `packages/core/tools/src/index.ts` 含 `register(`，包路径存在 | 0.1.0-rc.1 系即有 `packages/core/tools`；0.1.6-alpha.2 起 **Y** | 文本层面稳定（签名未逐版核对） |
| 预设模板 | 抓取各版本 `packages/bundle/web-app/presets/standard.patch.yml`，与本插件 `privacy-normal` 的行（id+包名）比较 | 0.1.7-alpha.1 起存在 standard.patch.yml | **0.1.7-rc.2 → 0.2.3-alpha.2 漂移；0.2.3-alpha.4 起零漂移** |

4. **预设漂移明细**（相对本插件 privacy-normal 的行，排除 standard 自身的 `preset-standard` 与本插件新增的 `preset-privacy-private`）：

| DSH 版本 | 本插件有而该版 standard 没有（包可能不存在） | 该版 standard 多出（本插件没有） |
|---|---|---|
| 0.1.7-rc.2、0.2.0-rc.2 | `time-context`、`tool-schedule`、`tool-cordis`、`tool-document`、`tool-plugin-market` | `tool-subagent-list-agents`、`tool-subagent-codex`、`tool-subagent-claude-code`、`tool-ralph` |
| 0.2.1-alpha.3 | `tool-cordis`、`tool-document`、`tool-plugin-market` | `tool-subagent-list-agents` |
| 0.2.1-rc.1 | `tool-cordis`、`tool-document` | `tool-subagent-list-agents` |
| 0.2.2-rc.1 | `tool-cordis`、`tool-document` | — |
| 0.2.2-rc.5 | `tool-cordis`、`tool-document` | `tool-office` |
| 0.2.3-alpha.2 | `tool-document` | `tool-office` |
| 0.2.3-alpha.4、0.3.0-alpha.1、0.3.0-rc.1、0.3.0-rc.4 | —（只有本插件自己的 `preset-privacy-private` 差异） | — |

   说明：本插件的两个预设是"复述 standard 的完整 24 行 + 隐私行"；行包名与某个 DSH 版本不匹配时，该版本的会话预设组合可能缺工具或直接组合失败。这是 C 档需要"按版本生成/选择预设"的直接原因。

## 四、为什么"全版本单构建"不可行

1. **结构性缺失（D 档，18 个版本）**：0.1.6-alpha.1 及更早无 `plugin-manager`。本插件是 DSH bundle（`dsh.bundle` + `cordis.patch.yml`），安装、卸载进 vault、开关锁、隐私包在 NORMAL 的卸载全部依赖 `pluginManager.installBundle/removeBundle/setBundleEnabled/listBundles`；在这些版本上连插件行都不会被激活（`inject` 不满足）。没有可复用的"bundle 管理"等价物。
2. **预设模板多代漂移（C 档 27 个版本）**：每个 DSH 版本的 standard 预设行不同（模块重命名/新增/移除：`tool-office`→`tool-document`、`tool-ralph`、`tool-subagent-*`、`tool-cordis`、`tool-plugin-market`、`time-context`、`tool-schedule` 等）。静态 `cordis.patch.yml` 只能写一套行，不可能同时匹配 0.1.7 与 0.3.0。需要改为**运行时读取已安装的 standard 预设并合成 privacy 预设**，或按版本带分发多份预设；两者都要新的宿主逻辑与回归测试。
3. **行为/契约变更贯穿 C 档**（官方指南要点）：
   - `0.2.1-alpha.2`：`installBundle` 对已安装包改为 `already-installed` 失败（本插件 vault 还原只对已移除包调用，尚可，但要逐版确认）。
   - `0.2.1-alpha.3`：`engines.dsh` 只在**下一版本（alpha.4）起**被当作兼容性依据；此前看 `peerDependencies`。本包没有 `@deepseek-ai/dsh*` peer，旧版判定的行为不确定。
   - `0.2.1-rc.2`：工具声明/条件工具（`ctx.tools.register(def, { when })`）改动——本插件 tool 为无条件注册，文本上兼容，但需实测。
   - `0.2.2-rc.1`：`listBundles()` 字段变化（`updatable`→`update`）；本插件不读该字段，但依赖 `source`/`rows`/`removable` 做 vault 还原，旧版字段是否齐全需逐版实测。
   - `0.2.2-rc.2`：client bundle 元信息/样式机制改动（要求重建自定义浏览器 bundle）；`client.js` 是手写 IIFE/模块，是否各代外壳都能加载需多份构建验证。
   - `0.2.2-rc.3`：client HMR 事件流改为鉴权 Remote；`ctx.emit`/监听器注销语义（0.2.3-alpha.3）变化。
   - `0.2.3-alpha.2`：**动态插件包**（ui-slots 等改为 `immediately` 插件包）、`bundle-row-package-selection`（行加载包解析规则变化，影响本插件预设行引用的 `@deepseek-ai/dsh-*` 解析）。
   - `0.2.3-alpha.4`：`declarative-agent-config` 移除 `agent-loop.config.agents`；预设系统趋于现形态（这也是 preset 首次零漂移的版本）。
   - `0.3.0-rc.2/rc.3`：tool-registry allow（chat 预设）、CUA 默认启用、供应商库 cordis 4.2.1 等升级（见 `RC4-READINESS.md`）。
4. **验证成本**：本机只装了 rc.1；要支撑"全版本"需准备 51 个版本的安装介质/隔离 profile（很多是 alpha 内部构建），每个版本跑安装、开关、vault、归档、客户端渲染、ROOT 等烟测，CI 成本与维护面呈线性增长，而 D 档 18 个版本无 plugin-manager，投入回报最低。

## 五、建议（给下一版本开发的路线）

**推荐正式范围：`>=0.2.3-alpha.4`（含 0.3.0-alpha.1、rc.1–rc.4）；先把 A 档从静态通过推进到运行期实测，再决定是否投入 C 档。**

- **第 1 阶段（低成本，建议立即做）**
  1. 安装/切换 DSH rc.2、rc.3、rc.4（各一次），重载插件，运行现有验收清单：`privacy_mode status`、进出隐私模式、vault 租约/审计 `boot problems=0`、侧边栏 ROOT 行、预设漂移检查、113 自检/客户端矩阵/TOTP。
  2. 把 `engines.dsh` 的声明与 README/docs 对齐到实际验证过的范围；在 CI 增加"按 DSH 版本矩阵"的安装与烟测（至少 rc.1–rc.4）。
- **第 2 阶段（若要做 B/C 档）**
  1. 宿主启动时读取 DSH 版本（安装包/`ctx` 能拿到的版本），按版本带选择预设生成策略：优先**读取已安装 standard.patch.yml 的行，程序化合成 privacy-normal/private**，不再静态复述 24 行；保留 `tool-registry-native` 等版本特有行。
  2. 逐版本差异适配层：`listBundles` 字段兼容、`installBundle` 语义、client bundle 多版本构建、`immediately` 动态插件包、engines 判定差异。
  3. 自动化矩阵：每个目标版本创建临时 profile/DSH_HOME，安装插件并跑冒烟脚本；结果入库为兼容矩阵。
  4. 逐步放开 `engines.dsh` 下界（先 `>=0.2.3-alpha.4`，C 档适配完成后再评估 `>=0.1.6-alpha.2`）。
- **第 3 阶段 / 不建议**
  - 为 0.1.6-alpha.1 及更早（无 plugin-manager）重写一套非 bundle 的宿主集成或手工安装模式；除非有明确用户群，否则维持"不支持，安装时明确报错"。