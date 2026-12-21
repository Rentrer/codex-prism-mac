#!/usr/bin/env node
/**
 * Codex Prism (macOS) — Immutable Release Packaging, Ed25519 Signing & Verification Tool
 * Implements deterministic artifact binding (version, build, commit, SHA-256, Ed25519 manifest).
 * Licensed under GPL-3.0-only
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { atomicWriteFileSync } from '../config/store.mjs';
import { computeFileSha256, downloadAndVerifyAsset } from '../updates/downloader.mjs';
import { verifyBundleInFreshProcess } from '../updates/health-check.mjs';
import {
  DEFAULT_PUBLISHER_PUB_PATH,
  exportRawPublicKeyBase64,
  generateEd25519KeyPair,
  parseEd25519PublicKeys,
  publicKeyFingerprint,
  readBundledPublicKey,
  signReleaseManifest,
  verifyReleaseManifest,
} from '../updates/manifest.mjs';
import {
  CONFIG_SCHEMA_VERSION,
  MANIFEST_SCHEMA_VERSION,
  MINIMUM_MACOS_VERSION,
  MINIMUM_NODE_VERSION,
  PROJECT,
  RUNTIME_PROTOCOL_VERSION,
  compare,
  readBuildMetadata,
  validBuildNumber,
  validCommitSha,
  validVersion,
} from '../updates/release.mjs';
import { buildReleaseSources, fetchManifestWithFallback } from '../updates/sources.mjs';
import { proxyFetch } from '../updates/proxy-fetch.mjs';
import { inspectZipArchive, safeExtractZip } from '../updates/zip-adapter.mjs';
import { runPrivacyAndLicenseGate } from './privacy-gate.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');
const GIT_BIN = '/usr/bin/git';
const DITTO_BIN = '/usr/bin/ditto';
const ZIP_BIN = '/usr/bin/zip';

const RELEASE_ENTRIES = Object.freeze([
  'bin',
  'src',
  'assets',
  'packaging',
  'Codex-Prism-Manager.command',
  'package.json',
  'config.example.json',
  'LICENSE',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'README.md',
  'README.zh-CN.md',
  'CHANGELOG.md',
  'UPDATES.md',
]);

export function loadEd25519PrivateKey(input) {
  if (!input) throw Error('Missing Ed25519 private key');
  if (input instanceof crypto.KeyObject) {
    if (input.type !== 'private' || input.asymmetricKeyType !== 'ed25519') {
      throw Error('KeyObject must be an Ed25519 private key');
    }
    return input;
  }
  let raw = input;
  if (typeof raw === 'string' && fs.existsSync(raw)) {
    raw = fs.readFileSync(raw, 'utf8').trim();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      const jwk = JSON.parse(trimmed);
      return crypto.createPrivateKey({ key: jwk, format: 'jwk' });
    }
    if (trimmed.includes('BEGIN ')) {
      return crypto.createPrivateKey(trimmed);
    }
    const der = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64');
    return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  }
  if (raw && typeof raw === 'object' && raw.kty === 'OKP') {
    return crypto.createPrivateKey({ key: raw, format: 'jwk' });
  }
  throw Error('Unsupported Ed25519 private key format');
}

export function generateReleaseKeyPair({
  privateKeyPath,
  publicKeyPath = DEFAULT_PUBLISHER_PUB_PATH,
  repoRoot = DEFAULT_REPO_ROOT,
} = {}) {
  if (!privateKeyPath) throw Error('privateKeyPath is required (must be outside the repository)');
  const resolvedPriv = path.resolve(privateKeyPath);
  const resolvedRepo = path.resolve(repoRoot);
  const rel = path.relative(resolvedRepo, resolvedPriv);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    throw Error('Refusing to store signing private key inside the repository');
  }
  if (fs.existsSync(resolvedPriv)) {
    throw Error(`Refusing to overwrite existing private key at ${resolvedPriv}`);
  }

  const pair = generateEd25519KeyPair();
  const jwk = pair.privateKey.export({ format: 'jwk' });
  fs.mkdirSync(path.dirname(resolvedPriv), { recursive: true, mode: 0o700 });
  fs.writeFileSync(resolvedPriv, JSON.stringify(jwk, null, 2) + '\n', { mode: 0o600, flag: 'wx' });

  const pubPayload = {
    algorithm: 'ed25519',
    keyId: pair.keyId,
    publicKey: pair.publicKeyBase64,
    createdAt: new Date().toISOString(),
  };
  if (publicKeyPath) {
    atomicWriteFileSync(publicKeyPath, JSON.stringify(pubPayload, null, 2) + '\n');
  }
  return {
    keyId: pair.keyId,
    publicKeyBase64: pair.publicKeyBase64,
    privateKeyPath: resolvedPriv,
    publicKeyPath,
  };
}

function readGitCommitAndStatus(rootDir) {
  const commit = execFileSync(GIT_BIN, ['rev-parse', 'HEAD'], {
    cwd: rootDir,
    encoding: 'utf8',
    timeout: 5000,
  }).trim().toLowerCase();
  const status = execFileSync(GIT_BIN, ['status', '--porcelain'], {
    cwd: rootDir,
    encoding: 'utf8',
    timeout: 5000,
  }).trim();
  return { commit, dirty: status.length > 0 };
}

function copyReleaseTree(srcRoot, dstRoot) {
  fs.mkdirSync(dstRoot, { recursive: true, mode: 0o755 });
  for (const rel of RELEASE_ENTRIES) {
    const src = path.join(srcRoot, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dstRoot, rel);
    fs.cpSync(src, dst, {
      recursive: true,
      dereference: false,
      filter: (item) => {
        const base = path.basename(item);
        return base !== '.DS_Store' && base !== '.git' && base !== 'node_modules';
      },
    });
  }
}

function createZipArchive(sourceFolder, zipPath) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  if (process.platform === 'darwin' && fs.existsSync(DITTO_BIN)) {
    execFileSync(DITTO_BIN, ['-c', '-k', '--norsrc', '--keepParent', sourceFolder, zipPath], {
      timeout: 60000,
      stdio: 'ignore',
    });
    return;
  }
  if (fs.existsSync(ZIP_BIN)) {
    execFileSync(ZIP_BIN, ['-r', '-q', zipPath, path.basename(sourceFolder)], {
      cwd: path.dirname(sourceFolder),
      timeout: 60000,
      stdio: 'ignore',
    });
    return;
  }
  throw Error('No ZIP creation tool available');
}

function cleanReleaseNoteBlock(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const kept = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^-{3,}$/.test(t)) continue;
    // Strip top release download/checksum/compare link bar and bottom guide/credits link bar.
    if (/^\*\*\[(?:下载|Download)[^\]]*\]\(https?:\/\/[^)]+\)\*\*/i.test(t)) continue;
    if (/^\[(?:中文指南|English guide|SHA-256|签名清单|完整安装包)[^\]]*\]\(https?:\/\/[^)]+\)(?:\s*[·|]\s*\[[^\]]+\]\([^)]+\))+$/i.test(t)) continue;
    kept.push(line);
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000);
}

