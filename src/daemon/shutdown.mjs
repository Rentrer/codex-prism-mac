/* Codex Prism · GPL-3.0-only */
import fs from 'node:fs';
import { readBoundedFileSync } from '../config/store.mjs';

// An old wake-up or an earlier instance's stop request must not stop a restart.
export function consumeStopFlag(file, id, startedAt) {
  if (!fs.existsSync(file)) return false;
  try {
    const target = readBoundedFileSync(file, 128).toString('utf8').trim();
    if (target !== id && !(/^\d+$/.test(target) && Number(target) >= startedAt)) return false;
    try { fs.unlinkSync(file); } catch {}
    return true;
  } catch { return false; }
}

// The CLI allows 15 seconds, including flag delivery and lock release. Give
// every window the same deadline, preserving removal order within a window.
export async function shutdownResources(sessions, workerStops = [], budgetMs = 6000) {
  const windows = [...sessions.values()];
  const cleanup = async (entry) => {
    const {session, connecting} = entry;
    if (entry.mediaTimer) { clearTimeout(entry.mediaTimer); entry.mediaTimer = null; }
    if (session.closed) return;
    if (connecting) { session.close(); return; }
    try { await session.removeOnNewDocument(2500); } catch {}
    if (session.closed) return;
    try {
      await session.evaluate('typeof window.__codexPrismDispose === "function" && window.__codexPrismDispose(); true;', {timeoutMs:2500});
    } catch {}
    session.close();
  };
  let timer;
  try {
    await Promise.race([
      Promise.allSettled([...windows.map(cleanup), ...workerStops]),
      new Promise(resolve => { timer = setTimeout(resolve, budgetMs); }),
    ]);
  } finally {
    clearTimeout(timer);
    for (const {session} of windows) if (!session.closed) session.close();
    sessions.clear();
  }
}
