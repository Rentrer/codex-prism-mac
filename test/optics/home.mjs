/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createHomeStatsReader, parseRolloutUsage } from '../../src/daemon/codex-home-stats.mjs';
import { conversationParts, homeParts, vialParts } from '../../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './fixture.mjs';

test('home stats reader aggregates rollout deltas, billable tokens, cache and subagent metadata without leaking prompts', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-home-stats-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const codexDir = path.join(home, '.codex');
  const sessDir = path.join(codexDir, 'sessions', '2026', '12', '15');
  const archDir = path.join(codexDir, 'archived_sessions');
  fs.mkdirSync(sessDir, { recursive: true });
  fs.mkdirSync(archDir, { recursive: true });

  const tidMain = '01a22bbe-92bf-7ab2-a7cf-53ba83e7cca7';
  const tidSub = '01a277b4-7206-76c0-952d-d64d8e0120c8';
  const rolloutMain = path.join(sessDir, `rollout-2026-12-15T10-00-00-${tidMain}.jsonl`);
  const rolloutSub = path.join(archDir, `rollout-2026-12-15T11-00-00-${tidSub}.jsonl`);

  fs.writeFileSync(rolloutMain, [
    JSON.stringify({ timestamp: '2026-12-15T04:00:00.000Z', type: 'session_meta', payload: { cwd: '/tmp/my-project' } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:01.000Z', type: 'turn_context', payload: { model: 'gpt-6.3-astra' } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:02.000Z', type: 'response_item', payload: { type: 'message', role: 'user', content: 'PRIVATE_PROMPT_SECRET' } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 500, total_tokens: 10500 } } } }),
    // Duplicate snapshot should not double count
    JSON.stringify({ timestamp: '2026-12-15T04:00:06.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 500, total_tokens: 10500 } } } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:10.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 15000, cached_input_tokens: 12000, output_tokens: 1000, total_tokens: 16000 } } } }),
  ].join('\n'));

  fs.writeFileSync(rolloutSub, [
    JSON.stringify({ timestamp: '2026-12-15T05:00:00.000Z', type: 'session_meta', payload: { cwd: '/tmp/my-project', parent_thread_id: tidMain } }),
    JSON.stringify({ timestamp: '2026-12-15T05:00:01.000Z', type: 'turn_context', payload: { model: 'gpt-6.2-sol' } }),
    JSON.stringify({ timestamp: '2026-12-15T05:00:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 4000, cached_input_tokens: 2000, output_tokens: 200, total_tokens: 4200 } } } }),
  ].join('\n'));

  const parsed = parseRolloutUsage(fs.readFileSync(rolloutMain, 'utf8'));
  const day = Object.values(parsed.days)[0];
  assert.equal(day.t, 16000);
  assert.equal(day.i, 15000);
  assert.equal(day.c, 12000);
  assert.equal(day.o, 1000);
  assert.equal(day.b, 4000); // (15000 - 12000) + 1000
  assert.deepEqual(day.ms['gpt-6.3-astra'], [16000, 4000, 15000, 12000, 1000]);

  const reader = createHomeStatsReader({ homeDir: home });
  const pending = reader.refresh({ force: true });
  assert.equal(reader.refresh({force:true}),pending);
  const snap = await pending;
  assert.equal(snap.records.length, 2);
  assert.equal(snap.records.filter(r => r.archived).length, 1);
  assert.equal(snap.records.filter(r => r.subagent).length, 1);
  assert.equal(snap.records.every(r => r.project === 'my-project'), true);
  assert.equal(JSON.stringify(snap).includes('PRIVATE_PROMPT_SECRET'), false);
  assert.equal(JSON.stringify(snap).includes('/tmp/my-project'), false);
  assert.equal(fs.existsSync(path.join(home, '.codex-prism', 'home-stats-cache.json')), true);
});

