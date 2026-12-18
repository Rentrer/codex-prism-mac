/* Codex Prism · GPL-3.0-only
 * Dynamic Task Island & Perimeter Flow — main-pane centered below titlebar,
 * live mcp-notification stream awareness (thinking / generating tok/s / delta),
 * multi-session/multi-window task clock sync, smooth width morphing + hover detail drawer,
 * and long-task return hold.
 * Strictly passive: never reads message text or clicks host business controls. */
// A monotonic clock with a common epoch for the main and detached windows.
const taskNow = () => (Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : 0) + performance.now();

// Sidebar rows and notifications can carry either an unqualified ID or host:ID.
function taskIdentity(raw, host) {
  if (typeof raw !== 'string') return null;
  const parts = /^(?:([\w.-]{1,100}):)?([\w-]{1,100})$/.exec(raw);
  if (!parts || (host && parts[1] && host !== parts[1])) return null;
  const owner = host || parts[1] || 'local';
  if (typeof owner !== 'string' || !/^[\w.-]{1,100}$/.test(owner)) return null;
  const id = parts[2].toLowerCase();
  return { id, scope: owner + ':' + id };
}

const taskTurnKey = turn => turn?.closest?.('[data-content-search-turn-key]')?.dataset?.contentSearchTurnKey || turn?.dataset?.turnId;

