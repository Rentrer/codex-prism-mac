/* Codex Prism · GPL-3.0-only */
import { Worker } from 'node:worker_threads';

// Reuse one worker so the path, file and resolved-config caches survive polls.
export function createTelemetryWorker(homeDir) {
  let worker, serial=0, closed=false;
  const pending=new Map();
  function reset() {
    const active=worker;
    worker=null;
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
    return active?.terminate();
  }
  function close() {
    closed=true;
    return reset();
  }
  function read(options) {
    if (closed) return Promise.resolve(null);
    if (!worker) {
      const active=new Worker(new URL('./telemetry-worker.mjs',import.meta.url),{workerData:homeDir});
      worker=active;
      active.on('message',({id,payload})=>{
        pending.get(id)?.(payload);
        pending.delete(id);
      });
      active.on('error',()=>{ if (worker===active) reset(); });
      active.on('exit',()=>{ if (worker===active) reset(); });
    }
    const id=++serial;
    return new Promise(resolve=>{
      pending.set(id,resolve);
      try { worker.postMessage({id,options}); }
      catch (err) { pending.delete(id); throw err; }
    });
  }
  return {read,close};
}
