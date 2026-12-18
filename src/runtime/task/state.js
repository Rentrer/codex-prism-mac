/* Codex Prism · GPL-3.0-only */
// Only identifiers, counters and task state survive loss of a renderer.
function createTaskState() {
  return {
    live: { phase:'idle' }, lastPhase:'idle', demo:null,
    started:null, finalDuration:null, timing:null, stream:null,
    detached:false, scope:'', threadId:'', pendingReturn:null,
    returnHoldTimer:0, returnPulse:false, telemetryTaskStartAt:0,
    telemetryProgress:{ calls:null, context:null },
  };
}

function resetTask(task) {
  Object.assign(task, createTaskState());
}

function taskOwnerMatches(task, thread) {
  const scope = task.stream?.thread.scope || task.scope;
  return scope ? scope === thread.scope : task.threadId && task.threadId === thread.id;
}

function finishDetachedTask(task, phase, clocks, elapsedSince) {
  if (task.live.phase !== 'working') return;
  task.finalDuration ??= elapsedSince(task.started);
  task.live = { phase };
  task.lastPhase = phase;
  if (phase === 'done' || phase === 'error') {
    task.pendingReturn = { state:task.live, durationMs:task.finalDuration, shown:false };
  }
  if (task.stream) task.stream.finished = true;
  const record = task.stream && clocks.peek(task.stream.thread.scope, task.stream.turnKey);
  clocks.finish(record || task.timing);
  task.timing = null;
}
