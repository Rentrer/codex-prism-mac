/* Codex Prism · GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { CdpSession, listEligiblePages } from '../src/cdp/transport.mjs';
import {
  ensureDataDirs, getPaths, readConfig, readPreviews, readRuntimeState, saveWallpaperBuffer, updateConfigPatch,
} from '../src/config/store.mjs';
import { acquireDaemonLock, daemonStatus, stopDaemonAndWait } from '../src/daemon/daemon-lock.mjs';
import { createBindingRouter } from '../src/daemon/binding-router.mjs';
import { createConfigBroadcast } from '../src/daemon/config-broadcast.mjs';
import { consumeStopFlag, shutdownResources } from '../src/daemon/shutdown.mjs';
import { createTelemetryPush } from '../src/daemon/telemetry-push.mjs';
import { activeMediaKey } from '../src/daemon/wallpaper-media.mjs';
import { createWallpaperUpload } from '../src/daemon/wallpaper-upload.mjs';
import { createWindowMount, WINDOW_STATUS } from '../src/daemon/window-mount.mjs';
import { createTelemetryWorker } from '../src/daemon/worker-client.mjs';
import { discoverActiveCodexEndpoint, probeCodexPackage, probeCodexPackageSync, verifyLoopbackEndpoint } from '../src/platform/codex-env.mjs';
import { formatDoctorReport } from '../src/tools/mac-manager.mjs';

function isolated(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-reliability-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return dir;
}

test('a live owner survives Finder metadata and damaged siblings, ambiguous locks block changes', async t => {
  const dir = isolated(t);
  const owner = acquireDaemonLock(dir);
  const {lockDir,stopFlagFile} = getPaths(dir);
  fs.writeFileSync(path.join(lockDir,'.DS_Store'), 'finder');
  fs.writeFileSync(path.join(lockDir,randomUUID()), '{');
  const before = fs.readdirSync(lockDir);
  const status = daemonStatus(dir);
  assert.equal(status.pid, process.pid);
  assert.equal(status.id, owner.id);
  assert.match(status.issue,/damaged/);
  const report = formatDoctorReport({daemonLockIssue:status.issue,dataDir:path.dirname(lockDir)});
  assert.ok(report.includes(lockDir));
  assert.ok(report.includes(status.issue));
  assert.equal(acquireDaemonLock(dir), null);
  assert.deepEqual(fs.readdirSync(lockDir), before);
  owner.release();
  assert.equal(daemonStatus(dir).pid, 0);
  assert.throws(() => acquireDaemonLock(dir), /damaged.*daemon.lock/);
  await assert.rejects(stopDaemonAndWait(0,dir), /damaged.*daemon.lock/);
  assert.equal(fs.existsSync(stopFlagFile), false);
  assert.deepEqual(fs.readdirSync(lockDir), before.filter(n => n !== owner.id));
});

test('only confirmed stale markers are retired and Finder data is preserved', t => {
  const dir = isolated(t);
  const {lockDir,root} = ensureDataDirs(dir);
  fs.mkdirSync(lockDir);
  fs.writeFileSync(path.join(lockDir,'.DS_Store'), 'finder');
  const record = JSON.stringify({pid:process.pid,start:'old'});
  fs.writeFileSync(path.join(lockDir,randomUUID()),record);
  assert.equal(acquireDaemonLock(dir,()=>''), null);
  assert.equal(acquireDaemonLock(dir,()=>'old'), null);
  for (let i=0;i<6;i++) fs.writeFileSync(path.join(lockDir,randomUUID()),record);
  assert.throws(() => acquireDaemonLock(dir,()=>'old'), /conflicting/);
  const owner = acquireDaemonLock(dir,()=>'current');
  assert.deepEqual(fs.readdirSync(lockDir),[owner.id]);
  assert.equal(fs.readFileSync(path.join(root,'.lock-finder-'+owner.id),'utf8'),'finder');
  owner.release();
});

test('unknown entries, links and oversized markers are neither followed nor removed', t => {
  for (const kind of ['unknown','link','oversized']) {
    const dir = isolated(t);
    const {lockDir,root} = ensureDataDirs(dir);
    fs.mkdirSync(lockDir);
    const record = JSON.stringify({pid:process.pid,start:'old'});
    const file = path.join(lockDir,kind === 'unknown' ? 'notes' : randomUUID());
    if (kind === 'link') {
      fs.writeFileSync(path.join(root,'outside'),record);
      fs.symlinkSync(path.join(root,'outside'),file);
    } else fs.writeFileSync(file,kind === 'oversized' ? record.padEnd(4097) : record);
    assert.ok(daemonStatus(dir).issue);
    assert.throws(()=>acquireDaemonLock(dir,()=>'current'),/ownership/);
    assert.ok(fs.existsSync(file));
  }
});

const running = () => false;
function broadcast(homeDir, sessions = new Map(), isStopping = running) {
  return createConfigBroadcast({homeDir, sessions, isStopping, homeStatsReader:{cancel(){}}});
}

test('a gallery sync skips individual invalid previews and unusable originals', async t => {
  const dir = isolated(t);
  const {target,fileName,config} = saveWallpaperBuffer({
    buffer:Buffer.from([1,2,3]), mime:'image/jpeg', thumb:'/9j/4AAQ',
  },dir);
  const {wallpapersDir} = getPaths(dir);
  const bad = Array.from({length:5}, (_,i) => 'active-wallpaper-'+i+'.jpg');
  const preview = i => path.join(wallpapersDir,bad[i]+'.preview');
  fs.mkdirSync(preview(0));
  fs.symlinkSync(target+'.preview',preview(1));
  fs.writeFileSync(preview(2),'invalid');
  fs.writeFileSync(preview(3),Buffer.alloc(18001,255));
  config.wallpaper.library = [...bad,fileName].map(file=>({file}));
  assert.deepEqual({...readPreviews(config.wallpaper,dir)},{[fileName]:'data:image/jpeg;base64,/9j/4AAQ'});
  fs.symlinkSync(target,path.join(wallpapersDir,bad[1]));
  config.wallpaper.file = bad[1];
  assert.equal(activeMediaKey(config,dir),'');
  let sent;
  await broadcast(dir).pushStateToSession({session:{async evaluate(expr){ sent=expr; return true; }}},config,true);
  assert.match(sent,/data:image\/jpeg;base64,\/9j\/4AAQ/);
});

test('failure belongs to one sender, queued sends reread disk and retry until acknowledged', async t => {
  const dir = isolated(t);
  const cfg = updateConfigPatch({enabled:false},dir);
  const sync = broadcast(dir);
  const seen = [];
  const entry = {pushedMediaKey:'',session:{async evaluate(expr){
    seen.push(expr);
    if (seen.length===1) throw Error('first failed');
    return seen.length!==4;
  }}};
  const jobs = [1,2,3].map(()=>sync.pushStateToSession(entry,cfg));
  const latest = updateConfigPatch({enabled:true,wallpaper:{enabled:false}},dir);
  const results = await Promise.allSettled(jobs);
  assert.deepEqual(results.map(r=>r.status),['rejected','fulfilled','fulfilled']);
  assert.match(results[0].reason.message,/first failed/);
  assert.equal(seen.length,3);
  for (const expr of seen.slice(1)) assert.ok(expr.includes(sync.computeConfigRev(latest)));
  assert.equal(entry.sync,null);
  assert.equal(entry.pushedRevision,sync.computeConfigRev(latest));
  await assert.rejects(sync.pushStateToSession(entry,latest),/did not accept/);
  assert.equal(entry.pushedRevision,'');
  await sync.pushStateToSession(entry,latest);
  assert.equal(entry.pushedRevision,sync.computeConfigRev(latest));
});

test('slow broadcast cannot replay stale settings into a second window', async t => {
  const dir = isolated(t);
  const first = updateConfigPatch({enabled:false},dir);
  const gate = Promise.withResolvers();
  const a = {ready:true,session:{evaluate:()=>gate.promise}};
  const b = {ready:true,session:{evaluate:async()=>true}};
  const sync = broadcast(dir,new Map([[1,a],[2,b]]));
  const done = sync.broadcastState(first);
  const latest = updateConfigPatch({enabled:true,wallpaper:{enabled:false}},dir);
  gate.resolve(true);
  await done;
  assert.equal(b.pushedRevision,sync.computeConfigRev(latest));
});

test('a broken chunk stream is cleared before retry, stop interrupts the next chunk and apply', async t => {
  const dir = isolated(t);
  const {config} = saveWallpaperBuffer({buffer:Buffer.alloc(950000),mime:'image/png'},dir);
  const events = [];
  let mode='fail', stopping=false;
  const entry = {session:{async evaluate(expr){
    if (expr.includes('.push(')) {
      events.push('chunk');
      if (mode==='fail') throw Error('chunk failed');
      if (mode==='stop') stopping=true;
    } else if (expr.startsWith('delete')) events.push('clear');
    else if (expr.includes('ApplyHostState')) events.push('apply');
    else events.push('start');
    return true;
  }}};
  const sync = broadcast(dir,new Map(),()=>stopping);
  await assert.rejects(sync.pushStateToSession(entry,config),/chunk failed/);
  assert.equal(entry.pushedMediaKey,null);
  mode='retry';
  await sync.pushStateToSession(entry,config);
  assert.deepEqual(events,['start','chunk','clear','start','chunk','chunk','apply']);
  mode='stop';
  events.length=0;
  const first = sync.pushStateToSession(entry,config,true);
  const next = sync.pushStateToSession(entry,config,true);
  await assert.rejects(first,/interrupted/);
  await next;
  assert.deepEqual(events,['start','chunk']);
});

test('window mount reuses immediate injection, falls back on older hosts and reads Home stats only on demand', async t => {
  const homeDir=isolated(t);
  const cfg=updateConfigPatch({enabled:true,homeStudio:true},homeDir);
  const reads=[];
  const options={homeDir,isStopping:running,updater:{state:()=>({})},showUpdate(){},pushTelemetry(){},
    configSync:{async pushStateToSession(){}},async pushHomeStats(_,force,deliver){reads.push([force,deliver]);}};
  const route=createBindingRouter(options);
  const mount=createWindowMount({...options,pushStateToSession:options.configSync.pushStateToSession});
  let live='', immediate=true, evaluations=0;
  const entry={session:{
    async installOnNewDocument(){live=immediate?'v1':'';return true;},
    async evaluate(expr){
      if(expr===WINDOW_STATUS)return live;
      assert.equal(expr,'inject');
      evaluations++;
      live='v1';
      route(entry,JSON.stringify({type:'requestHomeStats',force:false}));
    },
  }};
  const bundle={script:'inject',version:'v1'};
  await mount(entry,bundle,cfg);
  route(entry,JSON.stringify({type:'requestSync'}));
  assert.equal(evaluations,0);
  assert.deepEqual(reads,[]);
  immediate=false;
  await mount(entry,bundle,cfg);
  assert.equal(evaluations,1);
  assert.deepEqual(reads,[[false,true]]);
  route(entry,JSON.stringify({type:'requestHomeStats',force:true}));
  assert.deepEqual(reads,[[false,true],[true,true]]);
});

test('remount recovers from old failures, reconciles writes and merges pending reads only on success', async t => {
  const homeDir = isolated(t);
  const cfg = updateConfigPatch({enabled:true,homeStudio:true,wallpaper:{enabled:false}},homeDir);
  const entry = {ready:true,sync:Promise.reject(Error('old failure'))};
  const sessions = new Map([[1,entry]]);
  const sync = broadcast(homeDir,sessions);
  const calls = [], revisions = [];
  const options = {
    homeDir, isStopping:running, configSync:sync, updater:{state:()=>({})},showUpdate(){},
    pushTelemetry(){calls.push('telemetry');},
    async pushHomeStats(_,force){calls.push(force?'forced':'normal');},
  };
  const route = createBindingRouter(options);
  const mount = createWindowMount({...options, latestConfig:()=>readConfig(homeDir),
    async pushStateToSession(e,state,force) {
      assert.equal(force,revisions.length!==1);
      revisions.push(state.taskIsland);
      if (revisions.length===1) {
        route(e,JSON.stringify({type:'patchConfig',patch:{enabled:false}}));
        const changed = updateConfigPatch({taskIsland:!cfg.taskIsland},homeDir);
        assert.equal(changed.enabled,true);
        await sync.broadcastState(changed);
      } else if (revisions.length===2) {
        await sync.broadcastState(state,{forceMedia:true});
      }
    },
  });
  let health='v1';
  entry.session = {
    async installOnNewDocument(){assert.equal(entry.ready,false);},
    async evaluate(expr){
      if (expr===WINDOW_STATUS) return health;
      for (const force of [true,false]) route(entry,JSON.stringify({type:'requestHomeStats',force}));
      route(entry,JSON.stringify({type:'requestTelemetry'}));
    },
  };
  const bundle = {script:'inject',version:'v1'};
  await mount(entry,bundle,cfg);
  assert.deepEqual(revisions,[cfg.taskIsland,!cfg.taskIsland,!cfg.taskIsland]);
  assert.deepEqual(calls,['telemetry','forced']);
  assert.equal(entry.ready,true);
  health='broken';
  await assert.rejects(mount(entry,bundle,cfg),/health check/);
  assert.equal(entry.attaching,false);
  assert.equal(entry.ready,false);
  assert.deepEqual(calls,['telemetry','forced']);
});

test('late telemetry, home stats and a prior upload cannot cross a window replacement', async t => {
  const homeDir = isolated(t);
  updateConfigPatch({enabled:true,homeStudio:true},homeDir);
  const gate = Promise.withResolvers();
  const pushes = createTelemetryPush({homeDir,isStopping:running,
    telemetryReader:{read:()=>gate.promise}, homeStatsReader:{refresh:()=>gate.promise}});
  const deliveries = [];
  const entry = {generation:1,session:{async evaluate(expr){deliveries.push(expr);}}};
  const pending = [pushes.pushTelemetry(entry),pushes.pushHomeStats(entry)];
  const upload = createWallpaperUpload(homeDir,()=>deliveries.push('saved'));
  upload(entry,{type:'wallpaperStart',id:'x',mime:'image/jpeg',totalChunks:1});
  upload(entry,{type:'wallpaperChunk',id:'x',index:0,data:'YWJj'});
  entry.generation++;
  upload(entry,{type:'wallpaperCommit',id:'x'});
  gate.resolve({sig:'late'});
  await Promise.all(pending);
  assert.deepEqual(deliveries,[]);
});

test('Home alone receives deduplicated telemetry without refreshing history', async t => {
  const homeDir = isolated(t);
  updateConfigPatch({enabled:true,homeStudio:true,taskIsland:false,contextVial:false},homeDir);
  const reads = [], deliveries = [];
  const {pushTelemetry} = createTelemetryPush({homeDir,isStopping:running,
    telemetryReader:{async read(opts){reads.push(opts);return {sig:'unchanged'};}},
  });
  const entry = {session:{async evaluate(expr){deliveries.push(expr);}}};
  await pushTelemetry(entry);
  await pushTelemetry(entry);
  assert.equal(reads.length,2);
  assert.equal(reads[0].includeConfig,false);
  assert.equal(deliveries.length,1);
});

test('telemetry worker recovers from unexpected exit but never restarts after close', async t => {
  const reader = createTelemetryWorker(isolated(t));
  t.after(()=>reader.close());
  const workers = [];
  t.mock.method(Worker.prototype,'postMessage',function(){workers.push(this);});
  const first = reader.read({});
  await workers[0].terminate();
  assert.equal(await first,null);
  const next = reader.read({});
  assert.equal(workers.length,2);
  assert.notEqual(workers[0],workers[1]);
  await reader.close();
  assert.equal(await next,null);
  assert.equal(await reader.read({}),null);
  assert.equal(workers.length,2);
});

function session() { return new CdpSession('ws://127.0.0.1:12345/devtools/page/one',12345); }

test('close settles connects and sends immediately even without a socket close event', async t => {
  const original = globalThis.WebSocket;
  t.after(()=>{globalThis.WebSocket=original;});
  globalThis.WebSocket = class extends EventTarget { static OPEN=1; close(){} };
  const connecting = session();
  const open = connecting.connect();
  connecting.close();
  assert.equal(connecting.cancelConnect,null);
  await assert.rejects(open,/closed/);
  const live = session();
  let closes=0;
  live.ws={readyState:1,close(){closes++;},send(){throw Error('send failed');}};
  await assert.rejects(live.evaluate('1'),/send failed/);
  assert.equal(live.pending.size,0);
  live.ws.send=()=>{};
  live.onBinding(()=>{});
  const pending = [live.evaluate('1'),live.evaluate('2')];
  live.close();
  live.close();
  assert.equal(live.pending.size,0);
  assert.equal(live.bindingHandlers.size,0);
  assert.equal(closes,1);
  await Promise.all(pending.map(p=>assert.rejects(p,/closed/)));
});

test('preload retries only unsupported parameters and cleans up the fallback registration', async () => {
  for (const unsupported of [true, false]) {
    const live = session(), attempts = [], removed = [];
    live.send = async (method, args) => {
      if (method.startsWith('Page.removeScript')) removed.push(args.identifier);
      if (!method.startsWith('Page.addScript')) return;
      attempts.push(args);
      if (attempts.length === 1) throw Error(unsupported ? 'Invalid parameters' : 'CDP timeout');
      return {identifier:'fallback'};
    };
    const install = live.installOnNewDocument('script');
    if (unsupported) assert.equal(await install, false);
    else await assert.rejects(install, /timeout/);
    await live.removeOnNewDocument();
    const expected = [{source:'script',runImmediately:true}];
    if (unsupported) expected.push({source:'script'});
    assert.deepEqual(attempts, expected);
    assert.deepEqual(removed, unsupported ? ['fallback'] : []);
  }
});

test('cleanup waits for the registration ID of an in-flight preload', async () => {
  const live = session(), sent = Promise.withResolvers(), reply = Promise.withResolvers();
  const removed = [];
  let registration;
  live.send=async(method,args)=>{
    if (method.startsWith('Page.addScript')) { registration=args; sent.resolve(); return reply.promise; }
    if (method.startsWith('Page.removeScript')) removed.push(args.identifier);
  };
  const install = live.installOnNewDocument('script');
  await sent.promise;
  const remove = live.removeOnNewDocument();
  reply.resolve({identifier:'new'});
  await Promise.all([install,remove]);
  assert.deepEqual(registration,{source:'script',runImmediately:true});
  assert.deepEqual(removed,['new']);
  assert.equal(live.installedScriptId,null);
});

test('cleanup starts all windows together, removes before dispose and bounds hung resources', async () => {
  const events = [], gate = Promise.withResolvers();
  const windows = new Map();
  for (const id of ['a','b','c']) windows.set(id,{connecting:id==='c',session:{
    async removeOnNewDocument(){events.push('remove '+id);await gate.promise; if(id==='a')throw Error('failed');},
    async evaluate(){events.push('dispose '+id);},
    close(){events.push('close '+id);this.closed=true;},
  }});
  const done = shutdownResources(windows);
  assert.deepEqual(events,['remove a','remove b','close c']);
  gate.resolve();
  await done;
  for (const id of ['a','b']) assert.deepEqual(events.filter(e=>e.endsWith(id)),['remove '+id,'dispose '+id,'close '+id]);
  assert.equal(windows.size,0);
  const stuck = new Promise(()=>{});
  for (const id of ['d','e']) windows.set(id,{session:{
    removeOnNewDocument:()=>stuck, close(){events.push('close '+id);this.closed=true;},
  }});
  await shutdownResources(windows,[stuck],20);
  assert.deepEqual(events.slice(-2),['close d','close e']);
  assert.equal(windows.size,0);
});

test('only this instance or a current legacy timestamp can request a stop', t => {
  const file = getPaths(isolated(t)).stopFlagFile;
  fs.mkdirSync(path.dirname(file));
  for (const value of ['other','999','1001','owner']) {
    fs.writeFileSync(file,value);
    const accepted = value==='owner' || value==='1001';
    assert.equal(consumeStopFlag(file,'owner',1000),accepted);
    assert.equal(fs.existsSync(file),!accepted);
  }
});

test('asynchronous discovery and synchronous launch identify the same local bundle', {
  skip: process.platform!=='darwin',
}, async t=>{
  const homeDir = isolated(t);
  const bundle = path.join(homeDir,'测试 App.app');
  const contents = path.join(bundle,'Contents');
  fs.mkdirSync(path.join(contents,'MacOS'),{recursive:true});
  fs.writeFileSync(path.join(contents,'MacOS','Fixture'),'');
  fs.writeFileSync(path.join(contents,'Info.plist'),JSON.stringify({
    CFBundleIdentifier:'com.openai.codex', CFBundleExecutable:'Fixture', CFBundleShortVersionString:'1.2.3',
  }));
  const prior = process.env.CODEX_APP_BUNDLE;
  process.env.CODEX_APP_BUNDLE=bundle;
  t.after(()=>{
    if (prior==null) delete process.env.CODEX_APP_BUNDLE;
    else process.env.CODEX_APP_BUNDLE=prior;
  });
  const opts = {homeDir,force:true};
  const sync = probeCodexPackageSync(opts);
  assert.equal(sync.bundlePath,bundle);
  assert.equal(sync.running,false);
  assert.deepEqual(await probeCodexPackage(opts),sync);
  const controller = new AbortController();
  const interrupted = discoverActiveCodexEndpoint({homeDir,signal:controller.signal});
  controller.abort();
  assert.equal(await interrupted,null);
});

test('shutdown aborts both endpoint verification and page enumeration', async t=>{
  const controller = new AbortController();
  const requests = [];
  t.mock.method(globalThis,'fetch',async(_, {signal})=>{
    requests.push(signal);
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  });
  const verify = verifyLoopbackEndpoint(12345,'',{signal:controller.signal});
  const list = listEligiblePages(12345,controller.signal);
  controller.abort();
  assert.equal(requests.length,2);
  assert.ok(requests.every(r=>r.aborted));
  assert.equal(await verify,null);
  await assert.rejects(list,{name:'AbortError'});
});

for (const scenario of ['signal','flag','connect']) {
  test('daemon stops during pending CDP work without starting a second window: '+scenario,async t=>{
    const dir = isolated(t);
    updateConfigPatch({enabled:false},dir);
    const child = fork(new URL('./fixtures/daemon-child.mjs',import.meta.url),[dir,scenario],{
      stdio:['ignore','ignore','inherit','ipc'], timeout:10000,
    });
    const exit = once(child,'exit');
    assert.equal(await Promise.race([once(child,'message').then(([msg])=>msg),exit]),'pending');
    if (scenario==='signal') child.kill('SIGTERM');
    else assert.equal((await stopDaemonAndWait(5000,dir)).wasRunning,true);
    assert.deepEqual(await exit,[0,null]);
    const events = fs.readFileSync(path.join(dir,'events'),'utf8').trim().split('\n');
    assert.deepEqual(events,scenario==='connect' ? ['connect one','close one'] :
      ['connect one','bind','remove','dispose','close one']);
    const state = readRuntimeState(dir);
    assert.equal(state.status,'stopped');
    assert.equal(state.reason,scenario==='signal'?'SIGTERM':'stop-flag');
    assert.equal(daemonStatus(dir).pid,0);
    assert.equal(fs.existsSync(getPaths(dir).stopFlagFile),false);
  });
}

test('deferred media sync finishes first paint immediately and streams wallpaper in background', async t => {
  const dir = isolated(t);
  const {config} = saveWallpaperBuffer({buffer:Buffer.alloc(320000),mime:'image/png',thumb:'/9j/4AAQ'},dir);
  const events = [];
  const sync = broadcast(dir);
  const entry = {generation:1,session:{closed:false,async evaluate(expr){
    if (expr.includes('IncomingMedia = []')) events.push('media-start');
    else if (expr.includes('.push(')) events.push('media-chunk');
    else if (expr.includes('__codexPrismApplyHostState')) {
      events.push(expr.endsWith(', true)') ? 'apply-media' : 'apply-fast');
    }
    return true;
  }}};
  await sync.pushStateToSession(entry,config,true,{deferMedia:true});
  assert.deepEqual(events,['apply-fast']);
  assert.equal(entry.pushedMediaKey,'');
  assert.ok(entry.mediaTimer);
  await new Promise(r=>setTimeout(r,140));
  if (entry.sync) await entry.sync;
  assert.equal(events[0],'apply-fast');
  assert.ok(events.includes('media-start'));
  assert.ok(events.includes('media-chunk'));
  assert.equal(events.at(-1),'apply-media');
  assert.equal(entry.pushedMediaKey,sync.currentMediaKey(config));

  // Stale generation cancels pending background media transfer.
  const staleEvents = [];
  const stale = {generation:1,session:{closed:false,async evaluate(expr){
    staleEvents.push(expr.includes('IncomingMedia') ? 'media' : 'apply');
    return true;
  }}};
  await sync.pushStateToSession(stale,config,true,{deferMedia:true});
  stale.generation++;
  await new Promise(r=>setTimeout(r,140));
  assert.deepEqual(staleEvents,['apply']);
});

test('spectrum asset cache reuses verified bytes and invalidates on file change', async t => {
  const { readSpectrumAsset, spectrumPoster } = await import('../src/config/spectrum.mjs');
  const first = readSpectrumAsset(spectrumPoster);
  const second = readSpectrumAsset(spectrumPoster);
  assert.ok(Buffer.isBuffer(first));
  assert.equal(second, first);

  const dir = isolated(t);
  const assetDir = path.join(dir, 'assets/spectrum');
  fs.mkdirSync(assetDir, { recursive: true });
  const target = path.join(dir, spectrumPoster.file);
  fs.writeFileSync(target, first);
  assert.ok(readSpectrumAsset(spectrumPoster, dir));
  fs.writeFileSync(target, Buffer.alloc(spectrumPoster.size, 1));
  const future = new Date(Date.now() + 5000);
  fs.utimesSync(target, future, future);
  assert.equal(readSpectrumAsset(spectrumPoster, dir), null);
});
