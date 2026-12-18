/**
 * Codex Prism (macOS) — Read-Only Local Codex Model Catalog & Quota Telemetry
 * Local rollout tails include messages and tool arguments. Only metadata and
 * numeric summaries are returned or cached.
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createLimitResolver } from './context-config.mjs';

const TAIL_BYTES_FAST = 196_608;
const TAIL_BYTES_DEEP = 1_048_576;
const MAX_SESSION_SCAN = 2_000;
const RATE_LIMIT_SCAN = 24;
const INDEX_TTL_MS = 8_000;
const SQLITE_LOOKUP_TTL_MS = 3_000;
const TOOL_CALL_TYPES = new Set(['function_call', 'custom_tool_call', 'web_search_call', 'mcp_tool_call']);

const projectDirectory = Symbol('private project directory');
const modelCache = new Map(); // filePath -> { stamp, models }
const fileSummaryCache = new Map(); // filePath -> { stamp, summary }
const indexCache = new Map(); // sessionsDir -> { at, files }
const sqlitePathCache = new Map(); // `${codexDir}|${threadId}` -> { at, filePath }
const missingThreadCache = new Map(); // `${sessionsDir}|${threadId}` -> at

let sqliteMod = undefined;
function getSqliteSync() {
  if (sqliteMod !== undefined) return sqliteMod;
  try {
    const req = createRequire(import.meta.url);
    sqliteMod = req('node:sqlite');
  } catch {
    sqliteMod = null;
  }
  return sqliteMod;
}

function findLatestStateDb(codexDir) {
  let names;
  try {
    names = fs.readdirSync(codexDir);
  } catch {
    return '';
  }
  const dbs = names
    .filter((n) => /^state(?:_\d+)?\.sqlite$/i.test(n))
    .map((n) => {
      const m = n.match(/^state_(\d+)\.sqlite$/i);
      return { name: n, ver: m ? Number(m[1]) : -1 };
    })
    .sort((a, b) => (b.ver !== a.ver ? b.ver - a.ver : a.name < b.name ? 1 : -1));
  return dbs.length ? path.join(codexDir, dbs[0].name) : '';
}

function isReadableRolloutInside(codexDir, rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return null;
  let root, resolved;
  try {
    root = fs.realpathSync(codexDir);
    resolved = fs.realpathSync(rawPath.trim());
  } catch { return null; }
  if (!resolved.endsWith('.jsonl')) return null;
  if (!['sessions','archived_sessions'].some(dir=>resolved.startsWith(path.join(root,dir)+path.sep))) return null;
  const st = safeStat(resolved);
  if (!st || !st.isFile()) return null;
  return { filePath: path.resolve(rawPath.trim()), name: path.basename(resolved), mtimeMs: st.mtimeMs, size: st.size };
}

/**
 * Resolve the latest rollout_path for a thread from ~/.codex/state_*.sqlite (read-only).
 * Handles Codex compaction / rollout continuation where the original file stays on disk
 * while Codex starts writing to a new rollout file recorded in SQLite.
 */
export function lookupSqliteRolloutEntry(codexDir, safeId, force = false) {
  if (!safeId) return null;
  const key = `${codexDir}|${safeId}`;
  const now = Date.now();
  const cached = sqlitePathCache.get(key);
  const cachedEntry = cached?.filePath ? isReadableRolloutInside(codexDir, cached.filePath) : null;
  if (!force && cached && now - cached.at < SQLITE_LOOKUP_TTL_MS) {
    return cachedEntry;
  }

  const sqlite = getSqliteSync();
  const dbPath = sqlite?.DatabaseSync ? findLatestStateDb(codexDir) : '';
  if (!dbPath) return cachedEntry;

  let db = null;
  try {
    db = new sqlite.DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare('SELECT rollout_path FROM threads WHERE id = ? LIMIT 1').get(safeId);
    const entry = isReadableRolloutInside(codexDir, row?.rollout_path);
    sqlitePathCache.set(key, { at: now, filePath: entry?.filePath || '' });
    if (sqlitePathCache.size > 64) {
      const oldest = sqlitePathCache.keys().next().value;
      if (oldest) sqlitePathCache.delete(oldest);
    }
    return entry || cachedEntry;
  } catch {
    return cachedEntry;
  } finally {
    try { db?.close?.(); } catch {}
  }
}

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
      text = firstNewline >= 0 ? text.slice(firstNewline + 1) : '';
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

