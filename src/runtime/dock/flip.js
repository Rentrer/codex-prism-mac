/* Codex Prism Dock · GPL-3.0-only
 * FLIP spring thumb flight for segmented controls and rail active blade.
 * Adapted from RMvdesi/obsidian-prism v1.1.1 vendor/prism-dock/dock-specimen.js. */
function mountDockFlip({ panel, rail, main }) {
  const FLIP_TTL = 260;
  const E_STD = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const segAnims = new Set();
  const pendingSeg = new Map();
  const inFlightSeg = new Map();
  let pendingRail = null, inFlightRail = null, disposedFlip = false;

  const nowMs = () => Date.now();
  const f1 = n => n.toFixed(1);
  const segKeyOf = grp => {
    const k = grp?.dataset?.segKey || grp?.getAttribute?.('aria-label') || '';
    if (!k) return '';
    return (panel.dataset.activeTab || '') + ':' + k;
  };
  const readRelBox = (container, child) => {
    if (!container || !child) return null;
    const cr = child.getBoundingClientRect?.();
    const gr = container.getBoundingClientRect?.();
    if (!cr || !gr || cr.width <= 0 || cr.height <= 0) return null;
    return {
      x: cr.left - gr.left - (container.clientLeft || 0) + (container.scrollLeft || 0),
      y: cr.top - gr.top - (container.clientTop || 0) + (container.scrollTop || 0),
      w: cr.width,
      h: cr.height,
    };
  };
  const springTiming = (lv, durOv) => {
    if (lv === 'ultra' && typeof springLinear === 'function') {
      const s = springLinear({ stiffness: 430, damping: 30, mass: 0.88 });
      return { duration: durOv > 0 ? durOv : Math.min(260, Math.max(200, s.durationMs)), easing: s.easing };
    }
    return { duration: durOv > 0 ? durOv : (lv === 'ultra' ? 235 : 175), easing: E_STD };
  };
  const trackAnim = (anim, onEnd) => {
    if (!anim) return;
    segAnims.add(anim);
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      segAnims.delete(anim);
      try { onEnd?.(); } catch {}
    };
    anim.onfinish = fin;
    anim.oncancel = fin;
  };

  function flySegment(grp, cur, prev, lv, durOv = 0) {
    const nb = readRelBox(grp, cur);
    if (!nb) return false;
    const dx = prev.x - nb.x, dy = prev.y - nb.y;
    const sx = prev.w / nb.w, sy = prev.h / nb.h;
    if (Math.abs(dx) <= 1.5 && Math.abs(dy) <= 1.5 && Math.abs(sx - 1) < 0.025) return false;
    if (typeof grp.__cpFlipClean === 'function') {
      try { grp.__cpFlipClean(); } catch {}
      grp.__cpFlipClean = null;
    }
    if (lv === 'reduced') {
      if (typeof cur.animate === 'function') {
        trackAnim(cur.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' }));
      }
      return true;
    }
    const thumb = doc.createElement('span');
    if (typeof thumb.animate !== 'function') return false;
    thumb.className = 'cp-seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    thumb.style.left = f1(nb.x) + 'px';
    thumb.style.top = f1(nb.y) + 'px';
    thumb.style.width = f1(nb.w) + 'px';
    thumb.style.height = f1(nb.h) + 'px';
    thumb.style.transformOrigin = '0 0';

    const flat = Math.abs(dy) <= 2 && Math.abs(sy - 1) < 0.03;
    const kf = flat
      ? [{ transform: `translate3d(${f1(dx)}px, 0, 0) scaleX(${sx.toFixed(4)})` }, { transform: 'translate3d(0, 0, 0) scaleX(1)' }]
      : [{ transform: `translate3d(${f1(dx)}px, ${f1(dy)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` }, { transform: 'translate3d(0, 0, 0) scale(1, 1)' }];

    const { duration, easing } = springTiming(lv, durOv);
    cur.classList.add('is-flip-flying');
    grp.appendChild(thumb);
    let anim;
    try {
      anim = thumb.animate(kf, { duration, easing, fill: 'both' });
    } catch {
      cur.classList.remove('is-flip-flying');
      thumb.remove();
      return false;
    }
    const rec = { key: prev.key, x: prev.x, y: prev.y, w: prev.w, h: prev.h, tx: nb.x, ty: nb.y, tw: nb.w, th: nb.h, dur: duration, startTs: nowMs() };
    inFlightSeg.set(prev.key, rec);
    const clean = () => {
      cur.classList.remove('is-flip-flying');
      thumb.remove();
      if (grp.__cpFlipClean === clean) grp.__cpFlipClean = null;
      if (inFlightSeg.get(prev.key) === rec) inFlightSeg.delete(prev.key);
    };
    grp.__cpFlipClean = () => { try { anim.cancel(); } catch {} clean(); };
    trackAnim(anim, clean);
    return true;
  }

  function flyRail(curBtn, prev, lv) {
    const nb = readRelBox(rail, curBtn);
    if (!nb) return false;
    const dy = prev.y - nb.y;
    if (Math.abs(dy) <= 2) return false;
    if (typeof rail.__cpRailClean === 'function') {
      try { rail.__cpRailClean(); } catch {}
      rail.__cpRailClean = null;
    }
    const needle = doc.createElement('span');
    if (typeof needle.animate !== 'function') return false;
    needle.className = 'cp-rail-needle';
    needle.setAttribute('aria-hidden', 'true');
    const targetTop = nb.y + 13;
    const targetLeft = Math.max(0, nb.x - 6);
    needle.style.left = f1(targetLeft) + 'px';
    needle.style.top = f1(targetTop) + 'px';
    const { duration, easing } = springTiming(lv, 0);
    curBtn.classList.add('is-flip-flying');
    rail.appendChild(needle);
    let anim;
    try {
      anim = needle.animate(
        [{ transform: `translate3d(0, ${f1(dy)}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
        { duration, easing, fill: 'both' }
      );
    } catch {
      curBtn.classList.remove('is-flip-flying');
      needle.remove();
      return false;
    }
    const rec = { y: prev.y, ty: nb.y, dur: duration, startTs: nowMs() };
    inFlightRail = rec;
    const clean = () => {
      curBtn.classList.remove('is-flip-flying');
      needle.remove();
      if (rail.__cpRailClean === clean) rail.__cpRailClean = null;
      if (inFlightRail === rec) inFlightRail = null;
    };
    rail.__cpRailClean = () => { try { anim.cancel(); } catch {} clean(); };
    trackAnim(anim, clean);
    return true;
  }

  function snapshotSegments() {
    const now = nowMs();
    for (const grp of main.querySelectorAll('.segments')) {
      const key = segKeyOf(grp);
      if (!key) continue;
      const fly = inFlightSeg.get(key);
      if (fly && now - fly.startTs < fly.dur - 20) {
        const frac = Math.max(0, Math.min(0.88, (now - fly.startTs) / fly.dur));
        pendingSeg.set(key, {
          key,
          x: fly.x + (fly.tx - fly.x) * frac,
          y: fly.y + (fly.ty - fly.y) * frac,
          w: fly.w + (fly.tw - fly.w) * frac,
          h: fly.h + (fly.th - fly.h) * frac,
          ts: now,
        });
        continue;
      }
      const active = grp.querySelector('.segment[aria-pressed="true"]');
      const box = readRelBox(grp, active);
      if (box) pendingSeg.set(key, { key, ...box, ts: now });
    }
  }

  function snapshotRail() {
    const now = nowMs();
    if (inFlightRail && now - inFlightRail.startTs < inFlightRail.dur - 20) {
      const frac = Math.max(0, Math.min(0.88, (now - inFlightRail.startTs) / inFlightRail.dur));
      pendingRail = { y: inFlightRail.y + (inFlightRail.ty - inFlightRail.y) * frac, ts: now };
      return;
    }
    const active = rail.querySelector('.rail-btn.is-active');
    const box = readRelBox(rail, active);
    if (box) pendingRail = { ...box, ts: now };
  }

  function beforeRender() {
    if (disposedFlip) return;
    const lv = motion();
    if (lv === 'off' || reducedQuery.matches) {
      pendingSeg.clear();
      pendingRail = null;
      return;
    }
    snapshotSegments();
    snapshotRail();
  }

  function afterRender() {
    if (disposedFlip) return;
    const lv = motion();
    if (lv === 'off' || reducedQuery.matches) {
      pendingSeg.clear();
      pendingRail = null;
      return;
    }
    const now = nowMs();
    if (pendingRail) {
      const p = pendingRail;
      pendingRail = null;
      if (now - p.ts <= FLIP_TTL && lv !== 'reduced') {
        const cur = rail.querySelector('.rail-btn.is-active');
        if (cur) flyRail(cur, p, lv);
      }
    }
    if (pendingSeg.size) {
      const map = new Map(pendingSeg);
      pendingSeg.clear();
      for (const grp of main.querySelectorAll('.segments')) {
        const key = segKeyOf(grp);
        const prev = key && map.get(key);
        if (!prev || now - prev.ts > FLIP_TTL) continue;
        const cur = grp.querySelector('.segment[aria-pressed="true"]');
        if (cur) flySegment(grp, cur, prev, lv, 0);
      }
    }
  }

  function dispose() {
    disposedFlip = true;
    pendingSeg.clear();
    inFlightSeg.clear();
    pendingRail = null;
    inFlightRail = null;
    for (const anim of [...segAnims]) {
      try { anim.cancel(); } catch {}
    }
    segAnims.clear();
    for (const node of panel.querySelectorAll('.cp-seg-thumb,.cp-rail-needle')) node.remove();
    for (const el of panel.querySelectorAll('.is-flip-flying')) el.classList.remove('is-flip-flying');
  }

  return { beforeRender, afterRender, dispose };
}
