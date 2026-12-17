/**
 * Codex Prism (macOS) — Read-Only Local Home Studio Usage Aggregator
 * Combines local Codex rollout JSONL logs (~/.codex/sessions & archived_sessions)
 * with read-only metadata from ~/.codex/state_*.sqlite and caches per-file numeric
 * summaries in ~/.codex-prism/home-stats-cache.json.
 * Rollouts contain conversation text. Only usage and metadata are retained.
 * Licensed under GPL-3.0-only
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteFileSync, ensureDataDirs, getPaths } from '../config/store.mjs';
import { readCodexModelCatalog, readCodexTelemetry, rolloutMetadata } from './codex-telemetry.mjs';
import { Worker } from 'node:worker_threads';

const CACHE_VERSION = 3;
const MIN_REFRESH_MS = 15_000;
const MAX_SCAN_FILES = 2000;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

let sqlitePromise = null;
async function loadSqlite() {
  if (!sqlitePromise) {
    sqlitePromise = import('node:sqlite').catch(() => null);
  }
  return sqlitePromise;
}

function safeStat(filePath) {
  try {
    return fs.statSync(filePath);
  } catch {
    return null;
  }
}

function safeInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function toMs(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1e12 ? Math.round(n) : Math.round(n * 1000);
}

export function toLocalDayKey(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  const y = d.getFullYear();
  if (y < 2020 || y > 2100) return '';
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shortId(raw) {
  return crypto.createHash('sha256').update(String(raw || '')).digest('hex').slice(0, 12);
}

function sanitizeProjectName(rawPath, explicitName = '') {
  const named = String(explicitName || '').trim();
  if (named && !named.includes('/') && !named.includes('\\')) return named.slice(0, 48);
  const clean = String(rawPath || '').replace(/[\\/]+$/, '');
  if (!clean) return '';
  const base = path.basename(clean).trim();
  if (!base || base === '.' || base === '..') return '';
  return base.slice(0, 48);
}

function listRolloutFiles(rootDir) {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  const walk = (dir, depth) => {
    if (out.length >= MAX_SCAN_FILES || depth > 5) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
    for (const ent of entries) {
      if (out.length >= MAX_SCAN_FILES) break;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile() && ent.name.endsWith('.jsonl')) {
        const st = safeStat(full);
        if (st && st.size > 0 && st.size <= MAX_FILE_BYTES) {
          out.push({ filePath: full, name: ent.name, mtimeMs: Math.round(st.mtimeMs), size: st.size });
        }
      }
    }
  };
  walk(rootDir, 0);
  return out;
}

/**
 * Parse a rollout JSONL string for numeric token usage, model ids, and per-day buckets.
 * Never extracts prompt/message text.
 */
