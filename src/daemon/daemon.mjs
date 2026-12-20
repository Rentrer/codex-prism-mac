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
import { discoverActiveCodexEndpoint, verifyLoopbackEndpoint } from '../platform/codex-env.mjs';
import { createHomeStatsReader } from './codex-home-stats.mjs';
import { compileRuntimeBundle } from '../runtime/bundle-compiler.mjs';
import { createFullUpdater } from '../updates/full-updater.mjs';
import { acquireDaemonLock, readExistingDaemonPid } from './daemon-lock.mjs';
import { createTelemetryWorker } from './worker-client.mjs';
import { createTelemetryPush, wantsHomeStats, wantsTelemetry } from './telemetry-push.mjs';
import { createConfigBroadcast } from './config-broadcast.mjs';
import { shutdownResources, consumeStopFlag } from './shutdown.mjs';
import { createBindingRouter } from './binding-router.mjs';
import { createWindowMount, windowPollDelay, WINDOW_STATUS, POLL_MS, STEADY_POLL_MS, FAST_POLL_MS } from './window-mount.mjs';

export { acquireDaemonLock, readExistingDaemonPid, stopDaemonAndWait } from './daemon-lock.mjs';
export { createTelemetryWorker, wantsHomeStats, windowPollDelay, WINDOW_STATUS };
export { wantsTelemetry } from './telemetry-push.mjs';

const connections = { CdpSession, listEligiblePages, discoverActiveCodexEndpoint, verifyLoopbackEndpoint };

export async function runDaemon({ homeDir = os.homedir() } = {}, io = connections) {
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
    if (stopping) return;
    state = {...state,instance:lock.id,uiVersion:updater.state().current};
    const value=JSON.stringify(state);
    if(value===lastState && Date.now()-stateTime<60000)return;
    writeRuntimeState(state,homeDir);
    lastState=value;stateTime=Date.now();
  }
  function showUpdate(entry,state,restore=false){
    if (stopping || entry.session.closed) return;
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
  const discovery = new AbortController();
  const { signal } = discovery;
  const isStopping = () => stopping;
  const revision = { current: '' };
  const { pushTelemetry, pushHomeStats } = createTelemetryPush({ homeDir, telemetryReader, homeStatsReader, isStopping });
  const configSync = createConfigBroadcast({ homeDir, sessions, homeStatsReader, isStopping });
  const { computeConfigRev, currentMediaKey, pushStateToSession } = configSync;
  const handleBindingPayload = createBindingRouter({
    homeDir, isStopping, showUpdate, updater, pushTelemetry, pushHomeStats, configSync, revision,
  });
  const mount = createWindowMount({
    isStopping, showUpdate, updater, pushStateToSession, pushTelemetry, pushHomeStats,
    latestConfig: () => readConfig(homeDir),
  });

  let watcher, stopTimer;
  async function cleanupAndExit(reason) {
    if (stopping) return;
    stopping = true;
    discovery.abort();
    clearInterval(stopTimer);
    watcher?.close();
    wakePoll();
    try {
      await shutdownResources(sessions, [telemetryReader.close(), homeStatsReader.cancel()]);
      appendLog(`Daemon stopping (${reason})`, homeDir);
      writeRuntimeState({
        status:'stopped', daemonPid:null, attachedWindows:0, bareCodexRunning:false, reason,
      }, homeDir);
    } finally {
      lock.release();
      process.exit(0);
    }
  }
  function checkStop() {
    if (!stopping && consumeStopFlag(paths.stopFlagFile,lock.id,startedAt)) void cleanupAndExit('stop-flag');
  }

  process.on('SIGINT', () => cleanupAndExit('SIGINT'));
  process.on('SIGTERM', () => cleanupAndExit('SIGTERM'));
  try {
    watcher = fs.watch(paths.root, (_,name)=>{
      if (stopping) return;
      if (!name || name === path.basename(paths.stopFlagFile)) checkStop();
      if (!stopping && name === path.basename(paths.wakeFile)) wakePoll(3000);
    });
    watcher.on('error',()=>watcher.close());
  } catch {}
  // Poll independently of slow CDP requests, including if fs.watch drops an event.
  stopTimer = setInterval(checkStop, 1000);
  appendLog(`Codex Prism daemon started (pid=${process.pid})`, homeDir);

  while (!stopping) {
    checkStop();
    if (stopping) break;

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
      const fast = await io.verifyLoopbackEndpoint(lastPort, lastWsPath, { verifyProcessOwner: false, homeDir, signal });
      if (stopping) break;
      if (fast) endpoint = { reachable: true, port: fast.port, wsPath: fast.wsPath, browser: fast.browser, source: 'cached' };
    }
    if (!endpoint) {
      endpoint = await io.discoverActiveCodexEndpoint({ verifyProcessOwner: true, homeDir, signal });
      if (stopping) break;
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

      // Discovery has already checked the running processes for this poll.
      const bareCodexRunning = Boolean(endpoint.bareCodexRunning);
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
      try {
        const pages = await io.listEligiblePages(endpoint.port, signal);
        if (stopping) break;
        const activeIds = new Set(), ready=[];
        let complete=true;
        for (const page of pages) {
          if (stopping) break;
          activeIds.add(page.id);
          let entry=sessions.get(page.id);
          try {
            if(!entry || entry.session.closed){
              const session=new io.CdpSession(page.webSocketDebuggerUrl,endpoint.port);
              entry={session,connecting:true,attaching:false,ready:false,pushedRevision:'',pushedMediaKey:'',bundleVersion:''};
              sessions.set(page.id,entry);
              await session.connect();
              if (stopping) { session.close(); break; }
              entry.connecting=false;
              session.onBinding(payload=>{
                try { handleBindingPayload(entry,payload); }
                catch (err) {
                  entry.pushedRevision = '';
                  appendLog('Host request failed: '+(err.code || err.name),homeDir);
                }
              });
            }
            const live=await entry.session.evaluate(WINDOW_STATUS,{timeoutMs:3000});
            if (stopping) break;
            if(live==='skip' || live==='pending'){
              entry.ready=false;
              if(live==='pending')complete=false;
              continue;
            }
            if(!entry.ready || live!==bundleVersion || entry.bundleVersion!==bundleVersion){
              await mount(entry,lastBundle,cfg);
            } else if(nextCfgRev!==revision.current || entry.pushedRevision!==nextCfgRev || entry.pushedMediaKey!==currentMediaKey(cfg)){
              // A binding can change the config during discovery or a previous window's transfer.
              try { await pushStateToSession(entry,readConfig(homeDir)); }
              catch (err) {
                if (stopping) break;
                // Keep a healthy transport and let queued updates or the next poll retry.
                if (entry.session.closed) throw err;
                complete=false;
                appendLog('State sync warning: '+(err.code || err.name),homeDir);
              }
            } else if (wantsTelemetry(cfg) && (!entry.lastTelemetryAt || Date.now() - entry.lastTelemetryAt >= STEADY_POLL_MS)) {
              pushTelemetry(entry, false);
            }
            if (stopping) break;
            entry.ready=true;
            ready.push(entry);
          } catch(err){
            if (stopping) break;
            complete=false;
            entry?.session.close();
            sessions.delete(page.id);
            appendLog('UI mount failed: '+(err?.name || 'Error'),homeDir);
          }
        }

        if (stopping) break;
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
        if (stopping) break;
        appendLog(`Target poll error: ${err?.message || err}`, homeDir);
        if (Date.now() < fastUntil) nextPollMs = FAST_POLL_MS;
      }
    }

    if (!stopping) await waitPoll(nextPollMs);
  }
}
