/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 41c4070
 * Adapted for Codex Prism, 2026-12-16. Smooth FLIP transition for Codex sidebar open/close. */
function mountSidebarMotion(opts = {}) {
  const targetDoc = opts.doc || (typeof doc !== 'undefined' ? doc : document);
  const targetWin = opts.win || (typeof win !== 'undefined' ? win : window);
  const getMotion = typeof opts.getMotion === 'function' ? opts.getMotion : () => (typeof motion === 'function' ? motion() : 'smooth');
  const isPerf = typeof opts.isPerf === 'function' ? opts.isPerf : () => (typeof perfActive === 'function' ? perfActive() : false);

  const ATTR = 'data-cp-sidebar-motion';
  const SIDEBAR_TOGGLE_RE = /(?:hide|show|toggle|collapse|expand)\s+sidebar|(?:隐藏|显示|切换|收起|展开)侧?边栏/i;
  const SIDEBAR_OPTION_RE = /(?:options?|menu|选项|菜单)/i;

  let stopped = false, generation = 0, active = null, animations = [];

  const measure = (nodes) => nodes.map((n) => n.getBoundingClientRect());

  function cancel() {
    generation += 1;
    for (const anim of animations) {
      try { anim.cancel(); } catch {}
    }
    animations = [];
    if (active) {
      try { active.removeAttribute(ATTR); } catch {}
      active = null;
    }
  }

  function isBlocked() {
    if (stopped || targetDoc?.hidden || isPerf()) return true;
    const m = getMotion();
    if (m === 'off') return true;
    const root = targetDoc?.documentElement;
    if (root?.getAttribute?.('data-codex-prism-battery-saving') === '1') return true;
    if (root?.getAttribute?.('data-codex-prism-reduce-codex-motion') === '1') return true;
    return false;
  }

  function isSidebarToggleButton(target) {
    const btn = target && typeof target.closest === 'function' ? target.closest('button') : null;
    if (!btn) return false;
    const testid = btn.getAttribute('data-testid') || '';
    if (testid === 'sidebar-toggle') return true;
    const label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.getAttribute('title') || '')).trim();
    if (!label || SIDEBAR_OPTION_RE.test(label)) return false;
    return SIDEBAR_TOGGLE_RE.test(label);
  }

  function collect() {
    const row = targetDoc.querySelector('[data-app-shell-workspace-row]');
    const main = targetDoc.querySelector('[data-app-shell-main-pane]');
    if (!row || !main || typeof main.animate !== 'function') return null;
    const seen = new Set();
    const nodes = [];
    const add = (el) => {
      if (el && typeof el.animate === 'function' && typeof el.getBoundingClientRect === 'function' && !seen.has(el)) {
        seen.add(el);
        nodes.push(el);
      }
    };
    add(main);
    const sideRoot = targetDoc.querySelector('[data-sidebar-navigation-root]');
    const sidePanel = sideRoot?.closest?.('aside') || sideRoot?.parentElement || null;
    if (sidePanel && sidePanel !== row && sidePanel !== main) add(sidePanel);
    const titlebar = main.querySelector('header[data-app-shell-titlebar="true"]');
    if (titlebar) add(titlebar);
    const rects = measure(nodes);
    if (!rects.length || rects[0].width < 1) return null;
    return { row, nodes, rects };
  }

  function triggerFlip() {
    if (isBlocked()) { cancel(); return; }
    let state;
    try { state = collect(); } catch { cancel(); return; }
    if (!state) { cancel(); return; }
    cancel();
    active = state.row;
    active.setAttribute(ATTR, '1');
    const token = generation;
    const finish = () => { if (token === generation) cancel(); };
    // Run after React's discrete-event commit and before paint.
    Promise.resolve().then(() => Promise.resolve()).then(() => {
      if (token !== generation || isBlocked()) { if (token === generation) cancel(); return; }
      if (!state.row.isConnected) { cancel(); return; }
      try {
        const after = measure(state.nodes);
        const duration = getMotion() === 'reduced' ? 175 : 250;
        let started = 0;
        state.nodes.forEach((node, i) => {
          if (!node.isConnected) return;
          const dx = state.rects[i].left - after[i].left;
          if (Math.abs(dx) > 1 && Math.abs(dx) < 600) {
            const anim = node.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], {
              duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards',
            });
            animations.push(anim);
            started += 1;
          }
        });
        if (!started) { finish(); return; }
        Promise.all(animations.map((a) => a.finished)).then(finish, finish);
      } catch {
        finish();
      }
    });
  }

  function onClick(ev) {
    if (stopped || !ev || ev.defaultPrevented || ev.button > 0) return;
    if (!isSidebarToggleButton(ev.target)) {
      if (active) cancel();
      return;
    }
    triggerFlip();
  }

  function onKeyDown(ev) {
    if (stopped || !ev || ev.defaultPrevented || ev.repeat || ev.isComposing) return;
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && !ev.shiftKey && String(ev.key || '').toLowerCase() === 'b') {
      const ae = targetDoc?.activeElement;
      if (ae && (ae.isContentEditable || ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
      triggerFlip();
    }
  }

  function onPointerDown(ev) {
    if (active && ev?.target?.closest?.('[data-sash-handle],[role="separator"]')) cancel();
  }

  const events = [
    ['click', onClick],
    ['keydown', onKeyDown],
    ['pointerdown', onPointerDown],
    ['resize', cancel],
    ['visibilitychange', cancel],
  ];
  for (const [name, fn] of events) targetWin?.addEventListener?.(name, fn, true);

  return {
    cancel,
    destroy() {
      if (stopped) return;
      stopped = true;
      cancel();
      for (const [name, fn] of events) targetWin?.removeEventListener?.(name, fn, true);
    },
  };
}
