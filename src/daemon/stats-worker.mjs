/* Codex Prism · GPL-3.0-only */
import { parentPort, workerData } from 'node:worker_threads';
import { aggregateHomeStats } from './codex-home-stats.mjs';

parentPort.on('message', async ({ id }) => {
  try {
    parentPort.postMessage({ id, snap: await aggregateHomeStats(workerData) });
  } catch (err) {
    parentPort.postMessage({ id, error: err?.message || 'Stats refresh failed' });
  }
});
