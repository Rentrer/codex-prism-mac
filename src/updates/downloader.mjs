/* Codex Prism (macOS) · GPL-3.0-only · Resumable verified asset downloader with mirror fallback */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { assertNoSymlink, atomicWriteFileSync } from '../config/store.mjs';
import { makeUpdateError } from './manifest.mjs';
import { proxyFetch } from './proxy-fetch.mjs';
import { validSafeAssetName, validSha256 } from './release.mjs';
import {
  buildReleaseSources,
  fetchWithSafeRedirects,
  isTimedOutError,
  isTransientHttpStatus,
  isTransientNetworkError,
  resolveSourceAssetUrl,
  validateReleaseSource,
} from './sources.mjs';
import { ensureUpdateDirs } from './state-store.mjs';

export function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    try {
      assertNoSymlink(filePath);
    } catch (err) {
      reject(err);
      return;
    }
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function verifyFileIntegrity(filePath, { size, sha256 }) {
  if (!fs.existsSync(filePath)) return { ok: false, reason: 'missing' };
  assertNoSymlink(filePath);
  const st = fs.lstatSync(filePath);
  if (!st.isFile()) return { ok: false, reason: 'not-file' };
  if (Number.isInteger(size) && st.size !== size) {
    return { ok: false, reason: 'size-mismatch', actualSize: st.size, expectedSize: size };
  }
  const actualHash = await computeFileSha256(filePath);
  if (actualHash !== String(sha256 || '').toLowerCase()) {
    return { ok: false, reason: 'sha256-mismatch', actualHash, expectedHash: sha256 };
  }
  return { ok: true, size: st.size, sha256: actualHash };
}