function mountTaskClocks(isActive, onChange, onCountChange) {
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
  // A thread can have only one running turn. A newer start or a terminal
  // thread status also retires a background turn whose completion was missed.
  function retire(scope, exceptId) {
    for (const item of records.values()) {
      if (!item.running || item.scope !== scope || item.id === exceptId) continue;
      item.running = false;
      if (!isActive(item)) records.delete(item.key);
    }
  }
  listen(win, 'message', (event) => {
    const msg = event?.data;
    if (msg?.type !== 'mcp-notification' || !['turn/started','turn/completed','thread/status/changed'].includes(msg.method) || !enabled() ||
       event.source !== win || event.origin !== win.location?.origin) return;
    const { threadId, turnId, turn } = msg.params || {};
    const id = turnId || turn?.id;
    const thread = taskIdentity(threadId, msg.hostId);
    if (!thread) return;
    const { scope } = thread;
    if (msg.method === 'thread/status/changed') {
      if (['idle','systemError','notLoaded'].includes(msg.params.status?.type)) {
        retire(scope);
        onCountChange();
      }
      return;
    }
    if (!valid(id)) return;
    if (msg.method === 'turn/completed') {
      const record = records.get(scope + '/' + id);
      // Keep the visible clock until the host renders its final state.
      if (record) {
        record.running = false;
        if (!isActive(record)) records.delete(record.key);
        onCountChange();
      }
      return;
    }
    const raw = turn?.startedAtMs ?? turn?.startedAt;
    const at = Number.isFinite(raw) && raw < 1e11 ? raw * 1000 : raw;
    const reported = plausible(at);
    retire(scope, id);
    remember(scope, id, reported ? Math.min(at, taskNow()) : taskNow(), { fromHost: true, reported }).running = true;
    onCountChange();
  });
  function otherTasks(scope) {
    if (!scope) return 0;
    const others = new Set();
    for (const item of records.values()) {
      if (item.running && item.scope !== scope && plausible(item.at)) others.add(item.scope);
    }
    return others.size;
  }
  function resolve(box, turn, previous) {
    if (!enabled()) return previous || { at: taskNow() };
    const id = taskTurnKey(turn);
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
  const peek = (scope, id) => records.get(scope + '/' + id);
  return { resolve, adjust, finish, clear, otherTasks, getSelectedScope, peek };
}

function mountTaskFeedback(currentThread = () => '', isAway = () => false) {
  const LONG_TASK_MS = 20_000;
  let box, pane, bar, chip, ui, beam, flowAnim, enter, expiry, clockTimer;
  let clock, pinned = false, fading = false;
  const animateIsland = () => moving() && !doc.hidden && !config.performanceMode;
  let live = { phase: 'idle' }, demo, started = null, stamp = '', lastPhase = 'idle', placed = false;
  let intent = -Infinity, timing = null;
  let telemetryTaskStartAt = 0;
  let telemetryProgress = { calls: null, context: null };
  function resetTelemetry() {
    telemetryTaskStartAt = 0;
    telemetryProgress = { calls: null, context: null };
  }
  let hovered = false, expanded = false, hoverTimer = 0, leaveTimer = 0;
  let pendingReturn = null, returnHoldTimer = 0, returnPulse = false;
  let finalDuration = null;

  // A host-reported start can predate the local monotonic clock's origin.
  const elapsedSince = at => Number.isFinite(at) ? Math.max(0, taskNow() - at) : 0;
  const finishedElapsed = () => demo ? elapsedSince(started) : finalDuration ?? 0;
  const terminal = phase => phase === 'done' || phase === 'error' || phase === 'stopped';

  function setStart(at) {
    if (started === at) return;
    started = at;
    if (clock) tick();
  }
  const isActive = (record) => record === timing && live.phase === 'working';
  const clocks = mountTaskClocks(isActive, (record) => {
    if (!demo && isActive(record)) setStart(record.at);
  }, () => {
    if (chip && !doc.hidden && !demo && live.phase === 'working') updateIsland(live);
  });

  // Passive live token stream state (numeric counts only, zero text)
  let stream = null, suspended = null;
  const resetStream = () => { stream = null; };
  function activeScope(target = box) {
    const selected = clocks.getSelectedScope(target);
    const active = currentThread(target);
    if (!active) return selected || timing?.scope;
    const id = active.toLowerCase();
    if (id.includes(':')) return active;
    return selected?.endsWith(':' + id) ? selected : timing?.scope?.endsWith(':' + id) ? timing.scope : '';
  }
  function matchesThread(thread, target = box) {
    const scope = activeScope(target);
    if (scope) return scope === thread.scope;
    const active = currentThread(target);
    if (active) return active.toLowerCase() === thread.id;
    // A missing sidebar is not a switch. Keep counting other starts in clocks.
    return !stream || stream.finished || stream.thread.scope === thread.scope;
  }
  function newStream(thread, turnKey, stage) {
    return { thread, turnKey, stage, sawStart: stage === 'thinking', plan: null, tps: 0, cachePct: null, context: null,
      baseOut: null, lastOut: 0, lastSampleOut: 0, lastReason: 0, lastSampleAt: performance.now(),
      turnOut: null, samples: [] };
  }

  function planCounts(plan) {
    // Only count status enums. Do not inspect step text or explanation.
    if (!Array.isArray(plan) || !plan.length) return null;
    let done = 0;
    for (const item of plan) {
      const status = item?.status;
      if (status === 'completed') done++;
      else if (status !== 'pending' && status !== 'inProgress' && status !== 'in_progress') return null;
    }
    return { done, total: plan.length };
  }

  function contextPercent(used, limit) {
    return Number.isSafeInteger(used) && used >= 0 && Number.isSafeInteger(limit) && limit > 0
      ? Math.min(100, Math.round(100 * used / limit)) : null;
  }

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
    let hostSec = stream?.previousTurn ? -1 : readHostElapsedSec(turnNode);
    if (hostSec < 0 && telemetryTaskStartAt > 0) {
      const diff = Math.floor((Date.now() - telemetryTaskStartAt) / 1000);
      if (diff >= 0 && diff < 86400) hostSec = diff;
    }
    if (hostSec < 0) return;
    const now = taskNow();
    const candidateAt = now - hostSec * 1000;
    const localSec = Number.isFinite(started) ? Math.max(0, Math.floor((now - started) / 1000)) : -1;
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
    const label = target.querySelector('[data-model-selection-label],[data-selected-model]');
    let model = label?.getAttribute?.('data-selected-model') || label?.textContent?.trim() || '';
    if (!model && effortBtn?.parentElement) {
      const sib = [...effortBtn.parentElement.querySelectorAll('button')].find(
        (b) => b !== effortBtn && b.textContent?.trim() && /gpt|codex|o[134]|astra|sol|terra|luna/i.test(b.textContent)
      );
      if (sib) model = sib.textContent.trim();
    }
    return model ? (effort ? `${model} · ${effort}` : model) : '';
  }

  const modelControls = '[data-model-selection-label],[data-selected-model],[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"],[data-reasoning-effort]';
  function refreshModel() {
    if (ui && !doc.hidden) write(ui.model, text('模型：', 'Model: ') + (readModelLabel(box) || 'Codex'));
  }
  // Only watch the open drawer's composer. Ignore typing and unrelated UI changes.
  const modelObserver = typeof MutationObserver === 'undefined' ? null : new MutationObserver(changes => {
    for (const change of changes) {
      const parent = change.target.nodeType === 1 ? change.target : change.target.parentElement;
      if (change.type === 'attributes' || parent?.closest(modelControls) ||
          [...change.addedNodes, ...change.removedNodes].some(n=>n.matches?.(modelControls) || n.querySelector?.(modelControls))) {
        refreshModel();
        break;
      }
    }
  });
  function watchModel() {
    modelObserver?.disconnect();
    if (!expanded || !box) return;
    refreshModel();
    modelObserver?.observe(box, {subtree:true,childList:true,characterData:true,
      attributeFilter:['data-selected-model','data-selected-reasoning-effort','data-model-selection-label','data-reasoning-effort']});
  }

  function refreshStreamStage(previous) {
    if (live.phase !== 'working' || doc.hidden || demo) return;
    if (chip) updateIsland(live);
    const kind = resolveKind(live);
    if (config.petWorkbench && config.mascot.enabled && kind !== previous) {
      mascot.apply(box, live.phase, kind);
    }
  }

  function finishSuspended(phase) {
    if (!suspended.working) return;
    suspended.durationMs ??= elapsedSince(suspended.at);
    if (phase === 'done' || phase === 'error') {
      pendingReturn = { state: {phase}, durationMs: suspended.durationMs, shown:false };
    }
    suspended.working = false;
    if (stream && stream.turnKey === suspended.key) stream.finished = true;
    const record = suspended.scope && suspended.key && clocks.peek(suspended.scope, suspended.key);
    if (record) clocks.finish(record);
  }

  function onStreamMessage(event) {
    const msg = event?.data;
    if (msg?.type !== 'mcp-notification' ||
        !['thread/tokenUsage/updated', 'turn/started', 'turn/plan/updated', 'turn/completed'].includes(msg.method)) return;
    if (event.source !== win || event.origin !== win.location?.origin || disposed || !config.enabled) return;
    if (doc.hidden && (!suspended || !config.taskIsland)) return;
    if (!config.taskIsland && !(config.petWorkbench && config.mascot.enabled)) return;
    const previous = resolveKind(live);
    const { threadId, turnId, turn, tokenUsage } = msg.params || {};
    const key = turnId || turn?.id;
    const thread = taskIdentity(threadId, msg.hostId);
    if (!thread || typeof key !== 'string' || !/^[\w-]{1,100}$/.test(key)) return;
    if (suspended) {
      // No sidebar, transcript or composer queries during sleep.
      const owner = suspended.scope ? thread.scope === suspended.scope
        : suspended.id ? thread.id === suspended.id : key === suspended.key;
      if (!owner || (msg.method !== 'turn/started' && suspended.key && key !== suspended.key)) return;
      if (msg.method === 'turn/completed') {
        const phase = turn?.status === 'completed' ? 'done' : turn?.status === 'failed' ? 'error' : null;
        if (suspended.key === key && (phase || turn?.status === 'interrupted')) finishSuspended(phase);
        return;
      }
    } else if (msg.method === 'turn/completed' || !matchesThread(thread)) return;
    const sameThread = stream?.thread.scope === thread.scope;
    const sameTurn = sameThread && stream.turnKey === key;
    if (msg.method === 'turn/started') {
      if (sameTurn) return;
      if (suspended) {
        suspended.scope = thread.scope;
        suspended.key = key;
        suspended.at = taskNow();
        suspended.working = true;
        suspended.durationMs = null;
        pendingReturn = null;
      } else if (!sameThread && !activeScope() && !currentThread() && timing?.id && timing.id !== key) return;
      const previousTurn = !suspended && timing?.id !== key ? timing?.id : null;
      const nextTurn = !!stream || !!previousTurn;
      const baseline = sameThread && stream.baseOut !== null ? stream : null;
      stream = newStream(thread, key, 'thinking');
      if (nextTurn) {
        stream.previousTurn = previousTurn;
        stream.previousStart = telemetryTaskStartAt;
        resetTelemetry();
        if (!suspended && live.phase === 'working' && timing?.id !== key) {
          // The notification can lead the transcript by several layout passes.
          if (timing?.scope === thread.scope && !timing.running) clocks.finish(timing, live.turn);
          timing = clocks.peek(thread.scope, key) || { id:key, scope:thread.scope, at:taskNow() };
          if (!demo) setStart(timing.at);
        }
      }
      if (baseline) {
        stream.baseOut = stream.lastOut = stream.lastSampleOut = baseline.lastOut;
        stream.lastReason = baseline.lastReason;
      }
      refreshStreamStage(previous);
      return;
    }
    // Late events must never replace the current turn. A mounted transcript can
    // also identify the turn when Prism was loaded after its start notification.
    if (!sameTurn && timing?.id && timing.id !== key) return;
    if (!sameTurn && stream) return;
    if (msg.method === 'turn/plan/updated') {
      if (!config.taskIsland || demo || (!sameTurn && (suspended?.key || timing?.id) !== key)) return;
      stream ??= newStream(thread, key, 'working');
      stream.plan = planCounts(msg.params.plan);
      refreshStreamStage(previous);
      return;
    }
    const now = performance.now();
    const tot = tokenUsage?.total || tokenUsage?.total_token_usage;
    const last = tokenUsage?.last || tokenUsage?.last_token_usage;
    const pick = (o, a, b) => {
      const v = o?.[a] ?? o?.[b];
      return Number.isSafeInteger(v) && v >= 0 ? v : null;
    };
    const tOut = pick(tot, 'outputTokens', 'output_tokens');
    const tReason = pick(tot, 'reasoningOutputTokens', 'reasoning_output_tokens') ?? 0;
    const tIn = pick(tot, 'inputTokens', 'input_tokens');
    if (tOut == null) return;

    const lIn = pick(last, 'inputTokens', 'input_tokens') ?? tIn;
    const lCached = pick(last, 'cachedInputTokens', 'cached_input_tokens') ?? pick(tot, 'cachedInputTokens', 'cached_input_tokens') ?? 0;
    const cachePct = lIn > 0 ? Math.min(100, Math.max(0, (lCached / lIn) * 100)) : null;

    stream ??= newStream(thread, key, 'working');
    const limit = tokenUsage.modelContextWindow ?? tokenUsage.model_context_window;
    const context = contextPercent(pick(last, 'totalTokens', 'total_tokens'), limit);
    if (context != null) stream.context = context;
    if (stream.baseOut === null) {
      // Only credit the latest response when we saw this turn start.
      // A late attachment cannot attribute previous usage to this turn.
      const recent = stream.sawStart ? pick(last, 'outputTokens', 'output_tokens') : null;
      const first = recent > 0 && recent <= tOut ? recent : 0;
      const reasoning = pick(last, 'reasoningOutputTokens', 'reasoning_output_tokens') ?? 0;
      stream.baseOut = stream.lastOut = stream.lastSampleOut = tOut - first;
      stream.lastReason = tReason - Math.min(first, reasoning, tReason);
      if (!first) stream.lastSampleAt = now;
    }
    const dOut = Math.max(0, tOut - stream.lastOut);
    const dReason = Math.max(0, tReason - stream.lastReason);
    if (dReason > 0 && dReason >= dOut) stream.stage = 'thinking';
    else if (dOut > 0) stream.stage = 'generating';

    const dt = now - stream.lastSampleAt;
    const sampleD = Math.max(0, tOut - stream.lastSampleOut);
    if (!suspended && live.activity !== 'approval' && dt >= 180 && sampleD > 0) {
      const inst = (sampleD / dt) * 1000;
      stream.lastSampleAt = now;
      stream.lastSampleOut = tOut;
      // Batched IPC can produce implausible rates. Keep its output count.
      if (inst <= 600) {
        stream.rateAt = now;
        const motion = animateIsland() && config.taskIsland;
        stream.tps = stream.tps > 0 ? stream.tps * .55 + inst * .45 : inst;
        if (motion) {
          stream.samples.push(stream.tps);
          if (stream.samples.length > 16) stream.samples.shift();
        }
      }
    }

    stream.lastOut = Math.max(stream.lastOut, tOut);
    stream.lastReason = Math.max(stream.lastReason, tReason);
    stream.turnOut = stream.lastOut - stream.baseOut;
    if (cachePct != null) stream.cachePct = cachePct;

    refreshStreamStage(previous);
  }

  listen(win, 'message', onStreamMessage);

  const size = new ResizeObserver(position);
  listen(doc, 'keydown', (e) => {
    if (e.key === 'Escape' && expanded && !e.isComposing && (pinned || hovered || chip?.contains(e.target))) {
      if (chip.contains(e.target)) ui.row.focus?.({ preventScroll: true });
      closeDrawer();
      return;
    }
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
    const bottom = Math.min(win.innerHeight || r.bottom, r.bottom ?? r.top + r.height);
    const room = Math.floor(bottom - y);
    const limit = Math.min(280, Math.max(166, Math.floor(room * .45)));
    ui.inner.style.maxHeight = Math.max(0, Math.min(limit, room - 42)) + 'px';
    setAttr(chip, 'data-tiny', r.width < 282 ? '' : null);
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
    modelObserver?.disconnect();
    clearTimeout(clockTimer); clockTimer = 0;
    clearTimeout(expiry); expiry = 0;
    clearTimeout(hoverTimer); hoverTimer = 0;
    clearTimeout(leaveTimer); leaveTimer = 0;
    clearTimeout(returnHoldTimer); returnHoldTimer = 0;
    enter?.cancel(); enter = null; size.disconnect();
    chip?.remove();
    chip = bar = clock = ui = null;
    stamp = ''; placed = false; hovered = expanded = pinned = fading = returnPulse = false;
  }

  function tick() {
    clearTimeout(clockTimer); clockTimer = 0;
    if (!clock) return;
    if (!demo && live.phase === 'working') syncClockFromLive(false);
    const elapsed = elapsedSince(started);
    clock.textContent = fmtElapsed(elapsed);
    if (!doc.hidden) {
      clockTimer = setTimeout(tick, Math.ceil(1000 - (elapsed % 1000)));
      if (!demo && live.phase === 'working' && stream?.tps && performance.now() - stream.rateAt >= 3000) {
        resetRate(stream);
        updateIsland(live);
      }
    }
  }

  function resetRate(data) {
    data.tps = 0;
    data.lastSampleOut = data.lastOut;
    data.lastSampleAt = performance.now();
  }

  function scheduleFade(phase, customMs = 0) {
    clearTimeout(expiry); expiry = 0;
    if (!animateIsland() || hovered || expanded) return;
    const delay = customMs || (phase === 'stopped' ? 810 : 2200);
    expiry = setTimeout(() => {
      if (chip && !hovered && !expanded) {
        fading = true;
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
    if (!chip) return;
    const changed = expanded !== next;
    expanded = next;
    if (changed) watchModel();
    setAttr(chip, 'data-expanded', next ? '1' : null);
    setAttr(chip, 'data-pinned', pinned ? '1' : null);
    setAttr(ui.row, 'aria-expanded', String(next));
    setAttr(ui.row, 'aria-pressed', String(pinned));
    setAttr(ui.drawer, 'inert', next ? null : '');
    ui.row.title = pinned ? text('取消固定', 'Unpin') : text('点击固定详情', 'Pin details');
    if (!next) ui.inner.scrollTop = 0;
  }

  function holdDrawer() {
    clearTimeout(hoverTimer); clearTimeout(leaveTimer);
    clearTimeout(expiry); clearTimeout(returnHoldTimer);
    if (fading) { enter?.cancel(); fading = false; }
  }

  function closeDrawer() {
    holdDrawer();
    // An explicit close releases the hover hold until the next pointerenter.
    hovered = pinned = false;
    setExpanded(false);
    if (live.phase === 'idle' && !demo && !pendingReturn?.shown) dropIsland();
    else if (pendingReturn?.shown) {
      scheduleFade(pendingReturn.state.phase, 2200);
      scheduleReturnCleanup(2450);
    } else if (live.phase !== 'working') scheduleFade(live.phase);
  }

  let fileDragDepth = 0;
  const endFileDrag = () => { fileDragDepth = 0; };
  listen(win, 'dragenter', ev => {
    if (!ev.dataTransfer?.types?.includes('Files')) return;
    fileDragDepth++;
    if (!chip || pinned || !hovered) return;
    closeDrawer();
  }, {capture:true, passive:true});
  listen(win, 'dragleave', ev => {
    if (!ev.relatedTarget) endFileDrag();
    else if (fileDragDepth) fileDragDepth--;
  }, {capture:true, passive:true});
  for (const event of ['drop','dragend','blur']) listen(win, event, endFileDrag, {capture:true, passive:true});

  function mountIsland() {
    const label = el('span', 'cp-status-title');
    label.setAttribute('role', 'status');
    const orbit = el('span', 'cp-status-orbit', el('i'));
    const mark = el('span', 'cp-ti-mark');
    const check = el('span', 'cp-ti-check', icon('check', 14));
    const glyph = el('span', 'cp-status-glyph', orbit, mark, check);
    glyph.setAttribute('aria-hidden', 'true');
    const steps = el('span', 'cp-status-steps');
    const files = el('span', 'cp-status-files');
    const passed = el('span', 'cp-pass');
    const failed = el('span', 'cp-fail');
    const speed = el('span', 'cp-status-tps');
    const meta = el('span', 'cp-status-meta', steps, files, passed, speed);
    clock = el('span', 'cp-status-clock');
    const pin = el('span', 'cp-ti-pin', icon('pin', 13));
    const row = el('button', 'cp-ti-row', glyph, label, failed, meta, clock, pin);
    row.type = 'button';
    row.setAttribute('aria-controls', 'cp-ti-drawer');

    const ns = 'http://www.w3.org/2000/svg';
    const wave = doc.createElementNS(ns, 'svg');
    wave.setAttribute('viewBox', '0 0 48 14');
    wave.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(ns, 'path');
    wave.append(path);
    const stats = el('div', 'cp-ti-stats');
    const captions = [];
    const stat = (zh, en, extra) => {
      const value = el('span', 'cp-ti-stat-val', '—');
      const caption = el('span');
      captions.push({caption, zh, en});
      const name = el('span', 'cp-ti-stat-lbl', caption, extra);
      stats.append(el('div', 'cp-ti-stat', name, value));
      return value;
    };
    const output = stat('本轮输出', 'Output');
    const rate = stat('速率', 'Speed', wave);
    const cache = stat('缓存命中', 'Cache');
    const changes = stat('改动 / 测试', 'Changes');
    const calls = stat('工具调用', 'Tool calls');
    const context = stat('上下文', 'Context');
    const fill = el('div', 'cp-ti-fill');
    const progress = el('div', 'cp-ti-progress', fill);
    progress.setAttribute('role', 'progressbar');
    const fraction = el('span', 'cp-ti-fraction');
    const planRow = el('div', 'cp-ti-plan', progress, fraction);
    const model = el('span', 'cp-ti-model');
    const background = el('span', 'cp-ti-background');
    const jump = el('button', 'cp-ti-scroll-btn');
    jump.type = 'button';
    jump.addEventListener('click', ev => { ev.stopPropagation(); scrollToLatest(); });
    const inner = el('div', 'cp-ti-detail-inner', planRow, stats, el('div', 'cp-ti-foot', model, background, jump));
    const drawer = el('div', 'cp-ti-detail', inner);
    drawer.id = 'cp-ti-drawer';
    ui = { row, label, orbit, mark, check, steps, files, passed, failed, speed, drawer, inner, captions, jump,
      output, rate, cache, changes, calls, context, path, planRow, progress, fill, fraction, model, background };
    chip = el('div', 'cp-task-island', row, drawer);
    chip.id = 'codex-prism-task-island';
    setExpanded(false);
    row.addEventListener('click', ev => {
      ev.stopPropagation();
      if (pinned) closeDrawer();
      else { holdDrawer(); pinned = true; setExpanded(true); }
    });
    const beginHover = ev => {
      if (fileDragDepth || ev?.buttons || ev?.pointerType === 'touch') return;
      hovered = true;
      holdDrawer();
      if (!expanded) hoverTimer = setTimeout(() => {
        if (!fileDragDepth && hovered && chip) setExpanded(true);
      }, 170);
    };
    chip.addEventListener('pointerenter', beginHover);
    // Native file drags suppress pointer motion. A cancelled drag can miss its final leave.
    chip.addEventListener('pointermove', ev => {
      if (!fileDragDepth || !ev.isTrusted || ev.buttons || ev.pointerType !== 'mouse') return;
      endFileDrag();
      beginHover(ev);
    }, {passive:true});
    chip.addEventListener('pointerleave', () => {
      hovered = false;
      clearTimeout(hoverTimer); clearTimeout(leaveTimer);
      if (!pinned) leaveTimer = setTimeout(() => {
        if (!hovered && !pinned && chip) closeDrawer();
      }, 230);
    });
    doc.body.append(chip);
    bar = [...doc.querySelectorAll('[data-app-shell-titlebar]')].find(n => n.offsetWidth);
    size.observe(pane);
    if (bar) size.observe(bar);
    position();
  }

  function write(node, value, smooth = false) {
    if (node.textContent === value) return;
    node.textContent = value;
    if (smooth) for (const animation of node.getAnimations?.() || []) animation.cancel();
    if (smooth && expanded && animateIsland() && value !== '—') {
      node.animate([{ opacity: .62, transform: 'translateY(1px)' }, { opacity: 1, transform: 'none' }],
        { duration: 145, easing: 'ease-out' });
    }
  }

  function renderDetails(state, kind, plan, calls, context, data, speed) {
    const fraction = plan ? plan.done + '/' + plan.total : '';
    ui.planRow.hidden = !plan;
    if (plan) {
      write(ui.fraction, fraction);
      setAttr(ui.progress, 'aria-valuenow', plan.done);
      setAttr(ui.progress, 'aria-valuemax', plan.total);
      ui.fill.style.transform = 'scaleX(' + plan.done / plan.total + ')';
    }
    const parts = [];
    if (state.files > 0) parts.push(fmtInt(state.files) + text(' 文件', state.files === 1 ? ' file' : ' files'));
    if (state.test === 'passed') parts.push(text('通过', 'Passed'));
    else if (state.test === 'failed') parts.push(text('失败', 'Failed'));
    else if (kind === 'testing') parts.push(text('测试中', 'Testing'));
    write(ui.changes, parts.join(' · ') || '—');
    write(ui.calls, calls == null ? '—' : fmtInt(calls), true);
    write(ui.context, context == null ? '—' : context + '%', true);
    write(ui.output, data?.turnOut > 0 ? '+' + fmtInt(data.turnOut) + ' tok' : '—');
    write(ui.rate, speed || '—');
    write(ui.cache, data?.cachePct == null ? '—' : data.cachePct.toFixed(1) + '%', true);
    const samples = data?.samples;
    if (samples && !animateIsland()) samples.length = 0;
    if (samples?.length > 1) {
      const peak = Math.max(1, ...samples);
      const line = samples.map((v, i) => (i ? 'L' : 'M') + (i * 48 / (samples.length - 1)).toFixed(1) +
        ' ' + (13 - 12 * v / peak).toFixed(1)).join(' ');
      setAttr(ui.path, 'd', line);
    } else setAttr(ui.path, 'd', null);
  }

  function updateIsland(state, opts = null) {
    const activeReturn = opts?.returnHold && pendingReturn;
    if (chip && config.taskIsland && !doc.hidden && state.phase === 'idle' && !activeReturn && (pinned || expanded)) {
      translateDrawer();
      return;
    }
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

    if (!chip) mountIsland();
    if (running && !clockTimer) tick();
    const data = demo ? null : stream;
    if (data && kind === 'approval') {
      resetRate(data);
      data.samples.length = 0;
    }
    const others = demo ? 0 : clocks.otherTasks(data?.thread.scope || activeScope());
    const plan = data?.plan;
    const calls = demo ? null : telemetryProgress.calls;
    const context = demo ? null : data?.context ?? telemetryProgress.context;
    const speed = running && data?.tps > 0
      ? (data.tps >= 10000 ? fmtTok(data.tps) : data.tps.toFixed(1)) + ' tok/s' : '';
    const animated = animateIsland();
    const key = [kind, files, test, calls, context, plan?.done, plan?.total, speed, data?.turnOut,
      data?.cachePct?.toFixed(1), others, !!demo, +returnPulse, config.language, de.lang, animated].join(':');
    if (key === stamp) return;
    translateDrawer();

    const prior = chip.dataset.phase;
    stamp = key;
    chip.dataset.phase = kind;
    if (!animated) {
      for (const animation of chip.getAnimations?.({subtree:true}) || []) animation.cancel();
    }
    if (running && fading) { enter?.cancel(); fading = false; }
    setAttr(chip, 'data-still', animated ? null : '');
    setAttr(chip, 'data-morph', animated ? '1' : null);
    setAttr(chip, 'data-return-pulse', returnPulse ? '1' : null);
    write(ui.label, (demo ? text('预览 · ', 'Preview · ') : '') + (names[kind] || names.working));
    if (prior !== kind) {
      ui.orbit.hidden = !running || kind === 'approval';
      ui.check.hidden = kind !== 'done';
      write(ui.mark, kind === 'stopped' ? '■' : ['approval','error'].includes(kind) ? '!' : '');
      if (kind === 'approval' && animated) ui.mark.animate([{opacity:.55},{opacity:1}],{duration:180});
      if (animated && prior) ui.label.animate([{opacity:.45, transform:'translateY(2px)'}, {opacity:1, transform:'none'}],
        {duration:160, easing:'ease-out'});
    }
    const progress = plan ? plan.done + '/' + plan.total + text(' 步', ' steps')
      : calls > 0 ? calls + text(' 次调用', calls === 1 ? ' call' : ' calls') : '';
    write(ui.steps, progress);
    setAttr(ui.steps, 'data-fraction', plan ? plan.done + '/' + plan.total : null);
    write(ui.files, files > 0 ? files + text(' 个文件', files === 1 ? ' file' : ' files') : '');
    write(ui.passed, test === 'passed' ? text('测试通过', 'Tests passed') : '');
    write(ui.failed, test === 'failed' ? text('测试失败', 'Tests failed') : '');
    write(ui.speed, test === 'failed' || test === 'passed' ? '' : speed ||
      (kind === 'done' && data?.turnOut > 0 ? '+' + fmtTok(data.turnOut) + ' tok' : ''));
    setAttr(chip, 'data-plan', plan ? '' : null);

    write(ui.background, others ? text('另有 ' + others + ' 个任务', '+' + others + ' running') : '');
    renderDetails(effective, kind, plan, calls, context, data, speed);

    if (animated && !placed) {
      enter?.cancel();
      enter = chip.animate(
        [{ transform: 'translateY(-6px) scale(.9)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }],
        { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }
    placed = true;

    clearTimeout(expiry); expiry = 0;
    if (!running) {
      clearTimeout(clockTimer); clockTimer = 0;
      const elapsedMs = activeReturn ? pendingReturn.durationMs : finishedElapsed();
      clock.textContent = fmtElapsed(elapsedMs);
      const isLongDone = (phase === 'done' || phase === 'error') && elapsedMs >= LONG_TASK_MS;
      if (isLongDone) {
        returnPulse = true;
        setAttr(chip, 'data-return-pulse', '1');
      }
      scheduleFade(phase, activeReturn || isLongDone ? 4200 : 0);
    }
  }

  function translateDrawer() {
    const language = text('zh','en');
    if (ui.language === language) return;
    ui.language = language;
    refreshModel();
    for (const {caption,zh,en} of ui.captions) write(caption,text(zh,en));
    write(ui.jump,text('跳到最新 ↓','Latest ↓'));
    setAttr(ui.progress,'aria-label',text('任务计划','Task plan'));
    ui.row.title = pinned ? text('取消固定','Unpin') : text('点击固定详情','Pin details');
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
        const dur = finishedElapsed();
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
    if (demo) { lastPhase = live.phase; started = timing?.at ?? null; dropIsland(); stopFlow(); }
    clearTimeout(demoTimer); demo = null;
  }

  function clear() {
    endDemo(); dropIsland(); stopFlow(); resetStream();
    suspended = null;
    pendingReturn = null; finalDuration = null; resetTelemetry();
    live = { phase: 'idle' }; lastPhase = 'idle'; pane = box = null; started = null; timing = null;
    if (disposed || !config.enabled) clocks.clear();
  }

  function apply(target, main, state) {
    const waking = !!suspended;
    const turn = taskTurnKey(state.turn);
    let resumeAt = null;
    if (!config.enabled || !config.taskIsland) clocks.clear();
    if (suspended && config.enabled && config.taskIsland) {
      // With deep sleep off, the host can finish while the island is detached.
      if (doc.hidden && suspended.working && terminal(state.phase) && (!turn || turn === suspended.key)) {
        finishSuspended(state.phase);
      }
      if (doc.hidden || !target || !main) return;
      box = target; pane = main;
      const scope = activeScope();
      const id = currentThread()?.toLowerCase();
      if ((scope && suspended.scope && scope !== suspended.scope) ||
          (id && suspended.id && id !== suspended.id) ||
          (turn && suspended.key && turn !== suspended.key)) {
        clear();
      } else {
        if (suspended.working) resumeAt = suspended.at;
        if (terminal(state.phase)) {
          started = suspended.at;
          finalDuration = pendingReturn?.durationMs ?? suspended.durationMs ?? elapsedSince(started);
          // The host is showing the result now. A later focus must not replay it.
          pendingReturn = null;
          if (stream) stream.finished = true;
        }
        if (stream) {
          stream.lastSampleAt = performance.now();
          stream.lastSampleOut = stream.lastOut;
        }
        suspended = null;
        if (state.phase === 'idle') triggerPendingReturn();
      }
    }
    const same = box === target && pane === main;
    if (!same) {
      const continuing = target && main && state.phase === 'working' && live.phase === 'working' &&
        (turn ? turn === (stream?.turnKey || timing?.id) : state.turn && state.turn === live.turn) &&
        (!stream || matchesThread(stream.thread, target));
      if (continuing) {
        stopFlow();
        if (chip && pane !== main) {
          if (pane) size.unobserve(pane);
          size.observe(main);
        }
        stamp = '';
      } else clear();
      box = target; pane = main;
      if (continuing) {
        position();
        if (expanded) watchModel();
        else refreshModel();
      }
    }
    if (!box || !main) { mascot.apply(null, 'idle'); return; }
    if (state.phase !== live.phase || !config.enabled) endDemo();
    const began = live.phase !== 'working' && state.phase === 'working';
    const start = began && !waking && (same || performance.now() - intent < 2800);
    if (began) intent = -Infinity;
    if (state.phase === 'working') {
      finalDuration = null;
      const waiting = timing && stream?.previousTurn && turn === stream.previousTurn && matchesThread(stream.thread);
      const next = waiting ? timing : clocks.resolve(box, state.turn, began ? null : timing);
      if (stream && turn === stream.turnKey) stream.previousTurn = null;
      if (resumeAt != null) clocks.adjust(next, resumeAt);
      const changed = next !== timing;
      timing = next;
      if (stream && ((next.id && stream.turnKey !== next.id) ||
          !matchesThread(stream.thread) || (began && stream.finished))) {
        resetStream();
        resetTelemetry();
      }
      if (!demo) {
        setStart(next.at);
        if (changed || began) syncClockFromLive(true, state.turn);
      }
    } else if (live.phase === 'working') {
      if (stream) stream.finished = true;
      if (state.phase !== 'idle') clocks.finish(timing, live.turn);
    }
    if (terminal(state.phase)) finalDuration ??= elapsedSince(started);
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
    if (suspended) return;
    const savedReturn = pendingReturn, savedStream = stream;
    const snapshot = {
      scope: stream?.thread.scope || activeScope(), id: currentThread()?.toLowerCase() || stream?.thread.id,
      key: stream?.turnKey || timing?.id, at: started, working:live.phase === 'working',
      durationMs: finalDuration
    };
    clear();
    if (!config.enabled || !config.taskIsland) return;
    suspended = snapshot;
    stream = savedStream;
    if (stream) { stream.samples.length = 0; stream.tps = 0; }
    if (savedReturn && !savedReturn.shown) pendingReturn = savedReturn;
  }

  function setTelemetry(payload) {
    const sess = payload?.session;
    const active = currentThread();
    const valid = Boolean(sess && sess.matchedExact !== false && (!active || sess.threadId === active));
    effortSession = valid ? {threadId:sess.threadId,effort:sess.effort} : null;
    const ts = valid ? Number(sess.activeTaskStartedAt || 0) : 0;
    if (ts > 0 && stream?.previousStart === ts) return;
    telemetryTaskStartAt = Number.isFinite(ts) && ts > 0 ? ts : 0;
    telemetryProgress = valid
      ? {
          calls: Number.isSafeInteger(sess.turnSteps) && sess.turnSteps >= 0 ? sess.turnSteps : null,
          context: sess.compacted ? null : contextPercent(sess.lastUsage?.totalTokens, sess.contextWindow),
        }
      : { calls: null, context: null };
    if (!demo && live.phase === 'working' && telemetryTaskStartAt > 0) {
      syncClockFromLive(false);
      if (clock) clock.textContent = fmtElapsed(elapsedSince(started));
    }
    if (!demo && live.phase !== 'idle' && chip && !doc.hidden) {
      updateIsland(live);
    }
  }

  listen(win, 'resize', position);
  return { apply, preview, clear, stopFlow, suspend, setTelemetry };
}
