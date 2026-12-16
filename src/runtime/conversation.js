/* Codex Prism · GPL-3.0-only · 2026-12-14
 * Bind the upstream horizon, ripple field and pointer optics to visible Codex
 * surfaces. Never replace transcript nodes or animate historical turns. */
function mountConversation() {
  let pane, composer, rim, layer, sky, glyphs, waves, gridKey;
  let streaming = false, home = false, wasHome = false, focused = false;
  let tideAt = 0, lastSkimX = null, lastSkimY = null, lastSkimAt = 0, skimCarry = 0;
  let rescanId = 0, frameId = 0, last = 0, wakeUntil = 0, finishAt = 0;
  let pointer = null, lastPointer = 0, skyKey = '';
  let driftTimer = 0, driftFrame = 0, lastGlyph = 0, scrollingList = false;
  let holdUntil = 0, idleTimer = 0, scrolled = false, inChat = false, pickerOpen = false;
  const settle = createScrollSettle(() => { endScroll(); resume(); });
  let pendingScan = false, rimDirty = true, needsPaint = false, sleeping = false;
  let away = false, typing = false, composing = false, typeTimer = 0;
  const paused = () => scrolled || pickerOpen || !!idleTimer || away || typing;
  function focusBudget() {
    const next = config.enabled && config.blurSaver && (doc.hidden || !doc.hasFocus());
    if (next === away) return;
    away = next;
    setAttr(de,'data-codex-prism-win-blur',away?'1':null);
    if (away) {
      cancelAnimationFrame(frameId); frameId=wakeUntil=0;
      rim?.cancelPendingRaf();
    } else if (!sleeping) resume();
    syncDrift();
  }
  const host = doc.getElementById('root');
  let resting=false;
  const readingClock=mountReadingClock(reading=>{
    paper.reading(reading);
    resting=reading && config.onDemand;
    mascot.rest(resting);
    if (resting && !streaming) {
      rim?.cancelPendingRaf();
      if (last) {cancelAnimationFrame(frameId); frameId=wakeUntil=0;}
    } else if (!resting && sky && moving() && !paused()) {
      wake();
    }
  },()=>scrolled);
  const pacer=createFramePacer();
  const aura=convAuraCore.createConvAuraState();
  const glass = mountLiquidGlass(pacer,()=>typing || scrolled);
  const feedback=mountTaskFeedback();
  const historyWindow=mountHistoryWindow(()=>{
    if(!rim || sleeping || disposed)return;
    rimDirty=true;
    if(!paused())syncRim();
  });
  const vial = mountContextVial(open => { pickerOpen = open; hold(180); });
  const studio = mountHomeStudio(() => {
    if (!disposed && rim && !paused()) {
      rim.rescanNow();
      rim.mountNewBoxes();
    }
  });
  const controls = mountComposerControls(
    open => { pickerOpen = open; hold(180); },
    ctx => vial.update({ ...ctx, streaming, home })
  );
  const tasks = mountTaskSignals(scheduleScan);
  const liveBlock = '[data-live-response-surface] :is(p,li,pre,h1,h2,h3), [data-response-update-host]';
  const watchFor = composerSel + ', ' + titlebarSel + ', [data-user-message-bubble], [data-app-shell-main-surface], [data-live-response-surface], ' + taskMarkers;
  const active = new Set();
  const resize = new ResizeObserver(scheduleScan);
  const observed = new Set();
  function animate(el, frames, opts) {
    if (!moving() || config.reduceCodexMotion || paused() || !el?.animate) return;
    const anim = el.animate(frames, opts);
    active.add(anim);
    anim.onfinish = anim.oncancel = () => active.delete(anim);
  }
  function releaseRim() {
    rim?.teardown();
    rim = null;
    if (composer) {
      composer.removeAttribute('data-codex-prism-prism-box');
      for (const key of ['--ag-px','--ag-py']) composer.style.removeProperty(key);
    }
  }
  function syncRim() {
    if (!composer || !moving() || perfActive() || !config.intensity) {rimDirty=false;return releaseRim();}
    if (rim && !rimDirty) return;
    if (paused()) {rimDirty=true;return;}
    rimDirty=false;
    if (!rim) {
      setAttr(composer, 'data-codex-prism-prism-box', 1);
      rim = rimCore.createPrismRimCanvasController({
        isDestroyed: () => disposed, isDarkTheme: () => mode() === 'dark',
        motionReduced: () => !moving(), isSuspended:paused, getMinFrameGapMs:pacer.gap, getBubbles:historyWindow.bubbles,
        getActiveBox:()=>historyWindow.last()?composer:null,
        getAmbientIntensity: () => config.intensity / 100, getAccentTone: spectrum,
        canMountRealCanvas: el => el === composer || el.hasAttribute('data-user-message-bubble') || el.classList.contains('cp-home-panel'),
        setAttrIfChanged: setAttr, runGuardedMut: fn => fn(), onComposerRimUpdate: mascot.light,
      });
    }
    rim.rescanNow();
    rim.mountNewBoxes();
  }
  // The home field keeps a slow clock of its own. Typing and sidebar
  // traversal may cancel the full scene without cancelling the next glyph.
  function canDrift() {
    return home && glyphs && glyphs.mode !== 'none' && !disposed && !sleeping && !doc.hidden &&
      !away && !scrollingList && !perfActive() && moving();
  }
  function stopDrift() {
    clearTimeout(driftTimer);
    cancelAnimationFrame(driftFrame);
    driftTimer = driftFrame = 0;
  }
  function syncDrift() {
    if (!canDrift()) return stopDrift();
    if (driftTimer || driftFrame) return;
    const delay = glyphs.mode === '2d' ? 200 : resting ? 160 : 100;
    driftTimer = setTimeout(() => {
      driftTimer = 0;
      if (!canDrift()) return;
      if (frameId) return syncDrift();
      driftFrame = requestAnimationFrame(now => {
        driftFrame = 0;
        if (!canDrift()) return;
        if (!frameId && now - lastGlyph >= delay - 1 && glyphs.needsDraw(now, false)) paintGlyphs(now, false);
        syncDrift();
      });
    }, delay);
  }
  function releaseSky() {
    stopDrift(); lastGlyph = 0;
    cancelAnimationFrame(frameId);
    frameId = 0;
    sky?.dispose();
    glyphs?.dispose();
    layer?.remove();
    sky = glyphs = waves = layer = gridKey = pointer = null;
    skyKey=''; needsPaint=false; wakeUntil=last=0;
  }
  function syncSky() {
    const field = !perfActive() && (config.ripple === 'all' || (home && config.ripple === 'home'));
    if (perfActive() && (sky || glyphs)) releaseSky();
    if (!pane || !config.enabled || config.intensity === 0 || (!config.ambientGlow && !field)) return releaseSky();
    if (!layer) {
      layer = doc.createElement('div');
      layer.className = 'cp-atmosphere';
      layer.setAttribute('aria-hidden','true');
      pane.prepend(layer);
    }
    setAttr(layer,'data-home',+home);
    const w = pane.clientWidth, h = pane.clientHeight;
    let horizonH = 116;
    if (composer?.isConnected) {
      const cr = composer.getBoundingClientRect();
      const pr = pane.getBoundingClientRect();
      const ch = Math.round(cr.height);
      const gap = Math.max(0, Math.round(pr.bottom - cr.bottom));
      if (ch > 0) horizonH = Math.min(h || 280, 280, Math.max(76, gap <= 96 ? ch + gap : ch));
    }
    layer.style.setProperty('--cp-horizon-h', horizonH + 'px');
    if (perfActive()) return;
    const key=[w,h,horizonH,devicePixelRatio,home,field,config.ambientGlow].join('/');
    if (!w || !h || skyKey===key) return;
    skyKey=key;
    if (config.ambientGlow && !sky) {
      let skyCv = doc.createElement('canvas');
      skyCv.className = 'cp-horizon' + (home ? '' : ' cp-conv-glow');
      layer.prepend(skyCv);
      const swapSkyCv = () => {
        const next = doc.createElement('canvas');
        next.className = skyCv.className;
        if (skyCv.isConnected) skyCv.replaceWith(next);
        else layer.prepend(next);
        skyCv = next;
        return skyCv;
      };
      sky = typeof rippleWorker !== 'undefined' && rippleWorker?.mountManagedGlow
        ? rippleWorker.mountManagedGlow({
            getCanvas: () => skyCv,
            swapCanvas: swapSkyCv,
            rippleCore,
            doc,
            allowWorker: !perfActive(),
            onFallbackDone: () => {
              if (disposed || !layer?.isConnected) return null;
              swapSkyCv();
              sky = rippleCore.mountBrandHorizonGlow(skyCv, { width:0, height:0, conv:!home });
              sky?.resize(w, home ? h : Math.min(h, horizonH), Math.min(.85, devicePixelRatio));
              sky?.invalidate();
              wake();
              return sky;
            },
          })
        : rippleCore.mountBrandHorizonGlow(skyCv, { width:0, height:0, conv:!home });
    } else if (!config.ambientGlow && sky) {
      sky.dispose(); sky = null;
      layer.querySelector('.cp-horizon')?.remove();
    }
    sky?.resize(w, home ? h : Math.min(h, horizonH), Math.min(.85, devicePixelRatio));
    sky?.invalidate();
    if (field && gridKey !== w + '/' + h) {
      const cols = Math.ceil(w / rippleCore.RIPPLE.cellWidth), rows = Math.ceil(h / rippleCore.RIPPLE.cellHeight);
      waves = rippleCore.createWaveField(cols,rows);
      if (glyphs) {
        if (glyphs.mode !== 'worker-webgl2') {
          const curCv = layer.querySelector('.cp-runes');
          if (curCv) { curCv.width = w; curCv.height = h; }
        }
        glyphs.resize(cols,rows,waves,1);
      } else {
        let runeCv = layer.querySelector('.cp-runes') || doc.createElement('canvas');
        runeCv.className = 'cp-runes';
        if (!runeCv.isConnected) layer.append(runeCv);
        runeCv.width = w; runeCv.height = h;
        const swapRuneCv = () => {
          const next = doc.createElement('canvas');
          next.className = 'cp-runes';
          next.width = w; next.height = h;
          if (runeCv.isConnected) runeCv.replaceWith(next);
          else layer.append(next);
          runeCv = next;
          return runeCv;
        };
        glyphs = typeof rippleWorker !== 'undefined' && rippleWorker?.mountManagedField
          ? rippleWorker.mountManagedField({
              getCanvas: () => runeCv,
              swapCanvas: swapRuneCv,
              cols, rows, dpr: 1, waves, rippleCore, doc,
              allowWorker: !perfActive(),
              onFallbackDone: () => {
                if (disposed || !layer?.isConnected) return null;
                swapRuneCv();
                glyphs = rippleCore.createGlyphField(runeCv, cols, rows, waves, {});
                glyphs?.invalidate();
                wake();
                return glyphs;
              },
            })
          : rippleCore.createGlyphField(runeCv,cols,rows,waves,{});
      }
      gridKey = w + '/' + h;
    } else if (!field && glyphs) {
      glyphs.dispose();
      lastGlyph = 0;
      glyphs = gridKey = waves = pointer = null;
      layer.querySelector('.cp-runes')?.remove();
    }
    glyphs?.invalidate();
    updateCalmZones();
    syncDrift();
    wake();
  }
  function updateCalmZones() {
    if (!glyphs?.setCalmZones || !pane) return;
    if (!home) { glyphs.setCalmZones([]); return; }
    const pr = pane.getBoundingClientRect();
    if (!pr || pr.width <= 0 || pr.height <= 0) return;
    const seat = pane.querySelector('#codex-prism-home-studio-seat');
    const headingEl = (seat?.previousElementSibling && seat.previousElementSibling.getBoundingClientRect().height < 140 ? seat.previousElementSibling : null)
      || pane.querySelector('h1, h2');
    const zones = [];
    if (headingEl) {
      const gr = headingEl.getBoundingClientRect();
      if (gr.width > 40 && gr.height > 10 && gr.height < 160) {
        zones.push({ x: gr.left - pr.left - 28, y: gr.top - pr.top - 14, w: gr.width + 56, h: gr.height + 28 });
      }
    }
    glyphs.setCalmZones(zones);
  }

  // Input must not start a WebGL burst. Only defer decorative work. Native
  // events, IME composition, scroll position and the caret stay synchronous.
  function suspendPaint() {
    if (frameId && !last) needsPaint=true;
    cancelAnimationFrame(frameId); frameId=0; wakeUntil=0;
    rim?.cancelPendingRaf();
    glass.suspend();
  }
  function hold(ms) {
    holdUntil=Math.max(holdUntil,performance.now()+ms);
    if (idleTimer) return;
    suspendPaint();
    idleTimer=setTimeout(resume,ms);
  }
  function endScroll(){
    if(!scrolled)return;
    settle.cancel();
    scrolled=false;
    scrollingList=false;
    syncDrift();
    if(inChat){
      inChat=false;
      composer?.removeAttribute('data-cp-scrolling');
      rim?.invalidateGeometry();
    }
    controls.scrollHold(false);
    mascot.scrollHold(false);
    paper.scrolling(false);
    if(!disposed && !sleeping && !typing)glass.flush();
  }
  function resume() {
    clearTimeout(idleTimer); idleTimer=0;
    if(disposed) return;
    const remaining=holdUntil-performance.now();
    if(remaining>1){idleTimer=setTimeout(resume,remaining);return;}
    if(paused()) return;
    if(pendingScan) scheduleScan();
    else if(rimDirty) syncRim();
    if(needsPaint || (sky && moving() && !resting)) wake();
  }
  function beginScroll(chat,hover=false){
    if(!hover && !scrollingList){
      scrollingList=true;
      stopDrift();
    }
    if(!scrolled) {
      scrolled=true;
      suspendPaint();
      controls.scrollHold(true);
      mascot.scrollHold(config.adaptiveFps);
      paper.scrolling(true);
    }
    if(chat && !inChat){
      inChat=true;
      composer.setAttribute('data-cp-scrolling','');
    }
    settle.extend();
  }
  function scroll(ev) {
    if(!config.enabled || disposed || sleeping || doc.hidden || (perfActive() && !config.freezeOnScroll))return;
    const node=ev.target;
    if(!node?.nodeType)return;
    if(ev.type==='wheel' && (ev.ctrlKey || (!ev.deltaX && !ev.deltaY) ||
        node.closest?.(menuSurface+',[role="dialog"]')))return;
    if(node.closest?.(sidebarSurface))return beginScroll(false);
    if(!composer || !pane || composer.contains(node) ||
       (node!==doc && !pane.contains(node) && !node.contains?.(pane)))return;
    beginScroll(true);
  }
  function wake(duration = 0) {
    if (!layer || doc.hidden || disposed || perfActive()) return;
    if (paused() && !(away && !last)) {needsPaint=true;return;}
    needsPaint=false;
    if (moving() && doc.hasFocus() && (!resting || streaming)) wakeUntil = Math.max(wakeUntil, performance.now() + duration);
    if (!frameId) frameId = requestAnimationFrame(draw);
  }
  function draw(now) {
    frameId = 0;
    if (disposed || !layer || doc.hidden) return;
    const dark = mode() === 'dark';
    const auraOpt = aura.optics(now, dark, home);
    const tideElapsed = home && tideAt > 0 ? now - tideAt : -1;
    const inTide = moving() && tideElapsed >= 0 && tideElapsed < 480;
    if (tideAt > 0 && !inTide) tideAt = 0;
    const tideEase = inTide ? 1 - Math.pow(1 - Math.min(1, tideElapsed / 480), 2.2) : 1;
    const breathing = !!sky && moving() && doc.hasFocus() && !paused() && !resting;
    const activeFx = now < wakeUntil || streaming || inTide || auraOpt.phase !== 'idle';
    const still = !moving() || !doc.hasFocus() || (!activeFx && !breathing);
    const dt = now - last;
    const minGap = activeFx ? pacer.gap(now, 'sky') : Math.max(pacer.gap(now, 'sky'), auraOpt.frameMs);
    if (!still && last && dt < minGap) return wake();
    last = now;
    const intensity = config.intensity / 100;
    const daScale = dark ? ({ subtle: 0.72, vivid: 1.24 }[config.darkAura] || 1) : 1;
    const spectrumKey = spectrum();
    const lift = focused && auraOpt.phase === 'idle' ? .05 : 0;
    // Home uses obsidian-prism home-ripple-host.js exact optics (reach 0.47, prism 0 unless vivid),
    // never conversation-strip's 0.84 reach / 0.78 prism.
    const homeIdle = home && auraOpt.phase === 'idle';
    const baseReach = homeIdle ? (inTide ? 0.2 + 0.27 * tideEase : 0.47) : auraOpt.reach;
    const baseStr = homeIdle ? (inTide ? (0.32 + 0.68 * tideEase) * daScale : daScale) : auraOpt.strength * daScale;
    const basePrism = homeIdle ? (dark && daScale > 1.05 ? 0.28 : 0) : auraOpt.prism;
    sky?.draw(now, {
      dark, still, conv: !home, ambientIntensity: intensity, spectrum: spectrumKey,
      wpPalette: colors.colors, wpPaletteKey: colors.colors?.join(''),
      reach: Math.min(.96, baseReach + (homeIdle ? 0 : lift)),
      strength: Math.min(1.24, baseStr + lift),
      prism: basePrism,
      surge: homeIdle ? 0 : auraOpt.surge,
      speed: homeIdle ? 1 : auraOpt.speed,
      semantic: homeIdle ? 'none' : auraOpt.semantic,
    });
    if (glyphs) paintGlyphs(now, (still || !activeFx) && !canDrift());
    if (!still) wake();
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
    glyphs.draw(now, {
      dark, conv: !home, da: daScale,
      ink: dark ? (warmDark ? [164, 152, 142] : [146, 152, 170]) : [97, 115, 137],
      wave: dark ? (warmDark ? [236, 212, 186] : [214, 224, 244]) : [55, 112, 196],
      fontFamily: '"SF Mono", Menlo, Consolas, monospace',
      alphaScale: home ? 1 : .38, nebulaLiftScale: home ? 1 : .44,
      auraLiftScale: home ? 1 : .72,
      prismStrength: intensity * (specKey === 'mono' ? 0.45 : 1) * daScale,
      ambientIntensity: intensity, spectrum: specKey,
      aura: pointer && strength ? { ...pointer, active: true, strength: strength * intensity, radius: home ? 230 : 198 } : null,
      auraPhase: now * .0006,
    }, still);
  }
  let overNav=false, navY=0, navAt=0;
  function onPointer(ev) {
    if (!pane || !config.enabled || sleeping || doc.hidden) return;
    const press = ev.type === 'pointerdown';
    if (!press && ev.target.closest?.(sidebarSurface)) {
      const now = performance.now(), distance = Math.abs(ev.clientY - navY);
      if (!overNav) {
        rim?.onPointerMove(ev);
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
    // A portal can sit directly over the editor. Skip backdrop hit testing
    // and painting while traversing its trigger, slider or menu items.
    if (!press) {
      if (ev.target.closest?.(menuTarget)) return;
      rim?.onPointerMove(ev);
      glass.move(ev);
    }
    if (!pane.contains(ev.target)) return;
    const onInteractive = Boolean(ev.target.closest('button,input,textarea,[role="button"],[contenteditable="true"],a'));
    const onFgCard = Boolean(ev.target.closest?.('#codex-prism-home-studio-seat,' + composerSel));
    if (press && onInteractive) return;
    if (press && home) mascot.notify('ripple', { x: ev.clientX - composer.getBoundingClientRect().left });
    if (!glyphs) return;
    const now = performance.now();
    if (!press && now - lastPointer < 24) return;
    const r = pane.getBoundingClientRect();
    const px = ev.clientX - r.left, py = ev.clientY - r.top;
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
    glyphs.invalidate();
    wake(press ? 2050 : 1050);
  }
  function scan() {
    rescanId = 0;
    if (disposed || sleeping) return;
    const candidates = config.enabled ? [...host.querySelectorAll(composerSel)] : [];
    const activeCandidates = candidates.filter(el => {
      if (el.closest('[role="dialog"]') || inactiveSurface(el)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 90 && r.height > 10 && el.querySelector('.ProseMirror,[contenteditable="true"],textarea');
    });
    const inViewport = activeCandidates.filter(el => {
      const r = el.getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0;
    });
    // When Home Studio pushes the home composer below the fold in a short window,
    // keep the active layout-present composer so the Home Studio never flickers or unmounts.
    const visible = inViewport.length ? inViewport : activeCandidates;
    const next = visible.find(el => el.contains(doc.activeElement)) || visible.at(-1);
    const main = next?.closest('[data-app-shell-main-surface],main') || next?.closest('[data-app-shell-main-pane]');
    const same = next && composer === next;
    pendingScan=false;
    if (composer !== next) { endTyping(); endScroll(); releaseRim(); composer = next; rimDirty=true;pickerOpen=false; dock?.reposition?.(); }
    if (pane !== main) { releaseSky(); pane = main; }
    const targets = new Set([...candidates, ...(pane ? [pane] : [])]);
    for (const el of observed) if (!targets.has(el)) { resize.unobserve(el); observed.delete(el); }
    for (const el of targets) if (!observed.has(el)) { observed.add(el); resize.observe(el); }
    const prevHome = wasHome;
    home = !!composer && !composer.closest('[data-composer-placement="thread"],[data-thread-find-composer],[data-thread-scroll-footer]');
    wasHome = home;
    if(historyWindow.sync(pane)) rimDirty=true;
    const task=tasks.read(composer,pane,historyWindow.last());
    const running=task.busy;
    const finished = same && streaming && !running;
    const start = same && !streaming && running;
    if (start || finished) readingClock.touch();
    streaming = running;
    aura.sync(task.phase, performance.now());
    focused = !!composer?.contains(doc.activeElement);
    feedback.apply(composer,pane,task);
    controls.apply(composer);
    vial.update({ box: composer, streaming, home });
    studio.update({ box: composer, home });
    glass.apply(composer);
    syncRim();
    syncSky();
    if (home && !prevHome && moving()) {
      tideAt = performance.now();
      glyphs?.triggerTideSwell?.();
      wake(900);
    }
    if (start) {
      let nx = 0.5, ny = 0.68;
      if (composer?.isConnected && pane?.isConnected) {
        const cr = composer.getBoundingClientRect(), pr = pane.getBoundingClientRect();
        if (pr.width > 0 && pr.height > 0) {
          nx = Math.min(0.95, Math.max(0.05, (cr.left + cr.width * 0.5 - pr.left) / pr.width));
          ny = Math.min(0.95, Math.max(0.05, (cr.top + cr.height * 0.5 - pr.top) / pr.height));
        }
      }
      glyphs?.triggerLiftoffBurst?.(nx, ny);
      wake(1420);
    } else if (finished && (task.phase==='done' || task.phase==='error')) {
      finishAt = performance.now();
      wake(1450);
    }
    if (!moving()) for (const anim of active) anim.cancel();
  }
  function scheduleScan() {
    if (sleeping) return;
    if (scrolled && composer?.isConnected) {pendingScan=true;return;}
    if (!rescanId && !disposed) rescanId = requestAnimationFrame(scan);
  }
  const observer = new MutationObserver(changes => {
    if (disposed || !config.enabled) return;
    let count = 0;
    for (const change of changes) {
      // Virtualized navigation rows and our own Home Studio card never contain a conversation surface.
      if (change.target.closest?.(sidebarSurface + ',#codex-prism-home-studio-seat')) continue;
      // One reconciliation after a burst of recycled turns. Don't walk each
      // newly added subtree for markers that cannot be painted mid-scroll.
      if (scrolled && change.type === 'childList' && composer?.isConnected &&
          change.target.closest?.('[data-app-action-timeline-scroll]') &&
          !composer.contains(change.target) && !change.target.closest('[data-thread-scroll-footer]')) {
        pendingScan = rimDirty = true;
        if (config.longChat && !change.target.closest('[data-turn-transcript]')) historyWindow.dirty();
        continue;
      }
      if (change.type === 'attributes') {
        if(change.attributeName==='data-app-shell-active-page'){
          endScroll();
          historyWindow.dirty();
          dock?.schedulePosition();
        }
        if (change.attributeName !== 'aria-label' || (streaming && change.target.closest('[data-turn-summary-slot],[data-turn-disclosure-button]')) || (composer?.contains(change.target) &&
            (change.target.matches(stopControl) || (streaming && change.target.matches('button'))))) scheduleScan();
        continue;
      }
      if(config.longChat && pane && change.removedNodes.length && !change.target.closest?.('[data-turn-transcript],'+composerSel)) {
        for(const node of change.removedNodes) if(node.nodeType===1 &&
            (node.hasAttribute('data-turn-transcript') || node.querySelector('[data-turn-transcript]'))) {
          historyWindow.dirty();scheduleScan();break;
        }
      }
      if(streaming && (change.target.closest?.('[data-activity-text-slot]') ||
        (change.removedNodes.length && [...change.removedNodes].some(n=>n.nodeType===1 && n.matches(taskDetails)))))scheduleScan();
      if (composer && (!composer.isConnected || (composer.contains(change.target) &&
          [...change.removedNodes].some(node=>node.nodeType===1 && (node.matches(stopControl) || node.querySelector(stopControl)))))) scheduleScan();
      for (const el of change.addedNodes) {
        if (el.nodeType !== 1 || el.matches('canvas,.cp-smooth-caret,.cp-atmosphere,#codex-prism-mascot-host,#codex-prism-vial-host,#codex-prism-home-studio-seat,.cp-mini-vial,.cp-pulse-bar') || el.closest('#codex-prism-mascot-host,#codex-prism-vial-host,#codex-prism-home-studio-seat,.cp-pulse-bar')) continue;
        if (el.matches(watchFor) || el.querySelector(watchFor)) {
          if (el.matches(titlebarSel) || el.querySelector(titlebarSel)) dock?.schedulePosition();
          if(config.longChat && (el.hasAttribute('data-turn-transcript') || el.querySelector('[data-turn-transcript]')))historyWindow.dirty();
          if(el.matches('[data-user-message-bubble]') || el.querySelector('[data-user-message-bubble]')) rimDirty=true;
          scheduleScan();
        }
        if (moving() && !config.reduceCodexMotion && !paused() && streaming && count < 4 && el.matches(liveBlock) && pane?.contains(el) && !el.closest('[data-app-shell-active-page="false"]')) {
          animate(el,[{opacity:.35,translate:'0 3px'},{opacity:1,translate:'0 0'}],
            { duration:motion()==='ultra'?300:190, delay:count++ * 22, easing:'cubic-bezier(.22,1,.36,1)' });
          wake(480);
        }
      }
    }
  });
  const observe=()=>observer.observe(host, {childList:true,subtree:true,attributes:true,
    attributeFilter:['data-app-shell-active-page','aria-label','data-composer-placement','data-stop-response','data-turn-status',
      'data-final-response','data-turn-error','data-response-error','data-tool-kind','data-test-status','data-changed-file-count',
      'data-approval-pending','data-approval-request','data-approval-prompt']});
  observe();
  listen(doc,'pointermove',onPointer,{passive:true});
  listen(doc,'pointerdown', ev => {
    if(scrolled && (ev.target.closest?.(sidebarSurface) || composer?.contains(ev.target))){
      endScroll();resume();
    }
    if(ev.target.closest?.(menuTarget)) { hold(260);return; }
    onPointer(ev);
    const button = ev.target.closest('button');
    if (motion() === 'ultra' && button && composer?.contains(button)) {
      animate(button,[{scale:1},{scale:.93},{scale:1}],{duration:280, easing:'ease-out'});
    }
  }, {passive:true});
  for (const event of ['focusin','focusout']) listen(doc,event,ev => {
    if (event==='focusin' && ev.target.closest?.(menuSurface)) hold(180);
    if (composer?.contains(ev.target)) focused=event==='focusin';
    else if (ev.target.closest?.(composerSel)) scheduleScan();
  });
  function endTyping() {
    if (!typing) return;
    clearTimeout(typeTimer); typeTimer=0;
    composing=typing=false;
    paper.typing(false);
    if (!disposed && !sleeping && !scrolled) { glass.flush(); resume(); }
  }
  function prioritize(ev) {
    if (!composer?.contains(ev.target)) return;
    if (ev.type==='input') hold(180);
    if (!config.inputPriority || !ev.target.closest?.(editorSel)) return;
    if (ev.type==='compositionstart') composing=true;
    if (ev.type==='compositionend') composing=false;
    if (!typing) {
      typing=true;
      paper.typing(true);
      hold(180);
    }
    clearTimeout(typeTimer);
    if (!composing) typeTimer=setTimeout(endTyping,300);
  }
  for (const name of ['beforeinput','input','compositionstart','compositionend'])
    listen(doc,name,prioritize,{capture:true,passive:true});
  listen(doc,'focusout',ev=>{ if (typing && composer?.contains(ev.target)) endTyping(); });
  listen(win,'blur',endTyping);
  for(const type of ['wheel','scroll'])listen(win,type,scroll,{capture:true,passive:true});
  listen(win,'resize',scheduleScan);
  listen(win,'blur',focusBudget);
  listen(win,'focus',()=>{focusBudget();scheduleScan();});
  function release() {
    cancelAnimationFrame(rescanId);rescanId=0;
    endTyping(); clearTimeout(idleTimer);idleTimer=holdUntil=0;endScroll();
    resize.disconnect();observed.clear();observer.disconnect();
    for(const anim of active)anim.cancel();
    if(sleeping && !disposed)feedback.suspend();else feedback.clear();
    controls.destroy();vial.destroy();studio.destroy();tasks.destroy();glass.destroy();
    historyWindow.clear();releaseRim();releaseSky();aura.reset();
    composer=pane=null;streaming=pickerOpen=pendingScan=false;finishAt=0;
  }
  let lastRefreshSig = '';
  function refresh() {
    readingClock.apply();
    if (!config.enabled || !config.inputPriority) endTyping();
    focusBudget();
    const hidden=config.enabled && config.deepSleep && doc.hidden;
    if(hidden) {
      if(!sleeping){
        sleeping=true;
        release();mascot.destroy();caret.destroy();
      }
      return;
    }
    const woke = sleeping;
    if(sleeping){sleeping=false;observe();caret.apply();}
    const sig = [config.enabled, perfActive(), config.ambientGlow, config.darkAura, config.darkAuraStyle, config.ripple, motion(), mode(), palette(), spectrum()].join('/');
    if (woke || sig !== lastRefreshSig) {
      lastRefreshSig = sig;
      rimDirty = true;
      sky?.invalidate();
      glyphs?.invalidate();
    }
    if (woke || !config.enabled) {
      cancelAnimationFrame(rescanId); pacer.reset(); skyKey = ''; scan();
    } else {
      if (composer?.isConnected) {
        glass.apply(composer);
        vial.applyTheme();
        studio.applyTheme();
        syncRim();
        syncSky();
        syncDrift();
        if (sky || glyphs) wake(220);
      } else {
        vial.applyTheme();
        studio.applyTheme();
        syncDrift();
      }
      scheduleScan();
    }
  }
  function fastVisual(kind) {
    if (disposed || sleeping) return;
    if (kind === 'glass') {
      if (composer?.isConnected) glass.apply(composer);
    } else if (kind === 'intensity') {
      if (!config.intensity) { releaseRim(); releaseSky(); }
      else {
        if (composer?.isConnected) { rimDirty = true; syncRim(); syncSky(); }
        sky?.invalidate(); glyphs?.invalidate(); syncDrift(); wake(180);
      }
    }
  }
  listen(doc,'visibilitychange',()=>{
    focusBudget();
    if(sleeping || config.deepSleep)refresh();
    else if(doc.hidden){stopDrift();cancelAnimationFrame(frameId);frameId=wakeUntil=0;feedback.suspend();}
    else {syncDrift();scheduleScan();}
  });
  return {
    apply:refresh, fastVisual, preview:feedback.preview,
    setTelemetry(payload) { vial.setTelemetry(payload); studio.setRateLimits(payload?.rateLimits); },
    setHomeStats: studio.setStats,
    tintChanged() { rim?.refreshWpSpec(); vial.applyTheme(); studio.applyTheme(); sky?.invalidate(); glyphs?.invalidate(); wake(280); },
    destroy(){ readingClock.stop(); release(); typeof rippleWorker !== 'undefined' && rippleWorker?.disposeAll?.(); },
  };
}
