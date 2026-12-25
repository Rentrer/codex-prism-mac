/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotClips({
  isDocHidden, isHostSleeping, timers, actors, miniCrabs, writeChromaSaved, activeMainActors,
  isWorkingActor, leaderActor, prefs, chromaGates, chromaTapTimes, chromaSparks, power, rb,
  recordInteraction, releaseFxCanvas, isMiniEnt, entCx, getTowerMembers, footYOf, spawnChromaBurst,
  resetHomePositions, playSeq, hopSteps, renderAllFrames, startEntityBallistic, markActivity, TICK, floor,
  random, nowMs,
}) {
  const tapReactions = {
    cat:    { pose: 'groom',       chance: 0.45, ms: 750 },
    clawd:  { pose: 'crabBubble',  chance: 0.55, ms: 1800 },
    dragon: { pose: 'dragonFlame', chance: 0.55, ms: 1400 },
    whale:  { pose: 'whaleSpout',  chance: 0.55, ms: 1400 },
  };
  const startClip = (actor, pose, durationMs, opts = {}) => {
    const now = nowMs();
    actor.overridePose = pose;
    actor.overrideUntil = now + durationMs;
    actor.overrideRot = opts.rot || 0;
    actor.mirror = !!opts.mirror;
    actor.faceDir = opts.face || null;
    actor.clipParam = opts.param ?? null;
    actor.clipStartTick = timers.tickIdx;
    actor.clipTicks = Math.round(durationMs / TICK);
    if (opts.sym) {
      actor.sym = opts.sym;
      actor.symUntil = now + (opts.symDurationMs || durationMs);
    }
    if (opts.patrolDir) actor.patrolDir = opts.patrolDir;
  };

  // Reset transient pose/physics state cleanly
  const rstEnt = (ent, opts = {}) => {
    if (!ent) return;
    if (!opts.keepFly) ent.flying += 1;
    if (!opts.keepBallistic) ent.ballisticActive = false;
    ent.leap = null;
    if (!opts.keepVel) ent.vx = ent.vy = 0;
    ent.rot = 0;
    if (isMiniEnt(ent)) { if (!opts.keepAct) ent.act = null; return; }
    if (!opts.keepPose) { ent.overridePose = null; ent.overrideUntil = 0; }
    ent.typeWriteUntil = 0;
    ent.overrideRot = ent.balRot = 0;
    if (!opts.keepMirror) ent.mirror = false;
    ent.faceDir = ent.clipParam = null;
    if (!opts.keepSeq) ent.seq = ent.seqThen = null;
  };

  // 减少动态开启：中止抛掷/巡逻/序列与星屑，回到静态待机
  function freezeMotion() {
    chromaSparks.length = 0;
    releaseFxCanvas();
    for (const a of activeMainActors()) {
      const keepPose = a.overridePose && a.overridePose !== 'walk' && a.overridePose !== 'dangle';
      rstEnt(a, { keepPose });
      a.passBoostUntil = 0;
      if (!a.stackedOn) a.y = 0;
    }
    miniCrabs.forEach((mc) => {
      rstEnt(mc, { keepAct: Boolean(mc.act && mc.act.type === 'wave') });
      mc.bumpUntilTick = -1;
      mc.passHopUntilTick = -1;
      mc.cooldownTick = -1;
      if (!mc.stackedOn) {
        mc.y = 0;
        mc.px = mc.x;
        mc.lastX = mc.x;
      }
    });
    for (const a of activeMainActors()) {
      if (a.overridePose === 'carry') a.overrideUntil = 0;
    }
    resetHomePositions(false);
  }

  const toggleChromaResonance = (now, targetCat = null) => {
    prefs.prismaticCoat = !prefs.prismaticCoat;
    writeChromaSaved(prefs.prismaticCoat);
    const cat = targetCat || actors.cat || activeMainActors().find((a) => a.kind === 'cat') || leaderActor();
    if (!cat) return;
    rstEnt(cat);
    const catCx = entCx(cat);
    const catFootY = footYOf(cat);
    if (prefs.prismaticCoat) {
      spawnChromaBurst(catCx, catFootY - 18, 12, false);
      playSeq(cat, hopSteps('spinHop'));
      cat.sym = 'spark';
      cat.symUntil = now + 1500;
      recordInteraction('chromaAwaken', cat.id, now);
    } else {
      spawnChromaBurst(catCx, catFootY - 16, 6, true);
      startClip(cat, 'groom', 800, { sym: 'note' });
      recordInteraction('chromaRest', cat.id, now);
    }
  };

  const isActorSleepingPose = (a, now = nowMs()) => {
    if (!a || isMiniEnt(a)) return false;
    if (power.dozing) return true;
    const w = isWorkingActor(a);
    return !w && now >= (a.awakeUntil || 0) && (prefs.streaming || ((a.kind === 'cat' || a.kind === 'whale') && floor(now / 9000) % 2 === 1));
  };
  const triggerPoke = (actor, fromPointer) => {
    if (!actor) return;
    const now = nowMs(), woke = Boolean(actor._wokeOnDown || isActorSleepingPose(actor, now));
    actor._wokeOnDown = false;
    if (power.dozing && !isHostSleeping() && !isDocHidden()) { power.dozing = false; power.dAt = 0; power.lastActivityAt = now; }
    if (woke) actor.awakeUntil = now + 20000;
    markActivity();
    if (fromPointer && woke) {
      actor.flying += 1; actor.seq = null; actor.pokeCount = 0; actor.lastPokeAt = now;
      startClip(actor, 'sulk', 1100, { mirror: true, sym: 'vein' });
      recordInteraction('sleepWakeGrumpy', actor.id, now);
      renderAllFrames(now);
      return;
    }

    if (actor.kind === 'cat') {
      const towerLen = getTowerMembers(actor.id).length;
      if (towerLen >= 2 && (prefs.prismaticCoat || (chromaGates.tuned && chromaGates.forged))) {
        while (chromaTapTimes.length && now - chromaTapTimes[0] > 2600) chromaTapTimes.shift();
        chromaTapTimes.push(now);
        if (chromaTapTimes.length >= 4) {
          chromaTapTimes.length = 0;
          actor.pokeCount = 0;
          toggleChromaResonance(now, actor);
          renderAllFrames(now);
          return;
        }
        startClip(actor, 'happy', 550, { sym: 'spark' });
        rb('poke', actor.kind, now);
        renderAllFrames(now);
        return;
      }
    }

    if (now - actor.lastPokeAt > 4500) actor.pokeCount = 0;
    actor.pokeCount += 1;
    actor.lastPokeAt = now;
    const inTower = getTowerMembers(actor.id).length >= 2;

    if (actor.pokeCount === 1) {
      const reaction = tapReactions[actor.kind];
      // Only the happy hop uses physics. Launching resets the grounded clip.
      if (reaction && random() < reaction.chance) {
        startClip(actor, reaction.pose, reaction.ms, { sym: 'spark' });
      } else {
        startClip(actor, 'happy', 750, { sym: 'spark' });
        if (fromPointer && !inTower) startEntityBallistic(actor, 0, -4.4, { anticipate: true, airPose: 'happy' });
      }
    } else if (actor.pokeCount === 2) {
      // 作废第 1 击可能挂起的 200ms 延迟弹射，防止 jiggle 被滞后弹飞打断
      actor.flying += 1;
      actor.seq = null;
      startClip(actor, 'jiggle', 950, { sym: 'note' });
    } else if (actor.pokeCount === 3) {
      actor.flying += 1;
      startClip(actor, 'tilt', 1100, { rot: -9, sym: 'q' });
    } else if (actor.pokeCount === 4) {
      startClip(actor, 'wow', 950, { sym: 'bang' });
      if (fromPointer && !inTower) startEntityBallistic(actor, 0, -3.2, { anticipate: true, airPose: 'wow' });
    } else {
      actor.flying += 1;
      actor.pokeCount = 0;
      startClip(actor, 'sulk', 3200, { mirror: true, sym: 'vein' });
    }
    rb('poke', actor.kind, now);
    renderAllFrames(now);
  };

  return { startClip, rstEnt, freezeMotion, isActorSleepingPose, triggerPoke };
}
