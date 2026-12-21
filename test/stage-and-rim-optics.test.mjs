/* Codex Prism · GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { compileRuntimeBundle } from '../src/runtime/bundle-compiler.mjs';

const springSrc = fs.readFileSync(new URL('../src/runtime/optics/spring.js', import.meta.url), 'utf8');
const stageSrc = fs.readFileSync(new URL('../src/runtime/stage-choreography.js', import.meta.url), 'utf8');
const rimSrc = fs.readFileSync(new URL('../src/runtime/optics/rim.js', import.meta.url), 'utf8');
const sidebarSrc = fs.readFileSync(new URL('../src/runtime/sidebar-choreography.js', import.meta.url), 'utf8');
const identitySrc = fs.readFileSync(new URL('../src/runtime/telemetry/thread-identity.js', import.meta.url), 'utf8');

function createMiniNode(tag = 'div', attrs = {}, rect = { left: 0, top: 0, width: 320, height: 64 }) {
  const attrMap = new Map(Object.entries(attrs).map(([k, v]) => [k, String(v)]));
  const styleMap = new Map();
  const children = [];
  const anims = [];
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    className: attrs.class || '',
    dataset: {},
    isConnected: true,
    parentElement: null,
    children,
    anims,
    offsetWidth: rect.width,
    offsetHeight: rect.height,
    textContent: attrs.text || '',
    classList: {
      contains: c => String(node.className || '').split(/\s+/).includes(c),
      add: c => {
        const set = new Set(String(node.className || '').split(/\s+/).filter(Boolean));
        set.add(c);
        node.className = [...set].join(' ');
      },
      remove: c => {
        node.className = String(node.className || '').split(/\s+/).filter(x => x && x !== c).join(' ');
      },
    },
    style: {
      setProperty(k, v) { styleMap.set(k, String(v)); },
      getPropertyValue(k) { return styleMap.get(k) || ''; },
      removeProperty(k) { styleMap.delete(k); },
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k === 'class') node.className = String(v);
    },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    hasAttribute(k) { return attrMap.has(k); },
    removeAttribute(k) { attrMap.delete(k); },
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height }),
    appendChild(child) {
      child.parentElement = node;
      child.isConnected = true;
      children.push(child);
      return child;
    },
    remove() {
      node.isConnected = false;
      if (node.parentElement) {
        const idx = node.parentElement.children.indexOf(node);
        if (idx >= 0) node.parentElement.children.splice(idx, 1);
      }
      node.parentElement = null;
    },
    contains(other) {
      for (let cur = other; cur; cur = cur.parentElement) if (cur === node) return true;
      return false;
    },
    matches(sel) {
      if (!sel) return false;
      return sel.split(',').some(part => {
        const s = part.trim();
        if (!s) return false;
        if (s.includes(' ')) {
          const segs = s.split(/\s+/);
          if (!node.matches(segs[segs.length - 1])) return false;
          for (let p = node.parentElement; p; p = p.parentElement) if (p.matches(segs[0])) return true;
          return false;
        }
        if (s === 'diffs-container') return node.tagName === 'DIFFS-CONTAINER';
        if (s.includes(':is(')) {
          const inner = s.slice(s.indexOf(':is(') + 4, s.lastIndexOf(')'));
          const prefix = s.slice(0, s.indexOf(':is('));
          return (!prefix || node.matches(prefix)) && node.matches(inner);
        }
        const compound = s.match(/^\.([a-zA-Z0-9_-]+)\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (compound) {
          return node.classList.contains(compound[1]) &&
            (compound[3] !== undefined ? node.getAttribute(compound[2]) === compound[3] : node.hasAttribute(compound[2]));
        }
        if (s.startsWith('.')) return node.classList.contains(s.slice(1));
        const m = s.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (m) return m[2] !== undefined ? node.getAttribute(m[1]) === m[2] : node.hasAttribute(m[1]);
        if (s.includes('compactMessageBubble-')) return node.className.includes('compactMessageBubble-');
        if (s.includes('accentedBubble-')) return node.className.includes('accentedBubble-');
        return false;
      });
    },
    querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = cur => {
        for (const c of cur.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(node);
      return out;
    },
    closest(sel) {
      for (let cur = node; cur; cur = cur.parentElement) if (cur.matches(sel)) return cur;
      return null;
    },
    animate(frames, opts) {
      const a = { frames, opts, cancelled: false, cancel() { this.cancelled = true; } };
      anims.push(a);
      return a;
    },
  };
  return node;
}

test('stage choreography drives send launch, fresh bubble rise, Home liftoff ring, stage glide, caustic sweep & fiber pulse', () => {
  let now = 1000, tid = 0;
  const timers = new Map();
  const body = createMiniNode('body');
  const pane = createMiniNode('main');
  const scroller = createMiniNode('div', { 'data-thread-scroll-container': '1' });
  pane.appendChild(scroller);
  const composer = createMiniNode('div', { 'data-composer-surface-variant': 'thread' }, { left: 200, top: 620, width: 640, height: 96 });
  const sendBtn = createMiniNode('button', { type: 'submit', 'aria-label': 'Send' }, { left: 790, top: 660, width: 32, height: 32 });
  composer.appendChild(sendBtn);
  const oldBubble = createMiniNode('div', { class: 'bg-user-message' });
  scroller.appendChild(oldBubble);

  const session = { composer, pane, home: true, streaming: false };
  const wakes = [];
  const doc = {
    hidden: false,
    body,
    createElement: tag => createMiniNode(tag),
  };
  const ctx = vm.createContext({
    Math, Number, String, Object, Array, Set, Map, WeakSet, Boolean,
    performance: { now: () => now },
    setTimeout: (fn, ms) => { const id = ++tid; timers.set(id, { fn, at: now + ms }); return id; },
    clearTimeout: id => { timers.delete(id); },
    doc,
    win: {},
    disposed: false,
    config: { enabled: true, reduceCodexMotion: false },
    moving: () => true,
    motion: () => 'ultra',
    perfActive: () => false,
    reducedQuery: { matches: false },
    editorSel: '[contenteditable="true"]',
    stopControl: '[data-stop-response]',
    listen() {},
    setAttr: (el, k, v) => (v == null ? el.removeAttribute(k) : el.setAttribute(k, v)),
  });
  const mount = vm.runInContext(`${springSrc}\n${stageSrc}\nmountStageChoreography`, ctx);
  const stage = mount({ getSession: () => session, wake: ms => wakes.push(ms) });

  // 1. Sample Home composer rect, then transition Home -> Conversation (Liftoff)
  const homeComposer = createMiniNode('div', { 'data-composer-surface-variant': 'home' }, { left: 200, top: 360, width: 640, height: 96 });
  stage.syncRoute({ composer: homeComposer, pane, home: true, prevHome: false, sameComposer: false });
  const liftoffBubble = createMiniNode('div', { class: 'bg-user-message' });
  scroller.appendChild(liftoffBubble);
  stage.syncRoute({ composer, pane, home: false, prevHome: true, sameComposer: false });
  assert.equal(body.children.filter(c => c.className === 'cp-liftoff-veil').length, 1, 'liftoff ring veil mounts on Home -> Conversation');
  assert.ok(composer.anims.some(a => a.frames[0].transform.includes('translate3d(0,-260px,0)')), 'composer springs down from Home rect delta');
  assert.equal(liftoffBubble.getAttribute('data-cp-liftoff-bubble'), '1', 'latest unseen bubble gets liftoff entrance');

  // Advance timers past 540ms to verify veil & liftoff attribute cleanup
  now += 600;
  for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); }
  assert.equal(body.children.length, 0, 'liftoff veil cleans up automatically');
  assert.equal(liftoffBubble.getAttribute('data-cp-liftoff-bubble'), null, 'liftoff bubble attr cleans up');

  // 2. Send launch recoil + fresh bubble float-in
  composer.anims.length = 0;
  sendBtn.anims.length = 0;
  assert.equal(stage.triggerSendLaunch(composer, sendBtn, pane), true);
  assert.equal(composer.anims.length, 1, 'composer recoils on send');
  assert.equal(sendBtn.anims.length, 1, 'send button launches upward');
  const freshBubble = createMiniNode('div', { 'data-user-message-bubble': '1' });
  scroller.appendChild(freshBubble);
  stage.onDomAdded(freshBubble, pane, true);
  assert.equal(freshBubble.anims.length, 1, 'freshly sent bubble animates upward');
  assert.equal(oldBubble.anims.length, 0, 'pre-existing bubble never re-animates');

  // 3. Stage glide respects scroll direction
  assert.equal(stage.triggerStageGlide(pane, 'down'), true);
  assert.ok(scroller.anims.at(-1).frames[0].transform.includes('-22px'));
  assert.equal(stage.triggerStageGlide(pane, 'up'), true);
  assert.ok(scroller.anims.at(-1).frames[0].transform.includes('22px'));

  // 4. Caustic sweep on long task finish (>= 6s) and fresh diff card during streaming
  stage.onTaskFinished({ composer, phase: 'done', durationMs: 2500 });
  assert.equal(composer.getAttribute('data-cp-caustic'), null, 'short task must not trigger caustic sweep');
  stage.onTaskFinished({ composer, phase: 'done', durationMs: 7500 });
  assert.equal(composer.getAttribute('data-cp-caustic'), '1', 'long task triggers caustic sweep on composer');
  const diffCard = createMiniNode('diffs-container');
  scroller.appendChild(diffCard);
  stage.onDomAdded(diffCard, pane, true);
  assert.equal(diffCard.getAttribute('data-cp-caustic'), '1', 'fresh diff card triggers caustic sweep while streaming');

  // 5. Fiber pulse on model/effort switch
  const glyph = createMiniNode('svg');
  assert.equal(stage.triggerFiberPulse(composer, 'high', glyph), true);
  assert.equal(composer.getAttribute('data-cp-fiber-pulse'), 'high');
  assert.equal(glyph.anims.length, 1, 'model glyph nudges on switch');

  // 6. Clean teardown removes all transient attributes
  stage.destroy();
  assert.equal(composer.getAttribute('data-cp-caustic'), null);
  assert.equal(composer.getAttribute('data-cp-fiber-pulse'), null);
  assert.equal(diffCard.getAttribute('data-cp-caustic'), null);
});

test('rim.js renders multi-pass inner bloom + specular border on non-wallpaper composer and tracks extra mirror/reflect surfaces', () => {
  const ops = [];
  const makeCtx = () => ({
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    fillStyle: '',
    strokeStyle: '',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    clip() {},
    beginPath() {},
    roundRect() {},
    closePath() {},
    clearRect() {},
    fillRect() { ops.push('fillRect'); },
    stroke() { ops.push('stroke'); },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
  });
  const mkCanvas = () => {
    const cv = createMiniNode('canvas');
    cv.width = 0; cv.height = 0;
    cv.getContext = () => makeCtx();
    return cv;
  };
  const html = createMiniNode('html', {
    'data-codex-prism-bubble': 'aura',
    'data-codex-prism-ambient': '100',
    'data-codex-prism-motion': 'ultra',
    'data-codex-prism-palette': 'obsidian',
  });
  const composer = createMiniNode('div', { 'data-composer-surface-variant': 'thread', 'data-codex-prism-prism-box': '1' }, { left: 100, top: 400, width: 500, height: 90 });
  const menu = createMiniNode('div', { role: 'menu', 'data-codex-prism-prism-box': '1', 'data-codex-prism-prism-mirror': '1' }, { left: 120, top: 200, width: 200, height: 140 });
  const bubbles = [0, 1, 2, 3].map(i => createMiniNode('div', { class: 'bg-user-message' }, { left: 100, top: 40 + i * 70, width: 300, height: 50 }));

  const rafs = [];
  const doc = {
    hidden: false,
    documentElement: html,
    createElement: tag => (tag === 'canvas' ? mkCanvas() : createMiniNode(tag)),
    querySelectorAll: sel => (sel === '[data-codex-prism-prism-box="1"]' ? [composer] : sel.includes('bg-user-message') ? bubbles : []),
    addEventListener() {},
    removeEventListener() {},
  };
  const win = {
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 800,
    requestAnimationFrame: fn => { rafs.push(fn); return rafs.length; },
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle: () => ({ borderTopLeftRadius: '16px' }),
  };
  const ctx = vm.createContext({
    window: win, document: doc, performance: { now: () => 1000 },
    Math, Number, String, Object, Array, Set, Map, Boolean,
    requestAnimationFrame: win.requestAnimationFrame,
    cancelAnimationFrame: win.cancelAnimationFrame,
    getComputedStyle: win.getComputedStyle,
    setTimeout: () => 1, clearTimeout() {},
    rippleCore: null,
  });
  const core = vm.runInContext(`${rimSrc}\nrimCore`, ctx);
  const ctl = core.createPrismRimCanvasController({
    isDestroyed: () => false,
    isDarkTheme: () => true,
    motionReduced: () => false,
    getMinFrameGapMs: () => 0,
    getAmbientIntensity: () => 1,
    getAccentTone: () => 'default',
    canMountRealCanvas: () => true,
    setAttrIfChanged: (el, k, v) => el.setAttribute(k, v),
    runGuardedMut: fn => fn(),
    getExtraBoxes: () => [menu],
  });
  ctl.onPointerMove({ clientX: 220, clientY: 430 });
  assert.ok(rafs.length > 0, 'pointer move schedules rim rAF');
  rafs.shift()(1016);
  // Multi-pass non-wallpaper composer renders inner bloom (fillRect) + 3 border strokes
  assert.ok(ops.includes('fillRect'), 'non-wallpaper composer paints soft inner glare bloom');
  assert.ok(ops.filter(o => o === 'stroke').length >= 3, 'non-wallpaper composer paints multi-pass rim + white core');
  // Aura bubbles (4 visible > old 2-bubble cap) all received mirror prism-box attributes
  assert.equal(bubbles.filter(b => b.getAttribute('data-codex-prism-prism-box') === '1').length, 4);
  // Extra menu mirror mounted a real canvas
  assert.ok(menu.children.some(c => c.className === 'cp-prism-rim-cv'));
  ctl.teardown();
});

test('sidebar choreography applies press dip and notifies thread switch direction', () => {
  const listeners = new Map();
  const nav = createMiniNode('div', { 'data-sidebar-navigation-root': '1' });
  const rowA = createMiniNode('div', { class: 'sidebar-item', 'data-app-action-sidebar-thread-row': '1', 'data-app-action-sidebar-thread-id': 'a', 'data-app-action-sidebar-thread-selected': 'true' }, { left: 8, top: 80, width: 220, height: 34 });
  const rowB = createMiniNode('div', { class: 'sidebar-item', 'data-app-action-sidebar-thread-row': '1', 'data-app-action-sidebar-thread-id': 'b' }, { left: 8, top: 124, width: 220, height: 34 });
  nav.appendChild(rowA);
  nav.appendChild(rowB);
  const body = createMiniNode('body');
  const dirs = [];

  const ctx = vm.createContext({
    Math, Number, String, Object, Array, Set, Map, Boolean,
    performance: { now: () => 1000 },
    setTimeout: () => 1, clearTimeout() {},
    requestAnimationFrame: fn => { fn(); return 1; },
    cancelAnimationFrame() {},
    MutationObserver: class { observe() {} disconnect() {} },
    doc: {
      hidden: false,
      body,
      querySelector: sel => (sel === '[data-sidebar-navigation-root]' ? nav : null),
      querySelectorAll: () => [],
      createElement: tag => createMiniNode(tag),
    },
    win: { innerHeight: 900 },
    disposed: false,
    config: { enabled: true, reduceCodexMotion: false },
    palette: () => 'obsidian',
    moving: () => true,
    motion: () => 'ultra',
    perfActive: () => false,
    reducedQuery: { matches: false },
    setAttr: (el, k, v) => (v == null ? el.removeAttribute(k) : el.setAttribute(k, v)),
    listen: (t, ev, fn) => {
      const k = (t === ctx.doc ? 'doc:' : 'win:') + ev;
      (listeners.get(k) || listeners.set(k, []).get(k)).push(fn);
    },
  });
  const mount = vm.runInContext(`${springSrc}\n${identitySrc}\n${sidebarSrc}\nmountSidebarChoreography`, ctx);
  const ctl = mount({ isThreadRunning: () => false }, dir => dirs.push(dir));
  ctl.syncNow();

  // Press down on unselected rowB -> press dip
  for (const fn of listeners.get('doc:pointerdown') || []) fn({ target: rowB });
  assert.equal(rowB.anims.length, 1, 'pressing unselected row applies press dip');
  assert.ok(rowB.anims[0].frames[1].transform.includes('scale(0.988)'));

  // Select rowB (lower than rowA -> stage glides 'up')
  rowA.removeAttribute('data-app-action-sidebar-thread-selected');
  rowB.setAttribute('data-app-action-sidebar-thread-selected', 'true');
  ctl.syncNow();
  assert.deepEqual(dirs, ['up']);

  // Select rowA (higher than rowB -> stage glides 'down')
  rowB.removeAttribute('data-app-action-sidebar-thread-selected');
  rowA.setAttribute('data-app-action-sidebar-thread-selected', 'true');
  ctl.syncNow();
  assert.deepEqual(dirs, ['up', 'down']);
  ctl.destroy();
});

test('compiled runtime bundle includes Batch 2 stage choreography and optics CSS without data-testid selectors', () => {
  const bundle = compileRuntimeBundle();
  const css = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  assert.ok(bundle.script.includes('mountStageChoreography'));
  assert.ok(css.includes('.cp-liftoff-ring'));
  assert.ok(css.includes('[data-cp-caustic="1"]::after'));
  assert.ok(css.includes('[data-cp-fiber-pulse]::after'));
  assert.ok(bundle.script.includes('cp-liftoff-ring'));
  assert.ok(bundle.script.includes('data-cp-caustic'));
  assert.ok(bundle.script.includes('data-cp-fiber-pulse'));
  assert.ok(!bundle.script.includes('data-testid='));
});
