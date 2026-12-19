/* Codex Prism · GPL-3.0-only */
function createHomeLayout(ui, { onLayoutChange, isFn, mk, hideHeatTip, cancelRequests }) {
  let hostScrollEl = null, layoutEl = null, fitPaneEl = null, fitRo = null, fitRaf = 0;
  const COMPACT_WIDTH_PX = 520;
  const EXPAND_DURATION_MS = 240;
  const COLLAPSE_FADE_MS = 110;
  const COLLAPSE_SETTLE_MS = 190;
  let animSeq = 0, animTimer = 0, animCleanTimer = 0, animRaf = 0;
  const notifyRim = () => { try { onLayoutChange?.(); } catch {} };

  // Pure-CSS viewport-height fit (only needed in fallback mode when not hosted directly in home-composer-layout;
  // inside home-composer-layout native flex: 0 1 auto + min-height: 0 shrinks the panel to exact available space)
  function syncViewportFit() {
    fitRaf = 0;
    if (disposed || !ui.seat?.isConnected || !ui.anchorComposer?.isConnected) return;
    if (layoutEl?.isConnected) {
      ui.seat.style?.removeProperty?.('--hs-max-h');
      const lr = isFn(layoutEl.getBoundingClientRect) ? layoutEl.getBoundingClientRect() : null;
      const lh = lr && lr.height > 160 ? lr.height : (Number(win.innerHeight) > 160 ? Number(win.innerHeight) - 46 : 0);
      setAttr(ui.seat, 'data-compact', lh > 0 && lh < 620 ? '1' : null);
      notifyRim();
      return;
    }
    const paneEl = ui.anchorComposer.closest?.('[data-app-shell-main-surface],main,[role="main"],[data-app-shell-main-pane]') || hostScrollEl;
    const paneRect = isFn(paneEl?.getBoundingClientRect) ? paneEl.getBoundingClientRect() : null;
    const winCap = Number(win.innerHeight) > 160 ? Number(win.innerHeight) - 46 : 0;
    const rawPaneH = paneRect && paneRect.height > 160 ? paneRect.height : 0;
    const paneH = rawPaneH && winCap ? Math.min(rawPaneH, winCap) : (rawPaneH || winCap);
    if (!(paneH > 160)) {
      ui.seat.style?.removeProperty?.('--hs-max-h');
      setAttr(ui.seat, 'data-compact', null);
      return;
    }

    const gcs = isFn(win.getComputedStyle) ? win.getComputedStyle.bind(win) : null;
    let nonSeatH = 0;
    let cur = ui.seat;
    let depth = 0;
    while (cur && cur.parentElement && cur !== paneEl && depth < 14) {
      const p = cur.parentElement;
      const csP = gcs ? gcs(p) : null;
      const isContents = csP && csP.display === 'contents';
      const isRowFlex = csP && /flex/.test(csP.display || '') && /^row/.test(csP.flexDirection || '');
      if (!isContents && !isRowFlex) {
        const pt = parseFloat(csP?.paddingTop) || 0;
        const pb = parseFloat(csP?.paddingBottom) || 0;
        const gap = parseFloat(csP?.rowGap || csP?.gap) || 0;
        let visChildren = 0;
        for (const ch of p.children || []) {
          if (ch.hidden) continue;
          const csCh = gcs ? gcs(ch) : null;
          if (csCh && (csCh.position === 'absolute' || csCh.position === 'fixed' || csCh.display === 'none')) continue;
          const isEmptySpacer = ch.tagName === 'DIV' && !ch.childElementCount && !String(ch.textContent || '').trim();
          if (ch !== cur && isEmptySpacer) continue;
          visChildren += 1;
          if (ch === cur) continue;
          const r = isFn(ch.getBoundingClientRect) ? ch.getBoundingClientRect() : null;
          if (r && r.height > 0) {
            const mt = Math.min(28, Math.max(0, parseFloat(csCh?.marginTop) || 0));
            const mb = Math.min(28, Math.max(0, parseFloat(csCh?.marginBottom) || 0));
            nonSeatH += r.height + mt + mb;
          }
        }
        nonSeatH += pt + pb + Math.max(0, visChildren - 1) * gap;
      }
      cur = p;
      depth += 1;
    }

    if (nonSeatH <= 0) nonSeatH = 260;
    const baseSeatMargins = ui.petsAboveRail ? 88 : config.mascot?.enabled ? 46 : 16;
    const rawAvail = Math.floor(paneH - nonSeatH - baseSeatMargins - 8);
    const compact = rawAvail < 380;
    const seatMargins = compact && config.mascot?.enabled && !ui.petsAboveRail ? 32 : baseSeatMargins;
    // Attachments and multiline drafts get priority over the statistics panel.
    const availH = Math.max(0, Math.floor(paneH - nonSeatH - seatMargins - 8));

    setAttr(ui.seat, 'data-compact', compact ? '1' : null);
    ui.seat.style?.setProperty?.('--hs-max-h', availH + 'px');
    notifyRim();
  }

  function scheduleViewportFit() {
    if (disposed || !ui.isHomeNow || !ui.seat?.isConnected) return;
    if (isFn(win.requestAnimationFrame)) {
      if (!fitRaf) fitRaf = win.requestAnimationFrame(syncViewportFit);
    } else {
      syncViewportFit();
    }
  }

  function bindFitObserver() {
    const paneEl = layoutEl || ui.anchorComposer?.closest?.('[data-app-shell-main-surface],main,[role="main"],[data-app-shell-main-pane]') || hostScrollEl;
    if (fitPaneEl === paneEl) return;
    fitRo?.disconnect?.();
    fitRo = null;
    fitPaneEl = paneEl || null;
    if (fitPaneEl && isFn(win.ResizeObserver)) {
      fitRo = new win.ResizeObserver(scheduleViewportFit);
      fitRo.observe(fitPaneEl);
    }
  }

  // Exact 300Hz GPU FLIP expand/collapse animation ported from RMvdesi/obsidian-prism home-studio-expand.js
  function isMotionDisabled() {
    if (config.performanceMode || config.motionLevel === 'off') return true;
    const m = de?.getAttribute?.('data-codex-prism-motion');
    if (m === 'off') return true;
    return false;
  }

  function resetPanelInlineAnim() {
    if (!ui.panelEl) return;
    ui.panelEl.removeAttribute('data-cp-hs-anim');
    const st = ui.panelEl.style;
    if (!st) return;
    st.transition = '';
    st.transform = '';
    st.transformOrigin = '';
    st.clipPath = '';
    st.willChange = '';
  }

  function cancelPanelAnim() {
    animSeq += 1;
    if (animTimer) { clearTimeout(animTimer); animTimer = 0; }
    if (animCleanTimer) { clearTimeout(animCleanTimer); animCleanTimer = 0; }
    if (animRaf && isFn(win.cancelAnimationFrame)) { win.cancelAnimationFrame(animRaf); animRaf = 0; }
    resetPanelInlineAnim();
    return animSeq;
  }

  function syncExpandedAttrs() {
    for (const node of [ui.seat, ui.panelEl]) {
      if (!node) continue;
      setAttr(node, 'data-expanded', ui.isExpanded ? '1' : null);
    }
  }

  function animatePanelToggle(nextExpanded, commitDomFn) {
    const seq = cancelPanelAnim();
    const firstRect = isFn(ui.panelEl?.getBoundingClientRect) ? ui.panelEl.getBoundingClientRect() : null;
    const hasGeometry = !!(firstRect && firstRect.width > 0 && firstRect.height > 0);
    const raf = isFn(win.requestAnimationFrame) ? win.requestAnimationFrame.bind(win) : null;

    if (!ui.panelEl || !hasGeometry || !raf || isMotionDisabled()) {
      commitDomFn();
      notifyRim();
      return;
    }

    if (nextExpanded) {
      commitDomFn();
      notifyRim();
      const lastRect = ui.panelEl.getBoundingClientRect();
      const dx = Math.round(firstRect.left - lastRect.left);
      const dy = Math.round(firstRect.top - lastRect.top);
      const clipRight = Math.max(0, Math.round(lastRect.width - firstRect.width));
      const clipBottom = Math.max(0, Math.round(lastRect.height - firstRect.height));
      if (clipRight <= 2 && Math.abs(dx) <= 1 && Math.abs(dy) <= 1) return;
      ui.panelEl.setAttribute('data-cp-hs-anim', 'expand');
      const st = ui.panelEl.style;
      st.willChange = 'transform, clip-path';
      st.transition = 'none';
      st.transformOrigin = '0 0';
      st.transform = `translate3d(${dx}px,${dy}px,0)`;
      st.clipPath = `inset(0 ${clipRight}px ${clipBottom}px 0 round 13px)`;
      void ui.panelEl.offsetWidth;
      animRaf = raf(() => {
        animRaf = 0;
        if (animSeq !== seq) return;
        st.transition = `transform ${EXPAND_DURATION_MS}ms cubic-bezier(.22,1,.36,1),clip-path ${EXPAND_DURATION_MS}ms cubic-bezier(.22,1,.36,1)`;
        st.transform = 'translate3d(0,0,0)';
        st.clipPath = 'inset(0 0 0 0 round 13px)';
      });
      animCleanTimer = setTimeout(() => {
        animCleanTimer = 0;
        if (animSeq !== seq) return;
        cancelPanelAnim();
        notifyRim();
      }, EXPAND_DURATION_MS + 145);
      return;
    }

    const hasSidePane = !!ui.panelEl.querySelector?.('.cp-hs-side');
    const finishCollapse = () => {
      if (animSeq !== seq) return;
      if (animRaf && isFn(win.cancelAnimationFrame)) { win.cancelAnimationFrame(animRaf); animRaf = 0; }
      resetPanelInlineAnim();
      commitDomFn();
      notifyRim();
      ui.panelEl.setAttribute('data-cp-hs-anim', 'collapse-in');
      const st = ui.panelEl.style;
      st.willChange = 'transform';
      st.transition = 'none';
      st.transformOrigin = '0 0';
      st.transform = 'translate3d(0,0,0) scale(1.015,.994)';
      void ui.panelEl.offsetWidth;
      animRaf = raf(() => {
        animRaf = 0;
        if (animSeq !== seq) return;
        st.transition = `transform ${COLLAPSE_SETTLE_MS}ms cubic-bezier(.22,1,.36,1)`;
        st.transform = 'translate3d(0,0,0) scale(1,1)';
      });
      animCleanTimer = setTimeout(() => {
        animCleanTimer = 0;
        if (animSeq !== seq) return;
        cancelPanelAnim();
        notifyRim();
      }, COLLAPSE_SETTLE_MS + 35);
    };

    if (hasSidePane && firstRect.width > COMPACT_WIDTH_PX + 2) {
      const targetClip = Math.max(0, Math.round(firstRect.width - COMPACT_WIDTH_PX));
      ui.panelEl.setAttribute('data-cp-hs-anim', 'collapse-out');
      const st = ui.panelEl.style;
      st.willChange = 'clip-path';
      st.transition = 'none';
      st.clipPath = 'inset(0 0 0 0 round 13px)';
      void ui.panelEl.offsetWidth;
      animRaf = raf(() => {
        animRaf = 0;
        if (animSeq !== seq) return;
        st.transition = `clip-path ${COLLAPSE_FADE_MS}ms cubic-bezier(.32,0,.67,0)`;
        st.clipPath = `inset(0 ${targetClip}px 0 0 round 13px)`;
      });
      animTimer = setTimeout(() => {
        animTimer = 0;
        finishCollapse();
      }, COLLAPSE_FADE_MS + 8);
      return;
    }

    finishCollapse();
  }

  function ensureSeat() {
    if (!ui.isHomeNow || !config.enabled || !config.homeStudio || !ui.anchorComposer?.isConnected) {
      unmount();
      return false;
    }
    const homeLayout = ui.anchorComposer.closest?.('[class*="group/home-composer-layout"]') || null;
    const composerRegion = homeLayout ? ui.anchorComposer.closest?.('[class*="ComposerRegion-"]') : null;
    const rootWrap = ui.anchorComposer.closest('[data-codex-composer-root]') || ui.anchorComposer.parentElement;
    const mountRef = (homeLayout && composerRegion?.parentElement) ? composerRegion : rootWrap;
    const parent = mountRef?.parentElement;
    if (!parent) return false;

    let newlyMounted = false;
    if (!ui.seat) {
      ui.seat = mk('div', '', null, { id: 'codex-prism-home-studio-seat' });
      ui.panelEl = mk('section', 'cp-hs-panel cp-home-panel', null, {
        'aria-label': text('Codex Prism 首页用量统计', 'Codex Prism Home Studio'),
        'data-codex-prism-prism-box': '1',
        'data-codex-prism-prism-mirror': '1',
      });
      ui.bodyEl = mk('div', 'cp-hs-body');
      ui.panelEl.append(ui.bodyEl);
      ui.seat.append(ui.panelEl);
      newlyMounted = true;
    }

    syncExpandedAttrs();
    setAttr(ui.seat, 'data-mascot-clear', config.mascot?.enabled ? '1' : null);
    setAttr(ui.seat, 'data-pets-above-rail', ui.petsAboveRail ? '1' : null);
    if (layoutEl !== homeLayout) {
      layoutEl?.removeAttribute?.('data-cp-hs-layout');
      layoutEl = homeLayout;
      if (layoutEl) setAttr(layoutEl, 'data-cp-hs-layout', '1');
    }
    if (hostScrollEl !== parent) {
      hostScrollEl?.removeAttribute?.('data-cp-hs-host');
      hostScrollEl = parent;
      setAttr(hostScrollEl, 'data-cp-hs-host', '1');
    }
    if (!ui.seat.isConnected || ui.seat.parentElement !== parent || ui.seat.nextSibling !== mountRef) {
      parent.insertBefore(ui.seat, mountRef);
      newlyMounted = true;
    }
    bindFitObserver();
    syncViewportFit();
    if (newlyMounted) notifyRim();
    return true;
  }

  function unmount() {
    cancelRequests();
    if (fitRaf && isFn(win.cancelAnimationFrame)) {
      win.cancelAnimationFrame(fitRaf);
      fitRaf = 0;
    }
    fitRo?.disconnect?.();
    fitRo = null;
    fitPaneEl = null;
    hideHeatTip();
    cancelPanelAnim();
    if (layoutEl) {
      layoutEl.removeAttribute?.('data-cp-hs-layout');
      layoutEl = null;
    }
    if (hostScrollEl) {
      hostScrollEl.removeAttribute?.('data-cp-hs-host');
      hostScrollEl = null;
    }
    if (ui.seat?.isConnected) ui.seat.remove();
    ui.lastRenderKey = '';
  }

  listen(win, 'resize', scheduleViewportFit);
  return { ensureSeat, unmount, syncExpandedAttrs, animatePanelToggle };
}
