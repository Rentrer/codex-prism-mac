/* Codex Prism · GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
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
