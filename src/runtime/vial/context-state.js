/* Codex Prism · GPL-3.0-only */
function createVialContext(model, anchor, {
  usageStream, refresh, refreshUsage, ingestLiveRateLimits, pickFresherRateLimits, format,
}) {
  const { normKey, formatResetCompact } = format;
  let heldWarningKey = '';
  const recentSessions = new Map();
  const inlineRates = new Map();
  let streamOwner = null, pendingStart = null;
  const streamIdentity = new MutationObserver(() => {
    if (streamOwner && !ownsStream(streamOwner)) {
      resetStream();
      refresh();
    }
  });
  function extractCurrentThreadId(target = anchor.composerEl) {
    return readThreadId(target) || (target === anchor.composerEl ? model.streamSample?.threadId?.match(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/i)?.[0]?.toLowerCase() : '') || '';
  }

  function resetStream() {
    streamIdentity.disconnect();
    model.streamSample = null;
    streamOwner = null;
  }

  function ownsStream(ref) {
    if (!ref?.node?.isConnected || isHiddenSurface(ref.node)) return false;
    const page = anchor.composerEl?.closest?.('[data-app-shell-active-page],main') || anchor.composerEl?.parentElement;
    if (ref.page && page && ref.page !== page) return false;
    const visible = latestVisibleTurn(page);
    if (visible?.uuid && ref.scope && visible.key !== ref.turnKey && usageStream.belongsToOtherThread?.(visible.key, ref.scope)) {
      return false;
    }
    if (ref.key) {
      if (page?.contains && !page.contains(ref.node)) return false;
      return turnKeyOf(ref.node) === ref.key;
    }
    return ref.node.matches(STREAM_SELECTED_SEL) && ref.node.dataset.appActionSidebarThreadId === ref.thread &&
      ref.node.dataset.appActionSidebarThreadHostId === ref.host;
  }

  function resolveStreamOwner(hostId, id, turnKey, restoring = false) {
    if (!anchor.composerEl?.isConnected) return null;
    const page = anchor.composerEl.closest('[data-app-shell-active-page],main') || anchor.composerEl.parentElement;
    if (!page || page.getAttribute?.('data-app-shell-active-page') === 'false' || isHiddenSurface(page)) return null;
    const pageId = readPageThreadId(anchor.composerEl);
    if (pageId && id && pageId !== id) return null;
    const row = selectedThreadRow(anchor.composerEl);
    const thread = row?.dataset?.appActionSidebarThreadId;
    const host = row?.dataset.appActionSidebarThreadHostId;
    const selected = rowIdentity(row);
    const scope = (hostId || 'local') + ':' + id;
    const visible = latestVisibleTurn(page);
    // Prefer a matching visible turn on the active page even when the sidebar lags or is absent.
    if (visible && visible.key === turnKey) {
      if (visible.uuid) return { page, node: visible.node, key: turnKey, uuid: true, scope, turnKey };
      if (selected && (selected.id !== id || ((host || thread.includes(':')) && selected.host !== hostId))) return null;
      return { page, node: visible.node, key: turnKey, uuid: false, scope, turnKey };
    }
    // Never bind or restore a lagging sidebar row when the active page already shows another thread's UUID turn.
    if (visible?.uuid) {
      if (usageStream.belongsToOtherThread?.(visible.key, scope)) return null;
      if (restoring && !usageStream.ownsTurn?.({ scope }, visible.key)) return null;
    }
    if (selected?.id === id) {
      if ((host || thread.includes(':')) && selected.host !== hostId) return null;
      return { page, node: row, thread, host, scope, turnKey };
    }
    if (turnKey) {
      try {
        const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(turnKey) : turnKey;
        const node = page.querySelector('[data-content-search-turn-key="' + esc + '"],[data-turn-id="' + esc + '"]');
        if (node && !isHiddenSurface(node)) return { page, node, key: turnKey, uuid: isTurnUUID(turnKey), scope, turnKey };
      } catch {}
    }
    return null;
  }

  function onUsageMessage(msg) {
    // Passively capture account-level live rate-limit updates & read responses regardless of active view or visibility.
    const notifMethod = msg.method || msg.message?.method || '';
    if (msg.type === 'mcp-notification' && notifMethod === 'account/rateLimits/updated') {
      ingestLiveRateLimits(msg.params || msg.message?.params);
      return;
    }
    if (msg.type === 'mcp-response') {
      const res = msg.message?.result || msg.result;
      if (res && typeof res === 'object') {
        if (msg.requestMethod === 'config/read' && model.lastThreadId &&
            (msg.threadId || msg.params?.threadId) === model.lastThreadId && res.config) {
          const positive = n => Number.isSafeInteger(n) && n>0 ? n : null;
          model.hostLimits = {
            configuredWindow:positive(res.config.model_context_window),
            autoCompactLimit:positive(res.config.model_auto_compact_token_limit),
          };
          refresh();
        }
        if (
          msg.requestMethod === 'account/rateLimits/read' ||
          res.rateLimits || res.rate_limits || res.rate_limit ||
          res.rateLimitsByLimitId || res.rate_limits_by_limit_id
        ) {
          ingestLiveRateLimits(res);
        }
      }
      return;
    }
    if (typeof msg.bodyJsonString === 'string' && msg.bodyJsonString.includes('primary_window')) {
      try {
        ingestLiveRateLimits(JSON.parse(msg.bodyJsonString));
      } catch {}
      return;
    }

  }

  function onUsageStream({method,thread,key,compact,metrics}, restoring = false) {
    const id = thread.id;
    if (method === 'turn/completed' && pendingStart?.scope === thread.scope &&
        (!pendingStart.key || pendingStart.key === key)) pendingStart = null;
    if (method !== 'thread/tokenUsage/updated' && method !== 'turn/started' && !compact) return;
    if (model.streamSample?.threadId === id && model.streamSample.scope !== thread.scope &&
        (doc.hidden || ownsStream(streamOwner))) return;
    if (compact) {
      if (!doc.hidden) {
        const selected = rowIdentity(selectedThreadRow(anchor.composerEl));
        if (selected?.id === id && selected.scope !== thread.scope) return;
      }
      recentSessions.delete(id);
      if (model.lastThreadId && id === model.lastThreadId) {
        resetStream();
        model.pendingCompaction = true;
        model.previousSample = model.telemetry.session?.sampledAt || 0;
        if (doc.hidden) return;
        requestFreshTelemetry(true);
        refresh();
      }
      return;
    }
    if (doc.hidden || !anchor.composerEl?.isConnected || !config.enabled || !config.contextVial) return;

    const same = model.streamSample === metrics && streamOwner && ownsStream(streamOwner);
    if (!same) {
      const ref = resolveStreamOwner(thread.host, id, key, restoring);
      if (!ref) return;
      streamIdentity.disconnect();
      streamOwner = ref;
      streamIdentity.observe(ref.node, {
        attributes:true,
        attributeFilter:['data-app-action-sidebar-thread-id','data-app-action-sidebar-thread-selected','data-app-action-sidebar-thread-host-id','data-content-search-turn-key','data-turn-id'],
      });
      model.streamSample = metrics;
    }
    if (metrics.lastUsage) model.pendingCompaction = false;
    const changed = id !== model.lastThreadId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
    if (changed) changeThread(id);
    if (restoring) return;
    if (!same && method === 'turn/started') requestStartTelemetry('message', thread.scope, key);
    else if (changed) requestFreshTelemetry(true);
    if (!same || method !== 'turn/started') refreshUsage();
  }

  // Rebind to numeric data only after checking the selected host and turn.
  function restoreStream() {
    if (doc.hidden || !config.contextVial || !anchor.composerEl?.isConnected) return;
    const page = anchor.composerEl.closest('[data-app-shell-active-page],main') || anchor.composerEl.parentElement;
    const visible = latestVisibleTurn(page);
    const rowOwner = rowIdentity(selectedThreadRow(anchor.composerEl));
    // Detached windows without a sidebar can recover retained metrics from a visible UUID turn.
    if (!rowOwner && visible?.uuid) {
      const byTurn = usageStream.findByTurn?.(visible.key);
      if (byTurn?.thread && byTurn.metrics) {
        if (model.streamSample === byTurn.metrics && ownsStream(streamOwner)) return;
        onUsageStream({ method: 'thread/tokenUsage/updated', thread: byTurn.thread, key: visible.key, metrics: byTurn.metrics }, true);
        return;
      }
    }
    // Without a sidebar, resolveStreamOwner still requires a matching
    // transcript in the active page before binding the cached metrics.
    const thread = rowOwner ||
      usageStream.selectedOwner() || taskIdentity(model.lastThreadId);
    if (!thread || (model.lastThreadId && model.lastThreadId !== thread.id)) return;
    if (visible?.uuid && !usageStream.ownsTurn?.(thread, visible.key)) {
      if (streamOwner && !ownsStream(streamOwner)) resetStream();
      return;
    }
    const metrics = usageStream.current(thread);
    if (!metrics || (model.streamSample === metrics && ownsStream(streamOwner))) return;
    onUsageStream({method:'thread/tokenUsage/updated',thread,key:metrics.turnId,metrics}, true);
  }

  function checkView() {
    if (streamOwner && !ownsStream(streamOwner)) {
      resetStream();
      refreshUsage();
    }
  }

  function onTurnChange() {
    if (doc.hidden || !config.enabled || !config.contextVial || !anchor.composerEl?.isConnected || anchor.isHome) return;
    const prev = model.streamSample;
    if (streamOwner && !ownsStream(streamOwner)) resetStream();
    const tid = extractCurrentThreadId();
    if (tid && tid !== model.lastThreadId) {
      changeThread(tid);
      requestFreshTelemetry(false);
    }
    restoreStream();
    if (model.streamSample !== prev) refreshUsage();
  }

  function findModelSpec(candidateName) {
    const models = Array.isArray(model.telemetry.models) ? model.telemetry.models : [];
    const target = normKey(candidateName);
    if (target && models.length) {
      const exact = models.find((m) => normKey(m.slug) === target || normKey(m.displayName) === target);
      if (exact) return exact;
      const partial = models.find((m) => {
        const s = normKey(m.slug), d = normKey(m.displayName);
        return (s && (target.includes(s) || s.includes(target))) || (d && (target.includes(d) || d.includes(target)));
      });
      if (partial) return partial;
    }
    if (target) {
      if (/sol|terra/.test(target)) return { slug: candidateName, displayName: candidateName, contextWindow: 500000, effectivePercent: 95, effectiveContextWindow: 475000, supportedEfforts: ['low', 'medium', 'high', 'xhigh'], modalities: ['text', 'image'] };
      if (/astra|luna|codex|gpt5|gpt6/.test(target)) return { slug: candidateName, displayName: candidateName, contextWindow: 272000, effectivePercent: 95, effectiveContextWindow: 258400, supportedEfforts: ['low', 'medium', 'high', 'xhigh'], modalities: ['text', 'image'] };
      if (/^o[134]/.test(target)) return { slug: candidateName, displayName: candidateName, contextWindow: 200000, effectivePercent: 95, effectiveContextWindow: 190000, supportedEfforts: ['low', 'medium', 'high'], modalities: ['text', 'image'] };
    }
    return null;
  }

  // Only the composer holds readings between samples. Scope them by host and conversation.
  function getInlineRates(stream, session) {
    const id = stream?.threadId || model.lastThreadId || session?.threadId;
    const selected = !stream && id ? usageStream.selectedOwner() : null;
    const scope = stream?.scope || (selected && selected.id === id ? selected.scope : taskIdentity(id, session?.hostId)?.scope);
    if (!scope) return {};
    if (!inlineRates.has(scope)) {
      inlineRates.set(scope, { scope });
      if (inlineRates.size > 12) inlineRates.delete(inlineRates.keys().next().value);
    }
    return inlineRates.get(scope);
  }

  function resolveInlineTps(readings, stream, session) {
    const previous = readings.tps;
    const live = stream?.speed;
    const at = live != null ? stream.receivedAt || Date.now() : session?.sampledAt || 0;
    // An older disk snapshot or a session average must not replace the last sample.
    if (live == null && previous && (session?.latestTps == null || at < previous.at)) return previous.rate;
    const rate = live ?? session?.latestTps ?? session?.avgTps;
    if (!Number.isFinite(rate) || rate <= 0) return previous?.rate;
    if (previous?.rate !== rate || previous.at !== at) readings.tps = { rate, at };
    return rate;
  }

  function rememberCache(previous, rate, usage, at, warn = 0) {
    if (!Number.isFinite(rate) || rate < 0 || rate > 1 || (previous && at < previous.at)) return previous;
    return { rate, at, warn, input: usage?.inputTokens, cached: usage?.cachedInputTokens };
  }

  function canRestoreContext(scope) {
    // A detached window or lagging sidebar can still refer to the previous chat.
    const id = readThreadId(anchor.composerEl);
    if (id && !scope.endsWith(':' + id)) return false;
    const page = anchor.composerEl?.closest?.('[data-app-shell-active-page],main') || anchor.composerEl?.parentElement;
    const visible = latestVisibleTurn(page);
    if (!id) return visible?.uuid && usageStream.ownsTurn?.({ scope }, visible.key);
    return !visible?.uuid || !usageStream.belongsToOtherThread?.(visible.key, scope);
  }

  function computeResolvedState() {
    if (streamOwner && !ownsStream(streamOwner)) resetStream();
    const stream = model.streamSample;
    const sess = model.telemetry.session;
    const pending = model.pendingCompaction || Boolean(sess?.compacted && !stream?.lastUsage);
    const timedSession = pending || model.previousSample ? null : sess;
    const limits = model.hostLimits || sess;
    const autoCompactLimit = limits?.autoCompactLimit || null;
    const rawModel = model.live.modelText || sess?.model || '';
    const spec = findModelSpec(rawModel) || (sess?.model ? findModelSpec(sess.model) : null);
    const displayName = spec?.displayName || model.live.modelText || sess?.model || 'Codex';
    const effortRaw = model.live.effortText || sess?.effort || spec?.defaultEffort || '';

    const domFrac = Number.isFinite(model.live.usage) ? Math.max(0, Math.min(1, model.live.usage / 100)) : null;
    const maxTokens =
      (stream?.lastUsage && stream.contextWindow) ||
      sess?.contextWindow ||
      model.live.maxTokens ||
      limits?.configuredWindow ||
      spec?.effectiveContextWindow ||
      spec?.contextWindow ||
      258400;

    let sessionAligned = false;
    let sessFrac = null;
    if (sess?.lastUsage?.totalTokens != null && (sess.contextWindow || maxTokens) > 0) {
      const denom = sess.contextWindow || maxTokens;
      sessFrac = Math.max(0, Math.min(1, sess.lastUsage.totalTokens / denom));
      if (domFrac == null) sessionAligned = true;
      else if (sess.matchedExact || Math.abs(sessFrac - domFrac) <= 0.08) sessionAligned = true;
    }

    const streamFrac =
      stream?.lastUsage?.totalTokens != null && maxTokens > 0
        ? Math.max(0, Math.min(1, stream.lastUsage.totalTokens / maxTokens))
        : null;

    const exact = sess?.matchedExact && sess?.contextWindow && sessFrac !== null;
    const hasContext = pending || domFrac != null || streamFrac != null || sessionAligned;
    const fraction = pending ? 0 : (streamFrac ?? (exact ? sessFrac : domFrac ?? sessFrac) ?? 0);
    const pct = pending ? 0 : stream?.context ?? Math.round(fraction * 100);
    const activeLastUsage = pending ? null : stream?.lastUsage || (sessionAligned ? sess?.lastUsage : null);
    const activeTotalUsage = pending ? null : stream?.totalUsage || (sessionAligned ? sess?.totalUsage : null);
    const usedTokens = pending ? null : (streamFrac !== null || exact)
      ? activeLastUsage.totalTokens : model.live.usedTokens ?? Math.round(fraction * maxTokens);

    let ratios = [0, 0, 0];
    let layerNames = [
      text('系统与规则', 'System & Rules'),
      text('对话消息', 'Messages'),
      text('工具输出', 'Tool Output'),
    ];
    let cacheHitRate = stream?.cacheHitRate ?? (sessionAligned ? sess?.cacheHitRate ?? null : null);
    let avgCacheRate = stream?.avgCacheRate ?? (sessionAligned ? sess?.avgCacheRate ?? null : null);
    let cacheBreak = sessionAligned && Number.isFinite(sess?.cacheBreak) ? sess.cacheBreak : 0;
    if (cacheHitRate !== null && avgCacheRate !== null && (activeLastUsage?.inputTokens || 0) >= 4000 && avgCacheRate >= 0.5) {
      const drop = avgCacheRate - cacheHitRate;
      if (drop >= 0.2) cacheBreak = Math.max(cacheBreak, cacheHitRate < 0.45 || drop >= 0.35 ? 2 : 1);
    }

    if (activeLastUsage && activeLastUsage.totalTokens > 0 && maxTokens > 0) {
      const u = activeLastUsage;
      const cached = Math.max(0, Math.min(u.inputTokens, u.cachedInputTokens || 0));
      const fresh = Math.max(0, u.inputTokens - cached);
      const out = Math.max(0, u.outputTokens || 0);
      const sum = Math.max(1, cached + fresh + out);
      const scale = fraction / sum;
      ratios = [cached * scale, fresh * scale, out * scale];
      layerNames = [
        text('缓存命中', 'Cached Input'),
        text('新增输入', 'Fresh Input'),
        text('输出与推理', 'Output'),
      ];
    } else if (fraction > 0) {
      const sys = Math.min(fraction * 0.34, Math.max(0.02, Math.min(0.12, 14000 / maxTokens)));
      const rem = Math.max(0, fraction - sys);
      const tool = rem * 0.24;
      ratios = [sys, Math.max(0, rem - tool), tool];
    }

    const cacheDetails = {
      request:
        activeLastUsage?.cachedInputTokens != null && activeLastUsage.inputTokens > 0 && cacheHitRate != null
          ? { cached: activeLastUsage.cachedInputTokens || 0, input: activeLastUsage.inputTokens, rate: cacheHitRate }
          : null,
      session:
        activeTotalUsage?.cachedInputTokens != null && activeTotalUsage.inputTokens > 0 && avgCacheRate != null
          ? { cached: activeTotalUsage.cachedInputTokens || 0, input: activeTotalUsage.inputTokens, rate: avgCacheRate }
          : null,
    };

    const nowMs = Date.now();
    const resolveWin = (w) => {
      if (!w) return null;
      const expired = Number.isFinite(w.resetsAt) && w.resetsAt < nowMs - 60_000;
      const rem = expired ? 100 : w.remainingPercent;
      const warn = rem <= 15 ? 2 : rem <= 35 ? 1 : 0;
      const eta = expired ? text('已重置', 'reset') : formatResetCompact(w.resetsAt);
      return { ...w, rem, expired, warn, eta };
    };
    const rl = pickFresherRateLimits(model.liveRateLimits, model.telemetry.rateLimits);
    const primary = resolveWin(rl?.primary);
    const secondary = resolveWin(rl?.secondary);

    const warning = (config.contextWarning ?? 80) / 100;
    const basis = Math.min(maxTokens, autoCompactLimit || maxTokens);
    const pressure = usedTokens / basis;
    const key = warning + '/' + basis;
    const warnHold = hasContext && warning > 0 && (key === heldWarningKey ? pressure > warning - 0.02 : pressure >= warning);
    if (hasContext) heldWarningKey = warnHold ? key : '';
    const band = warnHold && pressure >= 0.92 ? 'high' : warnHold ? 'near' : 'normal';
    const critical = warnHold && pressure >= 0.85;

    const liveTtft = stream?.ttftSeconds ?? null;
    const diskTtft = timedSession?.ttftSeconds ?? null;
    const streamNewerThanDisk = Boolean(
      stream?.receivedAt && (!timedSession?.sampledAt || stream.receivedAt > timedSession.sampledAt + 1500)
    );
    const sameTurn = !stream?.startedWall || timedSession?.sampledAt >= stream.startedWall;
    const allowDiskRate = sameTurn && !(model.live.streaming && stream?.receivedAt);
    const readings = getInlineRates(stream, sess);
    // Keep the inline snapshot separate from the active context used for limits and copying.
    const previous = readings.context;
    const fromDisk = streamFrac == null && (exact || (domFrac == null && sessionAligned));
    const fromTokens = streamFrac != null || fromDisk;
    // A new turn can expose the unchanged native meter while stream counts are absent.
    const freshMeter = domFrac != null && (!previous?.fromTokens || previous.domFrac !== domFrac);
    const staleDisk = fromDisk && sess.sampledAt && sess.sampledAt < previous?.at;
    if (pending && previous) previous.at = 0; // Post-compaction snapshots have their own freshness checks.
    if (!pending && (fromTokens || freshMeter) && !staleDisk && Number.isFinite(fraction)) {
      const at = streamFrac != null ? stream.receivedAt : fromDisk ? sess.sampledAt : 0;
      readings.context = { fraction, pct, band, critical, at, domFrac, fromTokens };
    }
    const restoring = !stream && previous && readings.context === previous;
    const inlineContext = restoring && !canRestoreContext(readings.scope) ? null : readings.context;
    if (!pending) {
      const disk = sessionAligned ? timedSession : null;
      const diskAt = disk?.sampledAt || 0;
      const liveAt = stream?.receivedAt || 0;
      readings.request = rememberCache(readings.request, disk?.cacheHitRate, disk?.lastUsage, diskAt, disk?.cacheBreak);
      readings.session = rememberCache(readings.session, disk?.avgCacheRate, disk?.totalUsage, diskAt);
      readings.request = rememberCache(readings.request, stream?.cacheHitRate, stream?.lastUsage, liveAt, cacheBreak);
      readings.session = rememberCache(readings.session, stream?.avgCacheRate, stream?.totalUsage, stream?.totalReceivedAt || 0);
    }
    const useDisk = sameTurn && diskTtft != null &&
      (timedSession.ttftSource === 'reported' || liveTtft == null || (!model.live.streaming && !streamNewerThanDisk));
    const ttftSeconds = pending ? null : useDisk ? diskTtft : liveTtft;

    return {
      pending,autoCompactLimit,configuredWindow:limits?.configuredWindow,configResolved:Boolean(model.hostLimits || sess?.configResolved),
      displayName,
      effortRaw,
      spec,
      fraction,
      pct,
      remPct: Math.max(0, 100 - pct),
      usedTokens,
      maxTokens,
      ratios,
      layerNames,
      cacheHitRate,
      avgCacheRate,
      cacheBreak,
      cacheDetails,
      inlineCache: readings,
      inlineContext,
      inlineTps: resolveInlineTps(readings, stream, allowDiskRate ? timedSession : null),
      latestTps: pending ? null : stream?.speed ?? (allowDiskRate ? timedSession?.latestTps : null) ?? null,
      avgTps: allowDiskRate ? timedSession?.avgTps ?? null : null,
      warningTokens: warning ? Math.ceil(basis * (config.contextWarning ?? 80) / 100) : null,
      recentTurns: timedSession?.recentTurns || [],
      ttftSource: useDisk && timedSession.ttftSource === 'reported' ? 'reported' : 'estimated',
      ttftSeconds,
      totalSessionTokens: activeTotalUsage?.totalTokens ?? null,
      turns: sessionAligned ? (Number(sess?.turns) || 0) : 0,
      turnSteps: sessionAligned ? (Number(sess?.turnSteps) || 0) : 0,
      totalSteps: sessionAligned ? (Number(sess?.totalSteps) || 0) : 0,
      planType: rl?.planType || '',
      credits: rl?.credits || null,
      primary,
      secondary,
      band,
      warnHold,
      critical,
      streaming: model.live.streaming,
      hasContext,
    };
  }

  function rememberSession(sess) {
    const id = sess?.threadId;
    if (!id) return;
    if (sess.compacted) {
      recentSessions.delete(id);
      return;
    }
    if (!sess.matchedExact) return;
    recentSessions.delete(id);
    recentSessions.set(id, sess);
    if (recentSessions.size > 12) {
      const oldest = recentSessions.keys().next().value;
      if (oldest) recentSessions.delete(oldest);
    }
  }

  function changeThread(id) {
    if (model.lastThreadId === id) return;
    pendingStart = null;
    const switching = Boolean(model.lastThreadId);
    model.lastThreadId = id;
    model.telemetry.session = id ? (recentSessions.get(id) || null) : null;
    model.pendingCompaction = false; model.previousSample = 0; model.hostLimits = null;
    if (!switching) return;
    model.live.usedTokens = model.live.maxTokens = model.live.usage = null;
    model.live.modelText = model.live.effortText = '';
    model.lastFill = 0;
    heldWarningKey = '';
    if (model.streamSample && (!id || !model.streamSample.threadId.toLowerCase().includes(id))) resetStream();
  }

  // The Stop button and turn/started can arrive in either order. Pair once,
  // never debounce successive turns or independent requests such as compaction.
  function requestStartTelemetry(source, scope, key) {
    const previous = pendingStart;
    const at = Date.now();
    pendingStart = null;
    if (previous && previous.source !== source && previous.scope === scope) {
      const matches = previous.key && key ? previous.key === key : Math.abs(at - previous.at) < 1000;
      if (matches) return;
    }
    requestFreshTelemetry(true);
    pendingStart = { source, scope, key, at };
  }

  function onStreamingChange(tid, started, turnKey) {
    if (!started || !tid) {
      pendingStart = null;
      return;
    }
    const selected = rowIdentity(selectedThreadRow(anchor.composerEl));
    const scope = selected?.id === tid ? selected.scope : 'local:' + tid;
    // Task signals exclude the previous transcript while Stop mounts ahead of the new one.
    requestStartTelemetry('dom', scope, turnKey);
  }

  function requestFreshTelemetry(force = false) {
    if (!config.enabled || (!config.contextVial && !config.taskIsland)) return;
    const tid = extractCurrentThreadId();
    if (tid) changeThread(tid);
    sendHost({ type: 'requestTelemetry', threadId: tid || model.lastThreadId, force });
  }

  function setTelemetry(next, prepared = usageStream.prepareSession(next?.session)) {
    if (!next || typeof next !== 'object') return;
    const owner = prepared.owner;
    if (owner && owner.id !== next.session.threadId) {
      next = {...next, session:{...next.session, threadId:owner.id, hostId:owner.provisional ? undefined : owner.host}};
    }
    const stale = (model.lastThreadId && next.session?.threadId && next.session.threadId !== model.lastThreadId) ||
      !prepared.accepted;
    if (!stale && next.session?.matchedExact) {
      rememberSession(next.session);
      if (next.session.configResolved && (next.session.configuredWindow !== model.telemetry.session?.configuredWindow ||
          next.session.autoCompactLimit !== model.telemetry.session?.autoCompactLimit)) model.hostLimits = null;
      const compactedAt = next.session.compactedAt || next.session.sampledAt;
      if (next.session.compacted && !model.telemetry.session?.compacted &&
          !(model.streamSample?.lastUsage && compactedAt && model.streamSample.receivedAt > compactedAt)) {
        model.pendingCompaction = true;
        resetStream();
        model.live.usage = model.live.usedTokens = model.live.maxTokens = null;
      } else if (next.session.lastUsage && (!model.previousSample || next.session.sampledAt > model.previousSample)) {
        model.pendingCompaction = false;
        model.previousSample = 0;
      }
    }
    model.telemetry = {
      models: Array.isArray(next.models) ? next.models : model.telemetry.models,
      session: stale || next.session === undefined ? model.telemetry.session :
        next.session?.matchedExact === false || (model.lastThreadId && next.session?.threadId !== model.lastThreadId)
          ? null : next.session,
      rateLimits: next.rateLimits !== undefined ? next.rateLimits : model.telemetry.rateLimits,
    };
    refresh(true);
  }

  usageStream.subscribeAccount(onUsageMessage);
  usageStream.onRateChange(metrics => {
    if (model.streamSample === metrics && !doc.hidden && anchor.composerEl?.isConnected) refreshUsage();
  });
  usageStream.subscribe(onUsageStream);
  function clearContext() {
    pendingStart = null;
    recentSessions.clear();
    resetStream();
  }
  return { extractCurrentThreadId, changeThread, requestFreshTelemetry, onStreamingChange, computeResolvedState, setTelemetry, clearContext, restoreStream, checkView, onTurnChange };
}
