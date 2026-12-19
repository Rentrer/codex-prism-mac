/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotMotion({
  effects, rand, ticksIn, timers, behavior, power, actors, miniCrabs, activeMainIds, isWorkingActor,
  prefs, crewPose, perfStats, PEEK_Y, getEnt, allActiveEnts, syncMascotDragRootAttr, isStageResizing,
  snapRot, clampActorX, entCx, getStackDepth, getTowerRoot, footYOf, seqStep, crabSafeX, isLateNight,
  startEntityBallistic, max, min, round, abs, floor, random, sin, PI, nowMs, MINI_SPRITES,
  BLINK_SINGLE, BLINK_DOUBLE, miniBlinkFrame,
}) {
  const resolvePoseFor = (actor, now) => {
    if (actor.dragging) return 'dangle';
    if (prefs.yieldMode === 'peek') return 'peek';
    const st = seqStep(actor);
    if (st) return st.pose;
    if (actor.overridePose && now < actor.overrideUntil) return actor.overridePose;
    if (actor.overridePose && now >= actor.overrideUntil) {
      actor.overridePose = null;
      actor.overrideRot = 0;
      actor.mirror = false;
      actor.faceDir = null;
      actor.clipParam = null;
    }
    const isWorker = isWorkingActor(actor);
    const clickedAwake = now < (actor.awakeUntil || 0);
    if (prefs.hasError && isWorker) return 'angry';
    if (prefs.streaming) {
      if (prefs.workbench) return crewPose(actor.kind, isWorker);
      if (isWorker) return 'taskKeys';
      if (clickedAwake) return actor.pose || 'idle';
      return actor.kind === 'cat' || actor.kind === 'whale' ? 'loaf' : 'sleep';
    }
    if (power.dozing) return 'sleep';
    if (behavior.stroll?.actor === actor) return behavior.stroll.phase === 'weather' ? 'weather' : 'walk';
    if (!isWorker && !clickedAwake && (actor.kind === 'cat' || actor.kind === 'whale') && floor(now / 9000) % 2 === 1) return 'loaf';
    return actor.pose || 'idle';
  };

  const effectiveRot = (a, now) => {
    if (a.stackedOn && a.balRot && !a.dragging) return a.balRot;
    return now < a.overrideUntil && a.overrideRot ? a.overrideRot : a.rot;
  };

  const isEntDirectMotion = (ent) => {
    if (!ent) return false;
    const now = nowMs(), rz = isStageResizing();
    const chk = (e, ckY) => e.dragging || e.ballisticActive || e.leap || (e.sideEdgeSnap && rz) || (e.sideEdgeDirectUntil > 0 && now < e.sideEdgeDirectUntil) || (ckY && (e.y || 0) < -0.4);
    if (chk(ent, !ent.stackedOn)) return true;
    const root = ent.stackedOn ? getTowerRoot(ent.id) : null;
    return Boolean(root && root !== ent && chk(root, true));
  };

  const setDomFlag = (el, k, on, prop, a, b) => { if (on) el.setAttribute?.(k, '1'); else el.removeAttribute?.(k); el.style[prop] = on ? a : b; };
  const syncDirectMotionDomAttr = (ent, domEl) => {
    if (!domEl || !domEl.style) return false;
    const direct = isEntDirectMotion(ent), dragNow = !!(ent?.dragging);
    if (ent.lastDomDirect !== direct) { ent.lastDomDirect = direct; setDomFlag(domEl, 'data-direct', direct, 'transition', 'none', ''); }
    if (ent.lastDomDrag !== dragNow) { ent.lastDomDrag = dragNow; setDomFlag(domEl, 'data-dragging', dragNow, 'cursor', 'grabbing', 'grab'); }
    syncMascotDragRootAttr();
    return direct;
  };

  const snapCoord = (v, direct) => (direct ? round(v * 100) / 100 : round(v));

  const applyActorTransform = (actor, now = nowMs()) => {
    const el = actor.el;
    if (!el) return;
    let yPx = actor.y;
    if (actor.stackedOn) {
      const root = getTowerRoot(actor.id);
      const worldCx = entCx(root || actor);
      actor.x = clampActorX(worldCx - 48, false);
      yPx = footYOf(actor) + (prefs.yieldMode === 'leap' ? -prefs.leapOffsetY : prefs.yieldMode === 'peek' && !actor.dragging ? PEEK_Y : 0);
    } else if (prefs.yieldMode === 'leap' && !actor.dragging && actor.y === 0) {
      yPx -= prefs.leapOffsetY;
    } else if (prefs.yieldMode === 'peek' && !actor.dragging) {
      yPx += PEEK_Y;
    }
    const direct = syncDirectMotionDomAttr(actor, el), st = el.style;
    const s0 = actor.lastDomX == null && !direct && st;
    if (s0) s0.transition = 'none';
    const depth = actor.stackedOn ? getStackDepth(actor.id) : 0;
    // Keep a cancelled trip on its last subpixel instead of rounding it back.
    const tx = actor.lastDomX === actor.x ? actor.x : snapCoord(actor.x, direct || behavior.stroll?.actor === actor);
    const ty = snapCoord(yPx + (now < actor.nodUntil ? actor.nodY : 0), direct);
    const tz = prefs.yieldMode === 'peek' ? '8' : actor.dragging ? '38' : depth > 0 ? String(24 + depth * 2) : '24';
    if (actor.lastDomX !== tx || actor.lastDomY !== ty) {
      actor.lastDomX = tx; actor.lastDomY = ty;
      st.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      perfStats.domTransformWrites += 1;
    } else perfStats.domTransformSkips += 1;
    if (s0) { void el.offsetWidth; s0.transition = ''; }
    // 60fps GPU rot on inner canvas
    const nextRot = snapRot(effects.inspectState ? 0 : effectiveRot(actor, now));
    if (actor.lastDomRot !== nextRot) {
      actor.lastDomRot = nextRot; actor.lastRender.lastRot = nextRot;
      if (actor.canvas?.style) actor.canvas.style.transform = nextRot ? `rotate(${nextRot}deg)` : '';
      perfStats.domTransformWrites += 1;
    }
    if (actor.lastDomZ !== tz) { actor.lastDomZ = tz; st.zIndex = tz; }
  };

  // Idle micro-behaviors: blink, breath, twitch, snap, glance
  const updateIdleFx = (a, pose, now) => {
    // 眨眼计时在任何姿态下推进，仅在可眨眼姿态生效；减少动态时依旧保留
    if (timers.tickIdx >= a.nextBlinkTick) {
      a.blinkTick = timers.tickIdx;
      a.blinkDouble = random() < 0.15;
      a.nextBlinkTick = timers.tickIdx + ticksIn(2400, 6000) + (a.blinkDouble ? 5 : 3);
    }
    const bk = timers.tickIdx - a.blinkTick;
    const blinkSeq = a.blinkDouble ? BLINK_DOUBLE : BLINK_SINGLE;
    const fx = {
      blinkStage: bk >= 0 && bk < blinkSeq.length ? blinkSeq[bk] : null,
      breath: false,
      earTwitch: null,
      clawSnap: null,
      glance: 0,
    };
    const idleNow = pose === 'idle' && !a.seq && !a.dragging;
    if (power.reducedMotion || !idleNow) {
      // 非待机期间把到期的微动作顺延，避免回到待机瞬间扎堆触发
      if (timers.tickIdx >= a.nextBreathTick) a.nextBreathTick = timers.tickIdx + ticksIn(800, 1800);
      if (timers.tickIdx >= a.nextTwitchTick) a.nextTwitchTick = timers.tickIdx + ticksIn(1500, 4000);
      if (timers.tickIdx >= a.nextSnapTick) a.nextSnapTick = timers.tickIdx + ticksIn(1500, 4000);
      a.glanceDir = 0;
      if (now >= a.nextGlanceAt) a.nextGlanceAt = now + rand(1500, 4000);
      return fx;
    }
    // 呼吸：每 2.8~4.2s 下沉 1 格持续 2 拍
    if (timers.tickIdx >= a.nextBreathTick) {
      a.breathTick = timers.tickIdx;
      a.nextBreathTick = timers.tickIdx + ticksIn(2800, 4200);
    }
    const brk = timers.tickIdx - a.breathTick;
    fx.breath = brk >= 0 && brk < 2;
    if (a.kind === 'cat' || a.kind === 'dragon' || a.kind === 'whale') {
      // 耳尖抖动 / 龙角闪光 / 鲸尾拍浪：6~10s 一次，1~2 拍
      if (timers.tickIdx >= a.nextTwitchTick) {
        a.twitchTick = timers.tickIdx;
        a.twitchLen = random() < 0.5 ? 1 : 2;
        a.twitchSide = random() < 0.5 ? 'L' : 'R';
        a.nextTwitchTick = timers.tickIdx + ticksIn(6000, 10000);
      }
      const tk = timers.tickIdx - a.twitchTick;
      if (tk >= 0 && tk < a.twitchLen) fx.earTwitch = a.twitchSide;
    }
    if (a.kind === 'clawd' || a.kind === 'dragon' || a.kind === 'whale') {
      // 单钳开合 / 龙翼微振 / 鲸鳍轻摆：8~12s 一次，开-合-开-合 共 4 拍
      if (timers.tickIdx >= a.nextSnapTick) {
        a.snapTick = timers.tickIdx;
        a.snapSide = random() < 0.5 ? 'L' : 'R';
        a.nextSnapTick = timers.tickIdx + ticksIn(8000, 12000);
      }
      const sk = timers.tickIdx - a.snapTick;
      if (sk >= 0 && sk < 4 && sk % 2 === 0) fx.clawSnap = a.snapSide;
    }
    // 左顾右盼：随机方向 + 随机驻留，30% 概率回看另一侧
    if (!a.glanceDir && now >= a.nextGlanceAt) {
      a.glanceDir = random() < 0.5 ? -1 : 1;
      a.glanceUntil = now + rand(600, 1800);
      a.glanceSecond = random() < 0.3;
    }
    if (a.glanceDir && now >= a.glanceUntil) {
      if (a.glanceSecond) {
        a.glanceDir = -a.glanceDir;
        a.glanceUntil = now + rand(500, 1400);
        a.glanceSecond = false;
      } else {
        a.glanceDir = 0;
        a.nextGlanceAt = now + rand(4000, 9000);
      }
    }
    fx.glance = a.glanceDir;
    return fx;
  };

  const updateBalance = () => {
    for (const id of activeMainIds()) {
      const top = actors[id], base = top.stackedOn ? getEnt(top.stackedOn) : null;
      const target = base && !power.reducedMotion && base.prevCx != null ? max(-8, min(8, -(entCx(base) - base.prevCx) * 4)) : 0;
      top.balRot = abs(target) >= abs(top.balRot) ? target : top.balRot * 0.55 + target * 0.45;
      if (abs(top.balRot) < 0.4) top.balRot = 0;
    }
    for (const e of allActiveEnts()) e.prevCx = entCx(e);
  };
  const dozeSymFor = (a) => {
    const offNight = Number(a.phaseOff) || 0, offDay = (offNight * 2 + (a.kind === 'cat' ? 1 : a.kind === 'whale' ? 3 : 0)) % 18;
    if (isLateNight()) return power.reducedMotion ? 'sleepBubble0' : (timers.tickIdx + offNight) % 12 < 6 ? 'sleepBubble0' : 'sleepBubble1';
    if (power.reducedMotion) return 'dozeZ1';
    const ph = (timers.tickIdx + offDay) % 18;
    return ph < 4 ? 'dozeZ0' : ph < 8 ? 'dozeZ1' : ph < 12 ? 'dozeZ2' : null;
  };
  const crabRiding = () => prefs.miniPileEnabled && miniCrabs.some((mc) => mc.act && mc.act.type === 'ride' && timers.tickIdx >= mc.act.start);
  const miniActPose = (mc, baseSprite, anim) => {
    const act = mc.act;
    if (!act) return null;
    const t = timers.tickIdx - act.start;
    if (t < 0) return null;
    let k0 = t, segIdx = -1;
    for (let i = 0; i < act.segs.length; i++) {
      if (k0 < act.segs[i].ticks) { segIdx = i; break; }
      k0 -= act.segs[i].ticks;
    }
    if (segIdx < 0) { mc.act = null; return null; }
    const seg = act.segs[segIdx], k = (k0 + 1) / seg.ticks;
    const x = seg.x0 + (seg.x1 - seg.x0) * k, y = seg.y0 + (seg.y1 - seg.y0) * k - (seg.arc || 0) * sin(PI * k);
    if (act.abort && act.abort(segIdx)) {
      mc.px = mc.lastX = crabSafeX(x);
      const cy = round(y / 2) * 2;
      mc.y = cy < 0 ? cy : 0;
      mc.act = null;
      if (act.onAbort) act.onAbort();
      if (mc.y < 0) startEntityBallistic(mc, 0, 0, { noSnap: true });
      return null;
    }
    if (seg.x1 !== seg.x0) mc.mirror = seg.x1 < seg.x0;
    else if (seg.face) mc.mirror = seg.face < 0;
    const still = MINI_SPRITES[mc.id], blinking = timers.tickIdx - mc.blinkAt >= 0 && timers.tickIdx - mc.blinkAt < 2;
    let sprite;
    if (seg.sprite === 'walk') sprite = timers.tickIdx % 2 ? anim.walkB : still;
    else if (seg.sprite === 'trick') sprite = anim.trick;
    else if (seg.sprite === 'wave') sprite = power.reducedMotion || k0 % 4 < 2 ? anim.trick : still;
    else if (seg.sprite === 'sit') sprite = k0 >= 8 && k0 < 14 && k0 % 4 < 2 ? anim.trick : blinking ? miniBlinkFrame(still) : still;
    else sprite = blinking ? miniBlinkFrame(still) : still;
    return { x: round(x), y: round(y / 2) * 2, sprite: sprite || baseSprite, mirror: mc.mirror, hopPx: seg.hop && !power.reducedMotion && k0 % 4 < 2 ? -2 : 0 };
  };
  return { resolvePoseFor, effectiveRot, syncDirectMotionDomAttr, snapCoord, applyActorTransform, updateIdleFx,
    updateBalance, dozeSymFor, crabRiding, miniActPose };
}
