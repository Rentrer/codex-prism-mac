/* Renderer coordinator · Codex Prism · GPL-3.0-only · 2026-12-14 */
let config = initial, disposed = false, dock, effects, mascot, caret, paper, colors, styleEl, batteryGuard, sidebarMotion;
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
const styleVar = (name, value) => de.style.setProperty('--codex-prism-' + name, value);

function sendHost(payload) {
  if (disposed || typeof win.__codexPrismHostCall !== 'function') return false;
  win.__codexPrismHostCall(JSON.stringify(payload));
  return true;
}

// A signed UI can run on the unmodified 0.2.0 daemon. It only understands
// the old, combined winter flag. Keep that flag intact for offline rollback.
// This key contains appearance choices only, never host state or media.
function viewPreferences() {
  const key='codex-prism:view-v1';
  const legacy=!Object.hasOwn(initial.mascot,'winterPets');
  const topKeys=['dotBackground','immersiveTitle','titleStyle'];
  const petKeys=['customTeam','lineup','winter','winterPets','snow'];
  const pick=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,obj[k]]));
  const select=cfg=>({...pick(cfg,topKeys),mascot:pick(cfg.mascot,petKeys)});
  const list=items=>Array.isArray(items) && items.length<=petKinds.length &&
    new Set(items).size===items.length && items.every(k=>petKinds.includes(k));
  function read() {
    try {
      const raw=win.localStorage.getItem(key);
      if(!raw || raw.length>1024)return null;
      const obj=JSON.parse(raw), pet=obj?.mascot;
      if(!pet || !['clear','mist','veil'].includes(obj.titleStyle) ||
        ![obj.dotBackground,obj.immersiveTitle,pet.customTeam,pet.winter,pet.snow].every(v=>typeof v==='boolean') ||
        !list(pet.lineup) || (pet.customTeam && !pet.lineup.length) ||
        !list(pet.winterPets) || (pet.winter && !pet.winterPets.length))return null;
      return select(obj);
    } catch { return null; }
  }
  let saved=read(), host=initial;
  const merge=(cfg,view)=>({...cfg,...view,mascot:{...cfg.mascot,...view.mascot}});
  function receive(next) {
    host=next;
    if(saved)return merge(next,saved);
    if(!legacy)return next;
    return merge(next,{dotBackground:true,immersiveTitle:true,titleStyle:'veil',
      mascot:{customTeam:false,lineup:[],winterPets:petKinds,snow:next.mascot.winter}});
  }
  function clear() {
    saved=null;
    try { win.localStorage.removeItem(key); } catch {}
  }
  function reset() {
    if(sendHost({type:'resetConfig'}))clear();
    else dock.offline();
  }
  function save(patch) {
    if(!legacy){
      // After installing the full build, carry over the hot UI choices on
      // the first explicit save. No writes during startup or host sync.
      const out=saved ? merge(patch,select(config)) : patch;
      if(!sendHost({type:'patchConfig',patch:out}))return dock.offline();
      if(saved)clear();
      return;
    }
    const out={...patch,mascot:{...patch.mascot}};
    let changed=false;
    for(const [obj,keys] of [[out,topKeys],[out.mascot,petKeys]]){
      for(const k of keys)if(Object.hasOwn(obj,k)){delete obj[k];changed=true;}
    }
    if(!Object.keys(out.mascot).length)delete out.mascot;
    if(changed){
      saved=select(config);
      try {win.localStorage.setItem(key,JSON.stringify(saved));}
      catch {dock.toast(text('本地存储不可用，本次调整仅在当前窗口生效','Storage unavailable. Changes apply to this window only.'));}
    }
    if(Object.keys(out).length && !sendHost({type:'patchConfig',patch:out}))dock.offline();
  }
  listen(win,'storage',event=>{
    if(event.key!==key || disposed)return;
    if(!legacy){
      // A sibling can reset or migrate first. The daemon broadcast and
      // the storage event arrive independently, in either order.
      if(!saved || event.newValue!==null)return;
      saved=null;
      config=host;
    }else{
      saved=read();
      // Do not undo ordinary settings changed since the last host sync.
      config=receive({...config,mascot:{...config.mascot,winter:host.mascot.winter}});
    }
    lastAppliedJson = JSON.stringify(config);
    applyAll();
  });
  return {receive,save,reset};
}
const preferences=viewPreferences();
config=preferences.receive(initial);

