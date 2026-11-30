# 宣传素材与发布清单

本目录放的是宣传动画的**源文件与产物**，以及一份可以直接粘贴到 B 站的文案。

| 文件 | 说明 |
|---|---|
| `render-promo.py` | 逐帧渲染脚本（Pillow 画帧，ffmpeg 编码），改文案后重跑即可 |
| `promo.mp4` | 1920×1080 / 30fps / H.264，约 26 秒，B 站可直接上传 |
| `cover.png` | 16:9 封面（1920×1080），取自标题页 |
| `script.md` | 本文：分镜、B 站标题/简介/标签、上传步骤 |

## 分镜（26 秒）

| 时间 | 画面 | 文案 |
|---|---|---|
| 0.0–3.2 | 标题页，盾牌描边亮起 | dsh-privacy-mode · 非对称可见性 |
| 3.2–7.0 | 模拟 DSH：侧栏五个工作区，三个标红 | 普通模式下，一切都摊在桌面上 |
| 7.0–11.6 | 光标点盾牌 → 密码框（4 点）→ 闪光 → 侧栏分成两组 | 盾牌 → 密码（或系统指纹） |
| 11.6–16.4 | 光标点输入框下的 chip → 变「隐私对话」，行消失，右侧磨砂 + 恢复卡片 | 只作用于这一段对话 |
| 16.4–20.8 | 光标点盾牌 → 磨砂退去、分组折叠回平铺 | 再点一次，一切复原 |
| 20.8–26.0 | 结尾：安装命令、仓库地址、索引地址、盾牌 | 装一次，藏得干净 |

重新渲染：

```powershell
# 需要 Pillow 与 ffmpeg
python media/render-promo.py --out ..\promo.mp4 --cover ..\cover.png
```

## B 站文案（可直接粘贴）

**标题**

```
给 DSH 装个"隐私模式"：标记即消失，退出即复原 | dsh-privacy-mode
```

备选标题：

```
DSH 隐私模式：用密码或 Windows Hello，把插件、工作区和对话藏起来
```

**分区**：科技 → 软件应用（或 计算机技术）

**简介**

```
DeepSeek Harness（DSH）的隐私模式插件：把插件、工作区、对话标记为隐私后，
常规模式下它们不是"被禁用"，而是根本不参与组合——插件行没有、工具没有、提示词里也没有；
工作区与对话走 DSH 自带的归档，不删任何文件。进入隐私模式要密码（scrypt）或系统指纹
（Windows Hello / Touch ID，宿主机验签），退出后一切复原。

单对话隐私：输入框下的按钮只作用于当前这段对话——标记后从左侧工作区树消失，
内容留在磨砂后面，点"恢复显示"回来。

开源 MIT，本地运行，无网络请求、无遥测。
注意：这是前台锁，不是磁盘加密；被归档的会话文件仍在本地磁盘上。

安装（GitHub）：
plugin_manager install_bundle {"target": "github:huiyaoxingkong/dsh-privacy-mode#path:dsh-privacy-mode"}
plugin_manager set_bundle {"target": "dsh-privacy-mode", "enabled": true}

插件市场（DSH → 设置 → 插件 → Discover → 添加索引源）：
https://huiyaoxingkong.github.io/dsh-privacy-mode/index.json

仓库：https://github.com/huiyaoxingkong/dsh-privacy-mode
```

**标签**

```
DeepSeek,DeepSeekHarness,DSH,插件,隐私,开源,效率工具,Windows Hello,代码
```

**封面**：上传 `cover.png`（16:9，标题 + 盾牌），B 站会再裁一次，主体在中间。

## 上传步骤（B 站）

1. 打开 [创作中心 → 投稿](https://member.bilibili.com/platform/upload/video/frame)，上传 `media/promo.mp4`。
2. 封面用 `cover.png`；标题、简介、标签照上面粘贴。
3. 分区选「科技 → 软件应用」，标签勾选简介里那组。
4. 简介保留"非 DeepSeek 官方项目"这一句，避免被当成官方宣传。

## 合规与口径

- 说"非对称可见性"，不说"加密"：插件不改写、不加密任何会话文件。
- 说"归档"，不说"删除"：退出隐私模式时只改归档标记。
- 说"本机验证"：指纹/密码只在 Host 上校验，插件不联网。
