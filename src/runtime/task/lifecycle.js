/* Codex Prism · GPL-3.0-only */
function createTaskLifecycle(task, view, drawer, {
  usage, clocks, activeScope, currentThread, matchesThread, setStart, resetTelemetry, resetStream,
  elapsedSince, finishedElapsed, terminal, syncClockFromLive, resolveKind, sweep, stopFlow,
  updateIsland, dropIsland, rebind, syncRatePolicy, LONG_TASK_MS,
}) {
  function finishSuspended(phase) {
    finishDetachedTask(task, phase, clocks, elapsedSince);
  }

  function cancelReturnHold() {
    clearTimeout(task.returnHoldTimer);
    task.returnHoldTimer = 0;
    task.returnPulse = false;
  }

  function scheduleReturnCleanup(delayMs = 4500) {
    clearTimeout(task.returnHoldTimer);
    task.returnHoldTimer = setTimeout(() => {
      task.returnHoldTimer = 0;
      if (drawer.hovered || drawer.expanded) return;
      task.pendingReturn = null;
      task.returnPulse = false;
      if (task.live.phase === 'idle') dropIsland();
    }, delayMs);
  }

  function triggerPendingReturn() {
    if (!task.pendingReturn || task.pendingReturn.shown || doc.hidden || disposed || !config.enabled || !config.taskIsland || !view.pane?.isConnected) return;
    if (task.live.phase === 'working') { task.pendingReturn = null; return; }
    task.pendingReturn.shown = true;
    task.returnPulse = true;
    updateIsland(task.pendingReturn.state, { returnHold: true });
    scheduleReturnCleanup(4500);
  }

  listen(win, 'focus', triggerPendingReturn);
  listen(doc, 'visibilitychange', () => {
    if (!doc.hidden) triggerPendingReturn();
  });

  function paint(state, trigger = false) {
    if (!view.box || !view.pane) return;
    const phase = state.phase;
    if (phase !== task.lastPhase || trigger) {
      if (phase === 'working') {
        task.pendingReturn = null;
        cancelReturnHold();
        if (task.demo) setStart(taskNow());
        if (trigger) sweep();
      } else if ((phase === 'done' || phase === 'error') && task.lastPhase === 'working') {
        if (phase === 'done') sweep(true);
        else stopFlow();
        const dur = finishedElapsed();
        const away = doc.hidden || (typeof doc.hasFocus === 'function' && !doc.hasFocus());
        if (!task.demo && (away || dur >= LONG_TASK_MS)) {
          task.pendingReturn = { state: { ...state }, durationMs: dur, shown: !away };
          if (!away) {
            task.returnPulse = true;
            scheduleReturnCleanup(4500);
          }
        }
      } else {
        stopFlow();
      }
      task.lastPhase = phase;
    }
    if (!config.taskFlow || !moving()) stopFlow();
    mascot.apply(view.box, phase, resolveKind(state), !!task.demo);
    if (phase === 'idle' && task.pendingReturn?.shown && !doc.hidden) {
      updateIsland(task.pendingReturn.state, { returnHold: true });
    } else {
      updateIsland(state);
    }
  }

  let demoTimer;
  function endDemo() {
    if (task.demo) { task.lastPhase = task.live.phase; task.started = task.timing?.at ?? null; dropIsland(); stopFlow(); }
    clearTimeout(demoTimer); task.demo = null;
  }

  function unmountView() {
    endDemo();
    dropIsland();
    stopFlow();
    view.turn = view.pane = view.box = null;
  }

  function clear() {
    unmountView();
    resetTask(task);
    if (disposed || !config.enabled) clocks.clear();
  }

  function suspend() {
    if (task.detached) return;
    if (!config.enabled || !config.taskIsland) { clear(); return; }
    unmountView();
    task.detached = true;
    // An already displayed return has no remaining presentation to resume.
    if (task.pendingReturn?.shown) task.pendingReturn = null;
    if (task.stream) task.stream.samples.length = 0;
    syncRatePolicy();
  }

  function apply(target, main, input) {
    const { turn:node, ...state } = input;
    const turn = taskTurnKey(node);
    if (!config.enabled || !config.taskIsland) clocks.clear();
    if (!config.enabled) { clear(); return; }
    if ((doc.hidden && task.detached) || !target || !main) {
      suspend();
      const key = task.stream?.turnKey || task.timing?.id;
      if (task.detached && terminal(state.phase) && (!turn || turn === key)) finishSuspended(state.phase);
      if (!doc.hidden) mascot.apply(null, 'idle');
      return;
    }
    const waking = task.detached;
    if (task.stream?.thread.provisional && (!turn || turn === task.stream.turnKey)) {
      usage.confirmOwner(rowIdentity(selectedThreadRow(target)), task.stream.turnKey);
    }
    const id = currentThread(target)?.toLowerCase() || '';
    const scope = activeScope(target) || '';
    const key = task.stream?.turnKey || task.timing?.id;
    // An accepted start can precede the layout scan. Use the same owner
    // for both comparisons, never the new stream's scope with the old DOM ID.
    const previousScope = task.stream?.thread.scope || task.scope;
    const previousId = task.stream?.thread.id || task.threadId;
    const switched = (scope && previousScope && scope !== previousScope) ||
      (id && previousId && id !== previousId);
    const viewChanged = (scope && task.scope && scope !== task.scope) ||
      (id && task.threadId && id !== task.threadId);
    const same = view.box === target && view.pane === main;
    if (switched || (waking && turn && key && turn !== key && turn !== task.stream?.previousTurn)) {
      clear();
    } else if (viewChanged && task.stream && !waking) {
      // Drop the old chat's pin, timers and completion hold, keeping the
      // already accepted stream for the newly selected chat.
      unmountView();
      task.pendingReturn = null;
    } else if (waking) {
      task.detached = false;
      if (terminal(state.phase)) {
        task.finalDuration ??= elapsedSince(task.started);
        task.pendingReturn = null;
        task.lastPhase = state.phase;
        if (task.stream) task.stream.finished = true;
      }
    } else if (!same && view.box) {
      const continuing = state.phase === 'working' && task.live.phase === 'working' &&
        (turn ? turn === key : node && node === view.turn) &&
        (!task.stream || matchesThread(task.stream.thread, target));
      if (!continuing) clear();
      else {
        stopFlow();
        const previousPane = view.pane;
        view.box = target;
        view.pane = main;
        rebind(previousPane);
      }
    }
    view.box = target;
    view.pane = main;
    task.scope = scope || task.stream?.thread.scope || task.scope;
    task.threadId = id || task.stream?.thread.id || task.threadId;
    if (state.phase !== task.live.phase || !config.enabled) endDemo();
    const began = task.live.phase !== 'working' && state.phase === 'working';
    const start = began && !waking && (same || performance.now() - view.sendIntent < 2800);
    if (began) view.sendIntent = -Infinity;
    if (state.phase === 'working') {
      task.finalDuration = null;
      const waiting = task.timing && task.stream?.previousTurn && turn === task.stream.previousTurn && matchesThread(task.stream.thread);
      const next = waiting ? task.timing : clocks.resolve(view.box, node, began ? null : task.timing);
      if (task.stream && turn === task.stream.turnKey) task.stream.previousTurn = null;
      const changed = next !== task.timing;
      task.timing = next;
      if (task.stream && ((next.id && task.stream.turnKey !== next.id) ||
          !matchesThread(task.stream.thread) || (began && task.stream.finished))) {
        resetStream();
        resetTelemetry();
      }
      if (!task.demo) {
        setStart(next.at);
        if (changed || began) syncClockFromLive(true, node);
      }
    } else if (task.live.phase === 'working') {
      if (task.stream) task.stream.finished = true;
      if (state.phase !== 'idle') clocks.finish(task.timing, view.turn);
    }
    if (terminal(state.phase)) task.finalDuration ??= elapsedSince(task.started);
    view.turn = node;
    task.live = state;
    if (waking && state.phase === 'idle') triggerPendingReturn();
    syncRatePolicy();
    paint(task.demo || task.live, start);
    // Only a confirmed transition should trigger weather, independent of pet reactions.
    if (start && !task.demo) mascot.sendWeather?.();
  }

  function preview(activity) {
    if (!view.box || !config.enabled || doc.hidden) return false;
    endDemo(); stopFlow();
    task.demo = { phase: 'working', activity };
    paint(task.demo, true);
    demoTimer = setTimeout(() => {
      task.demo = { phase: 'done' };
      paint(task.demo);
      demoTimer = setTimeout(() => {
        endDemo(); paint(task.live);
      }, 1400);
    }, 2900);
    return true;
  }

  return { apply, preview, suspend, clear, finishSuspended, scheduleReturnCleanup, cancelReturnHold };
}
