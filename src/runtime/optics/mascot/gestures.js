/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotGestures({
  power, later, activeMainActors, campActors, workingActors, partnerActor, behavior, rb,
  findDirectRider, resetHomePositions, playSeq, hopSteps, actorFree, crabsWave, renderAllFrames,
  startClip, faceToward, TICK, nowMs,
}) {
  // 原地整格小跳（减少动态 / 拖拽 / 叠叠乐 / 腾空时跳过，直接回调）
  const hop = (a, airPose, then) => {
    const now = nowMs();
    const partnerOnTop = Boolean(findDirectRider(a.id));
    if (power.reducedMotion || !actorFree(a, now) || partnerOnTop) {
      if (then) then();
      return;
    }
    playSeq(a, hopSteps(airPose), then);
  };

  // 扫视：转身 + 竖瞳偏向；up=true 时抬头
  const gaze = (a, dir, ms, up = false, sym = null) => {
    const now = nowMs();
    if (a.dragging || (a.overridePose === 'dangle' && now < a.overrideUntil)) return;
    startClip(a, 'gaze', ms, { face: dir === 'left' ? 'left' : 'right', param: up ? 1 : 0, sym: sym || undefined });
  };

  // Camp lead handoff swap & celebration
  const campHandoff = (prevCamp = null) => {
    const now = nowMs();
    if (now - behavior.lastHandoffAt < 700) return;
    behavior.lastHandoffAt = now;
    behavior.duetUntil = now + 1200;
    const workers = workingActors();
    const leader = workers[0] || null;
    if (!leader) {
      crabsWave(); rb('camp_handoff', [], now);
      renderAllFrames();
      return;
    }
    rb('camp_handoff', 1, now);
    const prevList = prevCamp ? campActors(prevCamp).filter((a) => !workers.includes(a)) : [];
    const old = prevList[0] || partnerActor();
    const hasOld = Boolean(old && old !== leader);
    const finish = () => {
      if (power.disposed) return;
      for (const w of workers) startClip(w, 'happy', 900, { sym: 'spark' });
      if (hasOld) startClip(old, 'lookNod', 1300, { face: faceToward(old, leader), param: 2 });
      crabsWave();
      renderAllFrames();
    };
    if (power.reducedMotion) {
      resetHomePositions(false);
      finish();
      return;
    }
    const jumpers = hasOld ? [...workers, old] : [...workers];
    let pending = jumpers.length;
    const done = () => {
      pending -= 1;
      if (pending === 0) finish();
    };
    for (const a of jumpers) hop(a, 'jiggle', done);
    later(TICK * 2, () => resetHomePositions(false));
  };

  const celebrateDone = () => {
    const mains = activeMainActors();
    if (!mains.length) {
      crabsWave();
      return;
    }
    const workers = workingActors();
    const workerSet = new Set(workers);
    const now = nowMs();
    for (const w of workers) {
      w.sym = 'heart';
      w.symUntil = now + 1500;
    }
    if (power.reducedMotion) {
      mains.forEach((a) =>
        startClip(
          a,
          workerSet.has(a) ? 'happy' : a.kind === 'whale' ? 'whaleSpout' : 'happy',
          900,
          workerSet.has(a) ? { sym: 'heart' } : {}
        )
      );
      return;
    }
    mains.forEach((a) => hop(a, 'jiggle'));
  };

  return { hop, gaze, campHandoff, celebrateDone };
}
