/**
 * Codex Prism — Background Daemon
 * Watches Codex DevToolsActivePort, attaches to main/detached windows, handles live config/wallpaper sync,
 * and cleans up cleanly on stop/uninstall.
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CdpSession, listEligiblePages } from '../cdp/transport.mjs';
import { appendLog, ensureDataDirs, readConfig, writeRuntimeState } from '../config/store.mjs';
import { discoverActiveCodexEndpoint, probeCodexPackage, verifyLoopbackEndpoint } from '../platform/codex-env.mjs';
import { createHomeStatsReader } from './codex-home-stats.mjs';
import { compileRuntimeBundle } from '../runtime/bundle-compiler.mjs';
import { createFullUpdater } from '../updates/full-updater.mjs';
import { acquireDaemonLock, readExistingDaemonPid } from './daemon-lock.mjs';
import { createTelemetryWorker } from './worker-client.mjs';
import { createTelemetryPush, wantsHomeStats } from './telemetry-push.mjs';
import { createConfigBroadcast } from './config-broadcast.mjs';
import { createBindingRouter } from './binding-router.mjs';
import { createWindowMount, windowPollDelay, WINDOW_STATUS, POLL_MS, STEADY_POLL_MS, FAST_POLL_MS } from './window-mount.mjs';

export { acquireDaemonLock, readExistingDaemonPid, stopDaemonAndWait } from './daemon-lock.mjs';
export { createTelemetryWorker, wantsHomeStats, windowPollDelay, WINDOW_STATUS };
export { wantsTelemetry } from './telemetry-push.mjs';

export async function runDaemon({ homeDir = os.homedir() } = {}) {
  const startedAt = Date.now();
  const paths = ensureDataDirs(homeDir);
  const existingPid = readExistingDaemonPid(homeDir);
  if (existingPid) return {ok:true,alreadyRunning:true,pid:existingPid};
  const lock = acquireDaemonLock(homeDir);
  if (!lock) return {ok:true,alreadyRunning:true,pid:readExistingDaemonPid(homeDir)};
  process.once('exit',lock.release);

  let stopping = false;
  const sessions = new Map(); // targetId -> { session, pushedRevision, pushedMediaKey }
  let lastEndpoint = '', lastPort = 0, lastWsPath = '', lastBundle, lastState = '', stateTime = 0;
  let fastUntil = Date.now() + 3000, pollTimer = null, pollResolve = null;
  let nextSourceCheck = 0;
  function wakePoll(fastWindowMs = 0) {
    if (fastWindowMs > 0) fastUntil = Math.max(fastUntil, Date.now() + fastWindowMs);
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    if (pollResolve) { const done = pollResolve; pollResolve = null; done(); }
  }
  function waitPoll(ms) {
    return new Promise((resolve) => {
      pollResolve = resolve;
      pollTimer = setTimeout(() => { pollTimer = null; pollResolve = null; resolve(); }, ms);
    });
  }
  function report(state) {
    state = {...state,instance:lock.id,uiVersion:updater.state().current};
    const value=JSON.stringify(state);
    if(value===lastState && Date.now()-stateTime<60000)return;
    writeRuntimeState(state,homeDir);
    lastState=value;stateTime=Date.now();
  }
  function showUpdate(entry,state,restore=false){
    return entry.session.evaluate('window.__codexPrismUpdateState?.('+JSON.stringify(state)+','+restore+')')
      .catch(()=>{});
  }
  const homeStatsReader = createHomeStatsReader({ homeDir });
  const telemetryReader = createTelemetryWorker(homeDir);
  const updater = createFullUpdater({
    notify(state, restore) {
      for (const entry of sessions.values()) if (entry.ready && !entry.session.closed) {
        showUpdate(entry, state, entry === restore && !!entry.reopen);
      }
    },
  });
  let lastDiskCheckAt = Date.now();
  let lastBareCheckAt = 0;
  let bareCodexRunning = false;
  const isStopping = () => stopping;
  const revision = { current: '' };
  const { pushTelemetry, pushHomeStats } = createTelemetryPush({ homeDir, telemetryReader, homeStatsReader, isStopping });
  const configSync = createConfigBroadcast({ homeDir, sessions, homeStatsReader, isStopping });
  const { computeConfigRev, currentMediaKey, pushStateToSession } = configSync;
  const handleBindingPayload = createBindingRouter({
    homeDir, isStopping, showUpdate, updater, pushTelemetry, pushHomeStats, configSync, revision,
  });
  const mount = createWindowMount({ isStopping, showUpdate, updater, pushStateToSession, pushTelemetry, pushHomeStats });

  async function cleanupAndExit(reason) {
    if (stopping) return;
    stopping = true;
    telemetryReader.close();
    homeStatsReader.cancel();
    appendLog(`Daemon stopping (${reason})`, homeDir);
    for (const entry of sessions.values()) {
      try {
        await entry.session.removeOnNewDocument();
        await entry.session.evaluate('typeof window.__codexPrismDispose === "function" && window.__codexPrismDispose(); true;', { timeoutMs: 2500 });
      } catch {}
      entry.session.close();
    }
    sessions.clear();
    writeRuntimeState({
      status: 'stopped',
      daemonPid: null,
      attachedWindows: 0,
      bareCodexRunning: false,
      reason,
    }, homeDir);
    watcher?.close();
    lock.release();
    process.exit(0);
  }

  process.on('SIGINT', () => cleanupAndExit('SIGINT'));
  process.on('SIGTERM', () => cleanupAndExit('SIGTERM'));
  let watcher;
  try {
    watcher = fs.watch(paths.root, (_,name)=>{
      if (name === path.basename(paths.wakeFile)) wakePoll(3000);
      if (name === path.basename(paths.stopFlagFile)) wakePoll();
    });
    watcher.on('error',()=>watcher.close());
  } catch {} // Timed polling remains available.

  appendLog(`Codex Prism daemon started (pid=${process.pid})`, homeDir);

  while (!stopping) {
    if (fs.existsSync(paths.stopFlagFile)) {
      let target;
      try { target = fs.readFileSync(paths.stopFlagFile,'utf8').trim(); } catch {}
      if (target === lock.id || /^\d+$/.test(target) && Number(target) >= startedAt) {
        try { fs.unlinkSync(paths.stopFlagFile); } catch {}
        await cleanupAndExit('stop-flag');
        break;
      }
    }

    let cfg;
    try { cfg = readConfig(homeDir); }
    catch (err) {
      report({status:'config-unavailable',daemonPid:process.pid,error:err.code || err.name});
      await waitPoll(POLL_MS);
      continue;
    }
    const nextCfgRev = computeConfigRev(cfg);
    if (nextCfgRev !== revision.current && !wantsHomeStats(cfg)) homeStatsReader.cancel();
    try {
      const checkDisk = !lastBundle || (!sessions.size && Date.now() >= nextSourceCheck);
      if (checkDisk) nextSourceCheck = Date.now() + STEADY_POLL_MS;
      lastBundle = compileRuntimeBundle(cfg, { checkDisk });
    } catch {
      // Incomplete local upgrade. Leave already mounted windows alone.
      if(!lastBundle){
        report({status:'ui-unavailable',daemonPid:process.pid,attachedWindows:0});
        await waitPoll(POLL_MS);
        continue;
      }
    }
    let bundleVersion=lastBundle.version;
    let endpoint = null;
    if (sessions.size && lastPort) {
      const fast = await verifyLoopbackEndpoint(lastPort, lastWsPath, { verifyProcessOwner: false, homeDir });
      if (fast) endpoint = { reachable: true, port: fast.port, wsPath: fast.wsPath, browser: fast.browser, source: 'cached' };
    }
    if (!endpoint) {
      endpoint = await discoverActiveCodexEndpoint({ verifyProcessOwner: true, homeDir });
    }
    const identity=endpoint.reachable?endpoint.port+endpoint.wsPath:'';
    if(identity!==lastEndpoint) {
      for (const entry of sessions.values()) entry.session.close();
      sessions.clear();
      lastEndpoint=identity;
      lastPort=endpoint.reachable?endpoint.port:0;
      lastWsPath=endpoint.reachable?endpoint.wsPath:'';
    }
    if (Date.now() - lastDiskCheckAt >= 20000) {
      lastDiskCheckAt = Date.now();
      void updater.checkDiskUpgrade();
    }
    let nextPollMs = POLL_MS;
    if (!endpoint.reachable) {
      for (const entry of sessions.values()) entry.session.close();
      sessions.clear();

      // Check once every 15s whether Codex is running bare without CDP port
      if (Date.now() - lastBareCheckAt > 15000) {
        lastBareCheckAt = Date.now();
        try {
          const info = await probeCodexPackage({ force: true });
          bareCodexRunning = Boolean(info?.bareCodexRunning);
        } catch {
          bareCodexRunning = false;
        }
      }

      report({
        status: bareCodexRunning ? 'bare-codex-running' : 'waiting-for-codex',
        daemonPid: process.pid,
        attachedWindows: 0,
        port: 0,
        bundleVersion,
        bareCodexRunning,
      });
      if (Date.now() < fastUntil) nextPollMs = FAST_POLL_MS;
    } else {
      bareCodexRunning = false;
      try {
        const pages = await listEligiblePages(endpoint.port);
        const activeIds = new Set(), ready=[];
        let complete=true;
        for (const page of pages) {
          activeIds.add(page.id);
          let entry=sessions.get(page.id);
          try {
            if(!entry || entry.session.closed){
              const session=new CdpSession(page.webSocketDebuggerUrl,endpoint.port);
              entry={session,attaching:false,ready:false,pushedRevision:'',pushedMediaKey:'',bundleVersion:''};
              await session.connect();
              session.onBinding(payload=>{
                try { handleBindingPayload(entry,payload); }
                catch (err) {
                  entry.pushedRevision = '';
                  appendLog('Host request failed: '+(err.code || err.name),homeDir);
                }
              });
              sessions.set(page.id,entry);
            }
            const live=await entry.session.evaluate(WINDOW_STATUS,{timeoutMs:3000});
            if(live==='skip' || live==='pending'){
              entry.ready=false;
              if(live==='pending')complete=false;
              continue;
            }
            if(!entry.ready || live!==bundleVersion || entry.bundleVersion!==bundleVersion){
              await mount(entry,lastBundle,cfg);
            } else if(nextCfgRev!==revision.current || entry.pushedRevision!==nextCfgRev || entry.pushedMediaKey!==currentMediaKey(cfg)){
              await pushStateToSession(entry,cfg);
            } else if (cfg.enabled && (cfg.contextVial || cfg.taskIsland) && (!entry.lastTelemetryAt || Date.now() - entry.lastTelemetryAt >= STEADY_POLL_MS)) {
              pushTelemetry(entry, false);
            }
            entry.ready=true;
            ready.push(entry);
          } catch(err){
            complete=false;
            entry?.session.close();
            sessions.delete(page.id);
            appendLog('UI mount failed: '+(err?.name || 'Error'),homeDir);
          }
        }

        for (const [id, entry] of sessions.entries()) {
          if (!activeIds.has(id)) {
            entry.session.close();
            sessions.delete(id);
          }
        }

        revision.current = nextCfgRev;
        if (ready.length && complete) fastUntil = 0;
        nextPollMs = windowPollDelay(ready.length, complete, Date.now() < fastUntil);
        report({
          status: ready.length ? 'ready' : complete ? 'waiting-for-window' : 'ui-unavailable',
          daemonPid: process.pid,
          attachedWindows: ready.length,
          port: endpoint.port,
          packageFamily: endpoint.packageFamily,
          bundleVersion,
          bareCodexRunning: false,
          uiVersion:updater.state().current,
        });
      } catch (err) {
        appendLog(`Target poll error: ${err?.message || err}`, homeDir);
        if (Date.now() < fastUntil) nextPollMs = FAST_POLL_MS;
      }
    }

    await waitPoll(nextPollMs);
  }
}
