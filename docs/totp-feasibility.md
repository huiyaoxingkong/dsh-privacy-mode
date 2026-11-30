# Authenticator 动态验证码：可行性结论

> 状态：**已验证并接入（0.5.0）。** 引擎、路由、设置页、解锁与找回弹窗都已接上。
> 原型：`lib/totp.js`（零依赖）、`scripts/check-totp.mjs`（9 项断言）、
> `scripts/crosscheck-totp.py`（独立实现对照 200 组向量）。

## 0. 现在的三种进入方式

| 方式 | 需要浏览器提供 | 凭证强度 |
|---|---|---|
| 密码（scrypt） | 无 | 共享秘密，本机可验 |
| 系统弹窗（Windows Hello / Touch ID） | **不需要** `PublicKeyCredential`：Host 直接调 WinRT / Electron | 布尔裁定，等于前台锁 |
| 验证器 App（TOTP） | 无 | 共享秘密 + 单次 + 限速 |
| ~~WebAuthn 平台验证器~~ | 需要 `PublicKeyCredential`（本机浏览器没有） | 非对称签名，最强 |

WebAuthn 那条路仍然保留：浏览器一旦提供接口，就用签名；没有就自动落到上表第二、三行。

## 1. 结论

| 问题 | 结论 |
|---|---|
| 能不能和手机上的验证器 App（Google / Microsoft / Authy / 1Password / Bitwarden / Aegis）对上？ | **能**。实现的是 RFC 6238（TOTP）+ RFC 4226（HOTP），SHA-1 / 6 位 / 30 秒，这是各家默认参数 |
| 现有的隐私模式能不能挂上去？ | **能，改动很小**。引擎已有「验证一次 → 解锁 / 发找回令牌」两条现成路径，TOTP 只是多一种"验证通过"的来源 |
| 应不应该替代指纹/密码？ | **不应该**。TOTP 是共享秘密，适合做**第二因子或找回**，不适合单独当唯一门槛 |
| 主要代价 | 种子必须明文落地在状态文件里（能算码就能算码），安全性低于 WebAuthn（只存公钥） |

## 2. 已完成的验证

```
node scripts/check-totp.mjs
9/9 checks passed
```

- **RFC 4226 附录 D**：HOTP 前 10 个计数器值逐一对上（`755224 → 520489`）。
- **RFC 6238 附录 B**：SHA-1 8 位码在 t=59 / 1111111109 / 1111111111 / 1234567890 / 2000000000 / 20000000000 全部对上（`94287082` 等）。
- **6 位 / 8 位一致**：6 位码等于 8 位码末 6 位，和 App 的截断方式一致。
- **时间窗**：当前码、上一步、下一步都接受（±30 秒），5 分钟前的码拒绝。
- **重放**：同一个码在它自己的窗口内只能用一次（`lastStep` 记账）。
- **输入健壮性**：位数不对、非数字、空串、非法 base32 都返回失败原因，不抛异常。
- **base32 解析**：大小写、空格、分组空格、`=` 填充都能吃。
- **跨实现对照**：另写了一份独立的 Python（`hmac` + `struct` + 自写 base32）实现，对 **200 组随机种子/时间戳**逐一比对，**全部一致**。这排除了"自己和自己对答案"的问题。
- **otpauth URI**：`otpauth://totp/DeepSeek%20Harness:dsh%40localhost?secret=…&issuer=…&algorithm=SHA1&digits=6&period=30`，label 里的冒号保持字面量（App 按冒号切分 issuer/account）。

## 3. 与真实 App 的兼容性要点

| 项 | 取值 | 说明 |
|---|---|---|
| 算法 | SHA-1 | 各 App 默认；SHA-256/512 可选但没必要 |
| 位数 | 6 | 8 位也支持（`digits` 参数） |
| 周期 | 30 秒 | `period` |
| 种子 | base32，大写、无空格 | `generateSecret()` 生成 160 bit |
| 录入方式 | 扫码（otpauth URI）或手输密钥 | 手输必须给出不带空格的 base32 |
| 时区 | 无关 | 只看 Unix 时间戳 |

## 4. 接入点（三处，工作量约半天）

**状态**（`lib/store.js`）

```js
totp: { secret, digits: 6, stepSeconds: 30, lastStep: 0, addedAt: 0 } | null
```

**引擎**（`lib/engine.js`）

```js
beginTotp()                      // 生成秘密，返回 { secret, uri }（仅在 PRIVATE 下）
finishTotp({ code, purpose })    // purpose: 'enable' | 'unlock' | 'recover' | 'verify'
verifyTotp(secret, code, { window: 1, lastStep })
```

与 WebAuthn 对称：`purpose: 'verify'` 只验码并记账；`'unlock'` 走 `requestSwitch('private')`；
`'recover'` 发单次找回令牌；`'enable'` 在设置页开启时先验一次码再落库。

**路由**（`lib/routes.js`）

```
POST /.dsh-privacy-mode/totp/begin     → { secret, uri }
POST /.dsh-privacy-mode/totp/verify    → { ok, verified? } | 202 job（unlock）
DELETE /.dsh-privacy-mode/totp         → 清除（需 PIN 或已解锁）
```

**客户端**：设置页多一个「用验证器 App 开启」卡片：`<img src="二维码">` + 密钥手输 + 6 位输入框；
PIN/解锁弹窗里多一个「用验证码」页签。

## 5. 安全权衡（必须写进文档和界面）

1. **种子在磁盘上**：TOTP 要能算码就必须能读种子。拿到 `state.json` 的人可以自己生成码。
   → 与密码同级的风险，接受它；不要对外宣称"加密"。
2. **重放**：同一个码 30 秒内可能被截屏复用 → 用 `lastStep` 记账，一个码只过一次。
3. **暴力猜测**：6 位 = 100 万分之一，窗口 ±1 后约 3/100 万 → 必须限速（建议每分钟 5 次、
   连续 10 次失败锁 5 分钟，全部进审计日志）。
4. **共享秘密可被钓鱼**：把码念给"客服"就没了。界面要写"任何索要验证码的都是骗子"。
5. **不是设备绑定**：种子可复制到第二台手机；WebAuthn 的私钥留在设备里，这一点更强。
6. **时钟漂移**：±1 步足够；漂移超过 30 秒时给出"手机时间可能不准"的提示。

## 6. 建议的产品形态

- **默认仍是密码 +（可选）Windows Hello / Touch ID**。
- TOTP 作为**并列的可选项**：
  - 机器没有平台验证器（多数 Linux、无 TPM 的 Windows）时的替代；
  - 忘记密码时的一条找回路径（和现有「电脑 PIN 找回」并列）；
  - 想跨设备（手机看码、电脑输）的人。
- 不做「只用 TOTP」的模式：一旦手机丢了就彻底进不去。

## 7. 复现

```bash
node scripts/check-totp.mjs          # 9 项：RFC 向量 + 窗口 + 重放 + URI
python scripts/crosscheck-totp.py    # 200 组固定向量，用独立实现逐条对照（输出 MATCH）
```

`scripts/totp-vectors.json` 是 200 组固定向量（随机种子 + 时间戳 + Node 算出的码），
所以对照是可复现的，不依赖当场随机。
