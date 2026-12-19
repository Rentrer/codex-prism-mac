/* Codex Prism · GPL-3.0-only */
function bindTaskInteraction(task, view, drawer, {
  watchModel, renderDetails, dropIsland, scheduleFade, scheduleReturnCleanup,
}) {
  let hoverTimer = 0, leaveTimer = 0;
  listen(doc, 'keydown', (e) => {
    if (e.key === 'Escape' && drawer.expanded && !e.isComposing && (drawer.pinned || drawer.hovered || view.chip?.contains(e.target))) {
      if (view.chip.contains(e.target)) view.ui.row.focus?.({ preventScroll: true });
      closeDrawer();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && view.box?.contains(e.target)) view.sendIntent = performance.now();
  }, { capture: true });
  listen(doc, 'click', (e) => {
    if (view.box?.contains(e.target) && e.target.closest?.('button:is([type=submit],[aria-label^="发送"],[aria-label^="Send" i])')) view.sendIntent = performance.now();
  }, { capture: true });

  function setExpanded(next) {
    if (!view.chip) return;
    const changed = drawer.expanded !== next;
    if (changed && next) renderDetails();
    drawer.expanded = next;
    if (changed) watchModel();
    setAttr(view.chip, 'data-expanded', next ? '1' : null);
    setAttr(view.chip, 'data-pinned', drawer.pinned ? '1' : null);
    setAttr(view.ui.row, 'aria-expanded', String(next));
    setAttr(view.ui.row, 'aria-pressed', String(drawer.pinned));
    setAttr(view.ui.drawer, 'inert', next ? null : '');
    view.ui.row.title = drawer.pinned ? text('取消固定', 'Unpin') : text('点击固定详情', 'Pin details');
    if (!next) view.ui.inner.scrollTop = 0;
  }

  function holdDrawer() {
    clearTimeout(hoverTimer); clearTimeout(leaveTimer);
    clearTimeout(view.expiry); clearTimeout(task.returnHoldTimer);
    if (view.fading) { view.enter?.cancel(); view.fading = false; }
  }

  function closeDrawer() {
    holdDrawer();
    // An explicit close releases the hover hold until the next pointerenter.
    drawer.hovered = drawer.pinned = false;
    setExpanded(false);
    if (task.live.phase === 'idle' && !task.demo && !task.pendingReturn?.shown) dropIsland();
    else if (task.pendingReturn?.shown) {
      scheduleFade(task.pendingReturn.state.phase, 2200);
      scheduleReturnCleanup(2450);
    } else if (task.live.phase !== 'working') scheduleFade(task.live.phase);
  }

  let fileDragDepth = 0;
  const endFileDrag = () => { fileDragDepth = 0; };
  listen(win, 'dragenter', ev => {
    if (!ev.dataTransfer?.types?.includes('Files')) return;
    fileDragDepth++;
    if (!view.chip || drawer.pinned || !drawer.hovered) return;
    closeDrawer();
  }, {capture:true, passive:true});
  listen(win, 'dragleave', ev => {
    if (!ev.relatedTarget) endFileDrag();
    else if (fileDragDepth) fileDragDepth--;
  }, {capture:true, passive:true});
  for (const event of ['drop','dragend','blur']) listen(win, event, endFileDrag, {capture:true, passive:true});

  function bindRow(row) {
    setExpanded(false);
    row.addEventListener('click', ev => {
      ev.stopPropagation();
      if (drawer.pinned) closeDrawer();
      else { holdDrawer(); drawer.pinned = true; setExpanded(true); }
    });
    const beginHover = ev => {
      if (fileDragDepth || ev?.buttons || ev?.pointerType === 'touch') return;
      drawer.hovered = true;
      holdDrawer();
      if (!drawer.expanded) hoverTimer = setTimeout(() => {
        if (!fileDragDepth && drawer.hovered && view.chip) setExpanded(true);
      }, 170);
    };
    view.chip.addEventListener('pointerenter', beginHover);
    // Native file drags suppress pointer motion. A cancelled drag can miss its final leave.
    view.chip.addEventListener('pointermove', ev => {
      if (!fileDragDepth || !ev.isTrusted || ev.buttons || ev.pointerType !== 'mouse') return;
      endFileDrag();
      beginHover(ev);
    }, {passive:true});
    view.chip.addEventListener('pointerleave', () => {
      drawer.hovered = false;
      clearTimeout(hoverTimer); clearTimeout(leaveTimer);
      if (!drawer.pinned) leaveTimer = setTimeout(() => {
        if (!drawer.hovered && !drawer.pinned && view.chip) closeDrawer();
      }, 230);
    });
  }

  function reset() {
    clearTimeout(hoverTimer); hoverTimer = 0;
    clearTimeout(leaveTimer); leaveTimer = 0;
    drawer.hovered = drawer.expanded = drawer.pinned = false;
  }
  return { bindRow, reset };
}
