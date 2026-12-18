/**
 * Codex Prism — Background Daemon
 * Watches Codex DevToolsActivePort, attaches to main/detached windows, handles live config/wallpaper sync,
 * and cleans up cleanly on stop/uninstall.
 * Licensed under GPL-3.0-only
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CdpSession, HOST_BINDING_NAME, listEligiblePages } from '../cdp/transport.mjs';
import {
  ALLOWED_IMAGE_MIMES,
  ALLOWED_VIDEO_MIMES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  createDefaultConfig,
} from '../config/schema.mjs';
import {
  appendLog,
  atomicWriteFileSync,
  clearWallpaper,
  ensureDataDirs,
  getPaths,
  readConfig,
  readPreviews,
  saveWallpaperBuffer,
  updateConfigPatch,
  writeConfig,
  writeRuntimeState,
} from '../config/store.mjs';
import { discoverActiveCodexEndpoint, probeCodexPackage, verifyLoopbackEndpoint } from '../platform/codex-env.mjs';
import { activeMediaKey, selectWallpaperFile, transferWallpaper } from './wallpaper-media.mjs';
import { Worker } from 'node:worker_threads';
import { sanitizeThreadId } from './codex-telemetry.mjs';
import { createHomeStatsReader } from './codex-home-stats.mjs';
import { compileRuntimeBundle, UPDATE_ACCESS, UI_INSTANCE } from '../runtime/bundle-compiler.mjs';
import { createFullUpdater } from '../updates/full-updater.mjs';

// Reuse one worker so the path, file and resolved-config caches survive polls.
export function createTelemetryWorker(homeDir) {
  let worker, serial=0;
  const pending=new Map();
  function close() {
    const active=worker;
    worker=null;
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
    return active?.terminate();
  }
  function read(options) {
    if (!worker) {
      const active=new Worker(new URL('./telemetry-worker.mjs',import.meta.url),{workerData:homeDir});
      worker=active;
      active.on('message',({id,payload})=>{
        pending.get(id)?.(payload);
        pending.delete(id);
      });
      active.on('error',()=>{ if (worker===active) close(); });
      active.on('exit',()=>{ if (worker===active) close(); });
    }
    const id=++serial;
    return new Promise(resolve=>{
      pending.set(id,resolve);
      worker.postMessage({id,options});
    });
  }
  return {read,close};
}

const POLL_MS = 2500;
const STEADY_POLL_MS = 5000;
const FAST_POLL_MS = 120;
const CHUNK_CHARS = 200_000;

export function windowPollDelay(readyCount, complete, fast) {
  if (readyCount && complete) return STEADY_POLL_MS;
  return fast ? FAST_POLL_MS : POLL_MS;
}

export const wantsHomeStats = cfg => Boolean(cfg.enabled && cfg.homeStudio);
export const wantsTelemetry = cfg => Boolean(cfg.enabled && (cfg.contextVial || cfg.taskIsland || cfg.homeStudio));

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

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function processStart(pid) {
  try {
    return execFileSync('/bin/ps',['-p',String(pid),'-o','lstart='],{
      encoding:'utf8',timeout:2000,env:{...process.env,LC_ALL:'C',TZ:'UTC'},
    }).trim();
  } catch { return ''; }
}

function lockOwner(lockDir) {
  try {
    const [name] = fs.readdirSync(lockDir);
    if (!name) return null;
    const marker = path.join(lockDir,name);
    const {pid,start} = JSON.parse(fs.readFileSync(marker,'utf8'));
    const live = isPidAlive(pid);
    const actual = live && processStart(pid);
    return {marker,id:name,pid:live && (!actual || !start || actual === start) ? pid : 0};
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

// Publish a nonempty directory atomically. Only unlink the specific stale
// marker we inspected, never another contender's newly published directory.
export function acquireDaemonLock(homeDir) {
  const {root,lockDir,pidFile} = ensureDataDirs(homeDir);
  const stage = fs.mkdtempSync(path.join(root,'.lock-'));
  const id = crypto.randomUUID();
  const marker = path.join(lockDir,id);
  try {
    fs.writeFileSync(path.join(stage,id),JSON.stringify({pid:process.pid,start:processStart(process.pid)}));
    for (let attempt=0; ; attempt++) {
      try { fs.renameSync(stage,lockDir); break; }
      catch (err) {
        if (attempt>=4 || !['EEXIST','ENOTEMPTY'].includes(err.code)) throw err;
        const owner = lockOwner(lockDir);
        if (owner?.pid) return null;
        if (owner) fs.rmSync(owner.marker,{force:true});
      }
    }
  } finally { fs.rmSync(stage,{recursive:true,force:true}); }
  function release() {
    if (!fs.existsSync(marker)) return;
    fs.rmSync(pidFile,{force:true});
    fs.unlinkSync(marker);
    try { fs.rmdirSync(lockDir); } catch {} // May already belong to the next instance.
  }
  try { atomicWriteFileSync(pidFile,process.pid+'\n'); }
  catch (err) { release(); throw err; }
  return {id,release};
}

export function readExistingDaemonPid(homeDir = os.homedir()) {
  const owner = lockOwner(getPaths(homeDir).lockDir);
  if (owner) return owner.pid;
  const { pidFile } = getPaths(homeDir);
  try {
    if (!fs.existsSync(pidFile)) return 0;
    const pid = Number.parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
    if (!isPidAlive(pid)) return 0;
    // Older releases wrote only the PID. Ignore a PID now owned by another command.
    const command = execFileSync('/bin/ps',['-p',String(pid),'-o','command='],{encoding:'utf8',timeout:2000});
    return /codex-prism\.mjs\s+daemon(?:\s|$)/.test(command) ? pid : 0;
  } catch {
    return 0;
  }
}

// A stale PID can belong to another process. Only request cooperative shutdown.
export async function stopDaemonAndWait(timeoutMs=15000, homeDir=os.homedir()) {
  const paths=ensureDataDirs(homeDir);
  const owner=lockOwner(paths.lockDir);
  const pid=owner?.pid ?? readExistingDaemonPid(homeDir);
  if(!pid) return {stopped:true,wasRunning:false};
  atomicWriteFileSync(paths.stopFlagFile,(owner?.id || String(Date.now()))+'\n');
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    if(!readExistingDaemonPid(homeDir)) return {stopped:true,wasRunning:true,pid};
    await new Promise(r=>setTimeout(r,200));
  }
  throw Error('Prism shutdown timed out. Installation and removal stopped. No process was killed.');
}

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
  const uploads = new WeakMap();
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
  async function pushTelemetry(entry, force = false, deliver = false) {
    if (!entry || entry.session.closed || stopping) return Promise.resolve();
    let payload;
    try {
      const cfg=readConfig(homeDir);
      if (!wantsTelemetry(cfg)) return;
      const threadId=entry.threadId || '';
      const ticket=entry.telemetryTicket=Symbol();
      payload=await telemetryReader.read({threadId,force,includeConfig:cfg.contextVial});
      if (!payload || entry.telemetryTicket!==ticket || threadId!==(entry.threadId || '') ||
          stopping || entry.session.closed || !wantsTelemetry(readConfig(homeDir))) return;
      entry.lastTelemetryAt=Date.now();
    } catch {
      return Promise.resolve();
    }
    if (!force && !deliver && entry.pushedTelemetrySig === payload.sig) return Promise.resolve();
    entry.pushedTelemetrySig = payload.sig;

    return entry.session
      .evaluate('window.__codexPrismTelemetry?.(' + JSON.stringify(payload) + ')')
      .catch(() => {
        entry.pushedTelemetrySig = '';
      });
  }
  async function pushHomeStats(entry, force = false, deliver = false) {
    if (!entry || entry.session.closed || stopping) return;
    let payload;
    try {
      if (!wantsHomeStats(readConfig(homeDir))) return;
      payload = await homeStatsReader.refresh({ force });
      if (stopping || entry.session.closed || !wantsHomeStats(readConfig(homeDir))) return;
    } catch {
      return;
    }
    if (!force && !deliver && entry.pushedHomeStatsSig === payload.sig) return;
    entry.pushedHomeStatsSig = payload.sig;
    await entry.session
      .evaluate('window.__codexPrismHomeStats?.(' + JSON.stringify(payload) + ')', { timeoutMs: 5000 })
      .catch(() => {
        entry.pushedHomeStatsSig = '';
      });
  }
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
  let configRev = '';

  function computeConfigRev(cfg) {
    return crypto.createHash('sha256').update(JSON.stringify(cfg)).digest('hex').slice(0, 12);
  }

  const currentMediaKey = cfg => activeMediaKey(cfg, homeDir);

  // Serialize the chunk stream per window. Initial sync, a gallery click and a
  // poll can otherwise interleave chunks in the same renderer buffer.
  function pushStateToSession(entry, cfg, forceMedia = false) {
    const queued = entry.sync;
    const send = () => {
      if (entry.session.closed || stopping) return;
      return deliver(entry, queued ? readConfig(homeDir) : cfg, forceMedia);
    };
    const pending = (queued || Promise.resolve()).then(send);
    const clear = () => { if (entry.sync === pending) entry.sync = null; };
    pending.then(clear, clear);
    entry.sync = pending;
    return pending;
  }

  async function deliver(entry, cfg, forceMedia) {
    const { session } = entry;
    const rev = computeConfigRev(cfg);
    const mKey = currentMediaKey(cfg);
    const needMedia = forceMedia || entry.pushedMediaKey !== mKey;

    if (needMedia && mKey) await transferWallpaper(session, cfg, homeDir);

    const libraryKey = cfg.wallpaper.library.map(x => x.file).join('|');
    const payloadCfg = { ...cfg, _revision: rev };
    if (forceMedia || entry.libraryKey !== libraryKey) payloadCfg._thumbs = readPreviews(cfg.wallpaper, homeDir);
    const applied=await session.evaluate(
      `window.__codexPrismApplyHostState && window.__codexPrismApplyHostState(${JSON.stringify(payloadCfg)}, ${JSON.stringify(needMedia)})`,
      { awaitPromise: true, timeoutMs: 15000 }
    );
    if(applied!==true)throw Error('Renderer did not accept Prism state');
    entry.libraryKey = libraryKey;
    entry.pushedRevision = rev;
    entry.pushedMediaKey = mKey;
  }

  async function broadcastState(cfg, { forceMedia = false, skipEntry = null } = {}) {
    if (!wantsHomeStats(cfg)) homeStatsReader.cancel();
    for (const entry of sessions.values()) {
      if (entry === skipEntry || entry.session.closed || !entry.ready || entry.attaching) continue;
      try {
        await pushStateToSession(entry, cfg, forceMedia);
      } catch (err) {
        appendLog(`Broadcast sync warning: ${err?.message || err}`, homeDir);
      }
    }
  }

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
    if (!entry.ready || entry.session.closed || stopping) return;
    if (type==='uiUpdate') {
      if(!stopping && !entry.attaching && !entry.session.closed && msg.access===UPDATE_ACCESS) {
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
      configRev = computeConfigRev(nextCfg);
      const mediaChange = currentMediaKey(nextCfg) !== entry.pushedMediaKey;
      if (!mediaChange && !entry.sync) entry.pushedRevision = configRev;
      broadcastState(nextCfg, { skipEntry: mediaChange || entry.sync ? null : entry }).catch(() => {});
      return;
    }
    if (type === 'resetConfig') {
      const cur = readConfig(homeDir);
      const def = createDefaultConfig();
      // Preserve imported wallpaper reference unless user removes it explicitly
      def.wallpaper = { ...def.wallpaper, file: cur.wallpaper.file, name: cur.wallpaper.name, mime: cur.wallpaper.mime, kind: cur.wallpaper.kind, library: cur.wallpaper.library, favorites: cur.wallpaper.favorites, recent: cur.wallpaper.recent, enabled: false };
      const nextCfg = writeConfig(def, homeDir);
      configRev = computeConfigRev(nextCfg);
      broadcastState(nextCfg, { forceMedia: false }).catch(() => {});
      return;
    }
    if (type === 'wallpaperClear') {
      const nextCfg = clearWallpaper(homeDir, msg.file);
      configRev = computeConfigRev(nextCfg);
      // Deleting an unrelated import only changes the gallery, not the playing video.
      broadcastState(nextCfg).catch(() => {});
      return;
    }
    if (type === 'wallpaperStart') {
      const id = String(msg.id || '');
      const mime = String(msg.mime || '').toLowerCase();
      const totalChunks = Number(msg.totalChunks || 0);
      if (!id || !Number.isInteger(totalChunks) || (!ALLOWED_IMAGE_MIMES.includes(mime) && !ALLOWED_VIDEO_MIMES.includes(mime)) || totalChunks < 1 || totalChunks > 512) {
        return;
      }
      uploads.set(entry, {
        id, thumb: msg.thumb,
        name: String(msg.name || 'wallpaper').slice(0, 128),
        mime,
        totalChunks,
        chunks: new Array(totalChunks),
        received: 0,
      });
      return;
    }
    if (type === 'wallpaperChunk') {
      const up = uploads.get(entry);
      if (up?.id !== msg.id || msg.data?.length > CHUNK_CHARS) return;
      const idx = Number(msg.index);
      if (!up || !Number.isInteger(idx) || idx < 0 || idx >= up.totalChunks || typeof msg.data !== 'string') return;
      if (up.chunks[idx] === undefined) up.received += 1;
      up.chunks[idx] = msg.data;
      return;
    }
    if (type === 'wallpaperCommit') {
      const id = String(msg.id || '');
      const up = uploads.get(entry);
      if (up?.id !== id) return;
      uploads.delete(entry);
      if (!up || up.received !== up.totalChunks) return;
      try {
        const buf = Buffer.from(up.chunks.join(''), 'base64');
        const maxBytes = ALLOWED_VIDEO_MIMES.includes(up.mime) ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
        if (buf.byteLength === 0 || buf.byteLength > maxBytes) return;
        const saved = saveWallpaperBuffer({ buffer: buf, name: up.name, mime: up.mime, thumb: up.thumb }, homeDir);
        configRev = computeConfigRev(saved.config);
        broadcastState(saved.config, { forceMedia: true }).catch(() => {});
      } catch (err) {
        const reason = err?.message === 'library-full' ? 'full' : 'failed';
        entry.session.evaluate(`window.__codexPrismMediaError?.("${reason}")`).catch(() => {});
        appendLog(`Wallpaper save error: ${err?.message || err}`, homeDir);
      }
    }
  }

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
      if(stopping || entry.session.closed) throw Error('Window closed');
      await entry.session.installOnNewDocument(bundle.script);
      await entry.session.evaluate(bundle.script,{timeoutMs:10000});
      const live=await entry.session.evaluate(WINDOW_STATUS);
      if(live!==bundle.version || stopping)throw Error('UI health check failed');
      await pushStateToSession(entry,cfg,true);
      if(stopping || entry.session.closed)throw Error('Interrupted');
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
      if (entry.pendingTelemetry && !entry.session.closed && !stopping) {
        const needForce = Boolean(entry.pendingTelemetryForce);
        entry.pendingTelemetry = false;
        entry.pendingTelemetryForce = false;
        pushTelemetry(entry, needForce, true);
      }
      if (entry.pendingHomeStats && !entry.session.closed && !stopping) {
        entry.pendingHomeStats = false;
        pushHomeStats(entry, false).catch(() => {});
      }
    }
  }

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
    if (nextCfgRev !== configRev && !wantsHomeStats(cfg)) homeStatsReader.cancel();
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
            } else if(nextCfgRev!==configRev || entry.pushedRevision!==nextCfgRev || entry.pushedMediaKey!==currentMediaKey(cfg)){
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

        configRev = nextCfgRev;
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
