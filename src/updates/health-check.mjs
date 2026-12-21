/* Codex Prism (macOS) · GPL-3.0-only · Post-update runtime health verification */
import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { CdpSession, HOST_BINDING_NAME, listEligiblePages } from '../cdp/transport.mjs';
import { readRuntimeState } from '../config/store.mjs';
import { readExistingDaemonPid } from '../daemon/daemon-lock.mjs';
import { WINDOW_STATUS } from '../daemon/window-mount.mjs';
import { discoverActiveCodexEndpoint } from '../platform/codex-env.mjs';
import { getScheduledTaskStatus } from '../platform/mac-launcher.mjs';
import { MINIMUM_NODE_VERSION, compareFlexibleVersion } from './release.mjs';

const execFileAsync = promisify(execFile);

export const WINDOW_HEALTH_PROBE = `(() => {
  if (location.protocol !== 'app:' || location.host !== '-' ||
      !['/index.html', '/detached-window.html'].includes(location.pathname) ||
      new URLSearchParams(location.search).get('initialRoute')?.startsWith('/avatar-overlay') ||
      ['extension', 'avatar', 'pet'].includes(document.documentElement?.dataset.codexWindowType)) {
    return { status: 'skip' };
  }
  if (document.readyState === 'loading' || !document.getElementById('root')) {
    return { status: 'pending' };
  }
  const hasDock = Boolean(document.getElementById('codex-prism-dock-host'));
  const hasBinding = typeof window[${JSON.stringify(HOST_BINDING_NAME)}] === 'function' &&
    typeof window.__codexPrismUpdateState === 'function' &&
    typeof window.__codexPrismApplyHostState === 'function';
  const version = typeof window.__codexPrismVersion === 'string' ? window.__codexPrismVersion : '';
  const instance = typeof window.__codexPrismInstance === 'string' ? window.__codexPrismInstance : '';
  return {
    status: hasDock && hasBinding && version ? 'ready' : 'unmounted',
    hasDock,
    hasBinding,
    version,
    instance,
    pathname: location.pathname,
  };
})()`;

export async function verifyBundleInFreshProcess(origin, expectedVersion, {
  execFileImpl = execFileAsync,
  timeoutMs = 15000,
} = {}) {
  const nodeExe = origin?.stableNode || process.execPath;
  const cwd = origin?.stableRoot || origin?.repoRoot;
  if (!cwd) throw Error('Missing install root for bundle verification');
  await execFileImpl(
    nodeExe,
    [
      '--input-type=module',
      '-e',
      "import {BASE_VERSION,compileRuntimeBundle} from './src/runtime/bundle-compiler.mjs';" +
      "if(BASE_VERSION !== process.argv[1]) throw Error('version');" +
      'const b = compileRuntimeBundle(); if(!b?.version || !b?.script) throw Error("bundle");',
      expectedVersion,
    ],
    { cwd, timeout: timeoutMs }
  );
  return { ok: true, version: expectedVersion };
}