export function parseRolloutUsage(text, fallbackMs = 0) {
  const lines = String(text || '').split('\n');
  let model = '';
  let project = '';
  let subagent = false;
  let lastTs = fallbackMs || 0;
  let messages = 0;
  let tokenSteps = 0;

  let prevTotalIn = 0;
  let prevTotalCached = 0;
  let prevTotalOut = 0;
  let prevTotalAll = 0;
  let seenTotal = false;

  const days = Object.create(null);
  const ensureDay = (dayKey) => {
    if (!days[dayKey]) {
      days[dayKey] = { t: 0, b: 0, i: 0, c: 0, o: 0, m: 0, ms: Object.create(null) };
    }
    return days[dayKey];
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line) continue;
    const isTok = line.includes('"token_count"');
    const isTurn = line.includes('"turn_context"');
    const isMeta = !project && idx < 12 && line.includes('"session_meta"');
    const isUser = line.includes('"user_message"');
    const isRespMsg = line.includes('"response_item"') && line.includes('"message"');
    if (!isTok && !isTurn && !isMeta && !isUser && !isRespMsg) continue;

    let obj;
    try {
      obj = rolloutMetadata(line);
    } catch {
      continue;
    }

    const parsedTs = typeof obj?.timestamp === 'string' ? Date.parse(obj.timestamp) : 0;
    if (Number.isFinite(parsedTs) && parsedTs > 0) lastTs = parsedTs;
    const dayKey = toLocalDayKey(lastTs || fallbackMs);

    if (obj?.type === 'session_meta' && obj?.payload) {
      if (!project && typeof obj.payload.cwd === 'string') {
        project = sanitizeProjectName(obj.payload.cwd);
      }
      if (obj.payload.source && typeof obj.payload.source === 'object' && obj.payload.source.subagent) {
        subagent = true;
      }
      if (typeof obj.payload.parent_thread_id === 'string' && obj.payload.parent_thread_id) {
        subagent = true;
      }
      continue;
    }

    if (obj?.type === 'turn_context' && obj?.payload) {
      if (typeof obj.payload.model === 'string' && obj.payload.model.trim()) {
        model = obj.payload.model.trim();
      }
      if (!project && typeof obj.payload.cwd === 'string') {
        project = sanitizeProjectName(obj.payload.cwd);
      }
      continue;
    }

    if (obj?.type === 'event_msg' && obj?.payload?.type === 'user_message') {
      messages += 1;
      if (dayKey) ensureDay(dayKey).m += 1;
      continue;
    }

    if (
      obj?.type === 'response_item' &&
      obj?.payload?.type === 'message' &&
      (obj.payload.role === 'user' || obj.payload.role === 'assistant')
    ) {
      messages += 1;
      if (dayKey) ensureDay(dayKey).m += 1;
      continue;
    }

    if (obj?.type === 'event_msg' && obj?.payload?.type === 'token_count') {
      const info = obj.payload.info;
      if (!info || typeof info !== 'object') continue;
      const tot = info.total_token_usage;
      const last = info.last_token_usage;

      let dIn = 0;
      let dCached = 0;
      let dOut = 0;
      let dTotal = 0;

      if (tot && typeof tot === 'object') {
        const tIn = safeInt(tot.input_tokens);
        const tCached = Math.min(tIn, safeInt(tot.cached_input_tokens));
        const tOut = safeInt(tot.output_tokens);
        const tAll = safeInt(tot.total_tokens) || tIn + tOut;

        if (!seenTotal) {
          seenTotal = true;
          dIn = tIn;
          dCached = tCached;
          dOut = tOut;
          dTotal = tAll;
        } else if (tAll > prevTotalAll || tIn > prevTotalIn || tOut > prevTotalOut) {
          dIn = Math.max(0, tIn - prevTotalIn);
          dCached = Math.min(dIn, Math.max(0, tCached - prevTotalCached));
          dOut = Math.max(0, tOut - prevTotalOut);
          dTotal = Math.max(dIn + dOut, tAll - prevTotalAll);
        } else {
          continue;
        }
        prevTotalIn = Math.max(prevTotalIn, tIn);
        prevTotalCached = Math.max(prevTotalCached, tCached);
        prevTotalOut = Math.max(prevTotalOut, tOut);
        prevTotalAll = Math.max(prevTotalAll, tAll);
      } else if (last && typeof last === 'object') {
        dIn = safeInt(last.input_tokens);
        dCached = Math.min(dIn, safeInt(last.cached_input_tokens));
        dOut = safeInt(last.output_tokens);
        dTotal = safeInt(last.total_tokens) || dIn + dOut;
      }

      if (dTotal <= 0 || !dayKey) continue;
      tokenSteps += 1;
      const dBill = Math.max(0, dIn - dCached) + dOut;
      const bucket = ensureDay(dayKey);
      bucket.t += dTotal;
      bucket.b += dBill;
      bucket.i += dIn;
      bucket.c += dCached;
      bucket.o += dOut;
      if (messages === 0) bucket.m += 1;
      if (model) {
        const prevM = bucket.ms[model] || [0, 0, 0, 0, 0];
        prevM[0] += dTotal;
        prevM[1] += dBill;
        prevM[2] = (prevM[2] || 0) + dIn;
        prevM[3] = (prevM[3] || 0) + dCached;
        prevM[4] = (prevM[4] || 0) + dOut;
        bucket.ms[model] = prevM;
      }
    }
  }

  return {
    model,
    project,
    subagent,
    messages: messages || tokenSteps,
    lastTs,
    days,
  };
}

