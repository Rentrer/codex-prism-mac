/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createDefaultConfig, normalizeConfig } from '../../src/config/schema.mjs';
import { compileRuntimeBundle, rigParts } from '../../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './fixture.mjs';

test('little world follows local season boundaries and dayparts, with independent overrides',()=>{
  const cfg=normalizeConfig({mascot:{season:'unknown',daypart:'later',winter:true}});
  assert.deepEqual([cfg.mascot.season,cfg.mascot.daypart,cfg.mascot.snow],['auto','auto',true]);
  const src=fs.readFileSync(new URL('../../src/runtime/optics/pet-world.js',import.meta.url),'utf8');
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
  const files=['winter','rig','pet-world'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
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

test('seasonal weather modes persist independently of winter wardrobe and legacy snow',()=>{
  for(const weather of ['sakura','leaves']){
    const cfg=normalizeConfig({mascot:{winter:true,snow:true,weather}});
    assert.equal(cfg.mascot.weather,weather);
    assert.equal(cfg.mascot.snow,false);
    assert.equal(normalizeConfig(cfg).mascot.weather,weather);
  }
});

test('seasonal weather reactions have distinct moving props and palette-safe frames for every pet',()=>{
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
  const art=vm.runInNewContext(files.join('\n')+'\nmascotRig.mascotArt',{window:{},performance});
  for(const kind of ['cat','clawd','dragon','whale']){
    const clips=new Set();
    for(const weather of ['sakura','leaves','snow','rain','fireflies']){
      const frames=new Set();
      for(let clipTick=0;clipTick<18;clipTick+=0.5){
        const layers=art.buildClipLayers(kind,'weather',0,{clipTick,weather,winter:true});
        assert.ok(layers.every(layer=>Number.isInteger(layer.ox) && Number.isInteger(layer.oy)),kind+' '+weather+' '+clipTick);
        for(const layer of layers) for(const row of layer.rows) for(const ch of row)
          if(ch!=='.' && ch!==' ')assert.ok(art.PALETTES[kind][ch],kind+' '+weather+' '+ch);
        frames.add(JSON.stringify(layers));
      }
      assert.ok(frames.size>=6,kind+' '+weather);
      clips.add([...frames].join('|'));
    }
    assert.equal(clips.size,5,kind);
  }
});

test('stroll poses face the route, plant feet on stop and animate by distance under winter outfits',()=>{
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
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

function companionArt(){
  return vm.runInNewContext(runtimeParts(['optics/winter.js',...rigParts])+'\nmascotRig.mascotArt',{window:{},performance});
}

test('petting follows the last stroke, settles and keeps an independent clip clock',()=>{
  const art=companionArt();
  for(const kind of ['cat','clawd','dragon','whale']){
    const frame=(clipTick,clipParam=1,globalTick=0)=>art.buildClipLayers(kind,'pet',globalTick,{clipTick,clipParam,sym:'heart'});
    assert.notDeepEqual(frame(0,-1),frame(0,1),kind);
    assert.deepEqual(frame(3),frame(3,1,87),kind);
    assert.deepEqual(frame(10),frame(12),kind);
    assert.ok(frame(9).at(-1).oy<frame(0).at(-1).oy,kind+' heart rises');
    const frames=Array.from({length:11},(_,t)=>JSON.stringify(frame(t)));
    assert.ok(new Set(frames).size>=6,kind+' has more than a two-frame cheer');
  }
});

test('single breaths build up and shed sparks or falling water before settling, even in short clips',()=>{
  const art=companionArt(), props=art.PROPS;
  for(const [kind,pose,tip,trail] of [['dragon','dragonFlame',props.dragonFlame2,props.embers],
    ['whale','whaleSpout',props.whaleSpout2,props.spoutDrop]]){
    for(const clipTicks of [12,14,20,22,24]){
      const frames=Array.from({length:clipTicks},(_,clipTick)=>art.buildClipLayers(kind,pose,0,{clipTick,clipTicks,winter:true}));
      const at=(f,prop)=>f.find(l=>l.rows===prop.rows);
      const peak=frames.findIndex(f=>at(f,tip));
      assert.ok(peak>0 && peak<clipTicks-3,pose+' reaches a peak');
      const end=frames.map(f=>at(f,trail)).filter(Boolean);
      assert.ok(end.length>=3);
      assert.ok(kind==='whale'?end.at(-1).oy>end[0].oy:end.at(-1).oy<end[0].oy);
      assert.ok(!at(frames.at(-1),tip) && !at(frames.at(-1),trail));
      const plain=art.buildClipLayers(kind,pose,0,{clipTick:0,clipTicks});
      const hat=frames[0].find(l=>!plain.includes(l) && l.oy<1);
      assert.ok(hat && frames.every(f=>f.some(l=>l.rows===hat.rows)),kind+' keeps headwear');
      if(kind==='whale')assert.ok(at(frames[peak],tip).oy+tip.rows.length<=hat.oy);
    }
  }
});

test('the crab blows one bubble, follows it up, flinches at the pop and settles',()=>{
  const art=companionArt(), props=art.PROPS;
  const frame=(clipTick,extra={})=>art.buildClipLayers('clawd','crabBubble',0,{clipTick,sym:'spark',...extra});
  const bubbleRows=[props.bubbleSeed,props.bubbleBud,props.bubbleRing,props.bubblePearl,props.bubblePop,props.bubbleMist].map(p=>p.rows);
  const bubble=layers=>layers.find(l=>bubbleRows.includes(l.rows));
  const bubbles=Array.from({length:18},(_,t)=>bubble(frame(t)));
  assert.deepEqual(bubbles.filter(Boolean).map(l=>l.rows.length),[3,4,5,7,7,7,7,7,7,7,8]);
  for(let t=7;t<12;t++)assert.ok(bubbles[t].oy<bubbles[t-1].oy);
  assert.equal(bubbles[12].rows,props.bubblePop.rows);
  assert.equal(bubbles[13].rows,props.bubbleMist.rows);
  assert.ok(frame(13)[2].oy>frame(12)[2].oy);
  assert.deepEqual(frame(17),art.buildClipLayers('clawd','idle',0));
  assert.deepEqual(frame(17),frame(32));
  for(const crystal of [false,true])for(let t=3;t<=13;t++){
    const layers=frame(t,{winter:true,crystal});
    const orb=bubble(layers);
    const hat=layers.find(l=>l.rows.some(row=>row.includes('RR')) && l.oy<1);
    assert.ok(hat);
    for(const part of layers){
      part.rows.forEach((row,y)=>[...row].forEach((ch,x)=>{
        if(ch!=='o' && (part!==hat || ch==='.'))return;
        const pixel=orb.rows[part.oy+y-orb.oy]?.[part.ox+x-orb.ox];
        assert.ok(!pixel || pixel==='.', 'bubble clears eyes, mouth and hat at '+t);
      }));
    }
  }
});

test('crab touch, greetings and idle actions keep both claws at the sides',()=>{
  const art=companionArt();
  const resting=art.buildClipLayers('clawd','idle',0).slice(4,6);
  for(const pose of ['idle','crabBubble','pet','wave','chatGreet','salute','happy','jiggle','wow','stretch','yawn','rickroll']){
    for(let t=0;t<18;t++){
      const layers=art.buildClipLayers('clawd',pose,t,{clawSnap:t%2?'L':'R',clipParam:t%3-1});
      for(const claw of resting){
        assert.ok(layers.some(l=>l.ox===claw.ox && l.oy>=claw.oy && l.rows===claw.rows),pose+' at '+t);
      }
    }
  }
});

test('petting the crab brings a blush and keeps the heart above its winter hat',()=>{
  const art=companionArt();
  const frame=(clipParam,t=6,winter=false)=>art.buildClipLayers('clawd','pet',0,{clipTick:t,clipParam,winter,sym:'heart'});
  for(const side of [-1,0,1]){
    const blush=layers=>layers.some(l=>l.rows.some(row=>row.includes('pp')));
    assert.ok(blush(frame(side)));
    assert.ok(!blush(frame(side,10)));
  }
  for(let tick=0;tick<11;tick++){
    const warm=frame(0,tick,true),heart=warm.at(-1);
    assert.ok(heart.oy+heart.rows.length<Math.min(...warm.slice(0,-1).map(l=>l.oy)));
  }
});

test('touch and work clips stay on the pixel grid, reuse layers and hold still with reduced motion',()=>{
  const art=companionArt();
  for(const [kind,special] of [['cat','groom'],['clawd','crabBubble'],['dragon','dragonFlame'],['whale','whaleSpout']]){
    for(const pose of ['pet','write',special]){
      const frame=(t,reduced)=>art.buildClipLayers(kind,pose,t,{winter:true,reduced});
      const still=frame(0,true);
      for(let t=0;t<18;t++){
        assert.deepEqual(frame(t,true),still,kind+' '+pose);
        const layers=frame(t,false), again=frame(t,false);
        for(const [i,part] of layers.entries()){
          assert.equal(again[i],part);
          assert.ok(Number.isInteger(part.ox) && Number.isInteger(part.oy));
          assert.ok(part.ox>=-8 && part.oy>=-17 && part.oy+part.rows.length<=11,kind+' '+pose);
          for(const row of part.rows){
            assert.ok(part.ox+row.length<=24);
            for(const ch of row)if(ch!=='.' && ch!==' ')assert.ok(art.PALETTES[kind][ch],kind+' '+pose+' '+ch);
          }
        }
      }
    }
  }
});

test('the quill touches the page, leaves ink and lifts before the next stroke',()=>{
  const art=companionArt();
  const line=[art.PROPS.sheetBlank,art.PROPS.sheet,art.PROPS.sheetFull];
  for(const kind of ['cat','clawd','dragon','whale']){
    const ink=[], contacts=[];
    for(let i=0;i<10;i++){
      const layers=art.buildClipLayers(kind,'write',i);
      const sheet=layers.find(l=>line.includes(l));
      const pen=layers.find(l=>l.rows===art.PROPS.quill1.rows);
      const tip=pen.oy+pen.rows.length-1;
      assert.ok(tip<=sheet.oy && pen.ox>=sheet.ox && pen.ox<sheet.ox+sheet.rows[0].length);
      if(tip===sheet.oy)contacts.push(pen.ox);
      ink.push(line.indexOf(sheet));
    }
    assert.deepEqual([...new Set(ink)],[0,1,2]);
    assert.ok(new Set(contacts).size>=3 && contacts.at(-1)>contacts[0]);
  }
});

test('workbench tools animate on every species and remain distinct under winter outfits',()=>{
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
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
  const files=['winter','rig'].map(f=>f==='rig'?runtimeParts(rigParts):fs.readFileSync(new URL('../../src/runtime/optics/'+f+'.js',import.meta.url),'utf8'));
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
  const src=fs.readFileSync(new URL('../../src/runtime/optics/snow-scene.js',import.meta.url),'utf8');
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

  let widthReads=0;
  Object.defineProperty(scene.canvas,'clientWidth',{get(){widthReads++;return 736;}});
  scene.setPaused(true);
  assert.equal(scene.getStats().active,false);
  assert.equal(rafs.size,0);
  scene.setPaused(false);
  assert.equal(scene.getStats().active,true);
  assert.equal(widthReads,0,'resuming on input must not measure canvas layout');

  scene.update({moving:false});
  assert.equal(scene.getStats().active,false);
  assert.equal(scene.getStats().particles,0);
  assert.equal(rafs.size,0);

  scene.destroy();
  assert.equal(scene.canvas.isConnected,false);
  assert.equal(host.children.length,1);
});

test('atmosphere weather links with Little World seasons/dayparts and supports rain, fireflies & legacy snow migration', () => {
  // 1. Schema migration & backwards compatibility
  assert.equal(normalizeConfig({}).mascot.weather, 'off');
  assert.equal(normalizeConfig({ mascot: { snow: true } }).mascot.weather, 'snow');
  assert.equal(normalizeConfig({ mascot: { winter: true } }).mascot.weather, 'snow');
  assert.equal(normalizeConfig({ mascot: { winter: true, snow: false } }).mascot.weather, 'off');
  assert.equal(normalizeConfig({ mascot: { weather: 'auto' } }).mascot.weather, 'auto');
  assert.equal(normalizeConfig({ mascot: { weather: 'rain' } }).mascot.snow, false);
  assert.equal(normalizeConfig({ mascot: { weather: 'fireflies' } }).mascot.weather, 'fireflies');
  assert.equal(normalizeConfig({ mascot: { weather: 'snow' } }).mascot.snow, true);
  assert.equal(normalizeConfig({ mascot: { weather: 'bogus' } }).mascot.weather, 'off');

  // 2. Little World weather mapping
  const worldSrc = fs.readFileSync(new URL('../../src/runtime/optics/pet-world.js', import.meta.url), 'utf8');
  const world = vm.runInNewContext(worldSrc + '\npetWorld', {});
  assert.equal(world.weather(null), 'off');
  assert.equal(world.weather({ season: 'winter', period: 'noon' }), 'snow');
  assert.equal(world.weather({ season: 'winter', period: 'night' }), 'snow');
  assert.equal(world.weather({ season: 'spring', period: 'morning' }), 'sakura');
  assert.equal(world.weather({ season: 'summer', period: 'afternoon' }), 'rain');
  assert.equal(world.weather({ season: 'autumn', period: 'noon' }), 'leaves');
  assert.equal(world.weather({ season: 'spring', period: 'dusk' }), 'fireflies');
  assert.equal(world.weather({ season: 'summer', period: 'night' }), 'fireflies');
  assert.equal(world.weather({ season: 'autumn', period: 'night' }), 'fireflies');

  // 3. Multi-weather canvas engine (snow -> rain -> fireflies)
  const src = fs.readFileSync(new URL('../../src/runtime/optics/snow-scene.js', import.meta.url), 'utf8');
  let rafId = 0;
  const rafs = new Map();
  const fakeCtx = {
    globalAlpha: 1, lineWidth: 1, fillStyle: '', strokeStyle: '',
    setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, bezierCurveTo() {},
    quadraticCurveTo() {}, closePath() {}, arc() {}, fill() {}, stroke() {}, drawImage() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
  const makeNode = (tag, id = '') => ({
    tag, id, className: '', attrs: {}, children: [], isConnected: true, clientWidth: 640,
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getContext() { return fakeCtx; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 640, height: 224 }; },
    querySelector() { return null; },
    insertBefore(el) { this.children.push(el); el.parent = this; },
    append(el) { this.children.push(el); el.parent = this; },
    remove() { this.isConnected = false; },
  });
  const win = {
    devicePixelRatio: 2,
    getComputedStyle() { return { borderTopLeftRadius: '18px' }; },
    requestAnimationFrame(fn) { const id = ++rafId; rafs.set(id, fn); return id; },
    cancelAnimationFrame(id) { rafs.delete(id); },
  };
  const doc = { createElement: (tag) => makeNode(tag) };
  const core = vm.runInNewContext(src + '\nsnowSceneCore', { window: win, document: doc, performance });
  const host = makeNode('div');
  const composer = makeNode('div');
  const scene = core.createSnowScene(host, composer, { win, doc, moving: true, dark: true, paused: false, weather: 'rain' });
  assert.equal(scene.canvas.attrs['data-weather'], 'rain');
  assert.equal(scene.getStats().weather, 'rain');
  assert.equal(scene.getStats().drops, 10);
  scene.onType(180, true);
  assert.ok(scene.getStats().particles >= 4);

  scene.update({ weather: 'fireflies', dark: false });
  assert.equal(scene.canvas.attrs['data-weather'], 'fireflies');
  assert.equal(scene.getStats().weather, 'fireflies');
  assert.equal(scene.getStats().fireflies, 9);
  assert.equal(scene.getStats().particles, 0, 'switching weather clears old reaction pool');
  scene.onBurst();
  assert.ok(scene.getStats().particles >= 5);

  for(const weather of ['sakura','leaves']){
    scene.update({weather});
    assert.equal(scene.getStats().particles,0);
    scene.onType(220,true);
    assert.ok(scene.getStats().particles>0);
    for(let i=0;i<30;i++)scene.onBurst();
    assert.equal(scene.getStats().particles,128);
    scene.setPaused(true);
    assert.equal(scene.getStats().active,false);
    scene.setPaused(false);
  }
  scene.update({ moving: false });
  assert.equal(scene.getStats().active, false);
  assert.equal(scene.getStats().particles, 0);
  scene.destroy();

  // One second of vsyncs. Extra input must not start a second loop.
  const pacing=fs.readFileSync(new URL('../../src/runtime/scheduling.js',import.meta.url),'utf8');
  for(const hz of [60,120]){
    const pacer=vm.runInNewContext(pacing+'\ncreateFramePacer()',{config:{highRefresh:true,adaptiveFps:true},motion:()=>'ultra'});
    const paints=[];
    let index=0;
    fakeCtx.clearRect=()=>paints.push(index);
    const sky=core.createSnowScene(host,composer,{win,doc,weather:'leaves',frameGap:now=>pacer.gap(now,'sky')});
    paints.length=0;
    for(;index<hz;index++){
      if(index===8)sky.onType(220,true);
      assert.equal(rafs.size,1);
      const [[id,frame]]=rafs;
      rafs.delete(id);
      frame(index*1000/hz);
    }
    assert.equal(pacer.stats().hz,hz);
    assert.deepEqual(paints,Array.from({length:60},(_,i)=>i*hz/60));
    sky.setPaused(true);
    assert.equal(rafs.size,0);
    sky.update({moving:false});
    const count=paints.length;
    sky.update({moving:false});
    assert.equal(paints.length,count);
    sky.destroy();
  }
});

test('mascot hop transition rules and compiled bundle include all four physics states and battery guard', () => {
  const css = fs.readFileSync(new URL('../../src/runtime/theme-styles.css', import.meta.url), 'utf8');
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

test('PR #469 + #471: mascot mount suppresses initial transition from x=0 and clears right-corner habitat prop while preserving manual drag', () => {
  const winterSrc = fs.readFileSync(new URL('../../src/runtime/optics/winter.js', import.meta.url), 'utf8');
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

test('mascot companion reuses stage and rig across switches, parks for 500ms, preserves pop-in and disposes after timeout or disable', () => {
  const companionSrc = fs.readFileSync(new URL('../../src/runtime/mascot-companion.js', import.meta.url), 'utf8');
  const timers = new Map();
  let nextTimer = 1, nextRaf = 1;
  const rafs = new Map();
  const makeNode = (tag, rect = { left: 0, top: 0, width: 720, height: 84 }) => {
    const attrs = new Map(), styles = new Map();
    const node = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      dataset: {},
      children: [],
      parentElement: null,
      isConnected: false,
      rect,
      style: {
        setProperty(k, v) { styles.set(k, String(v)); },
        removeProperty(k) { styles.delete(k); },
        getPropertyValue(k) { return styles.get(k) || ''; },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'data-cp-hop') this.dataset.cpHop = String(v); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); if (k === 'data-cp-hop') delete this.dataset.cpHop; },
      append(...els) {
        for (const el of els) {
          if (el.parentElement) el.parentElement.children = el.parentElement.children.filter((c) => c !== el);
          el.parentElement = node;
          el.isConnected = node.isConnected;
          node.children.push(el);
        }
      },
      remove() {
        if (node.parentElement) {
          node.parentElement.children = node.parentElement.children.filter((c) => c !== node);
          node.parentElement = null;
        }
        node.isConnected = false;
      },
      cloneNode() {
        const c = makeNode(tag, rect);
        c.id = node.id;
        c.className = node.className;
        return c;
      },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { ...node.rect, right: node.rect.left + node.rect.width, bottom: node.rect.top + node.rect.height }; },
      get offsetWidth() { return node.rect.width; },
    };
    return node;
  };

  const doc = {
    hidden: false,
    hasFocus: () => true,
    createElement: (tag) => makeNode(tag),
    addEventListener() {},
    removeEventListener() {},
  };
  const de = makeNode('html');
  de.isConnected = true;
  const events = [];
  let mountCount = 0, worldMounts = 0, worldDestroys = 0;
  const mockRig = {
    encodeMascotSpec: (r) => JSON.stringify(r),
    mountDualMascotStage(stageEl) {
      mountCount += 1;
      const inst = {
        id: mountCount,
        stageEl,
        parked: false,
        disposed: false,
        setState() { events.push(`setState:${inst.id}`); },
        setHabitatPreview() {},
        setQuiet() {},
        scrollHold() {},
        rest() {},
        notify() {},
        setRimLight() {},
        triggerDemo(k) { events.push(`demo:${k}`); },
        park(on = true) { inst.parked = !!on; events.push(`park:${inst.id}:${!!on}`); },
        resume() { inst.parked = false; events.push(`resume:${inst.id}`); },
        dispose() { inst.disposed = true; events.push(`dispose:${inst.id}`); },
      };
      return inst;
    },
  };
  const cfg = normalizeConfig({
    enabled: true,
    motionLevel: 'ultra',
    mascot: { enabled: true, group: 'pair', season: 'spring', weather: 'off', snow: false },
  });
  const ctx = vm.createContext({
    win: { innerWidth: 1200, addEventListener() {}, removeEventListener() {} },
    doc,
    de,
    config: cfg,
    dock: null,
    effects: { scheduleScan() {} },
    disposed: false,
    editorSel: '[contenteditable]',
    composerSel: '[data-composer-surface-variant]',
    moving: () => true,
    perfActive: () => false,
    mode: () => 'dark',
    spectrum: () => 'violet',
    inactiveSurface: () => false,
    setAttr: (el, k, v) => (v == null ? el.removeAttribute(k) : el.setAttribute(k, v)),
    listen: () => {},
    getComputedStyle: () => ({ position: 'static' }),
    createFramePacer: () => ({ gap: () => 16 }),
    mascotRig: mockRig,
    petWorld: {
      resolve: () => ({ season: 'spring', period: 'noon', next: Date.now() + 3600000 }),
      weather: () => 'sakura',
      routine: () => null,
      mount() {
        worldMounts += 1;
        return { update() {}, sync() {}, current: () => ({ season: 'spring', period: 'noon' }), destroy() { worldDestroys += 1; } };
      },
    },
    snowSceneCore: { supports: () => false },
    bondCore: { readSnapshot: () => null },
    performance,
    setTimeout(fn, ms) { const id = nextTimer++; timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(fn) { const id = nextRaf++; rafs.set(id, fn); return id; },
    cancelAnimationFrame(id) { rafs.delete(id); },
    Math, Number, String, Boolean, Date, RegExp, JSON, Object, Array, Set, Map,
  });
  const flushRafs = () => {
    for (let i = 0; i < 4 && rafs.size; i++) {
      const batch = [...rafs.entries()];
      rafs.clear();
      for (const [, fn] of batch) fn();
    }
  };
  const flushTimersByMs = (ms) => {
    for (const [id, t] of [...timers.entries()]) {
      if (t.ms === ms) { timers.delete(id); t.fn(); }
    }
  };

  vm.runInContext(companionSrc, ctx);
  const mascot = vm.runInContext('mountMascotCompanion()', ctx);

  const anchorA = makeNode('div', { left: 100, top: 400, width: 700, height: 84 });
  anchorA.isConnected = true;
  const composerA = makeNode('div', { left: 100, top: 400, width: 700, height: 84 });
  anchorA.append(composerA);

  const anchorB = makeNode('div', { left: 260, top: 400, width: 700, height: 84 });
  anchorB.isConnected = true;
  const composerB = makeNode('div', { left: 260, top: 400, width: 700, height: 84 });
  anchorB.append(composerB);

  const anchorC = makeNode('div', { left: 180, top: 400, width: 700, height: 84 });
  anchorC.isConnected = true;
  const composerC = makeNode('div', { left: 180, top: 400, width: 700, height: 84 });
  anchorC.append(composerC);

  // Initial mount (deferred 1 rAF by firstStage)
  mascot.apply(composerA, 'idle', '', false);
  flushRafs();
  assert.equal(mountCount, 1);
  assert.equal(worldMounts, 1);
  const stageEl = anchorA.children.find((c) => c.id === 'codex-prism-mascot-host');
  assert.ok(stageEl);
  assert.equal(anchorA.hasAttribute('data-cp-stage-parent'), true);

  // 1) Direct switch anchorA -> anchorB reuses the exact stage + rig + world and keeps dive-out / pop-in
  mascot.apply(composerB, 'idle', '', false);
  assert.equal(mountCount, 1, 'direct pane switch must reuse rig');
  assert.equal(worldMounts, 1, 'direct pane switch must reuse pet world');
  assert.equal(worldDestroys, 0);
  assert.equal(stageEl.parentElement, anchorB);
  assert.equal(anchorA.hasAttribute('data-cp-stage-parent'), false);
  assert.equal(anchorB.hasAttribute('data-cp-stage-parent'), true);
  assert.ok(anchorA.children.some((c) => c.getAttribute('data-cp-hop') === 'dive-out'), 'dive-out ghost spawned on previous anchor');
  assert.ok(events.includes('resume:1'));
  flushRafs();
  assert.equal(stageEl.getAttribute('data-cp-hop'), 'pop-in', 'pop-in transition triggered on reused stage');

  // 2) Transient detach (!target) parks rig & detaches stage without disposing, and blocks play/preview while parked
  events.length = 0;
  mascot.apply(null, 'idle', '', false);
  assert.equal(stageEl.parentElement, null);
  assert.equal(anchorB.hasAttribute('data-cp-stage-parent'), false);
  assert.deepEqual(events, ['park:1:true']);
  assert.equal(mascot.play('wave'), false, 'play returns false while parked');
  assert.equal(mascot.previewTask('done'), false, 'previewTask returns false while parked');

  // Re-attach within 500ms to anchorC resumes the same rig BEFORE setState and triggers pop-in
  events.length = 0;
  mascot.apply(composerC, 'idle', '', false);
  assert.equal(mountCount, 1, 're-attach within 500ms must reuse parked rig');
  assert.equal(stageEl.parentElement, anchorC);
  assert.ok(events.indexOf('resume:1') !== -1 && events.indexOf('resume:1') < events.indexOf('setState:1'), 'resume must run before setState');
  assert.equal(mascot.play('wave'), true, 'play works again after resume');
  flushRafs();
  assert.equal(stageEl.getAttribute('data-cp-hop'), 'pop-in');

  // 3) Sustained detach > 500ms disposes rig and pet world
  events.length = 0;
  mascot.apply(null, 'idle', '', false);
  assert.ok(events.includes('park:1:true'));
  assert.ok(!events.includes('dispose:1'));
  flushTimersByMs(500);
  assert.ok(events.includes('dispose:1'), 'rig disposed after 500ms park timeout');
  assert.equal(worldDestroys, 1, 'pet world destroyed after 500ms park timeout');

  // 4) Explicit disable while parked disposes immediately without waiting 500ms
  mascot.apply(composerA, 'idle', '', false);
  assert.equal(mountCount, 2);
  events.length = 0;
  mascot.apply(null, 'idle', '', false);
  assert.ok(events.includes('park:2:true'));
  cfg.mascot.enabled = false;
  mascot.apply(null, 'idle', '', false);
  assert.ok(events.includes('dispose:2'), 'disabling mascot disposes parked rig immediately');
});

test('mascot rig park() clears drags/sbYield and reclaims VRAM, while resume() restores canvases even when window is blurred', () => {
  const winterSrc = fs.readFileSync(new URL('../../src/runtime/optics/winter.js', import.meta.url), 'utf8');
  const rigSrc = runtimeParts(rigParts);
  const makeNode = (tag) => {
    const attrs = new Map(), children = [];
    const node = {
      tagName: tag.toUpperCase(), clientWidth: 720, width: 96, height: 84, className: '',
      dataset: {}, style: {}, children, isConnected: true,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(c) { c.parentNode = node; children.push(c); return c; },
      removeChild(c) { const i = children.indexOf(c); if (i >= 0) children.splice(i, 1); c.parentNode = null; return c; },
      remove() { node.isConnected = false; node.parentNode?.removeChild?.(node); },
      contains(target) { return target === node || children.some((c) => c.contains?.(target)); },
      addEventListener() {}, removeEventListener() {},
      getBoundingClientRect() { return { left: 0, top: 0, width: 720, height: 84, right: 720, bottom: 84 }; },
      getContext() {
        return {
          imageSmoothingEnabled: false, fillStyle: '',
          setTransform() {}, clearRect() {}, fillRect() {},
          save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
          beginPath() {}, rect() {}, clip() {},
        };
      },
      get offsetWidth() { return 96; },
    };
    return node;
  };
  const doc = {
    documentElement: makeNode('html'), body: makeNode('body'), head: makeNode('head'),
    hidden: false, createElement: (t) => makeNode(t), getElementById: () => null,
    addEventListener() {}, removeEventListener() {},
  };
  const host = makeNode('div');
  host.ownerDocument = doc;
  doc.body.appendChild(host);
  const winListeners = new Map();
  const mockWin = {
    document: doc, devicePixelRatio: 1,
    addEventListener(t, fn) { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener(t, fn) { winListeners.get(t)?.delete(fn); },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    performance: { now: () => 1000 },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  const ctx = vm.createContext({
    window: mockWin, document: doc, performance: mockWin.performance,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: mockWin.requestAnimationFrame, cancelAnimationFrame: mockWin.cancelAnimationFrame,
    bondCore: { createStore: () => ({ record() {}, state: () => null, flush: () => false, dispose() {} }) },
    Map, Set, WeakMap, WeakSet, Array, Object, Math, Number, String, Boolean, Date, RegExp, JSON, encodeURIComponent,
  });
  vm.runInContext(winterSrc + '\n' + rigSrc, ctx);
  const rig = vm.runInContext('mascotRig', ctx);
  const stage = rig.mountDualMascotStage(host, { mascot: 'dual', camp: 'claude', reducedMotion: false, window: mockWin });
  try {
    // Stack cat onto clawd before parking
    assert.equal(stage.stackOnto('cat', 'clawd'), true);
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'cat').stackedOn, 'clawd');
    // Simulate blurred window + park
    for (const fn of winListeners.get('blur') || []) fn();
    stage.park(true);
    const parkedSnap = stage.getLayoutSnapshot();
    assert.equal(parkedSnap.perf.vramReclaimed, true);
    assert.equal(parkedSnap.perf.timerPaused, true);
    // Resume while window is still blurred -> canvases must still redraw and stack must remain intact
    stage.resume();
    const resumedSnap = stage.getLayoutSnapshot();
    assert.equal(resumedSnap.perf.vramReclaimed, false, 'resume must restore reclaimed VRAM canvases even while blurred');
    assert.equal(resumedSnap.actors.find((a) => a.id === 'cat').stackedOn, 'clawd', 'stack preserved across park/resume');
  } finally {
    stage.dispose();
  }
});

test('snow-scene trims non-snow canvas height to 134px, supports retarget() and detach(), and mascot companion reuses it across switches', () => {
  const snowSrc = fs.readFileSync(new URL('../../src/runtime/optics/snow-scene.js', import.meta.url), 'utf8');
  const fakeCtx = {
    globalAlpha: 1, lineWidth: 1, fillStyle: '', strokeStyle: '',
    setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, closePath() {}, arc() {}, fill() {}, stroke() {}, drawImage() {},
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
  let canvasCreates = 0;
  const makeNode = (tag, id = '') => {
    const node = {
      tag, id, className: '', attrs: {}, dataset: {}, children: [], isConnected: true, clientWidth: 720,
      parentElement: null, nextSibling: null,
      setAttribute(k, v) { this.attrs[k] = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      getContext() { return fakeCtx; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 720, height: this.height || 134 }; },
      querySelector(sel) { return this.children.find((c) => '#' + c.id === sel) || null; },
      insertBefore(el, ref) {
        if (el.parentElement) el.parentElement.children = el.parentElement.children.filter((c) => c !== el);
        const i = this.children.indexOf(ref);
        if (i >= 0) this.children.splice(i, 0, el);
        else this.children.push(el);
        el.parentElement = this; el.isConnected = this.isConnected;
      },
      append(el) {
        if (el.parentElement) el.parentElement.children = el.parentElement.children.filter((c) => c !== el);
        this.children.push(el);
        el.parentElement = this; el.isConnected = this.isConnected;
      },
      remove() {
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
        this.parentElement = null; this.isConnected = false;
      },
    };
    return node;
  };
  const win = {
    devicePixelRatio: 1,
    getComputedStyle: () => ({ borderTopLeftRadius: '18px' }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  const doc = {
    createElement(tag) { if (tag === 'canvas') canvasCreates += 1; return makeNode(tag); },
  };
  const core = vm.runInNewContext(snowSrc + '\nsnowSceneCore', { window: win, document: doc, performance });
  const hostA = makeNode('div', 'hostA');
  const hostB = makeNode('div', 'hostB');
  const compA = makeNode('div', 'compA');
  const compB = makeNode('div', 'compB');

  // Non-snow weather uses 134px (SKY_H + 2), not 224px
  const scene = core.createSnowScene(hostA, compA, { win, doc, moving: true, dark: true, paused: false, weather: 'rain' });
  assert.equal(scene.canvas.height, core.SKY_H + 2, 'rain canvas trims height to SKY_H + 2');
  assert.equal(scene.getStats().height, 134);
  const createdAfterInit = canvasCreates;

  // Switching to snow grows backing store to full CANVAS_H (224px); switching back to sakura trims to 134px
  scene.update({ weather: 'snow' });
  assert.equal(scene.canvas.height, core.CANVAS_H, 'snow expands to full 224px');
  scene.update({ weather: 'sakura' });
  assert.equal(scene.canvas.height, core.SKY_H + 2, 'sakura trims back to 134px');

  // retarget() moves the exact same canvas without creating new canvases or rebaking sprites
  scene.retarget(hostB, compB);
  assert.equal(scene.canvas.parentElement, hostB);
  assert.equal(canvasCreates, createdAfterInit, 'retarget must not recreate canvas or sprites');

  // detach() pauses and removes canvas, then retarget() restores it
  scene.detach();
  assert.equal(scene.canvas.parentElement, null);
  assert.equal(scene.getStats().paused, true);
  scene.retarget(hostA, compA);
  scene.update({ paused: false });
  assert.equal(scene.canvas.parentElement, hostA);
  assert.equal(scene.getStats().paused, false);
  scene.destroy();
});
