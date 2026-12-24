/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { normalizeConfig } from '../../src/config/schema.mjs';
import { readCodexTelemetry } from '../../src/daemon/codex-telemetry.mjs';
import { conversationParts, homeParts, vialParts } from '../../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './fixture.mjs';

test('shallow-water vial physics responds to slosh, droplets and fill changes then settles to zero-drain idle',()=>{
  const src=fs.readFileSync(new URL('../../src/runtime/optics/vial-core.js',import.meta.url),'utf8');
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

test('context vial fuses live mcp-notification usage with local telemetry and guards thread ownership',t=>{
  const src=runtimeParts(vialParts);
  const listeners=new Map();
  let fakeNow=1000;
  let resizeBar, fitFrame;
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
    ResizeObserver:class {
      constructor(fn){ this.notify=fn; }
      observe(el){ if(el===toolbarRow)resizeBar=this.notify; }
      disconnect(){}
    },
    requestAnimationFrame:fn=>{fitFrame=fn;return 1;}, cancelAnimationFrame:()=>{},
    setTimeout, clearTimeout,
  });
  vm.runInContext(src,ctx);
  const vial=vm.runInContext('mountContextVial()',ctx);
  t.after(()=>vial.destroy());
  vial.update({box:composer,usage:20,streaming:true});
  const bar=toolbarRow.children[0];
  assert.equal(bar.className,'cp-pulse-bar');
  const [chipQuota,chipQuotaWeek,chipTps,chipCache,chipCtx]=bar.children;
  assert.equal(chipQuotaWeek.hidden,true);
  assert.equal(chipCache.hidden,false);
  assert.equal(chipCache.children[0].textContent,'Cache');
  assert.equal(chipCache.children[1].textContent,'');

  // Reject cross-origin and unrelated thread messages
  const emit=msg=>{ for(const fn of listeners.get('message')||[]) fn(msg); };
  emit({source:win,origin:'https://evil.example',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t1',tokenUsage:{last:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050},total:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050}}}}});
  assert.equal(chipCache.children[1].textContent,'');
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:'other-thread',turnId:'t1',tokenUsage:{last:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050},total:{inputTokens:1000,cachedInputTokens:900,outputTokens:50,totalTokens:1050}}}}});
  assert.equal(chipCache.children[1].textContent,'');

  // Accept matching thread updates and compute live cache + interval TPS
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t1',tokenUsage:{last:{inputTokens:10000,cachedInputTokens:8000,outputTokens:100,totalTokens:10100},total:{inputTokens:20000,cachedInputTokens:15000,outputTokens:100,totalTokens:20100}}}}});
  assert.equal(chipCache.hidden,false);
  assert.equal(chipCache.children[1].textContent,'80.0%');
  assert.match(chipCache.title,/8,000 \/ 10,000 tok/);
  assert.match(chipCache.title,/15,000 \/ 20,000 tok/);
  assert.equal(chipTps.hidden,false);
  assert.equal(chipTps.children[0].textContent,'');
  assert.equal(chipTps.children[1].textContent,'tok/s');

  fakeNow=2000;
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'thread/tokenUsage/updated',params:{threadId:tid,turnId:'t1',tokenUsage:{last:{inputTokens:10000,cachedInputTokens:8000,outputTokens:150,totalTokens:10150},total:{inputTokens:20000,cachedInputTokens:15000,outputTokens:150,totalTokens:20150}}}}});
  assert.equal(chipTps.hidden,false);
  assert.equal(chipTps.children[0].textContent,'50.0');
  composer.clientWidth=380;
  resizeBar();fitFrame();
  assert.equal(bar.dataset.tier,'0');
  assert.equal(chipCache.hidden,true);
  assert.equal(chipCache.children[1].textContent,'80.0%');
  assert.equal(chipTps.hidden,true);
  assert.equal(chipTps.children[0].textContent,'50.0');
  composer.clientWidth=700;
  resizeBar();fitFrame();
  assert.equal(chipCache.hidden,false);
  assert.equal(chipTps.hidden,false);

  // A new turn resets the request cache but retains the last speed until the next sample.
  const beforeTurn = chipCtx.children[2].textContent;
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'turn/started',params:{threadId:tid,turnId:'t2'}}});
  assert.equal(chipTps.hidden,false);
  assert.equal(chipTps.children[0].textContent,'50.0');
  assert.equal(chipCache.children[1].textContent,'80.0%', 'retain the latest request instead of switching to the average');
  assert.match(chipCache.title,/8,000 \/ 10,000 tok/);
  assert.equal(chipCtx.children[2].textContent,beforeTurn,'do not switch back to the unchanged native meter');
  assert.equal(chipQuota.hidden,true);
  assert.ok(hostCalls.some(c=>c.type==='requestTelemetry' && c.threadId===tid));

  // Scheme A smart quota: stay on 5h while weekly > 20%, switch to Weekly when weekly <= 20% and tighter (or exhausted)
  const futureReset=Date.now()+7200_000;
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:55,usedPercent:45,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:24,usedPercent:76,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.hidden,false);
  assert.equal(chipQuotaWeek.hidden,true);
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'55%');
  assert.equal(chipQuota.dataset.warn,'0');
  assert.match(chipQuota.title,/5h: 55%.*Weekly: 24%/);

  // Weekly <= 20% and tighter than 5h -> switches to Weekly
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:55,usedPercent:45,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:18,usedPercent:82,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.children[0].textContent,'Wk');
  assert.equal(chipQuota.children[1].textContent,'18%');
  assert.equal(chipQuota.dataset.warn,'1');

  // 5h tighter than weekly (12% < 18%) -> switches back to 5h
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:12,usedPercent:88,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:18,usedPercent:82,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'12%');
  assert.equal(chipQuota.dataset.warn,'2');

  // Weekly exhausted (0%) always takes precedence even if 5h is also 0%
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:0,usedPercent:100,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:0,usedPercent:100,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.children[0].textContent,'Wk');
  assert.equal(chipQuota.children[1].textContent,'0%');
  assert.equal(chipQuota.dataset.warn,'2');

  // Scheme D dual-slot ('both'): wide shows both 5h and Wk; narrow collapses cleanly to smart single-slot
  ctx.config.quotaDisplay='both';
  vial.setTelemetry({
    rateLimits:{
      planType:'plus',
      primary:{remainingPercent:90,usedPercent:10,windowMinutes:300,resetsAt:futureReset},
      secondary:{remainingPercent:72,usedPercent:28,windowMinutes:10080,resetsAt:futureReset+86400_000},
    },
  });
  assert.equal(chipQuota.hidden,false);
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'90%');
  assert.equal(chipQuotaWeek.hidden,false);
  assert.equal(chipQuotaWeek.children[0].textContent,'Wk');
  assert.equal(chipQuotaWeek.children[1].textContent,'72%');
  composer.clientWidth=540;
  resizeBar();fitFrame();
  assert.equal(chipQuotaWeek.hidden,true,'narrow composer collapses dual-slot to smart single-slot');
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'90%');
  composer.clientWidth=700;
  resizeBar();fitFrame();
  assert.equal(chipQuotaWeek.hidden,false,'wide composer restores dual-slot');
  ctx.config.quotaDisplay='smart';

  // Live mcp-notification (account/rateLimits/updated) and mcp-response override stale rollout snapshots
  const futureSec=Math.floor((Date.now()+14400_000)/1000);
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'account/rateLimits/updated',params:{rateLimits:{limitId:'codex',planType:'plus',primary:{usedPercent:18,windowDurationMins:300,resetsAt:futureSec},secondary:{usedPercent:30,windowDurationMins:10080,resetsAt:futureSec+86400}}}}});
  assert.equal(chipQuotaWeek.hidden,true);
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'82%');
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
  assert.equal(chipQuota.children[1].textContent,'82%');

  // mcp-response with Codex's actual msg.message.result envelope updates live quota cleanly
  emit({source:win,origin:'app://-',data:{type:'mcp-response',requestMethod:'account/rateLimits/read',message:{id:'rl-1',result:{rateLimitsByLimitId:{codex:{planType:'plus',primary:{used_percent:9,window_minutes:300,resets_at:futureSec},secondary:{used_percent:22,window_minutes:10080,resets_at:futureSec+86400}}}}}}});
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'91%');

  // wham/usage bodyJsonString (rate_limit.primary_window / secondary_window) also parses cleanly and ignores null used_percent
  emit({source:win,origin:'app://-',data:{type:'fetch-response',bodyJsonString:JSON.stringify({plan_type:'plus',rate_limit:{primary_window:{used_percent:15,limit_window_seconds:18000,reset_at:futureSec},secondary_window:{used_percent:11,limit_window_seconds:604800,reset_at:futureSec+86400}}})}});
  assert.equal(chipQuota.children[0].textContent,'5h');
  assert.equal(chipQuota.children[1].textContent,'85%');
  emit({source:win,origin:'app://-',data:{type:'mcp-notification',method:'account/rateLimits/updated',params:{rateLimits:{primary:{usedPercent:null},secondary:{usedPercent:null}}}}});
  assert.equal(chipQuota.children[1].textContent,'85%');

  // A secondary-only usage response is a complete single-window snapshot.
  emit({source:win,origin:'app://-',data:{type:'fetch-response',bodyJsonString:JSON.stringify({
    rate_limit:{secondary_window:{used_percent:68,limit_window_seconds:604800,reset_at:futureSec}}
  })}});
  assert.equal(chipQuota.children[0].textContent,'Wk');
  assert.equal(chipQuota.children[1].textContent,'32%');
  assert.equal(chipQuotaWeek.hidden,true);

  // Critical threshold & hysteresis: 86% triggers critical + near band, 79% holds warn, 77% clears
  vial.update({box:composer,usage:86,streaming:false});
  assert.equal(bar.dataset.critical,'1');
  assert.equal(chipCtx.dataset.warn,'1');
  vial.update({box:composer,usage:null,meter:null});
  assert.equal(chipCtx.hidden,false);
  assert.equal(chipCtx.children[2].textContent,'86%');
  assert.equal(chipCtx.dataset.warn,'1');
  assert.equal(bar.dataset.critical,'1');
  vial.update({box:composer,usage:79,streaming:false});
  assert.equal(chipCtx.children[2].textContent,'79%');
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
  const beforeCompaction = chipCtx.children[2].textContent;
  notification('thread/compacted');
  assert.equal(chipCache.children[1].textContent,'20.0%');
  assert.equal(chipCtx.children[2].textContent,beforeCompaction);
  notification('thread/tokenUsage/updated',{tokenUsage:{modelContextWindow:10000,last:{totalTokens:600}}});
  assert.equal(chipCtx.children[2].textContent,'6%');
  assert.equal(chipCache.children[1].textContent,'20.0%');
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
});

