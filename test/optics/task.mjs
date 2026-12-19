/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { rigParts, conversationParts, taskParts } from '../../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './fixture.mjs';

test('Dynamic Task Island centers to main pane below titlebar, tracks live mcp stream, expands on hover, and holds background return pulse', () => {
  const css = fs.readFileSync(new URL('../../src/runtime/task-feedback.css', import.meta.url), 'utf8');
  assert.equal(/font:\s*[^;]*\binherit\b/.test(css), false, 'task-feedback.css must not use invalid font: ... inherit shorthand');
  assert.ok(css.includes('translate:-50% 0'));
  assert.ok(css.includes('.cp-status-orbit'));
  assert.ok(css.includes('[data-morph="1"]'));
  assert.ok(css.includes('[data-expanded="1"]'));
  assert.ok(css.includes('[data-return-pulse="1"]'));
  assert.ok(css.includes('data-codex-prism-skin="warm"'));
  assert.ok(css.includes('data-codex-prism-theme="light"'));
  assert.ok(css.includes('data-codex-prism-skin="alabaster"'));

  const src = runtimeParts(taskParts);
  let now = 10_000, tid = 0, iid = 0;
  const timers = new Map(), intervals = new Map();
  const winListeners = new Map(), docListeners = new Map();

  const makeNode = (tag = 'div', cls = '') => {
    const attrs = new Map(), listeners = new Map(), classes = new Set(cls ? cls.split(/\s+/) : []);
    const node = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: cls,
      textContent: '',
      isConnected: true,
      offsetWidth: 420,
      offsetHeight: 80,
      scrollHeight: 2000,
      clientHeight: 600,
      scrollTop: 0,
      children: [],
      parentNode: null,
      dataset: {},
      style: {},
      classList: {
        add(c) { classes.add(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') node.textContent += String(it);
          else { it.parentNode = node; it.isConnected = true; node.children.push(it); }
        }
      },
      replaceChildren(...items) { node.children = []; node.textContent = ''; node.append(...items); },
      remove() {
        node.isConnected = false;
        if (node.parentNode) {
          const i = node.parentNode.children.indexOf(node);
          if (i >= 0) node.parentNode.children.splice(i, 1);
          node.parentNode = null;
        }
      },
      cloneNode() { return makeNode(tag, cls); },
      addEventListener(ev, fn) { (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
      dispatch(ev, payload = {}) { for (const fn of (listeners.get(ev) || [])) fn(payload); },
      animate() { return { cancel() {}, onfinish: null }; },
      scrollTo({ top }) { node.scrollTop = top; },
      getBoundingClientRect() {
        if (node.className === 'cp-ti-row') return { width: 186, height: 32 };
        return { left: 0, top: 0, width: 100, height: 32, bottom: 32 };
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return false; },
    };
    return node;
  };

  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };

  const body = makeNode('body');
  const titlebar = makeNode('header');
  titlebar.offsetWidth = 1000;
  titlebar.getBoundingClientRect = () => ({ left: 260, top: 0, width: 1000, height: 42, bottom: 42 });

  const scrollBox = makeNode('div');
  scrollBox.scrollHeight = 2400;
  scrollBox.clientHeight = 600;
  scrollBox.scrollTop = 120;

  const pane = makeNode('main');
  pane.getBoundingClientRect = () => ({ left: 260, top: 0, width: 1000, height: 800, bottom: 800 });
  pane.querySelector = (sel) => sel.includes('data-thread-scroll-container') ? scrollBox : null;

  const composer = makeNode('div');
  composer.querySelector = (sel) => {
    if (sel.includes('data-model-selection-label')) return { textContent: 'GPT-5.3 Codex' };
    if (sel.includes('data-selected-reasoning-effort')) return { getAttribute: () => 'High' };
    return null;
  };

  const de = makeNode('html');
  de.lang = 'zh-CN';
  const win = { location: { origin: 'app://-' } };
  const doc = {
    hidden: false,
    body,
    hasFocus: () => true,
    createElement: (t) => makeNode(t),
    createElementNS: (_ns, t) => makeNode(t),
    querySelectorAll: (sel) => sel === '[data-app-shell-titlebar]' ? [titlebar] : [],
  };

  const flushTimers = (advanceMs) => {
    now += advanceMs;
    for (const [id, t] of [...timers]) {
      if (t.at <= now) { timers.delete(id); t.fn(); }
    }
  };

  const ctx = vm.createContext({
    win, doc, de,
    config: { enabled: true, taskIsland: true, taskFlow: true, language: 'zh-CN' },
    disposed: false,
    performance: { now: () => now },
    setTimeout: (fn, ms) => { const id = ++tid; timers.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    setInterval: (fn, ms) => { const id = ++iid; intervals.set(id, { fn, ms }); return id; },
    clearInterval: (id) => { intervals.delete(id); },
    ResizeObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({ borderTopLeftRadius: '18px' }),
    WeakRef,
    listen: (target, ev, fn) => {
      const m = target === win ? winListeners : docListeners;
      (m.get(ev) || m.set(ev, []).get(ev)).push(fn);
    },
    setAttr: (n, k, v) => { if (v == null) n.removeAttribute(k); else n.setAttribute(k, v); },
    text: (zh, _en) => zh,
    moving: () => true,
    mascot: { apply() {} },
    el: (tag, cls, ...kids) => { const n = makeNode(tag, cls); n.append(...kids); return n; },
    icon: (name) => makeNode('svg', 'cp-icon-' + name),
    Object, Array, Math, Number, String, Boolean,
  });

  vm.runInContext(src, ctx);
  const tf = vm.runInContext("mountTaskFeedback(() => 't-1')", ctx);

  // 1. Mounts main-pane centered directly below titlebar: left = 260 + 1000/2 = 760px, top = 42 + 12 = 54px
  tf.apply(composer, pane, { phase: 'working', activity: 'working' });
  const chip = body.children.find((n) => n.id === 'codex-prism-task-island');
  assert.ok(chip, 'task island should mount in document.body');
  assert.equal(chip.style.left, '760px');
  assert.equal(chip.style.top, '54px');
  assert.equal(chip.dataset.phase, 'working');
  assert.equal(chip.getAttribute('data-morph'), '1');
  assert.ok(findAll(chip, (n) => n.className === 'cp-status-orbit').length === 1, 'should render prism orbit indicator');

  // 2. Live mcp-notification stream transitions working -> thinking -> generating + tok/s, ignores cross-origin
  const emitMsg = (evt) => { for (const fn of (winListeners.get('message') || [])) fn(evt); };
  emitMsg({ source: win, origin: 'https://evil.example', data: { type: 'mcp-notification', method: 'turn/started', params: { threadId: 't-1', turnId: 'u-1' } } });
  assert.equal(chip.dataset.phase, 'working', 'cross-origin mcp-notification must be ignored');

  emitMsg({ source: win, origin: 'app://-', data: { type: 'mcp-notification', method: 'turn/started', params: { threadId: 't-1', turnId: 'u-1' } } });
  assert.equal(chip.dataset.phase, 'thinking');
  assert.equal(findAll(chip, (n) => n.className === 'cp-status-title')[0].textContent, '思考中');

  emitMsg({
    source: win, origin: 'app://-',
    data: {
      type: 'mcp-notification', method: 'thread/tokenUsage/updated',
      params: { threadId: 't-1', turnId: 'u-1', tokenUsage: { total: { inputTokens: 10000, cachedInputTokens: 9000, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 10000 }, last: { inputTokens: 10000, cachedInputTokens: 9000 } } },
    },
  });
  now += 500;
  emitMsg({
    source: win, origin: 'app://-',
    data: {
      type: 'mcp-notification', method: 'thread/tokenUsage/updated',
      params: { threadId: 't-1', turnId: 'u-1', tokenUsage: { total: { inputTokens: 10000, cachedInputTokens: 9000, outputTokens: 25, reasoningOutputTokens: 10, totalTokens: 10035 }, last: { inputTokens: 10000, cachedInputTokens: 9000 } } },
    },
  });
  assert.equal(chip.dataset.phase, 'generating');
  assert.equal(findAll(chip, (n) => n.className === 'cp-status-title')[0].textContent, '生成中');
  assert.match(findAll(chip, (n) => n.className === 'cp-status-tps')[0].textContent, /50\.0 tok\/s/);

  const first = cls => findAll(chip,n=>n.className===cls)[0];
  first('cp-ti-row').dispatch('click', { stopPropagation() {} });
  const orbit = first('cp-status-orbit'), rate = first('cp-status-tps');
  const notify = (method,params={}) => emitMsg({source:win,origin:'app://-',data:{
    type:'mcp-notification',method,params:{threadId:'t-1',turnId:'u-1',...params}
  }});
  notify('thread/tokenUsage/updated',{tokenUsage:{total:{inputTokens:90000,outputTokens:32,reasoningOutputTokens:17,totalTokens:90032}}});
  assert.equal(first('cp-ti-stat-val').textContent,'+32 tok','never add input or reasoning twice');
  assert.equal(first('cp-status-orbit'),orbit);
  assert.equal(first('cp-status-tps'),rate);
  const plan = ['completed','inProgress','pending'].map(status=>({status,get step(){throw Error('private step read');}}));
  notify('turn/plan/updated',{plan});
  assert.equal(first('cp-status-steps').textContent,'1/3 步');
  for (const outside of [{threadId:'t-2'},{turnId:'u-2'}]) {
    notify('turn/plan/updated',{...outside,plan:[{status:'completed'}]});
    assert.equal(first('cp-status-steps').textContent,'1/3 步');
  }
  notify('turn/plan/updated',{plan:[{status:'unknown'}]});
  assert.equal(first('cp-status-steps').textContent,'');
  notify('turn/plan/updated',{plan:[plan[0],{status:'in_progress',get step(){throw Error('private step read');}}]});
  assert.equal(first('cp-status-steps').textContent,'1/2 步');
  notify('turn/plan/updated',{plan});
  notify('turn/started',{turnId:'u-2'});
  assert.equal(first('cp-status-steps').textContent,'');
  notify('turn/plan/updated',{plan});
  assert.equal(first('cp-status-steps').textContent,'','late old plan ignored');
  now += 500;
  notify('thread/tokenUsage/updated',{turnId:'u-2',tokenUsage:{total:{outputTokens:42,reasoningOutputTokens:17}}});
  assert.equal(first('cp-status-tps').textContent,'20.0 tok/s','sample the new turn from its own start');
  assert.equal(chip.dataset.phase,'generating','previous reasoning belongs to the old turn');
  assert.equal(first('cp-ti-stat-val').textContent,'+10 tok');
  notify('turn/plan/updated',{threadId:'local:t-1',turnId:'u-2',plan});
  assert.equal(first('cp-status-steps').textContent,'1/3 步','host-prefixed ID accepted');
  notify('turn/plan/updated',{threadId:'local:other-t-1',turnId:'u-2',plan:[]});
  assert.equal(first('cp-status-steps').textContent,'1/3 步','reject partial matches');
  notify('turn/started',{threadId:'t-2',turn:{id:'background',get body(){throw Error('private message read');}},turnId:undefined});
  notify('turn/started',{threadId:'t-2',turnId:'background'});
  assert.equal(first('cp-ti-background')?.textContent,'另有 1 个任务');
  assert.equal(first('cp-status-steps').textContent,'1/3 步');
  notify('turn/completed',{threadId:'t-2',turnId:'background'});
  assert.equal(first('cp-ti-background').textContent,'');
  notify('turn/started',{threadId:'t-2',turnId:'lost-end'});
  notify('turn/started',{threadId:'t-2',turnId:'replacement'});
  notify('turn/completed',{threadId:'t-2',turnId:'replacement'});
  assert.equal(first('cp-ti-background').textContent,'','superseded turns must not stay running');
  notify('turn/started',{threadId:'t-2',turnId:'missed'});
  notify('thread/status/changed',{threadId:'t-2',turnId:'replacement',status:{type:'idle'}});
  assert.equal(first('cp-ti-background').textContent,'另有 1 个任务','old status cannot retire the replacement');
  // Thread-wide notifications have no turn ID. Override the helper's foreground default.
  notify('thread/status/changed',{threadId:'t-2',turnId:undefined,status:{type:'idle'}});
  assert.equal(first('cp-ti-background').textContent,'','idle thread status retires missing completions');
  now += 500;
  notify('thread/tokenUsage/updated',{turnId:'u-2',tokenUsage:{total:{outputTokens:62}}});
  assert.equal(first('cp-status-tps').textContent,'29.0 tok/s');
  now += 200;
  notify('thread/tokenUsage/updated',{turnId:'u-2',tokenUsage:{total:{outputTokens:2000}}});
  assert.equal(first('cp-status-tps').textContent,'29.0 tok/s','ignore batched speed outliers');
  assert.equal(first('cp-ti-stat-val').textContent,'+1,968 tok','retain actual token count');
  flushTimers(4100);
  assert.equal(rate.textContent,'','the shared sample expires when idle');
  assert.equal(findAll(chip,n=>n.className==='cp-ti-stat-val')[1].textContent,'—');

  // Explicit activity phases still take priority over generic stream stage
  tf.apply(composer, pane, { phase: 'working', activity: 'editing', files: 2 });
  assert.equal(chip.dataset.phase, 'editing');
  assert.ok(findAll(chip, (n) => n.className === 'cp-status-meta')[0].children.some((c) => c.textContent === '2 个文件'));

  first('cp-ti-row').dispatch('click', { stopPropagation() {} });
  // 3. Hover expands detail drawer with model & read-only scrollToLatest button
  chip.dispatch('pointerenter');
  flushTimers(150);
  assert.equal(chip.getAttribute('data-expanded'),null);
  flushTimers(20);
  assert.equal(chip.getAttribute('data-expanded'), '1');
  assert.equal(findAll(chip, (n) => n.className === 'cp-ti-model')[0].textContent, '模型：GPT-5.3 Codex · High');
  const scrollBtn = findAll(chip, (n) => n.className === 'cp-ti-scroll-btn')[0];
  scrollBtn.dispatch('click', { stopPropagation() {} });
  assert.equal(scrollBox.scrollTop, 2400);
  chip.dispatch('pointerleave');
  flushTimers(200);
  assert.equal(chip.getAttribute('data-expanded'),'1');
  flushTimers(30);
  assert.equal(chip.getAttribute('data-expanded'), null);

  // 4. Completion while window is hidden holds pendingReturn and shows return pulse when user returns
  doc.hidden = true;
  tf.apply(composer, pane, { phase: 'done', files: 2, test: 'passed' });
  assert.equal(body.children.find((n) => n.id === 'codex-prism-task-island'), undefined, 'hidden window detaches island');
  tf.apply(composer, pane, { phase: 'idle' });

  doc.hidden = false;
  for (const fn of (docListeners.get('visibilitychange') || [])) fn();
  const returnedChip = body.children.find((n) => n.id === 'codex-prism-task-island');
  assert.ok(returnedChip, 'returning from background must re-mount completion island');
  assert.equal(returnedChip.dataset.phase, 'done');
  assert.equal(returnedChip.getAttribute('data-return-pulse'), '1');

  returnedChip.dispatch('pointerenter');
  flushTimers(170);
  for (const fn of docListeners.get('keydown')) fn({key:'Escape'});
  flushTimers(2500);
  assert.equal(body.children.find((n) => n.id === 'codex-prism-task-island'), undefined);

  // Sleeping beyond the long-task threshold must not inflate a finished turn.
  for (const [phase,status,seconds] of [['done','completed',2],['error','failed',0],['stopped','interrupted',3],['done','completed',25]]) {
    tf.clear();
    tf.apply(composer,pane,{phase:'working'});
    notify('turn/started');
    doc.hidden = true;
    tf.suspend();
    now += seconds * 1000;
    notify('turn/completed',{turn:{id:'u-1',status}});
    now += 30000;
    doc.hidden = false;
    tf.apply(composer,pane,{phase});
    const finished = body.children.find(n=>n.id==='codex-prism-task-island');
    assert.equal(findAll(finished,n=>n.className==='cp-status-clock')[0].textContent,'0:'+String(seconds).padStart(2,'0'));
    assert.equal(finished.getAttribute('data-return-pulse'),seconds>=20?'1':null);
    tf.apply(composer,pane,{phase:'idle'});
    for (const fn of winListeners.get('focus')) fn();
    assert.equal(body.children.find(n=>n.id==='codex-prism-task-island'),undefined,'a rendered terminal must not replay on focus');
  }
  tf.clear();
  tf.apply(composer,pane,{phase:'done'});
  assert.equal(findAll(body,n=>n.className==='cp-status-clock')[0].textContent,'0:00','missing start never uses epoch');
  tf.clear();
  tf.apply(composer,pane,{phase:'working'});
  notify('turn/started');
  notify('turn/plan/updated',{plan});
  doc.hidden=true;
  tf.suspend();
  tf.apply(composer,pane,{phase:'done'});
  doc.hidden=false;
  tf.apply(composer,pane,{phase:'idle'});
  tf.apply(composer,pane,{phase:'working'});
  assert.equal(findAll(body,n=>n.className==='cp-status-steps')[0].textContent,'','a hidden DOM finish retires its plan');
  tf.clear();
  ctx.config.performanceMode=true;
  tf.apply(composer,pane,{phase:'working'});
  notify('turn/started');
  for(const outputTokens of [0,10,40]){
    now+=500;
    notify('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens}}});
  }
  assert.equal(findAll(body,n=>n.className==='cp-status-tps')[0].textContent,'38.0 tok/s');
  tf.clear();
});

test('task island syncs elapsed clock from host elapsed text and telemetry activeTaskStartedAt', () => {
  const src = runtimeParts(taskParts);
  let nowPerf = 10_000;
  let nowEpoch = 1_765_880_000_000;
  const makeNode = (tag, cls = '') => {
    const node = {
      tagName: tag.toUpperCase(), className: cls, id: '', textContent: '',
      dataset: {}, style: {}, attrs: {}, children: [], isConnected: true,
      offsetWidth: 400, offsetHeight: 40,
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      removeAttribute(k) { delete this.attrs[k]; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string') { this.textContent += it; continue; }
          it.parentElement = this; it.isConnected = true; this.children.push(it);
        }
      },
      replaceChildren(...items) { this.children = []; this.textContent = ''; this.append(...items); },
      remove() {
        this.isConnected = false;
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      },
      addEventListener(event, fn) { if (event === 'click') this.click = fn; }, removeEventListener() {},
      contains(target) { let cur = target; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; },
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, bottom: 600, right: 800 }; },
      animate() { return { cancel() {} }; },
    };
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (pred(root)) out.push(root);
    for (const c of root.children || []) findAll(c, pred, out);
    return out;
  };
  const body = makeNode('body');
  const pane = makeNode('main');
  const footer = makeNode('div');
  const elapsedNode = makeNode('span', 'tabular-nums');
  elapsedNode.textContent = '15分钟 14秒';
  footer.querySelectorAll = (sel) => sel.includes('tabular-nums') ? [elapsedNode] : [];
  const box = makeNode('div');
  box.closest = (sel) => sel === '[data-thread-scroll-footer]' ? footer : null;
  const doc = {
    hidden: false, body,
    hasFocus: () => true,
    createElement: (t) => makeNode(t),
    createElementNS: (_ns, t) => makeNode(t),
    querySelectorAll: () => [],
  };
  const FakeDate = class extends Date { static now() { return nowEpoch; } };
  const ctx = vm.createContext({
    win: { location: { origin: 'app://codex' }, innerWidth: 1200 },
    doc, de: { lang: 'zh-CN' }, Date: FakeDate,
    performance: { now: () => nowPerf },
    ResizeObserver: class { observe() {} disconnect() {} },
    WeakRef,
    setTimeout: () => 1, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    config: { enabled: true, taskIsland: true, taskFlow: false, language: 'zh-CN' },
    disposed: false,
    inactiveSurface: () => false,
    moving: () => true,
    text: (zh, _en) => zh,
    el: (tag, cls, ...items) => { const n = makeNode(tag, cls); n.append(...items); return n; },
    icon: () => makeNode('svg'),
    setAttr: (n, k, v) => { if (v == null) n.removeAttribute(k); else n.setAttribute(k, v); },
    listen() {},
    mascot: { apply() {} },
  });
  vm.runInContext(src, ctx);
  const tf = vm.runInContext('mountTaskFeedback()', ctx);

  // 1. Entering a thread whose host footer already shows "15分钟 14秒" syncs immediately
  tf.apply(box, pane, { phase: 'working', activity: 'working' });
  const chip = body.children.find(n => n.id === 'codex-prism-task-island');
  assert.ok(chip);
  assert.equal(findAll(chip, n => n.className === 'cp-status-clock')[0].textContent, '15:14');

  // 2. Hour-scale elapsed text formats cleanly as H:MM:SS
  elapsedNode.textContent = '1h 2m 3s';
  const box2 = makeNode('div');
  box2.closest = (sel) => sel === '[data-thread-scroll-footer]' ? footer : null;
  tf.apply(box2, pane, { phase: 'working', activity: 'working' });
  const chip2 = body.children.find(n => n.id === 'codex-prism-task-island');
  assert.equal(findAll(chip2, n => n.className === 'cp-status-clock')[0].textContent, '1:02:03');

  // 3. Fallback to telemetry activeTaskStartedAt when host DOM has no elapsed label, and show turn/tool steps
  elapsedNode.textContent = '';
  const box3 = makeNode('div');
  box3.closest = (sel) => sel === '[data-thread-scroll-footer]' ? footer : null;
  tf.apply(box3, pane, { phase: 'working', activity: 'working' });
  tf.setTelemetry({ session: { activeTaskStartedAt: nowEpoch - 125_000, turns: 3, turnSteps: 4, totalSteps: 9, matchedExact: true } });
  const chip3 = body.children.find(n => n.id === 'codex-prism-task-island');
  assert.equal(findAll(chip3, n => n.className === 'cp-status-clock')[0].textContent, '2:05');
  assert.equal(findAll(chip3, n => n.className === 'cp-status-steps')[0].textContent, '4 次调用');
  findAll(chip3, n => n.className === 'cp-ti-row')[0].click({ stopPropagation() {} });
  assert.ok(findAll(chip3, n => n.className === 'cp-ti-stat-val').some(n => n.textContent === '4'));

  tf.clear();
});

