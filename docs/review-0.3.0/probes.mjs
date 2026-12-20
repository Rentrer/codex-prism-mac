/* GPL-3.0-only. Diagnostic observations for 5b94844, not assertions of desired behavior.
 * Run with Node 22+. No live sessions, app configuration or network access. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { readConfig, ensureDataDirs, readPreviews } from '../../src/config/store.mjs';
import { readExistingDaemonPid } from '../../src/daemon/daemon-lock.mjs';
import { createConfigBroadcast } from '../../src/daemon/config-broadcast.mjs';
import { createWindowMount } from '../../src/daemon/window-mount.mjs';
import { shutdownResources } from '../../src/daemon/shutdown.mjs';
import { parseRolloutTail } from '../../src/daemon/telemetry/rollout-parser.mjs';
import { parseRolloutUsage, toLocalDayKey } from '../../src/daemon/codex-home-stats.mjs';
import { createWallpaperUpload } from '../../src/daemon/wallpaper-upload.mjs';
import { createTelemetryWorker } from '../../src/daemon/worker-client.mjs';
import { UI_PARTS } from '../../src/runtime/bundle-compiler.mjs';

const source = file => fs.readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8');
function runtime(files, expression, globals = {}) {
  return vm.runInNewContext([...files.map(f => source('runtime/' + f + '.js')), expression].join('\n;\n'), globals);
}
const observe = (probe, data) => console.log(probe, JSON.stringify(data));
const failure = fn => { try { return fn(); } catch (e) { return e.name; } };
const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-audit-'));
try {
  const { lockDir, wallpapersDir } = ensureDataDirs(homeDir);
  fs.mkdirSync(lockDir);
  fs.writeFileSync(path.join(lockDir, '.DS_Store'), 'junk');
  fs.writeFileSync(path.join(lockDir, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), JSON.stringify({ pid: process.pid }));
  observe('lock', { first: fs.readdirSync(lockDir)[0], owner: failure(() => readExistingDaemonPid(homeDir)) });
  const file = 'active-wallpaper-abc.jpg';
  fs.mkdirSync(path.join(wallpapersDir, file + '.preview'));
  observe('preview directory', failure(() => readPreviews({ library: [{ file }] }, homeDir)));

  let sends = 0;
  const entry = { session: { evaluate: async () => { if (++sends === 1) throw Error('once'); return true; } } };
  const cfg = readConfig(homeDir);
  const { pushStateToSession } = createConfigBroadcast({ homeDir, isStopping: () => false });
  const push = () => pushStateToSession(entry, cfg);
  const results = await Promise.allSettled([push(), push()]);
  observe('sync', { status: results.map(r => r.status), sends });
  await push();
  observe('after queue drains', { sends });
  let installs = 0;
  const mount = createWindowMount({ isStopping: () => false, pushStateToSession, updater:{state:()=>({})},
    showUpdate: async()=>{}, pushTelemetry: ()=>{}, pushHomeStats: async()=>{} });
  const mounting = { sync: Promise.reject(Error('prior sync')), session: {
    installOnNewDocument: async () => { installs++; }, evaluate: async () => true } };
  const outcome = await mount(mounting, {version:true,script:''}, cfg).then(()=>'ok', e=>e.message);
  observe('mount', { outcome, installs });

  let errors = 0;
  const upload = createWallpaperUpload(homeDir, () => { throw Error('unexpected save'); });
  const origin = {session:{evaluate: async () => { errors++; }}};
  upload(origin, {type:'wallpaperStart', id:'a', mime:'image/png', totalChunks:2});
  upload(origin, {type:'wallpaperCommit', id:'a'});
  observe('missing chunks', { errors });
  const worker = createTelemetryWorker(homeDir);
  try {
    await worker.close();
    observe('read after close', { payload: !!(await worker.read({threadId:''})) });
  } finally { await worker.close(); }
} finally {
  // Only the private, freshly generated fixture directory.
  fs.rmSync(homeDir, {recursive:true, force:true});
}

const json = (type, payload) => JSON.stringify({type, timestamp:'2026-01-01T12:00:00Z', payload});
for (const extra of ['plain', 'note "response_item" in text', '/a/response_item', 'response_item', {agent_message:1}]) {
  const row = parseRolloutTail([
    json('turn_context',{model:'model-a',effort:'high',extra}),
    json('event_msg',{type:'token_count',info:{last_token_usage:{total_tokens:42}},extra}),
  ].join('\n'));
  observe('rollout', {extra, model:row.turnContext?.model ?? null, tokens:row.tokenCount?.lastUsage?.totalTokens ?? null});
}
observe('late session_meta', parseRolloutUsage([
  json('turn_context',{cwd:'/fixture/project'}),
  json('session_meta',{source:{subagent:{}}}),
].join('\n')).subagent);
const aggregate = runtime(['home/aggregate'], 'createHomeAggregate({fmtInt:String,dayKeyFromDate}).aggregate',
  {config:{language:'en'}, de:{lang:'en'}, dayKeyFromDate:d=>toLocalDayKey(d.getTime()), text:(_,en)=>en});
const records = [{messages:17, days:{'2020-01-01':{m:17,t:1}, [toLocalDayKey(Date.now())]:{m:0,t:10}}}];
for (const activeRange of ['7d','30d','all']) {
  const {data} = aggregate({records}, {activeRange,activeProject:'all',agentScope:'all',heatDays:182,bookPick:0});
  observe('home', {activeRange,messages:data.messages,tokens:data.totalTokens});
}
const task = {started:90000,timing:{at:90000,reported:true}};
const sync = runtime(['task/clocks'], 'createTaskTimeSync(task,view,clocks)', {
  task, view:{turn:{querySelectorAll:()=>[{textContent:'14:25'}]}}, clocks:{adjust(){}},
  performance:{now:()=>100000}, inactiveSurface:()=>false,
});
sync();
observe('clock', { displayedSeconds:(100000-task.started)/1000, officialSeconds:(100000-task.timing.at)/1000 });
const usage = runtime(['telemetry/usage-stream','telemetry/usage-metrics'],
  '({newUsageMetrics,updateUsageMetrics})', {performance:{now:()=>0}, doc:{hidden:false}});
const thread = {id:'x',scope:'local:x'};
const a = usage.newUsageMetrics(thread,'a',false);
const sendCount = (m,outputTokens) => usage.updateUsageMetrics(m,null,{outputTokens,reasoningTokens:0},null,()=>{});
sendCount(a,1000);
const b = usage.newUsageMetrics(thread,'b',true,a);
for (const n of [5,10,20]) sendCount(b,n);
observe('counter after reset', {lastOut:b.lastOut,turnOut:b.turnOut,stage:b.stage});
const pace = runtime(['scheduling'], 'createFramePacer()', {config:{highRefresh:true,adaptiveFps:true},motion:()=>'ultra'});
let now = 0;
function frames(n, hz, kind) {
  for (let i = 0; i < n; ++i) pace.gap(now += 1000/hz, kind);
  observe('pacer', {n,inputHz:hz,kind,...pace.stats(),gapMs:pace.gap(now)});
}
frames(60,120,'pointer');
frames(60,30,'sky');
frames(144,120,'pointer');
const step = runtime(['optics/mascot/collision'],
  'createMascotCollision({max:Math.max,min:Math.min,abs:Math.abs,round:Math.round,floor:Math.floor,isFin:Number.isFinite,clamp:(v,l,h)=>Math.min(h,Math.max(l,v))}).stepMiniCrabCorridor');
for (const fresh of [true,false]) {
  const pair = [{id:'a'},{id:'b'}];
  const sequence = [1,20,40].map(nowTick => {
    Object.assign(pair[0],{px:40,dir:1});
    Object.assign(pair[1],{px:60,dir:-1});
    return step(fresh ? pair.filter(()=>true) : pair,{nowTick})[0]?.type;
  });
  observe('head-on', {fresh,sequence});
}
let bytes = 0, fills = 0;
class CountedArray extends Float32Array {
  fill(...args) { if (args.length === 1) { bytes += this.byteLength; fills++; } return super.fill(...args); }
}
const field = runtime(['optics/ripple/spectrum','optics/ripple/wave-field'],
  'createRippleWaveField({M:Math,isFin:Number.isFinite,...createRippleSpectrum({M:Math})}).createWaveField(275,72)',
  {Float32Array:CountedArray});
bytes = fills = 0;
field.advance(.05,12);
observe('idle 1920x1080', {fills,bytes});
observe('runtime JS files', UI_PARTS.filter(x=>x.endsWith('.js')).length);

// Run the real polling loop in a VM with a fake clock, process, filesystem and transport.
// Hold the first window's cleanup while the next enumeration returns a second window.
async function observeShutdown() {
  const loop = source('daemon/daemon.mjs').replace(/^(?:import |export \{).*$/gm,'')
    .replace('export async function runDaemon','async function runDaemon');
  const events = [];
  const signal = {}, cleanup = Promise.withResolvers(), listed = Promise.withResolvers();
  const first = {id:'one',webSocketDebuggerUrl:'one'};
  let polls = 0, stopping;
  class FakeSession {
    constructor(id) { this.id=id; }
    async connect() { events.push('connect '+this.id); }
    onBinding() {}
    async installOnNewDocument() {}
    async evaluate() { return 'v1'; }
    async removeOnNewDocument() { events.push('remove '+this.id); await cleanup.promise; }
    close() { this.closed=true; events.push('close '+this.id); }
  }
  const mocks = {
    // The second poll is beyond the 60 s identical-state write throttle.
    Date:{now:()=>polls<2 ? 100000 : 161000},
    ensureDataDirs:()=>({}), readExistingDaemonPid:()=>0, acquireDaemonLock:()=>({id:'x',release(){}}),
    process: {pid:1,once(){},on:(name,cb)=>{signal[name]=cb;},exit(){}},
    fs:{existsSync:()=>false,watch:()=>({on(){},close(){}})}, appendLog(){},
    createHomeStatsReader:()=>({cancel(){}}),createTelemetryWorker:()=>({close(){}}),
    createFullUpdater:()=>({state:()=>({current:'v1'})}),createTelemetryPush:()=>({pushTelemetry(){}}),
    createConfigBroadcast:()=>({computeConfigRev:()=>'x',currentMediaKey:()=>'',pushStateToSession:async e=>{e.pushedRevision='x';}}),
    createBindingRouter:()=>()=>{},createWindowMount,
    AbortController, wantsTelemetry:()=>false, consumeStopFlag:()=>false, shutdownResources,
    setInterval:()=>({unref(){}}),clearInterval(){},
    readConfig:()=>({enabled:false}),wantsHomeStats:()=>false,compileRuntimeBundle:()=>({version:'v1'}),
    discoverActiveCodexEndpoint:async()=>({reachable:true,port:1,wsPath:'/fixture'}),
    verifyLoopbackEndpoint:async()=>({port:1,wsPath:'/fixture'}),CdpSession:FakeSession,WINDOW_STATUS:'status',
    listEligiblePages:async()=>{
      if (++polls===1) return [first];
      events.push('SIGTERM');
      stopping=signal.SIGTERM();
      return [first,{id:'two',webSocketDebuggerUrl:'two'}];
    },
    writeRuntimeState:s=>events.push(s.status+' '+s.attachedWindows),
    windowPollDelay:()=>0,POLL_MS:1,STEADY_POLL_MS:1,FAST_POLL_MS:1,
    setTimeout:fn=>{ if (polls===2) listed.resolve(); queueMicrotask(fn); return 1; },clearTimeout(){},
  };
  const running = vm.runInNewContext(loop+'\nrunDaemon({homeDir:"fixture"})',mocks);
  await Promise.race([listed.promise,running]);
  cleanup.resolve();
  await Promise.all([stopping,running]);
  return events;
}
observe('shutdown timeline', await observeShutdown());
