/* Codex Prism · GPL-3.0-only */
function planCounts(plan) {
  // Only count status enums. Do not inspect step text or explanation.
  if (!Array.isArray(plan) || !plan.length) return null;
  let done = 0;
  for (const item of plan) {
    const status = item?.status;
    if (status === 'completed') done++;
    else if (status !== 'pending' && status !== 'inProgress' && status !== 'in_progress') return null;
  }
  return { done, total: plan.length };
}

// One numeric accumulator per owner and turn. UI nodes and waveform history
// belong to the views. The cumulative host output counter spans turns.
function newUsageMetrics(thread, key, started, previous) {
  const now = globalThis.performance?.now() ?? Date.now();
  const base = previous?.baseOut != null ? previous.lastOut : null;
  return {
    threadId:thread.id, scope:thread.scope, turnId:key,
    startedWall:started ? Date.now() : null, turnStartedAt:started ? now : null,
    stage:started ? 'thinking' : 'working', ttftSeconds:null,
    lastUsage:null, totalUsage:previous?.totalUsage ?? null, receivedAt:0, totalReceivedAt:previous?.totalReceivedAt ?? 0,
    contextWindow:previous?.contextWindow ?? null, context:null,
    cacheHitRate:null, avgCacheRate:previous?.avgCacheRate ?? null,
    baseOut:base, lastOut:base ?? 0, lastReason:previous?.lastReason ?? 0, turnOut:null,
    lastSampleOut:base ?? 0, lastSampleAt:now, speed:null, rateTimer:0,
  };
}

function resetUsageRate(m) {
  if (m.rateTimer) clearTimeout(m.rateTimer);
  m.rateTimer = 0;
  m.speed = null;
  m.lastSampleAt = performance.now();
  m.lastSampleOut = m.lastOut;
}

function updateUsageMetrics(m, last, total, limit, onExpiry) {
  const now = performance.now();
  const recent = normalizeStreamUsage(last);
  const cumulative = normalizeStreamUsage(total);
  if (Number.isSafeInteger(limit) && limit > 0) m.contextWindow = limit;
  if (recent) {
    m.lastUsage = recent;
    m.receivedAt = Date.now();
    m.cacheHitRate = calcCacheRate(recent);
    if (m.ttftSeconds == null && m.turnStartedAt != null && recent.outputTokens > 0 && !doc.hidden) {
      const dt = now - m.turnStartedAt;
      if (dt >= 150 && dt <= 180000) m.ttftSeconds = Math.round(dt / 10) / 100;
    }
  }
  if (cumulative) {
    m.totalUsage = cumulative;
    m.totalReceivedAt = recent ? m.receivedAt : Date.now();
    m.avgCacheRate = calcCacheRate(cumulative);
  }
  m.context = contextPercent(m.lastUsage?.totalTokens, m.contextWindow);
  const out = total?.outputTokens;
  if (out == null) return false;
  const reason = total.reasoningTokens;
  if (m.baseOut === null) {
    // A late attachment cannot attribute historical output to the current turn.
    const first = m.startedWall && last?.outputTokens > 0 && last.outputTokens <= out ? last.outputTokens : 0;
    m.baseOut = m.lastOut = m.lastSampleOut = out - first;
    m.lastReason = reason - Math.min(first, last?.reasoningTokens ?? 0, reason);
    if (!first) m.lastSampleAt = now;
  }
  const delta = out - m.lastOut, reasoning = reason - m.lastReason;
  if (reasoning > 0 && reasoning >= delta) m.stage = 'thinking';
  else if (delta > 0) m.stage = 'generating';
  m.lastOut = Math.max(m.lastOut, out);
  m.lastReason = Math.max(m.lastReason, reason);
  m.turnOut = m.lastOut - m.baseOut;
  if (doc.hidden || m.paused) {
    m.lastSampleOut = m.lastOut;
    m.lastSampleAt = now;
    return false;
  }
  const dt = now - m.lastSampleAt;
  if (dt < 180 || out <= m.lastSampleOut) return false;
  const inst = (out - m.lastSampleOut) * 1000 / dt;
  m.lastSampleAt = now;
  m.lastSampleOut = out;
  if (inst > 600) return false;
  m.speed = m.speed > 0 ? m.speed * .55 + inst * .45 : inst;
  if (m.rateTimer) clearTimeout(m.rateTimer);
  m.rateTimer = setTimeout(() => {
    resetUsageRate(m);
    if (!disposed && !doc.hidden) onExpiry(m);
  }, 3000);
  m.rateTimer?.unref?.();
  return true;
}

function invalidateUsageContext(m) {
  if (!m) return;
  m.context = m.lastUsage = m.cacheHitRate = null;
  m.totalUsage = m.avgCacheRate = null;
  m.receivedAt = m.totalReceivedAt = 0;
}
