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
  let lastWalker = null, lastWeather = '', nextReaction = 0;
  // Fade a short trail on the same heartbeat as the walk. No animation timers.
  const tracks = [];
  function clearTracks() {
    for (const mark of tracks) mark.remove();
    tracks.length = 0;
  }
  function updateTracks(trip, now) {
    if (hostEl.dataset?.weather !== 'snow' || trip.actor.kind === 'whale') return clearTracks();
    if (trip.phase === 'move' && abs(trip.x - (trip.lastPrint ?? trip.start)) >= 10) {
      trip.lastPrint = trip.x;
      trip.leftFoot = !trip.leftFoot;
      const mark = hostEl.ownerDocument.createElement('i');
      mark.className = 'cp-snow-track';
      mark.setAttribute('aria-hidden','true');
      mark.style.left = round(trip.x + 46 - trip.dir * 14) + 'px';
      mark.style.bottom = trip.leftFoot ? '10px' : '13px';
      mark.born = now;
      hostEl.append(mark);
      tracks.push(mark);
      if (tracks.length > 4) tracks.shift().remove();
    }
    while (tracks.length && now - tracks[0].born >= 1300) tracks.shift().remove();
    for (const mark of tracks) mark.style.opacity = String(0.8 * (1 - (now - mark.born) / 1300));
  }
  // Use the existing quiet clock. One pet can react at the end of a trip,
  // or in place if the available lane is too short to walk.
  function beginReaction(trip, now) {
    const weather = hostEl.dataset?.weather;
    if (!weather || (weather === lastWeather && now < nextReaction)) return false;
    lastWeather = weather;
    nextReaction = now + rand(24000, 36000);
    trip.phase = 'weather';
    trip.weather = weather;
    trip.reactionAt = now;
    trip.actor.el.removeAttribute('data-cp-strolling');
    trip.actor.el.setAttribute('data-cp-weather-reaction', weather);
    return true;
  }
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
      if (behavior.stroll) {
        lastWalker = behavior.stroll.actor.id;
        behavior.stroll.actor.el.setAttribute('data-cp-strolling', '');
      } else {
        const idle = activeMainActors();
        const actor = idle[floor(random() * idle.length)];
        if (!actor) return queueStroll();
        const trip = {actor, width:readStageWidth(), x:actor.x};
        if (!beginReaction(trip, nowMs())) return queueStroll();
        behavior.stroll = trip;
      }
      syncHeartbeat();
    }, delay);
  }
  function endStroll() {
    if (!behavior.stroll) return;
    clearTracks();
    const {actor, phase} = behavior.stroll;
    actor.el.removeAttribute(phase === 'weather' ? 'data-cp-weather-reaction' : 'data-cp-strolling');
    behavior.stroll = null;
  }
  function advanceStroll(now) {
    const trip = behavior.stroll;
    const {actor, width, start, x, dir, ticks, distance} = trip;
    const clear = strollEnabled() && pathClear(now) && width === readStageWidth() &&
      actors[actor.id] === actor && abs(actor.x - x) < 0.01;
    if (trip.phase === 'weather') {
      if (tracks.length) updateTracks(trip, now);
      if (clear && hostEl.dataset.weather === trip.weather && now - trip.reactionAt < 18*TICK) return actor;
    } else if (clear && ++trip.tick <= ticks + 4) {
      const t = trip.tick - 2;
      if (t <= 0) return actor;
      trip.phase = t > ticks ? 'stop' : 'move';
      // Integrate two ticks of acceleration and braking around a constant cruise.
      const remaining = max(0, ticks - t);
      const travel = t < 2 ? t * t / 4 : remaining < 2 ? ticks - 2 - remaining * remaining / 4 : t - 1;
      trip.x = actor.x = round((start + dir * distance * travel / (ticks-2)) * 100) / 100;
      updateTracks(trip, now);
      return actor;
    }
    if (clear && trip.phase === 'stop' && beginReaction(trip, now)) return actor;
    endStroll();
    if (strollEnabled()) queueStroll();
    return clear ? actor : null;
  }
  return { faceToward, strollEnabled, queueStroll, endStroll, advanceStroll };
}
