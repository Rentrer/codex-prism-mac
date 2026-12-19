/* Codex Prism · GPL-3.0-only */
import { safeInt, safeFloat } from './utils.mjs';

const TOOL_CALL_TYPES = new Set(['function_call', 'custom_tool_call', 'web_search_call', 'mcp_tool_call']);

const projectDirectory = Symbol('private project directory');
function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const inputTokens = safeInt(raw.input_tokens);
  const cachedInputTokens = raw.cached_input_tokens == null ? null : safeInt(raw.cached_input_tokens);
  const outputTokens = safeInt(raw.output_tokens) ?? 0;
  const reasoningTokens = safeInt(raw.reasoning_output_tokens) ?? 0;
  const totalTokens = safeInt(raw.total_tokens) ?? (inputTokens !== null ? inputTokens + outputTokens : null);
  if (inputTokens === null && totalTokens === null) return null;
  return {
    inputTokens: inputTokens ?? 0,
    cachedInputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens: totalTokens ?? 0,
  };
}

function normalizeRateWindow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const used = safeFloat(raw.used_percent);
  const windowMinutes = safeInt(raw.window_minutes);
  const resetsAtSec = safeInt(raw.resets_at);
  if (used === null) return null;
  const usedPercent = Math.min(100, Math.max(0, Math.round(used * 10) / 10));
  const remainingPercent = Math.min(100, Math.max(0, Math.round((100 - usedPercent) * 10) / 10));
  return {
    usedPercent,
    remainingPercent,
    windowMinutes: windowMinutes ?? 0,
    resetsAt: resetsAtSec ? resetsAtSec * 1000 : null,
  };
}

function normalizeRateLimits(raw, sampledAt) {
  if (!raw || typeof raw !== 'object') return null;
  const primary = normalizeRateWindow(raw.primary);
  const secondary = normalizeRateWindow(raw.secondary);
  if (!primary && !secondary) return null;
  const credits = raw.credits && typeof raw.credits === 'object'
    ? {
        hasCredits: Boolean(raw.credits.has_credits),
        unlimited: Boolean(raw.credits.unlimited),
        balance: raw.credits.balance != null ? String(raw.credits.balance) : '0',
      }
    : null;
  return {
    limitId: typeof raw.limit_id === 'string' ? raw.limit_id : 'codex',
    limitName: typeof raw.limit_name === 'string' ? raw.limit_name : null,
    planType: typeof raw.plan_type === 'string' ? raw.plan_type : '',
    primary,
    secondary,
    credits,
    sampledAt: sampledAt || null,
  };
}

// Extract only top-level scalar fields. Skip nested values, including replacement
// history, without deserializing them. State survives chunk and escape boundaries.
export function compactionHeader(chunks) {
  let depth = 0, quoted = false, escaped = false, field = '', type, timestamp, ordinal;
  function readField() {
    const match = /^\s*"(type|timestamp|ordinal)"\s*:\s*(?:"([\w:.+-]+)"|(\d+))\s*$/.exec(field);
    if (match?.[1] === 'type') type = match[2];
    if (match?.[1] === 'timestamp') timestamp = match[2];
    if (match?.[1] === 'ordinal' && match[3]) ordinal = Number(match[3]);
    field = '';
  }
  for (const chunk of typeof chunks === 'string' ? [chunks] : chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (!quoted) {
        if (c === '{' || c === '[') { depth++; continue; }
        if (c === '}' || c === ']') {
          if (--depth === 0) {
            readField();
            return type === 'compacted' ? {type,timestamp,ordinal} : null;
          }
          continue;
        }
        if (depth === 1 && c === ',') { readField(); continue; }
      }
      if (escaped) escaped = false;
      else if (quoted && c === '\\') escaped = true;
      else if (c === '"') quoted = !quoted;
      if (depth === 1 && field.length < 256) field += c;
    }
  }
  // An incomplete known compaction is still a barrier to earlier usage.
  return type === 'compacted' ? {type,timestamp,ordinal} : null;
}