test('home studio mounts only on Home, switches Overview/Models/Quotas tabs and unmounts in thread view', () => {
  const src = runtimeParts(homeParts);
  const hostCalls = [];
  const makeEl = (tag = 'div') => {
    const attrs = new Map(), styleMap = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', value: '', hidden: false, disabled: false, isConnected: true,
      clientWidth: 700, offsetLeft: 20, offsetTop: 40, offsetHeight: 12,
      children: [], parentElement: null, nextSibling: null,
      get childElementCount() { return el.children.length; },
      style: {
        setProperty(k, v) { styleMap.set(k, String(v)); },
        removeProperty(k) { styleMap.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) {
        for (const n of nodes) {
          if (n && typeof n === 'object') {
            n.parentElement = el; n.isConnected = true; el.children.push(n);
          }
        }
      },
      replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
      insertBefore(n, ref) {
        n.parentElement = el; n.isConnected = true;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, n); else el.children.push(n);
        n.nextSibling = ref || null;
      },
      remove() {
        el.isConnected = false;
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
        }
      },
      addEventListener() {}, removeEventListener() {},
      closest() { return null; },
    };
    return el;
  };
  const pageContainer = makeEl('div');
  const composerRoot = makeEl('div');
  pageContainer.append(composerRoot);
  const composer = makeEl('div');
  composer.closest = sel => sel === '[data-codex-composer-root]' ? composerRoot : null;
  const de = makeEl('html');
  de.lang = 'zh-CN';
  const doc = {
    createElement: tag => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
  };
  const ctx = vm.createContext({
    win: {}, doc, de,
    config: { enabled: true, homeStudio: true, language: 'zh-CN', mascot: { enabled: true } },
    disposed: false,
    listen() {},
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (zh, _en) => zh,
    mode: () => 'dark', palette: () => 'obsidian',
    sendHost: p => { hostCalls.push(p); return true; },
    setTimeout, clearTimeout,
  });
  vm.runInContext(src, ctx);
  const studio = vm.runInContext('mountHomeStudio()', ctx);
  studio.update({ box: composer, home: true });
  assert.equal(hostCalls.some(c => c.type === 'requestHomeStats'), true);
  assert.equal(pageContainer.children[0].getAttribute('id'), 'codex-prism-home-studio-seat');
  assert.equal(pageContainer.children[0].getAttribute('data-mascot-clear'), '1');

  const today = new Date();
  const fmtD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayKey = fmtD(today);
  const prevDay = new Date(today);
  prevDay.setDate(prevDay.getDate() - 1);
  const prevKey = fmtD(prevDay);
  let rimSyncs = 0;
  const studio2 = vm.runInContext('mountHomeStudio(() => { rimSyncs += 1; })', Object.assign(ctx, { rimSyncs: 0 }));
  studio.destroy();
  studio2.update({ box: composer, home: true });
  assert.ok(ctx.rimSyncs >= 1, 'mounting home studio should notify Prism Rim');
  assert.equal(pageContainer.children[0].children[0].getAttribute('data-codex-prism-prism-box'), '1');
  assert.equal(pageContainer.children[0].children[0].getAttribute('data-codex-prism-prism-mirror'), '1');

  studio2.setStats({
    sig: 's1',
    modelNames: { 'gpt-6.3-astra': 'GPT-6.3-Astra', 'gpt-6.2-sol': 'GPT-6.2-Sol' },
    rateLimits: { planType: 'plus', primary: { remainingPercent: 84, windowMinutes: 300, resetsAt: Date.now() + 3600000 } },
    records: [{
      id: 'r1', archived: false, subagent: false, project: 'demo', model: 'gpt-6.3-astra', messages: 12, updatedMs: Date.now(),
      days: {
        [dayKey]: {
          t: 160000, b: 32000, i: 150000, c: 128000, o: 10000, m: 12,
          ms: { 'gpt-6.3-astra': [160000, 32000, 150000, 128000, 10000] },
        },
        [prevKey]: {
          t: 16000, b: 4000, i: 15000, c: 12000, o: 1000, m: 2,
          ms: { 'gpt-6.2-sol': [16000, 4000, 15000, 12000, 1000] },
        },
      },
    }],
  });

  const walk = (node, fn) => {
    fn(node);
    for (const c of node.children || []) walk(c, fn);
  };
  const collectText = (node, out = []) => {
    walk(node, (n) => { if (n.textContent) out.push(n.textContent); });
    return out;
  };
  const seatEl = pageContainer.children[0];
  const overviewText = collectText(seatEl).join(' ');
  assert.match(overviewText, /176K/);
  assert.match(overviewText, /GPT-6\.3-Astra/);

  // Heatmap uses 181-day Sunday-aligned grid and linear peak-ratio 5 levels (10% of peak -> level 1, peak -> level 5)
  const cells = [];
  walk(seatEl, (n) => { if (n.className === 'cp-hs-cell') cells.push(n); });
  assert.ok(cells.length >= 182 && cells.length <= 189, `expected 182..189 cells, got ${cells.length}`);
  assert.equal(cells[cells.length - 1].getAttribute('data-level'), '5');
  assert.equal(cells[cells.length - 2].getAttribute('data-level'), '1');

  // Billable pill switch updates KPI label & billable token total (32K + 4K = 36K)
  let billableBtn = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-metric-mode') === 'billable') billableBtn = n; });
  assert.ok(billableBtn, 'billable pill button should exist');
  billableBtn.onclick();
  const billableText = collectText(seatEl).join(' ');
  assert.match(billableText, /计费 Token/);
  assert.match(billableText, /36K/);

  // Expand two-column toggle mounts side quotas rail
  let expBtn = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-cp-hs-expand') === '1') expBtn = n; });
  assert.ok(expBtn, 'expand toggle button should exist');
  expBtn.onclick();
  assert.equal(seatEl.getAttribute('data-expanded'), '1');
  let hasSide = false;
  walk(seatEl, (n) => { if (n.className === 'cp-hs-side') hasSide = true; });
  assert.equal(hasSide, true, 'expanded overview must render right Live Quotas rail');

  // Models tab renders split (入 · 出 · 缓存) and supports in-place click-to-focus highlight
  let modelsTab = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-tab') === 'models') modelsTab = n; });
  modelsTab.onclick();
  const modelsText = collectText(seatEl).join(' ');
  assert.match(modelsText, /入/);
  assert.match(modelsText, /出/);
  assert.match(modelsText, /缓存/);
  let modelWrap = null, firstModelRow = null;
  walk(seatEl, (n) => {
    if (n.className === 'cp-hs-models-wrap') modelWrap = n;
    if (!firstModelRow && n.className === 'cp-hs-model-row') firstModelRow = n;
  });
  assert.ok(modelWrap && firstModelRow);
  firstModelRow.onclick({ stopPropagation() {} });
  assert.equal(modelWrap.getAttribute('data-has-focus'), '1');
  assert.equal(firstModelRow.getAttribute('data-focus'), 'active');

  // Quotas tab renders 5h window
  let quotasTab = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-tab') === 'quotas') quotasTab = n; });
  quotasTab.onclick();
  assert.match(collectText(seatEl).join(' '), /84%/);

  // Leaving home unmounts seat cleanly
  studio2.update({ box: composer, home: false });
  assert.equal(pageContainer.children.length, 1);
  assert.equal(pageContainer.children[0], composerRoot);
  studio2.destroy();
});