async function readSqliteThreadMetadata(codexDir) {
  const byId = new Map();
  let files = [];
  try {
    files = fs
      .readdirSync(codexDir)
      .filter((name) => /^state.*\.sqlite$/.test(name))
      .sort();
  } catch {
    return byId;
  }
  if (!files.length) return byId;

  const sqlite = await loadSqlite();
  if (!sqlite?.DatabaseSync) return byId;

  const dbPath = path.join(codexDir, files[files.length - 1]);
  let db = null;
  try {
    db = new sqlite.DatabaseSync(dbPath, { readOnly: true });

    const projectNames = new Map();
    try {
      for (const row of db.prepare('SELECT id, name FROM projects').all()) {
        if (row?.id && row?.name) projectNames.set(String(row.id), sanitizeProjectName('', row.name));
      }
    } catch {}

    const subagentIds = new Set();
    try {
      for (const row of db.prepare('SELECT child_thread_id FROM thread_spawn_edges').all()) {
        if (row?.child_thread_id) subagentIds.add(String(row.child_thread_id).toLowerCase());
      }
    } catch {}

    let cols = new Set();
    try {
      for (const row of db.prepare('PRAGMA table_info(threads)').all()) {
        if (row?.name) cols.add(String(row.name));
      }
    } catch {}

    if (!cols.has('id')) return byId;
    const wanted = [
      'id',
      'created_at',
      'updated_at',
      'created_at_ms',
      'updated_at_ms',
      'cwd',
      'tokens_used',
      'archived',
      'model',
      'project_id',
      'attached_thread_parent_id',
      'source',
    ].filter((c) => cols.has(c));

    const rows = db.prepare(`SELECT ${wanted.join(', ')} FROM threads`).all();
    for (const row of rows) {
      const id = String(row.id || '').trim().toLowerCase();
      if (!id) continue;
      const updatedMs = toMs(row.updated_at_ms) || toMs(row.updated_at) || toMs(row.created_at_ms) || toMs(row.created_at);
      const proj = (row.project_id && projectNames.get(String(row.project_id))) || sanitizeProjectName(row.cwd);
      const isSub =
        subagentIds.has(id) ||
        Boolean(row.attached_thread_parent_id) ||
        String(row.source || '').toLowerCase().includes('subagent');
      byId.set(id, {
        id,
        updatedMs,
        project: proj,
        tokensUsed: safeInt(row.tokens_used),
        archived: Boolean(row.archived),
        model: typeof row.model === 'string' ? row.model.trim() : '',
        subagent: isSub,
      });
    }
  } catch {
    // Ignore busy/unavailable SQLite snapshot and fall back cleanly to JSONL files
  } finally {
    try {
      db?.close();
    } catch {}
  }

  return byId;
}

function readCacheFile(cachePath) {
  try {
    if (!fs.existsSync(cachePath)) return { version: CACHE_VERSION, files: Object.create(null) };
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (parsed?.version !== CACHE_VERSION || !parsed.files || typeof parsed.files !== 'object') {
      return { version: CACHE_VERSION, files: Object.create(null) };
    }
    return { version: CACHE_VERSION, files: parsed.files };
  } catch {
    return { version: CACHE_VERSION, files: Object.create(null) };
  }
}

export function createHomeStatsReader({ homeDir = os.homedir() } = {}) {
  let cachedSnap = null;
  let lastRefreshAt = 0;
  let pending = null, worker = null;

  function refresh({ force = false } = {}) {
    if (pending) return pending;
    if (!force && cachedSnap && Date.now() - lastRefreshAt < MIN_REFRESH_MS) return Promise.resolve(cachedSnap);
    pending = new Promise((resolve,reject) => {
      worker = new Worker(new URL('./stats-worker.mjs',import.meta.url), { workerData:homeDir });
      worker.once('message', snap => {
        cachedSnap = snap;
        lastRefreshAt = Date.now();
        resolve(snap);
      });
      worker.once('error',reject);
      worker.once('exit',()=>reject(Error('Stats worker closed')));
    }).finally(()=>{ pending = worker = null; });
    return pending;
  }
  return {refresh, cancel() { cachedSnap = null; return worker?.terminate(); }};
}

