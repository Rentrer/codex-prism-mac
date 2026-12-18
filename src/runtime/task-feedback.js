/* Codex Prism · GPL-3.0-only
 * Dynamic Task Island & Perimeter Flow — main-pane centered below titlebar,
 * live mcp-notification stream awareness (thinking / generating tok/s / delta),
 * multi-session/multi-window task clock sync, smooth width morphing + hover detail drawer,
 * and long-task return hold.
 * Strictly passive: never reads message text or clicks host business controls. */
// A monotonic clock with a common epoch for the main and detached windows.
const taskNow = () => (Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : 0) + performance.now();

function mountTaskClocks(isActive, onChange) {
  const records = new Map();
  let nodes, channel;
  const instId = typeof instance === 'string' && instance ? instance : 'local';
  const valid = (id) => typeof id === 'string' && /^[\w-]{1,100}$/.test(id);
  const isUUID = (id) => typeof taskUUID === 'function' ? taskUUID(id) : /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
  const getThread = (host, id) => {
    if (typeof taskThread === 'function') return taskThread(host, id);
    if (!id) return '';
    const prefix = (host || 'local') + ':';
    return id.startsWith(prefix) ? id : prefix + id;
  };
  const getSelectedScope = (box) => {
    if (typeof selectedTaskRow === 'function' && typeof rowThread === 'function') return rowThread(selectedTaskRow(box));
    const row = (box?.closest?.('[data-app-shell-frame]') || doc)?.querySelector?.(
      '[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-id]'
    );
    return getThread(row?.dataset?.appActionSidebarThreadHostId, row?.dataset?.appActionSidebarThreadId);
  };
  const getPage = (box, pane) => typeof taskPage === 'function' ? taskPage(box, pane) : (box?.closest?.('[data-app-shell-active-page="true"]') || pane);
  const enabled = () => config.enabled && config.taskIsland && !disposed;
  const plausible = (at) => Number.isFinite(at) && at <= taskNow() + 1000 && taskNow() - at < 7 * 86400000;
  // Same-origin windows from this daemon only. Exchange fingerprints,
  // time and its source on discovery or correction, never a stream of ticks.
  async function token(id) {
    const bytes = new TextEncoder().encode(instId + '\n' + id);
    const hash = await win.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash, 0, 16), (n) => n.toString(16).padStart(2, '0')).join('');
  }
  function send(record, ask) {
    if (channel && record.token) channel.postMessage({ turn: record.token, group: record.group, at: record.at, reported: record.reported, ask });
  }
  // A host timestamp beats either window's first observation, even if later.
  // Only compare time order among equally reliable sources.
  function correct(record, at, reported) {
    if (!Number.isFinite(at)) return false;
    if (record.reported !== reported ? !reported : at >= record.at) return false;
    record.at = at;
    record.reported = reported;
    onChange(record);
    return true;
  }
  function receive({ data }) {
    if (!enabled() || !data?.turn || !plausible(data.at) || typeof data.ask !== 'boolean' ||
        typeof data.group !== 'string' || (data.group && !/^[a-f0-9]{32}$/.test(data.group))) return;
    let match;
    for (const item of records.values()) {
      if (item.token !== data.turn) continue;
      // A detached conversation can lack a sidebar. Only a unique UUID
      // can bridge that gap. Never merge two known, different threads.
      if (item.group && data.group ? item.group !== data.group : !isUUID(item.id)) continue;
      if (match) return;
      match = item;
    }
    if (!match) return;
    // A sidebar-free window must retain the owner of an inherited start
    // before it can answer a third window.
    if (!match.group && data.group) match.group = data.group;
    const reported = data.reported === true;
    if (!correct(match, data.at, reported) && data.ask &&
        (match.reported !== reported || match.at < data.at)) send(match, false);
  }
  async function connect(record) {
    if (!win.BroadcastChannel || !win.crypto?.subtle) return;
    try {
      if (!channel) {
        channel = new win.BroadcastChannel('codex-prism:task-clock-v1:' + instId);
        channel.onmessage = receive;
      }
      const key = record.key;
      const [turn, group] = await Promise.all([token(record.id), record.scope ? token(record.scope) : '']);
      if (!enabled() || records.get(key) !== record) return;
      record.token = turn;
      record.group = group;
      send(record, true);
    } catch { /* Local clocks still work when window messaging is unavailable. */ }
  }
  // A UUID can arrive through the page or the start event first. A sidebar
  // row may still be showing the previous thread. Only bind an unambiguous
  // match, and never collapse two distinct owners reported by the host.
  function uniqueTurn(id) {
    if (!isUUID(id)) return;
    let match;
    for (const item of records.values()) if (item.id === id) {
      if (match) return;
      match = item;
    }
    return match;
  }
  function makeRoom() {
    if (records.size < 64) return;
    // Closed background views can miss terminal events. Evict a notification
    // with no visible turn first, never the currently displayed task.
    let oldest;
    for (const item of records.values()) {
      if (isActive(item)) continue;
      if (!item.seen) { records.delete(item.key); return; }
      oldest ??= item;
    }
    if (oldest) records.delete(oldest.key);
  }
  function remember(scope, id, at, { fromHost = false, reported = false } = {}) {
    const key = scope + '/' + id;
    let record = records.get(key);
    if (!record) {
      const match = uniqueTurn(id);
      if (match && (!fromHost || !match.confirmed)) {
        record = match;
        if (scope && (fromHost || !record.scope)) {
          records.delete(record.key);
          record.key = key;
          record.scope = scope;
          record.token = record.group = null;
          records.set(key, record);
          connect(record);
        }
      }
    }
    if (!record) {
      record = { key, scope, id, at, reported };
      makeRoom();
      records.set(key, record);
      connect(record);
    } else if (correct(record, at, reported)) {
      send(record, false);
    }
    if (fromHost) record.confirmed = true;
    return record;
  }
  listen(win, 'message', (event) => {
    const msg = event?.data;
    if (msg?.type !== 'mcp-notification' || (msg.method !== 'turn/started' && msg.method !== 'turn/completed') || !enabled() ||
       event.source !== win || event.origin !== win.location?.origin) return;
    const { threadId, turnId, turn } = msg.params || {};
    const id = turnId || turn?.id;
    if (!valid(id) || !valid(threadId)) return;
    const scope = getThread(msg.hostId, threadId);
    if (msg.method === 'turn/completed') {
      const record = records.get(scope + '/' + id);
      // Keep the visible clock until the host renders its final state.
      if (record && !isActive(record)) records.delete(record.key);
      return;
    }
    const raw = turn?.startedAtMs ?? turn?.startedAt;
    const at = Number.isFinite(raw) && raw < 1e11 ? raw * 1000 : raw;
    const reported = plausible(at);
    remember(scope, id, reported ? Math.min(at, taskNow()) : taskNow(), { fromHost: true, reported });
  });
  function resolve(box, turn, previous) {
    if (!enabled()) return previous || { at: taskNow() };
    const id = turn?.closest?.('[data-content-search-turn-key]')?.dataset?.contentSearchTurnKey || turn?.dataset?.turnId;
    nodes ??= new WeakMap();
    const saved = turn ? nodes.get(turn) : null;
    if (saved && saved.id === id && isUUID(id) && records.get(saved.key) === saved) return saved;
    // The Stop button can appear before its transcript. Carry that provisional
    // start into the first identifiable turn, never into a different one.
    const at = previous && !previous.id ? previous.at : taskNow();
    if (!valid(id)) {
      if (!turn && !previous) {
        // A switch may mount the editor first. Only borrow a start when the
        // selected thread has exactly one unseen host event. Never use that
        // estimate to re-key another turn when the transcript arrives.
        const scope = getSelectedScope(box);
        const starts = scope && [...records.values()].filter((item) => item.scope === scope && item.confirmed && !item.seen);
        if (starts?.length === 1) return { id: starts[0].id, at: starts[0].at };
      }
      const fallback = previous || { at };
      if (turn) nodes.set(turn, fallback);
      return fallback;
    }
    const scope = getSelectedScope(box);
    if (!scope && !isUUID(id)) {
      // Short IDs can repeat across chats. Without an owner they belong
      // to this mounted view only, never the shared map or channel.
      const view = getPage(box, box?.closest?.('main') || box);
      if (saved?.id === id && saved.view === view) return saved;
      const local = { id, view, at };
      if (turn) nodes.set(turn, local);
      return local;
    }
    const record = remember(scope, id, at);
    record.seen = true;
    if (turn) nodes.set(turn, record);
    return record;
  }
  function adjust(record, at) {
    if (!record || !Number.isFinite(at) || record.reported) return;
    if (at < record.at) {
      record.at = at;
      if (record.key && records.get(record.key) === record) send(record, false);
    }
  }
  function finish(record, turn) {
    if (record?.key && records.get(record.key) === record) records.delete(record.key);
    if (turn) nodes?.delete(turn);
  }
  function clear() {
    channel?.close?.(); channel = null;
    records.clear(); nodes = null;
  }
  return { resolve, adjust, finish, clear };
}

