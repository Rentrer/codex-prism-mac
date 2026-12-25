/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotInteraction({
  events: { bindEvs, syncMascotDragRootAttr, applyMiniTransform, syncTower, rAF, markActivity, hop, gaze },
  stageDom: { setOptA, getEnt, isMiniEnt },
  towers: { entBounds, clampActorX, entCx, setCx, getTowerMembers, footYOf },
  motion: { syncDirectMotionDomAttr, snapCoord, applyActorTransform },
  miniBehavior: { crabHostCenter, scatterCrabsNear },
  renderer: { renderAllFrames },
  clips: { startClip, rstEnt, isActorSleepingPose, triggerPoke },
  physics: { trySnapOntoTower, detachWithGravitySettle, startEntityBallistic },
  stageState: { timers, power, prefs, pointerState },
  cast: { miniCrabs, activeMainActors },
  host: { hostEl, doc, win, isHostSleeping, isDocHidden, cleanups },
  numbers: { max, min, round, abs, clamp, nowMs, isFin, isFn },
  choreography: { recordInteraction, rb, canTriggerPair },
}) {
  const dragReleaseHooks = [];
  const releaseAllDrags = () => { for (const fn of dragReleaseHooks) try { fn(); } catch {} };
  pointerState.sbYield = false;
  const setSbYield = (next) => {
    const flag = !!next && !power.disposed;
    if (pointerState.sbYield === flag) return;
    pointerState.sbYield = flag;
    setOptA(hostEl, 'data-cp-mascot-sb-yield', pointerState.sbYield, '1');
    if (pointerState.sbYield) releaseAllDrags();
  };
  const isPtOverScrollBottom = (x, y) => {
    if (power.disposed || !hostEl || !isFin(x) || !isFin(y)) return false;
    if (!pointerState.sbYield && isFn(hostEl.getBoundingClientRect)) {
      try {
        const hr = hostEl.getBoundingClientRect();
        if (hr && hr.width > 0 && hr.height > 0 && (x < hr.left - 24 || x > hr.right + 24 || y < hr.top - 48 || y > hr.bottom + 24)) return false;
      } catch {}
    }
    const scope = hostEl.closest?.('[data-app-shell-active-page="true"],[data-app-shell-main-surface]') || doc;
    const btns = scope?.querySelectorAll?.('[data-scroll-to-bottom], [data-thread-scroll-to-bottom]');
    if (!btns?.length) return false;
    for (const b of btns) {
      if (!b || b.hidden || b.getAttribute?.('aria-hidden') === 'true') continue;
      try {
        const cs = win?.getComputedStyle?.(b);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none' || (isFin(parseFloat(cs.opacity)) && parseFloat(cs.opacity) <= 0.05))) continue;
        const br = b.getBoundingClientRect?.();
        if (br && br.width > 1 && br.height > 1 && x >= br.left - 4 && x <= br.right + 4 && y >= br.top - 4 && y <= br.bottom + 4) return true;
      } catch {}
    }
    return false;
  };
  pointerState.dragRafPending = false;
  pointerState.dragRafId = 0;
  pointerState.typeRaf = 0;
  const schedTypeRender = () => { if (!power.disposed && !pointerState.typeRaf) pointerState.typeRaf = rAF(() => { pointerState.typeRaf = 0; if (!power.disposed) renderAllFrames(); }); };
  const cAF =
    (win && isFn(win.cancelAnimationFrame) && win.cancelAnimationFrame.bind(win)) ||
    (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
  const scheduleDragRender = () => {
    if (pointerState.dragRafPending || power.disposed) return;
    pointerState.dragRafPending = true;
    pointerState.dragRafId = rAF((frameNow) => {
      pointerState.dragRafId = 0;
      pointerState.dragRafPending = false;
      if (!power.disposed) renderAllFrames(frameNow);
    });
  };

  // Feeding easter egg (right-click donut / Alt+click coffee)
  const feedActor = (actor, item = 'donut') => {
    if (!actor || isMiniEnt(actor) || power.disposed) return false;
    const now = nowMs();
    markActivity();
    actor.pokeCount = 0;
    actor.lastPokeAt = 0;
    if (actor.overridePose === 'sulk' || actor.overridePose === 'angry') {
      rstEnt(actor);
    }
    const pose = item === 'coffee' ? 'feedCoffee' : 'feedDonut';
    startClip(actor, pose, 2200, { sym: 'heart' });
    recordInteraction(pose, actor.id, now);
    renderAllFrames(now);
    return true;
  };

  // 统一主宠 + 迷你蟹指针拖拽绑定（主宠附带右键甜甜圈 & Alt+左键热咖啡投喂）
  const bindEntityPointer = (ent) => {
    const mini = isMiniEnt(ent), domNode = mini ? ent.canvas : ent.el, dragThreshold = mini ? 2.5 : 7;
    let downX = 0, downY = 0, startX = 0, startY = 0, cachedA = 0, cachedB = 680;
    let lastMoveT = 0, moved = false, petTimer = 0, petTriggered = false, pid = null, lastEv = null;
    let rubX, rubY, rubStart, axis, direction, reversals, nextRub = 0;
    const resetRub = () => { rubX = undefined; };
    const pet = (stroke = 0) => {
      markActivity();
      startClip(ent, 'pet', 1100, { sym: 'heart', param: stroke });
      rb('pet', ent.kind);
      renderAllFrames();
    };
    const onRub = (evt) => {
      if (evt.pointerType !== 'mouse' || evt.buttons || lastMoveT || ent.dragging ||
          power.disposed || power.parked || pointerState.sbYield || prefs.yieldMode === 'peek' ||
          isDocHidden() || isHostSleeping()) return resetRub();
      const now = nowMs(), x = evt.clientX, y = evt.clientY;
      if (now < nextRub) return;
      if (rubX === undefined || now - rubStart > 900) {
        rubX = x; rubY = y; axis = null;
        rubStart = now;
        direction = reversals = 0;
        return;
      }
      // Lock to the first deliberate stroke. Measure each reversal from its
      // extreme so diagonal jitter and slow, short samples do not count twice.
      if (!axis) {
        const dx = abs(x - rubX), dy = abs(y - rubY);
        if (max(dx, dy) < 6) return;
        axis = dy > dx ? 'y' : 'x';
      }
      const delta = axis === 'x' ? x - rubX : y - rubY;
      if (direction * delta > 0) { rubX = x; rubY = y; return; }
      if (abs(delta) < 6) return;
      if (direction) reversals++;
      direction = Math.sign(delta);
      rubX = x; rubY = y;
      if (reversals < 2) return;
      resetRub();
      nextRub = now + 1200;
      pet(axis === 'x' ? direction : 0);
    };
    const bad = (e) => pid != null && e?.pointerId != null && e.pointerId !== pid;
    const endP = (p) => {
      const id = pid ?? p;
      clearTimeout(petTimer);
      if (lastMoveT) { lastMoveT = 0; bindEvs(win, winEvs, false, true); }
      pid = lastEv = null;
      if (id != null) try { ent.el?.releasePointerCapture?.(id); } catch {}
    };
    const onDown = (evt) => {
      resetRub();
      if (prefs.yieldMode === 'peek' || pointerState.sbYield || evt.button !== 0 || (mini && !prefs.miniPileEnabled)) return;
      if (isPtOverScrollBottom(evt.clientX, evt.clientY)) { setSbYield(true); return; }
      evt.preventDefault(); evt.stopPropagation();
      if (!mini && evt.altKey) { feedActor(ent, 'coffee'); return; }
      if (lastMoveT) onEnd();
      const downNow = nowMs();
      pid = evt.pointerId ?? null; lastEv = null; lastMoveT = downNow;
      if (pid != null) try { ent.el.setPointerCapture?.(pid); } catch {}
      bindEvs(win, winEvs, true, true);
      if (ent.glideUntil && downNow < ent.glideUntil) {
        ent.glideSeq = (ent.glideSeq || 0) + 1; ent.glideUntil = 0;
        try {
          const er = ent.el?.getBoundingClientRect?.(), hr = hostEl?.getBoundingClientRect?.();
          if (er && hr && isFin(er.left) && isFin(hr.left) && ((isFin(er.width) && er.width > 0) || (isFin(er.right) && er.right > er.left))) {
            if (mini) setCx(ent, er.left - hr.left + 20);
            else ent.x = clampActorX(er.left - hr.left, false);
          }
        } catch {}
        for (const cid of mini ? [ent.id] : getTowerMembers(ent.id)) {
          const m = getEnt(cid);
          if (!m) continue;
          m.glideSeq = (m.glideSeq || 0) + 1; m.glideUntil = 0;
          if (m.el?.style) m.el.style.transition = '';
        }
        if (!mini) syncTower(ent);
      }
      if (!mini) ent.reboundNoBump = false;
      const b = entBounds(mini, 0, false);
      cachedA = b.lo; cachedB = b.hi; startX = mini ? entCx(ent) - 32 : ent.x;
      downX = evt.clientX; downY = evt.clientY;
      startY = ent.stackedOn ? footYOf(ent) : ent.y || 0;
      moved = petTriggered = false;
      if (!mini) {
        ent._wokeOnDown = isActorSleepingPose(ent, downNow);
        if (ent._wokeOnDown) ent.awakeUntil = downNow + 20000;
        if (power.dozing && !isHostSleeping() && !isDocHidden()) { power.dozing = false; power.dAt = 0; power.lastActivityAt = downNow; }
      }
      markActivity(); rstEnt(ent);
      if (!mini) {
        clearTimeout(petTimer);
        petTimer = setTimeout(() => { if (!moved && !power.disposed) { petTriggered = true; pet(); } }, 360);
      }
    };
    const onMove = (evt) => {
      if (!lastMoveT || evt === lastEv || bad(evt)) return;
      lastEv = evt;
      if (evt.buttons != null && !(evt.buttons & 1)) { onEnd(); return; }
      const dxTotal = evt.clientX - downX, dyTotal = evt.clientY - downY;
      let justStarted = false;
      if (!moved && Math.hypot(dxTotal, dyTotal) > dragThreshold) {
        moved = justStarted = true; clearTimeout(petTimer); detachWithGravitySettle(ent.id);
        if (!mini) { ent.sideEdgeSnap = false; ent.sidePushOriginX = null; ent.sideEdgeDirectUntil = 0; }
        ent.ballisticActive = false; ent.dragging = true;
        syncDirectMotionDomAttr(ent, domNode); syncMascotDragRootAttr();
      }
      if (!moved) return;
      evt.stopPropagation?.();
      const now = nowMs(), dt = max(4, now - lastMoveT), prevY = justStarted ? startY : (ent.y || 0), nextY = clamp(startY + dyTotal, -180, 0);
      const nextX = clamp(startX + dxTotal, cachedA, cachedB), prevX = justStarted ? startX : mini ? ent.px : ent.x;
      const vx = (ent.vx = ent.vx * 0.4 + ((nextX - prevX) / dt) * 9.6);
      ent.vy = ent.vy * 0.4 + ((nextY - prevY) / dt) * 9.6;
      ent.rot = clamp(-vx * 0.7, -14, 14);
      lastMoveT = now; ent.y = nextY;
      if (mini) { ent.px = nextX; ent.lastX = round(nextX); applyMiniTransform(ent, snapCoord(nextX, true), snapCoord(nextY, true), '39', ent.rot); }
      else { ent.x = nextX; applyActorTransform(ent, now); }
      justStarted ? renderAllFrames(now) : scheduleDragRender();
      if (!mini && !power.reducedMotion && ent.dragging && ent.y > -22) {
        const av = abs(vx);
        for (const other of activeMainActors()) {
          if (other === ent || other.dragging || other.stackedOn || other.y !== 0 || abs(ent.x - other.x) >= 38) continue;
          if (av >= 2.0 && canTriggerPair('dragBump', now, 750)) {
            const pushDir = vx >= 0 ? 1 : -1;
            startClip(other, 'wow', 750, { sym: 'bang', face: pushDir > 0 ? 'left' : 'right' });
            startEntityBallistic(other, pushDir * min(5.2, av * 0.58), -2.5);
            recordInteraction('dragBump', `${ent.id}->${other.id}`, now); scheduleDragRender(); break;
          } else if (av < 2.0 && canTriggerPair('dragPass', now, 1400)) {
            gaze(other, ent.x < other.x ? 'left' : 'right', 750, false, 'note'); hop(other, 'wave');
            recordInteraction('dragPass', `${ent.id}->${other.id}`, now); scheduleDragRender(); break;
          }
        }
        if (prefs.miniPileEnabled && ent.y > -16 && av > 1.4 && canTriggerPair('dragCrab', now, 800) && miniCrabs.some((mc) => !mc.act && !mc.stackedOn && abs(crabHostCenter(mc) - (ent.x + 48)) < 32)) {
          scatterCrabsNear(ent.x + 48); recordInteraction('crabScatter', ent.id, now); scheduleDragRender();
        }
      }
    };
    const onEnd = (evt) => {
      const isUp = evt?.type === 'pointerup';
      if ((!lastMoveT && (isUp || !ent.dragging)) || bad(evt)) return;
      const prevMoveT = lastMoveT, wasDrag = moved || (!isUp && ent.dragging);
      moved = ent.dragging = false;
      endP(evt?.pointerId);
      if (wasDrag) {
        if (!mini) ent._wokeOnDown = false;
        if (!isUp) {
          ent.ballisticActive = false; ent.vx = ent.vy = ent.rot = 0;
          syncMascotDragRootAttr(); syncDirectMotionDomAttr(ent, domNode);
          if (!power.disposed) startEntityBallistic(ent, 0, 0, { noSnap: true });
          return;
        }
        syncMascotDragRootAttr();
        const pNow = nowMs();
        if (pNow - prevMoveT > 35) ent.vx = ent.vy = 0;
        if (Math.hypot(ent.vx, ent.vy) < 4.5 && trySnapOntoTower(ent, pNow)) { syncDirectMotionDomAttr(ent, domNode); return; }
        if (!mini) { const w = Date.now(); ent.throws = w - ent.lastThrowAt > 8000 ? 1 : ent.throws + 1; ent.lastThrowAt = w; }
        const mul = mini ? 0.78 : 0.85;
        startEntityBallistic(ent, ent.vx * mul, ent.vy * mul); return;
      }
      if (!isUp) return;
      if (mini) { ent.bumpUntilTick = timers.tickIdx + 6; ent.passHopUntilTick = timers.tickIdx + 4; rb('mini_crabs'); renderAllFrames(); }
      else if (!petTriggered) triggerPoke(ent, true);
    };
    const winEvs = [['pointermove', onMove], ['pointerup', onEnd], ['pointercancel', onEnd]];
    dragReleaseHooks.push(onEnd);
    const onContextMenu = (evt) => { if (!mini && prefs.yieldMode !== 'peek') { evt.preventDefault(); evt.stopPropagation(); feedActor(ent, 'donut'); } };
    const ptrEvs = [['pointerdown', onDown], ...winEvs, ['lostpointercapture', onEnd]];
    if (!mini) ptrEvs.push(['contextmenu', onContextMenu], ['pointermove', onRub], ['pointerleave', resetRub], ['pointercancel', resetRub]);
    bindEvs(ent.el, ptrEvs, true);
    const unbind = () => {
      endP();
      const idx = dragReleaseHooks.indexOf(onEnd);
      if (idx >= 0) dragReleaseHooks.splice(idx, 1);
      bindEvs(ent.el, ptrEvs, false);
    };
    ent._pointerCleanup = unbind; cleanups.push(unbind);
  };

  return { releaseAllDrags, setSbYield, isPtOverScrollBottom, schedTypeRender, cAF, feedActor,
    bindEntityPointer };
}
