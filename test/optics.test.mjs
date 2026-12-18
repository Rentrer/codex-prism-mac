/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createDefaultConfig, normalizeConfig, MAX_LIBRARY, SCENES, HABITATS } from '../src/config/schema.mjs';
import { saveWallpaperBuffer, clearWallpaper, updateConfigPatch, readConfig, readPreviews, ensureDataDirs, resolveWallpaperFilePath } from '../src/config/store.mjs';
import { SPECTRUM } from '../src/config/spectrum.mjs';
import { activeMediaKey, selectWallpaperFile, transferWallpaper } from '../src/daemon/wallpaper-media.mjs';
import { readCodexTelemetry, parseRolloutTail } from '../src/daemon/codex-telemetry.mjs';
import { createHomeStatsReader, parseRolloutUsage } from '../src/daemon/codex-home-stats.mjs';
import { rigParts, compileRuntimeBundle } from '../src/runtime/bundle-compiler.mjs';

function runtimeParts(parts) {
  return parts.map(name => fs.readFileSync(new URL('../src/runtime/'+name, import.meta.url), 'utf8')).join('\n;\n');
}

test('older settings preserve the linked image and do not turn on a wallpaper', () => {
  const old = { wallpaper:{ enabled:false, file:'migrated-background.png', mime:'image/png' }, mascot:{ species:'whale', size:'sm' } };
  const cfg = normalizeConfig(old);
  assert.equal(cfg.wallpaper.enabled,false);
  assert.equal(cfg.wallpaper.library[0].file,old.wallpaper.file);
  assert.equal(cfg.mascot.species,'whale');
  assert.equal(cfg.mascot.size,'sm');
  assert.equal(cfg.mascot.group,'pair');
  assert.deepEqual(normalizeConfig(cfg),cfg);
  assert.deepEqual(normalizeConfig(null),createDefaultConfig());
  assert.deepEqual(createDefaultConfig(),JSON.parse(fs.readFileSync(new URL('../config.example.json',import.meta.url))));
});

test('the dock has bounded width, a reachable system tab and validated visual settings', () => {
  const settings = normalizeConfig({
    dockWidth:876, hiddenTabs:['appearance','wallpaper','system','wallpaper','other'], motionLevel:'ultra',
    themeMode:'light', accent:'iris', intensity:500, mascot:{ group:'quad',habitat:'unknown',minis:true },
    wallpaper:{ enabled:true, scene:'aurora', favorites:['aurora','aurora','../../hidden.png'], recent:['moon','x'],
      library:[{file:'../escape.png',mime:'image/png'}, {file:'file.bin',mime:'text/html'}] },
  });
  assert.equal(settings.dockWidth,560);
  assert.equal(normalizeConfig({dockWidth:0}).dockWidth,380);
  assert.deepEqual(settings.hiddenTabs,['appearance','wallpaper']);
  assert.equal(settings.intensity,100);
  assert.equal(settings.themeMode,'light');
  assert.equal(settings.mascot.habitat,'auto');
  assert.equal(settings.mascot.group,'quad');
  assert.equal(settings.motionLevel,'ultra');
  assert.deepEqual(settings.wallpaper.library,[]);
  assert.equal(settings.wallpaper.enabled,true);
  assert.deepEqual(settings.wallpaper.favorites,['aurora']);
  assert.deepEqual(settings.wallpaper.recent,['moon']);
  assert.equal(normalizeConfig({wallpaper:{scene:'../other',enabled:true}}).wallpaper.enabled,false);
});

function isolated(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-prism-gallery-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('library deduplicates, stores thumbnails separately and preserves the migrated backup', t => {
  const home=isolated(t);
  const migrated='migrated-background.png';
  const backup=path.join(ensureDataDirs(home).wallpapersDir,migrated);
  fs.writeFileSync(backup,'kept');
  updateConfigPatch({wallpaper:{file:migrated,mime:'image/png'}},home);
  const sample={buffer:Buffer.from([1,2,3]),name:'lake.jpg',mime:'image/jpeg',thumb:'/9j/4AAQ'};
  const a=saveWallpaperBuffer(sample,home);
  const b=saveWallpaperBuffer({...sample,name:'sea.jpg',buffer:Buffer.from([8,9])},home);
  assert.ok(fs.existsSync(a.target));
  assert.equal(saveWallpaperBuffer(sample,home).fileName,a.fileName);
  const {wallpaper}=readConfig(home);
  assert.equal(wallpaper.library.length,3);
  assert.deepEqual(wallpaper.recent,[a.fileName,b.fileName]);
  assert.equal(readPreviews(wallpaper,home)[a.fileName],'data:image/jpeg;base64,'+sample.thumb);
  assert.ok(!JSON.stringify(wallpaper).includes(sample.thumb));
  updateConfigPatch({wallpaper:{scene:'moon',favorites:['moon',a.fileName]}},home);
  clearWallpaper(home,migrated);
  assert.equal(fs.readFileSync(backup,'utf8'),'kept');
  const after=clearWallpaper(home,a.fileName);
  assert.ok(!fs.existsSync(a.target));
  assert.ok(!fs.existsSync(a.target+'.preview'));
  assert.ok(fs.existsSync(b.target));
  assert.equal(after.wallpaper.enabled,true);
  assert.equal(after.wallpaper.scene,'moon');
  assert.deepEqual(after.wallpaper.favorites,['moon']);
  clearWallpaper(home,'not-registered');
  assert.deepEqual(readConfig(home),after);
});

test('full gallery does not evict saved files', t => {
  const home=isolated(t);
  const add=n=>saveWallpaperBuffer({buffer:Buffer.from([n]),name:'image',mime:'image/webp'},home);
  const first=add(0);
  for(let i=1;i<MAX_LIBRARY;i++) add(i);
  assert.throws(()=>add(100),/library-full/);
  assert.ok(fs.existsSync(first.target));
  assert.equal(add(0).fileName,first.fileName);
  assert.equal(readConfig(home).wallpaper.library.length,MAX_LIBRARY);
});

test('the built-in video persists outside the import limit and only accepts trusted metadata', t=>{
  const home=isolated(t);
  const library=Array.from({length:MAX_LIBRARY},(_,i)=>({file:i+'.jpg',name:i+'.jpg',mime:'image/jpeg'}));
  const patch={file:SPECTRUM.file,kind:'image',name:'fake',mime:'text/html',library:[]};
  selectWallpaperFile({library},patch);
  assert.deepEqual(patch,SPECTRUM);
  const keys=[SPECTRUM.file,library[0].file,'@unknown'];
  updateConfigPatch({wallpaper:{...patch,enabled:true,library,recent:keys,favorites:keys}},home);
  const cfg=readConfig(home);
  assert.equal(activeMediaKey(cfg,home),SPECTRUM.file);
  assert.equal(cfg.wallpaper.kind,'video');
  assert.deepEqual(cfg.wallpaper.library,library);
  assert.deepEqual(cfg.wallpaper.favorites,keys.slice(0,2));
  assert.deepEqual(cfg.wallpaper.recent,keys.slice(0,2));
  assert.equal(resolveWallpaperFilePath(SPECTRUM.file,home),null);
  assert.deepEqual(clearWallpaper(home,SPECTRUM.file),cfg);
  assert.equal(activeMediaKey({...cfg,enabled:false},home),'');
  for (const override of [{scene:'aurora'},{enabled:false}]) {
    assert.equal(activeMediaKey({...cfg,wallpaper:{...cfg.wallpaper,...override}},home),'');
  }
  const untrusted={file:'@unknown',name:'bad file',mime:'video/mp4',library:[]};
  selectWallpaperFile(cfg.wallpaper,untrusted);
  assert.deepEqual(untrusted,{});
  const local={file:library[1].file,mime:'video/mp4'};
  selectWallpaperFile(cfg.wallpaper,local);
  assert.deepEqual(local,library[1]);
  const {script}=compileRuntimeBundle(cfg);
  assert.ok(script.includes('data:image/jpeg;base64,'));
  assert.ok(!script.includes('data:video/mp4') && script.length < 2_000_000);
});

test('a local import still transfers in independently decodable slices',async t=>{
  const home=isolated(t);
  const buffer=Buffer.alloc(315_011,0xa7);
  const {config,fileName}=saveWallpaperBuffer({buffer,mime:'video/mp4',name:'loop.mp4'},home);
  assert.ok(activeMediaKey(config,home).startsWith(fileName+':'));
  const context={window:{}};
  await transferWallpaper({evaluate:source=>vm.runInNewContext(source,context)},config,home);
  const chunks=context.window.__codexPrismIncomingMedia;
  assert.ok(chunks.length>1);
  assert.deepEqual(Buffer.concat(chunks.map(c=>Buffer.from(c,'base64'))),buffer);
});

test('compiled renderer exits without side effects for unsupported windows', () => {
  const {script,version}=compileRuntimeBundle();
  assert.equal(compileRuntimeBundle({accent:'amber',uiFont:'name $$ $&'}).version,version);
  assert.ok(!script.includes('data-testid='));
  for (const [kind,search,protocol] of [['extension','','app:'],['avatar','','app:'],['pet','','app:'],['electron','?initialRoute=/avatar-overlay','app:'],['electron','','https:']]) {
    const window={};window.top=window;
    vm.runInNewContext(script,{window,document:{documentElement:{dataset:{codexWindowType:kind}}},location:{protocol,host:'-',pathname:'/index.html',search},URLSearchParams});
    assert.deepEqual(Object.keys(window),['top']);
  }
});

test('the local rig, gallery, and motion presets stay in sync with desktop settings', () => {
  const read=file=>fs.readFileSync(new URL('../src/runtime/optics/'+file+'.js',import.meta.url),'utf8');
  const context=vm.createContext({window:{},performance});
  vm.runInContext(runtimeParts(rigParts)+'\n'+read('spring'),context);
  assert.deepEqual([...vm.runInContext('mascotRig.HABITAT_MODES',context)],HABITATS.slice(1));
  const spring=vm.runInContext('springLinear("snappy")',context);
  assert.equal(spring.samples[0],0);
  assert.equal(spring.samples.at(-1),1);
  assert.ok(spring.durationMs>0);
  const scenes=fs.readFileSync(new URL('../src/runtime/scenes.js',import.meta.url),'utf8');
  assert.deepEqual([...vm.runInContext(scenes+'\nObject.keys(landscapePalettes)',context)],SCENES);
});

test('existing setups pick up glass, wallpaper colors and task reactions with independent opt-outs',()=>{
  const older=normalizeConfig({accent:'iris',mascot:{species:'dragon',group:'solo'}});
  assert.equal(older.accent,'iris');
  assert.equal(older.mascot.group,'solo');
  assert.equal(older.autoTint && older.liquidGlass && older.mascot.taskReactions,true);
  const off=normalizeConfig({autoTint:false,liquidGlass:false,glassStrength:200,mascot:{taskReactions:false}});
  assert.deepEqual([off.autoTint,off.liquidGlass,off.mascot.taskReactions,off.glassStrength],[false,false,false,100]);
  assert.equal(normalizeConfig({glassStrength:-8}).glassStrength,0);
});

test('wallpaper colors handle transparent, neutral, cold and warm media at both contrasts',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/optics/color.js',import.meta.url),'utf8');
  const palette=vm.runInNewContext(src+'\nderiveWallpaperPalette');
  const channels=hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16));
  const lum=hex=>channels(hex).reduce((v,n,i)=>{
    const s=n/255;
    return v+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
  },0);
  for(const light of [true,false]) {
    for(const sample of [[],[0,0,0,0],[230,230,230,255],[11,255,90,255],[255,100,20,255],[70,35,240,255]]){
      const tones=palette(sample,light);
      assert.equal(tones.length,4);
      for(const v of tones) assert.match(v,/^#[a-f0-9]{6}$/);
      for(const v of tones.slice(1,3)) {
        const y=lum(v), bg=lum(light?'#f4f7fb':'#18191e');
        assert.ok((Math.max(y,bg)+.05)/(Math.min(y,bg)+.05)>4.5);
      }
    }
    const [r,,b]=channels(palette([20,120,220,255],light)[1]);
    assert.ok(b>r);
    assert.deepEqual(palette([10,120,240,0,220,100,20,255],light),palette([220,100,20,255],light));
  }
});

test('performance preferences are opt-in and independent of saved optical settings',()=>{
  const before=normalizeConfig({liquidGlass:true,glassStrength:75,ripple:'all',motionLevel:'ultra'});
  assert.equal(before.performanceMode,false);
  assert.equal(before.reduceCodexMotion,false);
  assert.equal(normalizeConfig({performanceMode:'0',reduceCodexMotion:'false'}).performanceMode,false);
  for(const enabled of [{performanceMode:true},{reduceCodexMotion:true},{performanceMode:true,reduceCodexMotion:true}]){
    const next=normalizeConfig({...before,...enabled});
    assert.deepEqual(next,{...before,...enabled});
    assert.deepEqual(normalizeConfig({...next,performanceMode:false,reduceCodexMotion:false}),before);
  }
});

test('repeated daemon polls reuse only a matching runtime and settings snapshot',()=>{
  const defaults=compileRuntimeBundle();
  const repeat=compileRuntimeBundle(createDefaultConfig());
  assert.equal(defaults.version,repeat.version);
  assert.equal(defaults.script,repeat.script);
  const changed=compileRuntimeBundle({performanceMode:true});
  assert.equal(changed.version,defaults.version);
  assert.ok(changed.script!==defaults.script && changed.script.includes('"performanceMode":true'));
  assert.equal(compileRuntimeBundle().script,defaults.script);
});

test('each rendering and feedback setting survives an independent restart',t=>{
  const home=isolated(t);
  const keys=['adaptiveFps','longChat','deepSleep','highRefresh','freezeOnScroll','blurSaver','inputPriority','onDemand','smartVideo','nativeExport','taskFlow','taskIsland','petWorkbench'];
  updateConfigPatch({accent:'amber',mascot:{species:'dragon'},reduceCodexMotion:true},home);
  for (const key of keys) {
    assert.equal(readConfig(home)[key],true);
    updateConfigPatch({[key]:false},home);
    const cfg=readConfig(home);
    assert.equal(cfg.accent,'amber');assert.equal(cfg.mascot.species,'dragon');
    assert.equal(cfg.reduceCodexMotion,true);
    for(const name of keys)assert.equal(cfg[name],name!==key);
    updateConfigPatch({[key]:true},home);
  }
});

test('display pacing tracks high refresh signals, sheds work under load and recovers',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/scheduling.js',import.meta.url),'utf8');
  const config={adaptiveFps:true,highRefresh:true};
  const pace=vm.runInNewContext(src+'\ncreateFramePacer()',{config,motion:()=> 'ultra'});
  let now=0;
  function frames(hz,n,slow=false){
    for(let i=0;i<n;i++){
      now+=1000/hz*(slow && i%3===0?3:1);
      pace.gap(now);
      pace.gap(now,'sky'); // Multiple callbacks in one display frame count once.
    }
  }
  for(const rate of [60,90,120,144,165,240]){
    pace.reset();frames(rate,75);
    assert.equal(pace.stats().hz,rate);
    assert.equal(pace.stats().tier,0);
    assert.ok(pace.gap(now)<=1000/rate);
    if(rate>=100)assert.ok(pace.gap(now,'sky')>1000/rate);
  }
  pace.reset();frames(144,60);frames(144,80,true);
  assert.equal(pace.stats().tier,2);
  assert.ok(pace.gap(now)>30);
  config.adaptiveFps=false;
  assert.ok(pace.gap(now)<7);
  config.adaptiveFps=true;
  frames(144,210);assert.equal(pace.stats().tier,0);
  now+=5500;pace.gap(now);
  assert.equal(pace.stats().tier,0);
  config.highRefresh=false;
  assert.ok(pace.gap(now)>16);
  config.adaptiveFps=false;assert.equal(pace.gap(now),16);
});

test('Dot and titlebar preferences, custom team and winter selections survive independent switches',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'prism-stage-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const old=normalizeConfig({mascot:{group:'pair',species:'dragon',winter:true}});
  assert.equal(old.mascot.customTeam,false);
  assert.equal(old.mascot.snow,true);
  assert.equal(old.mascot.group,'pair');
  updateConfigPatch({dotBackground:false,immersiveTitle:true,titleStyle:'mist',
    mascot:{customTeam:true,lineup:['dragon','cat','whale','cat','bad'],winter:true,snow:false,winterPets:['cat','whale','whale']}},home);
  const one=readConfig(home);
  assert.deepEqual(one.mascot.lineup,['dragon','cat','whale']);
  assert.deepEqual(one.mascot.winterPets,['cat','whale']);
  assert.equal(one.mascot.snow,false);
  updateConfigPatch({dotBackground:true,immersiveTitle:false,mascot:{customTeam:false,winter:false,snow:true}},home);
  const two=readConfig(home);
  assert.deepEqual([two.dotBackground,two.immersiveTitle,two.titleStyle],[true,false,'mist']);
  assert.deepEqual(two.mascot.lineup,one.mascot.lineup);
  assert.deepEqual(two.mascot.winterPets,one.mascot.winterPets);
  assert.equal(two.mascot.snow,true);
  assert.equal(normalizeConfig({mascot:{lineup:[],customTeam:true}}).mascot.lineup.length,1);
  assert.equal(normalizeConfig({titleStyle:'weird'}).titleStyle,'veil');
  assert.deepEqual(normalizeConfig({mascot:{winter:true,winterPets:['unknown']}}).mascot.winterPets,
    createDefaultConfig().mascot.winterPets);
});

test('little world follows local season boundaries and dayparts, with independent overrides',()=>{
  const cfg=normalizeConfig({mascot:{season:'unknown',daypart:'later',winter:true}});
  assert.deepEqual([cfg.mascot.season,cfg.mascot.daypart,cfg.mascot.snow],['auto','auto',true]);
  const src=fs.readFileSync(new URL('../src/runtime/optics/pet-world.js',import.meta.url),'utf8');
  const world=vm.runInNewContext(src+'\npetWorld');
  for(const [month,season] of ['winter','winter','spring','spring','spring','summer','summer','summer','autumn','autumn','autumn','winter'].entries()){
    for(const [hour,period] of [[0,'night'],[5,'dawn'],[8,'morning'],[12,'noon'],[14,'afternoon'],[17,'dusk'],[20,'night'],[23,'night']]){
      const now=new Date(2026,month,1,hour).getTime();
      assert.equal(world.resolve(now,'auto','auto').season,season);
      assert.equal(world.resolve(now,'auto','auto').period,period);
      assert.equal(world.resolve(now,'summer','auto').period,period);
      assert.equal(world.resolve(now,'auto','dawn').period,'dawn');
    }
  }
  assert.equal(world.resolve(new Date(2026,1,28,23,59).getTime(),'auto','auto').next,new Date(2026,2,1).getTime());
  assert.equal(world.resolve(Date.now(),'off','auto'),null);
});

