/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createDefaultConfig } from '../../src/config/schema.mjs';
import { dockParts } from '../../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './fixture.mjs';

test('18-entry interaction codex UI renders 4 pet cards, masks secret entry until discovered, and filters by pet', () => {
  const bondSrc = fs.readFileSync(new URL('../../src/runtime/optics/bond.js', import.meta.url), 'utf8');
  const viewsSrc = runtimeParts(dockParts);

  const makeEl = (tag, cls, ...kids) => {
    const attrs = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      className: cls || '',
      children: [],
      textContent: '',
      dataset: {},
      style: {},
      parentNode: null,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') {
            node.textContent += String(it);
          } else {
            it.parentNode = node;
            node.children.push(it);
          }
        }
      },
      replaceWith(next) {
        if (!node.parentNode) return;
        const i = node.parentNode.children.indexOf(node);
        if (i >= 0) {
          next.parentNode = node.parentNode;
          node.parentNode.children[i] = next;
        }
      },
    };
    node.append(...kids);
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };

  let snap = {
    v: 1,
    pets: { clawd: { xp: 45 }, cat: { xp: 10 }, dragon: { xp: 0 }, whale: { xp: 360 } },
    codex: { poke: { n: 3, p: ['clawd', 'cat'] } },
  };
  const ctx = vm.createContext({
    doc: { createElement: (t) => makeEl(t) },
    win: {},
    setAttr: (n, k, v) => { if (v != null) n.setAttribute(k, v); },
    text: (zh) => zh,
    mascot: { bond: () => snap },
    config: { mascot: { species: 'cat', group: 'solo', customTeam: false, lineup: [] } },
    navigator: { platform: 'MacIntel', userAgent: '' },
    window: {}, document: {}, Object, Array, Set, Map, Number, Math, String, Boolean,
  });
  vm.runInContext(bondSrc + '\n' + viewsSrc, ctx);

  const host = makeEl('div', 'host');
  const ui = { codexExpanded: false, codexPet: null };
  host.append(vm.runInContext('bondPanel', ctx)(ui));

  // Compact view: 4 pet cards + 18 compact chips with secret chroma_cat masked as ???
  const petCards = findAll(host, n => Boolean(n.dataset?.codexPet));
  assert.equal(petCards.length, 4);
  const whaleLv = findAll(petCards[3], n => n.className === 'bond-pet-lv')[0];
  assert.equal(whaleLv.textContent, 'Lv.5');
  const secretCompact = findAll(host, n => n.dataset?.codexEntry === 'chroma_cat')[0];
  assert.equal(secretCompact.textContent, '???');

  // Clicking expand shows all 3 categories and 18 entries
  const expandBtn = findAll(host, n => n.dataset?.codexToggle === '1')[0];
  expandBtn.onclick();
  assert.equal(ui.codexExpanded, true);
  assert.equal(findAll(host, n => Boolean(n.dataset?.codexCat)).length, 3);
  assert.equal(findAll(host, n => Boolean(n.dataset?.codexEntry)).length, 18);

  // Clicking Clawd pet card filters out cat-only chroma_cat (17 entries)
  const clawdCard = findAll(host, n => n.dataset?.codexPet === 'clawd')[0];
  clawdCard.onclick();
  assert.equal(ui.codexPet, 'clawd');
  assert.equal(findAll(host, n => Boolean(n.dataset?.codexEntry)).length, 17);

  // Discovering chroma_cat on cat reveals its title when viewing cat
  snap = { ...snap, codex: { ...snap.codex, chroma_cat: { n: 1, p: ['cat'] } } };
  const catCard = findAll(host, n => n.dataset?.codexPet === 'cat')[0];
  catCard.onclick();
  const revealed = findAll(host, n => n.dataset?.codexEntry === 'chroma_cat')[0];
  assert.equal(revealed.dataset.discovered, '1');
  const titleEl = findAll(revealed, n => n.className === 'bond-entry-title')[0];
  assert.equal(titleEl.textContent, '七彩星虹猫');
});

test('beta.5 dual-layer Prism/Aura bubbles, Live Optical Specimen, and Ultra/Focus/Eco scene presets', () => {
  const css = fs.readFileSync(new URL('../../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('--cp-va-prism-hrim'));
  assert.ok(css.includes('--cp-va-aura-fill'));
  assert.ok(css.includes('mask:linear-gradient(#000 0 0) content-box exclude'));

  const viewsSrc = runtimeParts(dockParts);
  const makeEl = (tag) => {
    const attrs = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      textContent: '',
      dataset: {},
      style: { props: Object.create(null), setProperty(k, v) { this.props[k] = String(v); } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') node.textContent += String(it);
          else node.children.push(it);
        }
      },
    };
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };
  const patches = [];
  const toasts = [];
  const cfg = createDefaultConfig();
  const ctx = vm.createContext({
    doc: { createElement: makeEl },
    win: {},
    setAttr: (n, k, v) => { if (v != null) n.setAttribute(k, v); },
    text: (zh) => zh,
    mode: () => 'dark',
    palette: () => 'obsidian',
    colors: { colors: null },
    config: cfg,
    patchConfig: (p) => patches.push(p),
    batteryGuard: { isSaving: () => false },
    navigator: { platform: 'MacIntel', userAgent: '' },
    window: {}, document: {}, Object, Array, Set, Map, Number, Math, String, Boolean,
  });
  vm.runInContext(viewsSrc, ctx);
  const cardNode = vm.runInContext('opticalSpecimenCard', ctx)({ toast: (m) => toasts.push(m) });
  const spec = findAll(cardNode, n => n.dataset?.specimen === '1')[0];
  assert.ok(spec);
  assert.equal(spec.dataset.skin, 'obsidian');
  assert.equal(spec.style.props['--spec-radius'], '5px');
  const presetBtns = findAll(cardNode, n => Boolean(n.dataset?.scenePreset));
  assert.equal(presetBtns.length, 3);
  presetBtns[2].onclick(); // Eco preset
  assert.equal(patches.length, 1);
  assert.equal(patches[0].performanceMode, true);
  assert.equal(patches[0].motionLevel, 'off');
  assert.equal(toasts.length, 1);
});

