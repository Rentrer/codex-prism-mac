/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotRender({
  sprites: {
    PALETTES, RIM_PALS, HABITAT_LIGHT_KIND, MINI_SPRITES, MINI_ANIM_FRAMES, computeLayersFrameIdx,
    renderPixelLayers, buildClipLayers, miniBlinkFrame, stepMiniCrabCorridor, evalChromaColorAt,
  },
  animation: {
    ticksIn, dutyPoses, beatOffset, chromaSparks, spawnChromaBurst, syncMascotDragRootAttr,
    applyMiniTransform, miniZ,
  },
  actions: { startClip, rstEnt, startEntityBallistic },
  stageDom: {
    OX, OY, PEEK_Y, MINI_PEEK_Y, miniGroupEl, syncMiniDom, fxCanvas, releaseFxCanvas, resolveHabitatMode,
    isLightTheme, resolveHabitatToneKey, evalActorHabLight, setOptA, renderHabitatProp, reclaimStageVram,
    restoreStageVram, getEnt, maxTowerDepthAllowed, syncStageDpr,
  },
  towers: {
    readStageWidth, entBounds, entCx, setCx, findDirectRider, getTowerRoot, getTowerMembers, footYOf,
    syncStack, enforceGroundSeparation,
  },
  motion: {
    resolvePoseFor, syncDirectMotionDomAttr, snapCoord, applyActorTransform, updateIdleFx, dozeSymFor,
    crabRiding, miniActPose,
  },
  stageState: { effects, timers, behavior, power, prefs, rim, perfStats },
  cast: { actors, miniCrabs, activeMainIds, activeMainActors },
  host: { isVramSleepState },
  numbers: { max, min, round, abs, floor, sin, PI, clamp, nowMs, PX, TICK },
  choreography: { playSeq, seqStep, recordInteraction },
}) {
  // Stage prism sparkles (0x0 reclaim when idle)
  const stepAndPaintChromaFx = () => {
    if (!chromaSparks.length) {
      if (!effects.fxCanvasCleared || fxCanvas.width || fxCanvas.height) releaseFxCanvas();
      return;
    }
    effects.fxCanvasCleared = false;
    const wCss = max(240, readStageWidth());
    const hCss = 160;
    const tw = round(wCss * effects.dpr);
    const th = round(hCss * effects.dpr);
    if (fxCanvas.style?.display === 'none') fxCanvas.style.display = '';
    if (fxCanvas.width !== tw || fxCanvas.height !== th) {
      fxCanvas.width = tw;
      fxCanvas.height = th;
      if (fxCanvas.style) { fxCanvas.style.width = `${wCss}px`; fxCanvas.style.height = `${hCss}px`; }
    }
    const ctx = fxCanvas._ctx || (fxCanvas._ctx = fxCanvas.getContext('2d'));
    if (!ctx) { chromaSparks.length = 0; releaseFxCanvas(); return; }
    ctx.setTransform(effects.dpr, 0, 0, effects.dpr, 0, 0);
    ctx.clearRect(0, 0, wCss, hCss);
    ctx.imageSmoothingEnabled = false;
    for (let i = chromaSparks.length - 1; i >= 0; i--) {
      const sp = chromaSparks[i];
      sp.life += 1;
      if (sp.life > sp.maxLife) { chromaSparks.splice(i, 1); continue; }
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.vy += 0.28;
      ctx.fillStyle = sp.life % 3 === 1 ? '#FFFFFF' : sp.color;
      ctx.fillRect(round(sp.x / PX) * PX, round((hCss - 8 + sp.y) / PX) * PX, sp.size, sp.size);
    }
    if (!chromaSparks.length) releaseFxCanvas();
  };

  let lastChromaStepTick = -1;
  const evalRimQ = (a) => {
    if (!rim.on || !a) return [0, 0];
    const dx = entCx(a) - rim.x, fy = a.stackedOn ? footYOf(a) : (a.y || 0);
    const lv = round(rim.s * max(0, 1 - abs(dx) / 240) * max(0, 1 - abs(fy) / 48) * 5);
    return [lv, lv > 0 ? clamp(round(-dx / 75), -2, 2) : 0];
  };
  const renderAllFrames = (now = nowMs(), walker = null) => {
    if (isVramSleepState()) { reclaimStageVram(); return; }
    restoreStageVram();
    syncStageDpr();
    renderHabitatProp(false);
    const curHabMode = resolveHabitatMode(false);
    const habLk = HABITAT_LIGHT_KIND[curHabMode] || '';
    const eSig = habLk ? `${curHabMode}|${readStageWidth()}|${isLightTheme() ? 1 : 0}|${resolveHabitatToneKey(habLk, !isLightTheme())}` : curHabMode;
    if (prefs.prismaticCoat && !power.reducedMotion && !power.dozing && lastChromaStepTick !== timers.tickIdx) {
      lastChromaStepTick = timers.tickIdx;
      if (timers.tickIdx % 3 === 0) effects.chromaPhase = (effects.chromaPhase + 1 / 12) % 1;
    }
    const mains = activeMainActors();
    const hasStack = mains.some((e) => e.stackedOn) || (prefs.miniPileEnabled && miniCrabs.some((e) => e.stackedOn));
    if (hasStack) syncStack();
    let movedAny = false;

    for (const id of activeMainIds()) {
      const a = actors[id];
      if (!a || !a.canvas || (walker && walker !== a)) continue;
      if (a.typeWriteUntil > 0 && timers.tickIdx !== a.typeWriteTick) {
        const twRem = a.typeWriteUntil - now;
        a.typeWriteUntil = 0;
        if (twRem > 0 && !power.reducedMotion && !power.dozing && !a.dragging && !a.stackedOn && !(a.overridePose && now < a.overrideUntil)) {
          startClip(a, 'write', twRem, { face: 'left', sym: 'note' });
        }
      }
      if (!a.dragging && !a.ballisticActive && !a.leap && !a.stackedOn && a.y < -0.4) startEntityBallistic(a, 0, 0, { noSnap: true });
      let pose = resolvePoseFor(a, now);
      const st = seqStep(a);

      // Idle patrol step (carries stacked riders)
      if (pose === 'walk' && !a.dragging && !a.stackedOn && !a.leap && now < a.overrideUntil && !power.reducedMotion && a.walkStepTick !== timers.tickIdx) {
        a.walkStepTick = timers.tickIdx; movedAny = true;
        const { lo, hi } = entBounds(false);
        const stepPx = now < a.passBoostUntil ? 1.4 * 1.55 : 1.4;
        if (a.x > hi) { a.patrolDir = -1; a.x = max(lo, a.x - stepPx); }
        else if ((a.x = clamp(a.x + a.patrolDir * stepPx, lo, hi)) <= lo + 2 || a.x >= hi - 2) a.patrolDir *= -1;
        if (hasStack) syncStack();
      }

      // 自动搭便车超时后轻巧侧跳落地
      if (a.stackedOn && a.perchUntil > 0 && now >= a.perchUntil && !a.dragging) {
        a.perchUntil = 0;
        const prevY = footYOf(a);
        const jumpDir = a.kind === 'cat' ? 1 : -1;
        a.stackedOn = null;
        rstEnt(a, { keepFly: true });
        a.y = prevY;
        startEntityBallistic(a, jumpDir * 2.8, -3.6, { noSnap: true });
      }

      // 主动抛物线撑跳越过 / 搭便车跃上（Leapfrog / AutoPerch，峰值 ~26px）
      if (a.leap && !a.dragging) {
        const lp = a.leap;
        const k = min(1, (timers.tickIdx - lp.startTick + 1) / max(1, lp.ticks));
        const cx = lp.cx0 + (lp.cx1 - lp.cx0) * k;
        setCx(a, cx);
        a.y = -round(lp.peak * sin(PI * k));
        pose = k < 1 ? 'spinHop' : 'idle';
        if (k >= 1) {
          a.leap = null;
          a.y = 0;
          if (lp.landOnto) {
            const holder = getEnt(lp.landOnto);
            if (holder && !holder.dragging && getTowerMembers(holder.id).length < maxTowerDepthAllowed()) {
              a.stackedOn = holder.id;
              a.perchUntil = now + 7600;
              a.sym = 'heart';
              a.symUntil = now + 1000;
              playSeq(a, [['happy', 1, 2, -1, 0]]);
              syncStack();
            } else {
              playSeq(a, [['idle', 1, 2, -1, 0]]);
              enforceGroundSeparation();
            }
          } else {
            playSeq(a, [['idle', 1, 2, -1, 0]]);
            enforceGroundSeparation();
          }
        }
        syncStack();
      }

      // 叠叠乐上层失衡：张钳/张爪
      if (a.stackedOn && pose === 'idle' && abs(a.balRot) > 1.5) pose = 'balance';

      const sym = effects.inspectState ? effects.inspectState.sym || null : a.sym && now < a.symUntil ? a.sym : power.dozing && pose === 'sleep' ? dozeSymFor(a) : pose === 'sleep' || pose === 'loaf' ? (timers.tickIdx % 8 < 4 ? 'z1' : 'z2') : pose === 'angry' ? 'vein' : null;
      const onDuty = prefs.streaming && prefs.workbench && !effects.inspectState && dutyPoses.has(pose);
      const workPose = onDuty ? pose : '';
      if (a.workPose !== workPose) {
        a.workPose = workPose;
        setOptA(a.el, 'data-work-pose', !!workPose, workPose);
      }
      // Stagger slower props on the shared 100 ms clock. Typing stays brisk.
      const writing = pose === 'write' && a.overridePose === 'write';
      const toolTick = writing ? timers.tickIdx - a.clipStartTick : timers.tickIdx;
      const localTick = effects.inspectState ? effects.inspectState.tick
        : pose === 'write' || pose === 'taskKeys' ? (prefs.streamTier >= 3 ? toolTick : floor(toolTick / 2))
        : onDuty ? floor((timers.tickIdx + beatOffset[a.kind]) / (prefs.workbench === 'approval' ? 6 : 3)) : timers.tickIdx;
      const fx = updateIdleFx(a, pose, now);
      a.lastFx = fx;
      const hasRider = Boolean(findDirectRider(id));
      const effectivePose = effects.inspectState ? effects.inspectState.pose : hasRider && pose === 'idle' ? 'squash' : pose;
      const sulkJitter = effectivePose === 'sulk' && !power.reducedMotion && !effects.inspectState ? (timers.tickIdx % 4 < 2 ? 0 : -PX) : 0;
      const liftPx = st?.lift && !power.reducedMotion ? st.lift * PX : 0;
      const nodOffset = sulkJitter + liftPx;
      let sqW = effects.inspectState ? effects.inspectState.sqW : st ? st.sqW : 0;
      let sqH = effects.inspectState ? effects.inspectState.sqH : st ? st.sqH : 0;
      if (!effects.inspectState && !st && hasRider && pose !== 'idle') sqH = -1;
      a.lastSq = { w: sqW, h: sqH };
      const ftk = timers.tickIdx - a.forceTwitchStart;
      const forcedTwitch = ftk >= 0 && ftk < 4 && ftk !== 2 ? a.forceTwitchSide : null;

      const crystalActive = id === 'clawd' && prefs.orchestrator && !hasRider && !crabRiding();
      const cBob = !power.reducedMotion && floor(timers.tickIdx / 6) % 2 === 1;
      const noSh = a.dragging || a.y < -2 || !!a.stackedOn;
      const blinkStage = effects.inspectState ? null : fx.blinkStage;
      const breath = effects.inspectState ? false : fx.breath;
      const earTwitch = effects.inspectState ? null : forcedTwitch || fx.earTwitch;
      const clawSnap = effects.inspectState ? null : fx.clawSnap;
      const eyeScan = effects.inspectState ? 0 : a.eyeScan || fx.glance;
      const isChromaCat = a.kind === 'cat' && prefs.prismaticCoat;
      const phaseBucket = isChromaCat ? round(effects.chromaPhase * 12) : 0;
      const earSparkPhase = isChromaCat ? floor(timers.tickIdx / 2) % 10 : -1;
      const flip = effects.inspectState ? effects.inspectState.mirror : behavior.stroll?.actor !== a && !!a.mirror;
      const snappedTy = round(Number(nodOffset || 0) / PX) * PX;
      const rc = a.lastRender, cw = a.canvas.width, ch = a.canvas.height;
      const dressed=prefs.winter && prefs.winterPets.includes(a.kind);
      const ek = !effects.inspectState && !st && !a.dragging && !a.ballisticActive && !a.leap && !(a.y < -3) && (effectivePose === 'idle' || effectivePose === 'sleep' || effectivePose === 'loaf')
        ? [effectivePose, effectivePose === 'idle' ? (a.kind === 'clawd' || power.reducedMotion ? 0 : floor(localTick / 3) & 1) : effectivePose === 'loaf' && a.kind === 'cat' ? (floor(localTick / 4) & 1) : 0, sym, blinkStage, breath, earTwitch, clawSnap, eyeScan, crystalActive && (cBob ? 2 : 1), noSh, flip, hasRider, isChromaCat && `${phaseBucket}_${earSparkPhase}`, effects.rimSig, eSig, round(a.x), round(a.stackedOn ? footYOf(a) : (a.y || 0)), dressed ? 1 : 0].join('|')
        : null;
      if (ek && rc.poseKey === effectivePose && rc.ek === ek && rc.cw === cw && rc.ch === ch) {
        perfStats.canvasSkips += 1; perfStats.evalSkips += 1; continue;
      }
      const trip = behavior.stroll?.actor === a ? behavior.stroll : null;
      const layers = buildClipLayers(a.kind, effectivePose, localTick, {
        weather: trip?.weather,
        clipTick: trip?.phase === 'weather' ? round((now - trip.reactionAt) * 2 / TICK) / 2
          : effects.inspectState || onDuty ? localTick : max(0, timers.tickIdx - a.clipStartTick),
        clipTicks: !effects.inspectState && effectivePose === a.overridePose ? a.clipTicks : undefined,
        sym, blinkStage, breath, earTwitch, clawSnap,
        clipParam: a.clipParam, reduced: power.reducedMotion,
        crystal: crystalActive, crystalBob: cBob, eyeScan, noShadow: noSh,
        winter: dressed,
        stride: trip && trip.phase !== 'weather' ? floor(abs(a.x - trip.start) / (a.kind === 'whale' ? 7 : 5)) : undefined,
        strollPhase: trip?.phase,
        dir: trip ? (trip.dir < 0 ? 'left' : 'right') : a.faceDir || (a.vx < 0 || a.patrolDir < 0 ? 'left' : 'right'),
      });

      if (isChromaCat && !power.reducedMotion && (a.dragging || a.leap || a.y < -3 || st?.lift || (effectivePose === 'walk' && now < a.overrideUntil))) spawnChromaBurst(entCx(a), footYOf(a) - 6, 1, true);

      const rulerOn = !!(effects.inspectState?.ruler);
      const [bLv, bDir] = effects.inspectState ? [0, 0] : evalRimQ(a);
      const hL = effects.inspectState ? null : a.dragging || a.ballisticActive ? (a._habL || null) : evalActorHabLight(a, curHabMode, true);
      const hLv = hL ? hL.lv : 0, hDir = hL ? hL.dir : 0, hTone = hL ? hL.tone : 'amber', hDark = hL ? hL.dark : true;
      const tintState = `${a.kind}:${crystalActive ? 1 : 0}:${rulerOn ? 1 : 0}:${isChromaCat ? `p${phaseBucket}_${earSparkPhase}` : '0'}${bLv ? `:r${bLv}_${bDir}_${rim.t}_${rim.d ? 1 : 0}` : ''}${hLv ? `:h${hLv}_${hDir}_${hTone}_${hDark ? 1 : 0}` : ''}`;
      const frameIdx = computeLayersFrameIdx(layers);
      rc.ek = ek;
      if (rc.poseKey === effectivePose && rc.frameIdx === frameIdx && rc.flip === flip && rc.tintState === tintState && rc.tyPx === snappedTy && rc.sqW === sqW && rc.sqH === sqH && rc.cw === cw && rc.ch === ch) {
        perfStats.canvasSkips += 1;
      } else {
        Object.assign(rc, { poseKey: effectivePose, frameIdx, flip, tintState, tyPx: snappedTy, sqW, sqH, cw, ch });
        const colorResolver = isChromaCat
          ? (ch, gx, gy, pal) => (ch === '#' ? evalChromaColorAt(gx, gy, effects.chromaPhase, false) : ch === 's' ? evalChromaColorAt(gx, gy, effects.chromaPhase, true) : pal[ch])
          : null;
        const overlayPainter =
          rulerOn || (isChromaCat && (earSparkPhase < 3 || (earSparkPhase >= 5 && earSparkPhase < 8)))
            ? (c2, oxG, oyG, pxS) => {
                if (isChromaCat && (earSparkPhase < 3 || (earSparkPhase >= 5 && earSparkPhase < 8))) {
                  const leftEar = earSparkPhase < 3, sx = (oxG + (leftEar ? 2 : 13)) * pxS, sy = (oyG - 3) * pxS;
                  c2.fillStyle = '#FFFFFF';
                  c2.fillRect(sx, sy, pxS, pxS);
                  if (earSparkPhase === 1 || earSparkPhase === 6) {
                    c2.fillRect(sx - pxS, sy, pxS, pxS); c2.fillRect(sx + pxS, sy, pxS, pxS);
                    c2.fillRect(sx, sy - pxS, pxS, pxS); c2.fillRect(sx, sy + pxS, pxS, pxS);
                  }
                }
                if (rulerOn) { c2.fillStyle = 'rgba(234,67,53,0.92)'; c2.fillRect(0, (oyG + 10) * pxS - 1, (oxG + 20) * pxS, 1); }
              }
            : null;
        const rimPainter = bLv > 0 || hLv > 0
          ? (c2, cw, oxG, oyG, pxS) => {
              if (typeof c2.createRadialGradient !== 'function') return;
              const by = (oyG + 10) * pxS;
              c2.save();
              c2.globalCompositeOperation = 'source-atop';
              const paintG = (gx, gy, r, rx, ry, rw, rh, c0, a0, c1, a1, st1) => {
                const g = c2.createRadialGradient(gx, gy, 0, gx, gy, r);
                g.addColorStop(0, `rgba(${c0},${a0.toFixed(3)})`);
                if (c1) g.addColorStop(st1, `rgba(${c1},${a1.toFixed(3)})`);
                g.addColorStop(1, `rgba(${c1 || c0},0)`);
                c2.fillStyle = g; c2.fillRect(rx, max(0, ry), rw, rh);
              };
              if (bLv > 0) {
                const p = RIM_PALS[rim.t] || RIM_PALS.default, o = rim.d ? 0 : 2, lv = (bLv / 5) * (rim.d ? 1 : 0.65), gx = (oxG + 8) * pxS + bDir * 9;
                paintG(gx, by + 2, 34, 0, by - 30, cw, 30, p[o], 0.36 * lv, p[o + 1], 0.16 * lv, 0.5);
                paintG(gx, by, 26, 0, by - pxS, cw, pxS, p[o], 0.3 * lv);
              }
              if (hLv > 0) {
                const p = RIM_PALS[hTone] || RIM_PALS.amber, o = hDark ? 0 : 2, lv = (hLv / 10) * (bLv > 0 ? 0.85 : 1);
                const topY = (oyG - 2) * pxS, bodyH = 12 * pxS, midY = (oyG + 5) * pxS;
                if (hDir) {
                  const pos = hDir > 0, rx1 = pos ? (oxG + 10.5) * pxS : 0;
                  paintG((oxG + (pos ? 16.5 : -0.5)) * pxS, midY, 7 * pxS, rx1, topY, pos ? cw - rx1 : (oxG + 5.5) * pxS, bodyH, p[o], 0.36 * lv, p[o + 1], 0.14 * lv, 0.48);
                  paintG((oxG + (pos ? 15.5 : 0.5)) * pxS, midY, 4.5 * pxS, (oxG + (pos ? 13.5 : -1)) * pxS, topY, 3.5 * pxS, bodyH, p[o], 0.44 * lv);
                } else {
                  paintG((oxG + 8) * pxS, (oyG - 2.5) * pxS, 9.5 * pxS, (oxG - 0.5) * pxS, (oyG - 3.5) * pxS, 17 * pxS, 5 * pxS, p[o], 0.3 * lv, p[o + 1], 0.11 * lv, 0.55);
                  paintG((oxG - 0.5) * pxS, midY, 5 * pxS, (oxG - 0.5) * pxS, (oyG - 1) * pxS, 2.8 * pxS, 11 * pxS, p[o], 0.28 * lv);
                  paintG((oxG + 16.5) * pxS, midY, 5 * pxS, (oxG + 13.7) * pxS, (oyG - 1) * pxS, 2.8 * pxS, 11 * pxS, p[o], 0.28 * lv);
                  c2.globalCompositeOperation = 'destination-over';
                  paintG((oxG + 8) * pxS, midY, 12.5 * pxS, 0, (oyG - 5) * pxS, cw, 16 * pxS, p[o], 0.16 * lv, p[o + 1], 0.06 * lv, 0.52);
                }
              }
              c2.restore();
            }
          : null;
        renderPixelLayers(a.canvas, effects.dpr, OX, OY, PX, PALETTES[a.kind], layers, {
          ctx: a._ctx, mirror: flip, tyPx: snappedTy, sqW, sqH, rotDeg: 0, colorResolver, overlayPainter, rimPainter,
        });
        perfStats.canvasDraws += 1;
      }
    }

    // A resting stage only needs the walker's sprite and transform.
    if (walker) { applyActorTransform(walker, now); return; }
    const nextMiniDisplay = prefs.miniPileEnabled ? 'flex' : 'none';
    if (effects.lastMiniDisplay !== nextMiniDisplay) {
      effects.lastMiniDisplay = nextMiniDisplay;
      miniGroupEl.style.display = nextMiniDisplay;
    }
    if (prefs.miniPileEnabled) {
      syncMiniDom(true);
      const { lo: crabMinX, hi: crabMaxPx } = entBounds(true);
      if (!power.reducedMotion && !power.dozing && prefs.yieldMode !== 'peek' && effects.lastCrabStepTick !== timers.tickIdx) {
        effects.lastCrabStepTick = timers.tickIdx;
        const freeCorridorCrabs = miniCrabs.filter((mc) => !mc.dragging && !mc.ballisticActive && !mc.stackedOn && !mc.leap && mc.y === 0);
        const crabEvs = stepMiniCrabCorridor(freeCorridorCrabs, {
          minX: crabMinX,
          maxX: crabMaxPx,
          contactDist: 26,
          nowTick: timers.tickIdx,
        });
        if (crabEvs.length) {
          recordInteraction(crabEvs[0].type, crabEvs[0].pair, now);
        }
      }
      syncStack();
      miniCrabs.forEach((mc, idx) => {
        const anim = MINI_ANIM_FRAMES[mc.id];
        const moving = !power.reducedMotion && !power.dozing && prefs.yieldMode !== 'peek';

        if (mc.stackedOn && mc.perchUntil > 0 && now >= mc.perchUntil && !mc.dragging) {
          mc.perchUntil = 0; const prevY = footYOf(mc), jumpDir = idx % 2 === 0 ? -1 : 1;
          mc.stackedOn = null; mc.y = prevY;
          startEntityBallistic(mc, jumpDir * 2.8, -3.6, { noSnap: true });
        }
        if (mc.leap && !mc.dragging) {
          const lp = mc.leap, k = min(1, (timers.tickIdx - lp.startTick + 1) / max(1, lp.ticks));
          setCx(mc, lp.cx0 + (lp.cx1 - lp.cx0) * k);
          mc.y = -round(lp.peak * sin(PI * k));
          if (k >= 1) {
            mc.leap = null; mc.y = 0;
            const holder = lp.landOnto ? getEnt(lp.landOnto) : null;
            if (holder && !holder.dragging && getTowerMembers(holder.id).length < maxTowerDepthAllowed()) {
              mc.stackedOn = holder.id; mc.perchUntil = now + 7200; syncStack();
            } else enforceGroundSeparation();
          }
        }
        const cycle = (timers.tickIdx + idx * 7) % 24, isTrick = moving && !mc.stackedOn && cycle >= 18;
        const inBump = moving && timers.tickIdx < mc.bumpUntilTick, inPassHop = moving && timers.tickIdx < mc.passHopUntilTick;
        let sprite = mc.dragging ? (timers.tickIdx % 2 === 0 ? anim.walkB : MINI_SPRITES[mc.id])
          : mc.leap || inBump || (isTrick && !inPassHop) || (mc.stackedOn && cycle >= 20) ? anim.trick
          : !mc.stackedOn && moving && timers.tickIdx % 4 >= 2 ? anim.walkB : MINI_SPRITES[mc.id];
        if (timers.tickIdx >= mc.nextBlink) { mc.blinkAt = timers.tickIdx; mc.nextBlink = timers.tickIdx + ticksIn(2600, 6500); }
        if (!mc.dragging && timers.tickIdx - mc.blinkAt >= 0 && timers.tickIdx - mc.blinkAt < 2 && !isTrick && !inBump) sprite = miniBlinkFrame(sprite);
        const tc = cycle - 18;
        let hopPx = 0;
        if (!mc.dragging && !mc.stackedOn && !mc.leap) {
          if (inPassHop) { const rem = mc.passHopUntilTick - timers.tickIdx; hopPx = rem === 2 || rem === 3 ? -4 : -2; }
          else if (inBump) hopPx = -2;
          else if (moving) hopPx = (isTrick ? (tc === 1 || tc === 2 ? -1 : 0) : (timers.tickIdx + idx * 3) % 14 === 0 ? -1 : 0) * 2;
        }
        const actPos = !mc.dragging && !mc.stackedOn && !mc.leap ? miniActPose(mc, sprite, anim) : null;
        const targetSprite = actPos ? actPos.sprite : sprite, targetMirror = actPos ? !!actPos.mirror : !!(moving && mc.dir < 0);
        const targetTy = actPos ? actPos.hopPx : hopPx, mcDirect = syncDirectMotionDomAttr(mc, mc.canvas);
        let targetX, targetY;
        if (mc.stackedOn && !mc.dragging) {
          targetX = snapCoord(entCx(getTowerRoot(mc.id) || mc) - 32, mcDirect);
          targetY = snapCoord(footYOf(mc) + (prefs.yieldMode === 'peek' ? PEEK_Y : 0), mcDirect);
          mc.px = targetX; mc.lastX = round(targetX);
        } else if (actPos) {
          targetX = actPos.x; targetY = actPos.y;
          if (actPos.y === 0) mc.px = mc.lastX = clamp(actPos.x, crabMinX, crabMaxPx);
        } else {
          const rawX = mc.dragging ? mc.px : clamp(moving ? mc.px : (mc.px ?? mc.x), crabMinX, crabMaxPx);
          targetX = snapCoord(rawX, mcDirect);
          targetY = snapCoord((mc.y || 0) + (prefs.yieldMode === 'peek' && !mc.dragging && !mc.stackedOn && !mc.leap ? MINI_PEEK_Y : 0), mcDirect);
          mc.lastX = round(targetX);
        }
        const mz = miniZ(mc);
        if (!mc.canvas) return;
        const mKey = `${computeLayersFrameIdx([targetSprite])}|${targetMirror ? 1 : 0}|${targetTy}|${mc.canvas.width}`;
        if (mc.lastFrameKey !== mKey) {
          mc.lastFrameKey = mKey;
          renderPixelLayers(mc.canvas, effects.dpr, 2, 5, 2, PALETTES[mc.id], [targetSprite], { ctx: mc._ctx, mirror: targetMirror, tyPx: targetTy });
        }
        applyMiniTransform(mc, targetX, targetY, mz, mc.dragging || mc.ballisticActive ? mc.rot : 0);
      });
    } else {
      miniCrabs.forEach((mc) => { mc.act = mc.stackedOn = null; mc.dragging = mc.ballisticActive = false; mc.rot = mc.y = 0; });
      syncMascotDragRootAttr();
    }
    const draggingMain = mains.find((a) => a.dragging);
    if (movedAny || draggingMain || hasStack || prefs.miniPileEnabled || mains.some((a) => a.leap || a.ballisticActive)) {
      enforceGroundSeparation(draggingMain ? draggingMain.id : (miniCrabs.find((m) => m.dragging) || {}).id || null);
    }
    for (const a of mains) applyActorTransform(a, now);
    if (prefs.miniPileEnabled) {
      const miniPeekY = prefs.yieldMode === 'peek' ? MINI_PEEK_Y : 0;
      for (const mc of miniCrabs) {
        if (!mc.dragging && !mc.ballisticActive && !mc.stackedOn && !mc.act && !mc.leap && mc.y === 0) {
          syncDirectMotionDomAttr(mc, mc.canvas);
          applyMiniTransform(mc, round(mc.px), miniPeekY, null, 0);
        }
      }
    }
    if (chromaSparks.length || !effects.fxCanvasCleared) stepAndPaintChromaFx();
  };

  return { evalRimQ, renderAllFrames };
}
