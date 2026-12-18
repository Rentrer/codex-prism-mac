/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotMiniBehavior({
  timers, power, later, actors, miniCrabs, activeMainActors, prefs, rb, entBounds, findDirectRider,
  resetHomePositions, renderAllFrames, startClip, stageBusy, TICK, max, min, round, abs, clamp, nowMs,
}) {
  const crabHostCenter = (mc) => 12 + mc.lastX + 20;
  const crabSafeX = (x) => { const b = entBounds(true); return clamp(round(x), b.lo, b.hi); };
  const crabMaxX = () => entBounds(true).hi;
  const nearestFreeCrab = (hx) => miniCrabs.filter((mc) => !mc.act || timers.tickIdx - mc.act.start < 0).sort((m1, m2) => abs(crabHostCenter(m1) - hx) - abs(crabHostCenter(m2) - hx))[0] || null;
  const actorFree = (a, now) => !a.dragging && !a.ballisticActive && !a.stackedOn && !a.seq && a.y === 0 && !(a.overridePose === 'dangle' && now < a.overrideUntil);
  const mkSeg = (ticks, x0, x1, sprite, ex) => ({ ticks, x0, x1, y0: 0, y1: 0, sprite, ...ex });
  const crabsWave = () => {
    if (!prefs.miniPileEnabled) return;
    miniCrabs.forEach((mc, idx) => {
      if (mc.act && mc.act.type === 'ride') return;
      const x = crabSafeX(mc.lastX);
      mc.act = { type: 'wave', start: timers.tickIdx + 1 + idx * 2, segs: [mkSeg(14, x, x, 'wave', { hop: true })] };
    });
  };
  const scatterCrabsNear = (hx) => {
    if (!prefs.miniPileEnabled || power.reducedMotion) return;
    let hit = 0;
    miniCrabs.forEach((mc, idx) => {
      if (mc.act && mc.act.type === 'ride') return;
      const d = crabHostCenter(mc) - hx;
      if (abs(d) >= 64) return;
      hit = 1;
      const dir = d >= 0 ? 1 : -1, x0 = crabSafeX(mc.lastX), far = crabSafeX(x0 + dir * 26);
      mc.act = {
        type: 'scatter', start: timers.tickIdx + (idx % 2),
        segs: [mkSeg(5, x0, far, 'walk', { arc: 6 }), mkSeg(4, far, far, 'still', { face: -dir }), mkSeg(9, far, x0, 'walk')],
      };
    });
    if (hit) rb('mini_crabs');
  };
  let crabSerial = 0;
  const runCrabChase = (force) => {
    const now = nowMs(), cat = actors.cat || activeMainActors().find((a) => a.kind === 'cat') || activeMainActors()[0];
    if (!cat || !prefs.miniPileEnabled || power.reducedMotion || power.dozing || !actorFree(cat, now) || (!force && stageBusy())) return false;
    const mc = nearestFreeCrab(cat.x + 48);
    if (!mc) return false;
    const x0 = crabSafeX(mc.lastX), crabLeft = x0 + 32 < cat.x + 48, tx = crabSafeX(crabLeft ? cat.x - 26 : cat.x + 58), catDir = crabLeft ? -1 : 1;
    const dist = abs(tx - x0), approach = clamp(round(dist / 7), 3, 36), flee = clamp(round(dist / 10), 4, 28);
    mc.act = {
      type: 'chase', start: timers.tickIdx + 1,
      segs: [mkSeg(approach, x0, tx, 'walk'), mkSeg(6, tx, tx, 'wave', { face: -catDir }), mkSeg(flee, tx, x0, 'walk', { hop: true })],
    };
    const serial = (crabSerial += 1), t0 = (approach + 1) * TICK;
    const alive = () => serial === crabSerial && !power.disposed && !power.reducedMotion && actors[cat.id] === cat && !cat.dragging && !cat.stackedOn && !power.dozing;
    later(t0, () => { if (alive()) { startClip(cat, 'wow', 500, { sym: 'bang' }); renderAllFrames(); } });
    later(t0 + 500, () => { if (alive()) startClip(cat, 'walk', 1200, { patrolDir: catDir, mirror: catDir > 0, sym: 'spark', symDurationMs: 600 }); });
    later(t0 + 1750, () => { if (alive()) { startClip(cat, 'tilt', 900, { rot: -9, sym: 'q' }); renderAllFrames(); } });
    later(t0 + 2750, () => {
      if (alive() && !stageBusy()) resetHomePositions(true);
    });
    return true;
  };

  // Mini-crab head-ride hop & dismount
  const runCrabRide = (force) => {
    const now = nowMs();
    const clawd = actors.clawd || activeMainActors().find((a) => a.kind === 'clawd') || activeMainActors()[0];
    if (!clawd || !prefs.miniPileEnabled || power.reducedMotion || power.dozing || prefs.yieldMode !== 'none') return false;
    if (!actorFree(clawd, now) || findDirectRider(clawd.id)) return false;
    if (!force && stageBusy()) return false;
    const mc = nearestFreeCrab(clawd.x + 48);
    if (!mc) return false;
    const x0 = crabSafeX(mc.lastX);
    const clawdX0 = clawd.x;
    // 宿主头顶（Clawd 33px，cat/dragon/whale 30px）减去迷你蟹脚底距宿主底 11px → -22px / -19px
    const headX = crabSafeX(round(clawd.x + 16));
    const headY = clawd.kind === 'clawd' ? -22 : -19;
    const side = x0 + 32 < clawd.x + 48 ? -1 : 1;
    const sideX = crabSafeX(headX + side * 36);
    const approach = max(1, min(36, round(abs(sideX - x0) / 7)));
    const SIT = 22;
    const act = {
      type: 'ride',
      start: timers.tickIdx + 1,
      segs: [
        mkSeg(approach, x0, sideX, 'walk'),
        mkSeg(4, sideX, headX, 'trick', { y1: headY, arc: 10 }),
        mkSeg(SIT, headX, headX, 'sit', { y0: headY, y1: headY, face: -side }),
        mkSeg(4, headX, sideX, 'trick', { y0: headY, arc: 8 }),
        mkSeg(max(2, approach), sideX, x0, 'walk'),
      ],
      // 宿主被拖走 / 移除 / 起飞 / 位移 / 叠叠乐时，蟹立即放弃骑头回到原位
      abort: (segIdx) =>
        segIdx >= 1 &&
        segIdx <= 3 &&
        (actors[clawd.id] !== clawd ||
          clawd.dragging ||
          clawd.stackedOn ||
          findDirectRider(clawd.id) ||
          clawd.y !== 0 ||
          abs(clawd.x - clawdX0) > 2 ||
          prefs.yieldMode !== 'none' ||
          power.dozing),
      onAbort: () => {
        if (clawd.overridePose === 'carry') clawd.overrideUntil = 0;
      },
    };
    mc.act = act;
    const tLand = (1 + approach + 4) * TICK;
    later(tLand, () => {
      if (mc.act !== act || actors[clawd.id] !== clawd) return;
      startClip(clawd, 'carry', SIT * TICK + 60);
      renderAllFrames();
    });
    later(tLand + (SIT + 4) * TICK, () => {
      if (mc.act !== act || actors[clawd.id] !== clawd) return;
      startClip(clawd, 'happy', 700, { sym: 'spark' });
      renderAllFrames();
    });
    rb('mini_crabs', 0, now);
    return true;
  };

  return { crabHostCenter, crabSafeX, actorFree, mkSeg, crabsWave, scatterCrabsNear, runCrabChase, runCrabRide };
}
