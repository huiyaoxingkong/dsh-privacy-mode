# DSH 正式版隔离实测矩阵（2026-12-21）

原则：**不改动现有安装/现有实例**。本机正式实例仍是 DSH `0.3.0-rc.1`（stable 渠道，GUI 端口 51528 / 自有 `DSH_HOME`）。
所有测试都在 `_audit/dsh-test/<env>/` 下用 **独立 `DSH_HOME`、独立 profile、独立端口**完成，使用随桌面版附带的 Node 24.22.3 运行 npm 安装的各版本 `@deepseek-ai/dsh`。

## 方法

对每个目标版本：
1. `npm install @deepseek-ai/dsh@<version>` 到 `_audit/dsh-test/<env>`；
2. `DSH_HOME=<env>/home`、`DSH_INSTALL_DIR=<env>/node_modules/@deepseek-ai/dsh` 启动 `dsh web --port <port> --no-open`（首次自动初始化 `web` profile）；
3. `dsh plugin --profile web add link:D:/AI/dsh-privacymode/dsh-privacy-mode` 安装当前插件（link 到工作区）；
4. 重启独立实例，用启动打印的 token 换 cookie，GET `/.dsh-privacy-mode/state`；
5. 记录 `dshVersion / dshGeneration / dshRuntimeVerified / bundlesReady / leaks / lastError`，并读取隔离 `home/privacy-mode/audit.log` 最后一次 `boot` 的 `problems` 与 `listBundles` 耗时。

脚本：`_audit/dsh-test/run-matrix.mjs`（不入库）。结果文件：`_audit/dsh-test/<env>/test-result.json`。

## 结果

| 版本 | 类型 | 独立环境 | 安装 | 启动 | state | 识别版本 / 代际 | bundlesReady / leaks / boot problems | 结论 |
|---|---|---|---|---|---|---|---|---|
| **0.2.2-rc.2** | 尝试下限（非官方 stable 目录） | `rc22` :49406 | 被 engines 拒绝；隔离 profile 用 `allow-version --accept-risk` 后成功 | 通过 | 200 | `0.2.2-rc.2` / `legacy` | true / 0 / 0 | **主机层冒烟通过（强制安装）；旧代工具/预设/会话组合未验证** |
| **0.2.2-rc.5** | 正式版（stable） | `rc5` :49404 | 被 engines 拒绝；隔离 profile 用 `allow-version --accept-risk` 后成功 | 通过 | 200 | `0.2.2-rc.5` / `legacy` | true / 0 / 0 | **主机层冒烟通过（强制安装）；旧代工具/预设/会话组合未验证** |
| **0.3.0-rc.1** | 正式版（stable，本机基线） | `rc1` :49405 | 成功 | 通过 | 200 | `0.3.0-rc.1` / `modern` | true / 0 / 0 | **通过**（另有本机桌面实机完整验收基线） |
| **0.3.0-rc.2** | 正式版（stable） | `rc2` :49402 | 成功 | 通过 | 200 | `0.3.0-rc.2` / `modern` | true / 0 / 0 | **主机层冒烟通过** |
| **0.3.0-rc.3** | 正式版（stable） | `rc3` :49403 | 成功 | 通过 | 200 | `0.3.0-rc.3` / `modern` | true / 0 / 0 | **主机层冒烟通过** |
| **0.3.0-rc.4** | 正式版（stable，当前最新） | `rc4` :49401（手工同法） | 成功 | 通过 | 200 | `0.3.0-rc.4` / `modern` | true / 0 / 0 | **主机层冒烟通过** |

说明：`dshRuntimeVerified` 目前只对 `0.3.0-rc.1` 为 true（沿用"真正跑过完整验收"的语义）；rc.2–rc.4 的独立实例这次只做了安装/启动/state/审计冒烟，因此仍为 false。

## 本轮发现并修复的问题

