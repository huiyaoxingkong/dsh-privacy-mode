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