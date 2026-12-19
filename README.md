<div align="center">

# Codex Prism (macOS)

**Optical UI, Prism Dock, Static/Video Wallpaper Studio & Pixel Companions for OpenAI Codex Desktop on macOS**

**English (Current)** | [简体中文](./README.zh-CN.md)

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-2563eb?style=flat-square)](./LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D%2022.0.0-16a34a?style=flat-square)](https://nodejs.org/)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-1e293b?style=flat-square)](#)

[Download v0.3.0 for macOS](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.0/Codex-Prism-macOS-v0.3.0.zip) · [Changelog](./CHANGELOG.md) · [Upgrade guide](./UPDATES.md)

</div>

> **Non-Affiliation, Attribution & License Notice**
>
> - **Codex Prism (macOS) (`codex-prism-mac`) is an independent, unofficial macOS port** of [**Codex Prism**](https://github.com/XiGuaOhh/codex-prism) by [**XiGuaOhh**](https://github.com/XiGuaOhh) and [**Obsidian Prism**](https://github.com/RMvdesi/obsidian-prism) by [**RMvdesi**](https://github.com/RMvdesi). It is **not affiliated with, endorsed by, or sponsored by OpenAI LLC, XiGuaOhh, or RMvdesi**.
> - Licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**. Full upstream attributions and derivative modification notices are preserved in [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

---

## Live macOS Screenshots

<div align="center">

![Codex Prism macOS Home: Home Studio usage dashboard, Obsidian horizon glow, winter pixel pets and snowfall](./assets/screenshots/home-studio.jpg)

<sub>Home on macOS: Obsidian horizon glow · character matrix ripple · Home Studio local usage heatmap · 4 winter companions & snowfall</sub>

</div>

| Shallow-Water Context Vial & Local Quota Telemetry | Prism Dock Live Optical Specimen & Scene Presets |
| :---: | :---: |
| ![Shallow-water glass vial and local quota telemetry popover](./assets/screenshots/context-vial.jpg) | ![Prism Dock Live Optical Specimen and scene presets](./assets/screenshots/prism-dock.jpg) |
| **Physical Vial / Minimal Bar**: shallow-water sloshing & bubbles, model window specs, live TPS / TTFT / cache hit rate, plus 5h & weekly quota bars | **Optical Specimen + Presets**: one-click Ultra / Focus / Eco presets, 4 dark & light theme previews, dual-layer Prism/Aura bubbles & Dark Aura controls |

---

## Credits & macOS Port Highlights

Built on top of [**XiGuaOhh/codex-prism**](https://github.com/XiGuaOhh/codex-prism) and [**RMvdesi/obsidian-prism**](https://github.com/RMvdesi/obsidian-prism), tailored for macOS:

- **Zero-Modification Runtime & Codex 26.1212 Shell Compatibility**: Auto-discovers macOS `ChatGPT.app` / `Codex.app` (`com.openai.codex`) and verifies loopback CDP port ownership via `lsof` + `ps`; natively supports Codex 26.1212's `.app-shell-left-panel` sidebar blur plus `[data-app-shell-workspace-row]` and `[data-composer-body]` wallpaper transparency.
- **Double-Click Manager & Stuck-Startup Recovery**: Ships [`Codex-Prism-Manager.command`](./Codex-Prism-Manager.command) (auto-discovers Node.js across Homebrew, nvm, Volta, fnm, asdf & mise) and an interactive terminal doctor; escalates `AppleScript quit → SIGTERM → SIGKILL` if a stuck startup dialog blocks relaunch.
- **Obsidian Prism Signature Features Ported to Codex Desktop**:
  - **Shallow-Water Context Vial**: physical sloshing glass vial with rising bubbles paired with local read-only Codex model/quota telemetry. The vial, task island and Home Studio read local rollouts containing conversations on demand. Statistics and caches contain usage and metadata such as project names, models and dates. Message bodies and tool arguments are neither retained nor uploaded.
  - **Home Studio Usage Dashboard**: Overview / Models / Quotas tabs, 6 metric cards, activity heatmap, and expand mode backed by local read-only rollout & SQLite aggregation.
  - **Dynamic Task Island**: main-pane centered below the titlebar, passively tracking live MCP stream state (thinking / generating tok/s / token delta), smooth hover-to-expand detail drawer (cache rate, model & jump-to-latest), and background completion return pulse.
  - **Full-version updates and power management** — Git and Homebrew installations can update the UI and daemon together. ZIP users get a link to the new archive. Idle rendering does less work on high-refresh displays.
  - **Pixel Companions & Bond System**: physical hop transitions, 18-entry Interaction Codex & 4-pet Bond UI, custom 1–4 lineup, winter wardrobe & typing snow.
  - **Optics & Power Upgrades**: dual-layer Prism/Aura user bubbles, Live Optical Specimen & Ultra/Focus/Eco presets, full-height Home horizon glow (`Dark Aura` intensity & `Prism / Neon` style, pointer skimmer, tide swell, liftoff burst & calm zones), and transient MacBook battery power guard.
- **Native macOS Integration**: Spotlight-searchable `~/Applications/Codex (Prism).app`, user-level `LaunchAgent` (`com.codex-prism.daemon`), macOS titlebar trigger placement, `⌥ + ⇧ + P` shortcut hints, macOS font presets, and system symlink safety (`/var`, `/tmp`, `/etc`).

## Use native colors without installing Prism

Download and extract the repository, then open [native-themes.html](./native-themes.html) in a browser. Choose a palette and accent, click **Copy theme** and import it into the matching light or dark slot in [Settings → Appearance](https://developers.openai.com/codex/app/settings). The offline picker needs no install, account, desktop connection or debugging port. If clipboard access is blocked, copy the selected text manually.

In the full version, **Look → Native theme export** controls the copy action. It exports a single theme on demand, including eligible local font names and a sampled accent if available. No wallpaper files, paths, messages, scripts or account data are included. Fonts must already be installed. Save your old theme code first and check the import preview, as the client may change its sharing format.

Full Prism runs scripts through a local debugging interface. It is unofficial and cannot guarantee compliance with all account terms or zero risk. To keep colors alone, export them, uninstall as described below, fully quit the app (`⌘Q`), reopen it from `/Applications`, and import the theme. Hiding the panel or disabling effects does not close an existing debugging port. Native themes do not install wallpaper, pets or animations.

## Prism Spectrum, the video wallpaper from the demo

[![Blue and violet light trails in Prism Spectrum](./assets/spectrum/preview.jpg)](https://raw.githubusercontent.com/XiGuaOhh/codex-prism/main/assets/spectrum/Prism-Spectrum.mp4)

Press **`⌥ + ⇧ + P`** (`Option + Shift + P`), open **Gallery → Scenes**, and select **Prism Spectrum** at the top (click a selected wallpaper again to turn it off). It plays silently offline and leaves all 16 local import slots available. Prism buffers the start of the next loop in advance for continuous motion.

[Download the seamless loop (MP4, 1920 × 1080, 60 fps, 12 seconds, about 18 MB)](https://raw.githubusercontent.com/XiGuaOhh/codex-prism/main/assets/spectrum/Prism-Spectrum.mp4). On older versions, use the import button in **Gallery** to open the file.

To match the demo, choose **Obsidian**, enable **Wallpaper colors**, and set Refraction to 94% and Intensity to 81%. In **Gallery**, set Tint to 9%, Blur to 0 px, Panels to 39%, Bubbles to 54%, and Chat mask to 3%.

## Appearance and controls

Use **`⌥ + ⇧ + P`** (`Option + Shift + P`) or the title bar prism. Drag the left edge to resize the drawer from 380 to 560 px, or double-click to restore 424 px. Pinning reserves room for the conversation when the window is wide enough. Press **1–5** while the drawer has focus or **Esc** to close it. Right-click a tab to hide it. Use Undo or System to restore it.

| Tab | Features |
| --- | --- |
| Look | **Live Optical Specimen** and **Ultra / Focus / Eco** one-click presets at the top; Obsidian, Charcoal, Crystal, and Alabaster previews; **Context vial**, **Home layout**, **Dark Aura** (`subtle/balanced/vivid` + `prism/neon`), native colors, accents, dual-layer Prism/Aura bubbles, corners, liquid glass, glyph ripples, Dot background, and immersive title bar. |
| Gallery | The bundled Prism Spectrum video, six locally drawn landscapes, favorites, recent selections and up to 16 local imports. Images support PNG, JPEG, WebP, GIF and AVIF up to 25 MB. MP4 and WebM videos up to 50 MB pause on blur by default. |
| Motion | Off, Minimal, Smooth and Ultra, plus **Battery power guard** (transiently reduces motion on MacBook battery and restores on AC), smooth caret, task feedback (perimeter glow, **hover-expandable Dynamic Task Island** & pet workbench), adaptive rendering, smart power saving, and local UI/code fonts and ligatures. |
| Pets | Cat and Clawd pair by default, with Custom team (1–4 companions, reorder & lead selection), **18-entry Interaction Codex & Bond UI**, physical hop transitions, winter wardrobe, typing snow, miniature crabs, and 11 time-based ornaments. |
| System | Enable Prism, choose language, restore hidden tabs, check updates, support & credits, or reset appearance without losing the gallery and favorites. |

Under **System → Support & credits**, [GitHub Star](https://github.com/Rentrer/codex-prism-mac) opens the repository along with links to upstream projects [XiGuaOhh/codex-prism](https://github.com/XiGuaOhh/codex-prism) and [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism).

Imported copies and thumbnails stay under `~/.codex-prism/wallpapers`. Removing an import deletes its managed copy and retains source files and migrated backups. Discovery progress uses Prism-specific local storage keys. Wallpaper starts off; clicking an active wallpaper tile again turns it off. Use the compatibility probe below to check anchors after a host update.

## Home layout and context usage

Open **⌥⇧P → Look → Home layout**. **Studio** shows the dashboard. **Centered** keeps the glow and glyph effects around the composer. **Native** uses the Codex home layout and pauses both effects. Existing installations with the dashboard turned off start in Centered. Both alternatives stop requesting home statistics.

Click the context percentage beside the composer. The current thread’s reported capacity takes priority over model estimates. The card shows configured capacity and the automatic compaction threshold separately. A tick marks an explicit threshold within the usable window. After compaction the composer retains the last valid percentage with a pending tooltip. The task island shows “—” until fresh usage arrives. Prism never triggers compaction automatically.

In **Look → Context warning**, choose Off, 75%, 80% (default), 85% or 90%. Warnings use the smaller of the usable window and the known auto-compact limit. With a 100,000-token window and an 80,000-token limit, the default warning appears at 64,000 tokens while the vial reads 64%.

The card labels first-token latency as reported by Codex or estimated from output events. Speed and latency trends appear once each metric has two readings, covering up to eight completed turns with speed data. Hover for values. **Copy** includes numeric usage and performance details without paths, conversation IDs or message content.

Studio filters usage by main sessions or subagents and offers 182-day and 365-day heatmaps. It reads logs incrementally in chunks and rebuilds summaries after truncation or cache corruption. Usage derived solely from database totals is marked as estimated by last update date.

Under **Motion → Performance preset**, choose Light, Balanced or Full. **Restore previous** restores the motion and power settings from before the first switch. **Glow by reasoning effort** is off by default. When enabled, it colors the starting sweep by effort and keeps the completion sweep green.

A background worker checks system, user and trusted project TOML settings and the selected profile on subsequent polls. Only the two numeric limits reach the UI. Matching host configuration responses take priority. Managed settings and launch overrides can differ from local files. Prism follows the SQLite rollout index on continuation. If the tail has no usage, recovery checks up to 32 MiB across eight sessions and respects the exclusive fork position.

## Runtime

- **Zero-Modification Architecture (Survives Codex Updates)**:
  - Leaves the official app bundle, `app.asar`, signatures and credentials unchanged. Local statistics access the Codex SQLite index in read-only mode.
  - Dynamically discovers the official macOS bundle (`CFBundleIdentifier == "com.openai.codex"`), launches with loopback CDP (`--remote-debugging-address=127.0.0.1 --remote-debugging-port=<port>`), and verifies port ownership via `lsof` + `ps`.
  - Installs a native Spotlight-searchable `~/Applications/Codex (Prism).app` launcher and a user-level `LaunchAgent` (`~/Library/LaunchAgents/com.codex-prism.daemon.plist`), while keeping an untouched fallback `~/.codex-prism/LaunchOfficialCodex.command`.
  - Automatically skips Codex's built-in `/avatar-overlay`, `pet`, and `extension` windows.

---

## Wallpaper colors, glass and task reactions

- Enable **Look → Wallpaper colors** and choose a wallpaper in **Gallery**. The caret, composer rim, message bubbles and dock use its colors. Manual accents take priority. Turning sampling back on selects Theme. The theme supplies the accent when the wallpaper is off.
- **Look → Liquid glass** adjusts optical refraction along the composer edge. Pointer highlights respect reduced motion. Reduced transparency disables the glass layer.
- **Pets → Little world** adds a pixel cottage above the composer. It follows northern seasons and local time, changing at 05:00, 08:00, 12:00, 14:00, 17:00 and 20:00. Pin either setting or turn the scene off. Seasonal idle actions include catching petals, chasing bubbles, catching leaves and playing with snowflakes. Outfits, weather and desk ornaments remain independent.
- **Pets → Atmosphere weather** lets you choose blossoms, leaves, rain, fireflies or snow. Follow world brings spring blossoms, summer rain, autumn leaves and winter snow. Fireflies appear from dusk until dawn outside winter. Type or brush the composer edge to lift petals and leaves. Idle pets sometimes catch a petal, follow a firefly or shake off snow. Typing or starting a task interrupts the reaction. All five effects keep moving in the foreground, even with pets hidden. Weather pauses while idle when both performance mode and on-demand rendering are enabled.
- **Pets → Task reactions** previews typing, cheering and a worried pose without sending a message. Smooth and Ultra react to the current turn. Only confirmed final responses trigger a celebration. Stopping gets a nod, recognized errors get a worried pose and unknown outcomes return to idle.
- The smooth caret follows the editor font size. A 14px font uses a roughly 14px by 1.5px caret even beside attachments or tall placeholders.

Color sampling uses a local 40 × 28 thumbnail or one decoded video frame. The resulting palette stays in renderer memory. Task reactions read control and status attributes without parsing message bodies.

## Composer and model picker

- While you type, the editor keeps the current line visible. Scrolling back to review the draft leaves the viewport where you put it.
- Send, model selection and reasoning effort share the current accent. Hover the context ring to see a usage bar. It turns amber at 80% and red at 92%. Panel and option animations respect reduced motion.
- Up to six images fit side by side at standard widths. Smaller windows keep horizontal scrolling and bring new previews into view. The remove button sits inside the top right corner of each preview.

## Task feedback and rendering

Open **`⌥ + ⇧ + P` → Motion**. Each of the seven switches below starts on and saves independently. The nine task feedback buttons preview the effects locally without running a command, sending a message or approving a request.

| Task feedback | Behavior |
| --- | --- |
| Task glow | A single sweep traces the composer on start. A confirmed final response brings a return sweep. Stopping or encountering an error skips it. |
| Task island | Hover for details. Click the status row to pin it, then click again or press Esc to close. Narrow panes prioritize status and time. Details scroll when space is tight. File counts and test results appear only when the current UI explicitly reports them. |
| Pet workbench | The leader reacts to thinking, searching, reading, editing, running commands, testing, approval and reply generation. Teammates help with research and notes. Enable a pet first. Task reactions remain a separate choice. |

The island shows completed steps out of the plan total when Codex reports step statuses. Tool calls have their own counter. The count of other running conversations uses start and completion events observed by this window. Neither count reads plan text or message bodies. When Prism joins mid-turn, output counts start at the first reliable usage sample.

Choose Smooth or Ultra for the inline speed graph, number transitions and amber approval pulse. These effects pause while the window is hidden or when performance mode, battery saving or reduced motion is active.

| Rendering | Behavior |
| --- | --- |
| Adaptive frame rate | Sample existing visual frames, back off under sustained load and restore detail gradually as timing stabilizes. |
| High refresh rate | Estimate refresh from animation callbacks. Pointer lighting gets priority over larger background surfaces. |
| Long conversations | From 24 turns onward, limit bubble lighting to nearby turns and the latest one. Skip distant blur and shadows while preserving content, search, selection and scroll layout. |
| Deep sleep | Hidden or minimized windows release optical canvases, lens maps and pet renderers and pause video. Restore on visibility. Visible but unfocused windows follow the two pause preferences below. |

## Smart power saving

**Motion → Smart power saving** has five independent switches. All start on and retain your existing appearance choices. Video resumes once all applicable pause conditions have cleared.

| Switch | Behavior |
| --- | --- |
| Render on demand | After about 4.8 seconds without interaction, pause idle pets and the glow. Weather continues outside performance mode. Pointer, keyboard or task activity wakes them. |
| Adaptive video rate | Spectrum uses one 1080p player and switches between 30 fps for reading and 60 fps for interaction at one-second fragment boundaries. Playback speed stays constant. |
| Freeze while scrolling | Hold the current video frame while scrolling through a thread. Scrolling inside the editor alone does not trigger this. |
| Save power on blur | Pause video and decorations while the window is unfocused. Task status stays visible. To keep playing on blur, also turn off **Gallery → Pause video on blur**. |
| Prioritize typing | Hold video and defer new glass maps during input and IME composition. Resume about 300 ms after input stops. |

The alternate Spectrum rendition adds about 8.2 MB. Both encodings transfer to the renderer only for this wallpaper and use a single decode timeline. Unsupported players fall back to the standard loop. Fast local imports use an optional presentation cap near 30 fps with the original decoder and unchanged file. Oversized frames, costly copies and slow presentation fall back to native playback. Savings depend on hardware, window size and content.

## Other performance options

**Motion → Performance** has two additional independent switches. Both start off and preserve existing appearance preferences.

- **Lightweight Prism** keeps the theme, wallpaper, caret and pets. It uses a static glow and skips live glass refraction, moving rims and ripples.
- **Reduce Codex motion** simplifies sidebar, thread, composer and menu transitions while keeping progress indicators and keyboard controls. The changes apply to the interface in Prism-managed windows. They leave Codex preferences, model selection and inference speed unchanged.

The standard mode avoids restarting the horizon or rescanning the shell when typing or swapping the send button. While the transcript scrolls, Prism holds the glow and particles in place and pauses glass refraction. Tint, opacity and base blur stay the same. Refraction resumes when scrolling stops. The model list opens at its final height and fades in together. Context usage wraps to fit narrow windows and larger fonts.

## Quick Start (macOS, Node.js >= 22)

Installation and normal use require no third-party `npm` dependencies. Supports OpenAI's official macOS `ChatGPT.app` / `Codex.app` (`com.openai.codex`) without touching `.app` bundles, `app.asar`, or code signatures.

### Option A — Double-Click in Finder (Beginner-Friendly)

Download or clone the repository, then double-click **[`Codex-Prism-Manager.command`](./Codex-Prism-Manager.command)** (or run `npm run manage`) for an interactive menu:

- **`[1]` Install / Update & Launch Codex (Prism)** — installs `~/Applications/Codex (Prism).app`, registers the LaunchAgent daemon, and launches Codex (offering graceful restart if bare Codex is running).
- **`[2]` Launch / Restart Codex (Prism)** — includes automatic stuck-startup recovery.
- **`[3]` Diagnostics & Codex 26.1212 Compatibility Check** — displays a clear ✅ / ⚠️ / ❌ health report with one-key auto-fix.
- **`[4]` Unified Full-Version Upgrade** — auto-upgrades via Homebrew or Git and hot-reloads the daemon without restarting Codex.
- **`[5]` Stop Daemon** / **`[6]` Uninstall (keep wallpapers & settings)** / **`[7]` Full Purge Uninstall** / **`[8]` View Recent Daemon Logs**.

> The `.command` launcher automatically locates Node.js across `PATH`, Homebrew (Apple Silicon & Intel), Volta, nvm, fnm, asdf, and mise.

### Option B — One-Copy Prompt for AI Agents (Codex / Claude Code / Cursor)

Paste the following prompt into any local coding agent on your Mac to install and verify automatically:

```text
Please install and verify https://github.com/Rentrer/codex-prism-mac on my macOS machine:
1. Check my local Node.js version (requires >= 22); if missing, explain how to install it first.
2. Clone the repository into a permanent local directory (never /tmp) and run:
   node bin/codex-prism.mjs install --launch --restart
3. Run `npm run doctor` and `npm run status` and report the verification summary.
4. Keep the official Codex/ChatGPT app bundle and app.asar completely untouched.
```

### Option C — Terminal CLI

```bash
git clone https://github.com/Rentrer/codex-prism-mac.git
cd codex-prism-mac

# 1. Install ~/Applications/Codex (Prism).app, register LaunchAgent, and launch in one command
node bin/codex-prism.mjs install --launch --restart
# Or run separately:
# npm run install:codex
# npm run launch -- --restart

# 2. Human-readable health & Codex 26.1212 compatibility check (pass --json for scripts)
npm run doctor
npm run probe
npm run status
```

### Shortcuts & Usage
- Press **`⌥ + ⇧ + P`** (`Option + Shift + P`, or click the Prism icon in the title bar) to toggle **Prism Dock**.
- Launch Codex from **`~/Applications/Codex (Prism).app`** (Spotlight searchable) or `npm run launch` so the loopback CDP port is enabled on startup.
- User config and imported wallpapers live exclusively in `~/.codex-prism/`.

### Uninstall

```bash
# Remove LaunchAgent, ~/Applications/Codex (Prism).app, and live injected UI (preserves ~/.codex-prism/wallpapers & config)
npm run uninstall:codex

# Full purge including saved wallpapers and config
node bin/codex-prism.mjs uninstall --purge
```

---

## Development & Verification

```bash
npm test            # Unit tests (schema, CDP target filter, runtime bundle syntax, privacy gate)
npm run test:gates  # Privacy, security, and GPL-3.0 / NOTICE compliance check
npm run probe       # Read-only Codex Desktop DOM & CSS token probe
```

### Optional browser regression tests

The renderer suite uses `playwright-core` and a Chromium browser. Set `PRISM_BROWSER_PATH` (for example `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`) if Microsoft Edge is not installed. Tests use an isolated sample page and have no access to Codex conversations.

```bash
npm install --no-save --package-lock=false playwright-core@1.66.0
export PRISM_BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
npm run test:renderer
npm run test:css     # Run only the CSS performance regression
```

The suite compares rendered pixels in the sidebar and transcript with and without wallpaper, checks the composer footer at two window widths, simulates Chinese composition, selection, line breaks and scrolling, and checks attachments, palette changes, glass and task reactions.

The CSS test also runs in CI. It compares how many elements Chromium restyles after a local text replacement with 1,000 and 7,500 simulated elements. A separate control adds the previous nested `:has()` rule to detect changes in browser behavior.

---

## Security & Privacy Boundaries

- **Manual update requests** use HTTPS to GitHub and its release asset hosts. GitHub receives ordinary connection data such as the IP address. Requests contain no chats, configuration, wallpapers, account credentials or device identifiers. Prism adds no remote analytics or telemetry and leaves official Codex binaries and application requests unchanged.
- **Loopback CDP Allowlist**: Communicates only with verified official `com.openai.codex` loopback endpoints using standard `Page.*` and `Runtime.*` inspection/injection methods.
- **Clean Repo Separation**: User config and imported wallpapers live exclusively in `~/.codex-prism/` outside the repository.