export async function aggregateHomeStats(homeDir) {
    const now = Date.now();
    const codexDir = path.join(homeDir, '.codex');
    const paths = ensureDataDirs(homeDir);
    const cachePath = path.join(paths.root, 'home-stats-cache.json');
    const diskCache = readCacheFile(cachePath);
    const nextCacheFiles = Object.create(null);
    let cacheDirty = false;

    const sqliteMeta = await readSqliteThreadMetadata(codexDir);
    const activeFiles = listRolloutFiles(path.join(codexDir, 'sessions')).map((f) => ({ ...f, archivedDir: false }));
    const archivedFiles = listRolloutFiles(path.join(codexDir, 'archived_sessions')).map((f) => ({ ...f, archivedDir: true }));
    const allFiles = [...activeFiles, ...archivedFiles];

    const recordsByThread = new Map();

    for (const file of allFiles) {
      const match = file.name.match(UUID_RE);
      const threadId = match ? match[1].toLowerCase() : shortId(file.name);
      const cacheKey = `${file.archivedDir ? 'a' : 's'}:${file.name}`;
      const hit = diskCache.files[cacheKey];

      let parsed;
      if (hit && hit.mtimeMs === file.mtimeMs && hit.size === file.size && hit.summary) {
        parsed = hit.summary;
      } else {
        try {
          const raw = fs.readFileSync(file.filePath, 'utf8');
          parsed = parseRolloutUsage(raw, file.mtimeMs);
        } catch {
          continue;
        }
        cacheDirty = true;
      }
      nextCacheFiles[cacheKey] = { mtimeMs: file.mtimeMs, size: file.size, summary: parsed };

      const sql = sqliteMeta.get(threadId);
      const mergedDays = Object.create(null);
      let fileTokens = 0;
      for (const [dayKey, d] of Object.entries(parsed.days || {})) {
        fileTokens += safeInt(d.t);
        mergedDays[dayKey] = {
          t: safeInt(d.t),
          b: safeInt(d.b),
          i: safeInt(d.i),
          c: safeInt(d.c),
          o: safeInt(d.o),
          m: safeInt(d.m),
          ms: d.ms || {},
        };
      }

      if (fileTokens === 0 && sql?.tokensUsed > 0) {
        const dk = toLocalDayKey(sql.updatedMs || file.mtimeMs);
        if (dk) {
          const mId = parsed.model || sql.model || '';
          mergedDays[dk] = {
            t: sql.tokensUsed,
            b: sql.tokensUsed,
            i: 0,
            c: 0,
            o: 0,
            m: parsed.messages || 1,
            ms: mId ? { [mId]: [sql.tokensUsed, sql.tokensUsed, 0, 0, 0] } : {},
          };
          fileTokens = sql.tokensUsed;
        }
      }

      const prev = recordsByThread.get(threadId);
      if (prev && prev._tokens >= fileTokens) continue;
      recordsByThread.set(threadId, {
        id: shortId(threadId),
        archived: Boolean(file.archivedDir || sql?.archived),
        subagent: Boolean(parsed.subagent || sql?.subagent),
        project: sql?.project || parsed.project || '',
        model: parsed.model || sql?.model || '',
        messages: safeInt(parsed.messages),
        updatedMs: Math.max(parsed.lastTs || 0, sql?.updatedMs || 0, file.mtimeMs),
        days: mergedDays,
        _tokens: fileTokens,
      });
    }

    // Add historical SQLite threads whose rollout files were cleaned up
    for (const [threadId, sql] of sqliteMeta.entries()) {
      if (recordsByThread.has(threadId)) continue;
      if (sql.tokensUsed <= 0 && !sql.updatedMs) continue;
      const dk = toLocalDayKey(sql.updatedMs);
      const days = Object.create(null);
      if (dk && sql.tokensUsed > 0) {
        days[dk] = {
          t: sql.tokensUsed,
          b: sql.tokensUsed,
          i: 0,
          c: 0,
          o: 0,
          m: 1,
          ms: sql.model ? { [sql.model]: [sql.tokensUsed, sql.tokensUsed, 0, 0, 0] } : {},
        };
      }
      recordsByThread.set(threadId, {
        id: shortId(threadId),
        archived: sql.archived,
        subagent: sql.subagent,
        project: sql.project,
        model: sql.model,
        messages: sql.tokensUsed > 0 ? 1 : 0,
        updatedMs: sql.updatedMs,
        days,
        _tokens: sql.tokensUsed,
      });
    }

    if (cacheDirty || Object.keys(diskCache.files).length !== Object.keys(nextCacheFiles).length) {
      try {
        atomicWriteFileSync(cachePath, JSON.stringify({ version: CACHE_VERSION, files: nextCacheFiles }));
      } catch {}
    }

    const modelNames = Object.create(null);
    for (const m of readCodexModelCatalog(homeDir)) {
      if (m.slug && m.displayName) modelNames[m.slug] = m.displayName;
    }

    let rateLimits = null;
    try {
      rateLimits = readCodexTelemetry({ homeDir }).rateLimits || null;
    } catch {}

    const records = [];
    let totalTokSig = 0;
    let totalMsgSig = 0;
    for (const rec of recordsByThread.values()) {
      const hasDays = Object.keys(rec.days).length > 0;
      if (!hasDays && rec.messages <= 0) continue;
      totalTokSig += rec._tokens;
      totalMsgSig += rec.messages;
      records.push({
        id: rec.id,
        archived: rec.archived,
        subagent: rec.subagent,
        project: rec.project,
        model: rec.model,
        messages: rec.messages,
        updatedMs: rec.updatedMs,
        days: rec.days,
      });
    }
    records.sort((a, b) => (b.updatedMs || 0) - (a.updatedMs || 0));

    const sig = JSON.stringify([
      records.length,
      totalTokSig,
      totalMsgSig,
      rateLimits?.primary?.usedPercent ?? -1,
      rateLimits?.secondary?.usedPercent ?? -1,
      rateLimits?.primary?.resetsAt ?? 0,
    ]);

    return {
      generatedAt: now,
      modelNames,
      rateLimits,
      records,
      sig,
    };
}