// For content-bearing records only keep the small, flat rollout header.
// Unknown layouts are skipped rather than decoding a message to count it.
export function rolloutMetadata(line) {
  if (line.includes('"compacted"')) {
    const marker = compactionHeader(line);
    if (marker) return marker;
  }
  if (!line.includes('"response_item"') && !/"(?:user_message|task_complete|item_completed|agent_message)"/.test(line)) {
    return JSON.parse(line);
  }
  const split = line.search(/"payload"\s*:\s*\{/);
  if (split < 0) return null;
  const header = line.slice(0,split);
  const payload = line.slice(split,split+512);
  const type = header.match(/"type"\s*:\s*"(\w+)"/)?.[1];
  const kind = payload.match(/^"payload"\s*:\s*\{\s*"type"\s*:\s*"(\w+)"/)?.[1];
  const role = payload.match(/"role"\s*:\s*"(assistant|user)"/)?.[1];
  const timestamp = header.match(/"timestamp"\s*:\s*"([0-9T:.+Z-]+)"/)?.[1];
  const metadata = {type:kind,role};
  if (kind === 'item_completed') {
    metadata.itemType = payload.match(/"item"\s*:\s*\{\s*"type"\s*:\s*"(\w+)"/)?.[1];
  } else if (kind === 'task_complete') {
    // Codex appends timing after last_agent_message. Escaped keys in the
    // message cannot match a JSON member delimiter followed by a bare key.
    const tail = line.slice(-512);
    const ms = Number(tail.match(/,\s*"time_to_first_token_ms"\s*:\s*(\d+)\s*[,}]/)?.[1]);
    if (Number.isSafeInteger(ms)) metadata.time_to_first_token_ms = ms;
  }
  return {type,timestamp,payload:metadata};
}

// Both tail reads and deeper recovery visit events newest first. Keep only
// numeric anchors for this turn, regardless of the number of tool calls.
function turnTiming() {
  let start, first, last, previous, reported, total = 0;
  let ended = false, closed = false, oldest;
  function observe(payload, ts, output = 0) {
    if (closed) return;
    switch (payload.type) {
      case 'task_started':
        start = ts;
        closed = true;
        break;
      case 'task_complete':
      case 'turn_aborted':
        if (ended) { closed = true; break; }
        ended = true;
        reported = payload.time_to_first_token_ms;
        break;
      case 'token_count': {
        if (!ts || !output) break;
        const counter = payload.info?.total_token_usage?.output_tokens;
        // Descending scan. A replay belongs to the earliest occurrence of
        // this counter, and is never a second interval or extra output.
        if (oldest && Number.isSafeInteger(counter) && counter === oldest.counter) {
          oldest.ts = ts;
          first = ts;
          break;
        }
        const sample = {ts,output,counter};
        if (!last) last = sample;
        else previous ??= sample;
        if (oldest && Number.isSafeInteger(counter) && Number.isSafeInteger(oldest.counter) && oldest.counter > counter) {
          const delta = oldest.counter - counter;
          total += delta - oldest.output;
          oldest.output = delta;
        }
        oldest = sample;
        total += output;
        first = ts;
        break;
      }
      case 'item_completed':
        // Older logs omit the item type. Ignore typed echoes and tool events.
        if (ts && (!payload.itemType || ['AgentMessage','Reasoning'].includes(payload.itemType))) first = ts;
        break;
    }
  }
  function rate(tokens, elapsed, limit) {
    if (!(elapsed >= 250 && elapsed <= limit)) return null;
    const tps = tokens * 1000 / elapsed;
    return tps >= 0.5 && tps <= 600 ? Math.round(tps * 10) / 10 : null;
  }
  function metrics() {
    const delay = first - start;
    const measured = Number.isSafeInteger(reported) && reported >= 0;
    const ttftSeconds = measured ? Math.round(reported / 10) / 100 :
      start && delay >= 150 && delay <= 180000 ? Math.round(delay / 10) / 100 : null;
    return {
      latestTps: last ? rate(last.output, last.ts - (previous?.ts ?? start), 300000) : null,
      avgTps: last && start ? rate(total, last.ts - start, 600000) : null,
      ttftSeconds,
      ttftSource: ttftSeconds === null ? null : measured ? 'reported' : 'estimated',
    };
  }
  return {observe,metrics,get closed(){return closed;}};
}

// Numeric-only completed turns, oldest first. Never span a compaction or fork.
const HISTORY_SIZE = 8;
function recentTimings() {
  let turn = null, done = false;
  const points = [];
  function observe(payload,ts) {
    if (done || !payload) return;
    if (payload.type === 'task_complete') turn = turnTiming();
    if (payload.type === 'turn_aborted') turn = null;
    if (!turn) return;
    turn.observe(payload,ts,safeInt(payload.info?.last_token_usage?.output_tokens));
    if (payload.type === 'task_started') {
      const metrics = turn.metrics();
      if (metrics.latestTps || metrics.avgTps) points.unshift(metrics);
      turn = null;
      done = points.length >= HISTORY_SIZE;
    }
  }
  return {points,observe,get done(){return done;}};
}

export function parseRolloutTail(text) {
  const lines = String(text || '').split('\n');
  let compacted = false, beforeCompaction = false, compactedAt = 0;
  let tokenCount = null;
  let prevCacheRate = null;
  let rateLimits = null;
  let turnContext = null, directory;

  const timing = turnTiming();
  const history = recentTimings();
  let seenTaskStart = false;
  let seenTaskEnd = false;
  let activeTaskStartedAt = 0;
  let turns = 0;
  let turnSteps = 0;
  let totalSteps = 0;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    if (line.includes('"compacted"') || line.includes('"context_compacted"')) {
      let record;
      try { record = rolloutMetadata(line); } catch { continue; }
      if (record?.type === 'compacted' || (record?.type === 'event_msg' && record.payload?.type === 'context_compacted')) {
        if (!beforeCompaction) compactedAt = Date.parse(record.timestamp);
        beforeCompaction = true;
        if (!tokenCount?.lastUsage) { compacted = true; tokenCount = null; }
        continue;
      }
    }
    const isTaskStart = line.includes('"task_started"');
    const isToolCall =
      line.includes('"response_item"') &&
      (line.includes('"function_call"') ||
        line.includes('"custom_tool_call"') ||
        line.includes('"web_search_call"') ||
        line.includes('"mcp_tool_call"'));
    const coreDone = Boolean(tokenCount && rateLimits && turnContext && seenTaskStart && (history.done || beforeCompaction));
    if (coreDone) {
      if (!isTaskStart && !isToolCall) continue;
    }
    const isToken = !coreDone && line.includes('"token_count"');
    const isRate = !rateLimits && line.includes('"rate_limits"');
    const isTurn = (!turnContext && line.includes('"turn_context"')) || (!directory && line.includes('"session_meta"'));
    const isTaskEnd = (!seenTaskStart || !history.done) && (line.includes('"task_complete"') || line.includes('"turn_aborted"'));
    const isItemDone = (!seenTaskStart || !history.done) && line.includes('"item_completed"');
    if (!isToken && !isRate && !isTurn && !isTaskStart && !isTaskEnd && !isItemDone && !isToolCall) continue;

    let obj;
    try {
      obj = rolloutMetadata(line);
    } catch {
      continue;
    }

    if (!directory && ['turn_context','session_meta'].includes(obj?.type) && typeof obj.payload?.cwd==='string') {
      directory=obj.payload.cwd;
    }
    const ts = typeof obj?.timestamp === 'string' ? Date.parse(obj.timestamp) : null;
    const sampledAt = Number.isFinite(ts) ? ts : null;

    if (!beforeCompaction && obj?.type === 'event_msg') history.observe(obj.payload, sampledAt);
    if (obj?.type === 'response_item' && TOOL_CALL_TYPES.has(obj?.payload?.type)) {
      totalSteps += 1;
      if (!seenTaskStart) turnSteps += 1;
      continue;
    }

    if (obj?.type === 'event_msg' && obj?.payload?.type === 'task_started') {
      turns += 1;
      if (!seenTaskStart) {
        if (!beforeCompaction) timing.observe(obj.payload, sampledAt);
        seenTaskStart = true;
        if (!seenTaskEnd && sampledAt) activeTaskStartedAt = sampledAt;
      }
      continue;
    }

    if (coreDone) continue;

    if (obj?.type === 'event_msg' && obj?.payload?.type === 'token_count') {
      if (!rateLimits && obj.payload.rate_limits) rateLimits = normalizeRateLimits(obj.payload.rate_limits, sampledAt);
      if (beforeCompaction) continue;
      const info = obj.payload.info;
      const lastUsage = info ? normalizeUsage(info.last_token_usage) : null;
      const totalUsage = info ? normalizeUsage(info.total_token_usage) : null;
      const contextWindow = info ? safeInt(info.model_context_window) : null;

      if (!tokenCount && lastUsage) {
        const cacheHitRate =
          lastUsage.cachedInputTokens !== null && lastUsage.inputTokens > 0
            ? Math.min(1, Math.max(0, lastUsage.cachedInputTokens / lastUsage.inputTokens))
            : null;
        const avgCacheRate =
          totalUsage?.cachedInputTokens != null && totalUsage.inputTokens > 0
            ? Math.min(1, Math.max(0, totalUsage.cachedInputTokens / totalUsage.inputTokens))
            : null;
        tokenCount = {
          contextWindow,
          lastUsage,
          totalUsage,
          cacheHitRate,
          avgCacheRate,
          sampledAt,
        };
      } else if (tokenCount && prevCacheRate === null && lastUsage?.cachedInputTokens != null && lastUsage.inputTokens >= 4000) {
        prevCacheRate = Math.min(1, Math.max(0, lastUsage.cachedInputTokens / lastUsage.inputTokens));
      }
      if (!seenTaskStart && sampledAt && lastUsage && lastUsage.outputTokens > 0) {
        timing.observe(obj.payload, sampledAt, lastUsage.outputTokens);
      }
    } else if (!turnContext && obj?.type === 'turn_context' && obj?.payload) {
      const model = typeof obj.payload.model === 'string' ? obj.payload.model.trim() : '';
      const effort = typeof obj.payload.effort === 'string' ? obj.payload.effort.trim() : '';
      if (model || effort) {
        turnContext = { model, effort };
      }
    } else if (
      obj?.type === 'event_msg' &&
      (obj?.payload?.type === 'task_complete' || obj?.payload?.type === 'turn_aborted') &&
      !seenTaskStart
    ) {
      if (!beforeCompaction) timing.observe(obj.payload, sampledAt);
      seenTaskEnd = true;
    } else if (obj?.type === 'event_msg' && obj?.payload?.type === 'item_completed' && sampledAt && !seenTaskStart) {
      if (!beforeCompaction) timing.observe(obj.payload, sampledAt);
    }
  }

  if (tokenCount) {
    Object.assign(tokenCount, timing.metrics());
    const baseRate = prevCacheRate ?? (tokenCount.totalUsage?.inputTokens >= 12000 ? tokenCount.avgCacheRate : null);
    let cacheBreak = 0;
    if (
      tokenCount.cacheHitRate !== null &&
      baseRate !== null &&
      (tokenCount.lastUsage?.inputTokens || 0) >= 4000 &&
      baseRate >= 0.5
    ) {
      const drop = baseRate - tokenCount.cacheHitRate;
      if (drop >= 0.2) cacheBreak = tokenCount.cacheHitRate < 0.45 || drop >= 0.35 ? 2 : 1;
    }
    tokenCount.cacheBreak = cacheBreak;
  }

  const summary={ tokenCount, rateLimits, turnContext, activeTaskStartedAt, turns, turnSteps, totalSteps };
  if (history.points.length) summary.recentTurns=history.points;
  if (compacted) summary.compacted=true;
  if (Number.isFinite(compactedAt) && compactedAt > 0) summary.compactedAt=compactedAt;
  if (directory) summary[projectDirectory]=directory;
  return summary;
}

export { projectDirectory, normalizeUsage, turnTiming, HISTORY_SIZE, recentTimings };
