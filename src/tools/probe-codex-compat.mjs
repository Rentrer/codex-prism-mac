/**
 * Codex Prism — Read-Only Live DOM & CSS Contract Probe for OpenAI Codex Desktop
 * Performs zero DOM mutations and collects zero user chat/credential text.
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CdpSession, listEligiblePages } from '../cdp/transport.mjs';
import { discoverActiveCodexEndpoint } from '../platform/codex-env.mjs';

const REQUIRED_SELECTORS = Object.freeze({
  appShellFrame: '[data-app-shell-frame]',
  appShellSurface: '[data-app-shell-page-surface="true"]',
  appTitlebar: '[data-app-shell-titlebar="true"]',
  composerVariant: '[data-composer-surface-variant]',
  composerEditable: '[data-composer-surface-variant] :is(.ProseMirror, [contenteditable="true"], textarea)',
});

const OPTIONAL_SELECTORS = Object.freeze({
  appMenuBar: '[data-app-shell-application-menu-bar="true"]',
  userBubble: '.bg-user-message, [class*="_compactMessageBubble_"], [class*="_accentedBubble_"]',
  prismStyles: '#codex-prism-styles',
  prismDockHost: '#codex-prism-dock-host',
  prismMascotHost: '#codex-prism-mascot-host',
});

// Run in the renderer without collecting content. A collapsed sidebar and
// an unpinned dock are both valid, including in detached chat windows.
export function inspectPrismLayout() {
  const flags = document.documentElement.dataset;
  const visible = selector => [...document.querySelectorAll(selector)].filter(node =>
    !node.closest('[hidden],[data-app-shell-active-page="false"]') &&
    node.checkVisibility({ visibilityProperty:true, opacityProperty:true }) && node.offsetWidth && node.offsetHeight);
  const [legacy] = visible('#root [data-app-shell-left-panel-appearance]');
  const [panel261212] = visible('#root .app-shell-left-panel');
  const [aside] = visible('#root [data-app-shell-workspace-row] > aside:has([data-sidebar-navigation-root])');
  const side = legacy || panel261212 || aside;
  const layer = side && getComputedStyle(side,'::before');
  const paint = side && (!legacy && !panel261212 && layer.content==='""' ? layer : getComputedStyle(side));
  const sidebarBlur = paint ? Array.from(paint.backdropFilter.matchAll(/blur\(([\d.]+)px\)/g)).some(m=>Number(m[1])>0) : null;
  const isTransparent = bg => !bg || bg === 'transparent' || /^(?:rgba\([^,]+,[^,]+,[^,]+,\s*0(?:\.0+)?\)|color\([^/]+\/\s*0(?:\.0+)?\))$/.test(bg.trim());
  const [wsRow] = visible('#root [data-app-shell-workspace-row]');
  const [composerBody] = visible('#root [data-composer-surface-variant] [data-composer-body]');
  const [settingsSurface] = visible('#root [data-app-shell-main-surface] [data-settings-panel] [class~="electron:bg-surface"]:not(.settings-dialog-content)');
  const workspaceClear = wsRow ? isTransparent(getComputedStyle(wsRow).backgroundColor) : null;
  const composerBodyClear = composerBody ? isTransparent(getComputedStyle(composerBody).backgroundColor) : null;
  const settingsSurfaceClear = settingsSurface ? isTransparent(getComputedStyle(settingsSurface).backgroundColor) : null;
  const bars = visible('#root header[data-app-shell-titlebar="true"]');
  const issues = [];
  if (flags.codexPrismEnabled === '1' && flags.codexPrismWallpaper === '1') {
    if (!side && visible('#root [data-app-shell-sidebar-open="true"] [data-app-shell-workspace-row] > :is(aside,:has([data-sidebar-navigation-root])):not([data-app-shell-main-surface])').length)
      issues.push('sidebarSurface');
    if (sidebarBlur === false && flags.codexPrismPerfMode !== 'performance') issues.push('sidebarBlur');
    if (paint && Number(paint.getPropertyValue('--codex-prism-panel-alpha'))>0 &&
        /^(?:rgba\(.+,\s*0|.+\/\s*0)\)$/.test(paint.backgroundColor)) issues.push('sidebarTint');
    if (workspaceClear === false) issues.push('workspaceOpaque');
    if (composerBodyClear === false) issues.push('composerBodyOpaque');
    if (settingsSurfaceClear === false) issues.push('settingsSurfaceOpaque');
  }
  if (flags.codexPrismDocked === '1' && bars.some(bar => {
    const row = bar.closest('[data-app-shell-workspace-row]');
    const r = bar.getBoundingClientRect();
    return row && r.top >= 20 && r.right > row.getBoundingClientRect().right + 1;
  })) issues.push('titlebarOverlap');
  return {
    sidebar: legacy ? 'legacy' : panel261212 ? 'left-panel-261212' : aside ? 'workspace' : null,
    sidebarBlur,
    workspaceClear,
    composerBodyClear,
    settingsSurfaceClear,
    visibleTitlebars: bars.length,
    issues,
  };
}

export async function probeCodexCompat({ port = null } = {}) {
  let targetPort = port;
  if (!targetPort) {
    const ep = await discoverActiveCodexEndpoint({ verifyProcessOwner: true });
    if (!ep.reachable) {
      return { ok: false, error: 'codex_cdp_unreachable', message: 'Codex is not running with --remote-debugging-port' };
    }
    targetPort = ep.port;
  }

  const pages = await listEligiblePages(targetPort);
  if (pages.length === 0) {
    return { ok: false, error: 'no_eligible_codex_page', port: targetPort };
  }

  const windows=await Promise.all(pages.map(page=>inspectPage(page,targetPort)
    .catch(()=>({ok:false,pageId:page.id,error:'window_unavailable'}))));
  // Keep the primary fields for CLI clients, but fail if any window fails.
  const primary=windows.find((w,i)=>pages[i].url.startsWith('app://-/index.html')) || windows[0];
  return {...primary,port:targetPort,ok:windows.every(w=>w.ok),windows};
}

async function inspectPage(page,targetPort) {
  const session = new CdpSession(page.webSocketDebuggerUrl, targetPort);
  try {
    await session.connect();
    const expr = `(() => {
      const check = (map) => {
        const out = {};
        for (const [k, sel] of Object.entries(map)) {
          out[k] = document.querySelectorAll(sel).length;
        }
        return out;
      };
      return {
        theme: document.documentElement.getAttribute('data-theme'),
        windowType: document.documentElement.getAttribute('data-codex-window-type'),
        prismVersion: window.__codexPrismVersion || null,
        layout: (${inspectPrismLayout.toString()})(),
        required: check(${JSON.stringify(REQUIRED_SELECTORS)}),
        optional: check(${JSON.stringify(OPTIONAL_SELECTORS)}),
      };
    })()`;
    const res = await session.evaluate(expr);
    const detached=page.url.startsWith('app://-/detached-window.html');
    const missingRequired = Object.entries(res.required)
      .filter(([key,cnt]) => cnt <= 0 && !(detached && ['appMenuBar','appShellSurface'].includes(key)))
      .map(([k]) => k);
    return {
      ok: missingRequired.length === 0 && res.layout.issues.length === 0,
      port: targetPort,
      pageId: page.id,
      theme: res.theme,
      windowType: res.windowType,
      prismVersion: res.prismVersion,
      layout: res.layout,
      required: res.required,
      optional: res.optional,
      missingRequired,
    };
  } finally {
    session.close();
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) &&
    import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const res = await probeCodexCompat();
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exitCode = 1;
}
