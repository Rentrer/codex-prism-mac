/* Codex Prism · GPL-3.0-only */
function readUsageCounts(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pickInt = (a, b) => {
    const v = raw[a] ?? raw[b];
    return Number.isSafeInteger(v) && v >= 0 ? v : null;
  };
  const inputTokens = pickInt('inputTokens', 'input_tokens');
  const cachedInputTokens = pickInt('cachedInputTokens', 'cached_input_tokens');
  const outputTokens = pickInt('outputTokens', 'output_tokens');
  const reasoningTokens = pickInt('reasoningOutputTokens', 'reasoning_output_tokens') ?? 0;
  const totalTokens = pickInt('totalTokens', 'total_tokens') ?? (inputTokens !== null ? inputTokens + (outputTokens ?? 0) : null);
  return { inputTokens, cachedInputTokens, outputTokens, reasoningTokens, totalTokens };
}

function normalizeStreamUsage(counts) {
  if (counts?.totalTokens == null) return null;
  const { inputTokens, cachedInputTokens, outputTokens, reasoningTokens, totalTokens } = counts;
  const safeInput = inputTokens ?? 0;
  const safeCached = cachedInputTokens == null ? null : Math.min(safeInput, cachedInputTokens);
  return {
    inputTokens: safeInput,
    cachedInputTokens: safeCached,
    outputTokens: outputTokens ?? 0,
    reasoningTokens,
    totalTokens,
  };
}

function calcCacheRate(usage) {
  if (usage?.cachedInputTokens == null || usage.inputTokens <= 0) return null;
  return Math.min(1, Math.max(0, usage.cachedInputTokens / usage.inputTokens));
}

function contextPercent(used, limit) {
  return Number.isSafeInteger(used) && used >= 0 && Number.isSafeInteger(limit) && limit > 0
    ? Math.min(100, Math.round(100 * used / limit)) : null;
}

function terminalThreadStatus(status) {
  return status === 'idle' || status === 'systemError' || status === 'notLoaded';
}

