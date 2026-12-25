# Codex Prism (macOS)

**English** · [简体中文](./README.zh-CN.md) · [Changelog](./CHANGELOG.md) · [GPL-3.0](./LICENSE)

Track daily token usage, remaining context and task progress inside Codex Desktop. Add a video wallpaper or let pixel companions wander along the composer.

**[Download Codex Prism v0.3.1 for macOS (ZIP, 26.5 MiB)](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.1/Codex-Prism-macOS-v0.3.1.zip)**

[Install](#install) · [Upgrade](#upgrade) · [New features](#new-features) · [Troubleshooting](#troubleshooting) · [Uninstall](#uninstall)

This unofficial extension loads its interface through a local debugging connection. It installs a launcher and a background service and leaves the official app files intact. [Data and permissions](#data-and-permissions)

## Install

1. **Check for Codex and Node.js 22 or newer.** Make sure the [Codex desktop app for Mac](https://developers.openai.com/codex/app/) opens. If you need Node.js, choose **LTS** and **macOS Installer (.pkg)** on the [Node.js download page](https://nodejs.org/en/download) and run the installer. Unsure what you have? Continue to the next step. The manager checks your Node.js version.
2. **Unzip the downloaded package.** Double-click `Codex-Prism-macOS-v0.3.1.zip` (or open the auto-extracted `codex-prism-mac` folder). During setup, Prism copies its managed runtime into `~/.codex-prism/update/versions/`, so you can safely delete the ZIP and unzipped folder afterward. Your settings and wallpapers always stay in `~/.codex-prism/`.
3. **Open the extracted folder and double-click `Codex-Prism-Manager.command`.** Terminal opens with a Chinese menu. Type **1** and press Return to install and launch. If asked to restart Codex, save your work first. Type **n** to postpone the restart.
4. **Check the result.** In Codex, press **⌥ ⇧ P** (Option + Shift + P) or click the prism in the title bar. In Prism Dock, open **System → Software updates** and check for **v0.3.1**.

For everyday use, press **⌘ Space** and open **Codex (Prism)**. Type **0** to exit the manager once setup is complete.

## Upgrade

**Coming from v0.3.0 or earlier?** Download the [v0.3.1 full ZIP](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.1/Codex-Prism-macOS-v0.3.1.zip) once to migrate to the managed runtime under `~/.codex-prism/update/versions/`. **You can upgrade without uninstalling.** Your settings and wallpapers live in `~/.codex-prism/`.

**If you used a ZIP or are unsure**, extract the download, double-click `Codex-Prism-Manager.command` **in the new folder**, type **1** and press Return, then check **v0.3.1** in Prism Dock. After setup completes, you can delete the downloaded ZIP and extracted folder. For an existing Git checkout, follow the [upgrade guide](./UPDATES.md).

**For future updates from v0.3.1 onward**, press **⌥ ⇧ P** and choose **System → Software updates → Check for updates**, choose **4** in the manager, or run `node bin/codex-prism.mjs update apply`.

| How you installed Prism | When Prism Dock finds an update |
| --- | --- |
| Managed ZIP download (v0.3.1+) | Click **Install update** in the standalone update modal (or choose **Skip this version** / **Remind me later**). Downloads with pause/resume and macOS system proxy support, verifies the Ed25519 signature and SHA-256 checksum, runs 8-point health checks, and hot-reloads without quitting Codex — rolling back automatically if anything fails. |
| Git checkout | Click **Upgrade to** and confirm. Updates require a clean checkout and a fast-forward merge, protecting uncommitted local edits. |
| Existing Homebrew installation | Confirm the upgrade when your formula provides the new version. If you used Homebrew only for Node.js and downloaded Prism as a ZIP, follow the managed ZIP steps. |

## New features

| v0.3.1 | Try it |
| --- | --- |
| Signed in-app updates & managed install | Open **System → Software updates** for aggregated multi-version notes, **Skip this version**, one-click Ed25519 + SHA-256 verified downloads (with pause/resume and macOS system proxy support), hot-reload without quitting Codex, 8-point post-update health checks, and automatic rollback. |
| Post-Codex-update recovery | If Codex self-updates and restarts without Prism attached, the background service detects the bare relaunch and offers a one-click macOS prompt (defaulting to **No**, never force-killing Codex) to relaunch with Prism automatically once you quit Codex cleanly. |
| Faster startup & rendering polish | Cross-pane reuse for glow, ripples, companions, weather and glass; compacted CSS and deferred first-paint optics; CSS-zoom-safe Context Vial popovers; transparent comment-overlay isolation; and adaptive typing/IME deferral without interrupting video when input priority is off. |
| Home Studio & Context vial | Choose **Look → Home layout → Studio** for 182/365-day heatmaps and hourly main/subagent breakdowns. Click the composer context readout (Physical Vial, Minimal Bar, or Quota Strip) for usable window, auto-compact threshold, TTFT, TPS, cache hit rates, and 5h/weekly quotas. |
| Task Island, companions & weather | Hover during a task and click to pin plan progress, tool calls, changed files and speed curve. Under **Pets → Atmosphere weather**, pick blossoms, leaves, rain, fireflies or snow, or follow Little World automatically. |
| macOS manager & CLI | Type **2** to launch or restart, **3** for diagnostics or **4** to update. Manage updates from Terminal with `node bin/codex-prism.mjs update status\|check\|apply\|skip\|rollback`. |

[Full release notes](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.1) · [Compare with v0.3.0](https://github.com/Rentrer/codex-prism-mac/compare/v0.3.0...v0.3.1)

## Live macOS Screenshots

<div align="center">

![Codex Prism macOS Home: Home Studio usage dashboard, Obsidian horizon glow, winter pixel pets and snowfall](./assets/screenshots/home-studio.jpg)

<sub>Home on macOS: Obsidian horizon glow · character matrix ripple · Home Studio local usage heatmap · 4 winter companions & snowfall</sub>

</div>

| Shallow-Water Context Vial & Local Quota Telemetry | Prism Dock Live Optical Specimen & Scene Presets |
| :---: | :---: |
| ![Shallow-water glass vial and local quota telemetry popover](./assets/screenshots/context-vial.jpg) | ![Prism Dock Live Optical Specimen and scene presets](./assets/screenshots/prism-dock.jpg) |
| **Physical Vial / Minimal Bar**: shallow-water sloshing & bubbles, model window specs, live TPS / TTFT / cache hit rate, plus 5h & weekly quota bars | **Optical Specimen + Presets**: one-click Ultra / Focus / Eco presets, 4 dark & light theme previews, dual-layer Prism/Aura bubbles & Dark Aura controls |

## Troubleshooting

| What you see | What to do |
| --- | --- |
| Several downloads on the release page | Choose `Codex-Prism-macOS-v0.3.1.zip`. You can skip GitHub’s `Source code` archives. Use [SHA256SUMS.txt](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.1/SHA256SUMS.txt) to [verify the download](./UPDATES.md). |
| Node.js is missing or outdated | Install [Node.js LTS](https://nodejs.org/en/download), then reopen the manager. ZIP users can skip Git, Homebrew and `npm install`. |
| macOS blocks the manager | Check that you downloaded it from this repository’s release page. If the only warning concerns an unidentified developer and you trust the file, follow [Apple’s instructions](https://support.apple.com/en-us/102445). Stop if macOS reports damage or malware. |
| Codex opens without the prism (or after a Codex self-update) | If Prism shows the post-update recovery dialog, choose **Yes** and quit Codex cleanly with **⌘Q** so Prism relaunches it automatically; or quit with **⌘Q** and open **Codex (Prism)** manually. If needed, type **3** in the manager for diagnostics or **8** for recent logs. |
| You moved the folder or still see an older version | Managed ZIP installs (v0.3.1+) run from `~/.codex-prism/update/versions/`, so deleting or moving the original download folder is safe. If you installed from a Git checkout and moved it, run the manager from the new folder and choose **1** to re-register its path. |
| The original context ring disappeared | Turn off **Look → Hide native context ring**. This setting is independent of **Context vial**. |

## Uninstall

Open the manager, choose **6** and confirm to remove the launcher and background service while keeping preferences and wallpapers. Choosing **7** and typing `DELETE` permanently erases Prism settings and imported wallpapers. **Skip both when upgrading.**

To return to the official interface, quit Codex completely and reopen the original app from Applications. Turning off effects alone leaves the existing debugging port open.

## Appearance and controls

Use **`⌥ + ⇧ + P`** (`Option + Shift + P`) or the title bar prism. Drag the left edge to resize the drawer from 380 to 560 px, or double-click to restore 424 px. Pinning reserves room for the conversation when the window is wide enough. Press **1–5** while the drawer has focus or **Esc** to close it. Right-click a tab to hide it. Use Undo or System to restore it.

| Tab | Features |
| --- | --- |
| Look | **Live Optical Specimen** and **Ultra / Focus / Eco** one-click presets at the top; Obsidian, Charcoal, Crystal, and Alabaster previews; **Context vial**, **Home layout**, **Dark Aura** (`subtle/balanced/vivid` + `prism/neon`), native colors, accents, dual-layer Prism/Aura bubbles, corners, liquid glass, glyph ripples, Dot background, and immersive title bar. |
| Gallery | The bundled Prism Spectrum video, six locally drawn landscapes, favorites, recent selections and up to 16 local imports. Images support PNG, JPEG, WebP, GIF and AVIF up to 25 MB. MP4 and WebM videos up to 50 MB pause on blur by default. |
| Motion | Off, Minimal, Smooth and Ultra, plus **Battery power guard** (transiently reduces motion on MacBook battery and restores on AC), smooth caret, task feedback (perimeter glow, **hover-expandable Dynamic Task Island** & pet workbench), adaptive rendering, smart power saving, and local UI/code fonts and ligatures. |
| Pets | Cat and Clawd pair by default, with Custom team (1–4 companions, reorder & lead selection), **18-entry Interaction Codex & Bond UI**, physical hop transitions, winter wardrobe, five weather effects, miniature crabs, and 11 time-based ornaments. |
| System | Enable Prism, choose language, restore hidden tabs, check updates, support & credits, or reset appearance without losing the gallery and favorites. |

Under **System → Support & credits**, [GitHub Star](https://github.com/Rentrer/codex-prism-mac) opens the repository along with links to upstream projects [XiGuaOhh/codex-prism](https://github.com/XiGuaOhh/codex-prism) and [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism).

Imported copies and thumbnails stay under `~/.codex-prism/wallpapers`. Removing an import deletes its managed copy and retains source files and migrated backups. Discovery progress uses Prism-specific local storage keys. Wallpaper starts off; clicking an active wallpaper tile again turns it off. Use the compatibility probe below to check anchors after a host update.

<details>
<summary>Home, context warnings and usage readings</summary>

## Home layout and context usage

Open **⌥⇧P → Look → Home layout**. **Studio** shows the dashboard. **Centered** keeps the glow and glyph effects around the composer. **Native** uses the Codex home layout and pauses both effects. Existing installations with the dashboard turned off start in Centered. Both alternatives stop requesting home statistics.

Click the context percentage beside the composer. The current thread’s reported capacity takes priority over model estimates. The card shows configured capacity and the automatic compaction threshold separately. A tick marks an explicit threshold within the usable window. After compaction the composer retains the last valid percentage with a pending tooltip. The task island shows “—” until fresh usage arrives. Clicking `/compact` fills an empty composer. You decide whether to send the command.

In **Look → Context warning**, choose Off, 75%, 80% (default), 85% or 90%. Warnings use the smaller of the usable window and the known auto-compact limit. With a 100,000-token window and an 80,000-token limit, the default warning appears at 64,000 tokens while the vial reads 64%.

Cache readings distinguish missing data from 0% hits. Switch between the last request and the whole session.

The card labels first-token latency as reported by Codex or estimated from output events. Speed and latency trends appear once each metric has two readings, covering up to eight completed turns with speed data. Hover for values. **Copy** includes numeric usage and performance details without paths, conversation IDs or message content.

Studio filters usage by project and by main session or subagent and offers 182-day and 365-day heatmaps. It reads logs incrementally in chunks and rebuilds summaries after truncation or cache corruption. Usage derived solely from database totals is marked as estimated by last update date.

**Messages** counts user and assistant messages by local date. Within each turn, Studio uses explicit user events when available and falls back to user message items in older logs. Without turn markers it chooses the source by day. A day with only token readings or database estimates can show zero messages.

Under **Motion → Performance preset**, choose Light, Balanced or Full. **Restore previous** restores the motion and power settings from before the first switch. **Glow by reasoning effort** is off by default. When enabled, it colors the starting sweep by effort and keeps the completion sweep green.

A background worker checks system, user and trusted project TOML settings and the selected profile on subsequent polls. Only the two numeric limits reach the UI. Matching host configuration responses take priority. Managed settings and launch overrides can differ from local files. Prism follows the SQLite rollout index on continuation. If the tail has no usage, recovery checks up to 32 MiB across eight sessions and respects the exclusive fork position.

</details>

<details>
<summary>Wallpaper, composer, companions and power settings</summary>

### Wallpaper colors, glass and task reactions

- Enable **Look → Wallpaper colors** and choose a wallpaper in **Gallery**. The caret, composer rim, message bubbles and dock use its colors. Manual accents take priority. Turning sampling back on selects Theme. The theme supplies the accent when the wallpaper is off.
- **Look → Liquid glass** adjusts optical refraction along the composer edge. Pointer highlights respect reduced motion. Reduced transparency disables the glass layer.
- **Pets → Little world** adds a pixel cottage above the composer. It follows northern seasons and local time, changing at 05:00, 08:00, 12:00, 14:00, 17:00 and 20:00. Pin either setting or turn the scene off. Seasonal idle actions include catching petals, chasing bubbles, catching leaves and playing with snowflakes. Outfits, weather and desk ornaments remain independent.
- **Pets → Atmosphere weather** lets you choose blossoms, leaves, rain, fireflies or snow. Follow world brings spring blossoms, summer rain, autumn leaves and winter snow. Fireflies appear from dusk until dawn outside winter. Type or brush the composer edge to lift petals and leaves. Idle pets sometimes catch a petal, follow a firefly or shake off snow. Typing or starting a task interrupts the reaction. All five effects keep moving in the foreground, even with pets hidden. Weather pauses while idle when both performance mode and on-demand rendering are enabled.
- **Pets → Task reactions** previews typing, cheering and a worried pose without sending a message. Smooth and Ultra react to the current turn. Only confirmed final responses trigger a celebration. Stopping gets a nod, recognized errors get a worried pose and unknown outcomes return to idle.
- **Pet a companion** by holding the mouse button or moving the pointer back and forth horizontally or vertically without pressing. A single click on an awake companion can trigger a hop or a signature move. The cat washes its face, Clawd blows a bubble and flinches when it pops, the dragon breathes fire and the whale spouts water. Drag to reposition.
- The smooth caret follows the editor font size. A 14px font uses a roughly 14px by 1.5px caret even beside attachments or tall placeholders.

Color sampling uses a local 40 × 28 thumbnail or one decoded video frame. The resulting palette stays in renderer memory. Task reactions read control and status attributes without parsing message bodies.

### Composer and model picker

- While you type, the editor keeps the current line visible. Scrolling back to review the draft leaves the viewport where you put it.
- Send, model selection and reasoning effort share the current accent. Hover the context ring to see a usage bar. It turns amber at 80% and red at 92%. Panel and option animations respect reduced motion.
- Up to six images fit side by side at standard widths. Smaller windows keep horizontal scrolling and bring new previews into view. The remove button sits inside the top right corner of each preview.

### Task feedback and rendering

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

### Smart power saving

**Motion → Smart power saving** has five independent switches. All start on and retain your existing appearance choices. Video resumes once all applicable pause conditions have cleared.

| Switch | Behavior |
| --- | --- |
| Render on demand | After about 4.8 seconds without interaction, pause idle pets and the glow. Weather continues outside performance mode. Pointer, keyboard or task activity wakes them. |
| Adaptive video rate | Spectrum uses one 1080p player and switches between 30 fps for reading and 60 fps for interaction at one-second fragment boundaries. Playback speed stays constant. |
| Freeze while scrolling | Hold the current video frame while scrolling through a thread. Scrolling inside the editor alone does not trigger this. |
| Save power on blur | Pause video and decorations while the window is unfocused. Task status stays visible. To keep playing on blur, also turn off **Gallery → Pause video on blur**. |
| Prioritize typing | Hold video and defer new glass maps during input and IME composition. Resume about 300 ms after input stops. |

The alternate Spectrum rendition adds about 8.2 MB. Both encodings transfer to the renderer only for this wallpaper and use a single decode timeline. Unsupported players fall back to the standard loop. Fast local imports use an optional presentation cap near 30 fps with the original decoder and unchanged file. Oversized frames, costly copies and slow presentation fall back to native playback. Savings depend on hardware, window size and content.

### Other performance options

**Motion → Performance** has two additional independent switches. Both start off and preserve existing appearance preferences.

- **Lightweight Prism** keeps the theme, wallpaper, caret and pets. It uses a static glow and skips live glass refraction, moving rims and ripples.
- **Reduce Codex motion** simplifies sidebar, thread, composer and menu transitions while keeping progress indicators and keyboard controls. The changes apply to the interface in Prism-managed windows. They leave Codex preferences, model selection and inference speed unchanged.

The standard mode avoids restarting the horizon or rescanning the shell when typing or swapping the send button. While the transcript scrolls, Prism holds the glow and particles in place and pauses glass refraction. Tint, opacity and base blur stay the same. Refraction resumes when scrolling stops. The model list opens at its final height and fades in together. Context usage wraps to fit narrow windows and larger fonts.

</details>

<details>
<summary>Native theme export and bundled video wallpaper</summary>

## Use native colors without installing Prism

Extract the full ZIP, then open [native-themes.html](./native-themes.html) in a browser. Choose a palette and accent, click **Copy theme** and import it into the matching light or dark slot in [Settings → Appearance](https://developers.openai.com/codex/app/settings). The offline picker needs no install, account, desktop connection or debugging port. If clipboard access is blocked, copy the selected text manually.

In the full version, **Look → Native theme export** controls the copy action. It exports a single theme on demand, including eligible local font names and a sampled accent if available. No wallpaper files, paths, messages, scripts or account data are included. Fonts must already be installed. Save your old theme code first and check the import preview, as the client may change its sharing format.

Full Prism runs scripts through a local debugging interface. It is unofficial and cannot guarantee compliance with all account terms or zero risk. To keep colors alone, export them, uninstall as described below, fully quit the app (`⌘Q`), reopen it from `/Applications`, and import the theme. Hiding the panel or disabling effects does not close an existing debugging port. Native themes do not install wallpaper, pets or animations.

## Prism Spectrum, the video wallpaper from the demo

[![Blue and violet light trails in Prism Spectrum](./assets/spectrum/preview.jpg)](https://raw.githubusercontent.com/Rentrer/codex-prism-mac/v0.3.1/assets/spectrum/Prism-Spectrum.mp4)

Press **`⌥ + ⇧ + P`** (`Option + Shift + P`), open **Gallery → Scenes**, and select **Prism Spectrum** at the top (click a selected wallpaper again to turn it off). It plays silently offline and leaves all 16 local import slots available. Prism buffers the start of the next loop in advance for continuous motion.

[Download the seamless loop (MP4, 1920 × 1080, 60 fps, 12 seconds, about 18 MB)](https://raw.githubusercontent.com/Rentrer/codex-prism-mac/v0.3.1/assets/spectrum/Prism-Spectrum.mp4). On older versions, use the import button in **Gallery** to open the file.

To match the demo, choose **Obsidian**, enable **Wallpaper colors**, and set Refraction to 94% and Intensity to 81%. In **Gallery**, set Tint to 9%, Blur to 0 px, Panels to 39%, Bubbles to 54%, and Chat mask to 3%.

</details>

## Data and permissions

- Prism creates `Codex (Prism).app` in `~/Applications/` and runs a background service through a user LaunchAgent. It identifies the official app by `com.openai.codex`, verifies the process owning the local loopback debugging port and loads the interface there. Pet, avatar and extension windows are skipped. The official app files, signatures and login credentials stay unchanged.
- Usage features read local Codex logs and the SQLite index on demand. Logs may contain conversations. Statistics cache counts and metadata such as project names, models and dates. They do not store or upload message bodies or tool arguments.
- Checking for updates contacts GitHub. Prism sends no chats, preferences or wallpapers with that request. The official app continues to handle its own network traffic.

## Other ways to install

<details>
<summary>Install with Git and Terminal</summary>

Run these commands from a permanent location with Git and Node.js 22+ installed. Choose **1** in the manager. For an existing clone, see the [upgrade guide](./UPDATES.md).

```bash
git clone https://github.com/Rentrer/codex-prism-mac.git
cd codex-prism-mac
npm run manage
```

Alternatively, run `npm run install:codex` followed by `npm run launch`. Check the installation with `npm run doctor` and `npm run status`. Use `npm run uninstall:codex` to uninstall while keeping your preferences.

</details>

<details>
<summary>Ask a local AI assistant to help install Prism (copy this prompt)</summary>

```text
Help me install the v0.3.1 release of https://github.com/Rentrer/codex-prism-mac on macOS.
Check for Codex Desktop and Node.js 22+. Explain missing dependencies before changing system settings.
Verify the full ZIP with SHA-256 and extract it to a temporary directory. Preserve existing checkouts and official app files.
Run npm run install:codex in the extracted folder (it installs a managed runtime under ~/.codex-prism/update/versions/), then check npm run doctor and npm run status.
Do not quit or restart a running Codex session. Explain how I can open Codex (Prism) and check the version.
```

</details>

<details>
<summary>Development and testing</summary>

## Development & Verification

```bash
npm test            # Unit tests (schema, CDP target filter, updater, recovery, runtime bundle syntax, privacy gate)
npm run test:gates  # Privacy, security, and GPL-3.0 / NOTICE compliance check
npm run probe       # Read-only Codex Desktop DOM & CSS token probe
```

### Optional browser regression tests

The renderer and CSS suites use `playwright-core` and auto-detect Playwright's bundled Chromium or an installed macOS Chromium browser (Google Chrome, Microsoft Edge, Brave, or Chromium). Set `PRISM_BROWSER_PATH` to override the executable path. Tests use an isolated sample page and have no access to Codex conversations.

```bash
npm install --no-save --package-lock=false playwright-core@1.66.0
npm run test:renderer
npm run test:css     # Run only the CSS performance regression
```

The suite compares rendered pixels in the sidebar and transcript with and without wallpaper, checks the composer footer at two window widths, simulates Chinese composition, selection, line breaks and scrolling, and checks attachments, palette changes, glass and task reactions.

The CSS test also runs in CI. It compares how many elements Chromium restyles after a local text replacement with 1,000 and 7,500 simulated elements. A separate control adds the previous nested `:has()` rule to detect changes in browser behavior.

</details>

## Credits and license

**Codex Prism (macOS) (`codex-prism-mac`) is an independent, unofficial macOS port** of [**Codex Prism**](https://github.com/XiGuaOhh/codex-prism) by [**XiGuaOhh**](https://github.com/XiGuaOhh) and [**Obsidian Prism**](https://github.com/RMvdesi/obsidian-prism) by [**RMvdesi**](https://github.com/RMvdesi). It is **not affiliated with, endorsed by, or sponsored by OpenAI LLC, XiGuaOhh, or RMvdesi**.

Licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**. Full upstream attributions and derivative modification notices are preserved in [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

Selected macOS adaptations also draw on [huan646943/obsidian-prism-for-codex](https://github.com/huan646943/obsidian-prism-for-codex). See [NOTICE](./NOTICE) for details.
