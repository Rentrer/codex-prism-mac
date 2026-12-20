/* Codex Prism · GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { lookupSqliteRolloutEntry, listRecentRolloutFiles } from './rollout-index.mjs';
import { normalizeUsage, rolloutMetadata, turnTiming, HISTORY_SIZE, recentTimings, parseRolloutTail, summarizeRolloutRows } from './rollout-parser.mjs';
import { readTailChunk, extractThreadIdFromRolloutName, sanitizeThreadId } from './utils.mjs';

const TAIL_BYTES_FAST = 196_608;
const TAIL_BYTES_DEEP = 1_048_576;
const fileSummaryCache = new Map(); // filePath -> { stamp, summary }
// Walk backwards without retaining long tool outputs. Incomplete records never
// cross the scan budget. A fork cannot inherit past an unexamined gap.
function recoverContext(entry, codexDir, files, cutoff = Infinity, visited = new Set(), budget = {left:32*1024*1024}) {
  if (!entry || visited.size >= 8 || visited.has(entry.filePath)) return null;
  visited.add(entry.filePath);
  const timing = turnTiming();
  const history = recentTimings();
  const metadata = {};
  let tokenCount = null;
  const finish = () => tokenCount ? {...metadata,tokenCount:{...tokenCount,...timing.metrics()},recentTurns:history.points} : null;
  const boundary = timestamp => {
    const result = finish() || {compacted:true,tokenCount:null};
    const at = Date.parse(timestamp);
    if (Number.isFinite(at)) result.compactedAt = at;
    return result;
  };
  let fd, end = entry.size, lineEnd = end, carry = '', oversized = false;
  // Revisit oversized rows in bounded chunks so fields after a body and
  // reordered compaction headers remain visible without joining fragments.
  function* rowChunks(start, stop) {
    const buf = Buffer.allocUnsafe(TAIL_BYTES_FAST);
    const decoder = new StringDecoder('utf8');
    while (start < stop) {
      const n = Math.min(buf.length, stop - start);
      if (fs.readSync(fd,buf,0,n,start) !== n) throw Error('Incomplete rollout row');
      yield decoder.write(buf.subarray(0,n));
      start += n;
    }
    yield decoder.end();
  }
  try {
    fd = fs.openSync(entry.filePath,'r');
    while (end > 0 && budget.left > 0) {
      const length = Math.min(end, TAIL_BYTES_FAST, budget.left);
      end -= length;
      budget.left -= length;
      const buf = Buffer.allocUnsafe(length);
      if (fs.readSync(fd,buf,0,length,end) !== length) return null;
      const rows = buf.toString('latin1').split('\n');
      let pos = end + length;
      for (let i=rows.length-1; i>=0; i--) {
        pos -= rows[i].length;
        carry = rows[i] + carry;
        if (i === 0 && end > 0) {
          if (!oversized && carry.length > TAIL_BYTES_DEEP) {
            oversized=true;
          }
          if (oversized) carry='';
          break;
        }
        const start = pos, stop = lineEnd;
        pos = lineEnd = start - 1;
        // Latin-1 above keeps byte offsets exact when splitting backwards.
        // Decode only after we have both ends of a UTF-8 sequence.
        if (!oversized && !carry) continue;
        const row=rolloutMetadata(oversized ? rowChunks(start,stop) : Buffer.from(carry,'latin1').toString('utf8'));
        carry = '';
        oversized = false;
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
        if (row.type === 'compacted' || (row.type === 'event_msg' && row.payload?.type === 'context_compacted')) {
          if (Number.isSafeInteger(row.ordinal) && row.ordinal >= cutoff) continue;
          return boundary(row.timestamp);
        }
        if (cutoff !== Infinity && (!Number.isSafeInteger(row.ordinal) || row.ordinal >= cutoff)) continue;
        if (cutoff === Infinity && row.type === 'turn_context' && !metadata.turnContext) {
          const {turnContext} = summarizeRolloutRows([row]);
          if (turnContext) metadata.turnContext = turnContext;
        }
        if (row.type !== 'event_msg' || !row.payload) continue;
        const ts = Date.parse(row.timestamp);
        if (cutoff === Infinity) history.observe(row.payload,ts);
        if (row.payload.type === 'token_count') {
          const usage = normalizeUsage(row.payload.info?.last_token_usage);
          if (!usage) continue;
          if (!tokenCount) {
            const sample = summarizeRolloutRows([row]);
            tokenCount = sample.tokenCount;
            if (cutoff === Infinity && sample.rateLimits) metadata.rateLimits = sample.rateLimits;
          }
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

export { TAIL_BYTES_FAST, fileSummaryCache, recoverContext, readRolloutSummary };
