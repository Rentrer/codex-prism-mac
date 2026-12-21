/* Codex Prism · GPL-3.0-only
 * Unit tests for Batch 1 motion ports from RMvdesi/obsidian-prism v1.1.1:
 * - Sidebar running prism blade, spinning orbit ring & FLIP selection glide pill
 * - Prism Dock segmented control FLIP spring thumb & rail active blade glide */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { compileRuntimeBundle } from '../src/runtime/bundle-compiler.mjs';

const springSrc = fs.readFileSync(new URL('../src/runtime/optics/spring.js', import.meta.url), 'utf8');
const identitySrc = fs.readFileSync(new URL('../src/runtime/telemetry/thread-identity.js', import.meta.url), 'utf8');
const sidebarSrc = fs.readFileSync(new URL('../src/runtime/sidebar-choreography.js', import.meta.url), 'utf8');
const dockFlipSrc = fs.readFileSync(new URL('../src/runtime/dock/flip.js', import.meta.url), 'utf8');
const usageMetricsSrc = fs.readFileSync(new URL('../src/runtime/telemetry/usage-metrics.js', import.meta.url), 'utf8');
const usageStreamSrc = fs.readFileSync(new URL('../src/runtime/telemetry/usage-stream.js', import.meta.url), 'utf8');
const themeCss = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');
const dockCss = fs.readFileSync(new URL('../src/runtime/dock.css', import.meta.url), 'utf8');

function makeClassList(node) {
  const set = new Set();
  const sync = () => { node.className = [...set].join(' '); };
  return {
    add(...names) { for (const n of names) if (n) set.add(n); sync(); },
    remove(...names) { for (const n of names) set.delete(n); sync(); },
    contains(n) { return set.has(n); },
    _syncFromString(str) { set.clear(); for (const t of String(str || '').split(/\s+/).filter(Boolean)) set.add(t); },
  };
}