test('seasonal props move across the canvas and daypart routines vary with local time',()=>{
  const files=['winter','rig','pet-world'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
  const {art,world}=vm.runInNewContext(files.join('\n')+'\n({art:mascotRig.mascotArt,world:petWorld})',{window:{},performance});
  const routines=new Set();
  for(const period of ['dawn','morning','noon','afternoon','dusk','night']){
    routines.add(world.routine({season:'winter',period},'cat',0.3));
    assert.equal(world.routine({season:'winter',period},'cat',0.8),null);
  }
  assert.equal(routines.size,6);
  for(const season of ['spring','summer','autumn','winter']){
    const pose=world.routine({season,period:'morning'},'cat',0.1);
    for(const kind of ['cat','dragon','clawd','whale']){
      const frames=new Set();
      for(const tick of [0,6,12,18,24]){
        const layers=art.buildClipLayers(kind,pose,tick,{winter:true});
        frames.add(JSON.stringify(layers));
        for(const f of layers)for(const row of f.rows)for(const c of row)
          if(c!=='.' && c!==' ')assert.ok(art.PALETTES[kind][c],kind+' '+pose+' '+c);
      }
      assert.ok(frames.size>=3,kind+' '+pose);
    }
  }
});

test('stroll poses face the route, plant feet on stop and animate by distance under winter outfits',()=>{
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
  const art=vm.runInNewContext(files.join('\n')+'\nmascotRig.mascotArt',{window:{},performance});
  for(const kind of ['cat','clawd','whale','dragon']){
    const frame=(dir,stride,strollPhase='move')=>JSON.stringify(art.buildClipLayers(kind,'walk',0,{dir,stride,strollPhase,winter:true}));
    const moving=[0,1,2,3].map(i=>frame('left',i));
    assert.ok(new Set(moving).size>=3,kind+' stride');
    for(let i=0;i<4;i++)assert.notEqual(moving[i],frame('right',i),kind+' faces route');
    assert.equal(frame('left',1,'stop'),frame('left',2,'stop'),kind+' stops');
    assert.notEqual(frame('left',0,'turn'),moving[0],kind+' prepares');
  }
});

test('workbench tools animate on every species and remain distinct under winter outfits',()=>{
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
  const art=vm.runInNewContext(files.join('\n')+'\nmascotRig.mascotArt',{window:{},performance});
  for(const kind of ['cat','clawd','whale','dragon']){
    const tools=new Set();
    for(const pose of ['taskThink','taskBook','taskScan','taskRun','taskDesk','taskKeys','taskLab','taskPermit','taskWait','write']){
      const frames=new Set();
      for(let tick=0;tick<4;tick++){
        const layers=art.buildClipLayers(kind,pose,tick,{winter:true});
        for(const layer of layers)for(const row of layer.rows)for(const ch of row)
          if(ch!=='.' && ch!==' ')assert.ok(art.PALETTES[kind][ch],kind+' '+pose+' '+ch);
        frames.add(JSON.stringify(layers));
      }
      assert.ok(frames.size>1,kind+' '+pose);
      tools.add([...frames][0]);
    }
    assert.equal(tools.size,10,kind);
  }
});

test('all four winter sprites follow poses, preserve eyes, use real palette keys and reuse layers',()=>{
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
  const art=vm.runInNewContext(files.join('\n')+'\nmascotRig.mascotArt',{window:{},performance});
  for(const kind of ['cat','clawd','whale','dragon']){
    for(const pose of ['idle','sleep','walk','taskLab','happy','typing','peek','flat']){
      const base=art.buildClipLayers(kind,pose,0,{winter:false});
      const warm=art.buildClipLayers(kind,pose,0,{winter:true});
      const extra=warm.filter(part=>!base.includes(part));
      if(pose==='idle'){
        assert.ok(extra.length>=2,kind);
        const again=art.buildClipLayers(kind,pose,0,{winter:true});
        assert.ok(extra.every(part=>again.includes(part)));
      }
      for(const part of extra)for(const row of part.rows)for(const ch of row)if(ch!=='.')assert.ok(art.PALETTES[kind][ch],ch);
      const eye=base.find(f=>f.rows.some(r=>r.includes('o')));
      if(eye)assert.ok(warm.includes(eye));
    }
  }
});

test('winter snow scene builds tapered snowdrifts, sheds mist/dust particles on typing and stops in reduced motion',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/optics/snow-scene.js',import.meta.url),'utf8');
  let rafId=0;
  const rafs=new Map();
  const fakeCtx={
    globalAlpha:1, lineWidth:1, fillStyle:'', strokeStyle:'',
    setTransform(){}, clearRect(){}, fillRect(){}, beginPath(){}, moveTo(){}, lineTo(){},
    quadraticCurveTo(){}, closePath(){}, arc(){}, fill(){}, stroke(){}, drawImage(){},
    createLinearGradient(){ return { addColorStop(){} }; },
    createRadialGradient(){ return { addColorStop(){} }; },
  };
  const makeNode=(tag,id='')=>{
    const node={
      tag, id, className:'', attrs:{}, children:[], isConnected:true, clientWidth:736,
      setAttribute(k,v){ this.attrs[k]=String(v); },
      getContext(){ return fakeCtx; },
      getBoundingClientRect(){ return { left:0, top:0, width:736, height:224 }; },
      querySelector(sel){ return this.children.find(c=>'#'+c.id===sel) || null; },
      insertBefore(el,ref){ const i=this.children.indexOf(ref); if(i>=0)this.children.splice(i,0,el); else this.children.push(el); el.parent=this; },
      append(el){ this.children.push(el); el.parent=this; },
      remove(){ this.isConnected=false; if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this); },
    };
    return node;
  };
  const win={
    devicePixelRatio:2,
    getComputedStyle(){ return { borderTopLeftRadius:'18px' }; },
    requestAnimationFrame(fn){ const id=++rafId; rafs.set(id,fn); return id; },
    cancelAnimationFrame(id){ rafs.delete(id); },
  };
  const doc={ createElement:tag=>makeNode(tag) };
  const core=vm.runInNewContext(src+'\nsnowSceneCore',{window:win,document:doc,performance});

  const profile=core.buildSnowProfile(246,18,3);
  assert.equal(profile.length,246);
  assert.equal(profile[0],0);
  assert.equal(profile[245],0);
  const mid=profile.slice(20,226);
  assert.ok(Math.max(...mid)<=16 && Math.min(...mid)>=4);

  const host=makeNode('div');
  const stage=makeNode('div','codex-prism-mascot-host');
  host.append(stage);
  const composer=makeNode('div');
  const scene=core.createSnowScene(host,composer,{win,doc,moving:true,dark:true,paused:false});
  assert.equal(host.children[0],scene.canvas);
  assert.equal(scene.canvas.id,'codex-prism-snow-scene');
  assert.equal(scene.getStats().active,true);
  assert.ok(scene.getStats().flakes>=30);

  scene.onType(220,true);
  assert.ok(scene.getStats().shed>=10 && scene.getStats().puffs>=6);
  scene.onBurst();
  assert.ok(scene.getStats().particles>=30);

  scene.setPaused(true);
  assert.equal(scene.getStats().active,false);
  assert.equal(rafs.size,0);
  scene.setPaused(false);
  assert.equal(scene.getStats().active,true);

  scene.update({moving:false});
  assert.equal(scene.getStats().active,false);
  assert.equal(scene.getStats().particles,0);
  assert.equal(rafs.size,0);

  scene.destroy();
  assert.equal(scene.canvas.isConnected,false);
  assert.equal(host.children.length,1);
});

test('built-in landscape scenes cache large plates across switches without pixel readback stalls',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/scenes.js',import.meta.url),'utf8');
  let renders=0, readbacks=0;
  const fakeCtx={
    globalAlpha:1, globalCompositeOperation:'source-over', fillStyle:'', strokeStyle:'', lineWidth:1,
    scale(){}, fillRect(){}, beginPath(){}, moveTo(){}, lineTo(){}, quadraticCurveTo(){}, closePath(){}, arc(){}, fill(){}, stroke(){},
    createLinearGradient(){ return { addColorStop(){} }; },
    createRadialGradient(){ return { addColorStop(){} }; },
    createImageData(w,h){ return { data:new Uint8ClampedArray(w*h*4) }; },
    putImageData(){},
    getImageData(){ readbacks++; return { data:new Uint8ClampedArray(16) }; },
    createPattern(){ return 'grain'; },
  };
  const doc={
    createElement(){
      return {
        width:0, height:0,
        getContext(){ return fakeCtx; },
        toDataURL(){ renders++; return 'data:image/webp;base64,ok-'+renders; },
      };
    },
  };
  const ctx=vm.createContext({doc,catalogs:{scenes:SCENES}});
  vm.runInContext(src,ctx);
  const a1=vm.runInContext('sceneImage("aurora",true)',ctx);
  const e1=vm.runInContext('sceneImage("ember",true)',ctx);
  const a2=vm.runInContext('sceneImage("aurora",true)',ctx);
  assert.equal(a1,a2);
  assert.notEqual(a1,e1);
  assert.equal(renders,2);
  assert.equal(readbacks,0);
});

test('conversation aurora state machine breathes calmly on idle, surges on streaming and signals completion or error',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/optics/conv-aura.js',import.meta.url),'utf8');
  const core=vm.runInNewContext(src+'\nconvAuraCore',{});
  const aura=core.createConvAuraState();

  const idleA=aura.optics(1000,true,false);
  const idleB=aura.optics(2600,true,false);
  assert.equal(idleA.phase,'idle');
  assert.equal(idleA.frameMs,core.IDLE_FRAME_MS);
  assert.notEqual(idleA.strength,idleB.strength);
  assert.ok(idleA.prism>=0.7 && idleA.reach>=0.7);

  aura.sync('working',5000);
  const start=aura.optics(5300,true,false);
  assert.equal(start.phase,'start');
  assert.ok(start.surge>0.2 && start.speed>1.4);

  const run=aura.optics(6500,true,false);
  assert.equal(run.phase,'running');
  assert.ok(run.strength>idleA.strength);

  aura.sync('done',22000);
  const longDone=aura.optics(22300,true,false);
  assert.equal(longDone.phase,'long-task-complete');
  assert.equal(longDone.semantic,'long-task-complete');

  assert.equal(aura.optics(24000,true,false).phase,'idle');

  aura.sync('error',25000);
  const err=aura.optics(25200,true,false);
  assert.equal(err.phase,'error-halted');
  assert.equal(err.semantic,'error-halted');
});

test('shallow-water vial physics responds to slosh, droplets and fill changes then settles to zero-drain idle',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/optics/vial-core.js',import.meta.url),'utf8');
  const core=vm.runInNewContext(src+'\nvialCore',{});

  assert.equal(core.formatTickTokens(258400*0.5),'129k');
  assert.equal(core.formatTickTokens(258400*0.75),'194k');
  assert.equal(core.formatTickTokens(500000*0.5),'250k');
  assert.equal(core.formatTickTokens(1000000),'1M');

  const phys=core.createWaterVialPhysics({fill:0.35,streaming:false});
  phys.injectSlosh(2.0);
  phys.step(0.016);
  const agitated=phys.getSnapshot();
  assert.ok(agitated.waveEnergy>1,'expected wave energy after slosh');
  assert.equal(phys.isSettled(),false);

  phys.spawnDropletNow();
  assert.equal(phys.getSnapshot().fallingCount,1);
  for(let i=0;i<60;i++) phys.step(0.016);
  assert.equal(phys.getSnapshot().fallingCount,0,'droplet should splash into meniscus');

  phys.setTargetFill(0.82);
  for(let i=0;i<420;i++) phys.step(0.016);
  const calm=phys.getSnapshot();
  assert.ok(Math.abs(calm.fill-0.82)<0.005);
  assert.equal(phys.isSettled(),true);

  assert.equal(normalizeConfig({contextVial:false}).contextVial,false);
  assert.equal(normalizeConfig({}).contextVial,true);
});

test('message and tool records are counted without deserializing their bodies',t=>{
  const body='SYNTHETIC_PRIVATE_BODY';
  const rows=[{type:'event_msg',payload:{type:'user_message',message:body}},
    {type:'response_item',payload:{type:'message',role:'assistant',content:body}},
    {type:'response_item',payload:{type:'function_call',arguments:body}}].map(r=>JSON.stringify(r)).join('\n');
  const parse=JSON.parse;
  let seen=0;
  t.mock.method(JSON,'parse',(raw,...args)=>{if(raw.includes(body))seen++;return parse(raw,...args);});
  assert.equal(parseRolloutUsage(rows).messages,2);
  assert.equal(parseRolloutTail(rows).totalSteps,1);
  assert.equal(seen,0);
});
test('local Codex telemetry parses model catalog, exact thread tokens and 5h/weekly quotas without retaining prompts',t=>{
  const home=isolated(t);
  const codexDir=path.join(home,'.codex');
  const sessDir=path.join(codexDir,'sessions','2026','12','15');
  fs.mkdirSync(sessDir,{recursive:true});

  fs.writeFileSync(path.join(codexDir,'models_cache.json'),JSON.stringify({
    models:[
      {
        slug:'gpt-6.3-astra',
        display_name:'GPT-6.3-Astra',
        visibility:'list',
        context_window:272000,
        effective_context_window_percent:95,
        default_reasoning_level:'low',
        supported_reasoning_levels:[{effort:'low'},{effort:'medium'},{effort:'high'},{effort:'xhigh'}],
        input_modalities:['text','image','audio'],
      },
      {
        slug:'gpt-6.2-sol',
        display_name:'GPT-6.2-Sol',
        visibility:'list',
        context_window:500000,
        effective_context_window_percent:95,
        default_reasoning_level:'medium',
        supported_reasoning_levels:['low','medium','high'],
        input_modalities:['text','image'],
      },
    ],
  }));

  const tidA='01a22bbe-92bf-7ab2-a7cf-53ba83e7cca7';
  const tidB='01a277b4-7206-76c0-952d-d64d8e0120c8';
  const rolloutA=path.join(sessDir,`rollout-2026-12-15T10-00-00-${tidA}.jsonl`);
  const rolloutB=path.join(sessDir,`rollout-2026-12-15T11-00-00-${tidB}.jsonl`);

  fs.writeFileSync(rolloutA,[
    JSON.stringify({type:'response_item',payload:{role:'user',content:'SECRET_PROMPT_DO_NOT_READ'}}),
    JSON.stringify({timestamp:'2026-12-15T04:09:50.000Z',type:'event_msg',payload:{type:'task_started'}}),
    JSON.stringify({type:'turn_context',payload:{model:'gpt-6.3-astra',effort:'high'}}),
    JSON.stringify({timestamp:'2026-12-15T04:09:53.500Z',type:'event_msg',payload:{type:'item_completed'}}),
    JSON.stringify({
      timestamp:'2026-12-15T04:10:00.000Z',
      type:'event_msg',
      payload:{
        type:'token_count',
        info:{
          model_context_window:258400,
          last_token_usage:{input_tokens:100000,cached_input_tokens:95000,output_tokens:400,reasoning_output_tokens:50,total_tokens:100400},
          total_token_usage:{input_tokens:500000,cached_input_tokens:450000,output_tokens:12000,reasoning_output_tokens:2000,total_tokens:512000},
        },
        rate_limits:{
          limit_id:'codex',
          plan_type:'plus',
          primary:{used_percent:19,window_minutes:300,resets_at:1797316369},
          secondary:{used_percent:69,window_minutes:10080,resets_at:1797702043},
          credits:{has_credits:false,unlimited:false,balance:'0'},
        },
      },
    }),
  ].join('\n'));

  // Newer empty session without rate_limits should still inherit global rate_limits from rolloutA
  fs.writeFileSync(rolloutB,JSON.stringify({type:'turn_context',payload:{model:'gpt-6.2-sol',effort:'medium'}})+'\n');
  const now=Date.now()/1000;
  fs.utimesSync(rolloutA,now-60,now-60);
  fs.utimesSync(rolloutB,now,now);

  const exact=readCodexTelemetry({homeDir:home,threadId:tidA});
  assert.equal(exact.models.length,2);
  assert.equal(exact.models[0].effectiveContextWindow,258400);
  assert.equal(exact.models[1].effectiveContextWindow,475000);
  assert.equal(exact.session.matchedExact,true);
  assert.equal(exact.session.model,'gpt-6.3-astra');
  assert.equal(exact.session.effort,'high');
  assert.equal(exact.session.contextWindow,258400);
  assert.equal(exact.session.lastUsage.totalTokens,100400);
  assert.equal(exact.session.cacheHitRate,0.95);
  assert.equal(exact.session.avgCacheRate,0.9);
  assert.equal(exact.session.ttftSeconds,3.5);
  assert.equal(exact.session.latestTps,40);
  assert.equal(exact.session.avgTps,40);
  assert.equal(exact.rateLimits.planType,'plus');
  assert.equal(exact.rateLimits.primary.remainingPercent,81);
  assert.equal(exact.rateLimits.secondary.remainingPercent,31);
  assert.equal(JSON.stringify(exact).includes('SECRET_PROMPT_DO_NOT_READ'),false);

  const emptySess=readCodexTelemetry({homeDir:home,threadId:tidB});
  assert.equal(emptySess.session.model,'gpt-6.2-sol');
  assert.equal(emptySess.rateLimits.primary.remainingPercent,81);
  const missing=readCodexTelemetry({homeDir:home,threadId:'11111111-2222-3333-4444-555555555555'});
  assert.equal(missing.session,null);
  assert.equal(missing.rateLimits.primary.remainingPercent,81);

  // Touching an older historical rollout file must NOT let its stale/expired rate_limits
  // shadow a newer rate_limits event from an actively used thread.
  const tidStale='019e0a69-7bab-7b61-a4bd-8cd1b4eb46ae';
  const staleDir=path.join(codexDir,'sessions','2026','05','09');
  fs.mkdirSync(staleDir,{recursive:true});
  const rolloutStale=path.join(staleDir,`rollout-2026-05-09T09-45-45-${tidStale}.jsonl`);
  fs.writeFileSync(rolloutStale,JSON.stringify({
    timestamp:'2026-05-09T09:45:45.000Z',
    type:'event_msg',
    payload:{
      type:'token_count',
      info:{model_context_window:258400,last_token_usage:{input_tokens:5000,cached_input_tokens:0,output_tokens:100,total_tokens:5100}},
      rate_limits:{
        limit_id:'codex',
        plan_type:'plus',
        primary:{used_percent:56,window_minutes:300,resets_at:1778519563},
        secondary:{used_percent:26,window_minutes:10080,resets_at:1778895975},
      },
    },
  })+'\n');
  fs.utimesSync(rolloutStale,now+30,now+30);

  const home2=isolated(t);
  fs.cpSync(codexDir,path.join(home2,'.codex'),{recursive:true});
  const afterTouch=readCodexTelemetry({homeDir:home2});
  assert.equal(afterTouch.rateLimits.primary.remainingPercent,81);
  assert.equal(afterTouch.rateLimits.secondary.remainingPercent,31);
  const viewingOld=readCodexTelemetry({homeDir:home2,threadId:tidStale});
  assert.equal(viewingOld.session.threadId,tidStale);
  assert.equal(viewingOld.rateLimits.primary.remainingPercent,81);
  assert.equal(viewingOld.rateLimits.secondary.remainingPercent,31);

  assert.deepEqual(parseRolloutTail('not-json\n'),{tokenCount:null,rateLimits:null,turnContext:null,activeTaskStartedAt:0,turns:0,turnSteps:0,totalSteps:0});
});

test('context vial fuses live mcp-notification usage with local telemetry and guards thread ownership',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/context-vial.js',import.meta.url),'utf8');
  const listeners=new Map();
  let fakeNow=1000;
  const hostCalls=[];
  const makeEl=(tag='div')=>{
    const attrs=new Map(), styleMap=new Map();
    const el={
      tagName:tag.toUpperCase(), className:'', textContent:'', title:'', hidden:false, isConnected:true,
      clientWidth:700, dataset:{}, children:[], parentElement:null,
      style:{
        setProperty(k,v){ styleMap.set(k,String(v)); },
        removeProperty(k){ styleMap.delete(k); },
        getPropertyValue(k){ return styleMap.get(k)||''; },
      },
      setAttribute(k,v){ attrs.set(k,String(v)); },
      getAttribute(k){ return attrs.get(k)??null; },
      removeAttribute(k){ attrs.delete(k); },
      append(...nodes){ for(const n of nodes){ if(n && typeof n==='object'){ n.parentElement=el; n.isConnected=true; el.children.push(n); } } },
      insertBefore(n,ref){
        n.parentElement=el; n.isConnected=true;
        const idx=el.children.indexOf(ref);
        if(idx>=0)el.children.splice(idx,0,n); else el.children.push(n);
      },
      remove(){
        el.isConnected=false;
        if(el.parentElement){
          const i=el.parentElement.children.indexOf(el);
          if(i>=0)el.parentElement.children.splice(i,1);
        }
      },
      addEventListener(){}, removeEventListener(){},
      getBoundingClientRect(){ return {left:0,top:0,right:700,bottom:40,width:700,height:40}; },
      matches(){ return false; },
      closest(){ return null; },
      querySelector(){ return null; },
      querySelectorAll(){ return []; },
    };
    return el;
  };
  const tid='01a22bbe-92bf-7ab2-a7cf-53ba83e7cca7';
  const selectedRow=makeEl('div');
  selectedRow.dataset.appActionSidebarThreadId=tid;
  selectedRow.matches=sel=>sel.includes('data-app-action-sidebar-thread-selected');
  const frame=makeEl('div');
  frame.querySelector=sel=>sel.includes('data-app-action-sidebar-thread-selected')?selectedRow:null;
  const page=makeEl('main');
  const trailing=makeEl('div');
  const toolbarRow=makeEl('div');
  toolbarRow.append(trailing);
  const composer=makeEl('div');
  composer.closest=sel=>sel.includes('frame')?frame:sel.includes('active-page')?page:null;
  composer.querySelector=sel=>sel==='[data-composer-trailing-controls]'?trailing:null;
  const de=makeEl('html');
  const win={
    location:{origin:'app://-',pathname:'/',search:'',hash:''},
    innerWidth:1280, innerHeight:800,
    addEventListener(type,fn){ (listeners.get(type)||listeners.set(type,[]).get(type)).push(fn); },
    removeEventListener(){},
  };
  const doc={
    hidden:false,
    createElement:tag=>makeEl(tag),
    querySelector:sel=>sel.includes('data-app-action-sidebar-thread-selected')?selectedRow:null,
  };
  const ctx=vm.createContext({
    win, doc, de, location:win.location, URLSearchParams,
    config:{enabled:true,contextVial:true,accent:'follow',darkPalette:'obsidian',lightPreset:'crystal'},
    disposed:false,
    editorSel:'.ProseMirror',
    listen:(t,ev,fn)=>{ if(t===win)(listeners.get(ev)||listeners.set(ev,[]).get(ev)).push(fn); },
    setAttr:(el,k,v)=>{ if(v==null)el.removeAttribute(k); else el.setAttribute(k,v); },
    text:(_zh,en)=>en,
    mode:()=>'dark', palette:()=>'obsidian', motion:()=>'smooth',
    sendHost:p=>{ hostCalls.push(p); return true; },
    vialCore:{},
    performance:{now:()=>fakeNow},
    CSS:{escape:s=>s},
    MutationObserver:class { observe(){} disconnect(){} },
    ResizeObserver:class { observe(){} disconnect(){} },
    requestAnimationFrame:()=>1, cancelAnimationFrame:()=>{},
    setTimeout, clearTimeout,
  });
  vm.runInContext(src,ctx);
  const vial=vm.runInContext('mountContextVial()',ctx);
  vial.update({box:composer,usage:20,streaming:true});
  const bar=toolbarRow.children[0];
  assert.equal(bar.className,'cp-pulse-bar');
  const [chipQuota,chipTps,chipCache,chipCtx]=bar.children;

  // Reject cross-origin and unrelated thread messages
  const emit=msg=>{ for(const fn of listeners.get('message')||[]) fn(msg); };
  emit({source:win,origin:'https://evil.example',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t1',tokenUsage:{last:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050},total:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050}}}}});
  assert.equal(chipCache.hidden,true);
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:'other-thread',turnId:'t1',tokenUsage:{last:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050},total:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050}}}}});
  assert.equal(chipCache.hidden,true);

  // Accept matching thread updates and compute live cache + interval TPS
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t1',tokenUsage:{last:{inputTokens:10000,cachedInputTokens:8000,outputTokens:100,totalTokens:10100},total:{inputTokens:20000,cachedInputTokens:15000,outputTokens:100,totalTokens:20100}}}}});
  assert.equal(chipCache.hidden,false);
  assert.equal(chipCache.children[1].textContent,'80.0%');
  assert.match(chipCache.title,/8,000 \/ 10,000 tok/);
  assert.match(chipCache.title,/15,000 \/ 20,000 tok/);
  assert.equal(chipTps.hidden,true);

  fakeNow=2000;
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t1',tokenUsage:{last:{inputTokens:10000,cachedInputTokens:8000,outputTokens:150,totalTokens:10150},total:{inputTokens:20000,cachedInputTokens:15000,outputTokens:150,totalTokens:20150}}}}});
  assert.equal(chipTps.hidden,false);
  assert.equal(chipTps.children[0].textContent,'50.0');

  // New turn preserves session total cache while resetting request cache and TPS
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'turn/started',params:{threadId:tid,turnId:'t2'}}});
  assert.equal(chipTps.hidden,true);
  assert.equal(chipCache.children[1].textContent,'75.0%');
  assert.equal(chipCtx.children[2].textContent,'20%');
  assert.equal(chipQuota.hidden,true);
  assert.ok(hostCalls.some(c=>c.type==='requestTelemetry' && c.threadId===tid));

  // Inline quota chip automatically prioritizes whichever window (5h vs weekly) is tighter
  const futureReset=Date.now()+7200_000;
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:55,usedPercent:45,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:24,usedPercent:76,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.hidden,false);
  assert.equal(chipQuota.children[0].textContent,'Wk');
  assert.equal(chipQuota.children[1].textContent,'24%');
  assert.equal(chipQuota.dataset.warn,'1');
  assert.match(chipQuota.title,/5h: 55%.*Weekly: 24%/);

  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:12,usedPercent:88,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:40,usedPercent:60,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'12%');
  assert.equal(chipQuota.dataset.warn,'2');

  // Live mcp-notification (account/rateLimits/updated) and mcp-response override stale rollout snapshots
  const futureSec=Math.floor((Date.now()+14400_000)/1000);
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'account/rateLimits/updated',params:{rateLimits:{limitId:'codex',planType:'plus',primary:{usedPercent:18,windowDurationMins:300,resetsAt:futureSec},secondary:{usedPercent:30,windowDurationMins:10080,resetsAt:futureSec+86400}}}}});
  assert.equal(chipQuota.children[0].textContent,'Wk');
  assert.equal(chipQuota.children[1].textContent,'70%');
  assert.equal(chipQuota.dataset.warn,'0');

  // Stale rollout telemetry with an older sampledAt must NOT overwrite fresher live MCP quota
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      sampledAt:Date.now()-3600_000,
      primary:{remainingPercent:5,usedPercent:95,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:16,usedPercent:84,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.children[1].textContent,'70%');

  // mcp-response with Codex's actual msg.message.result envelope updates live quota cleanly
  emit({source:win,origin:'app://-',data:{type:'mcp-response',requestMethod:'account/rateLimits/read',message:{id:'rl-1',result:{rateLimitsByLimitId:{codex:{planType:'plus',primary:{used_percent:9,window_minutes:300,resets_at:futureSec},secondary:{used_percent:22,window_minutes:10080,resets_at:futureSec+86400}}}}}}});
  assert.equal(chipQuota.children[1].textContent,'78%');

  // wham/usage bodyJsonString (rate_limit.primary_window / secondary_window) also parses cleanly and ignores null used_percent
  emit({source:win,origin:'app://-',data:{type:'fetch-response',bodyJsonString:JSON.stringify({plan_type:'plus',rate_limit:{primary_window:{used_percent:15,limit_window_seconds:18000,reset_at:futureSec},secondary_window:{used_percent:11,limit_window_seconds:604800,reset_at:futureSec+86400}}})}});
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'85%');
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'account/rateLimits/updated',params:{rateLimits:{primary:{usedPercent:null},secondary:{usedPercent:null}}}}});
  assert.equal(chipQuota.children[1].textContent,'85%');

  // Critical threshold & hysteresis: 86% triggers critical + near band, 79% holds warn, 77% clears
  vial.update({box:composer,usage:86,streaming:false});
  assert.equal(bar.dataset.critical,'1');
  assert.equal(chipCtx.dataset.warn,'1');
  vial.update({box:composer,usage:79,streaming:false});
  assert.equal(bar.dataset.critical,'0');
  assert.equal(chipCtx.dataset.warn,'1');
  vial.update({box:composer,usage:77,streaming:false});
  assert.equal(chipCtx.dataset.warn,'0');

  // Cache cliff detection: sharp drop in latest request cache hit rate sets data-warn="2"
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t2',tokenUsage:{last:{inputTokens:10000,cachedInputTokens:2000,outputTokens:100,totalTokens:10100},total:{inputTokens:30000,cachedInputTokens:17000,outputTokens:250,totalTokens:30250}}}}});
  assert.equal(chipCache.children[1].textContent,'20.0%');
  assert.equal(chipCache.dataset.warn,'2');

  const lastRequest=hostCalls.filter(c=>c.type==='requestTelemetry').length;
  vial.update({box:composer,streaming:true});
  assert.ok(hostCalls.slice(lastRequest).some(c=>c.type==='requestTelemetry' && c.force===true));
  // A delayed rollout marker must not discard a newer, owned post-compaction stream.
  const notification=(method,params)=>emit({source:win,origin:'app://-',data:{
    type:'mcp-notification',method,params:{threadId:tid,turnId:'t3',...params}}});
  notification('thread/compacted');
  assert.equal(chipCtx.children[2].textContent,'—');
  notification('thread/tokenUsage/updated',{tokenUsage:{modelContextWindow:10000,last:{totalTokens:600}}});
  assert.equal(chipCtx.children[2].textContent,'6%');
  vial.setTelemetry({session:{threadId:tid,matchedExact:true,compacted:true,sampledAt:Date.now()-500}});
  assert.equal(chipCtx.children[2].textContent,'6%');

  const nextThread='11111111-2222-3333-4444-555555555555';
  selectedRow.dataset.appActionSidebarThreadId=nextThread;
  vial.update({box:composer,streaming:false});
  const session={threadId:nextThread,matchedExact:true,contextWindow:1000,lastUsage:{totalTokens:300}};
  vial.setTelemetry({session});
  assert.equal(chipCtx.children[2].textContent,'30%');
  vial.setTelemetry({session:{...session,threadId:tid,lastUsage:{totalTokens:990}}});
  assert.equal(chipCtx.children[2].textContent,'30%');

  // On Home view, inline composer telemetry strip must unmount cleanly and restore on thread view
  vial.update({box:composer,home:true,streaming:false});
  assert.equal(toolbarRow.children.some(n=>n.className==='cp-pulse-bar'),false);
  assert.equal(de.getAttribute('data-codex-prism-vial'),null);
  vial.update({box:composer,home:false,streaming:false});
  assert.equal(toolbarRow.children.some(n=>n.className==='cp-pulse-bar'),true);
  assert.equal(de.getAttribute('data-codex-prism-vial'),'1');

  vial.destroy();
});