function splitBilingualSection(section) {
  const cleanAll = cleanReleaseNoteBlock(section);
  if (!cleanAll) return null;
  const enSplit = section.search(/^###\s+English\b/m);
  if (enSplit > 0) {
    const zhPart = cleanReleaseNoteBlock(section.slice(0, enSplit));
    const enPart = cleanReleaseNoteBlock(section.slice(enSplit).replace(/^###\s+English[^\n]*\n?/, ''));
    if (!zhPart && !enPart) return null;
    return { 'zh-CN': zhPart || enPart, en: enPart || zhPart };
  }
  return { 'zh-CN': cleanAll, en: cleanAll };
}

export function extractRecentChangelogEntries(changelogText, latestVersion = '', maxEntries = 10) {
  const text = String(changelogText || '');
  const headingRe = /^##\s+(?:\[?v?(\d+\.\d+\.\d+)\]?(?:\([^)]*\))?)(?:[^\n]*?(\d{4}-\d{2}-\d{2}))?[^\n]*$/gm;
  const matches = [];
  let m;
  while ((m = headingRe.exec(text)) !== null) {
    matches.push({
      version: m[1],
      date: m[2] || '',
      bodyStart: m.index + m[0].length,
      headingStart: m.index,
    });
  }
  const entries = [];
  const seen = new Set();
  for (let i = 0; i < matches.length && entries.length < maxEntries; i++) {
    const cur = matches[i];
    if (!validVersion(cur.version) || seen.has(cur.version)) continue;
    if (latestVersion && validVersion(latestVersion) && compare(cur.version, latestVersion) > 0) continue;
    const rawSlice = text.slice(cur.bodyStart, i + 1 < matches.length ? matches[i + 1].headingStart : text.length);
    const nextH1 = rawSlice.search(/^#\s+/m);
    const body = (nextH1 >= 0 ? rawSlice.slice(0, nextH1) : rawSlice).trim();
    const notes = splitBilingualSection(body);
    if (!notes) continue;
    seen.add(cur.version);
    entries.push({
      version: cur.version,
      ...(cur.date ? { date: cur.date } : {}),
      notes,
    });
  }
  entries.sort((a, b) => compare(b.version, a.version));
  return entries;
}

function extractVersionReleaseNotes(changelogText, version) {
  const found = extractRecentChangelogEntries(changelogText, version, 16).find(e => e.version === version);
  return found ? found.notes : null;
}

export async function packReleaseArtifacts({
  rootDir = DEFAULT_REPO_ROOT,
  outDir = '',
  build,
  commit = '',
  privateKey,
  releaseNotes = null,
  minimumNode = MINIMUM_NODE_VERSION,
  minimumMacOS = MINIMUM_MACOS_VERSION,
  minimumCodex = '',
  publishedAt = new Date().toISOString(),
  allowDirty = false,
  skipPrivacyGate = false,
  requireChangelogMatch = true,
  verifyBundleImpl = verifyBundleInFreshProcess,
} = {}) {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = String(pkg?.version || '').trim();
  if (!validVersion(version)) throw Error(`Invalid package.json version: ${version}`);

  const resolvedBuild = Number(build || pkg?.prismBuild || 0);
  if (!validBuildNumber(resolvedBuild)) {
    throw Error('A positive integer build number is required (--build <n>)');
  }

  let resolvedCommit = String(commit || '').trim().toLowerCase();
  if (!resolvedCommit) {
    const git = readGitCommitAndStatus(rootDir);
    if (git.dirty && !allowDirty) {
      throw Error('Refusing to package release from a dirty Git worktree. Commit or stash changes first.');
    }
    resolvedCommit = git.commit;
  }
  if (!validCommitSha(resolvedCommit)) {
    throw Error(`Invalid source commit SHA: ${resolvedCommit}`);
  }

  if (!skipPrivacyGate) {
    const gate = runPrivacyAndLicenseGate({ rootDir });
    if (!gate.ok) {
      throw Error(`Privacy/license gate failed: ${gate.errors.join('; ')}`);
    }
  }

  const changelogPath = path.join(rootDir, 'CHANGELOG.md');
  const changelogText = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath, 'utf8') : '';
  const recentChangelog = extractRecentChangelogEntries(changelogText, version, 10);
  const extractedNotes = extractVersionReleaseNotes(changelogText, version);
  if (requireChangelogMatch && !extractedNotes && !releaseNotes) {
    throw Error(`CHANGELOG.md does not contain a section for v${version}`);
  }

  const notes = releaseNotes || extractedNotes || {
    'zh-CN': `Codex Prism v${version}`,
    en: `Codex Prism v${version}`,
  };
  const changelogEntries = recentChangelog.length
    ? recentChangelog.map(entry => (entry.version === version ? { ...entry, notes } : entry))
    : [{ version, date: publishedAt.slice(0, 10), notes }];

  const targetOutDir = outDir || path.join(rootDir, 'dist', `v${version}`);
  const zipName = `Codex-Prism-macOS-v${version}.zip`;
  const zipPath = path.join(targetOutDir, zipName);
  const sumsPath = path.join(targetOutDir, 'SHA256SUMS.txt');
  const manifestPath = path.join(targetOutDir, 'release-manifest.json');

  // Immutability guard: never overwrite an existing release artifact set for the same version.
  for (const existing of [zipPath, manifestPath]) {
    if (fs.existsSync(existing)) {
      throw Error(`Refusing to overwrite existing release artifact for v${version}: ${existing}`);
    }
  }

  const privKeyObj = loadEd25519PrivateKey(privateKey);
  const pubKeyObj = crypto.createPublicKey(privKeyObj);

  const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-release-pack-'));
  const bundleFolder = path.join(stageRoot, `Codex-Prism-macOS-v${version}`);
  try {
    copyReleaseTree(rootDir, bundleFolder);
    const releaseMeta = {
      version,
      build: resolvedBuild,
      commit: resolvedCommit,
      publishedAt,
      configSchema: CONFIG_SCHEMA_VERSION,
      runtimeProtocol: RUNTIME_PROTOCOL_VERSION,
    };
    fs.writeFileSync(path.join(bundleFolder, 'release-meta.json'), JSON.stringify(releaseMeta, null, 2) + '\n', 'utf8');

    fs.mkdirSync(targetOutDir, { recursive: true });
    createZipArchive(bundleFolder, zipPath);

    const size = fs.statSync(zipPath).size;
    const sha256 = await computeFileSha256(zipPath);
    fs.writeFileSync(sumsPath, `${sha256}  ${zipName}\n`, 'utf8');

    const manifestBody = {
      schemaVersion: MANIFEST_SCHEMA_VERSION,
      project: PROJECT,
      version,
      build: resolvedBuild,
      commit: resolvedCommit,
      publishedAt,
      minimumNode,
      minimumMacOS,
      minimumCodex,
      configSchema: CONFIG_SCHEMA_VERSION,
      runtimeProtocol: RUNTIME_PROTOCOL_VERSION,
      releaseNotes: notes,
      changelog: changelogEntries,
      releaseUrl: `https://github.com/${PROJECT}/releases/tag/v${version}`,
      assets: [
        {
          kind: 'zip',
          platform: 'darwin',
          name: zipName,
          url: `https://github.com/${PROJECT}/releases/download/v${version}/${zipName}`,
          size,
          sha256,
        },
      ],
    };

    const signedManifest = signReleaseManifest(manifestBody, privKeyObj);
    fs.writeFileSync(manifestPath, JSON.stringify(signedManifest, null, 2) + '\n', 'utf8');

    // Immediately verify generated artifacts end-to-end!
    const verification = await verifyReleaseArtifacts({
      distDir: targetOutDir,
      publicKey: pubKeyObj,
      expectedVersion: version,
      expectedBuild: resolvedBuild,
      expectedCommit: resolvedCommit,
      verifyBundleImpl,
    });

    return {
      ok: true,
      version,
      build: resolvedBuild,
      commit: resolvedCommit,
      outDir: targetOutDir,
      zipPath,
      sumsPath,
      manifestPath,
      size,
      sha256,
      keyId: publicKeyFingerprint(pubKeyObj),
      publicKeyBase64: exportRawPublicKeyBase64(pubKeyObj),
      verification,
    };
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}

export async function verifyReleaseArtifacts({
  distDir,
  publicKey = readBundledPublicKey(),
  expectedVersion = '',
  expectedBuild = 0,
  expectedCommit = '',
  verifyBundleImpl = verifyBundleInFreshProcess,
} = {}) {
  const manifestPath = path.join(distDir, 'release-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw Error(`Missing release-manifest.json in ${distDir}`);
  }
  const pubKeys = parseEd25519PublicKeys(publicKey).map(k => k.keyObj);
  const rawManifest = fs.readFileSync(manifestPath, 'utf8');
  const manifest = verifyReleaseManifest(rawManifest, {
    publicKey: pubKeys.length === 1 ? pubKeys[0] : pubKeys,
    checkCompatibility: false,
  });

  if (expectedVersion && manifest.version !== expectedVersion) {
    throw Error(`Manifest version mismatch (expected ${expectedVersion}, got ${manifest.version})`);
  }
  if (expectedBuild && manifest.build !== Number(expectedBuild)) {
    throw Error(`Manifest build mismatch (expected ${expectedBuild}, got ${manifest.build})`);
  }
  if (expectedCommit && manifest.commit !== expectedCommit.toLowerCase()) {
    throw Error(`Manifest commit mismatch (expected ${expectedCommit}, got ${manifest.commit})`);
  }

  const zipAsset = manifest.zipAsset;
  if (!zipAsset) throw Error('Manifest does not declare a macOS ZIP asset');
  const zipPath = path.join(distDir, zipAsset.name);
  if (!fs.existsSync(zipPath)) throw Error(`Missing ZIP asset: ${zipPath}`);

  const actualSize = fs.statSync(zipPath).size;
  if (actualSize !== zipAsset.size) {
    throw Error(`ZIP size mismatch (expected ${zipAsset.size}, got ${actualSize})`);
  }
  const actualSha = await computeFileSha256(zipPath);
  if (actualSha !== zipAsset.sha256) {
    throw Error(`ZIP sha256 mismatch (expected ${zipAsset.sha256}, got ${actualSha})`);
  }

  const sumsPath = path.join(distDir, 'SHA256SUMS.txt');
  if (fs.existsSync(sumsPath)) {
    const sums = fs.readFileSync(sumsPath, 'utf8');
    if (!sums.includes(`${actualSha}  ${zipAsset.name}`)) {
      throw Error('SHA256SUMS.txt does not match verified ZIP checksum');
    }
  }

  const zipAudit = inspectZipArchive(zipPath);
  const extractTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-release-verify-'));
  try {
    const { packageRoot } = await safeExtractZip(zipPath, extractTemp);
    const meta = readBuildMetadata(packageRoot);
    if (meta.version !== manifest.version) {
      throw Error(`Extracted package.json version (${meta.version}) !== manifest version (${manifest.version})`);
    }
    if (meta.build !== manifest.build) {
      throw Error(`Extracted release-meta.json build (${meta.build}) !== manifest build (${manifest.build})`);
    }
    if (manifest.commit && meta.commit !== manifest.commit) {
      throw Error(`Extracted release-meta.json commit (${meta.commit}) !== manifest commit (${manifest.commit})`);
    }
    if (verifyBundleImpl) {
      await verifyBundleImpl({ stableRoot: packageRoot, repoRoot: packageRoot, stableNode: process.execPath }, manifest.version);
    }
    return {
      ok: true,
      version: manifest.version,
      build: manifest.build,
      commit: manifest.commit,
      keyId: manifest.signature.keyId,
      assetName: zipAsset.name,
      size: actualSize,
      sha256: actualSha,
      entries: zipAudit.totalEntries,
    };
  } finally {
    fs.rmSync(extractTemp, { recursive: true, force: true });
  }
}

export async function verifyPublishedRelease({
  sources = buildReleaseSources(),
  publicKey = readBundledPublicKey(),
  request = proxyFetch,
  expectedVersion = '',
  expectedBuild = 0,
  expectedCommit = '',
  verifyBundleImpl = verifyBundleInFreshProcess,
} = {}) {
  const fetched = await fetchManifestWithFallback({
    sources,
    request,
    publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
  });
  const manifest = fetched.manifest;
  if (expectedVersion && manifest.version !== expectedVersion) {
    throw Error(`Published manifest version mismatch (expected ${expectedVersion}, got ${manifest.version})`);
  }
  if (expectedBuild && manifest.build !== Number(expectedBuild)) {
    throw Error(`Published manifest build mismatch (expected ${expectedBuild}, got ${manifest.build})`);
  }
  if (expectedCommit && manifest.commit !== expectedCommit.toLowerCase()) {
    throw Error(`Published manifest commit mismatch (expected ${expectedCommit}, got ${manifest.commit})`);
  }
  if (!manifest.zipAsset) throw Error('Published manifest has no ZIP asset');

  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-remote-verify-'));
  try {
    const dl = await downloadAndVerifyAsset({
      homeDir: tmpHome,
      asset: manifest.zipAsset,
      version: manifest.version,
      sources,
      preferredSourceId: fetched.sourceId,
      request,
    });
    const extractTemp = path.join(tmpHome, 'extract');
    const { packageRoot } = await safeExtractZip(dl.filePath, extractTemp);
    const meta = readBuildMetadata(packageRoot);
    if (meta.version !== manifest.version || meta.build !== manifest.build) {
      throw Error('Published ZIP release-meta.json does not match signed manifest');
    }
    if (manifest.commit && meta.commit !== manifest.commit) {
      throw Error('Published ZIP commit does not match signed manifest');
    }
    if (verifyBundleImpl) {
      await verifyBundleImpl({ stableRoot: packageRoot, repoRoot: packageRoot, stableNode: process.execPath }, manifest.version);
    }
    return {
      ok: true,
      sourceId: fetched.sourceId,
      version: manifest.version,
      build: manifest.build,
      commit: manifest.commit,
      sha256: dl.sha256,
      size: dl.size,
    };
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

function parseCliArgs(argv) {
  const opts = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        opts[key] = true;
      } else {
        opts[key] = next;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { cmd: positional[0] || '', positional: positional.slice(1), opts };
}

async function runCli() {
  const { cmd, opts } = parseCliArgs(process.argv.slice(2));
  if (cmd === 'keygen') {
    const res = generateReleaseKeyPair({
      privateKeyPath: opts['private-key'] || opts.out || '',
      publicKeyPath: opts['public-key'] || DEFAULT_PUBLISHER_PUB_PATH,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'pack') {
    const privInput = opts['private-key'] || process.env.PRISM_RELEASE_PRIVATE_KEY || '';
    const res = await packReleaseArtifacts({
      build: Number(opts.build || 0),
      outDir: opts['out-dir'] || '',
      privateKey: privInput,
      allowDirty: Boolean(opts['allow-dirty']),
      minimumNode: opts['min-node'] || MINIMUM_NODE_VERSION,
      minimumMacOS: opts['min-macos'] || MINIMUM_MACOS_VERSION,
      minimumCodex: opts['min-codex'] || '',
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'verify') {
    const distDir = opts.dir || opts['dist-dir'] || '';
    if (!distDir) throw Error('Usage: release-tool.mjs verify --dir <dist/vX.Y.Z> [--public-key <file>]');
    const pub = opts['public-key'] ? fs.readFileSync(opts['public-key'], 'utf8') : readBundledPublicKey();
    const res = await verifyReleaseArtifacts({
      distDir,
      publicKey: pub,
      expectedVersion: opts.version || '',
      expectedBuild: Number(opts.build || 0),
      expectedCommit: opts.commit || '',
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'verify-remote') {
    const pub = opts['public-key'] ? fs.readFileSync(opts['public-key'], 'utf8') : readBundledPublicKey();
    const res = await verifyPublishedRelease({
      publicKey: pub,
      expectedVersion: opts.version || '',
      expectedBuild: Number(opts.build || 0),
      expectedCommit: opts.commit || '',
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.log('Usage: node src/tools/release-tool.mjs <keygen|pack|verify|verify-remote> [options]');
}

if (
  process.argv[1] &&
  fs.existsSync(process.argv[1]) &&
  import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href
) {
  runCli().catch(err => {
    console.error(err?.message || err);
    process.exitCode = 1;
  });
}
