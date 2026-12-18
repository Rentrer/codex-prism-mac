/* Codex Prism · GPL-3.0-only
 * Dynamic Task Island & Perimeter Flow — main-pane centered below titlebar,
 * live mcp-notification stream awareness (thinking / generating tok/s / delta),
 * multi-session/multi-window task clock sync, smooth width morphing + hover detail drawer,
 * and long-task return hold.
 * Strictly passive: never reads message text or clicks host business controls. */
function mountTaskFeedback(currentThread = () => '', isAway = () => false, usage = createUsageStream()) {
  const LONG_TASK_MS = 20_000;
  const task = createTaskState();
  // A send can replace the home composer before the first task starts.
  const view = { sendIntent:-Infinity, box:null, pane:null, turn:null, chip: null, ui: null, clock: null, enter: null, expiry: 0, fading: false };
  const drawer = { hovered: false, expanded: false, pinned: false };
  const animateIsland = () => moving() && !doc.hidden && !config.performanceMode;
  function resetTelemetry() {
    task.telemetryTaskStartAt = 0;
    task.telemetryProgress = { calls: null, context: null };
  }

  // A host-reported start can predate the local monotonic clock's origin.
  const elapsedSince = at => Number.isFinite(at) ? Math.max(0, taskNow() - at) : 0;
  const finishedElapsed = () => task.demo ? elapsedSince(task.started) : task.finalDuration ?? 0;
  const terminal = phase => phase === 'done' || phase === 'error' || phase === 'stopped';

  function setStart(at) {
    if (task.started === at) return;
    task.started = at;
    if (view.clock) tick();
  }
  const isActive = (record) => record === task.timing && task.live.phase === 'working';
  const clocks = mountTaskClocks(usage, isActive, (record) => {
    if (!task.demo && isActive(record)) setStart(record.at);
  }, () => {
    if (view.chip && !doc.hidden && !task.demo && task.live.phase === 'working') updateIsland(task.live);
  });

  const resetStream = () => { task.stream = null; };
  function activeScope(target = view.box) {
    const selected = clocks.getSelectedScope(target);
    const active = currentThread(target);
    if (!active) return selected || task.timing?.scope;
    const id = active.toLowerCase();
    if (id.includes(':')) return active;
    return selected?.endsWith(':' + id) ? selected : task.timing?.scope?.endsWith(':' + id) ? task.timing.scope : '';
  }
  function matchesThread(thread, target = view.box) {
    const scope = activeScope(target);
    if (scope) return scope === thread.scope;
    const active = currentThread(target);
    if (active) return active.toLowerCase() === thread.id;
    // A missing sidebar is not a switch. Keep counting other starts in clocks.
    return !task.stream || task.stream.finished || task.stream.thread.scope === thread.scope;
  }
  function resolveKind(state) {
    const { phase, activity = 'working' } = state;
    if (phase !== 'working') return phase;
    if (activity && activity !== 'working') return activity;
    if (task.stream?.stage === 'thinking') return 'thinking';
    if (task.stream?.stage === 'generating') return 'generating';
    return 'working';
  }

  function refreshStreamStage(previous) {
    if (task.detached || task.live.phase !== 'working' || doc.hidden || task.demo) return;
    if (view.chip) updateIsland(task.live);
    const kind = resolveKind(task.live);
    if (config.petWorkbench && config.mascot.enabled && kind !== previous) {
      mascot.apply(view.box, task.live.phase, kind);
    }
  }

  const syncClockFromLive = createTaskTimeSync(task, view, clocks);
  const { stopFlow, sweep, setEffort } = createComposerFlow(view, currentThread, isAway);
  const { syncRatePolicy } = createTaskStream(task, view, {
    usage, clocks, currentThread, activeScope, matchesThread, setStart, resetTelemetry,
    finishSuspended: phase => lifecycle.finishSuspended(phase), refreshStreamStage, resolveKind, animateIsland,
  });
  const { dropIsland, updateIsland, tick, refreshClock, rebind } = createIslandView(task, view, drawer, {
    clocks, activeScope, resolveKind, animateIsland, elapsedSince, finishedElapsed, syncClockFromLive,
    scheduleReturnCleanup: delay => lifecycle.scheduleReturnCleanup(delay),
    onDrop: () => lifecycle.cancelReturnHold(), LONG_TASK_MS,
  });
  const lifecycle = createTaskLifecycle(task, view, drawer, {
    usage, clocks, activeScope, currentThread, matchesThread, setStart, resetTelemetry, resetStream,
    elapsedSince, finishedElapsed, terminal, syncClockFromLive, resolveKind, sweep, stopFlow,
    updateIsland, dropIsland, rebind, syncRatePolicy, LONG_TASK_MS,
  });
  const { apply, preview, suspend } = lifecycle;
  function clear() {
    lifecycle.clear();
    usage.clear();
  }

  function setTelemetry(payload, prepared = usage.prepareSession(payload?.session)) {
    const sess = payload?.session;
    const visibleId = task.detached ? task.threadId : currentThread();
    const owner = task.detached ? task.scope : task.stream?.thread.scope || task.timing?.scope;
    const active = taskIdentity(visibleId || owner || (!task.detached && clocks.getSelectedScope(view.box)));
    const incoming = prepared.owner;
    // Legacy anonymous timing samples are scoped to this window. A named
    // sample must still match the live owner during a sidebar remount.
    if (incoming && active && incoming.id !== active.id) return;
    if (incoming && (sess.hostId || sess.threadId.includes(':')) &&
        owner?.endsWith(':' + incoming.id) && owner !== incoming.scope) return;
    const valid = Boolean(sess && sess.matchedExact !== false && (incoming || (!visibleId && !sess.threadId)));
    if (valid && !prepared.accepted) return;
    setEffort(valid ? { threadId: sess.threadId, effort: sess.effort } : null);
    const ts = valid ? Number(sess.activeTaskStartedAt || 0) : 0;
    if (ts > 0 && task.stream?.previousStart === ts) return;
    task.telemetryTaskStartAt = Number.isFinite(ts) && ts > 0 ? ts : 0;
    task.telemetryProgress = valid
      ? {
          calls: Number.isSafeInteger(sess.turnSteps) && sess.turnSteps >= 0 ? sess.turnSteps : null,
          context: sess.compacted ? null : contextPercent(sess.lastUsage?.totalTokens, sess.contextWindow),
        }
      : { calls: null, context: null };
    if (!task.detached && !doc.hidden && !task.demo && task.live.phase === 'working' && task.telemetryTaskStartAt > 0) {
      syncClockFromLive(false);
      refreshClock();
    }
    if (!task.demo && task.live.phase !== 'idle' && view.chip && !doc.hidden) {
      updateIsland(task.live);
    }
  }

  return { apply, preview, clear, stopFlow, suspend, setTelemetry };
}