test('home stats reader aggregates rollout deltas, billable tokens, cache and subagent metadata without leaking prompts', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-home-stats-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const codexDir = path.join(home, '.codex');
  const sessDir = path.join(codexDir, 'sessions', '2026', '12', '15');
  const archDir = path.join(codexDir, 'archived_sessions');
  fs.mkdirSync(sessDir, { recursive: true });
  fs.mkdirSync(archDir, { recursive: true });

  const tidMain = '01a22bbe-92bf-7ab2-a7cf-53ba83e7cca7';
  const tidSub = '01a277b4-7206-76c0-952d-d64d8e0120c8';
  const rolloutMain = path.join(sessDir, `rollout-2026-12-15T10-00-00-${tidMain}.jsonl`);
  const rolloutSub = path.join(archDir, `rollout-2026-12-15T11-00-00-${tidSub}.jsonl`);

  fs.writeFileSync(rolloutMain, [
    JSON.stringify({ timestamp: '2026-12-15T04:00:00.000Z', type: 'session_meta', payload: { cwd: '/tmp/my-project' } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:01.000Z', type: 'turn_context', payload: { model: 'gpt-6.3-astra' } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:02.000Z', type: 'response_item', payload: { type: 'message', role: 'user', content: 'PRIVATE_PROMPT_SECRET' } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 500, total_tokens: 10500 } } } }),
    // Duplicate snapshot should not double count
    JSON.stringify({ timestamp: '2026-12-15T04:00:06.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 500, total_tokens: 10500 } } } }),
    JSON.stringify({ timestamp: '2026-12-15T04:00:10.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 15000, cached_input_tokens: 12000, output_tokens: 1000, total_tokens: 16000 } } } }),
  ].join('\n'));

  fs.writeFileSync(rolloutSub, [
    JSON.stringify({ timestamp: '2026-12-15T05:00:00.000Z', type: 'session_meta', payload: { cwd: '/tmp/my-project', parent_thread_id: tidMain } }),
    JSON.stringify({ timestamp: '2026-12-15T05:00:01.000Z', type: 'turn_context', payload: { model: 'gpt-6.2-sol' } }),
    JSON.stringify({ timestamp: '2026-12-15T05:00:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 4000, cached_input_tokens: 2000, output_tokens: 200, total_tokens: 4200 } } } }),
  ].join('\n'));

  const parsed = parseRolloutUsage(fs.readFileSync(rolloutMain, 'utf8'));
  const day = Object.values(parsed.days)[0];
  assert.equal(day.t, 16000);
  assert.equal(day.i, 15000);
  assert.equal(day.c, 12000);
  assert.equal(day.o, 1000);
  assert.equal(day.b, 4000); // (15000 - 12000) + 1000
  assert.deepEqual(day.ms['gpt-6.3-astra'], [16000, 4000, 15000, 12000, 1000]);

  const reader = createHomeStatsReader({ homeDir: home });
  const pending = reader.refresh({ force: true });
  assert.equal(reader.refresh({force:true}),pending);
  const snap = await pending;
  assert.equal(snap.records.length, 2);
  assert.equal(snap.records.filter(r => r.archived).length, 1);
  assert.equal(snap.records.filter(r => r.subagent).length, 1);
  assert.equal(snap.records.every(r => r.project === 'my-project'), true);
  assert.equal(JSON.stringify(snap).includes('PRIVATE_PROMPT_SECRET'), false);
  assert.equal(JSON.stringify(snap).includes('/tmp/my-project'), false);
  assert.equal(fs.existsSync(path.join(home, '.codex-prism', 'home-stats-cache.json')), true);
});

test('home studio mounts only on Home, switches Overview/Models/Quotas tabs and unmounts in thread view', () => {
  const src = fs.readFileSync(new URL('../src/runtime/home-studio.js', import.meta.url), 'utf8');
  const hostCalls = [];
  const makeEl = (tag = 'div') => {
    const attrs = new Map(), styleMap = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', value: '', hidden: false, disabled: false, isConnected: true,
      clientWidth: 700, offsetLeft: 20, offsetTop: 40, offsetHeight: 12,
      children: [], parentElement: null, nextSibling: null,
      get childElementCount() { return el.children.length; },
      style: {
        setProperty(k, v) { styleMap.set(k, String(v)); },
        removeProperty(k) { styleMap.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) {
        for (const n of nodes) {
          if (n && typeof n === 'object') {
            n.parentElement = el; n.isConnected = true; el.children.push(n);
          }
        }
      },
      replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
      insertBefore(n, ref) {
        n.parentElement = el; n.isConnected = true;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, n); else el.children.push(n);
        n.nextSibling = ref || null;
      },
      remove() {
        el.isConnected = false;
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
        }
      },
      addEventListener() {}, removeEventListener() {},
      closest() { return null; },
    };
    return el;
  };
  const pageContainer = makeEl('div');
  const composerRoot = makeEl('div');
  pageContainer.append(composerRoot);
  const composer = makeEl('div');
  composer.closest = sel => sel === '[data-codex-composer-root]' ? composerRoot : null;
  const de = makeEl('html');
  de.lang = 'zh-CN';
  const doc = {
    createElement: tag => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
  };
  const ctx = vm.createContext({
    win: {}, doc, de,
    config: { enabled: true, homeStudio: true, language: 'zh-CN', mascot: { enabled: true } },
    disposed: false,
    listen() {},
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (zh, _en) => zh,
    mode: () => 'dark', palette: () => 'obsidian',
    sendHost: p => { hostCalls.push(p); return true; },
    setTimeout, clearTimeout,
  });
  vm.runInContext(src, ctx);
  const studio = vm.runInContext('mountHomeStudio()', ctx);
  studio.update({ box: composer, home: true });
  assert.equal(hostCalls.some(c => c.type === 'requestHomeStats'), true);
  assert.equal(pageContainer.children[0].getAttribute('id'), 'codex-prism-home-studio-seat');
  assert.equal(pageContainer.children[0].getAttribute('data-mascot-clear'), '1');

  const today = new Date();
  const fmtD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayKey = fmtD(today);
  const prevDay = new Date(today);
  prevDay.setDate(prevDay.getDate() - 1);
  const prevKey = fmtD(prevDay);
  let rimSyncs = 0;
  const studio2 = vm.runInContext('mountHomeStudio(() => { rimSyncs += 1; })', Object.assign(ctx, { rimSyncs: 0 }));
  studio.destroy();
  studio2.update({ box: composer, home: true });
  assert.ok(ctx.rimSyncs >= 1, 'mounting home studio should notify Prism Rim');
  assert.equal(pageContainer.children[0].children[0].getAttribute('data-codex-prism-prism-box'), '1');
  assert.equal(pageContainer.children[0].children[0].getAttribute('data-codex-prism-prism-mirror'), '1');

  studio2.setStats({
    sig: 's1',
    modelNames: { 'gpt-6.3-astra': 'GPT-6.3-Astra', 'gpt-6.2-sol': 'GPT-6.2-Sol' },
    rateLimits: { planType: 'plus', primary: { remainingPercent: 84, windowMinutes: 300, resetsAt: Date.now() + 3600000 } },
    records: [{
      id: 'r1', archived: false, subagent: false, project: 'demo', model: 'gpt-6.3-astra', messages: 12, updatedMs: Date.now(),
      days: {
        [dayKey]: {
          t: 160000, b: 32000, i: 150000, c: 128000, o: 10000, m: 12,
          ms: { 'gpt-6.3-astra': [160000, 32000, 150000, 128000, 10000] },
        },
        [prevKey]: {
          t: 16000, b: 4000, i: 15000, c: 12000, o: 1000, m: 2,
          ms: { 'gpt-6.2-sol': [16000, 4000, 15000, 12000, 1000] },
        },
      },
    }],
  });

  const walk = (node, fn) => {
    fn(node);
    for (const c of node.children || []) walk(c, fn);
  };
  const collectText = (node, out = []) => {
    walk(node, (n) => { if (n.textContent) out.push(n.textContent); });
    return out;
  };
  const seatEl = pageContainer.children[0];
  const overviewText = collectText(seatEl).join(' ');
  assert.match(overviewText, /176K/);
  assert.match(overviewText, /GPT-6\.3-Astra/);

  // Heatmap uses 181-day Sunday-aligned grid and linear peak-ratio 5 levels (10% of peak -> level 1, peak -> level 5)
  const cells = [];
  walk(seatEl, (n) => { if (n.className === 'cp-hs-cell') cells.push(n); });
  assert.ok(cells.length >= 182 && cells.length <= 189, `expected 182..189 cells, got ${cells.length}`);
  assert.equal(cells[cells.length - 1].getAttribute('data-level'), '5');
  assert.equal(cells[cells.length - 2].getAttribute('data-level'), '1');

  // Billable pill switch updates KPI label & billable token total (32K + 4K = 36K)
  let billableBtn = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-metric-mode') === 'billable') billableBtn = n; });
  assert.ok(billableBtn, 'billable pill button should exist');
  billableBtn.onclick();
  const billableText = collectText(seatEl).join(' ');
  assert.match(billableText, /计费 Token/);
  assert.match(billableText, /36K/);

  // Expand two-column toggle mounts side quotas rail
  let expBtn = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-cp-hs-expand') === '1') expBtn = n; });
  assert.ok(expBtn, 'expand toggle button should exist');
  expBtn.onclick();
  assert.equal(seatEl.getAttribute('data-expanded'), '1');
  let hasSide = false;
  walk(seatEl, (n) => { if (n.className === 'cp-hs-side') hasSide = true; });
  assert.equal(hasSide, true, 'expanded overview must render right Live Quotas rail');

  // Models tab renders split (入 · 出 · 缓存) and supports in-place click-to-focus highlight
  let modelsTab = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-tab') === 'models') modelsTab = n; });
  modelsTab.onclick();
  const modelsText = collectText(seatEl).join(' ');
  assert.match(modelsText, /入/);
  assert.match(modelsText, /出/);
  assert.match(modelsText, /缓存/);
  let modelWrap = null, firstModelRow = null;
  walk(seatEl, (n) => {
    if (n.className === 'cp-hs-models-wrap') modelWrap = n;
    if (!firstModelRow && n.className === 'cp-hs-model-row') firstModelRow = n;
  });
  assert.ok(modelWrap && firstModelRow);
  firstModelRow.onclick({ stopPropagation() {} });
  assert.equal(modelWrap.getAttribute('data-has-focus'), '1');
  assert.equal(firstModelRow.getAttribute('data-focus'), 'active');

  // Quotas tab renders 5h window
  let quotasTab = null;
  walk(seatEl, (n) => { if (n.getAttribute('data-tab') === 'quotas') quotasTab = n; });
  quotasTab.onclick();
  assert.match(collectText(seatEl).join(' '), /84%/);

  // Leaving home unmounts seat cleanly
  studio2.update({ box: composer, home: false });
  assert.equal(pageContainer.children.length, 1);
  assert.equal(pageContainer.children[0], composerRoot);
  studio2.destroy();
});

