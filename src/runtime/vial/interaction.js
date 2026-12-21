/* Codex Prism · GPL-3.0-only */
function createVialInteraction(ui, panel, anchor, order, {
  MODE_KEY, canvas, renderContent, renderInlineBar, ensurePopover, computeResolvedState, renderTelemetryLine,
  ensureQueryCacheBridge, syncFromQueryCache, requestFreshTelemetry, onVisibilityChange,
}) {
  let hoverOpenTimer = 0;
  const { mountVialCanvas, unmountVialCanvas, wakeVial } = canvas;
  function toggleViewMode() {
    clearTimeout(panel.hoverCloseTimer);
    clearTimeout(panel.unmountVialTimer);
    panel.hoverCloseTimer = panel.unmountVialTimer = 0;
    // Lock against stray pointerleave during smooth resize glide
    panel.switchingUntil = Date.now() + 420;
    panel.pinned = true;

    panel.viewMode = panel.viewMode === 'vial' ? 'bar' : 'vial';
    try { win.localStorage?.setItem(MODE_KEY, panel.viewMode); } catch {}

    if (panel.viewMode === 'vial') {
      mountVialCanvas();
      if (ui.card) ui.card.dataset.mode = 'vial';
      renderContent();
      renderInlineBar();
      positionCard();
      if (panel.vial) { panel.vial.impulse(0.55); wakeVial(true); }
    } else {
      if (ui.card) ui.card.dataset.mode = 'bar';
      renderContent();
      renderInlineBar();
      positionCard();
      // Keep canvas alive while the 220ms rail fade-out glides smoothly, then free WebGL2
      panel.unmountVialTimer = setTimeout(() => {
        panel.unmountVialTimer = 0;
        if (panel.viewMode === 'bar') unmountVialCanvas();
      }, 260);
    }
  }

  function setHoveredSlice(idx) {
    if (panel.hoveredSlice === idx) return;
    panel.hoveredSlice = idx;
    if (ui.barTrackEl) ui.barTrackEl.dataset.hasHover = idx >= 0 ? '1' : '0';
    ui.segEls.forEach((el, i) => { el.dataset.hover = i === idx ? '1' : '0'; });
    renderTelemetryLine(computeResolvedState());
    if (panel.vial && panel.open && panel.viewMode === 'vial') { panel.vial.step(0.016); wakeVial(false); }
  }

  function getAnchorEl() {
    if (ui.barEl?.isConnected && !ui.barEl.hidden) return ui.barEl;
    if (ui.meterEl?.isConnected) return ui.meterEl;
    return anchor.composerEl;
  }

  function positionCard() {
    if (!ui.card || !panel.open) return;
    const anchor = getAnchorEl();
    if (!anchor?.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    // Client rects and innerWidth/Height are in visual viewport px; fixed insets,
    // maxWidth and offsetHeight are in the card's pre-zoom CSS pixel space.
    const zoom = ui.card.currentCSSZoom || 1;
    const vw = (win.innerWidth || 1280) / zoom;
    const vh = (win.innerHeight || 800) / zoom;
    // Reserve max width (436px) from left edge so Vial <-> Bar never clips off-screen
    const maxW = Math.max(0, Math.min(436, vw - 24));
    ui.card.style.maxWidth = Math.max(0, Math.floor(vw - 24)) + 'px';
    const desiredRight = Math.round(vw - rect.right / zoom);
    const minRight = 12;
    const maxRight = Math.max(minRight, Math.floor(vw - maxW - 12));
    const rightPx = Math.max(minRight, Math.min(maxRight, desiredRight));
    const cardH = Math.max(240, Math.round(ui.card.offsetHeight || (panel.viewMode === 'vial' ? 320 : 275)));
    const maxBottom = Math.max(12, Math.floor(vh - cardH - 12));
    const bottomPx = Math.max(12, Math.min(maxBottom, Math.round(vh - rect.top / zoom + 10)));
    ui.card.style.left = 'auto';
    ui.card.style.top = 'auto';
    ui.card.style.right = rightPx + 'px';
    ui.card.style.bottom = bottomPx + 'px';
    if (ui.bridgeEl) {
      const cardW = panel.viewMode === 'vial' ? maxW : Math.max(0, Math.min(324, vw - 24));
      ui.bridgeEl.style.right = rightPx + 'px';
      ui.bridgeEl.style.width = cardW + 'px';
      ui.bridgeEl.style.bottom = Math.max(0, bottomPx - 14) + 'px';
    }
  }

  function openPopover(asPinned) {
    if (disposed || !config.enabled || !config.contextVial || !getAnchorEl()?.isConnected) return;
    clearTimeout(hoverOpenTimer);
    clearTimeout(panel.hoverCloseTimer);
    clearTimeout(panel.unmountVialTimer);
    hoverOpenTimer = panel.hoverCloseTimer = panel.unmountVialTimer = 0;
    const wasOpen = panel.open;
    panel.open = true;
    if (asPinned) panel.pinned = true;
    ensurePopover();
    setAttr(de, 'data-codex-prism-vial-open', '1');
    if (ui.meterEl) setAttr(ui.meterEl, 'data-cp-vial-active', '1');
    if (panel.viewMode === 'vial') mountVialCanvas();
    renderContent();
    renderInlineBar();
    positionCard();
    requestAnimationFrame(() => {
      if (panel.open && ui.card) ui.card.classList.add('open');
    });
    if (!wasOpen) {
      if (ensureQueryCacheBridge(true)) syncFromQueryCache();
      const now = Date.now();
      const shouldForce = now - panel.lastForceTelemetryAt >= 5000;
      if (shouldForce) panel.lastForceTelemetryAt = now;
      requestFreshTelemetry(shouldForce);
      onVisibilityChange?.(true);
      if (panel.vial && panel.viewMode === 'vial') { panel.vial.impulse(0.65); wakeVial(true); }
    }
  }

  function closePopover() {
    clearTimeout(hoverOpenTimer);
    clearTimeout(panel.hoverCloseTimer);
    clearTimeout(panel.unmountVialTimer);
    hoverOpenTimer = panel.hoverCloseTimer = panel.unmountVialTimer = 0;
    const wasOpen = panel.open;
    panel.open = false;
    panel.pinned = false;
    panel.hoveredSlice = -1;
    panel.activeChipRole = '';
    de.removeAttribute('data-codex-prism-vial-open');
    ui.meterEl?.removeAttribute('data-cp-vial-active');
    if (ui.card) ui.card.classList.remove('open');
    unmountVialCanvas();
    order.dragCancel?.();
    order.dragCancel = null;
    if (ui.host?.isConnected) {
      ui.host.remove();
      ui.host = ui.shadow = ui.card = ui.bridgeEl = ui.deckEl = null;
      ui.blkMap = {};
    }
    renderInlineBar();
    if (wasOpen) onVisibilityChange?.(false);
  }

  function scheduleHoverClose() {
    clearTimeout(panel.hoverCloseTimer);
    panel.hoverCloseTimer = setTimeout(() => {
      panel.hoverCloseTimer = 0;
      if (!panel.pinned && Date.now() >= panel.switchingUntil) closePopover();
    }, 260);
  }

  const onTriggerEnter = (e) => {
    if (!config.enabled || !config.contextVial) return;
    const role = e?.currentTarget?.dataset?.role || 'ctx';
    panel.activeChipRole = role;
    clearTimeout(panel.hoverCloseTimer);
    panel.hoverCloseTimer = 0;
    if (panel.open) { renderInlineBar(); return; }
    clearTimeout(hoverOpenTimer);
    hoverOpenTimer = setTimeout(() => {
      hoverOpenTimer = 0;
      openPopover(false);
    }, 90);
  };
  const onTriggerLeave = () => {
    clearTimeout(hoverOpenTimer);
    hoverOpenTimer = 0;
    if (panel.open && !panel.pinned && Date.now() >= panel.switchingUntil) scheduleHoverClose();
  };
  const onTriggerClick = (e) => {
    if (!config.enabled || !config.contextVial) return;
    e.preventDefault();
    e.stopPropagation();
    const role = e?.currentTarget?.dataset?.role || 'ctx';
    if (panel.open && panel.pinned && panel.activeChipRole === role) closePopover();
    else { panel.activeChipRole = role; openPopover(true); }
  };

  function bindMeter(nextMeter) {
    if (ui.meterEl === nextMeter) return;
    if (ui.meterEl) {
      ui.meterEl.removeEventListener('pointerenter', onTriggerEnter);
      ui.meterEl.removeEventListener('pointerleave', onTriggerLeave);
      ui.meterEl.removeEventListener('click', onTriggerClick);
      ui.meterEl.removeAttribute('data-cp-vial-trigger');
      ui.meterEl.removeAttribute('data-cp-vial-active');
    }
    ui.meterEl = nextMeter;
    if (ui.meterEl) {
      setAttr(ui.meterEl, 'data-cp-vial-trigger', '1');
      ui.meterEl.addEventListener('pointerenter', onTriggerEnter);
      ui.meterEl.addEventListener('pointerleave', onTriggerLeave);
      ui.meterEl.addEventListener('click', onTriggerClick);
    }
  }

  listen(win, 'pointermove', (e) => {
    if (!panel.dragging || !panel.vial) return;
    const dx = e.clientX - panel.dragLastX;
    panel.dragLastX = e.clientX;
    if (Math.abs(dx) >= 1) {
      panel.vial.impulse(Math.max(-3.2, Math.min(3.2, dx * 0.16)));
      wakeVial(false);
    }
  }, { capture: true });
  const endDrag = () => {
    if (!panel.dragging) return;
    panel.dragging = false;
    if (ui.headEl) ui.headEl.removeAttribute('data-dragging');
  };
  listen(win, 'pointerup', endDrag, { capture: true });
  listen(win, 'pointercancel', endDrag, { capture: true });

  listen(doc, 'pointerdown', (e) => {
    if (!panel.open) return;
    const path = e.composedPath?.() || [];
    if (path.includes(ui.host) || path.includes(ui.barEl) || path.includes(ui.meterEl)) return;
    closePopover();
  }, { capture: true });
  listen(win, 'keydown', (e) => {
    if (panel.open && e.key === 'Escape') closePopover();
  });
  listen(win, 'resize', positionCard, { passive: true });
  return { bindMeter, toggleViewMode, setHoveredSlice, scheduleHoverClose, closePopover, positionCard,
    onTriggerEnter, onTriggerLeave, onTriggerClick };
}
