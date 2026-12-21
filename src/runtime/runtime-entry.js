/* Renderer coordinator · Codex Prism · GPL-3.0-only · 2026-12-14 */
let config = initial, disposed = false, dock, effects, mascot, caret, paper, colors, styleEl, batteryGuard;
let thumbs = Object.create(null);
const lifetime = new AbortController();
const reducedQuery = win.matchMedia('(prefers-reduced-motion: reduce)');
const listen = (target, event, fn, options = {}) =>
  target?.addEventListener(event, fn, { ...options, signal: lifetime.signal });
const setAttr = (el, name, val) => {
  if (val == null) el.removeAttribute(name);
  else if (el.getAttribute(name) !== String(val)) el.setAttribute(name, String(val));
};
const mode = () => config.themeMode === 'auto' ? (de.dataset.theme === 'light' ? 'light' : 'dark') : config.themeMode;
const palette = () => mode() === 'dark' ? config.darkPalette : config.lightPreset;
const spectrum = () => config.accent !== 'follow' ? config.accent :
  ['warm', 'alabaster'].includes(palette()) ? 'warm' :
  (mode() === 'dark' && config.darkAuraStyle === 'neon' ? 'neon' : 'default');
const perfActive = () => config.performanceMode || Boolean(batteryGuard?.isSaving?.());
const motion = () => config.enabled && !reducedQuery.matches && de.dataset.reducedMotion !== 'true' && !batteryGuard?.isSaving?.() ? config.motionLevel : 'off';
const moving = () => ['smooth', 'ultra'].includes(motion());
const text = (zh, en) => (config.language === 'auto' ? de.lang || navigator.language : config.language).startsWith('zh') ? zh : en;
const composerSel = '[data-composer-surface-variant]';
const titlebarSel = 'header[data-app-shell-titlebar="true"]';
// Both the caret and the rim follow sidebar width changes, including 26.1212.
const layoutSel = '[data-app-shell-main-pane],[data-app-shell-left-panel-appearance],[data-app-shell-workspace-row] > aside:has([data-sidebar-navigation-root])';
const editorSel = composerSel + ' :is(.ProseMirror, [contenteditable="true"], textarea)';
const styleVar = (name, value) => {
  const key = '--codex-prism-' + name;
  if (de.style.getPropertyValue(key) !== String(value)) de.style.setProperty(key, value);
};

function sendHost(payload) {
  if (disposed || typeof win.__codexPrismHostCall !== 'function') return false;
  win.__codexPrismHostCall(JSON.stringify(payload));
  return true;
}

function resetConfig() {
  if (!sendHost({ type: 'resetConfig' })) dock.offline();
}