**版本识别被父环境误导**：最初在隔离 rc.4 实例里插件报告 `dshVersion=0.3.0-rc.1 / verified=true`。原因：`readInstalledDshVersion` 先读环境变量 `DSH_INSTALL_DIR`，而测试进程继承了本机 rc.1 的值。
修复：优先从**正在运行的入口脚本**（`process.argv[1]`，如 `<env>/node_modules/@deepseek-ai/dsh/lib/bin.js`）向上查找 name 为 `@deepseek-ai/dsh` 的 `package.json` 读取 version（来源记为 `argv:runtime`），再回退 `DSH_INSTALL_DIR` / Electron resources 路径。重启后各环境均正确报告自身版本（rc.4 → `0.3.0-rc.4`、rc.5 → `0.2.2-rc.5`、rc22 → `0.2.2-rc.2`）。自检新增该优先级断言（118/118 通过）。

## 仍未验证（不能据此宣布完整支持）

- **legacy 实例（0.2.2-rc.2 / rc.5）**：仅证明 host 行能加载、`/state` 可用、`listBundles` 正常；未验证 `privacy_mode` 工具是否真正注册成功、旧工具 API 的参数/输出校验、按旧 standard 合成的预设行（`tool-office` / `tool-fs.applyPatch:false`，当前静态预设仍引用不存在的 `tool-document`）、实际新建会话/对话、客户端槽与行过滤 DOM。
- **rc.1–rc.4**：未在各自隔离实例上跑真实会话/工具调用/前端渲染；客户端矩阵只是 mock harness。真正的浏览器 UI 测试尚未进行。
- **安装元数据**：`engines.dsh` 仍是 `>=0.3.0-rc.1 <0.4.0`；rc.5/0.2.2-rc.2 目前要靠隔离 profile 的 `allow-version` 豁免才能安装，rc.2–rc.4 可按当前范围正常安装。legacy 适配通过后再改下界。
- 测试实例生命周期：测试结束后已关闭各隔离 web 服务进程；测试文件都在 `_audit/`，不入库、不影响正式实例。

## 第二轮：功能级实测与 legacy 预设适配（2026-12-21 晚，插件 0.11.11 + 工作区修改）

### 1. 真实预设诊断（`GET /.dsh-privacy-mode/diagnostics` → `agentPresets.resolve(id)`）

首测发现 legacy 预设确实坏了：rc.5 上 `privacy-normal` / `privacy-private` 均返回
`broken: "tool-document (@deepseek-ai/dsh-tool-document): never started"`，`found: true`。

**适配改动（`cordis.patch.yml`，两个预设同步）**：把原来的单个 `tool-document` 行改为按包存在性互斥启用的两行：
- `tool-document` → `@deepseek-ai/dsh-tool-document`，`disabled: !!js` 用 `createRequire(baseUrl).resolve('@deepseek-ai/dsh-tool-document/package.json')` 探测，存在才启用；
- `tool-office` → `@deepseek-ai/dsh-tool-office`，同样探测，存在才启用。

改后各隔离实例重启（rc.5 / rc.22 / rc.4 / rc.3 / rc.2 / rc.1）诊断均为：
`privacy-normal: found=true broken=""`、`privacy-private: found=true broken=""`（无回归）。
`scripts/check-presets.mjs` 升级为按目标版 standard 归一化这两行（另容忍旧版不含的 `tool-cordis` / 已禁用的 `tool-plugin-market` 行），对照 rc.1/rc.4 standard（24 行）与 rc.5 standard（23 行）均 PASS。

### 2. 真实 Host 操作（隔离实例 HTTP 路由，非 mock）

脚本：`_audit/dsh-test/run-ops.mjs`。每版执行：初始 normal → `POST /pin` 设 PIN 2468 → 错 PIN 进 PRIVATE 应被拒 → 正确 PIN 进 PRIVATE（`/state?wait=1` 等 job done）→ 取 diagnostics → `/switch normal` → 等 job done，检查 `problems: []`、`leaks: []`、`lastError: ""`，结果文件 `<env>/ops-result.json`。

