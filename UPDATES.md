# Codex Prism (macOS) 升级指南 · Upgrading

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

如已克隆本项目，先确认工作区干净、`origin` 指向 `Rentrer/codex-prism-mac` 且当前在 `main`。以下命令只获取这个版本并尝试快进。若本地已有同名上游标签或分支已分叉，请保留本地改动，改用独立目录安装完整包。

```bash
git fetch origin tag v0.3.0 && git merge --ff-only refs/tags/v0.3.0 && npm run manage
```

在管理工具中选择 **[1]** 更新启动器和后台。以后可在「系统 → 软件更新」检查正式版。Git 安装要求工作区干净，Homebrew 安装依赖相应配方已更新，ZIP 安装则下载新版完整包。

### English

The v0.3.0 release updates the UI, daemon and configuration together. Users of v0.2.x need the full release. Keep your settings and wallpapers in `~/.codex-prism/`. No uninstall or `npm install` is required.

- **ZIP** — Download the ZIP and checksums into one folder. Run the checksum command above, check for `OK`, then extract to a permanent location. Open `Codex-Prism-Manager.command` or run `npm run manage` with Node.js 22+. Select **[1]**. Save your work before restarting Codex if prompted.
- **Git** — In a clean `main` checkout with this macOS repository as `origin`, run the Git command above and choose **[1]**. If a tag conflicts or a fast-forward fails, keep your checkout intact and install the ZIP in a separate folder.
- **After installation** — Press **⌥ ⇧ P** to open Prism Dock. Choose **[3]** in the manager for diagnostics. Future checks are available under **System → Software updates**.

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
