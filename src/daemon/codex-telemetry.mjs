/**
 * Codex Prism (macOS) — Read-Only Local Codex Model Catalog & Quota Telemetry
 * Reads ONLY model specs (~/.codex/models_cache.json) and numeric token/rate-limit
 * events from local rollout JSONL tails (~/.codex/sessions). Never reads prompts,
 * assistant messages, tool outputs, or credentials.
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TAIL_BYTES_FAST = 196_608;
const TAIL_BYTES_DEEP = 1_048_576;
const MAX_SESSION_SCAN = 2_000;
const RATE_LIMIT_SCAN = 24;
const INDEX_TTL_MS = 8_000;

const modelCache = new Map(); // filePath -> { stamp, models }
const fileSummaryCache = new Map(); // filePath -> { stamp, summary }
const indexCache = new Map(); // sessionsDir -> { at, files }

function safeStat(filePath) {
  try {
    return fs.statSync(filePath);
  } catch {
    return null;
  }
}

function safeInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function safeFloat(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeModelEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const slug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const displayName = typeof raw.display_name === 'string' ? raw.display_name.trim() : slug;
  if (!slug && !displayName) return null;
  const contextWindow = safeInt(raw.context_window);
  const effectivePercent = safeInt(raw.effective_context_window_percent) ?? 95;
  const effectiveContextWindow = contextWindow
    ? Math.round((contextWindow * Math.min(100, Math.max(50, effectivePercent))) / 100)
    : null;
  const supportedEfforts = Array.isArray(raw.supported_reasoning_levels)
    ? raw.supported_reasoning_levels
        .map((item) => (typeof item === 'string' ? item : item?.effort))
        .filter((x) => typeof x === 'string' && x.trim())
    : [];
  const modalities = Array.isArray(raw.input_modalities)
    ? raw.input_modalities.filter((x) => typeof x === 'string' && x.trim())
    : [];
  return {
    slug: slug || displayName.toLowerCase(),
    displayName: displayName || slug,
    visibility: typeof raw.visibility === 'string' ? raw.visibility : 'list',
    contextWindow,
    effectivePercent,
    effectiveContextWindow,
    defaultEffort: typeof raw.default_reasoning_level === 'string' ? raw.default_reasoning_level : '',
    supportedEfforts,
    modalities,
  };
}

export function readCodexModelCatalog(homeDir = os.homedir()) {
  const codexDir = path.join(homeDir, '.codex');
  const candidates = [
    path.join(codexDir, 'models_cache.json'),
    path.join(codexDir, 'models_cache.codex_work_desktop.json'),
  ];
  for (const filePath of candidates) {
    const stat = safeStat(filePath);
    if (!stat || !stat.isFile()) continue;
    const stamp = `${stat.mtimeMs}/${stat.size}`;
    const cached = modelCache.get(filePath);
    if (cached && cached.stamp === stamp) return cached.models;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const models = (Array.isArray(parsed?.models) ? parsed.models : [])
        .map(normalizeModelEntry)
        .filter(Boolean);
      modelCache.set(filePath, { stamp, models });
      return models;
    } catch {
      // Ignore malformed cache and try fallback
    }
  }
  return [];
}

function listRecentRolloutFiles(sessionsDir, force = false) {
  const now = Date.now();
  const cached = indexCache.get(sessionsDir);
  if (!force && cached && now - cached.at < INDEX_TTL_MS) return cached.files;

  const files = [];
  const walk = (dir, depth) => {
    if (files.length >= MAX_SESSION_SCAN || depth > 4) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    // Sort descending so newest YYYY / MM / DD folders are visited first.
    entries.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
    for (const ent of entries) {
      if (files.length >= MAX_SESSION_SCAN) break;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile() && ent.name.endsWith('.jsonl')) {
        const stat = safeStat(full);
        if (stat) files.push({ filePath: full, name: ent.name, mtimeMs: stat.mtimeMs, size: stat.size });
      }
    }
  };
  walk(sessionsDir, 0);
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  indexCache.set(sessionsDir, { at: now, files });
  return files;
}

function readTailChunk(filePath, size, maxBytes) {
  const length = Math.min(size, maxBytes);
  if (length <= 0) return '';
  const start = size - length;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.allocUnsafe(length);
    const bytesRead = fs.readSync(fd, buf, 0, length, start);
    let text = buf.subarray(0, bytesRead).toString('utf8');
    if (start > 0) {
      const firstNewline = text.indexOf('\n');
      if (firstNewline >= 0) text = text.slice(firstNewline + 1);
    }
    return text;
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const inputTokens = safeInt(raw.input_tokens);
  const cachedInputTokens = safeInt(raw.cached_input_tokens) ?? 0;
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

export function parseRolloutTail(text) {
  const lines = String(text || '').split('\n');
  let tokenCount = null;
  let prevCacheRate = null;
  let rateLimits = null;
  let turnContext = null;

  // Collect lightweight timing markers (timestamps + numeric output tokens only)
  // for the latest turn so we can compute real TTFT, TPS and active task start.
  const turnEvents = [];
  let seenTaskStart = false;
  let seenTaskEnd = false;
  let activeTaskStartedAt = 0;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    const isToken = line.includes('"token_count"');
    const isRate = !rateLimits && line.includes('"rate_limits"');
    const isTurn = !turnContext && line.includes('"turn_context"');
    const isTaskStart = !seenTaskStart && line.includes('"task_started"');
    const isTaskEnd = !seenTaskStart && !seenTaskEnd && (line.includes('"task_complete"') || line.includes('"turn_aborted"'));
    const isItemDone = !seenTaskStart && line.includes('"item_completed"');
    if (!isToken && !isRate && !isTurn && !isTaskStart && !isTaskEnd && !isItemDone) continue;

    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }

    const ts = typeof obj?.timestamp === 'string' ? Date.parse(obj.timestamp) : null;
    const sampledAt = Number.isFinite(ts) ? ts : null;

    if (obj?.type === 'event_msg' && obj?.payload?.type === 'token_count') {
      const info = obj.payload.info;
      const lastUsage = info ? normalizeUsage(info.last_token_usage) : null;
      const totalUsage = info ? normalizeUsage(info.total_token_usage) : null;
      const contextWindow = info ? safeInt(info.model_context_window) : null;

      if (!tokenCount && (lastUsage || totalUsage || contextWindow)) {
        const cacheHitRate =
          lastUsage && lastUsage.inputTokens > 0
            ? Math.min(1, Math.max(0, lastUsage.cachedInputTokens / lastUsage.inputTokens))
            : null;
        const avgCacheRate =
          totalUsage && totalUsage.inputTokens > 0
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
      } else if (tokenCount && prevCacheRate === null && lastUsage && lastUsage.inputTokens >= 4000) {
        prevCacheRate = Math.min(1, Math.max(0, lastUsage.cachedInputTokens / lastUsage.inputTokens));
      }
      if (!seenTaskStart && sampledAt && lastUsage && lastUsage.outputTokens > 0) {
        turnEvents.push({ kind: 'token', ts: sampledAt, out: lastUsage.outputTokens });
      }
      if (!rateLimits && obj.payload.rate_limits) {
        rateLimits = normalizeRateLimits(obj.payload.rate_limits, sampledAt);
      }
    } else if (!turnContext && obj?.type === 'turn_context' && obj?.payload) {
      const model = typeof obj.payload.model === 'string' ? obj.payload.model.trim() : '';
      const effort = typeof obj.payload.effort === 'string' ? obj.payload.effort.trim() : '';
      if (model || effort) {
        turnContext = { model, effort };
      }
    } else if (obj?.type === 'event_msg' && obj?.payload?.type === 'task_started' && sampledAt && !seenTaskStart) {
      turnEvents.push({ kind: 'start', ts: sampledAt });
      seenTaskStart = true;
      if (!seenTaskEnd) activeTaskStartedAt = sampledAt;
    } else if (
      obj?.type === 'event_msg' &&
      (obj?.payload?.type === 'task_complete' || obj?.payload?.type === 'turn_aborted') &&
      !seenTaskStart
    ) {
      seenTaskEnd = true;
    } else if (obj?.type === 'event_msg' && obj?.payload?.type === 'item_completed' && sampledAt && !seenTaskStart) {
      turnEvents.push({ kind: 'item', ts: sampledAt });
    }

    if (tokenCount && rateLimits && turnContext && seenTaskStart) break;
  }

  let latestTps = null;
  let avgTps = null;
  let ttftSeconds = null;
  if (turnEvents.length >= 2) {
    turnEvents.reverse(); // chronological order
    const startEv = turnEvents.find((e) => e.kind === 'start');
    const tokEvs = turnEvents.filter((e) => e.kind === 'token');
    if (startEv) {
      // First meaningful assistant item (ignore < 150ms echo of user message)
      const firstModelEv = turnEvents.find((e) => e.kind !== 'start' && e.ts - startEv.ts >= 150);
      if (firstModelEv) {
        const dt = (firstModelEv.ts - startEv.ts) / 1000;
        if (dt >= 0.05 && dt <= 180) ttftSeconds = Math.round(dt * 100) / 100;
      }
    }
    if (tokEvs.length) {
      const lastTok = tokEvs[tokEvs.length - 1];
      const prevAnchor = tokEvs.length >= 2 ? tokEvs[tokEvs.length - 2].ts : startEv?.ts ?? null;
      if (prevAnchor && lastTok.ts > prevAnchor) {
        const dt = (lastTok.ts - prevAnchor) / 1000;
        if (dt >= 0.25 && dt <= 300) {
          const r = lastTok.out / dt;
          if (r >= 0.5 && r <= 600) latestTps = Math.round(r * 10) / 10;
        }
      }
      if (startEv && lastTok.ts > startEv.ts) {
        const totalOut = tokEvs.reduce((acc, e) => acc + e.out, 0);
        const totalDt = (lastTok.ts - startEv.ts) / 1000;
        if (totalDt >= 0.25 && totalDt <= 600 && totalOut > 0) {
          const r = totalOut / totalDt;
          if (r >= 0.5 && r <= 600) avgTps = Math.round(r * 10) / 10;
        }
      }
    }
  }
  if (tokenCount) {
    tokenCount.latestTps = latestTps;
    tokenCount.avgTps = avgTps;
    tokenCount.ttftSeconds = ttftSeconds;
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

  return { tokenCount, rateLimits, turnContext, activeTaskStartedAt };
}

function readRolloutSummary(entry) {
  const stamp = `${entry.mtimeMs}/${entry.size}`;
  const cached = fileSummaryCache.get(entry.filePath);
  if (cached && cached.stamp === stamp) return cached.summary;

  let summary = parseRolloutTail(readTailChunk(entry.filePath, entry.size, TAIL_BYTES_FAST));
  if ((!summary.tokenCount || !summary.turnContext) && entry.size > TAIL_BYTES_FAST) {
    summary = parseRolloutTail(readTailChunk(entry.filePath, entry.size, TAIL_BYTES_DEEP));
  }
  fileSummaryCache.set(entry.filePath, { stamp, summary });
  if (fileSummaryCache.size > 64) {
    const oldestKey = fileSummaryCache.keys().next().value;
    if (oldestKey) fileSummaryCache.delete(oldestKey);
  }
  return summary;
}

export function extractThreadIdFromRolloutName(fileName) {
  const m = String(fileName || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i);
  return m ? m[1].toLowerCase() : '';
}

export function sanitizeThreadId(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(trimmed) ? trimmed : '';
}

function isFresherRateLimits(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;
  const cTs = Number.isFinite(candidate.sampledAt) ? candidate.sampledAt : 0;
  const curTs = Number.isFinite(current.sampledAt) ? current.sampledAt : 0;
  if (cTs !== curTs) return cTs > curTs;
  const score = (rl) => (rl.primary ? 2 : 0) + (rl.secondary ? 2 : 0) + (rl.limitId === 'codex' ? 1 : 0);
  return score(candidate) > score(current);
}

export function readCodexTelemetry({ homeDir = os.homedir(), threadId = '', force = false } = {}) {
  const models = readCodexModelCatalog(homeDir);
  const sessionsDir = path.join(homeDir, '.codex', 'sessions');
  const safeId = sanitizeThreadId(threadId);
  let files = listRecentRolloutFiles(sessionsDir, force);

  let targetEntry = null;
  if (safeId) {
    targetEntry = files.find((f) => f.name.toLowerCase().includes(safeId)) || null;
    if (!targetEntry && !force) {
      // A newly created or resumed rollout file may not be in the 8s directory index yet.
      files = listRecentRolloutFiles(sessionsDir, true);
      targetEntry = files.find((f) => f.name.toLowerCase().includes(safeId)) || null;
    }
    if (targetEntry) {
      // Refresh stat on the active thread file so resumed turns never lag behind the 8s index TTL.
      const fresh = safeStat(targetEntry.filePath);
      if (fresh) {
        targetEntry = { ...targetEntry, mtimeMs: fresh.mtimeMs, size: fresh.size };
      }
    }
  }

  let sessionSummary = targetEntry ? readRolloutSummary(targetEntry) : null;
  let rateLimits = sessionSummary?.rateLimits || null;
  let latestEntry = null;
  let latestSessionTs = -1;

  // Always pick the globally freshest rate_limits by event sampledAt (not file mtimeMs),
  // because Codex can touch/rewrite older rollout files when viewing or archiving old threads.
  for (const entry of files.slice(0, RATE_LIMIT_SCAN)) {
    const sum = entry === targetEntry ? sessionSummary : readRolloutSummary(entry);
    if (isFresherRateLimits(sum?.rateLimits, rateLimits)) {
      rateLimits = sum.rateLimits;
    }
    if (!targetEntry && (sum?.tokenCount || sum?.turnContext)) {
      const ts = Number.isFinite(sum.tokenCount?.sampledAt) ? sum.tokenCount.sampledAt : 0;
      if (!latestEntry || ts > latestSessionTs) {
        latestEntry = entry;
        sessionSummary = sum;
        latestSessionTs = ts;
      }
    }
  }

  const activeEntry = targetEntry || latestEntry;
  const session =
    sessionSummary && (sessionSummary.tokenCount || sessionSummary.turnContext || sessionSummary.activeTaskStartedAt > 0)
      ? {
          threadId: safeId || extractThreadIdFromRolloutName(activeEntry?.name),
          matchedExact: Boolean(targetEntry),
          model: sessionSummary.turnContext?.model || '',
          effort: sessionSummary.turnContext?.effort || '',
          contextWindow: sessionSummary.tokenCount?.contextWindow ?? null,
          lastUsage: sessionSummary.tokenCount?.lastUsage ?? null,
          totalUsage: sessionSummary.tokenCount?.totalUsage ?? null,
          cacheHitRate: sessionSummary.tokenCount?.cacheHitRate ?? null,
          avgCacheRate: sessionSummary.tokenCount?.avgCacheRate ?? null,
          cacheBreak: sessionSummary.tokenCount?.cacheBreak ?? 0,
          latestTps: sessionSummary.tokenCount?.latestTps ?? null,
          avgTps: sessionSummary.tokenCount?.avgTps ?? null,
          ttftSeconds: sessionSummary.tokenCount?.ttftSeconds ?? null,
          activeTaskStartedAt: sessionSummary.activeTaskStartedAt || 0,
          sampledAt: sessionSummary.tokenCount?.sampledAt ?? (activeEntry ? Math.round(activeEntry.mtimeMs) : null),
        }
      : null;

  const sig = JSON.stringify([
    models.length,
    models[0]?.slug || '',
    session?.threadId || '',
    session?.model || '',
    session?.effort || '',
    session?.contextWindow || 0,
    session?.lastUsage?.totalTokens || 0,
    session?.lastUsage?.cachedInputTokens || 0,
    session?.latestTps ?? 0,
    session?.ttftSeconds ?? 0,
    session?.activeTaskStartedAt || 0,
    rateLimits?.primary?.usedPercent ?? -1,
    rateLimits?.secondary?.usedPercent ?? -1,
    rateLimits?.primary?.resetsAt ?? 0,
    rateLimits?.secondary?.resetsAt ?? 0,
    rateLimits?.sampledAt ?? 0,
  ]);

  return {
    models,
    session,
    rateLimits,
    sig,
  };
}
