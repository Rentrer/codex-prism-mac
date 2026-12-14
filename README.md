<div align="center">

# Codex Prism (macOS)

**Optical UI, Prism Dock, Static/Video Wallpaper Studio & Pixel Companions for OpenAI Codex Desktop on macOS**

**English (Current)** | [简体中文](./README.zh-CN.md)

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-2563eb?style=flat-square)](./LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D%2022.0.0-16a34a?style=flat-square)](https://nodejs.org/)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-1e293b?style=flat-square)](#)

</div>

> **Non-Affiliation, Attribution & License Notice**
>
> - **Codex Prism (macOS) (`codex-prism-mac`) is an independent, unofficial macOS port** of [**Codex Prism**](https://github.com/XiGuaOhh/codex-prism) (`v0.2.1`) by [**XiGuaOhh**](https://github.com/XiGuaOhh), which itself is a port of [**Obsidian Prism**](https://github.com/RMvdesi/obsidian-prism) by [**RMvdesi**](https://github.com/RMvdesi). It is **not affiliated with, endorsed by, or sponsored by OpenAI LLC, XiGuaOhh, or RMvdesi**.
> - Licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**. Full upstream attributions and derivative modification notices are preserved in [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

---

## Credits & macOS Port Highlights

Built on top of [**XiGuaOhh/codex-prism**](https://github.com/XiGuaOhh/codex-prism) (`v0.2.1`) and [**RMvdesi/obsidian-prism**](https://github.com/RMvdesi/obsidian-prism):

- Auto-discovers macOS `ChatGPT.app` / `Codex.app` (`com.openai.codex`) and verifies loopback CDP port ownership via `lsof` + `ps`.
- Installs a native Spotlight-searchable `~/Applications/Codex (Prism).app` launcher and a user-level `LaunchAgent` (`com.codex-prism.daemon`), with graceful restart confirmation when Codex is already running without a debug port.
- Adapts titlebar trigger placement for macOS window controls, `⌥ + ⇧ + P` shortcut hints, macOS font presets, and system symlink safety (`/var`, `/tmp`, `/etc`).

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
| Look | Obsidian, Charcoal, Crystal, and Alabaster previews. Follow Codex remembers a palette for each appearance. Picking the other brightness switches to manual mode. Native colors, accents, bubble materials, corners, edge light and glyph ripples are adjustable. Dot background and Immersive title bar have separate switches. Dot shares the current wallpaper. Choose Clear, Frosted or Focus for the title bar. Focus brightens the menu on hover or keyboard focus. |
| Gallery | The bundled Prism Spectrum video, six locally drawn landscapes, favorites, recent selections and up to 16 local imports. Images support PNG, JPEG, WebP, GIF and AVIF up to 25 MB. MP4 and WebM videos up to 50 MB pause on blur by default. |
| Motion | Off, Minimal, Smooth and Ultra, plus local UI and code fonts and ligatures. Smooth caret is scoped to focused rich text composers. Smooth and Ultra follow IME composition and snap across lines. The OS manages candidate windows and selection. Textareas and reduced motion keep the native caret. |
| Pets | The cat and Clawd pair is the default. Turn on Custom team and click portraits to choose 1–4 companions. Drag names or press the arrow keys to reorder. Click a name to lead task reactions. Turn the switch off to restore Solo, Pair or All. Winter wardrobe lets you dress each pet individually. Typing snow has its own switch. Try dragging, holding, stacking, miniature crabs, 11 time-based ornaments and the discovery log. |
| System | Enable Prism, choose language, restore hidden tabs, support the project or reset appearance without losing the gallery and favorites. |

Under **System → Support & credits**, [GitHub Star](https://github.com/Rentrer/codex-prism-mac) opens the repository along with links to upstream projects [XiGuaOhh/codex-prism](https://github.com/XiGuaOhh/codex-prism) and [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism).

Imported copies and thumbnails stay under `~/.codex-prism/wallpapers`. Removing an import deletes its managed copy and retains source files and migrated backups. Discovery progress uses Prism-specific local storage keys. Wallpaper starts off; clicking an active wallpaper tile again turns it off. Use the compatibility probe below to check anchors after a host update.

## Runtime

- **Zero-Modification Architecture (Survives Codex Updates)**:
  - Never touches `/Applications/ChatGPT.app` / `Codex.app`, `app.asar`, code signatures, auth credentials, or Codex internal SQLite databases.
  - Dynamically discovers the official macOS bundle (`CFBundleIdentifier == "com.openai.codex"`), launches with loopback CDP (`--remote-debugging-address=127.0.0.1 --remote-debugging-port=<port>`), and verifies port ownership via `lsof` + `ps`.
  - Installs a native Spotlight-searchable `~/Applications/Codex (Prism).app` launcher and a user-level `LaunchAgent` (`~/Library/LaunchAgents/com.codex-prism.daemon.plist`), while keeping an untouched fallback `~/.codex-prism/LaunchOfficialCodex.command`.
  - Automatically skips Codex's built-in `/avatar-overlay`, `pet`, and `extension` windows.

---

## Wallpaper colors, glass and task reactions

- Enable **Look → Wallpaper colors** and choose a wallpaper in **Gallery**. The caret, composer rim, message bubbles and dock use its colors. Manual accents take priority. Turning sampling back on selects Theme. The theme supplies the accent when the wallpaper is off.
- **Look → Liquid glass** adjusts optical refraction along the composer edge. Pointer highlights respect reduced motion. Reduced transparency disables the glass layer.
- **Pets → Task reactions** previews typing, cheering and a worried pose without sending a message. Smooth and Ultra react to the current turn. Only confirmed final responses trigger a celebration. Stopping gets a nod, recognized errors get a worried pose and unknown outcomes return to idle.
- The smooth caret follows the editor font size. A 14px font uses a roughly 14px by 1.5px caret even beside attachments or tall placeholders.

Color sampling uses a local 40 × 28 thumbnail or one decoded video frame. The resulting palette stays in renderer memory. Task reactions read control and status attributes without parsing message bodies.

## Composer and model picker

- While you type, the editor keeps the current line visible. Scrolling back to review the draft leaves the viewport where you put it.
- Send, model selection and reasoning effort share the current accent. Hover the context ring to see a usage bar. It turns amber at 80% and red at 92%. Panel and option animations respect reduced motion.
- Up to six images fit side by side at standard widths. Smaller windows keep horizontal scrolling and bring new previews into view. The remove button sits inside the top right corner of each preview.

## Task feedback and rendering

Open **`⌥ + ⇧ + P` → Motion**. Each of the seven switches below starts on and saves independently. The Coding, Tests and Approval buttons preview the effects locally without running a command, sending a message or approving a request.

| Task feedback | Behavior |
| --- | --- |
| Task glow | A single sweep traces the composer on start. A confirmed final response brings a return sweep. Stopping or encountering an error skips it. |
| Task island | A compact status above the conversation shows activity and elapsed time from first observation. File counts and test results appear only when the current UI explicitly reports them. It dismisses automatically. |
| Pet workbench | The active companion gets a pixel terminal, safety goggles for tests and a sign for pending approval. Enable a pet first. Task reactions remain a separate choice. |

Prism uses current-turn status markers, short activity labels and accessibility labels. Missing details fall back to a general working state. Choose Smooth or Ultra for animation. Reduced motion keeps status feedback static.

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
| Render on demand | After about 4.8 seconds without interaction, rest idle pets and decorations in place. Pointer, keyboard or task activity wakes them. |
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

```bash
git clone https://github.com/Rentrer/codex-prism-mac.git
cd codex-prism-mac

# 1. Install ~/Applications/Codex (Prism).app, register LaunchAgent daemon, and attach
npm run install:codex

# 2. Launch ChatGPT / Codex with a local loopback CDP port (use --restart if already running normally)
npm run launch -- --restart

# 3. Inspect installation, daemon status, and live DOM compatibility
npm run status
npm run doctor
npm run probe
```

### Shortcuts & Usage
- Press **`⌥ + ⇧ + P`** (`Option + Shift + P`, or click the Prism icon in the title bar) to toggle **Prism Dock**.
- Launch Codex from **`~/Applications/Codex (Prism).app`** (Spotlight searchable) or `npm run launch` so the loopback CDP port is enabled on startup.
- User config and imported wallpapers live exclusively in `~/.codex-prism/`.

### Uninstall

```bash
# Remove LaunchAgent, ~/Applications/Codex (Prism).app, and live injected UI (preserves ~/.codex-prism/wallpapers)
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
PRISM_BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:renderer
```

The suite compares rendered pixels in the sidebar and transcript with and without wallpaper, checks the composer footer at two window widths, simulates Chinese composition, selection, line breaks and scrolling, and checks attachments, palette changes, glass and task reactions.

---

## Security & Privacy Boundaries

- **Manual update requests** use HTTPS to GitHub and its release asset hosts. GitHub receives ordinary connection data such as the IP address. Requests contain no chats, configuration, wallpapers, account credentials or device identifiers. Prism adds no remote analytics or telemetry and leaves official Codex binaries and application requests unchanged.
- **Loopback CDP Allowlist**: Communicates only with verified official `com.openai.codex` loopback endpoints using standard `Page.*` and `Runtime.*` inspection/injection methods.
- **Clean Repo Separation**: User config and imported wallpapers live exclusively in `~/.codex-prism/` outside the repository.
