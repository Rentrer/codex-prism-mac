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
