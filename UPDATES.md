# Codex Prism (macOS) 安装与在线更新指南 · Updates

## 推荐方式：统一托管安装 + 应用内一键在线更新

首次安装完成后，Prism 会自动把运行程序托管到 `~/.codex-prism/update/versions/`，并将 `~/Applications/Codex (Prism).app` 与后台 LaunchAgent 指向当前托管版本。**安装完成后可直接删除原下载的压缩包和解压目录**，配置与壁纸始终独立保存在 `~/.codex-prism/`。

### 首次安装（或从 v0.3.0 升级到签名更新版）

1. 准备好 macOS 版 Codex Desktop 和 **Node.js 22 或更高版本**（无需运行 `npm install`）。
2. 从 [GitHub Releases](https://github.com/Rentrer/codex-prism-mac/releases) 下载最新 `Codex-Prism-macOS-vX.Y.Z.zip` 与 `SHA256SUMS.txt` 并校验解压。
3. 双击解压目录中的 `Codex-Prism-Manager.command`，选择 **[1]** 安装并启动（或在终端执行 `npm run install:codex`）。

### 日常在线更新（应用内一键热重载）

1. 打开 Prism Dock（**⌥ + ⇧ + P**）→ **系统 → 软件更新**。
2. 开启 **自动检查更新** 后，后台仅在 Codex 空闲时静默检查签名版本清单（不自动下载或安装，也不抢焦点）。
3. 手动检查发现新版本后将弹出独立的 macOS 风格更新浮窗，汇总当前版本到最新版之间的跨版本更新说明，支持 **跳过此版本**（仅后台静默，新版本发布后自动解除，也可随时在 Dock 取消跳过）、**稍后提醒** 与 **立即更新**：
   - 自动在线下载（支持暂停与断点续传，临时网络故障时可回退至维护者官方镜像）
   - 严格校验 **Ed25519 签名**、**SHA-256**、安全解压与新进程编译
   - 自动切换版本目录并热重载后台与页面，**Codex 不会退出**，已打开窗口、草稿、壁纸与配置完整保留
   - 若检测到 Codex 正在执行任务或正在输入，会先提醒并支持任务结束后自动应用
   - 重启后自动执行 8 项运行时健康检查（无论从 Dock、管理工具还是 CLI 升级均执行）：通过后自动清理旧下载包与过期版本目录并弹出热更新完成提示；若健康检查未通过则自动回滚并弹窗告警，也可随时手动「恢复上一版」

### 终端命令（CLI）

```bash
node bin/codex-prism.mjs update status      # 查看持久化更新状态 (~/.codex-prism/update/state.json)
node bin/codex-prism.mjs update check       # 检查签名更新清单
node bin/codex-prism.mjs update apply       # 下载、验签、热切换并执行 8 项健康检查
node bin/codex-prism.mjs update skip        # 跳过当前检测到的版本
node bin/codex-prism.mjs update unskip      # 取消跳过
node bin/codex-prism.mjs update rollback    # 恢复到上一个可用版本
```

### 开发者源码模式（Git）

面向本地开发或二次修改的源码克隆用户：Prism 检测到 `.git` 时不会覆盖你的开发目录。保持工作区干净、`origin` 指向 `Rentrer/codex-prism-mac` 即可通过 Dock 或以下命令快进更新：

```bash
git fetch origin --tags && git merge --ff-only refs/tags/vX.Y.Z && npm run install:codex
```

若工作区有未提交修改，更新器会主动停止并保留你的改动。

### English

- **Recommended (Managed ZIP & In-App Online Updates)** — Download the release ZIP once and run `Codex-Prism-Manager.command` (**[1]**) or `npm run install:codex` with Node.js 22+. Prism copies its runtime into `~/.codex-prism/update/versions/` so you can safely delete the unzipped download folder while keeping all settings and wallpapers under `~/.codex-prism/`.
- **One-Click Hot Reload Updates** — Open Prism Dock (**⌥ + ⇧ + P**) → **System → Software updates**. Manual checks open a standalone macOS-style update window with aggregated multi-version release notes, **Skip this version** (silences background auto-checks only, auto-clears on newer releases, and can be unskipped anytime), **Remind me later**, and **Install update**. Prism downloads with resume support, verifies the Ed25519 signature and SHA-256 checksum, extracts safely, switches the active version pointer, runs 8-point post-update health checks (across Dock, Manager, and CLI upgrades), prunes stale download/version caches on success, and hot-reloads without quitting Codex — rolling back automatically if anything fails to start.
- **Git Developer Checkout** — Cloned `.git` checkouts remain untouched on disk and protect uncommitted local edits (`dirty` check) before fast-forwarding to a signed tag.

---

<details>
<summary>历史版本说明（v0.3.0 升级步骤与上游 Windows 参考）</summary>

## v0.3.0

[完整安装包 · Full ZIP](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.0/Codex-Prism-macOS-v0.3.0.zip) · [SHA256SUMS.txt](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.0/SHA256SUMS.txt) · [更新日志 · Changelog](./CHANGELOG.md)

### 从旧版或 ZIP 升级

v0.3.0 同时更新界面、后台和配置格式，旧版「界面热更新」不能安装本版。无需卸载，保留 `~/.codex-prism/` 中的配置和壁纸。请使用 macOS 版 Codex Desktop 和 Node.js 22 或以上版本。

1. 下载上面的 ZIP 和校验文件，放在同一目录。在这个目录中运行下方命令，确认显示 `OK` 后解压。
2. 将解压后的文件夹放在长期保留的位置，打开新版 `Codex-Prism-Manager.command`，选 **[1]**。也可在新版目录中运行 `npm run manage`。
3. 如提示需要重启 Codex，先保存正在进行的工作。启动后按 **⌥ ⇧ P** 打开 Prism Dock。如有异常，在管理工具中选择 **[3]** 检查。

```bash
shasum -a 256 -c SHA256SUMS.txt
```

### Git 安装

```bash
git fetch origin tag v0.3.0 && git merge --ff-only refs/tags/v0.3.0 && npm run manage
```

</details>

---

<details>
<summary>历史资料 · 上游 Windows 界面包发布流程（不适用于 macOS v0.3.0）</summary>

## Prism 界面包发布指南

## 适用范围

仅当本版界面能在已发行的 Prism 守护进程和原配置格式上独立运行时才提供界面包。签名附件只允许包含 `src/runtime/bundle-compiler.mjs` 中 `UI_PARTS` 列出的文件。先对比上一版完整安装包，检查文件清单、守护进程、依赖、桌面入口、图片视频资源和签名公钥。如果新版依赖这些部件的变化或必须改写旧版配置结构，请发布完整版本并省略界面附件。

v0.2.1 的完整包增加了可选配置字段。签名界面在 v0.2.0 上通过 `runtime-entry.js` 的 `viewPreferences` 补齐默认值，只把旧版支持的设置发给后台。新增选项与拆分后的冬装和落雪开关通过 `codex-prism:view-v1` 在本机同源窗口同步。此键仅允许布尔值、标题栏样式和预设伙伴列表。完整包首次保存设置时迁移，重置界面时清除。回退到旧版时保持原冬装开关。

发布前用上个正式版 Windows 包校验 SHA-256 并解压，把 `PRISM_PREVIOUS_DIR` 设为其中包含 `package.json` 的目录，再运行 `npm.cmd run test:renderer`。这会使用原版编译器和配置模块验证启动、跨窗口同步、回退及完整包迁移。最后用原版更新器验签实际附件，检查重启后的缓存和离线回退。只有依赖当前后台的测试通过，无法证明旧版兼容。

## 签名及验证

1. 在专用 Windows 发布账号下检查 `npm run update:key` 的公钥指纹。该命令读取当前用户的 CNG 密钥。首次初始化在没有现有公钥的维护者工作区进行，创建不可导出的 P-256 密钥，只将公钥写到 `src/updates/publisher.pub`。其他用户无需执行。更换密钥需重新分发完整安装包并公布新指纹。
2. 确认 `package.json` 使用本次正式版本号，例如 `0.2.1`。运行 `npm test`、`npm run test:gates` 和 `npm run test:renderer`，核对签名范围、GPL 声明和两种语言的说明。
3. 运行 `npm run update:pack`。工具会读取清单中的源文件、检查隐私门禁、通过本机密钥签名并再次验签和解析，在 `dist/v0.2.1/codex-prism-ui.json` 输出本地附件。默认拒绝覆盖同名文件。工具不会上传、推送或创建 Release。
4. 经维护者批准后，在 [GitHub Releases](https://github.com/XiGuaOhh/codex-prism/releases) 创建版本标签匹配的正式版本，例如 `v0.2.1`，将该文件原名附加到同一版本并提供对应源码。禁止用相同版本号替换已发出的包。仅推送分支不会触发用户更新。

## 验收与恢复

在旧版测试环境中手动检查、取消、确认、重启 Prism 和离线回退。验证主窗口、独立对话窗口、中文输入、壁纸和面板。旧安装仅接受严格递增的正式版本号、相同协议、完全匹配的文件清单和有效发布签名。传输限制为 3 MiB。缓存原子写入，保留上一代。若已发布版本出现问题，请暂停分发有问题的附件并发布更高版本的修复包，提醒用户使用面板回退或 `npm run update:reset`。

检查使用 [GitHub 最新正式版接口](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)，确认后通过 [GitHub 发布附件接口](https://docs.github.com/en/rest/releases/assets#get-a-release-asset) 获取签名文件。签名覆盖 UTF-8 编码的原始 payload 字符串，使用 SHA-256 与 ECDSA P-256，编码为 IEEE P1363。

</details>
