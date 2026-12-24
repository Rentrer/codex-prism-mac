/* Codex Prism · GPL-3.0-only · 2026-12-14
 * 2026-12-24: adapt jjj-n's rail and active prompt avoidance (#20) for macOS.
 * The stage is a sibling of the clipped editor, never part of its editable DOM. */
const petKinds = Object.freeze(['cat','clawd','dragon','whale']);
function petLineup(pet) {
  if (pet.customTeam && pet.lineup.length) return pet.lineup;
  if (pet.group==='solo') return [pet.species];
  if (pet.group==='pair') return [pet.species,pet.species==='clawd'?'cat':'clawd'];
  return [pet.species,...petKinds.filter(k=>k!==pet.species)];
}
function mountMascotCompanion() {
  const weatherPacer = createFramePacer();
  let stage, anchor, parkedAnchor, rig, world, sleepOnIdle, habitat, lastType = 0;
  let placementFrame, hopTimer, ghostTimer, ghostStage = null;
  let lastAnchorRect = null, lastRoofTop = null;
  let snowScene, snowAnchor, snowBox, weatherTimer = 0, brushTimer = 0, snowReleaseTimer = 0;
  let weatherFrame = 0, typingEditor = null, strongType = false, pointer = null;
  let previewTimer, releaseTimer = 0, preview, live='idle', station='';
  let firstStage = true, stageFrame = 0, pendingStage;
  const species = { cat: 'k', clawd: 'c', whale: 'w', dragon: 'd' };
  const camps = { cat: 'gemini', clawd: 'claude', whale: 'deepseek', dragon: 'gpt' };
  function clearGhost() {
    clearTimeout(ghostTimer);
    ghostTimer = 0;
    ghostStage?.remove();
    ghostStage = null;
  }
  function clearHop() {
    clearTimeout(hopTimer);
    hopTimer = 0;
    if (stage) {
      stage.removeAttribute('data-cp-hop');
      stage.style.removeProperty('--cp-hop-dir');
      stage.style.removeProperty('--cp-roof-dy');
      stage.querySelectorAll('.cp-rig-mascot-actor').forEach(el => el.style.removeProperty('--cp-hop-delay'));
    }
  }
  function triggerHop(kind, opts = {}) {
    if (!stage || !moving() || doc.hidden) return;
    clearHop();
    const dir = opts.dir === -1 ? -1 : 1;
    stage.style.setProperty('--cp-hop-dir', String(dir));
    if (opts.dy != null) {
      const clamped = Math.max(16, Math.min(96, Math.round(Math.abs(opts.dy))));
      stage.style.setProperty('--cp-roof-dy', clamped + 'px');
    }
    const actors = stage.querySelectorAll('.cp-rig-mascot-actor');
    actors.forEach((el, idx) => el.style.setProperty('--cp-hop-delay', Math.min(idx * 42, 168) + 'ms'));
    void stage.offsetWidth;
    stage.setAttribute('data-cp-hop', kind);
    const dur = kind === 'gravity-land' ? 430 : kind === 'hop-up' ? 370 : 340;
    hopTimer = setTimeout(clearHop, dur + Math.min(actors.length * 42, 168));
  }
  function spawnDiveGhost(prevStage, prevAnchor, dir) {
    clearGhost();
    if (!prevStage || !prevAnchor?.isConnected || !moving() || doc.hidden) return;
    const rect = prevAnchor.getBoundingClientRect?.();
    if (!rect || rect.width < 60 || rect.height < 10) return;
    try {
      const clone = prevStage.cloneNode(true);
      clone.removeAttribute('id');
      clone.setAttribute('aria-hidden', 'true');
      const srcCanvases = prevStage.querySelectorAll('canvas');
      const dstCanvases = clone.querySelectorAll('canvas');
      srcCanvases.forEach((sc, i) => {
        const dc = dstCanvases[i];
        if (!dc || !sc.width || !sc.height) return;
        dc.width = sc.width;
        dc.height = sc.height;
        try { dc.getContext('2d')?.drawImage(sc, 0, 0); } catch {}
      });
      clone.style.setProperty('--cp-hop-dir', String(dir));
      clone.querySelectorAll('.cp-rig-mascot-actor').forEach((el, idx) => el.style.setProperty('--cp-hop-delay', Math.min(idx * 32, 128) + 'ms'));
      clone.setAttribute('data-cp-hop', 'dive-out');
      prevAnchor.append(clone);
      ghostStage = clone;
      ghostTimer = setTimeout(clearGhost, 320);
    } catch { clearGhost(); }
  }
  function clearStageParent(node) {
    if (node && node !== anchor && node !== snowAnchor) node.removeAttribute('data-cp-stage-parent');
  }
  function releasePet(keepLastRect = false) {
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    cancelAnimationFrame(placementFrame);
    placementFrame = 0;
    clearTimeout(previewTimer);
    previewTimer = 0;
    clearHop();
    clearGhost();
    preview=null; live='idle';station='';
    world?.destroy(); world=null;
    rig?.dispose();
    stage?.remove();
    const prev = anchor;
    stage = anchor = parkedAnchor = rig = habitat = null;
    if (!keepLastRect) { lastAnchorRect = null; lastRoofTop = null; }
    clearStageParent(prev);
  }
  function parkPet() {
    if (!stage) return;
    cancelAnimationFrame(placementFrame);
    placementFrame = 0;
    clearTimeout(previewTimer);
    previewTimer = 0;
    clearHop();
    clearGhost();
    preview = null; live = 'idle'; station = '';
    const prev = anchor;
    if (prev) parkedAnchor = prev;
    stage.remove();
    anchor = null;
    clearStageParent(prev);
    rig?.park(true);
    if (!releaseTimer) releaseTimer = setTimeout(() => releasePet(), 500);
  }
  function resolveWeather(pet) {
    const pref = pet.weather || (pet.snow ? 'snow' : 'off');
    if (pref === 'off') return 'off';
    if (pref === 'auto') {
      const scene = world?.current() ?? petWorld.resolve(Date.now(), pet.season, pet.daypart);
      return petWorld.weather(scene);
    }
    return snowSceneCore.supports(pref) ? pref : 'off';
  }
  function releaseSnow() {
    clearTimeout(snowReleaseTimer);
    snowReleaseTimer = 0;
    cancelWeatherInput();
    clearTimeout(brushTimer);
    brushTimer = 0;
    clearTimeout(weatherTimer);
    weatherTimer = 0;
    snowScene?.destroy();
    const prev = snowAnchor;
    snowScene = snowAnchor = snowBox = null;
    clearStageParent(prev);
  }
  function parkSnow() {
    cancelWeatherInput();
    clearTimeout(brushTimer);
    brushTimer = 0;
    clearTimeout(weatherTimer);
    weatherTimer = 0;
    if (!snowScene) return;
    const prev = snowAnchor;
    snowScene.detach?.();
    snowAnchor = snowBox = null;
    clearStageParent(prev);
    if (!snowReleaseTimer) snowReleaseTimer = setTimeout(releaseSnow, 500);
  }
  function release() {
    cancelAnimationFrame(stageFrame);
    stageFrame = 0;
    pendingStage = null;
    releasePet();
    releaseSnow();
  }
  function snowPaused() {
    // Foreground weather keeps moving while the pets rest, except in performance mode.
    const hold = idle && perfActive() && !brushTimer && !preview && live === 'idle' && !station;
    return doc.hidden || (config.blurSaver && !doc.hasFocus()) || hold;
  }
  function wakeWeather() {
    if (!idle || !perfActive() || doc.hidden || (config.blurSaver && !doc.hasFocus())) return;
    const asleep = snowPaused();
    clearTimeout(brushTimer);
    brushTimer = setTimeout(() => {
      brushTimer = 0;
      snowScene?.setPaused(snowPaused());
    }, 1500);
    if (asleep) snowScene?.setPaused(false);
  }
  function syncSnow(composer) {
    clearTimeout(weatherTimer);
    weatherTimer = 0;
    const target = composer?.parentElement;
    const configured = config.enabled ? resolveWeather(config.mascot) : 'off';
    const active = target ? configured : 'off';
    if (active !== 'off' && config.mascot.weather === 'auto' && active !== snowScene?.canvas.dataset.weather) {
      dock?.syncWeather(active);
    }
    if (configured === 'off') return releaseSnow();
    if (!target) return parkSnow();
    clearTimeout(snowReleaseTimer);
    snowReleaseTimer = 0;
    if (!snowScene) {
      snowAnchor = target;
      snowBox = composer;
      if (getComputedStyle(snowAnchor).position === 'static') snowAnchor.setAttribute('data-cp-stage-parent', '');
      snowScene = snowSceneCore.createSnowScene(snowAnchor, composer, {
        win, doc, moving: moving(), dark: mode() === 'dark', paused: snowPaused(), weather: active, onBrush: wakeWeather,
        frameGap: now => perfActive() ? 32 : weatherPacer.gap(now, 'sky'),
      });
    } else if (snowAnchor !== target || snowBox !== composer || snowScene.canvas.parentElement !== target) {
      const prev = snowAnchor;
      const needStageParent = getComputedStyle(target).position === 'static';
      snowAnchor = target;
      snowBox = composer;
      snowScene.retarget(snowAnchor, composer, { moving: moving(), dark: mode() === 'dark', paused: snowPaused(), weather: active });
      clearStageParent(prev);
      if (needStageParent) snowAnchor.setAttribute('data-cp-stage-parent', '');
    } else {
      snowScene.update({ moving: moving(), dark: mode() === 'dark', paused: snowPaused(), weather: active });
    }
    // When mascots are hidden and weather follows Little World, reschedule at the next local boundary.
    if (!world && config.mascot.weather === 'auto' && !doc.hidden) {
      const nextScene = petWorld.resolve(Date.now(), config.mascot.season, config.mascot.daypart);
      if (nextScene && (config.mascot.season === 'auto' || config.mascot.daypart === 'auto')) {
        weatherTimer = setTimeout(() => { if (snowBox?.isConnected) syncSnow(snowBox); }, Math.max(1000, nextScene.next - Date.now()));
      }
    }
  }
  function alignRail(rails, prompt) {
    const parent = anchor || snowAnchor;
    if (!parent) return false;
    if (!rails.length && !prompt && !snowBox && !stage?.hasAttribute('data-cp-above-rail') && !stage?.style.top) return false;
    const bounds = parent.getBoundingClientRect();
    const zoom = parent.currentCSSZoom || 1;
    const base = bounds.top + parent.clientTop * zoom;
    const localX = x => (x - bounds.left) / zoom - parent.clientLeft;
    const localY = y => (y - base) / zoom;
    const visibleRect = node => {
      if (!node?.isConnected || inactiveSurface(node) || node.closest('[inert]')) return null;
      const r = node.getBoundingClientRect();
      return r.width && r.height && r.left < bounds.right && r.right > bounds.left ? r : null;
    };
    // Walk the stack from the editor upwards. Its rails can be partially
    // tucked behind the composer. Keep all hit testing in viewport pixels.
    let rect = null, bottom = base + 9 * zoom;
    const above = rails.filter(el => el.dataset.composerRailPlacement !== 'below')
      .map(visibleRect).filter(Boolean).sort((a, b) => b.top - a.top);
    for (const r of above) {
      if (r.top >= bottom || r.bottom <= bottom - 84 * zoom) continue;
      rect = r;
      bottom = r.top - zoom;
    }
    // Only the pets move for an accepted instruction. Leave the weather on
    // the rail and never change the transcript's padding or scroll offset.
    if (stage) {
      const bubble = visibleRect(prompt);
      const overlap = bubble && bubble.top < bottom && bubble.bottom > bottom - 84 * zoom &&
        (!rect || (bubble.left < rect.right && bubble.right > rect.left));
      const top = overlap ? Math.floor(localY(bubble.top) - 88) + 'px' : '';
      if (stage.style.top !== top) stage.style.top = top;
    }
    // The editor may be centered inside a much wider walking area.
    if (!rect && snowBox && snowScene) {
      const box = snowBox.getBoundingClientRect();
      const style = snowScene.canvas.style;
      style.setProperty('--cp-weather-left', localX(box.left) + 'px');
      style.setProperty('--cp-weather-top', localY(box.top) + 'px');
      style.setProperty('--cp-weather-width', box.width / zoom + 'px');
    }
    for (const layer of [stage, snowScene?.canvas]) {
      if (!layer) continue;
      if (!rect && !layer.hasAttribute('data-cp-above-rail')) continue;
      setAttr(layer, 'data-cp-above-rail', rect ? '1' : null);
      if (rect) {
        layer.style.setProperty('--cp-rail-rise', Math.ceil(-localY(rect.top)) + 'px');
        layer.style.setProperty('--cp-rail-left', localX(rect.left) + 'px');
        layer.style.setProperty('--cp-rail-width', rect.width / zoom + 'px');
      } else {
        layer.style.removeProperty('--cp-rail-rise');
        layer.style.removeProperty('--cp-rail-left');
        layer.style.removeProperty('--cp-rail-width');
      }
    }
    return Boolean(rect);
  }
  function avoidDock() {
    if (!stage || !stage.isConnected) return 0;
    let offset = 0;
    if (de.dataset.codexPrismOpen && !de.dataset.codexPrismDocked) {
      const rect = stage.getBoundingClientRect();
      offset = Math.max(0, Math.ceil(Math.min(rect.width - 185, rect.right - (win.innerWidth - config.dockWidth))));
    }
    if (stage.dataset.obstacle !== String(offset)) stage.style.setProperty('--cp-prop-inset', (offset + 18) + 'px');
    if (rig && stage.dataset.obstacle !== String(offset)) {
      stage.dataset.obstacle = String(offset);
      rig.setState({ popoverRightWidth:offset ? offset + 36 : 0 });
    }
    return offset ? offset + 36 : 0;
  }
  function react(phase, demo=false) {
    const before=stage.dataset.task;
    stage.dataset.task=phase;
    if (phase==='working' && !demo && before==='idle') notify('send');
    if (phase==='done') notify('task-finish',{preview:demo});
    if (phase==='error') notify('task-error');
    if (phase==='stopped') notify('task-stop');
  }
  function previewTask(phase) {
    if (!rig || !anchor || !stage?.isConnected || !moving() || !config.mascot.taskReactions) return false;
    clearTimeout(previewTimer);
    preview=phase;
    rest(idle);
    rig.setState({streaming:phase==='working',streamTier:3,workbench:''});
    notify('activity');
    react(phase,true);
    previewTimer=setTimeout(()=>{
      preview=null;
      if(!rig) return;
      rig.setState({streaming:!!station || live==='working',workbench:station});
      stage.dataset.task=live;
      rest(idle);
    },2600);
    return true;
  }
  let idle=false, scrolling=false, quiet=false, taskActive=false;
  function syncStrolling() {
    rig?.setQuiet(quiet && !scrolling && !taskActive && !preview && moving() && !perfActive());
  }
  function scrollHold(value){
    scrolling=value;
    syncStrolling();
    value=value && config.adaptiveFps;
    if(!rig || !stage || !anchor || stage.hasAttribute('data-cp-scroll-hold')===value)return;
    setAttr(stage,'data-cp-scroll-hold',value?'':null);
    rig.scrollHold(value);
  }
  function rest(value,reading=quiet) {
    idle=value;
    quiet=reading;
    syncStrolling();
    snowScene?.setPaused(snowPaused());
    if (!stage || !rig || !anchor) return;
    const hold=idle && !preview && live==='idle' && !station;
    if (stage.hasAttribute('data-cp-resting')===hold) return;
    setAttr(stage,'data-cp-resting',hold?'':null);
    rig.rest(hold);
  }
  function apply(composer, task, activity, demo=false) {
    const pet = config.mascot;
    const target = composer?.parentElement;
    // Keep task feedback live, but let the editor paint before building the
    // first sprite rig and weather canvas. A replacement scan supersedes it.
    if (firstStage && !perfActive() && !demo && config.enabled && target &&
        (pet.enabled || (pet.weather && pet.weather !== 'off') || pet.snow)) {
      pendingStage = { composer, task, activity };
      if (!stageFrame) stageFrame = requestAnimationFrame(() => {
        stageFrame = 0;
        const next = pendingStage;
        pendingStage = null;
        if (disposed || doc.hidden || !next?.composer.isConnected || inactiveSurface(next.composer)) return;
        firstStage = false;
        apply(next.composer, next.task, next.activity);
        effects?.scheduleScan();
      });
      return;
    }
    if (stageFrame) {
      cancelAnimationFrame(stageFrame);
      stageFrame = 0;
      pendingStage = null;
    }
    if (target && config.enabled) firstStage = false;
    if (!config.enabled || !pet.enabled) {
      releasePet();
      syncSnow(composer);
      return;
    }
    if (!target) {
      parkPet();
      syncSnow(composer);
      return;
    }
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    let didTransfer = false, hopDir = 1, reusedStage = false;
    if (!stage || sleepOnIdle !== pet.sleepOnIdle) {
      const prevAnchor = anchor || parkedAnchor;
      const prevStage = stage;
      const prevRect = prevAnchor?.isConnected ? prevAnchor.getBoundingClientRect?.() : lastAnchorRect;
      const nextRect = target.getBoundingClientRect?.();
      didTransfer = Boolean(prevAnchor && prevAnchor !== target && moving());
      if (didTransfer && prevRect && nextRect) {
        const dx = (nextRect.left + nextRect.width * 0.5) - (prevRect.left + prevRect.width * 0.5);
        hopDir = dx < -12 ? -1 : 1;
        spawnDiveGhost(prevStage, prevAnchor, hopDir);
      }
      releasePet(didTransfer);
      anchor = target;
      lastAnchorRect = nextRect || null;
      lastRoofTop = nextRect ? Math.round(nextRect.top) : null;
      sleepOnIdle = pet.sleepOnIdle;
      stage = doc.createElement('div');
      stage.id = 'codex-prism-mascot-host';
      stage.className = 'cp-dual-stage';
      // Layout reads can commit the left origin before the rig assigns its
      // home transforms. Give the positions one paint before enabling walks.
      stage.setAttribute('data-cp-placing','');
      placementFrame=requestAnimationFrame(()=>{
        placementFrame=requestAnimationFrame(()=>{
          placementFrame=0;
          stage?.removeAttribute('data-cp-placing');
          if (didTransfer) triggerHop('pop-in', { dir: hopDir });
        });
      });
      if (getComputedStyle(anchor).position === 'static') anchor.setAttribute('data-cp-stage-parent', '');
      anchor.append(stage);
    } else if (anchor !== target || stage.parentElement !== target) {
      const prevAnchor = anchor || parkedAnchor;
      parkedAnchor = null;
      const prevRect = prevAnchor?.isConnected ? prevAnchor.getBoundingClientRect?.() : lastAnchorRect;
      const nextRect = target.getBoundingClientRect?.();
      didTransfer = Boolean(prevAnchor && prevAnchor !== target && moving());
      if (didTransfer && prevRect && nextRect) {
        const dx = (nextRect.left + nextRect.width * 0.5) - (prevRect.left + prevRect.width * 0.5);
        hopDir = dx < -12 ? -1 : 1;
        spawnDiveGhost(stage, prevAnchor, hopDir);
      }
      cancelAnimationFrame(placementFrame);
      placementFrame = 0;
      clearTimeout(previewTimer);
      previewTimer = 0;
      preview = null;
      clearHop();
      anchor = target;
      clearStageParent(prevAnchor);
      lastAnchorRect = nextRect || null;
      lastRoofTop = nextRect ? Math.round(nextRect.top) : null;
      stage.setAttribute('data-cp-placing','');
      placementFrame=requestAnimationFrame(()=>{
        placementFrame=requestAnimationFrame(()=>{
          placementFrame=0;
          stage?.removeAttribute('data-cp-placing');
          if (didTransfer) triggerHop('pop-in', { dir: hopDir });
        });
      });
      if (getComputedStyle(anchor).position === 'static') anchor.setAttribute('data-cp-stage-parent', '');
      anchor.append(stage);
      reusedStage = true;
    } else if (moving() && !stage.hasAttribute('data-cp-placing')) {
      const curRect = target.getBoundingClientRect?.();
      if (curRect && curRect.height > 10) {
        const curTop = Math.round(curRect.top);
        if (lastRoofTop !== null) {
          const delta = curTop - lastRoofTop;
          if (delta <= -18) triggerHop('hop-up', { dy: -delta });
          else if (delta >= 18) triggerHop('gravity-land', { dy: delta });
        }
        lastRoofTop = curTop;
        lastAnchorRect = curRect;
      }
    }
    taskActive=task!=='idle';
    const nextTask=moving() && pet.taskReactions ? task : 'idle';
    if (live!==nextTask || !moving() || !pet.taskReactions) {
      clearTimeout(previewTimer); preview=null;
    }
    live=nextTask;
    station=config.petWorkbench && moving() && task==='working' ? (activity||'working') : '';
    setAttr(stage,'data-workbench',station||null);
    setAttr(stage,'data-size',pet.size);
    const lineup=petLineup(pet);
    const roster = { minis:pet.minis };
    for(const kind of lineup)roster[species[kind]]=1;
    const state = {
      mascot: mascotRig.encodeMascotSpec(roster), camp: camps[lineup[0]],
      lineup:pet.customTeam ? lineup : [],
      winterPets:pet.winterPets,
      reducedMotion: !moving(), winter: pet.winter, rightReserveWidth: 0, popoverRightWidth:avoidDock(),
      leftReserveWidth: 8, sleepOnIdle, streaming: preview ? preview==='working' : !!station || live==='working', streamTier:3, workbench:preview?'':station,
    };
    if (!rig) {
      state.hasWorld = () => config.mascot.season !== 'off';
      state.dailyPose = kind => petWorld.routine(world?.current(),kind,Math.random(),stage.dataset.weather);
      rig = mascotRig.mountDualMascotStage(stage, state);
      scrollHold(scrolling);
    } else {
      if (reusedStage) rig.resume();
      rig.setState(state);
      if (reusedStage) scrollHold(scrolling);
    }
    if (pet.season==='off') {
      world?.destroy(); world=null;
    } else {
      world ??= petWorld.mount(stage, () => {
        if (snowBox?.isConnected) syncSnow(snowBox);
        if (stage) {
          const w = resolveWeather(config.mascot);
          setAttr(stage,'data-snow',w==='snow' && moving()?'1':null);
          setAttr(stage,'data-weather',w!=='off' && moving()?w:null);
        }
      });
      world?.update(pet.season,pet.daypart);
    }
    const activeW = resolveWeather(pet);
    setAttr(stage,'data-snow',activeW==='snow' && moving()?'1':null);
    setAttr(stage,'data-weather',activeW!=='off' && moving()?activeW:null);
    syncSnow(composer);
    rest(idle);
    if (!preview && stage.dataset.task!==live) react(live,demo);
    const next = [pet.habitat, mode(), spectrum()].join(',');
    if (habitat !== next) {
      rig.setHabitatPreview(pet.habitat);
      habitat = next;
    }
  }
  function notify(event, data) {
    if (moving()) rig?.notify(event, data);
  }
  // Read the committed selection once per frame, after the host has handled
  // input and IME events. Never keep events, composed text or ranges alive.
  function cancelWeatherInput() {
    if (weatherFrame) cancelAnimationFrame(weatherFrame);
    weatherFrame = 0;
    typingEditor = pointer = null;
    strongType = false;
  }
  function flushWeatherInput() {
    const editor = typingEditor, strong = strongType, point = pointer;
    weatherFrame = 0;
    typingEditor = pointer = null;
    strongType = false;
    if (disposed || !moving() || doc.hidden || !snowScene?.canvas.isConnected || !snowBox?.isConnected) return;
    if (editor && doc.activeElement === editor && snowBox.contains(editor) && !snowPaused()) {
      const selection = doc.getSelection();
      const range = selection?.rangeCount && editor.contains(selection.focusNode) ? selection.getRangeAt(0) : null;
      const x = range ? range.getBoundingClientRect().left - snowScene.canvas.getBoundingClientRect().left : NaN;
      snowScene.onType(x, strong);
    }
    if (point) snowScene.onPointer(point.x, point.y);
  }
  function scheduleWeatherInput() {
    if (!weatherFrame) weatherFrame = requestAnimationFrame(flushWeatherInput);
  }
  function type(ev) {
    const activeAnchor = anchor || snowAnchor;
    if ((!rig && !snowScene) || !moving() || ev.isComposing || !ev.target.matches?.(editorSel) || ev.target.parentElement?.closest(composerSel)?.parentElement !== activeAnchor) return;
    const now = performance.now();
    const mark = ev.data?.slice(-1);
    const punctuation = /^[?？!！]$/.test(mark || '');
    if (now - lastType < (config.inputPriority ? 108 : 54) && !punctuation) return;
    lastType = now;
    rig?.onUserType(punctuation ? mark : '');
    if (snowScene && snowAnchor) {
      typingEditor = ev.target;
      strongType ||= punctuation;
      scheduleWeatherInput();
    }
  }
  listen(doc, 'input', type, { capture:true });
  listen(doc, 'compositionend', type, { capture:true });
  listen(doc, 'pointermove', ev => {
    if (!snowScene || !moving() || doc.hidden) return;
    pointer = { x: ev.clientX, y: ev.clientY };
    scheduleWeatherInput();
  }, { passive:true });
  for (const [t, ev] of [[doc, 'visibilitychange'], [win, 'blur'], [win, 'focus']]) {
    listen(t, ev, () => {
      if (doc.hidden || ev === 'blur') cancelWeatherInput();
      snowScene?.setPaused(snowPaused());
      if (ev !== 'blur') {
        world?.sync();
        if (!doc.hidden && snowBox?.isConnected) syncSnow(snowBox);
      }
    });
  }
  listen(doc, 'click', ev => {
    if (ev.target.closest?.('[data-markdown-copy]')) notify('code-copied');
    if (ev.target.closest?.('[data-model-picker-list] [role="menuitemradio"]:not([aria-checked="true"])')) notify('model-shift');
  }, { capture:true });
  return {
    apply, rest, scrollHold, notify, alignRail, avoidDock, previewTask, destroy: release,
    sendWeather() { snowScene?.onBurst(); },
    light: rim => rig?.setRimLight(rim),
    play(kind) {
      if (!rig || !anchor || !stage?.isConnected) return false;
      rig.triggerDemo('wake');
      if (kind === 'switch') rig.triggerDemo('campSwitch');
      else if (kind === 'slash') rig.triggerDemo('slash:plan');
      else rig.triggerDemo(kind);
      return true;
    },
    bond: () => rig?.getBondState() || bondCore.readSnapshot(win),
  };
}
