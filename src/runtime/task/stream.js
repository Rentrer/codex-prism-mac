/* Codex Prism · GPL-3.0-only */
function createTaskStream(task, view, {
  usage, clocks, currentThread, activeScope, matchesThread, setStart, resetTelemetry,
  finishSuspended, refreshStreamStage, resolveKind, animateIsland,
}) {
  function newStream(thread, turnKey, metrics) {
    return { thread, turnKey, metrics, stage:metrics?.stage, plan:null, samples:[] };
  }

  function bindMetrics(metrics) {
    const stream = task.stream;
    const changed = stream.metrics !== metrics;
    stream.metrics = metrics;
    stream.stage = metrics.stage;
    if (changed) syncRatePolicy();
  }

  function syncRatePolicy() {
    const data = task.stream;
    if (!data) return;
    const approval = task.live.activity === 'approval';
    if (approval || !animateIsland()) data.samples.length = 0;
    usage.setPaused(data.metrics, approval || task.detached);
  }

  usage.onRateChange(metrics => {
    if (task.stream?.metrics === metrics) refreshStreamStage(resolveKind(task.live));
  });

  usage.onOwnerChange((from, thread, key) => {
    if (task.stream?.thread.scope === from && task.stream.turnKey === key) task.stream.thread = thread;
    if (task.scope === from && task.stream?.turnKey === key) task.scope = thread.scope;
  });

  function onStreamMessage({method,thread,key,compact,metrics,sampled,plan,status}) {
    if (method === 'thread/status/changed') return;
    if (doc.hidden && (!task.detached || !config.taskIsland)) return;
    if (!config.taskIsland && !(config.petWorkbench && config.mascot.enabled)) return;
    if (compact) {
      if (task.stream ? task.stream.thread.scope !== thread.scope :
          task.detached ? !taskOwnerMatches(task, thread) : !matchesThread(thread)) return;
      task.telemetryProgress.context = null;
      refreshStreamStage(resolveKind(task.live));
      return;
    }
    const previous = resolveKind(task.live);
    if (task.detached) {
      // No sidebar, transcript or composer queries during sleep.
      const currentKey = task.stream?.turnKey || task.timing?.id;
      const owner = taskOwnerMatches(task, thread) || (!task.scope && !task.threadId && key === currentKey);
      if (!owner || (method !== 'turn/started' && currentKey && key !== currentKey)) return;
      if (method === 'turn/completed') {
        const phase = status === 'completed' ? 'done' : status === 'failed' ? 'error' : 'stopped';
        if (currentKey === key && ['completed','failed','interrupted'].includes(status)) finishSuspended(phase);
        return;
      }
    } else if (method === 'turn/completed' || !matchesThread(thread)) return;
    const sameThread = task.stream?.thread.scope === thread.scope;
    const sameTurn = sameThread && task.stream.turnKey === key;
    if (method === 'turn/started') {
      if (sameTurn) {
        // A plan may already own the turn, without an accumulator yet.
        if (task.stream.metrics !== metrics) {
          bindMetrics(metrics);
          refreshStreamStage(previous);
        }
        return;
      }
      // The transcript may still show the last visible turn when we wake.
      const previousTurn = task.detached
        ? task.stream?.previousTurn || task.timing?.id || task.stream?.turnKey
        : task.timing?.id !== key ? task.timing?.id : null;
      if (task.detached) {
        task.scope = thread.scope;
        task.threadId = thread.id;
        task.timing = clocks.peek(thread.scope, key);
        task.started = task.timing?.at ?? taskNow();
        task.live = {phase:'working'};
        task.finalDuration = null;
        task.pendingReturn = null;
      } else if (!sameThread && !activeScope() && !currentThread() && task.timing?.id && task.timing.id !== key) return;
      const nextTurn = !!task.stream || !!previousTurn;
      task.stream = newStream(thread, key, metrics);
      if (nextTurn) {
        task.stream.previousTurn = previousTurn;
        task.stream.previousStart = task.telemetryTaskStartAt;
        resetTelemetry();
        if (!task.detached && task.live.phase === 'working' && task.timing?.id !== key) {
          // The notification can lead the transcript by several layout passes.
          if (task.timing?.scope === thread.scope && !task.timing.running) clocks.finish(task.timing, view.turn);
          task.timing = clocks.peek(thread.scope, key) || { id:key, scope:thread.scope, at:taskNow() };
          if (!task.demo) setStart(task.timing.at);
        }
      }
      syncRatePolicy();
      refreshStreamStage(previous);
      return;
    }
    // Late events must never replace the current turn. A mounted transcript can
    // also identify the turn when Prism was loaded after its start notification.
    if (!sameTurn && task.timing?.id && task.timing.id !== key) return;
    if (!sameTurn && task.stream) return;
    if (method === 'turn/plan/updated') {
      if (!config.taskIsland || task.demo || (!sameTurn && task.timing?.id !== key)) return;
      task.stream ??= newStream(thread, key, metrics);
      task.stream.plan = plan;
      refreshStreamStage(previous);
      return;
    }
    task.stream ??= newStream(thread, key, null);
    bindMetrics(metrics);
    if (sampled && !metrics.paused && !task.detached && animateIsland() && config.taskIsland) {
      task.stream.samples.push(metrics.speed);
      if (task.stream.samples.length > 16) task.stream.samples.shift();
    }
    refreshStreamStage(previous);
  }

  usage.subscribe(onStreamMessage);
  return { syncRatePolicy };
}