test('mountPrismDock removes stale dock hosts and destroy() tears down without ReferenceError', () => {
  const src = fs.readFileSync(new URL('../../src/runtime/prism-dock.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('closeTavern'), 'stale closeTavern call must not remain in prism-dock.js');
  assert.ok(!src.includes('openTavern'), 'stale openTavern call must not remain in prism-dock.js');

  const bodyChildren = [];
  const makeNode = (tag) => {
    const attrs = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      dataset: {},
      children: [],
      hidden: false,
      inert: false,
      style: {
        setProperty(k, v) { this[k] = String(v); },
        removeProperty(k) { delete this[k]; },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...items) { this.children.push(...items.filter(Boolean)); },
      replaceChildren(...items) { this.children = items.filter(Boolean); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return false; },
      focus() {},
      remove() {
        const idx = bodyChildren.indexOf(this);
        if (idx >= 0) bodyChildren.splice(idx, 1);
      },
      attachShadow() {
        this.shadowRoot = {
          children: [],
          append(...items) { this.children.push(...items.filter(Boolean)); },
          querySelectorAll() { return []; },
        };
        return this.shadowRoot;
      },
    };
    return node;
  };
  const staleHost = makeNode('div');
  staleHost.id = 'codex-prism-dock-host';
  bodyChildren.push(staleHost);

  const el = (tag, cls = '', ...children) => {
    const n = makeNode(tag);
    n.className = cls;
    n.append(...children);
    return n;
  };
  let disconnected = 0;
  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() { disconnected++; }
  }
  const doc = {
    body: { append(node) { bodyChildren.push(node); } },
    hidden: false,
    activeElement: null,
    querySelector() { return null; },
    querySelectorAll(sel) {
      if (sel === '#codex-prism-dock-host') return bodyChildren.filter(n => n.id === 'codex-prism-dock-host');
      return [];
    },
  };
  const de = makeNode('html');
  de.lang = 'zh-CN';
  const win = {
    innerWidth: 1440,
    innerHeight: 900,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  };
  const factory = new Function(
    'doc', 'win', 'de', 'el', 'button', 'mark', 'setAttr', 'listen', 'styleVar',
    'appearanceView', 'wallpaperView', 'motionView', 'mascotView', 'systemView',
    'DOCK_CSS', 'UI_VERSION', 'titlebarSel', 'inactiveSurface', 'config', 'disposed',
    'mode', 'motion', 'colors', 'mascot', 'bondCore', 'ResizeObserver', 'MutationObserver',
    'navigator', 'innerWidth', 'innerHeight', 'requestAnimationFrame', 'cancelAnimationFrame',
    'getComputedStyle', 'text', 'tabInfo', 'action', 'pressed', 'prismSwitch', 'icon', 'sendHost', 'updateAccess', 'paper', 'bondPanel',
    `${src}\nreturn mountPrismDock();`
  );
  const dock = factory(
    doc, win, de, el,
    (cls, label) => el('button', cls, label),
    () => el('span', 'mark'),
    (node, name, val) => val == null ? node.removeAttribute(name) : node.setAttribute(name, val),
    () => {},
    () => {},
    () => [], () => [], () => [], () => [], () => [],
    '', '0.2.3', 'header[data-app-shell-titlebar="true"]', () => false,
    { keepOpen: false, dockWidth: 424, hiddenTabs: [], lightPreset: 'paper', darkPalette: 'obsidian', accent: 'follow', liquidGlass: true, glassStrength: 50, enabled: true },
    false,
    () => 'dark', () => 'smooth', { colors: null }, { avoidDock() {}, notify() {} },
    { EVENT_NAME: 'cp-bond' }, FakeObserver, FakeObserver,
    { platform: 'MacIntel', userAgent: 'Macintosh', windowControlsOverlay: null },
    1440, 900, win.requestAnimationFrame, win.cancelAnimationFrame,
    () => ({ getPropertyValue: () => '' }),
    (zh) => zh, () => [['appearance', '外观'], ['system', '系统']],
    () => el('button'), (b) => b, () => el('button'), () => el('span'),
    () => true, '', { uploadMediaFile: async () => {} }, () => el('div')
  );

  // Stale host was cleaned up and only 1 fresh host exists
  assert.equal(bodyChildren.filter(n => n.id === 'codex-prism-dock-host').length, 1);
  assert.notEqual(bodyChildren[0], staleHost);

  // destroy() must execute cleanly without throwing and remove the host & disconnect observers
  assert.doesNotThrow(() => dock.destroy());
  assert.equal(bodyChildren.filter(n => n.id === 'codex-prism-dock-host').length, 0);
  assert.ok(disconnected >= 4, `expected all 4 observers disconnected, got ${disconnected}`);
});
