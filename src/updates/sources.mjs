/* Codex Prism (macOS) · GPL-3.0-only · Official release sources & transient-network-only fallback */
import { setTimeout as wait } from 'node:timers/promises';
import { latestReleaseTag } from './github.mjs';
import { MAX_MANIFEST_BYTES, hasConfiguredPublicKey, makeUpdateError, verifyReleaseManifest } from './manifest.mjs';
import { proxyFetch } from './proxy-fetch.mjs';
import { PROJECT } from './release.mjs';

export const USER_AGENT = 'Codex-Prism-Updater';

export const DEFAULT_GITHUB_SOURCE = Object.freeze({
  id: 'github',
  label: 'GitHub',
  manifestUrl: `https://github.com/${PROJECT}/releases/latest/download/release-manifest.json`,
  assetBaseUrl: '',
  allowedHosts: Object.freeze([
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
  ]),
  isOfficial: true,
});

// Maintainer-controlled official mirrors only. Public proxy domains are intentionally excluded.
export const OFFICIAL_MIRRORS = Object.freeze([]);

const DISALLOWED_PUBLIC_PROXY_RE = /(?:ghproxy|mirror\.ghproxy|gh-proxy|gitclone|fastgit|gh\.con\.sh|gh\.ddlc\.top|corsproxy|allorigins)/i;

const TRANSIENT_ERROR_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'EAI_NONAME',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

const NON_FALLBACK_CODES = new Set([
  'signature',
  'checksum',
  'manifest',
  'incompatible',
  'redirect',
  'unpublished',
  'rate',
  'denied',
  'dirty',
  'manual',
  'expired',
  'extract',
  'install',
  'health-check',
  'rollback',
  'disk-space',
]);

export function isTimedOutError(err) {
  return Boolean(
    err?.name === 'TimeoutError' ||
    err?.cause?.name === 'TimeoutError' ||
    err?.code === 'ETIMEDOUT' ||
    err?.cause?.code === 'ETIMEDOUT' ||
    err?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT' ||
    err?.cause?.code === 'UND_ERR_HEADERS_TIMEOUT' ||
    err?.cause?.code === 'UND_ERR_BODY_TIMEOUT' ||
    err?.killed === true
  );
}

export function isTransientHttpStatus(status, headers = null) {
  if (![500, 502, 503, 504].includes(status)) return false;
  if (headers && typeof headers.has === 'function' && headers.has('retry-after')) return false;
  return true;
}

export function isTransientNetworkError(err) {
  if (!err) return false;
  const code = String(err.code || err.message || '');
  if (NON_FALLBACK_CODES.has(code)) return false;
  if (err.transient === true) return true;
  if (err.transient === false) return false;
  if (isTimedOutError(err)) return true;
  if (TRANSIENT_ERROR_CODES.has(err.code) || TRANSIENT_ERROR_CODES.has(err.cause?.code)) return true;
  if (typeof err.status === 'number') return isTransientHttpStatus(err.status);
  // Node fetch wraps DNS / socket failures in TypeError('fetch failed') with a cause.
  if (err.name === 'TypeError' && /fetch failed|network/i.test(String(err.message || ''))) {
    const causeCode = String(err.cause?.code || '');
    if (!causeCode || TRANSIENT_ERROR_CODES.has(causeCode)) return true;
  }
  if (code === 'network' || code === 'timeout') return true;
  return false;
}

