/* Codex Prism · GPL-3.0-only · 2026-12-15
 * Conversation bottom horizon aurora state machine: gentle low-power idle
 * breathing, active streaming surge, and completion/error semantic glows.
 * Adapted from RMvdesi/obsidian-prism conv-aura.js. */
const convAuraCore = (() => {
  const START_MS = 1150;
  const COMP_MS = 1400;
  const LONG_TH_MS = 15000;
  const LONG_C_MS = 1400;
  const ERR_MS = 1100;
  const IDLE_FRAME_MS = 110;
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

  function computeConvAuraOptics(phase, phaseAt, now, dark, wasRunning, home = false) {
    const prog = ms => clamp01((now - phaseAt) / ms);
    const ep = (ms, p) => 1 - Math.pow(1 - prog(ms), p);
    const homeBoost = home ? 0.08 : 0;
    const baseStr = (dark ? 0.74 : 0.64) + homeBoost;
    const runStr = (dark ? 0.90 : 0.78) + homeBoost;
    const peakStr = (dark ? 0.98 : 0.88);
    const baseReach = Math.min(0.96, (dark ? 0.76 : 0.72) + homeBoost);
    const runReach = Math.min(0.98, (dark ? 0.90 : 0.86) + homeBoost);
    const basePrism = dark ? 0.78 : 0.56;
    const runPrism = dark ? 0.94 : 0.78;

    if (phase === 'start') {
      const p = prog(START_MS);
      const s = Math.sin(p * Math.PI);
      const c = p > 0.5 && wasRunning;
      const eS = c ? runStr : baseStr;
      const eR = c ? runReach : baseReach;
      const eP = c ? runPrism : basePrism;
      const sE = Math.pow(p, 2.4);
      const eV = wasRunning ? 1.45 : 0.78;
      return {
        phase,
        strength: Math.min(1, eS + (peakStr - eS) * s),
        reach: Math.min(0.98, eR + (0.94 - eR) * s),
        prism: Math.min(1, eP + (0.96 - eP) * s),
        surge: +(0.52 * (1 - 0.32 * sE)).toFixed(4),
        speed: +(1.95 - (1.95 - eV) * sE).toFixed(4),
        semantic: 'none',
        frameMs: 24,
      };
    }
    if (phase === 'running') {
      return {
        phase,
        strength: Math.min(1, runStr + (dark ? 0.045 : 0.05) * Math.sin(now * 0.0021)),
        reach: runReach,
        prism: runPrism,
        surge: +(0.03 * (1 + Math.sin(now * 0.0016))).toFixed(4),
        speed: 1.45,
        semantic: 'none',
        frameMs: 32,
      };
    }
    if (phase === 'error-halted') {
      const e = ep(ERR_MS, 2.1);
      return {
        phase,
        strength: baseStr + (0.94 - baseStr) * (1 - e),
        reach: baseReach + 0.14 * (1 - e),
        prism: basePrism + 0.18 * (1 - e),
        surge: +(-0.46 * (1 - e)).toFixed(4),
        speed: +(1.15 - 0.38 * e).toFixed(4),
        semantic: 'error-halted',
        frameMs: 28,
      };
    }
    if (phase === 'long-task-complete') {
      const e = ep(LONG_C_MS, 2.05);
      return {
        phase,
        strength: baseStr + (0.95 - baseStr) * (1 - e),
        reach: baseReach + 0.16 * (1 - e),
        prism: basePrism + 0.2 * (1 - e),
        surge: +(-0.5 * (1 - e * 0.92)).toFixed(4),
        speed: +(1.35 - 0.58 * e).toFixed(4),
        semantic: 'long-task-complete',
        frameMs: 28,
      };
    }
    if (phase === 'complete') {
      const e = ep(COMP_MS, 2.1);
      return {
        phase,
        strength: baseStr + (0.92 - baseStr) * (1 - e),
        reach: baseReach + 0.14 * (1 - e),
        prism: basePrism + 0.18 * (1 - e),
        surge: +(-0.38 * (1 - e * 0.85)).toFixed(4),
        speed: +(1.45 - 0.68 * e).toFixed(4),
        semantic: 'none',
        frameMs: 28,
      };
    }
    // Gentle low-power idle breathing drift (~9fps).
    const mw = 0.65 * Math.sin(now * 0.00084) + 0.35 * Math.sin(now * 0.00051 + 1.3);
    return {
      phase: 'idle',
      strength: Math.min(1, baseStr * (1 + (dark ? 0.075 : 0.065) * mw)),
      reach: Math.min(0.96, baseReach + 0.03 * mw),
      prism: basePrism,
      surge: 0,
      speed: 0.78,
      semantic: 'none',
      frameMs: IDLE_FRAME_MS,
    };
  }

  function createConvAuraState() {
    let phase = 'idle';
    let phaseAt = 0;
    let wasRunning = false;
    let runStartedAt = 0;
    let lastTask = 'idle';

    function advance(now) {
      const elapsed = now - phaseAt;
      if (phase === 'start' && elapsed >= START_MS) {
        phase = wasRunning ? 'running' : 'idle';
        phaseAt = now;
      } else if (phase === 'complete' && elapsed >= COMP_MS) {
        phase = 'idle';
        phaseAt = now;
      } else if (phase === 'long-task-complete' && elapsed >= LONG_C_MS) {
        phase = 'idle';
        phaseAt = now;
      } else if (phase === 'error-halted' && elapsed >= ERR_MS) {
        phase = 'idle';
        phaseAt = now;
      }
      return phase;
    }

    function sync(taskPhase, now) {
      const next = taskPhase || 'idle';
      const running = next === 'working';
      if (next !== lastTask) {
        if (running && !wasRunning) {
          wasRunning = true;
          runStartedAt = now;
          phase = 'start';
          phaseAt = now;
        } else if (!running && wasRunning) {
          wasRunning = false;
          const dur = runStartedAt > 0 ? now - runStartedAt : 0;
          runStartedAt = 0;
          if (next === 'error') phase = 'error-halted';
          else if (next === 'done') phase = dur >= LONG_TH_MS ? 'long-task-complete' : 'complete';
          else phase = 'idle';
          phaseAt = now;
        } else if (next === 'error') {
          wasRunning = false;
          phase = 'error-halted';
          phaseAt = now;
        }
        lastTask = next;
      } else if (running && phase === 'idle') {
        wasRunning = true;
        phase = 'running';
        phaseAt = now;
      }
      return advance(now);
    }

    function optics(now, dark, home = false) {
      advance(now);
      return computeConvAuraOptics(phase, phaseAt, now, dark, wasRunning, home);
    }

    function reset() {
      phase = 'idle';
      phaseAt = 0;
      wasRunning = false;
      runStartedAt = 0;
      lastTask = 'idle';
    }

    return { sync, optics, reset, get phase() { return phase; } };
  }

  return Object.freeze({ START_MS, COMP_MS, LONG_TH_MS, LONG_C_MS, ERR_MS, IDLE_FRAME_MS, computeConvAuraOptics, createConvAuraState });
})();
