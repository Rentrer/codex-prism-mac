/* Codex Prism · GPL-3.0-only */
import { Worker } from 'node:worker_threads';

// Reuse one worker so the path, file and resolved-config caches survive polls.
export function createTelemetryWorker(homeDir) {
  let worker, serial=0;
  const pending=new Map();
  function close() {
    const active=worker;
    worker=null;
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
    return active?.terminate();
  }
  function read(options) {
    if (!worker) {
      const active=new Worker(new URL('./telemetry-worker.mjs',import.meta.url),{workerData:homeDir});
      worker=active;
      active.on('message',({id,payload})=>{
        pending.get(id)?.(payload);
        pending.delete(id);
      });
      active.on('error',()=>{ if (worker===active) close(); });
      active.on('exit',()=>{ if (worker===active) close(); });
    }
    const id=++serial;
    return new Promise(resolve=>{
      pending.set(id,resolve);
      worker.postMessage({id,options});
    });
  }
  return {read,close};
}