export function validateReleaseSource(raw) {
  if (!raw || typeof raw !== 'object') throw makeUpdateError('manifest', 'Invalid release source');
  const id = String(raw.id || '').trim();
  if (!/^[a-z0-9._-]{1,40}$/i.test(id)) throw makeUpdateError('manifest', `Invalid source id: ${id}`);
  let manifestUrl;
  try {
    manifestUrl = new URL(String(raw.manifestUrl || ''));
  } catch {
    throw makeUpdateError('manifest', `Invalid manifestUrl for source ${id}`);
  }
  if (manifestUrl.protocol !== 'https:' || manifestUrl.username || manifestUrl.password) {
    throw makeUpdateError('redirect', `Source ${id} manifestUrl must use clean HTTPS`);
  }
  if (DISALLOWED_PUBLIC_PROXY_RE.test(manifestUrl.hostname)) {
    throw makeUpdateError('redirect', `Disallowed public proxy host for source ${id}: ${manifestUrl.hostname}`);
  }
  let assetBaseUrl = '';
  const hostSet = new Set([manifestUrl.hostname.toLowerCase()]);
  if (raw.assetBaseUrl) {
    let base;
    try {
      base = new URL(String(raw.assetBaseUrl));
    } catch {
      throw makeUpdateError('manifest', `Invalid assetBaseUrl for source ${id}`);
    }
    if (base.protocol !== 'https:' || base.username || base.password) {
      throw makeUpdateError('redirect', `Source ${id} assetBaseUrl must use clean HTTPS`);
    }
    if (DISALLOWED_PUBLIC_PROXY_RE.test(base.hostname)) {
      throw makeUpdateError('redirect', `Disallowed public proxy host for source ${id}: ${base.hostname}`);
    }
    assetBaseUrl = base.toString().replace(/\/+$/, '');
    hostSet.add(base.hostname.toLowerCase());
  }
  if (Array.isArray(raw.allowedHosts)) {
    for (const h of raw.allowedHosts) {
      const clean = String(h || '').trim().toLowerCase();
      if (!clean || DISALLOWED_PUBLIC_PROXY_RE.test(clean)) {
        throw makeUpdateError('redirect', `Disallowed host in source ${id}: ${clean}`);
      }
      hostSet.add(clean);
    }
  }
  return Object.freeze({
    id,
    label: String(raw.label || id),
    manifestUrl: manifestUrl.toString(),
    assetBaseUrl,
    versionedAssetPath: raw.versionedAssetPath !== false,
    allowedHosts: Object.freeze([...hostSet]),
    isOfficial: raw.isOfficial !== false,
  });
}

export function buildReleaseSources({ primary = DEFAULT_GITHUB_SOURCE, mirrors = OFFICIAL_MIRRORS } = {}) {
  const list = [];
  const seen = new Set();
  for (const raw of [primary, ...(Array.isArray(mirrors) ? mirrors : [])]) {
    if (!raw) continue;
    const src = validateReleaseSource(raw);
    if (seen.has(src.id)) continue;
    seen.add(src.id);
    list.push(src);
  }
  return Object.freeze(list);
}

export function resolveSourceAssetUrl(source, asset, version = '') {
  const valid = validateReleaseSource(source);
  if (!asset || typeof asset !== 'object') throw makeUpdateError('manifest', 'Missing release asset');
  let targetUrl;
  if (valid.assetBaseUrl) {
    const suffix = valid.versionedAssetPath && version
      ? `/v${version}/${encodeURIComponent(asset.name)}`
      : `/${encodeURIComponent(asset.name)}`;
    targetUrl = new URL(valid.assetBaseUrl + suffix);
  } else {
    targetUrl = new URL(asset.url);
  }
  if (targetUrl.protocol !== 'https:' || targetUrl.username || targetUrl.password) {
    throw makeUpdateError('redirect', 'Asset URL must be clean HTTPS');
  }
  const host = targetUrl.hostname.toLowerCase();
  if (!valid.allowedHosts.includes(host)) {
    throw makeUpdateError('redirect', `Asset host ${host} is not allowed for source ${valid.id}`);
  }
  return targetUrl.toString();
}

export function assertAllowedUrl(rawUrl, allowedHosts, baseUrl) {
  let dest;
  try {
    dest = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
  } catch {
    throw makeUpdateError('redirect', 'Malformed redirect URL');
  }
  if (dest.protocol !== 'https:' || dest.username || dest.password) {
    throw makeUpdateError('redirect', `Disallowed URL protocol: ${dest.protocol}`);
  }
  const host = dest.hostname.toLowerCase();
  if (DISALLOWED_PUBLIC_PROXY_RE.test(host) || !allowedHosts.includes(host)) {
    throw makeUpdateError('redirect', `Disallowed redirect host: ${host}`);
  }
  return dest.toString();
}

