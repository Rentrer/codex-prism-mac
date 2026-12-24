/* Codex Prism · GPL-3.0-only
 * 2026-12-25: split workspace sizing adapted from XiGuaOhh/codex-prism v0.4.4. */
function createConversationVisuals(session, scene, activity, {
  pacer, aura, glass, historyWindow, scheduleScan, paused, beginScroll,
}) {
  let layer, waves, gridKey, glowCanvas, runeCanvas;
  let parkedField = null, releaseTimer = 0;
  let wakeTimer = 0, driftTimer = 0, driftFrame = 0, lastGlyph = 0;
  let pointer = null, lastPointer = 0, paneRectAt = 0;
  let lastSkimX = null, lastSkimY = null, lastSkimAt = 0, skimCarry = 0;
  const surfaceRims = new Set();
  const bubbleSel = '[data-user-message-bubble],.bg-user-message,[class*="compactMessageBubble-"],[class*="accentedBubble-"]';
  const menuMirrorSel = '[role="menu"],[role="listbox"],[data-model-picker-view]';
  const reflectCardSel = '[data-approval-pending="true"],[data-approval-request]:not([hidden]),[data-approval-prompt]:not([hidden])';
  const scrollBottomRe = /(?:scroll\s*to\s*bottom|jump\s*to\s*(?:bottom|latest)|回到底部|滚动到底部|滾動到底部|跳到底部)/i;
  const canSurfaceHost = el => {
    if (!el?.isConnected || el.closest?.('#codex-prism-dock-host,#codex-prism-vial-host')) return false;
    if (el.hasAttribute?.('data-hover-card-popup') || el.hidden || el.getAttribute?.('aria-hidden') === 'true') return false;
    const pos = getComputedStyle(el).position;
    if (pos === 'static') return false;
    const r = el.getBoundingClientRect?.();
    return Boolean(r && r.width >= 24 && r.height >= 24);
  };
  function clearSurfaceRims() {
    for (const el of surfaceRims) {
      if (el === session.composer) continue;
      el.removeAttribute('data-codex-prism-prism-box');
      el.removeAttribute('data-codex-prism-prism-mirror');
      el.removeAttribute('data-codex-prism-prism-reflect');
    }
    surfaceRims.clear();
  }
  function syncSurfaceRims() {
    const next = new Set();
    if (config.enabled && moving() && !perfActive() && config.intensity > 0) {
      for (const el of doc.querySelectorAll(menuMirrorSel)) {
        if (el === session.composer || !canSurfaceHost(el)) continue;
        setAttr(el, 'data-codex-prism-prism-box', 1);
        setAttr(el, 'data-codex-prism-prism-mirror', 1);
        el.removeAttribute('data-codex-prism-prism-reflect');
        next.add(el);
      }
      if (session.pane?.isConnected) {
        for (const el of session.pane.querySelectorAll(reflectCardSel)) {
          if (el === session.composer || next.has(el) || !canSurfaceHost(el)) continue;
          setAttr(el, 'data-codex-prism-prism-box', 1);
          el.removeAttribute('data-codex-prism-prism-mirror');
          setAttr(el, 'data-codex-prism-prism-reflect', 'bottom');
          next.add(el);
        }
        const footerWrap = session.composer?.closest?.('[data-thread-scroll-footer]')?.parentElement;
        if (footerWrap) {
          for (const btn of footerWrap.querySelectorAll('button[aria-label],button[title]')) {
            if (session.composer?.contains(btn) || next.has(btn)) continue;
            const lbl = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`;
            if (!scrollBottomRe.test(lbl) || !canSurfaceHost(btn)) continue;
            setAttr(btn, 'data-codex-prism-prism-box', 1);
            btn.removeAttribute('data-codex-prism-prism-mirror');
            setAttr(btn, 'data-codex-prism-prism-reflect', 'bottom');
            next.add(btn);
          }
        }
      }
    }
    let changed = next.size !== surfaceRims.size;
    for (const old of surfaceRims) {
      if (!next.has(old)) {
        changed = true;
        if (old !== session.composer) {
          old.removeAttribute('data-codex-prism-prism-box');
          old.removeAttribute('data-codex-prism-prism-mirror');
          old.removeAttribute('data-codex-prism-prism-reflect');
        }
      }
    }
    if (!changed) {
      for (const n of next) if (!surfaceRims.has(n)) { changed = true; break; }
    }
    surfaceRims.clear();
    for (const n of next) surfaceRims.add(n);
    return changed;
  }
  const cancelDraw = () => {
    if (wakeTimer) { clearTimeout(wakeTimer); wakeTimer = 0; }
    if (scene.frameId) { cancelAnimationFrame(scene.frameId); scene.frameId = 0; }
  };
  function releaseRim() {
    clearSurfaceRims();
    scene.rim?.teardown();
    scene.rim = null;
    if (session.composer) {
      session.composer.removeAttribute('data-codex-prism-prism-box');
      for (const key of ['--ag-px','--ag-py']) session.composer.style.removeProperty(key);
    }
  }
  function syncRim() {
    if (!session.composer || !moving() || perfActive() || !config.intensity) {scene.rimDirty=false;return releaseRim();}
    const surfacesChanged = syncSurfaceRims();
    if (scene.rim && !scene.rimDirty && !surfacesChanged) return;
    if (paused()) {scene.rimDirty=true;return;}
    scene.rimDirty=false;
    if (!scene.rim) {
      setAttr(session.composer, 'data-codex-prism-prism-box', 1);
      scene.rim = rimCore.createPrismRimCanvasController({
        isDestroyed: () => disposed, isDarkTheme: () => mode() === 'dark',
        motionReduced: () => !moving(), isSuspended:paused, getMinFrameGapMs:pacer.gap, getBubbles:historyWindow.bubbles,
        getActiveBox:()=>historyWindow.last()?session.composer:null,
        getExtraBoxes:()=>surfaceRims.size?[...surfaceRims]:null,
        getAmbientIntensity: () => config.intensity / 100, getAccentTone: spectrum,
        canMountRealCanvas: el => el === session.composer || el.hasAttribute('data-user-message-bubble') || Boolean(el.matches?.(bubbleSel)) || el.classList.contains('cp-home-panel') || el.getAttribute?.('data-codex-prism-prism-mirror') === '1' || el.getAttribute?.('data-codex-prism-prism-reflect') === 'bottom',
        setAttrIfChanged: setAttr, runGuardedMut: fn => fn(), onComposerRimUpdate: mascot.light,
      });
    }
    scene.rim.rescanNow();
  }
  // The home field keeps a slow clock of its own. Typing and sidebar
  // traversal may cancel the full scene without cancelling the next glyph.
  function canDrift() {
    return session.home && scene.glyphs && scene.glyphs.mode !== 'none' && !disposed && !session.sleeping && !doc.hidden &&
      !activity.away && !activity.scrollingList && !perfActive() && moving();
  }
  function stopDrift() {
    clearTimeout(driftTimer);
    cancelAnimationFrame(driftFrame);
    driftTimer = driftFrame = 0;
  }
  function syncDrift() {
    if (!canDrift()) return stopDrift();
    if (driftTimer || driftFrame) return;
    const delay = scene.glyphs.mode === '2d' ? 200 : session.resting ? 160 : 100;
    driftTimer = setTimeout(() => {
      driftTimer = 0;
      if (!canDrift()) return;
      if (scene.frameId) return syncDrift();
      driftFrame = requestAnimationFrame(now => {
        driftFrame = 0;
        if (!canDrift()) return;
        if (!scene.frameId && now - lastGlyph >= delay - 1 && scene.glyphs.needsDraw(now, false)) paintGlyphs(now, false);
        syncDrift();
      });
    }, delay);
  }
  function resetPane() {
    stopDrift();
    cancelDraw();
    scene.skyKey = '';
    scene.needsPaint = false;
    scene.tideAt = scene.wakeUntil = scene.last = 0;
    scene.paneRect = pointer = lastSkimX = lastSkimY = gridKey = null;
    lastGlyph = lastPointer = lastSkimAt = skimCarry = paneRectAt = 0;
    scene.sky?.resetSession();
  }
  function dropParkedField() {
    parkedField?.glyphs.dispose();
    parkedField = null;
  }
  function detachField(park) {
    stopDrift();
    runeCanvas?.remove();
    if (park && scene.glyphs?.mode === 'webgl2' && !scene.glyphs.isContextLost()) {
      // Keep just the compiled home renderer. A 2D renderer retains a full
      // ImageData buffer even when its canvas is shrunk, so never park it.
      runeCanvas.width = runeCanvas.height = 1;
      parkedField = { canvas: runeCanvas, glyphs: scene.glyphs };
    } else scene.glyphs?.dispose();
    lastGlyph = 0;
    scene.glyphs = runeCanvas = gridKey = waves = pointer = null;
  }
  function dropGlow() {
    scene.sky?.dispose();
    glowCanvas?.remove();
    scene.sky = glowCanvas = null;
  }
  function detachLayer() {
    layer?.parentElement?.removeAttribute('data-cp-field-parent');
    layer?.remove();
  }
  function releaseSky() {
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    resetPane();
    dropParkedField();
    detachField(false);
    dropGlow();
    detachLayer();
    layer = null;
  }
  function fitField(w, h) {
    const cols = Math.ceil(w / rippleCore.RIPPLE.cellWidth), rows = Math.ceil(h / rippleCore.RIPPLE.cellHeight);
    if (parkedField) {
      scene.glyphs = parkedField.glyphs;
      runeCanvas = parkedField.canvas;
      parkedField = null;
    }
    const nextWaves = rippleCore.createWaveField(cols, rows);
    if (scene.glyphs && !scene.glyphs.resize(cols, rows, nextWaves, 1)) detachField(false);
    waves = nextWaves;
    if (!runeCanvas) {
      runeCanvas = doc.createElement('canvas');
      runeCanvas.className = 'cp-runes';
    }
    if (runeCanvas.width !== w) runeCanvas.width = w;
    if (runeCanvas.height !== h) runeCanvas.height = h;
    if (runeCanvas.parentElement !== layer) layer.append(runeCanvas);
    scene.glyphs ??= rippleCore.createGlyphField(runeCanvas,cols,rows,waves,{onContextLost:scheduleScan});
    gridKey = w + '/' + h;
  }
  function syncHomeLayout() {
    const next=session.home && config.enabled && config.homeLayout==='centered' ?
      session.composer?.closest('[data-composer-placement="home"],[class*="group/home-composer-layout"],[data-rail-home-surface]') : null;
    if (scene.centeredHome!==next) {
      scene.centeredHome?.removeAttribute('data-cp-home-layout');
      scene.centeredHome=next;
      next?.setAttribute('data-cp-home-layout','centered');
    }
  }
  function syncSky() {
    if (!config.enabled || !config.intensity || (session.home && config.homeLayout === 'native')) return releaseSky();
    const limited = perfActive();
    const homeOnly = config.ripple === 'home' && config.homeLayout !== 'native';
    const field = !limited && (config.ripple === 'all' || (session.home && homeOnly));
    if (limited && (scene.sky || scene.glyphs || parkedField)) releaseSky();
    if (parkedField && (!homeOnly || parkedField.glyphs.isContextLost())) dropParkedField();
    if (scene.sky && (!config.ambientGlow || scene.sky.isContextLost())) {
      dropGlow();
      scene.skyKey = '';
    }
    if (scene.glyphs && (!field || scene.glyphs.isContextLost())) {
      detachField(!limited && homeOnly && !session.home);
      scene.skyKey = '';
    }
    const host = scene.fieldHost;
    if (!host) {
      // A replacement pane can arrive a few frames after removal. Never
      // extend this grace period on unrelated mutations or draw while detached.
      detachLayer();
      if ((layer || parkedField) && !releaseTimer) releaseTimer = setTimeout(releaseSky, 500);
      return;
    }
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    if (!config.ambientGlow && !field) {
      detachLayer();
      layer = null;
      scene.skyKey = '';
      cancelDraw();
      return;
    }
    if (!layer) {
      layer = doc.createElement('div');
      layer.className = 'cp-atmosphere';
      layer.setAttribute('aria-hidden','true');
    }
    if (layer.parentElement !== host) {
      scene.skyKey = '';
      detachLayer();
      if (host !== session.pane && getComputedStyle(host).position === 'static') host.setAttribute('data-cp-field-parent','');
      host.prepend(layer);
    }
    setAttr(layer,'data-home',+session.home);
    const w = host.clientWidth, h = host.clientHeight;
    let horizonH = 116;
    if (session.composer?.isConnected) {
      const cr = session.composer.getBoundingClientRect();
      const pr = host.getBoundingClientRect();
      const ch = Math.round(cr.height);
      const gap = Math.max(0, Math.round(pr.bottom - cr.bottom));
      if (ch > 0) horizonH = Math.min(h || 280, 280, Math.max(76, gap <= 96 ? ch + gap : ch));
    }
    layer.style.setProperty('--cp-horizon-h', horizonH + 'px');
    if (limited) return;
    const key=[w,h,horizonH,devicePixelRatio,session.home,field,config.ambientGlow].join('/');
    if (!w || !h || scene.skyKey===key) return;
    scene.paneRect = pointer = lastSkimX = lastSkimY = null;
    skimCarry = 0;
    scene.skyKey=key;
    if (config.ambientGlow) {
      if (!scene.sky) {
        glowCanvas = doc.createElement('canvas');
        glowCanvas.className = 'cp-horizon';
        layer.prepend(glowCanvas);
        scene.sky = rippleCore.mountBrandHorizonGlow(glowCanvas, {
          width:0, height:0, conv:!session.home, onContextLost:scheduleScan,
        });
      }
      glowCanvas.classList.toggle('cp-conv-glow', !session.home);
      scene.sky.resize(w, session.home ? h : Math.min(h, horizonH), Math.min(.85, devicePixelRatio), !session.home);
      scene.sky.invalidate();
    }
    if (field && gridKey !== w + '/' + h) fitField(w, h);
    scene.glyphs?.invalidate();
    updateCalmZones();
    syncDrift();
    wake();
  }
  function updateCalmZones() {
    if (!scene.glyphs?.setCalmZones || !session.pane) return;
    if (!session.home) { scene.glyphs.setCalmZones([]); return; }
    const pr = session.pane.getBoundingClientRect();
    if (!pr || pr.width <= 0 || pr.height <= 0) return;
    const seat = session.pane.querySelector('#codex-prism-home-studio-seat');
    const headingEl = (seat?.previousElementSibling && seat.previousElementSibling.getBoundingClientRect().height < 140 ? seat.previousElementSibling : null)
      || session.pane.querySelector('h1, h2');
    const zones = [];
    if (headingEl) {
      const gr = headingEl.getBoundingClientRect();
      if (gr.width > 40 && gr.height > 10 && gr.height < 160) {
        zones.push({ x: gr.left - pr.left - 28, y: gr.top - pr.top - 14, w: gr.width + 56, h: gr.height + 28 });
      }
    }
    scene.glyphs.setCalmZones(zones);
  }

  function wake(duration = 0, delayMs = 0) {
    if (!session.pane || !layer || doc.hidden || disposed || perfActive()) return;
    if (paused() && !(activity.away && !scene.last)) {scene.needsPaint=true;return;}
    scene.needsPaint=false;
    if (moving() && doc.hasFocus() && (!session.resting || session.streaming)) scene.wakeUntil = Math.max(scene.wakeUntil, performance.now() + duration);
    if (delayMs > 12) {
      if (scene.frameId || wakeTimer) return;
      wakeTimer = setTimeout(() => {
        wakeTimer = 0;
        if (!disposed && layer && !doc.hidden && !perfActive() && !paused() && !scene.frameId) {
          scene.frameId = requestAnimationFrame(draw);
        }
      }, delayMs);
      return;
    }
    if (wakeTimer) { clearTimeout(wakeTimer); wakeTimer = 0; }
    if (!scene.frameId) scene.frameId = requestAnimationFrame(draw);
  }
  function draw(now) {
    scene.frameId = 0;
    if (disposed || !session.pane || !layer || doc.hidden) return;
    const dark = mode() === 'dark';
    const auraOpt = aura.optics(now, dark, session.home);
    const tideElapsed = session.home && scene.tideAt > 0 ? now - scene.tideAt : -1;
    const inTide = moving() && tideElapsed >= 0 && tideElapsed < 480;
    if (scene.tideAt > 0 && !inTide) scene.tideAt = 0;
    const tideEase = inTide ? 1 - Math.pow(1 - Math.min(1, tideElapsed / 480), 2.2) : 1;
    const breathing = !!scene.sky && moving() && doc.hasFocus() && !paused() && !session.resting;
    const activeFx = now < scene.wakeUntil || session.streaming || inTide || auraOpt.phase !== 'idle';
    const still = !moving() || !doc.hasFocus() || (!activeFx && !breathing);
    const dt = now - scene.last;
    const skyGap = pacer.budget('sky');
    const minGap = activeFx ? Math.max(24, skyGap) : Math.max(120, skyGap, auraOpt.frameMs);
    if (!still && scene.last && dt < minGap) return wake(0, Math.ceil(minGap - dt));
    scene.last = now;
    const intensity = config.intensity / 100;
    const daScale = dark ? ({ subtle: 0.72, vivid: 1.24 }[config.darkAura] || 1) : 1;
    const spectrumKey = spectrum();
    const lift = session.focused && auraOpt.phase === 'idle' ? .05 : 0;
    // Home uses obsidian-prism home-ripple-host.js exact optics (reach 0.47, prism 0 unless vivid),
    // never conversation-strip's 0.84 reach / 0.78 prism.
    const homeIdle = session.home && auraOpt.phase === 'idle';
    const baseReach = homeIdle ? (inTide ? 0.2 + 0.27 * tideEase : 0.47) : auraOpt.reach;
    const baseStr = homeIdle ? (inTide ? (0.32 + 0.68 * tideEase) * daScale : daScale) : auraOpt.strength * daScale;
    const basePrism = homeIdle ? (dark && daScale > 1.05 ? 0.28 : 0) : auraOpt.prism;
    scene.sky?.draw(now, {
      dark, still, conv: !session.home, ambientIntensity: intensity, spectrum: spectrumKey,
      wpPalette: colors.colors, wpPaletteKey: colors.colors?.join(''),
      reach: Math.min(.96, baseReach + (homeIdle ? 0 : lift)),
      strength: Math.min(1.24, baseStr + lift),
      prism: basePrism,
      surge: homeIdle ? 0 : auraOpt.surge,
      speed: homeIdle ? 1 : auraOpt.speed,
      semantic: homeIdle ? 'none' : auraOpt.semantic,
    });
    if (scene.glyphs) paintGlyphs(now, (still || !activeFx) && !canDrift());
    if (!still) wake(0, Math.ceil(minGap));
  }
  function paintGlyphs(now, still) {
    const dark = mode() === 'dark', intensity = config.intensity / 100;
    const daScale = dark ? ({ subtle: 0.72, vivid: 1.24 }[config.darkAura] || 1) : 1;
    const warmDark = dark && palette() === 'warm';
    const specKey = spectrum();
    const dt = Math.min(.05, Math.max(0, now - lastGlyph) / 1000);
    lastGlyph = now;
    waves.advance(still && waves.active() ? .05 : dt, 12);
    const strength = still ? 0 : Math.max(0, 1 - (now - lastPointer) / 1050);
    scene.glyphs.draw(now, {
      dark, conv: !session.home, da: daScale,
      ink: dark ? (warmDark ? [164, 152, 142] : [146, 152, 170]) : [97, 115, 137],
      wave: dark ? (warmDark ? [236, 212, 186] : [214, 224, 244]) : [55, 112, 196],
      fontFamily: '"SF Mono", Menlo, Consolas, monospace',
      alphaScale: session.home ? 1 : .38, nebulaLiftScale: session.home ? 1 : .44,
      auraLiftScale: session.home ? 1 : .72,
      prismStrength: intensity * (specKey === 'mono' ? 0.45 : 1) * daScale,
      ambientIntensity: intensity, spectrum: specKey,
      aura: pointer && strength ? { ...pointer, active: true, strength: strength * intensity, radius: session.home ? 230 : 198 } : null,
      auraPhase: now * .0006,
    }, still);
  }
  let overNav=false, navY=0, navAt=0;
  function onPointer(ev) {
    if (!session.pane || !config.enabled || session.sleeping || doc.hidden) return;
    const press = ev.type === 'pointerdown';
    if (!press && ev.target.closest?.(sidebarSurface)) {
      const now = performance.now(), distance = Math.abs(ev.clientY - navY);
      if (!overNav) {
        scene.rim?.onPointerMove(ev);
        glass.resetLight();
        overNav = true;
      } else if (config.adaptiveFps && !ev.buttons && now - navAt < 130 && distance >= 24) {
        beginScroll(false, true);
      }
      if (!navAt || now - navAt >= 130 || distance >= 24) {
        navAt = now; navY = ev.clientY;
      }
      return;
    }
    overNav = false; navAt = 0;
    if (!moving() || paused() || perfActive()) return;
    if (!press && ev.buttons && !ev.target.closest?.('#codex-prism-mascot-host')) return;
    // A portal can sit directly over the editor. Keep 300Hz rim mirror glare active
    // on menus and composer triggers while skipping backdrop glass and ripple hit tests.
    if (!press) {
      const onMenuTarget = Boolean(ev.target.closest?.(menuTarget));
      if (!onMenuTarget || surfaceRims.size > 0 || session.composer?.contains(ev.target)) {
        scene.rim?.onPointerMove(ev);
      }
      if (onMenuTarget) return;
      glass.move(ev);
    }
    if (!scene.fieldHost?.contains(ev.target)) return;
    const onInteractive = Boolean(ev.target.closest('button,input,textarea,[role="button"],[contenteditable="true"],a'));
    const onFgCard = Boolean(ev.target.closest?.('#codex-prism-home-studio-seat,' + composerSel));
    if (press && onInteractive) return;
    if (press && session.home) mascot.notify('ripple', { x: ev.clientX - session.composer.getBoundingClientRect().left });
    if (!scene.glyphs) return;
    const now = performance.now();
    if (!press && now - lastPointer < 28) return;
    if (!scene.paneRect || now - paneRectAt > 350) { scene.paneRect = layer.getBoundingClientRect(); paneRectAt = now; }
    const r = scene.paneRect;
    const zoom = layer.currentCSSZoom || 1;
    const px = (ev.clientX - r.left) / zoom, py = (ev.clientY - r.top) / zoom;
    pointer = { x: px, y: py };
    lastPointer = now;
    if (press) {
      waves.disturb(Math.floor(px / 7), Math.floor(py / 15));
      skimCarry = 0;
    } else if (!onFgCard && !onInteractive && typeof waves?.skimmer === 'function') {
      if (lastSkimX !== null && lastSkimY !== null) {
        const dist = Math.hypot(px - lastSkimX, py - lastSkimY);
        const dtSec = Math.max(0.008, (now - lastSkimAt) / 1000);
        const spd = dist / dtSec;
        if (spd >= 220) {
          skimCarry += dist;
          if (skimCarry >= 42) {
            skimCarry = Math.min(20, skimCarry - 42);
            const normSpd = Math.min(1, Math.max(0.08, (spd - 220) / 1800));
            waves.skimmer(Math.floor(px / 7), Math.floor(py / 15), normSpd);
          }
        } else {
          skimCarry *= 0.85;
        }
      }
      lastSkimX = px; lastSkimY = py; lastSkimAt = now;
    } else {
      lastSkimX = px; lastSkimY = py; lastSkimAt = now; skimCarry = 0;
    }
    scene.glyphs.invalidate();
    wake(press ? 2050 : 1050);
  }
  return { releaseRim, syncRim, stopDrift, syncDrift, resetPane, releaseSky, syncHomeLayout, syncSky, wake, onPointer, cancelDraw };
}