// A window has one notification source. Consumers keep independent presentation
// clocks, but agree on turn ownership and when a context sample expires.
function createUsageStream(getComposer = () => null) {
  const consumers = [];
  const ownerChanges = [];
  const accountConsumers = [], rateConsumers = [];
  function stopRate(state) {
    if (state?.metrics?.rateTimer) resetUsageRate(state.metrics);
  }
  function rateChanged(metrics) {
    for (const fn of rateConsumers) fn(metrics);
  }
  function resetRates() {
    for (const state of threads.values()) {
      const m = state.metrics;
      if (!m) continue;
      resetUsageRate(m);
      m.turnStartedAt = null;
    }
  }
  const threads = new Map();
  const snapshots = new Map();
  let selectedRow, selectedThread, warned = false;

  // Hostless packets inherit the selected host only for the matching thread.
  // Preserve the last confirmed owner across sidebar remounts and deep sleep.
  function selectedOwner() {
    if (!doc.hidden) {
      if (!selectedRow?.isConnected || !selectedRow.matches?.(STREAM_SELECTED_SEL)) {
        selectedRow = selectedThreadRow(getComposer());
      }
      if (selectedRow) selectedThread = rowIdentity(selectedRow);
    }
    return selectedThread;
  }

  function identify(raw, host, selected) {
    const thread = taskIdentity(raw, host);
    if (!thread || host || raw.includes(':')) return thread;
    selected ??= selectedOwner();
    return selected?.id === thread.id ? selected : thread;
  }

  // The sidebar can receive its host after the first packets. Only move an
  // unqualified owner for this exact turn, never a known local conversation.
  function confirmOwner(thread, key) {
    if (!thread || thread.provisional || !key) return;
    const from = 'local:' + thread.id;
    const state = threads.get(from);
    if (!state?.provisional || state.turn !== key || selectedOwner()?.scope !== thread.scope) return;
    if (thread.scope !== from && threads.has(thread.scope)) return;
    state.provisional = false;
    if (thread.scope === from) return;
    if (state.metrics) state.metrics.scope = thread.scope;
    threads.delete(from);
    threads.set(thread.scope, state);
    const prior = snapshots.get(from);
    if (prior && !snapshots.has(thread.scope)) {
      snapshots.delete(from);
      snapshots.set(thread.scope, prior);
    }
    for (const change of ownerChanges) change(from, thread, key);
  }

  function snapshot(scope) {
    const entry = snapshots.get(scope) || { latest: 0, boundary: 0, waitingSince: 0 };
    snapshots.delete(scope);
    snapshots.set(scope, entry);
    if (snapshots.size > 64) snapshots.delete(snapshots.keys().next().value);
    return entry;
  }

  function prepareSession(session) {
    const owner = taskIdentity(session?.threadId, session?.hostId);
    if (!session?.threadId || session.matchedExact === false) return { owner, accepted:true };
    if (!owner) return { owner, accepted:false };
    const selected = selectedOwner();
    const thread = owner.provisional && selected?.id === owner.id ? selected : owner;
    const accepted = !(selected?.id === thread.id && selected.scope !== thread.scope) &&
      acceptSnapshot(session, thread.scope);
    // A single disk snapshot may already contain the first post-compaction
    // count. Only the marker (not the newer sample time) invalidates live data.
    const marker = Number.isFinite(session.compactedAt) && session.compactedAt > 0 ? session.compactedAt : 0;
    if (accepted && (session.compacted || (marker && session.lastUsage))) {
      const metrics = threads.get(thread.scope)?.metrics;
      const at = marker || session.sampledAt;
      if (metrics && (!at || metrics.receivedAt <= at)) invalidateUsageContext(metrics);
    }
    return { owner, accepted };
  }

  function acceptSnapshot(session, scope) {
    const entry = snapshot(scope);
    const at = Number.isFinite(session.sampledAt) ? session.sampledAt : 0;
    const marker = Number.isFinite(session.compactedAt) ? session.compactedAt : 0;
    // A single disk read can already include the first count after compaction.
    // A marker-only snapshot's sampledAt can be file mtime, not a token time.
    if (session.compacted) {
      if (marker && (marker < entry.boundary || (entry.waitingSince && marker === entry.boundary))) return false;
      if ((marker || at) && (marker || at) < entry.latest) return false;
      entry.boundary = Math.max(entry.boundary, marker, entry.latest);
      // Without a timestamp, file mtime is a provisional lower bound. A
      // subsequent explicit marker can still prove an earlier count is fresh.
      entry.waitingSince = marker || !at ? 0 : Math.max(entry.waitingSince, at);
    } else if (session.lastUsage) {
      if (entry.boundary && at < Math.max(entry.boundary, entry.latest)) return false;
      if (entry.boundary && at === entry.boundary && (marker !== at || entry.waitingSince)) return false;
      if (entry.waitingSince && marker <= entry.boundary && at <= entry.waitingSince) return false;
      if (marker && at < marker) return false;
      if (entry.waitingSince && marker <= entry.boundary) entry.boundary = Math.max(entry.boundary, entry.waitingSince);
      entry.waitingSince = 0;
      entry.boundary = Math.max(entry.boundary, marker);
      entry.latest = Math.max(entry.latest, at);
    }
    return true;
  }

  function duplicateCompaction(state, key, method, itemId) {
    const previous = state.compaction;
    const at = Date.now();
    if (previous && previous.key === key) {
      if (itemId && previous.itemId === itemId) return true;
      // The legacy thread event lacks an item ID. Pair it once with the
      // corresponding item event, in either order, within the same turn.
      if (!previous.paired && previous.method !== method && at - previous.at <= 5000) {
        previous.paired = true;
        previous.itemId ||= itemId;
        return true;
      }
    }
    state.compaction = { key, method, itemId, at };
    return false;
  }

  function startTurn(state, key, raw) {
    const now = Date.now();
    const at = Number.isFinite(raw) && raw < 1e11 ? raw * 1000 : raw;
    const reported = Number.isFinite(at) && at <= now + 1000 && at > now - 7 * 86400000;
    const index = state.retired.findIndex(turn => turn.key === key);
    if (index >= 0) {
      const old = state.retired[index];
      if (!old.completed || !state.completed || !reported || at <= old.start || at <= state.start) return false;
      state.retired.splice(index, 1);
    }
    if (state.turn !== key) {
      if (state.turn) {
        state.retired.push({ key:state.turn, start:state.start, completed:state.completed });
        if (state.retired.length > 8) state.retired.shift();
      }
      state.turn = key;
      state.start = now;
      state.completed = false;
      state.compaction = null;
    }
    if (reported) state.start = at;
    return true;
  }

  function receive(event) {
    const msg = event?.data;
    if (disposed || !config.enabled || event.source !== win || event.origin !== win.location?.origin ||
        !msg || typeof msg !== 'object') return;
    const method = msg.method || msg.message?.method;
    if (msg.type !== 'mcp-notification' || method === 'account/rateLimits/updated') {
      if (method === 'account/rateLimits/updated' || msg.type === 'mcp-response' || typeof msg.bodyJsonString === 'string') {
        for (const consume of accountConsumers) consume(msg);
      }
      return;
    }
    const params = msg.params ?? msg.message?.params;
    const compact = method === 'thread/compacted' ||
      (method === 'item/completed' && params?.item?.type === 'contextCompaction');
    const threadStatus = method === 'thread/status/changed';
    if (!compact && !threadStatus && !['turn/started','thread/tokenUsage/updated','turn/plan/updated','turn/completed'].includes(method)) return;
    const thread = identify(params?.threadId, msg.hostId ?? msg.message?.hostId ?? params?.hostId);
    if (!thread) return;
    const key = params.turnId || params.turn?.id;
    if (!compact && !threadStatus && (typeof key !== 'string' || !/^[\w-]{1,100}$/.test(key))) return;
    const {scope} = thread;
    if (!thread.provisional && !threads.has(scope)) confirmOwner(thread, key);
    let state = threads.get(scope);
    if (!state) {
      if (threads.size >= 64) {
        const oldest = threads.keys().next().value;
        stopRate(threads.get(oldest));
        threads.delete(oldest);
      }
      state = { turn:null, retired:[], provisional:thread.provisional, running:false };
    }
    if (!thread.provisional) state.provisional = false;
    threads.delete(scope);
    threads.set(scope, state);
    const startedAt = params.turn?.startedAtMs ?? params.turn?.startedAt;
    if (method === 'turn/started') {
      if (!startTurn(state, key, startedAt)) return;
      state.running = true;
    } else if (threadStatus) {
      // A keyed status for a previous turn must not retire the active clock.
      if (key && state.turn && key !== state.turn) return;
      if (terminalThreadStatus(params.status?.type)) {
        state.completed = true;
        state.running = false;
      }
    } else if (state.retired.some(turn => turn.key === key)) return;
    if (compact) {
      if (duplicateCompaction(state, key || state.turn, method, params.item?.id)) return;
      const entry = snapshot(scope);
      entry.boundary = Math.max(entry.boundary, entry.latest);
      entry.waitingSince = Date.now();
    } else if (method === 'turn/completed' && key === state.turn) {
      state.completed = true;
      state.running = false;
    } else if (method === 'thread/tokenUsage/updated' && state.turn !== key) {
      // A compaction can be the first signal of a new turn after attachment.
      if (state.turn && state.compaction?.key !== key && !state.completed) return;
      if (!startTurn(state, key)) return;
    }
    let sampled = false;
    if (compact) invalidateUsageContext(state.metrics);
    if (method === 'turn/started' || method === 'thread/tokenUsage/updated') {
      if (state.turn !== key) return;
      if (state.metrics?.turnId !== key) {
        stopRate(state);
        state.metrics = newUsageMetrics(thread, key, method === 'turn/started', state.metrics);
      }
      if (method === 'thread/tokenUsage/updated') {
        const raw = params.tokenUsage;
        sampled = updateUsageMetrics(state.metrics,
          readUsageCounts(raw?.last ?? raw?.last_token_usage),
          readUsageCounts(raw?.total ?? raw?.total_token_usage),
          raw?.modelContextWindow ?? raw?.model_context_window, rateChanged);
      }
    }
    // Plans can precede their start. Never attach another turn's accumulator.
    const metrics = state.metrics?.turnId === key ? state.metrics : null;
    const sample = {method, thread, key, compact, metrics, sampled,
      plan:method === 'turn/plan/updated' && config.taskIsland ? planCounts(params.plan) : undefined, status:params.turn?.status,
      startedAt, threadStatus:params.status?.type};
    for (const consume of consumers) {
      try { consume(sample); } catch {
        if (!warned) {
          warned = true;
          console.warn('[Prism] Usage subscriber failed');
        }
      }
    }
  }
  return {
    subscribe(fn) {
      if (!consumers.length) {
        listen(doc, 'visibilitychange', resetRates);
        listen(win, 'message', receive);
      }
      consumers.push(fn);
    },
    prepareSession,
    acceptsSession(session) { return prepareSession(session).accepted; },
    current(thread) { return threads.get(thread?.scope)?.metrics; },
    ownsTurn(thread, turnKey) {
      if (!thread || !turnKey) return false;
      const state = threads.get(thread.scope);
      return Boolean(state && (state.turn === turnKey || state.retired.some(t => t.key === turnKey)));
    },
    belongsToOtherThread(turnKey, scope) {
      if (!isTurnUUID(turnKey)) return false;
      for (const [k, state] of threads.entries()) {
        if (k === scope) continue;
        if (state.turn === turnKey || state.retired.some(t => t.key === turnKey)) return true;
      }
      return false;
    },
    findByTurn(turnKey) {
      if (!isTurnUUID(turnKey)) return null;
      let match = null;
      for (const state of threads.values()) {
        if (!state?.metrics) continue;
        if (state.turn !== turnKey && !state.retired.some(t => t.key === turnKey)) continue;
        if (match) return null; // Ambiguous across hosts.
        match = state.metrics;
      }
      if (!match) return null;
      const sep = match.scope.indexOf(':');
      const host = sep > 0 ? match.scope.slice(0, sep) : 'local';
      return { thread: taskIdentity(match.threadId, host), metrics: match };
    },
    selectedOwner,
    isThreadRunning(thread) {
      if (!thread) return false;
      const exact = threads.get(thread.scope);
      if (exact) return Boolean(exact.running && !exact.completed);
      if (!thread.provisional) {
        const local = threads.get('local:' + thread.id);
        if (local?.provisional && local.running && !local.completed) return true;
      }
      return false;
    },
    subscribeAccount(fn) { accountConsumers.push(fn); },
    onRateChange(fn) { rateConsumers.push(fn); },
    setPaused(metrics, paused) {
      if (!metrics || !!metrics.paused === paused) return;
      metrics.paused = paused;
      resetUsageRate(metrics);
      if (!doc.hidden) rateChanged(metrics);
    },
    confirmOwner,
    onOwnerChange(fn) { ownerChanges.push(fn); },
    clear() { for (const state of threads.values()) stopRate(state); threads.clear(); snapshots.clear(); selectedRow = selectedThread = null; },
  };
}