test('conversation scan keeps active home composer when Home Studio pushes it below a short viewport', () => {
  const convSrc = fs.readFileSync(new URL('../src/runtime/conversation.js', import.meta.url), 'utf8');
  assert.match(convSrc, /const visible = inViewport\.length \? inViewport : activeCandidates;/);
  assert.match(convSrc, /el\.classList\.contains\('cp-home-panel'\)/);

  // Verify isHomeComposer rejects Dot messaging / non-home rail surfaces while accepting Home
  const fnMatch = convSrc.match(/function isHomeComposer\(box\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(fnMatch, 'isHomeComposer helper must exist in conversation.js');
  const isHomeComposer = new Function(`return (${fnMatch[0]});`)();

  const makeBox = ({ matches = {}, attrs = {} } = {}) => ({
    closest(sel) {
      for (const [k, v] of Object.entries(matches)) {
        if (sel.includes(k)) return v;
      }
      for (const [k, v] of Object.entries(attrs)) {
        if (sel === `[${k}]`) return { getAttribute: () => v };
      }
      return null;
    },
  });

  // Real Home composer (with placement="home")
  assert.equal(isHomeComposer(makeBox({ attrs: { 'data-composer-placement': 'home' } })), true);
  // Real Home composer (via group/home-composer-layout without placement attribute)
  assert.equal(isHomeComposer(makeBox({ matches: { 'group/home-composer-layout': {} } })), true);
  // Thread composer
  assert.equal(isHomeComposer(makeBox({ matches: { 'data-composer-placement="thread"': {} } })), false);
  // Dot messaging composer (messaging-root + data-rail-home-surface="other", no placement)
  assert.equal(isHomeComposer(makeBox({ matches: { '.messaging-root': {} }, attrs: { 'data-rail-home-surface': 'other' } })), false);
  // Non-home rail surface even without messaging-root
  assert.equal(isHomeComposer(makeBox({ attrs: { 'data-rail-home-surface': 'other' } })), false);
  // Generic standalone composer without home markers must not mount Home Studio
  assert.equal(isHomeComposer(makeBox()), false);

  // Verify context-vial skips Dot messaging / single-line composers as well as Home
  const vialSrc = fs.readFileSync(new URL('../src/runtime/context-vial.js', import.meta.url), 'utf8');
  const nonThreadMatch = vialSrc.match(/function isNonThreadComposer\(box\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(nonThreadMatch, 'isNonThreadComposer helper must exist in context-vial.js');
  const makeCheck = (isHomeVal) => new Function('isHome', `return (${nonThreadMatch[0]});`)(isHomeVal);
  const check = makeCheck(false);
  const makeVialBox = ({ layout = 'multiline', matches = {}, attrs = {} } = {}) => ({
    getAttribute(k) { return k === 'data-composer-layout' ? layout : null; },
    closest(sel) {
      for (const [k, v] of Object.entries(matches)) if (sel.includes(k)) return v;
      for (const [k, v] of Object.entries(attrs)) if (sel === `[${k}]`) return { getAttribute: () => v };
      return null;
    },
  });
  assert.equal(check(makeVialBox()), false);
  assert.equal(check(makeVialBox({ matches: { 'data-composer-placement="thread"': {} }, attrs: { 'data-rail-home-surface': 'local-thread' } })), false);
  assert.equal(check(makeVialBox({ layout: 'single-line' })), true);
  assert.equal(check(makeVialBox({ matches: { '.messaging-root': {} } })), true);
  assert.equal(check(makeVialBox({ attrs: { 'data-rail-home-surface': 'other' } })), true);
  assert.equal(makeCheck(true)(makeVialBox()), true);
});

test('home studio adapts height via CSS custom property and compact mode without scrolling host page or rebuilding DOM', () => {
  const css = fs.readFileSync(new URL('../src/runtime/home-studio.css', import.meta.url), 'utf8');
  assert.equal(/\[data-cp-hs-host="1"\][^}]*overflow-y\s*:\s*auto/.test(css), false, 'host page must not become a scrolling page');
  assert.equal(/--hs-mono:\s*var\(--codex-prism-code-font,/.test(css), false, 'must not unconditionally use --codex-prism-code-font when it defaults to literal "default"');
  assert.equal(/font:\s*[^;]*\binherit\b/.test(css), false, 'CSS font shorthand must never contain inherit keyword');
  assert.match(css, /\[data-cp-hs-layout="1"\][\s\S]*overflow:\s*hidden !important;/);
  assert.match(css, /#codex-prism-home-studio-seat[\s\S]*flex:\s*0 1 auto;[\s\S]*min-height:\s*0;[\s\S]*max-height:\s*var\(--hs-max-h,\s*none\);/);
  assert.match(css, /\.cp-hs-body[\s\S]*overflow-y:\s*auto;/);

  const src = fs.readFileSync(new URL('../src/runtime/home-studio.js', import.meta.url), 'utf8');
  const resizeListeners = [];
  const makeEl = (tag = 'div', height = 0) => {
    const attrs = new Map(), styleMap = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', value: '', hidden: false, disabled: false, isConnected: true,
      children: [], parentElement: null, nextSibling: null,
      get childElementCount() { return el.children.length; },
      getBoundingClientRect: () => ({ width: 700, height, top: 0, bottom: height }),
      style: {
        setProperty(k, v) { styleMap.set(k, String(v)); },
        getPropertyValue(k) { return styleMap.get(k) || ''; },
        removeProperty(k) { styleMap.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) {
        for (const n of nodes) {
          if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); }
        }
      },
      replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
      insertBefore(n, ref) {
        n.parentElement = el; n.isConnected = true;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, n); else el.children.push(n);
        n.nextSibling = ref || null;
      },
      remove() {
        el.isConnected = false;
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
        }
      },
      addEventListener() {}, removeEventListener() {},
      closest() { return null; },
    };
    return el;
  };

  let paneHeight = 900;
  const pane = makeEl('main', paneHeight);
  pane.getBoundingClientRect = () => ({ width: 800, height: paneHeight, top: 0, bottom: paneHeight });
  const greeting = makeEl('div', 120);
  greeting.textContent = 'Hello';
  const composerRoot = makeEl('div', 140);
  composerRoot.textContent = 'Composer';
  pane.append(greeting, composerRoot);
  const composer = makeEl('div', 140);
  composer.closest = (sel) => sel === '[data-codex-composer-root]' ? composerRoot : sel.includes('main') ? pane : null;

  const de = makeEl('html');
  de.lang = 'zh-CN';
  const doc = { createElement: (t) => makeEl(t), createElementNS: (_ns, t) => makeEl(t) };
  const win = { innerHeight: 946 };
  const ctx = vm.createContext({
    win, doc, de,
    config: { enabled: true, homeStudio: true, language: 'zh-CN', mascot: { enabled: true } },
    disposed: false,
    listen(_t, ev, fn) { if (ev === 'resize') resizeListeners.push(fn); },
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (zh) => zh,
    mode: () => 'dark', palette: () => 'obsidian',
    sendHost: () => true,
    setTimeout, clearTimeout,
  });
  vm.runInContext(src, ctx);
  const studio = vm.runInContext('mountHomeStudio()', ctx);
  studio.update({ box: composer, home: true });

  const seatEl = pane.children[1];
  const bodyEl = seatEl.children[0].children[0];
  let rebuilds = 0;
  const origReplace = bodyEl.replaceChildren.bind(bodyEl);
  bodyEl.replaceChildren = (...args) => { rebuilds += 1; return origReplace(...args); };

  // Tall window: normal spacing, generous --hs-max-h
  assert.equal(seatEl.getAttribute('data-compact'), null);
  assert.ok(parseInt(seatEl.style.getPropertyValue('--hs-max-h'), 10) >= 500);

  // Shrink window to 560px: enters compact mode, shrinks --hs-max-h cleanly, ZERO DOM rebuilds!
  paneHeight = 560;
  win.innerHeight = 606;
  for (const fn of resizeListeners) fn();
  assert.equal(seatEl.getAttribute('data-compact'), '1');
  const shrunkMaxH = parseInt(seatEl.style.getPropertyValue('--hs-max-h'), 10);
  assert.ok(shrunkMaxH >= 132 && shrunkMaxH <= 270, `expected shrunk --hs-max-h in 132..270, got ${shrunkMaxH}`);
  assert.equal(rebuilds, 0, 'resizing window must never rebuild Home Studio DOM');
  studio.destroy();

  // Codex home-composer-layout + ComposerRegion mode mounts seat between Greeting and ComposerRegion
  const layout = makeEl('div', 820);
  let layoutH = 820;
  layout.getBoundingClientRect = () => ({ width: 900, height: layoutH, top: 46, bottom: 46 + layoutH });
  const contentsWrap = makeEl('div', 0);
  const greetingRegion = makeEl('div', 0);
  const composerRegion = makeEl('div', 150);
  contentsWrap.append(greetingRegion, composerRegion);
  layout.append(contentsWrap);
  const homeComposer = makeEl('div', 140);
  homeComposer.closest = (sel) => {
    if (sel.includes('group/home-composer-layout')) return layout;
    if (sel.includes('ComposerRegion-')) return composerRegion;
    if (sel === '[data-codex-composer-root]') return composerRoot;
    return null;
  };
  const studioLayout = vm.runInContext('mountHomeStudio()', ctx);
  studioLayout.update({ box: homeComposer, home: true });
  assert.equal(layout.getAttribute('data-cp-hs-layout'), '1');
  assert.equal(contentsWrap.children[1].getAttribute('id'), 'codex-prism-home-studio-seat');
  assert.equal(contentsWrap.children[2], composerRegion);
  assert.equal(contentsWrap.children[1].getAttribute('data-compact'), null);
  layoutH = 540;
  for (const fn of resizeListeners) fn();
  assert.equal(contentsWrap.children[1].getAttribute('data-compact'), '1');
  studioLayout.update({ box: homeComposer, home: false });
  assert.equal(layout.getAttribute('data-cp-hs-layout'), null);
  studioLayout.destroy();
});

test('scroll settle waits for two steady frames and reading clock ignores idle sidebar pointer sweeps',()=>{
  const src=fs.readFileSync(new URL('../src/runtime/scheduling.js',import.meta.url),'utf8');
  let now=1000, tid=0, fid=0, doneCount=0;
  const timers=new Map(), frames=new Map(), listeners=new Map();
  const ctx=vm.createContext({
    performance:{now:()=>now},
    setTimeout:(fn,ms)=>{ const id=++tid; timers.set(id,{fn,at:now+ms}); return id; },
    clearTimeout:(id)=>{ timers.delete(id); },
    requestAnimationFrame:(fn)=>{ const id=++fid; frames.set(id,fn); return id; },
    cancelAnimationFrame:(id)=>{ frames.delete(id); },
    config:{enabled:true,onDemand:true,smartVideo:false,wallpaper:{enabled:false}},
    doc:{hidden:false}, win:{}, disposed:false,
    listen:(t,type,fn)=>{ const k=type; (listeners.get(k)||listeners.set(k,[]).get(k)).push(fn); },
  });
  vm.runInContext(src,ctx);
  const settle=vm.runInContext('createScrollSettle',ctx)(()=>{ doneCount++; });
  settle.extend();
  assert.equal(doneCount,0);
  now+=260;
  for(const [id,t] of [...timers]) if(t.at<=now){ timers.delete(id); t.fn(); }
  assert.equal(doneCount,0);
  // First frame sets prior; slow gap (>50ms) waits for another; steady gap (<50ms) settles.
  now+=16; for(const [id,fn] of [...frames]){ frames.delete(id); fn(now); }
  assert.equal(doneCount,0);
  now+=70; for(const [id,fn] of [...frames]){ frames.delete(id); fn(now); }
  assert.equal(doneCount,0);
  now+=16; for(const [id,fn] of [...frames]){ frames.delete(id); fn(now); }
  assert.equal(doneCount,1);

  const states=[];
  let held=false;
  const clock=vm.runInContext('mountReadingClock',ctx)(v=>states.push(v),()=>held);
  clock.apply();
  now+=5000;
  for(const [id,t] of [...timers]) if(t.at<=now){ timers.delete(id); t.fn(); }
  assert.deepEqual(states,[true]);
  // Sidebar pointermove while reading must not wake reading clock.
  const move=listeners.get('pointermove')[0];
  move({target:{closest:sel=>sel.includes('sidebar-navigation-root')?{}:null}});
  assert.deepEqual(states,[true]);
  // Non-sidebar pointermove wakes reading clock unless scroll-held.
  held=true;
  move({target:{closest:()=>null}});
  assert.deepEqual(states,[true]);
  held=false;
  move({target:{closest:()=>null}});
  assert.deepEqual(states,[true,false]);
  clock.stop();
});

test('18-entry interaction codex UI renders 4 pet cards, masks secret entry until discovered, and filters by pet', () => {
  const bondSrc = fs.readFileSync(new URL('../src/runtime/optics/bond.js', import.meta.url), 'utf8');
  const viewsSrc = fs.readFileSync(new URL('../src/runtime/dock-views.js', import.meta.url), 'utf8');

  const makeEl = (tag, cls, ...kids) => {
    const attrs = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      className: cls || '',
      children: [],
      textContent: '',
      dataset: {},
      style: {},
      parentNode: null,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') {
            node.textContent += String(it);
          } else {
            it.parentNode = node;
            node.children.push(it);
          }
        }
      },
      replaceWith(next) {
        if (!node.parentNode) return;
        const i = node.parentNode.children.indexOf(node);
        if (i >= 0) {
          next.parentNode = node.parentNode;
          node.parentNode.children[i] = next;
        }
      },
    };
    node.append(...kids);
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };

  let snap = {
    v: 1,
    pets: { clawd: { xp: 45 }, cat: { xp: 10 }, dragon: { xp: 0 }, whale: { xp: 360 } },
    codex: { poke: { n: 3, p: ['clawd', 'cat'] } },
  };
  const ctx = vm.createContext({
    doc: { createElement: (t) => makeEl(t) },
    win: {},
    setAttr: (n, k, v) => { if (v != null) n.setAttribute(k, v); },
    text: (zh) => zh,
    mascot: { bond: () => snap },
    config: { mascot: { species: 'cat', group: 'solo', customTeam: false, lineup: [] } },
    navigator: { platform: 'MacIntel', userAgent: '' },
    window: {}, document: {}, Object, Array, Set, Map, Number, Math, String, Boolean,
  });
  vm.runInContext(bondSrc + '\n' + viewsSrc, ctx);

  const host = makeEl('div', 'host');
  const ui = { codexExpanded: false, codexPet: null };
  host.append(vm.runInContext('bondPanel', ctx)(ui));

  // Compact view: 4 pet cards + 18 compact chips with secret chroma_cat masked as ???
  const petCards = findAll(host, n => Boolean(n.dataset?.codexPet));
  assert.equal(petCards.length, 4);
  const whaleLv = findAll(petCards[3], n => n.className === 'bond-pet-lv')[0];
  assert.equal(whaleLv.textContent, 'Lv.5');
  const secretCompact = findAll(host, n => n.dataset?.codexEntry === 'chroma_cat')[0];
  assert.equal(secretCompact.textContent, '???');

  // Clicking expand shows all 3 categories and 18 entries
  const expandBtn = findAll(host, n => n.dataset?.codexToggle === '1')[0];
  expandBtn.onclick();
  assert.equal(ui.codexExpanded, true);
  assert.equal(findAll(host, n => Boolean(n.dataset?.codexCat)).length, 3);
  assert.equal(findAll(host, n => Boolean(n.dataset?.codexEntry)).length, 18);

  // Clicking Clawd pet card filters out cat-only chroma_cat (17 entries)
  const clawdCard = findAll(host, n => n.dataset?.codexPet === 'clawd')[0];
  clawdCard.onclick();
  assert.equal(ui.codexPet, 'clawd');
  assert.equal(findAll(host, n => Boolean(n.dataset?.codexEntry)).length, 17);

  // Discovering chroma_cat on cat reveals its title when viewing cat
  snap = { ...snap, codex: { ...snap.codex, chroma_cat: { n: 1, p: ['cat'] } } };
  const catCard = findAll(host, n => n.dataset?.codexPet === 'cat')[0];
  catCard.onclick();
  const revealed = findAll(host, n => n.dataset?.codexEntry === 'chroma_cat')[0];
  assert.equal(revealed.dataset.discovered, '1');
  const titleEl = findAll(revealed, n => n.className === 'bond-entry-title')[0];
  assert.equal(titleEl.textContent, '七彩星虹猫');
});

test('mascot hop transition rules and compiled bundle include all four physics states and battery guard', () => {
  const css = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  for (const state of ['dive-out', 'pop-in', 'hop-up', 'gravity-land']) {
    assert.ok(css.includes(`data-cp-hop="${state}"`), `missing hop CSS state: ${state}`);
  }
  const bundle = compileRuntimeBundle(createDefaultConfig());
  assert.ok(bundle.script.includes('triggerHop'));
  assert.ok(bundle.script.includes('mountBatteryGuard'));
  assert.ok(!bundle.script.includes('starTavernAtlas'));
  assert.ok(!bundle.script.includes('rippleWorker'));
  assert.ok(!bundle.script.includes('mountSidebarMotion'));
});

test('scene changes only restore companions hidden by a preset, including after a reload', t => {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'prism-preset-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const source=fs.readFileSync(new URL('../src/runtime/dock-views.js',import.meta.url),'utf8');
  const apply=id=>{
    const ctx=vm.createContext({config:readConfig(home),navigator:{platform:'MacIntel',userAgent:''}});
    vm.runInContext(source,ctx);
    const preset=vm.runInContext('SCENE_PRESETS',ctx).find(p=>p.id===id);
    return updateConfigPatch(preset.patch(ctx.config.mascot),home).mascot;
  };
  const initial=updateConfigPatch({mascot:{enabled:true,customTeam:true,
    lineup:['dragon','whale','cat','clawd'],winter:true,snow:true}},home).mascot;
  for(const first of ['focus','eco']){
    assert.equal(apply(first).enabled,false);
    assert.equal(apply(first).enabled,false);
    assert.equal(apply(first==='focus'?'eco':'focus').enabled,false);
    assert.deepEqual(apply('ultra'),initial);
  }
  updateConfigPatch({mascot:{enabled:false}},home);
  apply('focus');
  apply('eco');
  assert.equal(apply('ultra').enabled,false);
});

test('beta.5 dual-layer Prism/Aura bubbles, Live Optical Specimen, and Ultra/Focus/Eco scene presets', () => {
  const css = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('--cp-va-prism-hrim'));
  assert.ok(css.includes('--cp-va-aura-fill'));
  assert.ok(css.includes('mask:linear-gradient(#000 0 0) content-box exclude'));

  const viewsSrc = fs.readFileSync(new URL('../src/runtime/dock-views.js', import.meta.url), 'utf8');
  const makeEl = (tag) => {
    const attrs = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      textContent: '',
      dataset: {},
      style: { props: Object.create(null), setProperty(k, v) { this.props[k] = String(v); } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') node.textContent += String(it);
          else node.children.push(it);
        }
      },
    };
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };
  const patches = [];
  const toasts = [];
  const cfg = createDefaultConfig();
  const ctx = vm.createContext({
    doc: { createElement: makeEl },
    win: {},
    setAttr: (n, k, v) => { if (v != null) n.setAttribute(k, v); },
    text: (zh) => zh,
    mode: () => 'dark',
    palette: () => 'obsidian',
    colors: { colors: null },
    config: cfg,
    patchConfig: (p) => patches.push(p),
    batteryGuard: { isSaving: () => false },
    navigator: { platform: 'MacIntel', userAgent: '' },
    window: {}, document: {}, Object, Array, Set, Map, Number, Math, String, Boolean,
  });
  vm.runInContext(viewsSrc, ctx);
  const cardNode = vm.runInContext('opticalSpecimenCard', ctx)({ toast: (m) => toasts.push(m) });
  const spec = findAll(cardNode, n => n.dataset?.specimen === '1')[0];
  assert.ok(spec);
  assert.equal(spec.dataset.skin, 'obsidian');
  assert.equal(spec.style.props['--spec-radius'], '5px');
  const presetBtns = findAll(cardNode, n => Boolean(n.dataset?.scenePreset));
  assert.equal(presetBtns.length, 3);
  presetBtns[2].onclick(); // Eco preset
  assert.equal(patches.length, 1);
  assert.equal(patches[0].performanceMode, true);
  assert.equal(patches[0].motionLevel, 'off');
  assert.equal(toasts.length, 1);
});

