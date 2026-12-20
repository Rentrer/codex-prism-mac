/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createDefaultConfig, normalizeConfig, SCENES } from '../../src/config/schema.mjs';
import { compileRuntimeBundle, rigParts, conversationParts } from '../../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './fixture.mjs';

test('smooth caret prioritizes the measured height on first paint and font changes',()=>{
  const writes=[];
  const host={querySelector:()=>mark};
  const mark={parentElement:host,style:{setProperty:(...args)=>writes.push(args)},
    getAttribute:key=>mark[key]};
  const core=vm.runInNewContext(runtimeParts(['optics/caret.js'])+'\ncaretCore',{window:{},document:{}});
  const controller=core.createSmoothCaretController({
    isDestroyed:()=>false,isEnabled:()=>true,runGuardedMut:fn=>fn(),
    setAttrIfChanged:(node,key,value)=>{node[key]=value;},
  });
  const ed={}, origin={left:0,top:0};
  for(const height of [14,16,16]){
    const pos={...origin,collapsed:true,height};
    controller.applyMutations([[ed,host,true,pos,origin,0,0,0,0,true,false,null]],false);
  }
  assert.deepEqual(writes,[['height','14px','important'],['height','16px','important']]);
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

test('display pacing tracks high refresh signals, sheds work under load and recovers',()=>{
  const src=fs.readFileSync(new URL('../../src/runtime/scheduling.js',import.meta.url),'utf8');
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

test('built-in landscape scenes cache large plates across switches without pixel readback stalls',()=>{
  const src=fs.readFileSync(new URL('../../src/runtime/scenes.js',import.meta.url),'utf8');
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
  const src=fs.readFileSync(new URL('../../src/runtime/optics/conv-aura.js',import.meta.url),'utf8');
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

test('scroll settle waits for two steady frames and reading clock ignores idle sidebar pointer sweeps',()=>{
  const src=fs.readFileSync(new URL('../../src/runtime/scheduling.js',import.meta.url),'utf8');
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

test('battery power guard transiently enables saving on discharge and restores on charge without touching config', async () => {
  const src = fs.readFileSync(new URL('../../src/runtime/battery-guard.js', import.meta.url), 'utf8');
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

  const themeCss = fs.readFileSync(new URL('../../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  assert.ok(themeCss.includes('.cp-atmosphere[data-home="1"] .cp-horizon'));
  assert.ok(themeCss.includes('height:100%'));

  const convSrc = runtimeParts(conversationParts);
  for (const sym of ['waves.skimmer', 'triggerTideSwell', 'triggerLiftoffBurst', 'updateCalmZones', 'setCalmZones']) {
    assert.ok(convSrc.includes(sym), `missing Home atmosphere hook: ${sym}`);
  }

  const hsCss = fs.readFileSync(new URL('../../src/runtime/home-studio.css', import.meta.url), 'utf8');
  assert.ok(hsCss.includes('.cp-hs-exp-btn { order: 2; margin-left: auto; }'));
});

test('MP4 thumbnail retries midpoint when opening frame is black, and macOS pointer/backdrop/badge polish is wired', async () => {
  const wpSrc = fs.readFileSync(new URL('../../src/runtime/wallpaper-engine.js', import.meta.url), 'utf8');
  const rigSrc = runtimeParts(rigParts);
  const convSrc = runtimeParts(conversationParts);
  const entrySrc = fs.readFileSync(new URL('../../src/runtime/runtime-entry.js', import.meta.url), 'utf8');
  const themeCss = fs.readFileSync(new URL('../../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  const dockJs = fs.readFileSync(new URL('../../src/runtime/prism-dock.js', import.meta.url), 'utf8');
  const dockCss = fs.readFileSync(new URL('../../src/runtime/dock.css', import.meta.url), 'utf8');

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

test('cross-polarity diffs-container and search-panel lock color-scheme, tokens, shadow sheet and cleanup', () => {
  const themeCss = fs.readFileSync(new URL('../../src/runtime/theme-styles.css', import.meta.url), 'utf8');
  const entrySrc = fs.readFileSync(new URL('../../src/runtime/runtime-entry.js', import.meta.url), 'utf8');
  const obsSrc = fs.readFileSync(new URL('../../src/runtime/conversation/observer.js', import.meta.url), 'utf8');

  assert.match(themeCss, /html\[data-codex-prism-enabled="1"\]\[data-codex-prism-theme="dark"\]:not\(\[data-codex-prism-skin="host"\]\) :is\(diffs-container,\[data-search-panel\],\[data-theme="light"\]\)\s*\{\s*color-scheme:dark!important;/);
  assert.match(themeCss, /html\[data-codex-prism-enabled="1"\]\[data-codex-prism-theme="light"\]:not\(\[data-codex-prism-skin="host"\]\) :is\(diffs-container,\[data-search-panel\],\[data-theme="dark"\]\)\s*\{\s*color-scheme:light!important;/);
  assert.match(themeCss, /--diffs-dark:var\(--cp-ink\);/);
  assert.match(themeCss, /--diffs-light:var\(--cp-ink\);/);
  assert.match(themeCss, /--diffs-search-panel-fg:var\(--cp-ink\);/);
  assert.match(themeCss, /--app-color-background-button-primary-inactive:/);
  assert.match(themeCss, /--app-color-decoration-added:#40c977!important;/);
  assert.match(themeCss, /--app-color-editor-added:rgba\(64,201,119,0\.23\)!important;/);
  assert.match(themeCss, /--color-chart-sequential-1:var\(--blue-800\)!important;/);
  assert.match(obsSrc, /diffs-container,\[data-search-panel\]/);

  // Exercise syncDiffContainers directly in an isolated VM context.
  const fnMatch = entrySrc.match(/let themeSwitchTimer = 0, diffThemeSheet = null;[\s\S]*?(?=\nfunction isSliderOnlyPatch)/);
  assert.ok(fnMatch, 'syncDiffContainers implementation should be present in runtime-entry.js');
  class FakeSheet { replaceSync(css) { this.css = css; } }
  const makeHost = (tag) => {
    const attrs = new Map();
    return {
      nodeType: 1,
      shadowRoot: { adoptedStyleSheets: [] },
      matches: (sel) => sel.includes(tag) || (sel.includes('data-cp-diff-theme') && attrs.has('data-cp-diff-theme')),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
    };
  };
  const diffEl = makeHost('diffs-container');
  const searchEl = makeHost('[data-search-panel]');
  const state = { disposed: false, enabled: true, mode: 'dark', palette: 'warm', hostTheme: 'light' };
  const ctx = vm.createContext({
    win: { CSSStyleSheet: FakeSheet },
    doc: { querySelectorAll: () => [diffEl, searchEl] },
    de: { dataset: { get theme() { return state.hostTheme; } } },
    setAttr: (el, k, v) => (v == null ? el.removeAttribute(k) : el.setAttribute(k, v)),
    get disposed() { return state.disposed; },
    get config() { return { enabled: state.enabled }; },
    mode: () => state.mode,
    palette: () => state.palette,
  });
  vm.runInContext(fnMatch[0], ctx);

  ctx.syncDiffContainers();
  assert.equal(diffEl.getAttribute('data-cp-diff-theme'), 'dark');
  assert.equal(diffEl.getAttribute('data-cp-diff-cross'), 'dark');
  assert.equal(searchEl.getAttribute('data-cp-diff-cross'), 'dark');
  assert.equal(diffEl.shadowRoot.adoptedStyleSheets.length, 1);
  assert.equal(searchEl.shadowRoot.adoptedStyleSheets.length, 1);
  assert.match(diffEl.shadowRoot.adoptedStyleSheets[0].css, /color-scheme:dark!important/);
  assert.match(diffEl.shadowRoot.adoptedStyleSheets[0].css, /--diffs-fg:var\(--cp-ink\)!important/);
  assert.match(diffEl.shadowRoot.adoptedStyleSheets[0].css, /--diffs-search-panel-fg:var\(--cp-ink\)!important/);

  // Same polarity (light host + light Prism) keeps native syntax tokens untouched.
  state.mode = 'light';
  state.palette = 'crystal';
  ctx.syncDiffContainers();
  assert.equal(diffEl.getAttribute('data-cp-diff-theme'), 'light');
  assert.equal(diffEl.getAttribute('data-cp-diff-cross'), null);
  assert.equal(searchEl.getAttribute('data-cp-diff-cross'), null);
  assert.equal(diffEl.shadowRoot.adoptedStyleSheets.length, 1, 'must not duplicate adoptedStyleSheets');

  // Reverse cross-polarity (dark host + light Prism) enables light cross-polarity override.
  state.hostTheme = 'dark';
  ctx.syncDiffContainers();
  assert.equal(diffEl.getAttribute('data-cp-diff-cross'), 'light');
  assert.equal(searchEl.getAttribute('data-cp-diff-cross'), 'light');

  state.palette = 'host';
  ctx.syncDiffContainers();
  assert.equal(diffEl.getAttribute('data-cp-diff-theme'), null);
  assert.equal(diffEl.getAttribute('data-cp-diff-cross'), null);
  assert.equal(diffEl.shadowRoot.adoptedStyleSheets.length, 0, 'host skin must restore native diffs-container');
  assert.equal(searchEl.shadowRoot.adoptedStyleSheets.length, 0, 'host skin must restore native search-panel');

  state.palette = 'warm';
  state.mode = 'dark';
  state.hostTheme = 'light';
  ctx.syncDiffContainers();
  assert.equal(diffEl.shadowRoot.adoptedStyleSheets.length, 1);
  state.disposed = true;
  ctx.syncDiffContainers();
  assert.equal(diffEl.getAttribute('data-cp-diff-theme'), null);
  assert.equal(diffEl.getAttribute('data-cp-diff-cross'), null);
  assert.equal(diffEl.shadowRoot.adoptedStyleSheets.length, 0, 'dispose must clean up shadow sheets');
  assert.equal(searchEl.shadowRoot.adoptedStyleSheets.length, 0, 'dispose must clean up search-panel sheets');
});