let themeSwitchTimer = 0, diffThemeSheet = null;
const diffHostSel = 'diffs-container,[data-search-panel]';
const DIFF_TOKEN_PAIRS = [
  ['#666666', '#999999'], ['#008809', '#85df7b'], ['#0071ea', '#6dcbf4'],
  ['#bd5800', '#fa994c'], ['#d53538', '#f67576'], ['#751ed9', '#b06dff'],
  ['#001bcb', '#3d8dff'], ['#f44747', '#f44747'],
];
function ensureDiffThemeSheet() {
  if (diffThemeSheet || typeof win.CSSStyleSheet !== 'function') return diffThemeSheet;
  try {
    const sheet = new win.CSSStyleSheet();
    const spanScope = ':is([data-diff],[data-diffs],[data-file]) :is([data-line],[data-column-content]) span:not([data-search-match],[data-error-message],[data-utility-button])';
    const tokenRules = DIFF_TOKEN_PAIRS.map(([lt, dk]) =>
      `:host([data-cp-diff-cross="dark"]) ${spanScope}:is([style*="color:${lt}" i],[style*="color: ${lt}" i]){color:${dk}!important}` +
      `:host([data-cp-diff-cross="light"]) ${spanScope}:is([style*="color:${dk}" i],[style*="color: ${dk}" i]){color:${lt}!important}`
    ).join('');
    sheet.replaceSync(
      ':host([data-cp-diff-theme="dark"]),:host([data-cp-diff-theme="dark"]) :is([data-diff],[data-diffs],[data-file],[data-theme-type],[data-search-panel]){color-scheme:dark!important}' +
      ':host([data-cp-diff-theme="light"]),:host([data-cp-diff-theme="light"]) :is([data-diff],[data-diffs],[data-file],[data-theme-type],[data-search-panel]){color-scheme:light!important}' +
      ':host([data-cp-diff-cross]){--diffs-bg:var(--codex-diffs-surface,var(--cp-bg))!important;--diffs-light-bg:var(--codex-diffs-surface,var(--cp-bg))!important;--diffs-dark-bg:var(--codex-diffs-surface,var(--cp-bg))!important;--diffs-fg:var(--cp-ink)!important;--diffs-light:var(--cp-ink)!important;--diffs-dark:var(--cp-ink)!important;--diffs-fg-number:var(--cp-dim)!important}' +
      ':host([data-cp-diff-cross="dark"]){--diffs-bg-addition-override:color-mix(in lab,var(--cp-bg) 80%,var(--diffs-addition-base,#40c977))!important;--diffs-bg-deletion-override:color-mix(in lab,var(--cp-bg) 80%,var(--diffs-deletion-base,#fa423e))!important;--diffs-bg-buffer-override:color-mix(in lab,var(--cp-bg) 92%,var(--cp-ink))!important}' +
      ':host([data-cp-diff-cross="light"]){--diffs-bg-addition-override:color-mix(in lab,var(--cp-bg) 88%,var(--diffs-addition-base,#00a240))!important;--diffs-bg-deletion-override:color-mix(in lab,var(--cp-bg) 88%,var(--diffs-deletion-base,#ba2623))!important;--diffs-bg-buffer-override:color-mix(in lab,var(--cp-bg) 92%,var(--cp-ink))!important}' +
      ':host([data-cp-diff-cross][data-search-panel]){--diffs-search-panel-fg:var(--cp-ink)!important;--diffs-search-panel-bg:var(--cp-card)!important;color:var(--cp-ink)!important}' +
      ':host([data-cp-diff-cross]) :is([data-diff],[data-diffs],[data-file]){--diffs-bg:var(--codex-diffs-surface,var(--cp-bg))!important;--diffs-fg:var(--cp-ink)!important;--diffs-light:var(--cp-ink)!important;--diffs-dark:var(--cp-ink)!important;--diffs-fg-number:var(--cp-dim)!important;color:var(--cp-ink)!important}' +
      `:host([data-cp-diff-cross]) ${spanScope}{color:var(--cp-ink)!important}` +
      tokenRules
    );
    diffThemeSheet = sheet;
  } catch {}
  return diffThemeSheet;
}
function syncDiffContainers(root = doc) {
  if (!root) return;
  const active = !disposed && config.enabled && palette() !== 'host' ? mode() : null;
  const hostTheme = de?.dataset?.theme === 'light' ? 'light' : 'dark';
  const cross = active && active !== hostTheme ? active : null;
  const nodes = [];
  if (root.nodeType === 1 && root.matches?.(diffHostSel + ',[data-cp-diff-theme],[data-cp-diff-cross]')) nodes.push(root);
  if (typeof root.querySelectorAll === 'function') {
    for (const el of root.querySelectorAll(active ? diffHostSel : diffHostSel + ',[data-cp-diff-theme],[data-cp-diff-cross]')) nodes.push(el);
  }
  if (!nodes.length) return;
  const sheet = active ? ensureDiffThemeSheet() : diffThemeSheet;
  for (const el of nodes) {
    setAttr(el, 'data-cp-diff-theme', active);
    setAttr(el, 'data-cp-diff-cross', cross);
    const sr = el.shadowRoot;
    if (!sr || !sheet || !Array.isArray(sr.adoptedStyleSheets)) continue;
    try {
      const has = sr.adoptedStyleSheets.includes(sheet);
      if (active && !has) sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, sheet];
      else if (!active && has) sr.adoptedStyleSheets = sr.adoptedStyleSheets.filter(s => s !== sheet);
    } catch {}
  }
}
function isSliderOnlyPatch(patch) {
  const topKeys = Object.keys(patch || {});
  if (!topKeys.length) return false;
  for (const k of topKeys) {
    if (k === 'intensity' || k === 'glassStrength') continue;
    if (k === 'wallpaper' && patch.wallpaper) {
      const wpKeys = Object.keys(patch.wallpaper);
      if (wpKeys.length && wpKeys.every(w => ['dim','blur','panelAlpha','bubbleAlpha','convOverlay'].includes(w))) continue;
    }
    return false;
  }
  return true;
}
function isThemeSwitchPatch(patch) {
  return !!(patch && (Object.hasOwn(patch, 'themeMode') || Object.hasOwn(patch, 'darkPalette') || Object.hasOwn(patch, 'lightPreset')));
}
function applySliderFast(patch) {
  if (disposed) return;
  if (Object.hasOwn(patch, 'intensity')) {
    setAttr(de, 'data-codex-prism-glow', config.enabled ? +(config.ambientGlow && config.intensity > 0) : null);
    styleVar('intensity', config.intensity / 100);
    effects?.fastVisual?.('intensity');
  }
  if (Object.hasOwn(patch, 'glassStrength')) {
    effects?.fastVisual?.('glass');
  }
  if (patch.wallpaper) paper.apply(config);
}
function runWithThemeTransition(fn) {
  if (disposed || !moving() || perfActive() || doc.hidden || typeof doc.startViewTransition !== 'function') {
    fn();
    return;
  }
  clearTimeout(themeSwitchTimer);
  setAttr(de, 'data-codex-prism-switching', '1');
  const finish = () => {
    clearTimeout(themeSwitchTimer);
    themeSwitchTimer = 0;
    if (!disposed) de.removeAttribute('data-codex-prism-switching');
  };
  let vt;
  try { vt = doc.startViewTransition(fn); } catch { finish(); fn(); return; }
  if (vt?.finished?.finally) vt.finished.finally(finish);
  themeSwitchTimer = setTimeout(finish, 480);
}
let lastAppliedJson = '';
function patchConfig(patch, save = true) {
  const prevTheme = mode(), prevSkin = palette();
  const mascotPatch = patch.mascot ? { ...patch.mascot } : null;
  if (mascotPatch) {
    if (typeof mascotPatch.snow === 'boolean' && !Object.hasOwn(mascotPatch, 'weather')) {
      mascotPatch.weather = mascotPatch.snow ? 'snow' : (config.mascot.weather === 'snow' ? 'off' : config.mascot.weather);
    } else if (typeof mascotPatch.weather === 'string' && !Object.hasOwn(mascotPatch, 'snow')) {
      mascotPatch.snow = mascotPatch.weather === 'snow';
    }
  }
  config = { ...config, ...patch,
    wallpaper: { ...config.wallpaper, ...patch.wallpaper },
    mascot: { ...config.mascot, ...mascotPatch },
  };
  if (!save && isSliderOnlyPatch(patch)) {
    lastAppliedJson = JSON.stringify(config);
    applySliderFast(patch);
    return;
  }
  const themeChanged = isThemeSwitchPatch(patch) && (prevTheme !== mode() || prevSkin !== palette());
  const commit = () => {
    lastAppliedJson = JSON.stringify(config);
    applyAll(save);
  };
  if (themeChanged) runWithThemeTransition(commit);
  else commit();
  if (save && !sendHost({ type: 'patchConfig', patch })) dock.offline();
}

