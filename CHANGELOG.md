# 更新日志 · Changelog

## [v0.3.1](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.1) · 2026-12-21

**[下载 macOS 完整包](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.1/Codex-Prism-macOS-v0.3.1.zip)** · [SHA-256 校验文件](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.1/SHA256SUMS.txt) · [签名清单](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.1/release-manifest.json) · [对比 v0.3.0](https://github.com/Rentrer/codex-prism-mac/compare/v0.3.0...v0.3.1)

本次更新带来了 **应用内一键在线更新与托管运行目录**，并包含多项启动速度、渲染复用与可靠性优化。

> **从 v0.3.0 升级的 ZIP 用户**：仅本次需要下载 v0.3.1 完整包并运行 `Codex-Prism-Manager.command` 选 **[1]** 完成首次托管迁移（完成后可删除原下载目录，原有壁纸与配置保留在 `~/.codex-prism/`）。从 v0.3.1 起，后续版本均可直接在 Prism Dock 内一键在线下载并热重载，无需退出 Codex。

### 应用内在线更新与发布校验

- **Ed25519 签名更新清单**：发布时生成绑定版本号、单调构建号、源码提交、文件大小、SHA-256、最低环境要求与中英文更新说明的 `release-manifest.json`。仅在 DNS/超时/临时 5xx 网络故障时允许回退维护者官方镜像，签名或哈希异常立即删文件并中止。
- **统一托管安装与一键热更新**：首次 ZIP 安装自动托管到 `~/.codex-prism/update/versions/`，Prism Dock「系统 → 软件更新」提供自动检查开关（空闲时仅查清单，不自动下载）与单一主按钮「立即更新」，支持暂停与 `Range 206` 断点续传、ZIP 路径穿越/软链拦截、独立进程预编译校验，以及不退出 Codex 的后台与页面热重载。
- **任务感知防打扰与双层自动回滚**：后台检查与应用更新会感知所有 Codex 窗口的任务执行、审批等待与中文输入状态，忙碌时温和提示并可等待空闲自动应用；切换后执行 8 项运行时健康检查（含多窗口重挂载、Dock 与主机绑定），失败时自动回滚上一版并在面板内联查看日志。

### 性能、兼容性与稳定性

- **切换复用与启动提速**：跨面板切换复用对话光晕、首页涟漪、伙伴舞台、天气画布、液态玻璃与用量状态；压缩运行时 CSS、延后首帧光效编译、异步延迟传输壁纸并加速 CDP 端口发现与统计线程。
- **主题可读性与统计修正**：修复浅色/深色跨极性主题下的 Diff 与搜索面板可读性；结构化解析 rollout 元数据修正首页统计计数；加固守护进程锁恢复、窗口同步与优雅退出隔离，改进用量胶囊适配与抚摸伙伴手势。

### English

- **Signed In-App Online Updates & Managed Installs**: First-time ZIP installs now self-host under `~/.codex-prism/update/versions/` so you can safely delete the unzipped download folder while preserving `~/.codex-prism/` settings and wallpapers. Subsequent releases update with one click inside Prism Dock (**System → Software updates**) using Ed25519-signed `release-manifest.json`, `Range 206` pause/resume, safe ZIP central-directory inspection, Codex task/IME-aware scheduling, 8-point health checks, and automatic rollback — all without quitting Codex.
- **Runtime & Startup Performance**: Reuse conversation glow, home ripples, mascot stages, weather canvases, liquid glass, and quota state across pane switches; compact the CSS bundle, defer first-paint optics, stream wallpapers asynchronously, and speed up CDP discovery.
- **Reliability & UI Fixes**: Keep diffs and search panels legible across light and dark themes, parse rollout metadata structurally for accurate Home usage counts, harden daemon lock recovery and shutdown isolation, and refine usage chips and companion petting gestures.

---

## [v0.3.0](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.0) · 2026-12-19

**[下载 macOS 完整包](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.0/Codex-Prism-macOS-v0.3.0.zip)** · [SHA-256 校验文件](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.0/SHA256SUMS.txt) · [对比 v0.2.2](https://github.com/Rentrer/codex-prism-mac/compare/v0.2.2...v0.3.0)

这次更新把用量信息放到了三个常用位置。打开首页，可以回看一天中哪些时段最忙。进入对话，可以看到还剩多少上下文。任务运行时，悬停在灵动岛上就能查看计划进度和输出速度。

> **从 v0.2.1 或 v0.2.2 升级，请使用完整包。** 本次同步更新了界面、后台和配置格式，旧版「界面热更新」无法安装 v0.3.0。无需先卸载，原有设置和壁纸保存在 `~/.codex-prism/`。

### 安装与升级

1. 准备好 macOS 版 Codex Desktop 和 **Node.js 22 或更高版本**。无需运行 `npm install`。
2. 解压完整包，把 `codex-prism-mac` 文件夹放到打算长期保留的位置。双击其中的 `Codex-Prism-Manager.command`，选择 **[1] 安装 / 更新并启动**。也可在该目录运行 `npm run manage`。
3. 打开 Codex 后按 **⌥ ⇧ P** 进入 Prism Dock。若启动或显示异常，可在管理工具中选择 **[3] 体检**。

### 首页看板、用量胶囊与任务灵动岛

- **Home Studio** 新增看板、居中、原生三种首页布局。看板支持按项目、主会话和子代理筛选，热力图可切换 182 天或 365 天。点击具体日期可查看 24 小时分布和主会话、子代理各自的用量。
- **上下文玻璃瓶与用量胶囊** 显示上下文占比、输出速度、首字耗时、缓存命中率和可用的 5 小时及每周配额。可分别查看本次请求和会话累计缓存命中率。缺失数据与真实的 0% 分开处理。
- **上下文预警** 按可用窗口与已知自动压缩阈值中较小的一项计算。默认在 80% 提醒，可调整或关闭。卡片里的 `/compact` 只会填入空输入框，由你决定是否发送。要恢复 Codex 自带的圆环，可在「外观」关闭「隐藏原生上下文圆环」。
- **切换会话与唤醒窗口** 时，按主机和会话分别恢复读数。压缩后，输入框保留上次有效百分比并提示等待更新，灵动岛等新数据到达再显示。数字区域预留宽度，减少流式输出时的跳动。
- **任务灵动岛** 跟随当前对话，展示思考、生成、等待审批等状态。悬停展开，点击固定，按 Esc 收起。详情可查看计划进度、工具调用、文件变更、输出增量和速度曲线，也能跳到最新回复。修复切换窗口、休眠恢复和连续任务之间的计时与状态错位。

### 伙伴、壁纸与输入体验

- **伙伴小世界** 随本地时间和季节切换，也可固定时段。樱花、落叶、细雨、萤火、飘雪可独立显示或跟随小世界。伙伴会接花瓣、追萤火、在雪地留下脚印。开始输入或执行任务时会让出空闲互动。旧版飘雪偏好会迁移，冬装仍可单独设置。
- **外观与动效** 增加实时预览、灵动 / 专注 / 省电预设、双层对话气泡和首页光晕。设置页、吸顶栏和菜单与壁纸衔接，弹窗保留实色背景。性能模式会关闭菜单模糊。
- **输入框与 Dot** 修复首页和会话底部单行空输入框的光标过长、偏下问题，补齐单行布局中的用量胶囊，并避免在 Dot 输入区加载首页看板。

### macOS 管理、性能与数据

- **完整版本更新** 让界面和后台一起升级。Git 安装会先检查未提交改动，只允许快进更新。ZIP 安装可从「系统 → 软件更新」打开发布页下载新包。启动器版本与项目版本保持一致。
- **长对话与节能** 减少重复扫描、样式重算和折叠灵动岛的刷新。首页统计按日志增量更新，后台工作线程负责读取和汇总。MacBook 可启用离电省电守护。新增 Chrome 性能回归测试，检查局部文字更新是否导致整段对话重新计算样式。
- **本地数据** 用量功能按需只读访问本机 Codex 日志和索引。统计缓存包含用量、项目名、模型及日期等元数据，不保留或上传消息正文和工具参数。仅有数据库汇总时，看板会标明估算值。

### English

**Upgrading from v0.2.x?** Download the [full macOS ZIP](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.0/Codex-Prism-macOS-v0.3.0.zip). The UI, daemon and configuration changed together. The old UI updater cannot install this release. With Codex Desktop and Node.js 22+ installed, extract the folder to a permanent location, open `Codex-Prism-Manager.command` and choose **[1]**. Existing settings and wallpapers stay in `~/.codex-prism/`. Press **⌥ ⇧ P** to open Prism Dock.

- **Home Studio** adds three home layouts, project and subagent filters, 182/365-day heatmaps and an hourly breakdown for a selected day.
- **Context and quotas** include a glass vial, configurable warnings, time to first token, output speed, request and session cache rates, and quota windows. Readings stay separate across hosts and chats. After compaction, the composer marks the last reading as pending until a fresh sample arrives.
- **Task Island** expands on hover and pins on click. Follow plan progress, tool calls, file changes and live speed, then jump to the latest response. Timing and task ownership recover across window switches and sleep.
- **Companions and optics** gain seasonal scenes, five independent weather effects, live previews and power presets. Settings and menus blend with the wallpaper. Empty single-line composers now keep the caret centered.
- **Maintenance** adds a Mac manager, diagnostics, full-version updates, incremental local statistics and a Chrome style regression check. Usage features read local logs on demand. Statistics retain metadata and counts without storing or uploading message bodies or tool arguments.

[中文指南](https://github.com/Rentrer/codex-prism-mac/blob/v0.3.0/README.zh-CN.md) · [English guide](https://github.com/Rentrer/codex-prism-mac/blob/v0.3.0/README.md) · [Credits](https://github.com/Rentrer/codex-prism-mac/blob/v0.3.0/NOTICE)

感谢 [XiGuaOhh/codex-prism](https://github.com/XiGuaOhh/codex-prism)、[RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)、[huan646943/obsidian-prism-for-codex](https://github.com/huan646943/obsidian-prism-for-codex) 及各位贡献者。Codex Prism (macOS) 是非官方开源项目，采用 GPL-3.0-only 许可。

---

## [v0.2.2](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.2.2) · 2026-12-15

面向 **macOS 版 OpenAI Codex Desktop**（`com.openai.codex`）的光学背景、跨极性主题、壁纸清晰度与启动速度全面优化版本。需要 Node.js 22 或更高版本，无需 `npm install`。

### 这次更新了什么

- **macOS 背景与壁纸层深度适配**
  - 修复 macOS 专属 `.macos-window-backdrop`（`z-index: -1`）盖住 `#codex-prism-wallpaper-layer`（`z-index: -2`）导致壁纸被遮挡的问题。
  - 清理 macOS `native` 窗口壳层的 `[data-app-shell-page-surface]` 与侧栏 `.app-shell-left-panel::after` 溢出色条；统一 `[data-app-shell-surface-backing]` 与 `[data-app-shell-main-surface]` 的背景与蒙版，消除顶部 46px 标题栏下方断层。
  - 修复对话页底部偏移容器（`--thread-content-x`）导致的右侧模糊层裁切竖缝。
  - 为 macOS `header[data-app-shell-titlebar]` 适配通透 / 磨砂 / 沉浸三种沉浸式标题栏样式。
  - 全局透明化输入框内层 `[data-composer-body]`，确保关闭液态玻璃、轻量模式或窗口失焦时材质一致。
- **Obsidian Prism 跨极性主题 Token 完整映射**
  - 补齐 `--theme-variant`、`--gray-0`～`--gray-1000` 以及 Codex 100+ 静态颜色 Token（图标、不透明弹窗/下拉、代码块底色、边框、悬停态、用户气泡与原生壁纸染色变量），彻底解决宿主浅色 + Prism 深色（或反之）时的黑图标与白块问题。
- **壁纸清晰度、通透默认档与交互改进**
  - 内置程序化风景在 Retina（`dpr >= 1.5`）屏下升级为 `2560×1440` 并改用 `canvas.toBlob` 后台异步编码；`blur = 0` 时完全关闭模糊滤镜走 1:1 锐利渲染。
  - 移除壁纸模式下硬编码的上下暗角雾层，默认光学参数调优为清透档（`blur: 0px`、`dim: 8%`、`panelAlpha: 38%`、`bubbleAlpha: 50%`、`convOverlay: 4%`）。
  - 支持点击已选中的壁纸卡片**再次点击即可取消**。
  - 新增对话底部地平线呼吸光晕状态机（`conv-aura.js`）与独立冬日落雪画布（`snow-scene.js`）。
- **启动与打开速度优化**
  - 守护进程新增 `SIGUSR1` 即时唤醒与窗口加载期 `120ms` 自适应快轮询，稳态采用缓存回环校验，消除 2.5s～5s 的冷启动空等。
  - 视频壁纸改为每轮批量推送 6 切片（CDP 往返减少 6 倍）；Prism Dock 空闲预渲染，首次打开延迟减半。
- **macOS 工程化收尾**
  - 生成并内嵌本仓库独立的 P-256 热更新验签公钥（`src/updates/publisher.pub`）。
  - 统一 macOS 优先字体栈、快捷字体预设、`⌘C` / `⌥ + ⇧ + P` 提示及中英文文档。

### 附件说明

| 文件 | 用途 |
| --- | --- |
| [Codex-Prism-macOS-v0.2.2.zip](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.2.2/Codex-Prism-macOS-v0.2.2.zip) | macOS 完整安装包（含前端、后台与内置极光视频壁纸） |
| [codex-prism-ui.json](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.2.2/codex-prism-ui.json) | 签名热更新界面包（供 Prism Dock「系统 → 界面热更新」自动验签下载） |
| [SHA256SUMS.txt](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.2.2/SHA256SUMS.txt) | 完整包与签名界面包的 SHA-256 校验值 |

### English

**v0.2.2** brings full macOS Codex Desktop optical background adaptation, cross-polarity Obsidian Prism theme token mapping, Retina wallpaper clarity, click-again-to-cancel wallpapers, and startup/dock speed optimizations:

- **macOS Background & Shell Fixes**: Hides `.macos-window-backdrop` under wallpapers, clears `.app-shell-left-panel::after` corner seams, unifies `[data-app-shell-surface-backing]` and `[data-app-shell-main-surface]`, counter-offsets `--thread-content-x` on the conversation footer blur strip, maps Clear/Frosted/Focus title styles to macOS `header[data-app-shell-titlebar]`, and keeps `[data-composer-body]` transparent across all modes.
- **Cross-Polarity Theme Bridge**: Maps `--theme-variant`, `--gray-0..1000`, and 100+ Codex static tokens (icons, opaque popovers/dropdowns, code blocks, borders, hover states, message bubbles, native wallpaper tint tokens) so Dark Prism on Light Codex (and vice versa) renders cleanly.
- **Clarity & UX**: Renders Retina `2560×1440` built-in scenes asynchronously via `canvas.toBlob`, removes hardcoded dark fog gradients, tunes crisp defaults (`blur: 0px`, `dim: 8%`, `panelAlpha: 38%`, `convOverlay: 4%`), and lets you click an active wallpaper tile again to turn it off.
- **Speed**: Adds `SIGUSR1` instant daemon wake-up, `120ms` adaptive fast-polling during launch, 6× batched video slice transfer, and idle Prism Dock pre-rendering.
- **Signed macOS Updates & Docs**: Ships repository-owned P-256 `publisher.pub` and cleans up all Windows documentation/font leftovers.

---

## [v0.2.1](https://github.com/XiGuaOhh/codex-prism/releases/tag/v0.2.1) · 2026-12-14

**正在用 v0.2.0？** 按 **Alt + Shift + P → 系统 → 界面热更新 → 检查更新**，选择 **更新到 v0.2.1** 并确认。看到界面版本 **v0.2.1** 就完成了。无需重装、退出 Codex 或手动下载 JSON。

首次安装、v0.1.x 及更早版本，或面板没有「界面热更新」时，请下载 [Windows 完整包](https://github.com/XiGuaOhh/codex-prism/releases/download/v0.2.1/Codex-Prism-v0.2.1-Windows.zip)。适用于 Windows 版 Codex Desktop（MSIX），完整安装需要 Node.js 22 或更高版本。

### 这次更新了什么

- **Dot 背景适配**　修复深浅色主题下聊天区盖住壁纸、头像下方出现黑色渐变、输入框底部出现实色横条的问题。保留底部 16 像素间距，头像名牌改用半透明主题色。Dot 与主聊天区共用壁纸，不会多开一路视频。
- **沉浸式标题栏**　在「外观」中选择通透、磨砂或沉浸。沉浸模式下菜单常驻，鼠标移入或键盘聚焦时提亮。磨砂只处理菜单区域，开启轻量模式时停用这层模糊。开启「失焦自动节能」后，切到其他窗口时也会暂停模糊。
- **桌宠自由编队**　在「伙伴」里点头像任选 1～4 只。拖动名字或用左右方向键调整出场顺序，点名字设为领队。领队负责任务动作，互动图鉴显示它的经验。可以只选紫猫和小龙，也可以让蓝鲸单独出场。关闭后恢复原来的单只、双宠或全员预设。
- **全员冬装**　紫猫有粉色耳罩，小龙有金色风镜和绿色围巾，蓝鲸有针织帽，Clawd 保留红色套装。可逐只选择冬装。「打字落雪」独立开关，关掉落雪也能穿冬装。

「外观」里的 Dot 背景适配和沉浸式标题栏默认开启，均可单独关闭。不会自动打开壁纸或更换原有阵容。自由编队默认关闭。旧版已开启「冬装与打字落雪」的用户会保留两项效果。

### v0.2.0 如何热更新与回退

1. 先完成正在进行的壁纸导入。只有手动点击「检查更新」才会访问 GitHub。确认后，Prism 会下载签名界面包，核对版本、文件清单和维护者签名，再切换已连接的主窗口和独立对话窗口。壁纸可能短暂重新加载。
2. 在「系统 → 界面热更新」查看 **v0.2.1**。热更新只替换界面，安装目录和后台仍显示 **v0.2.0** 属于正常现象。原有主题、壁纸和常规设置保留。新增外观、编队和冬装选项由 Prism 在本机窗口存储中保存，回退后不影响旧版的冬装开关。以后改用 v0.2.1 完整包，在面板首次保存设置时会一并迁入本机配置。
3. 想恢复旧界面，可在同一位置点 **回退到 v0.2.0** 并确认，支持一次离线回退。面板无法打开时，在原安装目录运行 `npm.cmd run update:reset`，将更新缓存移到备份，恢复该安装包自带的界面。完整安装 v0.2.1 后，这条命令恢复的是 v0.2.1。
4. 如果 GitHub 暂时限流或下载失败，稍后再检查，或使用下方完整包。校验失败时请保留原版，勿手动替换缓存。

### 新装或从更早版本升级

**使用 ZIP**　将完整包解压到一个新的、长期保留的目录。在解压后的 `codex-prism` 文件夹中确认能看到 `package.json`，打开 PowerShell，依次运行以下命令。无需先卸载，也无需运行 `npm install`。

```powershell
npm.cmd run install:codex
npm.cmd run status
```

**使用 Git**　仅在原仓库的 `main` 分支且 `git status --short` 没有输出时使用以下方式。如有本地改动，保留原目录并使用 ZIP。若某一步失败，请停止后续步骤。

```powershell
git fetch origin tag v0.2.1
npm.cmd run stop
git merge --ff-only v0.2.1
npm.cmd run install:codex
npm.cmd run status
```

从开始菜单打开 **Codex (Prism)**，按 **Alt + Shift + P → 系统** 确认版本。若仍看不到面板，先保存工作，从系统托盘完全退出 Codex，再用此入口启动。仍有问题可在新安装目录运行 `npm.cmd run doctor`。

请保留新安装目录。升级前可备份 `%USERPROFILE%\.codex-prism\config.json` 和同目录下的 `wallpapers`。不要运行 `--purge` 或从旧目录再次卸载，以免清除数据或移除新的启动入口。

### 附件怎么选

| 文件 | 用途 |
| --- | --- |
| [Codex-Prism-v0.2.1-Windows.zip](https://github.com/XiGuaOhh/codex-prism/releases/download/v0.2.1/Codex-Prism-v0.2.1-Windows.zip) | 完整安装，包含界面、后台和内置资源 |
| `codex-prism-ui.json` | 供面板自动下载并验签，普通用户无需手动打开或导入 |
| [SHA256SUMS.txt](https://github.com/XiGuaOhh/codex-prism/releases/download/v0.2.1/SHA256SUMS.txt) | 完整包和签名界面包的 SHA-256 校验值 |

[中文使用说明](https://github.com/XiGuaOhh/codex-prism/blob/v0.2.1/README.zh-CN.md) · [English guide](https://github.com/XiGuaOhh/codex-prism/blob/v0.2.1/README.md) · [对比 v0.2.0](https://github.com/XiGuaOhh/codex-prism/compare/v0.2.0...v0.2.1)

### English

**On v0.2.0**, open **Alt + Shift + P → System → Live UI updates → Check for updates**. Choose **Install v0.2.1** and confirm. The UI version changes to v0.2.1 while the installed service stays at v0.2.0. Use **Restore v0.2.0** for one offline rollback. If the Dock fails to open, run `npm.cmd run update:reset` in your installation folder to restore the bundled UI.

This release fixes wallpaper coverage at the top and bottom of Dot, adds three title bar styles, lets you choose and reorder one to four pets, and adds individual winter outfits and a separate typing snow switch. Dot background and Immersive title bar start enabled. Your current lineup and winter preference are preserved. The v0.2.0 service keeps its existing configuration. New UI preferences stay in local window storage until your first settings save after a full v0.2.1 installation.

**New installations and v0.1.x or earlier** need the Windows ZIP and Node.js 22+. Extract it into a permanent folder, open PowerShell next to `package.json`, and run `npm.cmd run install:codex` followed by `npm.cmd run status`. Launch **Codex (Prism)** from Start. Keep the new folder. No uninstall or purge is needed.

## [v0.2.0](https://github.com/XiGuaOhh/codex-prism/releases/tag/v0.2.0) · 2026-12-14

**从 v0.1.x 或更早的源码版升级，请先完整安装一次。** 旧版没有新版更新器，无法从面板直接升级。已用 Git 安装的用户可以更新原目录。两种方式都保留原有配置和壁纸图库。

[下载 Windows 完整包](https://github.com/XiGuaOhh/codex-prism/releases/download/v0.2.0/Codex-Prism-v0.2.0-Windows.zip) · [中文说明](https://github.com/XiGuaOhh/codex-prism/blob/v0.2.0/README.zh-CN.md) · [English guide](https://github.com/XiGuaOhh/codex-prism/blob/v0.2.0/README.md)

适用于 Windows 版 Codex Desktop（MSIX），需要 Node.js 22 或更高版本。安装无需额外执行 `npm install`。

### 本版更新

- **手动热更新与离线回退**。在「系统」里检查 GitHub 正式版，确认后下载。Prism 会核对发布签名、版本和文件清单，待各窗口通过检查后再保存。启动和空闲时不自动检查。
- **减少菜单开合时的停顿**。修复模型、完全访问和额度等菜单展开时，输入框、玻璃光效和桌宠可能被误判为已移除并反复重建的问题。鼠标移入菜单时，暂停背后的跟随绘制。
- **五项智能节能开关**。「动效 → 智能节能」新增按需渲染、智能视频降帧、滚动冻结壁纸、失焦自动节能和输入优先。默认开启，可分别关闭。内置「极光流光」静读时可切到 30 帧，交互后恢复 60 帧，播放速度不变。
- **原生主题导出**。在「外观 → 原生主题导出」复制配色。只想用配色也可以直接打开完整包中的 `native-themes.html`，离线选择主题，无需安装 Prism。
- **安装和恢复更稳妥**。改进中文路径兼容性，停止守护进程超时时中止操作，避免误关其他程序。加强本机连接校验，并跳过宠物和扩展子窗口。

### 旧用户怎么升级

先完成正在进行的壁纸导入。无需卸载旧版，也不用清空配置。建议先备份 `%USERPROFILE%\.codex-prism\config.json` 和同目录下的 `wallpapers` 文件夹。**请勿使用 `--purge`，它会清除本地数据。**

#### 方式一 · 之前下载了 ZIP，或不确定自己怎么安装的

1. 下载 [Codex-Prism-v0.2.0-Windows.zip](https://github.com/XiGuaOhh/codex-prism/releases/download/v0.2.0/Codex-Prism-v0.2.0-Windows.zip)，完整解压到一个新的长期保留目录。首次安装也使用这套步骤。
2. 打开解压后的 `codex-prism` 文件夹，确认能看到 `package.json`，在这里打开 PowerShell。
3. 运行下方两条命令。第一条会停止旧版 Prism 后台并把启动入口指向新目录，第二条查看状态。

```powershell
npm.cmd run install:codex
npm.cmd run status
```

**请保留新目录。** 确认新版正常后再整理旧目录。此时无需从旧目录运行卸载命令，以免移除新版使用的启动入口。

#### 方式二 · 之前通过 Git 克隆了仓库

在原仓库打开 PowerShell，先确认 `git branch --show-current` 输出 `main`，且 `git status --short` 没有输出。若有本地改动、分支不同或下面的命令报错，请停止后续步骤，改用方式一并保留原目录。

```powershell
git fetch origin tag v0.2.0
git merge --ff-only v0.2.0
npm.cmd run install:codex
npm.cmd run status
```

### 怎么确认升级成功

- 从开始菜单打开 **Codex (Prism)**，按 **Alt + Shift + P → 系统**。看到「界面热更新」和 **v0.2.0** 即表示新版已加载。
- 如果状态是 `waiting-for-codex`，请从上述入口启动。如果状态是 `bare-codex-running` 或面板没有出现，请先保存工作，从系统托盘彻底退出 Codex，再从 **Codex (Prism)** 重开。仍有问题可在新目录运行 `npm.cmd run doctor`。

### 以后如何更新和回退

后续兼容的界面版本可在 **系统 → 界面热更新 → 检查更新** 中手动确认安装。首次成功热更新后才会出现回退按钮，可离线恢复上一版。涉及后台程序、配置格式或资源变更的版本仍需完整安装。

若后续热更新导致面板打不开，在安装目录运行 `npm.cmd run update:reset` 可恢复当前安装包自带的界面，并保留设置与壁纸。此命令不会将 v0.2.0 降级到 v0.1.x。

Codex Prism 是非官方扩展，完整版使用本机调试接口。手动检查和下载会访问 GitHub，更新请求不包含聊天内容、个人配置、壁纸文件或账户凭证。

<details>
<summary>English · What changed and how to upgrade</summary>

#### One full installation is required

This release introduces the updater. Existing installations need the complete v0.2.0 package once. It supports Codex Desktop for Windows (MSIX) and Node.js 22 or newer.

Download the [Windows ZIP](https://github.com/XiGuaOhh/codex-prism/releases/download/v0.2.0/Codex-Prism-v0.2.0-Windows.zip), extract it into a new permanent folder, and open PowerShell in the `codex-prism` folder containing `package.json`. Run the following commands.

```powershell
npm.cmd run install:codex
npm.cmd run status
```

If you installed with Git, start in a clean `main` checkout. Run `git fetch origin tag v0.2.0` and `git merge --ff-only v0.2.0` before the two commands above. If your checkout has local changes or cannot fast-forward, keep it intact and use the ZIP in a separate folder.

Keep the new folder in place. The installer reuses your settings and wallpapers. Back up `config.json` and `wallpapers` under `%USERPROFILE%\.codex-prism` first. Skip the old uninstaller and avoid `--purge`.

Launch **Codex (Prism)** from Start and check **Alt + Shift + P → System → Live UI updates** for **v0.2.0**. If the dock is missing, save your work, quit Codex from the system tray and reopen it from that shortcut.

#### Highlights

- Manual GitHub checks, publisher signatures, multi-window health checks and one offline rollback after a successful live update.
- Fewer redraws when opening and closing model, permission and usage menus.
- Five independent power controls and a 30 fps reading mode for Prism Spectrum.
- Native theme export and an offline palette picker in `native-themes.html`.
- Safer service shutdown, stricter local endpoint checks and improved support for Chinese installation paths.

Future compatible UI releases can be installed from the dock. Changes to the daemon, assets or configuration format still require a full installation. If a live update breaks the dock, run `npm.cmd run update:reset` from the installation folder to restore its bundled interface. This does not downgrade the installation.

</details>
