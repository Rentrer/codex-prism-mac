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
  let stage, anchor, rig, sleepOnIdle, habitat, lastType = 0;
  let snowScene, snowAnchor, snowBox;
  let previewTimer, preview, live='idle', station='';
  const species = { cat: 'k', clawd: 'c', whale: 'w', dragon: 'd' };
  const camps = { cat: 'gemini', clawd: 'claude', whale: 'deepseek', dragon: 'gpt' };
  function clearStageParent(node) {
    if (node && node !== anchor && node !== snowAnchor) node.removeAttribute('data-cp-stage-parent');
  }
  function releasePet() {
    clearTimeout(previewTimer);
    preview=null; live='idle';station='';
    rig?.dispose();
    stage?.remove();
    const prev = anchor;
    stage = anchor = rig = habitat = null;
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
  function avoidDock() {
    if (!stage) return 0;
    const rect = stage.getBoundingClientRect();
    const covered = Math.min(rect.width - 185,rect.right - (win.innerWidth - config.dockWidth));
    const offset = de.dataset.codexPrismOpen && !de.dataset.codexPrismDocked ? Math.max(0,Math.ceil(covered)) : 0;
    stage.style.setProperty('--cp-prop-inset', (offset + 18) + 'px');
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
  let idle=false;
  function rest(value) {
    idle=value;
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
    if (anchor !== target || sleepOnIdle !== pet.sleepOnIdle || !stage?.isConnected) {
      releasePet();
      anchor = target;
      sleepOnIdle = pet.sleepOnIdle;
      stage = doc.createElement('div');
      stage.id = 'codex-prism-mascot-host';
      stage.className = 'cp-dual-stage';
      if (getComputedStyle(anchor).position === 'static') anchor.setAttribute('data-cp-stage-parent', '');
      anchor.append(stage);
    }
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
      reducedMotion: !moving(), winter: pet.winter, rightReserveWidth: 55, popoverRightWidth:avoidDock(),
      leftReserveWidth: 8, sleepOnIdle, streaming: preview ? preview==='working' : !!station || live==='working', streamTier:3, workbench:preview?'':station,
    };
    if (!rig) rig = mascotRig.mountDualMascotStage(stage, state);
    else rig.setState(state);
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
      const x = rect?.left ? rect.left - snowAnchor.getBoundingClientRect().left : NaN;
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
    listen(t, ev, () => snowScene?.setPaused(snowPaused()));
  }
  listen(doc, 'click', ev => {
    if (ev.target.closest?.('[data-markdown-copy]')) notify('code-copied');
    if (ev.target.closest?.('[data-model-picker-list] [role="menuitemradio"]:not([aria-checked="true"])')) notify('model-shift');
  }, { capture:true });
  return {
    apply, rest, notify, avoidDock, previewTask, destroy: release,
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
