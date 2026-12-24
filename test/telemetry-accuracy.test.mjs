/* Codex Prism · GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import {parseRolloutTail,rolloutMetadata,readCodexTelemetry} from '../src/daemon/codex-telemetry.mjs';
import {parseRolloutUsage,aggregateHomeStats,toLocalDayKey} from '../src/daemon/codex-home-stats.mjs';

const today = new Date(2026,5,10,10).toISOString();
const day = toLocalDayKey(Date.parse(today));
const event = (type,fields={})=>({payload:{...fields,type},timestamp:today,type:'event_msg'});
const usage = (n,fields={})=>event('token_count',{...fields,info:{
  last_token_usage:{input_tokens:n, cached_input_tokens:0,total_tokens:n},
  total_token_usage:{input_tokens:n,total_tokens:n}, model_context_window:100000,
},rate_limits:{primary:{used_percent:27,window_minutes:300}}});
const response = role=>({payload:{content:[{type:'input_text',text:'PRIVATE_BODY'}],role,type:'message'},timestamp:today,type:'response_item'});
const lines = (...rows)=>rows.map(row=>JSON.stringify(row)+'\n').join('');
function fixture(t) {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(),'prism-accuracy-'));
  t.after(()=>fs.rmSync(homeDir,{recursive:true,force:true}));
  const root=path.join(homeDir,'.codex');
  fs.mkdirSync(path.join(root,'sessions'),{recursive:true});
  const file=id=>path.join(root,'sessions','rollout-'+id+'.jsonl');
  return {homeDir,root,file,cache:path.join(homeDir,'.codex-prism','home-stats-cache.json')};
}

test('Home history never rescans rollout tails for quotas supplied by live telemetry',async t=>{
  const {homeDir,file}=fixture(t);
  const id=randomUUID(), pathToLog=file(id);
  fs.writeFileSync(pathToLog,lines(usage(72)));
  assert.equal(readCodexTelemetry({homeDir,threadId:id,force:true}).rateLimits.primary.usedPercent,27);
  const opens=[];
  const open=fs.openSync;
  t.mock.method(fs,'openSync',function(path,...args){
    if(path===pathToLog) opens.push(path);
    return open(path,...args);
  });
  const history=await aggregateHomeStats(homeDir);
  assert.equal(history.records[0].days[day].t,72);
  assert.equal('rateLimits' in history,false);
  assert.equal(opens.length,1);
  assert.equal((await aggregateHomeStats(homeDir)).sig,history.sig);
  assert.equal(opens.length,1,'unchanged history must use its numeric cache');
});

test('only structural types route rollout rows, even with reordered fields and marker collisions',()=>{
  for (const extra of ['response_item','agent_message','user_message','task_complete','item_completed',
    {response_item:1,agent_message:2,type:'compacted',payload:{type:'task_started'}},'"}] "response_item"']) {
    const rows=lines(usage(1),{payload:{extra,model:'最新',effort:'high'},type:'turn_context'},usage(42,{extra}));
    const tail=parseRolloutTail(rows);
    assert.equal(tail.tokenCount?.lastUsage.totalTokens,42);
    assert.equal(tail.turnContext?.model,'最新');
    assert.equal(tail.rateLimits?.primary.usedPercent,27);
    assert.equal(tail.turns,0);
    assert.equal(parseRolloutUsage(rows).days[day].t,42);
  }
});

test('content, unknown layouts, nested keys and replacement history never reach JSON.parse or metadata', t=>{
  const secret='PRIVATE_BODY';
  const parse=JSON.parse, decoded=[];
  t.mock.method(JSON,'parse',(s,...args)=>{
    if (String(s).includes(secret)) decoded.push(1);
    return parse(s,...args);
  });
  const nested={type:'token_count',info:{last_token_usage:{total_tokens:98}},role:'assistant',time_to_first_token_ms:17};
  const rows=[
    {type:'future',payload:{...nested,text:secret}},event('future',{arguments:secret}),
    event('task_complete',{last_agent_message:secret,extra:nested}),
    {type:'turn_context',payload:{model:'safe',developer_instructions:secret}},
    {type:'response_item',payload:{type:'function_call',arguments:secret}},
    {type:'compacted',payload:{replacement_history:[secret,nested]}},usage(8,{extra:secret}),
  ];
  const metadata=rows.map(r=>rolloutMetadata(JSON.stringify(r)));
  assert.equal(decoded.length,0);
  assert.doesNotMatch(JSON.stringify(metadata),/PRIVATE_BODY/);
  assert.equal(metadata[0],null);
  assert.equal(metadata[1],null);
  assert.equal(metadata[2].payload.time_to_first_token_ms,undefined);
  assert.equal(parseRolloutTail(lines(...rows)).totalSteps,1);
});

test('escaped keys, deep decoys, malformed tails and split strings preserve only valid usage',()=>{
  const row=JSON.stringify(usage(123)).replace('"token_count"','"token\\u005fcount"').replace('"payload"','"pay\\u006coad"');
  assert.equal(parseRolloutTail(row).tokenCount?.lastUsage.totalTokens,123);
  assert.equal(parseRolloutUsage(row).days[day].t,123);
  const deep='['.repeat(6000)+'{"type":"compacted"}'+']'.repeat(6000);
  const trick=JSON.stringify(usage(91,{extra:null})).replace('"extra":null','"extra":'+deep);
  assert.equal(parseRolloutTail(trick+'\n'+JSON.stringify(usage(97)).slice(0,-1)).tokenCount.lastUsage.totalTokens,91);
  assert.equal(parseRolloutTail(lines(usage(88))+'{"type":"compacted","payload":{').compacted,true);
});

test('late session source and fork metadata survive previous cwd, collisions and reordered fields',t=>{
  const {homeDir,file}=fixture(t);
  const parent=randomUUID(),child=randomUUID();
  const meta={payload:{extra:'response_item',forked_from_id:parent,forked_from_ordinal_exclusive:3,source:{subagent:{thread_spawn:{}}}},type:'session_meta'};
  const childRows=lines({type:'turn_context',payload:{cwd:'/test/project',model:'demo'}},meta);
  const result=parseRolloutUsage(childRows);
  assert.equal(result.project,'project');
  assert.equal(result.subagent,true);
  fs.writeFileSync(file(parent),lines({type:'turn_context',ordinal:1,payload:{model:'parent-only'}},
    {...usage(18),ordinal:2},{...usage(777),ordinal:3}));
  fs.writeFileSync(file(child),childRows);
  assert.equal(readCodexTelemetry({homeDir,threadId:child}).session?.lastUsage?.totalTokens,18);
  const withoutModel=randomUUID();
  fs.writeFileSync(file(withoutModel),lines(meta));
  const inherited=readCodexTelemetry({homeDir,threadId:withoutModel,force:true}).session;
  assert.equal(inherited.lastUsage.totalTokens,18);
  assert.equal(inherited.model,'');
});

test('user echoes count once in either order, and tokens alone never create a message',()=>{
  const user=event('user_message',{message:'PRIVATE_BODY'});
  for (const rows of [[user,response('user')],[response('user'),user],[response('user')],[user]]) {
    const parsed=parseRolloutUsage(lines(usage(10),...rows,response('assistant')));
    assert.equal(parsed.messages,2);
    assert.equal(parsed.days[day].m,2);
  }
  const tokens=parseRolloutUsage(lines(usage(11),usage(22)));
  assert.equal(tokens.messages,0);
  assert.equal(tokens.days[day].m,0);
});

function runtime(name,expr,globals={}) {
  return vm.runInNewContext(fs.readFileSync(new URL('../src/runtime/'+name+'.js',import.meta.url),'utf8')+'\n'+expr,globals);
}
test('recent totals never fall back to lifetime messages, and all-time respects explicit zero',()=>{
  const aggregate=runtime('home/aggregate','createHomeAggregate({fmtInt:String,dayKeyFromDate}).aggregate',{
    config:{language:'en'},de:{lang:'en'},dayKeyFromDate:d=>toLocalDayKey(d.getTime()),text:(_,en)=>en,
  });
  const now=toLocalDayKey(Date.now());
  const data=(activeRange,days)=>aggregate({records:[{messages:17,days}]},{
    activeRange,activeProject:'all',agentScope:'all',heatDays:182,bookPick:0,selectedDay:now,
  }).data;
  const days={'2020-01-01':{m:17,t:1},[now]:{m:0,t:10}};
  for (const key of ['7d','30d']) {
    const recent=data(key,days);
    assert.equal(recent.messages,0);
    assert.equal(recent.totalTokens,10);
    assert.equal(recent.dayDetail.messages,0);
  }
  assert.equal(data('all',days).messages,17);
  assert.equal(data('all',{[now]:{m:0,t:10}}).messages,0);
  assert.equal(data('all',{[now]:{t:10}}).messages,17);
});

test('incremental Home readings retract a provisional user echo, rebuild old cache and exclude bodies',async t=>{
  const {homeDir,file,cache}=fixture(t);
  const log=file(randomUUID());
  fs.writeFileSync(log,lines(response('user'),response('assistant')));
  const read=async()=> (await aggregateHomeStats(homeDir)).records[0];
  assert.equal((await read()).messages,2);
  fs.appendFileSync(log,lines(event('user_message',{message:'PRIVATE_BODY'}),usage(72)));
  const updated=await read();
  assert.equal(updated.messages,2);
  assert.equal(updated.days[day].m,2);
  assert.equal(updated.days[day].t,72);
  const raw=fs.readFileSync(cache,'utf8');
  assert.doesNotMatch(raw,/PRIVATE_BODY/);
  const old=JSON.parse(raw);
  old.version=5;
  const entry=Object.values(old.files)[0];
  entry.summary.messages=63;
  entry.summary.days[day].m=63;
  entry.digest=createHash('sha256').update(JSON.stringify(entry.summary)).digest('hex').slice(0,12);
  fs.writeFileSync(cache,JSON.stringify(old));
  assert.deepEqual(await read(),updated);
  assert.ok(JSON.parse(fs.readFileSync(cache)).version>5);
});

test('SQLite uses the newest numbered database, ignores backups and never invents messages',async t=>{
  const {homeDir,root,file}=fixture(t);
  const id=randomUUID(),onlyDb=randomUUID();
  const earlier=new Date(2026,4,1,12);
  fs.writeFileSync(file(id),lines({...response('assistant'),timestamp:earlier.toISOString()}));
  for (const [name,total] of [['state.sqlite',1],['state_9.sqlite',9],['state_10.sqlite',10],['state_backup.sqlite',99]]) {
    const db=new DatabaseSync(path.join(root,name));
    try {
      db.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, tokens_used INTEGER, updated_at_ms INTEGER, cwd TEXT, rollout_path TEXT)');
      const insert=db.prepare('INSERT INTO threads VALUES(?,?,?,?,?)');
      insert.run(id,total,Date.parse(today),'/test/project',file(id));
      insert.run(onlyDb,total,Date.parse(today),'/test/other',null);
    } finally { db.close(); }
  }
  fs.mkdirSync(path.join(root,'state_11.sqlite'));
  const records=(await aggregateHomeStats(homeDir)).records;
  assert.equal(records.length,2);
  for (const rec of records) {
    assert.equal(rec.days[day].t,10);
    assert.equal(rec.days[day].m,0);
    assert.equal(rec.estimated,true);
  }
  const project=records.find(r=>r.project==='project');
  assert.equal(project.days[toLocalDayKey(+earlier)].m,1);
  assert.equal(project.messages,1);
  assert.equal(records.find(r=>r.project==='other').messages,0);
});

test('oversized bodies preserve trailing metadata, TTFT, UTF-8 and compaction barriers',async t=>{
  const {homeDir,file}=fixture(t);
  const id=randomUUID(),log=file(id);
  const large='PRIVATE_BODY'+('\\\"}中'.repeat(230000));
  const complete=event('task_complete',{last_agent_message:large,time_to_first_token_ms:1234});
  const turn={payload:{extra:large,model:'中文模型',cwd:'/demo/项目'},type:'turn_context'};
  const msg={payload:{content:[large],role:'user',type:'message'},timestamp:today,type:'response_item'};
  fs.writeFileSync(log,lines(turn,msg,usage(79),complete));
  const rec=(await aggregateHomeStats(homeDir)).records[0];
  assert.equal(rec.messages,1);
  assert.equal(rec.project,'项目');
  assert.equal(rec.model,'中文模型');
  assert.equal(rec.days[day].t,79);
  const read=()=>readCodexTelemetry({homeDir,threadId:id,force:true});
  const snapshot=read();
  assert.equal(snapshot.session.ttftSeconds,1.23);
  assert.equal(snapshot.session.model,'中文模型');
  assert.equal(snapshot.rateLimits?.primary.usedPercent,27);
  fs.appendFileSync(log,lines(event('context_compacted',{replacement_history:[large]})));
  const after=read().session;
  assert.equal(after.compacted,true);
  assert.equal(after.lastUsage??null,null);
});

test('the streaming scanner handles every split position and does not accept nested type or timing',()=>{
  const row=JSON.stringify({payload:{content:[{type:'compacted',text:'a"b\\c'}],type:'task_complete',
    nested:{time_to_first_token_ms:12},time_to_first_token_ms:456},ordinal:9,type:'event_msg'});
  const expected=rolloutMetadata(row);
  assert.equal(expected.payload.time_to_first_token_ms,456);
  assert.equal(expected.ordinal,9);
  for (let at=0;at<=row.length;at++) {
    assert.deepEqual(rolloutMetadata([row.slice(0,at),'',row.slice(at)]),expected);
  }
});

test('quota deadlines invalidate only expired windows and preserve confirmed 100% readings',()=>{
  const resolve=runtime('telemetry/quota-windows','resolveQuotaWindows',{text:(_,en)=>en});
  const now=Date.now();
  const weekly={windowMinutes:10080,remainingPercent:0,resetsAt:now};
  const short={windowMinutes:300,remainingPercent:87,resetsAt:now+600000};
  const q=resolve({primary:weekly,secondary:short},true,now);
  assert.equal(q.windows[0].lbl,'5h');
  assert.equal(q.windows[1].value,'Pending');
  assert.equal(q.lead.detail,'87% · 10m');
  assert.equal(q.warn,0);
  assert.equal(q.pace,'pending');
  assert.equal(q.nextReset,short.resetsAt);
  assert.equal(resolve({primary:weekly,secondary:short},true,now-1).paceLabel,'Weekly Depleted');
  assert.equal(resolve({primary:weekly,secondary:short},true,short.resetsAt).nextReset,0);
  const fresh=resolve({secondary:{...weekly,remainingPercent:100,resetsAt:now+604800000}},true,now);
  assert.equal(fresh.lead.detail,'100% · 7d');
  assert.equal(fresh.pace,'ok');
  assert.equal(resolve({primary:{remainingPercent:null}},true,now),null);
  assert.equal(resolve({primary:{remainingPercent:0,windowMinutes:1440}},true,now).lead.lbl,'24h');
});

test('quota deadline timer replaces superseded deadlines and disarms on unmount',()=>{
  const timers=new Map();
  let ticks=0, counter=0;
  const watch=runtime('telemetry/quota-windows','createQuotaExpiry(refresh)',{
    Date:{now:()=>1000},refresh:()=>ticks++,
    setTimeout(fn,ms){timers.set(++counter,{fn,ms});return counter;},
    clearTimeout(id){timers.delete(id);},
  });
  watch(2000);
  watch(2000);
  assert.equal(counter,1);
  watch(2400);
  assert.equal(timers.size,1);
  assert.equal(timers.get(2).ms,1400);
  watch();
  assert.equal(timers.size,0);
  watch(3000);
  timers.get(3).fn();
  assert.equal(ticks,1);
});

test('query bridge tries anchor selectors in priority order and supports both limit ID maps',()=>{
  const seen=[],received=[];
  let listener;
  const snapshot=(key,ts)=>({queryKey:['rate-limit-status','codex'],state:{
    status:'success',dataUpdatedAt:ts,data:{[key]:{codex:{primary:{used_percent:12}}}},
  }});
  const cache={
    getAll:()=>[snapshot('rate_limits_by_limit_id',100)],
    subscribe(fn){listener=fn;return ()=>{listener=null;};},
  };
  const node={__reactFiber$test:{memoizedProps:{client:{getQueryCache:()=>cache}}}};
  const bridge=runtime('vial/query-cache-bridge','createVialQueryBridge({},ingest)',{
    doc:{querySelector(selector){seen.push(selector);return selector==='nav button' ? node : {};}},
    disposed:false,ingest:(data,ts)=>received.push([Object.keys(data)[0],ts]),
  });
  assert.equal(bridge.ensureQueryCacheBridge(),true);
  listener({type:'updated',query:snapshot('rateLimitsByLimitId',101)});
  listener({type:'updated',query:{...snapshot('rateLimitsByLimitId',102),queryKey:['rate-limit-status','image-generation']}});
  assert.deepEqual(seen.slice(-2),['main button','nav button']);
  assert.deepEqual(received,[['rate_limits_by_limit_id',100],['rateLimitsByLimitId',101]]);
  bridge.destroyBridge();
  assert.equal(listener,null);
});

test('message source resets at turn and day boundaries and also works without timestamps',()=>{
  const user=event('user_message',{message:'PRIVATE_BODY'});
  const next=new Date(2026,5,11,10).toISOString();
  const parsed=parseRolloutUsage(lines(
    event('task_started'),response('user'),response('assistant'),
    event('task_started'),response('user'),user,user,response('assistant'),
    {...response('user'),timestamp:next},
  ));
  assert.equal(parsed.days[day].m,5);
  assert.equal(parsed.days[toLocalDayKey(Date.parse(next))].m,1);
  assert.equal(parsed.messages,6);
  const undated=[user,response('user'),response('assistant')].map(({type,payload})=>({type,payload}));
  assert.equal(parseRolloutUsage(lines(...undated)).messages,2);
});

test('7 and 30 local calendar days include their first day and exclude older and future records',()=>{
  const aggregate=runtime('home/aggregate','createHomeAggregate({fmtInt:String,dayKeyFromDate}).aggregate',{
    config:{language:'en'},de:{lang:'en'},dayKeyFromDate:d=>toLocalDayKey(d.getTime()),text:(_,en)=>en,
  });
  function date(offset) {
    const d=new Date();
    d.setDate(d.getDate()+offset);
    return toLocalDayKey(+d);
  }
  for (const range of [7,30]) {
    const days={};
    for (const offset of [-range,1-range,0,1]) days[date(offset)]={t:10,m:1,ms:{model:[10,10]}};
    const {data}=aggregate({records:[{days,project:'example'}]},{
      activeRange:range+'d',activeProject:'all',agentScope:'all',heatDays:182,bookPick:0,
    });
    assert.equal(data.messages,2);
    assert.equal(data.totalTokens,20);
    assert.equal(data.projects[0].tokens,20);
    assert.deepEqual(Array.from(data.modelDays,d=>d.date),[date(1-range),date(0)]);
  }
});

test('large Home rows keep UTF-8 characters split across the physical read boundary',async t=>{
  const {homeDir,file}=fixture(t);
  const prefix='{"payload":{"extra":"';
  const beforeModel='","model":"';
  const pad='x'.repeat(256*1024-prefix.length-beforeModel.length-1);
  const row=prefix+pad+beforeModel+'跨块模型"},"type":"turn_context"}\n';
  fs.writeFileSync(file(randomUUID()),row+lines(usage(28)));
  const result=(await aggregateHomeStats(homeDir)).records[0];
  assert.equal(result.model,'跨块模型');
  assert.equal(result.days[day].ms['跨块模型'][0],28);
});
