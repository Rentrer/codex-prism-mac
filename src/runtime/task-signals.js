/* Codex Prism · GPL-3.0-only · 2026-12-14
 * Observe controls and state attributes in the active conversation only.
 * A disappearing Stop button alone is not evidence of a successful reply. */
const stopControl = '[data-stop-response],button:is([aria-label="停止"],[aria-label^="停止生成"],[aria-label^="停止响应"],[aria-label^="停止任务"],[aria-label^="中断"],[aria-label="Stop" i],[aria-label^="Stop generating" i],[aria-label^="Stop response" i],[aria-label^="Interrupt" i])';
const taskError = '[data-turn-error]:not([data-turn-error="false"]),[data-response-error]:not([data-response-error="false"]),[data-turn-status="error"],[data-turn-status="failed"],[role="alert"]:is([data-variant="error"],[data-type="error"])';
const taskStop = '[data-turn-status="cancelled"],[data-turn-status="canceled"],[data-turn-status="interrupted"],[data-turn-status="stopped"]';
const taskDone = '[data-final-response="true"],[data-turn-status="completed"]';
const taskTerminal = [taskDone, taskStop, taskError].join(',');
const explicitEnd = [taskStop, taskError, '[data-turn-status="completed"]'].join(',');
const taskApproval = '[data-approval-pending="true"],[data-approval-request]:not([hidden]),[data-approval-prompt]:not([hidden]),[data-turn-status="waiting_for_approval"]';
const hasApproval = node => !!(node?.matches(taskApproval) || node?.querySelector(taskApproval));
const taskDetails = [taskApproval,'[data-turn-summary-slot]','[data-turn-disclosure-button]','[data-tool-kind]','[data-activity-text-slot]','[data-test-status]','[data-changed-file-count]','[data-changed-file]'].join(',');
// Draft controls can prolong an observed turn but cannot start a task.
const draftControl = 'button:is([aria-label="引导"],[aria-label="引導"],[aria-label="Steer" i],[aria-label="排队"],[aria-label="排隊"],[aria-label="Queue" i])';
const taskControls = stopControl + ',' + draftControl;
const taskMarkers = [taskControls, taskTerminal, taskDetails, '[data-turn-transcript]', '[data-turn-status]'].join(',');

