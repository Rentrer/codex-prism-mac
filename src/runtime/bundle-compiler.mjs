/* Codex Prism · GPL-3.0-only · 2026-12-14
 * Keep the port scoped to one closure. The previous build must dispose before
 * any replacement factories or listeners are created. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { Script } from 'node:vm';
import { SPECTRUM, readSpectrumAsset, spectrumPoster } from '../config/spectrum.mjs';
import { createDefaultConfig, normalizeConfig, PERFORMANCE_PRESETS, SCENES, HABITATS, MAX_LIBRARY } from '../config/schema.mjs';

export const usageParts = ['telemetry/thread-identity.js','telemetry/usage-metrics.js','telemetry/usage-stream.js'];
export const quotaPart = 'telemetry/quota-windows.js';
export const taskParts = [
  'task/state.js', 'task/clocks.js', 'task/composer-flow.js', 'task/stream.js', 'task/island-interaction.js',
  'task/island-view.js', 'task/lifecycle.js', 'task-feedback.js',
];
export const vialParts = [
  'vial/format.js', 'vial/rate-limits.js', 'vial/query-cache-bridge.js', 'vial/context-state.js',
  'vial/inline-bar.js', 'vial/compact-command.js', 'vial/block-order.js', 'vial/popover.js',
  'vial/canvas.js', 'vial/metrics.js', 'vial/interaction.js', 'context-vial.js',
];
export const homeParts = [
  'home/aggregate.js',
  'home/charts.js',
  'home/heatmap.js',
  'home/quotas.js',
  'home/layout.js',
  'home-studio.js',
];
export const conversationParts = [
  'conversation/surface-resolver.js',
  'conversation/visual-scheduler.js',
  'conversation/activity-budget.js',
  'conversation/observer.js',
  'conversation.js',
];
export const rippleParts = [
  'optics/ripple/spectrum.js',
  'optics/ripple/wave-field.js',
  'optics/ripple/webgl.js',
  'optics/ripple/canvas.js',
  'optics/ripple/horizon-webgl.js',
  'optics/ripple/horizon-canvas.js',
  'optics/ripple/glyph-field.js',
  'optics/ripple/horizon.js',
  'optics/ripple-core.js',
];
export const rigParts = [
  'optics/mascot/stage-dom.js',
  'optics/mascot/resize.js',
  'optics/mascot/towers.js',
  'optics/mascot/motion.js',
  'optics/mascot/mini-behavior.js',
  'optics/mascot/render.js',
  'optics/mascot/clips.js',
  'optics/mascot/behavior.js',
  'optics/mascot/physics.js',
  'optics/mascot/interaction.js',
  'optics/mascot/stroll.js',
  'optics/mascot/scheduler.js',
  'optics/mascot/gestures.js',
  'optics/mascot/notifications.js',
  'optics/mascot/stage-api.js',
  'optics/mascot/stage.js',
  'optics/mascot/sprites.js',
  'optics/mascot/layers.js',
  'optics/mascot/poses.js',
  'optics/mascot/collision.js',
  'optics/mascot/roster.js',
  'optics/rig.js',
];
export const dockParts = [
  'dock/controls.js',
  'dock/flip.js',
  'dock/appearance.js',
  'dock/gallery.js',
  'dock/motion.js',
  'dock/bond.js',
  'dock/mascot.js',
  'dock/updates.js',
  'dock-views.js',
];
const scripts = [
  'optics/spring.js', ...rippleParts, 'optics/conv-aura.js', 'optics/rim.js', 'optics/caret.js',
  'optics/bond.js', 'optics/winter.js', ...rigParts, 'optics/pet-world.js', 'optics/snow-scene.js', 'optics/vial-core.js',
  'optics/color.js', 'optics/glass.js', 'scenes.js', 'spectrum-loop.js', 'reading-frame.js', 'wallpaper-engine.js', 'smooth-caret.js', 'mascot-companion.js',
  'battery-guard.js', 'scheduling.js', 'task-signals.js', ...usageParts, 'sidebar-choreography.js', 'stage-choreography.js', ...taskParts, quotaPart, ...vialParts, ...homeParts, 'composer-controls.js', ...conversationParts, 'native-theme.js', ...dockParts, 'prism-dock.js', 'runtime-entry.js',
];
const styles = ['theme-styles.css','composer-controls.css','context-vial.css','home-studio.css','task-feedback.css'];
const dock = ['optics/dock-tokens.css', 'optics/dock-layout.css', 'dock.css'];
export const UI_PARTS = Object.freeze([...scripts,...styles,...dock,'vial/popover.css']);
export const BASE_VERSION = JSON.parse(fs.readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version;
export const UPDATE_ACCESS = crypto.randomBytes(24).toString('hex');
export const UI_INSTANCE=crypto.createHash('sha256').update(UPDATE_ACCESS).digest('hex').slice(0,16);
const cache = new Map();
let lastTemplate;

function readPart(name) {
  const url = new URL(name, import.meta.url);
  const stat = fs.statSync(url);
  const stamp = stat.mtimeMs + '/' + stat.size;
  if (cache.get(name)?.stamp !== stamp) {
    cache.set(name, { stamp, source: fs.readFileSync(url, 'utf8') });
    lastTemplate = null;
  }
  return cache.get(name).source;
}

function compactCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .join('\n');
}

export function compileRuntimeBundle(initialConfig = createDefaultConfig(), { checkDisk = true } = {}) {
  if (checkDisk || !lastTemplate) UI_PARTS.forEach(readPart);
  if (!lastTemplate) {
    // Ship only the poster to idle windows. The daemon sends the MP4 on selection.
    const jpeg = readSpectrumAsset(spectrumPoster);
    const videoPreview = jpeg ? 'data:image/jpeg;base64,' + jpeg.toString('base64') : '';
    const data = JSON.stringify({ scenes: SCENES, performancePresets: PERFORMANCE_PRESETS, habitats: HABITATS, maxLibrary: MAX_LIBRARY,
      spectrum: SPECTRUM, videoPreview });
    const body = `(() => {
      'use strict';
      const win = window, doc = document;
      let de = doc.documentElement;
      if (win.top !== win || location.protocol !== 'app:' || location.host !== '-') return;
      if (!['/index.html', '/detached-window.html'].includes(location.pathname)) return;
      if (new URLSearchParams(location.search).get('initialRoute')?.startsWith('/avatar-overlay')) return;
      const excluded = () => ['extension', 'avatar', 'pet'].includes(de?.dataset.codexWindowType);
      if (excluded()) return;
      const VERSION = '__VERSION__';
      const UI_VERSION = ${JSON.stringify(BASE_VERSION)};
      const updateAccess = '__UPDATE_ACCESS__';
      const instance = '__UPDATE_INSTANCE__';
      if (win.__codexPrismVersion === VERSION && win.__codexPrismInstance === instance &&
          doc.getElementById('codex-prism-dock-host')) return;
      win.__codexPrismDispose?.();
      const STYLE_CSS = ${JSON.stringify(compactCss(styles.map(readPart).join('\n')))};
      const VIAL_POPOVER_CSS = ${JSON.stringify(compactCss(readPart('vial/popover.css')))};
      const DOCK_CSS = ${JSON.stringify(compactCss(dock.map(readPart).join('\n')))};
      const catalogs = ${data};
      const initial = __CONFIG__;
      ${scripts.map(readPart).join('\n;\n')}
    })()`;
    const version = crypto.createHash('sha256').update(body).digest('hex').slice(0, 12);
    // Parse before disposing any live renderer. Never run UI code in Node.
    new Script(body);
    lastTemplate = { version, body: body.replace('__VERSION__', version)
      .replace('__UPDATE_ACCESS__', UPDATE_ACCESS).replace('__UPDATE_INSTANCE__', UI_INSTANCE) };
  }
  const cfg = JSON.stringify(normalizeConfig(initialConfig));
  // Polls normally see the same settings and version. Keep a single compiled
  // string until either changes, instead of copying the whole UI every tick.
  if (lastTemplate.config !== cfg) {
    lastTemplate.config = cfg;
    lastTemplate.script = lastTemplate.body.replace('__CONFIG__', () => cfg);
  }
  return { version: lastTemplate.version, script: lastTemplate.script };
}
