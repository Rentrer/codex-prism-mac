/**
 * Codex Prism (macOS) — Read-Only Local Codex Model Catalog & Quota Telemetry
 * Local rollout tails include messages and tool arguments. Only metadata and
 * numeric summaries are returned or cached.
 * Licensed under GPL-3.0-only
 */
import os from 'node:os';
import path from 'node:path';
import { createLimitResolver } from './context-config.mjs';
import { readCodexModelCatalog } from './telemetry/model-catalog.mjs';
import { INDEX_TTL_MS, missingThreadCache, listRecentRolloutFiles, lookupSqliteRolloutEntry } from './telemetry/rollout-index.mjs';
import { projectDirectory } from './telemetry/rollout-parser.mjs';
import { TAIL_BYTES_FAST, fileSummaryCache, recoverContext, readRolloutSummary } from './telemetry/recovery.mjs';
import { safeStat, sanitizeThreadId, extractThreadIdFromRolloutName } from './telemetry/utils.mjs';

export { readCodexModelCatalog, lookupSqliteRolloutEntry, sanitizeThreadId };
export { extractThreadIdFromRolloutName } from './telemetry/utils.mjs';
export { parseRolloutTail, rolloutMetadata } from './telemetry/rollout-parser.mjs';

const RATE_LIMIT_SCAN = 24;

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
    if (!count) sessionSummary = {...sessionSummary,...cached.recovery,
      turnContext:sessionSummary.turnContext ?? cached.recovery.turnContext,
      rateLimits:sessionSummary.rateLimits ?? cached.recovery.rateLimits};
    else if (recovered && recovered.sampledAt === count.sampledAt) {
      sessionSummary = {...sessionSummary,compactedAt:sessionSummary.compactedAt ?? cached.recovery.compactedAt,
        turnContext:sessionSummary.turnContext ?? cached.recovery.turnContext,
        rateLimits:sessionSummary.rateLimits ?? cached.recovery.rateLimits,
        recentTurns:cached.recovery.recentTurns,tokenCount:{...count,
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
          compactedAt: sessionSummary.compactedAt || null,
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
    session?.compactedAt || 0,
    session?.sampledAt || 0,
    session?.model || '',
    session?.effort || '',
    session?.contextWindow || 0,
    session?.lastUsage?.totalTokens || 0,
    session?.lastUsage?.cachedInputTokens ?? null,
    session?.cacheHitRate ?? null,
    session?.avgCacheRate ?? null,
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