test('battery power guard transiently enables saving on discharge and restores on charge without touching config', async () => {
  const src = fs.readFileSync(new URL('../src/runtime/battery-guard.js', import.meta.url), 'utf8');
  assert.equal(createDefaultConfig().batterySaver, false);
  assert.equal(normalizeConfig({ batterySaver: true }).batterySaver, true);

  const attrs = new Map();
  const root = {
    setAttribute(k, v) { attrs.set(k, String(v)); },
    removeAttribute(k) { attrs.delete(k); },
  };
  let listener = null;
  const fakeBattery = {
    charging: false,
    addEventListener(ev, fn) { if (ev === 'chargingchange') listener = fn; },
    removeEventListener(ev, fn) { if (ev === 'chargingchange' && listener === fn) listener = null; },
  };
  const changes = [];
  const ctx = vm.createContext({
    Promise, Object, Boolean,
    doc: { documentElement: root },
    win: { navigator: { getBattery: () => Promise.resolve(fakeBattery) } },
  });
  vm.runInContext(src, ctx);
  const guard = vm.runInContext('mountBatteryGuard', ctx)({ onChange: (s) => changes.push(s) });

  guard.setEnabled(true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(guard.isSaving(), true);
  assert.equal(attrs.get('data-codex-prism-battery-saving'), '1');
  assert.deepEqual(changes, [true]);

  // Plugging in charger restores automatically
  fakeBattery.charging = true;
  listener();
  assert.equal(guard.isSaving(), false);
  assert.equal(attrs.has('data-codex-prism-battery-saving'), false);
  assert.deepEqual(changes, [true, false]);

  guard.destroy();
  assert.equal(listener, null);
});

test('Home atmosphere enables full-height horizon glow, darkAura/neon options, skimmer/tide/calm hooks, and clean Home Studio header order', () => {
  assert.equal(createDefaultConfig().darkAura, 'balanced');
  assert.equal(createDefaultConfig().darkAuraStyle, 'prism');
  assert.equal(normalizeConfig({ darkAura: 'vivid', darkAuraStyle: 'neon' }).darkAura, 'vivid');
  assert.equal(normalizeConfig({ darkAura: 'vivid', darkAuraStyle: 'neon' }).darkAuraStyle, 'neon');
  assert.equal(normalizeConfig({ darkAura: 'invalid', darkAuraStyle: 'bad' }).darkAura, 'balanced');

  const themeCss = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  assert.ok(themeCss.includes('.cp-atmosphere[data-home="1"] .cp-horizon'));
  assert.ok(themeCss.includes('height:100%'));

  const convSrc = fs.readFileSync(new URL('../src/runtime/conversation.js', import.meta.url), 'utf8');
  for (const sym of ['waves.skimmer', 'triggerTideSwell', 'triggerLiftoffBurst', 'updateCalmZones', 'setCalmZones']) {
    assert.ok(convSrc.includes(sym), `missing Home atmosphere hook: ${sym}`);
  }

  const hsCss = fs.readFileSync(new URL('../src/runtime/home-studio.css', import.meta.url), 'utf8');
  assert.ok(hsCss.includes('.cp-hs-exp-btn { order: 2; margin-left: auto; }'));
});

test('Dynamic Task Island centers to main pane below titlebar, tracks live mcp stream, expands on hover, and holds background return pulse', () => {
  const css = fs.readFileSync(new URL('../src/runtime/task-feedback.css', import.meta.url), 'utf8');
  assert.equal(/font:\s*[^;]*\binherit\b/.test(css), false, 'task-feedback.css must not use invalid font: ... inherit shorthand');
  assert.ok(css.includes('translate:-50% 0'));
  assert.ok(css.includes('.cp-status-orbit'));
  assert.ok(css.includes('[data-morph="1"]'));
  assert.ok(css.includes('[data-expanded="1"]'));
  assert.ok(css.includes('[data-return-pulse="1"]'));
  assert.ok(css.includes('data-codex-prism-skin="warm"'));
  assert.ok(css.includes('data-codex-prism-theme="light"'));
  assert.ok(css.includes('data-codex-prism-skin="alabaster"'));

  const src = fs.readFileSync(new URL('../src/runtime/task-feedback.js', import.meta.url), 'utf8');
  let now = 10_000, tid = 0, iid = 0;
  const timers = new Map(), intervals = new Map();
  const winListeners = new Map(), docListeners = new Map();

  const makeNode = (tag = 'div', cls = '') => {
    const attrs = new Map(), listeners = new Map(), classes = new Set(cls ? cls.split(/\s+/) : []);
    const node = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: cls,
      textContent: '',
      isConnected: true,
      offsetWidth: 420,
      offsetHeight: 80,
      scrollHeight: 2000,
      clientHeight: 600,
      scrollTop: 0,
      children: [],
      parentNode: null,
      dataset: {},
      style: {},
      classList: {
        add(c) { classes.add(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') node.textContent += String(it);
          else { it.parentNode = node; it.isConnected = true; node.children.push(it); }
        }
      },
      replaceChildren(...items) { node.children = []; node.textContent = ''; node.append(...items); },
      remove() {
        node.isConnected = false;
        if (node.parentNode) {
          const i = node.parentNode.children.indexOf(node);
          if (i >= 0) node.parentNode.children.splice(i, 1);
          node.parentNode = null;
        }
      },
      cloneNode() { return makeNode(tag, cls); },
      addEventListener(ev, fn) { (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
      dispatch(ev, payload = {}) { for (const fn of (listeners.get(ev) || [])) fn(payload); },
      animate() { return { cancel() {}, onfinish: null }; },
      scrollTo({ top }) { node.scrollTop = top; },
      getBoundingClientRect() {
        if (node.className === 'cp-ti-row') return { width: 186, height: 32 };
        return { left: 0, top: 0, width: 100, height: 32, bottom: 32 };
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return false; },
    };
    return node;
  };

  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };

  const body = makeNode('body');
  const titlebar = makeNode('header');
  titlebar.offsetWidth = 1000;
  titlebar.getBoundingClientRect = () => ({ left: 260, top: 0, width: 1000, height: 42, bottom: 42 });

  const scrollBox = makeNode('div');
  scrollBox.scrollHeight = 2400;
  scrollBox.clientHeight = 600;
  scrollBox.scrollTop = 120;

  const pane = makeNode('main');
  pane.getBoundingClientRect = () => ({ left: 260, top: 0, width: 1000, height: 800, bottom: 800 });
  pane.querySelector = (sel) => sel.includes('data-thread-scroll-container') ? scrollBox : null;

  const composer = makeNode('div');
  composer.querySelector = (sel) => {
    if (sel.includes('data-model-selection-label')) return { textContent: 'GPT-5.3 Codex' };
    if (sel.includes('data-selected-reasoning-effort')) return { getAttribute: () => 'High' };
    return null;
  };

  const de = makeNode('html');
  de.lang = 'zh-CN';
  const win = { location: { origin: 'app://-' } };
  const doc = {
    hidden: false,
    body,
    hasFocus: () => true,
    createElement: (t) => makeNode(t),
    createElementNS: (_ns, t) => makeNode(t),
    querySelectorAll: (sel) => sel === '[data-app-shell-titlebar]' ? [titlebar] : [],
  };

  const flushTimers = (advanceMs) => {
    now += advanceMs;
    for (const [id, t] of [...timers]) {
      if (t.at <= now) { timers.delete(id); t.fn(); }
    }
  };

  const ctx = vm.createContext({
    win, doc, de,
    config: { enabled: true, taskIsland: true, taskFlow: true, language: 'zh-CN' },
    disposed: false,
    performance: { now: () => now },
    setTimeout: (fn, ms) => { const id = ++tid; timers.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    setInterval: (fn, ms) => { const id = ++iid; intervals.set(id, { fn, ms }); return id; },
    clearInterval: (id) => { intervals.delete(id); },
    ResizeObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({ borderTopLeftRadius: '18px' }),
    WeakRef,
    listen: (target, ev, fn) => {
      const m = target === win ? winListeners : docListeners;
      (m.get(ev) || m.set(ev, []).get(ev)).push(fn);
    },
    setAttr: (n, k, v) => { if (v == null) n.removeAttribute(k); else n.setAttribute(k, v); },
    text: (zh, _en) => zh,
    moving: () => true,
    mascot: { apply() {} },
    el: (tag, cls, ...kids) => { const n = makeNode(tag, cls); n.append(...kids); return n; },
    icon: (name) => makeNode('svg', 'cp-icon-' + name),
    Object, Array, Math, Number, String, Boolean,
  });

  vm.runInContext(src, ctx);
  const tf = vm.runInContext("mountTaskFeedback(() => 't-1')", ctx);

  // 1. Mounts main-pane centered directly below titlebar: left = 260 + 1000/2 = 760px, top = 42 + 12 = 54px
  tf.apply(composer, pane, { phase: 'working', activity: 'working' });
  const chip = body.children.find((n) => n.id === 'codex-prism-task-island');
  assert.ok(chip, 'task island should mount in document.body');
  assert.equal(chip.style.left, '760px');
  assert.equal(chip.style.top, '54px');
  assert.equal(chip.dataset.phase, 'working');
  assert.equal(chip.getAttribute('data-morph'), '1');
  assert.ok(findAll(chip, (n) => n.className === 'cp-status-orbit').length === 1, 'should render prism orbit indicator');

  // 2. Live mcp-notification stream transitions working -> thinking -> generating + tok/s, ignores cross-origin
  const emitMsg = (evt) => { for (const fn of (winListeners.get('message') || [])) fn(evt); };
  emitMsg({ source: win, origin: 'https://evil.example', data: { type: 'mcp-notification', method: 'turn/started', params: { threadId: 't-1', turnId: 'u-1' } } });
  assert.equal(chip.dataset.phase, 'working', 'cross-origin mcp-notification must be ignored');

  emitMsg({ source: win, origin: 'app://-', data: { type: 'mcp-notification', method: 'turn/started', params: { threadId: 't-1', turnId: 'u-1' } } });
  assert.equal(chip.dataset.phase, 'thinking');
  assert.equal(findAll(chip, (n) => n.className === 'cp-status-title')[0].textContent, '思考中');

  emitMsg({
    source: win, origin: 'app://-',
    data: {
      type: 'mcp-notification', method: 'thread/tokenUsage/updated',
      params: { threadId: 't-1', turnId: 'u-1', tokenUsage: { total: { inputTokens: 10000, cachedInputTokens: 9000, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 10000 }, last: { inputTokens: 10000, cachedInputTokens: 9000 } } },
    },
  });
  now += 500;
  emitMsg({
    source: win, origin: 'app://-',
    data: {
      type: 'mcp-notification', method: 'thread/tokenUsage/updated',
      params: { threadId: 't-1', turnId: 'u-1', tokenUsage: { total: { inputTokens: 10000, cachedInputTokens: 9000, outputTokens: 25, reasoningOutputTokens: 10, totalTokens: 10035 }, last: { inputTokens: 10000, cachedInputTokens: 9000 } } },
    },
  });
  assert.equal(chip.dataset.phase, 'generating');
  assert.equal(findAll(chip, (n) => n.className === 'cp-status-title')[0].textContent, '生成中');
  assert.match(findAll(chip, (n) => n.className === 'cp-status-tps')[0].textContent, /50\.0 tok\/s/);

  const first = cls => findAll(chip,n=>n.className===cls)[0];
  const orbit = first('cp-status-orbit'), rate = first('cp-status-tps');
  const notify = (method,params={}) => emitMsg({source:win,origin:'app://-',data:{
    type:'mcp-notification',method,params:{threadId:'t-1',turnId:'u-1',...params}
  }});
  notify('thread/tokenUsage/updated',{tokenUsage:{total:{inputTokens:90000,outputTokens:32,reasoningOutputTokens:17,totalTokens:90032}}});
  assert.equal(first('cp-ti-stat-val').textContent,'+32 tok','never add input or reasoning twice');
  assert.equal(first('cp-status-orbit'),orbit);
  assert.equal(first('cp-status-tps'),rate);
  const plan = ['completed','inProgress','pending'].map(status=>({status,get step(){throw Error('private step read');}}));
  notify('turn/plan/updated',{plan});
  assert.equal(first('cp-status-steps').textContent,'1/3 步');
  for (const outside of [{threadId:'t-2'},{turnId:'u-2'}]) {
    notify('turn/plan/updated',{...outside,plan:[{status:'completed'}]});
    assert.equal(first('cp-status-steps').textContent,'1/3 步');
  }
  notify('turn/plan/updated',{plan:[{status:'unknown'}]});
  assert.equal(first('cp-status-steps').textContent,'');
  notify('turn/plan/updated',{plan:[plan[0],{status:'in_progress',get step(){throw Error('private step read');}}]});
  assert.equal(first('cp-status-steps').textContent,'1/2 步');
  notify('turn/plan/updated',{plan});
  notify('turn/started',{turnId:'u-2'});
  assert.equal(first('cp-status-steps').textContent,'');
  notify('turn/plan/updated',{plan});
  assert.equal(first('cp-status-steps').textContent,'','late old plan ignored');
  now += 500;
  notify('thread/tokenUsage/updated',{turnId:'u-2',tokenUsage:{total:{outputTokens:42,reasoningOutputTokens:17}}});
  assert.equal(first('cp-status-tps').textContent,'20.0 tok/s','sample the new turn from its own start');
  assert.equal(chip.dataset.phase,'generating','previous reasoning belongs to the old turn');
  assert.equal(first('cp-ti-stat-val').textContent,'+10 tok');
  notify('turn/plan/updated',{threadId:'local:t-1',turnId:'u-2',plan});
  assert.equal(first('cp-status-steps').textContent,'1/3 步','host-prefixed ID accepted');
  notify('turn/plan/updated',{threadId:'local:other-t-1',turnId:'u-2',plan:[]});
  assert.equal(first('cp-status-steps').textContent,'1/3 步','reject partial matches');
  notify('turn/started',{threadId:'t-2',turn:{id:'background',get body(){throw Error('private message read');}},turnId:undefined});
  notify('turn/started',{threadId:'t-2',turnId:'background'});
  assert.equal(first('cp-ti-background')?.textContent,'另有 1 个任务');
  assert.equal(first('cp-status-steps').textContent,'1/3 步');
  notify('turn/completed',{threadId:'t-2',turnId:'background'});
  assert.equal(first('cp-ti-background').textContent,'');
  notify('turn/started',{threadId:'t-2',turnId:'lost-end'});
  notify('turn/started',{threadId:'t-2',turnId:'replacement'});
  notify('turn/completed',{threadId:'t-2',turnId:'replacement'});
  assert.equal(first('cp-ti-background').textContent,'','superseded turns must not stay running');
  notify('turn/started',{threadId:'t-2',turnId:'missed'});
  notify('thread/status/changed',{threadId:'t-2',status:{type:'idle'}});
  assert.equal(first('cp-ti-background').textContent,'','idle thread status retires missing completions');
  now += 500;
  notify('thread/tokenUsage/updated',{turnId:'u-2',tokenUsage:{total:{outputTokens:62}}});
  assert.equal(first('cp-status-tps').textContent,'29.0 tok/s');
  now += 200;
  notify('thread/tokenUsage/updated',{turnId:'u-2',tokenUsage:{total:{outputTokens:2000}}});
  assert.equal(first('cp-status-tps').textContent,'29.0 tok/s','ignore batched speed outliers');
  assert.equal(first('cp-ti-stat-val').textContent,'+1,968 tok','retain actual token count');
  flushTimers(4100);
  assert.equal(rate.textContent,'','idle speed expires on the existing clock');
  assert.equal(findAll(chip,n=>n.className==='cp-ti-stat-val')[1].textContent,'—');

  // Explicit activity phases still take priority over generic stream stage
  tf.apply(composer, pane, { phase: 'working', activity: 'editing', files: 2 });
  assert.equal(chip.dataset.phase, 'editing');
  assert.ok(findAll(chip, (n) => n.className === 'cp-status-meta')[0].children.some((c) => c.textContent === '2 个文件'));

  // 3. Hover expands detail drawer with model & read-only scrollToLatest button
  chip.dispatch('pointerenter');
  flushTimers(150);
  assert.equal(chip.getAttribute('data-expanded'),null);
  flushTimers(20);
  assert.equal(chip.getAttribute('data-expanded'), '1');
  assert.equal(findAll(chip, (n) => n.className === 'cp-ti-model')[0].textContent, '模型：GPT-5.3 Codex · High');
  const scrollBtn = findAll(chip, (n) => n.className === 'cp-ti-scroll-btn')[0];
  scrollBtn.dispatch('click', { stopPropagation() {} });
  assert.equal(scrollBox.scrollTop, 2400);
  chip.dispatch('pointerleave');
  flushTimers(200);
  assert.equal(chip.getAttribute('data-expanded'),'1');
  flushTimers(30);
  assert.equal(chip.getAttribute('data-expanded'), null);

  // 4. Completion while window is hidden holds pendingReturn and shows return pulse when user returns
  doc.hidden = true;
  tf.apply(composer, pane, { phase: 'done', files: 2, test: 'passed' });
  assert.equal(body.children.find((n) => n.id === 'codex-prism-task-island'), undefined, 'hidden window detaches island');
  tf.apply(composer, pane, { phase: 'idle' });

  doc.hidden = false;
  for (const fn of (docListeners.get('visibilitychange') || [])) fn();
  const returnedChip = body.children.find((n) => n.id === 'codex-prism-task-island');
  assert.ok(returnedChip, 'returning from background must re-mount completion island');
  assert.equal(returnedChip.dataset.phase, 'done');
  assert.equal(returnedChip.getAttribute('data-return-pulse'), '1');

  returnedChip.dispatch('pointerenter');
  flushTimers(170);
  for (const fn of docListeners.get('keydown')) fn({key:'Escape'});
  flushTimers(2500);
  assert.equal(body.children.find((n) => n.id === 'codex-prism-task-island'), undefined);

  // Sleeping beyond the long-task threshold must not inflate a finished turn.
  for (const [phase,status,seconds] of [['done','completed',2],['error','failed',0],['stopped','interrupted',3],['done','completed',25]]) {
    tf.clear();
    tf.apply(composer,pane,{phase:'working'});
    notify('turn/started');
    doc.hidden = true;
    tf.suspend();
    now += seconds * 1000;
    notify('turn/completed',{turn:{id:'u-1',status}});
    now += 30000;
    doc.hidden = false;
    tf.apply(composer,pane,{phase});
    const finished = body.children.find(n=>n.id==='codex-prism-task-island');
    assert.equal(findAll(finished,n=>n.className==='cp-status-clock')[0].textContent,'0:'+String(seconds).padStart(2,'0'));
    assert.equal(finished.getAttribute('data-return-pulse'),seconds>=20?'1':null);
    tf.apply(composer,pane,{phase:'idle'});
    for (const fn of winListeners.get('focus')) fn();
    assert.equal(body.children.find(n=>n.id==='codex-prism-task-island'),undefined,'a rendered terminal must not replay on focus');
  }
  tf.clear();
  tf.apply(composer,pane,{phase:'done'});
  assert.equal(findAll(body,n=>n.className==='cp-status-clock')[0].textContent,'0:00','missing start never uses epoch');
  tf.clear();
  tf.apply(composer,pane,{phase:'working'});
  notify('turn/started');
  notify('turn/plan/updated',{plan});
  doc.hidden=true;
  tf.suspend();
  tf.apply(composer,pane,{phase:'done'});
  doc.hidden=false;
  tf.apply(composer,pane,{phase:'idle'});
  tf.apply(composer,pane,{phase:'working'});
  assert.equal(findAll(body,n=>n.className==='cp-status-steps')[0].textContent,'','a hidden DOM finish retires its plan');
  tf.clear();
  ctx.config.performanceMode=true;
  tf.apply(composer,pane,{phase:'working'});
  notify('turn/started');
  for(const outputTokens of [0,10,40]){
    now+=500;
    notify('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens}}});
  }
  assert.equal(findAll(body,n=>n.className==='cp-status-tps')[0].textContent,'38.0 tok/s');
  tf.clear();
});

test('telemetry tracks activeTaskStartedAt and refreshes resumed rollout files immediately', async () => {
  const { parseRolloutTail, readCodexTelemetry } = await import('../src/daemon/codex-telemetry.mjs');
  const startIso = '2026-12-16T10:00:00.000Z';
  const startMs = Date.parse(startIso);
  const runningTail = [
    JSON.stringify({ timestamp: startIso, type: 'turn_context', payload: { model: 'gpt-5.3-codex', effort: 'high' } }),
    JSON.stringify({ timestamp: startIso, type: 'event_msg', payload: { type: 'task_started' } }),
  ].join('\n');
  assert.equal(parseRolloutTail(runningTail).activeTaskStartedAt, startMs);

  const doneTail = runningTail + '\n' + JSON.stringify({ timestamp: '2026-12-16T10:03:00.000Z', type: 'event_msg', payload: { type: 'task_complete' } });
  assert.equal(parseRolloutTail(doneTail).activeTaskStartedAt, 0);

  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-tel-resume-'));
  try {
    const tid = '12345678-1234-1234-1234-123456789abc';
    const dir = path.join(tmpHome, '.codex', 'sessions', '2026', '12', '16');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `rollout-2026-12-16T10-00-00-${tid}.jsonl`);
    fs.writeFileSync(file, runningTail + '\n', 'utf8');
    const first = readCodexTelemetry({ homeDir: tmpHome, threadId: tid, force: true });
    assert.equal(first.session?.activeTaskStartedAt, startMs);

    // Append a resumed token_count & task_complete without waiting for 8s index TTL.
    const appended =
      JSON.stringify({
        timestamp: '2026-12-16T10:01:30.000Z',
        type: 'event_msg',
        payload: { type: 'token_count', info: { model_context_window: 258400, last_token_usage: { input_tokens: 12000, cached_input_tokens: 9600, output_tokens: 500, total_tokens: 12500 } } },
      }) + '\n' +
      JSON.stringify({ timestamp: '2026-12-16T10:02:00.000Z', type: 'event_msg', payload: { type: 'task_complete' } }) + '\n';
    fs.appendFileSync(file, appended, 'utf8');
    const second = readCodexTelemetry({ homeDir: tmpHome, threadId: tid, force: false });
    assert.equal(second.session?.lastUsage?.totalTokens, 12500);
    assert.equal(second.session?.activeTaskStartedAt, 0);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('task island syncs elapsed clock from host elapsed text and telemetry activeTaskStartedAt', () => {
  const src = fs.readFileSync(new URL('../src/runtime/task-feedback.js', import.meta.url), 'utf8');
  let nowPerf = 10_000;
  let nowEpoch = 1_765_880_000_000;
  const makeNode = (tag, cls = '') => {
    const node = {
      tagName: tag.toUpperCase(), className: cls, id: '', textContent: '',
      dataset: {}, style: {}, attrs: {}, children: [], isConnected: true,
      offsetWidth: 400, offsetHeight: 40,
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      removeAttribute(k) { delete this.attrs[k]; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string') { this.textContent += it; continue; }
          it.parentElement = this; it.isConnected = true; this.children.push(it);
        }
      },
      replaceChildren(...items) { this.children = []; this.textContent = ''; this.append(...items); },
      remove() {
        this.isConnected = false;
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      },
      addEventListener() {}, removeEventListener() {},
      contains(target) { let cur = target; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; },
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, bottom: 600, right: 800 }; },
      animate() { return { cancel() {} }; },
    };
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (pred(root)) out.push(root);
    for (const c of root.children || []) findAll(c, pred, out);
    return out;
  };
  const body = makeNode('body');
  const pane = makeNode('main');
  const footer = makeNode('div');
  const elapsedNode = makeNode('span', 'tabular-nums');
  elapsedNode.textContent = '15分钟 14秒';
  footer.querySelectorAll = (sel) => sel.includes('tabular-nums') ? [elapsedNode] : [];
  const box = makeNode('div');
  box.closest = (sel) => sel === '[data-thread-scroll-footer]' ? footer : null;
  const doc = {
    hidden: false, body,
    hasFocus: () => true,
    createElement: (t) => makeNode(t),
    createElementNS: (_ns, t) => makeNode(t),
    querySelectorAll: () => [],
  };
  const FakeDate = class extends Date { static now() { return nowEpoch; } };
  const ctx = vm.createContext({
    win: { location: { origin: 'app://codex' }, innerWidth: 1200 },
    doc, de: { lang: 'zh-CN' }, Date: FakeDate,
    performance: { now: () => nowPerf },
    ResizeObserver: class { observe() {} disconnect() {} },
    WeakRef,
    setTimeout: () => 1, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    config: { enabled: true, taskIsland: true, taskFlow: false, language: 'zh-CN' },
    disposed: false,
    inactiveSurface: () => false,
    moving: () => true,
    text: (zh, _en) => zh,
    el: (tag, cls, ...items) => { const n = makeNode(tag, cls); n.append(...items); return n; },
    icon: () => makeNode('svg'),
    setAttr: (n, k, v) => { if (v == null) n.removeAttribute(k); else n.setAttribute(k, v); },
    listen() {},
    mascot: { apply() {} },
  });
  vm.runInContext(src, ctx);
  const tf = vm.runInContext('mountTaskFeedback()', ctx);

  // 1. Entering a thread whose host footer already shows "15分钟 14秒" syncs immediately
  tf.apply(box, pane, { phase: 'working', activity: 'working' });
  const chip = body.children.find(n => n.id === 'codex-prism-task-island');
  assert.ok(chip);
  assert.equal(findAll(chip, n => n.className === 'cp-status-clock')[0].textContent, '15:14');

  // 2. Hour-scale elapsed text formats cleanly as H:MM:SS
  elapsedNode.textContent = '1h 2m 3s';
  const box2 = makeNode('div');
  box2.closest = (sel) => sel === '[data-thread-scroll-footer]' ? footer : null;
  tf.apply(box2, pane, { phase: 'working', activity: 'working' });
  const chip2 = body.children.find(n => n.id === 'codex-prism-task-island');
  assert.equal(findAll(chip2, n => n.className === 'cp-status-clock')[0].textContent, '1:02:03');

  // 3. Fallback to telemetry activeTaskStartedAt when host DOM has no elapsed label, and show turn/tool steps
  elapsedNode.textContent = '';
  const box3 = makeNode('div');
  box3.closest = (sel) => sel === '[data-thread-scroll-footer]' ? footer : null;
  tf.apply(box3, pane, { phase: 'working', activity: 'working' });
  tf.setTelemetry({ session: { activeTaskStartedAt: nowEpoch - 125_000, turns: 3, turnSteps: 4, totalSteps: 9, matchedExact: true } });
  const chip3 = body.children.find(n => n.id === 'codex-prism-task-island');
  assert.equal(findAll(chip3, n => n.className === 'cp-status-clock')[0].textContent, '2:05');
  assert.equal(findAll(chip3, n => n.className === 'cp-status-steps')[0].textContent, '4 次调用');
  assert.ok(findAll(chip3, n => n.className === 'cp-ti-stat-val').some(n => n.textContent === '4'));

  tf.clear();
});

test('telemetry prefers SQLite threads.rollout_path for rollout continuations and counts turns and tool steps', async () => {
  const { readCodexTelemetry, lookupSqliteRolloutEntry } = await import('../src/daemon/codex-telemetry.mjs');
  const { DatabaseSync } = await import('node:sqlite');
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-tel-sqlite-'));
  try {
    const codexDir = path.join(tmpHome, '.codex');
    const sessDir = path.join(codexDir, 'sessions', '2026', '12', '17');
    fs.mkdirSync(sessDir, { recursive: true });
    const tid = 'abcdef12-3456-4789-abcd-ef1234567890';
    const oldFile = path.join(sessDir, `rollout-2026-12-17T08-00-00-${tid}.jsonl`);
    const contFile = path.join(sessDir, 'rollout-2026-12-17T09-30-00-continuation.jsonl');

    fs.writeFileSync(oldFile, [
      JSON.stringify({ timestamp: '2026-12-17T08:00:00.000Z', type: 'turn_context', payload: { model: 'gpt-5.2', effort: 'low' } }),
      JSON.stringify({ timestamp: '2026-12-17T08:00:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { model_context_window: 258400, last_token_usage: { input_tokens: 1000, cached_input_tokens: 0, output_tokens: 100, total_tokens: 1100 } } } }),
    ].join('\n') + '\n', 'utf8');

    fs.writeFileSync(contFile, [
      JSON.stringify({ timestamp: '2026-12-17T09:30:00.000Z', type: 'turn_context', payload: { model: 'gpt-5.3-codex', effort: 'high' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:30:01.000Z', type: 'event_msg', payload: { type: 'task_started' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:30:03.000Z', type: 'response_item', payload: { type: 'function_call', name: 'shell' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:30:10.000Z', type: 'event_msg', payload: { type: 'task_complete' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:31:00.000Z', type: 'event_msg', payload: { type: 'task_started' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:31:02.000Z', type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:31:04.000Z', type: 'response_item', payload: { type: 'mcp_tool_call', name: 'search' } }),
      JSON.stringify({ timestamp: '2026-12-17T09:31:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { model_context_window: 258400, last_token_usage: { input_tokens: 24000, cached_input_tokens: 20000, output_tokens: 800, total_tokens: 24800 } } } }),
    ].join('\n') + '\n', 'utf8');

    const db = new DatabaseSync(path.join(codexDir, 'state_5.sqlite'));
    db.exec('PRAGMA journal_mode=WAL');
    db.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT)');
    db.prepare('INSERT INTO threads (id, rollout_path) VALUES (?, ?)').run(tid, contFile);
    const badTid = '11111111-2222-3333-4444-555555555555';
    db.prepare('INSERT INTO threads (id, rollout_path) VALUES (?, ?)').run(badTid, '/etc/passwd');
    try {
      db.exec('BEGIN IMMEDIATE');
      db.prepare('UPDATE threads SET rollout_path=? WHERE id=?').run(oldFile,tid);
      assert.equal(lookupSqliteRolloutEntry(codexDir,tid,true)?.filePath,contFile);
      db.exec('ROLLBACK');
    } finally { db.close(); }

    // Continuation rollout is resolved via SQLite instead of the stale UUID-named file
    const snap = readCodexTelemetry({ homeDir: tmpHome, threadId: tid, force: true });
    assert.equal(snap.session?.model, 'gpt-5.3-codex');
    assert.equal(snap.session?.lastUsage?.totalTokens, 24800);
    assert.equal(snap.session?.turns, 2);
    assert.equal(snap.session?.turnSteps, 2);
    assert.equal(snap.session?.totalSteps, 3);
    assert.equal(snap.session?.activeTaskStartedAt, Date.parse('2026-12-17T09:31:00.000Z'));

    // Paths outside ~/.codex are strictly rejected
    assert.equal(lookupSqliteRolloutEntry(codexDir, badTid, true), null);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('mountPrismDock removes stale dock hosts and destroy() tears down without ReferenceError', () => {
  const src = fs.readFileSync(new URL('../src/runtime/prism-dock.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('closeTavern'), 'stale closeTavern call must not remain in prism-dock.js');
  assert.ok(!src.includes('openTavern'), 'stale openTavern call must not remain in prism-dock.js');

  const bodyChildren = [];
  const makeNode = (tag) => {
    const attrs = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      dataset: {},
      children: [],
      hidden: false,
      inert: false,
      style: {
        setProperty(k, v) { this[k] = String(v); },
        removeProperty(k) { delete this[k]; },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...items) { this.children.push(...items.filter(Boolean)); },
      replaceChildren(...items) { this.children = items.filter(Boolean); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      contains() { return false; },
      focus() {},
      remove() {
        const idx = bodyChildren.indexOf(this);
        if (idx >= 0) bodyChildren.splice(idx, 1);
      },
      attachShadow() {
        this.shadowRoot = {
          children: [],
          append(...items) { this.children.push(...items.filter(Boolean)); },
          querySelectorAll() { return []; },
        };
        return this.shadowRoot;
      },
    };
    return node;
  };
  const staleHost = makeNode('div');
  staleHost.id = 'codex-prism-dock-host';
  bodyChildren.push(staleHost);

  const el = (tag, cls = '', ...children) => {
    const n = makeNode(tag);
    n.className = cls;
    n.append(...children);
    return n;
  };
  let disconnected = 0;
  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() { disconnected++; }
  }
  const doc = {
    body: { append(node) { bodyChildren.push(node); } },
    hidden: false,
    activeElement: null,
    querySelector() { return null; },
    querySelectorAll(sel) {
      if (sel === '#codex-prism-dock-host') return bodyChildren.filter(n => n.id === 'codex-prism-dock-host');
      return [];
    },
  };
  const de = makeNode('html');
  de.lang = 'zh-CN';
  const win = {
    innerWidth: 1440,
    innerHeight: 900,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  };
  const factory = new Function(
    'doc', 'win', 'de', 'el', 'button', 'mark', 'setAttr', 'listen', 'styleVar',
    'appearanceView', 'wallpaperView', 'motionView', 'mascotView', 'systemView',
    'DOCK_CSS', 'UI_VERSION', 'titlebarSel', 'inactiveSurface', 'config', 'disposed',
    'mode', 'motion', 'colors', 'mascot', 'bondCore', 'ResizeObserver', 'MutationObserver',
    'navigator', 'innerWidth', 'innerHeight', 'requestAnimationFrame', 'cancelAnimationFrame',
    'getComputedStyle', 'text', 'tabInfo', 'action', 'pressed', 'prismSwitch', 'icon', 'sendHost', 'updateAccess', 'paper', 'bondPanel',
    `${src}\nreturn mountPrismDock();`
  );
  const dock = factory(
    doc, win, de, el,
    (cls, label) => el('button', cls, label),
    () => el('span', 'mark'),
    (node, name, val) => val == null ? node.removeAttribute(name) : node.setAttribute(name, val),
    () => {},
    () => {},
    () => [], () => [], () => [], () => [], () => [],
    '', '0.2.3', 'header[data-app-shell-titlebar="true"]', () => false,
    { keepOpen: false, dockWidth: 424, hiddenTabs: [], lightPreset: 'paper', darkPalette: 'obsidian', accent: 'follow', liquidGlass: true, glassStrength: 50, enabled: true },
    false,
    () => 'dark', () => 'smooth', { colors: null }, { avoidDock() {}, notify() {} },
    { EVENT_NAME: 'cp-bond' }, FakeObserver, FakeObserver,
    { platform: 'MacIntel', userAgent: 'Macintosh', windowControlsOverlay: null },
    1440, 900, win.requestAnimationFrame, win.cancelAnimationFrame,
    () => ({ getPropertyValue: () => '' }),
    (zh) => zh, () => [['appearance', '外观'], ['system', '系统']],
    () => el('button'), (b) => b, () => el('button'), () => el('span'),
    () => true, '', { uploadMediaFile: async () => {} }, () => el('div')
  );

  // Stale host was cleaned up and only 1 fresh host exists
  assert.equal(bodyChildren.filter(n => n.id === 'codex-prism-dock-host').length, 1);
  assert.notEqual(bodyChildren[0], staleHost);

  // destroy() must execute cleanly without throwing and remove the host & disconnect observers
  assert.doesNotThrow(() => dock.destroy());
  assert.equal(bodyChildren.filter(n => n.id === 'codex-prism-dock-host').length, 0);
  assert.ok(disconnected >= 4, `expected all 4 observers disconnected, got ${disconnected}`);
});

test('context-vial bridges Codex React QueryCache rate-limit-status snapshots and live updates cleanly', () => {
  const src = fs.readFileSync(new URL('../src/runtime/context-vial.js', import.meta.url), 'utf8');
  const makeEl = (tag = 'div') => {
    const attrs = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', hidden: false, isConnected: true,
      dataset: {}, children: [], parentElement: null, clientWidth: 700,
      style: { setProperty(k, v) { this[k] = String(v); }, removeProperty(k) { delete this[k]; } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect: () => ({ width: 700, height: 48, top: 700, right: 900 }),
      append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); } } },
      insertBefore(n, ref) { n.parentElement = el; n.isConnected = true; const i = el.children.indexOf(ref); if (i >= 0) el.children.splice(i, 0, n); else el.children.push(n); },
      remove() { el.isConnected = false; if (el.parentElement) { const i = el.parentElement.children.indexOf(el); if (i >= 0) el.parentElement.children.splice(i, 1); } },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, matches() { return false; },
    };
    return el;
  };

  const now = Date.now();
  const futureSec = Math.floor((now + 14400_000) / 1000);
  const subs = new Set();
  const queries = [
    {
      queryKey: ['rate-limit-status', 'image-generation', 'ignored'],
      state: { status: 'success', dataUpdatedAt: now + 99999, data: { plan_type: 'free', rate_limit: { primary_window: { used_percent: 99, limit_window_seconds: 18000, reset_at: futureSec } } } },
    },
    {
      queryKey: ['rate-limit-status', 'u1', 'a1'],
      state: { status: 'pending', dataUpdatedAt: 0, data: undefined },
    },
    {
      queryKey: ['rate-limit-status', 'u1', 'a1'],
      state: {
        status: 'success',
        dataUpdatedAt: now,
        data: {
          plan_type: 'plus',
          rate_limit: {
            primary_window: { used_percent: 0, limit_window_seconds: 18000, reset_at: futureSec },
            secondary_window: { used_percent: 0, limit_window_seconds: 604800, reset_at: futureSec + 500000 },
          },
          credits: { has_credits: false, unlimited: false, balance: '0' },
        },
      },
    },
  ];
  const fakeQueryClient = {
    getQueryCache() {
      return {
        getAll: () => queries,
        subscribe(cb) {
          subs.add(cb);
          return () => subs.delete(cb);
        },
      };
    },
  };
  const usageBtn = makeEl('button');
  usageBtn.__reactFiber$test = {
    return: {
      memoizedProps: { client: fakeQueryClient },
      return: null,
    },
  };

  const toolbarRow = makeEl('div');
  const trailing = makeEl('div');
  toolbarRow.append(trailing);
  const composer = makeEl('div');
  composer.querySelector = (sel) => sel === '[data-composer-trailing-controls]' ? trailing : null;
  const de = makeEl('html');
  const storage = new Map();
  const win = {
    location: { origin: 'app://-', pathname: '/', search: '', hash: '' },
    innerWidth: 1280, innerHeight: 800,
    localStorage: {
      getItem: (k) => storage.has(k) ? storage.get(k) : null,
      setItem: (k, v) => storage.set(k, String(v)),
    },
    addEventListener() {}, removeEventListener() {},
  };
  const doc = {
    hidden: false,
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => sel.includes('aria-label="Usage"') ? usageBtn : null,
  };
  const liveUpdates = [];
  const ctx = vm.createContext({
    win, doc, de, location: win.location, URLSearchParams,
    config: { enabled: true, contextVial: true, accent: 'follow', darkPalette: 'obsidian', lightPreset: 'crystal' },
    disposed: false,
    editorSel: '.ProseMirror',
    listen() {},
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (_zh, en) => en,
    mode: () => 'dark', palette: () => 'obsidian', motion: () => 'smooth', perfActive: () => false,
    sendHost: () => true,
    vialCore: {
      mountPhysicalWaterVial: () => ({
        step() {}, impulse() {}, spawnDroplet() {}, isSettled: () => true, destroy() {},
        debugState: () => ({ fallingCount: 0, waveEnergy: 0 }),
      }),
    },
    performance: { now: () => 1000 },
    CSS: { escape: (s) => s },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout, clearTimeout,
    onLive: (rl) => liveUpdates.push(rl),
  });
  vm.runInContext(src, ctx);
  const vial = vm.runInContext('mountContextVial(null, onLive)', ctx);

  // Bootstrapped immediately on mount from Codex QueryCache (ignoring image-generation & pending)
  assert.equal(subs.size, 1, 'should subscribe once to host QueryCache');
  assert.equal(liveUpdates.length, 1);
  assert.equal(liveUpdates[0].planType, 'plus');
  assert.equal(liveUpdates[0].primary.remainingPercent, 100);
  assert.equal(liveUpdates[0].secondary.remainingPercent, 100);
  assert.equal(storage.has('codex-prism:live-rl-v1'),false);

  // Even stale rollout telemetry cannot overwrite fresher QueryCache snapshot
  vial.setTelemetry({
    rateLimits: {
      planType: 'plus',
      sampledAt: now - 86400_000,
      primary: { remainingPercent: 46, usedPercent: 54, windowMinutes: 300, resetsAt: now - 3600_000 },
      secondary: { remainingPercent: 16, usedPercent: 84, windowMinutes: 10080, resetsAt: now + 86400_000 },
    },
  });
  vial.update({ box: composer, usage: 25, streaming: false });
  const bar = toolbarRow.children[0];
  const [chipQuota] = bar.children;
  assert.equal(chipQuota.children[0].textContent, '5h');
  assert.equal(chipQuota.children[1].textContent, '100%');

  // Live QueryCache update (e.g. background 30s /wham/usage poll or Celsius Push) updates immediately
  const updatedQuery = {
    queryKey: ['rate-limit-status', 'u1', 'a1'],
    state: {
      status: 'success',
      dataUpdatedAt: now + 30_000,
      data: {
        plan_type: 'plus',
        rate_limit: {
          primary_window: { used_percent: 12, limit_window_seconds: 18000, reset_at: futureSec },
          secondary_window: { used_percent: 4, limit_window_seconds: 604800, reset_at: futureSec + 500000 },
        },
      },
    },
  };
  for (const cb of subs) cb({ type: 'updated', query: updatedQuery });
  assert.equal(chipQuota.children[0].textContent, '5h');
  assert.equal(chipQuota.children[1].textContent, '88%');
  assert.equal(liveUpdates.length, 2);
  assert.equal(liveUpdates[1].primary.remainingPercent, 88);

  // destroy() unsubscribes cleanly without leaks
  vial.destroy();
  assert.equal(subs.size, 0, 'destroy() must unsubscribe from QueryCache');
});

test('context-vial reads data-above-composer-conversation-id, restores recent sessions in-memory, and reconnects QueryCache after deepSleep', () => {
  const src = fs.readFileSync(new URL('../src/runtime/context-vial.js', import.meta.url), 'utf8');
  const daemonSrc = ['telemetry-push','binding-router'].map(name => fs.readFileSync(new URL('../src/daemon/'+name+'.mjs', import.meta.url), 'utf8')).join('\n');
  assert.match(daemonSrc, /async function pushTelemetry\(entry, force = false, deliver = false\)/);
  assert.match(daemonSrc, /if \(!force && !deliver && entry\.pushedTelemetrySig === payload\.sig\)/);
  assert.match(daemonSrc, /entry\.pendingTelemetry\s*=\s*true/);

  const makeEl = (tag = 'div') => {
    const attrs = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', hidden: false, isConnected: true,
      dataset: {}, children: [], parentElement: null, clientWidth: 700,
      style: { setProperty(k, v) { this[k] = String(v); }, removeProperty(k) { delete this[k]; } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect: () => ({ width: el.clientWidth, height: 48, top: 700, right: 900 }),
      append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); } } },
      insertBefore(n, ref) { n.parentElement = el; n.isConnected = true; const i = el.children.indexOf(ref); if (i >= 0) el.children.splice(i, 0, n); else el.children.push(n); },
      remove() { el.isConnected = false; if (el.parentElement) { const i = el.parentElement.children.indexOf(el); if (i >= 0) el.parentElement.children.splice(i, 1); } },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, matches() { return false; },
    };
    return el;
  };

  const tidA = '019e16ff-b11c-71f2-ade3-950c9f8f13c5';
  const tidB = '019e213c-2d58-7f92-9be9-b5dfe0af9391';
  const aboveNode = makeEl('div');
  aboveNode.setAttribute('data-above-composer-conversation-id', tidA);
  const activePage = makeEl('div');
  activePage.querySelector = (sel) => sel.includes('data-above-composer-conversation-id') ? aboveNode : null;

  const toolbarRow = makeEl('div');
  const trailing = makeEl('div');
  toolbarRow.append(trailing);
  const composer = makeEl('div');
  composer.querySelector = (sel) => sel === '[data-composer-trailing-controls]' ? trailing : null;
  composer.closest = (sel) => sel.includes('data-app-shell-active-page="true"') ? activePage : null;

  const now = Date.now();
  const futureSec = Math.floor((now + 14400_000) / 1000);
  const subs = new Set();
  const fakeQueryClient = {
    getQueryCache() {
      return {
        getAll: () => [{
          queryKey: ['rate-limit-status', 'u1', 'a1'],
          state: {
            status: 'success',
            dataUpdatedAt: now,
            data: { plan_type: 'plus', rate_limit: { primary_window: { used_percent: 14, limit_window_seconds: 18000, reset_at: futureSec } } },
          },
        }],
        subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
      };
    },
  };
  let reactMounted = false;
  const usageBtn = makeEl('button');
  usageBtn.__reactFiber$test = { return: { memoizedProps: { client: fakeQueryClient }, return: null } };

  const de = makeEl('html');
  const win = {
    location: { origin: 'app://-', pathname: '/index.html', search: '', hash: '' },
    innerWidth: 1280, innerHeight: 800,
    addEventListener() {}, removeEventListener() {},
  };
  const doc = {
    hidden: false,
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => {
      if (sel.includes('aria-label="Usage"')) return reactMounted ? usageBtn : null;
      if (sel.includes('data-above-composer-conversation-id')) return aboveNode;
      return null;
    },
  };
  const hostCalls = [];
  let timers = [];
  const ctx = vm.createContext({
    win, doc, de, location: win.location, URLSearchParams,
    config: { enabled: true, contextVial: true, accent: 'follow', darkPalette: 'obsidian', lightPreset: 'crystal' },
    disposed: false,
    editorSel: '.ProseMirror',
    listen() {},
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (_zh, en) => en,
    mode: () => 'dark', palette: () => 'obsidian', motion: () => 'smooth',
    sendHost: (p) => { hostCalls.push(p); return true; },
    vialCore: {},
    performance: { now: () => 1000 },
    CSS: { escape: (s) => s },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout: (fn, ms) => { const id = timers.length + 1; timers.push({ id, fn, ms, cleared: false }); return id; },
    clearTimeout: (id) => { const t = timers.find(x => x.id === id); if (t) t.cleared = true; },
  });
  vm.runInContext(src, ctx);
  const vial = vm.runInContext('mountContextVial()', ctx);

  // Cold boot before React mounts schedules a fast 250ms retry timer (not 2s dead-wait)
  assert.equal(subs.size, 0);
  assert.ok(timers.some(t => !t.cleared && t.ms === 250), 'should schedule 250ms QueryCache retry');

  // Once React mounts and retry fires, QueryCache attaches immediately
  reactMounted = true;
  for (const t of timers.filter(x => !x.cleared)) { t.cleared = true; t.fn(); }
  assert.equal(subs.size, 1);

  // Thread ID is resolved directly from data-above-composer-conversation-id without sidebar row
  vial.update({ box: composer, usage: 30, streaming: false });
  assert.equal(vial.currentThread(), tidA);
  assert.ok(hostCalls.some(c => c.type === 'requestTelemetry' && c.threadId === tidA && c.force === false));

  // Populate Thread A telemetry and verify chips render
  vial.setTelemetry({
    session: {
      threadId: tidA, matchedExact: true, contextWindow: 100000,
      lastUsage: { inputTokens: 20000, cachedInputTokens: 18000, outputTokens: 200, totalTokens: 20200 },
      totalUsage: { inputTokens: 20000, cachedInputTokens: 18000, outputTokens: 200, totalTokens: 20200 },
      cacheHitRate: 0.9, avgCacheRate: 0.9, latestTps: 42.5,
    },
  });
  const bar = toolbarRow.children[0];
  const [chipQuota, chipTps, chipCache] = bar.children;
  assert.equal(chipQuota.children[1].textContent, '86%');
  assert.equal(chipCache.children[1].textContent, '90.0%');
  assert.equal(chipTps.children[0].textContent, '42.5');

  // Transient zero-width layout frame must NOT hide quota/cache/tps chips
  composer.clientWidth = 0;
  vial.update({ box: composer, usage: 30, streaming: false });
  assert.equal(chipQuota.hidden, false);
  assert.equal(chipCache.hidden, false);
  composer.clientWidth = 700;

  // Switch Thread A -> Thread B -> Thread A: returning to A restores cache/tps in 0ms from in-memory map
  aboveNode.setAttribute('data-above-composer-conversation-id', tidB);
  vial.update({ box: composer, usage: 10, streaming: false });
  assert.equal(chipCache.hidden, true);
  aboveNode.setAttribute('data-above-composer-conversation-id', tidA);
  const beforeBack = hostCalls.length;
  vial.update({ box: composer, usage: 30, streaming: false });
  assert.equal(chipCache.hidden, false, 'returning to Thread A restores cache immediately');
  assert.equal(chipCache.children[1].textContent, '90.0%');
  assert.ok(hostCalls.slice(beforeBack).some(c => c.type === 'requestTelemetry' && c.threadId === tidA && c.force === false));

  // Simulate deepSleep destroy() -> wake update(): QueryCache reconnects immediately without 2s throttle and requests telemetry
  vial.destroy();
  assert.equal(subs.size, 0);
  const beforeWake = hostCalls.length;
  vial.update({ box: composer, usage: 30, streaming: false });
  assert.equal(subs.size, 1, 'QueryCache must reconnect immediately on wake without 2s throttle');
  assert.ok(hostCalls.slice(beforeWake).some(c => c.type === 'requestTelemetry' && c.threadId === tidA && c.force === false));
  vial.destroy();
});

test('context-vial computes live TTFT and single-step TPS on first tokenUsage after turn/started and yields to official disk TTFT', () => {
  const src = fs.readFileSync(new URL('../src/runtime/context-vial.js', import.meta.url), 'utf8');
  const makeEl = (tag = 'div') => {
    const attrs = new Map();
    const handlers = new Map();
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', hidden: false, isConnected: true,
      dataset: {}, children: [], parentElement: null, clientWidth: 700, offsetHeight: 280,
      classList: { add() {}, remove() {}, contains: () => false },
      style: { setProperty(k, v) { this[k] = String(v); }, removeProperty(k) { delete this[k]; } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect: () => ({ width: 700, height: 48, top: 700, right: 900 }),
      append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); } } },
      replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
      insertBefore(n, ref) { n.parentElement = el; n.isConnected = true; const i = el.children.indexOf(ref); if (i >= 0) el.children.splice(i, 0, n); else el.children.push(n); },
      remove() { el.isConnected = false; if (el.parentElement) { const i = el.parentElement.children.indexOf(el); if (i >= 0) el.parentElement.children.splice(i, 1); } },
      addEventListener(ev, fn) { (handlers.get(ev) || handlers.set(ev, []).get(ev)).push(fn); },
      removeEventListener() {},
      dispatch(ev, payload) { for (const fn of handlers.get(ev) || []) fn(payload); },
      attachShadow() { el.shadowRoot = makeEl('shadow'); return el.shadowRoot; },
      querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, matches() { return false; },
    };
    return el;
  };

  const tid = '019e2222-3333-7444-8555-666666666666';
  const selectedRow = makeEl('div');
  selectedRow.dataset.appActionSidebarThreadSelected = 'true';
  selectedRow.dataset.appActionSidebarThreadId = tid;
  selectedRow.matches = (sel) => sel.includes('data-app-action-sidebar-thread-selected');

  const frame = makeEl('div');
  frame.querySelector = (sel) => sel.includes('data-app-action-sidebar-thread-selected') ? selectedRow : null;
  const page = makeEl('div');
  const toolbarRow = makeEl('div');
  const trailing = makeEl('div');
  toolbarRow.append(trailing);
  const composer = makeEl('div');
  composer.closest = (sel) => sel.includes('frame') ? frame : sel.includes('active-page') ? page : null;
  composer.querySelector = (sel) => sel === '[data-composer-trailing-controls]' ? trailing : null;

  const body = makeEl('body');
  const de = makeEl('html');
  const listeners = new Map();
  let fakeNow = 10_000;
  const win = {
    location: { origin: 'app://-', pathname: '/index.html', search: '', hash: '' },
    innerWidth: 1280, innerHeight: 800,
    addEventListener(t, fn) { (listeners.get(t) || listeners.set(t, []).get(t)).push(fn); },
    removeEventListener() {},
  };
  const doc = {
    hidden: false, body,
    createElement: (tag) => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
    querySelector: (sel) => sel.includes('data-app-action-sidebar-thread-selected') ? selectedRow : null,
  };
  const hostCalls = [];
  const ctx = vm.createContext({
    win, doc, de, location: win.location, URLSearchParams,
    config: { enabled: true, contextVial: true, accent: 'follow', darkPalette: 'obsidian', lightPreset: 'crystal' },
    disposed: false,
    editorSel: '.ProseMirror',
    listen: (t, ev, fn) => { if (t === win) (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (_zh, en) => en,
    mode: () => 'dark', palette: () => 'obsidian', motion: () => 'smooth', perfActive: () => false,
    sendHost: (p) => { hostCalls.push(p); return true; },
    vialCore: {
      mountPhysicalWaterVial: () => ({
        step() {}, impulse() {}, spawnDroplet() {}, isSettled: () => true, destroy() {},
        debugState: () => ({ fallingCount: 0, waveEnergy: 0 }),
      }),
    },
    performance: { now: () => fakeNow },
    CSS: { escape: (s) => s },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout, clearTimeout,
  });
  vm.runInContext(src, ctx);
  const vial = vm.runInContext('mountContextVial()', ctx);
  vial.update({ box: composer, usage: 20, streaming: true });

  const emit = (data) => { for (const fn of listeners.get('message') || []) fn({ source: win, origin: 'app://-', data }); };
  const bar = toolbarRow.children[0];
  const [, chipTps, , chipCtx] = bar.children;

  // 1. Fresh thread receives turn/started -> records turnStartedAt
  emit({ type: 'mcp-notification', method: 'turn/started', params: { threadId: tid, turnId: 'turn-1' } });
  assert.equal(chipTps.hidden, true);

  // 2. First (and only) tokenUsage arrives 2.5s later with 125 output tokens -> 50.0 tok/s & 2.50s live TTFT immediately
  fakeNow = 12_500;
  emit({
    type: 'mcp-notification',
    method: 'thread/tokenUsage/updated',
    params: {
      threadId: tid,
      turnId: 'turn-1',
      tokenUsage: {
        last: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 125, totalTokens: 10125 },
        total: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 125, totalTokens: 10125 },
      },
    },
  });
  assert.equal(chipTps.hidden, false, 'single-step turn should display TPS on first tokenUsage');
  assert.equal(chipTps.children[0].textContent, '50.0');

  // Open popover and inspect KPI strip text for live TTFT (2.50s)
  chipCtx.dispatch('click', { currentTarget: chipCtx, preventDefault() {}, stopPropagation() {} });
  const collectText = (node, out = []) => {
    if (!node) return out;
    if (node.textContent) out.push(node.textContent);
    for (const c of node.children || []) collectText(c, out);
    if (node.shadowRoot) collectText(node.shadowRoot, out);
    return out;
  };
  const popTextLive = collectText(body).join(' ');
  assert.match(popTextLive, /50\.0/);
  assert.match(popTextLive, /2\.50/);

  // 2b. Fast burst (< 250ms) preserves previous TPS without flickering blank, then next >= 250ms computes true accumulated rate
  fakeNow = 12_600;
  emit({
    type: 'mcp-notification',
    method: 'thread/tokenUsage/updated',
    params: {
      threadId: tid,
      turnId: 'turn-1',
      tokenUsage: {
        last: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 135, totalTokens: 10135 },
        total: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 135, totalTokens: 10135 },
      },
    },
  });
  assert.equal(chipTps.hidden, false, 'fast <250ms burst must not blank out TPS');
  assert.equal(chipTps.children[0].textContent, '50.0');
  fakeNow = 13_500; // 1000ms after 12_500, delta = 205 - 125 = 80 tok -> 80.0 tok/s
  emit({
    type: 'mcp-notification',
    method: 'thread/tokenUsage/updated',
    params: {
      threadId: tid,
      turnId: 'turn-1',
      tokenUsage: {
        last: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 205, totalTokens: 10205 },
        total: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 205, totalTokens: 10205 },
      },
    },
  });
  assert.equal(chipTps.children[0].textContent, '80.0');

  // 3. Turn completes -> triggers lightweight requestTelemetry(false) immediately and official disk TTFT wins
  const beforeFinish = hostCalls.length;
  vial.update({ box: composer, usage: 22, streaming: false });
  assert.ok(
    hostCalls.slice(beforeFinish).some(c => c.type === 'requestTelemetry' && c.threadId === tid && c.force === false),
    'finishing a turn must request fresh disk telemetry immediately'
  );
  vial.setTelemetry({
    session: {
      threadId: tid,
      matchedExact: true,
      contextWindow: 100000,
      sampledAt: Date.now() + 2000,
      lastUsage: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 125, totalTokens: 10125 },
      totalUsage: { inputTokens: 10000, cachedInputTokens: 8000, outputTokens: 125, totalTokens: 10125 },
      cacheHitRate: 0.8,
      avgCacheRate: 0.8,
      latestTps: 50.0,
      ttftSeconds: 1.42,
    },
  });
  const popTextDisk = collectText(body).join(' ');
  assert.match(popTextDisk, /1\.42/);

  // 4. Host-prefixed background thread/compacted (local:<uuid>) evicts that thread from recentSessions
  const otherTid = '019e3333-4444-7555-8666-777777777777';
  selectedRow.dataset.appActionSidebarThreadId = otherTid;
  vial.update({ box: composer, usage: 10, streaming: false });
  emit({ type: 'mcp-notification', method: 'thread/compacted', params: { threadId: `local:${tid}` } });
  selectedRow.dataset.appActionSidebarThreadId = tid;
  vial.update({ box: composer, usage: 5, streaming: false });
  assert.equal(bar.children[2].hidden, true, 'compacted thread must not resurrect pre-compaction cache from recentSessions');

  vial.destroy();

  // 5. Missing/pruned thread lookup throttles forced directory rescans within INDEX_TTL_MS
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-tel-miss-'));
  try {
    const sessDir = path.join(tmpHome, '.codex', 'sessions', '2026', '12', '18');
    fs.mkdirSync(sessDir, { recursive: true });
    const missingTid = '019e9999-8888-7777-8666-555555555555';
    // Initial call scans once and caches miss
    assert.equal(readCodexTelemetry({ homeDir: tmpHome, threadId: missingTid, force: false }).session, null);
    // Drop a file for missingTid right away: without force=true, miss cache avoids hammering sessions/ readdir
    fs.writeFileSync(
      path.join(sessDir, `rollout-2026-12-18T00-00-00-${missingTid}.jsonl`),
      JSON.stringify({ timestamp: '2026-12-18T00:00:01.000Z', type: 'event_msg', payload: { type: 'token_count', info: { model_context_window: 100000, last_token_usage: { input_tokens: 1000, cached_input_tokens: 500, output_tokens: 50, total_tokens: 1050 } } } }) + '\n',
      'utf8'
    );
    assert.equal(readCodexTelemetry({ homeDir: tmpHome, threadId: missingTid, force: false }).session, null);
    // Explicit force=true still discovers it immediately and clears the miss entry
    const found = readCodexTelemetry({ homeDir: tmpHome, threadId: missingTid, force: true });
    assert.equal(found.session?.matchedExact, true);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('task-feedback multi-session clocks keep elapsed time across thread switches, BroadcastChannel windows, and turn/started timestamps', async () => {
  const src = fs.readFileSync(new URL('../src/runtime/task-feedback.js', import.meta.url), 'utf8');
  const bus = new Map();
  class FakeBC {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      if (!bus.has(name)) bus.set(name, new Set());
      bus.get(name).add(this);
    }
    postMessage(data) {
      for (const peer of bus.get(this.name) || []) {
        if (peer !== this && typeof peer.onmessage === 'function') peer.onmessage({ data });
      }
    }
    close() { bus.get(this.name)?.delete(this); }
  }

  let nowPerf = 20_000;
  const originMs = 1_766_000_000_000;
  function createHarness(threadId) {
    const winListeners = new Map();
    const timers = new Map();
    let tid = 0;
    const makeNode = (tag, cls = '') => ({
      tagName: tag.toUpperCase(), className: cls, id: '', textContent: '',
      dataset: {}, style: {}, attrs: {}, children: [], isConnected: true,
      offsetWidth: 400, offsetHeight: 40,
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      removeAttribute(k) { delete this.attrs[k]; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string') { this.textContent += it; continue; }
          it.parentElement = this; it.isConnected = true; this.children.push(it);
        }
      },
      replaceChildren(...items) { this.children = []; this.textContent = ''; this.append(...items); },
      remove() {
        this.isConnected = false;
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      },
      addEventListener() {}, removeEventListener() {},
      contains(target) { let cur = target; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; },
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, bottom: 600, right: 800 }; },
      animate() { return { cancel() {} }; },
    });
    const body = makeNode('body');
    const pane = makeNode('main');
    const selectedRow = { dataset: { appActionSidebarThreadId: threadId, appActionSidebarThreadHostId: 'local' } };
    const box = makeNode('div');
    const doc = {
      hidden: false, body,
      hasFocus: () => true,
      createElement: (t) => makeNode(t),
      createElementNS: (_ns, t) => makeNode(t),
      querySelector: (sel) => sel.includes('data-app-action-sidebar-thread-selected') && selectedRow.dataset.appActionSidebarThreadId ? selectedRow : null,
      querySelectorAll: () => [],
    };
    const win = {
      location: { origin: 'app://-' },
      BroadcastChannel: FakeBC,
      crypto: globalThis.crypto,
    };
    const ctx = vm.createContext({
      win, doc, de: { lang: 'zh-CN' },
      instance: 'inst-clock-test',
      TextEncoder, Uint8Array, Array, Promise, Map, WeakMap, Math, Number, String, Boolean, Object,
      performance: { timeOrigin: originMs, now: () => nowPerf },
      setTimeout: (fn, ms) => { const id = ++tid; timers.set(id, { fn, at: nowPerf + (ms || 0) }); return id; },
      clearTimeout: (id) => { timers.delete(id); },
      ResizeObserver: class { observe() {} disconnect() {} },
      config: { enabled: true, taskIsland: true, taskFlow: false, language: 'zh-CN' },
      disposed: false,
      inactiveSurface: () => false,
      moving: () => true,
      text: (zh, _en) => zh,
      el: (tag, cls, ...items) => { const n = makeNode(tag, cls); n.append(...items); return n; },
      icon: () => makeNode('svg'),
      setAttr: (n, k, v) => { if (v == null) n.removeAttribute(k); else n.setAttribute(k, v); },
      listen: (target, ev, fn) => {
        if (target === win) (winListeners.get(ev) || winListeners.set(ev, []).get(ev)).push(fn);
      },
      mascot: { apply() {} },
    });
    vm.runInContext(src, ctx);
    const tf = vm.runInContext('mountTaskFeedback()', ctx);
    const getClock = () => {
      const walk = (n) => {
        if (n.className === 'cp-status-clock') return n.textContent;
        for (const c of n.children || []) { const r = walk(c); if (r != null) return r; }
        return null;
      };
      return walk(body);
    };
    const emitMsg = (origin, data) => {
      for (const fn of (winListeners.get('message') || [])) fn({ source: win, origin, data });
    };
    const makeTurn = (turnId) => {
      const n = makeNode('article');
      n.dataset.turnId = turnId;
      return n;
    };
    return { tf, box, pane, selectedRow, getClock, emitMsg, makeTurn, timers };
  }

  const mainWin = createHarness('thread-a');
  const detachedWin = createHarness('');
  const turnUuid = '12345678-1234-4123-8123-123456789abc';

  // Cross-origin turn/started is ignored; same-origin startedAtMs (12s ago) is accepted
  mainWin.emitMsg('https://evil.invalid', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: turnUuid, startedAtMs: originMs + nowPerf - 90_000 } } });
  mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: turnUuid, startedAtMs: originMs + nowPerf - 12_000 } } });

  const turnA = mainWin.makeTurn(turnUuid);
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: turnA });
  assert.equal(mainWin.getClock(), '0:12');

  // Switching to thread-b and returning 5s later preserves elapsed time including away time
  nowPerf += 5_000;
  mainWin.selectedRow.dataset.appActionSidebarThreadId = 'thread-b';
  const boxB = { ...mainWin.box, closest: () => null };
  mainWin.tf.apply(boxB, mainWin.pane, { phase: 'idle' });
  mainWin.selectedRow.dataset.appActionSidebarThreadId = 'thread-a';
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: mainWin.makeTurn(turnUuid) });
  assert.equal(mainWin.getClock(), '0:17');

  // Detached sidebar-free window discovers the same UUID turn and inherits earlier start via BroadcastChannel
  detachedWin.tf.apply(detachedWin.box, detachedWin.pane, { phase: 'working', activity: 'editing', turn: detachedWin.makeTurn(turnUuid) });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(detachedWin.getClock(), '0:17');

  // Completing the turn freezes the clock and clears its record so a subsequent turn restarts at 0:00
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'done', turn: turnA });
  assert.equal(mainWin.getClock(), '0:17');
  nowPerf += 4_000;
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'working', turn: mainWin.makeTurn('turn-next') });
  assert.equal(mainWin.getClock(), '0:00');

  // 64+ background turn/started notifications must never evict the currently displayed active task
  const activeUuid = '87654321-4321-4321-8321-cba987654321';
  mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: activeUuid, startedAtMs: originMs + nowPerf - 15_000 } } });
  const activeTurn = mainWin.makeTurn(activeUuid);
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: activeTurn });
  assert.equal(mainWin.getClock(), '0:15');
  for (let i = 0; i < 70; i++) {
    mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: `bg-${i}`, turn: { id: `bg-turn-${i}`, startedAtMs: originMs + nowPerf } } });
  }
  nowPerf += 3_000;
  // Switch away and remount a fresh turn DOM node for activeUuid; record must survive 70 bg notifications
  mainWin.tf.apply(boxB, mainWin.pane, { phase: 'idle' });
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'editing', turn: mainWin.makeTurn(activeUuid) });
  assert.equal(mainWin.getClock(), '0:18');

  // Late authoritative host timestamp (reported=true) corrects earlier local observation
  const lateUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const lateTurn = mainWin.makeTurn(lateUuid);
  mainWin.tf.apply(mainWin.box, mainWin.pane, { phase: 'working', activity: 'working', turn: lateTurn });
  assert.equal(mainWin.getClock(), '0:00');
  nowPerf += 5_000;
  mainWin.emitMsg('app://-', { type: 'mcp-notification', method: 'turn/started', params: { threadId: 'thread-a', turn: { id: lateUuid, startedAtMs: originMs + nowPerf - 2_000 } } });
  assert.equal(mainWin.getClock(), '0:02');

  // Short non-UUID turn IDs without a sidebar thread scope stay isolated from detached windows
  const detachedA = createHarness('');
  const detachedB = createHarness('');
  detachedA.tf.apply(detachedA.box, detachedA.pane, { phase: 'working', activity: 'working', turn: detachedA.makeTurn('short-1') });
  nowPerf += 9_000;
  detachedB.tf.apply(detachedB.box, detachedB.pane, { phase: 'working', activity: 'working', turn: detachedB.makeTurn('short-1') });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(detachedB.getClock(), '0:00', 'short unowned turn IDs must not bleed across detached windows');
});