test('conversation scan keeps active home composer when Home Studio pushes it below a short viewport', () => {
  const convSrc = runtimeParts(conversationParts);
  assert.match(convSrc, /const visible = inViewport\.length \? inViewport : activeCandidates;/);
  assert.match(convSrc, /el\.classList\.contains\('cp-home-panel'\)/);

  // Verify isHomeComposer rejects Dot messaging / non-home rail surfaces while accepting Home
  const { isHomeComposer } = vm.runInNewContext(convSrc+'; createSurfaceResolver()');

  const makeBox = ({ matches = {}, attrs = {} } = {}) => ({
    closest(sel) {
      for (const [k, v] of Object.entries(matches)) {
        if (sel.includes(k)) return v;
      }
      for (const [k, v] of Object.entries(attrs)) {
        if (sel === `[${k}]`) return { getAttribute: () => v };
      }
      return null;
    },
  });

  // Real Home composer (with placement="home")
  assert.equal(isHomeComposer(makeBox({ attrs: { 'data-composer-placement': 'home' } })), true);
  // Real Home composer (via group/home-composer-layout without placement attribute)
  assert.equal(isHomeComposer(makeBox({ matches: { 'group/home-composer-layout': {} } })), true);
  // Thread composer
  assert.equal(isHomeComposer(makeBox({ matches: { 'data-composer-placement="thread"': {} } })), false);
  // Dot messaging composer (messaging-root + data-rail-home-surface="other", no placement)
  assert.equal(isHomeComposer(makeBox({ matches: { '.messaging-root': {} }, attrs: { 'data-rail-home-surface': 'other' } })), false);
  // Non-home rail surface even without messaging-root
  assert.equal(isHomeComposer(makeBox({ attrs: { 'data-rail-home-surface': 'other' } })), false);
  // Generic standalone composer without home markers must not mount Home Studio
  assert.equal(isHomeComposer(makeBox()), false);

  // Verify context-vial skips Dot messaging / single-line composers as well as Home
  const createBar = vm.runInNewContext(runtimeParts(vialParts)+'; createVialInlineBar');
  const makeCheck = isHome => createBar({}, {}, { isHome }, {}).isNonThreadComposer;
  const check = makeCheck(false);
  const makeVialBox = ({ layout = 'multiline', matches = {}, attrs = {} } = {}) => ({
    getAttribute(k) { return k === 'data-composer-layout' ? layout : null; },
    closest(sel) {
      for (const [k, v] of Object.entries(matches)) if (sel.includes(k)) return v;
      for (const [k, v] of Object.entries(attrs)) if (sel === `[${k}]`) return { getAttribute: () => v };
      return null;
    },
  });
  assert.equal(check(makeVialBox()), false);
  assert.equal(check(makeVialBox({ matches: { 'data-composer-placement="thread"': {} }, attrs: { 'data-rail-home-surface': 'local-thread' } })), false);
  assert.equal(check(makeVialBox({ layout: 'single-line' })), true);
  assert.equal(check(makeVialBox({ matches: { '.messaging-root': {} } })), true);
  assert.equal(check(makeVialBox({ attrs: { 'data-rail-home-surface': 'other' } })), true);
  assert.equal(makeCheck(true)(makeVialBox()), true);
});