// For content-bearing records only keep the small, flat rollout header.
// Unknown layouts are skipped rather than decoding a message to count it.
export function rolloutMetadata(line) {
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
  let compacted = false, beforeCompaction = false;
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
  if (directory) summary[projectDirectory]=directory;
  return summary;
}

// Walk backwards without retaining long tool outputs. Incomplete records never
// cross the scan budget. A fork cannot inherit past an unexamined gap.
function recoverContext(entry, codexDir, files, cutoff = Infinity, visited = new Set(), budget = {left:32*1024*1024}) {
  if (!entry || visited.size >= 8 || visited.has(entry.filePath)) return null;
  visited.add(entry.filePath);
  const timing = turnTiming();
  const history = recentTimings();
  let tokenCount = null;
  const finish = () => tokenCount ? {tokenCount:{...tokenCount,...timing.metrics()},recentTurns:history.points} : null;
  const boundary = () => finish() || {compacted:true,tokenCount:null};
  let fd, end = entry.size, carry = '', oversized = false, suffix = '';
  try {
    fd = fs.openSync(entry.filePath,'r');
    while (end > 0 && budget.left > 0) {
      const length = Math.min(end, TAIL_BYTES_FAST, budget.left);
      end -= length;
      budget.left -= length;
      const buf = Buffer.allocUnsafe(length);
      if (fs.readSync(fd,buf,0,length,end) !== length) return null;
      const rows = buf.toString('latin1').split('\n');
      for (let i=rows.length-1; i>=0; i--) {
        carry = rows[i] + carry;
        if (i === 0 && end > 0) {
          if (!oversized && carry.length > TAIL_BYTES_DEEP) {
            oversized=true;
            suffix=carry.slice(-512);
          }
          if (oversized) carry=carry.slice(0,512);
          break;
        }
        let line = carry;
        carry = '';
        if (oversized) {
          oversized=false;
          // A compaction can itself contain megabytes of replacement history.
          // Inspect only the envelope, never the replacement messages.
          const header=line.split(/"payload"\s*:/,1)[0];
          if (/"type"\s*:\s*"compacted"/.test(header)) {
            const ordinal=Number(header.match(/"ordinal"\s*:\s*(\d+)/)?.[1]);
            if (ordinal >= cutoff) continue;
            return boundary();
          }
          if (!line.slice(0,512).includes('"task_complete"')) continue;
          line = line.slice(0,512) + suffix;
        }
        if (!/"(session_meta|token_count|compacted|context_compacted|task_started|task_complete|turn_aborted|item_completed)"/.test(line)) continue;
        let row;
        try { row=rolloutMetadata(line); } catch { continue; }
        if (!row) continue;
        if (row.type === 'session_meta') {
          if (tokenCount) return finish();
          const parent=sanitizeThreadId(row.payload?.forked_from_id);
          const limit=row.payload?.forked_from_ordinal_exclusive;
          if (!parent || !Number.isSafeInteger(limit) || limit<=0) return null;
          const ancestor=lookupSqliteRolloutEntry(codexDir,parent) ||
            files.find(f=>extractThreadIdFromRolloutName(f.name)===parent) ||
            listRecentRolloutFiles(path.join(codexDir,'archived_sessions')).find(f=>extractThreadIdFromRolloutName(f.name)===parent);
          return recoverContext(ancestor,codexDir,files,Math.min(limit,cutoff),visited,budget);
        }
        if (cutoff !== Infinity && (!Number.isSafeInteger(row.ordinal) || row.ordinal >= cutoff)) continue;
        if (row.type === 'compacted') return boundary();
        if (row.type !== 'event_msg' || !row.payload) continue;
        if (row.payload.type === 'context_compacted') return boundary();
        const ts = Date.parse(row.timestamp);
        if (cutoff === Infinity) history.observe(row.payload,ts);
        if (row.payload.type === 'token_count') {
          const usage = normalizeUsage(row.payload.info?.last_token_usage);
          if (!usage) continue;
          if (!tokenCount) tokenCount = parseRolloutTail(line).tokenCount;
          // A fork may inherit usage, never its parent's timings.
          if (cutoff !== Infinity) return {tokenCount};
          timing.observe(row.payload, ts, usage.outputTokens);
        } else if (cutoff === Infinity) {
          timing.observe(row.payload, ts);
        }
        if (tokenCount && timing.closed && (history.done || entry.size-end >= TAIL_BYTES_DEEP)) return finish();
      }
    }
  } catch { return null; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
  return finish();
}

function readRolloutSummary(entry, includeHistory = false) {
  const stamp = `${entry.mtimeMs}/${entry.size}`;
  const cached = fileSummaryCache.get(entry.filePath);
  const unchanged = cached?.stamp === stamp;
  if (unchanged && (!includeHistory || cached.historyChecked)) return cached.summary;

  let summary = unchanged ? cached.summary : parseRolloutTail(readTailChunk(entry.filePath, entry.size, TAIL_BYTES_FAST));
  // History alone never triggers the larger recovery scan. Reuse the deep
  // tail when the quota reader has already loaded it for this file.
  const needHistory = includeHistory && !summary.compacted && (summary.recentTurns?.length || 0) < HISTORY_SIZE;
  const deep = entry.size > TAIL_BYTES_FAST && (!summary.tokenCount || !summary.turnContext || needHistory);
  if (deep) summary = parseRolloutTail(readTailChunk(entry.filePath, entry.size, TAIL_BYTES_DEEP));
  fileSummaryCache.set(entry.filePath, { stamp, summary, historyChecked:includeHistory || deep || entry.size <= TAIL_BYTES_FAST });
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
  const codexDir = path.join(homeDir, '.codex');
  const sessionsDir = path.join(codexDir, 'sessions');
  const safeId = sanitizeThreadId(threadId);
  let files = listRecentRolloutFiles(sessionsDir, force);

  let targetEntry = null;
  if (safeId) {
    // Prefer SQLite threads.rollout_path so rollout continuations after compaction never read stale files.
    targetEntry = lookupSqliteRolloutEntry(codexDir, safeId, force);
    if (!targetEntry) {
      targetEntry = files.find((f) => f.name.toLowerCase().includes(safeId)) || null;
      const missKey = `${sessionsDir}|${safeId}`;
      if (!targetEntry && !force) {
        const now = Date.now();
        const lastMiss = missingThreadCache.get(missKey) || 0;
        if (now - lastMiss >= INDEX_TTL_MS) {
          // A newly created or resumed rollout file may not be in the 8s directory index yet.
          files = listRecentRolloutFiles(sessionsDir, true);
          targetEntry = files.find((f) => f.name.toLowerCase().includes(safeId)) || null;
          if (!targetEntry) {
            missingThreadCache.set(missKey, now);
            if (missingThreadCache.size > 64) {
              const oldest = missingThreadCache.keys().next().value;
              if (oldest) missingThreadCache.delete(oldest);
            }
          }
        }
      }
      if (targetEntry) missingThreadCache.delete(missKey);
    }
    if (targetEntry) {
      // Refresh stat on the active thread file so resumed turns never lag behind cache TTLs.
      const fresh = safeStat(targetEntry.filePath);
      if (fresh) {
        targetEntry = { ...targetEntry, mtimeMs: fresh.mtimeMs, size: fresh.size };
      }
    }
  }

  let sessionSummary = targetEntry ? readRolloutSummary(targetEntry,true) : null;
  const count = sessionSummary?.tokenCount;
  const missingTiming = count && targetEntry.size > TAIL_BYTES_FAST && !sessionSummary.turns &&
    (count.ttftSeconds === null || count.latestTps === null);
  if (sessionSummary && !sessionSummary.compacted && (!count || missingTiming)) {
    const cached = fileSummaryCache.get(targetEntry.filePath);
    if ((!count && force) || !cached.recovery || Date.now() >= cached.retryAt) {
      cached.recovery = recoverContext(targetEntry,codexDir,files) || {};
      cached.retryAt = cached.recovery.tokenCount || cached.recovery.compacted ? Infinity : Date.now()+10000;
    }
    const recovered = cached.recovery.tokenCount;
    if (!count) sessionSummary = {...sessionSummary,...cached.recovery};
    else if (recovered && recovered.sampledAt === count.sampledAt) {
      sessionSummary = {...sessionSummary,recentTurns:cached.recovery.recentTurns,tokenCount:{...count,
        latestTps:count.latestTps ?? recovered.latestTps,
        avgTps:count.avgTps ?? recovered.avgTps,
        ttftSeconds:count.ttftSeconds ?? recovered.ttftSeconds,
        ttftSource:count.ttftSource ?? recovered.ttftSource,
      }};
    }
  }
  let rateLimits = sessionSummary?.rateLimits || null;
  let latestEntry = null;
  let latestSessionTs = -1;

  // Always pick the globally freshest rate_limits by event sampledAt (not file mtimeMs),
  // because Codex can touch/rewrite older rollout files when viewing or archiving old threads.
  for (const entry of files.slice(0, RATE_LIMIT_SCAN)) {
    const sum = entry.filePath === targetEntry?.filePath ? sessionSummary : readRolloutSummary(entry);
    if (isFresherRateLimits(sum?.rateLimits, rateLimits)) {
      rateLimits = sum.rateLimits;
    }
    if (!safeId && !targetEntry && (sum?.tokenCount || sum?.turnContext)) {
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
    sessionSummary && (sessionSummary.compacted || sessionSummary.tokenCount || sessionSummary.turnContext || sessionSummary.activeTaskStartedAt > 0)
      ? {
          threadId: safeId || extractThreadIdFromRolloutName(activeEntry?.name),
          matchedExact: Boolean(targetEntry),
          compacted: Boolean(sessionSummary.compacted),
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
          ttftSource: sessionSummary.tokenCount?.ttftSource ?? null,
          recentTurns: sessionSummary.recentTurns || [],
          activeTaskStartedAt: sessionSummary.activeTaskStartedAt || 0,
          turns: sessionSummary.turns || 0,
          turnSteps: sessionSummary.turnSteps || 0,
          totalSteps: sessionSummary.totalSteps || 0,
          sampledAt: sessionSummary.tokenCount?.sampledAt ?? (activeEntry ? Math.round(activeEntry.mtimeMs) : null),
        }
      : null;

  const sig = JSON.stringify([
    models.length,
    models[0]?.slug || '',
    session?.threadId || '',
    session?.compacted || false,
    session?.sampledAt || 0,
    session?.model || '',
    session?.effort || '',
    session?.contextWindow || 0,
    session?.lastUsage?.totalTokens || 0,
    session?.lastUsage?.cachedInputTokens || 0,
    session?.latestTps ?? 0,
    session?.avgTps ?? 0,
    session?.ttftSeconds ?? null,
    session?.ttftSource, session?.recentTurns,
    session?.activeTaskStartedAt || 0,
    session?.turns || 0,
    session?.turnSteps || 0,
    session?.totalSteps || 0,
    rateLimits?.primary?.usedPercent ?? -1,
    rateLimits?.secondary?.usedPercent ?? -1,
    rateLimits?.primary?.resetsAt ?? 0,
    rateLimits?.secondary?.resetsAt ?? 0,
    rateLimits?.sampledAt ?? 0,
  ]);

  return {
    [projectDirectory]: sessionSummary?.[projectDirectory],
    models,
    session,
    rateLimits,
    sig,
  };
}

// Keep project paths private to this worker. A config change alone must also
// invalidate the renderer signature when no new token event has arrived.
export function createContextReader(homeDir,query) {
  const resolveLimits=createLimitResolver(homeDir,query);
  return async ({threadId,force=false,includeConfig=false})=>{
    const payload=readCodexTelemetry({homeDir,threadId,force});
    if (!includeConfig || !payload.session?.matchedExact) return payload;
    const limits=await resolveLimits(payload[projectDirectory]);
    Object.assign(payload.session,limits);
    payload.sig+=JSON.stringify(limits);
    return payload;
  };
}