export async function fetchWithSafeRedirects(startUrl, {
  request = proxyFetch,
  allowedHosts,
  headers = {},
  signal,
  maxRedirects = 5,
  onRedirect,
} = {}) {
  let currentUrl = assertAllowedUrl(startUrl, allowedHosts);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await request(currentUrl, {
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
      headers: { 'User-Agent': USER_AGENT, ...headers },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers?.get?.('location') || '';
      await res.body?.cancel?.().catch?.(() => {});
      if (!loc) throw makeUpdateError('redirect', 'Redirect missing Location header');
      if (hop === maxRedirects) throw makeUpdateError('redirect', 'Too many redirects');
      currentUrl = assertAllowedUrl(loc, allowedHosts, currentUrl);
      onRedirect?.(currentUrl);
      continue;
    }
    return { response: res, finalUrl: currentUrl };
  }
  throw makeUpdateError('redirect', 'Redirect limit exceeded');
}

async function readBoundedText(response, maxBytes) {
  const lenHeader = Number(response.headers?.get?.('content-length') || 0);
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    await response.body?.cancel?.().catch?.(() => {});
    throw makeUpdateError('manifest', `Manifest exceeds size limit (${lenHeader} > ${maxBytes})`);
  }
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        total += buf.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw makeUpdateError('manifest', 'Manifest stream exceeds size limit');
        }
        chunks.push(buf);
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
    return Buffer.concat(chunks, total).toString('utf8');
  }
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw makeUpdateError('manifest', 'Manifest exceeds size limit');
  }
  return text;
}

function classifyHttpFailure(response) {
  const status = response.status;
  if (status === 404) return makeUpdateError('unpublished', 'Release manifest not found (404)', { status, transient: false });
  if (status === 429 || (status === 403 && (response.headers?.get?.('x-ratelimit-remaining') === '0' || response.headers?.has?.('retry-after')))) {
    return makeUpdateError('rate', `Rate limited (${status})`, { status, transient: false });
  }
  if (status === 403) return makeUpdateError('denied', 'Access denied (403)', { status, transient: false });
  if (isTransientHttpStatus(status, response.headers)) {
    return makeUpdateError('network', `Transient server error (${status})`, { status, transient: true });
  }
  return makeUpdateError('network', `Unexpected HTTP status (${status})`, { status, transient: false });
}

export async function fetchManifestFromSource(source, {
  request = proxyFetch,
  publicKey,
  currentVersion = '',
  currentBuild = 0,
  nodeVersion,
  macOSVersion,
  codexVersion,
  configSchema,
  runtimeProtocol,
  timeoutMs = 10000,
  retryDelayMs = 300,
  signal: externalSignal,
} = {}) {
  const validSource = validateReleaseSource(source);
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutSignal]) : timeoutSignal;

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(validSource.manifestUrl, {
        request,
        allowedHosts: validSource.allowedHosts,
        signal,
        headers: { Accept: 'application/json' },
        onRedirect(nextUrl) {
          const u = new URL(nextUrl);
          if (u.hostname === 'github.com' && (u.pathname === `/${PROJECT}/releases` || u.pathname === `/${PROJECT}/releases/`)) {
            throw makeUpdateError('unpublished', 'No published release found', { transient: false });
          }
        },
      });
      if (response.status !== 200) {
        await response.body?.cancel?.().catch?.(() => {});
        const httpErr = classifyHttpFailure(response);
        if (attempt === 0 && httpErr.transient) {
          lastErr = httpErr;
          await wait(retryDelayMs, undefined, { signal });
          continue;
        }
        throw httpErr;
      }
      const rawText = await readBoundedText(response, MAX_MANIFEST_BYTES);
      const verified = verifyReleaseManifest(rawText, {
        publicKey,
        currentVersion,
        currentBuild,
        nodeVersion,
        macOSVersion,
        codexVersion,
        configSchema,
        runtimeProtocol,
      });
      return {
        mode: 'manifest',
        sourceId: validSource.id,
        sourceLabel: validSource.label,
        manifestUrl: finalUrl,
        version: verified.version,
        build: verified.build,
        tag: verified.tag,
        releaseUrl: verified.releaseUrl,
        manifest: verified,
      };
    } catch (err) {
      if (externalSignal?.aborted) throw err;
      if (attempt === 0 && isTransientNetworkError(err)) {
        lastErr = err;
        try { await wait(retryDelayMs, undefined, { signal }); } catch { throw err; }
        continue;
      }
      throw err;
    }
  }
  throw lastErr || makeUpdateError('network', 'Manifest fetch failed');
}

