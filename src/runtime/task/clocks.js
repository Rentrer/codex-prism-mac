/* Codex Prism · GPL-3.0-only */
// A monotonic clock with a common epoch for the main and detached windows.
const taskNow = () => (Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : 0) + performance.now();

const taskTurnKey = turn => turn?.closest?.('[data-content-search-turn-key]')?.dataset?.contentSearchTurnKey || turn?.dataset?.turnId;

function mountTaskClocks(usage, isActive, onChange, onCountChange) {
  const records = new Map();
  let nodes, channel;
  const localViews = new WeakMap();
  const instId = typeof instance === 'string' && instance ? instance : 'local';
  const valid = (id) => typeof id === 'string' && /^[\w-]{1,100}$/.test(id);
  const isUUID = (id) => typeof taskUUID === 'function' ? taskUUID(id) : /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
  const getSelectedScope = box => rowIdentity(selectedThreadRow(box))?.scope || '';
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
  function move(record, scope) {
    records.delete(record.key);
    record.key = scope + '/' + record.id;
    record.scope = scope;
    record.token = record.group = null;
    records.set(record.key, record);
    connect(record);
  }
  usage.onOwnerChange((from, thread, id) => {
    const record = records.get(from + '/' + id);
    if (record && !records.has(thread.scope + '/' + id)) move(record, thread.scope);
  });
  function remember(scope, id, at, { fromHost = false, reported = false } = {}) {
    const key = scope + '/' + id;
    let record = records.get(key);
    if (!record) {
      const match = uniqueTurn(id);
      if (match && (!fromHost || !match.confirmed)) {
        record = match;
        if (scope && (fromHost || !record.scope)) move(record, scope);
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
  usage.subscribe(({method, thread, key:id, startedAt:raw, threadStatus}) => {
    if (!enabled() || !['turn/started','turn/completed','thread/status/changed'].includes(method)) return;
    const { scope } = thread;
    if (method === 'thread/status/changed') {
      if (terminalThreadStatus(threadStatus)) {
        retire(scope);
        onCountChange();
      }
      return;
    }
    if (!valid(id)) return;
    if (method === 'turn/completed') {
      const record = records.get(scope + '/' + id);
      // Keep the visible clock until the host renders its final state.
      if (record) {
        record.running = false;
        if (!isActive(record)) records.delete(record.key);
        onCountChange();
      }
      return;
    }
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
        if (starts?.length === 1) return starts[0];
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
      if (saved?.id === id && localViews.get(view)?.has(saved)) return saved;
      const local = { id, at };
      if (view) {
        if (!localViews.has(view)) localViews.set(view, new WeakSet());
        localViews.get(view).add(local);
      }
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

function createTaskTimeSync(task, view, clocks) {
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
    const scopes = [view.box?.closest?.('[data-thread-scroll-footer]'), turnNode || view.turn].filter(Boolean);
    for (const scope of scopes) {
      const nodes = scope.querySelectorAll?.('.tabular-nums,[data-elapsed],time');
      if (!nodes?.length) continue;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if ((view.box && view.box.contains(n)) || inactiveSurface(n)) continue;
        if (n.closest?.('#codex-prism-task-island,.cp-mini-vial,.cp-pulse-bar,[data-markdown-text-style],[data-conversation-role="user"]')) continue;
        const secs = parseElapsedText(n.textContent || '');
        if (secs >= 0) return secs;
      }
    }
    return -1;
  }

  function syncClockFromLive(force = false, turnNode = null) {
    if (task.demo) return;
    let hostSec = task.stream?.previousTurn ? -1 : readHostElapsedSec(turnNode);
    if (hostSec < 0 && task.telemetryTaskStartAt > 0) {
      const diff = Math.floor((Date.now() - task.telemetryTaskStartAt) / 1000);
      if (diff >= 0 && diff < 86400) hostSec = diff;
    }
    if (hostSec < 0) return;
    const now = taskNow();
    const candidateAt = now - hostSec * 1000;
    const localSec = Number.isFinite(task.started) ? Math.max(0, Math.floor((now - task.started) / 1000)) : -1;
    if (force || localSec < 0 || Math.abs(hostSec - localSec) >= 2) {
      task.started = candidateAt;
      if (task.timing) clocks.adjust(task.timing, candidateAt);
    }
  }

  return syncClockFromLive;
}
