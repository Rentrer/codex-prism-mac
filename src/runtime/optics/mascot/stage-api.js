/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotStageApi({
  lifecycle: {
    getHopApi, resolveRm, reducedMq, onReducedChange, pendingTimers, later, inTrans, canDrawNow, syncPwr,
    syncMascotDragRootAttr, syncPeekInteractivity,
  },
  team: {
    nR, chromaGates, chromaSparks, DOZE_AFTER_MS, DOZE_AFTER_NIGHT_MS, pairCooldowns, gB, lastInteraction,
    clampMinis, syncRosterActors, campHandoff, mountOntoStack,
  },
  assets: {
    RIM_PALS, HABITAT_MODES, HABITAT_LIGHT_KIND, releaseHabitatStyle, ALL_POSE_KEYS, parseMascotSpec,
    encodeMascotSpec,
  },
  stageDom: {
    zeroCv, rmNode, miniGroupEl, syncMiniDom, fxCanvas, habStyleTok, habitatEl, getWallNow,
    resolveHabitatMode, evalActorHabLight, setOptA, renderHabitatProp, reclaimStageVram, getEnt,
    allActiveEnts,
  },
  towers: { entBounds, clampActorX, entCx, setCx, listAllTowers, footYOf, enforceGroundSeparation },
  motion: { resolvePoseFor, effectiveRot, applyActorTransform },
  miniBehavior: { runCrabRide },
  renderer: { evalRimQ, renderAllFrames },
  clips: { startClip, rstEnt, freezeMotion, triggerPoke },
  duets: { isLateNight, pickDuet, stageBusy, runDuet },
  physics: { detachWithGravitySettle, dismountRidersSideHop, triggerObstacleEncounter, startEntityBallistic },
  interaction: { releaseAllDrags, setSbYield, schedTypeRender, cAF, feedActor },
  scheduler: { isQS, syncHeartbeat, markActivity, startDoze, bumpSeq },
  notifications: { runSlashTheater, NOTIFY, syncVis, handleNotify },
  stageState: { effects, timers, behavior, power, prefs, layout, pointerState, rim, perfStats },
  cast: {
    actors, miniCrabs, activeMainIds, activeMainActors, campActors, workingActors, leaderActor, partnerActor,
    normalizeCamp, sameTeam,
  },
  host: { hostEl, options, doc, isWindowBlurred, isHostSleeping, isHostDetached, cleanups },
  numbers: { max, min, round, floor, clamp, nowMs, PX, isFin, hasOwn },
  choreography: { playSeq, resetHomePositions, recordInteraction, rb },
}) {
  const stVec = () => [layout.popoverRightWidth, prefs.camp, prefs.streaming, prefs.streamTier, prefs.hasError, prefs.yieldMode, prefs.leapOffsetY, prefs.miniPileEnabled, prefs.quadEnabled, prefs.orchestrator, power.reducedMotion, prefs.mascotSpec, layout.leftReserveWidth, layout.rightReserveWidth, prefs.winter, prefs.workbench, prefs.lineup, prefs.winterPets];
  return {
    setState(next = {}) {
      const prev = stVec();
      const { camp: c, streaming: st, streamTier: tr, hasError: er, yieldMode: ym, leapOffsetY: ly, popoverRightWidth: pw, leftReserveWidth: lw, rightReserveWidth: rw, orchestrator: or, reducedMotion: rm, mascot: ms, quadEnabled: qe, miniPileEnabled: mp, winter: wn } = next;
      if (c !== undefined) prefs.camp = normalizeCamp(c);
      if (st !== undefined) prefs.streaming = !!st;
      if (next.workbench !== undefined) prefs.workbench = next.workbench;
      if (tr !== undefined) prefs.streamTier = Number(tr || 2);
      if (er !== undefined) prefs.hasError = !!er;
      if (ym !== undefined) prefs.yieldMode = ym || 'none';
      if (ly !== undefined) prefs.leapOffsetY = Number(ly || 0);
      if (pw !== undefined) layout.popoverRightWidth = nR(pw);
      if (lw !== undefined) layout.leftReserveWidth = nR(lw);
      if (rw !== undefined) layout.rightReserveWidth = nR(rw);
      if (or !== undefined) prefs.orchestrator = !!or;
      if (wn !== undefined) prefs.winter = !!wn;
      if (next.winterPets && !sameTeam(next.winterPets,prefs.winterPets)) prefs.winterPets=next.winterPets;
      const reordered=next.lineup!==undefined && !sameTeam(next.lineup,prefs.lineup);
      if (reordered) prefs.lineup=next.lineup;
      if (rm !== undefined) {
        power.reducedMotion = resolveRm(rm);
        if (power.reducedMotion && !prev[10]) freezeMotion();
        else if (!power.reducedMotion && prev[10]) power.lastActivityAt = nowMs();
      }
      let nextRoster = { ...prefs.roster }, rosterFromSpec = false;
      if (ms !== undefined) {
        const parsed = parseMascotSpec(ms);
        if (parsed) { nextRoster = parsed; rosterFromSpec = true; }
      }
      if (!rosterFromSpec) {
        if (qe !== undefined) {
          if (qe) {
            if (!nextRoster.c && !nextRoster.k && !nextRoster.d && !nextRoster.w) nextRoster.c = nextRoster.k = 1;
            nextRoster.d = nextRoster.w = 1;
          } else {
            nextRoster.d = nextRoster.w = 0;
            if (!nextRoster.c && !nextRoster.k) nextRoster.c = nextRoster.k = 1;
          }
        }
        if (mp !== undefined) nextRoster.minis = !!mp;
      }
      prefs.roster = nextRoster; prefs.mascotSpec = encodeMascotSpec(nextRoster);
      prefs.quadEnabled = nextRoster.d > 0 || nextRoster.w > 0; prefs.miniPileEnabled = !!nextRoster.minis;
      const cur = stVec();
      if (cur.every((v, i) => v === prev[i])) return;
      if (prefs.mascotSpec !== prev[11] || prefs.quadEnabled !== prev[8]) {
        if (syncRosterActors()) { if (!reordered) resetHomePositions(false); syncPeekInteractivity(); }
      } else if (prefs.miniPileEnabled !== prev[7]) {
        syncMiniDom(true);
        syncPeekInteractivity();
      }
      const rChg = layout.leftReserveWidth !== prev[12] || layout.rightReserveWidth !== prev[13];
      if (reordered) {
        markActivity();
        // An explicit reorder ends a stack. Routine config sync leaves it alone.
        for (const actor of activeMainActors()) {
          if (actor.dragging || !actor.stackedOn) continue;
          actor.stackedOn = null;
          actor.perchUntil = 0;
          rstEnt(actor);
          actor.y = 0;
        }
        resetHomePositions(!power.reducedMotion);
      } else if (prefs.camp !== prev[1]) {
        markActivity(); campHandoff(prev[1]);
        if (nowMs() - behavior.lastHandoffAt > 50) resetHomePositions(layout.popoverRightWidth !== prev[0] || rChg);
      } else if (layout.popoverRightWidth !== prev[0] || prefs.miniPileEnabled !== prev[7]) {
        resetHomePositions(layout.popoverRightWidth !== prev[0]);
      } else if (rChg) {
        const { lo, hi } = entBounds(false);
        for (const a of activeMainActors()) if (!a.dragging && !a.stackedOn && (a.x < lo || a.x > hi)) { a.x = clamp(a.x, lo, hi); a.sideEdgeSnap = false; a.sidePushOriginX = null; }
        clampMinis();
        enforceGroundSeparation();
      }
      if (prefs.yieldMode !== prev[5] || prefs.leapOffsetY !== prev[6]) syncPeekInteractivity();
      if ((prefs.streaming || prefs.hasError) && power.dozing && !isHostSleeping() && !isWindowBlurred()) { power.dozing = false; power.dAt = 0; power.lastActivityAt = nowMs(); }
      if (power.reducedMotion !== prev[10] || prefs.streaming !== prev[2] || prefs.hasError !== prev[4] || prefs.yieldMode !== prev[5] || prefs.orchestrator !== prev[9] || prefs.mascotSpec !== prev[11]) syncHeartbeat();
      renderAllFrames();
    },
    notify: handleNotify,
    stackOnto: mountOntoStack,
    pullFromStack(id, mode = 'settle') {
      const ent = getEnt(id);
      if (!ent) return false;
      if (mode === 'sideHop') return dismountRidersSideHop(ent.id);
      const origCx = entCx(ent);
      detachWithGravitySettle(ent.id); rstEnt(ent); ent.y = 0;
      setCx(ent, origCx - 64); enforceGroundSeparation(); renderAllFrames(); return true;
    },
    triggerObstacle: triggerObstacleEncounter,
    triggerDemo(kind) {
      const now = nowMs(), leader = leaderActor(), partner = partnerActor();
      effects.inspectState = null;
      const stageObs = (mode) => {
        if (!leader || !partner || leader === partner) return;
        partner.stackedOn = leader.stackedOn = null;
        partner.y = leader.y = 0;
        const mid = round((clampActorX(9999) + 16) * 0.48);
        partner.x = clampActorX(mid);
        leader.x = clampActorX(mid - 50);
        triggerObstacleEncounter(leader.id, partner.id, mode);
      };
      const DEMO = {
        doze: () => startDoze(true),
        wake: markActivity,
        theater: () => { markActivity(); runDuet(pickDuet()); },
        campSwitch: () => {
          markActivity();
          const prevC = prefs.camp;
          const presentCamps = ['claude', 'gemini', 'gpt', 'deepseek'].filter((c) => campActors(c).length > 0);
          const order = presentCamps.length >= 2 ? presentCamps : prefs.quadEnabled ? ['claude', 'gemini', 'gpt', 'deepseek'] : ['claude', 'gemini'];
          prefs.camp = order[(order.indexOf(prefs.camp) + 1) % order.length];
          behavior.lastHandoffAt = 0;
          campHandoff(prevC);
        },
        streamDone: () => { markActivity(); NOTIFY.streamDone({ error: false }); },
        crabRide: () => { markActivity(); prefs.miniPileEnabled = true; prefs.roster.minis = true; prefs.mascotSpec = encodeMascotSpec(prefs.roster); syncMiniDom(true); resetHomePositions(false); runCrabRide(true); },
        bump: () => {
          markActivity();
          const mains = activeMainActors();
          const c = actors.clawd || mains[0];
          const k = (actors.cat && actors.cat !== c ? actors.cat : mains.find((a) => a !== c)) || null;
          if (!c || !k) return;
          const mid = round((clampActorX(9999) + 16) * 0.46);
          c.stackedOn = k.stackedOn = null; c.y = k.y = 0;
          c.x = clampActorX(mid - 20); k.x = clampActorX(mid + 20);
          c.sym = 'bang'; k.sym = 'spark'; c.symUntil = k.symUntil = now + 900;
          playSeq(c, bumpSeq('wow')); playSeq(k, bumpSeq('tilt'));
          recordInteraction('bump', `${c.id}-${k.id}`, now);
        },
        passBy: () => { markActivity(); stageObs('leapfrog'); },
        leapfrog: () => stageObs('leapfrog'),
        autoPerch: () => stageObs('autoPerch'),
        greetTurn: () => stageObs('greetTurn'),
        stack: () => {
          if (partner && leader && partner !== leader) mountOntoStack(partner.id, leader.id);
          else if (prefs.miniPileEnabled && miniCrabs.length >= 2) mountOntoStack(miniCrabs[1].id, miniCrabs[0].id);
        },
        unstack: () => {
          for (const e of allActiveEnts()) { e.stackedOn = null; e.perchUntil = 0; rstEnt(e); e.y = 0; }
          resetHomePositions(true);
        },
        toss: () => {
          if (!leader) return;
          dismountRidersSideHop(leader.id);
          if (leader.stackedOn) detachWithGravitySettle(leader.id);
          leader.y = -48;
          startEntityBallistic(leader, -3.5, -7.8);
        },
        poke: () => { if (leader) triggerPoke(leader, false); },
        feedDonut: () => { if (leader) feedActor(leader, 'donut'); },
        feedCoffee: () => { if (leader) feedActor(leader, 'coffee'); },
        vialHigh: () => { behavior.lastVialWarnAt = 0; NOTIFY['vial-high']({}); },
        auraComplete: () => NOTIFY['aura-complete']({}),
        effortHigh: () => NOTIFY['effort-tier']({ tier: 'xhigh' }),
      };
      if (hasOwn(DEMO, kind)) DEMO[kind]();
      else if (typeof kind === 'string' && /^(?:slash:|\/)/.test(kind)) { markActivity(); runSlashTheater(kind.replace(/^(?:slash:|\/)/, '')); }
      else if (leader) {
        const mapped = { fire: 'onFire', cheer: 'cheerSticks', rickroll: 'rickroll', siren: 'siren' }[kind] || kind;
        if (['onFire', 'siren', 'spinHop'].includes(mapped)) dismountRidersSideHop(leader.id);
        startClip(leader, mapped, 3800);
        if (partner && partner !== leader && ['onFire', 'cheerSticks', 'rickroll', 'siren'].includes(mapped)) {
          startClip(partner, mapped === 'cheerSticks' ? 'cheerSticks' : 'wow', 3600, { sym: mapped === 'siren' ? 'sweat' : 'spark' });
        }
      }
      renderAllFrames(now);
    },
    inspectPose(opts = null) {
      if (!opts || opts.active === false) {
        effects.inspectState = null;
        syncHeartbeat();
        renderAllFrames();
        return null;
      }
      effects.inspectState = {
        pose: opts.pose || 'idle',
        tick: isFin(opts.tick) ? max(0, floor(opts.tick)) : timers.tickIdx,
        mirror: !!opts.mirror,
        sqW: round(Number(opts.sqW || 0)),
        sqH: round(Number(opts.sqH || 0)),
        ruler: !!opts.ruler,
        sym: opts.sym || null,
      };
      timers.tickIdx = effects.inspectState.tick;
      renderAllFrames();
      return { ...effects.inspectState };
    },
    stepTick(delta = 1) {
      const d = round(Number(delta || 1));
      timers.tickIdx = max(0, timers.tickIdx + d);
      if (effects.inspectState) effects.inspectState.tick = timers.tickIdx;
      renderAllFrames();
      return timers.tickIdx;
    },
    listPoses() {
      return ALL_POSE_KEYS.slice();
    },
    poke(id = 'cat') {
      const target = actors[id] || activeMainActors()[0] || null;
      if (target) triggerPoke(target, false);
    },
    feed(id = 'cat', item = 'donut') {
      const target = actors[id] || activeMainActors()[0] || null;
      return target ? feedActor(target, item) : false;
    },
    setHabitatPreview(mode = 'auto') {
      effects.habitatPreview = mode === 'auto' || HABITAT_MODES.includes(mode) ? mode : 'auto';
      renderHabitatProp(true);
      if (canDrawNow()) renderAllFrames();
      return resolveHabitatMode();
    },
    onUserType(text = '') {
      const now = nowMs(); markActivity();
      const workers = workingActors(); if (!workers.length) return;
      const mains = activeMainActors();
      const s = typeof text === 'string' ? text : '', tail = (s.length > 16 ? s.slice(-16) : s).trimEnd().slice(-4);
      const isQ = /[?？]$/.test(tail);
      if (isQ || /[!！]$/.test(tail)) {
        for (const a of mains) a.typeWriteUntil = 0;
        for (const w of workers) { startClip(w, isQ ? 'tilt' : 'wow', isQ ? 750 : 700, isQ ? { rot: -9, sym: 'q' } : { sym: 'bang' }); applyActorTransform(w, now); }
        rb('typing_punct', 1, now);
        schedTypeRender();
      } else {
        const sc = mains.find((a) => a.kind === 'clawd') || workers[0];
        const wasTyping = !!(sc && !sc.dragging && !sc.stackedOn && !workers.some((w) => w.eyeScan) && (
          sc.typeWriteUntil > now + 400 || (sc.overridePose === 'write' && sc.overrideUntil > now + 400)
        ));
        if (sc && !sc.dragging && !sc.stackedOn) {
          if (sc.overridePose === 'write' && now < sc.overrideUntil) {
            sc.overrideUntil = now + 1200;
            if (sc.sym === 'note') sc.symUntil = now + 1200;
          } else { sc.typeWriteUntil = now + 1200; sc.typeWriteTick = timers.tickIdx; }
        }
        for (const w of workers) { w.nodY = PX; w.nodUntil = now + 140; w.eyeScan = 0; }
        clearTimeout(timers.pauseTimer);
        timers.pauseTimer = setTimeout(() => {
          if (power.disposed) return;
          for (const w of workingActors()) w.eyeScan = timers.tickIdx % 2 ? -1 : 1;
          schedTypeRender();
          later(500, () => { for (const w of activeMainActors()) w.eyeScan = 0; });
        }, 450);
        if (!wasTyping) schedTypeRender();
      }
    },
    setRimLight(n = null) {
      if (power.disposed) return;
      const on = Boolean(n?.active && Number(n.strength) > 0.015), x = on ? Number(n.localX) || 0 : -9999;
      const s = on ? max(0, min(1, Number(n.strength) || 0)) : 0, t = on && RIM_PALS[n.toneKey] ? n.toneKey : 'default', d = on ? n.dark !== false : true;
      const sig = on ? `1|${round(x / 24)}|${round(s * 6)}|${t}|${d ? 1 : 0}` : '0';
      if (sig === effects.rimSig) return;
      const mains = activeMainActors(), prevQ = mains.map((a) => evalRimQ(a).join(','));
      const prevT = rim.t, prevD = rim.d;
      effects.rimSig = sig; rim.on = on; rim.x = x; rim.s = s; rim.t = t; rim.d = d;
      const changed = mains.some((a, i) => {
        const nq = evalRimQ(a);
        return `${nq[0]},${nq[1]}` !== prevQ[i] || (nq[0] > 0 && (t !== prevT || d !== prevD));
      });
      if (!changed || !canDrawNow()) return;
      renderAllFrames();
    },
    getLayoutSnapshot() {
      const now = nowMs(), habMode = resolveHabitatMode(), habLight = evalActorHabLight(actors.clawd || activeMainActors()[0] || null, habMode);
      return {
        camp: prefs.camp, mascot: prefs.mascotSpec, roster: { ...prefs.roster }, miniPileEnabled: prefs.miniPileEnabled, quadEnabled: prefs.quadEnabled, reducedMotion: power.reducedMotion, yieldMode: prefs.yieldMode, dozing: power.dozing, orchestrator: prefs.orchestrator,
        leftReserveWidth: layout.leftReserveWidth, rightReserveWidth: layout.rightReserveWidth,
        rimLight: { active: rim.on, strength: round(rim.s * 100) / 100, toneKey: rim.t },
        habitat: { mode: habMode, lightKind: HABITAT_LIGHT_KIND[habMode] || null, poolSize: HABITAT_MODES.length, clawdLightStrength: habLight.strength, scheduleActive: getWallNow() < effects.scheduleWatchUntil },
        towers: listAllTowers(),
        chromaResonance: { active: prefs.prismaticCoat, tuned: chromaGates.tuned, forged: chromaGates.forged, sparkCount: chromaSparks.length },
        perf: { timerIntervalMs: timers.currentTickMs, timerPaused: isHostDetached() || power.parked || isWindowBlurred() || isHostSleeping() || timers.currentTickMs === 0, quietPaused: isQS(), vramReclaimed: power.vramReclaimed, ...perfStats },
        lastInteraction: { ...lastInteraction },
        minis: miniCrabs.map((mc) => ({ id: mc.id, act: mc.act && timers.tickIdx >= mc.act.start ? mc.act.type : null, x: round(mc.lastX), y: round(mc.stackedOn ? footYOf(mc) : mc.y || 0), worldCx: round(entCx(mc)), dir: mc.dir, stackedOn: mc.stackedOn, leap: !!mc.leap })),
        actors: activeMainIds().map((id) => {
          const a = actors[id], rect = a.el ? a.el.getBoundingClientRect() : null, fx = a.lastFx || {};
          return {
            id, x: a.x, y: a.y, footY: round(footYOf(a)), worldCx: round(entCx(a)),
            pose: resolvePoseFor(a, now), sym: a.sym && now < a.symUntil ? a.sym : null, rot: effectiveRot(a, now),
            pokeCount: a.pokeCount, stackedOn: a.stackedOn, leap: !!a.leap,
            rect: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null,
            squash: a.lastSq ? { ...a.lastSq } : { w: 0, h: 0 }, blinkStage: fx.blinkStage || null, breath: !!fx.breath,
            earTwitch: fx.earTwitch || null, clawSnap: fx.clawSnap || null, glance: fx.glance || 0, tick: timers.tickIdx,
            renderCache: { poseKey: a.lastRender.poseKey, frameIdx: a.lastRender.frameIdx, flip: a.lastRender.flip, tintState: a.lastRender.tintState, lastX: a.lastDomX, lastY: a.lastDomY, lastRot: a.lastRender.lastRot },
          };
        }),
      };
    },
    getDebugState() { const snap = this.getLayoutSnapshot(); return { ...snap, habitat: { ...snap.habitat, preview: effects.habitatPreview } }; },
    // Leave drag physics, sleep deadlines and the current canvas intact.
    setQuiet(on) {
      if (power.disposed || power.quiet === on) return;
      power.quiet = on;
      const wasWalking = !!behavior.stroll;
      syncHeartbeat();
      if (wasWalking && !behavior.stroll && canDrawNow()) renderAllFrames();
    },
    scrollHold(on) {
      if (power.disposed || power.scrolling === on) return;
      power.scrolling = on;
      syncHeartbeat();
    },
    rest(on) {
      if (power.disposed || power.resting === on) return;
      power.resting = on;
      clearTimeout(timers.restTimer);
      if (!on && !isWindowBlurred()) { markActivity(); return; }
      syncHeartbeat();
      // ecoTick normally starts the sleeping pose. Retain its deadline even
      // when the recurring heartbeat is stopped, without clearing the canvas.
      if (on && !power.dozing && !power.reducedMotion && options.sleepOnIdle !== false) {
        const delay = (isLateNight() ? DOZE_AFTER_NIGHT_MS : DOZE_AFTER_MS) - (nowMs() - power.lastActivityAt);
        timers.restTimer = setTimeout(() => {
          if (power.resting && !power.disposed && !stageBusy() && !inTrans() && canDrawNow()) startDoze(false);
        }, max(0, delay));
      }
    },
    park(on = true) {
      if (power.disposed) return;
      power.parked = !!on;
      if (power.parked) { setSbYield(false); releaseAllDrags(); }
      syncVis();
    },
    resume() {
      if (power.disposed) return;
      power.parked = false;
      syncVis();
    },
    syncPowerState: syncPwr, getHopBridge: getHopApi,
    getBondState() { return gB()?.state() || null; },
    flushBond() { return gB()?.flush() || false; },
    destroy() { this.dispose(); },
    dispose() {
      power.disposed = true; pointerState.sbYield = false; setOptA(hostEl, 'data-cp-mascot-sb-yield', false, '1');
      rim.on = false; rim.s = 0; effects.rimSig = '0'; behavior.bnd?.dispose(); behavior.bnd = null;
      try { getHopApi()?.cancelForStage?.(hostEl); } catch {}
      const liveMains = activeMainActors();
      for (const e of [...liveMains, ...miniCrabs]) if (e) { e.dragging = e.ballisticActive = false; e.rot = 0; }
      syncMascotDragRootAttr();
      if (timers.tickTimer !== null) { clearInterval(timers.tickTimer); timers.tickTimer = null; }
      timers.currentTickMs = 0;
      for (const id of [pointerState.dragRafId, pointerState.typeRaf, layout.resizeRaf]) if (id && cAF) try { cAF(id); } catch {}
      pointerState.dragRafId = pointerState.typeRaf = layout.resizeRaf = 0; pointerState.dragRafPending = false;
      clearTimeout(timers.strollTimer); clearTimeout(timers.restTimer); clearTimeout(timers.pauseTimer); clearTimeout(timers.theaterTimer);
      pendingTimers.forEach((t) => clearTimeout(t)); pendingTimers.clear();
      try { reducedMq?.removeEventListener?.('change', onReducedChange) ?? reducedMq?.removeListener?.(onReducedChange); } catch {}
      pairCooldowns.clear();
      try { reclaimStageVram(); zeroCv(fxCanvas, 1); for (const e of [...liveMains, ...miniCrabs]) if (e) { e._ctx = null; zeroCv(e.canvas, 1); } } catch {}
      cleanups.forEach((fn) => fn());
      for (const n of [miniGroupEl, ...liveMains.map((a) => a.el), fxCanvas, habitatEl]) rmNode(n);
      releaseHabitatStyle(doc, habStyleTok);
    },
  };
}
