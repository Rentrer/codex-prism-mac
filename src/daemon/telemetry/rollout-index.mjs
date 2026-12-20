/* Codex Prism · GPL-3.0-only */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { safeStat } from './utils.mjs';

const MAX_SESSION_SCAN = 2_000;
const INDEX_TTL_MS = 8_000;
const SQLITE_LOOKUP_TTL_MS = 3_000;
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

export function findLatestStateDb(codexDir) {
  let names;
  try {
    names = fs.readdirSync(codexDir, {withFileTypes:true}).filter(entry => entry.isFile()).map(entry => entry.name);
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

export { INDEX_TTL_MS, missingThreadCache, listRecentRolloutFiles };
