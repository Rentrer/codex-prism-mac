/* Codex Prism · GPL-3.0-only */
function createVialInlineBar(ui, panel, anchor, {
  computeResolvedState, closePopover, onTriggerEnter, onTriggerLeave, onTriggerClick,
  ensureQueryCacheBridge, syncFromQueryCache,
}) {
  let barHostEl = null;
  let chipQuota = null, chipQuotaDim = null, chipQuotaVal = null;
  let chipTps = null, chipTpsVal = null;
  let chipCache = null, chipCacheVal = null;
  let chipCtx = null, chipCtxRing = null, chipCtxBar = null, chipCtxVal = null;
  let barResizeObserver = null, barWidthTier = 3, barInlineCompact = false;
  function unmountInlineBar() {
    barResizeObserver?.disconnect();
    barResizeObserver = null;
    if (barHostEl) {
      barHostEl.removeAttribute('data-cp-vial-bar-host');
      barHostEl = null;
    }
    ui.barEl?.remove();
    ui.barEl = chipQuota = chipQuotaDim = chipQuotaVal = chipTps = chipTpsVal = chipCache = chipCacheVal = null;
    chipCtx = chipCtxRing = chipCtxBar = chipCtxVal = null;
  }

  function updateBarTier() {
    if (!anchor.composerEl) return;
    const w = anchor.composerEl.clientWidth || anchor.composerEl.getBoundingClientRect().width || 0;
    if (w <= 0) return;
    const next = barInlineCompact
      ? (w >= 680 ? 3 : w >= 560 ? 2 : w >= 440 ? 1 : 0)
      : (w >= 620 ? 3 : w >= 500 ? 2 : w >= 400 ? 1 : 0);
    if (next !== barWidthTier) {
      barWidthTier = next;
      renderInlineBar();
    }
  }

  function isNonThreadComposer(box) {
    if (!box) return true;
    if (anchor.isHome || box.closest?.('[data-composer-placement="home"]')) return true;
    if (box.closest?.('[data-dot-composer]') && !readThreadId(box) && !box.querySelector?.('[data-cp-context],[data-context-usage]')) return true;
    if (box.closest?.('[data-composer-placement="thread"],[data-thread-scroll-footer]')) return false;
    if (box.getAttribute?.('data-composer-layout') === 'single-line') return true;
    if (box.closest?.('.messaging-root,.conversation-footer,.reply-chain-host,main.thread-pane')) return true;
    const railSurface = box.closest?.('[data-rail-home-surface]')?.getAttribute?.('data-rail-home-surface');
    if (railSurface === 'other') return true;
    return false;
  }

  function resolveInlineBarTarget(box) {
    const trailing = box?.querySelector?.('[data-composer-trailing-controls]');
    const row = trailing?.parentElement;
    if (!row || !trailing) return null;
    const readDisplay = (el) => {
      try { return typeof win.getComputedStyle === 'function' ? (win.getComputedStyle(el)?.display || '') : ''; }
      catch { return ''; }
    };
    const isSingleLine = box.getAttribute?.('data-composer-layout') === 'single-line';
    const rowDisplay = readDisplay(row);
    const isGridRow = isSingleLine || rowDisplay === 'grid' || rowDisplay === 'inline-grid';
    if (!isGridRow) {
      return { parent: row, before: trailing, inlineCompact: false };
    }
    // In Codex's single-line grid footer (e.g. when a Question/Approval card is open above the
    // thread composer), `row` is a 3-column CSS Grid (`+ | input | trailing`). Inserting a sibling
    // before `trailing` steals column 3 and wraps the native buttons onto a broken second row.
    const trDisplay = readDisplay(trailing);
    if (trDisplay === 'flex' || trDisplay === 'inline-flex') {
      return { parent: trailing, before: trailing.firstChild || null, inlineCompact: true };
    }
    const preferred = trailing.querySelector?.('[class*="FooterActions-"]');
    if (preferred) {
      return { parent: preferred, before: preferred.firstChild || null, inlineCompact: true };
    }
    if (typeof trailing.querySelectorAll === 'function') {
      for (const el of trailing.querySelectorAll('div')) {
        const d = readDisplay(el);
        if (d === 'flex' || d === 'inline-flex') {
          return { parent: el, before: el.firstChild || null, inlineCompact: true };
        }
      }
    }
    return null;
  }

  function ensureInlineBar() {
    const active = Boolean(config.enabled && config.contextVial && anchor.composerEl?.isConnected && !isNonThreadComposer(anchor.composerEl));
    setAttr(de, 'data-codex-prism-vial', active ? '1' : null);
    if (!active) {
      closePopover();
      unmountInlineBar();
      return;
    }
    const target = resolveInlineBarTarget(anchor.composerEl);
    if (!target) {
      unmountInlineBar();
      return;
    }
    barInlineCompact = Boolean(target.inlineCompact);
    if (ui.barEl?.isConnected && ui.barEl.parentElement === target.parent) {
      if (barHostEl !== anchor.composerEl) {
        barHostEl?.removeAttribute('data-cp-vial-bar-host');
        barHostEl = anchor.composerEl;
        setAttr(barHostEl, 'data-cp-vial-bar-host', '1');
      }
      updateBarTier();
      return;
    }
    unmountInlineBar();

    ui.barEl = doc.createElement('div');
    ui.barEl.className = 'cp-pulse-bar';
    ui.barEl.dataset.mode = panel.viewMode;
    ui.barEl.setAttribute('role', 'group');
    ui.barEl.setAttribute('aria-label', text('Codex Prism 状态栏', 'Codex Prism status strip'));

    const makeChip = (role, children) => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'cp-pb-chip';
      btn.dataset.role = role;
      btn.append(...children);
      btn.addEventListener('pointerenter', onTriggerEnter);
      btn.addEventListener('pointerleave', onTriggerLeave);
      btn.addEventListener('click', onTriggerClick);
      return btn;
    };

    chipQuotaDim = doc.createElement('span');
    chipQuotaDim.className = 'cp-pb-dim';
    chipQuotaDim.textContent = '5h';
    chipQuotaVal = doc.createElement('span');
    chipQuotaVal.className = 'cp-pb-val';
    chipQuota = makeChip('quota', [chipQuotaDim, chipQuotaVal]);

    chipTpsVal = doc.createElement('span');
    chipTpsVal.className = 'cp-pb-val';
    const tDim = doc.createElement('span');
    tDim.className = 'cp-pb-dim';
    tDim.textContent = 'tok/s';
    chipTps = makeChip('tps', [chipTpsVal, tDim]);

    const cDim = doc.createElement('span');
    cDim.className = 'cp-pb-dim';
    cDim.textContent = text('缓存', 'Cache');
    chipCacheVal = doc.createElement('span');
    chipCacheVal.className = 'cp-pb-val';
    chipCache = makeChip('cache', [cDim, chipCacheVal]);

    chipCtxRing = doc.createElement('span');
    chipCtxRing.className = 'cp-pb-ring';
    chipCtxRing.setAttribute('aria-hidden', 'true');
    chipCtxBar = doc.createElement('span');
    chipCtxBar.className = 'cp-pb-minibar';
    chipCtxBar.setAttribute('aria-hidden', 'true');
    chipCtxBar.append(doc.createElement('i'));
    chipCtxVal = doc.createElement('span');
    chipCtxVal.className = 'cp-pb-val';
    chipCtx = makeChip('ctx', [chipCtxRing, chipCtxBar, chipCtxVal]);

    ui.barEl.append(chipQuota, chipTps, chipCache, chipCtx);
    target.parent.insertBefore(ui.barEl, target.before);

    barHostEl = anchor.composerEl;
    setAttr(barHostEl, 'data-cp-vial-bar-host', '1');
    barResizeObserver = new ResizeObserver(updateBarTier);
    barResizeObserver.observe(anchor.composerEl);
    updateBarTier();
    if (ensureQueryCacheBridge(true)) syncFromQueryCache();
  }

  function renderInlineBar(resolved) {
    if (!ui.barEl?.isConnected) return;
    const s = resolved ?? computeResolvedState();
    ui.barEl.dataset.mode = panel.viewMode;
    ui.barEl.dataset.open = panel.open ? '1' : '0';
    ui.barEl.dataset.tier = String(barWidthTier);
    ui.barEl.dataset.critical = s.critical ? '1' : '0';
    for (const [role, el] of [['quota', chipQuota], ['tps', chipTps], ['cache', chipCache], ['ctx', chipCtx]]) {
      if (el) el.dataset.active = panel.open && panel.activeChipRole === role ? '1' : '0';
    }

    // Match Obsidian Prism capsule-skin: surface whichever quota window is tighter,
    // and always prioritize weekly when weekly is exhausted (0% blocks all turns).
    const useWeekly = Boolean(s.secondary && (!s.primary || Math.round(s.secondary.rem) <= 0 || s.secondary.rem < s.primary.rem));
    const leadQuota = useWeekly ? s.secondary : s.primary;
    const showQuota = Boolean(leadQuota) && barWidthTier >= 1;
    chipQuota.hidden = !showQuota;
    if (showQuota) {
      chipQuotaDim.textContent = useWeekly ? text('周', 'Wk') : '5h';
      chipQuotaVal.textContent = `${Math.round(leadQuota.rem)}%`;
      chipQuota.dataset.warn = String(leadQuota.warn);
      const qTips = [];
      if (s.primary) qTips.push(`5h: ${Math.round(s.primary.rem)}%${s.primary.eta ? ' · ' + s.primary.eta : ''}`);
      if (s.secondary) qTips.push(`${text('周额度', 'Weekly')}: ${Math.round(s.secondary.rem)}%${s.secondary.eta ? ' · ' + s.secondary.eta : ''}`);
      chipQuota.title = panel.open ? '' : qTips.join(' | ');
    }

    const tps = s.latestTps ?? s.avgTps;
    const showTps = Number.isFinite(tps) && tps > 0 && barWidthTier >= 3;
    chipTps.hidden = !showTps;
    if (showTps) {
      chipTpsVal.textContent = tps.toFixed(1);
    }

    const cacheVal = panel.showAvgCache ? (s.avgCacheRate ?? s.cacheHitRate) : (s.cacheHitRate ?? s.avgCacheRate);
    const showCache = Number.isFinite(cacheVal) && barWidthTier >= 2;
    chipCache.hidden = !showCache;
    if (showCache) {
      chipCacheVal.textContent = `${(cacheVal * 100).toFixed(1)}%`;
      chipCache.dataset.warn = !panel.showAvgCache && s.cacheBreak ? String(s.cacheBreak) : '0';
      const tipLines = [];
      if (s.cacheDetails?.request) {
        const d = s.cacheDetails.request;
        tipLines.push(`${text('本次请求', 'Latest')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
      }
      if (s.cacheDetails?.session) {
        const d = s.cacheDetails.session;
        tipLines.push(`${text('会话累计', 'Session')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
      }
      chipCache.title = tipLines.join('\n');
    }

    const showCtx = s.hasContext || Boolean(ui.meterEl);
    chipCtx.hidden = !showCtx;
    if (showCtx) {
      const deg = Math.round(Math.max(0, Math.min(1, s.fraction)) * 360);
      chipCtx.style.setProperty('--cp-pb-deg', deg + 'deg');
      chipCtx.style.setProperty('--cp-pb-pct', `${Math.max(0, Math.min(100, s.pct))}%`);
      chipCtx.dataset.warn = s.band === 'high' ? '2' : s.band === 'near' ? '1' : '0';
      chipCtxVal.textContent = s.pending ? '—' : s.pct + '%';
      chipCtx.title = s.pending ? text('已压缩，等待更新','Compacted, waiting for usage') : text('上下文占用','Context usage');
    }

    ui.barEl.hidden = chipQuota.hidden && chipTps.hidden && chipCache.hidden && chipCtx.hidden;
  }

  return { ensureInlineBar, renderInlineBar, unmountInlineBar, isNonThreadComposer };
}
