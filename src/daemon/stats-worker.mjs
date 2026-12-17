/* Codex Prism · GPL-3.0-only */
import { parentPort, workerData } from 'node:worker_threads';
import { aggregateHomeStats } from './codex-home-stats.mjs';

parentPort.postMessage(await aggregateHomeStats(workerData));