function makeEl(tag, { attrs = {}, rect = { left: 0, top: 0, width: 120, height: 32 }, className = '' } = {}) {
  const attrMap = new Map(Object.entries(attrs));
  const children = [];
  const animations = [];
  const style = {};
  const node = {
    tagName: tag.toUpperCase(),
    nodeType: 1,
    parentElement: null,
    scrollTop: 0,
    scrollLeft: 0,
    clientLeft: 0,
    clientTop: 0,
    isConnected: true,
    children,
    style,
    animations,
    dataset: {},
    _rect: { ...rect },
    getBoundingClientRect() { return { ...this._rect }; },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = String(v);
      }
    },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    removeAttribute(k) {
      attrMap.delete(k);
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        delete this.dataset[camel];
      }
    },
    hasAttribute(k) { return attrMap.has(k); },
    appendChild(child) {
      if (child.parentElement) {
        const idx = child.parentElement.children.indexOf(child);
        if (idx >= 0) child.parentElement.children.splice(idx, 1);
      }
      child.parentElement = this;
      child.isConnected = true;
      children.push(child);
      return child;
    },
    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
        this.parentElement = null;
      }
      this.isConnected = false;
    },
    matches(sel) {
      return sel.split(',').some(part => {
        const s = part.trim();
        if (s === '.sidebar-item') return this.classList.contains('sidebar-item');
        if (s === '.cp-row-orbit') return this.classList.contains('cp-row-orbit');
        if (s === '.cp-sidebar-glide-pill') return this.classList.contains('cp-sidebar-glide-pill');
        if (s === '.segments') return this.classList.contains('segments');
        if (s === '.segment') return this.classList.contains('segment');
        if (s === '.rail-btn') return this.classList.contains('rail-btn');
        if (s === '.rail-btn.is-active') return this.classList.contains('rail-btn') && this.classList.contains('is-active');
        if (s === '.segment[aria-pressed="true"]') return this.classList.contains('segment') && this.getAttribute('aria-pressed') === 'true';
        if (s === '.cp-seg-thumb') return this.classList.contains('cp-seg-thumb');
        if (s === '.cp-rail-needle') return this.classList.contains('cp-rail-needle');
        if (s === '.is-flip-flying') return this.classList.contains('is-flip-flying');
        if (s === '[data-sidebar-navigation-root]') return this.hasAttribute('data-sidebar-navigation-root');
        if (s === '[data-app-action-sidebar-scroll]') return this.hasAttribute('data-app-action-sidebar-scroll');
        if (s === '[aria-busy="true"]') return this.getAttribute('aria-busy') === 'true';
        if (s === '[data-thread-status="running"]') return this.getAttribute('data-thread-status') === 'running';
        if (s === 'svg.animate-spin') return this.tagName === 'SVG' && this.classList.contains('animate-spin');
        if (s === '[role="progressbar"]') return this.getAttribute('role') === 'progressbar';
        if (s === '[data-cp-row-running]') return this.hasAttribute('data-cp-row-running');
        if (s === '[data-cp-offscreen]') return this.hasAttribute('data-cp-offscreen');
        if (s === '.sidebar-item[data-app-action-sidebar-thread-row]') {
          return this.classList.contains('sidebar-item') && this.hasAttribute('data-app-action-sidebar-thread-row');
        }
        if (s === '.sidebar-item[data-app-action-sidebar-thread-id]') {
          return this.classList.contains('sidebar-item') && this.hasAttribute('data-app-action-sidebar-thread-id');
        }
        if (s === '.sidebar-item:is([aria-current="page"],[data-app-action-sidebar-thread-selected="true"])') {
          return this.classList.contains('sidebar-item') &&
            (this.getAttribute('aria-current') === 'page' || this.getAttribute('data-app-action-sidebar-thread-selected') === 'true');
        }
        return false;
      });
    },
    closest(sel) {
      for (let cur = this; cur; cur = cur.parentElement) {
        if (cur.matches?.(sel)) return cur;
      }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      const directOnly = sel.startsWith(':scope > ');
      const clean = directOnly ? sel.slice(9).trim() : sel;
      const walk = parent => {
        for (const c of parent.children) {
          if (c.matches?.(clean)) out.push(c);
          if (!directOnly) walk(c);
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    animate(keyframes, options) {
      const anim = {
        keyframes,
        options,
        cancelled: false,
        finished: false,
        onfinish: null,
        oncancel: null,
        cancel() {
          if (this.cancelled || this.finished) return;
          this.cancelled = true;
          this.oncancel?.();
        },
        finish() {
          if (this.cancelled || this.finished) return;
          this.finished = true;
          this.onfinish?.();
        },
      };
      animations.push(anim);
      return anim;
    },
  };
  node.classList = makeClassList(node);
  let _className = '';
  Object.defineProperty(node, 'className', {
    get() { return _className; },
    set(val) { _className = String(val || ''); node.classList._syncFromString(_className); },
    enumerable: true,
  });
  node.classList.add = (...names) => {
    const set = new Set(_className.split(/\s+/).filter(Boolean));
    for (const n of names) if (n) set.add(n);
    node.className = [...set].join(' ');
  };
  node.classList.remove = (...names) => {
    const set = new Set(_className.split(/\s+/).filter(Boolean));
    for (const n of names) set.delete(n);
    node.className = [...set].join(' ');
  };
  node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      node.dataset[camel] = String(v);
    }
  }
  return node;
}

