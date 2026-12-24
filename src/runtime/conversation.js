/* Codex Prism · GPL-3.0-only · 2026-12-14
 * 2026-12-25: adapt split-column optics from XiGuaOhh/codex-prism v0.4.4.
 * 2026-12-24: adapt jjj-n's active turn and rail tracking (#20) for macOS.
 * Bind the upstream horizon, ripple field and pointer optics to visible Codex
 * surfaces. Never replace transcript nodes or animate historical turns. */
function mountConversation() {
  const session = { pane: null, composer: null, streaming: false, home: false, focused: false, sleeping: false,
    pendingScan: false, taskTimer: 0, resting: false, awaitingComposer: true, shellDirty: false };
  const scene = { skyKey: '', tideAt: 0, sky: null, rim: null, glyphs: null, frameId: 0, last: 0, wakeUntil: 0, rimDirty: true,
    fieldHost: null, paneRect: null, needsPaint: false, centeredHome: null };
  const activity = { scrolled: false, pickerOpen: false, away: false, typing: false, updateTyping: false, composing: false, scrollingList: false };
  const publishActivity = () => {
    if (disposed) return;
    win.__codexPrismActivity = {
      busy: Boolean(session.streaming),
      typing: Boolean(activity.typing || activity.updateTyping || activity.composing),
    };
  };
  publishActivity();
  let rescanId = 0, finishAt = 0, runStartedAt = 0;
  let opticsFrame = 0;
  const { isHomeComposer, resolve } = createSurfaceResolver();
  const syncFooterGutter = createFooterGutter();
  const host = doc.getElementById('root');
  const readingClock=mountReadingClock(reading=>{
    paper.reading(reading);
    if (!config.onDemand && !session.resting) return;
    session.resting=reading && config.onDemand;
    if (session.resting && !session.streaming) {
      scene.rim?.cancelPendingRaf();
      if (scene.last) { cancelDraw(); scene.wakeUntil=0; }
    } else if (!session.resting && scene.sky && moving() && !paused()) {
      wake();
    }
  },()=>activity.scrolled,quiet=>mascot.rest(quiet && config.onDemand,quiet));
  const pacer=createFramePacer();
  const aura=convAuraCore.createConvAuraState();
  const glass = mountLiquidGlass(pacer,()=>opticsFrame || activity.typing || activity.scrolled);
  const usage = createUsageStream(() => session.composer);
  const stage = mountStageChoreography({ getSession: () => session, wake: ms => wake(ms) });
  const sidebarMotion = mountSidebarChoreography(usage, dir => stage.triggerStageGlide(session.pane, dir));
  const feedback=mountTaskFeedback((target=session.composer)=>readThreadId(target),()=>activity.away,usage);
  const historyWindow=mountHistoryWindow(()=>{
    if(!scene.rim || session.sleeping || disposed)return;
    scene.rimDirty=true;
    if(!paused())syncRim();
  });
  const studio = mountHomeStudio(() => {
    if (!disposed && scene.rim && !paused()) {
      scene.rim.rescanNow();
    }
  });
  const vial = mountContextVial(
    open => { activity.pickerOpen = open; hold(180); },
    rl => { studio.setRateLimits(rl); }, usage
  );
  const controls = mountComposerControls(
    open => {
      activity.pickerOpen = open;
      hold(180);
      scene.rimDirty = true;
      setTimeout(() => { if (!disposed && !session.sleeping) syncRim(); }, open ? 48 : 16);
    },
    ctx => vial.update({ ...ctx, home: session.home })
  );
  const tasks = mountTaskSignals(scheduleTaskScan);
  const railSel = '[data-composer-rail],[data-composer-utility-rail]';
  const active = new Set();
  let rails = [], activeTurn = null, prompt = null;
  const resize = new ResizeObserver(entries => {
    // A streaming turn can grow on every line. Reposition just the pets
    // unless a composer, rail or other layout surface also changed.
    if (prompt?.isConnected && entries.every(e => e.target === activeTurn || e.target === prompt)) {
      if (activity.scrolled) session.pendingScan = true;
      else mascot.alignRail(rails, prompt);
    } else scheduleScan();
  });
  const observed = new Set();
  function animate(el, frames, opts) {
    if (!moving() || config.reduceCodexMotion || paused() || !el?.animate) return;
    const anim = el.animate(frames, opts);
    active.add(anim);
    anim.onfinish = anim.oncancel = () => active.delete(anim);
  }
  const visuals = createConversationVisuals(session, scene, activity, {
    pacer, aura, glass, historyWindow, scheduleScan, paused: () => paused(), beginScroll: (...args) => beginScroll(...args),
  });
  const { releaseRim, syncRim, stopDrift, syncDrift, releaseSky, syncHomeLayout, syncSky, wake, onPointer, cancelDraw } = visuals;
  const { paused, focusBudget, hold, endScroll, resume, beginScroll, endTyping, releaseBudget } =
    createConversationBudget(session, scene, activity, {
      feedback, controls, readingClock, glass, scheduleScan, visuals, onTurnChange: vial.onTurnChange, onActivityChange: publishActivity,
    });

  function scan() {
    rescanId = 0;
    if (disposed || session.sleeping) return;
    if (session.shellDirty) {
      session.shellDirty = false;
      dock?.schedulePosition();
      syncDiffContainers(host);
    }
    const { candidates, next, main } = resolve(host);
    const same = session.composer === next;
    const prevHome = session.home;
    session.pendingScan=false;
    if (!same) { endTyping(); endScroll(); releaseRim(); session.composer = next; scene.rimDirty=true;activity.pickerOpen=false; dock?.reposition?.(); }
    session.home = isHomeComposer(next);
    if (session.pane !== main || !same || session.home !== prevHome) {
      visuals.resetPane();
      session.pane = main;
      aura.reset();
    }
    syncHomeLayout();
    syncFooterGutter(session.composer);
    const hasWeather = (config.mascot.weather && config.mascot.weather !== 'off') || config.mascot.snow;
    const scope = next && (config.mascot.enabled || hasWeather) && (session.home
      ? next.closest('[data-composer-placement="home"],[data-codex-composer-root],[class*="group/home-composer-layout"]')
      : next.closest('[data-codex-composer-root],[data-thread-composer-backdrop],[data-thread-find-composer]') ||
        next.closest('[data-thread-scroll-footer]') || next.parentElement);
    rails = scope ? [...scope.querySelectorAll(railSel)] : [];
    const waiting = session.awaitingComposer && config.enabled && (!next || !main);
    if (!waiting && historyWindow.sync(session.pane)) scene.rimDirty = true;
    const task = waiting ? null : tasks.read(next, main, historyWindow.last());
    activeTurn = !session.home && config.mascot.enabled && task?.busy ? task.turn : null;
    const prompts = activeTurn?.querySelectorAll('[data-user-message-bubble]');
    prompt = prompts?.[prompts.length - 1] || null;
    const targets = new Set([...candidates, ...(session.pane ? [session.pane] : [])]);
    // Only the effects follow the split column. Thread ownership, task
    // signals, history and navigation still use the full conversation pane.
    const split = !session.home && next?.closest('[data-app-shell-main-pane][data-app-shell-workspace-layout="split"]');
    const column = split && main?.contains(split) ? split : null;
    if (column) targets.add(column);
    scene.fieldHost = column?.clientWidth && column.clientHeight ? column : main;
    if ((hasWeather || rails.length || prompt) && next?.parentElement) targets.add(next.parentElement);
    for (const rail of rails) targets.add(rail);
    if (prompt) { targets.add(activeTurn); targets.add(prompt); }
    for (const el of observed) if (!targets.has(el)) { resize.unobserve(el); observed.delete(el); }
    for (const el of targets) if (!observed.has(el)) { observed.add(el); resize.observe(el); }
    if (!task) return;
    const running=task.busy;
    const finished = next && same && session.streaming && !running;
    const turnKey = !session.streaming && running ? taskTurnKey(task.turn) : null;
    const start = next && same && !session.streaming && running;
    if (start) runStartedAt = performance.now();
    else if (!running && !finished) runStartedAt = 0;
    if (start || finished) readingClock.touch();
    session.streaming = running;
    sidebarMotion.setActiveBusy(running);
    sidebarMotion.sync();
    publishActivity();
    aura.sync(task.phase, performance.now());
    session.focused = !!session.composer?.contains(doc.activeElement);
    stage.syncRoute({ composer: session.composer, pane: session.pane, home: session.home, prevHome, sameComposer: same });
    feedback.apply(session.composer,session.pane,task);
    controls.apply(session.composer);
    vial.update({ box: session.composer, streaming: running, turnKey, home: session.home });
    studio.update({ box: session.composer, home: session.home, aboveRail: mascot.alignRail(rails, prompt) });
    // Let the first editor paint with frosted glass before encoding a lens
    // and compiling the glow shaders. Later pane switches reuse the renderers.
    if (session.awaitingComposer && next && main && !perfActive() && (config.liquidGlass || config.intensity)) {
      opticsFrame = requestAnimationFrame(() => {
        opticsFrame = 0;
        if (disposed || session.sleeping || !next.isConnected || next !== session.composer || main !== session.pane) return;
        glass.flush();
        syncOptics(session.home);
      });
    }
    if (next && main) session.awaitingComposer = false;
    glass.apply(session.composer);
    if (!opticsFrame) syncOptics(session.home && !prevHome);
    if (start) {
      let nx = 0.5, ny = 0.68;
      if (session.composer?.isConnected && scene.fieldHost?.isConnected) {
        const cr = session.composer.getBoundingClientRect(), pr = scene.fieldHost.getBoundingClientRect();
        if (pr.width > 0 && pr.height > 0) {
          nx = Math.min(0.95, Math.max(0.05, (cr.left + cr.width * 0.5 - pr.left) / pr.width));
          ny = Math.min(0.95, Math.max(0.05, (cr.top + cr.height * 0.5 - pr.top) / pr.height));
        }
      }
      scene.glyphs?.triggerLiftoffBurst?.(nx, ny);
      wake(1420);
    } else if (finished && (task.phase==='done' || task.phase==='error')) {
      finishAt = performance.now();
      const dur = runStartedAt > 0 ? finishAt - runStartedAt : 0;
      runStartedAt = 0;
      stage.onTaskFinished({ composer: session.composer, phase: task.phase, durationMs: dur });
      wake(1450);
    }
    if (!moving()) for (const anim of active) anim.cancel();
  }
  function syncOptics(enteringHome) {
    syncRim();
    syncSky();
    if (enteringHome && moving()) {
      scene.tideAt = performance.now();
      scene.glyphs?.triggerTideSwell?.();
      wake(900);
    }
  }
  function scheduleScan() {
    if (session.sleeping) return;
    if (activity.scrolled && session.composer?.isConnected) {session.pendingScan=true;return;}
    if (!rescanId && !disposed) rescanId = requestAnimationFrame(scan);
  }
  // Continuous scrolling can last longer than a whole task. Coalesce only
  // its signals here, leaving geometry and history maintenance for endScroll.
  function scheduleTaskScan() {
    scheduleScan();
    if (!activity.scrolled || session.taskTimer || disposed || session.sleeping || doc.hidden) return;
    session.taskTimer = setTimeout(() => {
      session.taskTimer = 0;
      if (!activity.scrolled || disposed || session.sleeping || doc.hidden || !session.composer?.isConnected ||
          !session.pane?.isConnected || inactiveSurface(session.composer)) return;
      feedback.apply(session.composer, session.pane, tasks.refresh(session.composer, session.pane));
    }, 90);
  }
  const { observer, observe } = createConversationObserver(session, scene, activity, {
    host, historyWindow, tasks, railSel, observed, animate, paused, endScroll, wake, scheduleScan, scheduleTaskScan,
    onTurnChange: vial.onTurnChange, checkView: vial.checkView, onSidebarChange: sidebarMotion.sync,
    onDomAdded: el => stage.onDomAdded(el, session.pane, session.streaming),
  });
  observe();
  const navigationTarget = 'a,[role="link"],[role="tab"],[data-app-action-sidebar-thread-id],' +
    ':is(' + sidebarSurface + ') :is(button,[role="button"])';
  listen(doc,'pointermove',onPointer,{passive:true});
  listen(doc,'pointerdown', ev => {
    if(activity.scrolled && (ev.target.closest?.(sidebarSurface) || session.composer?.contains(ev.target))){
      endScroll();resume();
    }
    if(ev.target.closest?.(menuTarget)) { hold(260);return; }
    // Yield to navigation without suppressing the editor's Ultra press animation.
    if (!session.composer?.contains(ev.target) && ev.target.closest?.(navigationTarget)) {
      hold(115);
      return;
    }
    onPointer(ev);
    const button = ev.target.closest('button');
    if (motion() === 'ultra' && button && session.composer?.contains(button)) {
      animate(button,[{scale:1},{scale:.93},{scale:1}],{duration:280, easing:'ease-out'});
    }
  }, {passive:true});
  for (const event of ['focusin','focusout']) listen(doc,event,ev => {
    if (ev.target.closest?.(menuSurface)) {
      if (event==='focusin') hold(180);
      scene.rimDirty = true;
      setTimeout(() => { if (!disposed && !session.sleeping) syncRim(); }, 32);
    }
    if (session.composer?.contains(ev.target)) session.focused=event==='focusin';
    else if (ev.target.closest?.(composerSel)) scheduleScan();
  });
  listen(win,'resize',scheduleScan);
  function release() {
    cancelAnimationFrame(opticsFrame); opticsFrame=0;
    cancelAnimationFrame(rescanId);rescanId=0;
    clearTimeout(session.taskTimer);session.taskTimer=0;
    releaseBudget();
    resize.disconnect();observed.clear();observer.disconnect();
    rails = []; activeTurn = prompt = null;
    syncFooterGutter(null);
    for(const anim of active)anim.cancel();
    if(session.sleeping && !disposed)feedback.suspend();else feedback.clear();
    controls.destroy();vial.destroy();studio.destroy();tasks.destroy();glass.destroy();sidebarMotion.destroy();stage.destroy();
    historyWindow.clear();releaseRim();releaseSky();aura.reset();
    scene.centeredHome?.removeAttribute('data-cp-home-layout');
    scene.centeredHome=scene.fieldHost=null;
    session.composer=session.pane=null;session.streaming=activity.pickerOpen=session.pendingScan=false;finishAt=0;
    publishActivity();
  }
  let lastRefreshSig = '';
  function refresh() {
    if (!config.enabled) mascot.destroy();
    readingClock.apply();
    if (!config.enabled || (!config.inputPriority && !config.adaptiveFps)) endTyping();
    focusBudget();
    const hidden=config.enabled && config.deepSleep && doc.hidden;
    if(hidden) {
      if(!session.sleeping){
        session.sleeping=true;
        // The mascot rig reclaims its canvases while retaining the stack and habitat.
        release();caret.destroy();
      }
      return;
    }
    const woke = session.sleeping;
    if(session.sleeping){session.sleeping=false;observe();caret.apply();if(typeof syncDiffContainers==='function')syncDiffContainers();}
    const sig = [config.enabled, perfActive(), config.ambientGlow, config.darkAura, config.darkAuraStyle, config.ripple, motion(), mode(), palette(), spectrum()].join('/');
    if (woke || sig !== lastRefreshSig) {
      lastRefreshSig = sig;
      scene.rimDirty = true;
      scene.sky?.invalidate();
      scene.glyphs?.invalidate();
    }
    if (woke || !config.enabled) {
      cancelAnimationFrame(rescanId); pacer.reset(); scene.skyKey = ''; scan();
    } else {
      if (session.composer?.isConnected) {
        glass.apply(session.composer);
        vial.applyTheme();
        studio.applyTheme();
        if (!opticsFrame) syncOptics(false);
        syncDrift();
        if (scene.sky || scene.glyphs) wake(220);
      } else {
        vial.applyTheme();
        studio.applyTheme();
        syncDrift();
      }
      sidebarMotion.apply();
      scheduleScan();
    }
  }
  function fastVisual(kind) {
    if (disposed || session.sleeping) return;
    if (kind === 'glass') {
      if (session.composer?.isConnected) glass.apply(session.composer);
    } else if (kind === 'intensity') {
      if (!config.intensity) { releaseRim(); releaseSky(); }
      else {
        if (session.composer?.isConnected) { scene.rimDirty = true; syncRim(); syncSky(); }
        scene.sky?.invalidate(); scene.glyphs?.invalidate(); syncDrift(); wake(180);
      }
    }
  }
  listen(doc,'visibilitychange',()=>{
    focusBudget();
    if(session.sleeping || config.deepSleep)refresh();
    else if(doc.hidden){stopDrift();cancelAnimationFrame(scene.frameId);scene.frameId=scene.wakeUntil=0;feedback.suspend();}
    else {syncDrift();scheduleScan();}
  });
  return {
    apply:refresh, scheduleScan, fastVisual, preview:feedback.preview,
    setTelemetry(payload) {
      const prepared = usage.prepareSession(payload?.session);
      vial.setTelemetry(payload, prepared);
      studio.setRateLimits(payload?.rateLimits);
      feedback.setTelemetry(payload, prepared);
    },
    setHomeStats: studio.setStats,
    tintChanged() { scene.rim?.refreshWpSpec(); vial.applyTheme(); studio.applyTheme(); scene.sky?.invalidate(); scene.glyphs?.invalidate(); wake(280); },
    destroy(){ readingClock.stop(); release(); },
  };
}
