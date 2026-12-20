/* Codex Prism · GPL-3.0-only */
import fs from 'node:fs';
import { createDefaultConfig } from '../config/schema.mjs';
import { appendLog, clearWallpaper, getPaths, readConfig, updateConfigPatch, writeConfig } from '../config/store.mjs';
import { selectWallpaperFile } from './wallpaper-media.mjs';
import { UPDATE_ACCESS } from '../runtime/bundle-compiler.mjs';
import { createWallpaperUpload } from './wallpaper-upload.mjs';
import { sanitizeThreadId } from './codex-telemetry.mjs';

export function createBindingRouter({
  homeDir, isStopping, showUpdate, updater, pushTelemetry, pushHomeStats, configSync, revision, syncTaskActivity,
}) {
  const { computeConfigRev, currentMediaKey, pushStateToSession, broadcastState } = configSync;
  const handleUpload = createWallpaperUpload(homeDir, cfg => {
    revision.current = computeConfigRev(cfg);
    broadcastState(cfg, { forceMedia: true }).catch(() => {});
  });
  function sendRecentLogs(entry) {
    if (entry.session.closed || isStopping()) return;
    let tail = '';
    try {
      const { logFile } = getPaths(homeDir);
      if (fs.existsSync(logFile)) {
        const raw = fs.readFileSync(logFile, 'utf8');
        tail = raw.split(/\r?\n/).filter(Boolean).slice(-30).join('\n').slice(-8192);
      }
    } catch {}
    entry.session.evaluate('window.__codexPrismUpdateLogs?.(' + JSON.stringify(tail) + ')').catch(() => {});
  }
  function handleBindingPayload(entry, rawPayload) {
    let msg;
    try {
      msg = JSON.parse(rawPayload);
    } catch {
      return;
    }
    const type = String(msg?.type || '');
    if (entry.session.closed || isStopping()) return;
    if (entry.attaching) {
      // Read requests are satisfied by the successful mount. Never accept
      // writes from an old or partially installed renderer.
      if (type === 'requestTelemetry') {
        if (typeof msg.threadId === 'string') entry.threadId = sanitizeThreadId(msg.threadId);
        entry.pendingTelemetryForce ||= Boolean(msg.force);
      } else if (type === 'requestHomeStats') {
        entry.pendingHomeStats ||= Boolean(msg.force);
      } else if (['patchConfig','resetConfig','wallpaperClear'].includes(type)) {
        entry.resyncAfterMount = true;
      } else if (type === 'wallpaperCommit') {
        entry.session.evaluate('window.__codexPrismMediaError?.("failed")').catch(() => {});
      }
      return;
    }
    if (!entry.ready) return;
    if (type==='uiUpdate') {
      if(msg.access===UPDATE_ACCESS) {
        const action = String(msg.action || '');
        if (action === 'readLogs') {
          sendRecentLogs(entry);
          return;
        }
        if (action === 'check') entry.reopen = true;
        else if (['dismiss', 'cancelWait', 'skip', 'unskip', 'remindLater'].includes(action)) entry.reopen = false;
        const run = async () => {
          if (['upgrade', 'install', 'apply'].includes(action) && !msg.confirmBusy && syncTaskActivity) {
            await syncTaskActivity();
          }
          await updater.command(entry, msg);
        };
        run().catch(()=>{});
      }
      return;
    }
    if (type === 'requestSync') {
      const cfg = readConfig(homeDir);
      showUpdate(entry,updater.state());
      pushTelemetry(entry, false, true);
      pushStateToSession(entry, cfg, true, { deferMedia:true }).catch((err) => {
        appendLog(`Initial sync warning: ${err?.message || err}`, homeDir);
      });
      return;
    }
    if (type === 'requestTelemetry') {
      if (typeof msg.threadId === 'string') entry.threadId = sanitizeThreadId(msg.threadId);
      pushTelemetry(entry, Boolean(msg.force), true);
      return;
    }
    if (type === 'requestHomeStats') {
      pushHomeStats(entry, Boolean(msg.force), true).catch(() => {});
      return;
    }
    if (type === 'patchConfig') {
      const patch = msg.patch;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;
      if (patch.wallpaper && typeof patch.wallpaper !== 'object') return;
      if (patch.wallpaper) {
        const { wallpaper } = readConfig(homeDir);
        selectWallpaperFile(wallpaper, patch.wallpaper);
      }
      const nextCfg = updateConfigPatch(patch, homeDir);
      revision.current = computeConfigRev(nextCfg);
      const mediaChange = currentMediaKey(nextCfg) !== entry.pushedMediaKey;
      if (!mediaChange && !entry.sync) entry.pushedRevision = revision.current;
      broadcastState(nextCfg, { skipEntry: mediaChange || entry.sync ? null : entry }).catch(() => {});
      return;
    }
    if (type === 'resetConfig') {
      const cur = readConfig(homeDir);
      const def = createDefaultConfig();
      // Preserve imported wallpaper reference unless user removes it explicitly
      def.wallpaper = { ...def.wallpaper, file: cur.wallpaper.file, name: cur.wallpaper.name, mime: cur.wallpaper.mime, kind: cur.wallpaper.kind, library: cur.wallpaper.library, favorites: cur.wallpaper.favorites, recent: cur.wallpaper.recent, enabled: false };
      const nextCfg = writeConfig(def, homeDir);
      revision.current = computeConfigRev(nextCfg);
      broadcastState(nextCfg, { forceMedia: false }).catch(() => {});
      return;
    }
    if (type === 'wallpaperClear') {
      const nextCfg = clearWallpaper(homeDir, msg.file);
      revision.current = computeConfigRev(nextCfg);
      // Deleting an unrelated import only changes the gallery, not the playing video.
      broadcastState(nextCfg).catch(() => {});
      return;
    }
    handleUpload(entry, msg);
  }
  return handleBindingPayload;
}