test('context-vial bridges Codex React QueryCache rate-limit-status snapshots and live updates cleanly', () => {
  const src = runtimeParts(vialParts);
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
  const src = runtimeParts(vialParts);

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
  const [chipQuota, chipQuotaWeek, chipTps, chipCache] = bar.children;
  assert.equal(chipQuotaWeek.hidden, true);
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
  assert.equal(chipCache.hidden, false);
  assert.equal(chipCache.children[1].textContent, '');
  assert.equal(chipCache.title, '');
  assert.equal(chipTps.children[0].textContent, '', 'Thread B must not inherit the speed of Thread A');
  aboveNode.setAttribute('data-above-composer-conversation-id', tidA);
  const beforeBack = hostCalls.length;
  vial.update({ box: composer, usage: 30, streaming: false });
  assert.equal(chipCache.hidden, false, 'returning to Thread A restores cache immediately');
  assert.equal(chipCache.children[1].textContent, '90.0%');
  assert.ok(hostCalls.slice(beforeBack).some(c => c.type === 'requestTelemetry' && c.threadId === tidA && c.force === false));
  assert.equal(chipTps.children[0].textContent, '42.5');
  vial.setTelemetry({session:{threadId:tidA,matchedExact:true,latestTps:37.1,sampledAt:2000}});
  vial.setTelemetry({session:{threadId:tidA,matchedExact:true,latestTps:12,sampledAt:1000}});
  vial.setTelemetry({session:{threadId:tidA,matchedExact:true,avgTps:10,sampledAt:3000}});
  assert.equal(chipTps.children[0].textContent, '37.1', 'stale samples and averages cannot replace a newer reading');

  // Simulate deepSleep destroy() -> wake update(): QueryCache reconnects immediately without 2s throttle and requests telemetry
  vial.destroy();
  assert.equal(subs.size, 0);
  const beforeWake = hostCalls.length;
  vial.update({ box: composer, usage: 30, streaming: false });
  assert.equal(subs.size, 1, 'QueryCache must reconnect immediately on wake without 2s throttle');
  assert.equal(toolbarRow.children[0].children[2].children[0].textContent, '37.1');
  assert.ok(hostCalls.slice(beforeWake).some(c => c.type === 'requestTelemetry' && c.threadId === tidA && c.force === false));
  vial.destroy();
});

