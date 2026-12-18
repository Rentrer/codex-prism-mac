/* Codex Prism · GPL-3.0-only */
function createVialBlockOrder(ui, order, ORDER_KEY) {
  function saveBlockOrder() {
    try { win.localStorage?.setItem(ORDER_KEY, JSON.stringify(order.blockOrder)); } catch {}
  }

  function applyBlockOrder() {
    if (!ui.deckEl) return;
    let prevVisible = '';
    let idx = 0;
    for (const id of order.blockOrder) {
      const el = ui.blkMap[id];
      if (!el) continue;
      el.style.order = String(idx++);
      const visible = !el.hidden;
      if (visible && prevVisible && (id === 'quota' || prevVisible === 'quota')) {
        el.setAttribute('data-sep', '1');
      } else {
        el.removeAttribute('data-sep');
      }
      if (visible) prevVisible = id;
    }
  }

  function bindBlockDrag(id, el) {
    el.addEventListener('pointerdown', (ev) => {
      if ((ev.button != null && ev.button !== 0 && ev.pointerType !== 'touch') ||
          ev.target?.closest?.('button,a,input,select,.pv-seg,.pvl-ld,[role="button"]')) return;
      order.dragCancel?.();
      const sx = ev.clientX || 0, sy = ev.clientY || 0, pid = ev.pointerId;
      let ly = sy, baseY = sy, active = false, timer = 0, dy = 0, startOrder = null;
      const setDy = () => {
        dy = Math.max(-220, Math.min(220, ly - baseY));
        el.style.setProperty('--pvl-dy', dy.toFixed(1) + 'px');
      };
      const toggleWin = (on) => {
        const m = on ? 'addEventListener' : 'removeEventListener';
        win[m]('pointermove', onMove, { capture: true });
        win[m]('pointerup', onUp, { capture: true });
        win[m]('pointercancel', onCancel, { capture: true });
      };
      const finish = (commit) => {
        if (timer) { clearTimeout(timer); timer = 0; }
        el.removeAttribute('data-pvl-arm');
        toggleWin(false);
        if (order.dragCancel === onCancel) order.dragCancel = null;
        if (!active) return;
        active = false;
        try { if (pid != null) el.releasePointerCapture?.(pid); } catch {}
        el.removeAttribute('data-pvl-drag');
        ui.deckEl?.removeAttribute('data-pvl-dragging');
        el.style.removeProperty('--pvl-dy');
        order.suppressClickUntil = Date.now() + 260;
        if (commit) {
          saveBlockOrder();
          applyBlockOrder();
        } else if (startOrder) {
          order.blockOrder = startOrder;
          applyBlockOrder();
        }
      };
      const onCancel = () => finish(false);
      const onUp = () => finish(true);
      function onMove(e) {
        ly = e.clientY || 0;
        if (!active) {
          if (Math.hypot((e.clientX || 0) - sx, ly - sy) > 6) finish(false);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        setDy();
        const visible = order.blockOrder.filter((k) => ui.blkMap[k] && !ui.blkMap[k].hidden);
        const ci = visible.indexOf(id);
        const er = el.getBoundingClientRect();
        if (ci < 0 || !er?.height) return;
        const mid = er.top + er.height / 2;
        const check = (k) => {
          const r = ui.blkMap[k]?.getBoundingClientRect?.();
          if (!r?.height) return '';
          return (k === visible[ci - 1] ? mid < r.top + r.height / 2 : mid > r.top + r.height / 2) ? k : '';
        };
        const swapId = (ci > 0 && check(visible[ci - 1])) || (ci < visible.length - 1 && check(visible[ci + 1]));
        if (!swapId) return;
        const nb = ui.blkMap[swapId];
        const origElTop = er.top - dy;
        const origNbTop = nb.getBoundingClientRect().top;
        const ia = order.blockOrder.indexOf(id), ib = order.blockOrder.indexOf(swapId);
        [order.blockOrder[ia], order.blockOrder[ib]] = [order.blockOrder[ib], order.blockOrder[ia]];
        applyBlockOrder();
        const shift = origNbTop - nb.getBoundingClientRect().top;
        baseY += el.getBoundingClientRect().top - dy - origElTop;
        setDy();
        if (Math.abs(shift) > 0.5 && motion() !== 'off' && motion() !== 'reduced') {
          nb.style.transition = 'none';
          nb.style.transform = `translate3d(0,${shift.toFixed(1)}px,0)`;
          void nb.offsetHeight;
          nb.style.transition = 'transform 200ms cubic-bezier(0.22,1,0.36,1)';
          nb.style.transform = '';
          setTimeout(() => { if (!nb.hasAttribute('data-pvl-drag')) nb.style.transition = ''; }, 220);
        }
      }
      el.setAttribute('data-pvl-arm', '1');
      order.dragCancel = onCancel;
      toggleWin(true);
      timer = setTimeout(() => {
        timer = 0;
        active = true;
        startOrder = order.blockOrder.slice();
        baseY = ly;
        dy = 0;
        el.removeAttribute('data-pvl-arm');
        el.setAttribute('data-pvl-drag', '1');
        ui.deckEl?.setAttribute('data-pvl-dragging', '1');
        el.style.setProperty('--pvl-dy', '0px');
        try { if (pid != null) el.setPointerCapture?.(pid); } catch {}
      }, 280);
    });
  }

  return { applyBlockOrder, bindBlockDrag };
}
