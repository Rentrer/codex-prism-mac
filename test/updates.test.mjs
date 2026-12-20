/* Codex Prism · GPL-3.0-only · Synthetic transport and private test home. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {EventEmitter,once} from 'node:events';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {UI_PARTS} from '../src/runtime/bundle-compiler.mjs';
import {PROJECT,compare} from '../src/updates/release.mjs';
import {latestReleaseTag} from '../src/updates/github.mjs';
import {createFullUpdater,readDiskPackageVersion} from '../src/updates/full-updater.mjs';
import {getPaths,readConfig,updateConfigPatch} from '../src/config/store.mjs';
import * as launcher from '../src/platform/mac-launcher.mjs';
import * as daemon from '../src/daemon/daemon.mjs';
import * as env from '../src/platform/codex-env.mjs';
import {stopDaemonAndWait,WINDOW_STATUS} from '../src/daemon/daemon.mjs';
import {buildLaunchAgentPlist,buildLauncherScript,createLauncherAppBundle,detectInstallOrigin,LAUNCHER_BUNDLE_ID} from '../src/platform/mac-launcher.mjs';
import {CdpSession,listEligiblePages} from '../src/cdp/transport.mjs';
import {extractRemoteDebugPortFromCommand,parseProcessTable,verifyLoopbackEndpoint} from '../src/platform/codex-env.mjs';
import {probeCodexCompat} from '../src/tools/probe-codex-compat.mjs';

const files=Object.fromEntries(UI_PARTS.map(name=>[name,fs.readFileSync(new URL('../src/runtime/'+name,import.meta.url),'utf8')]));
function home(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'prism-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('unidentified launcher paths survive install and removal; failed restore keeps previous app',t=>{
  const appPath=path.join(home(t),'Prism.app'), opts={appPath,nodeExe:'node',cliPath:'cli',sign:false};
  fs.mkdirSync(appPath);
  assert.throws(()=>createLauncherAppBundle(opts),/unrelated app/);
  assert.equal(launcher.removeOwnedLauncher(appPath),false);
  fs.rmdirSync(appPath);
  createLauncherAppBundle(opts);
  const rename=fs.renameSync;
  t.mock.method(fs,'renameSync',(src,dst)=>{
    if(dst===appPath) throw Error('disk error');
    return rename(src,dst);
  });
  assert.throws(()=>createLauncherAppBundle(opts),/previous.app/);
  const stage=fs.readdirSync(path.dirname(appPath)).find(name=>name.startsWith('.codex-prism-stage-'));
  assert.ok(fs.existsSync(path.join(path.dirname(appPath),stage,'previous.app','Contents','Info.plist')));
});
test('config recovery preserves damaged bytes and settings, transient read errors block writes',t=>{
  const dir=home(t),{configFile}=getPaths(dir);
  updateConfigPatch({dockWidth:380},dir);
  fs.writeFileSync(configFile,'{"broken":');
  assert.equal(readConfig(dir).dockWidth,380);
  assert.equal(updateConfigPatch({enabled:false},dir).dockWidth,380);
  assert.equal(fs.readFileSync(configFile+'.corrupt','utf8'),'{"broken":');
  const read=fs.readFileSync;
  t.mock.method(fs,'readFileSync',(f,...args)=>{
    if(f===configFile) throw Object.assign(Error('temporarily unavailable'),{code:'EIO'});
    return read(f,...args);
  });
  assert.throws(()=>updateConfigPatch({enabled:true},dir),/temporarily unavailable/);
  assert.equal(JSON.parse(read(configFile,'utf8')).enabled,false);
});
test('window polling backs off with no ready targets and regular restart never escalates',async t=>{
  assert.equal(daemon.windowPollDelay(0,true,false),2500);
  assert.equal(daemon.windowPollDelay(1,false,false),2500);
  assert.equal(daemon.windowPollDelay(0,true,true),120);
  assert.equal(daemon.windowPollDelay(1,true,true),5000);
  const signals=[];
  t.mock.method(process,'kill',(pid,sig)=>signals.push([pid,sig]));
  const deps={probe:()=>({ok:true,running:true,mainPids:[11,12]}),quit:async()=>{},wait:async()=>false};
  await env.quitCodexGracefully(10,home(t),deps);
  assert.deepEqual(signals,[]);
  let probes=0;
  await env.quitCodexGracefully(10,home(t),{...deps,forceFallback:true,initialPids:[11],
    probe:()=>({...deps.probe(),mainPids:probes++ ? [11,12] : [11]})});
  assert.deepEqual(signals,[[11,'SIGTERM'],[11,'SIGKILL']]);
});
test('compact preserves drafts, clipboard and unrelated editors',()=>{
  const code=files['vial/compact-command.js'];
  const editor={tagName:'TEXTAREA',value:'draft',focus(){},dispatchEvent(){},isConnected:true};
  const ctx={composerEl:{isConnected:true,querySelector:()=>editor},compactBtn:null,Event,
    doc:{querySelector:()=>assert.fail('global search')},win:{navigator:{clipboard:{writeText:()=>assert.fail('clipboard')}}}};
  const run=vm.runInNewContext(code+'; createVialCompactCommand',ctx)(ctx,ctx).insertCompactCommand;
  run();
  assert.equal(editor.value,'draft');
  editor.value='';
  run();
  assert.equal(editor.value,'/compact');
  ctx.composerEl=null;
  run();
});
test('two independent contenders publish exactly one daemon owner',async t=>{
  const dir=home(t);
  const source=`
    import {acquireDaemonLock} from './src/daemon/daemon.mjs';
    const lock=acquireDaemonLock(process.argv[1]);
    process.send(Boolean(lock));
    process.once('disconnect',()=>lock?.release());
  `;
  const children=[0,1].map(()=>spawn(process.execPath,['--input-type=module','-e',source,dir],
    {stdio:['ignore','ignore','inherit','ipc'],timeout:8000}));
  const exits=children.map(child=>once(child,'exit'));
  try {
    const results=await Promise.all(children.map((child,i)=>Promise.race([
      once(child,'message').then(([owned])=>owned),
      exits[i].then(()=>{throw Error('Contender exited early');}),
    ])));
    assert.deepEqual(results.sort(),[false,true]);
    assert.ok(children.some(c=>c.pid===daemon.readExistingDaemonPid(dir)));
  } finally {
    for (const child of children) if(child.connected) child.disconnect();
    await Promise.all(exits);
  }
  assert.equal(daemon.readExistingDaemonPid(dir),0);
});
test('daemon ownership is exclusive, stale records recover and wake sends no signal',t=>{
  const dir=home(t),paths=getPaths(dir);
  fs.mkdirSync(paths.root);
  const owner=daemon.acquireDaemonLock(dir);
  assert.ok(owner);
  assert.equal(daemon.acquireDaemonLock(dir),null);
  assert.equal(daemon.readExistingDaemonPid(dir),process.pid);
  const signals=[];
  t.mock.method(process,'kill',(_,sig)=>signals.push(sig));
  launcher.startDaemonDetached(dir);
  assert.ok(fs.existsSync(paths.wakeFile));
  assert.ok(signals.every(sig=>sig===0));
  owner.release();
  fs.mkdirSync(paths.lockDir);
  fs.writeFileSync(path.join(paths.lockDir,randomUUID()),JSON.stringify({pid:process.pid,start:'obsolete'}));
  // Model a PID reuse even when the test process cannot run ps.
  const fresh=daemon.acquireDaemonLock(dir,()=> 'current');
  assert.ok(fresh);
  owner.release();
  assert.equal(daemon.readExistingDaemonPid(dir),process.pid);
  fresh.release();
});
test('telemetry reads require a consumer and history requires Home Studio',()=>{
  for(const cfg of [{enabled:false,homeStudio:true,taskIsland:true},{enabled:true}]) {
    assert.equal(daemon.wantsTelemetry(cfg),false);
    assert.equal(daemon.wantsHomeStats(cfg),false);
  }
  assert.equal(daemon.wantsTelemetry({enabled:true,taskIsland:true}),true);
  assert.equal(daemon.wantsHomeStats({enabled:true,contextVial:true}),false);
});
test('calm vial schedules one timer and blur cancels both timer and frame',()=>{
  const source=files['vial/canvas.js'];
  const timers=new Map(),frames=new Map();
  const ctx={disposed:false,open:true,viewMode:'vial',doc:{hidden:false},windowBlurred:false,
    live:{streaming:false},dragging:false,hoveredSlice:-1,lastPointerAt:0,lastFrameAt:0,
    frameTimer:0,rafId:0,perfActive:()=>false,vial:{step:()=>false,isCalm:()=>true,isSettled:()=>false},
    setTimeout:fn=>{timers.set(1,fn);return 1;},clearTimeout:id=>timers.delete(id),
    requestAnimationFrame:fn=>{frames.set(2,fn);return 2;},cancelAnimationFrame:id=>frames.delete(id)};
  const canvas=vm.runInNewContext(source+'; createVialCanvas',ctx)({},ctx,ctx);
  canvas.tickVial(100);
  canvas.wakeVial();
  assert.deepEqual([timers.size,frames.size],[1,0]);
  ctx.windowBlurred=true;
  canvas.wakeVial();
  assert.deepEqual([timers.size,frames.size],[0,0]);
  ctx.windowBlurred=false;
  ctx.dragging=true;
  canvas.tickVial(200);
  assert.deepEqual([timers.size,frames.size],[0,1]);
  canvas.stopVialFrames();
  assert.equal(frames.size,0);
});
test('semver comparison validates version format and orders releases',()=>{
  assert.ok(compare('0.3.0','0.2.3')>0);
  assert.equal(compare('0.3.0','0.3.0'),0);
  assert.ok(compare('0.2.9','0.10.0')<0);
  assert.throws(()=>compare('v0.3.0','0.3.0'),/version/);
});
test('shutdown targets only the locked instance, never a reused legacy PID',async t=>{
  const dir=home(t),p=getPaths(dir),signals=[];
  fs.mkdirSync(p.root);
  fs.writeFileSync(p.pidFile,process.pid+'\n');
  t.mock.method(process,'kill',(pid,signal)=>{signals.push(signal);return true;});
  assert.equal((await stopDaemonAndWait(0,dir)).wasRunning,false);
  assert.deepEqual(signals,[0]);
  assert.equal(fs.existsSync(p.stopFlagFile),false);
  const lock=daemon.acquireDaemonLock(dir);
  await assert.rejects(stopDaemonAndWait(0,dir),/timeout|timed out/);
  assert.equal(fs.readFileSync(p.stopFlagFile,'utf8').trim(),lock.id);
  lock.release();
});
test('loopback fetches reject redirects, sockets reject unrelated routes, Chinese launch paths round trip on macOS',async t=>{
  const seen=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{seen.push(opts.redirect);return new Response(null,{status:404});});
  await listEligiblePages(45001);
  await verifyLoopbackEndpoint(45001,'/devtools/browser/a');
  assert.deepEqual(seen,['error','error']);
  assert.throws(()=>new CdpSession('ws://127.0.0.1:45001/unrelated',45001));
  const plist=buildLaunchAgentPlist({nodeExe:'/usr/local/bin/node',cliPath:'/tmp/测试 目录/bin/codex-prism.mjs',dataRoot:'/tmp/测试 目录',logFile:'/tmp/测试 目录/daemon.log'});
  assert.match(plist,/测试 目录/);
  assert.match(plist,/<key>LimitLoadToSessionType<\/key>\s*<string>Aqua<\/string>/);
  assert.match(plist,/<key>ProcessType<\/key>\s*<string>Background<\/string>/);
  const script=buildLauncherScript({nodeExe:'/usr/local/bin/node',cliPath:'/tmp/测试 目录/bin/codex-prism.mjs'});
  assert.match(script,/测试 目录/);
  assert.equal(extractRemoteDebugPortFromCommand('/Applications/ChatGPT.app/Contents/MacOS/ChatGPT --remote-debugging-port=9341'),9341);
  assert.equal(parseProcessTable('  3022 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT\n').length,1);
});
test('macOS launcher app installs atomically with ad-hoc codesign and refuses unrelated bundles',t=>{
  const dir=home(t);
  const appPath=path.join(dir,'Applications','Codex (Prism).app');
  const first=createLauncherAppBundle({appPath,nodeExe:'/usr/local/bin/node',cliPath:'/tmp/codex-prism.mjs',codexBundlePath:''});
  assert.equal(first.appPath,appPath);
  assert.equal(fs.existsSync(path.join(appPath,'Contents','MacOS','CodexPrismLauncher')),true);
  const plist=fs.readFileSync(path.join(appPath,'Contents','Info.plist'),'utf8');
  assert.match(plist,new RegExp(LAUNCHER_BUNDLE_ID));
  const {version}=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  for (const key of ['CFBundleVersion','CFBundleShortVersionString']) {
    assert.ok(plist.includes(`<key>${key}</key>\n  <string>${version}</string>`),key);
  }
  const second=createLauncherAppBundle({appPath,nodeExe:'/usr/local/bin/node',cliPath:'/tmp/codex-prism.mjs',codexBundlePath:''});
  assert.equal(second.appPath,appPath);
  assert.deepEqual(fs.readdirSync(path.join(dir,'Applications')).filter(n=>n.startsWith('.codex-prism-stage-')),[]);
  const foreignApp=path.join(dir,'Applications','Other.app');
  fs.mkdirSync(path.join(foreignApp,'Contents'),{recursive:true});
  fs.writeFileSync(path.join(foreignApp,'Contents','Info.plist'),
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>com.example.other</string></dict></plist>');
  assert.throws(()=>createLauncherAppBundle({appPath:foreignApp,nodeExe:'/usr/local/bin/node',cliPath:'/tmp/codex-prism.mjs',codexBundlePath:''}),/unrelated app/);
});
test('layout diagnostics include detached windows and tolerate a closing window',async t=>{
  const pages=['A','B','C'].map((id,i)=>({type:'page',id,title:'private',
    url:i?'app://-/detached-window.html':'app://-/index.html',
    webSocketDebuggerUrl:'ws://127.0.0.1:45001/devtools/page/'+id}));
  t.mock.method(globalThis,'fetch',async()=>Response.json(pages));
  t.mock.method(CdpSession.prototype,'connect',async()=>{});
  t.mock.method(CdpSession.prototype,'evaluate',async function(){
    if(this.wsUrl.endsWith('C'))throw Error('private');
    return {required:{composerEditable:1},layout:{issues:this.wsUrl.endsWith('B')?['sidebarBlur']:[]}};
  });
  const result=await probeCodexCompat({port:45001});
  assert.equal(result.ok,false);
  assert.equal(result.pageId,'A');
  assert.deepEqual(result.windows.map(w=>w.ok),[true,false,false]);
  assert.deepEqual(result.windows[1].layout.issues,['sidebarBlur']);
  assert.doesNotMatch(JSON.stringify(result),/private|ws:\/\//);
});
test('native theme export uses all four actual surface, ink and accent colors',()=>{
  const palettes=vm.runInNewContext(files['native-theme.js']+'\nnativePalettes');
  const css=files['theme-styles.css'];
  const labels={obsidian:'enabled="1"',warm:'skin="warm"',crystal:'theme="light"',alabaster:'skin="alabaster"'};
  for(const [name,selector] of Object.entries(labels)){
    const rules=css.split('[data-codex-prism-'+selector+'] {')[1].split('}')[0];
    for(const [i,key] of ['bg','ink','tint'].entries()){
      assert.equal(rules.match(new RegExp('--cp-'+key+':\\s*(#[a-f0-9]+)'))[1],palettes[name][i+1]);
    }
  }
});
test('health check rejects extension / pet / loading windows before sending any wallpaper',async()=>{
  const {UI_INSTANCE}=await import('../src/runtime/bundle-compiler.mjs');
  const window={__codexPrismInstance:UI_INSTANCE,__codexPrismHostCall(){},__codexPrismApplyHostState(){},
    __codexPrismUpdateState(){},__codexPrismVersion:'ready'};
  const location={protocol:'app:',host:'-',pathname:'/index.html',search:''};
  const document={readyState:'complete',documentElement:{dataset:{}},getElementById:id=>!!id};
  const status=()=>vm.runInNewContext(WINDOW_STATUS,{window,location,document,URLSearchParams});
  for(const type of ['avatar','pet','extension']){
    document.documentElement.dataset.codexWindowType=type;
    assert.equal(status(),'skip');
  }
  document.documentElement.dataset.codexWindowType='electron';
  assert.equal(status(),'ready');
  location.pathname='/detached-window.html';
  assert.equal(status(),'ready');
  document.readyState='loading';
  assert.equal(status(),'pending');
  document.readyState='complete';
  window.__codexPrismInstance='old';
  assert.equal(status(),'');
  location.search='?initialRoute=/avatar-overlay';
  assert.equal(status(),'skip');
});
test('disabling smart video skips the standby media channel and preserves the main track',async t=>{
  const {activeMediaKey,transferWallpaper}=await import('../src/daemon/wallpaper-media.mjs');
  const {SPECTRUM}=await import('../src/config/spectrum.mjs');
  const cfg={enabled:true,smartVideo:false,wallpaper:{...SPECTRUM,enabled:true}};
  const a=activeMediaKey(cfg),b=activeMediaKey({...cfg,smartVideo:true});
  assert.notEqual(a,b);
  let primary=0,low=0;
  await transferWallpaper({async evaluate(expr){
    if(expr.includes('IncomingMedia.push('))primary++;
    if(expr.includes('.low.push('))low++;
  }},cfg,home(t));
  assert.ok(primary>0);assert.equal(low,0);
});

test('detectInstallOrigin distinguishes Homebrew, Git, and archive installs with stable opt paths',t=>{
  const brew=detectInstallOrigin('/opt/homebrew/Cellar/codex-prism-mac/0.3.0/libexec');
  assert.equal(brew.kind,'homebrew');
  assert.equal(brew.formula,'codex-prism-mac');
  assert.equal(brew.brewBin,'/opt/homebrew/bin/brew');
  assert.ok(brew.stableCli.startsWith('/opt/homebrew/opt/codex-prism-mac/'));
  assert.equal(brew.upgradeCommand,'brew upgrade codex-prism-mac');

  const gitDir=home(t);
  fs.mkdirSync(path.join(gitDir,'.git'));
  assert.equal(detectInstallOrigin(gitDir).kind,'git');

  const archiveDir=home(t);
  assert.equal(detectInstallOrigin(archiveDir).kind,'archive');
});

test('latestReleaseTag resolves GitHub 302 release redirect without REST API rate limits',async()=>{
  let calls=0;
  const res=await latestReleaseTag(async(url,opts)=>{
    calls++;
    assert.equal(url,'https://github.com/'+PROJECT+'/releases/latest');
    assert.equal(opts.redirect,'manual');
    assert.equal(opts.credentials,'omit');
    if(calls===1) return new Response(null,{status:502});
    return new Response(null,{status:302,headers:{location:'https://github.com/'+PROJECT+'/releases/tag/v0.3.1'}});
  });
  assert.equal(calls,2);
  assert.equal(res.version,'0.3.1');
  assert.equal(res.releaseUrl,'https://github.com/'+PROJECT+'/releases/tag/v0.3.1');

  await assert.rejects(
    latestReleaseTag(async()=>new Response(null,{status:302,headers:{location:'https://github.com/'+PROJECT+'/releases'}})),
    /unpublished/
  );
  await assert.rejects(
    latestReleaseTag(async()=>new Response(null,{status:302,headers:{location:'https://evil.example/releases/tag/v9.9.9'}})),
    /redirect/
  );
});

test('clean Git must reach the selected tag and compile before reload',async t=>{
  const dir=home(t), file=path.join(dir,'package.json');
  const origin={kind:'git',repoRoot:dir,packageJsonPath:file};
  const req=async url=>String(url).endsWith('release-manifest.json')
    ? new Response(null,{status:404})
    : new Response(null,{status:302,headers:{location:'https://github.com/'+PROJECT+'/releases/tag/v9.0.0'}});
  let reloads=0,broken=true;
  const calls=[];
  const up=createFullUpdater({origin,request:req,execFileImpl:async(_,args)=>{calls.push(args);return {stdout:''};},
    verifyImpl:async()=>{if(broken)throw Error('syntax');}, reloadImpl:async()=>{reloads++;}});
  const upgrade=async()=>{await up.command({},{action:'check'});await up.command({},{action:'upgrade'});};
  fs.writeFileSync(file,'{"version":"0.2.3"}');
  await upgrade();
  assert.equal(up.state().phase,'failed');
  assert.equal(reloads,0);
  fs.writeFileSync(file,'{"version":"9.0.0"}');
  await upgrade();
  assert.equal(up.state().phase,'failed');
  assert.equal(reloads,0);
  broken=false;
  await upgrade();
  assert.equal(reloads,1);
  assert.ok(calls.some(args=>args.includes('refs/tags/v9.0.0')));
});
test('reload handles spawn errors, nonzero exit and timeout; disk checks recover',async t=>{
  const dir=home(t),origin={kind:'git',stableRoot:dir,packageJsonPath:path.join(dir,'package.json')};
  for(const kind of ['error','exit','timeout']){
    const child=new EventEmitter();
    const result=launcher.triggerSelfReload(origin,'9.0.0',{spawnImpl:()=>child,timeoutMs:10});
    if(kind==='error') child.emit('error',Error('missing node'));
    if(kind==='exit') child.emit('exit',1);
    await assert.rejects(result,/missing node|reload|timeout/i);
  }
  fs.writeFileSync(origin.packageJsonPath,'{"version":"9.0.0"}');
  const up=createFullUpdater({origin,verifyImpl:async()=>{},reloadImpl:()=>{throw Error('spawn');},
    request:async()=>new Response(null,{status:404})});
  assert.equal(await up.checkDiskUpgrade(),false);
  assert.equal(up.state().phase,'failed');
  await up.command({},{action:'check'});
  assert.equal(up.state().phase,'unpublished');
});
test('unified full updater upgrades Homebrew, protects dirty Git, and auto-reloads on disk bump',async t=>{
  const releaseReq=async url=>String(url).endsWith('release-manifest.json')
    ? new Response(null,{status:404})
    : new Response(null,{status:302,headers:{location:'https://github.com/'+PROJECT+'/releases/tag/v9.0.0'}});

  // 1. Homebrew unified upgrade + auto reload
  const brewCalls=[];
  let brewReloads=0;
  const brewOrigin={
    kind:'homebrew',
    brewBin:'/opt/homebrew/bin/brew',
    formula:'codex-prism-mac',
    packageJsonPath:path.join(home(t),'package.json'),
    upgradeCommand:'brew upgrade codex-prism-mac',
  };
  const brewUp=createFullUpdater({
    origin:brewOrigin,
    currentVersion:'0.3.0',
    request:releaseReq,
    execFileImpl:async(bin,args)=>{ brewCalls.push([bin,args]); fs.writeFileSync(brewOrigin.packageJsonPath,'{"version":"9.0.0"}');return {stdout:'',stderr:''}; },
    verifyImpl:async()=>{},
    reloadImpl:()=>{ brewReloads++; },
  });
  await brewUp.command({},{action:'check'});
  assert.equal(brewUp.state().phase,'available');
  assert.equal(brewUp.state().current,'0.3.0');
  assert.equal(brewUp.state().base,'0.3.0');
  await brewUp.command({},{action:'upgrade',version:'9.0.0'});
  assert.equal(brewUp.state().phase,'ready');
  assert.deepEqual(brewCalls,[['/opt/homebrew/bin/brew',['upgrade','codex-prism-mac']]]);
  assert.equal(brewReloads,1);

  // 2. Dirty Git worktree refuses to overwrite local edits
  const gitDir=home(t);
  const dirtyUp=createFullUpdater({
    origin:{kind:'git',repoRoot:gitDir,packageJsonPath:path.join(gitDir,'package.json'),upgradeCommand:'git pull --ff-only'},
    currentVersion:'0.3.0',
    request:releaseReq,
    execFileImpl:async(_bin,args)=>{
      if(args[0]==='status') return {stdout:' M README.md\n',stderr:''};
      assert.fail('should not pull dirty tree');
    },
    reloadImpl:()=>assert.fail('should not reload dirty tree'),
  });
  await dirtyUp.command({},{action:'check'});
  await dirtyUp.command({},{action:'upgrade',version:'9.0.0'});
  assert.equal(dirtyUp.state().phase,'dirty');

  // 3. Archive install falls back cleanly to manual download instructions
  const archUp=createFullUpdater({
    origin:{kind:'archive',repoRoot:home(t),packageJsonPath:path.join(home(t),'package.json'),upgradeCommand:''},
    currentVersion:'0.3.0',
    request:releaseReq,
  });
  await archUp.command({},{action:'check'});
  await archUp.command({},{action:'upgrade',version:'9.0.0'});
  assert.equal(archUp.state().phase,'manual');

  // 4. External disk upgrade (e.g. user ran `brew upgrade` in Terminal) triggers self-reload once
  const diskDir=home(t);
  const pkgPath=path.join(diskDir,'package.json');
  fs.writeFileSync(pkgPath,JSON.stringify({version:'0.3.0'}));
  let diskReloads=0;
  const watchUp=createFullUpdater({
    origin:{kind:'homebrew',packageJsonPath:pkgPath},
    currentVersion:'0.3.0',
    reloadImpl:()=>{ diskReloads++; },
    verifyImpl:async()=>{},
  });
  assert.equal(readDiskPackageVersion({packageJsonPath:pkgPath}),'0.3.0');
  assert.equal(await watchUp.checkDiskUpgrade(),false);
  fs.writeFileSync(pkgPath,JSON.stringify({version:'0.3.1'}));
  assert.equal(await watchUp.checkDiskUpgrade(),true);
  assert.equal(await watchUp.checkDiskUpgrade(),false);
  assert.equal(diskReloads,1);
});