test('task-feedback multi-session clocks keep elapsed time across thread switches, BroadcastChannel windows, and turn/started timestamps', async () => {
  const src = runtimeParts(taskParts);
  const bus = new Map();
  class FakeBC {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      if (!bus.has(name)) bus.set(name, new Set());
      bus.get(name).add(this);
    }
    postMessage(data) {
      for (const peer of bus.get(this.name) || []) {
        if (peer !== this && typeof peer.onmessage === 'function') peer.onmessage({ data });
      }
    }
    close() { bus.get(this.name)?.delete(this); }
  }

  let nowPerf = 20_000;
  const originMs = 1_766_000_000_000;
  function createHarness(threadId) {
    const winListeners = new Map();
    const timers = new Map();
    let tid = 0;
    const makeNode = (tag, cls = '') => ({
      tagName: tag.toUpperCase(), className: cls, id: '', textContent: '',
      dataset: {}, style: {}, attrs: {}, children: [], isConnected: true,
      offsetWidth: 400, offsetHeight: 40,
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      removeAttribute(k) { delete this.attrs[k]; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string') { this.textContent += it; continue; }
          it.parentElement = this; it.isConnected = true; this.children.push(it);
        }
      },
      replaceChildren(...items) { this.children = []; this.textContent = ''; this.append(...items); },
      remove() {
        this.isConnected = false;
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      },
      addEventListener() {}, removeEventListener() {},
      contains(target) { let cur = target; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; },
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, bottom: 600, right: 800 }; },
      animate() { return { cancel() {} }; },
    });
    const body = makeNode('body');
    const pane = makeNode('main');
    const selectedRow = { dataset: { appActionSidebarThreadId: threadId, appActionSidebarThreadHostId: 'local' } };
    const box = makeNode('div');
    const doc = {
      hidden: false, body,
      hasFocus: () => true,
      createElement: (t) => makeNode(t),
      createElementNS: (_ns, t) => makeNode(t),
      querySelector: (sel) => sel.includes('data-app-action-sidebar-thread-selected') && selectedRow.dataset.appActionSidebarThreadId ? selectedRow : null,
      querySelectorAll: () => [],
    };
    const win = {
      location: { origin: 'app://-' },
      BroadcastChannel: FakeBC,
      crypto: globalThis.crypto,
    };
    const ctx = vm.createContext({
      win, doc, de: { lang: 'zh-CN' },
      instance: 'inst-clock-test',
      TextEncoder, Uint8Array, Array, Promise, Map, WeakMap, Math, Number, String, Boolean, Object,
      performance: { timeOrigin: originMs, now: () => nowPerf },
      setTimeout: (fn, ms) => { const id = ++tid; timers.set(id, { fn, at: nowPerf + (ms || 0) }); return id; },
      clearTimeout: (id) => { timers.delete(id); },
      ResizeObserver: class { observe() {} disconnect() {} },
      config: { enabled: true, taskIsland: true, taskFlow: false, language: 'zh-CN' },
      disposed: false,
      inactiveSurface: () => false,
      moving: () => true,
      text: (zh, _en) => zh,
      el: (tag, cls, ...items) => { const n = makeNode(tag, cls); n.append(...items); return n; },
      icon: () => makeNode('svg'),
      setAttr: (n, k, v) => { if (v == null) n.removeAttribute(k); else n.setAttribute(k, v); },
      listen: (target, ev, fn) => {
        if (target === win) (winListeners.get(ev) || winListeners.set(ev, []).get(ev)).push(fn);
      },
      mascot: { apply() {} },
    });
    vm.runInContext(src, ctx);
    const tf = vm.runInContext('mountTaskFeedback()', ctx);
    const getClock = () => {
      const walk = (n) => {
        if (n.className === 'cp-status-clock') return n.textContent;
        for (const c of n.children || []) { const r = walk(c); if (r != null) return r; }
        return null;
      };
      return walk(body);
    };
    const emitMsg = (origin, data) => {
      for (const fn of (winListeners.get('message') || [])) fn({ source: win, origin, data });
    };
    const makeTurn = (turnId) => {
      const n = makeNode('article');
      n.dataset.turnId = turnId;
      return n;
    };
    return { tf, box, pane, selectedRow, getClock, emitMsg, makeTurn, timers };
  }

  const mainWin = createHarness('thread-a');
  const detachedWin = createHarness('');
  const turnUuid = '12345678-1234-4123-8123-123456789abc';

  // Cross-origin turn/started is ignored; same-origin startedAtMs (12s ago) is accepted
  mainWin.emitMsg('https://evil.invalid', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: turnUuid, startedAtMs: originMs + nowPerf - 90_000 } } });
  mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: turnUuid, startedAtMs: originMs + nowPerf - 12_000 } } });

  const turnA = mainWin.makeTurn(turnUuid);
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: turnA });
  assert.equal(mainWin.getClock(), '0:12');

  // Switching to thread-b and returning 5s later preserves elapsed time including away time
  nowPerf += 5_000;
  mainWin.selectedRow.dataset.appActionSidebarThreadId = 'thread-b';
  const boxB = { ...mainWin.box, closest: () => null };
  mainWin.tf.apply(boxB, mainWin.pane, { phase: 'idle' });
  mainWin.selectedRow.dataset.appActionSidebarThreadId = 'thread-a';
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: mainWin.makeTurn(turnUuid) });
  assert.equal(mainWin.getClock(), '0:17');

  // Detached sidebar-free window discovers the same UUID turn and inherits earlier start via BroadcastChannel
  detachedWin.tf.apply(detachedWin.box, detachedWin.pane, { phase: 'working', activity: 'editing', turn: detachedWin.makeTurn(turnUuid) });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(detachedWin.getClock(), '0:17');

  // Completing the turn freezes the clock and clears its record so a subsequent turn restarts at 0:00
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'done', turn: turnA });
  assert.equal(mainWin.getClock(), '0:17');
  nowPerf += 4_000;
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'working', turn: mainWin.makeTurn('turn-next') });
  assert.equal(mainWin.getClock(), '0:00');

  // 64+ background turn/started notifications must never evict the currently displayed active task
  const activeUuid = '87654321-4321-4321-8321-cba987654321';
  mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: activeUuid, startedAtMs: originMs + nowPerf - 15_000 } } });
  const activeTurn = mainWin.makeTurn(activeUuid);
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: activeTurn });
  assert.equal(mainWin.getClock(), '0:15');
  for (let i = 0; i < 70; i++) {
    mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: `bg-${i}`, turn: { id: `bg-turn-${i}`, startedAtMs: originMs + nowPerf } } });
  }
  nowPerf += 3_000;
  // Switch away and remount a fresh turn DOM node for activeUuid; record must survive 70 bg notifications
  mainWin.tf.apply(boxB, mainWin.pane, { phase: 'idle' });
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: mainWin.makeTurn(activeUuid) });
  assert.equal(mainWin.getClock(), '0:18');

  // Late authoritative host timestamp (reported=true) corrects earlier local observation
  const lateUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const lateTurn = mainWin.makeTurn(lateUuid);
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'working', turn: lateTurn });
  assert.equal(mainWin.getClock(), '0:00');
  nowPerf += 5_000;
  mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: lateUuid, startedAtMs: originMs + nowPerf - 2_000 } } });
  assert.equal(mainWin.getClock(), '0:02');

  // Short non-UUID turn IDs without a sidebar thread scope stay isolated from detached windows
  const detachedA = createHarness('');
  const detachedB = createHarness('');
  detachedA.tf.apply(detachedA.box, detachedA.pane, { phase: 'working', activity: 'working', turn: detachedA.makeTurn('short-1') });
  nowPerf += 9_000;
  detachedB.tf.apply(detachedB.box, detachedB.pane, { phase: 'working', activity: 'working', turn: detachedB.makeTurn('short-1') });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(detachedB.getClock(), '0:00', 'short unowned turn IDs must not bleed across detached windows');
});