| 版本 | 设 PIN | 错 PIN 拒绝 | 进 PRIVATE job | 离开 PRIVATE job | 结束 leaks / lastError |
|---|---|---|---|---|---|
| 0.2.2-rc.2 | 200 OK | 409 pin-mismatch | done, ok, problems [] | done, ok, problems [] | [] / "" |
| 0.2.2-rc.5 | 200 OK | 409 pin-mismatch | done, ok, problems [] | done, ok, problems [] | [] / "" |
| 0.3.0-rc.1 | 200 OK | 409 pin-mismatch | done, ok, problems [] | done, ok, problems [] | [] / "" |
| 0.3.0-rc.2 | 200 OK | 409 pin-mismatch | done, ok, problems [] | done, ok, problems [] | [] / "" |
| 0.3.0-rc.3 | 200 OK | 409 pin-mismatch | done, ok, problems [] | done, ok, problems [] | [] / "" |
| 0.3.0-rc.4 | 200 OK（首轮） | 409 pin-mismatch | done, ok, problems [] | done, ok, problems [] | [] / "" |

（rc.4 二次重跑时因该隔离环境已设过 PIN，`/pin` 正确返回 400 `current-pin-mismatch`；其余切换步骤仍通过。）

### 3. 真实浏览器客户端端到端（Chrome 159 headless via playwright-core）

脚本：`_audit/dsh-test/run-ui.mjs`。每版打开隔离 web URL → 等 `.dsh-privacy-icon-btn`（`sidebar.footer.action` 盾牌按钮）渲染 → 点击 → 等 `[data-testid="privacy-pin"]` 对话框 → 输入 PIN 回车 → 等按钮 `data-mode="private"` → 再点盾牌 → 等 `data-mode="normal"`；全程收集 `pageerror` / console error，截图 `ui-normal.png` / `ui-private.png`。rc.1 与 0.2.2-rc.2 的 DSH 自带「预览版说明」「开始使用」弹窗由脚本按按钮/ Esc 关闭，不属于插件问题。

| 版本 | 浏览器 | 盾牌渲染 | PIN 对话框 → PRIVATE | 返回 NORMAL | pageerror / console.error | 结论 |
|---|---|---|---|---|---|---|
| 0.2.2-rc.2 | Chrome 159 | 有（normal） | 通过 | 通过 | 0 / 0 | **PASS** |
| 0.2.2-rc.5 | Chrome 159 | 有（normal；还渲染了 `.dsh-privacy-chip` ×1） | 通过 | 通过 | 0 / 0 | **PASS** |
| 0.3.0-rc.1 | Chrome 159 | 有（normal） | 通过 | 通过 | 0 / 0 | **PASS** |
| 0.3.0-rc.2 | Chrome 159 | 有（normal） | 通过 | 通过 | 0 / 0 | **PASS** |
| 0.3.0-rc.3 | Chrome 159 | 有（normal） | 通过 | 通过 | 0 / 0 | **PASS** |
| 0.3.0-rc.4 | Chrome 159 | 有（normal） | 通过 | 通过 | 0 / 0 | **PASS** |

说明：本轮隔离环境没有标记为私有的工作区/会话，所以 `.dsh-privacy-mode-row-filter` 样式按设计不插入、PRIVATE 的分组侧栏（`.dsh-privacy-groups`）未出现；**行过滤与分组侧栏的真实 UI 尚未覆盖**。

### 4. 仍未覆盖的功能（后续继续逐版实测）

- `privacy_mode` 工具的真实模型调用 / 工具目录验证（目前只验证了 host 注册不报错与 UI 状态；工具实际调用未做）。
- 标记私有 bundle 后的 vault 卸载/重装、`guardSelfBundle`、标记 workspace/session 后的归档/恢复、行过滤 CSS 实际隐藏行、PRIVATE 分组侧栏渲染。
- TOTP、Windows Hello / Touch ID（native）在各隔离实例的实机流程；`unlock-request`、开发者模式、ROOT/子代理/归档/删除等完整矩阵仍只有 rc.1 桌面基线 + mock harness。
- `engines.dsh` 仍未改：legacy 安装需隔离 profile 的 `allow-version --accept-risk`；只有覆盖上列功能后才放开下界。