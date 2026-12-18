/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotStroll({
  hostEl, isPerf, rand, power, behavior, timers, actors, miniCrabs, activeMainActors, entHalfW,
  allActiveEnts, isStageResizing, readStageWidth, entBounds, entCx, getRestPositions, actorFree,
  stageBusy, hasDozeTransition, inTrans, canDrawNow, syncHeartbeat, TICK, max, min, round, abs, floor,
  random, clamp, nowMs,
}) {
  // Ecology hooks: wake, doze, camp handoff, notify
  const faceToward = (from, to) => (!from || !to || to.x >= from.x ? 'right' : 'left');

  // A quiet reading clock arms one trip. Only the trip needs animation ticks.
  const strollEnabled = () => power.quiet && !power.scrolling && !power.dozing && !power.reducedMotion && !isPerf() && canDrawNow();
  const pathClear = now => !stageBusy() && !inTrans() && !isStageResizing() && !hostEl.hasAttribute('data-cp-hop') &&
    now >= behavior.duetUntil && !hasDozeTransition(now) && !miniCrabs.some(m => m.act) &&
    activeMainActors().every(a => actorFree(a, now));
  let lastWalker = null;
  function planStroll() {
    const width = readStageWidth(), bounds = entBounds(false, width), homes = getRestPositions();
    const world = hostEl.querySelector('.cp-pet-world');
    const leftEdge = world ? world.offsetLeft + world.offsetWidth + 6 : 0;
    const neighbors = allActiveEnts(), routes = [];
    const radius = clamp(round(width * 0.25), 160, 220);
    let totalWeight = 0;
    for (const actor of activeMainActors()) {
      const home = homes[actor.id], cx = entCx(actor);
      // Stay in this pet's lane. Never push a neighbor or undo a manual drag.
      let lo = max(bounds.lo, home - radius, leftEdge + entHalfW(actor) - 48);
      let hi = min(bounds.hi, home + radius);
      for (const other of neighbors) {
        if (other === actor) continue;
        const gap = entHalfW(actor) + entHalfW(other) + 6;
        const x = entCx(other) - 48;
        if (entCx(other) < cx) lo = max(lo, x + gap);
        else hi = min(hi, x - gap);
      }
      if (actor.x < lo || actor.x > hi) continue;
      for (const dir of [-1, 1]) {
        const room = floor(min(96, dir < 0 ? actor.x - lo : hi - actor.x));
        if (room < 24) continue;
        totalWeight += room * (actor.id === lastWalker ? 0.25 : 1);
        routes.push({actor, dir, room, totalWeight});
      }
    }
    if (!routes.length) return null;
    const pick = random() * totalWeight;
    const {actor, dir, room} = routes.find(route => pick < route.totalWeight);
    const distance = round(rand(24, room));
    const ticks = Math.ceil(distance * 1000 / (rand(20, 36) * TICK)) + 2;
    return {actor, width, dir, start:actor.x, x:actor.x, distance, ticks, tick:0, phase:'turn'};
  }
  function queueStroll(delay = rand(8000, 18000)) {
    timers.strollTimer = setTimeout(() => {
      timers.strollTimer = 0;
      if (!strollEnabled()) return;
      if (stageBusy() || hostEl.matches?.(':hover')) return queueStroll();
      if (!pathClear(nowMs())) return queueStroll(3000);
      behavior.stroll = planStroll();
      if (!behavior.stroll) return queueStroll();
      lastWalker = behavior.stroll.actor.id;
      behavior.stroll.actor.el.setAttribute('data-cp-strolling', '');
      syncHeartbeat();
    }, delay);
  }
  function endStroll() {
    behavior.stroll?.actor.el.removeAttribute('data-cp-strolling');
    behavior.stroll = null;
  }
  function advanceStroll(now) {
    const {actor, width, start, x, dir, ticks, distance} = behavior.stroll;
    const clear = strollEnabled() && pathClear(now) && width === readStageWidth() &&
      actors[actor.id] === actor && abs(actor.x - x) < 0.01;
    const t = ++behavior.stroll.tick - 2;
    if (clear && t <= ticks + 2) {
      if (t <= 0) return actor;
      behavior.stroll.phase = t > ticks ? 'stop' : 'move';
      // Integrate two ticks of acceleration and braking around a constant cruise.
      const remaining = max(0, ticks - t);
      const travel = t < 2 ? t * t / 4 : remaining < 2 ? ticks - 2 - remaining * remaining / 4 : t - 1;
      behavior.stroll.x = actor.x = round((start + dir * distance * travel / (ticks-2)) * 100) / 100;
      return actor;
    }
    endStroll();
    if (strollEnabled()) queueStroll();
    return clear ? actor : null;
  }
  return { faceToward, strollEnabled, queueStroll, endStroll, advanceStroll };
}
