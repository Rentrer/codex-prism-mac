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

export function createWindowMount({ isStopping, showUpdate, updater, pushStateToSession, pushTelemetry, pushHomeStats }) {
  // Serialize UI replacement with wallpaper transfers. A new renderer must
  // report a usable dock, state bridge and the exact expected build.
  async function mount(entry,bundle,cfg) {
    entry.attaching=true;
    entry.threadId='';
    entry.pendingTelemetry=false;
    entry.pendingTelemetryForce=false;
    entry.pushedTelemetrySig='';
    try {
      await entry.sync;
      if(isStopping() || entry.session.closed) throw Error('Window closed');
      await entry.session.installOnNewDocument(bundle.script);
      await entry.session.evaluate(bundle.script,{timeoutMs:10000});
      const live=await entry.session.evaluate(WINDOW_STATUS);
      if(live!==bundle.version || isStopping())throw Error('UI health check failed');
      await pushStateToSession(entry,cfg,true);
      if(isStopping() || entry.session.closed)throw Error('Interrupted');
      entry.bundleVersion=bundle.version;
      entry.pushedHomeStatsSig='';
      await showUpdate(entry,updater.state());
      const needForce = Boolean(entry.pendingTelemetryForce);
      entry.pendingTelemetry = false;
      entry.pendingTelemetryForce = false;
      pushTelemetry(entry, needForce, true);
      if (cfg.enabled && cfg.homeStudio) pushHomeStats(entry, true).catch(() => {});
    } finally {
      entry.attaching=false;
      if (entry.pendingTelemetry && !entry.session.closed && !isStopping()) {
        const needForce = Boolean(entry.pendingTelemetryForce);
        entry.pendingTelemetry = false;
        entry.pendingTelemetryForce = false;
        pushTelemetry(entry, needForce, true);
      }
      if (entry.pendingHomeStats && !entry.session.closed && !isStopping()) {
        entry.pendingHomeStats = false;
        pushHomeStats(entry, false).catch(() => {});
      }
    }
  }

  return mount;
}
