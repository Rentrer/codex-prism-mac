/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotPhysics({
  simulation: { later, rAF, syncTower, chooseObstacleAction },
  stageDom: { reclaimStageVram, getEnt, isMiniEnt, entHalfW, mountStepH, allActiveEnts, maxTowerDepthAllowed },
  towers: {
    stageBoundsX, clampActorX, entCx, setCx, findDirectRider, getTowerRoot, getTowerMembers, getStackTop,
    footYOf, syncStack, enforceGroundSeparation,
  },
  motion: { resolvePoseFor, syncDirectMotionDomAttr, applyActorTransform },
  miniBehavior: { scatterCrabsNear },
  renderer: { renderAllFrames },
  clips: { startClip, rstEnt },
  duets: { stageBusy },
  stageState: { timers, power },
  cast: { activeMainActors },
  host: { isHostSleeping, isDocHidden },
  numbers: { max, min, abs, clamp, nowMs, PX, TICK, isFin },
  choreography: { playSeq, seqTotalMs, landingSteps, recordInteraction, rb, canTriggerPair },
}) {
  const trySnapOntoTower = (mover, now = nowMs()) => {
    if (!mover || mover.dragging) return false;
    const moverChain = getTowerMembers(mover.id), maxDepth = maxTowerDepthAllowed(), moverCx = entCx(mover), moverFootY = mover.y || 0, seenRoots = new Set(moverChain);
    for (const cand of allActiveEnts()) {
      const root = getTowerRoot(cand.id);
      if (!root || seenRoots.has(root.id)) continue;
      seenRoots.add(root.id);
      if (root.dragging || root.ballisticActive || root.leap || (root.y || 0) < -4) continue;
      if (!isMiniEnt(root) && now < root.overrideUntil && ['onFire', 'siren', 'spinHop'].includes(root.overridePose)) continue;
      const baseChain = getTowerMembers(root.id);
      if (baseChain.length + moverChain.length > maxDepth) continue;
      const top = getEnt(baseChain[baseChain.length - 1]);
      if (!top || top.dragging || top.ballisticActive || top.leap || ((top.y || 0) < -2 && !top.stackedOn)) continue;
      const perchY = footYOf(top) - mountStepH(top.id, mover);
      if (abs(moverCx - entCx(top)) <= 28 && moverFootY >= perchY - 24 && moverFootY <= perchY + 20) {
        rstEnt(mover, { keepFly: true });
        mover.stackedOn = top.id; mover.y = mover.perchUntil = 0;
        if (!isMiniEnt(mover)) { mover.overridePose = 'happy'; mover.overrideUntil = now + 950; mover.sym = 'heart'; mover.symUntil = now + 1100; playSeq(mover, [['happy', 1, 2, -1]]); }
        syncStack(); rb('tower_stack', 't:' + top.id, now); renderAllFrames(now); return true;
      }
    }
    return false;
  };
  const startGravitySettle = (subRoot, targetHolderId) => {
    if (!subRoot) return;
    const subLen = getTowerMembers(subRoot.id).length;
    const landSettle = (holder, playAnim) => {
      subRoot.ballisticActive = false; subRoot.vx = subRoot.vy = subRoot.rot = subRoot.y = 0;
      if (holder) {
        subRoot.stackedOn = holder.id;
        if (playAnim && !isMiniEnt(subRoot)) playSeq(subRoot, [['idle', 1, 2, -1]]);
        syncStack();
      } else {
        subRoot.stackedOn = null;
        if (playAnim && !isMiniEnt(subRoot)) playSeq(subRoot, landingSteps(1));
        enforceGroundSeparation();
      }
    };
    if (power.reducedMotion) {
      subRoot.flying += 1;
      const holder = targetHolderId ? getEnt(targetHolderId) : null;
      landSettle(holder && !holder.dragging && getTowerMembers(holder.id).length + subLen <= maxTowerDepthAllowed() ? holder : null, false);
      renderAllFrames(); return;
    }
    const settleId = (subRoot.flying += 1);
    subRoot.flightOwner = settleId;
    subRoot.ballisticActive = true;
    syncDirectMotionDomAttr(subRoot, isMiniEnt(subRoot) ? subRoot.canvas : subRoot.el);
    let vy = 0.65, prev = nowMs();
    const step = (now) => {
      if (power.disposed || settleId !== subRoot.flying || subRoot.dragging) { if (power.disposed || subRoot.dragging || subRoot.flightOwner === settleId) subRoot.ballisticActive = false; return; }
      const k = max(0.5, min(2.5, (now - prev) / 16.6667)); prev = now;
      let holder = targetHolderId ? getEnt(targetHolderId) : null;
      if (holder && (holder.dragging || getTowerMembers(holder.id).includes(subRoot.id) || getTowerMembers(holder.id).length + subLen > maxTowerDepthAllowed())) holder = null;
      const goalY = holder ? footYOf(holder) - mountStepH(holder.id, subRoot) : 0;
      if (isDocHidden() || isHostSleeping() || power.parked) { landSettle(holder, false); syncTower(subRoot, now); reclaimStageVram(); return; }
      if (holder) { const curCx = entCx(subRoot); setCx(subRoot, curCx + (entCx(holder) - curCx) * min(1, 0.35 * k)); }
      vy = min(14, vy + 0.54 * k); subRoot.y += vy * k; subRoot.vy = vy;
      if (subRoot.y >= goalY) { landSettle(holder, true); syncTower(subRoot, now); renderAllFrames(now); return; }
      syncStack(); syncTower(subRoot, now); rAF(step);
    };
    rAF(step);
  };
  const detachWithGravitySettle = (pulledId) => {
    const pulled = getEnt(pulledId);
    if (!pulled) return;
    const lowerHolderId = pulled.stackedOn || null, upperRider = findDirectRider(pulledId);
    if (upperRider) {
      const riderStartFootY = footYOf(upperRider), riderStartCx = entCx(upperRider);
      upperRider.stackedOn = null; upperRider.perchUntil = 0;
      rstEnt(upperRider, { keepFly: true });
      setCx(upperRider, riderStartCx); upperRider.y = riderStartFootY;
    }
    pulled.stackedOn = null; pulled.perchUntil = 0;
    if (upperRider) startGravitySettle(upperRider, lowerHolderId);
  };
  const dismountRidersSideHop = (baseId) => {
    const chain = getTowerMembers(baseId), idx = chain.indexOf(baseId);
    if (idx < 0 || idx >= chain.length - 1) return false;
    const snapshots = chain.slice(idx + 1).map((id) => getEnt(id)).filter(Boolean).map((r) => ({ r, footY: footYOf(r), cx: entCx(r) }));
    for (const s of snapshots) { s.r.stackedOn = null; s.r.perchUntil = 0; rstEnt(s.r, { keepFly: true }); s.r.y = s.footY; setCx(s.r, s.cx); }
    snapshots.forEach((s, i) => {
      const dir = i % 2 === 0 ? -1 : 1;
      if (power.reducedMotion) { setCx(s.r, s.cx + dir * (28 + i * 18)); s.r.y = 0; }
      else { const isM = isMiniEnt(s.r); startEntityBallistic(s.r, dir * ((isM ? 2.6 : 2.8) + i * 0.6), (isM ? -3.5 : -3.8) - i * 0.4, { noSnap: true }); }
    });
    if (power.reducedMotion) { enforceGroundSeparation(); renderAllFrames(); }
    return true;
  };
  const triggerObstacleEncounter = (moverId, obstacleId, forcedAction = null) => {
    const mover = getEnt(moverId), obs = getEnt(obstacleId);
    if (!mover || !obs || mover.id === obs.id) return null;
    const now = nowMs(), obsRoot = getTowerRoot(obs.id) || obs;
    if (obsRoot.id === mover.id) return null;
    const moverCx = entCx(mover), obsCx = entCx(obsRoot), dir = moverCx <= obsCx ? 1 : -1;
    const landCx = obsCx + dir * (entHalfW(obsRoot) + entHalfW(mover) + 12), { minX, maxX } = stageBoundsX(), mHw = entHalfW(mover);
    const canLeap = landCx >= minX + mHw + 2 && landCx <= maxX - mHw - 2, obsTowerLen = getTowerMembers(obsRoot.id).length;
    const canPerch = getTowerMembers(mover.id).length === 1 && obsTowerLen < maxTowerDepthAllowed();
    let action = forcedAction || chooseObstacleAction({ canLeap, canPerch });
    if (action === 'autoPerch' && !canPerch) action = canLeap ? 'leapfrog' : 'greetTurn';
    if (action === 'leapfrog' && !canLeap) action = canPerch ? 'autoPerch' : 'greetTurn';
    if (action === 'leapfrog') {
      const peak = min(62, 26 + max(0, obsTowerLen - 1) * 14);
      rstEnt(mover, { keepFly: true });
      if (power.reducedMotion) { setCx(mover, landCx); mover.y = 0; enforceGroundSeparation(); }
      else {
        mover.leap = { cx0: moverCx, cx1: landCx, peak, startTick: timers.tickIdx, ticks: 6, landOnto: null };
        if (!isMiniEnt(mover)) { mover.faceDir = dir > 0 ? 'right' : 'left'; mover.sym = 'spark'; mover.symUntil = now + 750; }
      }
    } else if (action === 'autoPerch') {
      const top = getStackTop(obsRoot.id);
      rstEnt(mover, { keepFly: true });
      if (power.reducedMotion) { mover.stackedOn = top.id; mover.y = 0; mover.perchUntil = now + 7200; syncStack(); }
      else {
        mover.leap = { cx0: moverCx, cx1: entCx(top), peak: max(26, abs(footYOf(top) - mountStepH(top.id, mover)) + 10), startTick: timers.tickIdx, ticks: 5, landOnto: top.id };
        if (!isMiniEnt(obsRoot) && !obsRoot.dragging && !obsRoot.stackedOn) startClip(obsRoot, 'walk', 2800, { patrolDir: dir });
      }
    } else {
      action = 'greetTurn';
      if (isMiniEnt(mover)) { mover.act = null; mover.bumpUntilTick = timers.tickIdx + 6; mover.blinkAt = timers.tickIdx; mover.dir = -dir; setCx(mover, moverCx - dir * 4); }
      else {
        mover.nextBlinkTick = timers.tickIdx; mover.patrolDir = -dir;
        startClip(mover, mover.kind === 'clawd' ? 'wave' : 'tilt', 560, { face: dir > 0 ? 'right' : 'left', sym: 'note', rot: mover.kind === 'cat' ? -8 : 0 });
        later(520, () => { if (!power.disposed && !stageBusy() && !power.reducedMotion && !power.dozing && !mover.dragging && !mover.stackedOn) startClip(mover, 'walk', 2000, { patrolDir: -dir }); });
      }
      if (isMiniEnt(obsRoot)) { obsRoot.bumpUntilTick = timers.tickIdx + 5; obsRoot.blinkAt = timers.tickIdx; }
      else { obsRoot.nextBlinkTick = timers.tickIdx; obsRoot.nodY = PX; obsRoot.nodUntil = now + 180; }
    }
    recordInteraction(action, `${mover.id}->${obsRoot.id}`, now); renderAllFrames(now);
    return action;
  };

  // 统一主宠 + 迷你蟹弹道物理循环
  const launchEntity = (ent, vx0, vy0, bopts = {}) => {
    const mini = isMiniEnt(ent), flightId = (ent.flying += 1);
    // 仅由当前持有弹道的循环在被作废时清除 ballisticActive，防止残留标记让落地兜底永久跳过
    ent.flightOwner = flightId;
    const reboundX = !mini && typeof bopts.reboundTargetX === 'number' && isFin(bopts.reboundTargetX) ? bopts.reboundTargetX : null;
    const vLim = mini ? 14 : 18, maxVx = reboundX !== null ? 64 : vLim;
    let vx = clamp(vx0, -maxVx, maxVx), vy = clamp(vy0, -vLim, vLim), bounces = 0, scattered = false;
    rstEnt(ent, { keepFly: true, keepVel: true, keepBallistic: true });
    ent.ballisticActive = true;
    if (!mini) {
      ent.reboundNoBump = !!bopts.reboundNoBump;
      ent.overridePose = bopts.airPose || 'dangle';
      ent.overrideUntil = nowMs() + 3000;
    }
    syncDirectMotionDomAttr(ent, mini ? ent.canvas : ent.el);
    let prev = nowMs();
    const step = (now) => {
      if (power.disposed || flightId !== ent.flying || ent.dragging) { if (power.disposed || ent.dragging || ent.flightOwner === flightId) ent.ballisticActive = false; return; }
      if (isDocHidden() || isHostSleeping() || power.parked) {
        if (reboundX !== null) ent.x = clampActorX(reboundX, false);
        if (!mini) ent.reboundNoBump = false;
        rstEnt(ent, { keepFly: true }); ent.y = 0; enforceGroundSeparation();
        if (!mini) applyActorTransform(ent, now); else syncTower(ent, now);
        reclaimStageVram();
        return;
      }
      const k = max(0.5, min(2.5, (now - prev) / 16.6667)); prev = now;
      vy += (mini ? 0.46 : 0.44) * k;
      const drag = Math.pow(mini ? 0.985 : 0.988, k); vx *= drag; vy *= drag;
      const { minX, maxX } = stageBoundsX(0, false), mainMinX = minX - 26, mainMaxX = max(mainMinX, maxX - 70);
      const clampBounceX = (x, lo, hi) => { if (x < lo || x > hi) vx *= -0.45; return clamp(x, lo, hi); };
      if (mini) {
        setCx(ent, clampBounceX(entCx(ent) + vx * k, minX + 13, maxX - 13)); ent.y = max(-180, (ent.y || 0) + vy * k);
      } else {
        ent.x += vx * k; ent.y += vy * k;
        if (reboundX !== null) {
          const targetX = clamp(reboundX, mainMinX, mainMaxX);
          if ((vx >= 0 && ent.x > targetX) || (vx < 0 && ent.x < targetX)) { ent.x = targetX; vx = 0; }
        }
        ent.x = clampBounceX(ent.x, mainMinX, mainMaxX);
        if (ent.y < -180) { ent.y = -180; vy = -0.45 * vy; }
      }
      ent.vx = vx; ent.vy = vy;
      if (!bopts.noSnap && vy >= 0 && trySnapOntoTower(ent, now)) return;
      if (!mini && !bopts.reboundNoBump) {
        for (const other of activeMainActors()) {
          if (other === ent) continue;
          if (!other.reboundNoBump && !other.dragging && !other.stackedOn && !ent.stackedOn && abs(ent.x - other.x) < 42 && abs(ent.y - other.y) < 22 && ((ent.x < other.x && vx > 0.35) || (ent.x >= other.x && vx < -0.35)) && canTriggerPair('ballistic', now, 650)) {
            const sign = ent.x < other.x ? -1 : 1, incomingVx = vx;
            ent.x = clampActorX(other.x + sign * 42, false);
            vx = -incomingVx * 0.46; if (abs(vx) < 1.6) vx = sign * 1.8;
            ent.sym = 'sweat'; ent.symUntil = now + 750;
            startClip(other, 'wow', 800, { sym: 'bang', face: sign < 0 ? 'left' : 'right' });
            startEntityBallistic(other, clamp(incomingVx * 0.62 || -sign * 2.6, -7.2, 7.2), -2.7);
            recordInteraction('ballisticBump', `${ent.id}->${other.id}`, now);
            renderAllFrames(now);
            break;
          }
        }
      }
      if (ent.y >= 0) {
        ent.y = 0;
        if (!mini && !scattered) { scattered = true; scatterCrabsNear(ent.x + 48); }
        if (abs(vy) > (mini ? 2.6 : 2.4) && bounces < (mini ? 1 : 2)) {
          vy = -vy * (mini ? 0.32 : 0.36); vx *= mini ? 0.78 : 0.82; bounces += 1;
          if (!mini) playSeq(ent, [['flat', 1, 2, 0]]);
        } else {
          const impact = abs(vy);
          if (reboundX !== null) ent.x = clamp(reboundX, mainMinX, mainMaxX);
          if (!mini) ent.reboundNoBump = false;
          rstEnt(ent, { keepFly: true });
          if (!mini) {
            const steps = landingSteps(impact > 1.2 || bounces > 0 ? 2 : 1);
            playSeq(ent, steps);
            if (ent.throws >= 3) { ent.throws = 0; startClip(ent, 'angry', 1400 + seqTotalMs(steps), { sym: 'vein' }); rb('toss_angry', ent.kind, now); }
          }
          enforceGroundSeparation();
          if (!mini) applyActorTransform(ent, now); else syncTower(ent, now);
          renderAllFrames(now);
          return;
        }
      }
      ent.rot = clamp(-vx * 0.65, -14, 14); ent.vx = vx; ent.vy = vy;
      syncStack();
      if (mini) syncTower(ent, now);
      else { applyActorTransform(ent, now); if (resolvePoseFor(ent, now) !== ent.lastRender.poseKey) renderAllFrames(now); }
      rAF(step);
    };
    rAF(step);
  };
  const startEntityBallistic = (ent, vx0, vy0, bopts = {}) => {
    if (!ent) return;
    const mini = isMiniEnt(ent);
    if (!mini && Math.hypot(vx0, vy0) > 2.2) dismountRidersSideHop(ent.id);
    if (power.reducedMotion) {
      rstEnt(ent, { keepPose: !mini && ent.overridePose !== 'dangle' });
      if (!mini && typeof bopts.reboundTargetX === 'number' && isFin(bopts.reboundTargetX)) ent.x = clampActorX(bopts.reboundTargetX, false);
      if (bopts.noSnap || !trySnapOntoTower(ent, nowMs())) {
        ent.y = 0; enforceGroundSeparation();
        if (!mini) applyActorTransform(ent); else syncTower(ent);
        renderAllFrames();
      }
      return;
    }
    if (!mini && bopts.anticipate && ent.y === 0 && !ent.stackedOn) {
      const prepId = (ent.flying += 1);
      ent.ballisticActive = false;
      playSeq(ent, [['squash', 2, 2, -1]]);
      later(TICK * 2, () => { if (ent.flying === prepId && !ent.dragging) launchEntity(ent, vx0, vy0, bopts); });
      return;
    }
    launchEntity(ent, vx0, vy0, bopts);
  };

  return { trySnapOntoTower, detachWithGravitySettle, dismountRidersSideHop, triggerObstacleEncounter,
    startEntityBallistic };
}
