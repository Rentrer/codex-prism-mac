/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotStage({
  PX, TICK, max, min, round, abs, floor, random, sin, cos, PI, clamp, isFin, isFn, hasOwn, nowMs,
  PALETTES, RIM_PALS, HABITAT_MODES, HABITAT_LIGHT_KIND, resolveHabitatModeForTime, ensureHabitatStyle,
  releaseHabitatStyle, PROPS, MINI_SPRITES, MINI_ANIM_FRAMES, DOZE_TICK, computeLayersFrameIdx,
  renderPixelLayers, ALL_POSE_KEYS, buildClipLayers, BLINK_SINGLE, BLINK_DOUBLE, miniBlinkFrame,
  classifyPairEncounter, stepMiniCrabCorridor, CHROMA_HEX, evalChromaColorAt, resolveGroundSeparation,
  chooseObstacleAction, parseMascotSpec, encodeMascotSpec,
}) {
  function mountDualMascotStage(hostEl, options = {}) {
    if (!hostEl) return null;
    const cleanups = [];
    const power = {}, timers = {}, prefs = {}, layout = {}, effects = {}, behavior = {}, pointerState = {};
    const doc = hostEl.ownerDocument;
    const win = (doc?.defaultView) || (typeof window !== 'undefined' ? window : null);
    power.hostSleep = false;
    effects.inspectState = null;
    power.wb = false;
    const WB = 'data-codex-prism-win-blur';
    const PM = 'data-codex-prism-mode';
    const PP_OPEN = 'data-codex-prism-open';
    const PERF_M = 'data-codex-prism-perf-mode';
    const isDocHidden = () => !!(doc?.hidden);
    const isPerf = () => {
      const r = doc?.documentElement, pm = String(r?.dataset?.agCsPerfMode || r?.getAttribute?.(PERF_M) || '').trim().toLowerCase();
      return pm === 'performance' || pm === 'eco';
    };
    const isPpOpen = () => doc?.documentElement?.getAttribute?.(PP_OPEN) === '1' && isPerf();
    const isAttrB = () => {
      const root = doc?.documentElement;
      if (!root) return false;
      const val = isFn(root.getAttribute) ? root.getAttribute(WB) : null;
      if (val === '1') return true;
      if (val === '0') return false;
      return Boolean(isFn(root.hasAttribute) && root.hasAttribute(WB));
    };
    const isWindowBlurred = () => Boolean(isDocHidden() || isAttrB() || power.wb);
    const isHostSleeping = () => {
      if (power.hostSleep) return true;
      const root = doc?.documentElement;
      if (!root) return false;
      return isFn(root.getAttribute) && root.getAttribute(PM) === 'chat';
    };
    const readDpr = () => min((win?.devicePixelRatio) || 1, isPerf() ? 1 : 2);
    effects.dpr = readDpr();
    const rand = (a, b) => a + random() * (b - a);
    const ticksIn = (minMs, maxMs) => max(1, round(rand(minMs, maxMs) / TICK));

    timers.tickIdx = 0;
    power.disposed = false;
    // Unlike parking, idle rest retains the last rendered frame and backing stores.
    power.parked = false;
    power.resting = false;
    power.scrolling = false;
    timers.restTimer = 0;
    power.quiet = false;
    behavior.stroll = null;
    timers.strollTimer = 0;
    power.vramReclaimed = false;
    const isHostDetached = () => !!(hostEl?.isConnected === false);
    const isVramSleepState = () => Boolean(power.disposed || power.parked || isDocHidden() || isHostSleeping() || isHostDetached());
    const NO_TR_ATTRS = 'translate=no,data-no-translate=true,data-cp-no-i18n=,data-cp-owned=1'.split(',').map((s) => s.split('='));
    const markNoTrOwned = (el) => {
      if (el?.setAttribute) for (const [k, v] of NO_TR_ATTRS) el.setAttribute(k, v);
      return el;
    };

    // prefers-reduced-motion（协同 data-codex-prism-ignore-rm 契约；无 matchMedia 安全降级 false）
    const IGN_RM = 'data-codex-prism-ignore-rm', MOT_A = 'data-codex-prism-motion';
    // No inter-window hop service is used by the desktop port.
    const getHopApi = () => null;
    const resolveRm = (v) => {
      const r = doc?.documentElement;
      return ['off', 'reduced'].includes(r?.getAttribute?.(MOT_A)) ? true : r?.getAttribute?.(IGN_RM) === '1' ? false : !!v;
    };
    power.reducedMotion = false;
    let reducedMq = null;
    const onReducedChange = (e) => {
      power.reducedMotion = resolveRm((e || reducedMq)?.matches);
      if (power.reducedMotion) freezeMotion(); else power.lastActivityAt = nowMs();
      syncHeartbeat();
    };
    try {
      if (win && isFn(win.matchMedia)) {
        reducedMq = win.matchMedia('(prefers-reduced-motion: reduce)');
        power.reducedMotion = resolveRm(reducedMq?.matches);
        if (isFn(reducedMq?.addEventListener)) reducedMq.addEventListener('change', onReducedChange);
        else if (isFn(reducedMq?.addListener)) reducedMq.addListener(onReducedChange);
      }
    } catch { power.reducedMotion = false; reducedMq = null; }
    if (options.reducedMotion !== undefined) power.reducedMotion = resolveRm(options.reducedMotion);

    // 统一托管的延时器（剧目分镜 / 起跳预备），dispose 时全部清理
    const pendingTimers = new Set();
    const later = (ms, fn) => {
      const id = setTimeout(() => {
        pendingTimers.delete(id);
        if (!power.disposed) fn();
      }, ms);
      pendingTimers.add(id);
      return id;
    };

    const fillKeys = (o, keys, val) => { for (const k of keys.split(',')) o[k] = val; return o; };
    const createActorState = (id, kind, label, phaseTicks, phaseOff = 0) => {
      const a = {
        id, kind, label, pose: 'idle', phaseOff,
        nextBlinkTick: phaseTicks + ticksIn(2400, 6000),
        nextBreathTick: phaseTicks + ticksIn(2800, 4200),
        nextTwitchTick: phaseTicks + ticksIn(6000, 10000),
        nextSnapTick: phaseTicks + ticksIn(8000, 12000),
        nextGlanceAt: nowMs() + phaseTicks * TICK + rand(3000, 7000),
        walkStepTick: -1,
        lastRender: fillKeys({ cw: 0, ch: 0 }, 'poseKey,frameIdx,flip,tintState,tyPx,sqW,sqH,lastRot,clipBottomY', null),
      };
      fillKeys(a, 'x,y,vx,vy,rot,overrideUntil,overrideRot,clipStartTick,symUntil,flying,throws,lastThrowAt,pokeCount,lastPokeAt,nodY,nodUntil,eyeScan,seqStartTick,glanceDir,glanceUntil,balRot,passBoostUntil,lastDomRot,awakeUntil,typeWriteUntil', 0);
      fillKeys(a, 'sqx,sqy,patrolDir,twitchLen', 1);
      fillKeys(a, 'blinkTick,breathTick,twitchTick,snapTick,forceTwitchStart,typeWriteTick', -99);
      fillKeys(a, 'overridePose,sym,stackedOn,el,canvas,seq,seqThen,faceDir,clipParam,prevX,lastFx,lastSq,lastDomX,lastDomY,lastDomZ', null);
      fillKeys(a, 'dragging,ballisticActive,mirror,blinkDouble,glanceSecond', false);
      fillKeys(a, 'twitchSide,snapSide,forceTwitchSide', 'R');
      return a;
    };

    // Species mount order: k(cat) -> c(clawd) -> d(dragon) -> w(whale)
    const SPECIES_DEF = [
      { key: 'k', kind: 'cat', label: 'Gemini Cat', basePhase: 14 },
      { key: 'c', kind: 'clawd', label: 'Claude Clawd', basePhase: 0 },
      { key: 'd', kind: 'dragon', label: 'GPT Dragon', basePhase: 23 },
      { key: 'w', kind: 'whale', label: 'DeepSeek Whale', basePhase: 31 },
    ];
    const buildRosterSpecs = (r) => {
      const specs = [];
      for (const sd of SPECIES_DEF) {
        if (!(Number(r[sd.key]) > 0)) continue;
        specs.push({
          id: sd.kind,
          kind: sd.kind,
          label: sd.label,
          phaseTicks: sd.basePhase,
          phaseOff: specs.length * 4 + (sd.key === 'k' ? 4 : sd.key === 'd' ? 7 : sd.key === 'w' ? 10 : 0),
        });
      }
      return specs;
    };
    const resolveInitialRoster = (opts) => {
      if (opts.mascot !== undefined) {
        const parsed = parseMascotSpec(opts.mascot);
        if (parsed) return parsed;
      }
      const q = !!opts.quadEnabled;
      return { c: 1, k: 1, d: q ? 1 : 0, w: q ? 1 : 0, minis: !!opts.miniPileEnabled };
    };
    prefs.roster = resolveInitialRoster(options);
    prefs.mascotSpec = encodeMascotSpec(prefs.roster);
    const actors = Object.create(null);
    prefs.activeIds = [];
    for (const sp of buildRosterSpecs(prefs.roster)) {
      actors[sp.id] = createActorState(sp.id, sp.kind, sp.label, sp.phaseTicks, sp.phaseOff);
      prefs.activeIds.push(sp.id);
    }

    const miniCrabs = [
      { id: 'cowboy', x: 16, dir: 1 },
      { id: 'shades', x: 76, dir: -1 },
      { id: 'wizard', x: 136, dir: 1 },
    ];
    miniCrabs.forEach((mc, idx) => {
      mc.kind = 'mini';
      mc.blinkAt = -99;
      mc.nextBlink = ticksIn(1500, 6000);
      mc.lastX = mc.px = mc.x;
      mc.speed = [1.05, 0.86, 1.18][idx] || 1.0;
      fillKeys(mc, 'y,vx,vy,rot,balRot,flying,perchUntil,lastDomRot', 0);
      fillKeys(mc, 'bumpUntilTick,passHopUntilTick,cooldownTick', -1);
      fillKeys(mc, 'dragging,ballisticActive,mirror', false);
      fillKeys(mc, 'stackedOn,leap,act,lastDomX,lastDomY,lastDomZ,lastFrameKey', null);
    });

    const rAF =
      (win && isFn(win.requestAnimationFrame) && win.requestAnimationFrame.bind(win)) ||
      (typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => later(16, () => fn(nowMs())));

    const CHROMA_STORE_KEY = 'codex-prism:chroma-v1';
    const getStorage = () => {
      try {
        return options.storage || (win?.localStorage) || (typeof localStorage !== 'undefined' ? localStorage : null);
      } catch {
        return null;
      }
    };
    const readChromaSaved = () => {
      try {
        const st = getStorage();
        return Boolean(st?.getItem(CHROMA_STORE_KEY) === '1');
      } catch {
        return false;
      }
    };
    const writeChromaSaved = (on) => {
      try {
        const st = getStorage();
        if (!st) return;
        if (on) st.setItem(CHROMA_STORE_KEY, '1');
        else if (isFn(st.removeItem)) st.removeItem(CHROMA_STORE_KEY);
        else st.setItem(CHROMA_STORE_KEY, '0');
      } catch {
        /* 忽略存储受限环境 */
      }
    };

    const normalizeCamp = (c) => (c === 'claude' || c === 'gemini' || c === 'gpt' || c === 'deepseek' ? c : 'gemini');
    prefs.camp = normalizeCamp(options.camp);
    prefs.quadEnabled = prefs.roster.d > 0 || prefs.roster.w > 0;
    const activeMainIds = () => prefs.activeIds;
    const activeMainActors = () => prefs.activeIds.map((id) => actors[id]).filter(Boolean);
    const CAMP_TO_KIND = { claude: 'clawd', gemini: 'cat', gpt: 'dragon', deepseek: 'whale' };
    const campActors = (targetCamp = prefs.camp) => {
      const k = CAMP_TO_KIND[targetCamp] || 'cat';
      return activeMainActors().filter((a) => a.kind === k);
    };
    const workingActors = () => {
      const matched = campActors(prefs.camp);
      if (matched.length) return matched;
      const all = activeMainActors();
      return all.length ? [all[0]] : [];
    };
    const isWorkingActor = (a) => Boolean(a && workingActors().includes(a));
    const leaderActor = () => workingActors()[0] || null;
    const partnerActor = () => {
      const list = activeMainActors();
      if (!list.length) return null;
      const ws = workingActors();
      const nonWorker = list.find((a) => !ws.includes(a));
      if (nonWorker) return nonWorker;
      const lead = ws[0] || list[0];
      return list.find((a) => a !== lead) || lead;
    };
    prefs.streaming = !!options.streaming;
    // The selected leader always carries the stage cue, including in solo mode.
    const leadTools = {
      thinking:'taskThink', searching:'taskScan', reading:'taskBook', editing:'taskDesk',
      running:'taskRun', testing:'taskLab', approval:'taskPermit', generating:'write',
    };
    const helpers = { dragon:'taskRun', whale:'taskBook', cat:'taskScan', clawd:'taskKeys' };
    const dutyPoses = new Set([...Object.values(leadTools), ...Object.values(helpers), 'taskWait']);
    const beatOffset = { dragon:0, whale:2, cat:4, clawd:6 };
    function crewPose(kind, leader) {
      const cue = leadTools[prefs.workbench] || 'taskKeys';
      if (leader) return cue;
      if (prefs.workbench === 'approval') return 'taskWait';
      if (prefs.workbench === 'thinking') return kind === 'cat' ? 'taskScan' : 'taskBook';
      if (prefs.workbench === 'testing' && kind === 'clawd') return 'taskRun';
      if (prefs.workbench === 'generating' && kind === 'dragon') return 'taskBook';
      const tool = helpers[kind];
      return tool === cue ? (cue === 'taskKeys' ? 'write' : 'taskThink') : tool;
    }
    prefs.workbench = options.workbench || '';
    prefs.streamTier = Number(options.streamTier || 2);
    prefs.hasError = !!options.hasError;
    prefs.yieldMode = options.yieldMode || 'none';
    prefs.leapOffsetY = Number(options.leapOffsetY || 0);
    const nR = (v) => (isFin(Number(v)) ? max(0, Number(v)) : 0);
    layout.popoverRightWidth = nR(options.popoverRightWidth);
    layout.leftReserveWidth = nR(options.leftReserveWidth);
    layout.rightReserveWidth = nR(options.rightReserveWidth);
    prefs.miniPileEnabled = !!prefs.roster.minis;
    prefs.orchestrator = !!options.orchestrator;
    prefs.winter = !!options.winter;
    const sameTeam = (a,b) => a === b || (a.length === b.length && a.every((id,i) => id === b[i]));
    prefs.winterPets = options.winterPets ?? ['cat','clawd','dragon','whale'];
    prefs.lineup = options.lineup ?? [];
    prefs.prismaticCoat = readChromaSaved();
    const sharedSessionGates =
      !options.storage && hostEl && typeof hostEl === 'object'
        ? (hostEl.__opChromaGates || (hostEl.__opChromaGates = { tuned: false, forged: false }))
        : { tuned: false, forged: false };
    const chromaGates = sharedSessionGates;
    const chromaTapTimes = [];
    effects.chromaPhase = 0;
    const chromaSparks = [];
    effects.fxCanvasCleared = true;

    // Doze idle timer (90s day / 45s night -> 0Hz sleep)
    const DOZE_AFTER_MS = 90000;
    const DOZE_AFTER_NIGHT_MS = 45000;
    const qMs = isFin(options.quietAfterMs) ? max(0, Number(options.quietAfterMs)) : 12000;
    power.dozing = false;
    power.dAt = 0;
    power.lastActivityAt = nowMs();
    behavior.lastHandoffAt = 0;
    behavior.duetUntil = 0;
    effects.lastCrabStepTick = -1;
    const pairCooldowns = new Map();
    const canTriggerPair = (key, now, cdMs) => {
      const until = pairCooldowns.get(key) || 0;
      if (now < until) return false;
      pairCooldowns.set(key, now + cdMs);
      return true;
    };
    behavior.bnd = null;
    const gB = () => {
      if (power.disposed || behavior.bnd) return power.disposed ? null : behavior.bnd;
      const m = bondCore;
      return (behavior.bnd = m?.mountRigBond?.(win, { storage: options.storage, nowFn: nowMs, mains: activeMainActors, workers: workingActors, tower: getTowerMembers, ent: getEnt, isMini: isMiniEnt }) || null);
    };
    const rb = (...a) => gB()?.rb(...a);
    const lastInteraction = { type: null, pair: null, at: 0, tick: -1 };
    const recordInteraction = (type, pair, now = nowMs()) => { Object.assign(lastInteraction, { type, pair, at: now, tick: timers.tickIdx }); gB()?.ri(type, pair, now); };
    timers.pauseTimer = 0;
    timers.theaterTimer = 0;
    timers.theaterCursor = 0;
    timers.tickTimer = null;
    timers.currentTickMs = 0;
    effects.lastMiniDisplay = null;
    const rim = { on: false, x: -9999, s: 0, t: 'default', d: true };
    effects.rimSig = '0';
    const perfStats = { canvasDraws: 0, canvasSkips: 0, evalSkips: 0, domTransformWrites: 0, domTransformSkips: 0 };

    const stageDom = createMascotStageDom({
      hostEl, options, doc, readDpr, effects, timers, power, isVramSleepState, markNoTrOwned, actors,
      miniCrabs, activeMainActors, prefs, cleanups,
      readStageWidth: (...args) => readStageWidth(...args), entCx: (...args) => entCx(...args),
      footYOf: (...args) => footYOf(...args), bindEntityPointer: (...args) => bindEntityPointer(...args),
      PX, max, round, abs, floor, random, clamp, isFin, isFn, hasOwn, PALETTES, HABITAT_MODES,
      HABITAT_LIGHT_KIND, resolveHabitatModeForTime, ensureHabitatStyle, PROPS,
    });
    const {
      PEEK_Y, MINI_PEEK_Y, zeroCv, rmNode, miniGroupEl, dropPtrCleanup, clrDomRef, syncMiniDom,
      createActorDom, fxCanvas, releaseFxCanvas, getWallNow, setOptA, renderHabitatProp,
      reclaimStageVram, getEnt, isMiniEnt, entHalfW, mountStepH, allActiveEnts, maxTowerDepthAllowed,
      syncStageDpr
    } = stageDom;
    const bindEvs = (t, evs, on, cap) => {
      const f = t?.[on ? 'addEventListener' : 'removeEventListener'];
      if (isFn(f)) for (const [e, h, o] of evs) f.call(t, e, h, o ?? cap);
    };
    const regEvs = (t, evs, cap) => {
      if (!t || !isFn(t.addEventListener)) return;
      bindEvs(t, evs, true, cap);
      cleanups.push(() => bindEvs(t, evs, false, cap));
    };
    const MASCOT_DRAG_ATTR = 'data-codex-prism-mascot-drag';
    const RESIZE_ATTR = 'data-codex-prism-resizing';
    let rootMascotDragAttr = false;
    const syncMascotDragRootAttr = () => {
      const anyDragging =
        !power.disposed &&
        (activeMainActors().some((a) => !!a.dragging) ||
          miniCrabs.some((mc) => !!mc.dragging));
      if (rootMascotDragAttr === anyDragging) return;
      rootMascotDragAttr = anyDragging;
      const htmlEl = doc?.documentElement;
      if (!htmlEl) return;
      try { setOptA(htmlEl, MASCOT_DRAG_ATTR, anyDragging, '1'); } catch {}
    };
    const { isMockHostWidth, isStageResizing, snapRot, applyMiniTransform, miniZ, syncTower,
      onStageResizeReleased } = createMascotResize({
      hostEl, doc, win, power, pendingTimers, later, activeMainActors, prefs, perfStats, PEEK_Y,
      MINI_PEEK_Y, getEnt, isMiniEnt, syncStageDpr, cleanups, regEvs, RESIZE_ATTR,
      readStageWidth: (...args) => readStageWidth(...args), entBounds: (...args) => entBounds(...args),
      entCx: (...args) => entCx(...args), findDirectRider: (...args) => findDirectRider(...args),
      getStackDepth: (...args) => getStackDepth(...args),
      getTowerMembers: (...args) => getTowerMembers(...args), footYOf: (...args) => footYOf(...args),
      enforceGroundSeparation: (...args) => enforceGroundSeparation(...args),
      syncDirectMotionDomAttr: (...args) => syncDirectMotionDomAttr(...args),
      snapCoord: (...args) => snapCoord(...args),
      applyActorTransform: (...args) => applyActorTransform(...args),
      renderAllFrames: (...args) => renderAllFrames(...args),
      startEntityBallistic: (...args) => startEntityBallistic(...args), max, min, round, abs, clamp, isFin,
      isFn, hasOwn, nowMs, layout,
    });

    const towers = createMascotTowers({
      hostEl, miniCrabs, activeMainActors, layout, getEnt, isMiniEnt, entHalfW, mountStepH, allActiveEnts,
      isMockHostWidth, max, min, round, clamp, isFin, resolveGroundSeparation,
    });
    const {
      readStageWidth, entBounds, clampActorX, entCx, findDirectRider, getStackDepth, getTowerRoot,
      getTowerMembers, getStackTop, footYOf, syncStack,
      enforceGroundSeparation
    } = towers;
    const spawnChromaBurst = (cx, cy, count = 12, gentle = false) => {
      for (let i = 0; i < count; i++) {
        if (chromaSparks.length >= 48) chromaSparks.shift();
        const ang = gentle
          ? -PI * (0.25 + random() * 0.5)
          : (i / max(1, count)) * PI * 2 + (random() - 0.5) * 0.18;
        const spd = gentle ? 0.6 + random() * 0.9 : 2.2 + (i % 2) * 1.15 + random() * 0.6;
        chromaSparks.push({
          x: cx + (gentle ? (random() - 0.5) * 14 : 0),
          y: cy + (gentle ? -4 - random() * 8 : 0),
          vx: cos(ang) * spd,
          vy: sin(ang) * spd - (gentle ? 0.8 : 1.1),
          life: 0,
          maxLife: gentle ? 6 : 11,
          color: CHROMA_HEX[i % CHROMA_HEX.length],
          size: gentle ? 3 : i % 3 === 0 ? 4 : 3,
        });
      }
    };

    const clampMinis = () => {
      const { lo, hi } = entBounds(true);
      for (const m of miniCrabs) if (!m.dragging && !m.stackedOn && !m.act && !m.leap) { const c = isFin(m.px) ? m.px : m.x; if (c < lo || c > hi) m.px = m.lastX = round(clamp(c, lo, hi)); }
    };

    const getRestPositions = () => {
      const mains = activeMainActors();
      const n = mains.length;
      if (n === 0) return {};
      const w = readStageWidth(), { lo: minAx, hi: maxAx } = entBounds(false, w);
      const leaderX = clamp(layout.popoverRightWidth > 0 ? max(185, w - layout.popoverRightWidth - 18) - 82 : maxAx - 10, minAx, maxAx);
      if (n === 1) return { [mains[0].id]: leaderX };
      // The world mounts after the actors. Reserve its CSS inset and width on first layout.
      const worldEdge = options.hasWorld?.() ? 12 + Math.ceil(min(128, w * 0.26)) + 6 : 0;
      const left = max(minAx, 16, worldEdge + 22 - 48);
      const step = min(clamp(round(w * 0.14), 76, 96), max(28, floor((leaderX - left) / (n - 1))));
      if (prefs.lineup.length) {
        // The Dock shows left-to-right order. Slot one handles task reactions.
        const order=prefs.lineup.filter(id=>actors[id]);
        return Object.fromEntries(order.map((id,i)=>[id,clamp(leaderX-step*(n-1-i), minAx, maxAx)]));
      }
      if (n === 2 && prefs.roster.c === 1 && prefs.roster.k === 1 && !prefs.roster.d && !prefs.roster.w) {
        const partnerX = clamp(leaderX - step, minAx, maxAx);
        return prefs.camp === 'claude' ? { clawd: leaderX, cat: partnerX } : { cat: leaderX, clawd: partnerX };
      }
      const lead = leaderActor() || mains[0];
      const restOrder = mains.filter((a) => a !== lead);
      const pos = { [lead.id]: leaderX };
      restOrder.forEach((a, idx) => {
        pos[a.id] = clamp(leaderX - step * (idx + 1), minAx, maxAx);
      });
      return pos;
    };

    const resetHomePositions = (animateWalk = false) => {
      const pos = getRestPositions();
      for (const id of activeMainIds()) {
        const a = actors[id];
        if (a.dragging || a.stackedOn) continue;
        a.sideEdgeSnap = false; a.sidePushOriginX = null; a.sideEdgeOffset = a.sideEdgeDirectUntil = 0;
        const target = pos[id];
        if (animateWalk && !power.reducedMotion && abs(a.x - target) > 6 && a.y === 0) {
          a.overridePose = 'walk'; a.overrideUntil = nowMs() + 380; a.overrideRot = 0;
        }
        a.x = target;
        if (a.y > 0) a.y = 0;
      }
      clampMinis();
      enforceGroundSeparation();
    };

    resetHomePositions(false);

    const playSeq = (a, steps, then) => { a.seq = steps.map(([pose, ticks, sqW = 0, sqH = 0, lift = 0]) => ({ pose, ticks, sqW, sqH, lift })); a.seqStartTick = timers.tickIdx + 1; a.seqThen = then || null; };
    const seqStep = (a) => {
      if (!a.seq) return null;
      let k = max(0, timers.tickIdx - a.seqStartTick);
      for (const st of a.seq) { if (k < st.ticks) return st; k -= st.ticks; }
      a.seq = null; const then = a.seqThen; a.seqThen = null; if (then) then(); return null;
    };
    const seqTotalMs = (steps) => steps.reduce((s, st) => s + st[1] * TICK, 0) + TICK;
    const landingSteps = (ft) => [['flat', ft, 2, 0], ['idle', 1, -2, 1], ['idle', 1, 2, -1]];
    const hopSteps = (ap) => [['squash', 1, 2, -1, 0], [ap, 1, -1, 1, -2], [ap, 1, 0, 0, -4], [ap, 1, 0, 0, -4], [ap, 1, 0, 0, -2], ['idle', 1, 2, -1, 0]];

    const motion = createMascotMotion({
      effects, rand, ticksIn, timers, behavior, power, actors, miniCrabs, activeMainIds, isWorkingActor,
      prefs, crewPose, perfStats, PEEK_Y, getEnt, allActiveEnts, syncMascotDragRootAttr, isStageResizing,
      snapRot, clampActorX, entCx, getStackDepth, getTowerRoot, footYOf, seqStep,
      crabSafeX: (...args) => crabSafeX(...args), isLateNight: (...args) => isLateNight(...args),
      startEntityBallistic: (...args) => startEntityBallistic(...args), max, min, round, abs, floor,
      random, sin, PI, nowMs, MINI_SPRITES, BLINK_SINGLE, BLINK_DOUBLE, miniBlinkFrame,
    });
    const { resolvePoseFor, syncDirectMotionDomAttr, snapCoord, applyActorTransform, updateBalance } = motion;

    const miniBehavior = createMascotMiniBehavior({
      timers, power, later, actors, miniCrabs, activeMainActors, prefs, rb, entBounds, findDirectRider,
      resetHomePositions, renderAllFrames: (...args) => renderAllFrames(...args),
      startClip: (...args) => startClip(...args), stageBusy: (...args) => stageBusy(...args), TICK, max,
      min, round, abs, clamp, nowMs,
    });
    const { crabSafeX, actorFree, mkSeg, crabsWave, runCrabChase, runCrabRide } = miniBehavior;

    // Shared references for the stage lifetime. Keep callbacks to later factories lazy.
    const stageState = { effects, timers, behavior, power, prefs, layout, pointerState, rim, perfStats };
    const cast = {
      actors, miniCrabs, activeMainIds, activeMainActors, campActors, workingActors, leaderActor,
      partnerActor, normalizeCamp, sameTeam,
    };
    const host = {
      hostEl, options, doc, win, isWindowBlurred, isHostSleeping, isDocHidden, isHostDetached,
      isVramSleepState, cleanups,
    };
    const numbers = { max, min, round, abs, floor, sin, PI, clamp, nowMs, PX, TICK, isFin, isFn, hasOwn };
    const choreography = {
      playSeq, seqStep, seqTotalMs, landingSteps, resetHomePositions, recordInteraction, rb, canTriggerPair,
    };

    const renderer = createMascotRender({
      stageDom, towers, motion, stageState, cast, host, numbers, choreography,
      sprites: {
        PALETTES, RIM_PALS, HABITAT_LIGHT_KIND, MINI_SPRITES, MINI_ANIM_FRAMES, computeLayersFrameIdx,
        renderPixelLayers, buildClipLayers, miniBlinkFrame, stepMiniCrabCorridor, evalChromaColorAt,
      },
      animation: {
        ticksIn, dutyPoses, beatOffset, chromaSparks, spawnChromaBurst, syncMascotDragRootAttr,
        applyMiniTransform, miniZ,
      },
      actions: {
        startClip: (...args) => startClip(...args), rstEnt: (...args) => rstEnt(...args),
        startEntityBallistic: (...args) => startEntityBallistic(...args),
      },
    });
    const { renderAllFrames } = renderer;

    const clips = createMascotClips({
      isDocHidden, isHostSleeping, timers, actors, miniCrabs, writeChromaSaved, activeMainActors,
      isWorkingActor, leaderActor, prefs, chromaGates, chromaTapTimes, chromaSparks, power, rb,
      recordInteraction, releaseFxCanvas, isMiniEnt, entCx, getTowerMembers, footYOf, spawnChromaBurst,
      resetHomePositions, playSeq, hopSteps, renderAllFrames,
      startEntityBallistic: (...args) => startEntityBallistic(...args),
      markActivity: (...args) => markActivity(...args), TICK, floor, random, nowMs,
    });
    const { startClip, rstEnt, freezeMotion } = clips;

    const duets = createMascotBehavior({
      options, isDocHidden, isPpOpen, isWindowBlurred, isHostSleeping, power, behavior, isHostDetached,
      later, actors, miniCrabs, activeMainActors, prefs, timers, resetHomePositions, crabsWave,
      runCrabChase, runCrabRide, renderAllFrames, startClip, faceToward: (...args) => faceToward(...args),
      TICK, max, min, round, abs, floor, random, isFn, hasOwn, nowMs,
    });
    const { isLateNight, stageBusy, scheduleTheater } = duets;
    scheduleTheater(3800);

    const physics = createMascotPhysics({
      stageDom, towers, motion, miniBehavior, renderer, clips, duets, stageState, cast, host, numbers,
      choreography,
      simulation: {
        later, rAF, syncTower, chooseObstacleAction,
      },
    });
    const { detachWithGravitySettle, triggerObstacleEncounter, startEntityBallistic } = physics;

    const interaction = createMascotInteraction({
      stageDom, towers, motion, miniBehavior, renderer, clips, physics, stageState, cast, host, numbers,
      choreography,
      events: {
        bindEvs, syncMascotDragRootAttr, applyMiniTransform, syncTower, rAF,
        markActivity: (...args) => markActivity(...args), hop: (...args) => hop(...args),
        gaze: (...args) => gaze(...args),
      },
    });
    const { releaseAllDrags, setSbYield, isPtOverScrollBottom, bindEntityPointer } = interaction;
    const unmountActorDom = (a) => {
      if (!a) return;
      a.stackedOn = null;
      for (const e of [...Object.values(actors), ...miniCrabs]) if (e?.stackedOn === a.id) { e.stackedOn = null; e.y = 0; }
      rstEnt(a); a.dragging = false; a.y = 0;
      dropPtrCleanup(a); zeroCv(a.canvas, 1); rmNode(a.el);
      clrDomRef(a);
      if (a.lastRender) a.lastRender.poseKey = null, a.lastRender.cw = a.lastRender.ch = 0;
    };

    const syncRosterActors = () => {
      const nextSpecs = buildRosterSpecs(prefs.roster);
      const nextIds = nextSpecs.map((s) => s.id);
      const nextSet = new Set(nextIds);
      let domChanged = false;
      for (const oldId of prefs.activeIds) {
        if (!nextSet.has(oldId)) {
          const oldActor = actors[oldId];
          if (oldActor) unmountActorDom(oldActor);
          delete actors[oldId];
          domChanged = true;
        }
      }
      for (const sp of nextSpecs) {
        let a = actors[sp.id];
        if (!a) {
          a = createActorState(sp.id, sp.kind, sp.label, sp.phaseTicks, sp.phaseOff);
          actors[sp.id] = a;
        }
        if (!a.el) {
          createActorDom(a, fxCanvas);
          if (power.vramReclaimed || isVramSleepState()) zeroCv(a.canvas);
          bindEntityPointer(a);
          domChanged = true;
        }
      }
      prefs.activeIds = nextIds;
      prefs.quadEnabled = prefs.roster.d > 0 || prefs.roster.w > 0;
      prefs.miniPileEnabled = !!prefs.roster.minis;
      syncMiniDom(true);
      prefs.mascotSpec = encodeMascotSpec(prefs.roster);
      syncMascotDragRootAttr();
      return domChanged;
    };

    for (const a of activeMainActors()) bindEntityPointer(a);
    if (prefs.miniPileEnabled) miniCrabs.forEach((mc) => mc.el && bindEntityPointer(mc));

    const hasDozeTransition = (now) =>
      activeMainActors().some((a) => a.overridePose && now < a.overrideUntil);
    const inTrans = () =>
      [...activeMainActors(), ...miniCrabs].some(
        (e) => e.dragging || e.ballisticActive || e.leap || e.y < -0.4 || abs(e.vy) > 0.01
      ) || !!layout.reboundTm;
    const canDrawNow = () => !isVramSleepState() && !isWindowBlurred() && !isPpOpen();
    const syncPwr = () => {
      if (power.disposed) return;
      if (isHostDetached() || power.parked || isDocHidden() || isHostSleeping()) { syncHeartbeat(); reclaimStageVram(); return; }
      if (!isAttrB()) { power.wb = false; if (power.dozing) { wakeUp(); return; } }
      syncHeartbeat();
      if (!timers.theaterTimer && timers.currentTickMs > 0 && !power.dozing && !power.reducedMotion) scheduleTheater();
      if (canDrawNow()) renderAllFrames();
    };
    const onWBlur = () => {
      if (power.disposed) return;
      power.wb = true;
      releaseAllDrags();
      syncHeartbeat();
    };
    const onWFocus = () => { power.wb = false; syncPwr(); };
    regEvs(win, [['blur', onWBlur], ['focus', onWFocus]]);
    const HAB_THEME_ATTRS = ['data-codex-prism-theme', 'data-codex-prism-accent', 'data-codex-prism-palette', 'data-codex-prism-light-preset'];
    const rootAttrs = [WB, PM, PP_OPEN, PERF_M, RESIZE_ATTR, IGN_RM, MOT_A, ...HAB_THEME_ATTRS];
    if (doc?.documentElement) {
      let wasResizingAttr = Boolean(doc.documentElement.getAttribute?.(RESIZE_ATTR) === '1');
      const onRootMut = (records) => {
        if (power.disposed) return;
        const nowResizingAttr = Boolean(doc.documentElement.getAttribute?.(RESIZE_ATTR) === '1');
        const resizeEnded = wasResizingAttr && !nowResizingAttr;
        wasResizingAttr = nowResizingAttr;
        if (resizeEnded) onStageResizeReleased();
        if (Array.isArray(records) && records.some((r) => r && (r.attributeName === IGN_RM || r.attributeName === MOT_A))) onReducedChange(reducedMq);
        if (!Array.isArray(records) || records.some((r) => !r || !r.attributeName || r.attributeName === WB || r.attributeName === PM || r.attributeName === PP_OPEN || r.attributeName === PERF_M)) syncPwr();
        else if (records.some((r) => r && HAB_THEME_ATTRS.includes(r.attributeName)) && canDrawNow()) renderAllFrames();
      };
      const MO0 = win?.MutationObserver;
      if (MO0) {
        try {
          const mo = new MO0(onRootMut);
          mo.observe(doc.documentElement, { attributes: true, attributeFilter: rootAttrs });
          cleanups.push(() => mo.disconnect());
        } catch {}
      }
    }

    const { faceToward, strollEnabled, queueStroll, endStroll, advanceStroll } = createMascotStroll({
      hostEl, isPerf, rand, power, behavior, timers, actors, miniCrabs, activeMainActors, entHalfW,
      allActiveEnts, isStageResizing, readStageWidth, entBounds, entCx, getRestPositions, actorFree,
      stageBusy, hasDozeTransition, inTrans, canDrawNow,
      syncHeartbeat: (...args) => syncHeartbeat(...args), TICK, max, min, round, abs, floor, random, clamp,
      nowMs,
    });

    const scheduler = createMascotScheduler({
      options, power, isDocHidden, isPpOpen, isAttrB, isWindowBlurred, isHostSleeping, rand, timers,
      behavior, isHostDetached, isVramSleepState, later, actors, miniCrabs, activeMainActors, prefs,
      DOZE_AFTER_MS, DOZE_AFTER_NIGHT_MS, qMs, canTriggerPair, recordInteraction, reclaimStageVram,
      clampActorX, entCx, playSeq, resolvePoseFor, updateBalance, renderAllFrames, startClip, isLateNight,
      stageBusy, scheduleTheater, triggerObstacleEncounter, hasDozeTransition, inTrans, strollEnabled,
      queueStroll, endStroll, advanceStroll, TICK, abs, isFn, nowMs, DOZE_TICK, classifyPairEncounter,
    });
    const { syncHeartbeat, wakeUp, markActivity } = scheduler;

    const { hop, gaze, campHandoff, celebrateDone } = createMascotGestures({
      power, later, activeMainActors, campActors, workingActors, partnerActor, behavior, rb,
      findDirectRider, resetHomePositions, playSeq, hopSteps, actorFree, crabsWave, renderAllFrames,
      startClip, faceToward, TICK, nowMs,
    });

    const notifications = createMascotNotifications({
      power, isWindowBlurred, timers, isVramSleepState, later, actors, miniCrabs, activeMainActors,
      workingActors, prefs, chromaGates, behavior, rb, recordInteraction, effects, getWallNow,
      renderHabitatProp, readStageWidth, clampActorX, entCx, footYOf, spawnChromaBurst, resetHomePositions,
      crabSafeX, mkSeg, crabsWave, renderAllFrames, startClip, faceToward, syncHeartbeat, markActivity,
      hop, gaze, campHandoff, celebrateDone, PX, round, isFin, hasOwn, nowMs,
    });
    const { syncVis } = notifications;
    const onApproach = () => { if (prefs.yieldMode !== 'peek' && !pointerState.sbYield && (power.dozing || nowMs() - power.lastActivityAt >= 1000)) markActivity(); };
    regEvs(hostEl, [['pointerenter', onApproach, { passive: true }], ['pointermove', onApproach, { passive: true }]]);
    const onSbPointer = (evt) => {
      // Hit testing already excluded the pet on ordinary page moves. Check
      // underneath only while interacting with its hit area or yielding it.
      if (!pointerState.sbYield && !hostEl.contains(evt.target)) return;
      if (!power.disposed) setSbYield(!evt.target?.closest?.('[data-sidebar-navigation-root],[data-app-action-sidebar-scroll]') &&
        isPtOverScrollBottom(evt.clientX, evt.clientY));
    };
    const clearSbYield = () => { if (!power.disposed) setSbYield(false); };
    regEvs(doc, [['pointermove', onSbPointer, { passive: true }], ['pointerdown', onSbPointer, { passive: true }], ['pointerleave', clearSbYield, { passive: true }]]);
    regEvs(win, [['blur', clearSbYield, { passive: true }]]);
    const onVisibilityChange = () => { if (!power.disposed) { if (isDocHidden()) { setSbYield(false); releaseAllDrags(); } syncVis(); } };
    regEvs(doc, [['visibilitychange', onVisibilityChange]]);
    const mountOntoStack = (riderId, holderId) => {
      const rider = getEnt(riderId), holder = getEnt(holderId);
      if (!rider || !holder || rider.id === holder.id || (!prefs.miniPileEnabled && (isMiniEnt(rider) || isMiniEnt(holder)))) return false;
      const top = getStackTop(holder.id);
      if (!top || getTowerMembers(top.id).includes(rider.id) || getTowerMembers(top.id).length + getTowerMembers(rider.id).length > maxTowerDepthAllowed()) return false;
      if (rider.stackedOn) detachWithGravitySettle(rider.id);
      rider.flying += 1; rider.ballisticActive = false; rider.leap = null;
      if (isMiniEnt(rider)) rider.act = null;
      rider.stackedOn = top.id; rider.y = rider.vx = rider.vy = rider.rot = rider.perchUntil = 0;
      if (!isMiniEnt(rider)) { rider.seq = null; startClip(rider, 'happy', 900, { sym: 'heart' }); }
      syncStack(); rb('tower_stack', 't:' + top.id); renderAllFrames(); return true;
    };

    const syncPeekInteractivity = () => {
      const isPeek = prefs.yieldMode === 'peek';
      if (hostEl) {
        setOptA(hostEl, 'data-cp-mascot-peek', isPeek, '1');
        if (hostEl.style) { hostEl.style.pointerEvents = isPeek ? 'none' : ''; hostEl.style.zIndex = isPeek ? '8' : ''; }
      }
      if (isPeek) releaseAllDrags();
      for (const a of activeMainActors()) {
        if (!a?.el) continue;
        if (isPeek && !a.dragging) { a.seq = a.overridePose = null; a.overrideUntil = 0; }
        a.el.setAttribute?.('tabindex', '-1');
        setOptA(a.el, 'aria-hidden', isPeek, 'true');
        if (a.el.style) a.el.style.pointerEvents = isPeek ? 'none' : '';
        applyActorTransform(a, nowMs());
      }
      if (miniGroupEl?.style) miniGroupEl.style.pointerEvents = isPeek ? 'none' : '';
      for (const mc of miniCrabs) {
        if (!mc?.el) continue;
        if (mc.el.style) mc.el.style.pointerEvents = isPeek ? 'none' : 'auto';
        const mz = miniZ(mc);
        if (mc.lastDomZ !== mz) {
          mc.lastDomZ = mz;
          if (mc.el.style) mc.el.style.zIndex = mz;
        }
      }
    };

    syncPeekInteractivity();
    renderAllFrames();
    syncHeartbeat();

    return createMascotStageApi({
      stageDom, towers, motion, miniBehavior, renderer, clips, duets, physics, interaction, scheduler,
      notifications, stageState, cast, host, numbers, choreography,
      lifecycle: {
        getHopApi, resolveRm, reducedMq, onReducedChange, pendingTimers, later, inTrans, canDrawNow, syncPwr,
        syncMascotDragRootAttr, syncPeekInteractivity,
      },
      team: {
        nR, chromaGates, chromaSparks, DOZE_AFTER_MS, DOZE_AFTER_NIGHT_MS, pairCooldowns, gB,
        lastInteraction, clampMinis, syncRosterActors, campHandoff, mountOntoStack,
      },
      assets: {
        RIM_PALS, HABITAT_MODES, HABITAT_LIGHT_KIND, releaseHabitatStyle, ALL_POSE_KEYS, parseMascotSpec,
        encodeMascotSpec,
      },
    });
  }
  return mountDualMascotStage;
}