// Use only explicit metrics and the host's short activity status. Never infer
// a test result from command output, a message, or the absence of an error.
function readTaskDetails(turn,owner,busy) {
  const last=selector=>{
    if(turn?.matches(selector))return turn;
    const nodes=turn?.querySelectorAll(selector);
    return nodes?.[nodes.length-1];
  };
  const waiting = hasApproval(owner) || hasApproval(turn);
  // Only inspect accessibility labels belonging to the current turn summary.
  const summary=last('[data-turn-summary-slot][aria-label],[data-turn-summary-slot] button[aria-label],[data-turn-disclosure-button][aria-label]')?.getAttribute('aria-label')||'';
  const count=summary.match(/(?:已(?:更改|编辑|修改)\s*|(?:changed|edited)\s+)(\d{1,5})\s*(?:个文件|files?\b)/i) ||
    summary.match(/(\d{1,5})\s*(?:个文件已(?:更改|修改)|files? (?:changed|modified)\b)/i);
  const status=last('[data-test-status]')?.getAttribute('data-test-status');
  const test=['failed','passed','running'].includes(status)?status:'';
  const raw=last('[data-changed-file-count]')?.getAttribute('data-changed-file-count') ?? count?.[1];
  const files=/^\d{1,5}$/.test(raw) ? Number(raw) : new Set(Array.from(turn?.querySelectorAll('[data-changed-file]')||[],
    n=>n.getAttribute('data-changed-file')).filter(Boolean)).size;
  let activity='working';
  if(busy) {
    const slot=last('[data-activity-text-slot]');
    const kind=last('[data-tool-kind]')?.getAttribute('data-tool-kind');
    const caption=slot?.closest('[data-markdown-text-style],[data-conversation-role="user"]')?'':slot?.textContent?.trim().slice(0,60)||'';
    if(waiting || /^(?:等待(?:批准|授权|确认)|Waiting for (?:approval|permission))/i.test(caption)) activity='approval';
    else if(test==='running' || kind==='test' || /^(?:正在(?:运行)?测试|Running tests|Testing\b)/i.test(caption)) activity='testing';
    else if(['edit','write','apply_patch'].includes(kind) || /^(?:正在(?:编辑|修改|写入)|Editing\b|Writing\b)/i.test(caption)) activity='editing';
    else if(['search','grep','find','list_dir'].includes(kind) || /^(?:正在(?:搜索|查找|检索)|Searching\b|Finding\b)/i.test(caption)) activity='searching';
    else if(['read','read_file','open_file'].includes(kind) || /^(?:正在(?:阅读|读取|查看文件)|Reading\b)/i.test(caption)) activity='reading';
    else if(['shell','command','exec_command'].includes(kind) || /^(?:正在运行|Running\b)/i.test(caption)) activity='running';
  }
  return {activity,files,test};
}
function taskPage(box, pane) {
  return box?.closest?.('[data-app-shell-active-page="true"]') || pane;
}
const taskRow = '[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-id]';
const taskUUID = id => /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
function taskThread(host, id) {
  if (!id) return '';
  const prefix = (host || 'local') + ':';
  return id.startsWith(prefix) ? id : prefix + id;
}
function selectedTaskRow(box) {
  return (box?.closest?.('[data-app-shell-frame]') || doc)?.querySelector?.(taskRow);
}
const rowThread = row => taskThread(row?.dataset?.appActionSidebarThreadHostId, row?.dataset?.appActionSidebarThreadId);
function latestTranscript(page, cached) {
  if (cached && page?.contains?.(cached) && !inactiveSurface(cached)) return cached;
  const turns = page?.querySelectorAll?.('[data-turn-transcript]') || [];
  for (let i = turns.length - 1; i >= 0; i--) if (!inactiveSurface(turns[i])) return turns[i];
}
function mountTaskSignals(rescan) {
  let owner, page, tracking, initialFinal, ended, pending, cancelled, wasBusy, settle, expiry;
  let phase='idle',details={},slot;
  const activityObserver=new MutationObserver(rescan);
  function watchActivity(next) {
    if(slot===next)return;
    activityObserver.disconnect();slot=next;
    if(slot)activityObserver.observe(slot,{subtree:true,characterData:true,childList:true});
  }
  const has=(turn,selector)=>!!(turn?.matches(selector) || turn?.querySelector(selector));
  function reset() {
    clearTimeout(settle); clearTimeout(expiry);
    tracking=initialFinal=ended=null;watchActivity(null);
    pending=cancelled=wasBusy=false;
    phase='idle';details={};
  }
  function finish(result) {
    const final=details;
    reset();
    phase=result;details=final;
    expiry=setTimeout(()=>{phase='idle';rescan();},result==='stopped'?1050:2450);
  }
  listen(doc,'click',ev=>{
    if (wasBusy && owner?.contains(ev.target) && ev.target.closest?.(stopControl)) cancelled=true;
  },{capture:true});
  function read(composer,pane,cachedLast,refreshOnly=false) {
    const scope = taskPage(composer, pane);
    // Codex may move the very same editor between cached pages.
    if (owner !== composer || page !== scope || (tracking?.isConnected &&
        (!scope?.contains?.(tracking) || inactiveSurface(tracking)))) {
      reset(); owner = composer; page = scope;
    }
    if (!owner || !pane) return {busy:false,phase:'idle'};
    const visibleControl = selector => [...owner.querySelectorAll(selector)].some(b => b.offsetWidth && !inactiveSurface(b));
    const control = hasApproval(owner) || visibleControl(stopControl);
    // Stop is often removed before an approval is answered. Reacquire only
    // the active page's latest turn, including on wake and editor remount.
    if (!control) ended = null;
    if (!control && !wasBusy && !pending && !scope?.querySelector?.(taskApproval)) {
      return {busy:false,phase,...details};
    }
    // During a scroll, reuse the active turn unless it has yet to mount or
    // was replaced. A task may have started after the last layout pass.
    const last = refreshOnly && tracking?.isConnected ? tracking : latestTranscript(scope, cachedLast);
    // An explicit result on the tracked turn may precede removal of Stop.
    // Do not restart a finished task from that stale control.
    const terminal = Boolean(last?.matches?.(explicitEnd));
    if (ended && last === ended && terminal) return {busy:false,phase,...details};
    ended = null;
    const waiting = !cancelled && hasApproval(last) && !has(last, taskTerminal);
    const turn = tracking?.isConnected ? tracking : last !== initialFinal ? last : null;
    // Steer/Queue can replace Stop during a draft, including a frame after
    // its removal. Never carry a draft past a terminal result or page switch.
    const drafting = !control && !waiting && !cancelled && (wasBusy || pending) &&
      !!turn && visibleControl(draftControl) && !has(turn, taskTerminal);
    const busy = (control || waiting || drafting) && !(terminal && last === tracking);
    if (!busy && !wasBusy && !pending) return {busy,phase,...details};
    if (busy) {
      if (!wasBusy && !pending) {
        reset();
        if (last && has(last, taskTerminal)) initialFinal = last;
      }
      clearTimeout(settle);
      pending=false;
      if (last && last!==initialFinal && (waiting || !tracking || !tracking.isConnected ||
          has(last,'[data-live-response-surface],[data-turn-status="running"]'))) tracking=last;
      wasBusy=true;
      phase='working';
      if(config.taskIsland || config.petWorkbench) {
        details=readTaskDetails(tracking,owner,true);
        const slots=tracking?.querySelectorAll('[data-activity-text-slot]');
        watchActivity(slots?.[slots.length-1]);
      }else watchActivity(null);
    } else {
      wasBusy=false;
      if(turn && config.taskIsland) details=readTaskDetails(turn,owner,false);
      if (cancelled || has(turn,taskStop)) finish('stopped');
      else if (has(turn,taskError)) finish('error');
      else if (has(turn,taskDone)) finish('done');
      else if (!pending) {
        // React can commit the final answer and the button in separate frames.
        pending=true;
        settle=setTimeout(()=>{reset();rescan();},1100);
      }
      if (terminal && control) ended = last;
    }
    return {busy,phase,...details,turn:tracking};
  }
  function affectsTask(change) {
    if (tracking?.isConnected) return tracking.contains(change.target);
    if (wasBusy || pending) return true;
    for (const node of change.addedNodes) if (node.nodeType === 1 && node.matches(taskApproval)) return true;
    return false;
  }
  return {
    read, affectsTask,
    get active() { return wasBusy || pending; },
    refresh: (composer, pane) => read(composer, pane, null, true),
    destroy() { reset(); owner = page = null; },
  };
}
