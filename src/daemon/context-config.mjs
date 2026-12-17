/* Codex Prism · GPL-3.0-only. Resolve local limits without starting a second
 * app-server, which initializes its own databases even on config/read. */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '../vendor/smol-toml.cjs';

const positive = n => Number.isSafeInteger(n) && n > 0 ? n : null;
const systemFile = '/etc/codex/config.toml';
const projectFile = dir => path.join(dir,'.codex','config.toml');

function layers(homeDir,cwd) {
  const files = [systemFile,projectFile(homeDir)];
  const parents = [];
  for (let dir=cwd; dir && dir!=='/'; dir=path.dirname(dir)) {
    if (dir!==homeDir) parents.push(dir);
  }
  return {files,parents};
}

function signature({files,parents}) {
  return [...files,...parents.map(projectFile)].map(file=>{
    const stat=fs.statSync(file,{throwIfNoEntry:false});
    return stat ? [stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join('/') : '';
  }).join('|');
}

function readFile(file) {
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if (!stat) return {};
  if (!stat.isFile() || stat.size>2_000_000) throw Error('Unsupported config');
  return parse(fs.readFileSync(file,'utf8'));
}

function localLimits({files,parents}) {
  const [system,user] = files.map(readFile);
  const projects = {...system.projects,...user.projects};
  const trusted = parents.find(dir=>Object.hasOwn(projects,dir));
  const configs = [system,user];
  if (trusted && projects[trusted]?.trust_level==='trusted') {
    for (const dir of parents.slice(0,parents.indexOf(trusted)+1).reverse()) {
      configs.push(readFile(projectFile(dir)));
    }
  }
  const merged=Object.assign({},...configs);
  const profile=merged.profile;
  if (typeof profile==='string') {
    for (const config of configs) {
      if (config.profiles && Object.hasOwn(config.profiles,profile)) Object.assign(merged,config.profiles[profile]);
    }
  }
  return merged;
}

export function createLimitResolver(homeDir,query) {
  const cache=new Map();
  return async directory=>{
    const cwd=directory && path.isAbsolute(directory) ? path.resolve(directory) : '';
    try {
      const paths=layers(homeDir,cwd);
      const stamp=signature(paths);
      const previous=cache.get(cwd);
      if (previous?.stamp===stamp) return previous.value;
      const result=query ? await query(cwd) : localLimits(paths);
      const value={
        configuredWindow:positive(result.model_context_window),
        autoCompactLimit:positive(result.model_auto_compact_token_limit),
        configResolved:true,
      };
      if (cache.size>=16) cache.delete(cache.keys().next().value);
      cache.set(cwd,{stamp,value});
      return value;
    } catch { return {}; }
  };
}
