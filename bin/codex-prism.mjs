#!/usr/bin/env node
/**
 * Codex Prism CLI
 * Subcommands: install [--launch] | uninstall [--purge] | launch [--restart] | manage | daemon | stop | status | doctor [--json] | probe | update [status|check|download|apply|rollback|dismiss]
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const cmd = args[0] || 'status';
const flags = new Set(args.slice(1));

async function cmdInstall() {
  const [
    { BASE_VERSION, compileRuntimeBundle },
    { readConfig, readRuntimeState },
    { readExistingDaemonPid, stopDaemonAndWait },
    { installEntrypoints, launchCodexAndEnsureDaemon, startDaemonDetached },
  ] = await Promise.all([
    import('../src/runtime/bundle-compiler.mjs'),
    import('../src/config/store.mjs'),
    import('../src/daemon/daemon-lock.mjs'),
    import('../src/platform/mac-launcher.mjs'),
  ]);
  const expected = flags.has('--expect-version') ? args[args.indexOf('--expect-version')+1] : BASE_VERSION;
  if (expected !== BASE_VERSION) throw Error('Unexpected installation version');
  compileRuntimeBundle();
  const previous = readRuntimeState()?.instance;
  await stopDaemonAndWait();
  const entry = installEntrypoints();
  readConfig(); // ensure config.json exists
  startDaemonDetached();

  // Wait up to 6s for daemon PID and live attachment
  let daemonPid = 0;
  let state = null;
  for (let i = 0; i < 24; i++) {
    daemonPid = readExistingDaemonPid();
    state = readRuntimeState();
    if (daemonPid && state?.daemonPid===daemonPid && (state.attachedWindows > 0 || state.status === 'waiting-for-codex' || state.status === 'bare-codex-running')) {
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  const ok=!!daemonPid && state?.daemonPid===daemonPid && state.instance && state.instance!==previous &&
    state.uiVersion===expected && ['ready','waiting-for-codex','waiting-for-window','bare-codex-running'].includes(state.status);
  let rolledBackTo = null;
  if (!ok && flags.has('--expect-version') && !flags.has('--no-rollback')) {
    try {
      const [
        { execFileSync },
        osMod,
        { appendLog },
        { buildFailureInfo, readUpdateState, readVersionPointer, restoreConfigBackupIfNeeded, writeUpdateState, writeVersionPointer },
      ] = await Promise.all([
        import('node:child_process'),
        import('node:os'),
        import('../src/config/store.mjs'),
        import('../src/updates/state-store.mjs'),
      ]);
      const homeDir = osMod.default.homedir();
      const upState = readUpdateState(homeDir);
      const pointer = readVersionPointer(homeDir);
      const prev = upState.previous?.cliPath ? upState.previous : pointer.previous;
      if (prev?.cliPath && prev?.version && prev.version !== BASE_VERSION && fs.existsSync(prev.cliPath)) {
        appendLog(`Install health check failed for v${BASE_VERSION}; rolling back to v${prev.version}`, homeDir);
        await stopDaemonAndWait(5000, homeDir).catch(() => {});
        const backupPath = upState.previous?.configBackupPath || prev.configBackupPath || '';
        if (backupPath) {
          const restoredCfg = restoreConfigBackupIfNeeded(homeDir, backupPath, { force: false });
          if (restoredCfg.restored) {
            appendLog(`Restored pre-upgrade config backup during emergency rollback (${restoredCfg.reason})`, homeDir);
          }
        }
        writeVersionPointer({ active: prev, previous: null, history: pointer.history }, homeDir);
        writeUpdateState({
          ...upState,
          lifecycle: 'rolled-back',
          phase: 'rolled-back',
          pendingHealthCheck: false,
          ownerPid: 0,
          error: buildFailureInfo('rolled-back', `v${BASE_VERSION} failed to start during install`),
        }, homeDir);
        execFileSync(process.execPath, [prev.cliPath, 'install', '--expect-version', prev.version, '--no-rollback'], {
          stdio: 'ignore',
          timeout: 30000,
        });
        rolledBackTo = prev.version;
      }
    } catch (rbErr) {
      try {
        const { appendLog } = await import('../src/config/store.mjs');
        appendLog(`Emergency install rollback failed: ${rbErr?.message || rbErr}`);
      } catch {}
    }
  }
  let launch = null;
  if (ok && flags.has('--launch')) {
    launch = await launchCodexAndEnsureDaemon(undefined, { restart: flags.has('--restart') });
  }
  if(!ok || (launch && !launch.ok)) process.exitCode=1;
  console.log(
    JSON.stringify(
      {
        ...entry,
        ok: ok && (!launch || Boolean(launch.ok)),
        daemonPid,
        daemonAlive: Boolean(daemonPid),
        state,
        ...(rolledBackTo ? { rolledBackTo } : {}),
        ...(launch ? { launch } : {}),
      },
      null,
      2
    )
  );
}

async function cmdUninstall() {
  const [{ stopDaemonAndWait }, { uninstallEntrypoints }] = await Promise.all([
    import('../src/daemon/daemon-lock.mjs'),
    import('../src/platform/mac-launcher.mjs'),
  ]);
  const purge = flags.has('--purge');
  const stopRes = await stopDaemonAndWait();
  const rmRes = uninstallEntrypoints({ purge });
  console.log(JSON.stringify({ ok: true, stop: stopRes, ...rmRes }, null, 2));
}

async function cmdStatus() {
  const [
    { getPaths, readConfig, readRuntimeState },
    { daemonStatus },
    { discoverActiveCodexEndpoint },
    { getScheduledTaskStatus, isInstalled },
  ] = await Promise.all([
    import('../src/config/store.mjs'),
    import('../src/daemon/daemon-lock.mjs'),
    import('../src/platform/codex-env.mjs'),
    import('../src/platform/mac-launcher.mjs'),
  ]);
  const paths = getPaths();
  const {pid:daemonPid,issue:daemonLockIssue} = daemonStatus();
  const state = readRuntimeState();
  const cfg = fs.existsSync(paths.configFile) ? readConfig() : null;
  const endpoint = await discoverActiveCodexEndpoint({ verifyProcessOwner: true });
  const task = getScheduledTaskStatus();
  console.log(
    JSON.stringify(
      {
        installed: isInstalled(),
        dataDir: paths.root,
        daemonPid,
        daemonAlive: Boolean(daemonPid),
        daemonLockIssue,
        scheduledTask: task,
        codexEndpoint: endpoint,
        state,
        wallpaperConfigured: Boolean(cfg?.wallpaper?.file),
        wallpaperEnabled: Boolean(cfg?.wallpaper?.enabled),
      },
      null,
      2
    )
  );
}

async function cmdDoctor() {
  const { collectDoctorReport, formatDoctorReport } = await import('../src/tools/mac-manager.mjs');
  const report = await collectDoctorReport();
  if (flags.has('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(formatDoctorReport(report, { color: Boolean(process.stdout.isTTY) }));
}

async function cmdUpdate() {
  const [
    osMod,
    { probeCodexPackageSync },
    { createFullUpdater },
    { runRuntimeHealthCheck },
    { touchDaemonWake },
  ] = await Promise.all([
    import('node:os'),
    import('../src/platform/codex-env.mjs'),
    import('../src/updates/full-updater.mjs'),
    import('../src/updates/health-check.mjs'),
    import('../src/updates/state-store.mjs'),
  ]);
  const homeDir = osMod.default.homedir();
  const sub = args[1] && !args[1].startsWith('--') ? args[1] : 'status';
  const updater = createFullUpdater({
    homeDir,
    compatMode: false,
    getCodexVersion: () => {
      try { return probeCodexPackageSync({ homeDir })?.version || ''; } catch { return ''; }
    },
    healthCheckImpl: (opts) => runRuntimeHealthCheck(opts),
  });
  if (sub === 'status') {
    console.log(JSON.stringify(updater.state(), null, 2));
    return;
  }
  const allowed = new Set(['check', 'download', 'resume', 'redownload', 'apply', 'upgrade', 'rollback', 'skip', 'unskip', 'dismiss']);
  if (!allowed.has(sub)) {
    console.log('Usage: node bin/codex-prism.mjs update <status|check|download|resume|redownload|apply|rollback|skip|unskip|dismiss> [--confirm-busy] [--version <ver>]');
    process.exitCode = 1;
    return;
  }
  const versionFlagIdx = args.indexOf('--version');
  const version = versionFlagIdx >= 0 ? (args[versionFlagIdx + 1] || '') : '';
  const res = await updater.command(null, {
    action: sub,
    version,
    confirmBusy: flags.has('--confirm-busy'),
  });
  touchDaemonWake(homeDir);
  const state = updater.state();
  console.log(JSON.stringify({ ok: res?.ok !== false && state.lifecycle !== 'failed', result: res, state }, null, 2));
  if (res?.ok === false || state.lifecycle === 'failed') process.exitCode = 1;
}

switch (cmd) {
  case 'install':
    await cmdInstall();
    break;
  case 'uninstall':
    await cmdUninstall();
    break;
  case 'launch': {
    const { launchCodexAndEnsureDaemon } = await import('../src/platform/mac-launcher.mjs');
    console.log(JSON.stringify(await launchCodexAndEnsureDaemon(undefined, { restart: flags.has('--restart'), forceStuck: flags.has('--force-stuck') }), null, 2));
    break;
  }
  case 'manage': {
    const { runInteractiveManager } = await import('../src/tools/mac-manager.mjs');
    await runInteractiveManager();
    break;
  }
  case 'daemon': {
    const { runDaemon } = await import('../src/daemon/daemon.mjs');
    await runDaemon();
    break;
  }
  case 'stop': {
    const { stopDaemonAndWait } = await import('../src/daemon/daemon-lock.mjs');
    console.log(JSON.stringify(await stopDaemonAndWait(), null, 2));
    break;
  }
  case 'status':
    await cmdStatus();
    break;
  case 'doctor':
    await cmdDoctor();
    break;
  case 'probe': {
    const { probeCodexCompat } = await import('../src/tools/probe-codex-compat.mjs');
    const res = await probeCodexCompat();
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    break;
  }
  case 'update':
    await cmdUpdate();
    break;
  default:
    console.log('Usage: node bin/codex-prism.mjs <install [--launch] [--restart]|uninstall [--purge]|launch [--restart]|manage|daemon|stop|status|doctor [--json]|probe|update>');
    break;
}
