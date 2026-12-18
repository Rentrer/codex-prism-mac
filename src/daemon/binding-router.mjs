/* Codex Prism · GPL-3.0-only */
import { createDefaultConfig } from '../config/schema.mjs';
import { appendLog, clearWallpaper, readConfig, updateConfigPatch, writeConfig } from '../config/store.mjs';
import { selectWallpaperFile } from './wallpaper-media.mjs';
import { UPDATE_ACCESS } from '../runtime/bundle-compiler.mjs';
import { createWallpaperUpload } from './wallpaper-upload.mjs';
import { sanitizeThreadId } from './codex-telemetry.mjs';

export function createBindingRouter({
  homeDir, isStopping, showUpdate, updater, pushTelemetry, pushHomeStats, configSync, revision,
}) {
  const { computeConfigRev, currentMediaKey, pushStateToSession, broadcastState } = configSync;
  const handleUpload = createWallpaperUpload(homeDir, cfg => {
    revision.current = computeConfigRev(cfg);
    broadcastState(cfg, { forceMedia: true }).catch(() => {});
  });
  function handleBindingPayload(entry, rawPayload) {
    let msg;
    try {
      msg = JSON.parse(rawPayload);
    } catch {
      return;
    }
    const type = String(msg?.type || '');
    if (entry.attaching && type === 'requestTelemetry') {
      if (typeof msg.threadId === 'string') entry.threadId = sanitizeThreadId(msg.threadId);
      entry.pendingTelemetry = true;
      entry.pendingTelemetryForce = Boolean(entry.pendingTelemetryForce || msg.force);
      return;
    }
    if (!entry.ready || entry.session.closed || isStopping()) return;
    if (type==='uiUpdate') {
      if(!isStopping() && !entry.attaching && !entry.session.closed && msg.access===UPDATE_ACCESS) {
        updater.command(entry,msg).catch(()=>{});
      }
      return;
    }
    if (type === 'requestSync') {
      if (entry.attaching) return;
      const cfg = readConfig(homeDir);
      showUpdate(entry,updater.state());
      pushTelemetry(entry, false, true);
      if (cfg.enabled && cfg.homeStudio) pushHomeStats(entry, false).catch(() => {});
      pushStateToSession(entry, cfg, true).catch((err) => {
        appendLog(`Initial sync warning: ${err?.message || err}`, homeDir);
      });
      return;
    }
    if (type === 'requestTelemetry') {
      if (entry.attaching) return;
      if (typeof msg.threadId === 'string') entry.threadId = sanitizeThreadId(msg.threadId);
      pushTelemetry(entry, Boolean(msg.force), true);
      return;
    }
    if (type === 'requestHomeStats') {
      if (entry.attaching) {
        entry.pendingHomeStats = true;
        return;
      }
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