test('task-signals keeps active turn alive while drafting (Steer/Queue), isolates cached pages, and supports empty caret & desktop-switch VRAM restore', () => {
  const sigSrc = fs.readFileSync(new URL('../../src/runtime/task-signals.js', import.meta.url), 'utf8');
  const convSrc = runtimeParts(conversationParts);
  const cssSrc = fs.readFileSync(new URL('../../src/runtime/task-feedback.css', import.meta.url), 'utf8');
  const rigSrc = runtimeParts(rigParts);
  const caretSrc = fs.readFileSync(new URL('../../src/runtime/optics/caret.js', import.meta.url), 'utf8');
  const themeCss = fs.readFileSync(new URL('../../src/runtime/theme-styles.css', import.meta.url), 'utf8');

  // Exercise mountTaskSignals with synthetic DOM for Stop -> Steer/Queue drafting -> Done transition
  const makeEl = (attrs = {}) => {
    const el = {
      nodeType: 1,
      isConnected: true,
      offsetWidth: 40,
      attrs: { ...attrs },
      children: [],
      matches(sel) {
        for (const part of sel.split(',')) {
          const p = part.trim();
          if (p === '[data-stop-response]' && 'data-stop-response' in this.attrs) return true;
          if (p.includes('aria-label="引导"') && this.attrs['aria-label'] === '引导') return true;
          if (p.includes('aria-label="Steer"') && this.attrs['aria-label'] === 'Steer') return true;
          if (p.includes('aria-label="Queue"') && this.attrs['aria-label'] === 'Queue') return true;
          if (p.includes('data-turn-status="completed"') && this.attrs['data-turn-status'] === 'completed') return true;
          if (p.includes('data-final-response="true"') && this.attrs['data-final-response'] === 'true') return true;
          if (p.includes('data-approval-pending="true"') && this.attrs['data-approval-pending'] === 'true') return true;
          if (p.includes('data-turn-status="running"') && this.attrs['data-turn-status'] === 'running') return true;
        }
        return false;
      },
      getAttribute(k) { return this.attrs[k] ?? null; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (sel === '[data-turn-transcript]' ? 'data-turn-transcript' in c.attrs : c.matches(sel)) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
      contains(target) {
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      },
      closest() { return null; },
    };
    return el;
  };
  const page = makeEl({ 'data-app-shell-active-page': 'true' });
  const turn = makeEl({ 'data-turn-transcript': '', 'data-turn-status': 'running' });
  const composer = makeEl();
  composer.closest = (sel) => sel === '[data-app-shell-active-page="true"]' ? page : null;
  const stopBtn = makeEl({ 'data-stop-response': '1' });
  const steerBtn = makeEl({ 'aria-label': '引导' });
  page.children.push(turn, composer);

  const ctx = vm.createContext({
    doc: { querySelector: () => null },
    MutationObserver: class { observe() {} disconnect() {} },
    config: { taskIsland: true, petWorkbench: false },
    inactiveSurface: () => false,
    listen() {},
    setTimeout: () => 1,
    clearTimeout() {},
    Set, Array, Number,
  });
  vm.runInContext(sigSrc, ctx);
  const sig = vm.runInContext('mountTaskSignals(() => {})', ctx);

  // Drafting button alone cannot start a task when idle
  composer.children = [steerBtn];
  assert.equal(sig.read(composer, page).busy, false);

  // Stop button starts the task; replacing Stop with Steer while drafting keeps busy=true
  composer.children = [stopBtn];
  assert.equal(sig.read(composer, page).busy, true);
  composer.children = [steerBtn];
  assert.equal(sig.read(composer, page).busy, true);

  // Terminal result on turn ends the task even if Steer/Stop is still momentarily mounted
  turn.attrs['data-turn-status'] = 'completed';
  assert.equal(sig.read(composer, page).phase, 'done');

  // Structural assertions for v0.3.5 + v0.3.6 runtime fixes
  assert.match(convSrc, /feedback\?\.stopFlow\?\.\(\);/);
  assert.match(convSrc, /change\.target\.closest\?\.\('\[data-app-shell-active-page="false"\]'\)\) continue;/);
  assert.match(convSrc, /tasks\.affectsTask\(change\)/);
  assert.match(convSrc, /function scheduleTaskScan\(\)/);
  assert.match(convSrc, /if\(session\.pendingScan\)scheduleScan\(\);/);
  assert.equal(/if\(!sleeping\)\{\s*sleeping=true;\s*release\(\);mascot\.destroy\(\);/.test(convSrc), false, 'deepSleep must preserve mascot stack/habitat');
  assert.match(rigSrc, /!isVramSleepState\(\) && \(power\.vramReclaimed \|\| !isWindowBlurred\(\)\)\) renderAllFrames\(\)/);
  assert.match(rigSrc, /subRoot\.flightOwner = settleId;/);
  assert.match(rigSrc, /ent\.flightOwner = flightId;/);
  assert.equal(/win-blur="1"\]\s*#codex-prism-task-island[\s\S]*animation-play-state:\s*paused/.test(cssSrc), false);
  assert.match(caretSrc, /row\?\.tagName === 'P' && row === ed\.lastElementChild/);
  assert.match(themeCss, /:is\(#root,body\) \[data-codex-prism-caret-host\] > \.cp-smooth-caret/);
});
