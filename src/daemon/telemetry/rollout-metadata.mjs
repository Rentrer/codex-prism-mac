/* Codex Prism · GPL-3.0-only */
// Paths that may contribute metadata. A payload can precede its discriminator.
// Keep only bounded scalars on these paths, then project by the actual record type.
const usage = {input_tokens:1,cached_input_tokens:1,output_tokens:1,reasoning_output_tokens:1,total_tokens:1};
const windowFields = {used_percent:1,window_minutes:1,resets_at:1};
const fields = {
  type:1, timestamp:1, ordinal:1,
  payload:{
    type:1, role:1, item:{type:1}, time_to_first_token_ms:1,
    cwd:1, model:1, effort:1, parent_thread_id:1, forked_from_id:1, forked_from_ordinal_exclusive:1,
    source:{subagent:1},
    info:{model_context_window:1,last_token_usage:usage,total_token_usage:usage},
    rate_limits:{
      primary:windowFields, secondary:windowFields, credits:{has_credits:1,unlimited:1,balance:1},
      limit_id:1, limit_name:1, plan_type:1,
    },
  },
};

function project({type,timestamp,ordinal,payload:p}) {
  const header={type,timestamp,ordinal};
  if (type==='compacted') return header;
  if (!p || typeof p!=='object') return null;
  const kind=p.type;
  let payload;
  if (type==='turn_context') {
    payload={cwd:p.cwd,model:p.model,effort:p.effort};
  } else if (type==='session_meta') {
    payload={cwd:p.cwd,parent_thread_id:p.parent_thread_id,forked_from_id:p.forked_from_id,
      forked_from_ordinal_exclusive:p.forked_from_ordinal_exclusive,
      subagent:p.source==='subagent' || Boolean(p.source?.subagent)};
  } else if (type==='response_item') {
    if (typeof kind!=='string') return null;
    payload={type:kind,role:p.role};
  } else if (type==='event_msg') {
    payload={type:kind};
    switch (kind) {
      case 'token_count': payload.info=p.info; payload.rate_limits=p.rate_limits; break;
      case 'task_complete': payload.time_to_first_token_ms=p.time_to_first_token_ms; break;
      case 'item_completed': payload.itemType=p.item?.type; break;
      case 'user_message': case 'task_started': case 'turn_aborted': case 'context_compacted': break;
      default: return null;
    }
  } else return null;
  return {...header,payload};
}

// Accept a string or a stream of string chunks for large rows. Only schema
// objects recurse. Skip message bodies, tools and history at arbitrary depth
// without constructing strings, arrays or objects from their contents.
export function rolloutMetadata(input) {
  const chunks=typeof input==='string' ? null : input[Symbol.iterator]();
  let text=chunks ? '' : input, at=0;
  const stringSpecial=/["\\\x00-\x1f]/g, structural=/[{}\[\]"]/g;
  function peek() {
    while (at>=text.length) {
      const next=chunks?.next();
      if (!next || next.done) return '';
      text=next.value;
      at=0;
    }
    return text[at];
  }
  function space() {
    let c=peek();
    while (c===' ' || c==='\t' || c==='\r' || c==='\n') { at++; c=peek(); }
    return c;
  }
  function invalid() { throw SyntaxError('Incomplete rollout metadata'); }
  function quoted(limit) {
    at++;
    let raw='';
    while (peek()) {
      stringSpecial.lastIndex=at;
      const match=stringSpecial.exec(text);
      const end=match ? match.index : text.length;
      if (limit && raw.length+end-at<=limit) raw+=text.slice(at,end);
      else limit=0;
      at=end;
      if (!match) continue;
      const c=text[at++];
      if (c==='"') return limit ? JSON.parse('"'+raw+'"') : undefined;
      if (c!=='\\' || !peek()) invalid();
      if (limit) raw+='\\'+text[at];
      at++;
    }
    invalid();
  }
  function skipContainer() {
    let depth=1;
    at++;
    while (peek()) {
      structural.lastIndex=at;
      const match=structural.exec(text);
      if (!match) { at=text.length; continue; }
      at=match.index;
      const c=text[at];
      if (c==='"') { quoted(0); continue; }
      at++;
      if (c==='{' || c==='[') depth++;
      else if (--depth===0) return;
    }
    invalid();
  }
  function scalar() {
    let raw='', c=peek();
    while (c && c>' ' && c!==',' && c!=='}') {
      if (raw.length>=64) invalid();
      raw+=c; at++; c=peek();
    }
    if (raw==='null') return undefined;
    if (raw==='true' || raw==='false') return raw==='true';
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(raw)) invalid();
    return Number(raw);
  }
  function object(schema, target) {
    if (space()!=='{') invalid();
    at++;
    if (space()==='}') { at++; return; }
    for (;;) {
      if (space()!=='"') invalid();
      const key=quoted(128);
      if (space()!==':') invalid();
      at++;
      const c=space();
      const rule=Object.hasOwn(schema,key) ? schema[key] : null;
      if (c==='{' && typeof rule==='object' && rule) {
        object(rule, target[key]={});
      } else if (c==='{' || c==='[') {
        skipContainer();
        if (rule && key==='subagent') target[key]=true;
      } else {
        const value=c==='"' ? quoted(rule ? (key==='cwd' ? 8192 : 512) : 0) : scalar();
        if (rule===1 || (rule && key==='source')) target[key]=value;
      }
      const next=space();
      at++;
      if (next==='}') return;
      if (next!==',') invalid();
    }
  }
  const root={};
  try {
    object(fields,root);
    if (space()) invalid();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    // A recognized, partially written compaction still blocks stale counts.
    if (root.type!=='compacted' && !(root.type==='event_msg' && root.payload?.type==='context_compacted')) return null;
  }
  return project(root);
}