function readPartMeta(metaPath) {
  try {
    if (!fs.existsSync(metaPath)) return null;
    assertNoSymlink(metaPath);
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function removeIfExists(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}

function parseContentRange(headerValue) {
  const match = String(headerValue || '').trim().match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!match) return null;
  return {
    start: Number(match[1]),
    end: Number(match[2]),
    total: match[3] === '*' ? null : Number(match[3]),
  };
}

function classifyDownloadHttpStatus(response) {
  const status = response.status;
  if (status === 404) return makeUpdateError('unpublished', 'Release asset not found (404)', { status, transient: false });
  if (status === 429 || (status === 403 && (response.headers?.get?.('x-ratelimit-remaining') === '0' || response.headers?.has?.('retry-after')))) {
    return makeUpdateError('rate', `Download rate limited (${status})`, { status, transient: false });
  }
  if (status === 403) return makeUpdateError('denied', 'Download access denied (403)', { status, transient: false });
  if (isTransientHttpStatus(status, response.headers)) {
    return makeUpdateError('network', `Transient download error (${status})`, { status, transient: true });
  }
  return makeUpdateError('network', `Unexpected download status (${status})`, { status, transient: false });
}

export function getAssetDownloadPaths(homeDir, assetName) {
  if (!validSafeAssetName(assetName)) throw makeUpdateError('manifest', `Unsafe asset name: ${assetName}`);
  const paths = ensureUpdateDirs(homeDir);
  const filePath = path.join(paths.updateDownloadsDir, assetName);
  const partPath = filePath + '.part';
  const metaPath = filePath + '.meta.json';
  return { filePath, partPath, metaPath };
}

export function clearAssetDownloadFiles(homeDir, assetName) {
  const { filePath, partPath, metaPath } = getAssetDownloadPaths(homeDir, assetName);
  removeIfExists(partPath);
  removeIfExists(metaPath);
  removeIfExists(filePath);
}

export function pruneOldDownloadFiles(homeDir = os.homedir(), keepNames = []) {
  const paths = ensureUpdateDirs(homeDir);
  const keep = new Set();
  for (const name of Array.isArray(keepNames) ? keepNames : []) {
    if (!name || typeof name !== 'string') continue;
    keep.add(name);
    keep.add(name + '.part');
    keep.add(name + '.meta.json');
  }
  const removed = [];
  if (!fs.existsSync(paths.updateDownloadsDir)) return removed;
  for (const ent of fs.readdirSync(paths.updateDownloadsDir, { withFileTypes: true })) {
    if (keep.has(ent.name)) continue;
    const full = path.join(paths.updateDownloadsDir, ent.name);
    try {
      const st = fs.lstatSync(full);
      if (st.isFile() || st.isSymbolicLink()) {
        fs.unlinkSync(full);
        removed.push(full);
      }
    } catch {}
  }
  return removed;
}

export function checkAvailableDiskSpace(targetDir, requiredBytes, { statfsSyncImpl = fs.statfsSync } = {}) {
  const needed = Math.max(0, Number(requiredBytes) || 0);
  if (needed <= 0 || typeof statfsSyncImpl !== 'function') {
    return { ok: true, availableBytes: null, requiredBytes: needed };
  }
  let probeDir = path.resolve(targetDir);
  while (probeDir && !fs.existsSync(probeDir)) {
    const parent = path.dirname(probeDir);
    if (parent === probeDir) break;
    probeDir = parent;
  }
  let stat;
  try {
    stat = statfsSyncImpl(probeDir);
  } catch {
    return { ok: true, availableBytes: null, requiredBytes: needed };
  }
  const bsize = Number(stat?.bsize);
  const bavail = Number(stat?.bavail);
  if (!Number.isFinite(bsize) || !Number.isFinite(bavail) || bsize <= 0 || bavail < 0) {
    return { ok: true, availableBytes: null, requiredBytes: needed };
  }
  const availableBytes = bsize * bavail;
  if (availableBytes < needed) {
    const needMb = Math.max(1, Math.ceil(needed / (1024 * 1024)));
    const availMb = Math.floor(availableBytes / (1024 * 1024));
    throw makeUpdateError(
      'disk-space',
      `Insufficient disk space (need at least ${needMb} MB, available ${availMb} MB)`,
      { requiredBytes: needed, availableBytes, transient: false }
    );
  }
  return { ok: true, availableBytes, requiredBytes: needed };
}

async function downloadFromSingleSource({
  source,
  asset,
  version,
  partPath,
  metaPath,
  request,
  signal,
  connectTimeoutMs,
  stallTimeoutMs,
  maxTotalMs,
  onProgress,
}) {
  const url = resolveSourceAssetUrl(source, asset, version);
  const expectedSha = String(asset.sha256 || '').toLowerCase();
  const expectedSize = asset.size;

  // Determine whether we can safely resume from an existing .part file.
  let offset = 0;
  let etag = '';
  const meta = readPartMeta(metaPath);
  if (meta && meta.sha256 === expectedSha && meta.size === expectedSize && fs.existsSync(partPath)) {
    assertNoSymlink(partPath);
    const st = fs.lstatSync(partPath);
    if (st.isFile() && st.size > 0 && st.size < expectedSize) {
      offset = st.size;
      etag = typeof meta.etag === 'string' ? meta.etag : '';
    } else if (st.size >= expectedSize) {
      // Already full size — let caller verify directly!
      return { url, sourceId: source.id, receivedBytes: st.size, totalBytes: expectedSize, resumed: true };
    } else {
      removeIfExists(partPath);
      removeIfExists(metaPath);
    }
  } else if (fs.existsSync(partPath)) {
    removeIfExists(partPath);
    removeIfExists(metaPath);
  }

  for (let rangeRetry = 0; rangeRetry < 2; rangeRetry++) {
    const headers = {};
    if (offset > 0) {
      headers.Range = `bytes=${offset}-`;
      if (etag) headers['If-Range'] = etag;
    }

    const attemptAbort = new AbortController();
    const combinedSignal = signal ? AbortSignal.any([signal, attemptAbort.signal]) : attemptAbort.signal;
    let connectTimer = setTimeout(() => {
      attemptAbort.abort(new DOMException('Download connection timed out', 'TimeoutError'));
    }, connectTimeoutMs);
    let totalTimer = setTimeout(() => {
      attemptAbort.abort(new DOMException('Download total duration exceeded', 'TimeoutError'));
    }, maxTotalMs);
    let stallTimer = null;
    const clearTimers = () => {
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
      if (totalTimer) { clearTimeout(totalTimer); totalTimer = null; }
    };

    let response;
    let finalUrl;
    try {
      const fetched = await fetchWithSafeRedirects(url, {
        request,
        allowedHosts: source.allowedHosts,
        headers,
        signal: combinedSignal,
      });
      response = fetched.response;
      finalUrl = fetched.finalUrl;
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
    } catch (err) {
      clearTimers();
      if (signal?.aborted) {
        throw makeUpdateError('paused', 'Download paused', { paused: true, receivedBytes: offset, totalBytes: expectedSize, partPath });
      }
      if (attemptAbort.signal.aborted) {
        throw attemptAbort.signal.reason || new DOMException('Download connection timed out', 'TimeoutError');
      }
      throw err;
    }

    if (response.status === 416 && offset > 0 && rangeRetry === 0) {
      clearTimers();
      await response.body?.cancel?.().catch?.(() => {});
      removeIfExists(partPath);
      removeIfExists(metaPath);
      offset = 0;
      etag = '';
      continue;
    }

    if (response.status !== 200 && response.status !== 206) {
      clearTimers();
      await response.body?.cancel?.().catch?.(() => {});
      throw classifyDownloadHttpStatus(response);
    }

    let appendMode = false;
    if (response.status === 206) {
      const range = parseContentRange(response.headers?.get?.('content-range'));
      if (!range || range.start !== offset || (range.total !== null && range.total !== expectedSize)) {
        clearTimers();
        await response.body?.cancel?.().catch?.(() => {});
        if (rangeRetry === 0) {
          removeIfExists(partPath);
          removeIfExists(metaPath);
          offset = 0;
          etag = '';
          continue;
        }
        throw makeUpdateError('network', 'Invalid Content-Range response', { transient: true });
      }
      appendMode = true;
    } else {
      // Server returned 200 OK instead of 206 Partial Content; restart cleanly from 0.
      offset = 0;
      appendMode = false;
    }

    const nextEtag = response.headers?.get?.('etag') || etag || '';
    atomicWriteFileSync(metaPath, JSON.stringify({
      name: asset.name,
      sha256: expectedSha,
      size: expectedSize,
      url: finalUrl,
      sourceId: source.id,
      etag: nextEtag,
      resumable: response.status === 206 || response.headers?.get?.('accept-ranges') === 'bytes',
      updatedAt: new Date().toISOString(),
    }, null, 2) + '\n');

    assertNoSymlink(partPath);
    const fd = fs.openSync(partPath, appendMode ? 'a' : 'w', 0o600);
    let receivedBytes = offset;
    let lastReportAt = 0;
    const speedSamples = [{ at: Date.now(), bytes: offset }];
    const SPEED_WINDOW_MS = 3000;

    const computeMetrics = (nowTs) => {
      speedSamples.push({ at: nowTs, bytes: receivedBytes });
      while (speedSamples.length > 2 && nowTs - speedSamples[1].at > SPEED_WINDOW_MS) {
        speedSamples.shift();
      }
      const oldest = speedSamples[0];
      const dtSec = (nowTs - oldest.at) / 1000;
      const dBytes = receivedBytes - oldest.bytes;
      const speedBps = dtSec >= 0.1 && dBytes > 0 ? Math.round(dBytes / dtSec) : 0;
      const remaining = Math.max(0, expectedSize - receivedBytes);
      const etaSeconds = speedBps > 0 ? Math.max(0, Math.ceil(remaining / speedBps)) : null;
      return { speedBps, etaSeconds };
    };

    const emitProgress = (force = false) => {
      const nowTs = Date.now();
      if (!force && nowTs - lastReportAt < 120) return;
      lastReportAt = nowTs;
      const { speedBps, etaSeconds } = computeMetrics(nowTs);
      onProgress?.({
        receivedBytes,
        totalBytes: expectedSize,
        percent: expectedSize > 0 ? Math.min(100, Math.round((receivedBytes / expectedSize) * 100)) : 0,
        speedBps,
        etaSeconds,
        sourceId: source.id,
        partPath,
      });
    };

    const armStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        attemptAbort.abort(new DOMException('Download stalled with no progress', 'TimeoutError'));
      }, stallTimeoutMs);
    };

    let onAttemptAbort = null;
    const abortRace = new Promise((_, reject) => {
      onAttemptAbort = () => {
        reject(attemptAbort.signal.reason || new DOMException('Download stalled with no progress', 'TimeoutError'));
      };
      if (attemptAbort.signal.aborted) onAttemptAbort();
      else attemptAbort.signal.addEventListener('abort', onAttemptAbort, { once: true });
    });
    abortRace.catch(() => {});

    try {
      emitProgress(true);
      armStallTimer();
      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        try {
          while (true) {
            if (signal?.aborted) {
              await reader.cancel().catch(() => {});
              throw makeUpdateError('paused', 'Download paused', { paused: true });
            }
            const { done, value } = await Promise.race([reader.read(), abortRace]);
            if (done) break;
            const buf = Buffer.from(value);
            if (buf.byteLength > 0) armStallTimer();
            if (receivedBytes + buf.byteLength > expectedSize) {
              await reader.cancel().catch(() => {});
              fs.closeSync(fd);
              removeIfExists(partPath);
              removeIfExists(metaPath);
              throw makeUpdateError('checksum', 'Downloaded payload exceeds declared manifest size');
            }
            fs.writeSync(fd, buf, 0, buf.byteLength);
            receivedBytes += buf.byteLength;
            emitProgress(false);
          }
        } catch (readErr) {
          if (attemptAbort.signal.aborted) {
            await reader.cancel().catch(() => {});
          }
          throw readErr;
        } finally {
          try { reader.releaseLock(); } catch {}
        }
      } else {
        const rawBuf = await Promise.race([response.arrayBuffer(), abortRace]);
        const buf = Buffer.from(rawBuf);
        if (receivedBytes + buf.byteLength > expectedSize) {
          fs.closeSync(fd);
          removeIfExists(partPath);
          removeIfExists(metaPath);
          throw makeUpdateError('checksum', 'Downloaded payload exceeds declared manifest size');
        }
        fs.writeSync(fd, buf, 0, buf.byteLength);
        receivedBytes += buf.byteLength;
      }
      fs.fsyncSync(fd);
      fs.closeSync(fd);
    } catch (err) {
      try { fs.closeSync(fd); } catch {}
      if (signal?.aborted || err?.code === 'paused') {
        throw makeUpdateError('paused', 'Download paused', { paused: true, receivedBytes, totalBytes: expectedSize, partPath });
      }
      if (attemptAbort.signal.aborted) {
        throw attemptAbort.signal.reason || new DOMException('Download stalled with no progress', 'TimeoutError');
      }
      throw err;
    } finally {
      clearTimers();
      if (onAttemptAbort) attemptAbort.signal.removeEventListener('abort', onAttemptAbort);
    }

    emitProgress(true);
    return {
      url: finalUrl,
      sourceId: source.id,
      receivedBytes,
      totalBytes: expectedSize,
      resumed: appendMode,
    };
  }
  throw makeUpdateError('network', 'Download retry limit exceeded', { transient: true });
}