export async function fetchManifestWithFallback({
  sources = buildReleaseSources(),
  request = proxyFetch,
  publicKey = null,
  currentVersion = '',
  currentBuild = 0,
  nodeVersion,
  macOSVersion,
  codexVersion,
  configSchema,
  runtimeProtocol,
  timeoutMs = 10000,
  retryDelayMs = 300,
  allowLegacyTagFallback = false,
  requireSignedManifest = false,
  signal,
} = {}) {
  const attempts = [];
  const validSources = sources.map(validateReleaseSource);

  // If no publicKey is configured and signed manifests are not strictly required,
  // legacy tag-only check remains available for Git/Homebrew backward compatibility.
  if (!hasConfiguredPublicKey(publicKey) && allowLegacyTagFallback && !requireSignedManifest) {
    const tagInfo = await latestReleaseTag(request);
    return {
      mode: 'tag-only',
      sourceId: 'github',
      sourceLabel: 'GitHub',
      version: tagInfo.version,
      build: 0,
      tag: tagInfo.tag,
      releaseUrl: tagInfo.releaseUrl,
      manifest: null,
      attempts: [{ sourceId: 'github', ok: true, mode: 'tag-only' }],
    };
  }

  let lastTransientErr = null;
  let sawUnpublished = false;

  for (const source of validSources) {
    try {
      const result = await fetchManifestFromSource(source, {
        request,
        publicKey,
        currentVersion,
        currentBuild,
        nodeVersion,
        macOSVersion,
        codexVersion,
        configSchema,
        runtimeProtocol,
        timeoutMs,
        retryDelayMs,
        signal,
      });
      attempts.push({ sourceId: source.id, ok: true, mode: 'manifest' });
      return { ...result, attempts };
    } catch (err) {
      const code = err?.code || err?.message || 'network';
      attempts.push({ sourceId: source.id, ok: false, code, detail: err?.detail || '' });

      // Security, signature, manifest format, compatibility, rate, or redirect errors
      // MUST stop immediately without falling back to any other mirror.
      if (!isTransientNetworkError(err)) {
        if (code === 'unpublished') {
          sawUnpublished = true;
          if (allowLegacyTagFallback && !requireSignedManifest) break;
        }
        throw Object.assign(err, { attempts });
      }
      lastTransientErr = err;
    }
  }

  if (sawUnpublished && allowLegacyTagFallback && !requireSignedManifest) {
    const tagInfo = await latestReleaseTag(request);
    attempts.push({ sourceId: 'github', ok: true, mode: 'tag-only' });
    return {
      mode: 'tag-only',
      sourceId: 'github',
      sourceLabel: 'GitHub',
      version: tagInfo.version,
      build: 0,
      tag: tagInfo.tag,
      releaseUrl: tagInfo.releaseUrl,
      manifest: null,
      attempts,
    };
  }

  if (lastTransientErr) {
    const code = isTimedOutError(lastTransientErr) ? 'timeout' : 'network';
    throw makeUpdateError(code, lastTransientErr.detail || lastTransientErr.message || 'All release sources unreachable', {
      attempts,
      cause: lastTransientErr,
      transient: true,
    });
  }

  throw makeUpdateError('unpublished', 'No release sources available', { attempts });
}
