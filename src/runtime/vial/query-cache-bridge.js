/* Codex Prism · GPL-3.0-only */
function createVialQueryBridge(anchor, ingestLiveRateLimits) {
  let queryCache = null;
  let queryCacheUnsub = null;
  let queryCacheRetryAt = 0;
  let queryCacheTimer = 0;
  let queryCacheAttempts = 0;
  function isRateLimitQueryKey(queryKey) {
    if (!Array.isArray(queryKey) || !queryKey.length) return false;
    const head = queryKey[0];
    if (head === 'rate-limit-status') return queryKey[1] !== 'image-generation';
    return head === 'usage-settings-refresh';
  }

  function hasRateLimitPayload(data) {
    return Boolean(
      data && typeof data === 'object' &&
      (data.rate_limit || data.rateLimits || data.rate_limits || data.rateLimitsByLimitId ||
        data.rate_limits_by_limit_id || data.primary_window || data.primary || data.secondary_window || data.secondary)
    );
  }

  function ingestRateLimitQuery(q) {
    if (!q || !isRateLimitQueryKey(q.queryKey)) return false;
    const st = q.state;
    if (!st || st.status !== 'success' || !hasRateLimitPayload(st.data)) return false;
    const ts = Number.isFinite(st.dataUpdatedAt) && st.dataUpdatedAt > 0 ? st.dataUpdatedAt : Date.now();
    return ingestLiveRateLimits(st.data, ts);
  }

  function syncFromQueryCache() {
    if (!queryCache || typeof queryCache.getAll !== 'function') return false;
    let best = null;
    let bestTs = -1;
    try {
      for (const q of queryCache.getAll()) {
        if (!isRateLimitQueryKey(q?.queryKey)) continue;
        const st = q?.state;
        if (!st || st.status !== 'success' || !hasRateLimitPayload(st.data)) continue;
        const ts = Number.isFinite(st.dataUpdatedAt) && st.dataUpdatedAt > 0 ? st.dataUpdatedAt : 0;
        if (ts >= bestTs) {
          bestTs = ts;
          best = { data: st.data, ts: ts || Date.now() };
        }
      }
    } catch {
      return false;
    }
    if (!best) return false;
    return ingestLiveRateLimits(best.data, best.ts);
  }

  function findHostQueryClient() {
    // A selector list returns the first DOM match, regardless of priority.
    const selectors = [null, 'button[aria-label="用量"]', 'button[aria-label="Usage"]',
      'main button', 'nav button', '#root button', '#root > *'];
    const seen = new Set();
    for (const selector of selectors) {
      let el;
      try {
        el = selector ? doc.querySelector?.(selector) : (anchor.composerEl?.isConnected && anchor.composerEl);
      } catch { continue; }
      if (!el || seen.has(el)) continue;
      seen.add(el);
      let fiberKey = '';
      try {
        fiberKey = Object.keys(el).find((k) => k.startsWith('__reactFiber')) || '';
      } catch {}
      if (!fiberKey) continue;
      let f = el[fiberKey];
      let depth = 0;
      while (f && depth < 140) {
        const props = f.memoizedProps;
        const candidates = [props?.value, props?.client, f.memoizedState?.memoizedState];
        for (const c of candidates) {
          if (c && typeof c === 'object' && typeof c.getQueryCache === 'function') return c;
        }
        let dep = f.dependencies?.firstContext;
        while (dep) {
          const v = dep.memoizedValue;
          if (v && typeof v === 'object' && typeof v.getQueryCache === 'function') return v;
          dep = dep.next;
        }
        f = f.return;
        depth++;
      }
    }
    return null;
  }

  function clearQueryCacheTimer() {
    if (queryCacheTimer) {
      clearTimeout(queryCacheTimer);
      queryCacheTimer = 0;
    }
  }

  function scheduleQueryCacheRetry() {
    if (disposed || doc.hidden || queryCacheUnsub || queryCacheTimer || queryCacheAttempts >= 8) return;
    const delay = Math.min(2000, Math.round(250 * Math.pow(1.5, queryCacheAttempts)));
    queryCacheAttempts += 1;
    queryCacheTimer = setTimeout(() => {
      queryCacheTimer = 0;
      if (!disposed && !doc.hidden && !queryCacheUnsub) ensureQueryCacheBridge(true);
    }, delay);
  }

  function ensureQueryCacheBridge(force = false) {
    if (disposed) return false;
    if (queryCacheUnsub) return true;
    const now = Date.now();
    if (!force && now < queryCacheRetryAt) return false;
    queryCacheRetryAt = now + 250;
    let client = null;
    try {
      client = findHostQueryClient();
    } catch {}
    if (!client) {
      scheduleQueryCacheRetry();
      return false;
    }
    let cache = null;
    try {
      cache = client.getQueryCache();
    } catch {}
    if (!cache || typeof cache.getAll !== 'function') {
      scheduleQueryCacheRetry();
      return false;
    }
    clearQueryCacheTimer();
    queryCacheAttempts = 0;
    queryCache = cache;
    syncFromQueryCache();
    if (typeof cache.subscribe === 'function') {
      try {
        const unsub = cache.subscribe((event) => {
          if (disposed) return;
          if (!event || (event.type !== 'updated' && event.type !== 'added')) return;
          ingestRateLimitQuery(event.query);
        });
        if (typeof unsub === 'function') queryCacheUnsub = unsub;
      } catch {}
    }
    return true;
  }

  function destroyBridge() {
    clearQueryCacheTimer();
    queryCacheRetryAt = 0;
    queryCacheAttempts = 0;
    try { queryCacheUnsub?.(); } catch {}
    queryCacheUnsub = null;
    queryCache = null;
  }
  return { ensureQueryCacheBridge, syncFromQueryCache, clearQueryCacheTimer, destroyBridge };
}
