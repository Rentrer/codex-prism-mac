/* Codex Prism · GPL-3.0-only
 * 2026-12-25: adapt XiGuaOhh/codex-prism #12 to the Mac grid and overlay toolbars. */
function createVialInlineBar(ui, panel, anchor, {
  computeResolvedState, refresh, closePopover, positionCard, onTriggerEnter, onTriggerLeave, onTriggerClick,
  ensureQueryCacheBridge, syncFromQueryCache,
}) {
  const watchQuotaReset = createQuotaExpiry(refresh);
  let barHostEl = null;
  let chipQuota = null, chipQuotaDim = null, chipQuotaVal = null;
  let chipQuotaWeek = null, chipQuotaWeekDim = null, chipQuotaWeekVal = null;
  let chipTps = null, chipTpsVal = null;
  let chipCache = null, chipCacheVal = null;
  let chipCtx = null, chipCtxRing = null, chipCtxBar = null, chipCtxVal = null;
  let barResizeObserver = null, barWidthTier = 3, barDualQuotaFits = true, barInlineCompact = false;
  let fitFrame = 0, barRow = null, editorSlot = null, layoutObserver = null;
  function unmountInlineBar() {
    watchQuotaReset();
    if (fitFrame) cancelAnimationFrame(fitFrame);
    fitFrame = 0;
    barRow?.removeAttribute('data-cp-vial-overlap');
    barRow = editorSlot = null;
    layoutObserver?.disconnect();
    layoutObserver = null;
    barResizeObserver?.disconnect();
    barResizeObserver = null;
    if (barHostEl) {
      barHostEl.removeAttribute('data-cp-vial-bar-host');
      barHostEl = null;
    }
    ui.barEl?.remove();
    ui.barEl = chipQuota = chipQuotaDim = chipQuotaVal = chipQuotaWeek = chipQuotaWeekDim = chipQuotaWeekVal = chipTps = chipTpsVal = chipCache = chipCacheVal = null;
    chipCtx = chipCtxRing = chipCtxBar = chipCtxVal = null;
  }

  function availableWidth(bar) {
    if (!barRow?.clientWidth || (!bar.offsetWidth && !bar.hidden)) return null;
    if (barInlineCompact && !editorSlot) return null;
    const px = value => parseFloat(value) || 0;
    // Recover the strip's current width. While collapsed, budget for the
    // missing margins and flex gap to avoid oscillating at the breakpoint.
    const reclaim = bar.offsetWidth || -(8 + px(win.getComputedStyle(bar.parentElement).columnGap));
    if (barInlineCompact && barRow.contains(editorSlot)) {
      // Reserve 96px of editable text, 24px of padding and 8px of margins.
      const overflow = Math.max(0, barRow.scrollWidth - barRow.clientWidth);
      return editorSlot.offsetWidth + reclaim - overflow - 128;
    }
    const style = win.getComputedStyle(barRow);
    if (!style.display.includes('flex') || !style.flexDirection.startsWith('row')) return null;
    const gap = px(style.columnGap);
    let space = barRow.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - 8;
    for (const el of barRow.children) {
      if (el === bar) continue;
      const css = win.getComputedStyle(el);
      if (css.display === 'none' || css.position === 'absolute' || css.position === 'fixed') continue;
      // An elastic spacer gives its spare width back to the strip when it expands.
      const spacer = +css.flexGrow > 0 && !el.childElementCount && !el.textContent.trim();
      // In a single-line overlay the strip lives inside the trailing group.
      // Its own width must not reduce the next frame's available space.
      const nested = el.contains(bar) ? reclaim : 0;
      space -= (spacer ? px(css.minWidth) : el.offsetWidth - nested) + gap + px(css.marginLeft) + px(css.marginRight);
    }
    return space;
  }

  function updateBarTier() {
    if (!anchor.composerEl || !ui.barEl?.isConnected) return;
    const w = anchor.composerEl.clientWidth || anchor.composerEl.getBoundingClientRect().width || 0;
    if (w <= 0) return;
    let next = barInlineCompact
      ? (w >= 680 ? 3 : w >= 560 ? 2 : w >= 440 ? 1 : 0)
      : (w >= 620 ? 3 : w >= 500 ? 2 : w >= 400 ? 1 : 0);
    let nextDual = barInlineCompact ? w >= 740 : w >= 680;
    const bar = ui.barEl;
    const budget = availableWidth(bar);
    if (Number.isFinite(budget)) {
      // Reserve the quota slot before its first reading. Leave a small margin on expansion.
      const fits = (tier, width) => budget >= width + (barWidthTier < tier ? 8 : 0);
      next = fits(3, 340) ? 3 : fits(2, 240) ? 2 : fits(1, 156) ? 1 : 0;
      const dualNeed = next >= 3 ? 398 : next >= 2 ? 298 : 214;
      nextDual = next >= 1 && budget >= dualNeed + (barDualQuotaFits ? 0 : 8);
    }
    const iconOnly = budget != null && budget < 84;
    setAttr(bar, 'data-icon-only', iconOnly ? '1' : null);
    setAttr(chipCtx, 'aria-label', iconOnly ? text('查看用量详情', 'Show usage details') : null);
    if (next !== barWidthTier || nextDual !== barDualQuotaFits) {
      barWidthTier = next;
      barDualQuotaFits = nextDual;
      renderInlineBar();
    }
    // An absolute toolbar can be a sibling of the input. Compare both in
    // viewport coordinates so this works at non-integer CSS zoom too.
    let overlap = false;
    if (editorSlot && !barRow.contains(editorSlot)) {
      const a = bar.getBoundingClientRect(), b = editorSlot.getBoundingClientRect();
      overlap = a.width > 0 && b.width > 0 && b.height > 0 &&
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }
    setAttr(barRow, 'data-cp-vial-overlap', overlap ? '1' : null);
    // Even the compact meter can be 38px wide in progress-bar mode.
    const hide = overlap || (barInlineCompact && budget != null && budget < 38);
    if (bar.hidden !== hide) {
      bar.hidden = hide;
      if (hide) closePopover();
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
      return { row, parent: row, before: trailing, inlineCompact: false };
    }
    // In Codex's single-line grid footer (e.g. when a Question/Approval card is open above the
    // thread composer), `row` is a 3-column CSS Grid (`+ | input | trailing`). Inserting a sibling
    // before `trailing` steals column 3 and wraps the native buttons onto a broken second row.
    const trDisplay = readDisplay(trailing);
    if (trDisplay === 'flex' || trDisplay === 'inline-flex') {
      return { row, parent: trailing, before: trailing.firstChild || null, inlineCompact: true };
    }
    const preferred = trailing.querySelector?.('[class*="FooterActions-"]');
    if (preferred) {
      return { row, parent: preferred, before: preferred.firstChild || null, inlineCompact: true };
    }
    if (typeof trailing.querySelectorAll === 'function') {
      for (const el of trailing.querySelectorAll('div')) {
        const d = readDisplay(el);
        if (d === 'flex' || d === 'inline-flex') {
          return { row, parent: el, before: el.firstChild || null, inlineCompact: true };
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
    const { row } = target;
    const slot = anchor.composerEl.querySelector('[data-composer-input-layout],.ProseMirror');
    // ResizeObserver handles live layout changes. Avoid measuring every telemetry packet.
    if (ui.barEl?.isConnected && ui.barEl.parentElement === target.parent &&
        barHostEl === anchor.composerEl && row === barRow && slot === editorSlot) return;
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
    chipQuotaVal = doc.createElement('span');
    chipQuotaVal.className = 'cp-pb-val';
    chipQuota = makeChip('quota', [chipQuotaDim, chipQuotaVal]);

    chipQuotaWeekDim = doc.createElement('span');
    chipQuotaWeekDim.className = 'cp-pb-dim';
    chipQuotaWeekVal = doc.createElement('span');
    chipQuotaWeekVal.className = 'cp-pb-val';
    chipQuotaWeek = makeChip('quota-week', [chipQuotaWeekDim, chipQuotaWeekVal]);
    chipQuotaWeek.hidden = true;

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

    ui.barEl.append(chipQuota, chipQuotaWeek, chipTps, chipCache, chipCtx);
    target.parent.insertBefore(ui.barEl, target.before);

    barHostEl = anchor.composerEl;
    setAttr(barHostEl, 'data-cp-vial-bar-host', '1');
    barRow = row;
    editorSlot = slot;
    const scheduleFit = () => {
      if (!fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; updateBarTier(); if (panel.open) positionCard?.(); });
    };
    barResizeObserver = new ResizeObserver(scheduleFit);
    for (const el of new Set([barHostEl, barRow, editorSlot, target.parent, ui.barEl, ...barRow.children])) {
      if (el) barResizeObserver.observe(el);
    }
    // A layout switch can move an absolute toolbar without resizing it.
    layoutObserver = new MutationObserver(scheduleFit);
    // The optical rim writes pointer coordinates to the composer's style.
    // Don't force a new fit on every pointer move.
    layoutObserver.observe(barHostEl, { attributes:true, attributeFilter:['data-composer-layout','data-composer-rows'] });
    if (barRow !== barHostEl) layoutObserver.observe(barRow, { attributes:true, attributeFilter:['style','data-composer-layout'] });
    if (editorSlot) layoutObserver.observe(editorSlot, { attributes:true, attributeFilter:['data-composer-input-layout','data-rich-text-layout'] });
    updateBarTier();
    if (ensureQueryCacheBridge(true)) syncFromQueryCache();
  }

  // Identical assignments still invalidate styles and notify DOM observers.
  function writeField(target, key, value) {
    if (target[key] === value) return;
    // Keep changing numbers on the same text node during streaming.
    if (key === 'textContent' && value !== '' && target.firstChild?.nodeType === 3 &&
        target.firstChild === target.lastChild) {
      target.firstChild.data = value;
      return;
    }
    target[key] = value;
  }

  function writeStyle(style, key, value) {
    if (style.getPropertyValue?.(key) !== value) style.setProperty(key, value);
  }

  function quotaTip(w) {
    return (w.minutes === 10080 ? w.fullLbl : w.lbl) + ': ' + w.detail;
  }

  function writeQuota(chip, dim, val, w, title) {
    writeField(chip, 'hidden', !w || barWidthTier < 1);
    if (chip.hidden) return;
    writeField(dim, 'textContent', w.lbl);
    writeField(val, 'textContent', w.value);
    writeField(chip.dataset, 'warn', String(w.warn));
    writeField(chip, 'title', panel.open ? '' : title ?? quotaTip(w));
  }

  function renderInlineBar(resolved) {
    // The native meter can keep the card open even without a toolbar.
    if (!ui.barEl?.isConnected && !panel.open) return watchQuotaReset();
    const s = resolved ?? computeResolvedState();
    const q = s.quota;
    watchQuotaReset(q?.nextReset);
    if (!ui.barEl?.isConnected) return;
    writeField(ui.barEl.dataset, 'mode', panel.viewMode);
    writeField(ui.barEl.dataset, 'open', panel.open ? '1' : '0');
    writeField(ui.barEl.dataset, 'tier', String(barWidthTier));
    const context = s.inlineContext;
    writeField(ui.barEl.dataset, 'critical', context?.critical ? '1' : '0');
    for (const [role, el] of [['quota', chipQuota], ['quota-week', chipQuotaWeek], ['tps', chipTps], ['cache', chipCache], ['ctx', chipCtx]]) {
      if (el) writeField(el.dataset, 'active', panel.open && panel.activeChipRole === role ? '1' : '0');
    }

    const dual = config.quotaDisplay === 'both' && q?.windows.length === 2 && barWidthTier >= 1 && barDualQuotaFits;
    const tip = !dual && q && !panel.open ? q.windows.map(quotaTip).join(' | ') : null;
    writeQuota(chipQuota, chipQuotaDim, chipQuotaVal, dual ? q.windows[0] : q?.lead, tip);
    writeQuota(chipQuotaWeek, chipQuotaWeekDim, chipQuotaWeekVal, dual ? q.windows[1] : null);

    // CSS reserves the number's width even before the first reading.
    writeField(chipTps, 'hidden', barWidthTier < 2);
    writeField(chipCache, 'hidden', barWidthTier < 3);
    writeField(chipTpsVal, 'textContent', s.inlineTps?.toFixed(1) ?? '');

    const { request, session } = s.inlineCache;
    const cache = panel.showAvgCache ? session ?? request : request ?? session;
    writeField(chipCacheVal, 'textContent', cache ? `${(cache.rate * 100).toFixed(1)}%` : '');
    writeField(chipCache.dataset, 'warn', String(cache?.warn || 0));
    const tipLines = [];
    for (const [d, label] of [[request, text('本次请求', 'Latest')], [session, text('会话累计', 'Session')]]) {
      if (d?.input > 0 && d.cached != null) {
        tipLines.push(`${label}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
      }
    }
    writeField(chipCache, 'title', tipLines.join('\n'));

    const pct = context ? context.pct + '%' : '';
    writeStyle(chipCtx.style, '--cp-pb-deg', Math.round((context?.fraction ?? 0) * 360) + 'deg');
    writeStyle(chipCtx.style, '--cp-pb-pct', pct || '0%');
    writeField(chipCtx.dataset, 'warn', context?.band === 'high' ? '2' : context?.band === 'near' ? '1' : '0');
    writeField(chipCtxVal, 'textContent', pct);
    writeField(chipCtx, 'title', s.pending ? text('已压缩，等待更新','Compacted, waiting for usage') : text('上下文占用','Context usage'));
  }

  return { ensureInlineBar, renderInlineBar, unmountInlineBar, isNonThreadComposer };
}
