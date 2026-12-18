/* Codex Prism · GPL-3.0-only · 2026-12-14
 * The stage is a sibling of the clipped editor, never part of its editable DOM. */
const petKinds = Object.freeze(['cat','clawd','dragon','whale']);
function petLineup(pet) {
  if (pet.customTeam && pet.lineup.length) return pet.lineup;
  if (pet.group==='solo') return [pet.species];
  if (pet.group==='pair') return [pet.species,pet.species==='clawd'?'cat':'clawd'];
  return [pet.species,...petKinds.filter(k=>k!==pet.species)];
}
function mountMascotCompanion() {
  let stage, anchor, rig, world, sleepOnIdle, habitat, lastType = 0;
  let placementFrame, hopTimer, ghostTimer, ghostStage = null;
  let lastAnchorRect = null, lastRoofTop = null;
  let snowScene, snowAnchor, snowBox;
  let previewTimer, preview, live='idle', station='';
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
    cancelAnimationFrame(placementFrame);
    clearTimeout(previewTimer);
    clearHop();
    clearGhost();
    preview=null; live='idle';station='';
    world?.destroy(); world=null;
    rig?.dispose();
    stage?.remove();
    const prev = anchor;
    stage = anchor = rig = habitat = null;
    if (!keepLastRect) { lastAnchorRect = null; lastRoofTop = null; }
    clearStageParent(prev);
  }
  function releaseSnow() {
    snowScene?.destroy();
    const prev = snowAnchor;
    snowScene = snowAnchor = snowBox = null;
    clearStageParent(prev);
  }
  function release() {
    releasePet();
    releaseSnow();
  }
  function snowPaused() {
    const hold = idle && !preview && live === 'idle' && !station;
    return doc.hidden || (config.blurSaver && !doc.hasFocus()) || hold;
  }
  function syncSnow(composer) {
    const target = composer?.parentElement;
    if (!config.enabled || !config.mascot.snow || !target) return releaseSnow();
    if (snowAnchor !== target || snowBox !== composer || !snowScene?.canvas?.isConnected) {
      releaseSnow();
      snowAnchor = target;
      snowBox = composer;
      if (getComputedStyle(snowAnchor).position === 'static') snowAnchor.setAttribute('data-cp-stage-parent', '');
      snowScene = snowSceneCore.createSnowScene(snowAnchor, composer, {
        win, doc, moving: moving(), dark: mode() === 'dark', paused: snowPaused(),
      });
    } else {
      snowScene.update({ moving: moving(), dark: mode() === 'dark', paused: snowPaused() });
    }
  }
  function alignRail(rail) {
    const parent = anchor || snowAnchor;
    if (!parent) return false;
    // The lower part of the rail is tucked behind the editor on desktop.
    const rect = rail?.getBoundingClientRect();
    const bounds = rect?.width && rect.height && rail.dataset.composerRailPlacement !== 'below'
      ? parent.getBoundingClientRect() : null;
    const rise = bounds ? Math.max(0, Math.ceil(bounds.top + parent.clientTop - rect.top)) : 0;
    const left = rise ? rect.left - bounds.left - parent.clientLeft : 0;
    for (const layer of [stage, snowScene?.canvas]) {
      if (!layer) continue;
      if (!rise && !layer.hasAttribute('data-cp-above-rail')) continue;
      setAttr(layer, 'data-cp-above-rail', rise ? '1' : null);
      if (rise) {
        layer.style.setProperty('--cp-rail-rise', rise + 'px');
        layer.style.setProperty('--cp-rail-left', left + 'px');
        layer.style.setProperty('--cp-rail-width', rect.width + 'px');
      } else {
        layer.style.removeProperty('--cp-rail-rise');
        layer.style.removeProperty('--cp-rail-left');
        layer.style.removeProperty('--cp-rail-width');
      }
    }
    return rise > 0;
  }
  function avoidDock() {
    if (!stage) return 0;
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
    if (phase==='working' && !demo && before==='idle') { notify('send'); snowScene?.onBurst(); }
    if (phase==='done') notify('task-finish',{preview:demo});
    if (phase==='error') notify('task-error');
    if (phase==='stopped') notify('task-stop');
  }
  function previewTask(phase) {
    if (!rig || !moving() || !config.mascot.taskReactions) return false;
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
    if(!rig || !stage || stage.hasAttribute('data-cp-scroll-hold')===value)return;
    setAttr(stage,'data-cp-scroll-hold',value?'':null);
    rig.scrollHold(value);
  }
  function rest(value,reading=quiet) {
    idle=value;
    quiet=reading;
    syncStrolling();
    snowScene?.setPaused(snowPaused());
    if (!stage || !rig) return;
    const hold=idle && !preview && live==='idle' && !station;
    if (stage.hasAttribute('data-cp-resting')===hold) return;
    setAttr(stage,'data-cp-resting',hold?'':null);
    rig.rest(hold);
  }
  function apply(composer, task, activity, demo=false) {
    const pet = config.mascot;
    const target = composer?.parentElement;
    syncSnow(composer);
    if (!config.enabled || !pet.enabled || !target) return releasePet();
    let didTransfer = false, hopDir = 1;
    if (anchor !== target || sleepOnIdle !== pet.sleepOnIdle || !stage?.isConnected) {
      const prevAnchor = anchor;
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
          stage?.removeAttribute('data-cp-placing');
          if (didTransfer) triggerHop('pop-in', { dir: hopDir });
        });
      });
      if (getComputedStyle(anchor).position === 'static') anchor.setAttribute('data-cp-stage-parent', '');
      anchor.append(stage);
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
    stage.dataset.size = pet.size;
    const lineup=petLineup(pet);
    const roster = { minis:pet.minis };
    for(const kind of lineup)roster[species[kind]]=1;
    const snow=pet.snow && moving();
    setAttr(stage,'data-snow',snow?'1':null);
    const state = {
      mascot: mascotRig.encodeMascotSpec(roster), camp: camps[lineup[0]],
      lineup:pet.customTeam ? lineup : [],
      winterPets:pet.winterPets,
      reducedMotion: !moving(), winter: pet.winter, rightReserveWidth: 0, popoverRightWidth:avoidDock(),
      leftReserveWidth: 8, sleepOnIdle, streaming: preview ? preview==='working' : !!station || live==='working', streamTier:3, workbench:preview?'':station,
    };
    if (!rig) {
      state.hasWorld = () => config.mascot.season !== 'off';
      state.dailyPose = kind => petWorld.routine(world?.current(),kind,Math.random());
      rig = mascotRig.mountDualMascotStage(stage, state);
      scrollHold(scrolling);
    }
    else rig.setState(state);
    if (pet.season==='off') {
      world?.destroy(); world=null;
    } else {
      world ??= petWorld.mount(stage);
      world?.update(pet.season,pet.daypart);
    }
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
      const rect = doc.getSelection()?.rangeCount && doc.getSelection().getRangeAt(0).getBoundingClientRect();
      const x = rect ? rect.left - snowScene.canvas.getBoundingClientRect().left : NaN;
      snowScene.onType(x, punctuation);
    }
  }
  listen(doc, 'input', type, { capture:true });
  listen(doc, 'compositionend', type, { capture:true });
  listen(doc, 'pointermove', ev => { if (snowScene) snowScene.onPointer(ev.clientX, ev.clientY); }, { passive:true });
  listen(doc, 'keydown', ev => {
    if (!rig && snowScene && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && snowBox?.contains(ev.target)) snowScene.onBurst();
  }, { capture:true });
  for (const [t, ev] of [[doc, 'visibilitychange'], [win, 'blur'], [win, 'focus']]) {
    listen(t, ev, () => {
      snowScene?.setPaused(snowPaused());
      if (ev !== 'blur') world?.sync();
    });
  }
  listen(doc, 'click', ev => {
    if (ev.target.closest?.('[data-markdown-copy]')) notify('code-copied');
    if (ev.target.closest?.('[data-model-picker-list] [role="menuitemradio"]:not([aria-checked="true"])')) notify('model-shift');
  }, { capture:true });
  return {
    apply, rest, scrollHold, notify, alignRail, avoidDock, previewTask, destroy: release,
    light: rim => rig?.setRimLight(rim),
    play(kind) {
      if (!rig) return false;
      rig.triggerDemo('wake');
      if (kind === 'switch') rig.triggerDemo('campSwitch');
      else if (kind === 'slash') rig.triggerDemo('slash:plan');
      else rig.triggerDemo(kind);
      return true;
    },
    bond: () => rig?.getBondState() || bondCore.readSnapshot(win),
  };
}