function applyAll(refreshDock = true) {
  if (disposed) return;
  const on = config.enabled;
  batteryGuard?.setEnabled?.(on && config.batterySaver);
  const attrs = {
    enabled: +on, palette: config.darkPalette, 'light-preset': config.lightPreset,
    theme: mode(), skin: palette(), accent: config.accent, motion: motion(),
    'perf-mode': perfActive() ? 'performance' : null,
    'battery-saving': batteryGuard?.isSaving?.() ? '1' : null,
    'reduce-codex-motion': config.reduceCodexMotion ? '1' : null,
    'dot-background':config.dotBackground?'1':null,
    'title-style':config.immersiveTitle?config.titleStyle:null,
    corners: config.cornerStyle, bubble: config.bubbleStyle, glow: +(config.ambientGlow && config.intensity > 0),
    'dark-aura': config.darkAura, 'dark-aura-style': config.darkAuraStyle,
    ligatures: +config.codeLigatures, 'ui-font': +(config.uiFont !== 'default'),
    'code-font': +(config.codeFont !== 'default'),
  };
  for (const [k, v] of Object.entries(attrs)) setAttr(de, 'data-codex-prism-' + k, on || k === 'enabled' ? v : null);
  styleVar('ui-font', config.uiFont);
  styleVar('code-font', config.codeFont);
  styleVar('intensity', config.intensity / 100);
  styleVar('spring', moving() ? springLinear(motion() === 'ultra' ? 'default' : 'snappy').easing : 'ease-out');
  paper.apply(config);
  colors.apply(paper.media);
  caret.apply();
  effects.apply();
  syncDiffContainers();
  if (refreshDock) dock.apply();
}

function dispose() {
  if (disposed) return;
  disposed = true;
  clearTimeout(themeSwitchTimer); themeSwitchTimer = 0;
  lifetime.abort();
  for (const object of [batteryGuard, dock, effects, mascot, caret, colors, paper]) {
    try { object?.destroy(); } catch (error) { console.warn('Prism cleanup', error.name); }
  }
  styleEl?.remove();
  syncDiffContainers();
  // The host may preserve cloned, inactive pages across route transitions.
  for (const el of doc.querySelectorAll('[data-codex-prism-prism-box], [data-codex-prism-prism-mirror], [data-codex-prism-prism-reflect], [data-cp-stage-parent], [data-cp-row-running], [data-cp-offscreen], [data-cp-caustic], [data-cp-fiber-pulse], [data-cp-liftoff-bubble]')) {
    for (const attr of ['data-codex-prism-prism-box','data-codex-prism-prism-mirror','data-codex-prism-prism-reflect','data-cp-stage-parent','data-cp-row-running','data-cp-offscreen','data-cp-caustic','data-cp-fiber-pulse','data-cp-liftoff-bubble']) el.removeAttribute(attr);
  }
  for (const el of doc.querySelectorAll('.cp-row-orbit, .cp-sidebar-glide-pill, .cp-liftoff-veil')) el.remove();
  for (const name of de?.getAttributeNames() || []) if (name.startsWith('data-codex-prism-')) de.removeAttribute(name);
  for (const name of [...(de?.style || [])]) if (name.startsWith('--codex-prism-')) de.style.removeProperty(name);
  for (const key of ['Version', 'Instance', 'StateRevision', 'Dispose', 'ApplyHostState', 'IncomingMedia', 'MediaError', 'UpdateState', 'UpdateLogs', 'Activity', 'Telemetry', 'HomeStats']) {
    delete win['__codexPrism' + key];
  }
}

