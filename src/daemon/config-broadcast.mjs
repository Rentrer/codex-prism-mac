/* Codex Prism · GPL-3.0-only */
import crypto from 'node:crypto';
import { appendLog, readConfig, readPreviews } from '../config/store.mjs';
import { activeMediaKey, transferWallpaper } from './wallpaper-media.mjs';
import { wantsHomeStats } from './telemetry-push.mjs';

export function createConfigBroadcast({ homeDir, sessions, homeStatsReader, isStopping }) {
  function computeConfigRev(cfg) {
    return crypto.createHash('sha256').update(JSON.stringify(cfg)).digest('hex').slice(0, 12);
  }

  const currentMediaKey = cfg => activeMediaKey(cfg, homeDir);

  // Serialize the chunk stream per window. Initial sync, a gallery click and a
  // poll can otherwise interleave chunks in the same renderer buffer.
  function pushStateToSession(entry, cfg, forceMedia = false) {
    const queued = entry.sync;
    const send = () => {
      if (entry.session.closed || isStopping()) return;
      return deliver(entry, queued ? readConfig(homeDir) : cfg, forceMedia);
    };
    // Only the caller receives its delivery error. Other operations wait for
    // completion, including mount, which must not inherit a previous failure.
    const pending = Promise.resolve(queued).then(send, send);
    const clear = () => { if (entry.sync === tail) entry.sync = null; };
    const tail = pending.then(clear, clear);
    entry.sync = tail;
    return pending;
  }

  async function deliver(entry, cfg, forceMedia) {
    const { session } = entry;
    const rev = computeConfigRev(cfg);
    const mKey = currentMediaKey(cfg);
    const needMedia = forceMedia || entry.pushedMediaKey !== mKey;

    const libraryKey = cfg.wallpaper.library.map(x => x.file).join('|');
    const payloadCfg = { ...cfg, _revision: rev };
    if (forceMedia || entry.libraryKey !== libraryKey) payloadCfg._thumbs = readPreviews(cfg.wallpaper, homeDir);
    try {
      if (needMedia && mKey) await transferWallpaper(session, cfg, homeDir, isStopping);
      if (session.closed || isStopping()) return;
      const clearMedia = needMedia && !mKey ? 'delete window.__codexPrismIncomingMedia; ' : '';
      const applied=await session.evaluate(clearMedia +
        `window.__codexPrismApplyHostState && window.__codexPrismApplyHostState(${JSON.stringify(payloadCfg)}, ${JSON.stringify(needMedia)})`,
        { awaitPromise: true, timeoutMs: 15000 }
      );
      if (session.closed || isStopping()) return;
      if(applied!==true)throw Error('Renderer did not accept Prism state');
    } catch (err) {
      // A timeout may be a lost acknowledgement. Invalidate the snapshot so
      // the next poll can repair even a change back to the previous wallpaper.
      entry.pushedRevision = '';
      if (needMedia) {
        entry.pushedMediaKey = null;
        if (mKey && !session.closed && !isStopping()) {
          try { await session.evaluate('delete window.__codexPrismIncomingMedia', {timeoutMs:1000}); } catch {}
        }
      }
      throw err;
    }
    entry.libraryKey = libraryKey;
    entry.pushedRevision = rev;
    entry.pushedMediaKey = mKey;
  }

  async function broadcastState(cfg, { forceMedia = false, skipEntry = null } = {}) {
    if (isStopping()) return;
    if (!wantsHomeStats(cfg)) homeStatsReader.cancel();
    let first = true;
    for (const entry of sessions.values()) {
      if (isStopping()) break;
      if (entry === skipEntry || entry.session.closed) continue;
      if (entry.attaching) {
        entry.resyncAfterMount = true;
        entry.forceMediaAfterMount ||= forceMedia;
        continue;
      }
      if (!entry.ready) continue;
      try {
        const current = first ? cfg : readConfig(homeDir);
        first = false;
        await pushStateToSession(entry, current, forceMedia);
      } catch (err) {
        appendLog(`Broadcast sync warning: ${err?.message || err}`, homeDir);
      }
    }
  }

  return { computeConfigRev, currentMediaKey, pushStateToSession, broadcastState };
}
