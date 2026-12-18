/* Codex Prism · GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { aggregateHomeStats } from '../src/daemon/codex-home-stats.mjs';
import * as telemetry from '../src/daemon/codex-telemetry.mjs';
import { normalizeConfig } from '../src/config/schema.mjs';

const usage = (n, ordinal = 1) => ({type:'event_msg',ordinal,payload:{type:'token_count',
  info:{model_context_window:100000,last_token_usage:{total_tokens:n}},
  rate_limits:{primary:{used_percent:25,window_minutes:300}}}});
const marker = {type:'compacted',ordinal:3,payload:{}};
const jsonl = (...rows) => rows.map(row => JSON.stringify(row)+'\n').join('');
const meta = (parent, cutoff) => ({type:'session_meta',ordinal:0,payload:{
  forked_from_id:parent,forked_from_ordinal_exclusive:cutoff,
}});
function fixture(t) {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(),'prism-context-'));
  const root = path.join(homeDir,'.codex');
  fs.mkdirSync(path.join(root,'sessions'),{recursive:true});
  const db = new DatabaseSync(path.join(root,'state_5.sqlite'));
  db.exec('CREATE TABLE threads (id TEXT PRIMARY KEY,rollout_path TEXT)');
  t.after(()=>{db.close();fs.rmSync(homeDir,{recursive:true,force:true});});
  const write = (id,...rows) => {
    const file=path.join(root,'sessions','rollout-'+randomUUID()+'.jsonl');
    fs.writeFileSync(file,jsonl(...rows));
    db.prepare('INSERT OR REPLACE INTO threads VALUES (?,?)').run(id,file);
    return file;
  };
  return {homeDir,root,write,read:(threadId,force=false)=>telemetry.readCodexTelemetry({homeDir,threadId,force}).session};
}

test('compression blocks stale usage without losing quotas, until a new count arrives',()=>{
  for (const boundary of [marker,{type:'event_msg',payload:{type:'context_compacted'}}]) {
    const rows=jsonl(usage(91000),boundary);
    const pending=telemetry.parseRolloutTail(rows);
    assert.equal(pending.tokenCount,null);
    assert.equal(pending.compacted,true);
    assert.equal(pending.rateLimits.primary.usedPercent,25);
    assert.equal(telemetry.parseRolloutTail(rows+jsonl(usage(6000,4))).tokenCount.lastUsage.totalTokens,6000);
  }
});
test('continuation and long records recover usage across chunk boundaries, respecting compaction',t=>{
  const {write,read}=fixture(t), id=randomUUID();
  write(id,usage(91000));
  assert.equal(read(id).lastUsage.totalTokens,91000);
  const large={type:'response_item',payload:{type:'message',content:'x'.repeat(1300000)}};
  const file=write(id,usage(61000),large);
  assert.equal(read(id,true)?.lastUsage?.totalTokens,61000);
  fs.appendFileSync(file,jsonl(marker,large));
  assert.equal(read(id)?.compacted,true);
  fs.appendFileSync(file,jsonl(usage(5000,4)));
  assert.equal(read(id)?.lastUsage.totalTokens,5000);
});
test('nested forks inherit only the snapshot before the earliest exclusive ordinal',t=>{
  const {write,read}=fixture(t), parent=randomUUID(), child=randomUUID(), nested=randomUUID();
  write(parent,usage(12000),usage(20000,2),marker,usage(8000,4));
  write(child,meta(parent,3));
  const file=write(nested,meta(child,2));
  assert.equal(read(child)?.lastUsage?.totalTokens,20000);
  assert.equal(read(nested)?.lastUsage?.totalTokens,12000);
  fs.appendFileSync(file,jsonl(marker));
  assert.equal(read(nested)?.compacted,true);
  const blocked=randomUUID();
  write(blocked,meta(parent,4));
  assert.equal(read(blocked)?.lastUsage??null,null);
  const cycle=randomUUID();
  write(cycle,meta(cycle,2));
  assert.equal(read(cycle)?.lastUsage??null,null);
});
test('context config changes are resolved for the thread directory and only expose numeric limits',async t=>{
  const {write,homeDir,root}=fixture(t), id=randomUUID();
  write(id,{type:'turn_context',payload:{cwd:homeDir,model:'codex'}},usage(9000));
  const file=path.join(root,'config.toml');
  let limit=450000, calls=0;
  const query=async cwd=>{assert.equal(cwd,homeDir);calls++;return {model_context_window:500000,
    model_auto_compact_token_limit:limit,unrelated:'private-value'};};
  assert.equal(typeof telemetry.createContextReader,'function');
  const read=telemetry.createContextReader(homeDir,query);
  const args={threadId:id,includeConfig:true};
  fs.writeFileSync(file,'# first');
  const first=await read(args);
  assert.equal(first.session.autoCompactLimit,450000);
  assert.equal(first.session.configuredWindow,500000);
  assert.doesNotMatch(JSON.stringify(first),/private-value|prism-context-/);
  await read(args);
  assert.equal(calls,1);
  limit=420000;
  fs.writeFileSync(file,'# changed');
  const changed=await read(args);
  assert.equal(changed.session.autoCompactLimit,420000);
  assert.notEqual(first.sig,changed.sig);
  limit=null;
  fs.unlinkSync(file);
  assert.equal((await read(args)).session.autoCompactLimit,null);
});
test('home layout migrates the old toggle and avoids collecting statistics outside Studio',()=>{
  assert.equal(normalizeConfig({}).homeLayout,'studio');
  assert.equal(normalizeConfig({homeStudio:false}).homeLayout,'centered');
  assert.equal(normalizeConfig({homeLayout:'native'}).homeStudio,false);
  assert.equal(normalizeConfig({homeLayout:'centered'}).homeStudio,false);
});
test('worker isolates telemetry reads, follows forced continuation and closes cleanly',async t=>{
  const {write,homeDir}=fixture(t), threadId=randomUUID();
  write(threadId,usage(420));
  const {createTelemetryWorker}=await import('../src/daemon/daemon.mjs');
  assert.equal(typeof createTelemetryWorker,'function');
  const reader=createTelemetryWorker(homeDir);
  t.after(()=>reader.close());
  assert.equal((await reader.read({threadId})).session.lastUsage.totalTokens,420);
  write(threadId,usage(765));
  assert.equal((await reader.read({threadId,force:true})).session.lastUsage.totalTokens,765);
});
test('oversized compaction payload is still a boundary, including for a fork',t=>{
  const {write,read}=fixture(t), id=randomUUID(), child=randomUUID();
  write(id,usage(94000),{...marker,payload:{replacement_history:['x'.repeat(1800000)]}});
  assert.equal(read(id)?.compacted,true);
  write(child,meta(id,4));
  assert.equal(read(child)?.compacted,true);
});
test('read-only TOML resolution tracks trusted project layers, active profiles and deletes',async t=>{
  const {homeDir,root,write}=fixture(t), id=randomUUID();
  const project=path.join(homeDir,'project');
  fs.mkdirSync(path.join(project,'.codex'),{recursive:true});
  const projectFile=path.join(project,'.codex','config.toml');
  const file=path.join(root,'config.toml');
  const config='model_context_window = 500_000\nprofile = "dev"\n[profiles.dev]\nmodel_auto_compact_token_limit=420_000\n';
  fs.writeFileSync(file,config);
  fs.writeFileSync(projectFile,'model_context_window=550_000\n');
  write(id,{type:'turn_context',payload:{cwd:project,model:'codex'}},usage(9000));
  const read=telemetry.createContextReader(homeDir);
  const load=async()=> (await read({threadId:id,includeConfig:true})).session;
  const before=fs.readdirSync(root);
  const initial=await load();
  assert.deepEqual(fs.readdirSync(root),before);
  assert.equal(initial.configuredWindow,500000);
  assert.equal(initial.autoCompactLimit,420000);
  fs.appendFileSync(file,'[projects.'+JSON.stringify(project)+']\ntrust_level="trusted"\n');
  assert.equal((await load()).configuredWindow,550000);
  fs.unlinkSync(projectFile);
  assert.equal((await load()).configuredWindow,500000);
  fs.writeFileSync(file,'# model_context_window=1\n[other]\nmodel_auto_compact_token_limit=1');
  assert.equal((await load()).autoCompactLimit,null);
});

const at = (ms, row) => ({timestamp:new Date(1700000000000+ms).toISOString(),...row});
const event = (ms,type,fields={}) => at(ms,{type:'event_msg',payload:{type,...fields}});
const sample = (ms,out) => {
  const row=usage(40000);
  row.payload.info.last_token_usage.output_tokens=out;
  return at(ms,row);
};
const start=event(0,'task_started');
const item=(ms,type)=>event(ms,'item_completed',{item:{type}});

test('Codex completion timing takes priority without decoding or trusting the response text',t=>{
  const body='PRIVATE_BODY'+'x'.repeat(2000)+',"time_to_first_token_ms":1';
  const parse=JSON.parse;
  t.mock.method(JSON,'parse',(raw,...args)=>{
    assert.ok(!raw.includes('PRIVATE_BODY'));
    return parse(raw,...args);
  });
  const timing=fields=>telemetry.parseRolloutTail(jsonl(start,item(300,'UserMessage'),
    item(4200,'AgentMessage'),sample(10000,400),event(10100,'task_complete',{last_agent_message:body,...fields})));
  const result=timing({duration_ms:10100,time_to_first_token_ms:3876});
  assert.equal(result.tokenCount.ttftSeconds,3.88);
  assert.equal(result.tokenCount.latestTps,40);
  assert.equal(timing({}).tokenCount.ttftSeconds,4.2);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_BODY/);
});

test('active thread recovers turn timing on either side of an oversized tool result',t=>{
  const {write,read}=fixture(t);
  const large={type:'response_item',payload:{type:'function_call_output',output:'x'.repeat(1300000)}};
  for (const records of [[large,sample(10000,400)],[sample(10000,400),large]]) {
    const id=randomUUID();
    const file=write(id,start,item(2300,'AgentMessage'),...records);
    const active=read(id);
    assert.equal(active.latestTps,40);
    assert.equal(active.ttftSeconds,2.3);
    fs.appendFileSync(file,jsonl(event(11000,'task_complete',{time_to_first_token_ms:1904})));
    const done=read(id);
    assert.equal(done.ttftSeconds,1.9);
    assert.equal(done.latestTps,40);
    fs.appendFileSync(file,jsonl(event(12000,'task_started'),large));
    const next=read(id);
    assert.equal(next.lastUsage.totalTokens,40000);
    assert.equal(next.latestTps,null);
    assert.equal(next.ttftSeconds,null);
  }
});

test('compression and forked usage do not inherit response timing',t=>{
  const {write,read}=fixture(t),parent=randomUUID(),child=randomUUID();
  write(parent,start,item(1000,'AgentMessage'),sample(10000,400),event(11000,'task_complete',{time_to_first_token_ms:900}));
  write(child,meta(parent,2));
  assert.equal(read(child).latestTps,null);
  assert.equal(read(child).ttftSeconds,null);
  const compressed=telemetry.parseRolloutTail(jsonl(start,item(400,'UserMessage'),marker,
    sample(6000,0),item(6100,'ContextCompaction'),event(6200,'task_complete',{duration_ms:6200})));
  assert.equal(compressed.tokenCount.ttftSeconds,null);
  assert.equal(compressed.tokenCount.latestTps,null);
});

test('oversized final message preserves the reported first token and both rate intervals',t=>{
  const {write,read}=fixture(t),id=randomUUID();
  write(id,start,sample(5000,100),sample(10000,300),
    event(10500,'task_complete',{last_agent_message:'x'.repeat(1400000),time_to_first_token_ms:1207}));
  const result=read(id);
  assert.equal(result.ttftSeconds,1.21);
  assert.equal(result.latestTps,60);
  assert.equal(result.avgTps,40);
});


function cumulative(ms,out,total) {
  const row=sample(ms,out);
  row.payload.info.total_token_usage={output_tokens:total,total_tokens:total+1000};
  return row;
}

test('replayed totals retain the original clock, rates use deltas and TTFT has provenance', t=>{
  const {read,write}=fixture(t), id=randomUUID();
  const rows=[start,cumulative(5000,200,300),cumulative(6000,200,300)];
  const first=telemetry.parseRolloutTail(jsonl(...rows)).tokenCount;
  assert.equal(first.latestTps,40);
  assert.equal(first.avgTps,40);
  assert.equal(first.ttftSource,'estimated');
  write(id,...rows,cumulative(7000,200,340),event(7200,'task_complete',{time_to_first_token_ms:1234}),
    event(8000,'task_started'),sample(10000,100),event(11000,'task_complete',{time_to_first_token_ms:800}));
  const sess=read(id);
  assert.equal(sess.ttftSource,'reported');
  assert.deepEqual(sess.recentTurns.map(x=>[x.latestTps,x.ttftSeconds]),[[20,1.23],[50,0.8]]);
});

test('home stats stream large logs, resume at whole rows and rebuild after truncation or bad cache',async t=>{
  const {homeDir,root}=fixture(t), id=randomUUID();
  const file=path.join(root,'sessions',id+'.jsonl');
  fs.writeFileSync(file,jsonl(cumulative(5000,100,100)));
  fs.truncateSync(file,65*1024*1024);
  const append=jsonl(cumulative(6000,120,220));
  fs.appendFileSync(file,'\n'+append.slice(0,60));
  const total=async()=>Object.values((await aggregateHomeStats(homeDir)).records[0].days)[0].t;
  assert.equal(await total(),1100);
  fs.appendFileSync(file,append.slice(60));
  const original=fs.readSync;
  let bytes=0;
  const hook=t.mock.method(fs,'readSync',(...args)=>{const n=original(...args);bytes+=n;return n;});
  assert.equal(await total(),1220);
  assert.ok(bytes<3000000,'append must not rescan 65 MiB');
  hook.mock.restore();
  fs.writeFileSync(file,jsonl(cumulative(3000,50,50)));
  assert.equal(await total(),1050);
  const cache=path.join(homeDir,'.codex-prism','home-stats-cache.json');
  fs.writeFileSync(cache,'{broken');
  assert.equal(await total(),1050);
  assert.ok(JSON.parse(fs.readFileSync(cache)).files);
});

test('home signature follows project, archive and agent metadata without token changes',async t=>{
  const {homeDir,root}=fixture(t);
  const db=new DatabaseSync(path.join(root,'state_5.sqlite'));
  t.after(()=>db.close());
  db.exec('ALTER TABLE threads ADD COLUMN cwd TEXT; ALTER TABLE threads ADD COLUMN archived INTEGER; ALTER TABLE threads ADD COLUMN source TEXT; ALTER TABLE threads ADD COLUMN tokens_used INTEGER; ALTER TABLE threads ADD COLUMN updated_at INTEGER');
  db.prepare('INSERT INTO threads(id,cwd,archived,tokens_used,updated_at) VALUES(?,?,0,100,1700000000)').run(randomUUID(),'/test/a');
  let snap=await aggregateHomeStats(homeDir);
  for (const change of ["cwd='/test/b'",'archived=1',"source='subagent'"]) {
    db.exec('UPDATE threads SET '+change);
    const next=await aggregateHomeStats(homeDir);
    assert.notEqual(snap.sig,next.sig);
    assert.equal(next.records[0].estimated,true);
    snap=next;
  }
});

test('alert preferences and performance restore points are validated',()=>{
  assert.equal(normalizeConfig({contextWarning:0}).contextWarning,0);
  assert.equal(normalizeConfig({contextWarning:91}).contextWarning,80);
  assert.equal(normalizeConfig({performanceRestore:{enabled:false}}).performanceRestore,null);
});

test('home cache checks the cursor, handles missing LFs and invalidates on rewrite',async t=>{
  const {homeDir,root}=fixture(t);
  const file=path.join(root,'sessions',randomUUID()+'.jsonl');
  const total=async()=>Object.values((await aggregateHomeStats(homeDir)).records[0].days)[0].t;
  const cache=path.join(homeDir,'.codex-prism','home-stats-cache.json');
  fs.writeFileSync(file,jsonl(cumulative(3000,50,50)).trimEnd());
  assert.equal(await total(),1050);
  fs.appendFileSync(file,'\n'+jsonl(cumulative(4000,30,80)));
  assert.equal(await total(),1080);
  const snapshot=JSON.parse(fs.readFileSync(cache));
  const entry=Object.values(snapshot.files)[0];
  Object.values(entry.summary.days)[0].t=9999;
  fs.writeFileSync(cache,JSON.stringify(snapshot));
  assert.equal(await total(),1080);
  fs.writeFileSync(file,jsonl(cumulative(3000,50,50),cumulative(4000,40,90)));
  assert.equal(await total(),1090);
});

test('recent timing history caps at eight completed turns and stops at compression',()=>{
  const rows=Array.from({length:10},(_,i)=>[
    event(i*3000,'task_started'),sample(i*3000+1000,10+i),event(i*3000+1500,'task_complete')
  ]).flat();
  assert.deepEqual(telemetry.parseRolloutTail(jsonl(...rows)).recentTurns.map(t=>t.latestTps),[12,13,14,15,16,17,18,19]);
  assert.equal(telemetry.parseRolloutTail(jsonl(...rows,marker,...rows.slice(-3))).recentTurns.length,1);
});

test('normal and oversized compaction records preserve the event time without decoding replacement history',t=>{
  const {write,read}=fixture(t);
  const timestamp='2026-12-15T12:10:00Z';
  const parse=JSON.parse;
  let decoded=0;
  t.mock.method(JSON,'parse',(raw,...args)=>{
    if(typeof raw==='string' && raw.includes('PRIVATE_REPLACEMENT'))decoded++;
    return parse(raw,...args);
  });
  for(const size of [20,1800000]){
    const id=randomUUID();
    const file=write(id,usage(91000),{timestamp,...marker,payload:{replacement_history:['PRIVATE_REPLACEMENT'+'x'.repeat(size)]}});
    assert.equal(read(id)?.compactedAt,Date.parse(timestamp));
    if(size===20){
      fs.appendFileSync(file,jsonl({timestamp:'2026-12-15T12:10:01Z',...usage(6000,4)}));
      const after=read(id);
      assert.equal(after.compactedAt,Date.parse(timestamp));
      assert.equal(after.lastUsage.totalTokens,6000);
    }
  }
  assert.equal(decoded,0);
});

test('compaction envelope ignores replacement history and field order in forks',t=>{
  const {write,read}=fixture(t);
  const parse=JSON.parse;
  let decoded=0;
  t.mock.method(JSON,'parse',(raw,...args)=>{
    if(typeof raw==='string' && raw.includes('PRIVATE_REPLACEMENT')) decoded++;
    return parse(raw,...args);
  });
  for(const size of [20,1800000]){
    const payload={replacement_history:[{ordinal:10,type:'compacted',text:'PRIVATE_REPLACEMENT"}]'+'x'.repeat(size)}]};
    for(const boundary of [{type:'compacted',payload,ordinal:3},{payload,ordinal:3,type:'compacted'}]){
      const parent=randomUUID(),before=randomUUID(),after=randomUUID();
      write(parent,usage(91000),boundary);
      write(before,meta(parent,3));write(after,meta(parent,4));
      assert.equal(read(before)?.lastUsage.totalTokens,91000);
      assert.equal(read(after)?.compacted,true);
    }
  }
  assert.equal(decoded,0);
  const parent=randomUUID(),child=randomUUID();
  write(parent,usage(91000),{type:'compacted',payload:{}});
  write(child,meta(parent,4));
  assert.equal(read(child)?.lastUsage??null,null);
});

test('deep recovery merges the compaction time with a fresh count in the fast tail',t=>{
  const {write,read}=fixture(t),id=randomUUID();
  const timestamp='2026-12-15T12:10:00Z';
  write(id,{timestamp,...marker,payload:{replacement_history:['x'.repeat(1800000)]}},
    {timestamp:'2026-12-15T12:10:01Z',...usage(13000,4)});
  const session=read(id);
  assert.equal(session.lastUsage.totalTokens,13000);
  assert.equal(session.compactedAt,Date.parse(timestamp));
});
