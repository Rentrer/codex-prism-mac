/* Codex Prism · GPL-3.0-only */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertNoSymlink, atomicWriteFileSync, ensureDataDirs, getPaths, readBoundedFileSync } from '../config/store.mjs';

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code !== 'ESRCH'; // Permission failures don't establish death.
  }
}

function processStart(pid) {
  try {
    return execFileSync('/bin/ps',['-p',String(pid),'-o','lstart='],{
      encoding:'utf8',timeout:2000,env:{...process.env,LC_ALL:'C',TZ:'UTC'},
    }).trim();
  } catch { return ''; }
}

const markerName = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

// Discovery is read-only. A valid owner can coexist with Finder metadata or
// damaged files. Only acquisition may retire a positively identified marker.
function inspectLock(lockDir, startOf) {
  const result = { pid:0, id:'', issue:'', stale:[] };
  let names;
  try {
    names = fs.readdirSync(assertNoSymlink(lockDir));
  } catch (err) {
    if (err.code !== 'ENOENT') result.issue = 'unreadable lock directory';
    return result;
  }
  for (const name of names) {
    const file = path.join(lockDir, name);
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile()) { result.issue = 'unexpected lock entry'; continue; }
      if (name === '.DS_Store') {
        result.finder = {file,stat};
        continue;
      }
      if (!markerName.test(name)) { result.issue = 'unknown lock entry'; continue; }
      const {pid,start} = JSON.parse(readBoundedFileSync(file, 4096).toString('utf8'));
      if (!Number.isInteger(pid) || pid < 1 || pid > 0x7fffffff || (start != null && typeof start !== 'string')) {
        result.issue = 'invalid owner record';
        continue;
      }
      const live = isPidAlive(pid);
      const actual = live && start && startOf(pid);
      if (!live || (actual && start !== actual)) {
        result.stale.push({file,stat});
        continue;
      }
      if (result.pid) {
        result.conflict = true;
        result.issue = 'conflicting owner records';
      } else {
        result.pid = pid;
        result.id = name;
      }
    } catch (err) {
      if (err.code !== 'ENOENT') result.issue = 'damaged or unreadable owner record';
    }
  }
  return result;
}

function legacyPid(pidFile) {
  try {
    const pid = Number(readBoundedFileSync(pidFile, 64).toString('utf8').trim());
    if (!isPidAlive(pid)) return 0;
    // Older releases wrote only the PID. Ignore a PID now owned by another command.
    const command = execFileSync('/bin/ps',['-p',String(pid),'-o','command='],{encoding:'utf8',timeout:2000});
    return /codex-prism\.mjs\s+daemon(?:\s|$)/.test(command) ? pid : 0;
  } catch { return 0; }
}

export function daemonStatus(homeDir = os.homedir()) {
  const {lockDir,pidFile} = getPaths(homeDir);
  const {pid,id,issue,conflict,stale} = inspectLock(lockDir, processStart);
  if (conflict) return {pid:0, id:'', issue:'conflicting owner records'};
  return {pid:pid || (issue || stale.length ? 0 : legacyPid(pidFile)), id, issue};
}

export function readExistingDaemonPid(homeDir = os.homedir()) {
  return daemonStatus(homeDir).pid;
}

function uncertainLock(lockDir, issue) {
  return Error(`Cannot establish exclusive daemon ownership (${issue}). Inspect ${lockDir} before retrying.`);
}

function retire({file,stat}, destination) {
  try {
    const current = fs.lstatSync(file);
    if (!current.isFile() || current.dev !== stat.dev || current.ino !== stat.ino || current.ctimeMs !== stat.ctimeMs) return;
    if (destination) fs.renameSync(file,destination);
    else fs.unlinkSync(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err; // Another contender may have won.
  }
}

// Publish a nonempty directory atomically. Never rename an entire existing
// lock directory: it could already belong to the next contender.
export function acquireDaemonLock(homeDir, startOf = processStart) {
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
        const owner = inspectLock(lockDir,startOf);
        if (owner.conflict || (!owner.pid && owner.issue)) throw uncertainLock(lockDir,owner.issue);
        if (owner.pid) return null;
        for (const record of owner.stale) retire(record);
        // A nonempty directory cannot be replaced. Preserve Finder's file.
        if (owner.finder) retire(owner.finder,path.join(root,'.lock-finder-'+id));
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

// A stale PID can belong to another process. Only request cooperative shutdown.
export async function stopDaemonAndWait(timeoutMs=15000, homeDir=os.homedir()) {
  const paths=ensureDataDirs(homeDir);
  function readOwner() {
    const owner=daemonStatus(homeDir);
    if (!owner.pid && owner.issue) throw uncertainLock(paths.lockDir,owner.issue);
    return owner;
  }
  const {pid,id}=readOwner();
  if(!pid) return {stopped:true,wasRunning:false};
  atomicWriteFileSync(paths.stopFlagFile,(id || String(Date.now()))+'\n');
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    if(!readOwner().pid) return {stopped:true,wasRunning:true,pid};
    await new Promise(r=>setTimeout(r,200));
  }
  throw Error('Prism shutdown timed out. Installation and removal stopped. No process was killed.');
}