export async function downloadAndVerifyAsset({
  homeDir = os.homedir(),
  asset,
  version = '',
  sources = buildReleaseSources(),
  preferredSourceId = '',
  request = proxyFetch,
  signal,
  timeoutMs,
  connectTimeoutMs = timeoutMs ?? 20000,
  stallTimeoutMs = timeoutMs ?? 30000,
  maxTotalMs = 30 * 60 * 1000,
  minFreeBytes,
  statfsSyncImpl = fs.statfsSync,
  retryDelayMs = 300,
  maxRetryDelayMs = 10000,
  maxAttemptsPerSource = 2,
  sleepImpl = (ms, opts) => wait(ms, undefined, opts),
  randomImpl = Math.random,
  onProgress,
} = {}) {
  if (!asset || !validSafeAssetName(asset.name) || !validSha256(asset.sha256) || !Number.isInteger(asset.size) || asset.size <= 0) {
    throw makeUpdateError('manifest', 'Invalid asset descriptor');
  }

  const { filePath, partPath, metaPath } = getAssetDownloadPaths(homeDir, asset.name);

  // 1. Reuse already verified downloaded artifact if present.
  if (fs.existsSync(filePath)) {
    const existing = await verifyFileIntegrity(filePath, asset);
    if (existing.ok) {
      onProgress?.({
        receivedBytes: asset.size,
        totalBytes: asset.size,
        percent: 100,
        speedBps: 0,
        etaSeconds: 0,
        sourceId: preferredSourceId || 'cache',
        reused: true,
      });
      return {
        filePath,
        partPath,
        size: existing.size,
        sha256: existing.sha256,
        sourceId: preferredSourceId || 'cache',
        reused: true,
        resumed: false,
      };
    }
    // Corrupt cached file — delete immediately before re-downloading.
    removeIfExists(filePath);
  }

  // 1.5 Pre-check available disk space before hitting the network.
  const requiredBytes = Number.isFinite(minFreeBytes) ? minFreeBytes : Math.max(asset.size * 3, 64 * 1024 * 1024);
  checkAvailableDiskSpace(path.dirname(partPath), requiredBytes, { statfsSyncImpl });

  // Order sources so preferred source (the one that served the manifest) is tried first.
  const validatedSources = sources.map(validateReleaseSource);
  const ordered = preferredSourceId
    ? [
        ...validatedSources.filter(s => s.id === preferredSourceId),
        ...validatedSources.filter(s => s.id !== preferredSourceId),
      ]
    : validatedSources;

  let downloadInfo = null;
  let lastTransientErr = null;
  const attempts = [];

  const attemptsLimit = Math.max(1, Number(maxAttemptsPerSource) || 2);
  for (const source of ordered) {
    for (let attempt = 0; attempt < attemptsLimit; attempt++) {
      try {
        downloadInfo = await downloadFromSingleSource({
          source,
          asset,
          version,
          partPath,
          metaPath,
          request,
          signal,
          connectTimeoutMs,
          stallTimeoutMs,
          maxTotalMs,
          onProgress,
        });
        attempts.push({ sourceId: source.id, ok: true });
        break;
      } catch (err) {
        if (signal?.aborted || err?.paused || err?.code === 'paused') {
          throw makeUpdateError('paused', 'Download paused', {
            paused: true,
            receivedBytes: fs.existsSync(partPath) ? fs.statSync(partPath).size : 0,
            totalBytes: asset.size,
            partPath,
            sourceId: source.id,
          });
        }
        const code = err?.code || err?.message || 'network';
        attempts.push({ sourceId: source.id, ok: false, code });
        // Checksum, signature, redirect, rate, denied, or manifest errors NEVER fall back.
        if (!isTransientNetworkError(err)) {
          throw Object.assign(err, { attempts });
        }
        lastTransientErr = err;
        if (attempt + 1 < attemptsLimit) {
          const base = Math.min(maxRetryDelayMs, Math.max(0, retryDelayMs) * (2 ** attempt));
          const rand = Math.min(1, Math.max(0, Number(randomImpl()) || 0));
          const delayMs = Math.round(base * (0.5 + rand));
          try { await sleepImpl(delayMs, { signal }); } catch {
            throw makeUpdateError('paused', 'Download paused', { paused: true, partPath });
          }
          continue;
        }
      }
    }
    if (downloadInfo) break;
  }

  if (!downloadInfo) {
    const code = isTimedOutError(lastTransientErr) ? 'timeout' : 'network';
    throw makeUpdateError(code, lastTransientErr?.detail || lastTransientErr?.message || 'Download failed', {
      attempts,
      cause: lastTransientErr,
      transient: true,
    });
  }

  // 2. Verify exact byte length & SHA-256 against the signed manifest.
  //    On ANY mismatch: delete partial and target files immediately and stop!
  const check = await verifyFileIntegrity(partPath, asset);
  if (!check.ok) {
    removeIfExists(partPath);
    removeIfExists(metaPath);
    removeIfExists(filePath);
    throw makeUpdateError(
      'checksum',
      `Asset integrity check failed (${check.reason})`,
      { ...check, deleted: true, attempts }
    );
  }

  assertNoSymlink(filePath);
  fs.renameSync(partPath, filePath);
  removeIfExists(metaPath);

  return {
    filePath,
    partPath,
    size: check.size,
    sha256: check.sha256,
    sourceId: downloadInfo.sourceId,
    url: downloadInfo.url,
    reused: false,
    resumed: Boolean(downloadInfo.resumed),
    attempts,
  };
}
