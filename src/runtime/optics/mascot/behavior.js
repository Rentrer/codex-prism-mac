/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotBehavior({
  options, isDocHidden, isPpOpen, isWindowBlurred, isHostSleeping, power, behavior, isHostDetached,
  later, actors, miniCrabs, activeMainActors, prefs, timers, resetHomePositions, crabsWave,
  runCrabChase, runCrabRide, renderAllFrames, startClip, faceToward, TICK, max, min, round, abs, floor,
  random, isFn, hasOwn, nowMs,
}) {
  // Compact script timeline runner (daily + easter + slash)
  const DAILY_BASE = 'letter,plant,butterfly'.split(',');
  const DAILY_POOL = {
    clawd: [...'polish,eat,stretch,spinHop,lookNod,yawn,crabBubble'.split(','), ...DAILY_BASE],
    cat: [...'groom,eatFish,chaseDot,catStretch,yawnStretch'.split(','), ...DAILY_BASE],
    dragon: [...'dragonFlame,polish,eat,stretch,spinHop,wave,yawn'.split(','), ...DAILY_BASE],
    whale: [...'whaleSpout,eatFish,spinHop,wave,yawn'.split(','), ...DAILY_BASE],
  };
  const DAILY_WEIGHTS = { wave: 1.3, yawn: 0.6, yawnStretch: 1.1, dragonFlame: 2.2, whaleSpout: 2.2 };
  const NIGHT_BOOST = new Set(['yawn', 'yawnStretch', 'stretch', 'catStretch']);
  const CLIP_MS = { wave: 1500, lookNod: 1500, yawn: 1300, yawnStretch: 2200, crabBubble: 1800, dragonFlame: 2400, whaleSpout: 2400 };
  const isLateNight = () => {
    const h = new Date().getHours();
    return h >= 23 || h < 5;
  };
  const pickDaily = (pool) => {
    const night = isLateNight();
    const ws = pool.map((k) => (DAILY_WEIGHTS[k] ?? 1) * (night && NIGHT_BOOST.has(k) ? 3 : 1));
    let r = random() * ws.reduce((s, w) => s + w, 0);
    for (let i = 0; i < pool.length; i++) {
      r -= ws[i];
      if (r < 0) return pool[i];
    }
    return pool[pool.length - 1];
  };
  const EGGS = ['onFire', 'cheerSticks', 'rickroll', 'siren'];
  const DUETS = [['chatGreet', 0.4], ['lookNod', 0.25], ['catRub', 0.2], ['readAlong', 0.15]];
  const pickDuet = () => {
    let r = random();
    for (const [k, w] of DUETS) if ((r -= w) < 0) return k;
    return 'chatGreet';
  };

  const stageBusy = () =>
    prefs.streaming ||
    prefs.hasError ||
    prefs.yieldMode !== 'none' ||
    activeMainActors().some((a) => a.dragging || a.stackedOn) ||
    miniCrabs.some((m) => m.dragging || m.stackedOn);

  let duetSerial = 0;
  const THEATER_SCRIPTS = {
    lookNod: (ctx) => {
      const mains = ctx.mains;
      const steps = [];
      for (let i = 0; i < mains.length; i += 2) {
        const a = mains[i];
        const b = mains[i + 1];
        if (b) {
          const f = faceToward(a, b);
          steps.push([0, a.id, 'lookNod', 2000, { face: f, param: 5 }]);
          steps.push([0, b.id, 'lookNod', 2000, { face: f === 'right' ? 'left' : 'right', param: 9 }]);
        } else {
          steps.push([0, a.id, 'lookNod', 2000, { face: 'left', param: 5 }]);
        }
      }
      return { dur: 2500, steps };
    },
    readAlong: (ctx) => ({
      dur: 2500,
      steps: ctx.mains.map((a, idx) => [0, a.id, 'readAlong', 1600, idx % 2 === 0 ? { sym: 'note' } : {}]),
    }),
    chatGreet: (ctx) => ({
      dur: 2500,
      steps: [
        ...ctx.mains.map((a) =>
          a.kind === 'dragon'
            ? [0, a.id, 'dragonFlame', 2200, { sym: 'spark' }]
            : a.kind === 'whale'
              ? [0, a.id, 'whaleSpout', 2200, { sym: 'heart' }]
              : a.kind === 'cat'
                ? [0, a.id, 'chatGreet', 2400, { mirror: true, sym: 'note' }]
                : [0, a.id, 'chatGreet', 2400, { sym: 'heart' }]
        ),
        [0, 'crabsWave'],
      ],
    }),
    catRub: (ctx) => {
      const cat = ctx.mains.find((a) => a.kind === 'cat');
      const buddy = ctx.mains.find((a) => a !== cat && a.kind === 'clawd') || ctx.mains.find((a) => a !== cat);
      if (!cat || !buddy) return THEATER_SCRIPTS.chatGreet(ctx);
      const dir = buddy.x < cat.x ? -1 : 1;
      const wt = min(16, round(max(0, abs(buddy.x - cat.x) - 46) / 1.4));
      const wm = wt * TICK;
      const steps = [];
      if (wt >= 2) steps.push([0, cat.id, 'walk', wm, { patrolDir: dir }]);
      steps.push([wm, cat.id, 'groom', 1600, { mirror: dir < 0 }]);
      steps.push([wm + 400, buddy.id, 'pet', 1300, { sym: 'heart' }]);
      if (wt >= 2) steps.push([wm + 1700, cat.id, 'walk', wm, { patrolDir: -dir }]);
      steps.push([wm * 2 + 1800, 'resetHome']);
      return { dur: wm * 2 + 2000, steps };
    },
  };

  const runDuet = (name) => {
    const now = nowMs();
    const mains = activeMainActors();
    if (!mains.length) {
      if (prefs.miniPileEnabled) { crabsWave(); renderAllFrames(now); }
      return;
    }
    const specFn = THEATER_SCRIPTS[name] || THEATER_SCRIPTS.chatGreet;
    const spec = specFn({ mains, now });
    const serial = (duetSerial += 1);
    behavior.duetUntil = now + (spec.dur || 2500);
    const alive = () => serial === duetSerial && !power.disposed && !stageBusy() && !power.reducedMotion && !isHostSleeping() && !isWindowBlurred();
    const exec = (step) => {
      const [, who, pose, dur, opts] = step;
      if (who === 'crabsWave') crabsWave();
      else if (who === 'resetHome') resetHomePositions(false);
      else if (isFn(who)) who();
      else if (hasOwn(actors, who) && actors[who]) startClip(actors[who], pose, dur, opts || {});
    };
    for (const st of spec.steps) {
      if (!st[0]) exec(st);
      else later(st[0], () => { if (alive()) { exec(st); renderAllFrames(); } });
    }
    renderAllFrames(now);
  };

  const canTheater = () => !power.disposed && !power.resting && !power.dozing && !power.parked && !isHostDetached() && !isDocHidden() && !isHostSleeping() && !isWindowBlurred() && !isPpOpen();
  const pickNextTheater = () => {
    if (power.disposed || isHostDetached() || power.parked) { timers.theaterTimer = 0; return; }
    if (!behavior.stroll && !stageBusy() && !power.reducedMotion && canTheater()) {
      const now = nowMs();
      const mains = activeMainActors();
      const allIdle = mains.every((a) => !a.overridePose || now >= a.overrideUntil);
      const crabBusy = miniCrabs.some((mc) => mc.act);

      if (!mains.length) {
        if (prefs.miniPileEnabled && !crabBusy && random() < 0.35) {
          crabsWave();
          renderAllFrames(now);
        }
      } else if (prefs.miniPileEnabled && allIdle && !crabBusy && random() < 0.18) {
        const r = random();
        if (r < 0.4 ? runCrabChase(false) : r < 0.8 ? runCrabRide(false) : (crabsWave(), true)) renderAllFrames(now);
      } else if (allIdle && random() < 0.3) {
        runDuet(pickDuet());
      } else {
        const target = mains[timers.theaterCursor % mains.length];
        timers.theaterCursor += 1;
        if (!target.overridePose || now >= target.overrideUntil) {
          if (random() < 0.06) {
            startClip(target, EGGS[floor(random() * EGGS.length)], 3800);
          } else {
            const clip = options.dailyPose?.(target.kind) || pickDaily(DAILY_POOL[target.kind] || DAILY_POOL.clawd);
            startClip(target, clip, CLIP_MS[clip] || 3600, { patrolDir: random() < 0.5 ? -1 : 1 });
          }
          renderAllFrames(now);
        }
      }
    }
    timers.theaterTimer = canTheater() ? setTimeout(pickNextTheater, 4600 + round(random() * 2600)) : 0;
  };
  const scheduleTheater = (delayMs) => {
    clearTimeout(timers.theaterTimer);
    timers.theaterTimer = canTheater() ? setTimeout(pickNextTheater, delayMs ?? 4600 + round(random() * 2600)) : 0;
  };
  return { isLateNight, pickDuet, stageBusy, runDuet, scheduleTheater };
}