test('task-signals keeps active turn alive while drafting (Steer/Queue), isolates cached pages, and supports empty caret & desktop-switch VRAM restore', () => {
  const sigSrc = fs.readFileSync(new URL('../src/runtime/task-signals.js', import.meta.url), 'utf8');
  const convSrc = fs.readFileSync(new URL('../src/runtime/conversation.js', import.meta.url), 'utf8');
  const cssSrc = fs.readFileSync(new URL('../src/runtime/task-feedback.css', import.meta.url), 'utf8');
  const rigSrc = runtimeParts(rigParts);
  const caretSrc = fs.readFileSync(new URL('../src/runtime/optics/caret.js', import.meta.url), 'utf8');
  const themeCss = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');

  // Exercise mountTaskSignals with synthetic DOM for Stop -> Steer/Queue drafting -> Done transition
  const makeEl = (attrs = {}) => {
    const el = {
      nodeType: 1,
      isConnected: true,
      offsetWidth: 40,
      attrs: { ...attrs },
      children: [],
      matches(sel) {
        for (const part of sel.split(',')) {
          const p = part.trim();
          if (p === '[data-stop-response]' && 'data-stop-response' in this.attrs) return true;
          if (p.includes('aria-label="引导"') && this.attrs['aria-label'] === '引导') return true;
          if (p.includes('aria-label="Steer"') && this.attrs['aria-label'] === 'Steer') return true;
          if (p.includes('aria-label="Queue"') && this.attrs['aria-label'] === 'Queue') return true;
          if (p.includes('data-turn-status="completed"') && this.attrs['data-turn-status'] === 'completed') return true;
          if (p.includes('data-final-response="true"') && this.attrs['data-final-response'] === 'true') return true;
          if (p.includes('data-approval-pending="true"') && this.attrs['data-approval-pending'] === 'true') return true;
          if (p.includes('data-turn-status="running"') && this.attrs['data-turn-status'] === 'running') return true;
        }
        return false;
      },
      getAttribute(k) { return this.attrs[k] ?? null; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (sel === '[data-turn-transcript]' ? 'data-turn-transcript' in c.attrs : c.matches(sel)) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
      contains(target) {
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      },
      closest() { return null; },
    };
    return el;
  };
  const page = makeEl({ 'data-app-shell-active-page': 'true' });
  const turn = makeEl({ 'data-turn-transcript': '', 'data-turn-status': 'running' });
  const composer = makeEl();
  composer.closest = (sel) => sel === '[data-app-shell-active-page="true"]' ? page : null;
  const stopBtn = makeEl({ 'data-stop-response': '1' });
  const steerBtn = makeEl({ 'aria-label': '引导' });
  page.children.push(turn, composer);

  const ctx = vm.createContext({
    doc: { querySelector: () => null },
    MutationObserver: class { observe() {} disconnect() {} },
    config: { taskIsland: true, petWorkbench: false },
    inactiveSurface: () => false,
    listen() {},
    setTimeout: () => 1,
    clearTimeout() {},
    Set, Array, Number,
  });
  vm.runInContext(sigSrc, ctx);
  const sig = vm.runInContext('mountTaskSignals(() => {})', ctx);

  // Drafting button alone cannot start a task when idle
  composer.children = [steerBtn];
  assert.equal(sig.read(composer, page).busy, false);

  // Stop button starts the task; replacing Stop with Steer while drafting keeps busy=true
  composer.children = [stopBtn];
  assert.equal(sig.read(composer, page).busy, true);
  composer.children = [steerBtn];
  assert.equal(sig.read(composer, page).busy, true);

  // Terminal result on turn ends the task even if Steer/Stop is still momentarily mounted
  turn.attrs['data-turn-status'] = 'completed';
  assert.equal(sig.read(composer, page).phase, 'done');

  // Structural assertions for v0.3.5 + v0.3.6 runtime fixes
  assert.match(convSrc, /feedback\?\.stopFlow\?\.\(\);/);
  assert.match(convSrc, /change\.target\.closest\?\.\('\[data-app-shell-active-page="false"\]'\)\) continue;/);
  assert.match(convSrc, /tasks\.affectsTask\(change\)/);
  assert.match(convSrc, /function scheduleTaskScan\(\)/);
  assert.match(convSrc, /if\(pendingScan\)scheduleScan\(\);/);
  assert.equal(/if\(!sleeping\)\{\s*sleeping=true;\s*release\(\);mascot\.destroy\(\);/.test(convSrc), false, 'deepSleep must preserve mascot stack/habitat');
  assert.match(rigSrc, /!isVramSleepState\(\) && \(power\.vramReclaimed \|\| !isWindowBlurred\(\)\)\) renderAllFrames\(\)/);
  assert.match(rigSrc, /subRoot\.flightOwner = settleId;/);
  assert.match(rigSrc, /ent\.flightOwner = flightId;/);
  assert.equal(/win-blur="1"\]\s*#codex-prism-task-island[\s\S]*animation-play-state:\s*paused/.test(cssSrc), false);
  assert.match(caretSrc, /row\?\.tagName === 'P' && row === ed\.lastElementChild/);
  assert.match(themeCss, /:is\(#root,body\) \[data-codex-prism-caret-host\] > \.cp-smooth-caret/);
});

test('MP4 thumbnail retries midpoint when opening frame is black, and macOS pointer/backdrop/badge polish is wired', async () => {
  const wpSrc = fs.readFileSync(new URL('../src/runtime/wallpaper-engine.js', import.meta.url), 'utf8');
  const rigSrc = runtimeParts(rigParts);
  const convSrc = fs.readFileSync(new URL('../src/runtime/conversation.js', import.meta.url), 'utf8');
  const entrySrc = fs.readFileSync(new URL('../src/runtime/runtime-entry.js', import.meta.url), 'utf8');
  const themeCss = fs.readFileSync(new URL('../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  const dockJs = fs.readFileSync(new URL('../src/runtime/prism-dock.js', import.meta.url), 'utf8');
  const dockCss = fs.readFileSync(new URL('../src/runtime/dock.css', import.meta.url), 'utf8');

  let draws = 0, seekedTo = null;
  const videoEl = {
    muted: false, preload: '', duration: 10, videoWidth: 1920, videoHeight: 1080,
    seekable: { length: 1 },
    removeAttribute() {},
    set src(v) { this._src = v; queueMicrotask(() => this.onloadeddata?.()); },
    set currentTime(t) { seekedTo = t; queueMicrotask(() => this.onseeked?.()); },
  };
  const canvasEl = {
    width: 0, height: 0,
    getContext() {
      return {
        drawImage() { draws += 1; },
        clearRect() {},
        getImageData() {
          // First draw returns an all-black frame; second draw returns bright pixels
          return { data: new Uint8ClampedArray(draws === 1 ? [0, 0, 0, 255] : [120, 140, 200, 255]) };
        },
      };
    },
    toDataURL() { return 'data:image/jpeg;base64,BRIGHTTHUMB'; },
  };
  const doc = {
    documentElement: { setAttribute() {}, removeAttribute() {}, style: { setProperty() {}, removeProperty() {} } },
    body: { prepend() {}, append() {} },
    hidden: false,
    addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === 'video') return videoEl;
      if (tag === 'canvas') return canvasEl;
      return { style: {}, dataset: {}, className: '', setAttribute() {}, append() {}, remove() {}, addEventListener() {} };
    },
    getElementById() { return null; },
  };
  const ctx = vm.createContext({
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    setTimeout, clearTimeout,
    Promise, Number, Math, Error, Uint8Array, Array, String, Object,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    win: {
      addEventListener() {}, removeEventListener() {},
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    },
    doc,
    de: doc.documentElement,
    setAttr() {},
    styleVar() {},
    listen() {},
    moving: () => true,
    mode: () => 'dark',
    palette: () => 'obsidian',
    perfActive: () => false,
    config: { enabled: true, wallpaper: { enabled: false } },
    disposed: false,
    catalogs: { spectrum: { file: 'spectrum.mp4' }, scenes: [] },
    createSpectrumStream: () => null,
    createReadingFrame: () => null,
    sceneImage: () => '',
  });
  vm.runInContext(wpSrc, ctx);
  const engine = vm.runInContext('mountWallpaperEngine({ doc, win })', ctx);
  const sent = [];
  await engine.uploadMediaFile(
    { name: 'demo.mp4', type: 'video/mp4', size: 16, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer },
    (msg) => { sent.push(msg); return true; }
  );
  const startMsg = sent.find((m) => m.type === 'wallpaperStart');
  assert.ok(startMsg, 'wallpaperStart payload must be sent');
  assert.equal(videoEl.preload, 'auto');
  assert.equal(seekedTo, 5, 'black opening frame must seek to video midpoint (duration / 2)');
  assert.equal(draws, 2);
  assert.equal(startMsg.thumb, 'BRIGHTTHUMB');

  assert.match(rigSrc, /if \(!pointerState\.sbYield && !hostEl\.contains\(evt\.target\)\) return;/);
  assert.match(convSrc, /if \(!press && ev\.buttons && !ev\.target\.closest\?\.\('#codex-prism-mascot-host'\)\) return;/);
  assert.match(entrySrc, /de\.style\.getPropertyValue\(key\) !== String\(value\)/);
  assert.match(themeCss, /html\[data-codex-prism-enabled="1"\]\[data-codex-prism-glow="1"\]:not\(\[data-codex-prism-wallpaper="1"\]\)/);
  assert.match(dockJs, /setAttr\(opener,\s*'data-update-ready',\s*readyUpdate \? '1' : null\)/);
  assert.match(dockCss, /\.trigger\[data-update-ready="1"\]::after/);
});

test('PR #469 + #471: mascot mount suppresses initial transition from x=0 and clears right-corner habitat prop while preserving manual drag', () => {
  const winterSrc = fs.readFileSync(new URL('../src/runtime/optics/winter.js', import.meta.url), 'utf8');
  const rigSrc = runtimeParts(rigParts);
  const offsetReads = [];
  const makeNode = (tag, width = 720) => {
    const attrs = new Map(), children = [], listeners = new Map();
    const node = {
      tagName: tag.toUpperCase(),
      clientWidth: width,
      width: 96,
      height: 84,
      className: '',
      dataset: {},
      style: {},
      children,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(c) { c.parentNode = node; children.push(c); return c; },
      removeChild(c) { const i = children.indexOf(c); if (i >= 0) children.splice(i, 1); c.parentNode = null; return c; },
      remove() { node.parentNode?.removeChild?.(node); },
      contains(target) { return target === node || children.some((c) => c.contains?.(target)); },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      dispatch(type, ev = {}) {
        const event = { type, button: 0, preventDefault() {}, stopPropagation() {}, target: node, ...ev };
        for (const fn of [...(listeners.get(type) || [])]) fn(event);
      },
      getBoundingClientRect() { return { left: 0, top: 0, width, height: 84, right: width, bottom: 84 }; },
      getContext() {
        return {
          imageSmoothingEnabled: false, fillStyle: '',
          setTransform() {}, clearRect() {}, fillRect() {},
          save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
          beginPath() {}, rect() {}, clip() {},
        };
      },
    };
    Object.defineProperty(node, 'offsetWidth', {
      get() {
        offsetReads.push(node.style?.transition || '');
        return 96;
      },
    });
    return node;
  };

  const makeHarness = (width, mascot) => {
    const winListeners = new Map();
    const doc = {
      documentElement: makeNode('html', width),
      body: makeNode('body', width),
      head: makeNode('head', width),
      hidden: false,
      createElement: (tag) => makeNode(tag, width),
      getElementById: () => null,
      addEventListener() {},
      removeEventListener() {},
    };
    const host = makeNode('div', width);
    host.ownerDocument = doc;
    doc.body.appendChild(host);
    let now = 1000;
    const mockWin = {
      document: doc,
      devicePixelRatio: 1,
      addEventListener(type, fn) {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
      dispatch(type, ev = {}) {
        const event = { type, button: 0, preventDefault() {}, stopPropagation() {}, ...ev };
        for (const fn of [...(winListeners.get(type) || [])]) fn(event);
      },
      setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {},
      performance: { now: () => now },
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
    const ctx = vm.createContext({
      window: mockWin,
      document: doc,
      performance: mockWin.performance,
      setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
      requestAnimationFrame: mockWin.requestAnimationFrame,
      cancelAnimationFrame: mockWin.cancelAnimationFrame,
      Map, Set, WeakMap, WeakSet, Array, Object, Math, Number, String, Boolean, Date, RegExp, JSON,
      encodeURIComponent,
    });
    vm.runInContext(winterSrc + '\n' + rigSrc, ctx);
    const rig = vm.runInContext('mascotRig', ctx);
    const stage = rig.mountDualMascotStage(host, { mascot, camp: 'claude', reducedMotion: false, window: mockWin });
    return { stage, host, mockWin, advance(ms) { now += ms; } };
  };

  // 1) PR #469: initial actor mount snaps transform while transition === 'none', then restores ''
  const h1 = makeHarness(720, 'crab');
  try {
    const actors = h1.host.children.filter((el) => el.className === 'cp-rig-mascot-actor');
    assert.ok(actors.length >= 1, 'actor DOM should mount');
    assert.ok(offsetReads.includes('none'), 'initial mount must flush layout while transition is none');
    for (const el of actors) {
      assert.equal(el.style.transition, '', 'walk transition restored after initial snap');
      assert.ok(el.style.transform.startsWith('translate3d('), 'initial transform applied immediately');
    }
  } finally {
    h1.stage.dispose();
  }

  // 2) PR #471: resting & patrolling positions clear right-corner habitat prop ([w - 52, w - 28])
  for (const [w, mascot] of [[720, 'crab'], [720, 'dual'], [720, 'quad-minis'], [320, 'crab']]) {
    const h = makeHarness(w, mascot);
    try {
      const snap = h.stage.getLayoutSnapshot();
      for (const a of snap.actors) {
        assert.ok(a.worldCx + 22 <= w - 56, `${mascot}@${w} actor ${a.id} right (${a.worldCx + 22}) must clear habitat (${w - 56})`);
      }
      for (const mc of snap.minis) {
        assert.ok(mc.worldCx + 13 <= w - 56, `${mascot}@${w} mini ${mc.id} right (${mc.worldCx + 13}) must clear habitat (${w - 56})`);
      }
    } finally {
      h.stage.dispose();
    }
  }

  // 3) PR #471: manual drag reaches full stage right (w - 14), then patrol smoothly walks left out of prop zone
  const hDrag = makeHarness(360, 'r:c1');
  try {
    const clawdEl = hDrag.host.children.find((el) => el.className === 'cp-rig-mascot-actor');
    const c0 = hDrag.stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd');
    clawdEl.dispatch('pointerdown', { clientX: c0.worldCx, clientY: 100 });
    hDrag.mockWin.dispatch('pointermove', { clientX: c0.worldCx + 220, clientY: 100 });
    hDrag.mockWin.dispatch('pointerup', { clientX: c0.worldCx + 220, clientY: 100 });
    const cDragged = hDrag.stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd');
    assert.equal(cDragged.worldCx + 22, 360 - 14, 'manual drag can reach full stage right edge');

    hDrag.stage.triggerDemo('walk');
    hDrag.advance(120);
    hDrag.stage.stepTick(1);
    const cWalk1 = hDrag.stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd');
    assert.ok(cWalk1.worldCx < cDragged.worldCx && cDragged.worldCx - cWalk1.worldCx <= 4, 'patrol smoothly steps left out of habitat zone');
    for (let i = 0; i < 40; i++) { hDrag.advance(120); hDrag.stage.stepTick(1); }
    const cWalkEnd = hDrag.stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd');
    assert.ok(cWalkEnd.worldCx + 22 <= 360 - 56, `patrol must exit habitat prop zone (${cWalkEnd.worldCx + 22} <= ${360 - 56})`);
  } finally {
    hDrag.stage.dispose();
  }
});

test('Home Studio heatmap day drilldown records local hourly buckets and renders 24h breakdown + main/subagent split', () => {
  const now = new Date();
  now.setHours(14, 15, 0, 0);
  const ts14 = now.toISOString();
  const later = new Date(now.getTime());
  later.setHours(15, 30, 0, 0);
  const ts15 = later.toISOString();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayKey = `${y}-${m}-${d}`;
  const yest = new Date(now.getTime() - 86_400_000);
  const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;

  // 1) Backend parseRolloutUsage populates sparse local hourly buckets [total, billable]
  const lines = [
    JSON.stringify({ timestamp: ts14, type: 'turn_context', payload: { model: 'gpt-6.3-astra', cwd: '/tmp/demo' } }),
    JSON.stringify({ timestamp: ts14, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 2000, total_tokens: 12000 } } } }),
    JSON.stringify({ timestamp: ts15, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 30000, cached_input_tokens: 20000, output_tokens: 6000, total_tokens: 36000 } } } }),
  ].join('\n');
  const parsed = parseRolloutUsage(lines, now.getTime());
  assert.deepEqual(parsed.days[todayKey].h['14'], [12000, 4000]);
  assert.deepEqual(parsed.days[todayKey].h['15'], [24000, 12000]);

  // 2) Frontend Home Studio clicking a heatmap cell opens drilldown with 24h bars + main/subagent split
  const src = fs.readFileSync(new URL('../src/runtime/home-studio.js', import.meta.url), 'utf8');
  const makeEl = (tag) => {
    const attrs = new Map(), children = [], listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      children,
      dataset: {},
      style: { setProperty() {}, removeProperty() {} },
      isConnected: true,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) { for (const n of nodes) { if (!n) continue; n.parentElement = el; children.push(n); } },
      insertBefore(n, ref) {
        n.parentElement = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, n);
        else children.push(n);
      },
      replaceChildren(...nodes) { children.length = 0; el.append(...nodes); },
      remove() {
        const p = el.parentElement;
        if (p) { const i = p.children.indexOf(el); if (i >= 0) p.children.splice(i, 1); }
        el.isConnected = false;
      },
      closest(sel) {
        if (sel.includes('data-codex-composer-root') && attrs.has('data-codex-composer-root')) return el;
        return el.parentElement?.closest?.(sel) || null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      dispatch(type, ev = {}) {
        for (const fn of [...(listeners.get(type) || [])]) fn(ev);
      },
    };
    Object.defineProperty(el, 'childElementCount', { get: () => children.length });
    return el;
  };
  const rootWrap = makeEl('div');
  const composerRoot = makeEl('div');
  composerRoot.setAttribute('data-codex-composer-root', '1');
  const composer = makeEl('div');
  composerRoot.append(composer);
  rootWrap.append(composerRoot);

  const winListeners = new Map();
  const mockWin = {
    innerHeight: 900,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener(t, fn) { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener() {},
  };
  const doc = {
    createElement: makeEl,
    createElementNS: (_, tag) => makeEl(tag),
    documentElement: makeEl('html'),
  };
  const ctx = vm.createContext({
    win: mockWin,
    doc,
    de: doc.documentElement,
    config: { enabled: true, homeStudio: true, language: 'zh', accent: 'follow', mascot: { enabled: false }, performanceMode: false, motionLevel: 'smooth' },
    disposed: false,
    setAttr(el, k, v) { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    mode: () => 'dark',
    palette: () => 'obsidian',
    text: (zh) => zh,
    sendHost() {},
    listen(t, ev, fn) { t.addEventListener?.(ev, fn); },
    setTimeout, clearTimeout, Math, Date, Number, String, Array, Object, Map, Set, Boolean, RegExp,
  });
  vm.runInContext(src, ctx);
  const studio = vm.runInContext('mountHomeStudio()', ctx);
  studio.update({ box: composer, home: true });
  studio.setStats({
    sig: 'drilldown-1',
    modelNames: { 'gpt-6.3-astra': 'GPT-6.3-Astra' },
    records: [
      {
        id: 'main-1', archived: false, subagent: false, project: 'demo', model: 'gpt-6.3-astra', messages: 6, updatedMs: now.getTime(),
        days: {
          [todayKey]: { t: 80000, b: 20000, i: 70000, c: 60000, o: 10000, m: 6, ms: { 'gpt-6.3-astra': [80000, 20000, 70000, 60000, 10000] }, h: { '14': [30000, 8000], '15': [50000, 12000] } },
          [yestKey]: { t: 20000, b: 5000, i: 18000, c: 15000, o: 2000, m: 2, ms: { 'gpt-6.3-astra': [20000, 5000, 18000, 15000, 2000] }, h: { '10': [20000, 5000] } },
        },
      },
      {
        id: 'sub-1', archived: false, subagent: true, project: 'demo', model: 'gpt-6.3-astra', messages: 2, updatedMs: now.getTime(),
        days: {
          [todayKey]: { t: 20000, b: 10000, i: 15000, c: 10000, o: 5000, m: 2, ms: { 'gpt-6.3-astra': [20000, 10000, 15000, 10000, 5000] }, h: { '15': [20000, 10000] } },
        },
      },
    ],
  });

  const walk = (node, fn) => { fn(node); for (const c of node.children || []) walk(c, fn); };
  const findAll = (root, pred) => { const out = []; walk(root, (n) => { if (pred(n)) out.push(n); }); return out; };
  const allText = (root) => findAll(root, (n) => Boolean(n.textContent)).map((n) => n.textContent).join(' ');

  const seatEl = rootWrap.children[0];
  const todayCell = findAll(seatEl, (n) => n.className === 'cp-hs-cell' && n.getAttribute('data-date') === todayKey)[0];
  assert.ok(todayCell, 'today heatmap cell must exist with data-date');
  todayCell.onclick();

  const dayCard = findAll(seatEl, (n) => n.getAttribute('data-day-drilldown') === todayKey)[0];
  assert.ok(dayCard, 'clicking heatmap cell must render daily drilldown panel');
  const hrCols = findAll(dayCard, (n) => n.className === 'cp-hs-hr-col');
  assert.equal(hrCols.length, 24, 'hourly chart must render 24 hour columns');
  const peakCol = hrCols.find((n) => n.getAttribute('data-peak') === '1');
  assert.equal(peakCol?.getAttribute('data-hour'), '15', '15:00 should be peak hour (50K main + 20K sub = 70K)');

  const cardText = allText(dayCard);
  assert.match(cardText, /最忙 15:00 · 70K/);
  assert.match(cardText, /主会话.*80K \(80%\)/);
  assert.match(cardText, /子代理.*20K \(20%\)/);

  // Prev active day jumps to yesterday
  const prevBtn = findAll(dayCard, (n) => n.getAttribute('data-day-prev') === yestKey)[0];
  assert.ok(prevBtn, 'prev active day button should target yesterday');
  prevBtn.onclick();
  assert.ok(findAll(seatEl, (n) => n.getAttribute('data-day-drilldown') === yestKey).length === 1);

  // Close button collapses drilldown
  const closeBtn = findAll(seatEl, (n) => n.getAttribute('data-day-close') === '1')[0];
  closeBtn.onclick();
  assert.equal(findAll(seatEl, (n) => n.hasAttribute('data-day-drilldown')).length, 0);
  studio.destroy();
});

