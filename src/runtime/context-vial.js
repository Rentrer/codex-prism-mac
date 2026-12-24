/* Codex Prism (macOS) · GPL-3.0-only · 2026-12-15
 * Obsidian Prism inline composer telemetry strip (5h · tok/s · cache · ring %)
 * paired with the interactive shallow-water physical glass vial popover card
 * (1:1 Obsidian Prism layout, smooth Vial <-> Bar transition, Codex model specs
 * and 5h/weekly quotas). */
function mountContextVial(onVisibilityChange, onLiveRateLimits, usageStream = createUsageStream()) {
  const MODE_KEY = 'codex-prism:vial-mode-v1';
  const CACHE_MODE_KEY = 'codex-prism:vial-cache-mode-v1';
  const ORDER_KEY = 'codex-prism:vial-order-v1';
  const BLOCK_IDS = ['ctx', 'perf', 'quota'];
  const order = { blockOrder: [...BLOCK_IDS], dragCancel: null, suppressClickUntil: 0 };
  const ui = { blkMap: {}, segEls: [], legLabels: [] };
  const anchor = { composerEl: null, isHome: false };
  const panel = {
    vial: null, viewMode: 'vial', open: false, pinned: false, hoveredSlice: -1, showAvgCache: false,
    activeChipRole: '', windowBlurred: false, dragging: false, dragLastX: 0, lastPointerAt: 0,
    switchingUntil: 0, hoverCloseTimer: 0, unmountVialTimer: 0, lastForceTelemetryAt: 0,
  };
  const model = {
    lastThreadId: '', streamSample: null, hostLimits: null, liveRateLimits: null,
    pendingCompaction: false, previousSample: 0, lastFill: 0,
    telemetry: { models: [], session: null, rateLimits: null },
    live: { usage: null, usedTokens: null, maxTokens: null, modelText: '', effortText: '', streaming: false },
  };
  try {
    const saved = win.localStorage?.getItem(MODE_KEY);
    if (saved === 'bar' || saved === 'vial') panel.viewMode = saved;
    panel.showAvgCache = win.localStorage?.getItem(CACHE_MODE_KEY) === 'avg';
    const rawOrder = win.localStorage?.getItem(ORDER_KEY);
    if (rawOrder) {
      const parsed = JSON.parse(rawOrder);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((id) => BLOCK_IDS.includes(id));
        BLOCK_IDS.forEach((id) => { if (!clean.includes(id)) clean.push(id); });
        if (clean.length === BLOCK_IDS.length) order.blockOrder = clean;
      }
    }
  } catch {}

  const format = createVialFormatters();
  const { parseTooltipTokens } = format;
  const { ingestLiveRateLimits, pickFresherRateLimits } = createVialLimits(model, onLiveRateLimits, refresh);
  const { ensureQueryCacheBridge, syncFromQueryCache, clearQueryCacheTimer, destroyBridge } =
    createVialQueryBridge(anchor, ingestLiveRateLimits);
  const { extractCurrentThreadId, changeThread, requestFreshTelemetry, onStreamingChange, computeResolvedState, setTelemetry, clearContext, restoreStream, checkView, onTurnChange } =
    createVialContext(model, anchor, {
      usageStream, refresh, refreshUsage, ingestLiveRateLimits, pickFresherRateLimits, format,
    });
  const canvas = createVialCanvas(ui, panel, model, computeResolvedState);
  const { wakeVial, stopVialFrames } = canvas;
  const { applyBlockOrder, bindBlockDrag } = createVialBlockOrder(ui, order, ORDER_KEY);
  const { insertCompactCommand, cancelCompact } = createVialCompactCommand(anchor, ui);
  const { renderTelemetryLine, renderContent, copyUsage, cancelCopy } = createVialMetrics(ui, panel, {
    computeResolvedState, applyBlockOrder, format,
  });
  const interaction = createVialInteraction(ui, panel, anchor, order, {
    MODE_KEY, canvas, renderContent, renderInlineBar: () => renderInlineBar(), ensurePopover: () => ensurePopover(),
    computeResolvedState, renderTelemetryLine, ensureQueryCacheBridge, syncFromQueryCache,
    requestFreshTelemetry, onVisibilityChange,
  });
  const { bindMeter, closePopover, positionCard, onTriggerEnter, onTriggerLeave, onTriggerClick } = interaction;
  const { ensureInlineBar, renderInlineBar, unmountInlineBar, isNonThreadComposer } =
    createVialInlineBar(ui, panel, anchor, {
      computeResolvedState, refresh, closePopover, positionCard, onTriggerEnter, onTriggerLeave, onTriggerClick,
      ensureQueryCacheBridge, syncFromQueryCache,
    });
  const ensurePopover = createVialPopover(ui, panel, order, {
    CACHE_MODE_KEY, BLOCK_IDS, insertCompactCommand, toggleViewMode: interaction.toggleViewMode,
    copyUsage, wakeVial, setHoveredSlice: interaction.setHoveredSlice, renderContent, renderInlineBar,
    bindBlockDrag, applyBlockOrder, scheduleHoverClose: interaction.scheduleHoverClose,
  });

  function refresh(force = false) {
    if (doc.hidden) return;
    ensureInlineBar();
    renderInlineBar();
    if (panel.open) {
      renderContent();
      if (panel.viewMode === 'vial') wakeVial(force);
    }
  }

  function refreshUsage() {
    const s = computeResolvedState();
    const grew = s.fraction > model.lastFill + 0.008;
    model.lastFill = s.fraction;
    renderInlineBar(s);
    if (panel.open) {
      renderContent(s);
      if (panel.vial && panel.viewMode === 'vial') {
        if (grew && s.streaming) panel.vial.spawnDroplet();
        else if (grew) panel.vial.impulse(0.32);
        wakeVial(false);
      }
    }
  }

  listen(win, 'blur', () => {
    panel.windowBlurred = true;
    stopVialFrames();
  });
  listen(win, 'focus', () => {
    panel.windowBlurred = false;
    if (ensureQueryCacheBridge(false)) syncFromQueryCache();
    if (config.enabled && config.contextVial) {
      renderInlineBar();
      if (panel.open) renderContent();
      const now = Date.now();
      if (now - panel.lastForceTelemetryAt >= 30_000) {
        panel.lastForceTelemetryAt = now;
        requestFreshTelemetry(true);
      }
    }
    if (panel.open && panel.viewMode === 'vial' && !doc.hidden) wakeVial(false);
  });
  listen(doc, 'visibilitychange', () => {
    if (doc.hidden) {
      stopVialFrames();
      clearQueryCacheTimer();
    } else {
      if (ensureQueryCacheBridge(true)) syncFromQueryCache();
      if (config.enabled && config.contextVial) {
        restoreStream();
        if (model.lastThreadId) requestFreshTelemetry(false);
        renderInlineBar();
        if (panel.open) renderContent();
      }
      if (panel.open && panel.viewMode === 'vial') wakeVial(true);
    }
  });

  function readModelFromComposer(box) {
    if (!box) return { modelText: '', effortText: '' };
    const effortBtn = box.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"]');
    let effortText = effortBtn?.getAttribute?.('data-selected-reasoning-effort') || '';
    const effortSpan = effortBtn?.querySelector?.('[data-reasoning-effort]');
    if (!effortText && effortSpan) effortText = effortSpan.textContent?.trim() || '';

    let modelText = '';
    const explicit = box.querySelector('[data-model-selection-label],[data-selected-model]');
    if (explicit) modelText = explicit.getAttribute?.('data-selected-model') || explicit.textContent?.trim() || '';
    if (!modelText && effortBtn?.parentElement) {
      const siblingBtn = [...effortBtn.parentElement.querySelectorAll('button')].find(
        (b) => b !== effortBtn && b.textContent?.trim() && /gpt|codex|o[134]|astra|sol|terra|luna/i.test(b.textContent)
      );
      if (siblingBtn) modelText = siblingBtn.textContent.trim();
    }
    return { modelText, effortText };
  }

  function update({ box, meter, usage, tip, streaming, turnKey, home }) {
    if (box !== undefined) anchor.composerEl = box || null;
    if (home !== undefined) anchor.isHome = Boolean(home);
    const tid = anchor.isHome ? '' : extractCurrentThreadId();
    const changed = tid !== model.lastThreadId && (tid || anchor.isHome);
    if (changed) changeThread(tid);
    if (!anchor.isHome && (changed || !model.streamSample)) restoreStream();
    if (meter !== undefined) bindMeter(meter || null);
    if (usage !== undefined) model.live.usage = usage;
    const started = streaming === true && !model.live.streaming;
    const finished = streaming === false && model.live.streaming;
    if (streaming !== undefined) model.live.streaming = Boolean(streaming);
    if (tip) {
      const parsed = parseTooltipTokens(tip);
      if (parsed) {
        model.live.usedTokens = parsed.used;
        model.live.maxTokens = parsed.max;
      }
    }
    const { modelText, effortText } = readModelFromComposer(anchor.composerEl);
    if (modelText) model.live.modelText = modelText;
    if (effortText) model.live.effortText = effortText;

    ensureQueryCacheBridge(false);

    if (isNonThreadComposer(anchor.composerEl)) {
      ensureInlineBar();
      return;
    }

    const hadBar = Boolean(ui.barEl?.isConnected);
    ensureInlineBar();
    const justMountedBar = !hadBar && Boolean(ui.barEl?.isConnected);

    if (started || finished) onStreamingChange(tid, started, turnKey);
    if (!started && (changed || justMountedBar || finished) && tid) requestFreshTelemetry(false);

    refreshUsage();
  }

  function applyTheme() { refresh(true); }

  function destroy() {
    cancelCopy();
    destroyBridge();
    clearContext();
    closePopover();
    unmountInlineBar();
    cancelCompact();
    bindMeter(null);
    de.removeAttribute('data-codex-prism-vial');
    de.removeAttribute('data-codex-prism-vial-open');
    anchor.composerEl = null;
    anchor.isHome = false;
  }

  ensureQueryCacheBridge(true);

  return { update, setTelemetry, applyTheme, destroy, currentThread: extractCurrentThreadId, checkView, onTurnChange };
}
