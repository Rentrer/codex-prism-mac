/* Codex Prism · GPL-3.0-only
 * Sidebar running-thread prism blade, spinning prism ring & FLIP selection glide pill.
 * Motion choreography & cross-list glide guard adapted from RMvdesi/obsidian-prism v1.1.1. */
function mountSidebarChoreography(usage, onThreadSwitch) {
  const ROOT_SEL = '[data-sidebar-navigation-root]';
  const ITEM_SEL = '.sidebar-item';
  const THREAD_SEL = '.sidebar-item[data-app-action-sidebar-thread-row],.sidebar-item[data-app-action-sidebar-thread-id]';
  const SELECTED_SEL = '.sidebar-item:is([aria-current="page"],[data-app-action-sidebar-thread-selected="true"])';
  const NATIVE_SPINNER_SEL = '[data-loading-indicator],svg.animate-spin,[class*="animate-spin"],[role="progressbar"],[aria-busy="true"],[data-thread-status="running"]';
  const RUN_HOLD_MS = 1400;

  let activeBusy = false, syncRaf = 0, holdTimer = 0, pillTimer = 0;
  let watchedNav = null, navObserver = null, offscreenObs = null;
  let activePill = null, pillAnim = null, dipEl = null, dipAnim = null;
  const domRunHold = new Map();
  const observedRows = new Set();
  const glide = { init: false, key: '', el: null, rect: null, list: null, running: false };

  const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const isSelected = row => Boolean(row && (row.getAttribute('aria-current') === 'page' || row.getAttribute('data-app-action-sidebar-thread-selected') === 'true'));
  const styleEnabled = () => !disposed && config.enabled && palette() !== 'host';
  const canGlide = () => styleEnabled() && moving() && !config.reduceCodexMotion && !perfActive() && !doc.hidden && !reducedQuery.matches;

  function rowKey(row) {
    if (!row) return '';
    const id = rowIdentity(row);
    if (id) return 'thread:' + id.scope;
    const dest = row.getAttribute('data-sidebar-destination') || row.getAttribute('href') || row.getAttribute('aria-label') || '';
    return dest ? 'nav:' + dest : '';
  }

  function clearDip(recover = false) {
    const prev = dipEl;
    dipEl = null;
    try { dipAnim?.cancel?.(); } catch {}
    dipAnim = null;
    if (recover && prev?.isConnected && canGlide() && typeof prev.animate === 'function') {
      try {
        prev.animate([
          { transform: 'translate3d(0,1px,0) scale(0.988)', opacity: 0.82 },
          { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        ], { duration: 110, easing: 'cubic-bezier(.22,1,.36,1)' });
      } catch {}
    }
  }

  function clearPill() {
    clearTimeout(pillTimer); pillTimer = 0;
    try { pillAnim?.cancel?.(); } catch {}
    pillAnim = null;
    activePill?.remove?.();
    activePill = null;
  }

  function resetGlide() {
    glide.init = false;
    glide.key = '';
    glide.el = null;
    glide.rect = null;
    glide.list = null;
    glide.running = false;
  }

  function ensureOrbit(row, on) {
    const existing = row.querySelector(':scope > .cp-row-orbit');
    if (on) {
      if (!existing) {
        const orb = doc.createElement('span');
        orb.className = 'cp-row-orbit';
        orb.setAttribute('aria-hidden', 'true');
        orb.dataset.cpOwned = '1';
        orb.appendChild(doc.createElement('i'));
        row.appendChild(orb);
      }
      if (offscreenObs && !observedRows.has(row)) {
        observedRows.add(row);
        offscreenObs.observe(row);
      }
    } else {
      if (existing) existing.remove();
      row.removeAttribute('data-cp-offscreen');
      if (offscreenObs && observedRows.has(row)) {
        offscreenObs.unobserve(row);
        observedRows.delete(row);
      }
    }
  }

  function clearAllDecorations() {
    clearDip(false);
    clearPill();
    clearTimeout(holdTimer); holdTimer = 0;
    domRunHold.clear();
    if (offscreenObs) {
      offscreenObs.disconnect();
      observedRows.clear();
    }
    for (const row of doc.querySelectorAll('[data-cp-row-running],[data-cp-offscreen]')) {
      row.removeAttribute('data-cp-row-running');
      row.removeAttribute('data-cp-offscreen');
    }
    for (const node of doc.querySelectorAll('.cp-row-orbit,.cp-sidebar-glide-pill')) node.remove();
    resetGlide();
  }

  function hasNativeSpinner(row) {
    if (row.matches?.('[aria-busy="true"],[data-thread-status="running"],[data-sidebar-indicator="running"],[data-sidebar-indicator="in-progress"],[data-sidebar-indicator="loading"]')) return true;
    const hits = row.querySelectorAll?.(NATIVE_SPINNER_SEL);
    if (!hits?.length) return false;
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      if (hit.closest?.('.cp-row-orbit')) continue;
      if (hit.offsetWidth > 0 || hit.offsetHeight > 0 || (hit.getBoundingClientRect?.().width || 0) > 0) return true;
    }
    return false;
  }

  function scheduleHoldExpiry(delayMs) {
    if (holdTimer || disposed) return;
    holdTimer = setTimeout(() => {
      holdTimer = 0;
      scheduleSync();
    }, Math.max(80, Math.round(delayMs) + 24));
  }

  function isRowRunning(row, now) {
    const id = rowIdentity(row);
    const key = id ? id.scope : '';
    const usageRunning = Boolean(id && usage?.isThreadRunning?.(id));
    const selectedBusy = Boolean(activeBusy && isSelected(row) && id);
    if (usageRunning || selectedBusy) return true;
    const domRunning = hasNativeSpinner(row);
    if (domRunning) {
      if (key) domRunHold.set(key, now);
      return true;
    }
    if (key) {
      const heldAt = domRunHold.get(key);
      if (heldAt != null) {
        const elapsed = now - heldAt;
        if (elapsed >= 0 && elapsed <= RUN_HOLD_MS) {
          scheduleHoldExpiry(RUN_HOLD_MS - elapsed);
          return true;
        }
        domRunHold.delete(key);
      }
    }
    return false;
  }

  function measureRow(row) {
    if (!row?.isConnected) return null;
    const list = row.closest?.('[data-app-action-sidebar-scroll]') || row.closest?.(ROOT_SEL) || row.parentElement || null;
    const rr = row.getBoundingClientRect?.();
    if (!rr || rr.width <= 0 || rr.height <= 0) return null;
    const lr = list?.getBoundingClientRect?.() || null;
    const st = list?.scrollTop || 0;
    return {
      list,
      lr,
      st,
      snap: {
        left: rr.left,
        top: rr.top,
        width: rr.width,
        height: rr.height,
        rx: lr ? rr.left - lr.left : rr.left,
        ry: lr ? rr.top - lr.top + st : rr.top,
      },
    };
  }

  function launchGlidePill(fromRect, toRect, targetRunning, fromRunning) {
    clearPill();
    if (!toRect || toRect.width <= 0 || toRect.height <= 0) return;
    if (!fromRect || fromRect.width <= 0 || fromRect.height <= 0) return;
    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    const sx = fromRect.width / toRect.width;
    const sy = fromRect.height / toRect.height;
    const maxSpan = Math.max(win.innerHeight || 900, 900);
    if (Math.abs(dy) > maxSpan || Math.abs(dx) > maxSpan) return;
    const noScale = Math.abs(sx - 1) < 0.025 && Math.abs(sy - 1) < 0.025;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && noScale) return;

    const pill = doc.createElement('div');
    pill.className = 'cp-sidebar-glide-pill';
    pill.setAttribute('aria-hidden', 'true');
    pill.dataset.cpOwned = '1';
    if (targetRunning) pill.dataset.cpGlideRunning = '1';
    else if (fromRunning) pill.dataset.cpGlideFromRunning = '1';
    pill.style.left = Math.round(toRect.left) + 'px';
    pill.style.top = Math.round(toRect.top) + 'px';
    pill.style.width = Math.round(toRect.width) + 'px';
    pill.style.height = Math.round(toRect.height) + 'px';
    pill.style.transformOrigin = noScale ? '50% 50%' : '0 0';
    if (!doc.body) return;
    doc.body.appendChild(pill);
    activePill = pill;

    const fromTf = noScale
      ? `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`
      : `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    const toTf = noScale ? 'translate3d(0, 0, 0)' : 'translate3d(0, 0, 0) scale(1, 1)';
    const useSpring = motion() === 'ultra' && typeof springLinear === 'function';
    const solved = useSpring ? springLinear({ stiffness: 390, damping: 32, mass: 0.9 }) : null;
    const easing = solved ? solved.easing : 'cubic-bezier(.22, 1, .36, 1)';
    const duration = solved ? Math.min(280, Math.max(220, solved.durationMs)) : 220;

    if (typeof pill.animate === 'function') {
      try {
        pillAnim = pill.animate([{ transform: fromTf }, { transform: toTf }], { duration, easing, fill: 'none' });
        const finish = () => { if (activePill === pill) clearPill(); };
        pillAnim.onfinish = finish;
        pillAnim.oncancel = finish;
      } catch {
        clearPill();
        return;
      }
    }
    pillTimer = setTimeout(() => { if (activePill === pill) clearPill(); }, Math.max(270, duration + 35));
  }

  function bindNav(nav) {
    if (nav === watchedNav) return;
    navObserver?.disconnect?.();
    offscreenObs?.disconnect?.();
    observedRows.clear();
    watchedNav = nav || null;
    if (!watchedNav || disposed) return;
    if (typeof win.IntersectionObserver === 'function') {
      const scrollRoot = watchedNav.closest?.('[data-app-action-sidebar-scroll]') || null;
      offscreenObs = new win.IntersectionObserver(entries => {
        if (disposed) return;
        for (const entry of entries) {
          if (entry.target.getAttribute('data-cp-row-running') === '1') {
            setAttr(entry.target, 'data-cp-offscreen', entry.isIntersecting ? null : '1');
          }
        }
      }, { root: scrollRoot, threshold: 0 });
    }
    navObserver = new MutationObserver(records => {
      if (disposed || !styleEnabled()) return;
      for (const rec of records) {
        if (rec.target?.closest?.('.cp-row-orbit')) continue;
        if (rec.type === 'childList') {
          let ownOnly = true;
          for (const n of rec.addedNodes) if (!n.dataset?.cpOwned) { ownOnly = false; break; }
          if (ownOnly) for (const n of rec.removedNodes) if (!n.dataset?.cpOwned) { ownOnly = false; break; }
          if (ownOnly) continue;
        }
        scheduleSync();
        return;
      }
    });
    navObserver.observe(watchedNav, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-app-action-sidebar-thread-selected', 'aria-current', 'aria-busy', 'data-thread-status', 'data-sidebar-indicator'],
    });
  }

  function sync() {
    syncRaf = 0;
    if (disposed) return;
    if (!styleEnabled()) {
      bindNav(null);
      clearAllDecorations();
      return;
    }
    const nav = doc.querySelector(ROOT_SEL);
    bindNav(nav);
    if (!nav) {
      resetGlide();
      return;
    }
    const now = nowMs();
    for (const [k, at] of domRunHold) {
      if (now - at > RUN_HOLD_MS) domRunHold.delete(k);
    }

    const threadRows = nav.querySelectorAll(THREAD_SEL);
    const activeRows = new Set();
    let selRow = null, selRunning = false;

    for (let i = 0; i < threadRows.length; i++) {
      const row = threadRows[i];
      const running = isRowRunning(row, now);
      setAttr(row, 'data-cp-row-running', running ? '1' : null);
      ensureOrbit(row, running);
      if (running) activeRows.add(row);
      if (!selRow && isSelected(row)) {
        selRow = row;
        selRunning = running;
      }
    }

    for (const row of [...observedRows]) {
      if (!row.isConnected || !activeRows.has(row)) {
        offscreenObs?.unobserve?.(row);
        observedRows.delete(row);
      }
    }

    if (!selRow) selRow = nav.querySelector(SELECTED_SEL);
    if (!selRow) {
      resetGlide();
      return;
    }

    const nextKey = rowKey(selRow);
    const measured = measureRow(selRow);
    if (!measured) return;
    if (!glide.init) {
      glide.init = true;
      glide.key = nextKey;
      glide.el = selRow;
      glide.rect = measured.snap;
      glide.list = measured.list;
      glide.running = selRunning;
      return;
    }

    const changed = nextKey && glide.key ? nextKey !== glide.key : selRow !== glide.el;
    if (changed) {
      clearDip(false);
      if (canGlide() && glide.rect) {
        // Cross-list guard (ported from Obsidian Prism v1.1.1 PR #503):
        // apply scroll delta only when previous and next rows share the same list container.
        const sameList = Boolean(measured.lr && glide.list && measured.list && glide.list === measured.list);
        const fromRect = sameList
          ? {
              left: measured.lr.left + glide.rect.rx,
              top: measured.lr.top + glide.rect.ry - measured.st,
              width: glide.rect.width,
              height: glide.rect.height,
            }
          : glide.rect;
        launchGlidePill(fromRect, measured.snap, selRunning, glide.running);
        if (Math.abs(measured.snap.top - fromRect.top) >= 2) {
          onThreadSwitch?.(measured.snap.top < fromRect.top ? 'down' : 'up');
        }
      }
      glide.key = nextKey;
      glide.el = selRow;
      glide.rect = measured.snap;
      glide.list = measured.list;
      glide.running = selRunning;
    } else {
      glide.el = selRow;
      glide.rect = measured.snap;
      glide.list = measured.list;
      glide.running = selRunning;
    }
  }

  function scheduleSync() {
    if (syncRaf || disposed) return;
    syncRaf = requestAnimationFrame(sync);
  }

  if (usage?.subscribe) {
    usage.subscribe(({ method, thread, threadStatus }) => {
      if (disposed || !thread) return;
      if (method === 'turn/completed' || (method === 'thread/status/changed' && terminalThreadStatus(threadStatus))) {
        domRunHold.delete(thread.scope);
      }
      if (method === 'turn/started' || method === 'turn/completed' || method === 'thread/status/changed') {
        scheduleSync();
      }
    });
  }

  listen(doc, 'pointerdown', ev => {
    if (disposed || !styleEnabled()) return;
    const item = ev.target?.closest?.(ROOT_SEL + ' ' + ITEM_SEL);
    if (!item) return;
    const nav = item.closest?.(ROOT_SEL);
    const cur = nav?.querySelector?.(SELECTED_SEL);
    if (cur) {
      const m = measureRow(cur);
      if (m) {
        glide.init = true;
        glide.key = rowKey(cur) || glide.key;
        glide.el = cur;
        glide.rect = m.snap;
        glide.list = m.list;
        glide.running = cur.getAttribute('data-cp-row-running') === '1';
      }
    }
    if (item.getAttribute('data-cp-row-running') === '1' || hasNativeSpinner(item)) {
      const id = rowIdentity(item);
      if (id) domRunHold.set(id.scope, nowMs());
    }
    if (!isSelected(item) && canGlide() && typeof item.animate === 'function') {
      clearDip(false);
      dipEl = item;
      try {
        dipAnim = item.animate([
          { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
          { transform: 'translate3d(0,1px,0) scale(0.988)', opacity: 0.82 },
        ], { duration: 90, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
      } catch {
        dipEl = dipAnim = null;
      }
    }
  }, { capture: true, passive: true });
  listen(win, 'pointerup', () => clearDip(true), { capture: true, passive: true });
  listen(win, 'pointercancel', () => clearDip(true), { capture: true, passive: true });

  return {
    sync: scheduleSync,
    syncNow: sync,
    setActiveBusy(busy) {
      const next = Boolean(busy);
      if (activeBusy === next) return;
      activeBusy = next;
      scheduleSync();
    },
    apply() {
      if (!styleEnabled()) {
        bindNav(null);
        clearAllDecorations();
        return;
      }
      if (!canGlide()) clearPill();
      scheduleSync();
    },
    destroy() {
      cancelAnimationFrame(syncRaf); syncRaf = 0;
      clearTimeout(holdTimer); holdTimer = 0;
      navObserver?.disconnect?.(); navObserver = null; watchedNav = null;
      clearAllDecorations();
      offscreenObs = null;
    },
  };
}
