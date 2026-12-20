#!/usr/bin/env node
/**
 * Codex Prism CLI
 * Subcommands: install [--launch] | uninstall [--purge] | launch [--restart] | manage | daemon | stop | status | doctor [--json] | probe
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';
import { BASE_VERSION, compileRuntimeBundle } from '../src/runtime/bundle-compiler.mjs';
import { getPaths, readConfig, readRuntimeState } from '../src/config/store.mjs';
import { runDaemon } from '../src/daemon/daemon.mjs';
import { daemonStatus, readExistingDaemonPid, stopDaemonAndWait } from '../src/daemon/daemon-lock.mjs';
import { discoverActiveCodexEndpoint } from '../src/platform/codex-env.mjs';
import {
  getScheduledTaskStatus,
  installEntrypoints,
  isInstalled,
  launchCodexAndEnsureDaemon,
  startDaemonDetached,
  uninstallEntrypoints,
} from '../src/platform/mac-launcher.mjs';
import { probeCodexCompat } from '../src/tools/probe-codex-compat.mjs';
import {
  collectDoctorReport,
  formatDoctorReport,
  runInteractiveManager,
} from '../src/tools/mac-manager.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'status';
const flags = new Set(args.slice(1));

async function cmdInstall() {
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
      if (state.attachedWindows > 0 || i >= 8) break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  const ok=!!daemonPid && state?.daemonPid===daemonPid && state.instance && state.instance!==previous &&
    state.uiVersion===expected && ['ready','waiting-for-codex','waiting-for-window','bare-codex-running'].includes(state.status);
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
        ...(launch ? { launch } : {}),
      },
      null,
      2
    )
  );
}

async function cmdUninstall() {
  const purge = flags.has('--purge');
  const stopRes = await stopDaemonAndWait();
  const rmRes = uninstallEntrypoints({ purge });
  console.log(JSON.stringify({ ok: true, stop: stopRes, ...rmRes }, null, 2));
}

async function cmdStatus() {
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
  const report = await collectDoctorReport();
  if (flags.has('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(formatDoctorReport(report, { color: Boolean(process.stdout.isTTY) }));
}

switch (cmd) {
  case 'install':
    await cmdInstall();
    break;
  case 'uninstall':
    await cmdUninstall();
    break;
  case 'launch':
    console.log(JSON.stringify(await launchCodexAndEnsureDaemon(undefined, { restart: flags.has('--restart'), forceStuck: flags.has('--force-stuck') }), null, 2));
    break;
  case 'manage':
    await runInteractiveManager();
    break;
  case 'daemon':
    await runDaemon();
    break;
  case 'stop':
    console.log(JSON.stringify(await stopDaemonAndWait(), null, 2));
    break;
  case 'status':
    await cmdStatus();
    break;
  case 'doctor':
    await cmdDoctor();
    break;
  case 'probe': {
    const res = await probeCodexCompat();
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    break;
  }
  default:
    console.log('Usage: node bin/codex-prism.mjs <install [--launch] [--restart]|uninstall [--purge]|launch [--restart]|manage|daemon|stop|status|doctor [--json]|probe>');
    break;
}