test('context-vial computes live TTFT and single-step TPS on first tokenUsage after turn/started and yields to official disk TTFT', () => {
  const src = runtimeParts(vialParts);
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
  const [, , chipTps, , chipCtx] = bar.children;

  // 1. Fresh thread receives turn/started -> records turnStartedAt
  emit({ type: 'mcp-notification', method: 'turn/started', params: { threadId: tid, turnId: 'turn-1' } });
  assert.equal(chipTps.hidden, false);
  assert.equal(chipTps.children[0].textContent, '');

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

  // 2b. Fast burst (< 180ms) preserves the sample baseline for the next EMA update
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
  assert.equal(chipTps.hidden, false, 'fast <180ms burst must not blank out TPS');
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
  assert.equal(chipTps.children[0].textContent, '63.5', 'smooth 50 and 80 tok/s with the same EMA as the island');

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
  assert.equal(bar.children[3].hidden, false);
  assert.equal(bar.children[3].children[1].textContent, '80.0%', 'compaction preserves the last inline reading');
  assert.equal(bar.children[4].children[2].textContent, '5%', 'the old context count must stay invalidated');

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

test('context-vial mounts inside trailing flex container when thread composer uses single-line CSS grid', () => {
  const vialSrc = runtimeParts(vialParts);
  const convSrc = runtimeParts(conversationParts);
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

  const hsSrc = runtimeParts(homeParts);
  assert.match(vialSrc, /text\('周额已耗尽', 'Weekly Depleted'\)/);
  assert.match(vialSrc, /text\('5h 冷却中', '5h Cooldown'\)/);
  assert.match(hsSrc, /text\('周额已耗尽', 'Weekly Depleted'\)/);
  assert.match(hsSrc, /text\('5h 冷却中', '5h Cooldown'\)/);
  vial.destroy();
});

test('P0: hideNativeRing is independent, task-feedback avoids root html:has, Dot is never Home, and UUID turns isolate detached/lagging chats', () => {
  // 1. Config schema for independent hideNativeRing
  assert.equal(normalizeConfig({}).hideNativeRing, true);
  assert.equal(normalizeConfig({ hideNativeRing: false }).hideNativeRing, false);
  assert.equal(normalizeConfig({ hideNativeRing: 'false' }).hideNativeRing, true);

  // 2. task-feedback.css must not use unscoped root html:has(...)
  const taskCss = fs.readFileSync(new URL('../../src/runtime/task-feedback.css', import.meta.url), 'utf8');
  assert.doesNotMatch(taskCss, /html:has\(/);
  assert.match(taskCss, /body:has\(\s*>\s*\[role="dialog"\]\[aria-modal="true"\]:not\(\[hidden\]\)/);

  // 3. Surface resolver excludes [data-dot-composer] from Home
  const resolverSrc = fs.readFileSync(new URL('../../src/runtime/conversation/surface-resolver.js', import.meta.url), 'utf8');
  const rCtx = vm.createContext({ config: { enabled: true }, composerSel: '[data-composer-surface-variant]', inactiveSurface: () => false, doc: {}, innerHeight: 900 });
  const { isHomeComposer } = vm.runInContext(resolverSrc + '\ncreateSurfaceResolver()', rCtx);
  const dotComposer = {
    closest: (sel) => (sel.includes('[data-dot-composer]') || sel.includes('home-composer-layout')) ? {} : null,
  };
  assert.equal(isHomeComposer(dotComposer), false, 'Dot composer must never be treated as Home');

  // 4. Detached window UUID recovery & lagging sidebar anti-cross-talk
  const vialSrc = runtimeParts(vialParts);
  const listeners = new Map();
  const makeEl = (tag = 'div', attrsInit = {}) => {
    const attrs = new Map(Object.entries(attrsInit));
    const el = {
      tagName: tag.toUpperCase(), className: '', textContent: '', title: '', hidden: false, isConnected: true,
      clientWidth: 700, dataset: {}, children: [], parentElement: null,
      style: { setProperty() {}, removeProperty() {}, getPropertyValue() { return ''; } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); } } },
      insertBefore(n, ref) { n.parentElement = el; n.isConnected = true; const i = el.children.indexOf(ref); if (i >= 0) el.children.splice(i, 0, n); else el.children.push(n); },
      remove() { el.isConnected = false; if (el.parentElement) { const i = el.parentElement.children.indexOf(el); if (i >= 0) el.parentElement.children.splice(i, 1); } },
      addEventListener() {}, removeEventListener() {},
      getBoundingClientRect() { return { left: 0, top: 0, right: 700, bottom: 40, width: 700, height: 40 }; },
      matches() { return false; },
      closest() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
    };
    return el;
  };

  const threadA = '11111111-1111-1111-1111-111111111111';
  const threadB = '22222222-2222-2222-2222-222222222222';
  const turnA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const turnB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  let currentRow = null;
  let visibleTurns = [];
  const page = makeEl('main');
  page.contains = (n) => visibleTurns.includes(n);
  page.querySelectorAll = (sel) => sel.includes('data-turn-id') ? visibleTurns : [];
  page.querySelector = (sel) => visibleTurns.find((n) => {
    const k = n.getAttribute('data-turn-id') || n.getAttribute('data-content-search-turn-key') || '';
    return k && sel.includes(k);
  }) || null;

  const trailing = makeEl('div');
  const rowWrap = makeEl('div');
  rowWrap.append(trailing);
  const composer = makeEl('div');
  composer.closest = (sel) => sel.includes('active-page') ? page : null;
  composer.querySelector = (sel) => sel === '[data-composer-trailing-controls]' ? trailing : null;

  const win = {
    location: { origin: 'app://-', pathname: '/', search: '', hash: '' },
    innerWidth: 1280, innerHeight: 800,
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    removeEventListener() {},
  };
  const doc = {
    hidden: false,
    documentElement: makeEl('html'),
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => sel.includes('data-app-action-sidebar-thread-selected') ? currentRow : null,
  };
  const ctx = vm.createContext({
    win, doc, de: doc.documentElement, location: win.location, URLSearchParams,
    config: { enabled: true, contextVial: true, hideNativeRing: true, contextWarning: 80, accent: 'follow', darkPalette: 'obsidian', lightPreset: 'crystal' },
    disposed: false, editorSel: '.ProseMirror',
    listen: (t, ev, fn) => { if (t === win) (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (_zh, en) => en,
    mode: () => 'dark', palette: () => 'obsidian', motion: () => 'smooth',
    sendHost: () => true, vialCore: {}, performance: { now: () => 5000 }, CSS: { escape: (s) => s },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout, clearTimeout,
  });
  vm.runInContext(vialSrc, ctx);
  const vial = vm.runInContext('mountContextVial()', ctx);
  const emit = (data) => { for (const fn of listeners.get('message') || []) fn({ source: win, origin: 'app://-', data }); };

  // Seed threadA & threadB live usage in memory
  const rowA = makeEl('div');
  rowA.dataset.appActionSidebarThreadId = threadA;
  rowA.matches = (sel) => sel.includes('data-app-action-sidebar-thread-selected');
  currentRow = rowA;
  const turnNodeA = makeEl('article', { 'data-turn-id': turnA });
  visibleTurns = [turnNodeA];
  vial.update({ box: composer, home: false, streaming: false });
  const ctxChip = rowWrap.children[0].children[4];
  assert.equal(ctxChip.hidden, false);
  assert.equal(ctxChip.children[2].textContent, '');

  emit({ type: 'mcp-notification', method: 'turn/started', params: { threadId: threadA, turnId: turnA } });
  emit({ type: 'mcp-notification', method: 'thread/tokenUsage/updated', params: {
    threadId: threadA, turnId: turnA,
    tokenUsage: { last: { inputTokens: 40000, cachedInputTokens: 20000, outputTokens: 200, totalTokens: 40200 }, modelContextWindow: 100000 },
  } });
  assert.equal(ctxChip.children[2].textContent, '40%');

  // Record threadB in stream (background)
  emit({ type: 'mcp-notification', method: 'turn/started', params: { threadId: threadB, turnId: turnB } });
  emit({ type: 'mcp-notification', method: 'thread/tokenUsage/updated', params: {
    threadId: threadB, turnId: turnB,
    tokenUsage: { last: { inputTokens: 72000, cachedInputTokens: 30000, outputTokens: 300, totalTokens: 72300 }, modelContextWindow: 100000 },
  } });
  // Still on threadA -> must stay 40%
  assert.equal(ctxChip.children[2].textContent, '40%');

  // Switch active page to turnB while sidebar STILL lags on rowA -> must drop stale threadA reading, never show 40% for B
  const turnNodeB = makeEl('article', { 'data-turn-id': turnB });
  visibleTurns = [turnNodeB];
  vial.onTurnChange();
  assert.equal(ctxChip.hidden, false);
  assert.equal(ctxChip.children[2].textContent, '', 'contradictory visible UUID turn must reject lagging sidebar reading');

  // Detached window (no sidebar row at all): visible UUID turnB recovers 72% directly
  currentRow = null;
  vial.onTurnChange();
  assert.equal(ctxChip.hidden, false);
  assert.equal(ctxChip.children[2].textContent, '72%', 'detached window must recover retained metrics from visible UUID turn');

  // Ambiguous short turn key in detached window must NOT recover another chat's retained metrics
  visibleTurns = [makeEl('article', { 'data-turn-id': 'short-1' })];
  vial.onTurnChange();
  assert.equal(ctxChip.hidden, false);
  assert.equal(ctxChip.children[2].textContent, '', 'short non-UUID turn key must not borrow retained history');

  vial.destroy();
});

test('scheme 2 vial warning frames expose critical, high-danger, and low-quota states cleanly', () => {
  const vialSrc = runtimeParts(vialParts);
  const popoverCss = fs.readFileSync(new URL('../../src/runtime/vial/popover.css', import.meta.url), 'utf8');
  const inlineCss = fs.readFileSync(new URL('../../src/runtime/context-vial.css', import.meta.url), 'utf8');

  assert.match(popoverCss, /:host\(\[data-tinted="1"\]\[data-critical="1"\]\)\s+\.pv-well/);
  assert.match(popoverCss, /:host\(\[data-critical="1"\]:not\(\[data-tinted="1"\]\):not\(\[data-band="high"\]\)\)\s+\.pv-well/);
  assert.match(popoverCss, /:host\(\[data-band="high"\]\)\s+\.pv-well/);
  assert.match(popoverCss, /:host\(\[data-band="high"\]\)\s+\.pv-card/);
  assert.match(popoverCss, /:host\(\[data-quota-warn="2"\]:not\(\[data-critical="1"\]\):not\(\[data-band="high"\]\)\)\s+\.pv-card/);
  assert.match(inlineCss, /\.cp-pb-chip\[data-role\^="quota"\]\[data-warn="2"\]/);

  const makeEl = (tag = 'div') => {
    const attrs = new Map(), styleMap = new Map(), evs = new Map();
    const el = {
      tagName: tag.toUpperCase(), id: '', className: '', textContent: '', title: '', hidden: false, isConnected: true,
      clientWidth: 700, dataset: {}, children: [], parentElement: null, shadowRoot: null,
      style: {
        setProperty(k, v) { styleMap.set(k, String(v)); },
        removeProperty(k) { styleMap.delete(k); },
        getPropertyValue(k) { return styleMap.get(k) || ''; },
      },
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, on) { if (on) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      attachShadow() {
        const sr = makeEl('shadow-root');
        el.shadowRoot = sr;
        return sr;
      },
      append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentElement = el; n.isConnected = true; el.children.push(n); } } },
      insertBefore(n, ref) {
        n.parentElement = el; n.isConnected = true;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, n); else el.children.push(n);
      },
      replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
      remove() {
        el.isConnected = false;
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
        }
      },
      addEventListener(type, fn) { (evs.get(type) || evs.set(type, []).get(type)).push(fn); },
      removeEventListener() {},
      dispatch(type, evt = {}) { for (const fn of evs.get(type) || []) fn({ preventDefault() {}, stopPropagation() {}, currentTarget: el, target: el, ...evt }); },
      getBoundingClientRect() { return { left: 400, top: 700, right: 680, bottom: 740, width: 280, height: 40 }; },
      matches() { return false; },
      closest() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
    };
    return el;
  };

  const listeners = new Map();
  const tid = '01b55bbe-92bf-7ab2-a7cf-53ba83e7cca7';
  const selectedRow = makeEl('div');
  selectedRow.dataset.appActionSidebarThreadId = tid;
  selectedRow.matches = (sel) => sel.includes('data-app-action-sidebar-thread-selected');
  const frame = makeEl('div');
  frame.querySelector = (sel) => sel.includes('data-app-action-sidebar-thread-selected') ? selectedRow : null;
  const page = makeEl('main');
  const trailing = makeEl('div');
  const toolbarRow = makeEl('div');
  toolbarRow.append(trailing);
  const composer = makeEl('div');
  composer.closest = (sel) => sel.includes('frame') ? frame : sel.includes('active-page') ? page : null;
  composer.querySelector = (sel) => sel === '[data-composer-trailing-controls]' ? trailing : null;
  const body = makeEl('body');
  const de = makeEl('html');
  let capturedVialGetState = null;

  const win = {
    location: { origin: 'app://-', pathname: '/', search: '', hash: '' },
    innerWidth: 1280, innerHeight: 800,
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    removeEventListener() {},
    localStorage: { getItem() { return null; }, setItem() {} },
  };
  const doc = {
    hidden: false, body, documentElement: de,
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => sel.includes('data-app-action-sidebar-thread-selected') ? selectedRow : null,
  };
  const ctx = vm.createContext({
    win, doc, de, location: win.location, URLSearchParams,
    config: { enabled: true, contextVial: true, contextWarning: 80, accent: 'follow', darkPalette: 'obsidian', lightPreset: 'crystal' },
    disposed: false, editorSel: '.ProseMirror',
    VIAL_POPOVER_CSS: popoverCss,
    listen: (t, ev, fn) => { if (t === win) (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
    setAttr: (el, k, v) => { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); },
    text: (_zh, en) => en,
    mode: () => 'dark', palette: () => 'obsidian', motion: () => 'smooth', perfActive: () => false,
    sendHost: () => true,
    vialCore: {
      mountPhysicalWaterVial(_canvas, opts) {
        capturedVialGetState = opts.getState;
        return {
          step() { return true; },
          isSettled() { return true; },
          isCalm() { return true; },
          impulse() {},
          wake() {},
          dispose() {},
        };
      },
    },
    performance: { now: () => 1000 },
    CSS: { escape: (s) => s },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout, clearTimeout,
  });
  vm.runInContext(vialSrc, ctx);
  const vial = vm.runInContext('mountContextVial()', ctx);
  vial.update({ box: composer, usage: 40, streaming: false });
  const bar = toolbarRow.children[0];
  const ctxChip = bar.children[4];
  ctxChip.dispatch('click');
  const host = body.children.find((n) => n.id === 'codex-prism-vial-host');
  assert.ok(host, 'popover host should be mounted');
  assert.equal(host.getAttribute('data-critical'), null);
  assert.equal(host.getAttribute('data-band'), null);
  assert.equal(host.getAttribute('data-quota-warn'), null);

  // Low quota (<= 15%) with healthy context -> card gets quota warn only, vial stays non-critical
  const futureReset = Date.now() + 7200_000;
  vial.setTelemetry({
    rateLimits: {
      planType: 'plus',
      primary: { remainingPercent: 12, usedPercent: 88, windowMinutes: 300, resetsAt: futureReset },
      secondary: { remainingPercent: 60, usedPercent: 40, windowMinutes: 10080, resetsAt: futureReset + 86400_000 },
    },
  });
  assert.equal(host.getAttribute('data-quota-warn'), '2');
  assert.equal(host.getAttribute('data-critical'), null);
  assert.equal(host.getAttribute('data-band'), null);
  assert.equal(capturedVialGetState().critical, false);
  assert.equal(capturedVialGetState().danger, false);

  // Context >= 85% (< 92%) -> critical amber frame, danger still false
  const emit = (data) => { for (const fn of listeners.get('message') || []) fn({ source: win, origin: 'app://-', data }); };
  emit({
    type: 'mcp-notification', method: 'thread/tokenUsage/updated',
    params: { threadId: tid, turnId: 't1', tokenUsage: { last: { inputTokens: 86000, cachedInputTokens: 40000, outputTokens: 1000, totalTokens: 87000 }, modelContextWindow: 100000 } },
  });
  assert.equal(host.getAttribute('data-critical'), '1');
  assert.equal(host.getAttribute('data-band'), 'near');
  assert.equal(capturedVialGetState().critical, true);
  assert.equal(capturedVialGetState().danger, false);

  // Context >= 92% -> high danger red frame + red glass rim
  emit({
    type: 'mcp-notification', method: 'thread/tokenUsage/updated',
    params: { threadId: tid, turnId: 't1', tokenUsage: { last: { inputTokens: 93000, cachedInputTokens: 40000, outputTokens: 1000, totalTokens: 94000 }, modelContextWindow: 100000 } },
  });
  assert.equal(host.getAttribute('data-critical'), '1');
  assert.equal(host.getAttribute('data-band'), 'high');
  assert.equal(capturedVialGetState().critical, true);
  assert.equal(capturedVialGetState().danger, true);

  // Verify vial-core 2D fallback draws red rim cleanly when danger=true
  const coreSrc = fs.readFileSync(new URL('../../src/runtime/optics/vial-core.js', import.meta.url), 'utf8');
  const core = vm.runInNewContext(coreSrc + '\nvialCore', {});
  const strokes = [];
  const noopGrad = () => ({ addColorStop() {} });
  const fake2d = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    arcTo() {}, closePath() {}, fill() {}, clip() {}, ellipse() {}, fillRect() {}, fillText() {},
    translate() {}, rotate() {},
    createLinearGradient: noopGrad,
    stroke() { strokes.push({ style: this.strokeStyle, width: this.lineWidth }); },
    strokeStyle: '', lineWidth: 1, fillStyle: '', font: '', textBaseline: 'middle',
  };
  const fakeCanvas = {
    width: 104, height: 236,
    getContext: (kind) => kind === '2d' ? fake2d : null,
    addEventListener() {}, removeEventListener() {},
  };
  const mounted = core.mountPhysicalWaterVial(fakeCanvas, {
    isDark: true, fill: 0.94,
    getState: () => ({ isDark: true, fill: 0.94, critical: true, danger: true, maxTokens: 100000, hoveredSlice: -1, streaming: false }),
  });
  assert.ok(strokes.some((s) => /248,\s*113,\s*113/.test(String(s.style)) && s.width >= 1.4), '2D fallback should stroke red danger rim');
  mounted.dispose();
  vial.destroy();
});