let themeSwitchTimer = 0;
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
  config = { ...config, ...patch,
    wallpaper: { ...config.wallpaper, ...patch.wallpaper },
    mascot: { ...config.mascot, ...patch.mascot },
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
  if (save) preferences.save(patch);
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
  if (refreshDock) dock.apply();
}

function dispose() {
  if (disposed) return;
  disposed = true;
  clearTimeout(themeSwitchTimer); themeSwitchTimer = 0;
  lifetime.abort();
  for (const object of [sidebarMotion, batteryGuard, dock, effects, mascot, caret, colors, paper]) {
    try { object?.destroy(); } catch (error) { console.warn('Prism cleanup', error.name); }
  }
  styleEl?.remove();
  // The host may preserve cloned, inactive pages across route transitions.
  for (const el of doc.querySelectorAll('[data-codex-prism-prism-box], [data-codex-prism-prism-mirror], [data-cp-stage-parent]')) {
    for (const attr of ['data-codex-prism-prism-box','data-codex-prism-prism-mirror','data-cp-stage-parent']) el.removeAttribute(attr);
  }
  for (const name of de?.getAttributeNames() || []) if (name.startsWith('data-codex-prism-')) de.removeAttribute(name);
  for (const name of [...(de?.style || [])]) if (name.startsWith('--codex-prism-')) de.style.removeProperty(name);
  for (const key of ['Version', 'Instance', 'StateRevision', 'Dispose', 'ApplyHostState', 'IncomingMedia', 'MediaError', 'UpdateState', 'Telemetry', 'HomeStats']) {
    delete win['__codexPrism' + key];
  }
}

function boot() {
  de = doc.documentElement;
  if (disposed || excluded() || !doc.getElementById('root')) return dispose();
  try {
    styleEl = doc.createElement('style');
    styleEl.id = 'codex-prism-styles';
    styleEl.textContent = STYLE_CSS;
    doc.head.append(styleEl);
    paper = mountWallpaperEngine({ doc, win });
    colors = mountWallpaperColors();
    batteryGuard = mountBatteryGuard({ doc, win, onChange: () => applyAll() });
    sidebarMotion = mountSidebarMotion({ doc, win, getMotion: motion, isPerf: perfActive });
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
    win.__codexPrismApplyHostState = (next, includesMedia) => {
      if (disposed || !next) return false;
      const { _revision, _thumbs, ...settings } = next;
      const thumbsChanged = !!_thumbs && JSON.stringify(_thumbs) !== JSON.stringify(thumbs);
      if (_thumbs) thumbs = _thumbs;
      const merged = preferences.receive(settings);
      const nextJson = JSON.stringify(merged);
      config = merged;
      win.__codexPrismStateRevision = String(_revision || '');
      if (includesMedia) {
        const parts = win.__codexPrismIncomingMedia;
        delete win.__codexPrismIncomingMedia;
        const mime = config.wallpaper.mime;
        // Decode each aligned chunk separately to bound peak video memory.
        const decode = list => list?.length && config.wallpaper.file ? new Blob(list.map(chunk =>
          Uint8Array.fromBase64 ? Uint8Array.fromBase64(chunk) : Uint8Array.from(atob(chunk), c => c.charCodeAt(0))
        ), { type: mime }) : null;
        paper.setMediaBlob(decode(parts), mime, config, parts?.index, decode(parts?.low));
      }
      if (includesMedia || nextJson !== lastAppliedJson || thumbsChanged) {
        lastAppliedJson = nextJson;
        applyAll();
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
