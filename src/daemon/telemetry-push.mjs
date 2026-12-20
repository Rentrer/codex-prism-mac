/* Codex Prism · GPL-3.0-only */
import { readConfig } from '../config/store.mjs';

export const wantsHomeStats = cfg => Boolean(cfg.enabled && cfg.homeStudio);
export const wantsTelemetry = cfg => Boolean(cfg.enabled && (cfg.contextVial || cfg.taskIsland || cfg.homeStudio));

export function createTelemetryPush({ homeDir, telemetryReader, homeStatsReader, isStopping }) {
  async function pushTelemetry(entry, force = false, deliver = false) {
    if (!entry || entry.session.closed || isStopping()) return Promise.resolve();
    const generation = entry.generation;
    let payload;
    try {
      const cfg=readConfig(homeDir);
      if (!wantsTelemetry(cfg)) return;
      const threadId=entry.threadId || '';
      const ticket=entry.telemetryTicket=Symbol();
      payload=await telemetryReader.read({threadId,force,includeConfig:cfg.contextVial});
      if (!payload || entry.generation!==generation || entry.telemetryTicket!==ticket || threadId!==(entry.threadId || '') ||
          isStopping() || entry.session.closed || !wantsTelemetry(readConfig(homeDir))) return;
      entry.lastTelemetryAt=Date.now();
    } catch {
      return Promise.resolve();
    }
    if (!force && !deliver && entry.pushedTelemetrySig === payload.sig) return Promise.resolve();
    entry.pushedTelemetrySig = payload.sig;

    return entry.session
      .evaluate('window.__codexPrismTelemetry?.(' + JSON.stringify(payload) + ')')
      .catch(() => {
        if (entry.generation===generation) entry.pushedTelemetrySig = '';
      });
  }
  async function pushHomeStats(entry, force = false, deliver = false) {
    if (!entry || entry.session.closed || isStopping()) return;
    const generation = entry.generation;
    let payload;
    try {
      if (!wantsHomeStats(readConfig(homeDir))) return;
      payload = await homeStatsReader.refresh({ force });
      if (entry.generation!==generation || isStopping() || entry.session.closed || !wantsHomeStats(readConfig(homeDir))) return;
    } catch {
      return;
    }
    if (!force && !deliver && entry.pushedHomeStatsSig === payload.sig) return;
    entry.pushedHomeStatsSig = payload.sig;
    await entry.session
      .evaluate('window.__codexPrismHomeStats?.(' + JSON.stringify(payload) + ')', { timeoutMs: 5000 })
      .catch(() => {
        if (entry.generation===generation) entry.pushedHomeStatsSig = '';
      });
  }
  return { pushTelemetry, pushHomeStats };
}
