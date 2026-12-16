/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 41c4070
 * Adapted for Codex Prism, 2026-12-16. On-demand 3D Star Tavern modal & 2D fallback stage. */
const starTavernPanel = (function () {
  'use strict';

  const STAGE_W = 640, STAGE_H = 360, FRAME_GAP_MS = 33;
  const SLOTS = Object.freeze([
    Object.freeze({ key: 'c', kind: 'clawd', cx: 72, zh: 'Clawd', en: 'Clawd', hex: '#d97757', rayA: '249,115,22', pose: 'happy', sym: 'spark' }),
    Object.freeze({ key: 'k', kind: 'cat', cx: 196, zh: '紫猫', en: 'Cat', hex: '#947fd6', rayA: '139,92,246', pose: 'happy', sym: 'heart' }),
    Object.freeze({ key: 'd', kind: 'dragon', cx: 320, zh: '小龙', en: 'Dragon', hex: '#94bbfa', rayA: '148,187,250', pose: 'dragonFlame', sym: 'spark' }),
    Object.freeze({ key: 'w', kind: 'whale', cx: 444, zh: '蓝鲸', en: 'Whale', hex: '#4e6fff', rayA: '78,111,255', pose: 'whaleSpout', sym: 'spark' }),
    Object.freeze({ key: 'm', kind: 'minis', cx: 566, zh: '迷你蟹', en: 'Minis', hex: '#fb923c', rayA: '251,146,60', pose: 'trick', sym: 'spark' }),
  ]);

  const LITE_ART = {
    source: 'dock-lite',
    drawMainActor(g, kind, pose, tick, ox, oy, px) {
      if (!g) return 0;
      const body = { clawd: '#d97757', cat: '#947fd6', dragon: '#d7dfef', whale: '#4e6fff' };
      const hi = { clawd: '#f1cbbb', cat: '#d9cff6', dragon: '#edf1fc', whale: '#c7d6ff' };
      const slp = pose === 'sleep';
      const bob = (pose === 'happy' || pose === 'dragonFlame' || pose === 'whaleSpout') && (tick % 2) ? -1 : 0;
      const x = ox * px, y = (oy + (slp ? 2 : 0) + bob) * px;
      g.fillStyle = body[kind] || '#d97757';
      g.fillRect(x + 2 * px, y + px, 12 * px, (slp ? 6 : 7) * px);
      if (kind === 'cat' || kind === 'dragon') {
        g.fillRect(x + 2 * px, y - px, 2 * px, 2 * px);
        g.fillRect(x + 12 * px, y - px, 2 * px, 2 * px);
      }
      if (kind === 'clawd') {
        const cy = pose === 'happy' ? y - px : y + 4 * px;
        g.fillRect(x, cy, 2 * px, 2 * px);
        g.fillRect(x + 14 * px, cy, 2 * px, 2 * px);
      }
      g.fillStyle = hi[kind] || '#fff';
      g.fillRect(x + 4 * px, y + 5 * px, 8 * px, 2 * px);
      g.fillStyle = '#141413';
      const ey = y + (slp ? 4 : 3) * px, eh = slp ? px : 2 * px;
      g.fillRect(x + 4 * px, ey, 2 * px, eh);
      g.fillRect(x + 10 * px, ey, 2 * px, eh);
      return 1;
    },
    drawMiniCrab(g, id, _f, ox, oy, px) {
      if (!g) return 0;
      const x = ox * px, y = oy * px;
      g.fillStyle = id === 'wizard' ? '#8a74cf' : '#d97757';
      g.fillRect(x + 2 * px, y + 2 * px, 12 * px, 5 * px);
      g.fillStyle = '#141413';
      g.fillRect(x + 4 * px, y + 3 * px, 2 * px, 2 * px);
      g.fillRect(x + 10 * px, y + 3 * px, 2 * px, 2 * px);
      return 1;
    },
  };

  function draw2dFallback(canvas, win, tickIdx, light, reduced, ptrInside, ptrNormX, art, slotInfos) {
    const dpr = Math.min((win && win.devicePixelRatio) || 1, 1.5);
    const tw = Math.round(STAGE_W * dpr), th = Math.round(STAGE_H * dpr);
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
    const g = canvas.getContext && canvas.getContext('2d');
    if (!g) return;
    if (typeof g.setTransform === 'function') g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, STAGE_W, STAGE_H);
    const parX = reduced || !ptrInside ? 0 : Math.round(ptrNormX * 8);
    g.fillStyle = light ? '#efe6d6' : '#101628';
    g.fillRect(0, 0, STAGE_W, 248);
    for (const wx of [146, 494]) {
      const x0 = wx + Math.round(parX * 0.35);
      g.fillStyle = light ? '#cbb899' : '#252d44'; g.fillRect(x0 - 36, 36, 72, 130);
      g.fillStyle = light ? '#b8d1eb' : '#112554'; g.fillRect(x0 - 30, 44, 60, 114);
      g.fillStyle = light ? '#fff8dc' : '#dceeff'; g.fillRect(x0 - 10, 62, 9, 9); g.fillRect(x0 + 11, 84, 3, 3);
    }
    const hx = 320 + Math.round(parX * 0.5);
    g.fillStyle = light ? '#a58d70' : '#2c3145'; g.fillRect(hx - 38, 154, 76, 94);
    g.fillStyle = '#181116'; g.fillRect(hx - 24, 176, 48, 70);
    g.fillStyle = '#e85d22'; g.fillRect(hx - 16, 214, 32, 28);
    g.fillStyle = '#ffbc42'; g.fillRect(hx - 9, 202 + (tickIdx % 2) * 3, 18, 32);
    g.fillStyle = light ? '#d4c09e' : '#221c29'; g.fillRect(0, 244, STAGE_W, 86);
    g.fillStyle = light ? '#8d704c' : '#120f18'; g.fillRect(0, 330, STAGE_W, 30);
    g.fillStyle = light ? '#e2d0b2' : '#312b3d'; g.fillRect(502, 232, 126, 66);
    g.fillStyle = light ? '#79a878' : '#3a7d5c'; g.fillRect(502, 232, 126, 4);
    for (let i = 0; i < slotInfos.length; i++) {
      const info = slotInfos[i], sl = info.sl, fy = sl.key === 'm' ? 276 : 292;
      if (info.light > 0.03 && typeof g.beginPath === 'function') {
        g.save && g.save();
        g.fillStyle = `rgba(${sl.rayA},${(0.22 * info.light).toFixed(3)})`;
        g.beginPath();
        g.moveTo(sl.cx - 12, 18); g.lineTo(sl.cx + 12, 18);
        g.lineTo(sl.cx + 56, fy + 10); g.lineTo(sl.cx - 56, fy + 10);
        g.closePath(); g.fill();
        g.restore && g.restore();
      }
      g.save && g.save();
      if (info.cnt === 0 && !info.isHov && !info.farewell) g.globalAlpha = light ? 0.56 : 0.45;
      if (sl.key !== 'm') {
        art.drawMainActor(g, sl.kind, info.pose, tickIdx + i, Math.round(sl.cx / 4) - 8, Math.round((fy + info.jumpPx) / 4) - 10, 4, {
          clipTick: info.clipTick, sym: info.sym, breath: info.breath, blink: info.blink, noShadow: true,
        });
      } else {
        for (const cd of [{ id: 'cowboy', dx: -26, dy: 0 }, { id: 'shades', dx: 26, dy: 0 }, { id: 'wizard', dx: 0, dy: info.cnt > 0 ? -14 : 2 }]) {
          art.drawMiniCrab(g, cd.id, info.cheering || info.isHov ? 'trick' : 'idle', Math.round((sl.cx + cd.dx) / 2) - 8, Math.round((fy + cd.dy) / 2) - 8, 2);
        }
      }
      g.restore && g.restore();
    }
  }

  function createTavernStage(opts = {}) {
    const targetDoc = opts.doc || (typeof doc !== 'undefined' ? doc : document);
    const targetWin = opts.win || (typeof win !== 'undefined' ? win : window);
    const t = opts.text || (typeof text === 'function' ? text : (zh, en) => en);
    const isLight = opts.isLight || (() => (typeof mode === 'function' ? mode() === 'light' : false));
    const isReduced = opts.isReduced || (() => (typeof moving === 'function' ? !moving() : false));
    const getArt = opts.getArt || (() => (typeof mascotRig !== 'undefined' && mascotRig && mascotRig.mascotArt) || LITE_ART);
    const getEngine = opts.getEngine || (() => (typeof starTavernWebGL !== 'undefined' ? starTavernWebGL : null));
    const getRoster = opts.getRoster || (() => ({ c: 0, k: 1, d: 0, w: 0, m: 0, lineup: ['cat'] }));
    const onToggleSlot = opts.onToggleSlot || (() => {});
    const onPreset = opts.onPreset || (() => {});
    const onDisposeNotify = opts.onDispose;

    const mk = (tag, cls, txt) => {
      const n = targetDoc.createElement(tag);
      if (cls) n.className = cls;
      if (txt !== undefined && txt !== null) n.textContent = String(txt);
      return n;
    };

    const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
    const reqAF = (fn) => (targetWin && typeof targetWin.requestAnimationFrame === 'function'
      ? targetWin.requestAnimationFrame(fn)
      : setTimeout(() => fn(nowMs()), 33));
    const canAF = (id) => {
      if (!id) return;
      if (targetWin && typeof targetWin.cancelAnimationFrame === 'function') targetWin.cancelAnimationFrame(id);
      else clearTimeout(id);
    };

    const wrap = mk('div', 'tavern-stage');
    wrap.dataset.tavernStage = '1';
    const hint = mk('p', 'hint tavern-hint', t(
      '在 3D 视差星辰酒馆中直接点击伙伴即可增减出场阵容，移动鼠标感受景深视差。',
      'Click companions directly inside the 3D Star Tavern to toggle your lineup, and move the cursor for depth parallax.'
    ));
    const frame = mk('div', 'tavern-frame');
    const makeCanvas = () => {
      const cv = mk('canvas', 'tavern-canvas');
      cv.width = STAGE_W;
      cv.height = STAGE_H;
      cv.setAttribute('aria-label', t('星辰酒馆舞台', 'Star Tavern Stage'));
      return cv;
    };
    let canvas = makeCanvas();
    frame.append(canvas);

    const modeNote = mk('p', 'hint tavern-mode-note');
    modeNote.hidden = true;
    const slotGrid = mk('div', 'tavern-slots');
    const presetBar = mk('div', 'tavern-presets');
    wrap.append(hint, frame, modeNote, slotGrid, presetBar);

    let disposed = false, rafId = 0, wakeRafId = 0, lastDrawAt = 0, lastStepAt = 0, hoveredSlot = -1;
    let ptrNormX = 0, ptrNormY = 0, ptrInside = false, webglStage = null, webglBlocked = false;
    let cRect = null, cRectAt = 0, winBlurred = false, pendingWakeDraw = false;

    const isDormant = () => Boolean(
      disposed || winBlurred || targetDoc?.hidden ||
      targetDoc?.documentElement?.getAttribute?.('data-codex-prism-win-blur') === '1'
    );
    const cancelWakeDraw = () => { if (wakeRafId) { canAF(wakeRafId); wakeRafId = 0; } };

    const countOf = (r, key) => (r && r[key] ? 1 : 0);
    const r0 = getRoster();
    const states = SLOTS.map((sl) => ({
      key: sl.key, light: countOf(r0, sl.key) > 0 ? 1 : 0,
      cheerStart: 0, cheerUntil: 0, farewellUntil: 0, rippleStart: 0,
    }));
    const slotBtns = [], presetBtns = [];

    const triggerReactions = (prev, next) => {
      const now = nowMs();
      SLOTS.forEach((sl, i) => {
        const b = countOf(prev, sl.key), a = countOf(next, sl.key);
        if (a > b) {
          states[i].cheerStart = now;
          states[i].cheerUntil = now + 1150;
          states[i].farewellUntil = 0;
          states[i].rippleStart = now;
        } else if (a === 0 && b > 0) {
          states[i].farewellUntil = now + 520;
          states[i].cheerUntil = 0;
        }
      });
    };

    const syncButtons = () => {
      const r = getRoster();
      SLOTS.forEach((sl, i) => {
        const ref = slotBtns[i];
        if (!ref) return;
        const on = countOf(r, sl.key) > 0;
        ref.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        ref.btn.dataset.active = on ? '1' : '0';
        ref.stateEl.textContent = on ? t('已上场', 'Active') : t('休息中', 'Resting');
        ref.btn.style.setProperty('--slot-rgb', sl.rayA);
      });
      const activeMain = (r.c ? 1 : 0) + (r.k ? 1 : 0) + (r.d ? 1 : 0) + (r.w ? 1 : 0);
      const presetState = activeMain === 0 && !r.m ? 'off'
        : activeMain === 1 && r.c && !r.m ? 'solo'
        : activeMain === 4 && r.m ? 'quad-minis'
        : activeMain === 4 && !r.m ? 'quad'
        : '';
      for (const p of presetBtns) {
        const act = presetState === p.id;
        p.btn.setAttribute('aria-pressed', act ? 'true' : 'false');
        p.btn.classList.toggle('primary', act);
      }
    };

    const toggleSlot = (idx) => {
      const sl = SLOTS[idx];
      if (!sl || disposed) return;
      const prev = getRoster();
      onToggleSlot(sl.kind, sl.key);
      const next = getRoster();
      triggerReactions(prev, next);
      syncButtons();
      drawFrame(nowMs(), true);
    };

    const applyPreset = (pid) => {
      if (disposed) return;
      const prev = getRoster();
      onPreset(pid);
      const next = getRoster();
      triggerReactions(prev, next);
      syncButtons();
      drawFrame(nowMs(), true);
    };

    SLOTS.forEach((sl, idx) => {
      const btn = mk('button', 'tavern-slot');
      btn.type = 'button';
      btn.dataset.tavernSlot = sl.key;
      const dot = mk('span', 'tavern-slot-dot');
      dot.setAttribute('aria-hidden', 'true');
      dot.style.background = sl.hex;
      const nameEl = mk('span', 'tavern-slot-name', t(sl.zh, sl.en));
      const head = mk('span', 'tavern-slot-head');
      head.append(dot, nameEl);
      const stateEl = mk('span', 'tavern-slot-state', '');
      btn.append(head, stateEl);
      btn.addEventListener('pointerenter', () => { hoveredSlot = idx; if (isReduced()) drawFrame(nowMs(), true); });
      btn.addEventListener('pointerleave', () => { if (hoveredSlot === idx) hoveredSlot = -1; if (isReduced()) drawFrame(nowMs(), true); });
      btn.addEventListener('click', (ev) => { ev && ev.stopPropagation && ev.stopPropagation(); toggleSlot(idx); });
      slotBtns.push({ btn, stateEl });
      slotGrid.append(btn);
    });

    for (const [pid, zh, en] of [
      ['solo', '单宠 Clawd', 'Solo Clawd'],
      ['quad', '四宠全员', 'All Four'],
      ['quad-minis', '全员 + 迷你蟹', 'All + Minis'],
      ['off', '暂休隐藏', 'Rest All'],
    ]) {
      const pb = mk('button', 'chip tavern-preset-btn', t(zh, en));
      pb.type = 'button';
      pb.dataset.tavernPreset = pid;
      pb.addEventListener('click', (ev) => { ev && ev.stopPropagation && ev.stopPropagation(); applyPreset(pid); });
      presetBtns.push({ id: pid, btn: pb });
      presetBar.append(pb);
    }

    const clrRect = () => { cRect = null; cRectAt = 0; };
    const getRect = () => {
      if (typeof canvas.getBoundingClientRect !== 'function') return null;
      const now = nowMs();
      if (cRect && now - cRectAt < 250 && cRect.width > 0 && cRect.height > 0) return cRect;
      const r = canvas.getBoundingClientRect();
      if (!r || !r.width || !r.height) return null;
      cRect = r; cRectAt = now; return r;
    };
    const toNdc = (ev) => {
      const r = ev ? getRect() : null;
      if (!r) return null;
      const u = (ev.clientX - r.left) / r.width;
      const v = (ev.clientY - r.top) / r.height;
      return u < 0 || u > 1 || v < 0 || v > 1 ? null : { u, v, nx: u * 2 - 1, ny: 1 - v * 2 };
    };
    const pickSlot = (ev, prePt) => {
      const pt = prePt || toNdc(ev);
      if (!pt) return -1;
      if (webglStage && typeof webglStage.pickSlot === 'function') {
        const hit = webglStage.pickSlot(pt.nx, pt.ny);
        if (hit >= 0) return hit;
      }
      return pt.v < 0.08 ? -1 : Math.max(0, Math.min(4, Math.floor(pt.u * 5)));
    };
    const onMove = (ev) => {
      if (disposed) return;
      const pt = toNdc(ev);
      if (pt) {
        ptrNormX = pt.nx; ptrNormY = pt.ny; ptrInside = true;
        webglStage && webglStage.setPointer && webglStage.setPointer(pt.nx, pt.ny, true);
      }
      const h = pt ? pickSlot(ev, pt) : -1;
      if (h !== hoveredSlot) { hoveredSlot = h; if (isReduced()) drawFrame(nowMs(), true); }
    };
    const onLeave = () => {
      hoveredSlot = -1; ptrInside = false; ptrNormX = ptrNormY = 0;
      webglStage && webglStage.setPointer && webglStage.setPointer(0, 0, false);
      if (!disposed && isReduced()) drawFrame(nowMs(), true);
    };
    const onClick = (ev) => {
      ev && ev.stopPropagation && ev.stopPropagation();
      if (disposed) return;
      clrRect();
      const h = pickSlot(ev, null);
      if (h >= 0) toggleSlot(h);
    };
    const bindCv = (cv) => {
      cv.addEventListener('pointermove', onMove, { passive: true });
      cv.addEventListener('pointerleave', onLeave, { passive: true });
      cv.addEventListener('click', onClick);
    };
    const unbindCv = (cv) => {
      cv.removeEventListener && cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener && cv.removeEventListener('pointerleave', onLeave);
      cv.removeEventListener && cv.removeEventListener('click', onClick);
    };
    bindCv(canvas);

    const fallbackTo2d = () => {
      webglBlocked = true;
      if (webglStage) { try { webglStage.dispose(); } catch {} webglStage = null; }
      clrRect(); unbindCv(canvas);
      const nextCv = makeCanvas();
      if (canvas.parentNode && typeof canvas.parentNode.insertBefore === 'function') {
        canvas.parentNode.insertBefore(nextCv, canvas);
        canvas.remove && canvas.remove();
      } else {
        frame.replaceChildren(nextCv);
      }
      canvas = nextCv;
      bindCv(canvas);
      modeNote.textContent = t('已自动切换至 2D 像素酒馆兼容模式。', 'Switched to 2D pixel tavern compatibility mode.');
      modeNote.hidden = false;
      if (!disposed) drawFrame(nowMs(), true);
    };

    const scheduleWakeDraw = () => {
      if (isDormant()) { if (!disposed) pendingWakeDraw = true; return; }
      if (wakeRafId) return;
      wakeRafId = reqAF(() => {
        wakeRafId = 0;
        if (isDormant()) { if (!disposed) pendingWakeDraw = true; return; }
        pendingWakeDraw = false;
        drawFrame(nowMs(), true);
      });
    };

    const ensureGl = () => {
      if (webglStage || webglBlocked || disposed) return webglStage;
      const eng = getEngine();
      if (!eng || typeof eng.createStage !== 'function') return null;
      try {
        const inst = eng.createStage({
          canvas, doc: targetDoc, onContextLost: fallbackTo2d,
          onAtlasReady: () => { if (!disposed) scheduleWakeDraw(); },
          onWake: (needsDraw) => { if (!disposed && (needsDraw || pendingWakeDraw)) scheduleWakeDraw(); },
        });
        if (inst) {
          webglStage = inst;
          webglStage.setPointer && webglStage.setPointer(ptrNormX, ptrNormY, ptrInside);
          modeNote.hidden = true;
          return webglStage;
        }
      } catch {}
      webglBlocked = true;
      modeNote.textContent = t('已自动切换至 2D 像素酒馆兼容模式。', 'Switched to 2D pixel tavern compatibility mode.');
      modeNote.hidden = false;
      return null;
    };

    const drawFrame = (now, force = false) => {
      if (disposed) return;
      if (isDormant()) { pendingWakeDraw = true; return; }
      if (!force && now - lastDrawAt < FRAME_GAP_MS) return;
      const dt = lastStepAt ? Math.min(80, Math.max(8, now - lastStepAt)) : 33;
      lastStepAt = now; lastDrawAt = now;
      const tickIdx = Math.floor(now / 150);
      const light = isLight(), reduced = isReduced(), r = getRoster(), art = getArt();
      const smoothK = Math.min(1, dt / 110);
      const slotInfos = [];
      for (let i = 0; i < SLOTS.length; i++) {
        const sl = SLOTS[i], st = states[i], cnt = countOf(r, sl.key), isHov = hoveredSlot === i;
        const target = cnt > 0 ? 1 : (isHov ? 0.45 : 0);
        st.light += (target - st.light) * (reduced ? 1 : smoothK);
        if (Math.abs(target - st.light) < 0.01) st.light = target;
        const cheering = st.cheerUntil > now;
        const farewell = !cheering && st.farewellUntil > now;
        const cheerProg = cheering ? Math.max(0, Math.min(1, (now - st.cheerStart) / 1150)) : 0;
        const rippleProg = st.rippleStart && now - st.rippleStart < 780 ? (now - st.rippleStart) / 780 : 0;
        let pose = 'idle', jumpPx = 0, jumpWorld = 0, sym = null;
        if (cheering) {
          pose = sl.pose; sym = sl.sym;
          const arc = Math.abs(Math.sin(cheerProg * Math.PI * 2));
          jumpPx = -Math.round(arc * 16);
          jumpWorld = arc * 0.36;
        } else if (farewell) {
          pose = 'wave';
        } else if (cnt === 0) {
          pose = isHov ? 'tilt' : 'sleep';
          if (pose === 'sleep') sym = (tickIdx + i) % 6 < 3 ? 'z1' : 'z2';
        } else {
          pose = isHov ? 'tilt' : 'idle';
        }
        slotInfos.push({
          sl, st, cnt, isHov, light: st.light, cheering, farewell, cheerProg, rippleProg,
          kind: sl.kind, pose, sym, jumpPx, jumpWorld,
          breath: pose === 'idle' && (tickIdx + i * 3) % 14 === 0,
          blink: pose === 'idle' && (tickIdx + i * 5) % 22 === 0,
          animTick: tickIdx + i,
          clipTick: cheering ? Math.floor((now - st.cheerStart) / 120) : tickIdx + i,
        });
      }
      const glInst = ensureGl();
      if (glInst && !(glInst.isContextLost && glInst.isContextLost())) {
        if (glInst.render(now, { dt, light, reducedMotion: reduced, art, tickIdx, slotInfos })) return;
        fallbackTo2d();
        return;
      }
      draw2dFallback(canvas, targetWin, tickIdx, light, reduced, ptrInside, ptrNormX, art, slotInfos);
    };

    const stepLoop = (ts) => {
      rafId = 0;
      if (disposed) return;
      if (isDormant()) { pendingWakeDraw = true; return; }
      drawFrame(ts || nowMs(), false);
      if (!isDormant() && !isReduced()) rafId = reqAF(stepLoop);
    };

    const syncWakeState = (nextBlurred) => {
      if (disposed) return;
      if (typeof nextBlurred === 'boolean') winBlurred = nextBlurred;
      if (isDormant()) {
        cancelWakeDraw();
        if (rafId) { canAF(rafId); rafId = 0; }
        return;
      }
      if (pendingWakeDraw || (webglStage && webglStage.getStats && webglStage.getStats().needsWakeRender)) scheduleWakeDraw();
      if (!rafId && !isReduced()) rafId = reqAF(stepLoop);
    };

    const onWinBlur = () => syncWakeState(true);
    const onWinFocus = () => syncWakeState(false);
    const onVisChange = () => syncWakeState(Boolean(targetDoc && targetDoc.hidden));

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      cancelWakeDraw();
      if (rafId) { canAF(rafId); rafId = 0; }
      targetWin && targetWin.removeEventListener && targetWin.removeEventListener('resize', clrRect);
      targetWin && targetWin.removeEventListener && targetWin.removeEventListener('blur', onWinBlur);
      targetWin && targetWin.removeEventListener && targetWin.removeEventListener('focus', onWinFocus);
      targetDoc && targetDoc.removeEventListener && targetDoc.removeEventListener('visibilitychange', onVisChange);
      unbindCv(canvas);
      if (webglStage) { try { webglStage.dispose(); } catch {} webglStage = null; }
      canvas.width = 0; canvas.height = 0;
      onDisposeNotify && onDisposeNotify();
    };

    syncButtons();
    targetWin && targetWin.addEventListener && targetWin.addEventListener('resize', clrRect, { passive: true });
    targetWin && targetWin.addEventListener && targetWin.addEventListener('blur', onWinBlur, { passive: true });
    targetWin && targetWin.addEventListener && targetWin.addEventListener('focus', onWinFocus, { passive: true });
    targetDoc && targetDoc.addEventListener && targetDoc.addEventListener('visibilitychange', onVisChange);
    if (!isDormant()) {
      drawFrame(nowMs(), true);
      if (!isReduced()) rafId = reqAF(stepLoop);
    } else {
      pendingWakeDraw = true;
    }

    return {
      el: wrap,
      sync() {
        if (disposed) return;
        syncButtons();
        drawFrame(nowMs(), true);
      },
      getStats: () => ({
        backend: webglStage ? 'webgl2' : '2d',
        disposed,
        hasRaf: Boolean(rafId || wakeRafId),
      }),
      dispose,
    };
  }

  const api = { STAGE_W, STAGE_H, SLOTS, createTavernStage };
  if (typeof module === 'object' && module.exports) module.exports = api;
  return api;
})();
