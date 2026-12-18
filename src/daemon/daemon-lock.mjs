/* Codex Prism · GPL-3.0-only */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteFileSync, ensureDataDirs, getPaths } from '../config/store.mjs';

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function processStart(pid) {
  try {
    return execFileSync('/bin/ps',['-p',String(pid),'-o','lstart='],{
      encoding:'utf8',timeout:2000,env:{...process.env,LC_ALL:'C',TZ:'UTC'},
    }).trim();
  } catch { return ''; }
}

function lockOwner(lockDir) {
  try {
    const [name] = fs.readdirSync(lockDir);
    if (!name) return null;
    const marker = path.join(lockDir,name);
    const {pid,start} = JSON.parse(fs.readFileSync(marker,'utf8'));
    const live = isPidAlive(pid);
    const actual = live && processStart(pid);
    return {marker,id:name,pid:live && (!actual || !start || actual === start) ? pid : 0};
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

// Publish a nonempty directory atomically. Only unlink the specific stale
// marker we inspected, never another contender's newly published directory.
export function acquireDaemonLock(homeDir) {
  const {root,lockDir,pidFile} = ensureDataDirs(homeDir);
  const stage = fs.mkdtempSync(path.join(root,'.lock-'));
  const id = crypto.randomUUID();
  const marker = path.join(lockDir,id);
  try {
    fs.writeFileSync(path.join(stage,id),JSON.stringify({pid:process.pid,start:processStart(process.pid)}));
    for (let attempt=0; ; attempt++) {
      try { fs.renameSync(stage,lockDir); break; }
      catch (err) {
        if (attempt>=4 || !['EEXIST','ENOTEMPTY'].includes(err.code)) throw err;
        const owner = lockOwner(lockDir);
        if (owner?.pid) return null;
        if (owner) fs.rmSync(owner.marker,{force:true});
      }
    }
  } finally { fs.rmSync(stage,{recursive:true,force:true}); }
  function release() {
    if (!fs.existsSync(marker)) return;
    fs.rmSync(pidFile,{force:true});
    fs.unlinkSync(marker);
    try { fs.rmdirSync(lockDir); } catch {} // May already belong to the next instance.
  }
  try { atomicWriteFileSync(pidFile,process.pid+'\n'); }
  catch (err) { release(); throw err; }
  return {id,release};
}

export function readExistingDaemonPid(homeDir = os.homedir()) {
  const owner = lockOwner(getPaths(homeDir).lockDir);
  if (owner) return owner.pid;
  const { pidFile } = getPaths(homeDir);
  try {
    if (!fs.existsSync(pidFile)) return 0;
    const pid = Number.parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
    if (!isPidAlive(pid)) return 0;
    // Older releases wrote only the PID. Ignore a PID now owned by another command.
    const command = execFileSync('/bin/ps',['-p',String(pid),'-o','command='],{encoding:'utf8',timeout:2000});
    return /codex-prism\.mjs\s+daemon(?:\s|$)/.test(command) ? pid : 0;
  } catch {
    return 0;
  }
}

// A stale PID can belong to another process. Only request cooperative shutdown.
export async function stopDaemonAndWait(timeoutMs=15000, homeDir=os.homedir()) {
  const paths=ensureDataDirs(homeDir);
  const owner=lockOwner(paths.lockDir);
  const pid=owner?.pid ?? readExistingDaemonPid(homeDir);
  if(!pid) return {stopped:true,wasRunning:false};
  atomicWriteFileSync(paths.stopFlagFile,(owner?.id || String(Date.now()))+'\n');
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    if(!readExistingDaemonPid(homeDir)) return {stopped:true,wasRunning:true,pid};
    await new Promise(r=>setTimeout(r,200));
  }
  throw Error('Prism shutdown timed out. Installation and removal stopped. No process was killed.');
}
