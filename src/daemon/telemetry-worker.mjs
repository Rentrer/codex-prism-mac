/* Codex Prism · GPL-3.0-only */
import { parentPort, workerData } from 'node:worker_threads';
import { createContextReader } from './codex-telemetry.mjs';

const read = createContextReader(workerData);
parentPort.on('message',async ({id,options})=>{
  try { parentPort.postMessage({id,payload:await read(options)}); }
  catch { parentPort.postMessage({id,payload:null}); }
});