test('home studio adapts height via CSS custom property and compact mode without scrolling host page or rebuilding DOM', () => {
  const css = fs.readFileSync(new URL('../../src/runtime/home-studio.css', import.meta.url), 'utf8');
  assert.equal(/\[data-cp-hs-host="1"\][^}]*overflow-y\s*:\s*auto/.test(css), false, 'host page must not become a scrolling page');
  assert.equal(/--hs-mono:\s*var\(--codex-prism-code-font,/.test(css), false, 'must not unconditionally use --codex-prism-code-font when it defaults to literal "default"');
  assert.equal(/font:\s*[^;]*\binherit\b/.test(css), false, 'CSS font shorthand must never contain inherit keyword');
  assert.match(css, /\[data-cp-hs-layout="1"\][\s\S]*overflow:\s*hidden !important;/);
  assert.match(css, /#codex-prism-home-studio-seat[\s\S]*flex:\s*0 1 auto;[\s\S]*min-height:\s*0;[\s\S]*max-height:\s*var\(--hs-max-h,\s*none\);/);
  assert.match(css, /\.cp-hs-body[\s\S]*overflow-y:\s*auto;/);

  const src = runtimeParts(homeParts);
  const resizeListeners = [];
  const makeEl = (tag = 'div', height = 0) => {
    const attrs = new Map(), styleMap = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', value: '', hidden: false, disabled: false, isConnected: true,
      children: [], parentElement: null, nextSibling: null,
      get childElementCount() { return el.children.length; },
      getBoundingClientRect: () => ({ width: 700, height, top: 0, bottom: height }),
      style: {
        setProperty(k, v) { styleMap.set(k, String(v)); },
        getPropertyValue(k) { return styleMap.get(k) || ''; },
        removeProperty(k) { styleMap.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) {
        for (const n of nodes) {
          if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); }
        }
      },
      replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
      insertBefore(n, ref) {
        n.parentElement = el; n.isConnected = true;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, n); else el.children.push(n);
        n.nextSibling = ref || null;
      },
      remove() {
        el.isConnected = false;
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
        }
      },
      addEventListener() {}, removeEventListener() {},
      closest() { return null; },
    };
    return el;
  };

  let paneHeight = 900;
  const pane = makeEl('main', paneHeight);
  pane.getBoundingClientRect = () => ({ width: 800, height: paneHeight, top: 0, bottom: paneHeight });
  const greeting = makeEl('div', 120);
  greeting.textContent = 'Hello';
  const composerRoot = makeEl('div', 140);
  composerRoot.textContent = 'Composer';
  pane.append(greeting, composerRoot);
  const composer = makeEl('div', 140);
  composer.closest = (sel) => sel === '[data-codex-composer-root]' ? composerRoot : sel.includes('main') ? pane : null;

  const de = makeEl('html');
  de.lang = 'zh-CN';
  const doc = { createElement: (t) => makeEl(t), createElementNS: (_ns, t) => makeEl(t) };
  const win = { innerHeight: 946 };
  const ctx = vm.createContext({
    win, doc, de,
    config: { enabled: true, homeStudio: true, language: 'zh-CN', mascot: { enabled: true } },
    disposed: false,
    listen(_t, ev, fn) { if (ev === 'resize') resizeListeners.push(fn); },
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (zh) => zh,
    mode: () => 'dark', palette: () => 'obsidian',
    sendHost: () => true,
    setTimeout, clearTimeout,
  });
  vm.runInContext(src, ctx);
  const studio = vm.runInContext('mountHomeStudio()', ctx);
  studio.update({ box: composer, home: true });

  const seatEl = pane.children[1];
  const bodyEl = seatEl.children[0].children[0];
  let rebuilds = 0;
  const origReplace = bodyEl.replaceChildren.bind(bodyEl);
  bodyEl.replaceChildren = (...args) => { rebuilds += 1; return origReplace(...args); };

  // Tall window: normal spacing, generous --hs-max-h
  assert.equal(seatEl.getAttribute('data-compact'), null);
  assert.ok(parseInt(seatEl.style.getPropertyValue('--hs-max-h'), 10) >= 500);

  // Shrink window to 560px: enters compact mode, shrinks --hs-max-h cleanly, ZERO DOM rebuilds!
  paneHeight = 560;
  win.innerHeight = 606;
  for (const fn of resizeListeners) fn();
  assert.equal(seatEl.getAttribute('data-compact'), '1');
  const shrunkMaxH = parseInt(seatEl.style.getPropertyValue('--hs-max-h'), 10);
  assert.ok(shrunkMaxH >= 132 && shrunkMaxH <= 270, `expected shrunk --hs-max-h in 132..270, got ${shrunkMaxH}`);
  assert.equal(rebuilds, 0, 'resizing window must never rebuild Home Studio DOM');
  studio.destroy();

  // Codex home-composer-layout + ComposerRegion mode mounts seat between Greeting and ComposerRegion
  const layout = makeEl('div', 820);
  let layoutH = 820;
  layout.getBoundingClientRect = () => ({ width: 900, height: layoutH, top: 46, bottom: 46 + layoutH });
  const contentsWrap = makeEl('div', 0);
  const greetingRegion = makeEl('div', 0);
  const composerRegion = makeEl('div', 150);
  contentsWrap.append(greetingRegion, composerRegion);
  layout.append(contentsWrap);
  const homeComposer = makeEl('div', 140);
  homeComposer.closest = (sel) => {
    if (sel.includes('group/home-composer-layout')) return layout;
    if (sel.includes('ComposerRegion-')) return composerRegion;
    if (sel === '[data-codex-composer-root]') return composerRoot;
    return null;
  };
  const studioLayout = vm.runInContext('mountHomeStudio()', ctx);
  studioLayout.update({ box: homeComposer, home: true });
  assert.equal(layout.getAttribute('data-cp-hs-layout'), '1');
  assert.equal(contentsWrap.children[1].getAttribute('id'), 'codex-prism-home-studio-seat');
  assert.equal(contentsWrap.children[2], composerRegion);
  assert.equal(contentsWrap.children[1].getAttribute('data-compact'), null);
  layoutH = 540;
  for (const fn of resizeListeners) fn();
  assert.equal(contentsWrap.children[1].getAttribute('data-compact'), '1');
  studioLayout.update({ box: homeComposer, home: false });
  assert.equal(layout.getAttribute('data-cp-hs-layout'), null);
  studioLayout.destroy();
});

