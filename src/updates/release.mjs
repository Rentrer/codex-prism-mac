/* Codex Prism · GPL-3.0-only · Release project identity, version & build metadata helpers. */
import fs from 'node:fs';
import path from 'node:path';

export const PROJECT = 'Rentrer/codex-prism-mac';
export const CONFIG_SCHEMA_VERSION = 1;
export const RUNTIME_PROTOCOL_VERSION = 1;
export const MANIFEST_SCHEMA_VERSION = 1;
export const MINIMUM_NODE_VERSION = '22.0.0';
export const MINIMUM_MACOS_VERSION = '13.0.0';

export const validVersion = v => typeof v === 'string' && /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
export const validFlexibleVersion = v => typeof v === 'string' && /^(0|[1-9]\d{0,5})(?:\.(0|[1-9]\d{0,5})){1,3}$/.test(v);
export const validBuildNumber = n => Number.isInteger(n) && n >= 1 && n <= 9_999_999_999;
export const validSha256 = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
export const validCommitSha = s => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s);
export const validSafeAssetName = s => typeof s === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(s) && !s.includes('..');

export function compare(a, b) {
  if (!validVersion(a) || !validVersion(b)) throw Error('version');
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function compareFlexibleVersion(a, b) {
  const cleanA = String(a || '').trim().replace(/^v/i, '');
  const cleanB = String(b || '').trim().replace(/^v/i, '');
  if (!validFlexibleVersion(cleanA) || !validFlexibleVersion(cleanB)) throw Error('version');
  const x = cleanA.split('.').map(Number);
  const y = cleanB.split('.').map(Number);
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) {
    const diff = (x[i] || 0) - (y[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function readBuildMetadata(repoRoot) {
  const result = { version: '', build: 0, commit: '', publishedAt: '' };
  if (!repoRoot) return result;
  try {
    const pkgPath = path.join(repoRoot, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (validVersion(pkg?.version?.trim?.())) result.version = pkg.version.trim();
      if (validBuildNumber(pkg?.prismBuild)) result.build = pkg.prismBuild;
    }
  } catch {}
  try {
    const metaPath = path.join(repoRoot, 'release-meta.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (validVersion(meta?.version) && (!result.version || meta.version === result.version)) {
        result.version = meta.version;
      }
      if (validBuildNumber(meta?.build)) result.build = meta.build;
      if (validCommitSha(meta?.commit)) result.commit = meta.commit;
      if (typeof meta?.publishedAt === 'string') result.publishedAt = meta.publishedAt;
    }
  } catch {}
  return result;
}

