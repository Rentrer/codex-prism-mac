/* Codex Prism · GPL-3.0-only */
import { HOST_BINDING_NAME } from '../cdp/transport.mjs';
import { UI_INSTANCE } from '../runtime/bundle-compiler.mjs';

export const POLL_MS = 2500;
export const STEADY_POLL_MS = 5000;
export const FAST_POLL_MS = 120;

export function windowPollDelay(readyCount, complete, fast) {
  if (readyCount && complete) return STEADY_POLL_MS;
  return fast ? FAST_POLL_MS : POLL_MS;
}

// Use one read per poll. Excluded windows can share the main page URL.
export const WINDOW_STATUS = `(() => {
  if (location.protocol!=='app:' || location.host!=='-' ||
      !['/index.html','/detached-window.html'].includes(location.pathname) ||
      new URLSearchParams(location.search).get('initialRoute')?.startsWith('/avatar-overlay') ||
      ['extension','avatar','pet'].includes(document.documentElement?.dataset.codexWindowType)) return 'skip';
  if(document.readyState==='loading' || !document.getElementById('root'))return 'pending';
  return typeof window[${JSON.stringify(HOST_BINDING_NAME)}]==='function' &&
    window.__codexPrismInstance===${JSON.stringify(UI_INSTANCE)} &&
    typeof window.__codexPrismUpdateState==='function' &&
    typeof window.__codexPrismApplyHostState==='function' &&
    document.getElementById('codex-prism-dock-host') && window.__codexPrismVersion || '';
})()`;

export function createWindowMount({ latestConfig, isStopping, showUpdate, updater, pushStateToSession, pushTelemetry, pushHomeStats }) {
  // Serialize UI replacement with wallpaper transfers. A new renderer must
  // report a usable dock, state bridge and the exact expected build.
  async function mount(entry,bundle,cfg) {
    const ensureOpen = () => {
      if (isStopping() || entry.session.closed) throw Error('Window closed');
    };
    entry.attaching=true;
    entry.ready=false;
    if (entry.mediaTimer) { clearTimeout(entry.mediaTimer); entry.mediaTimer = null; }
    entry.generation=(entry.generation || 0)+1;
    entry.threadId='';
    entry.pendingTelemetryForce=false;
    entry.pendingHomeStats=undefined;
    entry.pushedTelemetrySig='';
    entry.pushedHomeStatsSig='';
    try {
      if (entry.sync) await entry.sync.catch(() => {});
      ensureOpen();
      const immediate=await entry.session.installOnNewDocument(bundle.script, isStopping);
      ensureOpen();
      let live=immediate && await entry.session.evaluate(WINDOW_STATUS);
      ensureOpen();
      if (live!==bundle.version && live!=='skip' && live!=='pending') {
        await entry.session.evaluate(bundle.script,{timeoutMs:10000});
        ensureOpen();
        live=await entry.session.evaluate(WINDOW_STATUS);
        ensureOpen();
      }
      if (live!==bundle.version) throw Error('UI health check failed');
      // A different window can change the gallery during injection or transfer.
      let forceMedia=true;
      do {
        entry.resyncAfterMount=false;
        entry.forceMediaAfterMount=false;
        if (latestConfig) cfg=latestConfig();
        await pushStateToSession(entry,cfg,forceMedia,{deferMedia:true});
        ensureOpen();
        await showUpdate(entry,updater.state());
        ensureOpen();
        // Ordinary edits do not need to retransmit a video we just sent.
        forceMedia=entry.forceMediaAfterMount;
      } while (entry.resyncAfterMount);
      entry.bundleVersion=bundle.version;
      entry.ready=true;
      pushTelemetry(entry, Boolean(entry.pendingTelemetryForce), true);
      if (cfg.enabled && cfg.homeStudio && entry.pendingHomeStats!==undefined) {
        pushHomeStats(entry, entry.pendingHomeStats, true).catch(() => {});
      }
    } finally {
      entry.attaching=false;
      entry.pendingTelemetryForce=false;
      entry.pendingHomeStats=undefined;
      entry.forceMediaAfterMount=false;
      entry.resyncAfterMount=false;
    }
  }

  return mount;
}