function boot() {
  de = doc.documentElement;
  if (disposed || excluded() || !doc.getElementById('root')) return dispose();
  try {
    for (const stale of doc.querySelectorAll('#codex-prism-styles')) stale.remove();
    styleEl = doc.createElement('style');
    styleEl.id = 'codex-prism-styles';
    styleEl.textContent = STYLE_CSS;
    doc.head.append(styleEl);
    paper = mountWallpaperEngine({ doc, win });
    colors = mountWallpaperColors();
    batteryGuard = mountBatteryGuard({ doc, win, onChange: () => applyAll() });
    caret = mountSmoothCaret();
    mascot = mountMascotCompanion();
    effects = mountConversation();
    dock = mountPrismDock();
    const hostChanges = new MutationObserver(() => excluded() ? dispose() : applyAll());
    hostChanges.observe(de, { attributes: true, attributeFilter: ['data-theme', 'lang', 'data-codex-window-type', 'data-reduced-motion'] });
    const styleChanges = new MutationObserver(() => {
      if (!disposed && !styleEl.isConnected) doc.head.append(styleEl);
    });
    styleChanges.observe(doc.head, { childList: true });
    lifetime.signal.addEventListener('abort', () => { hostChanges.disconnect(); styleChanges.disconnect(); });
    listen(reducedQuery, 'change', applyAll);
    const decodeBase64Chunk = chunk => {
      if (Uint8Array.fromBase64) return Uint8Array.fromBase64(chunk);
      const bin = atob(chunk);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    };
    win.__codexPrismApplyHostState = (next, includesMedia) => {
      if (disposed || !next) return false;
      const { _revision, _thumbs, ...settings } = next;
      const thumbsChanged = !!_thumbs && JSON.stringify(_thumbs) !== JSON.stringify(thumbs);
      if (_thumbs) thumbs = _thumbs;
      const nextJson = JSON.stringify(settings);
      const settingsChanged = nextJson !== lastAppliedJson;
      config = settings;
      win.__codexPrismStateRevision = String(_revision || '');
      if (includesMedia) {
        const parts = win.__codexPrismIncomingMedia;
        delete win.__codexPrismIncomingMedia;
        const mime = config.wallpaper.mime;
        // Decode each aligned chunk separately to bound peak video memory.
        const decode = list => list?.length && config.wallpaper.file ? new Blob(list.map(decodeBase64Chunk), { type: mime }) : null;
        paper.setMediaBlob(decode(parts), mime, config, parts?.index, decode(parts?.low));
      }
      if (settingsChanged || thumbsChanged) {
        lastAppliedJson = nextJson;
        applyAll();
      } else if (includesMedia) {
        colors.apply(paper.media);
      }
      const wp = config.wallpaper;
      if (includesMedia && config.enabled && wp.enabled && !wp.scene &&
          wp.file === catalogs.spectrum.file && !paper.getPreviewUrl(wp.file)) {
        dock.mediaError('spectrum');
      } else dock.synced(includesMedia);
      return true;
    };
    win.__codexPrismMediaError = reason => dock.mediaError(reason);
    win.__codexPrismUpdateState = dock.updateState;
    win.__codexPrismUpdateLogs = text => dock.setUpdateLogs?.(text);
    win.__codexPrismTelemetry = payload => { if (!disposed) effects?.setTelemetry?.(payload); };
    win.__codexPrismHomeStats = payload => { if (!disposed) effects?.setHomeStats?.(payload); };
    lastAppliedJson = JSON.stringify(config);
    applyAll();
    win.__codexPrismInstance = instance;
    win.__codexPrismVersion = VERSION;
    sendHost({ type: 'requestSync' });
  } catch (error) {
    dispose();
    throw error;
  }
}
win.__codexPrismDispose = dispose;
if (doc.readyState === 'loading') listen(doc, 'DOMContentLoaded', boot, { once: true });
else boot();
