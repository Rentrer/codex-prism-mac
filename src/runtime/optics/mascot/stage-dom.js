/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotStageDom({
  hostEl, options, doc, readDpr, effects, timers, power, isVramSleepState, markNoTrOwned, actors,
  miniCrabs, activeMainActors, prefs, cleanups, readStageWidth, entCx, footYOf, bindEntityPointer, PX,
  max, round, abs, floor, random, clamp, isFin, isFn, hasOwn, PALETTES, HABITAT_MODES,
  HABITAT_LIGHT_KIND, resolveHabitatModeForTime, ensureHabitatStyle, PROPS,
}) {
  const CANVAS_W = 96, CANVAS_H = 84, OX = 8, OY = 17, PEEK_Y = 7, MINI_PEEK_Y = 2;
  if (isFn(hostEl.replaceChildren)) hostEl.replaceChildren();
  else if (isFn(hostEl.removeChild)) { let c; while ((c = hostEl.firstChild || hostEl.children?.[0])) hostEl.removeChild(c); }
  else if (Array.isArray(hostEl.children)) hostEl.children.length = 0;

  const zeroCv = (cv, drop) => {
    if (!cv) return;
    cv.width = cv.height = 0;
    if (drop) {
      cv._ctx = null;
      if (cv.__agRotOff) { zeroCv(cv.__agRotOff, 1); cv.__agRotOff = null; }
    }
  };
  const rmNode = (n) => {
    if (!n) return;
    if (isFn(n.remove)) n.remove();
    else if (n.parentNode?.removeChild) n.parentNode.removeChild(n);
    else if (hostEl?.removeChild) try { hostEl.removeChild(n); } catch {}
  };

  const miniGroupEl = markNoTrOwned(doc.createElement('div'));
  miniGroupEl.className = 'cp-rig-mini-pile';
  if (miniGroupEl.style) miniGroupEl.style.zIndex = 'auto';
  hostEl.appendChild(miniGroupEl);
  const mountMiniDom = (mc) => {
    if (mc.canvas) return;
    const cv = markNoTrOwned(doc.createElement('canvas'));
    cv.className = 'cp-rig-mini-crab-canvas';
    cv.width = round(40 * effects.dpr); cv.height = round(32 * effects.dpr);
    cv.dataset.miniCrab = mc.id;
    if (cv.style) Object.assign(cv.style, { pointerEvents: 'auto', cursor: 'grab', touchAction: 'none', transformOrigin: '20px 26px' });
    miniGroupEl.appendChild(cv);
    mc.canvas = mc.el = cv;
    mc._ctx = isFn(cv.getContext) ? (cv._ctx = cv.getContext('2d')) : null;
    mc.lastFrameKey = null;
  };
  const dropPtrCleanup = (e) => {
    if (!isFn(e._pointerCleanup)) return;
    const idx = cleanups.indexOf(e._pointerCleanup);
    if (idx >= 0) cleanups.splice(idx, 1);
    try { e._pointerCleanup(); } catch {}
    e._pointerCleanup = null;
  };
  const clrDomRef = (e) => {
    e._ctx = e.el = e.canvas = e.lastDomX = e.lastDomY = e.lastDomZ = null;
    e.lastDomRot = 0; e.lastDomDirect = e.lastDomDrag = undefined;
  };
  const unmountMiniDom = (mc) => {
    if (!mc.canvas && !mc.el) return;
    dropPtrCleanup(mc);
    zeroCv(mc.canvas, true); rmNode(mc.canvas || mc.el);
    mc.lastFrameKey = null; clrDomRef(mc);
  };
  const syncMiniDom = (bindPtr = true) => {
    for (const mc of miniCrabs) {
      if (prefs.miniPileEnabled) {
        const had = !!mc.canvas;
        mountMiniDom(mc);
        if (!had && (power.vramReclaimed || isVramSleepState())) zeroCv(mc.canvas);
        if (bindPtr && !mc._pointerCleanup && mc.el) bindEntityPointer(mc);
      } else unmountMiniDom(mc);
    }
  };
  if (prefs.miniPileEnabled) miniCrabs.forEach(mountMiniDom);

  const createActorDom = (actor, beforeNode = null) => {
    if (actor.el) return;
    const btn = markNoTrOwned(doc.createElement('div'));
    btn.className = 'cp-rig-mascot-actor';
    for (const [k, v] of [['data-mascot-id', actor.id], ['data-no-press-spring', '1'], ['role', 'button'], ['tabindex', '-1'], ['aria-label', actor.label]]) btn.setAttribute(k, v);
    const cv = markNoTrOwned(doc.createElement('canvas'));
    cv.className = 'cp-rig-mascot-canvas';
    cv.width = round(CANVAS_W * effects.dpr);
    cv.height = round(CANVAS_H * effects.dpr);
    if (cv.style) cv.style.transformOrigin = `${(OX + 8) * PX}px ${(OY + 10) * PX}px`;
    btn.appendChild(cv);
    actor.el = btn;
    actor.canvas = cv;
    actor._ctx = isFn(cv.getContext) ? (cv._ctx = cv.getContext('2d')) : null;
    if (beforeNode?.parentNode === hostEl && isFn(hostEl.insertBefore)) hostEl.insertBefore(btn, beforeNode);
    else hostEl.appendChild(btn);
  };

  for (const a of activeMainActors()) createActorDom(a);

  const fxCanvas = markNoTrOwned(doc.createElement('canvas'));
  fxCanvas.className = 'cp-rig-chroma-fx';
  const releaseFxCanvas = () => {
    fxCanvas.width = fxCanvas.height = 0;
    if (fxCanvas.style) { fxCanvas.style.width = fxCanvas.style.height = '0px'; fxCanvas.style.display = 'none'; }
    effects.fxCanvasCleared = true;
  };
  if (fxCanvas.style) Object.assign(fxCanvas.style, { position: 'absolute', left: '0', bottom: '0', pointerEvents: 'none', zIndex: '42', imageRendering: 'pixelated' });
  releaseFxCanvas();
  hostEl.appendChild(fxCanvas);

  // Right-corner habitat prop (11 crispEdges SVGs + 3-layer GPU glow)
  const habStyleTok = {};
  ensureHabitatStyle(doc, habStyleTok);
  const habitatEl = markNoTrOwned(doc.createElement('div'));
  habitatEl.className = 'cp-rig-habitat-prop';
  habitatEl.setAttribute('aria-hidden', 'true');
  if (habitatEl.style) Object.assign(habitatEl.style, { position: 'absolute', right: '28px', bottom: '2px', width: '24px', height: '30px', pointerEvents: 'none', overflow: 'visible', zIndex: '14', imageRendering: 'pixelated', backgroundRepeat: 'no-repeat', backgroundSize: '24px 30px' });
  hostEl.appendChild(habitatEl);
  effects.habitatPreview = 'auto';
  effects.scheduleWatchUntil = 0;
  let lastHabitatKey = '';
  let habModeC = '';
  let habModeAt = -1;
  let habCheckTick = -10;
  const habitatSeed = isFin(options.habitatSeed) ? floor(Number(options.habitatSeed)) : floor(random() * 60);
  const getWallNow = isFn(options.getNow) ? options.getNow : () => Date.now();
  const habSvgCache = {};
  const resolveHabitatMode = (force = false) => {
    if (effects.habitatPreview !== 'auto') return effects.habitatPreview;
    const wNow = getWallNow();
    if (!force && habModeC && abs(wNow - habModeAt) < 1000) return habModeC;
    habModeAt = wNow;
    return (habModeC = resolveHabitatModeForTime(wNow, habitatSeed, effects.scheduleWatchUntil));
  };
  const isLightTheme = () => doc?.documentElement?.getAttribute?.('data-codex-prism-theme') === 'light';
  const resolveHabitatToneKey = (lightKind, dark) => {
    if (lightKind === 'warm') return 'amber';
    const r = doc?.documentElement, acc = r?.getAttribute?.('data-codex-prism-accent') || 'follow';
    if (acc === 'cobalt' || acc === 'iris' || acc === 'amber' || acc === 'mono') return acc;
    const pal = r?.getAttribute?.('data-codex-prism-palette') || 'obsidian';
    return pal === 'warm' || pal === 'claude' || (!dark && pal === 'obsidian' && r?.getAttribute?.('data-codex-prism-light-preset') === 'alabaster') ? 'warm' : 'default';
  };
  const evalActorHabLight = (a, mode = resolveHabitatMode(), save = false) => {
    const lk = HABITAT_LIGHT_KIND[mode] || null;
    if (!a || !lk) return { lv: 0, dir: 0, tone: 'amber', dark: true, strength: 0 };
    const sw = readStageWidth(), cx = entCx(a), fy = a.stackedOn ? footYOf(a) : (a.y || 0), dk = !isLightTheme();
    const tn = resolveHabitatToneKey(lk, dk), k = `${mode}|${sw}|${round(cx)}|${round(fy)}|${tn}|${dk ? 1 : 0}`;
    if (save && a._habK === k && a._habL) return a._habL;
    const dxH = cx - max(24, sw - 40), dist = max(0, 1 - abs(dxH) / 240), vert = max(0, 1 - abs(fy) / 56);
    const str = dist * (0.45 + 0.55 * dist) * vert * (dk ? 1 : 0.55), lv = round(str * 10);
    const dir = lv > 0 && abs(dxH) > 24 ? (dxH < 0 ? clamp(round(-dxH / 42), 1, 2) : -clamp(round(dxH / 42), 1, 2)) : 0;
    const res = { lv, dir, tone: tn, dark: dk, strength: round(str * 100) / 100 };
    if (save) { a._habK = k; a._habL = res; }
    return res;
  };
  const buildHabitatSvgUri = (mode) => {
    if (habSvgCache[mode]) return habSvgCache[mode];
    const spr = PROPS[HABITAT_MODES.includes(mode) ? 'hab' + mode[0].toUpperCase() + mode.slice(1) : 'habCactus'];
    if (!spr || !spr.rows) return '';
    const cell = 3, oy = max(0, floor(30 / cell) - spr.rows.length), pal = PALETTES.clawd, rects = [];
    for (let ry = 0; ry < spr.rows.length; ry++) {
      const row = spr.rows[ry], py = (oy + spr.oy + ry) * cell;
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx], col = ch !== '.' && ch !== ' ' ? pal[ch] : '';
        if (!col) continue;
        let r = 1;
        while (rx + r < row.length && row[rx + r] === ch) r++;
        rects.push(`<rect x="${(spr.ox + rx) * cell}" y="${py}" width="${cell * r}" height="${cell}" fill="${col}"/>`);
        rx += r - 1;
      }
    }
    return (habSvgCache[mode] = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="30" viewBox="0 0 24 30" shape-rendering="crispEdges">${rects.join('')}</svg>`)}")`);
  };
  const setOptA = (el, k, on, v) => (on ? el?.setAttribute?.(k, v) : el?.removeAttribute?.(k));
  const renderHabitatProp = (force = false) => {
    if (isVramSleepState()) return;
    if (!force && timers.tickIdx - habCheckTick < 10 && lastHabitatKey) return;
    habCheckTick = timers.tickIdx;
    const mode = resolveHabitatMode(force);
    if (!force && mode === lastHabitatKey) return;
    lastHabitatKey = mode;
    const uri = buildHabitatSvgUri(mode);
    if (uri && habitatEl.style) habitatEl.style.backgroundImage = uri;
    habitatEl.setAttribute('data-habitat-mode', mode);
    const lk = HABITAT_LIGHT_KIND[mode] || '';
    setOptA(habitatEl, 'data-habitat-light', Boolean(lk), lk);
  };
  renderHabitatProp(true);

  const resizeStageCvs = () => {
    for (const a of activeMainActors()) {
      if (a?.canvas) { a.canvas.width = round(CANVAS_W * effects.dpr); a.canvas.height = round(CANVAS_H * effects.dpr); }
      if (a?.lastRender) a.lastRender.poseKey = null;
    }
    for (const mc of miniCrabs) {
      if (mc.canvas) { mc.canvas.width = round(40 * effects.dpr); mc.canvas.height = round(32 * effects.dpr); }
      mc.lastFrameKey = null;
    }
  };

  // A1 VRAM 0x0 reclaim & wake restore
  const reclaimStageVram = () => {
    if (power.vramReclaimed) return;
    power.vramReclaimed = true;
    releaseFxCanvas();
    for (const a of activeMainActors()) {
      zeroCv(a?.canvas);
      if (a?.lastRender) { a.lastRender.poseKey = null; a.lastRender.cw = a.lastRender.ch = 0; }
    }
    for (const mc of miniCrabs) { zeroCv(mc.canvas); mc.lastFrameKey = null; }
  };

  const restoreStageVram = () => {
    const mains = activeMainActors();
    const mainsOk = mains.every((a) => a.canvas && a.canvas.width > 0);
    const minisOk = !prefs.miniPileEnabled || miniCrabs.every((mc) => mc.canvas && mc.canvas.width > 0);
    if (!power.vramReclaimed && mainsOk && minisOk) return false;
    effects.dpr = readDpr();
    power.vramReclaimed = false;
    resizeStageCvs();
    lastHabitatKey = '';
    return true;
  };

  // Multi-mascot totem stack & 1D rigid-body separation
  const miniById = new Map(miniCrabs.map((m) => [m.id, m]));
  const getEnt = (id) => (hasOwn(actors, id) ? actors[id] : miniById.get(id) || null);
  const isMiniEnt = (ent) => Boolean(ent?.kind === 'mini');
  const entHalfW = (ent) => (isMiniEnt(ent) ? 13 : 22);
  const mountStepH = (hid, r = null) => { const h = getEnt(hid); return !h || isMiniEnt(h) ? 16 : isMiniEnt(r) ? (h.kind === 'whale' ? 13 : 16) : (h.kind === 'whale' ? 22 : 25); };
  const allActiveEnts = () => (prefs.miniPileEnabled ? [...activeMainActors(), ...miniCrabs] : activeMainActors());
  const maxTowerDepthAllowed = () => activeMainActors().length + (prefs.miniPileEnabled ? miniCrabs.length : 0);

  const syncStageDpr = () => {
    const nextDpr = readDpr();
    if (nextDpr === effects.dpr) return false;
    effects.dpr = nextDpr;
    resizeStageCvs();
    return true;
  };

  return { OX, OY, PEEK_Y, MINI_PEEK_Y, zeroCv, rmNode, miniGroupEl, dropPtrCleanup, clrDomRef, syncMiniDom,
    createActorDom, fxCanvas, releaseFxCanvas, habStyleTok, habitatEl, getWallNow, resolveHabitatMode,
    isLightTheme, resolveHabitatToneKey, evalActorHabLight, setOptA, renderHabitatProp, reclaimStageVram,
    restoreStageVram, getEnt, isMiniEnt, entHalfW, mountStepH, allActiveEnts, maxTowerDepthAllowed,
    syncStageDpr };
}
