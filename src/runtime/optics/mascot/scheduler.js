/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotScheduler({
  options, power, isDocHidden, isPpOpen, isAttrB, isWindowBlurred, isHostSleeping, rand, timers,
  behavior, isHostDetached, isVramSleepState, later, actors, miniCrabs, activeMainActors, prefs,
  DOZE_AFTER_MS, DOZE_AFTER_NIGHT_MS, qMs, canTriggerPair, recordInteraction, reclaimStageVram,
  clampActorX, entCx, playSeq, resolvePoseFor, updateBalance, renderAllFrames, startClip, isLateNight,
  stageBusy, scheduleTheater, triggerObstacleEncounter, hasDozeTransition, inTrans, strollEnabled,
  queueStroll, endStroll, advanceStroll, TICK, abs, isFn, nowMs, DOZE_TICK, classifyPairEncounter,
}) {
  const isQS = (now = nowMs()) => power.dozing && !stageBusy() && !hasDozeTransition(now) && power.dAt > 0 && now - power.dAt >= qMs;
  const isHbPaused = (now = nowMs()) => (power.scrolling && !inTrans()) || (power.resting && !behavior.stroll && !inTrans() && !hasDozeTransition(now)) || isHostDetached() || power.parked || isDocHidden() || isHostSleeping() || isPpOpen() || (isWindowBlurred() && !inTrans()) || (power.reducedMotion && !inTrans()) || (isQS(now) && !inTrans());
  const onHeartbeat = () => {
    if (power.disposed) return;
    const now = nowMs();
    if (isHbPaused(now)) { syncHeartbeat(now); if (isVramSleepState()) reclaimStageVram(); return; }
    timers.tickIdx += 1; updateBalance(); ecoTick(now);
    const walker = behavior.stroll && advanceStroll(now);
    renderAllFrames(now, power.resting ? walker : null);
    // Only interpolate the reacting pet. Physics, walking and other pets stay
    // on the normal clock. Never replay an overdue frame after an interruption.
    const trip = behavior.stroll;
    if (trip?.phase === 'weather') later(TICK / 2, () => {
      const at = nowMs();
      if (behavior.stroll === trip && at - now < TICK && strollEnabled() && !isHbPaused(at)) {
        renderAllFrames(at, trip.actor);
      }
    });
    syncHeartbeat(now);
  };
  function syncHeartbeat(now = nowMs()) {
    if (!strollEnabled()) {
      if (timers.strollTimer) clearTimeout(timers.strollTimer);
      timers.strollTimer = 0; endStroll();
    } else if (!behavior.stroll && !timers.strollTimer) {
      // The pet idle clock already waited 4.8 seconds.
      queueStroll(rand(200, 5200));
    }
    let targetMs = TICK;
    if (power.disposed || isHbPaused(now)) targetMs = 0;
    else if (power.dozing && !stageBusy() && !hasDozeTransition(now)) targetMs = DOZE_TICK;
    if (targetMs === 0 || power.dozing || power.reducedMotion) { clearTimeout(timers.theaterTimer); timers.theaterTimer = 0; }
    else if (!timers.theaterTimer) scheduleTheater();
    if (isVramSleepState()) reclaimStageVram();
    if (targetMs === timers.currentTickMs) return;
    if (timers.tickTimer !== null) { clearInterval(timers.tickTimer); timers.tickTimer = null; }
    timers.currentTickMs = targetMs;
    if (targetMs > 0) { timers.tickTimer = setInterval(onHeartbeat, targetMs); if (timers.tickTimer && isFn(timers.tickTimer.unref)) timers.tickTimer.unref(); }
  }
  function wakeUp() {
    if (!power.dozing) return;
    power.dozing = false; power.dAt = 0; power.lastActivityAt = nowMs(); syncHeartbeat();
    activeMainActors().forEach((a, i) => {
      const go = () => { if (!power.dozing && actors[a.id] === a) startClip(a, a.kind === 'whale' ? 'whaleSpout' : 'stretch', a.kind === 'whale' ? 1200 : 1100); };
      if (!i) go(); else later(TICK * 2 * i, go);
    });
    renderAllFrames();
  }
  function markActivity() {
    if (!isAttrB()) power.wb = false;
    power.lastActivityAt = nowMs();
    if (power.dozing && !isHostSleeping() && !isWindowBlurred()) wakeUp(); else syncHeartbeat();
  }
  function startDoze(skipYawn) {
    if (power.dozing) return;
    power.dozing = true; power.dAt = nowMs();
    for (const a of activeMainActors()) { a.awakeUntil = a.typeWriteUntil = 0; if (a.overridePose && a.overridePose !== 'dangle') a.overrideUntil = 0; a.eyeScan = 0; }
    if (!skipYawn) {
      const prePose = isLateNight() ? 'nightSip' : 'yawn', preMs = isLateNight() ? 1800 : 1200;
      activeMainActors().forEach((a, idx) => {
        if (!idx) startClip(a, prePose, preMs); else later(400 * idx, () => { if (power.dozing) startClip(a, prePose, preMs); });
      });
    }
    const now = nowMs(); renderAllFrames(now); syncHeartbeat(now);
  }

  const bumpSeq = (p) => [['squash', 1, 2, -1, 0], [p, 2, -1, 1, -2], ['idle', 1, 1, -1, 0]];

  // Per-tick ecology: busy wake, idle doze, encounter checks
  const ecoTick = (now) => {
    if (stageBusy()) {
      power.lastActivityAt = now;
      if (power.dozing) wakeUp();
      return;
    }
    if (options.sleepOnIdle !== false && !power.dozing && now - power.lastActivityAt > (isLateNight() ? DOZE_AFTER_NIGHT_MS : DOZE_AFTER_MS)) {
      startDoze(false);
      return;
    }
    if (power.reducedMotion || power.dozing || behavior.stroll || now < behavior.duetUntil) return;

    const mains = activeMainActors();
    const freeG = (e) => !e.dragging && !e.ballisticActive && !e.stackedOn && !e.leap && e.y === 0;
    const isWalk = (a) => resolvePoseFor(a, now) === 'walk' && now < a.overrideUntil;
    for (let i = 0; i < mains.length; i++) {
      const a = mains[i];
      if (!freeG(a)) continue;
      const aW = isWalk(a);
      for (let j = i + 1; j < mains.length; j++) {
        const b = mains[j];
        if (!freeG(b)) continue;
        const enc = classifyPairEncounter({
          xA: a.x, yA: a.y, walkingA: aW, dirA: a.patrolDir,
          xB: b.x, yB: b.y, walkingB: isWalk(b), dirB: b.patrolDir,
          contactDist: 46, verticalTol: 22,
        });
        if (enc?.kind === 'bump' && canTriggerPair(`mainWalk:${a.id}:${b.id}`, now, 1200)) {
          a.x = clampActorX(a.x - enc.sign * 5);
          b.x = clampActorX(b.x + enc.sign * 5);
          a.faceDir = enc.sign > 0 ? 'right' : 'left';
          b.faceDir = enc.sign > 0 ? 'left' : 'right';
          a.sym = 'bang'; b.sym = 'spark';
          a.symUntil = b.symUntil = now + 850;
          a.overridePose = b.overridePose = 'idle';
          a.overrideUntil = b.overrideUntil = now + 440;
          playSeq(a, bumpSeq('wow'));
          playSeq(b, bumpSeq('tilt'));
          later(420, () => {
            if (power.disposed || stageBusy() || power.reducedMotion || power.dozing) return;
            startClip(a, 'walk', 2200, { patrolDir: -enc.sign });
            startClip(b, 'walk', 2200, { patrolDir: enc.sign });
          });
          recordInteraction('bump', `${a.id}-${b.id}`, now);
          return;
        }
        if (enc?.kind === 'passBy' && canTriggerPair(`mainPass:${a.id}:${b.id}`, now, 1500)) {
          triggerObstacleEncounter((enc.mover === 'A' ? a : b).id, (enc.mover === 'A' ? b : a).id);
          return;
        }
      }
    }

    // Scene 4: stroll encounter with free mini-crab
    if (prefs.miniPileEnabled) {
      for (const a of mains) {
        if (!freeG(a)) continue;
        const aWalk = isWalk(a);
        for (const mc of miniCrabs) {
          if (!freeG(mc) || mc.act) continue;
          const d = entCx(mc) - entCx(a);
          if (abs(d) < 40 && canTriggerPair(`obs:${a.id}:${mc.id}`, now, 1600)) {
            if (aWalk && d * a.patrolDir > 0) { triggerObstacleEncounter(a.id, mc.id); return; }
            if (d * mc.dir < 0) { triggerObstacleEncounter(mc.id, a.id); return; }
          }
        }
      }
    }
  };

  return { isQS, syncHeartbeat, wakeUp, markActivity, startDoze, bumpSeq };
}
