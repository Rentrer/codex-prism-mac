/* Codex Prism · GPL-3.0-only · Synthetic transport, ephemeral signing key and private test home. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {BASE_VERSION,UI_PARTS,compileRuntimeBundle} from '../src/runtime/bundle-compiler.mjs';
import {ASSET,PROJECT,LIMIT,payloadFor,verifyPackage,digest,compare} from '../src/updates/release.mjs';
import {download,latest,latestReleaseTag} from '../src/updates/github.mjs';
import {createUpdater,resetUi} from '../src/updates/service.mjs';
import {createFullUpdater,readDiskPackageVersion} from '../src/updates/full-updater.mjs';
import {getPaths} from '../src/config/store.mjs';
import {stopDaemonAndWait,WINDOW_STATUS} from '../src/daemon/daemon.mjs';
import {buildLaunchAgentPlist,buildLauncherScript,createLauncherAppBundle,detectInstallOrigin,LAUNCHER_BUNDLE_ID} from '../src/platform/mac-launcher.mjs';
import {CdpSession,listEligiblePages} from '../src/cdp/transport.mjs';
import {extractRemoteDebugPortFromCommand,parseProcessTable,verifyLoopbackEndpoint} from '../src/platform/codex-env.mjs';
import {probeCodexCompat} from '../src/tools/probe-codex-compat.mjs';

const keys=generateKeyPairSync('ec',{namedCurve:'P-256'});
const verify=(raw,v)=>verifyPackage(raw,v,keys.publicKey);
const next='8001.0.1', second='8001.0.2';
const files=Object.fromEntries(UI_PARTS.map(name=>[name,fs.readFileSync(new URL('../src/runtime/'+name,import.meta.url),'utf8')]));
function seal(payload) {
  const signature=sign('sha256',Buffer.from(payload),{key:keys.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64');
  return JSON.stringify({payload,signature});
}
const raw=seal(payloadFor(next,files));
function home(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'prism-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
const meta=(version,data)=>({tag_name:'v'+version,draft:false,prerelease:false,
  assets:[{name:ASSET,id:42,state:'uploaded',digest:digest(data),size:Buffer.byteLength(data),url:'https://invalid.example/ignore'}]});
function fixture(t,version=next,data=raw) {
  const dir=home(t),calls=[],states=[];
  const request=async(url,opts)=>{
    calls.push(url);
    assert.equal(opts.redirect,'manual');
    assert.equal(opts.credentials,'omit');
    assert.equal(Object.keys(opts.headers).some(x=>/authorization|cookie/i.test(x)),false);
    return url.endsWith('/latest')?Response.json(meta(version,data)):new Response(data);
  };
  const args={homeDir:dir,request,verify,notify:s=>states.push(s.phase)};
  return {args,calls,states,dir,service:createUpdater(args),entry:{}};
}
async function stage(f,version=next){
  await f.service.command(f.entry,{action:'check'});
  assert.equal(f.service.state().phase,'available');
  await f.service.command(f.entry,{action:'install',version});
  assert.equal(f.service.pending,true);
}

test('update verification binds signature to project, trusted key, version and exact UI list',()=>{
  const ui=verify(raw,next);
  assert.ok(Object.isFrozen(ui.files));
  assert.ok(compare('1.10.1','1.9.12')>0);
  assert.throws(()=>compare('1.0.0-rc','0.0.0'));
  assert.throws(()=>verifyPackage(raw,next),/signature/);
  assert.throws(()=>verify(raw,second),/identity/);
  assert.throws(()=>verify(raw.replace(next,second)),/signature/);
  assert.throws(()=>verify(seal(payloadFor(next,files).replace(PROJECT,'Other/Other'))),/identity/);
  assert.throws(()=>verify(seal(payloadFor(next,{...files,'../daemon.mjs':'bad'}))),/incompatible/);
  assert.throws(()=>verify(' '.repeat(LIMIT+1)),/limit/);
  assert.ok(compileRuntimeBundle(undefined,ui).script.includes(next));
});
test('only manual checks query the fixed public repository. Confirmation and the actual window are required',async t=>{
  const f=fixture(t);
  await f.service.command(f.entry,{action:'install',version:next});
  await f.service.command(f.entry,{action:'unknown'});
  assert.deepEqual(f.calls,[]);
  await Promise.all([1,2].map(()=>f.service.command(f.entry,{action:'check',url:'https://invalid.example'})));
  assert.deepEqual(f.calls,['https://api.github.com/repos/'+PROJECT+'/releases/latest']);
  assert.equal(f.service.ui,null);
  await f.service.command(f.entry,{action:'install',version:second});
  assert.equal(f.service.state().phase,'expired');
  assert.equal(f.calls.length,1);
  await stage(f);
  assert.equal(f.calls.at(-1),'https://api.github.com/repos/'+PROJECT+'/releases/assets/42');
  await f.service.apply([],()=>assert.fail());
  assert.equal(f.service.state().phase,'interrupted');
  assert.equal(f.service.ui,null);
});
test('atomic multi-window update survives restart, supports a single offline rollback, leaves settings intact',async t=>{
  const f=fixture(t);
  const paths=getPaths(f.dir);
  fs.mkdirSync(paths.root);
  fs.writeFileSync(paths.configFile,'unchanged');
  await stage(f);
  const applied=[];
  await f.service.apply([f.entry,{}],async(e,ui)=>applied.push(ui.version));
  assert.deepEqual(applied,[next,next]);
  const restored=createUpdater(f.args);
  assert.equal(restored.state().current,next);
  assert.equal(restored.state().previous,BASE_VERSION);
  await restored.command(f.entry,{action:'rollback',version:BASE_VERSION,current:next});
  await restored.apply([f.entry],async(e,ui)=>assert.equal(ui,null));
  assert.equal(restored.state().phase,'rolledBack');
  assert.equal(createUpdater(f.args).state().current,BASE_VERSION);
  assert.equal(restored.state().previous,null);
  assert.equal(f.calls.length,2);
  assert.equal(fs.readFileSync(paths.configFile,'utf8'),'unchanged');
});
test('second update can roll back to the first signed version. Corrupt cache falls back to the installation',async t=>{
  const f=fixture(t);
  await stage(f);
  await f.service.apply([f.entry],async()=>{});
  const newer=seal(payloadFor(second,files));
  f.service=createUpdater({...f.args,request:async url=>url.endsWith('/latest')?Response.json(meta(second,newer)):new Response(newer)});
  await stage(f,second);
  await f.service.apply([f.entry],async()=>{});
  assert.equal(f.service.state().previous,next);
  await f.service.command(f.entry,{action:'rollback',version:next,current:second});
  await f.service.apply([f.entry],async()=>{});
  assert.equal(createUpdater(f.args).state().current,next);
  const file=path.join(getPaths(f.dir).root,'ui-update.json');
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(next,second));
  const recovered=createUpdater(f.args);
  assert.equal(recovered.ui,null);
  assert.equal(recovered.state().phase,'recovery');
});
test('switch failure restores both touched windows, including the faulting one, and commits nothing',async t=>{
  const f=fixture(t);
  await stage(f);
  const order=[],other={};
  await f.service.apply([f.entry,other],async(e,ui)=>{
    order.push([e===other,!!ui]);
    if(e===other&&ui)throw Error('failed to boot');
  });
  assert.deepEqual(order,[[false,true],[true,true],[false,false],[true,false]]);
  assert.equal(f.service.state().phase,'interrupted');
  assert.equal(createUpdater(f.args).ui,null);
});
test('offline, missing release, throttling, malformed source and stale offers are recoverable',async t=>{
  const f=fixture(t);
  for(const [response,status] of [[404,'unpublished'],[429,'rate'],[500,'download'],[0,'network']]){
    const s=createUpdater({...f.args,request:async()=>{if(!response)throw Error();return new Response(null,{status:response});}});
    await s.command(f.entry,{action:'check'});
    assert.equal(s.state().phase,status);
  }
  const corrupt=fixture(t,next,seal(payloadFor(next,{...files,'runtime-entry.js':'let = )'})));
  await corrupt.service.command(corrupt.entry,{action:'check'});
  await corrupt.service.command(corrupt.entry,{action:'install',version:next});
  assert.equal(corrupt.service.state().phase,'rejected');
  let now=1;
  const s=createUpdater({...f.args,now:()=>now});
  await s.command(f.entry,{action:'check'});
  now+=610000;
  await s.command(f.entry,{action:'install',version:next});
  assert.equal(s.state().phase,'expired');
  assert.equal(f.calls.length,1);
});
test('a manual update tolerates one transient gateway failure within the original deadline',async t=>{
  const calls=[];
  const request=async(url,init)=>{
    calls.push({url,signal:init.signal});
    if(calls.length%2) return new Response(null,{status:502});
    return url.endsWith('/latest') ? Response.json(meta(next,raw)) : new Response(raw);
  };
  const s=createUpdater({homeDir:home(t),verify,request});
  const entry={};
  await s.command(entry,{action:'check'});
  assert.equal(s.state().phase,'available');
  assert.equal(calls.length,2);
  await s.command(entry,{action:'install',version:next});
  assert.equal(s.pending,true);
  assert.equal(calls.length,4);
  for(const i of [0,2]){
    assert.equal(calls[i].url,calls[i+1].url);
    assert.equal(calls[i].signal,calls[i+1].signal);
  }
  let count=0;
  await assert.rejects(latest(async()=>{count++;return new Response(null,{status:503})}),/download/);
  assert.equal(count,2);
});
test('manual checks distinguish a newer local UI, timeouts and access refusals',async t=>{
  const entry={};
  for(const [request,status] of [
    [async()=>{throw new DOMException('Aborted','TimeoutError')},'timeout'],
    [async()=>new Response(null,{status:403}),'denied'],
    [async()=>new Response(null,{status:403,headers:{'x-ratelimit-remaining':'0'}}),'rate'],
  ]){
    let count=0;
    const s=createUpdater({homeDir:home(t),request:()=>{count++;return request()}});
    await s.command(entry,{action:'check'});
    assert.equal(s.state().phase,status);assert.equal(count,1);
    assert.equal(s.state().current,BASE_VERSION);
  }
  const old=fixture(t,'0.0.1');
  await old.service.command(old.entry,{action:'check'});
  assert.equal(old.service.state().published,'0.0.1');
  assert.equal(old.service.state().base,BASE_VERSION);
  assert.equal(old.service.state().available,null);
});
test('GitHub release requests reject draft builds, cross-origin redirect chains and truncated payloads',async()=>{
  const m=meta(next,raw);
  await assert.rejects(latest(async()=>Response.json({...m,prerelease:true})),/incompatible/);
  assert.equal((await latest(async()=>Response.json({...m,assets:[]}))).manual,true);
  const asset=m.assets[0];
  for(const dest of ['https://invalid.example/x','http://release-assets.githubusercontent.com/a','https://release-assets.githubusercontent.com:444/x']){
    await assert.rejects(download(asset,async()=>Response.redirect(dest,302)),/redirect/);
  }
  await assert.rejects(download(asset,async()=>new Response('short')),/integrity/);
  await assert.rejects(download({...asset,size:2},async()=>new Response('too large')),/limit/);
  let calls=0;
  assert.equal(await download(asset,async()=>++calls===1?Response.redirect('https://release-assets.githubusercontent.com/test',302):new Response(raw)),raw);
  assert.equal(calls,2);
});
test('shutdown timeout never signals a stale PID beyond liveness checks',async t=>{
  const dir=home(t),p=getPaths(dir),signals=[];
  fs.mkdirSync(p.root);
  fs.writeFileSync(p.pidFile,'12345\n');
  t.mock.method(process,'kill',(pid,signal)=>{signals.push(signal);return true;});
  await assert.rejects(stopDaemonAndWait(0,dir),/timeout|timed out/);
  assert.deepEqual(signals,[0]);
  assert.equal(fs.existsSync(p.stopFlagFile),true);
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
  assert.match(fs.readFileSync(path.join(appPath,'Contents','Info.plist'),'utf8'),new RegExp(LAUNCHER_BUNDLE_ID));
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
test('recovery bypasses a broken UI and preserves settings and the cached bytes in a backup',t=>{
  const dir=home(t),p=getPaths(dir);
  fs.mkdirSync(p.root);
  assert.equal(resetUi(dir),false);
  fs.writeFileSync(path.join(p.root,'ui-update.json'),'bad-cache');
  fs.writeFileSync(p.configFile,'saved-settings');
  assert.equal(resetUi(dir),true);
  const backup=fs.readdirSync(p.root).find(f=>f.endsWith('.bak'));
  assert.equal(fs.readFileSync(path.join(p.root,backup),'utf8'),'bad-cache');
  assert.equal(fs.readFileSync(p.configFile,'utf8'),'saved-settings');
  assert.equal(createUpdater({homeDir:dir}).state().phase,'idle');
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
test('offer download failure is distinct from a signature error. An older release does not downgrade the UI',async t=>{
  const f=fixture(t);
  const request=async url=>{
    if(url.endsWith('/latest'))return Response.json(meta(next,raw));
    throw Error('Offline');
  };
  const s=createUpdater({...f.args,request});
  await s.command(f.entry,{action:'check'});
  await s.command(f.entry,{action:'install',version:next});
  assert.equal(s.state().phase,'download');
  const old=fixture(t,'0.0.1');
  await old.service.command(old.entry,{action:'check'});
  assert.equal(old.service.state().phase,'current');
  assert.equal(old.calls.length,1);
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

test('unified full updater upgrades Homebrew and clean Git, protects dirty Git, and auto-reloads on disk bump',async t=>{
  const releaseReq=async()=>new Response(null,{status:302,headers:{location:'https://github.com/'+PROJECT+'/releases/tag/v9.0.0'}});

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
    execFileImpl:async(bin,args)=>{ brewCalls.push([bin,args]); return {stdout:'',stderr:''}; },
    reloadImpl:()=>{ brewReloads++; },
  });
  await brewUp.command({},{action:'check'});
  assert.equal(brewUp.state().phase,'available');
  assert.equal(brewUp.state().current,'0.3.0');
  assert.equal(brewUp.state().base,'0.3.0');
  await brewUp.command({},{action:'upgrade',version:'9.0.0'});
  assert.equal(brewUp.state().phase,'restarting');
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
  });
  assert.equal(readDiskPackageVersion({packageJsonPath:pkgPath}),'0.3.0');
  assert.equal(watchUp.checkDiskUpgrade(),false);
  fs.writeFileSync(pkgPath,JSON.stringify({version:'0.3.1'}));
  assert.equal(watchUp.checkDiskUpgrade(),true);
  assert.equal(watchUp.checkDiskUpgrade(),false);
  assert.equal(diskReloads,1);
});
