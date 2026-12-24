/* Codex Prism · GPL-3.0-only */
function createConversationBudget(session, scene, activity, {
  feedback, controls, readingClock, glass, scheduleScan, visuals, onTurnChange, onActivityChange,
}) {
  const { cancelDraw, syncRim, stopDrift, syncDrift, wake } = visuals;
  let holdUntil = 0, idleTimer = 0, inChat = false, composing = false, typeTimer = 0, updateTypeTimer = 0;
  const settle = createScrollSettle(() => { endScroll(); resume(); });
  const paused = () => activity.scrolled || activity.pickerOpen || !!idleTimer || activity.away || activity.typing;
  function focusBudget() {
    const next = config.enabled && config.blurSaver && (doc.hidden || !doc.hasFocus());
    if (next === activity.away) return;
    activity.away = next;
    setAttr(de,'data-codex-prism-win-blur',activity.away?'1':null);
    if (activity.away) {
      feedback?.stopFlow?.();
      cancelDraw(); scene.wakeUntil=0;
      scene.rim?.cancelPendingRaf();
    } else if (!session.sleeping) resume();
    syncDrift();
  }
  // Input must not start a WebGL burst. Only defer decorative work. Native
  // events, IME composition, scroll position and the caret stay synchronous.
  function suspendPaint() {
    if (scene.frameId && !scene.last) scene.needsPaint=true;
    cancelAnimationFrame(scene.frameId); scene.frameId=0; scene.wakeUntil=0;
    scene.rim?.cancelPendingRaf();
    glass.suspend();
  }
  function hold(ms) {
    holdUntil=Math.max(holdUntil,performance.now()+ms);
    if (idleTimer) return;
    suspendPaint();
    idleTimer=setTimeout(resume,ms);
  }
  function endScroll(){
    if(!activity.scrolled)return;
    settle.cancel();
    clearTimeout(session.taskTimer); session.taskTimer=0;
    activity.scrolled=false;
    // A pending task may have ended while the window lost focus. Finish
    // reconciliation even when the decorative renderers must stay paused.
    if(session.pendingScan)scheduleScan();
    activity.scrollingList=false;
    syncDrift();
    if(inChat){
      inChat=false;
      session.composer?.removeAttribute('data-cp-scrolling');
      scene.rim?.invalidateGeometry();
      onTurnChange?.();
      if(typeof syncDiffContainers==='function')syncDiffContainers();
    }
    controls.scrollHold(false);
    mascot.scrollHold(false);
    paper.scrolling(false);
    if(!disposed && !session.sleeping && !activity.typing)glass.flush();
  }
  function resume() {
    clearTimeout(idleTimer); idleTimer=0;
    if(disposed) return;
    const remaining=holdUntil-performance.now();
    if(remaining>1){idleTimer=setTimeout(resume,remaining);return;}
    if(paused()) return;
    if(!session.pendingScan && scene.rimDirty) syncRim();
    if(scene.needsPaint || (scene.sky && moving() && !session.resting)) wake();
  }
  function beginScroll(chat,hover=false){
    if(!hover && !activity.scrollingList){
      activity.scrollingList=true;
      stopDrift();
    }
    if(!activity.scrolled) {
      activity.scrolled=true;
      suspendPaint();
      controls.scrollHold(true);
      mascot.scrollHold(true);
      paper.scrolling(true);
    }
    if(chat && !inChat){
      inChat=true;
      // The latest prompt may move away from the pets without resizing.
      if (session.streaming && config.mascot.enabled) session.pendingScan = true;
      session.composer.setAttribute('data-cp-scrolling','');
    }
    settle.extend();
  }
  function scroll(ev) {
    if(!config.enabled || disposed || session.sleeping || doc.hidden || (perfActive() && !config.freezeOnScroll))return;
    const node=ev.target;
    if(!node?.nodeType)return;
    if(ev.type==='wheel' && (ev.ctrlKey || (!ev.deltaX && !ev.deltaY) ||
        node.closest?.(menuSurface+',[role="dialog"]')))return;
    if(node.closest?.(sidebarSurface))return beginScroll(false);
    if(!session.composer || !session.pane || session.composer.contains(node) ||
       (node!==doc && !session.pane.contains(node) && !node.contains?.(session.pane)))return;
    beginScroll(true);
  }
  function endUpdateTyping() {
    clearTimeout(updateTypeTimer); updateTypeTimer = 0;
    if (!activity.updateTyping) return;
    activity.updateTyping = false;
    onActivityChange?.();
  }
  function endTyping(all = true) {
    if (all) {
      clearTimeout(updateTypeTimer); updateTypeTimer = 0;
      activity.updateTyping = false;
    }
    if (!activity.typing && !activity.composing && !all) return;
    clearTimeout(typeTimer); typeTimer=0;
    composing=activity.composing=activity.typing=false;
    paper.typing(false);
    onActivityChange?.();
    if (!disposed && !session.sleeping && !activity.scrolled) { glass.flush(); resume(); }
  }
  function prioritize(ev) {
    if (!session.composer?.contains(ev.target)) return;
    if (ev.type==='input' || ev.type==='compositionstart') readingClock.touch();
    if (ev.type==='compositionstart') { composing=activity.composing=true; onActivityChange?.(); }
    if (ev.type==='compositionend') { composing=activity.composing=false; onActivityChange?.(); }
    if (ev.target.closest?.(editorSel)) {
      if (!activity.updateTyping) { activity.updateTyping = true; onActivityChange?.(); }
      clearTimeout(updateTypeTimer);
      if (!composing) updateTypeTimer = setTimeout(endUpdateTyping, 1500);
    }
    if (ev.type==='input') hold(180);
    // Delay lens regeneration and decorative work independently of video pause.
    if ((!config.inputPriority && !config.adaptiveFps) || !ev.target.closest?.(editorSel)) return;
    if (!activity.typing) {
      activity.typing=true;
      paper.typing(true);
      onActivityChange?.();
      hold(180);
    }
    clearTimeout(typeTimer);
    if (!composing) typeTimer=setTimeout(()=>endTyping(false),300);
  }
  for (const name of ['beforeinput','input','compositionstart','compositionend'])
    listen(doc,name,prioritize,{capture:true,passive:true});
  listen(doc,'focusout',ev=>{ if ((activity.typing || activity.updateTyping) && session.composer?.contains(ev.target)) endTyping(true); });
  listen(win,'blur',()=>endTyping(true));
  for(const type of ['wheel','scroll'])listen(win,type,scroll,{capture:true,passive:true});
  listen(win,'blur',focusBudget);
  listen(win,'focus',()=>{focusBudget();scheduleScan();});
  function releaseBudget() {
    endTyping(); clearTimeout(idleTimer);idleTimer=holdUntil=0;endScroll();
  }
  return { paused, focusBudget, hold, endScroll, resume, beginScroll, endTyping, releaseBudget };
}