test('Home Studio heatmap day drilldown records local hourly buckets and renders 24h breakdown + main/subagent split', () => {
  const now = new Date();
  now.setHours(14, 15, 0, 0);
  const ts14 = now.toISOString();
  const later = new Date(now.getTime());
  later.setHours(15, 30, 0, 0);
  const ts15 = later.toISOString();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayKey = `${y}-${m}-${d}`;
  const yest = new Date(now.getTime() - 86_400_000);
  const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;

  // 1) Backend parseRolloutUsage populates sparse local hourly buckets [total, billable]
  const lines = [
    JSON.stringify({ timestamp: ts14, type: 'turn_context', payload: { model: 'gpt-6.3-astra', cwd: '/tmp/demo' } }),
    JSON.stringify({ timestamp: ts14, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 2000, total_tokens: 12000 } } } }),
    JSON.stringify({ timestamp: ts15, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 30000, cached_input_tokens: 20000, output_tokens: 6000, total_tokens: 36000 } } } }),
  ].join('\n');
  const parsed = parseRolloutUsage(lines, now.getTime());
  assert.deepEqual(parsed.days[todayKey].h['14'], [12000, 4000]);
  assert.deepEqual(parsed.days[todayKey].h['15'], [24000, 12000]);

  // 2) Frontend Home Studio clicking a heatmap cell opens drilldown with 24h bars + main/subagent split
  const src = runtimeParts(homeParts);
  const makeEl = (tag) => {
    const attrs = new Map(), children = [], listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      children,
      dataset: {},
      style: { setProperty() {}, removeProperty() {} },
      isConnected: true,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) { for (const n of nodes) { if (!n) continue; n.parentElement = el; children.push(n); } },
      insertBefore(n, ref) {
        n.parentElement = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, n);
        else children.push(n);
      },
      replaceChildren(...nodes) { children.length = 0; el.append(...nodes); },
      remove() {
        const p = el.parentElement;
        if (p) { const i = p.children.indexOf(el); if (i >= 0) p.children.splice(i, 1); }
        el.isConnected = false;
      },
      closest(sel) {
        if (sel.includes('data-codex-composer-root') && attrs.has('data-codex-composer-root')) return el;
        return el.parentElement?.closest?.(sel) || null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      dispatch(type, ev = {}) {
        for (const fn of [...(listeners.get(type) || [])]) fn(ev);
      },
    };
    Object.defineProperty(el, 'childElementCount', { get: () => children.length });
    return el;
  };
  const rootWrap = makeEl('div');
  const composerRoot = makeEl('div');
  composerRoot.setAttribute('data-codex-composer-root', '1');
  const composer = makeEl('div');
  composerRoot.append(composer);
  rootWrap.append(composerRoot);

  const winListeners = new Map();
  const mockWin = {
    innerHeight: 900,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener(t, fn) { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener() {},
  };
  const doc = {
    createElement: makeEl,
    createElementNS: (_, tag) => makeEl(tag),
    documentElement: makeEl('html'),
  };
  const ctx = vm.createContext({
    win: mockWin,
    doc,
    de: doc.documentElement,
    config: { enabled: true, homeStudio: true, language: 'zh', accent: 'follow', mascot: { enabled: false }, performanceMode: false, motionLevel: 'smooth' },
    disposed: false,
    setAttr(el, k, v) { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    mode: () => 'dark',
    palette: () => 'obsidian',
    text: (zh) => zh,
    sendHost() {},
    listen(t, ev, fn) { t.addEventListener?.(ev, fn); },
    setTimeout, clearTimeout, Math, Date, Number, String, Array, Object, Map, Set, Boolean, RegExp,
  });
  vm.runInContext(src, ctx);
  const studio = vm.runInContext('mountHomeStudio()', ctx);
  studio.update({ box: composer, home: true });
  studio.setStats({
    sig: 'drilldown-1',
    modelNames: { 'gpt-6.3-astra': 'GPT-6.3-Astra' },
    records: [
      {
        id: 'main-1', archived: false, subagent: false, project: 'demo', model: 'gpt-6.3-astra', messages: 6, updatedMs: now.getTime(),
        days: {
          [todayKey]: { t: 80000, b: 20000, i: 70000, c: 60000, o: 10000, m: 6, ms: { 'gpt-6.3-astra': [80000, 20000, 70000, 60000, 10000] }, h: { '14': [30000, 8000], '15': [50000, 12000] } },
          [yestKey]: { t: 20000, b: 5000, i: 18000, c: 15000, o: 2000, m: 2, ms: { 'gpt-6.3-astra': [20000, 5000, 18000, 15000, 2000] }, h: { '10': [20000, 5000] } },
        },
      },
      {
        id: 'sub-1', archived: false, subagent: true, project: 'demo', model: 'gpt-6.3-astra', messages: 2, updatedMs: now.getTime(),
        days: {
          [todayKey]: { t: 20000, b: 10000, i: 15000, c: 10000, o: 5000, m: 2, ms: { 'gpt-6.3-astra': [20000, 10000, 15000, 10000, 5000] }, h: { '15': [20000, 10000] } },
        },
      },
    ],
  });

  const walk = (node, fn) => { fn(node); for (const c of node.children || []) walk(c, fn); };
  const findAll = (root, pred) => { const out = []; walk(root, (n) => { if (pred(n)) out.push(n); }); return out; };
  const allText = (root) => findAll(root, (n) => Boolean(n.textContent)).map((n) => n.textContent).join(' ');

  const seatEl = rootWrap.children[0];
  const todayCell = findAll(seatEl, (n) => n.className === 'cp-hs-cell' && n.getAttribute('data-date') === todayKey)[0];
  assert.ok(todayCell, 'today heatmap cell must exist with data-date');
  todayCell.onclick();

  const dayCard = findAll(seatEl, (n) => n.getAttribute('data-day-drilldown') === todayKey)[0];
  assert.ok(dayCard, 'clicking heatmap cell must render daily drilldown panel');
  const hrCols = findAll(dayCard, (n) => n.className === 'cp-hs-hr-col');
  assert.equal(hrCols.length, 24, 'hourly chart must render 24 hour columns');
  const peakCol = hrCols.find((n) => n.getAttribute('data-peak') === '1');
  assert.equal(peakCol?.getAttribute('data-hour'), '15', '15:00 should be peak hour (50K main + 20K sub = 70K)');

  const cardText = allText(dayCard);
  assert.match(cardText, /最忙 15:00 · 70K/);
  assert.match(cardText, /主会话.*80K \(80%\)/);
  assert.match(cardText, /子代理.*20K \(20%\)/);

  // Prev active day jumps to yesterday
  const prevBtn = findAll(dayCard, (n) => n.getAttribute('data-day-prev') === yestKey)[0];
  assert.ok(prevBtn, 'prev active day button should target yesterday');
  prevBtn.onclick();
  assert.ok(findAll(seatEl, (n) => n.getAttribute('data-day-drilldown') === yestKey).length === 1);

  // Close button collapses drilldown
  const closeBtn = findAll(seatEl, (n) => n.getAttribute('data-day-close') === '1')[0];
  closeBtn.onclick();
  assert.equal(findAll(seatEl, (n) => n.hasAttribute('data-day-drilldown')).length, 0);
  studio.destroy();
});

test('home aggregation resolves stale filters without mutation and caches the effective selection', () => {
  const create = vm.runInNewContext(runtimeParts(homeParts) + '\ncreateHomeAggregate', {
    config: { language: 'en' }, de: { lang: 'en' },
  });
  const model = create({ fmtInt: String, dayKeyFromDate: date => date.toISOString().slice(0, 10) });
  const snapshot = Object.freeze({ records: Object.freeze([]) });
  const filters = Object.freeze({ activeProject: 'gone', selectedDay: '1999-01-01', heatDays: 7 });
  const result = model.aggregate(snapshot, filters);
  assert.equal(result.activeProject, 'all');
  assert.equal(result.selectedDay, '');
  const effective = { ...filters, activeProject: 'all', selectedDay: '' };
  assert.equal(model.aggregate(snapshot, effective).data, result.data);
  model.invalidate();
  assert.notEqual(model.aggregate(snapshot, effective).data, result.data);
});
