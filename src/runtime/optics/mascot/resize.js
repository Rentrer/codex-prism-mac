/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotResize({
  hostEl, doc, win, power, pendingTimers, later, activeMainActors, prefs, perfStats, PEEK_Y,
  MINI_PEEK_Y, getEnt, isMiniEnt, syncStageDpr, cleanups, regEvs, RESIZE_ATTR, readStageWidth,
  entBounds, entCx, findDirectRider, getStackDepth, getTowerMembers, footYOf, enforceGroundSeparation,
  syncDirectMotionDomAttr, snapCoord, applyActorTransform, renderAllFrames, startEntityBallistic, max,
  min, round, abs, clamp, isFin, isFn, hasOwn, nowMs, layout,
}) {
  const initHostW = hostEl.clientWidth;
  layout.hasMeasuredHostWidth = typeof initHostW === 'number' && initHostW > 0;
  layout.cachedHostWidth = layout.hasMeasuredHostWidth ? initHostW : 0;
  const isMockHostWidth = hasOwn(hostEl, 'clientWidth');
  let pdOn = false;
  layout.reboundTm = null;
  layout.resizeRaf = 0;
  let pendPrevW = 0;
  let pendNextW = 0;
  const isStageResizing = () =>
    Boolean(pdOn || (doc?.documentElement && doc.documentElement.getAttribute?.(RESIZE_ATTR) === '1'));
  const snapRot = (deg) => {
    const v = Number(deg) || 0;
    return abs(v) < 0.05 ? 0 : round(v * 100) / 100;
  };
  const applyMiniTransform = (mc, tx, ty, tz, rot = 0) => {
    const dom = mc.canvas || mc.el;
    if (!dom || !dom.style) return;
    const nextRot = snapRot(rot);
    if (mc.lastDomX !== tx || mc.lastDomY !== ty || mc.lastDomRot !== nextRot) {
      mc.lastDomX = tx;
      mc.lastDomY = ty;
      mc.lastDomRot = nextRot;
      dom.style.transform = nextRot
        ? `translate3d(${tx}px, ${ty}px, 0) rotate(${nextRot}deg)`
        : `translate3d(${tx}px, ${ty}px, 0)`;
      perfStats.domTransformWrites += 1;
    } else {
      perfStats.domTransformSkips += 1;
    }
    if (tz != null && mc.lastDomZ !== tz) {
      mc.lastDomZ = tz;
      dom.style.zIndex = tz;
    }
  };
  const clearReboundTm = () => { if (layout.reboundTm) { clearTimeout(layout.reboundTm); pendingTimers.delete(layout.reboundTm); layout.reboundTm = null; } };
  const onPd = () => { pdOn = true; }, onPu = () => { pdOn = false; }, pOpt = { capture: true, passive: true };
  regEvs(win, [['pointerdown', onPd, pOpt], ['pointerup', onPu, pOpt], ['pointercancel', onPu, pOpt], ['blur', onPu]]);
  cleanups.push(() => {
    clearReboundTm();
    if (layout.resizeRaf) { try { win?.cancelAnimationFrame?.(layout.resizeRaf); } catch {} layout.resizeRaf = 0; }
  });
  const maxXFor = (w) => entBounds(false, w).hi;
  const miniZ = (m) => (prefs.yieldMode === 'peek' ? '8' : m.dragging ? '39' : m.stackedOn ? String(25 + getStackDepth(m.id) * 2) : '25');
  const syncMiniNode = (m, rawX, rawY, rot = 0) => {
    const dom = m.canvas || m.el;
    if (!dom) return;
    const d = syncDirectMotionDomAttr(m, dom), tx = snapCoord(rawX, d), ty = snapCoord(rawY, d);
    if (m.stackedOn) { m.px = tx; m.lastX = round(tx); }
    applyMiniTransform(m, tx, ty, miniZ(m), rot);
  };
  const syncTower = (a, now = nowMs()) => {
    if (isMiniEnt(a)) syncMiniNode(a, isFin(a.px) ? a.px : a.x, (a.y || 0) + (prefs.yieldMode === 'peek' && !a.dragging ? MINI_PEEK_Y : 0), a.dragging || a.ballisticActive ? a.rot : 0);
    else applyActorTransform(a, now);
    for (const cid of getTowerMembers(a.id)) {
      if (cid === a.id) continue;
      const r = getEnt(cid);
      if (!r) continue;
      if (isMiniEnt(r)) syncMiniNode(r, entCx(a) - 32, footYOf(r) + (prefs.yieldMode === 'peek' && !r.dragging ? PEEK_Y : 0));
      else applyActorTransform(r, now);
    }
  };
  const freeMain = (a) => !!(a?.el && !a.dragging && !a.stackedOn);
  const applyReboundGlide = (a) => {
    if (power.reducedMotion) return;
    const now = nowMs();
    for (const cid of getTowerMembers(a.id)) {
      const ent = getEnt(cid);
      if (ent?.el?.style) {
        const seq = (ent.glideSeq = (ent.glideSeq || 0) + 1);
        ent.glideUntil = now + 320;
        ent.el.style.transition = 'transform 320ms cubic-bezier(.22,1,.36,1)';
        later(340, () => {
          if (!power.disposed && ent.glideSeq === seq && ent.el?.style && !ent.lastDomDirect && ent.el.style.transition.includes('320ms')) {
            ent.el.style.transition = '';
            ent.glideUntil = 0;
          }
        });
      }
    }
  };
  const launchRebound = (a, targetCapX) => {
    if (power.disposed || !freeMain(a) || !a.sideEdgeSnap || a.sidePushOriginX == null) return;
    const ox = a.sidePushOriginX;
    const { lo: minAx, hi: fm } = entBounds(false, max(readStageWidth(), layout.cachedHostWidth));
    const tx = max(minAx, min(ox, targetCapX, fm));
    const dist = tx - a.x;
    a.sideEdgeSnap = false; a.sidePushOriginX = null; a.sideEdgeOffset = 0; a.sideEdgeDirectUntil = 0;
    if (dist >= 28 && !power.reducedMotion && !findDirectRider(a.id)) {
      const vy0 = -clamp(4.4 + dist / 220, 4.6, 8.2);
      let svy = vy0, sy = 0, sb = 0, sGain = 0, sMul = 1;
      for (let t = 0; t < 160; t++) {
        svy = (svy + 0.44) * 0.988; sMul *= 0.988; sy += svy; sGain += sMul;
        if (sy >= 0) {
          sy = 0;
          if (abs(svy) > 2.4 && sb < 2) { svy *= -0.36; sMul *= 0.82; sb += 1; } else break;
        }
      }
      startEntityBallistic(a, dist / max(1, sGain), vy0, { noSnap: true, reboundTargetX: tx, reboundNoBump: true });
      renderAllFrames();
    } else if (tx > a.x + 1) { a.x = tx; syncTower(a); applyReboundGlide(a); }
    else syncTower(a);
  };
  const planReboundTargets = () => {
    const { lo: minAx, hi: maxAx } = entBounds(false, max(readStageWidth(), layout.cachedHostWidth));
    let capX = maxAx;
    return activeMainActors()
      .filter((a) => freeMain(a) && a.sideEdgeSnap && a.sidePushOriginX != null)
      .sort((u, v) => v.sidePushOriginX - u.sidePushOriginX)
      .map((a) => { const tx = clamp(capX, minAx, a.sidePushOriginX); capX = max(minAx, tx - 56); return { a, tx }; });
  };
  const scheduleRebound = () => {
    clearReboundTm();
    layout.reboundTm = later(120, () => {
      layout.reboundTm = null;
      if (!isStageResizing()) planReboundTargets().forEach(({ a, tx }, idx) => (idx ? later(55 * idx, () => launchRebound(a, tx)) : launchRebound(a, tx)));
    });
  };
  const onStageResizeReleased = () => {
    if (power.disposed || isStageResizing()) return;
    const plan = planReboundTargets();
    if (!plan.length) return;
    if (plan.some(({ a, tx }) => tx > a.x + 2)) scheduleRebound();
    else plan.forEach(({ a }) => { a.sideEdgeDirectUntil = 0; syncDirectMotionDomAttr(a, a.el); });
  };
  const handleStageWidthResize = (prevW, nw) => {
    if (power.disposed || !isFin(nw) || nw <= 0 || nw === prevW) return;
    const now = nowMs(), { lo: minAx, hi: nextMaxX } = entBounds(false, nw), mains = activeMainActors(), resizingNow = isStageResizing();
    if (nw < prevW) {
      clearReboundTm();
      if (!mains.some((a) => freeMain(a) && a.x >= nextMaxX - 96)) return;
      const beforeX = mains.map((a) => (a ? a.x : 0)), order = mains.map((_, i) => i).sort((i, j) => beforeX[j] - beforeX[i]);
      let capX = nextMaxX;
      for (const i of order) {
        const a = mains[i];
        if (!freeMain(a)) continue;
        if (a.x > capX) { a.x = capX; capX = max(minAx, capX - 1); } else capX = clamp(a.x - 1, minAx, capX);
      }
      enforceGroundSeparation();
      for (let i = 0; i < mains.length; i++) {
        const a = mains[i];
        if (!freeMain(a)) continue;
        if (a.x < beforeX[i] - 0.5 || a.x >= nextMaxX - 4) {
          if (a.sidePushOriginX == null) a.sidePushOriginX = beforeX[i];
          a.sideEdgeSnap = true; a.sideEdgeOffset = max(0, nextMaxX - a.x);
          a.sideEdgeDirectUntil = now + (resizingNow ? 220 : 180); syncTower(a, now);
        }
      }
      return;
    }
    if (!mains.some((a) => freeMain(a) && a.sideEdgeSnap && a.sidePushOriginX != null)) return;
    let needReb = false;
    const prevMaxX = maxXFor(prevW);
    for (const a of mains) {
      if (!freeMain(a) || !a.sideEdgeSnap || a.sidePushOriginX == null) continue;
      const off = a.sideEdgeOffset || 0;
      if (!layout.reboundTm && a.x < prevMaxX - off - 64) { a.sideEdgeSnap = false; a.sidePushOriginX = null; continue; }
      const tx = clamp(nextMaxX - off, minAx, a.sidePushOriginX);
      if (resizingNow) {
        clearReboundTm();
        a.sideEdgeDirectUntil = now + 220; a.x = tx; syncTower(a, now);
        if (tx >= a.sidePushOriginX - 1) { a.sideEdgeSnap = false; a.sidePushOriginX = null; a.sideEdgeOffset = 0; }
      } else needReb = true;
    }
    if (needReb) scheduleRebound();
  };
  const schedStageResize = (prevW, nw) => {
    if (!pendPrevW) pendPrevW = prevW;
    pendNextW = nw;
    if (layout.resizeRaf) return;
    const flush = () => {
      if (power.disposed) return;
      layout.resizeRaf = 0;
      const p = pendPrevW, n = pendNextW;
      pendPrevW = pendNextW = 0;
      handleStageWidthResize(p, n);
    };
    if (win && isFn(win.requestAnimationFrame)) layout.resizeRaf = win.requestAnimationFrame(flush);
    else flush();
  };
  if (!isMockHostWidth && typeof ResizeObserver === 'function' && hostEl?.nodeType === 1) {
    try {
      const hostRo = new ResizeObserver((entries) => {
        if (power.disposed) return;
        const lastEntry = entries?.length ? entries[entries.length - 1] : null;
        const cr = lastEntry?.contentRect;
        // 仅读取 contentRect.width，杜绝折叠/空帧回退读 hostEl.clientWidth 触发同步回流
        const nw = cr && typeof cr.width === 'number' ? round(cr.width) : 0;
        const dprChanged = syncStageDpr();
        if (nw > 0) {
          const prevW = layout.cachedHostWidth || 720;
          layout.hasMeasuredHostWidth = true;
          layout.cachedHostWidth = nw;
          if (nw !== prevW) schedStageResize(prevW, nw);
        }
        if (dprChanged) renderAllFrames();
      });
      hostRo.observe(hostEl);
      cleanups.push(() => hostRo.disconnect());
    } catch {}
  }
  return { isMockHostWidth, isStageResizing, snapRot, applyMiniTransform, miniZ, syncTower,
    onStageResizeReleased };
}