test('sidebar choreography marks running rows with prism orbit and runs FLIP glide pill with cross-list guard', () => {
  const body = makeEl('body');
  const scrollA = makeEl('div', { attrs: { 'data-app-action-sidebar-scroll': '1' }, rect: { left: 0, top: 40, width: 260, height: 600 } });
  const nav = makeEl('nav', { attrs: { 'data-sidebar-navigation-root': '1' }, rect: { left: 0, top: 40, width: 260, height: 600 } });
  const listB = makeEl('div', { attrs: { 'data-app-action-sidebar-scroll': '1' }, rect: { left: 0, top: 340, width: 260, height: 300 } });

  const row1 = makeEl('button', {
    className: 'sidebar-item',
    attrs: {
      'data-app-action-sidebar-thread-row': '1',
      'data-app-action-sidebar-thread-id': 'thread-aaa',
      'data-app-action-sidebar-thread-selected': 'true',
    },
    rect: { left: 8, top: 80, width: 240, height: 34 },
  });
  const row2 = makeEl('button', {
    className: 'sidebar-item',
    attrs: {
      'data-app-action-sidebar-thread-row': '1',
      'data-app-action-sidebar-thread-id': 'thread-bbb',
      'data-app-action-sidebar-thread-selected': 'false',
    },
    rect: { left: 8, top: 120, width: 240, height: 34 },
  });
  const row3 = makeEl('button', {
    className: 'sidebar-item',
    attrs: {
      'data-app-action-sidebar-thread-row': '1',
      'data-app-action-sidebar-thread-id': 'thread-ccc',
      'data-app-action-sidebar-thread-selected': 'false',
    },
    rect: { left: 8, top: 380, width: 240, height: 34 },
  });

  body.appendChild(scrollA);
  scrollA.appendChild(nav);
  nav.appendChild(row1);
  nav.appendChild(row2);
  nav.appendChild(listB);
  listB.appendChild(row3);

  const runningSet = new Set();
  const subscribers = [];
  const usage = {
    subscribe(fn) { subscribers.push(fn); },
    isThreadRunning(id) { return Boolean(id && runningSet.has(id.scope)); },
  };
  const state = { enabled: true, motion: 'ultra', reduceCodexMotion: false, perf: false, palette: 'obsidian', reduced: false };
  const doc = {
    body,
    hidden: false,
    createElement(tag) { return makeEl(tag); },
    querySelector(sel) { return body.querySelector(sel); },
    querySelectorAll(sel) { return body.querySelectorAll(sel); },
  };
  const win = { innerHeight: 900 };
  const rafQueue = [];
  const ctx = {
    doc,
    win,
    config: {
      get enabled() { return state.enabled; },
      get reduceCodexMotion() { return state.reduceCodexMotion; },
    },
    disposed: false,
    reducedQuery: { get matches() { return state.reduced; } },
    motion: () => state.motion,
    moving: () => ['smooth', 'ultra'].includes(state.motion),
    perfActive: () => state.perf,
    palette: () => state.palette,
    setAttr(el, name, val) {
      if (val == null) el.removeAttribute(name);
      else el.setAttribute(name, String(val));
    },
    listen() {},
    terminalThreadStatus: s => s === 'idle' || s === 'systemError' || s === 'notLoaded',
    MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame(fn) { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
    performance,
  };
  const flushRaf = () => { while (rafQueue.length) rafQueue.shift()(); };

  const sidebar = vm.runInNewContext(
    `${springSrc}\n${identitySrc}\n${sidebarSrc}\nmountSidebarChoreography`,
    ctx
  )(usage);

  // Initial sync records row1 selection without launching a spurious glide pill.
  sidebar.syncNow();
  assert.equal(body.querySelectorAll('.cp-sidebar-glide-pill').length, 0);
  assert.equal(row1.getAttribute('data-cp-row-running'), null);

  // Background thread row2 starts running via usage stream.
  runningSet.add('local:thread-bbb');
  for (const fn of subscribers) fn({ method: 'turn/started', thread: { scope: 'local:thread-bbb' } });
  flushRaf();
  assert.equal(row2.getAttribute('data-cp-row-running'), '1');
  assert.ok(row2.querySelector(':scope > .cp-row-orbit'), 'running row gets spinning prism orbit');
  assert.equal(row1.getAttribute('data-cp-row-running'), null);

  // Switch selection from row1 (idle) -> row2 (running) in same list with scrollTop offset.
  scrollA.scrollTop = 20;
  row1.setAttribute('data-app-action-sidebar-thread-selected', 'false');
  row2.setAttribute('data-app-action-sidebar-thread-selected', 'true');
  sidebar.syncNow();
  const pill1 = body.querySelector('.cp-sidebar-glide-pill');
  assert.ok(pill1, 'selection switch launches FLIP glide pill');
  assert.equal(pill1.dataset.cpGlideRunning, '1', 'gliding into a running thread stamps running blade');
  assert.equal(pill1.animations.length, 1);
  assert.ok(pill1.animations[0].options.easing.startsWith('linear('), 'ultra mode uses springLinear easing');
  // row1 was at top=80 with scrollTop=0 -> adjusted top with scrollTop=20 is 60; row2 is at 120 -> dy = -60.
  assert.ok(pill1.animations[0].keyframes[0].transform.includes('-60.00px'), 'same-list scroll delta applied');
  pill1.animations[0].finish();
  assert.equal(body.querySelectorAll('.cp-sidebar-glide-pill').length, 0);

  // Switch from row2 (running) -> row3 (idle) in a DIFFERENT list container (PR #503 cross-list guard).
  listB.scrollTop = 180;
  row2.setAttribute('data-app-action-sidebar-thread-selected', 'false');
  row3.setAttribute('data-app-action-sidebar-thread-selected', 'true');
  sidebar.syncNow();
  const pill2 = body.querySelector('.cp-sidebar-glide-pill');
  assert.ok(pill2, 'cross-list switch launches glide pill');
  assert.equal(pill2.dataset.cpGlideFromRunning, '1', 'leaving a running row triggers running-blade fadeout');
  // Cross-list guard uses raw viewport top of row2 (120) -> row3 (380), dy = -260 (ignores listB.scrollTop=180).
  assert.ok(pill2.animations[0].keyframes[0].transform.includes('-260.00px'), 'cross-list guard avoids wrong scroll offset');
  pill2.animations[0].finish();

  // Completing thread-bbb removes orbit immediately without waiting for hold timer.
  runningSet.delete('local:thread-bbb');
  for (const fn of subscribers) fn({ method: 'turn/completed', thread: { scope: 'local:thread-bbb' } });
  flushRaf();
  assert.equal(row2.getAttribute('data-cp-row-running'), null);
  assert.equal(row2.querySelector(':scope > .cp-row-orbit'), null);

  // Active foreground busy state marks currently selected row3 even without usage entry.
  sidebar.setActiveBusy(true);
  flushRaf();
  assert.equal(row3.getAttribute('data-cp-row-running'), '1');
  assert.ok(row3.querySelector(':scope > .cp-row-orbit'));

  // Disabling or destroying cleans up every decoration.
  sidebar.destroy();
  assert.equal(row3.getAttribute('data-cp-row-running'), null);
  assert.equal(body.querySelectorAll('.cp-row-orbit').length, 0);
  assert.equal(body.querySelectorAll('.cp-sidebar-glide-pill').length, 0);
});

test('Dock FLIP spring thumb glides segmented controls and rail needle with interruption safety', () => {
  const panel = makeEl('section', { attrs: { 'data-active-tab': 'motion' } });
  const rail = makeEl('nav', { className: 'dock-rail', rect: { left: 360, top: 46, width: 54, height: 600 } });
  const main = makeEl('main', { className: 'dock-main', rect: { left: 0, top: 46, width: 360, height: 600 } });
  panel.appendChild(rail);
  panel.appendChild(main);

  const buildSeg = activeIdx => {
    const grp = makeEl('div', { className: 'segments', attrs: { 'data-seg-key': 'motion:off|reduced|smooth|ultra' }, rect: { left: 16, top: 100, width: 320, height: 34 } });
    ['off', 'reduced', 'smooth', 'ultra'].forEach((v, i) => {
      const btn = makeEl('button', {
        className: 'segment',
        attrs: { 'aria-pressed': String(i === activeIdx), 'data-seg-value': v },
        rect: { left: 19 + i * 78, top: 103, width: 76, height: 28 },
      });
      grp.appendChild(btn);
    });
    return grp;
  };
  const buildRail = activeIdx => {
    ['appearance', 'wallpaper', 'motion'].forEach((tab, i) => {
      const btn = makeEl('button', {
        className: 'rail-btn' + (i === activeIdx ? ' is-active' : ''),
        attrs: { 'data-tab': tab },
        rect: { left: 366, top: 58 + i * 61, width: 42, height: 52 },
      });
      rail.appendChild(btn);
    });
  };

  let motionLevel = 'ultra';
  let reduced = false;
  const doc = { createElement: tag => makeEl(tag) };
  const flip = vm.runInNewContext(
    `${springSrc}\n${dockFlipSrc}\nmountDockFlip`,
    { doc, motion: () => motionLevel, reducedQuery: { get matches() { return reduced; } } }
  )({ panel, rail, main });

  buildRail(2);
  main.appendChild(buildSeg(2));

  // Re-render moving segment from index 2 (smooth) -> index 3 (ultra).
  flip.beforeRender();
  main.children.length = 0;
  main.appendChild(buildSeg(3));
  flip.afterRender();

  const grp = main.querySelector('.segments');
  const thumb = grp.querySelector('.cp-seg-thumb');
  const activeBtn = grp.querySelector('.segment[aria-pressed="true"]');
  assert.ok(thumb, 'segmented switch mounts FLIP spring thumb');
  assert.ok(activeBtn.classList.contains('is-flip-flying'), 'target button hides static fill during flight');
  assert.equal(thumb.animations.length, 1);
  assert.ok(thumb.animations[0].options.easing.startsWith('linear('), 'ultra uses springLinear');
  assert.ok(thumb.animations[0].keyframes[0].transform.includes('-78.0px'), 'thumb translates from previous segment box');

  thumb.animations[0].finish();
  assert.equal(grp.querySelector('.cp-seg-thumb'), null, 'thumb removed after finish');
  assert.ok(!activeBtn.classList.contains('is-flip-flying'));

  // Switch active rail tab from index 2 -> index 0.
  flip.beforeRender();
  panel.setAttribute('data-active-tab', 'appearance');
  rail.children.length = 0;
  buildRail(0);
  flip.afterRender();

  const needle = rail.querySelector('.cp-rail-needle');
  assert.ok(needle, 'tab switch launches rail needle FLIP flyer');
  assert.ok(needle.animations[0].keyframes[0].transform.includes('122.0px'), 'needle travels vertically from old tab');
  needle.animations[0].finish();
  assert.equal(rail.querySelector('.cp-rail-needle'), null);

  // Motion off suppresses FLIP flyers cleanly.
  motionLevel = 'off';
  flip.beforeRender();
  main.children.length = 0;
  main.appendChild(buildSeg(0));
  flip.afterRender();
  assert.equal(main.querySelector('.cp-seg-thumb'), null);

  flip.dispose();
});

test('usage stream does not mark idle threads running on tokenUsage hydration, only on turn/started', () => {
  const listeners = new Map();
  const win = { location: { origin: 'app://-' } };
  const doc = { hidden: false, querySelector() { return null; } };
  const ctx = {
    win,
    doc,
    config: { enabled: true, taskIsland: false },
    disposed: false,
    listen(target, ev, fn) { listeners.set(ev, fn); },
    setTimeout,
    clearTimeout,
    Date,
    performance,
  };
  const usage = vm.runInNewContext(
    `${identitySrc}\n${usageMetricsSrc}\n${usageStreamSrc}\ncreateUsageStream()`,
    ctx
  );
  usage.subscribe(() => {});
  const emit = data => listeners.get('message')?.({ source: win, origin: 'app://-', data });
  const id = { id: 'hist-1', host: 'local', scope: 'local:hist-1', provisional: false };

  // Historical hydration emits tokenUsage without turn/started -> must remain NOT running.
  emit({
    type: 'mcp-notification',
    method: 'thread/tokenUsage/updated',
    params: { threadId: 'hist-1', turnId: 'turn-old', tokenUsage: { total: { totalTokens: 5000 } } },
  });
  assert.equal(usage.isThreadRunning(id), false, 'tokenUsage hydration must not mark thread running');

  // Active status hydration alone must not mark thread running either.
  emit({
    type: 'mcp-notification',
    method: 'thread/status/changed',
    params: { threadId: 'hist-1', status: { type: 'active' } },
  });
  assert.equal(usage.isThreadRunning(id), false, 'status=active alone must not spin idle rows');

  // Real turn/started marks thread running; turn/completed clears it immediately.
  emit({
    type: 'mcp-notification',
    method: 'turn/started',
    params: { threadId: 'hist-1', turnId: 'turn-live', turn: { id: 'turn-live' } },
  });
  assert.equal(usage.isThreadRunning(id), true);

  emit({
    type: 'mcp-notification',
    method: 'turn/completed',
    params: { threadId: 'hist-1', turnId: 'turn-live', turn: { id: 'turn-live', status: 'completed' } },
  });
  assert.equal(usage.isThreadRunning(id), false);
});

test('compiled bundle and CSS ship running sidebar tokens, glide pill and Dock FLIP styles', () => {
  const bundle = compileRuntimeBundle();
  assert.ok(bundle.script.includes('mountSidebarChoreography'));
  assert.ok(bundle.script.includes('mountDockFlip'));
  for (const token of ['--cp-run-blade', '--cp-run-ring', '--cp-run-core', '--cp-run-star', '--cp-run-wash', '.cp-row-orbit', '.cp-sidebar-glide-pill']) {
    assert.ok(themeCss.includes(token), `theme-styles.css missing ${token}`);
  }
  for (const rule of ['.cp-seg-thumb', '.cp-rail-needle', '.is-flip-flying']) {
    assert.ok(dockCss.includes(rule), `dock.css missing ${rule}`);
  }
});