test('context-vial mounts inside trailing flex container when thread composer uses single-line CSS grid', () => {
  const vialSrc = fs.readFileSync(new URL('../src/runtime/context-vial.js', import.meta.url), 'utf8');
  const convSrc = fs.readFileSync(new URL('../src/runtime/conversation.js', import.meta.url), 'utf8');
  assert.match(convSrc, /'data-composer-layout','data-composer-rows'/);
  const makeNode = (tag, { cls = '', display = 'block', attrs = {} } = {}) => {
    const map = new Map(Object.entries(attrs));
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      className: cls,
      _display: display,
      children,
      dataset: {},
      style: { setProperty() {}, removeProperty() {} },
      isConnected: true,
      clientWidth: 720,
      setAttribute(k, v) { map.set(k, String(v)); },
      getAttribute(k) { return map.get(k) ?? null; },
      removeAttribute(k) { map.delete(k); },
      append(...nodes) { for (const n of nodes) { if (!n) continue; n.parentElement = node; children.push(n); } },
      insertBefore(n, ref) {
        n.parentElement = node;
        const i = children.indexOf(ref);
        if (i >= 0) children.splice(i, 0, n);
        else children.push(n);
      },
      remove() {
        const p = node.parentElement;
        if (p) { const i = p.children.indexOf(node); if (i >= 0) p.children.splice(i, 1); }
        node.isConnected = false;
      },
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect() { return { width: 720, height: 48, left: 0, top: 0, right: 720, bottom: 48 }; },
      closest(sel) {
        if (sel.includes('data-composer-placement="thread"') && map.get('data-composer-placement') === 'thread') return node;
        return node.parentElement?.closest?.(sel) || null;
      },
      querySelector(sel) {
        for (const c of children) {
          if (sel === '[data-composer-trailing-controls]' && c.getAttribute('data-composer-trailing-controls') != null) return c;
          if (sel === '[class*="FooterActions-"]' && String(c.className).includes('FooterActions-')) return c;
          const hit = c.querySelector?.(sel);
          if (hit) return hit;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (sel === 'div' && c.tagName === 'DIV') out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
    };
    Object.defineProperty(node, 'firstChild', { get: () => children[0] || null });
    return node;
  };

  const doc = {
    documentElement: makeNode('html'),
    body: makeNode('body'),
    hidden: false,
    createElement: (tag) => makeNode(tag),
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  const win = {
    getComputedStyle: (el) => ({ display: el?._display || 'block' }),
    addEventListener() {},
    removeEventListener() {},
  };
  const ctx = vm.createContext({
    win, doc, de: doc.documentElement,
    config: { enabled: true, contextVial: true, contextWarning: 80, language: 'zh' },
    disposed: false,
    setAttr(el, k, v) { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    mode: () => 'dark',
    palette: () => 'obsidian',
    text: (zh) => zh,
    sendHost() {},
    listen() {},
    ResizeObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    vialCore: { createVialController: () => ({ update() {}, destroy() {} }) },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout, clearTimeout, Math, Date, Number, String, Array, Object, Map, Set, Boolean, RegExp, JSON,
  });
  vm.runInContext(vialSrc, ctx);
  const vial = vm.runInContext('mountContextVial()', ctx);

  // Build single-line grid thread composer (e.g. while Question/Approval card is open)
  const composer = makeNode('div', { attrs: { 'data-composer-placement': 'thread', 'data-composer-layout': 'single-line' } });
  const gridRow = makeNode('div', { display: 'grid' });
  const leading = makeNode('div');
  const input = makeNode('div');
  const trailing = makeNode('div', { display: 'contents', attrs: { 'data-composer-trailing-controls': 'true' } });
  const actions = makeNode('div', { cls: 'FooterActions-YmzKe5 flex', display: 'flex' });
  const stopBtn = makeNode('button');
  actions.append(stopBtn);
  trailing.append(actions);
  gridRow.append(leading, input, trailing);
  composer.append(gridRow);

  vial.update({ box: composer, home: false, streaming: true });
  assert.equal(gridRow.children.length, 3, 'single-line grid must keep exactly 3 grid items (+ | input | trailing)');
  assert.equal(actions.children[0].className, 'cp-pulse-bar', 'pulse bar must mount inside FooterActions before native buttons');
  assert.equal(actions.children[1], stopBtn);

  // Switching back to multiline flex row moves pulse bar back before trailing
  composer.setAttribute('data-composer-layout', 'multiline');
  gridRow._display = 'flex';
  vial.update({ box: composer, home: false, streaming: false });
  assert.equal(gridRow.children[2].className, 'cp-pulse-bar', 'multiline flex row mounts pulse bar before trailing');
  assert.equal(gridRow.children[3], trailing);

  // Quota exhaustion priority: 5h=0 + weekly>0 -> 5h 冷却中 / 5h 0%; weekly=0 -> 周额已耗尽 / 周 0%
  const future = Date.now() + 3600_000;
  vial.setTelemetry({
    rateLimits: {
      planType: 'plus',
      sampledAt: Date.now(),
      primary: { usedPercent: 100, remainingPercent: 0, windowMinutes: 300, resetsAt: future },
      secondary: { usedPercent: 23, remainingPercent: 77, windowMinutes: 10080, resetsAt: future * 2 },
    },
  });
  const pulseBar = gridRow.children[2];
  const quotaChip = pulseBar.children[0];
  assert.equal(quotaChip.children[0].textContent, '5h');
  assert.equal(quotaChip.children[1].textContent, '0%');

  vial.setTelemetry({
    rateLimits: {
      planType: 'plus',
      sampledAt: Date.now() + 1000,
      primary: { usedPercent: 100, remainingPercent: 0, windowMinutes: 300, resetsAt: future },
      secondary: { usedPercent: 100, remainingPercent: 0, windowMinutes: 10080, resetsAt: future * 2 },
    },
  });
  assert.equal(quotaChip.children[0].textContent, '周', 'weekly 0% must win over 5h 0% in inline bar');
  assert.equal(quotaChip.children[1].textContent, '0%');

  const hsSrc = fs.readFileSync(new URL('../src/runtime/home-studio.js', import.meta.url), 'utf8');
  assert.match(vialSrc, /text\('周额已耗尽', 'Weekly Depleted'\)/);
  assert.match(vialSrc, /text\('5h 冷却中', '5h Cooldown'\)/);
  assert.match(hsSrc, /text\('周额已耗尽', 'Weekly Depleted'\)/);
  assert.match(hsSrc, /text\('5h 冷却中', '5h Cooldown'\)/);
  vial.destroy();
});
