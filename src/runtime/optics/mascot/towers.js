/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotTowers({
  hostEl, miniCrabs, activeMainActors, layout, getEnt, isMiniEnt, entHalfW, mountStepH, allActiveEnts,
  isMockHostWidth, max, min, round, clamp, isFin, resolveGroundSeparation,
}) {
  const readStageWidth = () => {
    if (isMockHostWidth) return hostEl.clientWidth || 720;
    if (!layout.hasMeasuredHostWidth) {
      const w = hostEl.clientWidth;
      if (typeof w === 'number' && w > 0) {
        layout.cachedHostWidth = w;
        layout.hasMeasuredHostWidth = true;
      }
    }
    return layout.cachedHostWidth || 720;
  };

  const stageBoundsX = (w, clearHab = true) => {
    w = w || readStageWidth();
    const r = max(clearHab ? 56 : 14, layout.popoverRightWidth > 0 ? 14 + min(w - 150, layout.popoverRightWidth + 16) : 0, layout.rightReserveWidth > 0 ? min(max(14, w - 96), layout.rightReserveWidth) : 0);
    const minX = max(14, layout.leftReserveWidth > 0 ? min(max(14, w - r - 82), layout.leftReserveWidth) : 14);
    return { minX, maxX: max(minX + 82, w - r) };
  };
  const entBounds = (mini, w, clearHab = true) => {
    const { minX, maxX } = stageBoundsX(w, clearHab), hw = mini ? 13 : 22, off = mini ? 32 : 48, lo = minX + hw - off;
    return { lo, hi: max(lo, maxX - hw - off) };
  };
  const clampActorX = (x, clearHab = true) => { const b = entBounds(false, 0, clearHab); return clamp(x, b.lo, b.hi); };
  const entCx = (ent) => (isMiniEnt(ent) ? 12 + (isFin(ent.px) ? ent.px : ent.x) + 20 : ent.x + 48);
  const setCx = (ent, cx, clearHab = false) => {
    const { minX, maxX } = stageBoundsX(0, clearHab), hw = entHalfW(ent), c = clamp(cx, minX + hw, maxX - hw);
    if (isMiniEnt(ent)) { ent.px = c - 32; ent.lastX = round(ent.px); } else ent.x = c - 48;
  };

  const findDirectRider = (holderId) => {
    for (const e of [...activeMainActors(), ...miniCrabs]) {
      if (e.stackedOn === holderId) return e;
    }
    return null;
  };

  const walkStack = (id) => {
    let d = 0, cur = getEnt(id);
    const seen = new Set();
    while (cur?.stackedOn && !seen.has(cur.id)) {
      seen.add(cur.id);
      const base = getEnt(cur.stackedOn);
      if (!base) break;
      d += 1; cur = base;
    }
    return { root: cur, depth: d };
  };
  const getStackDepth = (id) => walkStack(id).depth;
  const getTowerRoot = (id) => walkStack(id).root;

  const getTowerMembers = (anyId) => {
    const root = getTowerRoot(anyId);
    if (!root) return [];
    const chain = [root.id];
    const seen = new Set(chain);
    let curId = root.id;
    while (true) {
      const next = findDirectRider(curId);
      if (!next || seen.has(next.id)) break;
      seen.add(next.id);
      chain.push(next.id);
      curId = next.id;
    }
    return chain;
  };

  const getStackTop = (anyId) => {
    const chain = getTowerMembers(anyId);
    return chain.length ? getEnt(chain[chain.length - 1]) : getEnt(anyId);
  };

  const listAllTowers = () => {
    const out = [];
    const visited = new Set();
    for (const e of allActiveEnts()) {
      if (visited.has(e.id)) continue;
      const chain = getTowerMembers(e.id);
      chain.forEach((cid) => visited.add(cid));
      if (chain.length >= 2) out.push(chain);
    }
    return out;
  };

  const footYOf = (ent) => {
    if (!ent) return 0;
    if (ent.stackedOn) {
      const seen = new Set([ent.id]);
      let cur = ent;
      let yAcc = 0;
      while (cur?.stackedOn && !seen.has(cur.stackedOn)) {
        seen.add(cur.stackedOn);
        const base = getEnt(cur.stackedOn);
        if (!base) break;
        yAcc -= mountStepH(base.id, cur);
        cur = base;
      }
      return (cur ? cur.y || 0 : 0) + yAcc;
    }
    return ent.y || 0;
  };

  const syncStack = () => {
    for (const root of allActiveEnts()) {
      if (root.stackedOn) continue;
      const chain = getTowerMembers(root.id);
      if (chain.length < 2) continue;
      const rootCx = entCx(root);
      let yCursor = root.y || 0;
      for (let i = 1; i < chain.length; i++) {
        const prev = getEnt(chain[i - 1]);
        const rider = getEnt(chain[i]);
        if (!rider || rider.dragging) break;
        yCursor -= mountStepH(prev.id, rider);
        setCx(rider, rootCx);
        rider.y = yCursor;
      }
    }
  };

  const enforceGroundSeparation = (lockedId = null) => {
    const { minX, maxX } = stageBoundsX();
    const groundList = [];
    for (const e of allActiveEnts()) {
      if (e.stackedOn || e.dragging || e.ballisticActive) continue;
      if ((e.y || 0) < -3 || e.leap) continue;
      if (isMiniEnt(e) && e.act && (e.act.type === 'ride' || e.act.type === 'leap' || e.act.type === 'chase' || e.act.type === 'scatter')) continue;
      groundList.push({
        id: e.id,
        ent: e,
        cx: entCx(e),
        halfW: entHalfW(e),
        locked: e.id === lockedId,
      });
    }
    if (groundList.length >= 2) {
      resolveGroundSeparation(groundList, minX, maxX, 6);
      for (const item of groundList) {
        if (!item.locked) setCx(item.ent, item.cx, true);
      }
    }
    syncStack();
  };

  return { readStageWidth, stageBoundsX, entBounds, clampActorX, entCx, setCx, findDirectRider, getStackDepth,
    getTowerRoot, getTowerMembers, getStackTop, listAllTowers, footYOf, syncStack,
    enforceGroundSeparation };
}