export async function runRuntimeHealthCheck({
  homeDir = os.homedir(),
  origin,
  targetVersion,
  minimumNode = MINIMUM_NODE_VERSION,
  previousInstance = '',
  waitMs = 8000,
  pollIntervalMs = 250,
  requireLaunchAgent = false,
  checkWindows = true,
  deps = {},
} = {}) {
  const {
    nodeVersion = process.versions.node,
    verifyBundle = verifyBundleInFreshProcess,
    getTaskStatus = getScheduledTaskStatus,
    readDaemonPid = readExistingDaemonPid,
    readState = readRuntimeState,
    discoverEndpoint = discoverActiveCodexEndpoint,
    listPages = listEligiblePages,
    probePage,
    sleep = (ms) => new Promise(r => setTimeout(r, ms)),
  } = deps;

  const checks = {
    node: { ok: false, actual: nodeVersion, required: minimumNode },
    bundle: { ok: false },
    launchAgent: { ok: false, required: requireLaunchAgent },
    daemonVersion: { ok: false, expected: targetVersion, actual: '', pid: 0 },
    windowStatus: { ok: false, status: '' },
    dock: { ok: false },
    binding: { ok: false },
    multiWindow: { ok: false, total: 0, healthy: 0 },
  };
  const failures = [];

  // 1. Node.js version check
  try {
    checks.node.ok = compareFlexibleVersion(nodeVersion, minimumNode) >= 0;
  } catch {
    checks.node.ok = false;
  }
  if (!checks.node.ok) failures.push('node');

  // 2. Fresh bundle compile & version check
  try {
    await verifyBundle(origin, targetVersion);
    checks.bundle.ok = true;
  } catch (err) {
    checks.bundle.ok = false;
    checks.bundle.error = err?.message || String(err);
    failures.push('bundle');
  }

  // 3. LaunchAgent check
  try {
    const task = getTaskStatus(homeDir);
    checks.launchAgent = {
      ok: Boolean(task?.exists && task?.loaded),
      exists: Boolean(task?.exists),
      loaded: Boolean(task?.loaded),
      state: task?.state || 'not-loaded',
      required: requireLaunchAgent,
    };
  } catch (err) {
    checks.launchAgent = { ok: false, required: requireLaunchAgent, error: err?.message || String(err) };
  }
  if (requireLaunchAgent && !checks.launchAgent.ok) failures.push('launchAgent');

  // 4. Daemon running + updated to targetVersion
  let daemonPid = 0;
  let runtimeState = null;
  const deadline = Date.now() + Math.max(0, waitMs);
  while (true) {
    daemonPid = readDaemonPid(homeDir);
    runtimeState = readState(homeDir);
    const versionMatches = runtimeState?.uiVersion === targetVersion;
    const pidMatches = Boolean(daemonPid) && runtimeState?.daemonPid === daemonPid;
    const instanceSwitched = !previousInstance || (runtimeState?.instance && runtimeState.instance !== previousInstance);
    const statusHealthy = ['ready', 'waiting-for-codex', 'waiting-for-window', 'bare-codex-running'].includes(runtimeState?.status);
    if (pidMatches && versionMatches && instanceSwitched && statusHealthy) {
      checks.daemonVersion = {
        ok: true,
        expected: targetVersion,
        actual: runtimeState.uiVersion,
        pid: daemonPid,
        status: runtimeState.status,
        bundleVersion: runtimeState.bundleVersion || '',
        attachedWindows: Number(runtimeState.attachedWindows || 0),
      };
      break;
    }
    if (Date.now() >= deadline) {
      checks.daemonVersion = {
        ok: false,
        expected: targetVersion,
        actual: runtimeState?.uiVersion || '',
        pid: daemonPid,
        status: runtimeState?.status || 'stopped',
      };
      break;
    }
    await sleep(pollIntervalMs);
  }
  if (!checks.daemonVersion.ok) failures.push('daemonVersion');

  // 5-8. Live window status, Dock host, host binding, and multi-window remount verification
  if (!checkWindows) {
    checks.windowStatus = { ok: true, status: 'skipped' };
    checks.dock = { ok: true, skipped: true };
    checks.binding = { ok: true, skipped: true };
    checks.multiWindow = { ok: true, total: 0, healthy: 0, skipped: true };
  } else {
    let endpoint = null;
    try {
      endpoint = await discoverEndpoint({ verifyProcessOwner: true, homeDir });
    } catch {
      endpoint = { reachable: false };
    }

    if (!endpoint?.reachable) {
      // Codex is not open (or running bare). Daemon healthy waiting state is acceptable.
      const acceptable = checks.daemonVersion.ok &&
        ['waiting-for-codex', 'bare-codex-running', 'waiting-for-window'].includes(runtimeState?.status);
      checks.windowStatus = { ok: acceptable, status: runtimeState?.status || 'no-codex' };
      checks.dock = { ok: acceptable, skipped: true };
      checks.binding = { ok: acceptable, skipped: true };
      checks.multiWindow = { ok: acceptable, total: 0, healthy: 0, skipped: true };
      if (!acceptable) failures.push('windowStatus');
    } else {
      let pages = [];
      let listFailed = false;
      try {
        pages = await listPages(endpoint.port);
      } catch (err) {
        listFailed = true;
        checks.windowStatus = { ok: false, status: 'list-failed', error: err?.message || String(err) };
        checks.dock = { ok: false, skipped: true };
        checks.binding = { ok: false, skipped: true };
        checks.multiWindow = { ok: false, total: 0, healthy: 0 };
        failures.push('windowStatus');
      }

      if (listFailed) {
        // Keep the list-failed diagnostic intact; never overwrite with no-eligible-pages.
      } else if (pages.length === 0) {
        const acceptable = checks.daemonVersion.ok && runtimeState?.status === 'waiting-for-window';
        checks.windowStatus = { ok: acceptable, status: 'no-eligible-pages' };
        checks.dock = { ok: acceptable, skipped: true };
        checks.binding = { ok: acceptable, skipped: true };
        checks.multiWindow = { ok: acceptable, total: 0, healthy: 0 };
        if (!acceptable) failures.push('windowStatus');
      } else {
        // Retry window probes until the shared deadline so newly restarted daemons
        // have time to finish mounting every open main/detached Codex window.
        let eligibleCount = 0;
        let healthyCount = 0;
        let allDock = true;
        let allBinding = true;
        let allStatus = true;
        let windowReports = [];
        let currentPages = pages;

        while (true) {
          eligibleCount = 0;
          healthyCount = 0;
          allDock = true;
          allBinding = true;
          allStatus = true;
          windowReports = [];

          const freshState = readState(homeDir);
          if (freshState?.uiVersion === targetVersion) runtimeState = freshState;
          const expectedBundle = runtimeState?.bundleVersion || '';

          for (const page of currentPages) {
            let result;
            try {
              if (probePage) {
                result = await probePage(page, endpoint.port);
              } else {
                const session = new CdpSession(page.webSocketDebuggerUrl, endpoint.port);
                try {
                  await session.connect();
                  result = await session.evaluate(WINDOW_HEALTH_PROBE, { timeoutMs: 3000 });
                } finally {
                  session.close();
                }
              }
            } catch (err) {
              result = { status: 'error', error: err?.message || String(err) };
            }
            if (result?.status === 'skip') continue;
            eligibleCount++;
            const versionOk = !expectedBundle || !result?.version || result.version === expectedBundle;
            const ok = result?.status === 'ready' && Boolean(result.hasDock) && Boolean(result.hasBinding) && versionOk;
            if (ok) healthyCount++;
            if (!result?.hasDock) allDock = false;
            if (!result?.hasBinding) allBinding = false;
            if (!ok) allStatus = false;
            windowReports.push({
              id: page.id,
              ok,
              status: result?.status || 'unknown',
              hasDock: Boolean(result?.hasDock),
              hasBinding: Boolean(result?.hasBinding),
            });
          }

          const allReady = eligibleCount === 0 || (allStatus && allDock && allBinding && healthyCount === eligibleCount);
          if (allReady || Date.now() >= deadline) break;
          await sleep(pollIntervalMs);
          try {
            const refreshed = await listPages(endpoint.port);
            if (Array.isArray(refreshed) && refreshed.length > 0) currentPages = refreshed;
          } catch {}
        }

        const hasWindows = eligibleCount > 0;
        checks.windowStatus = {
          ok: hasWindows ? allStatus : true,
          status: allStatus ? 'ready' : 'degraded',
          windows: windowReports,
        };
        checks.dock = { ok: hasWindows ? allDock : true };
        checks.binding = { ok: hasWindows ? allBinding : true };
        checks.multiWindow = {
          ok: hasWindows ? healthyCount === eligibleCount : true,
          total: eligibleCount,
          healthy: healthyCount,
        };

        if (!checks.windowStatus.ok) failures.push('windowStatus');
        if (!checks.dock.ok) failures.push('dock');
        if (!checks.binding.ok) failures.push('binding');
        if (!checks.multiWindow.ok) failures.push('multiWindow');
      }
    }
  }

  return {
    ok: failures.length === 0,
    checkedAt: new Date().toISOString(),
    targetVersion,
    failures,
    checks,
    windowStatusExpression: WINDOW_STATUS,
  };
}
