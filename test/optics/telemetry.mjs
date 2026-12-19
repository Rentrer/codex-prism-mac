/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readCodexTelemetry, parseRolloutTail } from '../../src/daemon/codex-telemetry.mjs';
import { parseRolloutUsage } from '../../src/daemon/codex-home-stats.mjs';
import { createBindingRouter } from '../../src/daemon/binding-router.mjs';
import { createTelemetryPush } from '../../src/daemon/telemetry-push.mjs';
import { createWindowMount, WINDOW_STATUS } from '../../src/daemon/window-mount.mjs';
import vm from 'node:vm';
import { usageParts } from '../../src/runtime/bundle-compiler.mjs';
import { isolated, runtimeParts } from './fixture.mjs';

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

test('rollout cache readings distinguish missing counts from zero hits',()=>{
  for (const cached_input_tokens of [undefined,null,0,80]) {
    const usage={input_tokens:100,cached_input_tokens};
    const {tokenCount}=parseRolloutTail(JSON.stringify({type:'event_msg',payload:{type:'token_count',
      info:{last_token_usage:usage,total_token_usage:usage}}}));
    const expected=cached_input_tokens == null ? null : cached_input_tokens / 100;
    assert.equal(tokenCount.cacheHitRate,expected);
    assert.equal(tokenCount.avgCacheRate,expected);
  }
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

test('telemetry tracks activeTaskStartedAt and refreshes resumed rollout files immediately', async () => {
  const { parseRolloutTail, readCodexTelemetry } = await import('../../src/daemon/codex-telemetry.mjs');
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

test('telemetry prefers SQLite threads.rollout_path for rollout continuations and counts turns and tool steps', async () => {
  const { readCodexTelemetry, lookupSqliteRolloutEntry } = await import('../../src/daemon/codex-telemetry.mjs');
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

test('requests during mount merge force flags and deliver once to the latest thread', async t => {
  const homeDir = isolated(t);
  const threadId = '11111111-2222-3333-4444-555555555555';
  const reads = [], deliveries = [];
  const isStopping = () => false;
  const telemetryReader = { async read(request) {
    reads.push(request);
    return { sig: 'same' };
  } };
  const { pushTelemetry } = createTelemetryPush({ homeDir, telemetryReader, isStopping });
  const route = createBindingRouter({ homeDir, isStopping, pushTelemetry, configSync: {} });
  const mount = createWindowMount({
    isStopping, pushTelemetry, updater: { state: () => ({}) },
    showUpdate() {}, pushStateToSession() {},
  });
  const entry = { session: {
    async installOnNewDocument() {},
    async evaluate(source) {
      if (source === WINDOW_STATUS) return 'version';
      if (source === 'inject') {
        route(entry, JSON.stringify({ type: 'requestTelemetry', force: true }));
        route(entry, JSON.stringify({ type: 'requestTelemetry', threadId }));
        assert.equal(reads.length, 0);
      } else {
        deliveries.push(source);
      }
    },
  } };
  await mount(entry, { script: 'inject', version: 'version' }, { enabled: true, homeStudio: false });
  assert.equal(entry.attaching, false);
  assert.equal(reads.length, 1);
  assert.equal(reads[0].threadId, threadId);
  assert.equal(reads[0].force, true);
  assert.equal(deliveries.length, 1);
  await pushTelemetry(entry);
  assert.equal(deliveries.length, 1, 'unchanged background poll is suppressed');
  await pushTelemetry(entry, false, true);
  assert.equal(deliveries.length, 2, 'explicit sync replays the same signature');
});

function sharedUsageFixture(doc={}) {
  const win={location:{origin:'app://-'}};
  let receive;
  const warnings=[], listeners=[];
  const stream=vm.runInNewContext(runtimeParts(usageParts)+'\ncreateUsageStream()',{
    win,doc,performance,clearTimeout,setTimeout,config:{enabled:true,taskIsland:true},disposed:false,
    listen(_,type,fn){listeners.push(type);if(type==='message')receive=fn},
    console:{warn(...args){warnings.push(args)}},
  });
  const emit=(method,params={})=>receive({source:win,origin:win.location.origin,
    data:{type:'mcp-notification',method,params:{threadId:'example',turnId:'a',...params}}});
  return {stream,emit,warnings,listeners};
}

test('shared telemetry isolates subscriber failures without logging user data',()=>{
  const {stream,emit,warnings}=sharedUsageFixture();
  const keys=[];
  stream.subscribe(()=>{throw Error('PRIVATE_BODY')});
  stream.subscribe(sample=>keys.push(sample.key));
  emit('turn/started');emit('turn/completed');
  assert.deepEqual(keys,['a','a']);
  assert.equal(warnings.length,1);
  assert.doesNotMatch(JSON.stringify(warnings),/PRIVATE_BODY|example/);
});

test('shared telemetry waits for post-compaction evidence and accepts a combined disk update twice',()=>{
  const {stream,emit}=sharedUsageFixture();
  stream.subscribe(()=>{});
  const accept=(sampledAt,compactedAt)=>stream.acceptsSession({threadId:'example',sampledAt,compactedAt,lastUsage:{totalTokens:1}});
  assert.equal(accept(1000),true);
  emit('thread/compacted');
  assert.equal(accept(1200),false);
  assert.equal(accept(2000,1500),true);
  assert.equal(accept(2000,1500),true);
  assert.equal(accept(1200),false);
  emit('thread/compacted');
  assert.equal(accept(2100,1500),false);
  assert.equal(accept(3000,2500),true);
  const timestamp='2026-12-15T12:10:00Z';
  assert.equal(parseRolloutTail(JSON.stringify({type:'compacted',timestamp})).compactedAt,Date.parse(timestamp));
});

test('shared telemetry pairs reversed compaction events once and preserves turn boundaries',()=>{
  const {stream,emit}=sharedUsageFixture();
  const seen=[];
  stream.subscribe(event=>{if(event.compact)seen.push(event.key)});
  const item=id=>emit('item/completed',{item:{type:'contextCompaction',id}});
  emit('turn/started');
  emit('thread/compacted',{turnId:undefined});
  item('first');item('first');
  item('second');
  emit('turn/started',{turnId:'b'});
  emit('thread/compacted',{turnId:'b'});
  assert.deepEqual(seen,[undefined,'a','b']);
});

test('shared telemetry keeps a confirmed local clock separate from a remote turn with the same ID',()=>{
  const row={dataset:{appActionSidebarThreadId:'remote:example'}};
  const {stream,emit}=sharedUsageFixture({querySelector:()=>row});
  let moved=false;
  stream.subscribe(()=>{});
  stream.onOwnerChange(()=>{moved=true});
  emit('turn/started',{hostId:'local'});
  stream.confirmOwner({scope:'remote:example',id:'example',host:'remote'},'a');
  emit('turn/started',{hostId:'remote'});
  assert.equal(moved,false);
});

test('one message listener parses counters once and shares only plan counts',()=>{
  const {stream,emit,listeners}=sharedUsageFixture();
  const samples=[];
  for(let i=0;i<3;i++)stream.subscribe(sample=>samples.push(sample));
  assert.equal(listeners.filter(type=>type==='message').length,1);
  let reads=0;
  emit('turn/started');
  emit('thread/tokenUsage/updated',{tokenUsage:{
    last:{totalTokens:500,outputTokens:20},
    total:{get outputTokens(){reads++;return 100}},
  }});
  assert.equal(reads,1);
  assert.equal(samples[3].metrics.turnOut,20);
  assert.equal(samples[3].metrics,samples[4].metrics);
  assert.equal(samples[3].metrics,samples[5].metrics);
  emit('turn/plan/updated',{plan:[
    {status:'completed',get step(){throw Error('unexpected step access')}},
    {status:'in_progress'},
  ]});
  assert.deepEqual({...samples.at(-1).plan},{done:1,total:2});
  stream.clear();
});
