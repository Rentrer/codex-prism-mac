/* Codex Prism · GPL-3.0-only */
function createConversationObserver(session, scene, activity, {
  host, historyWindow, tasks, railSel, observed, animate, paused, endScroll, wake, scheduleScan, scheduleTaskScan,
  onTurnChange, checkView, onSidebarChange, onDomAdded,
}) {
  const liveBlock = '[data-live-response-surface] :is(p,li,pre,h1,h2,h3), [data-response-update-host]';
  const bubbleMarkers = '[data-user-message-bubble],.bg-user-message,[class*="compactMessageBubble-"],[class*="accentedBubble-"]';
  const baseMarkers = composerSel + ', ' + railSel + ', ' + titlebarSel + ', ' + bubbleMarkers + ', [data-thread-scroll-container], [data-app-shell-main-surface], [data-live-response-surface], ' + taskMarkers + ', ' + TURN_KEY_SEL;
  const detailMarkers = baseMarkers + ',' + taskDetails;
  const containsMarker = (el, selector) => el.matches(selector) ||
    (el.firstElementChild && el.querySelector(selector));
  const observer = new MutationObserver(changes => {
    if (disposed || !config.enabled) return;
    // Collapse large restore batches before the first editor. Keep filtering
    // individual mutations on pages that never mount an editor.
    if (session.awaitingComposer && (changes.length >= 16 || changes[0]?.addedNodes.length >= 16)) {
      session.shellDirty = true;
      scheduleScan();
      return;
    }
    const details = needsTaskDetails();
    const watchFor = details ? detailMarkers : baseMarkers;
    let count = 0;
    let checkedView = false;
    let checkedTurn = false;
    const reconcileTurn = () => {
      if (!checkedTurn && !session.awaitingComposer) onTurnChange?.();
      checkedTurn = true;
    };
    for (const change of changes) {
      // Replacing a text node cannot add controls or change turn identity.
      // Keep the existing deferred geometry pass while scrolling.
      if (!activity.scrolled && change.type === 'childList' &&
          (!details || (activity.typing && session.composer?.contains(change.target) && change.target.closest?.(editorSel))) &&
          change.addedNodes.length <= 1 && change.removedNodes.length <= 1 &&
          change.addedNodes[0]?.nodeType !== 1 && change.removedNodes[0]?.nodeType !== 1) continue;
      if (change.attributeName === 'data-app-action-sidebar-thread-selected') {
        reconcileTurn();
        onSidebarChange?.();
        continue;
      }
      // A recycled sidebar list can detach the selected row without mutating its attributes.
      // All removals in this delivery already happened. Check the resulting
      // ownership once, even when a virtualized list replaces many rows.
      if (!checkedView && change.removedNodes.length) {
        checkedView = true;
        checkView?.();
      }
      // Virtualized navigation rows and Prism overlay nodes never contain a conversation surface.
      if (change.target.closest?.(sidebarSurface + ',#codex-prism-home-studio-seat,#codex-prism-mascot-host,.cp-atmosphere,.cp-glass-light,.cp-task-flow')) continue;
      // Cached pages reconcile when activated. Their background task traffic
      // must not run the foreground layout or approval checks.
      if (change.attributeName !== 'data-app-shell-active-page' &&
          change.target.closest?.('[data-app-shell-active-page="false"]')) continue;
      // One reconciliation after a burst of recycled turns. Don't walk each
      // newly added subtree for markers that cannot be painted mid-scroll.
      if (activity.scrolled && change.type === 'childList' && session.composer?.isConnected &&
          change.target.closest?.('[data-app-action-timeline-scroll]') &&
          !session.composer.contains(change.target) && !change.target.closest('[data-thread-scroll-footer]')) {
        session.pendingScan = scene.rimDirty = true;
        if (!session.taskTimer && tasks.affectsTask(change)) scheduleTaskScan();
        if (config.longChat && !change.target.closest('[data-turn-transcript]')) historyWindow.dirty();
        continue;
      }
      if (change.type === 'attributes') {
        if (!details && taskDetailAttrs.includes(change.attributeName)) continue;
        if (['data-content-search-turn-key', 'data-turn-id', 'data-app-shell-active-page'].includes(change.attributeName)) {
          reconcileTurn();
        }
        if (change.attributeName === 'data-app-shell-workspace-layout' || change.attributeName === 'data-composer-surface-variant' ||
            change.attributeName === 'data-composer-layout' || change.attributeName === 'data-composer-rows') {
          scheduleScan();
          continue;
        }
        if(change.attributeName==='data-app-shell-active-page'){
          endScroll();
          historyWindow.dirty();
          dock?.schedulePosition();
          if (typeof syncDiffContainers === 'function') syncDiffContainers(change.target);
        }
        // The last layout pass can predate a task started during auto-scroll.
        // Follow that task even when a reused button leaves the control set.
        if (change.attributeName !== 'aria-label' || (details && tasks.active && change.target.closest('[data-turn-summary-slot],[data-turn-disclosure-button]')) || (session.composer?.contains(change.target) &&
            (change.target.matches(taskControls) || (tasks.active && change.target.matches('button'))))) scheduleTaskScan();
        continue;
      }
      if ([...change.removedNodes].some(node => observed.has(node) && node.matches(railSel + ',[data-user-message-bubble]'))) scheduleScan();
      if (change.removedNodes.length && change.target.hasAttribute?.('data-app-action-timeline-scroll') &&
          [...change.removedNodes].some(node=>node.matches?.('[data-thread-scroll-container]'))) scheduleScan();
      if(config.longChat && session.pane && change.removedNodes.length && !change.target.closest?.('[data-turn-transcript],'+composerSel)) {
        for(const node of change.removedNodes) if(node.nodeType===1 &&
            containsMarker(node,'[data-turn-transcript]')) {
          historyWindow.dirty();scheduleScan();break;
        }
      }
      if (session.streaming) {
        const captionChanged = details && change.target.closest?.('[data-activity-text-slot]');
        const markerRemoved = change.removedNodes.length && [...change.removedNodes].some(node =>
          node.nodeType === 1 && (node.matches(taskApproval) || (details && node.matches(taskDetails))));
        if (captionChanged || markerRemoved) scheduleTaskScan();
      }
      if (session.composer && (!session.composer.isConnected || (session.composer.contains(change.target) &&
          [...change.removedNodes].some(node=>node.nodeType===1 && containsMarker(node,taskControls))))) scheduleTaskScan();
      if (session.awaitingComposer && change.addedNodes.length && change.target.closest?.(composerSel)) scheduleScan();
      for (const el of change.addedNodes) {
        if (el.nodeType !== 1 || el.matches('canvas,.cp-smooth-caret,.cp-atmosphere,.cp-row-orbit,.cp-sidebar-glide-pill,.cp-liftoff-veil,#codex-prism-mascot-host,#codex-prism-vial-host,#codex-prism-home-studio-seat,.cp-mini-vial,.cp-pulse-bar') || el.closest('#codex-prism-mascot-host,#codex-prism-vial-host,#codex-prism-home-studio-seat,.cp-pulse-bar')) continue;
        onDomAdded?.(el);
        if (typeof syncDiffContainers === 'function' && containsMarker(el,'diffs-container,[data-search-panel]')) {
          syncDiffContainers(el);
        }
        if (containsMarker(el,watchFor)) {
          if (!checkedTurn && (el.matches(TURN_KEY_SEL) || (el.firstElementChild && !session.composer?.contains(el) && el.querySelector(TURN_KEY_SEL)))) reconcileTurn();
          if (containsMarker(el,titlebarSel)) dock?.schedulePosition();
          if(config.longChat && containsMarker(el,'[data-turn-transcript]'))historyWindow.dirty();
          if(containsMarker(el,bubbleMarkers) || containsMarker(el,taskApproval)) scene.rimDirty=true;
          if(activity.scrolled && (session.composer?.contains(el) || tasks.affectsTask(change)))scheduleTaskScan();else scheduleScan();
        }
        if (moving() && !config.reduceCodexMotion && !paused() && session.streaming && count < 4 && el.matches(liveBlock) && session.pane?.contains(el) && !el.closest('[data-app-shell-active-page="false"]')) {
          animate(el,[{opacity:.35,translate:'0 3px'},{opacity:1,translate:'0 0'}],
            { duration:motion()==='ultra'?300:190, delay:count++ * 22, easing:'cubic-bezier(.22,1,.36,1)' });
          wake(480);
        }
      }
    }
  });
  const observe=()=>observer.observe(host, {childList:true,subtree:true,attributes:true,
    attributeFilter:['data-app-action-sidebar-thread-selected','data-app-shell-active-page','data-rail-home-surface','aria-label','data-composer-surface-variant','data-composer-placement','data-composer-layout','data-composer-rows','data-composer-rail-placement','data-stop-response','data-turn-status',
      'data-app-shell-workspace-layout','data-final-response','data-turn-error','data-response-error',...taskDetailAttrs,
      'data-approval-pending','data-approval-request','data-approval-prompt','data-content-search-turn-key','data-turn-id']});
  return { observer, observe };
}
