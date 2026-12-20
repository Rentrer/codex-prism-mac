/* Codex Prism (macOS) · GPL-3.0-only · Resumable verified asset downloader with mirror fallback */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { assertNoSymlink, atomicWriteFileSync } from '../config/store.mjs';
import { makeUpdateError } from './manifest.mjs';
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

async function downloadFromSingleSource({
  source,
  asset,
  version,
  partPath,
  metaPath,
  request,
  signal,
  timeoutMs,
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

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

    const { response, finalUrl } = await fetchWithSafeRedirects(url, {
      request,
      allowedHosts: source.allowedHosts,
      headers,
      signal: combinedSignal,
    });

    if (response.status === 416 && offset > 0 && rangeRetry === 0) {
      await response.body?.cancel?.().catch?.(() => {});
      removeIfExists(partPath);
      removeIfExists(metaPath);
      offset = 0;
      etag = '';
      continue;
    }

    if (response.status !== 200 && response.status !== 206) {
      await response.body?.cancel?.().catch?.(() => {});
      throw classifyDownloadHttpStatus(response);
    }

    let appendMode = false;
    if (response.status === 206) {
      const range = parseContentRange(response.headers?.get?.('content-range'));
      if (!range || range.start !== offset || (range.total !== null && range.total !== expectedSize)) {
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
    const emitProgress = (force = false) => {
      const now = Date.now();
      if (!force && now - lastReportAt < 120) return;
      lastReportAt = now;
      onProgress?.({
        receivedBytes,
        totalBytes: expectedSize,
        percent: expectedSize > 0 ? Math.min(100, Math.round((receivedBytes / expectedSize) * 100)) : 0,
        sourceId: source.id,
        partPath,
      });
    };

    try {
      emitProgress(true);
      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        try {
          while (true) {
            if (signal?.aborted) {
              await reader.cancel().catch(() => {});
              throw makeUpdateError('paused', 'Download paused', { paused: true });
            }
            const { done, value } = await reader.read();
            if (done) break;
            const buf = Buffer.from(value);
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
        } finally {
          try { reader.releaseLock(); } catch {}
        }
      } else {
        const buf = Buffer.from(await response.arrayBuffer());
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
      throw err;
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
  request = fetch,
  signal,
  timeoutMs = 120000,
  retryDelayMs = 300,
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

  for (const source of ordered) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        downloadInfo = await downloadFromSingleSource({
          source,
          asset,
          version,
          partPath,
          metaPath,
          request,
          signal,
          timeoutMs,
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
        if (attempt === 0) {
          try { await wait(retryDelayMs, undefined, { signal }); } catch {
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
