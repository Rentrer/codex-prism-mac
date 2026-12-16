/* Codex Prism (macOS) · GPL-3.0-only · 2026-12-15
 * Obsidian Prism inline composer telemetry strip (5h · tok/s · cache · ring %)
 * paired with the interactive shallow-water physical glass vial popover card
 * (1:1 Obsidian Prism layout, smooth Vial <-> Bar transition, Codex model specs
 * and 5h/weekly quotas). */
function mountContextVial(onVisibilityChange) {
  const MODE_KEY = 'codex-prism:vial-mode-v1';
  const CACHE_MODE_KEY = 'codex-prism:vial-cache-mode-v1';
  const ORDER_KEY = 'codex-prism:vial-order-v1';
  const BLOCK_IDS = ['ctx', 'perf', 'quota'];
  const VIAL_POPOVER_CSS = `
    :host {
      --ez: cubic-bezier(0.22, 1, 0.36, 1);
      --cr: 12px;
      --font-ui: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif;
      --font-mono: "SF Mono", "JetBrains Mono", Menlo, Monaco, ui-monospace, monospace;
      --bg: linear-gradient(160deg, rgba(18, 21, 31, 0.96), rgba(11, 13, 19, 0.98));
      --chip-bg: rgba(255, 255, 255, 0.055);
      --well-bg: rgba(255, 255, 255, 0.025);
      --ink: #eef1f7;
      --muted: #94a0b6;
      --label: #b4bed0;
      --line: rgba(255, 255, 255, 0.13);
      --sep: rgba(255, 255, 255, 0.075);
      --track: rgba(255, 255, 255, 0.08);
      --ac: #3186ff;
      --em: #5cc6fc;
      --g0: #1b49b2;
      --sl: rgba(49, 134, 255, 0.16);
      --ok: #34d399;
      --ok-bg: rgba(52, 211, 153, 0.12);
      --ok-bd: rgba(52, 211, 153, 0.32);
      --wn: #f59e0b;
      --wn-bg: rgba(245, 158, 11, 0.15);
      --wn-bd: rgba(245, 158, 11, 0.36);
      --er: #f87171;
      --er-bg: rgba(248, 113, 113, 0.15);
      --er-bd: rgba(248, 113, 113, 0.36);
      --seg-0: #1b49b2;
      --seg-1: #3186ff;
      --seg-2: #5cc6fc;
      --qfill: linear-gradient(90deg, #1d4ed8, #38bdf8);
      --shadow: 0 22px 54px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      position: fixed;
      inset: 0;
      z-index: 9998;
      pointer-events: none;
      font-family: var(--font-ui);
      font-size: 12px;
      line-height: 1.45;
      color: var(--ink);
      -webkit-font-smoothing: antialiased;
    }
    :host([data-skin="warm"]) {
      --bg: linear-gradient(160deg, rgba(24, 21, 18, 0.97), rgba(16, 14, 12, 0.98));
      --ink: #f3ede4;
      --muted: #a89f91;
      --label: #c9bfb0;
      --ac: #f59e0b;
      --em: #fcd34d;
      --g0: #b45309;
      --sl: rgba(245, 158, 11, 0.16);
      --seg-0: #b45309;
      --seg-1: #f59e0b;
      --seg-2: #fcd34d;
      --qfill: linear-gradient(90deg, #b45309, #fbbf24);
    }
    :host([data-theme="light"]) {
      --bg: linear-gradient(160deg, rgba(250, 252, 255, 0.97), rgba(242, 246, 252, 0.98));
      --chip-bg: rgba(15, 23, 42, 0.05);
      --well-bg: rgba(15, 23, 42, 0.025);
      --ink: #0f172a;
      --muted: #475569;
      --label: #334155;
      --line: rgba(15, 23, 42, 0.135);
      --sep: rgba(15, 23, 42, 0.08);
      --track: rgba(15, 23, 42, 0.09);
      --ac: #2563eb;
      --em: #0284c7;
      --g0: #1d4ed8;
      --sl: rgba(37, 99, 235, 0.11);
      --ok: #059669;
      --ok-bg: rgba(5, 150, 105, 0.10);
      --ok-bd: rgba(5, 150, 105, 0.28);
      --wn: #d97706;
      --wn-bg: rgba(217, 119, 6, 0.12);
      --wn-bd: rgba(217, 119, 6, 0.32);
      --er: #dc2626;
      --er-bg: rgba(220, 38, 38, 0.11);
      --er-bd: rgba(220, 38, 38, 0.30);
      --seg-0: #1d4ed8;
      --seg-1: #2563eb;
      --seg-2: #0284c7;
      --qfill: linear-gradient(90deg, #1d4ed8, #0ea5e9);
      --shadow: 0 20px 48px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.92);
    }
    :host([data-theme="light"][data-skin="alabaster"]) {
      --bg: linear-gradient(160deg, rgba(250, 248, 243, 0.97), rgba(243, 239, 230, 0.98));
      --ink: #1c1917;
      --muted: #57534e;
      --label: #44403c;
      --line: rgba(42, 32, 20, 0.13);
      --sep: rgba(42, 32, 20, 0.08);
      --ac: #c25934;
      --em: #e07a56;
      --g0: #9a3412;
      --sl: rgba(194, 89, 52, 0.13);
      --seg-0: #9a3412;
      --seg-1: #c25934;
      --seg-2: #e07a56;
      --qfill: linear-gradient(90deg, #b54d28, #e07a56);
    }
    :host([data-accent="cobalt"]) {
      --ac: #3186ff; --em: #5cc6fc; --g0: #1b49b2; --sl: rgba(49, 134, 255, 0.16);
      --seg-0: #1b49b2; --seg-1: #3186ff; --seg-2: #5cc6fc;
      --qfill: linear-gradient(90deg, #1d4ed8, #38bdf8);
    }
    :host([data-theme="light"][data-accent="cobalt"]) {
      --ac: #2563eb; --em: #0284c7; --g0: #1d4ed8; --sl: rgba(37, 99, 235, 0.11);
      --seg-0: #1d4ed8; --seg-1: #2563eb; --seg-2: #0284c7;
      --qfill: linear-gradient(90deg, #1d4ed8, #0ea5e9);
    }
    :host([data-accent="iris"]) {
      --ac: #8b5cf6; --em: #c4b5fd; --g0: #6d28d9; --sl: rgba(139, 92, 246, 0.16);
      --seg-0: #6d28d9; --seg-1: #8b5cf6; --seg-2: #c4b5fd;
      --qfill: linear-gradient(90deg, #6d28d9, #a78bfa);
    }
    :host([data-accent="amber"]) {
      --ac: #f59e0b; --em: #fcd34d; --g0: #b45309; --sl: rgba(245, 158, 11, 0.16);
      --seg-0: #b45309; --seg-1: #f59e0b; --seg-2: #fcd34d;
      --qfill: linear-gradient(90deg, #b45309, #fbbf24);
    }
    :host([data-accent="mono"]) {
      --ac: #a1a1aa; --em: #e4e4e7; --g0: #52525b; --sl: rgba(161, 161, 170, 0.16);
      --seg-0: #52525b; --seg-1: #a1a1aa; --seg-2: #e4e4e7;
      --qfill: linear-gradient(90deg, #52525b, #d4d4d8);
    }
    :host([data-theme="light"][data-accent="mono"]) {
      --ac: #3f3f46; --em: #71717a; --g0: #27272a;
      --seg-0: #27272a; --seg-1: #52525b; --seg-2: #a1a1aa;
      --qfill: linear-gradient(90deg, #27272a, #71717a);
    }
    :host([data-tinted="1"]) {
      --ac: var(--cp-wp-1, var(--ac));
      --em: var(--cp-wp-0, var(--em));
      --g0: var(--cp-wp-2, var(--g0));
      --seg-0: var(--cp-wp-2, var(--seg-0));
      --seg-1: var(--cp-wp-1, var(--seg-1));
      --seg-2: var(--cp-wp-0, var(--seg-2));
      --qfill: linear-gradient(90deg, var(--cp-wp-2, #1d4ed8), var(--cp-wp-0, #38bdf8));
    }

    :host([data-corners="sharp"]) { --cr: 7px; }
    :host([data-corners="soft"]) { --cr: 16px; }
    :host([data-critical="1"]:not([data-tinted="1"])) {
      --seg-0: #c75714;
      --seg-1: #f59e0b;
      --seg-2: #fcd34d;
    }
    :host([data-theme="light"][data-critical="1"]:not([data-tinted="1"])) {
      --seg-0: #b45309;
      --seg-1: #ea580c;
      --seg-2: #f59e0b;
    }
    @keyframes pv-wp-pulse {
      0%, 100% { box-shadow: 0 0 0 1px color-mix(in srgb, var(--em) 74%, #fff), 0 0 8px -2px color-mix(in srgb, var(--em) 62%, transparent); }
      50% { box-shadow: 0 0 0 1.25px color-mix(in srgb, var(--em) 88%, #fff), 0 0 15px -1px color-mix(in srgb, var(--em) 62%, transparent); }
    }
    :host([data-tinted="1"][data-critical="1"]) .pv-trk {
      animation: pv-wp-pulse 1.5s ease-in-out infinite;
    }
    :host([data-tinted="1"][data-critical="1"]) .pv-seg {
      background-image:
        linear-gradient(-45deg, rgba(8, 10, 16, 0.42) 25%, transparent 25% 50%, rgba(8, 10, 16, 0.42) 50% 75%, transparent 75%),
        linear-gradient(180deg, rgba(255, 255, 255, 0.28), transparent 76%);
      background-size: 8px 8px, 100% 100%;
    }
    :host([data-tinted="1"][data-critical="1"]) .pv-cmp {
      border-color: color-mix(in srgb, var(--em) 74%, #fff);
      color: color-mix(in srgb, var(--em) 86%, #fff);
      background:
        linear-gradient(-45deg, rgba(8, 10, 16, 0.42) 25%, transparent 25% 50%, rgba(8, 10, 16, 0.42) 50% 75%, transparent 75%) 0 0 / 8px 8px,
        color-mix(in srgb, var(--g0) 26%, transparent);
      animation: pv-wp-pulse 1.5s ease-in-out infinite;
    }
    :host(:is([data-motion="off"],[data-motion="reduced"])) :is(.pv-card, .pv-rail, .pv-seg, .pv-qs, .pv-trk, .pv-cmp) {
      animation: none !important;
    }
    :host([data-motion="off"]) :is(.pv-card, .pv-rail, .pv-seg, .pv-qs) {
      transition-duration: 0ms !important;
    }

    /* Anchored via right + bottom so Vial <-> Bar resize glides left smoothly
       while keeping the top-right toggle button pinned under the user's pointer. */
    .pv-card {
      position: fixed;
      box-sizing: border-box;
      width: min(436px, calc(100vw - 24px));
      padding: 13px 15px 14px 130px;
      min-height: 288px;
      border-radius: var(--cr, 12px);
      border: 1px solid var(--line);
      background: var(--bg);
      backdrop-filter: blur(22px) saturate(145%);
      -webkit-backdrop-filter: blur(22px) saturate(145%);
      box-shadow: var(--shadow);
      pointer-events: auto;
      font-variant-numeric: tabular-nums;
      overflow: hidden;
      opacity: 0;
      transform: translateY(6px) scale(0.975);
      transform-origin: bottom right;
      transition:
        opacity 160ms var(--ez),
        transform 180ms var(--ez),
        width 240ms var(--ez),
        padding-left 240ms var(--ez),
        min-height 240ms var(--ez);
    }
    .pv-card.open {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .pv-card[data-mode="bar"] {
      width: min(324px, calc(100vw - 24px));
      padding-left: 15px;
      min-height: 0;
    }

    /* Left physical shallow-water vial rail (seamless borderless column like Obsidian Prism) */
    .pv-rail {
      position: absolute;
      left: 8px;
      top: 13px;
      bottom: 13px;
      width: 112px;
      padding: 0 7px 0 0;
      border-right: 1px solid var(--sep);
      display: flex;
      align-items: stretch;
      justify-content: center;
      box-sizing: border-box;
      opacity: 1;
      transform: translateX(0) scale(1);
      transition: opacity 190ms var(--ez), transform 230ms var(--ez);
    }
    .pv-card[data-mode="bar"] .pv-rail {
      opacity: 0;
      transform: translateX(-12px) scale(0.95);
      pointer-events: none;
    }
    .pv-well {
      width: 100%;
      height: 100%;
      padding: 2px 0 1px;
      background: transparent;
      border: 0;
      border-radius: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      gap: 2px;
      box-sizing: border-box;
    }
    .pv-hd {
      width: 100%;
      padding: 0 5px;
      box-sizing: border-box;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.05em;
      line-height: 1.2;
      color: var(--muted);
    }
    .pv-hd strong {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0;
      color: var(--ink);
    }
    .pv-hd strong[data-band="near"] { color: var(--wn); }
    .pv-hd strong[data-band="high"] { color: var(--er); }

    .pv-slot {
      width: 104px;
      height: 236px;
      margin: auto 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
    .pv-cv {
      width: 104px;
      height: 236px;
      display: block;
      cursor: pointer;
    }
    .pv-ft {
      width: 100%;
      padding: 0 4px;
      box-sizing: border-box;
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1.25;
      color: var(--muted);
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Right main column (exact Obsidian Prism hierarchy) */
    .pv-main {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 7.5px;
    }
    .pv-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: grab;
      user-select: none;
    }
    .pv-heading[data-dragging="1"] { cursor: grabbing; }
    .pv-title {
      font-size: 13.5px;
      font-weight: 650;
      color: var(--ink);
      white-space: nowrap;
    }
    .pv-acts {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex: none;
    }
    .pv-cmp {
      appearance: none;
      height: 22px;
      padding: 0 8px;
      border-radius: 999px;
      border: 1px solid var(--wn-bd);
      background: var(--wn-bg);
      color: var(--wn);
      font: 600 10px/1 var(--font-mono);
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .pv-cmp:hover { background: rgba(245, 158, 11, 0.26); }

    .pv-btn {
      appearance: none;
      height: 22px;
      padding: 0 9px 0 7px;
      gap: 5.5px;
      border-radius: 999px;
      border: 1px solid color-mix(in srgb, var(--em) 34%, var(--line));
      background: color-mix(in srgb, var(--ac) 14%, var(--chip-bg));
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
      color: var(--ink);
      font: 500 11px/1 var(--font-ui);
      display: inline-flex;
      align-items: center;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
    }
    .pv-btn::before {
      content: "";
      width: 5.5px;
      height: 5.5px;
      border-radius: 50%;
      background: var(--em);
      box-shadow: 0 0 6px var(--em);
      flex: none;
      transition: background-color 150ms ease, box-shadow 150ms ease;
    }
    .pv-btn[data-mode="bar"] {
      border-color: var(--line);
      background: var(--chip-bg);
    }
    .pv-btn[data-mode="bar"]::before {
      background: var(--ac);
      box-shadow: 0 0 4px var(--ac);
    }
    .pv-btn:hover {
      border-color: color-mix(in srgb, var(--em) 55%, var(--line));
      background: color-mix(in srgb, var(--ac) 22%, var(--chip-bg));
    }
    .pv-gear {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: var(--chip-bg);
      color: var(--muted);
      cursor: pointer;
      transition: color 140ms ease, border-color 140ms ease, background-color 140ms ease;
    }
    .pv-gear:hover {
      color: var(--ink);
      border-color: color-mix(in srgb, var(--ac) 65%, var(--line));
      background: color-mix(in srgb, var(--ac) 12%, var(--chip-bg));
    }

    /* v1.1.0-beta.5 3-Tier Deck & 280ms Long-Press Drag Reorder */
    .pvl-deck {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 2px;
    }
    .pvl-blk {
      display: flex;
      flex-direction: column;
      gap: 7px;
      position: relative;
      border-radius: 9px;
      touch-action: pan-y;
      transition: transform 160ms var(--ez), opacity 160ms ease;
    }
    .pvl-blk[data-sep="1"] {
      padding-top: 9px;
      border-top: 1px solid var(--sep);
      border-radius: 0;
    }
    .pvl-blk[data-pvl-arm="1"] {
      transform: scale(0.992);
      opacity: 0.94;
    }
    .pvl-deck[data-pvl-dragging="1"] .pvl-blk:not([data-pvl-drag="1"]) {
      opacity: 0.72;
    }
    .pvl-blk[data-pvl-drag="1"] {
      z-index: 6;
      cursor: grabbing;
      transform: translate3d(0, var(--pvl-dy, 0px), 0) scale(1.018);
      border-radius: 10px;
      padding: 8px 10px;
      margin: -8px -10px;
      border: 1px solid var(--ac);
      background: var(--bg);
      box-shadow: 0 12px 28px -8px rgba(0, 0, 0, 0.45);
    }

    /* Tier 1: Context Hero + Model Row + 3-Segment Bar + 3-Color Dot Legend */
    .pvl-ctx-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .pvl-ctx-l {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .pvl-pct {
      font: 700 20px/1.05 var(--font-ui);
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .pvl-pct[data-band="near"] { color: var(--wn); }
    .pvl-pct[data-band="high"] { color: var(--er); }
    .pvl-sub {
      font-size: 11px;
      font-weight: 500;
      color: var(--muted);
      white-space: nowrap;
    }
    .pvl-tok {
      font: 500 11px/1.2 var(--font-mono);
      color: var(--label);
      white-space: nowrap;
      flex: none;
    }
    .pvl-model {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      font-size: 11.5px;
      line-height: 1.3;
      color: var(--ink);
    }
    .pvl-mdot {
      width: 5.5px;
      height: 5.5px;
      border-radius: 999px;
      background: var(--ac);
      box-shadow: 0 0 6px color-mix(in srgb, var(--ac) 60%, transparent);
      flex: none;
    }
    .pvl-mtxt {
      font-weight: 600;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pvl-mspec {
      font-size: 10.5px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      margin-left: auto;
    }

    /* Segmented glowing bar + 3-color dot legend */
    .pv-bw {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .pv-trk {
      position: relative;
      display: flex;
      align-items: center;
      gap: 2px;
      width: 100%;
      height: 7px;
      padding: 0;
      border-radius: 999px;
      overflow: hidden;
      background: var(--track);
      box-shadow: inset 0 1px 1.5px rgba(0, 0, 0, 0.28);
    }
    .pv-bw[data-warn="1"] .pv-trk {
      box-shadow: inset 0 0 0 1px rgba(245, 158, 11, 0.56);
    }
    .pv-seg {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.28), transparent 76%) var(--sc, var(--ac));
      transition: width 220ms var(--ez), filter 140ms ease, opacity 140ms ease;
      cursor: pointer;
    }
    .pv-seg[data-slice="0"] { --sc: var(--seg-0); }
    .pv-seg[data-slice="1"] { --sc: var(--seg-1); }
    .pv-seg[data-slice="2"] { --sc: var(--seg-2); }
    .pv-seg[data-active="1"] { min-width: 3px; }
    .pv-seg[data-hover="1"] { filter: brightness(1.24); }
    .pv-trk[data-has-hover="1"] .pv-seg[data-hover="0"] { opacity: 0.45; }
    .pv-th {
      position: absolute;
      left: 85%;
      top: 1px;
      bottom: 1px;
      width: 1.5px;
      background: rgba(245, 158, 11, 0.72);
      pointer-events: none;
    }
    .pvl-leg {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 16px;
      font-size: 10.5px;
      color: var(--muted);
    }
    .pvl-leg-dots {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .pvl-ld {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      cursor: pointer;
      transition: color 130ms ease;
    }
    .pvl-ld:hover { color: var(--ink); }
    .pvl-ld i {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      display: inline-block;
      background: var(--ldc, var(--ac));
    }
    .pvl-ld[data-slice="0"] i { --ldc: var(--seg-0); }
    .pvl-ld[data-slice="1"] i { --ldc: var(--seg-1); }
    .pvl-ld[data-slice="2"] i { --ldc: var(--seg-2); }
    .pvl-leg-tip {
      color: var(--ink);
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pvl-leg-dots[hidden], .pvl-leg-tip[hidden] { display: none !important; }

    /* Tier 2: 3-Cell Horizontal Performance KPI Strip */
    .pvl-kpis {
      display: flex;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: var(--chip-bg);
      overflow: hidden;
    }
    .pvl-kpi {
      flex: 1 1 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 6.5px 9px;
      border: 0;
      background: transparent;
      text-align: left;
      font: inherit;
      color: inherit;
    }
    .pvl-kpi ~ .pvl-kpi {
      border-left: 1px solid var(--sep);
    }
    .pvl-kpi[data-kpi="cache"] {
      flex: 1.25 1 0;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .pvl-kpi[data-kpi="cache"]:hover {
      background: color-mix(in srgb, var(--ac) 10%, transparent);
    }
    .pvl-kpi[data-kpi="cache"]:focus-visible {
      outline: 1.5px solid var(--ac);
      outline-offset: -1.5px;
    }
    .pvl-kpi[data-warn="1"] {
      background: color-mix(in srgb, var(--wn) 10%, transparent);
    }
    .pvl-kpi[data-warn="2"] {
      background: color-mix(in srgb, var(--er) 13%, transparent);
    }
    .pvl-kpi[data-warn="1"] .pvl-kv { color: var(--wn); }
    .pvl-kpi[data-warn="2"] .pvl-kv { color: var(--er); }
    .pvl-kl {
      font-size: 10px;
      font-weight: 500;
      line-height: 1.2;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pvl-kv {
      display: inline-flex;
      align-items: baseline;
      gap: 3px;
      font-size: 12.5px;
      font-weight: 650;
      line-height: 1.2;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pvl-kv small {
      font-size: 9.5px;
      font-weight: 500;
      color: var(--muted);
    }

    /* Tier 3: Codex Quota Block */
    .pv-qt {
      display: flex;
      flex-direction: column;
      gap: 6.5px;
    }
    .pv-qh {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .pv-qtitle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 650;
      color: var(--ink);
    }
    .pv-pace {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1.5px 7px;
      border-radius: 999px;
      border: 1px solid var(--ok-bd);
      background: var(--ok-bg);
      color: var(--ok);
    }
    .pv-pace[data-pace="tight"] {
      border-color: var(--wn-bd);
      background: var(--wn-bg);
      color: var(--wn);
    }
    .pv-pace[data-pace="low"] {
      border-color: var(--er-bd);
      background: var(--er-bg);
      color: var(--er);
    }
    .pv-plan {
      font-size: 10px;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .pv-qrows {
      display: flex;
      flex-direction: column;
      gap: 6.5px;
    }
    .pv-qrow {
      display: grid;
      grid-template-columns: 44px minmax(0, 1fr) auto;
      align-items: center;
      gap: 9px;
    }
    .pv-qlbl {
      font-size: 11px;
      color: var(--muted);
      white-space: nowrap;
    }
    .pv-qbar {
      position: relative;
      height: 6px;
      border-radius: 999px;
      overflow: hidden;
      background: var(--track);
      box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.25);
    }
    .pv-qs {
      position: absolute;
      inset: 0 auto 0 0;
      border-radius: 999px;
      background: var(--qfill);
      transition: width 240ms var(--ez);
    }
    .pv-qrow[data-warn="1"] .pv-qs { background: linear-gradient(90deg, #d97706, var(--wn)); }
    .pv-qrow[data-warn="2"] .pv-qs { background: linear-gradient(90deg, #dc2626, var(--er)); }
    .pv-qval {
      font-size: 11px;
      font-weight: 500;
      color: var(--label);
      white-space: nowrap;
      text-align: right;
    }
    .pv-qrow[data-warn="1"] .pv-qval { color: var(--wn); }
    .pv-qrow[data-warn="2"] .pv-qval { color: var(--er); }

    .pv-qtask {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2.5px 9px;
      border-radius: 999px;
      border: 1px solid var(--sep);
      background: var(--chip-bg);
      color: var(--muted);
      font-size: 10.5px;
      font-weight: 500;
      white-space: nowrap;
    }

    .pv-bridge {
      position: fixed;
      height: 16px;
      pointer-events: auto;
      background: transparent;
    }

    @media (prefers-reduced-motion: reduce) {
      .pv-card, .pv-rail, .pv-seg, .pv-qs { transition-duration: 0ms !important; }
      .pv-trk, .pv-cmp { animation: none !important; }
    }
  `;

  // Popover DOM refs
  let host = null, shadow = null, card = null, bridgeEl = null, deckEl = null;
  let railPct = null, railFoot = null, vialSlot = null, vialCanvas = null;
  let headEl = null, compactBtn = null, gearBtn = null, modeBtn = null;
  let blkMap = {};
  let heroPct = null, heroSub = null, heroTok = null;
  let modelTextEl = null, modelSpecEl = null;
  let bwEl = null, barTrackEl = null, segEls = [], legDotsEl = null, legLabels = [], legTipEl = null;
  let kpiSpeedVal = null, kpiSpeedUnit = null, kpiTtftVal = null, kpiTtftUnit = null;
  let kpiCacheBtn = null, kpiCacheLbl = null, kpiCacheVal = null, kpiCacheSub = null;
  let quotaBox = null, qTitleEl = null, paceEl = null, planTag = null, quotaRows = null, qTaskEl = null;
  let blockOrder = [...BLOCK_IDS];
  let dragCancel = null, suppressClickUntil = 0;

  // Inline composer telemetry bar refs
  let barHostEl = null, barEl = null;
  let chipQuota = null, chipQuotaDim = null, chipQuotaVal = null;
  let chipTps = null, chipTpsVal = null;
  let chipCache = null, chipCacheVal = null;
  let chipCtx = null, chipCtxRing = null, chipCtxBar = null, chipCtxVal = null;
  let barResizeObserver = null, barWidthTier = 3;

  // Runtime state
  let vial = null, rafId = 0, lastFrameAt = 0, lastPointerAt = 0;
  let open = false, pinned = false, hoveredSlice = -1, showAvgCache = false, activeChipRole = '';
  let windowBlurred = false, warnHold = false;
  let hoverOpenTimer = 0, hoverCloseTimer = 0, compactTimer = 0, unmountVialTimer = 0;
  let switchingUntil = 0;
  let meterEl = null, composerEl = null, isHome = false;
  let dragging = false, dragLastX = 0;
  let lastFill = 0, lastThreadId = '';

  // Real-time frontend usage stream (mcp-notification: thread/tokenUsage/updated & turn/started)
  const STREAM_SELECTED_SEL = '[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-id]';
  let streamSample = null;
  let streamOwner = null;
  const streamIdentity = new MutationObserver(() => {
    if (streamOwner && !ownsStream(streamOwner)) {
      resetStream();
      renderInlineBar();
      if (open) renderContent();
    }
  });

  let viewMode = 'vial';
  try {
    const saved = win.localStorage?.getItem(MODE_KEY);
    if (saved === 'bar' || saved === 'vial') viewMode = saved;
    showAvgCache = win.localStorage?.getItem(CACHE_MODE_KEY) === 'avg';
    const rawOrder = win.localStorage?.getItem(ORDER_KEY);
    if (rawOrder) {
      const parsed = JSON.parse(rawOrder);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((id) => BLOCK_IDS.includes(id));
        BLOCK_IDS.forEach((id) => { if (!clean.includes(id)) clean.push(id); });
        if (clean.length === BLOCK_IDS.length) blockOrder = clean;
      }
    }
  } catch {}

  let telemetry = { models: [], session: null, rateLimits: null };
  let live = {
    usage: null, // 0..100
    usedTokens: null,
    maxTokens: null,
    modelText: '',
    effortText: '',
    streaming: false,
  };

  function normKey(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function formatTok(n, upper = false) {
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 10e6 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
    if (n >= 1e3) {
      const num = (n / 1e3).toFixed(n >= 100e3 ? 0 : 1).replace(/\.0$/, '');
      return num + (upper ? 'K' : 'k');
    }
    return String(Math.round(n));
  }

  function formatTokPrecise(n) {
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(Math.round(n));
  }

  function formatSec(s) {
    if (!Number.isFinite(s) || s < 0) return '—';
    return s < 10 ? s.toFixed(2) + 's' : s.toFixed(1) + 's';
  }

  function formatTps(r) {
    if (!Number.isFinite(r) || r <= 0) return '—';
    return r.toFixed(1) + ' tok/s';
  }

  function formatResetCompact(ms) {
    if (!Number.isFinite(ms)) return '';
    const diff = ms - Date.now();
    if (diff <= -60_000) return text('已重置', 'reset');
    if (diff <= 60_000) return text('即将刷新', 'soon');
    const mins = Math.round(diff / 60_000);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    if (hrs < 24) return remM ? `${hrs}h${remM}m` : `${hrs}h`;
    const days = Math.floor(hrs / 24);
    const remH = hrs % 24;
    return remH ? `${days}d${remH}h` : `${days}d`;
  }

  function formatWindowLabel(minutes, fallbackIdx) {
    if (minutes >= 9000) return text('周额度', 'Weekly');
    if (minutes >= 240 && minutes <= 360) return text('5h窗口', '5h Win');
    if (minutes >= 60) return `${Math.round(minutes / 60)}h`;
    return fallbackIdx === 1 ? text('周额度', 'Weekly') : text('5h窗口', '5h Win');
  }

  function formatEffortLabel(raw) {
    const k = String(raw || '').trim().toLowerCase();
    const map = {
      low: text('低', 'Low'),
      medium: text('中', 'Med'),
      high: text('高', 'High'),
      xhigh: text('超高', 'XHigh'),
      'extra high': text('超高', 'XHigh'),
      max: 'Max',
      ultra: 'Ultra',
      persistent: text('持久', 'Persistent'),
    };
    return map[k] || raw || '';
  }

  function parseTokenCount(raw) {
    if (!raw) return null;
    const m = String(raw).trim().match(/^(\d+(?:[.,]\d+)?)\s*([kKmM])?$/);
    if (!m) return null;
    const unit = (m[2] || '').toLowerCase();
    const num = unit ? Number(m[1].replace(',', '.')) : Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(num)) return null;
    return Math.round(num * (unit === 'm' ? 1e6 : unit === 'k' ? 1e3 : 1));
  }

  function parseTooltipTokens(tipEl) {
    const raw = tipEl?.textContent || '';
    if (!raw) return null;
    const zh = raw.match(/已用\s*(\d+(?:[.,]\d+)?\s*[kKmM]?)\s*[，,\/]\s*共\s*(\d+(?:[.,]\d+)?\s*[kKmM]?)/);
    if (zh) {
      const used = parseTokenCount(zh[1]);
      const max = parseTokenCount(zh[2]);
      if (used !== null && max > 0) return { used, max };
    }
    const pair = raw.match(/(\d+(?:[.,]\d+)?\s*[kKmM]?)\s*(?:\/|of|out of)\s*(\d+(?:[.,]\d+)?\s*[kKmM]?)(?:\s*tokens?)?/i);
    if (pair) {
      const used = parseTokenCount(pair[1]);
      const max = parseTokenCount(pair[2]);
      if (used !== null && max > 0 && max >= 1000) return { used, max };
    }
    return null;
  }

  function extractCurrentThreadId() {
    try {
      const sp = new URLSearchParams(location.search);
      const qId = sp.get('threadId') || sp.get('conversationId') || sp.get('id') || '';
      const uuidRe = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
      const fromQuery = qId.match(uuidRe)?.[1];
      if (fromQuery) return fromQuery.toLowerCase();
      const fromPath = (location.pathname + ' ' + location.hash).match(uuidRe)?.[1];
      if (fromPath) return fromPath.toLowerCase();
      const attrNode = composerEl?.closest?.('[data-thread-id],[data-conversation-id]') ||
        doc.querySelector('[data-app-shell-active-page="true"] [data-thread-id], [data-thread-id]');
      const fromAttr = (attrNode?.getAttribute?.('data-thread-id') || attrNode?.getAttribute?.('data-conversation-id') || '').match(uuidRe)?.[1];
      if (fromAttr) return fromAttr.toLowerCase();
      const selRow = (composerEl?.closest?.('[data-app-shell-frame]') || doc).querySelector(STREAM_SELECTED_SEL);
      const fromRow = (selRow?.dataset?.appActionSidebarThreadId || '').match(uuidRe)?.[1];
      if (fromRow) return fromRow.toLowerCase();
      const fromStream = (streamSample?.threadId || '').match(uuidRe)?.[1];
      if (fromStream) return fromStream.toLowerCase();
    } catch {}
    return '';
  }

  function resetStream() {
    streamIdentity.disconnect();
    streamSample = null;
    streamOwner = null;
  }

  function ownsStream(ref) {
    if (!ref?.node?.isConnected || ref.node.closest('[data-app-shell-active-page="false"]')) return false;
    if (ref.key) return ref.node.dataset.contentSearchTurnKey === ref.key;
    return ref.node.matches(STREAM_SELECTED_SEL) && ref.node.dataset.appActionSidebarThreadId === ref.thread;
  }

  function resolveStreamOwner(hostId, id, turnKey) {
    if (!composerEl?.isConnected) return null;
    const page = composerEl.closest('[data-app-shell-active-page],main') || composerEl.parentElement;
    if (!page || page.closest('[data-app-shell-active-page="false"]')) return null;
    const row = (composerEl.closest('[data-app-shell-frame]') || doc).querySelector(STREAM_SELECTED_SEL);
    const thread = row?.dataset?.appActionSidebarThreadId;
    if (row && (!row.dataset.appActionSidebarThreadHostId || !hostId || row.dataset.appActionSidebarThreadHostId === hostId) &&
        (thread === id || (hostId && thread === hostId + ':' + id))) {
      return { node: row, thread };
    }
    try {
      const node = page.querySelector('[data-content-search-turn-key="' + CSS.escape(turnKey) + '"]');
      if (node && !node.closest('[data-app-shell-active-page="false"]')) return { node, key: turnKey };
    } catch {}
    return null;
  }

  function normalizeStreamUsage(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const pickInt = (a, b) => {
      const v = raw[a] ?? raw[b];
      return Number.isSafeInteger(v) && v >= 0 ? v : null;
    };
    const inputTokens = pickInt('inputTokens', 'input_tokens');
    const cachedInputTokens = pickInt('cachedInputTokens', 'cached_input_tokens') ?? 0;
    const outputTokens = pickInt('outputTokens', 'output_tokens') ?? 0;
    const reasoningTokens = pickInt('reasoningOutputTokens', 'reasoning_output_tokens') ?? 0;
    const totalTokens = pickInt('totalTokens', 'total_tokens') ?? (inputTokens !== null ? inputTokens + outputTokens : null);
    if (inputTokens === null && totalTokens === null) return null;
    const safeInput = inputTokens ?? 0;
    const safeCached = Math.min(safeInput, Math.max(0, cachedInputTokens));
    return {
      inputTokens: safeInput,
      cachedInputTokens: safeCached,
      outputTokens,
      reasoningTokens,
      totalTokens: totalTokens ?? (safeInput + outputTokens),
    };
  }

  function calcCacheRate(usage) {
    if (!usage || usage.inputTokens <= 0) return null;
    return Math.min(1, Math.max(0, usage.cachedInputTokens / usage.inputTokens));
  }

  function onUsageMessage(event) {
    const msg = event?.data;
    if (msg?.type !== 'mcp-notification' || (msg.method !== 'thread/tokenUsage/updated' && msg.method !== 'turn/started')) return;
    if (event.source !== win || event.origin !== win.location.origin || doc.hidden ||
        !composerEl?.isConnected || disposed || !config.enabled || !config.contextVial) return;
    const { threadId: id, turnId, turn, tokenUsage } = msg.params || {};
    const key = turnId || turn?.id;
    if (![id, key].every((s) => typeof s === 'string' && /^[\w-]{1,100}$/.test(s))) return;

    if (msg.method === 'turn/started' && streamSample?.threadId === id && streamOwner && ownsStream(streamOwner)) {
      streamSample = {
        ...streamSample,
        turnId: key,
        lastUsage: null,
        cacheHitRate: null,
        totalOut: null,
        speed: null,
        at: 0,
      };
      requestFreshTelemetry(false);
      renderInlineBar();
      if (open) renderContent();
      return;
    }

    const ref = resolveStreamOwner(msg.hostId, id, key);
    if (!ref) return;
    if (msg.method === 'turn/started') {
      resetStream();
      const uuid = id.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1]?.toLowerCase();
      if (uuid && uuid !== lastThreadId) {
        lastThreadId = uuid;
        requestFreshTelemetry(false);
      }
      renderInlineBar();
      if (open) renderContent();
      return;
    }

    const totalUsage = normalizeStreamUsage(tokenUsage?.total);
    const lastUsage = normalizeStreamUsage(tokenUsage?.last);
    const rawWin = tokenUsage?.modelContextWindow ?? tokenUsage?.model_context_window;
    const contextWindow = Number.isSafeInteger(rawWin) && rawWin > 0 ? rawWin : (streamSample?.threadId === id ? streamSample.contextWindow : null);
    const totalOut = totalUsage?.outputTokens ?? null;
    let at = performance.now();
    const prev = streamSample?.turnId === key && streamSample.threadId === id ? streamSample : null;
    let speed = null;
    if (Number.isSafeInteger(totalOut) && totalOut >= 0 && Number.isSafeInteger(prev?.totalOut) && prev.totalOut >= 0 && prev.at > 0) {
      const elapsed = at - prev.at;
      if (totalOut === prev.totalOut) {
        at = prev.at;
        speed = prev.speed;
      } else if (totalOut > prev.totalOut && elapsed >= 250) {
        const rate = ((totalOut - prev.totalOut) * 1000) / elapsed;
        if (rate >= 0.1 && rate <= 600) speed = Math.round(rate * 10) / 10;
      }
    }

    streamIdentity.disconnect();
    streamOwner = ref;
    streamIdentity.observe(ref.node, {
      attributes: true,
      attributeFilter: ['data-app-action-sidebar-thread-id', 'data-app-action-sidebar-thread-selected', 'data-content-search-turn-key'],
    });
    streamSample = {
      threadId: id,
      turnId: key,
      lastUsage: lastUsage || prev?.lastUsage || null,
      totalUsage: totalUsage || prev?.totalUsage || null,
      contextWindow,
      cacheHitRate: calcCacheRate(lastUsage) ?? prev?.cacheHitRate ?? null,
      avgCacheRate: calcCacheRate(totalUsage) ?? prev?.avgCacheRate ?? null,
      speed,
      totalOut,
      at,
    };

    const uuid = id.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1]?.toLowerCase();
    if (uuid && uuid !== lastThreadId) {
      lastThreadId = uuid;
      requestFreshTelemetry(false);
    }

    const s = computeResolvedState();
    const grew = s.fraction > lastFill + 0.008;
    lastFill = s.fraction;
    renderInlineBar();
    if (open) {
      renderContent();
      if (vial && viewMode === 'vial') {
        if (grew && s.streaming) vial.spawnDroplet();
        else if (grew) vial.impulse(0.32);
        wakeVial(false);
      }
    }
  }

  function findModelSpec(candidateName) {
    const models = Array.isArray(telemetry.models) ? telemetry.models : [];
    const target = normKey(candidateName);
    if (target && models.length) {
      const exact = models.find((m) => normKey(m.slug) === target || normKey(m.displayName) === target);
      if (exact) return exact;
      const partial = models.find((m) => {
        const s = normKey(m.slug), d = normKey(m.displayName);
        return (s && (target.includes(s) || s.includes(target))) || (d && (target.includes(d) || d.includes(target)));
      });
      if (partial) return partial;
    }
    if (target) {
      if (/sol|terra/.test(target)) return { slug: candidateName, displayName: candidateName, contextWindow: 500000, effectivePercent: 95, effectiveContextWindow: 475000, supportedEfforts: ['low', 'medium', 'high', 'xhigh'], modalities: ['text', 'image'] };
      if (/astra|luna|codex|gpt5|gpt6/.test(target)) return { slug: candidateName, displayName: candidateName, contextWindow: 272000, effectivePercent: 95, effectiveContextWindow: 258400, supportedEfforts: ['low', 'medium', 'high', 'xhigh'], modalities: ['text', 'image'] };
      if (/^o[134]/.test(target)) return { slug: candidateName, displayName: candidateName, contextWindow: 200000, effectivePercent: 95, effectiveContextWindow: 190000, supportedEfforts: ['low', 'medium', 'high'], modalities: ['text', 'image'] };
    }
    return null;
  }

  function computeResolvedState() {
    if (streamOwner && !ownsStream(streamOwner)) resetStream();
    const stream = streamSample;
    const sess = telemetry.session;
    const rawModel = live.modelText || sess?.model || '';
    const spec = findModelSpec(rawModel) || (sess?.model ? findModelSpec(sess.model) : null);
    const displayName = spec?.displayName || live.modelText || sess?.model || 'Codex';
    const effortRaw = live.effortText || sess?.effort || spec?.defaultEffort || '';

    const domFrac = live.usage != null ? Math.max(0, Math.min(1, live.usage / 100)) : null;
    const maxTokens =
      live.maxTokens ||
      stream?.contextWindow ||
      spec?.effectiveContextWindow ||
      sess?.contextWindow ||
      spec?.contextWindow ||
      258400;

    let sessionAligned = false;
    let sessFrac = null;
    if (sess?.lastUsage?.totalTokens > 0 && (sess.contextWindow || maxTokens) > 0) {
      const denom = sess.contextWindow || maxTokens;
      sessFrac = Math.max(0, Math.min(1, sess.lastUsage.totalTokens / denom));
      if (domFrac == null) sessionAligned = true;
      else if (sess.matchedExact || Math.abs(sessFrac - domFrac) <= 0.08) sessionAligned = true;
    }

    const streamFrac =
      stream?.lastUsage?.totalTokens > 0 && maxTokens > 0
        ? Math.max(0, Math.min(1, stream.lastUsage.totalTokens / maxTokens))
        : null;

    const fraction = domFrac ?? streamFrac ?? sessFrac ?? 0;
    const pct = Math.round(fraction * 100);
    const activeLastUsage = stream?.lastUsage || (sessionAligned ? sess?.lastUsage : null);
    const activeTotalUsage = stream?.totalUsage || (sessionAligned ? sess?.totalUsage : null);
    const usedTokens =
      live.usedTokens != null
        ? live.usedTokens
        : activeLastUsage?.totalTokens > 0
          ? activeLastUsage.totalTokens
          : Math.round(fraction * maxTokens);

    let ratios = [0, 0, 0];
    let layerNames = [
      text('系统与规则', 'System & Rules'),
      text('对话消息', 'Messages'),
      text('工具输出', 'Tool Output'),
    ];
    let cacheHitRate = stream?.cacheHitRate ?? (sessionAligned ? sess?.cacheHitRate ?? null : null);
    let avgCacheRate = stream?.avgCacheRate ?? (sessionAligned ? sess?.avgCacheRate ?? null : null);
    let cacheBreak = sessionAligned && Number.isFinite(sess?.cacheBreak) ? sess.cacheBreak : 0;
    if (cacheHitRate !== null && avgCacheRate !== null && (activeLastUsage?.inputTokens || 0) >= 4000 && avgCacheRate >= 0.5) {
      const drop = avgCacheRate - cacheHitRate;
      if (drop >= 0.2) cacheBreak = Math.max(cacheBreak, cacheHitRate < 0.45 || drop >= 0.35 ? 2 : 1);
    }

    if (activeLastUsage && activeLastUsage.totalTokens > 0 && maxTokens > 0) {
      const u = activeLastUsage;
      const cached = Math.max(0, Math.min(u.inputTokens, u.cachedInputTokens || 0));
      const fresh = Math.max(0, u.inputTokens - cached);
      const out = Math.max(0, u.outputTokens || 0);
      const sum = Math.max(1, cached + fresh + out);
      const scale = fraction / sum;
      ratios = [cached * scale, fresh * scale, out * scale];
      layerNames = [
        text('缓存命中', 'Cached Input'),
        text('新增输入', 'Fresh Input'),
        text('输出与推理', 'Output'),
      ];
    } else if (fraction > 0) {
      const sys = Math.min(fraction * 0.34, Math.max(0.02, Math.min(0.12, 14000 / maxTokens)));
      const rem = Math.max(0, fraction - sys);
      const tool = rem * 0.24;
      ratios = [sys, Math.max(0, rem - tool), tool];
    }

    const cacheDetails = {
      request:
        activeLastUsage && activeLastUsage.inputTokens > 0
          ? { cached: activeLastUsage.cachedInputTokens || 0, input: activeLastUsage.inputTokens, rate: cacheHitRate }
          : null,
      session:
        activeTotalUsage && activeTotalUsage.inputTokens > 0
          ? { cached: activeTotalUsage.cachedInputTokens || 0, input: activeTotalUsage.inputTokens, rate: avgCacheRate }
          : null,
    };

    const nowMs = Date.now();
    const resolveWin = (w) => {
      if (!w) return null;
      const expired = Number.isFinite(w.resetsAt) && w.resetsAt < nowMs - 60_000;
      const rem = expired ? 100 : w.remainingPercent;
      const warn = rem <= 15 ? 2 : rem <= 35 ? 1 : 0;
      const eta = expired ? text('已重置', 'reset') : formatResetCompact(w.resetsAt);
      return { ...w, rem, expired, warn, eta };
    };
    const rl = telemetry.rateLimits;
    const primary = resolveWin(rl?.primary);
    const secondary = resolveWin(rl?.secondary);

    warnHold = warnHold ? fraction > 0.78 : fraction >= 0.80;
    const band = pct >= 92 ? 'high' : warnHold ? 'near' : 'normal';
    const critical = fraction >= 0.85;

    return {
      displayName,
      effortRaw,
      spec,
      fraction,
      pct,
      remPct: Math.max(0, 100 - pct),
      usedTokens,
      maxTokens,
      ratios,
      layerNames,
      cacheHitRate,
      avgCacheRate,
      cacheBreak,
      cacheDetails,
      latestTps: stream?.speed ?? sess?.latestTps ?? null,
      avgTps: sess?.avgTps ?? null,
      ttftSeconds: sess?.ttftSeconds ?? null,
      totalSessionTokens: activeTotalUsage?.totalTokens ?? null,
      planType: rl?.planType || '',
      credits: rl?.credits || null,
      primary,
      secondary,
      band,
      warnHold,
      critical,
      streaming: live.streaming,
      hasContext: live.usage != null || Boolean(stream?.lastUsage) || sessionAligned,
    };
  }

  function resolveAccentForVial() {
    if (config.accent && config.accent !== 'follow') return config.accent;
    const pal = palette();
    if (pal === 'warm' || pal === 'alabaster') return 'amber';
    return 'cobalt';
  }

  function syncShadowTheme(critical = false) {
    if (!host) return;
    const dk = mode() === 'dark';
    setAttr(host, 'data-theme', dk ? 'dark' : 'light');
    setAttr(host, 'data-skin', palette());
    setAttr(host, 'data-accent', config.accent || 'follow');
    setAttr(host, 'data-corners', config.cornerStyle || 'balanced');
    setAttr(host, 'data-motion', motion());
    setAttr(host, 'data-critical', critical ? '1' : null);
    const tinted = de.getAttribute('data-codex-prism-tint') === '1';
    setAttr(host, 'data-tinted', tinted ? '1' : null);
    if (tinted) {
      for (let i = 0; i < 3; i++) {
        const val = de.style.getPropertyValue('--codex-prism-tone-' + i).trim();
        if (val) host.style.setProperty('--cp-wp-' + i, val);
      }
    } else {
      for (let i = 0; i < 3; i++) host.style.removeProperty('--cp-wp-' + i);
    }
  }

  function insertCompactCommand() {
    const editor = composerEl?.querySelector(editorSel) || doc.querySelector(editorSel);
    let inserted = false;
    if (editor) {
      try {
        editor.focus();
        if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
          editor.value = '/compact';
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          inserted = true;
        } else {
          inserted = Boolean(doc.execCommand?.('insertText', false, '/compact'));
        }
      } catch {}
    }
    try { win.navigator?.clipboard?.writeText?.('/compact'); } catch {}
    if (compactBtn) {
      clearTimeout(compactTimer);
      compactBtn.textContent = inserted ? text('✓ 已填入', '✓ Inserted') : text('✓ 已复制', '✓ Copied');
      compactTimer = setTimeout(() => {
        if (compactBtn) compactBtn.textContent = '/compact';
      }, 1400);
    }
  }

  /* ── Inline Composer Telemetry Strip (Screenshot 1) ── */
  function unmountInlineBar() {
    barResizeObserver?.disconnect();
    barResizeObserver = null;
    if (barHostEl) {
      barHostEl.removeAttribute('data-cp-vial-bar-host');
      barHostEl = null;
    }
    if (barEl?.isConnected) barEl.remove();
    barEl = chipQuota = chipQuotaDim = chipQuotaVal = chipTps = chipTpsVal = chipCache = chipCacheVal = null;
    chipCtx = chipCtxRing = chipCtxBar = chipCtxVal = null;
  }

  function updateBarTier() {
    if (!composerEl) return;
    const w = composerEl.clientWidth || composerEl.getBoundingClientRect().width || 0;
    const next = w >= 620 ? 3 : w >= 500 ? 2 : w >= 400 ? 1 : 0;
    if (next !== barWidthTier) {
      barWidthTier = next;
      renderInlineBar();
    }
  }

  function ensureInlineBar() {
    const onHome = isHome || Boolean(composerEl?.closest?.('[data-composer-placement="home"]'));
    const active = Boolean(config.enabled && config.contextVial && composerEl?.isConnected && !onHome);
    setAttr(de, 'data-codex-prism-vial', active ? '1' : null);
    if (!active) {
      closePopover();
      unmountInlineBar();
      return;
    }
    const trailing = composerEl.querySelector('[data-composer-trailing-controls]');
    const row = trailing?.parentElement;
    if (!row || !trailing) {
      unmountInlineBar();
      return;
    }
    if (barEl?.isConnected && barEl.parentElement === row) {
      if (barHostEl !== composerEl) {
        barHostEl?.removeAttribute('data-cp-vial-bar-host');
        barHostEl = composerEl;
        setAttr(barHostEl, 'data-cp-vial-bar-host', '1');
      }
      return;
    }
    unmountInlineBar();

    barEl = doc.createElement('div');
    barEl.className = 'cp-pulse-bar';
    barEl.dataset.mode = viewMode;
    barEl.setAttribute('role', 'group');
    barEl.setAttribute('aria-label', text('Codex Prism 状态栏', 'Codex Prism status strip'));

    const makeChip = (role, children) => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'cp-pb-chip';
      btn.dataset.role = role;
      btn.append(...children);
      btn.addEventListener('pointerenter', onTriggerEnter);
      btn.addEventListener('pointerleave', onTriggerLeave);
      btn.addEventListener('click', onTriggerClick);
      return btn;
    };

    chipQuotaDim = doc.createElement('span');
    chipQuotaDim.className = 'cp-pb-dim';
    chipQuotaDim.textContent = '5h';
    chipQuotaVal = doc.createElement('span');
    chipQuotaVal.className = 'cp-pb-val';
    chipQuota = makeChip('quota', [chipQuotaDim, chipQuotaVal]);

    chipTpsVal = doc.createElement('span');
    chipTpsVal.className = 'cp-pb-val';
    const tDim = doc.createElement('span');
    tDim.className = 'cp-pb-dim';
    tDim.textContent = 'tok/s';
    chipTps = makeChip('tps', [chipTpsVal, tDim]);

    const cDim = doc.createElement('span');
    cDim.className = 'cp-pb-dim';
    cDim.textContent = text('缓存', 'Cache');
    chipCacheVal = doc.createElement('span');
    chipCacheVal.className = 'cp-pb-val';
    chipCache = makeChip('cache', [cDim, chipCacheVal]);

    chipCtxRing = doc.createElement('span');
    chipCtxRing.className = 'cp-pb-ring';
    chipCtxRing.setAttribute('aria-hidden', 'true');
    chipCtxBar = doc.createElement('span');
    chipCtxBar.className = 'cp-pb-minibar';
    chipCtxBar.setAttribute('aria-hidden', 'true');
    chipCtxBar.append(doc.createElement('i'));
    chipCtxVal = doc.createElement('span');
    chipCtxVal.className = 'cp-pb-val';
    chipCtx = makeChip('ctx', [chipCtxRing, chipCtxBar, chipCtxVal]);

    barEl.append(chipQuota, chipTps, chipCache, chipCtx);
    row.insertBefore(barEl, trailing);

    barHostEl = composerEl;
    setAttr(barHostEl, 'data-cp-vial-bar-host', '1');
    barResizeObserver = new ResizeObserver(updateBarTier);
    barResizeObserver.observe(composerEl);
    updateBarTier();
  }

  function renderInlineBar() {
    if (!barEl?.isConnected) return;
    const s = computeResolvedState();
    barEl.dataset.mode = viewMode;
    barEl.dataset.open = open ? '1' : '0';
    barEl.dataset.tier = String(barWidthTier);
    barEl.dataset.critical = s.critical ? '1' : '0';
    for (const [role, el] of [['quota', chipQuota], ['tps', chipTps], ['cache', chipCache], ['ctx', chipCtx]]) {
      if (el) el.dataset.active = open && activeChipRole === role ? '1' : '0';
    }

    // Match Obsidian Prism capsule-skin: surface whichever quota window is tighter (5h vs weekly)
    const useWeekly = Boolean(s.secondary && (!s.primary || s.secondary.rem < s.primary.rem));
    const leadQuota = useWeekly ? s.secondary : s.primary;
    const showQuota = Boolean(leadQuota) && barWidthTier >= 1;
    chipQuota.hidden = !showQuota;
    if (showQuota) {
      chipQuotaDim.textContent = useWeekly ? text('周', 'Wk') : '5h';
      chipQuotaVal.textContent = `${Math.round(leadQuota.rem)}%`;
      chipQuota.dataset.warn = String(leadQuota.warn);
      const qTips = [];
      if (s.primary) qTips.push(`5h: ${Math.round(s.primary.rem)}%${s.primary.eta ? ' · ' + s.primary.eta : ''}`);
      if (s.secondary) qTips.push(`${text('周额度', 'Weekly')}: ${Math.round(s.secondary.rem)}%${s.secondary.eta ? ' · ' + s.secondary.eta : ''}`);
      chipQuota.title = open ? '' : qTips.join(' | ');
    }

    const tps = s.latestTps ?? s.avgTps;
    const showTps = Number.isFinite(tps) && tps > 0 && barWidthTier >= 3;
    chipTps.hidden = !showTps;
    if (showTps) {
      chipTpsVal.textContent = tps.toFixed(1);
    }

    const cacheVal = showAvgCache ? (s.avgCacheRate ?? s.cacheHitRate) : (s.cacheHitRate ?? s.avgCacheRate);
    const showCache = Number.isFinite(cacheVal) && barWidthTier >= 2;
    chipCache.hidden = !showCache;
    if (showCache) {
      chipCacheVal.textContent = `${(cacheVal * 100).toFixed(1)}%`;
      chipCache.dataset.warn = !showAvgCache && s.cacheBreak ? String(s.cacheBreak) : '0';
      const tipLines = [];
      if (s.cacheDetails?.request) {
        const d = s.cacheDetails.request;
        tipLines.push(`${text('本次请求', 'Latest')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
      }
      if (s.cacheDetails?.session) {
        const d = s.cacheDetails.session;
        tipLines.push(`${text('会话累计', 'Session')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
      }
      chipCache.title = tipLines.join('\n');
    }

    const showCtx = s.hasContext || Boolean(meterEl);
    chipCtx.hidden = !showCtx;
    if (showCtx) {
      const deg = Math.round(Math.max(0, Math.min(1, s.fraction)) * 360);
      chipCtx.style.setProperty('--cp-pb-deg', deg + 'deg');
      chipCtx.style.setProperty('--cp-pb-pct', `${Math.max(0, Math.min(100, s.pct))}%`);
      chipCtx.dataset.warn = s.band === 'high' ? '2' : s.band === 'near' ? '1' : '0';
      chipCtxVal.textContent = `${s.pct}%`;
    }

    barEl.hidden = chipQuota.hidden && chipTps.hidden && chipCache.hidden && chipCtx.hidden;
  }

  /* ── v1.1.0-beta.5 3-Tier Popover + 280ms Long-Press Drag Reorder ── */
  function saveBlockOrder() {
    try { win.localStorage?.setItem(ORDER_KEY, JSON.stringify(blockOrder)); } catch {}
  }

  function applyBlockOrder() {
    if (!deckEl) return;
    let prevVisible = '';
    let idx = 0;
    for (const id of blockOrder) {
      const el = blkMap[id];
      if (!el) continue;
      el.style.order = String(idx++);
      const visible = !el.hidden;
      if (visible && prevVisible && (id === 'quota' || prevVisible === 'quota')) {
        el.setAttribute('data-sep', '1');
      } else {
        el.removeAttribute('data-sep');
      }
      if (visible) prevVisible = id;
    }
  }

  function bindBlockDrag(id, el) {
    el.addEventListener('pointerdown', (ev) => {
      if ((ev.button != null && ev.button !== 0 && ev.pointerType !== 'touch') ||
          ev.target?.closest?.('button,a,input,select,.pv-seg,.pvl-ld,[role="button"]')) return;
      dragCancel?.();
      const sx = ev.clientX || 0, sy = ev.clientY || 0, pid = ev.pointerId;
      let ly = sy, baseY = sy, active = false, timer = 0, dy = 0, startOrder = null;
      const setDy = () => {
        dy = Math.max(-220, Math.min(220, ly - baseY));
        el.style.setProperty('--pvl-dy', dy.toFixed(1) + 'px');
      };
      const toggleWin = (on) => {
        const m = on ? 'addEventListener' : 'removeEventListener';
        win[m]('pointermove', onMove, { capture: true });
        win[m]('pointerup', onUp, { capture: true });
        win[m]('pointercancel', onCancel, { capture: true });
      };
      const finish = (commit) => {
        if (timer) { clearTimeout(timer); timer = 0; }
        el.removeAttribute('data-pvl-arm');
        toggleWin(false);
        if (dragCancel === onCancel) dragCancel = null;
        if (!active) return;
        active = false;
        try { if (pid != null) el.releasePointerCapture?.(pid); } catch {}
        el.removeAttribute('data-pvl-drag');
        deckEl?.removeAttribute('data-pvl-dragging');
        el.style.removeProperty('--pvl-dy');
        suppressClickUntil = Date.now() + 260;
        if (commit) {
          saveBlockOrder();
          applyBlockOrder();
        } else if (startOrder) {
          blockOrder = startOrder;
          applyBlockOrder();
        }
      };
      const onCancel = () => finish(false);
      const onUp = () => finish(true);
      function onMove(e) {
        ly = e.clientY || 0;
        if (!active) {
          if (Math.hypot((e.clientX || 0) - sx, ly - sy) > 6) finish(false);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        setDy();
        const visible = blockOrder.filter((k) => blkMap[k] && !blkMap[k].hidden);
        const ci = visible.indexOf(id);
        const er = el.getBoundingClientRect();
        if (ci < 0 || !er?.height) return;
        const mid = er.top + er.height / 2;
        const check = (k) => {
          const r = blkMap[k]?.getBoundingClientRect?.();
          if (!r?.height) return '';
          return (k === visible[ci - 1] ? mid < r.top + r.height / 2 : mid > r.top + r.height / 2) ? k : '';
        };
        const swapId = (ci > 0 && check(visible[ci - 1])) || (ci < visible.length - 1 && check(visible[ci + 1]));
        if (!swapId) return;
        const nb = blkMap[swapId];
        const origElTop = er.top - dy;
        const origNbTop = nb.getBoundingClientRect().top;
        const ia = blockOrder.indexOf(id), ib = blockOrder.indexOf(swapId);
        [blockOrder[ia], blockOrder[ib]] = [blockOrder[ib], blockOrder[ia]];
        applyBlockOrder();
        const shift = origNbTop - nb.getBoundingClientRect().top;
        baseY += el.getBoundingClientRect().top - dy - origElTop;
        setDy();
        if (Math.abs(shift) > 0.5 && motion() !== 'off' && motion() !== 'reduced') {
          nb.style.transition = 'none';
          nb.style.transform = `translate3d(0,${shift.toFixed(1)}px,0)`;
          void nb.offsetHeight;
          nb.style.transition = 'transform 200ms cubic-bezier(0.22,1,0.36,1)';
          nb.style.transform = '';
          setTimeout(() => { if (!nb.hasAttribute('data-pvl-drag')) nb.style.transition = ''; }, 220);
        }
      }
      el.setAttribute('data-pvl-arm', '1');
      dragCancel = onCancel;
      toggleWin(true);
      timer = setTimeout(() => {
        timer = 0;
        active = true;
        startOrder = blockOrder.slice();
        baseY = ly;
        dy = 0;
        el.removeAttribute('data-pvl-arm');
        el.setAttribute('data-pvl-drag', '1');
        deckEl?.setAttribute('data-pvl-dragging', '1');
        el.style.setProperty('--pvl-dy', '0px');
        try { if (pid != null) el.setPointerCapture?.(pid); } catch {}
      }, 280);
    });
  }

  function ensurePopover() {
    if (host?.isConnected) return;
    host = doc.createElement('div');
    host.id = 'codex-prism-vial-host';
    shadow = host.attachShadow({ mode: 'open' });

    const st = doc.createElement('style');
    st.textContent = VIAL_POPOVER_CSS;

    card = doc.createElement('div');
    card.className = 'pv-card';
    card.dataset.mode = viewMode;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', text('上下文窗口与模型额度', 'Context Window & Model Quota'));
    card.addEventListener('click', (e) => {
      if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    // Left physical vial rail (always in DOM, smoothly glides via CSS)
    const rail = doc.createElement('aside');
    rail.className = 'pv-rail';
    const well = doc.createElement('div');
    well.className = 'pv-well';

    const hd = doc.createElement('div');
    hd.className = 'pv-hd';
    const ctxTag = doc.createElement('span');
    ctxTag.textContent = 'CTX';
    railPct = doc.createElement('strong');
    railPct.textContent = '0%';
    hd.append(ctxTag, railPct);

    vialSlot = doc.createElement('div');
    vialSlot.className = 'pv-slot';

    railFoot = doc.createElement('div');
    railFoot.className = 'pv-ft';
    well.append(hd, vialSlot, railFoot);
    rail.append(well);

    // Right main column
    const main = doc.createElement('div');
    main.className = 'pv-main';

    headEl = doc.createElement('div');
    headEl.className = 'pv-heading';
    const titleEl = doc.createElement('span');
    titleEl.className = 'pv-title';
    titleEl.textContent = text('上下文窗口', 'Context Window');

    const acts = doc.createElement('span');
    acts.className = 'pv-acts';
    compactBtn = doc.createElement('button');
    compactBtn.type = 'button';
    compactBtn.className = 'pv-cmp';
    compactBtn.textContent = '/compact';
    compactBtn.hidden = true;
    compactBtn.title = text('填入 /compact 压缩上下文', 'Insert /compact');
    compactBtn.onclick = (e) => { e.stopPropagation(); insertCompactCommand(); };

    gearBtn = doc.createElement('button');
    gearBtn.type = 'button';
    gearBtn.className = 'pv-gear';
    gearBtn.title = text('遥测设置（Shift+点击恢复默认区块顺序）', 'Telemetry settings (Shift+Click to reset block order)');
    gearBtn.setAttribute('aria-label', text('遥测设置', 'Telemetry settings'));
    const gSvg = doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', 'svg') : doc.createElement('svg');
    gSvg.setAttribute('viewBox', '0 0 16 16');
    gSvg.setAttribute('width', '12');
    gSvg.setAttribute('height', '12');
    gSvg.setAttribute('fill', 'none');
    gSvg.setAttribute('stroke', 'currentColor');
    gSvg.setAttribute('stroke-width', '1.45');
    gSvg.setAttribute('stroke-linecap', 'round');
    gSvg.setAttribute('stroke-linejoin', 'round');
    gSvg.setAttribute('aria-hidden', 'true');
    const gPath = doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', 'path') : doc.createElement('path');
    gPath.setAttribute('d', 'M7 1.6h2l.4 1.6 1.4.8 1.5-.5 1 1.7-1.1 1.2v3.2l1.1 1.2-1 1.7-1.5-.5-1.4.8L9 14.4H7l-.4-1.6-1.4-.8-1.5.5-1-1.7 1.1-1.2V6.4L2.7 5.2l1-1.7 1.5.5 1.4-.8z');
    const gCir = doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', 'circle') : doc.createElement('circle');
    gCir.setAttribute('cx', '8');
    gCir.setAttribute('cy', '8');
    gCir.setAttribute('r', '2.1');
    gSvg.append(gPath, gCir);
    gearBtn.append(gSvg);
    gearBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        blockOrder = [...BLOCK_IDS];
        saveBlockOrder();
        applyBlockOrder();
        return;
      }
      closePopover();
      try { dock?.open?.('effects'); } catch {}
    };

    modeBtn = doc.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = 'pv-btn';
    modeBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleViewMode();
    };
    acts.append(compactBtn, gearBtn, modeBtn);
    headEl.append(titleEl, acts);

    // Drag header horizontally to slosh liquid
    headEl.addEventListener('pointerdown', (e) => {
      if (viewMode !== 'vial' || e.target.closest('button')) return;
      dragging = true;
      dragLastX = e.clientX;
      headEl.dataset.dragging = '1';
      wakeVial(true);
    });

    // 3-Tier Reorderable Deck
    deckEl = doc.createElement('div');
    deckEl.className = 'pvl-deck';

    // Block 1: Context (Hero % + Model Row + 3-Segment Bar + 3-Color Dot Legend)
    const blkCtx = doc.createElement('section');
    blkCtx.className = 'pvl-blk';
    blkCtx.dataset.blk = 'ctx';

    const ctxTop = doc.createElement('div');
    ctxTop.className = 'pvl-ctx-top';
    const ctxLeft = doc.createElement('span');
    ctxLeft.className = 'pvl-ctx-l';
    heroPct = doc.createElement('strong');
    heroPct.className = 'pvl-pct';
    heroSub = doc.createElement('span');
    heroSub.className = 'pvl-sub';
    ctxLeft.append(heroPct, heroSub);
    heroTok = doc.createElement('span');
    heroTok.className = 'pvl-tok';
    ctxTop.append(ctxLeft, heroTok);

    const modelRow = doc.createElement('div');
    modelRow.className = 'pvl-model';
    const mDot = doc.createElement('span');
    mDot.className = 'pvl-mdot';
    modelTextEl = doc.createElement('span');
    modelTextEl.className = 'pvl-mtxt';
    modelSpecEl = doc.createElement('span');
    modelSpecEl.className = 'pvl-mspec';
    modelRow.append(mDot, modelTextEl, modelSpecEl);

    bwEl = doc.createElement('div');
    bwEl.className = 'pv-bw';
    barTrackEl = doc.createElement('div');
    barTrackEl.className = 'pv-trk';
    segEls = [0, 1, 2].map((idx) => {
      const seg = doc.createElement('span');
      seg.className = 'pv-seg';
      seg.dataset.slice = String(idx);
      seg.dataset.hover = '0';
      seg.addEventListener('pointerenter', () => setHoveredSlice(idx));
      seg.addEventListener('pointerleave', () => { if (hoveredSlice === idx) setHoveredSlice(-1); });
      return seg;
    });
    const th = doc.createElement('i');
    th.className = 'pv-th';
    barTrackEl.append(...segEls, th);

    const legRow = doc.createElement('div');
    legRow.className = 'pvl-leg';
    legDotsEl = doc.createElement('span');
    legDotsEl.className = 'pvl-leg-dots';
    legLabels = [0, 1, 2].map((idx) => {
      const item = doc.createElement('span');
      item.className = 'pvl-ld';
      item.dataset.slice = String(idx);
      const dot = doc.createElement('i');
      const lbl = doc.createElement('span');
      item.append(dot, lbl);
      item.addEventListener('pointerenter', () => setHoveredSlice(idx));
      item.addEventListener('pointerleave', () => { if (hoveredSlice === idx) setHoveredSlice(-1); });
      legDotsEl.append(item);
      return lbl;
    });
    legTipEl = doc.createElement('span');
    legTipEl.className = 'pvl-leg-tip';
    legTipEl.hidden = true;
    legRow.append(legDotsEl, legTipEl);
    bwEl.append(barTrackEl, legRow);

    blkCtx.append(ctxTop, modelRow, bwEl);

    // Block 2: 3-Cell Horizontal Performance KPI Strip
    const blkPerf = doc.createElement('section');
    blkPerf.className = 'pvl-blk';
    blkPerf.dataset.blk = 'perf';
    const kpis = doc.createElement('div');
    kpis.className = 'pvl-kpis';

    const makeKpi = (key, label, isBtn = false) => {
      const cell = doc.createElement(isBtn ? 'button' : 'div');
      if (isBtn) cell.type = 'button';
      cell.className = 'pvl-kpi';
      cell.dataset.kpi = key;
      const kl = doc.createElement('span');
      kl.className = 'pvl-kl';
      kl.textContent = label;
      const kv = doc.createElement('span');
      kv.className = 'pvl-kv';
      const val = doc.createElement('span');
      val.textContent = '—';
      const sub = doc.createElement('small');
      kv.append(val, sub);
      cell.append(kl, kv);
      kpis.append(cell);
      return { cell, kl, val, sub };
    };
    const kSpeed = makeKpi('speed', text('速率', 'Speed'));
    kpiSpeedVal = kSpeed.val;
    kpiSpeedUnit = kSpeed.sub;
    const kTtft = makeKpi('ttft', text('首字', 'TTFT'));
    kpiTtftVal = kTtft.val;
    kpiTtftUnit = kTtft.sub;
    const kCache = makeKpi('cache', text('缓存 · 单轮', 'Cache · Latest'), true);
    kpiCacheBtn = kCache.cell;
    kpiCacheLbl = kCache.kl;
    kpiCacheVal = kCache.val;
    kpiCacheSub = kCache.sub;
    const toggleCacheMode = (e) => {
      e.preventDefault();
      e.stopPropagation();
      showAvgCache = !showAvgCache;
      try { win.localStorage?.setItem(CACHE_MODE_KEY, showAvgCache ? 'avg' : 'latest'); } catch {}
      renderContent();
      renderInlineBar();
    };
    kpiCacheBtn.addEventListener('click', toggleCacheMode);
    kpiCacheBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggleCacheMode(e);
    });
    blkPerf.append(kpis);

    // Block 3: Codex Quota Block
    const blkQuota = doc.createElement('section');
    blkQuota.className = 'pvl-blk';
    blkQuota.dataset.blk = 'quota';
    quotaBox = doc.createElement('div');
    quotaBox.className = 'pv-qt';
    const qh = doc.createElement('div');
    qh.className = 'pv-qh';
    const qtWrap = doc.createElement('span');
    qtWrap.className = 'pv-qtitle';
    qTitleEl = doc.createElement('span');
    qTitleEl.textContent = 'Codex';
    paceEl = doc.createElement('span');
    paceEl.className = 'pv-pace';
    qtWrap.append(qTitleEl, paceEl);
    planTag = doc.createElement('span');
    planTag.className = 'pv-plan';
    qh.append(qtWrap, planTag);

    quotaRows = doc.createElement('div');
    quotaRows.className = 'pv-qrows';
    qTaskEl = doc.createElement('div');
    qTaskEl.className = 'pv-qtask';
    qTaskEl.hidden = true;
    quotaBox.append(qh, quotaRows, qTaskEl);
    blkQuota.append(quotaBox);

    blkMap = { ctx: blkCtx, perf: blkPerf, quota: blkQuota };
    deckEl.append(blkCtx, blkPerf, blkQuota);
    for (const id of BLOCK_IDS) bindBlockDrag(id, blkMap[id]);
    applyBlockOrder();

    main.append(headEl, deckEl);
    card.append(rail, main);

    card.addEventListener('pointerenter', () => {
      lastPointerAt = Date.now();
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = 0;
      if (vial && open && viewMode === 'vial') { vial.impulse(0.14); wakeVial(false); }
    });
    card.addEventListener('pointermove', () => { lastPointerAt = Date.now(); }, { passive: true });
    card.addEventListener('pointerleave', () => {
      if (!pinned && Date.now() >= switchingUntil) scheduleHoverClose();
    });

    bridgeEl = doc.createElement('div');
    bridgeEl.className = 'pv-bridge';
    bridgeEl.addEventListener('pointerenter', () => {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = 0;
    });
    bridgeEl.addEventListener('pointerleave', () => {
      if (!pinned && Date.now() >= switchingUntil) scheduleHoverClose();
    });

    shadow.append(st, card, bridgeEl);
    doc.body.append(host);
  }

  function toggleViewMode() {
    clearTimeout(hoverCloseTimer);
    clearTimeout(unmountVialTimer);
    hoverCloseTimer = unmountVialTimer = 0;
    // Lock against stray pointerleave during smooth resize glide
    switchingUntil = Date.now() + 420;
    pinned = true;

    viewMode = viewMode === 'vial' ? 'bar' : 'vial';
    try { win.localStorage?.setItem(MODE_KEY, viewMode); } catch {}

    if (viewMode === 'vial') {
      mountVialCanvas();
      if (card) card.dataset.mode = 'vial';
      renderContent();
      renderInlineBar();
      positionCard();
      if (vial) { vial.impulse(0.55); wakeVial(true); }
    } else {
      if (card) card.dataset.mode = 'bar';
      renderContent();
      renderInlineBar();
      positionCard();
      // Keep canvas alive while the 220ms rail fade-out glides smoothly, then free WebGL2
      unmountVialTimer = setTimeout(() => {
        unmountVialTimer = 0;
        if (viewMode === 'bar') unmountVialCanvas();
      }, 260);
    }
  }

  function setHoveredSlice(idx) {
    if (hoveredSlice === idx) return;
    hoveredSlice = idx;
    if (barTrackEl) barTrackEl.dataset.hasHover = idx >= 0 ? '1' : '0';
    segEls.forEach((el, i) => { el.dataset.hover = i === idx ? '1' : '0'; });
    renderTelemetryLine(computeResolvedState());
    if (vial && open && viewMode === 'vial') { vial.step(0.016); wakeVial(false); }
  }

  function unmountVialCanvas() {
    clearTimeout(unmountVialTimer);
    unmountVialTimer = 0;
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastFrameAt = 0;
    if (vial) {
      try { vial.dispose(); } catch {}
      vial = null;
    }
    if (vialSlot) vialSlot.replaceChildren();
    vialCanvas = null;
  }

  function mountVialCanvas() {
    if (disposed || viewMode !== 'vial' || !vialSlot) return;
    if (vial && vialCanvas?.isConnected) return wakeVial(false);
    unmountVialCanvas();
    vialCanvas = doc.createElement('canvas');
    vialCanvas.className = 'pv-cv';
    vialCanvas.width = 104;
    vialCanvas.height = 236;
    vialSlot.append(vialCanvas);
    const st0 = computeResolvedState();
    vial = vialCore.mountPhysicalWaterVial(vialCanvas, {
      doc,
      win,
      isDark: mode() === 'dark',
      fill: Math.max(0.06, st0.fraction),
      maxTokens: st0.maxTokens,
      streaming: st0.streaming,
      ambientWave: true,
      reduceMotion: motion() === 'off',
      onWake: () => wakeVial(false),
      getState: () => {
        const s = computeResolvedState();
        return {
          isDark: mode() === 'dark',
          lightPreset: config.lightPreset || 'crystal',
          accentTone: resolveAccentForVial(),
          palette: palette(),
          motion: motion(),
          camp: 'gemini',
          critical: s.critical,
          fill: Math.max(0.06, s.fraction),
          maxTokens: s.maxTokens,
          hoveredSlice,
          streaming: s.streaming,
          ratios: s.ratios,
        };
      },
    });
    wakeVial(true);
  }

  function tickVial(now) {
    rafId = 0;
    if (disposed || !open || viewMode !== 'vial' || !vial || doc.hidden || windowBlurred) {
      lastFrameAt = 0;
      return;
    }
    // Match Obsidian Prism frame pacing: full refresh during interaction/splashes,
    // calm 30fps (or 15fps in performance mode) during passive ambient wave.
    const dbg = vial.getDebugState?.();
    const calmAmbient = !live.streaming && !dragging && hoveredSlice < 0 &&
      (Date.now() - lastPointerAt > 650) &&
      (!dbg || (!dbg.fallingCount && dbg.waveEnergy < 0.45));
    const minGap = config.performanceMode ? (calmAmbient ? 66 : 33) : (calmAmbient ? 33 : 0);
    if (lastFrameAt > 0 && minGap > 0 && now - lastFrameAt < minGap) {
      rafId = requestAnimationFrame(tickVial);
      return;
    }
    const dt = lastFrameAt > 0 ? Math.min(0.05, Math.max(0.004, (now - lastFrameAt) / 1000)) : 0.016;
    lastFrameAt = now;
    try { vial.step(dt); } catch {}
    if (!vial.isSettled()) {
      rafId = requestAnimationFrame(tickVial);
    } else {
      lastFrameAt = 0;
    }
  }

  function wakeVial(force = false) {
    if (disposed || !open || viewMode !== 'vial' || !vial || doc.hidden || windowBlurred) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastFrameAt = 0;
      return;
    }
    if (force) vial.wake?.();
    if (!rafId && (force || !vial.isSettled())) {
      rafId = requestAnimationFrame(tickVial);
    }
  }

  function renderTelemetryLine(s) {
    if (!legDotsEl || !legTipEl) return;
    for (let i = 0; i < 3; i++) {
      if (legLabels[i]) legLabels[i].textContent = s.layerNames[i] || '';
    }
    if (hoveredSlice >= 0) {
      const r = s.ratios[hoveredSlice] || 0;
      const tok = Math.round(r * s.maxTokens);
      const pct = (r * 100).toFixed(1).replace(/\.0$/, '');
      legTipEl.textContent = `${s.layerNames[hoveredSlice]} · ~${formatTokPrecise(tok)} (${pct}%)`;
      legDotsEl.hidden = true;
      legTipEl.hidden = false;
    } else {
      legDotsEl.hidden = false;
      legTipEl.hidden = true;
    }
  }

  function renderContent() {
    if (!card || !open) return;
    const s = computeResolvedState();
    syncShadowTheme(s.critical);

    card.dataset.mode = viewMode;
    railPct.textContent = `${s.pct}%`;
    railPct.dataset.band = s.band;
    const tps = s.latestTps ?? s.avgTps;
    railFoot.textContent = Number.isFinite(tps) && tps > 0 ? formatTps(tps) : (formatEffortLabel(s.effortRaw) || formatTok(s.maxTokens));

    compactBtn.hidden = !s.warnHold;
    // Match Obsidian Prism: button displays the CURRENT active mode with glowing dot
    modeBtn.dataset.mode = viewMode;
    modeBtn.setAttribute('aria-pressed', String(viewMode === 'vial'));
    modeBtn.textContent = viewMode === 'vial' ? text('实体试管', 'Vial') : text('极简长条', 'Bar');

    // Tier 1: Context Hero + Model + Specs + 3-Segment Bar + Dot Legend
    heroPct.dataset.band = s.band;
    heroPct.textContent = `${s.pct}%`;
    heroSub.textContent = text(`已用 · ${s.remPct}% 剩余`, `used · ${s.remPct}% free`);
    heroTok.textContent = `${formatTokPrecise(s.usedTokens)} / ${formatTokPrecise(s.maxTokens)}`;

    const eff = formatEffortLabel(s.effortRaw);
    modelTextEl.textContent = eff ? `${s.displayName} (${eff})` : s.displayName;
    const rawEfforts = s.spec?.supportedEfforts || [];
    const shortEffort = (raw) => {
      const k = String(raw || '').trim().toLowerCase();
      if (k === 'persistent') return text('持久', 'pers.');
      return formatEffortLabel(k);
    };
    const effRange = rawEfforts.length >= 2
      ? `${shortEffort(rawEfforts[0])}–${shortEffort(rawEfforts[rawEfforts.length - 1])}`
      : rawEfforts.length === 1 ? shortEffort(rawEfforts[0]) : '';
    const mods = s.spec?.modalities?.length
      ? s.spec.modalities.map((m) => (m === 'text' ? text('文', 'T') : m === 'image' ? text('图', 'I') : m === 'audio' ? text('音', 'A') : m)).join('/')
      : '';
    const winPair = s.spec?.contextWindow ? `${formatTok(s.maxTokens, true)}/${formatTok(s.spec.contextWindow, true)}` : formatTok(s.maxTokens, true);
    modelSpecEl.textContent = [winPair, mods].filter(Boolean).join(' · ');
    const fullSpecTip = [
      modelTextEl.textContent,
      s.spec?.contextWindow ? `${formatTokPrecise(s.maxTokens)} / ${formatTokPrecise(s.spec.contextWindow)} (${s.spec.effectivePercent}%)` : '',
      effRange ? `${text('推理', 'Effort')}: ${effRange}` : '',
      s.spec?.modalities?.length ? s.spec.modalities.join(', ') : '',
    ].filter(Boolean).join(' · ');
    modelTextEl.title = fullSpecTip;
    modelSpecEl.title = fullSpecTip;

    bwEl.dataset.warn = s.critical ? '1' : '0';
    segEls.forEach((el, idx) => {
      const r = s.ratios[idx] || 0;
      el.style.width = `${Math.max(0, Math.min(100, r * 100)).toFixed(2)}%`;
      el.dataset.active = r > 0.002 ? '1' : '0';
    });
    renderTelemetryLine(s);

    // Tier 2: 3-Cell Horizontal Performance KPI Strip
    const hasTps = Number.isFinite(tps) && tps > 0;
    kpiSpeedVal.textContent = hasTps ? tps.toFixed(1) : '—';
    kpiSpeedUnit.textContent = hasTps ? 'tok/s' : '';

    const hasTtft = Number.isFinite(s.ttftSeconds) && s.ttftSeconds >= 0;
    kpiTtftVal.textContent = hasTtft ? formatSec(s.ttftSeconds).replace(/s$/, '') : '—';
    kpiTtftUnit.textContent = hasTtft ? 's' : '';

    const priCache = showAvgCache ? s.avgCacheRate : s.cacheHitRate;
    const secCache = showAvgCache ? s.cacheHitRate : s.avgCacheRate;
    const shownCache = Number.isFinite(priCache) ? priCache : secCache;
    kpiCacheLbl.textContent = `${text('缓存', 'Cache')} · ${showAvgCache ? text('均值', 'Avg') : text('单轮', 'Latest')}`;
    kpiCacheVal.textContent = Number.isFinite(shownCache) ? `${(shownCache * 100).toFixed(1)}%` : '—';
    kpiCacheSub.textContent = Number.isFinite(priCache) && Number.isFinite(secCache)
      ? `${showAvgCache ? text('单', 'L') : text('均', 'avg')} ${Math.round(secCache * 100)}%`
      : '';
    kpiCacheBtn.dataset.cacheMode = showAvgCache ? 'avg' : 'latest';
    kpiCacheBtn.setAttribute('aria-pressed', String(showAvgCache));
    kpiCacheBtn.dataset.warn = !showAvgCache && s.cacheBreak ? String(s.cacheBreak) : '0';

    const cacheTips = [];
    if (s.cacheDetails?.request) {
      const d = s.cacheDetails.request;
      cacheTips.push(`${text('本次请求', 'Latest request')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
    }
    if (s.cacheDetails?.session) {
      const d = s.cacheDetails.session;
      cacheTips.push(`${text('会话累计', 'Session total')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
    }
    if (s.cacheBreak) {
      cacheTips.push(text('⚠ 检测到本轮缓存命中率大幅回落（可能发生前缀失效）', '⚠ Sharp cache hit-rate drop detected'));
    }
    cacheTips.push(text('点击切换单轮 / 均值缓存命中率', 'Click to toggle Latest / Avg cache hit rate'));
    kpiCacheBtn.title = cacheTips.join('\n');

    // Tier 3: Codex Quota Block
    const windows = [];
    if (s.primary) windows.push(['primary', s.primary]);
    if (s.secondary) windows.push(['secondary', s.secondary]);
    const hideQuota = !windows.length && !s.totalSessionTokens;
    if (blkMap.quota) blkMap.quota.hidden = hideQuota;
    if (!hideQuota) {
      const minRem = windows.length ? Math.min(...windows.map(([, w]) => w.rem)) : 100;
      const pace = minRem <= 15 ? 'low' : minRem <= 35 ? 'tight' : 'ok';
      paceEl.dataset.pace = pace;
      paceEl.textContent = pace === 'low' ? text('额度偏低', 'Low Quota') : pace === 'tight' ? text('余量偏紧', 'Running Low') : text('充裕', 'Healthy');
      planTag.textContent = s.planType || '';

      quotaRows.replaceChildren();
      windows.forEach(([, w], i) => {
        const row = doc.createElement('div');
        row.className = 'pv-qrow';
        row.dataset.warn = String(w.warn);
        const lbl = doc.createElement('span');
        lbl.className = 'pv-qlbl';
        lbl.textContent = formatWindowLabel(w.windowMinutes, i);
        const bar = doc.createElement('div');
        bar.className = 'pv-qbar';
        const fill = doc.createElement('i');
        fill.className = 'pv-qs';
        fill.style.width = `${Math.max(0, Math.min(100, w.rem))}%`;
        bar.append(fill);
        const val = doc.createElement('span');
        val.className = 'pv-qval';
        val.textContent = `${Math.round(w.rem)}%${w.eta ? ' · ' + w.eta : ''}`;
        row.append(lbl, bar, val);
        quotaRows.append(row);
      });

      const taskParts = [];
      if (s.totalSessionTokens) taskParts.push(text(`会话累计 · ${formatTok(s.totalSessionTokens, true)}`, `Session · ${formatTok(s.totalSessionTokens, true)}`));
      if (s.credits?.unlimited) taskParts.push(text('无限积分', 'Unlimited'));
      else if (s.credits?.hasCredits) taskParts.push(text(`积分 ${s.credits.balance}`, `Credits ${s.credits.balance}`));
      qTaskEl.hidden = !taskParts.length;
      qTaskEl.textContent = taskParts.join(' · ');
    }
    applyBlockOrder();
  }

  function getAnchorEl() {
    if (barEl?.isConnected && !barEl.hidden) return barEl;
    if (meterEl?.isConnected) return meterEl;
    return composerEl;
  }

  function positionCard() {
    if (!card || !open) return;
    const anchor = getAnchorEl();
    if (!anchor?.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    const vw = win.innerWidth || 1280;
    const vh = win.innerHeight || 800;
    // Reserve max width (436px) from left edge so Vial <-> Bar never clips off-screen
    const maxW = Math.min(436, vw - 24);
    const desiredRight = Math.round(vw - rect.right);
    const minRight = 12;
    const maxRight = Math.max(12, vw - maxW - 12);
    const rightPx = Math.max(minRight, Math.min(maxRight, desiredRight));
    const cardH = Math.max(240, Math.round(card.offsetHeight || (viewMode === 'vial' ? 320 : 275)));
    const maxBottom = Math.max(12, vh - cardH - 12);
    const bottomPx = Math.max(12, Math.min(maxBottom, Math.round(vh - rect.top + 10)));
    card.style.left = 'auto';
    card.style.top = 'auto';
    card.style.right = rightPx + 'px';
    card.style.bottom = bottomPx + 'px';
    if (bridgeEl) {
      const cardW = viewMode === 'vial' ? maxW : Math.min(324, vw - 24);
      bridgeEl.style.right = rightPx + 'px';
      bridgeEl.style.width = cardW + 'px';
      bridgeEl.style.bottom = Math.max(0, bottomPx - 14) + 'px';
    }
  }

  function requestFreshTelemetry(force = false) {
    const tid = extractCurrentThreadId();
    if (tid) lastThreadId = tid;
    sendHost({ type: 'requestTelemetry', threadId: tid || lastThreadId, force });
  }

  function openPopover(asPinned) {
    if (disposed || !config.enabled || !config.contextVial || !getAnchorEl()?.isConnected) return;
    clearTimeout(hoverOpenTimer);
    clearTimeout(hoverCloseTimer);
    clearTimeout(unmountVialTimer);
    hoverOpenTimer = hoverCloseTimer = unmountVialTimer = 0;
    const wasOpen = open;
    open = true;
    if (asPinned) pinned = true;
    ensurePopover();
    setAttr(de, 'data-codex-prism-vial-open', '1');
    if (meterEl) setAttr(meterEl, 'data-cp-vial-active', '1');
    if (viewMode === 'vial') mountVialCanvas();
    renderContent();
    renderInlineBar();
    positionCard();
    requestAnimationFrame(() => {
      if (open && card) card.classList.add('open');
    });
    if (!wasOpen) {
      requestFreshTelemetry(false);
      onVisibilityChange?.(true);
      if (vial && viewMode === 'vial') { vial.impulse(0.65); wakeVial(true); }
    }
  }

  function closePopover() {
    clearTimeout(hoverOpenTimer);
    clearTimeout(hoverCloseTimer);
    clearTimeout(unmountVialTimer);
    hoverOpenTimer = hoverCloseTimer = unmountVialTimer = 0;
    const wasOpen = open;
    open = false;
    pinned = false;
    hoveredSlice = -1;
    activeChipRole = '';
    de.removeAttribute('data-codex-prism-vial-open');
    meterEl?.removeAttribute('data-cp-vial-active');
    if (card) card.classList.remove('open');
    unmountVialCanvas();
    dragCancel?.();
    dragCancel = null;
    if (host?.isConnected) {
      host.remove();
      host = shadow = card = bridgeEl = deckEl = null;
      blkMap = {};
    }
    renderInlineBar();
    if (wasOpen) onVisibilityChange?.(false);
  }

  function scheduleHoverClose() {
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = setTimeout(() => {
      hoverCloseTimer = 0;
      if (!pinned && Date.now() >= switchingUntil) closePopover();
    }, 260);
  }

  const onTriggerEnter = (e) => {
    if (!config.enabled || !config.contextVial) return;
    const role = e?.currentTarget?.dataset?.role || 'ctx';
    activeChipRole = role;
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = 0;
    if (open) { renderInlineBar(); return; }
    clearTimeout(hoverOpenTimer);
    hoverOpenTimer = setTimeout(() => {
      hoverOpenTimer = 0;
      openPopover(false);
    }, 90);
  };
  const onTriggerLeave = () => {
    clearTimeout(hoverOpenTimer);
    hoverOpenTimer = 0;
    if (open && !pinned && Date.now() >= switchingUntil) scheduleHoverClose();
  };
  const onTriggerClick = (e) => {
    if (!config.enabled || !config.contextVial) return;
    e.preventDefault();
    e.stopPropagation();
    const role = e?.currentTarget?.dataset?.role || 'ctx';
    if (open && pinned && activeChipRole === role) closePopover();
    else { activeChipRole = role; openPopover(true); }
  };

  function bindMeter(nextMeter) {
    if (meterEl === nextMeter) return;
    if (meterEl) {
      meterEl.removeEventListener('pointerenter', onTriggerEnter);
      meterEl.removeEventListener('pointerleave', onTriggerLeave);
      meterEl.removeEventListener('click', onTriggerClick);
      meterEl.removeAttribute('data-cp-vial-trigger');
      meterEl.removeAttribute('data-cp-vial-active');
    }
    meterEl = nextMeter;
    if (meterEl) {
      setAttr(meterEl, 'data-cp-vial-trigger', '1');
      meterEl.addEventListener('pointerenter', onTriggerEnter);
      meterEl.addEventListener('pointerleave', onTriggerLeave);
      meterEl.addEventListener('click', onTriggerClick);
    }
  }

  listen(win, 'pointermove', (e) => {
    if (!dragging || !vial) return;
    const dx = e.clientX - dragLastX;
    dragLastX = e.clientX;
    if (Math.abs(dx) >= 1) {
      vial.impulse(Math.max(-3.2, Math.min(3.2, dx * 0.16)));
      wakeVial(false);
    }
  }, { capture: true });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    if (headEl) headEl.removeAttribute('data-dragging');
  };
  listen(win, 'pointerup', endDrag, { capture: true });
  listen(win, 'pointercancel', endDrag, { capture: true });

  listen(doc, 'pointerdown', (e) => {
    if (!open) return;
    const path = e.composedPath?.() || [];
    if (path.includes(host) || path.includes(barEl) || path.includes(meterEl)) return;
    closePopover();
  }, { capture: true });
  listen(win, 'keydown', (e) => {
    if (open && e.key === 'Escape') closePopover();
  });
  listen(win, 'message', onUsageMessage);
  listen(win, 'resize', positionCard, { passive: true });
  listen(win, 'blur', () => {
    windowBlurred = true;
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastFrameAt = 0;
  });
  listen(win, 'focus', () => {
    windowBlurred = false;
    if (open && viewMode === 'vial' && !doc.hidden) wakeVial(false);
  });
  listen(doc, 'visibilitychange', () => {
    if (doc.hidden) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastFrameAt = 0;
      // Do not count background pause time into live TPS while keeping cached totals.
      if (streamSample) {
        streamSample.totalOut = null;
        streamSample.at = 0;
      }
    } else if (open && viewMode === 'vial') {
      wakeVial(true);
    }
  });

  function readModelFromComposer(box) {
    if (!box) return { modelText: '', effortText: '' };
    const effortBtn = box.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"]');
    let effortText = effortBtn?.getAttribute?.('data-selected-reasoning-effort') || '';
    const effortSpan = effortBtn?.querySelector?.('[data-reasoning-effort]');
    if (!effortText && effortSpan) effortText = effortSpan.textContent?.trim() || '';

    let modelText = '';
    const explicit = box.querySelector('[data-model-selection-label],[data-selected-model]');
    if (explicit) modelText = explicit.getAttribute?.('data-selected-model') || explicit.textContent?.trim() || '';
    if (!modelText && effortBtn?.parentElement) {
      const siblingBtn = [...effortBtn.parentElement.querySelectorAll('button')].find(
        (b) => b !== effortBtn && b.textContent?.trim() && /gpt|codex|o[134]|astra|sol|terra|luna/i.test(b.textContent)
      );
      if (siblingBtn) modelText = siblingBtn.textContent.trim();
    }
    return { modelText, effortText };
  }

  function update({ box, meter, usage, tip, streaming, home }) {
    if (box !== undefined) composerEl = box || null;
    if (home !== undefined) isHome = Boolean(home);
    if (meter !== undefined) bindMeter(meter || null);
    if (usage !== undefined) live.usage = usage;
    if (streaming !== undefined) live.streaming = Boolean(streaming);
    if (tip) {
      const parsed = parseTooltipTokens(tip);
      if (parsed) {
        live.usedTokens = parsed.used;
        live.maxTokens = parsed.max;
      }
    }
    const { modelText, effortText } = readModelFromComposer(composerEl);
    if (modelText) live.modelText = modelText;
    if (effortText) live.effortText = effortText;

    const onHome = isHome || Boolean(composerEl?.closest?.('[data-composer-placement="home"]'));
    if (onHome) {
      ensureInlineBar();
      return;
    }

    const tid = extractCurrentThreadId();
    if (tid && tid !== lastThreadId) {
      lastThreadId = tid;
      live.usedTokens = null;
      live.maxTokens = null;
      if (streamSample && !streamSample.threadId.toLowerCase().includes(tid)) resetStream();
      requestFreshTelemetry(false);
    }

    ensureInlineBar();
    renderInlineBar();

    const s = computeResolvedState();
    const grew = s.fraction > lastFill + 0.008;
    lastFill = s.fraction;

    if (open) {
      renderContent();
      if (vial && viewMode === 'vial') {
        if (grew && s.streaming) vial.spawnDroplet();
        else if (grew) vial.impulse(0.32);
        wakeVial(false);
      }
    }
  }

  function setTelemetry(next) {
    if (!next || typeof next !== 'object') return;
    telemetry = {
      models: Array.isArray(next.models) ? next.models : telemetry.models,
      session: next.session !== undefined ? next.session : telemetry.session,
      rateLimits: next.rateLimits !== undefined ? next.rateLimits : telemetry.rateLimits,
    };
    ensureInlineBar();
    renderInlineBar();
    if (open) {
      renderContent();
      if (viewMode === 'vial') wakeVial(true);
    }
  }

  function applyTheme() {
    ensureInlineBar();
    renderInlineBar();
    if (open) {
      renderContent();
      if (viewMode === 'vial') wakeVial(true);
    }
  }

  function destroy() {
    resetStream();
    closePopover();
    unmountInlineBar();
    clearTimeout(compactTimer);
    bindMeter(null);
    de.removeAttribute('data-codex-prism-vial');
    de.removeAttribute('data-codex-prism-vial-open');
    composerEl = null;
    isHome = false;
  }

  return { update, setTelemetry, applyTheme, destroy };
}
