<div align="center">

# Codex Prism (macOS)

**面向 macOS 版 OpenAI Codex Desktop 的光学 UI 套件 · Prism Dock · 动静态壁纸工作室 · 像素伙伴**

[English](./README.md) | **简体中文 (当前)**

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-2563eb?style=flat-square)](./LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D%2022.0.0-16a34a?style=flat-square)](https://nodejs.org/)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-1e293b?style=flat-square)](#)

</div>

> **非官方声明、上游署名与开源协议说明**
>
> - **Codex Prism (macOS)（`codex-prism-mac`）是独立开源的非官方 macOS 移植版本**，基于 [**XiGuaOhh**](https://github.com/XiGuaOhh) 开发的 [**Codex Prism**](https://github.com/XiGuaOhh/codex-prism) 以及 [**RMvdesi**](https://github.com/RMvdesi) 原作 [**Obsidian Prism**](https://github.com/RMvdesi/obsidian-prism) 适配至 macOS 版 **OpenAI Codex Desktop**（`ChatGPT.app` / `Codex.app`，`com.openai.codex`）。本项目**与 OpenAI LLC、XiGuaOhh 及 RMvdesi 均无任何官方隶属或背书关系**。
> - 本项目整体遵循 **GNU General Public License v3.0（`GPL-3.0-only`）** 开源，所有上游版权声明、衍生修改说明与第三方开源致谢均完整保留于 [`LICENSE`](./LICENSE)、[`NOTICE`](./NOTICE) 与 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。

---

## 实机截图预览（macOS）

<div align="center">

![Codex Prism macOS 首页：Home Studio 用量面板、黑曜光晕、冬装四宠与飘雪](./assets/screenshots/home-studio.jpg)

<sub>首页实机效果：黑曜地平线光晕 · 字符波纹背景 · Home Studio 本地用量热力图 · 四宠冬装与输入区飘雪</sub>

</div>

| 上下文浅水玻璃瓶 & 本地配额遥测 | Prism Dock 实时光学样板 & 一键场景预设 |
| :---: | :---: |
| ![上下文浅水玻璃瓶与配额弹层](./assets/screenshots/context-vial.jpg) | ![Prism Dock 实时光学样板与场景预设](./assets/screenshots/prism-dock.jpg) |
| **实体试管 / 极简长条双模式**：浅水波动、上升气泡、模型窗口规格、实时 TPS / 首字耗时 / 缓存命中率，以及 5h 与周配额进度条 | **实时光学样板 + 场景预设**：一键切换灵动 / 专注 / 省电，四套明暗主题预览、双层 Prism/Aura 气泡与暗色光晕调节 |

---

## 致谢与 macOS 适配亮点

本项目基于 [**XiGuaOhh/codex-prism**](https://github.com/XiGuaOhh/codex-prism) 与 [**RMvdesi/obsidian-prism**](https://github.com/RMvdesi/obsidian-prism) 移植并持续扩展，专为 macOS 做了如下适配与增强：

- **零修改官方包与 Codex 26.1212 新壳层兼容**：按 `com.openai.codex` 自动识别官方 `ChatGPT.app` / `Codex.app`，通过 `lsof` + `ps` 校验本机回环 CDP 进程归属；完整适配 Codex 26.1212 的 `.app-shell-left-panel` 侧栏毛玻璃、`[data-app-shell-workspace-row]` 与 `[data-composer-body]` 壁纸透底。
- **傻瓜式双击管理工具与卡死启动恢复**：提供 Finder 双击即用的 [`Codex-Prism-Manager.command`](./Codex-Prism-Manager.command)（自动查找 Homebrew / nvm / Volta / fnm / asdf / mise 下的 Node.js）与交互式中文体检中心；遇到启动弹窗卡死时自动从 AppleScript 优雅退出逐级升级至 `SIGTERM` / `SIGKILL` 清理并重启。
- **Obsidian Prism 标志性体验完整移植**：
  - **上下文浅水波动玻璃瓶**：物理液面晃动、弯月面与气泡粒子，融合本地只读 Codex 模型目录与 5h / 周配额遥测。玻璃瓶、任务岛和首页统计会按需读取含对话正文的本地 rollout 日志。统计结果和缓存仅包含用量及元数据（如项目名、模型、日期），不保留或上传正文及工具参数。
  - **Home Studio 首页本地用量面板**：总览 / 模型 / 模型配额三页签、6 项核心指标卡、热力图与展开双栏模式，基于本地只读 rollout 与 SQLite 聚合。
  - **动态灵动岛（Dynamic Task Island）**：主区顶部居中避让标题栏，实时追踪 MCP 吐字速率 / 思考与生成状态 / Token 增量，悬停平滑展开详情抽屉（速率、缓存率、模型与一键跳至最新回复），长任务切回前台自动脉动提醒。
  - **统一版本一键升级与 macOS 120Hz 低占用优化**：自动识别 Homebrew / Git / 源码包安装，Dock 内单按钮「软件更新」前后端同步升级并自动热重启（Homebrew 用户跑 `brew upgrade` 后守护进程也会自动感知热重载）；针对 120Hz ProMotion 屏幕消灭空转 rAF，前台全特效静置 GPU/渲染器 CPU 低至 `< 0.5%`。
  - **像素伙伴与互动图鉴**：物理跳跃过渡动画、18 项互动图鉴、4 宠亲密度卡片、自由编队、全员冬装与打字飘雪。
  - **光学与性能进阶**：双层 Prism / Aura 用户气泡、实时光学样板与三档一键场景预设、首页地平线光晕（支持 `暗色光晕` 三档 + `棱镜 / 霓虹` 风格、鼠标微光、归潮与发送升空光爆）、MacBook 离电自动省电守护。
- **macOS 原生细节**：安装 Spotlight 可搜的 `~/Applications/Codex (Prism).app` 启动器与用户级 `LaunchAgent` 后台守护，适配 macOS 红绿灯/标题栏避让、`⌥ + ⇧ + P` 快捷键、macOS 字体预设与系统软链校验。

## 只想使用原生配色？

先下载并解压源码，直接在浏览器打开 [native-themes.html](./native-themes.html)。选择一套配色与强调色，点「复制主题码」，再到官方客户端的「设置 → 外观」里导入对应的深色或浅色主题。这个本地页面不用安装、登录或启动 Prism，不连接客户端，也不打开调试端口。浏览器禁止写入剪贴板时可以手动复制。

已安装完整版可在「外观 → 原生主题导出」单独关闭或启用复制入口。只有点击复制时才生成当前配色的主题码，包含可用的界面和代码字体名称，以及已取样的强调色。它不包含壁纸文件、路径、聊天、脚本或账号信息。字体需要本机已安装。以[官方外观设置](https://developers.openai.com/codex/app/settings)的导入预览为准，分享格式可能随客户端版本变化。保留原来的主题码便于恢复。

完整版通过本机调试接口在窗口中运行脚本。它是非官方扩展，无法保证符合所有使用条款或账户零风险。只想保留配色的用户可先导出，按下文卸载完整版，彻底退出客户端（`⌘Q`），再从 `/Applications` 重新打开官方入口并导入。关闭面板或关掉特效不会关闭已经启动的调试端口。导入码不会安装壁纸、桌宠或动效。

## 演示同款视频壁纸「极光流光」

[![蓝紫色光带交错的极光流光壁纸](./assets/spectrum/preview.jpg)](https://raw.githubusercontent.com/XiGuaOhh/codex-prism/main/assets/spectrum/Prism-Spectrum.mp4)

按 **`⌥ + ⇧ + P`**（`Option + Shift + P`），打开 **壁纸 → 精选**，点第一张 **极光流光**（再次点击已选中的壁纸即可取消）。视频随插件安装，离线静音播放，保留全部 16 个本地导入名额。新版会提前缓冲下一轮画面，让光带在循环时自然衔接。

[下载无缝循环版（MP4，1920 × 1080，60 帧/秒，12 秒，约 18 MB）](https://raw.githubusercontent.com/XiGuaOhh/codex-prism/main/assets/spectrum/Prism-Spectrum.mp4)。旧版用户也可以在 **壁纸 → 导入图片或视频** 里选择这个文件。

想调出演示里的通透感，可以用 **黑曜**，开启 **壁纸智能取色**，把折射强度调到 94%、光效强度调到 81%。在 **壁纸 → 光学调节** 里设置底色遮罩 9%、景深模糊 0 px、面板浓度 39%、气泡浓度 54%、对话蒙版 3%。

## 外观和交互

按 **`⌥ + ⇧ + P`** 或点击标题栏右侧的棱镜。拖动面板左缘可在 380 到 560 像素之间调宽度，双击恢复到 424 像素。图钉可固定面板，窗口够宽时对话区会自动让位。在面板内按 **1–5** 切换页签，按 **Esc** 收起。右键页签可隐藏，误操作后可以撤销，也可以从系统页重新显示。

| 页签 | 用法 |
| --- | --- |
| 外观 | 顶部提供 **实时光学样板** 与 **灵动 / 专注 / 省电** 一键场景预设；黑曜、暖炭、冷晶和暖白提供即时预览。另可调节 **上下文玻璃瓶**、**首页布局**、**暗色光晕（柔和/均衡/鲜明 + 棱镜/霓虹）**、原生配色、强调色、双层 Prism/Aura 气泡材质、圆角、液态玻璃、字符波纹、Dot 背景适配与沉浸式标题栏。 |
| 壁纸 | 内置一段极光视频和六幅本机绘制的风景。支持收藏、最近使用和本地图库，最多保留 16 个本地文件。图片支持 PNG、JPEG、WebP、GIF、AVIF，最大 25 MB。视频支持 MP4 或 WebM，最大 50 MB，默认失焦暂停。 |
| 动效 | 关闭、轻微、顺滑和灵动四档，包含 **离电省电守护（MacBook 拔电自动暂降动效，插电自动恢复）**、平滑光标、任务反馈（任务流光 / **升级版可悬停展开灵动岛** / 桌宠工作台）、渲染性能、智能节能，以及本机界面与代码字体和连字。 |
| 伙伴 | 默认紫猫和 Clawd，支持 **自由编队**（任选 1～4 只、排序与换领队）、**18 项互动图鉴与亲密度卡片**、跳跃物理过渡动画、全员/单独冬装换装、打字落雪、迷你蟹与 11 种昼夜摆件。可点击、长按、拖动或堆叠伙伴。 |
| 系统 | 总开关、语言、页签管理、检查更新、支持与致谢、界面重置（保留图库与收藏）。 |

在 **系统 → 支持与致谢** 里，可以访问本仓库 [codex-prism-mac](https://github.com/Rentrer/codex-prism-mac) 以及上游项目 [XiGuaOhh/codex-prism](https://github.com/XiGuaOhh/codex-prism) 与 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)。

导入的副本和缩略图保存在 `~/.codex-prism/wallpapers`。移除会删除图库里的导入副本，保留源文件和迁移备份。互动进度保存在本机窗口的 Prism 专用存储键中。壁纸默认关闭，再次点击已选中的壁纸卡片即可取消。应用更新后可以通过下文的探针检查布局兼容性。

### 智能配色、玻璃和任务联动

- 打开 **外观 → 壁纸智能取色**，再到 **壁纸** 选择图片、视频或内置场景。颜色会应用到光标、输入框边光、对话气泡和面板控件。手动强调色优先，重新启用智能取色会回到「随主题」。关闭壁纸时自动使用主题色。
- **外观 → 液态玻璃** 可以调节折射强度。输入框边缘折射背景，指针经过时会出现高光。关闭动效后高光不再跟随指针。系统要求减少透明度时会关闭玻璃层。
- **伙伴 → 任务联动** 提供敲键盘、庆祝、抱头三种预览。伙伴根据当前任务的界面状态做出反应，预览不会发送消息。只有明确显示回复完成时才庆祝。手动停止时点头，遇到可识别的错误标记时抱头，状态不明时回到待机。请使用「顺滑」或「灵动」。
- 平滑光标按字体大小居中。14 像素的正文对应约 14 像素高、1.5 像素宽的光标。附件和较高的空行不会将光标拉长。

取色在本机对 40 × 28 的缩略图进行计算，视频只采样一帧。取色结果只存在当前窗口的内存中。任务联动仅读取控件与状态标记，不解析对话正文。

### 输入框和模型菜单

- 平滑光标与正文等高。输入或换行时，编辑区会滚动到当前行。手动滚动查看前文时，光标不会把视图拉回去。
- 发送按钮、模型选择和推理强度滑块跟随强调色。悬停在上下文圆环上可查看用量条，达到 80% 时变为琥珀色，达到 92% 时变为红色。弹层和选项动效跟随系统的减少动态效果设置。
- 常规宽度下，一行最多可并排显示六张图片。空间不足时可以横向滚动，新增图片会自动滚入视野。移除按钮位于缩略图右上角内侧。

### 任务反馈与渲染性能

按 **`⌥ + ⇧ + P`** 打开「动效」。以下七项默认开启，开关各自保存。用「写代码」「测试」「待确认」在当前窗口预览，不会发送消息、运行命令或批准请求。

| 任务反馈 | 效果 |
| --- | --- |
| 任务流光 | 任务开始时，主题色沿输入框绕行一次。检测到正式回复完成时回闪，手动停止和出错时不回闪。 |
| 灵动岛 | 在对话顶部显示活动和计时，结束后自动收起。文件数和测试结果只在当前界面有明确标记时显示，计时从本窗口观察到任务开始算起。 |
| 桌宠工作台 | 伙伴使用像素终端和键盘，识别到测试时戴护目镜，等待确认时举牌。需要开启「伙伴」，可与原有的任务庆祝动作分别控制。 |

活动识别仅读取当前轮次的界面状态、简短活动标签和辅助功能标签。标记不完整时显示普通工作状态。使用「顺滑」或「灵动」查看动态效果。系统要求减少动效时保留静态状态提示。

| 渲染性能 | 行为 |
| --- | --- |
| 自适应帧率 | 仅在绘制光效时采样帧间隔。持续掉帧时降低装饰绘制频率，稳定后逐级恢复。 |
| 高刷新率适配 | 按窗口实际收到的动画帧估算刷新率。边光和玻璃高光优先响应指针，大面积背景以较低频率刷新。 |
| 长对话优化 | 从第 24 轮起，仅在视口附近和最新轮次处理气泡边光，移除远处的气泡模糊和阴影。保留正文、搜索、选区和滚动布局。 |
| 后台深度休眠 | 窗口隐藏或最小化时释放光效画布、玻璃贴图和桌宠渲染器，暂停视频壁纸。恢复可见时重建。窗口可见但失焦时，由下方的失焦节能和壁纸暂停开关控制。 |

### 智能节能

**动效 → 智能节能** 有五个独立开关，默认开启。保留原有强度、壁纸、取色、玻璃与桌宠设置。多个暂停条件叠加时，全部解除才会继续播放。

| 开关 | 效果 |
| --- | --- |
| 按需渲染 | 静置约 4.8 秒后保留画面，让闲置桌宠和装饰停止重复绘制。指针、键盘或任务变化可以唤醒。 |
| 智能视频降帧 | 内置极光流光在静读时切换到 1080p 30 帧，交互后回到 60 帧。按整秒片段衔接，使用同一个播放器，保持原速。 |
| 滚动冻结壁纸 | 浏览对话时暂停在当前帧，滚动停下后恢复。输入框内部滚动不会单独触发。 |
| 失焦自动节能 | 窗口仍然可见但失焦时暂停视频和装饰，保留任务状态。要让后台视频继续播放，还需关闭「壁纸 → 失焦时暂停视频」。 |
| 输入优先 | 输入、中文选词时停住视频，推迟新玻璃贴图生成，保留光标和编辑。输入结束约 300 毫秒后恢复。 |

内置视频多带一份约 8.2 MB 的同源低帧率版本。两份素材仅在选中此壁纸时送入渲染窗口，同时只播放一条视频流。播放器不支持分段时退回普通循环。高帧率导入视频没有备用轨道，仅尝试把显示帧率限制在约 30 帧，原文件和解码速度保持不变。若刷新过慢、画布过大或绘制开销高，会退回原生显示。实际节能程度取决于显卡、视频和窗口大小。

### 其他性能选项

在 **动效 → 性能** 中还可分别选择以下两项。两项默认关闭，切换时保留原有外观设置。

- **Prism 轻量模式** 保留主题、壁纸、光标和伙伴。它以静态光晕代替动态边光、字符波纹和实时玻璃折射，适合长对话或希望降低渲染负担的场景。
- **简化 Codex 动效** 减少侧栏、对话、输入区和菜单的过渡效果。保留进度提示和键盘操作。它只作用于当前受 Prism 管理的界面，不会改变 Codex 偏好、模型或推理速度。

常规模式下，首次输入和切换发送按钮不再触发整页扫描或一轮光晕动画。滚动对话时，光晕和粒子保持在当前画面，输入框暂时停用玻璃折射，底色、透明度和基础模糊保持不变。停下后自动恢复折射。模型列表直接切到最终高度，整层淡入。上下文卡片在窄窗口或大字体下会自动换行。

## 首页布局和上下文用量

按 **⌥⇧P → 外观 → 首页布局** 切换。**看板**显示本地统计和热力图，**居中**保留光晕与字符波纹，**原生**沿用 Codex 首页布局并暂停这两种背景动效。原先关闭首页统计的用户会沿用居中模式。后两种布局均停止请求首页统计。

点击输入框旁的上下文百分比查看详情。优先采用当前会话上报的可用窗口，单独显示本地配置窗口和自动压缩阈值。已知阈值落在可用窗口内时，试管和进度条会显示刻度。未配置阈值时显示「模型默认」。压缩完成后显示「—」，新用量到达后恢复液面。Prism 不会自动执行压缩。

Prism 在后台只读检查系统、用户、受信任项目的 TOML 配置及所选配置档，配置变动在后续轮询时生效。仅将窗口大小和压缩阈值传入界面。能匹配当前会话的客户端配置回报优先，启动参数或托管设置可能与本地文件不同。续写时重新查询 SQLite 日志索引。日志尾部没有用量时，最多向前检查 32 MiB 和 8 层会话，只继承分叉点之前的记录。

## 运行方式

- **零修改官方 `.app` 包 · 完整保留签名**
  - **绝不修改** `/Applications/ChatGPT.app`、`app.asar`、登录凭据或 Codex 本地数据库。
  - 按 `CFBundleIdentifier == "com.openai.codex"` 自动识别官方 `ChatGPT.app` / `Codex.app`，通过本机回环调试参数（`--remote-debugging-address=127.0.0.1 --remote-debugging-port=<port>`）启动并用 `lsof` 校验端口进程归属。
  - 部署原生启动器 `~/Applications/Codex (Prism).app` 与用户级自启守护 `~/Library/LaunchAgents/com.codex-prism.daemon.plist`（以及原版兜底脚本 `~/.codex-prism/LaunchOfficialCodex.command`）；自动跳过 `/avatar-overlay`、宠物悬浮窗与扩展子窗。

---

## 快速安装与使用（macOS · Node.js >= 22）

运行和安装无需任何第三方 `npm` 依赖，提供 **双击图形菜单（推荐新手）** 与 **命令行** 两种方式：

### 方式一：Finder 双击一键管理（推荐）

下载或克隆本仓库后，直接双击根目录下的 **[`Codex-Prism-Manager.command`](./Codex-Prism-Manager.command)**（或在终端运行 `npm run manage`），按数字即可完成全部操作：

- **`[1]` 一键安装 / 更新并启动 Codex (Prism)**：自动部署启动器、注册后台守护，并检测是否需要重启普通模式的 Codex。
- **`[2]` 启动 / 重启 Codex (Prism)**：内置 26.1212 启动弹窗卡死恢复机制。
- **`[3]` 一键体检与 Codex 26.1212 兼容诊断**：以 ✅ / ⚠️ / ❌ 直观展示所有检查项，并支持一键自动修复。
- **`[4]` 检查并一键统一升级**：自动按 Homebrew / Git 同步升级前后端并热重启后台，无需手动重开 Codex。
- **`[5]` 停止后台守护** / **`[6]` 卸载（保留壁纸与设置）** / **`[7]` 彻底卸载** / **`[8]` 查看最近后台日志**。

> 双击脚本会自动探测 `PATH`、Homebrew（Apple Silicon / Intel）、Volta、nvm、fnm、asdf 与 mise 下的 Node.js；若未安装会给出清晰安装提示。

### 方式二：终端命令行

```bash
git clone https://github.com/Rentrer/codex-prism-mac.git
cd codex-prism-mac

# 1. 一键安装启动器 App、注册 LaunchAgent 守护并直接启动 Codex (Prism)
node bin/codex-prism.mjs install --launch --restart
# 或分步执行：
# npm run install:codex
# npm run launch -- --restart

# 2. 一键中文体检（支持 Codex 26.1212 兼容检查，加 --json 输出机器格式）
npm run doctor
npm run probe
npm run status
```

### 日常使用
- 按 **`⌥ + ⇧ + P`**（`Option + Shift + P`，或点击标题栏棱镜图标）打开/收起 **Prism Dock**。
- 日常可通过 Spotlight / 访达打开 **`~/Applications/Codex (Prism).app`**（或 `npm run launch`）；本地配置与壁纸保存在 `~/.codex-prism/`。

### 卸载与还原

```bash
# 停止守护、移除 LaunchAgent 与启动器 App，并热还原 Codex 原生外观（默认保留壁纸与设置）
npm run uninstall:codex

# 连同本地配置与壁纸目录一并彻底清理
node bin/codex-prism.mjs uninstall --purge
```

---

## 工程验证命令

```bash
npm test            # 运行单元测试（配置规范、目标过滤、前端打包语法校验、隐私合规门禁）
npm run test:gates  # 运行开源隐私泄露、危险操作与 GPL-3.0 署名门禁自检
npm run probe       # 运行只读 Codex 窗口 DOM 锚点探针
```

### 可选的浏览器回归测试

以下命令只为测试安装 `playwright-core`。在 macOS 上可通过环境变量 `PRISM_BROWSER_PATH` 指向本机 Chromium 浏览器（如 Google Chrome）。测试使用独立的示例页面，不读取 Codex 对话。

```bash
npm install --no-save --package-lock=false playwright-core@1.66.0
PRISM_BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:renderer
```

测试会对比侧栏和对话区开启壁纸前后的像素，检查宽窄窗口下的底部遮罩，模拟拼音输入、选字、换行和滚动，验证附件下的光标高度、智能取色、玻璃层及任务状态切换。
