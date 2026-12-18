/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotNotifications({
  power, isWindowBlurred, timers, isVramSleepState, later, actors, miniCrabs, activeMainActors,
  workingActors, prefs, chromaGates, behavior, rb, recordInteraction, effects, getWallNow,
  renderHabitatProp, readStageWidth, clampActorX, entCx, footYOf, spawnChromaBurst, resetHomePositions,
  crabSafeX, mkSeg, crabsWave, renderAllFrames, startClip, faceToward, syncHeartbeat, markActivity,
  hop, gaze, campHandoff, celebrateDone, PX, round, isFin, hasOwn, nowMs,
}) {
  // 9 Slash command micro-theaters (2.4-2.8s, then 0fps)
  behavior.lastVialWarnAt = 0;
  const SLASH_HANDLERS = {
    plan(workers, partners, fP) {
      for (const w of workers) startClip(w, 'slashPlan', 2600);
      for (const p of partners) {
        startClip(p, 'tilt', 1300, { rot: -8, sym: 'q', face: fP(p) });
        later(1350, () => { if (!power.disposed && actors[p.id] === p) startClip(p, 'lookNod', 1200, { face: fP(p), param: 2 }); });
      }
    },
    goal(workers, partners) {
      for (const w of workers) startClip(w, 'slashGoal', 2600);
      for (const p of partners) startClip(p, 'salute', 2400, { sym: 'spark' });
    },
    boost(workers, partners) {
      for (const w of workers) {
        startClip(w, 'slashBoost', 2600);
        if (!power.reducedMotion) { spawnChromaBurst(entCx(w), footYOf(w) - 18, 12, false); hop(w, 'slashBoost'); }
      }
      for (const p of partners) startClip(p, 'wow', 2200, { sym: 'spark' });
    },
    teamwork(workers, partners) {
      for (const w of workers) startClip(w, 'slashTeam', 2800);
      for (const p of partners) startClip(p, 'salute', 2600, { sym: 'spark' });
      if (prefs.miniPileEnabled) {
        const mid = round(readStageWidth() * 0.45);
        miniCrabs.forEach((mc, idx) => {
          if (mc.act?.type === 'ride') return;
          const x0 = crabSafeX(mc.lastX), tx = crabSafeX(mid + (idx - 1) * 28);
          mc.act = {
            type: 'wave', start: timers.tickIdx + 1,
            segs: [mkSeg(6, x0, tx, 'walk'), mkSeg(14, tx, tx, 'wave', { hop: true }), mkSeg(6, tx, x0, 'walk')],
          };
        });
      }
    },
    browser(workers, partners) {
      for (const w of workers) {
        const startX = w.x, dir = startX > readStageWidth() * 0.5 ? -1 : 1;
        startClip(w, 'slashBrowser', 2600, { mirror: dir < 0 });
        if (!power.reducedMotion && !w.stackedOn && !w.dragging) {
          w.x = clampActorX(startX + dir * 28);
          later(2200, () => { if (!power.disposed && actors[w.id] === w && !w.dragging && !w.stackedOn) resetHomePositions(true); });
        }
      }
      for (const p of partners) startClip(p, 'wow', 2200, { sym: 'spark' });
    },
    compact() {
      for (const a of activeMainActors()) startClip(a, 'slashCompact', 2800, a.kind === 'cat' || a.kind === 'whale' ? { mirror: true } : {});
    },
    schedule(workers, partners, fP) {
      effects.scheduleWatchUntil = getWallNow() + 18e5;
      renderHabitatProp(true);
      for (const w of workers) startClip(w, 'slashSchedule', 2600);
      for (const p of partners) startClip(p, 'lookNod', 2200, { face: fP(p), param: 3 });
    },
    'grill-me'(workers, partners, fP) {
      for (const w of workers) startClip(w, 'slashGrill', 2600);
      for (const p of partners) startClip(p, 'lookNod', 2400, { face: fP(p), param: 4 });
    },
    learn() {
      for (const a of activeMainActors()) startClip(a, a.kind === 'cat' || a.kind === 'dragon' ? 'slashLearnBook' : 'slashLearnBulb', 2600);
    },
  };
  const runSlashTheater = (rawCmd) => {
    const cmd = String(rawCmd || '').replace(/^\/+/, '').trim().toLowerCase();
    const norm = cmd === 'swarm' ? 'teamwork' : cmd;
    const fn = cmd && !power.disposed && hasOwn(SLASH_HANDLERS, norm) ? SLASH_HANDLERS[norm] : null;
    if (!fn) return false;
    const now = nowMs();
    const workers = workingActors();
    const leader = workers[0] || null;
    const partners = activeMainActors().filter((a) => !workers.includes(a));
    behavior.duetUntil = now + 2900;
    fn(workers, partners, (p) => faceToward(p, leader));
    recordInteraction('slash:' + norm, leader ? leader.id : 'minis', now);
    return true;
  };

  const NOTIFY = {
    activity() {},
    'slash-cmd'(p) { if (!runSlashTheater(p?.cmd)) NOTIFY.send(); },
    'effort-tier'(p) {
      const tier = String(p?.tier || '').toLowerCase();
      if (tier !== 'high' && tier !== 'xhigh') return;
      const workers = workingActors();
      if (!workers.length) return;
      for (const w of workers) {
        startClip(w, 'slashBoost', 2200, { sym: 'spark' });
        if (!power.reducedMotion) spawnChromaBurst(entCx(w), footYOf(w) - 16, 6, true);
      }
      recordInteraction('effort-tier:' + tier, workers[0].id, nowMs());
    },
    'vial-high'() {
      const wallNow = Date.now(), mains = activeMainActors();
      if (wallNow - behavior.lastVialWarnAt < 600000 || !mains.length) return;
      behavior.lastVialWarnAt = wallNow;
      const leftPet = mains.reduce((best, cur) => (cur.x < best.x ? cur : best), mains[0]);
      if (leftPet.dragging || leftPet.stackedOn) return;
      const origX = leftPet.x;
      if (!power.reducedMotion) leftPet.x = clampActorX(16);
      startClip(leftPet, 'worry', 2200, { face: 'left', mirror: true, sym: 'sweat' });
      recordInteraction('vial-high', leftPet.id, nowMs());
      later(2300, () => {
        if (!power.disposed && actors[leftPet.id] === leftPet && !leftPet.dragging && !leftPet.stackedOn) {
          leftPet.x = clampActorX(origX); resetHomePositions(true); renderAllFrames();
        }
      });
    },
    'aura-complete'() {
      const now = nowMs(), mains = activeMainActors();
      if (!mains.length) { crabsWave(); recordInteraction('aura-complete', 'minis', now); return; }
      behavior.duetUntil = now + 2200;
      const cat = mains.find((a) => a.kind === 'cat'), clawd = mains.find((a) => a.kind === 'clawd');
      for (const a of mains) {
        if (a.kind === 'dragon') startClip(a, 'dragonFlame', 2000, { sym: 'spark' });
        else if (a.kind === 'whale') startClip(a, 'whaleSpout', 2000, { sym: 'heart' });
        else if (a.kind === 'cat') startClip(a, 'happy', 2000, { face: clawd ? faceToward(a, clawd) : 'left', sym: 'spark' });
        else startClip(a, 'happy', 2000, { face: cat ? faceToward(a, cat) : 'right', sym: 'heart' });
      }
      if (!power.reducedMotion) mains.forEach((a) => hop(a, 'happy'));
      recordInteraction('aura-complete', mains.length > 2 ? 'multi' : 'clawd-cat', now);
    },
    campSwitch() { campHandoff(); },
    'model-shift'() { chromaGates.tuned = true; for (const w of workingActors()) gaze(w, 'left', 800, true, 'spark'); rb('camp_handoff', 1); },
    'vial-opened'() { chromaGates.tuned = true; activeMainActors().forEach((a) => gaze(a, 'left', 820, false, 'spark')); },
    'code-copied'() {
      chromaGates.forged = true; const now = nowMs();
      for (const w of workingActors()) { w.nodY = PX; w.nodUntil = now + 180; w.sym = 'note'; w.symUntil = now + 850; }
      rb('code_copied', 1, now);
    },
    'files-changed'() { chromaGates.forged = true; for (const w of workingActors()) startClip(w, 'salute', 780, { sym: 'spark' }); rb('files_changed', 1); },
    complete() { chromaGates.forged = true; celebrateDone(); rb('task_complete'); },
    orchestrator(p) { prefs.orchestrator = !!p.on; if (prefs.orchestrator) { activeMainActors().forEach((a) => gaze(a, 'left', 900, true, 'spark')); rb('camp_handoff', 1); } },
    'task-error'() { for (const w of workingActors()) startClip(w,'taskOops',2200,{sym:'sweat'}); },
    'task-stop'() { for (const w of workingActors()) startClip(w,'lookNod',840,{param:1}); },
    'task-finish'(p) {
      celebrateDone();
      for (const w of workingActors()) spawnChromaBurst(entCx(w),footYOf(w)-18,12,false);
      if (!p.preview) { chromaGates.forged = true; rb('task_complete'); }
    },
    streamDone(p) {
      if (p.error) { activeMainActors().forEach((a) => startClip(a, 'worry', 1500, { sym: 'sweat' })); return; }
      chromaGates.forged = true; celebrateDone(); rb('task_complete');
    },
    ripple(p) {
      const x = Number(p.x);
      if (!isFin(x)) return;
      for (const a of activeMainActors()) {
        const dir = x < a.x + 48 ? 'left' : 'right';
        gaze(a, dir, 700);
        if (a.kind === 'cat' || a.kind === 'dragon') { a.forceTwitchStart = timers.tickIdx; a.forceTwitchSide = dir === 'left' ? 'L' : 'R'; }
      }
      rb('ripple_gaze');
    },
    send() {
      const workers = workingActors(), leader = workers[0] || null;
      if (!leader) { crabsWave(); rb('send_salute', []); return; }
      for (const w of workers) startClip(w, 'salute', 900, { sym: 'spark' });
      for (const p of activeMainActors()) if (!workers.includes(p)) startClip(p, 'lookNod', 1200, { face: faceToward(p, leader), param: 2 });
      rb('send_salute', 1);
    },
    'host-sleep'(p) { power.hostSleep = !!(p?.sleep); syncVis(); },
    'roof-land'() {
      if (power.reducedMotion || power.dozing || prefs.yieldMode === 'peek' || isVramSleepState()) return;
      for (const a of activeMainActors()) if (!a.dragging && !a.seq) startClip(a, 'squash', 240);
    },
  };
  const syncVis = () => {
    syncHeartbeat(); // Also frees the backing stores during sleep.
    // Visibility can recover before focus when switching virtual desktops.
    if (!isVramSleepState() && (power.vramReclaimed || !isWindowBlurred())) renderAllFrames();
  };
  const handleNotify = (event, payload) => {
    if (power.disposed) return;
    const fn = hasOwn(NOTIFY, event) ? NOTIFY[event] : null;
    if (!fn) return;
    const pl = payload && typeof payload === 'object' ? payload : {};
    if (event === 'host-sleep' || event === 'roof-land') {
      fn(pl);
      if (event === 'roof-land' && !power.reducedMotion && !power.dozing && prefs.yieldMode !== 'peek' && !isVramSleepState()) renderAllFrames();
      return;
    }
    const wasDozing = power.dozing; markActivity();
    if (event === 'activity') { if (wasDozing) renderAllFrames(); return; }
    fn(pl); renderAllFrames();
  };
  return { runSlashTheater, NOTIFY, syncVis, handleNotify };
}