function mountTaskFeedback(currentThread = () => '', isAway = () => false) {
  const LONG_TASK_MS = 20_000;
  let box, pane, bar, chip, label, clock, meta, glyph, beam, flowAnim, enter, expiry, clockTimer;
  let detTokEl, detCacheEl, detFilesEl, detModelEl, scrollBtnEl;
  let live = { phase: 'idle' }, demo, started = 0, stamp = '', lastPhase = 'idle', placed = false;
  let intent = -Infinity, timing = null;
  let telemetryTaskStartAt = 0;
  let telemetryProgress = { turns: 0, turnSteps: 0, totalSteps: 0 };
  let hovered = false, expanded = false, hoverTimer = 0, leaveTimer = 0;
  let pendingReturn = null, returnHoldTimer = 0, returnPulse = false;

  function setStart(at) {
    if (started === at) return;
    started = at;
    if (clock) tick(true);
  }
  const isActive = (record) => record === timing && live.phase === 'working';
  const clocks = mountTaskClocks(isActive, (record) => {
    if (!demo && isActive(record)) setStart(record.at);
  });

  // Passive live token stream state (numeric counts only, zero text)
  let stream = null;
  const resetStream = () => { stream = null; };

  function fmtTok(n) {
    const v = Number(n) || 0;
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(Math.round(v));
  }

  function fmtInt(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function fmtElapsed(ms) {
    const secs = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
      : m + ':' + String(s).padStart(2, '0');
  }

  function parseElapsedText(raw) {
    if (!raw || raw.length > 32) return -1;
    const s = String(raw).trim();
    if (!s) return -1;
    // Matches "15分钟 14秒", "1小时 2分钟 3秒", "42秒", "15分 14秒"
    let m = s.match(/^(?:(\d{1,2})\s*(?:小时|时)\s*)?(?:(\d{1,3})\s*(?:分钟|分)\s*)?(?:(\d{1,2})\s*秒)?$/);
    if (m && (m[1] != null || m[2] != null || m[3] != null)) {
      return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
    }
    // Matches "15m 14s", "1h 2m 3s", "42s"
    m = s.match(/^(?:(\d{1,2})\s*h\s*)?(?:(\d{1,3})\s*m\s*)?(?:(\d{1,2})\s*s)?$/i);
    if (m && (m[1] != null || m[2] != null || m[3] != null)) {
      return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
    }
    // Matches "15:14" or "1:02:03"
    m = s.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
    if (m) {
      return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    }
    return -1;
  }

  function readHostElapsedSec(turnNode) {
    const scopes = [box?.closest?.('[data-thread-scroll-footer]'), turnNode || live?.turn].filter(Boolean);
    for (const scope of scopes) {
      const nodes = scope.querySelectorAll?.('.tabular-nums,[data-elapsed],time');
      if (!nodes?.length) continue;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if ((box && box.contains(n)) || inactiveSurface(n)) continue;
        if (n.closest?.('#codex-prism-task-island,.cp-mini-vial,.cp-pulse-bar,[data-markdown-text-style],[data-conversation-role="user"]')) continue;
        const secs = parseElapsedText(n.textContent || '');
        if (secs >= 0) return secs;
      }
    }
    return -1;
  }

  function syncClockFromLive(force = false, turnNode = null) {
    if (demo) return;
    let hostSec = readHostElapsedSec(turnNode);
    if (hostSec < 0 && telemetryTaskStartAt > 0) {
      const diff = Math.floor((Date.now() - telemetryTaskStartAt) / 1000);
      if (diff >= 0 && diff < 86400) hostSec = diff;
    }
    if (hostSec < 0) return;
    const now = taskNow();
    const candidateAt = now - hostSec * 1000;
    const localSec = started > 0 ? Math.max(0, Math.floor((now - started) / 1000)) : -1;
    if (force || localSec < 0 || Math.abs(hostSec - localSec) >= 2) {
      started = candidateAt;
      if (timing) clocks.adjust(timing, candidateAt);
    }
  }

  function readModelLabel(target) {
    if (!target?.querySelector) return '';
    const effortBtn = target.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"]');
    const effort = effortBtn?.getAttribute?.('data-selected-reasoning-effort') ||
      effortBtn?.querySelector?.('[data-reasoning-effort]')?.textContent?.trim() || '';
    let model = target.querySelector('[data-model-selection-label],[data-selected-model]')?.textContent?.trim() || '';
    if (!model && effortBtn?.parentElement) {
      const sib = [...effortBtn.parentElement.querySelectorAll('button')].find(
        (b) => b !== effortBtn && b.textContent?.trim() && /gpt|codex|o[134]|astra|sol|terra|luna/i.test(b.textContent)
      );
      if (sib) model = sib.textContent.trim();
    }
    return model ? (effort ? `${model} · ${effort}` : model) : '';
  }

  function refreshStreamStage(previous) {
    if (live.phase !== 'working' || doc.hidden || demo) return;
    if (chip) updateIsland(live);
    const kind = resolveKind(live);
    if (config.petWorkbench && config.mascot.enabled && kind !== previous) {
      mascot.apply(box, live.phase, kind);
    }
  }

  function onStreamMessage(event) {
    const msg = event?.data;
    if (msg?.type !== 'mcp-notification' || (msg.method !== 'thread/tokenUsage/updated' && msg.method !== 'turn/started')) return;
    if (event.source !== win || event.origin !== win.location?.origin || disposed || !config.enabled) return;
    if (!config.taskIsland && !(config.petWorkbench && config.mascot.enabled)) return;
    const previous = resolveKind(live);
    const { threadId, turnId, turn, tokenUsage } = msg.params || {};
    const key = turnId || turn?.id || '';
    if (typeof threadId !== 'string' || !/^[\w-]{1,100}$/.test(threadId)) return;
    const active = currentThread();
    if (active && !threadId.toLowerCase().includes(active)) return;
    const now = performance.now();

    if (msg.method === 'turn/started') {
      stream = {
        threadId, turnKey: key, stage: 'thinking', tps: 0, cachePct: null,
        baseOut: null, baseReason: null, baseTotal: null,
        lastOut: 0, lastReason: 0, lastTotal: 0,
        turnOut: 0, turnReason: 0, turnTotal: 0,
        lastSampleAt: now, lastSampleOut: 0,
      };
      refreshStreamStage(previous);
      return;
    }

    const tot = tokenUsage?.total || tokenUsage?.total_token_usage;
    const last = tokenUsage?.last || tokenUsage?.last_token_usage;
    const pick = (o, a, b) => {
      const v = o?.[a] ?? o?.[b];
      return Number.isSafeInteger(v) && v >= 0 ? v : null;
    };
    const tOut = pick(tot, 'outputTokens', 'output_tokens');
    const tReason = pick(tot, 'reasoningOutputTokens', 'reasoning_output_tokens') ?? 0;
    const tIn = pick(tot, 'inputTokens', 'input_tokens');
    const tTotal = pick(tot, 'totalTokens', 'total_tokens') ?? (tIn != null && tOut != null ? tIn + tOut : null);
    if (tOut == null && tTotal == null) return;

    const lIn = pick(last, 'inputTokens', 'input_tokens') ?? tIn;
    const lCached = pick(last, 'cachedInputTokens', 'cached_input_tokens') ?? pick(tot, 'cachedInputTokens', 'cached_input_tokens') ?? 0;
    const cachePct = lIn > 0 ? Math.min(100, Math.max(0, (lCached / lIn) * 100)) : null;

    if (!stream || stream.threadId !== threadId || (key && stream.turnKey && stream.turnKey !== key)) {
      stream = {
        threadId, turnKey: key, stage: 'working', tps: 0, cachePct,
        baseOut: tOut ?? 0, baseReason: tReason, baseTotal: tTotal ?? 0,
        lastOut: tOut ?? 0, lastReason: tReason, lastTotal: tTotal ?? 0,
        turnOut: 0, turnReason: 0, turnTotal: 0,
        lastSampleAt: now, lastSampleOut: tOut ?? 0,
      };
    }

    if (stream.baseOut === null) {
      stream.baseOut = tOut ?? 0;
      stream.baseReason = tReason;
      stream.baseTotal = tTotal ?? 0;
      stream.lastOut = stream.baseOut;
      stream.lastReason = stream.baseReason;
      stream.lastTotal = stream.baseTotal;
      stream.lastSampleOut = stream.baseOut;
      stream.lastSampleAt = now;
    }

    const dOut = Math.max(0, (tOut ?? 0) - stream.lastOut);
    const dReason = Math.max(0, tReason - stream.lastReason);
    if (dReason > 0 && dOut === 0) stream.stage = 'thinking';
    else if (dOut > 0) stream.stage = 'generating';

    const dt = now - stream.lastSampleAt;
    const sampleD = Math.max(0, (tOut ?? 0) - stream.lastSampleOut);
    if (dt >= 180 && sampleD > 0) {
      const inst = (sampleD / dt) * 1000;
      stream.tps = stream.tps > 0 ? stream.tps * 0.55 + inst * 0.45 : inst;
      stream.lastSampleAt = now;
      stream.lastSampleOut = tOut ?? 0;
    }

    stream.lastOut = Math.max(stream.lastOut, tOut ?? 0);
    stream.lastReason = Math.max(stream.lastReason, tReason);
    stream.lastTotal = Math.max(stream.lastTotal, tTotal ?? 0);
    stream.turnOut = Math.max(0, stream.lastOut - stream.baseOut);
    stream.turnReason = Math.max(0, stream.lastReason - stream.baseReason);
    stream.turnTotal = Math.max(stream.turnOut + stream.turnReason, stream.lastTotal - stream.baseTotal);
    if (cachePct != null) stream.cachePct = cachePct;

    refreshStreamStage(previous);
  }

  listen(win, 'message', onStreamMessage);

  const size = new ResizeObserver(position);
  listen(doc, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && box?.contains(e.target)) intent = performance.now();
  }, { capture: true });
  listen(doc, 'click', (e) => {
    if (box?.contains(e.target) && e.target.closest?.('button:is([type=submit],[aria-label^="发送"],[aria-label^="Send" i])')) intent = performance.now();
  }, { capture: true });

  function stopFlow() {
    flowAnim?.cancel(); flowAnim = null;
    beam?.remove(); beam = null;
  }

  let effortSession = null;
  function selectedEffort() {
    const button = box.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"]');
    const label = box.querySelector('[data-reasoning-effort]');
    const levels = {minimal:'minimal',low:'low',medium:'medium',high:'high',xhigh:'xhigh',extrahigh:'xhigh',
      max:'xhigh',ultra:'xhigh','极低':'minimal','低':'low','中':'medium','高':'high','极高':'xhigh','超高':'xhigh'};
    for (const raw of [box.dataset.selectedReasoningEffort,button?.dataset.selectedReasoningEffort,
      label?.dataset.reasoningEffort,label?.textContent,button?.textContent,
      effortSession?.threadId === currentThread() && effortSession?.effort]) {
      const key = String(raw || '').toLowerCase().replace(/[\s_-]/g,'');
      if (Object.hasOwn(levels,key)) return levels[key];
    }
  }
  function sweep(end = false) {
    stopFlow();
    if (!config.taskFlow || !moving() || !box?.isConnected || doc.hidden || isAway()) return;
    const w = box.offsetWidth, h = box.offsetHeight;
    if (w < 40 || h < 16) return;
    const ns = 'http://www.w3.org/2000/svg';
    beam = doc.createElementNS(ns, 'svg');
    beam.classList.add('cp-task-flow');
    beam.setAttribute('aria-hidden', 'true');
    const radius = parseFloat(getComputedStyle(box).borderTopLeftRadius) || 18;
    const path = doc.createElementNS(ns, 'rect');
    for (const [k, v] of Object.entries({ x: 1, y: 1, width: w - 2, height: h - 2, rx: radius - 1, pathLength: 1000 })) path.setAttribute(k, v);
    beam.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    beam.setAttribute('preserveAspectRatio', 'none');
    beam.dataset.finish = String(end);
    if (!end && config.effortGlow) {
      const effort = selectedEffort();
      if (effort) beam.dataset.effort = effort;
    }
    beam.append(path.cloneNode(), path.cloneNode(), path.cloneNode(), path);
    box.append(beam);
    const from = end ? -965 : -472, to = end ? -1400 : -1380;
    flowAnim = beam.animate([
      { strokeDashoffset: String(from), opacity: 0 },
      { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.8 },
      { strokeDashoffset: String(to), opacity: 0 },
    ], { duration: end ? 690 : 1020, easing: 'cubic-bezier(.3,.12,.2,1)' });
    const animation = flowAnim;
    animation.onfinish = () => { if (animation === flowAnim) stopFlow(); };
  }

  // Always center to the active main pane directly below the titlebar.
  // Top-anchored (translateX(-50%)) so hover-expanding grows smoothly downward.
  function position() {
    if (!chip || !pane?.isConnected) return;
    const r = pane.getBoundingClientRect();
    const top = bar?.isConnected ? bar.getBoundingClientRect() : null;
    const x = r.left + r.width / 2;
    const y = (top?.width && top.height >= 24) ? top.bottom + 12 : r.top + 12;
    const maxIslandW = Math.max(120, Math.min(416, Math.round(r.width - 24)));
    chip.style.left = Math.round(x) + 'px';
    chip.style.top = Math.round(y) + 'px';
    chip.style.maxWidth = maxIslandW + 'px';
    setAttr(chip, 'data-compact', r.width < 360 ? '' : null);
  }

  function scrollToLatest() {
    if (!pane?.isConnected) return;
    const candidates = [
      pane.querySelector?.('[data-thread-scroll-container],[data-autoscroll-viewport]'),
      ...[...(pane.querySelectorAll?.('[role="main"], .overflow-y-auto, [style*="overflow"]') || [])],
      pane,
    ].filter(Boolean);
    for (const elNode of candidates) {
      if (elNode.scrollHeight > elNode.clientHeight + 24) {
        try { elNode.scrollTo({ top: elNode.scrollHeight, behavior: moving() ? 'smooth' : 'auto' }); }
        catch { elNode.scrollTop = elNode.scrollHeight; }
        return;
      }
    }
  }

  function dropIsland() {
    clearTimeout(clockTimer); clockTimer = 0;
    clearTimeout(expiry); expiry = 0;
    clearTimeout(hoverTimer); hoverTimer = 0;
    clearTimeout(leaveTimer); leaveTimer = 0;
    clearTimeout(returnHoldTimer); returnHoldTimer = 0;
    enter?.cancel(); enter = null; size.disconnect();
    chip?.remove();
    chip = bar = meta = glyph = label = clock = null;
    detTokEl = detCacheEl = detFilesEl = detModelEl = scrollBtnEl = null;
    stamp = ''; placed = false; hovered = expanded = returnPulse = false;
  }

  function tick(running = true) {
    clearTimeout(clockTimer); clockTimer = 0;
    if (!clock) return;
    if (!demo && live.phase === 'working') syncClockFromLive(false);
    const elapsed = Math.max(0, taskNow() - started);
    clock.textContent = fmtElapsed(elapsed);
    if (running && !doc.hidden) {
      clockTimer = setTimeout(tick, Math.ceil(1000 - (elapsed % 1000)));
    }
  }

  function scheduleFade(phase, customMs = 0) {
    clearTimeout(expiry); expiry = 0;
    if (!moving() || hovered || expanded) return;
    const delay = customMs || (phase === 'stopped' ? 810 : 2200);
    expiry = setTimeout(() => {
      if (chip && !hovered && !expanded) {
        enter = chip.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-3px) scale(.96)' }], { duration: 180, fill: 'forwards' });
      }
    }, delay);
  }

  function resolveKind(state) {
    const { phase, activity = 'working' } = state;
    if (phase !== 'working') return phase;
    if (activity && activity !== 'working') return activity;
    if (stream?.stage === 'thinking') return 'thinking';
    if (stream?.stage === 'generating') return 'generating';
    return 'working';
  }

  function setExpanded(next) {
    if (!chip || expanded === next) return;
    expanded = next;
    setAttr(chip, 'data-expanded', expanded ? '1' : null);
  }

  function renderDetails(state, kind) {
    if (!detTokEl) return;
    const running = state.phase === 'working';
    const tokStr = stream?.turnTotal > 0
      ? `+${fmtInt(stream.turnTotal)} tok`
      : stream?.tps > 0 ? `${stream.tps.toFixed(1)} tok/s` : '—';
    const cacheStr = stream?.cachePct != null ? `${stream.cachePct.toFixed(1)}%` : '—';
    const fileParts = [];
    if (state.files > 0) fileParts.push(state.files + text(' 文件', state.files === 1 ? ' file' : ' files'));
    if (state.test === 'passed') fileParts.push(text('通过', 'Passed'));
    else if (state.test === 'failed') fileParts.push(text('失败', 'Failed'));
    else if (kind === 'testing') fileParts.push(text('测试中', 'Testing'));
    const pTurns = !demo ? telemetryProgress.turns : 0;
    const pSteps = !demo ? telemetryProgress.turnSteps : 0;
    const pTotal = !demo ? telemetryProgress.totalSteps : 0;
    if (pSteps > 0) {
      fileParts.push(
        pTotal > pSteps
          ? text(`${pSteps}/${pTotal} 步`, `${pSteps}/${pTotal} steps`)
          : text(`${pSteps} 步`, `${pSteps} steps`)
      );
    } else if (pTurns > 0) {
      fileParts.push(text(`第 ${pTurns} 轮`, `Turn ${pTurns}`));
    }
    const filesStr = fileParts.length ? fileParts.join(' · ') : (running ? text('进行中', 'Active') : text('无改动', 'Clean'));
    detTokEl.textContent = tokStr;
    detCacheEl.textContent = cacheStr;
    detFilesEl.textContent = filesStr;
    const modelStr = readModelLabel(box) || 'Codex';
    detModelEl.textContent = `${text('模型', 'Model')}：${modelStr}`;
  }

  function updateIsland(state, opts = null) {
    const activeReturn = opts?.returnHold && pendingReturn;
    if (!config.taskIsland || !pane || doc.hidden || (state.phase === 'idle' && !activeReturn)) {
      if (chip) dropIsland();
      return;
    }
    const effective = activeReturn ? pendingReturn.state : state;
    const { phase, files, test } = effective;
    const running = phase === 'working';
    const kind = resolveKind(effective);
    const names = {
      working: text('处理中', 'Working'),
      thinking: text('思考中', 'Thinking'),
      generating: text('生成中', 'Generating'),
      searching: text('正在搜索', 'Searching'),
      reading: text('正在阅读', 'Reading'),
      editing: text('正在编辑', 'Editing'),
      running: text('运行命令', 'Running'),
      testing: text('正在测试', 'Testing'),
      approval: text('等待确认', 'Needs input'),
      done: text('回复完成', 'Reply ready'),
      error: text('任务出错', 'Task error'),
      stopped: text('已停止', 'Stopped'),
    };

    if (!chip) {
      label = el('span', 'cp-status-title');
      meta = el('span', 'cp-status-meta');
      glyph = el('span', 'cp-status-glyph');
      clock = el('span', 'cp-status-clock');
      clock.setAttribute('aria-hidden', 'true');
      glyph.setAttribute('aria-hidden', 'true');
      const rowEl = el('div', 'cp-ti-row', glyph, label, meta, clock);

      const mkStat = (lblText) => {
        const valNode = el('span', 'cp-ti-stat-val', '—');
        const card = el('div', 'cp-ti-stat', el('span', 'cp-ti-stat-lbl', lblText), valNode);
        return [card, valNode];
      };
      const [c1, v1] = mkStat(text('本轮产出', 'Turn'));
      const [c2, v2] = mkStat(text('缓存命中', 'Cache'));
      const [c3, v3] = mkStat(text('改动 / 测试', 'Changes'));
      detTokEl = v1; detCacheEl = v2; detFilesEl = v3;
      detModelEl = el('span', 'cp-ti-model');
      scrollBtnEl = el('button', 'cp-ti-scroll-btn', text('跳到最新 ↓', 'Latest ↓'));
      scrollBtnEl.type = 'button';
      scrollBtnEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        scrollToLatest();
      });
      const detailInner = el('div', 'cp-ti-detail-inner',
        el('div', 'cp-ti-stats', c1, c2, c3),
        el('div', 'cp-ti-foot', detModelEl, scrollBtnEl)
      );
      const detailEl = el('div', 'cp-ti-detail', detailInner);

      chip = el('div', 'cp-task-island', rowEl, detailEl);
      chip.setAttribute('role', 'status');
      chip.id = 'codex-prism-task-island';
      chip.addEventListener('pointerenter', () => {
        hovered = true;
        clearTimeout(leaveTimer); leaveTimer = 0;
        clearTimeout(expiry); expiry = 0;
        clearTimeout(returnHoldTimer); returnHoldTimer = 0;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => {
          hoverTimer = 0;
          if (hovered && chip) setExpanded(true);
        }, 120);
      });
      chip.addEventListener('pointerleave', () => {
        hovered = false;
        clearTimeout(hoverTimer); hoverTimer = 0;
        clearTimeout(leaveTimer);
        leaveTimer = setTimeout(() => {
          leaveTimer = 0;
          if (!hovered && chip) {
            setExpanded(false);
            if (live.phase !== 'working' && live.phase !== 'idle') {
              scheduleFade(live.phase, returnPulse ? 2600 : 0);
            } else if (pendingReturn?.shown) {
              scheduleFade(pendingReturn.state.phase, 2200);
              scheduleReturnCleanup(2450);
            }
          }
        }, 180);
      });
      doc.body.append(chip);
      bar = [...doc.querySelectorAll('[data-app-shell-titlebar]')].find((n) => n.offsetWidth);
      size.observe(pane);
      if (bar) size.observe(bar);
      position();
    }

    if (running && !clockTimer) tick(true);

    const pTurns = !demo ? telemetryProgress.turns : 0;
    const pSteps = !demo ? telemetryProgress.turnSteps : 0;
    const pTotal = !demo ? telemetryProgress.totalSteps : 0;
    const tpsRounded = running && stream?.tps > 0 ? stream.tps.toFixed(1) : '';
    const tokDelta = stream?.turnTotal > 0 ? fmtTok(stream.turnTotal) : '';
    const cacheKey = stream?.cachePct != null ? Math.round(stream.cachePct) : '';
    const key = [kind, files, test, pTurns, pSteps, pTotal, tpsRounded, tokDelta, cacheKey, !!demo, +returnPulse, config.language, de.lang, moving()].join(':');
    if (key === stamp) return;

    const prior = chip.dataset.phase;
    stamp = key;
    chip.dataset.phase = kind;
    setAttr(chip, 'data-still', moving() ? null : '');
    setAttr(chip, 'data-morph', moving() ? '1' : null);
    setAttr(chip, 'data-return-pulse', returnPulse ? '1' : null);
    label.textContent = (demo ? text('预览 · ', 'Preview · ') : '') + (names[kind] || names.working);

    glyph.replaceChildren();
    if (running && kind !== 'approval') {
      glyph.append(el('span', 'cp-status-orbit', el('i')));
    } else {
      glyph.append(kind === 'done' ? icon('check', 14) : kind === 'stopped' ? '■' : '!');
    }

    meta.replaceChildren();
    if (pTurns > 0 && pSteps > 0) {
      meta.append(el('span', 'cp-status-steps', text(`第 ${pTurns} 轮 · ${pSteps} 步`, `T${pTurns} · ${pSteps} steps`)));
    } else if (pSteps > 0) {
      meta.append(el('span', 'cp-status-steps', text(`${pSteps} 步`, `${pSteps} steps`)));
    } else if (pTurns > 1) {
      meta.append(el('span', 'cp-status-steps', text(`第 ${pTurns} 轮`, `Turn ${pTurns}`)));
    }
    if (files > 0) meta.append(el('span', '', files + text(' 个文件', files === 1 ? ' file' : ' files')));
    if (test === 'passed' || test === 'failed') {
      const ok = test === 'passed';
      meta.append(el('span', ok ? 'cp-pass' : 'cp-fail', ok ? text('测试通过', 'Tests passed') : text('测试失败', 'Tests failed')));
    } else if (running && tpsRounded) {
      meta.append(el('span', 'cp-status-tps', `${tpsRounded} tok/s`));
    } else if (running && kind === 'thinking' && stream?.turnReason > 0) {
      meta.append(el('span', 'cp-status-tps', `+${fmtTok(stream.turnReason)}`));
    } else if (!running && kind === 'done' && tokDelta) {
      meta.append(el('span', 'cp-status-tps', `+${tokDelta} tok`));
    }

    if (activeReturn && pendingReturn?.durationMs > 0) {
      clearTimeout(clockTimer); clockTimer = 0;
      clock.textContent = fmtElapsed(pendingReturn.durationMs);
    } else if (!running) {
      tick(false);
    }
    renderDetails(effective, kind);

    if (moving() && !placed) {
      enter?.cancel();
      enter = chip.animate(
        [{ transform: 'translateY(-6px) scale(.9)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }],
        { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }
    placed = true;

    clearTimeout(expiry); expiry = 0;
    if (!running) {
      const elapsedMs = activeReturn ? (pendingReturn?.durationMs || 0) : Math.max(0, taskNow() - started);
      const isLongDone = (phase === 'done' || phase === 'error') && elapsedMs >= LONG_TASK_MS;
      if (isLongDone) {
        returnPulse = true;
        setAttr(chip, 'data-return-pulse', '1');
      }
      scheduleFade(phase, activeReturn || isLongDone ? 4200 : 0);
    }
  }

  function scheduleReturnCleanup(delayMs = 4500) {
    clearTimeout(returnHoldTimer);
    returnHoldTimer = setTimeout(() => {
      returnHoldTimer = 0;
      if (hovered || expanded) return;
      pendingReturn = null;
      returnPulse = false;
      if (live.phase === 'idle') dropIsland();
    }, delayMs);
  }

  function triggerPendingReturn() {
    if (!pendingReturn || pendingReturn.shown || doc.hidden || disposed || !config.enabled || !config.taskIsland || !pane?.isConnected) return;
    if (live.phase === 'working') { pendingReturn = null; return; }
    pendingReturn.shown = true;
    returnPulse = true;
    updateIsland(pendingReturn.state, { returnHold: true });
    scheduleReturnCleanup(4500);
  }

  listen(win, 'focus', triggerPendingReturn);
  listen(doc, 'visibilitychange', () => {
    if (!doc.hidden) triggerPendingReturn();
  });

  function paint(state, trigger = false) {
    if (!box || !pane) return;
    const phase = state.phase;
    if (phase !== lastPhase || trigger) {
      if (phase === 'working') {
        pendingReturn = null;
        returnPulse = false;
        clearTimeout(returnHoldTimer); returnHoldTimer = 0;
        if (demo) setStart(taskNow());
        if (trigger) sweep();
      } else if ((phase === 'done' || phase === 'error') && lastPhase === 'working') {
        if (phase === 'done') sweep(true);
        else stopFlow();
        const dur = Math.max(0, taskNow() - started);
        const away = doc.hidden || (typeof doc.hasFocus === 'function' && !doc.hasFocus());
        if (!demo && (away || dur >= LONG_TASK_MS)) {
          pendingReturn = { state: { ...state }, durationMs: dur, shown: !away };
          if (!away) {
            returnPulse = true;
            scheduleReturnCleanup(4500);
          }
        }
      } else {
        stopFlow();
      }
      lastPhase = phase;
    }
    if (!config.taskFlow || !moving()) stopFlow();
    mascot.apply(box, phase, resolveKind(state), !!demo);
    if (phase === 'idle' && pendingReturn?.shown && !doc.hidden) {
      updateIsland(pendingReturn.state, { returnHold: true });
    } else {
      updateIsland(state);
    }
  }

  let demoTimer;
  function endDemo() {
    if (demo) { lastPhase = live.phase; started = timing?.at || 0; dropIsland(); stopFlow(); }
    clearTimeout(demoTimer); demo = null;
  }

  function clear() {
    endDemo(); dropIsland(); stopFlow(); resetStream();
    pendingReturn = null; telemetryTaskStartAt = 0;
    telemetryProgress = { turns: 0, turnSteps: 0, totalSteps: 0 };
    live = { phase: 'idle' }; lastPhase = 'idle'; pane = box = null; started = 0; timing = null;
    if (disposed || !config.enabled) clocks.clear();
  }

  function apply(target, main, state) {
    if (!config.enabled || !config.taskIsland) clocks.clear();
    const same = box === target && pane === main;
    if (!same) { clear(); box = target; pane = main; }
    if (!box || !main) { mascot.apply(null, 'idle'); return; }
    if (state.phase !== live.phase || !config.enabled) endDemo();
    const began = live.phase !== 'working' && state.phase === 'working';
    const start = began && (same || performance.now() - intent < 2800);
    if (began) intent = -Infinity;
    if (state.phase === 'working') {
      const next = clocks.resolve(box, state.turn, began ? null : timing);
      const changed = next !== timing;
      timing = next;
      if (!demo) {
        setStart(next.at);
        if (changed || began) syncClockFromLive(true, state.turn);
      }
      if (began && !next.key) resetStream();
    } else if (live.phase === 'working' && state.phase !== 'idle') {
      clocks.finish(timing, live.turn);
    }
    live = state;
    paint(demo || live, start);
  }

  function preview(activity) {
    if (!box || !config.enabled || doc.hidden) return false;
    endDemo(); stopFlow();
    demo = { phase: 'working', activity };
    paint(demo, true);
    demoTimer = setTimeout(() => {
      demo = { phase: 'done' };
      paint(demo);
      demoTimer = setTimeout(() => {
        endDemo(); paint(live);
      }, 1400);
    }, 2900);
    return true;
  }

  function suspend() {
    const savedReturn = pendingReturn;
    clear();
    pendingReturn = savedReturn;
  }

  function setTelemetry(payload) {
    const sess = payload?.session;
    const active = currentThread();
    const valid = Boolean(sess && sess.matchedExact !== false && (!active || sess.threadId === active));
    effortSession = valid ? {threadId:sess.threadId,effort:sess.effort} : null;
    const ts = valid ? Number(sess.activeTaskStartedAt || 0) : 0;
    telemetryTaskStartAt = Number.isFinite(ts) && ts > 0 ? ts : 0;
    telemetryProgress = valid
      ? {
          turns: Math.max(0, Math.floor(Number(sess.turns) || 0)),
          turnSteps: Math.max(0, Math.floor(Number(sess.turnSteps) || 0)),
          totalSteps: Math.max(0, Math.floor(Number(sess.totalSteps) || 0)),
        }
      : { turns: 0, turnSteps: 0, totalSteps: 0 };
    if (!demo && live.phase === 'working' && telemetryTaskStartAt > 0) {
      syncClockFromLive(false);
      if (clock) clock.textContent = fmtElapsed(taskNow() - started);
    }
    if (!demo && live.phase !== 'idle' && chip && !doc.hidden) {
      updateIsland(live);
    }
  }

  listen(win, 'resize', position);
  return { apply, preview, clear, stopFlow, suspend, setTelemetry };
}
