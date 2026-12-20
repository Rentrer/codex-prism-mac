/* Codex Prism (macOS) · GPL-3.0-only · Signed manifest, coordinator, ZIP staging, rollback & release tests */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createDefaultConfig } from '../src/config/schema.mjs';
import { getPaths, readConfig, updateConfigPatch } from '../src/config/store.mjs';
import { dockParts } from '../src/runtime/bundle-compiler.mjs';
import {
  extractRecentChangelogEntries,
  generateReleaseKeyPair,
  packReleaseArtifacts,
  verifyPublishedRelease,
  verifyReleaseArtifacts,
} from '../src/tools/release-tool.mjs';
import { createUpdateCoordinator } from '../src/updates/coordinator.mjs';
import { computeFileSha256, downloadAndVerifyAsset } from '../src/updates/downloader.mjs';
import { runRuntimeHealthCheck } from '../src/updates/health-check.mjs';
import {
  collectMissedChangelog,
  exportRawPublicKeyBase64,
  generateEd25519KeyPair,
  selectReleaseNote,
  signReleaseManifest,
  verifyReleaseManifest,
} from '../src/updates/manifest.mjs';
import { PROJECT } from '../src/updates/release.mjs';
import {
  buildReleaseSources,
  DEFAULT_GITHUB_SOURCE,
  fetchManifestWithFallback,
  validateReleaseSource,
} from '../src/updates/sources.mjs';
import { detectInstallOrigin } from '../src/platform/mac-launcher.mjs';
import { ensureManagedArchiveInstall } from '../src/updates/managed-install.mjs';
import {
  acquireUpdateCycleLock,
  createInitialUpdateState,
  readUpdateState,
  readVersionPointer,
  recoverInterruptedUpdateState,
  writeUpdateState,
} from '../src/updates/state-store.mjs';
import {
  activateManagedVersion,
  inspectZipArchive,
  rollbackManagedVersion,
  stageZipVersion,
} from '../src/updates/zip-adapter.mjs';
import { runtimeParts } from './optics/fixture.mjs';

function makeTempDir(t, prefix = 'prism-v2-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createFakePackageZip(t, { version = '0.4.0', build = 400, commit = 'a'.repeat(40), extraFiles = {} } = {}) {
  const work = makeTempDir(t, 'prism-zip-src-');
  const rootName = `Codex-Prism-macOS-v${version}`;
  const pkgRoot = path.join(work, rootName);
  fs.mkdirSync(path.join(pkgRoot, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(pkgRoot, 'src', 'runtime'), { recursive: true });
  fs.writeFileSync(path.join(pkgRoot, 'package.json'), JSON.stringify({ name: 'codex-prism-mac', version, type: 'module' }, null, 2));
  fs.writeFileSync(path.join(pkgRoot, 'release-meta.json'), JSON.stringify({ version, build, commit, publishedAt: '2026-12-20T00:00:00.000Z' }, null, 2));
  fs.writeFileSync(path.join(pkgRoot, 'bin', 'codex-prism.mjs'), '#!/usr/bin/env node\nconsole.log("ok");\n', { mode: 0o755 });
  fs.writeFileSync(
    path.join(pkgRoot, 'src', 'runtime', 'bundle-compiler.mjs'),
    `export const BASE_VERSION = ${JSON.stringify(version)};\nexport function compileRuntimeBundle() { return { version: 'abc123456789', script: '(()=>{})()' }; }\n`
  );
  for (const [rel, content] of Object.entries(extraFiles)) {
    const full = path.join(pkgRoot, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  const zipPath = path.join(work, `Codex-Prism-macOS-v${version}.zip`);
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--norsrc', '--keepParent', pkgRoot, zipPath]);
  const bytes = fs.readFileSync(zipPath);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return { zipPath, bytes, size: bytes.byteLength, sha256, version, build, commit, name: path.basename(zipPath) };
}

function buildSignedManifest({ keyPair, version = '0.4.0', build = 400, commit = 'a'.repeat(40), zip, overrides = {} }) {
  return signReleaseManifest({
    schemaVersion: 1,
    project: PROJECT,
    version,
    build,
    commit,
    publishedAt: '2026-12-20T12:00:00.000Z',
    minimumNode: '22.0.0',
    minimumMacOS: '13.0.0',
    minimumCodex: '26.0.0',
    configSchema: 1,
    runtimeProtocol: 1,
    releaseNotes: {
      'zh-CN': '修复更新体验并支持签名校验。',
      en: 'Signed release manifests and safe update verification.',
    },
    releaseUrl: `https://github.com/${PROJECT}/releases/tag/v${version}`,
    assets: [
      {
        kind: 'zip',
        platform: 'darwin',
        name: zip.name,
        url: `https://github.com/${PROJECT}/releases/download/v${version}/${zip.name}`,
        size: zip.size,
        sha256: zip.sha256,
      },
    ],
    ...overrides,
  }, keyPair.privateKey);
}

// Construct a minimal synthetic ZIP buffer with controlled entry path & Unix mode for security testing.
function buildSyntheticZip(entryName, data = Buffer.from('hello'), { unixMode = 0o100644 } = {}) {
  const nameBuf = Buffer.from(entryName, 'utf8');
  const local = Buffer.alloc(30 + nameBuf.length + data.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(local, 30);
  data.copy(local, 30 + nameBuf.length);

  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE((3 << 8) | 20, 4); // Unix host OS
  cd.writeUInt16LE(20, 6);
  cd.writeUInt32LE(data.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE((unixMode << 16) >>> 0, 38);
  cd.writeUInt32LE(0, 42);
  nameBuf.copy(cd, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, cd, eocd]);
}

test('signed release manifest verifies canonical Ed25519 signature, rejects tampering, build mismatch & incompatibility', (t) => {
  const kp = generateEd25519KeyPair();
  const wrongKp = generateEd25519KeyPair();
  const zip = createFakePackageZip(t, { version: '0.4.0', build: 400 });
  const signed = buildSignedManifest({ keyPair: kp, zip });

  // Reordered JSON keys still verify cleanly against raw 32-byte base64 public key.
  const reordered = JSON.stringify({
    signature: signed.signature,
    assets: signed.assets,
    version: signed.version,
    build: signed.build,
    commit: signed.commit,
    project: signed.project,
    schemaVersion: signed.schemaVersion,
    publishedAt: signed.publishedAt,
    minimumNode: signed.minimumNode,
    minimumMacOS: signed.minimumMacOS,
    minimumCodex: signed.minimumCodex,
    configSchema: signed.configSchema,
    runtimeProtocol: signed.runtimeProtocol,
    releaseNotes: signed.releaseNotes,
    releaseUrl: signed.releaseUrl,
  });

  const verified = verifyReleaseManifest(reordered, {
    publicKey: exportRawPublicKeyBase64(kp.publicKey),
    currentVersion: '0.3.0',
    currentBuild: 300,
    nodeVersion: '22.14.0',
    macOSVersion: '15.2.0',
    codexVersion: '26.1212.1',
  });
  assert.equal(verified.version, '0.4.0');
  assert.equal(verified.build, 400);
  assert.equal(verified.isNewer, true);
  assert.equal(verified.zipAsset.sha256, zip.sha256);
  assert.equal(selectReleaseNote(verified.releaseNotes, 'zh-CN'), '修复更新体验并支持签名校验。');
  assert.equal(selectReleaseNote(verified.releaseNotes, 'en'), 'Signed release manifests and safe update verification.');

  // Tampering any field or adding an unknown field fails signature verification.
  assert.throws(
    () => verifyReleaseManifest({ ...signed, build: 401 }, { publicKey: kp.publicKey }),
    /signature/
  );
  assert.throws(
    () => verifyReleaseManifest({ ...signed, extraInjected: true }, { publicKey: kp.publicKey }),
    /signature/
  );
  assert.throws(
    () => verifyReleaseManifest(signed, { publicKey: wrongKp.publicKey }),
    /signature/
  );

  // Same version with a different build number is rejected (prevents same-version replacement).
  assert.throws(
    () => verifyReleaseManifest(signed, {
      publicKey: kp.publicKey,
      currentVersion: '0.4.0',
      currentBuild: 399,
      nodeVersion: '22.14.0',
      macOSVersion: '15.2.0',
    }),
    /manifest/
  );

  // Newer version with lower/equal build number is rejected.
  assert.throws(
    () => verifyReleaseManifest(signed, {
      publicKey: kp.publicKey,
      currentVersion: '0.3.0',
      currentBuild: 400,
      nodeVersion: '22.14.0',
      macOSVersion: '15.2.0',
    }),
    /manifest/
  );

  // Compatibility checks reject older Node, older macOS, older Codex, or higher configSchema.
  assert.throws(
    () => verifyReleaseManifest(signed, { publicKey: kp.publicKey, currentVersion: '0.3.0', nodeVersion: '20.11.0', macOSVersion: '15.0.0' }),
    /incompatible/
  );
  assert.throws(
    () => verifyReleaseManifest(signed, { publicKey: kp.publicKey, currentVersion: '0.3.0', nodeVersion: '22.0.0', macOSVersion: '12.6.0' }),
    /incompatible/
  );
  assert.throws(
    () => verifyReleaseManifest(signed, { publicKey: kp.publicKey, currentVersion: '0.3.0', nodeVersion: '22.0.0', macOSVersion: '15.0.0', codexVersion: '25.1.0' }),
    /incompatible/
  );
});

test('release source fallback only triggers on transient network/5xx errors and blocks public proxies or bad signatures', async (t) => {
  const kp = generateEd25519KeyPair();
  const zip = createFakePackageZip(t, { version: '0.4.0', build: 400 });
  const signed = buildSignedManifest({ keyPair: kp, zip });

  // Public GitHub proxies and non-HTTPS mirrors are refused.
  assert.throws(
    () => validateReleaseSource({ id: 'bad-proxy', manifestUrl: 'https://mirror.ghproxy.com/release-manifest.json' }),
    /redirect/
  );
  assert.throws(
    () => validateReleaseSource({ id: 'insecure', manifestUrl: 'http://mirror.example.org/release-manifest.json' }),
    /redirect/
  );

  const officialMirror = {
    id: 'official-mirror',
    label: 'Official Mirror',
    manifestUrl: 'https://releases.prism-mirror.example/release-manifest.json',
    assetBaseUrl: 'https://releases.prism-mirror.example/assets',
    allowedHosts: ['releases.prism-mirror.example'],
  };
  const sources = buildReleaseSources({ primary: DEFAULT_GITHUB_SOURCE, mirrors: [officialMirror] });

  // 1. Transient DNS / 503 on GitHub falls back to official mirror using the SAME Ed25519 key.
  const visited = [];
  const res = await fetchManifestWithFallback({
    sources,
    publicKey: kp.publicKey,
    currentVersion: '0.3.0',
    currentBuild: 300,
    retryDelayMs: 5,
    request: async (url) => {
      visited.push(url);
      if (url.includes('github.com')) {
        const err = new TypeError('fetch failed');
        err.cause = { code: 'ENOTFOUND' };
        throw err;
      }
      return new Response(JSON.stringify(signed), { status: 200 });
    },
  });
  assert.equal(res.sourceId, 'official-mirror');
  assert.equal(res.version, '0.4.0');
  assert.ok(visited.some(u => u.includes('github.com')));
  assert.ok(visited.some(u => u.includes('releases.prism-mirror.example')));

  // 2. Signature failure on GitHub MUST stop immediately and NEVER fall back to mirror!
  const visitedOnBadSig = [];
  await assert.rejects(
    fetchManifestWithFallback({
      sources,
      publicKey: kp.publicKey,
      currentVersion: '0.3.0',
      retryDelayMs: 5,
      request: async (url) => {
        visitedOnBadSig.push(url);
        if (url.includes('github.com')) {
          return new Response(JSON.stringify({ ...signed, build: 999 }), { status: 200 });
        }
        return new Response(JSON.stringify(signed), { status: 200 });
      },
    }),
    /signature/
  );
  assert.equal(visitedOnBadSig.some(u => u.includes('releases.prism-mirror.example')), false);
});

test('persistent update state recovers corrupt JSON, enforces single-cycle lock, and recovers interrupted downloads/applies', (t) => {
  const homeDir = makeTempDir(t);
  const paths = getPaths(homeDir);

  const initial = createInitialUpdateState({ currentVersion: '0.3.0', currentBuild: 300, installKind: 'archive' });
  writeUpdateState({ ...initial, lifecycle: 'available', phase: 'available', available: '0.4.0' }, homeDir);
  assert.equal(readUpdateState(homeDir).available, '0.4.0');

  // Corrupt primary state.json recovers from .bak and preserves .corrupt
  fs.writeFileSync(paths.updateStateFile, '{broken');
  const recovered = readUpdateState(homeDir);
  assert.equal(recovered.available, '0.4.0');
  assert.equal(fs.readFileSync(paths.updateStateFile + '.corrupt', 'utf8'), '{broken');

  // Single-cycle lock prevents concurrent cycles and reclaims dead owner locks
  const lock1 = acquireUpdateCycleLock(homeDir, { cycleId: 'c1', pid: process.pid });
  assert.ok(lock1);
  assert.equal(acquireUpdateCycleLock(homeDir, { cycleId: 'c2', pid: process.pid }), null);
  lock1.release();

  const staleLock = acquireUpdateCycleLock(homeDir, { cycleId: 'stale', pid: 999999, isPidAlive: () => false });
  assert.ok(staleLock);
  const reclaimed = acquireUpdateCycleLock(homeDir, { cycleId: 'fresh', pid: process.pid, isPidAlive: () => false });
  assert.ok(reclaimed);
  reclaimed.release();

  // Interrupted downloading recovers to paused when .part exists; applying recovers to health-check
  const partFile = path.join(paths.updateDownloadsDir, 'pkg.zip.part');
  fs.writeFileSync(partFile, Buffer.alloc(128, 7));
  const dlRecovery = recoverInterruptedUpdateState(
    { ...initial, lifecycle: 'downloading', phase: 'downloading', ownerPid: 999999, download: { partPath: partFile, receivedBytes: 0 } },
    { isPidAlive: () => false }
  );
  assert.equal(dlRecovery.recovered, true);
  assert.equal(dlRecovery.state.lifecycle, 'paused');
  assert.equal(dlRecovery.state.download.receivedBytes, 128);

  const applyRecovery = recoverInterruptedUpdateState(
    { ...initial, lifecycle: 'applying', phase: 'applying', ownerPid: 999999 },
    { isPidAlive: () => false }
  );
  assert.equal(applyRecovery.recovered, true);
  assert.equal(applyRecovery.state.lifecycle, 'health-check');
  assert.equal(applyRecovery.state.pendingHealthCheck, true);
});

test('resumable downloader supports pause/resume via Range 206, artifact reuse, mirror fallback, and deletes on checksum mismatch', async (t) => {
  const homeDir = makeTempDir(t);
  const payload = crypto.randomBytes(64 * 1024);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const asset = {
    kind: 'zip',
    platform: 'darwin',
    name: 'Codex-Prism-macOS-v0.4.0.zip',
    url: `https://github.com/${PROJECT}/releases/download/v0.4.0/Codex-Prism-macOS-v0.4.0.zip`,
    size: payload.byteLength,
    sha256,
  };

  // 1. Pause halfway through download, then resume with Range header!
  const abortController = new AbortController();
  let rangeHeaders = [];
  await assert.rejects(
    downloadAndVerifyAsset({
      homeDir,
      asset,
      version: '0.4.0',
      signal: abortController.signal,
      request: async (_url, opts) => {
        rangeHeaders.push(opts.headers?.Range || '');
        const half = Math.floor(payload.byteLength / 2);
        let sent = 0;
        const stream = new ReadableStream({
          pull(controller) {
            if (sent === 0) {
              sent = half;
              controller.enqueue(payload.subarray(0, half));
              return;
            }
            abortController.abort();
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-length': String(payload.byteLength), 'accept-ranges': 'bytes', etag: '"v040"' },
        });
      },
    }),
    /paused/
  );

  const resumed = await downloadAndVerifyAsset({
    homeDir,
    asset,
    version: '0.4.0',
    request: async (_url, opts) => {
      rangeHeaders.push(opts.headers?.Range || '');
      const m = String(opts.headers?.Range || '').match(/^bytes=(\d+)-$/);
      const start = m ? Number(m[1]) : 0;
      const slice = payload.subarray(start);
      return new Response(slice, {
        status: 206,
        headers: {
          'content-range': `bytes ${start}-${payload.byteLength - 1}/${payload.byteLength}`,
          'content-length': String(slice.byteLength),
        },
      });
    },
  });
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.sha256, sha256);
  assert.ok(rangeHeaders[1].startsWith('bytes='));

  // 2. Artifact reuse hits zero network requests!
  let reusedCalls = 0;
  const cached = await downloadAndVerifyAsset({
    homeDir,
    asset,
    version: '0.4.0',
    request: async () => { reusedCalls++; throw Error('should not fetch'); },
  });
  assert.equal(cached.reused, true);
  assert.equal(reusedCalls, 0);

  // 3. Checksum mismatch deletes file immediately and NEVER falls back to official mirror!
  const home2 = makeTempDir(t);
  const mirror = {
    id: 'official-mirror',
    manifestUrl: 'https://releases.prism-mirror.example/release-manifest.json',
    assetBaseUrl: 'https://releases.prism-mirror.example/assets',
    allowedHosts: ['releases.prism-mirror.example'],
  };
  const sources = buildReleaseSources({ primary: DEFAULT_GITHUB_SOURCE, mirrors: [mirror] });
  const dlUrls = [];
  await assert.rejects(
    downloadAndVerifyAsset({
      homeDir: home2,
      asset,
      version: '0.4.0',
      sources,
      request: async (url) => {
        dlUrls.push(url);
        return new Response(Buffer.alloc(payload.byteLength, 0xaa), { status: 200 });
      },
    }),
    /checksum/
  );
  assert.equal(dlUrls.some(u => u.includes('releases.prism-mirror.example')), false);
  const dlDir = getPaths(home2).updateDownloadsDir;
  assert.deepEqual(fs.readdirSync(dlDir), []);
});

test('safe ZIP inspection rejects traversal & symlinks; staging, activation & rollback preserve user config and wallpapers', async (t) => {
  const tmp = makeTempDir(t);
  const traversalZip = path.join(tmp, 'traversal.zip');
  fs.writeFileSync(traversalZip, buildSyntheticZip('../evil.txt'));
  assert.throws(() => inspectZipArchive(traversalZip), /extract/);

  const symlinkZip = path.join(tmp, 'symlink.zip');
  fs.writeFileSync(symlinkZip, buildSyntheticZip('link.txt', Buffer.from('/etc/passwd'), { unixMode: 0o120777 }));
  assert.throws(() => inspectZipArchive(symlinkZip), /extract/);

  // Stage v0.3.0 and v0.4.0, activate v0.4.0, confirm user config & wallpaper untouched, then rollback to v0.3.0!
  const homeDir = makeTempDir(t);
  updateConfigPatch({ dockWidth: 488, autoCheckUpdates: false }, homeDir);
  const wpPath = path.join(getPaths(homeDir).wallpapersDir, 'user-keep.png');
  fs.writeFileSync(wpPath, 'keep-me');

  const zip30 = createFakePackageZip(t, { version: '0.3.0', build: 300 });
  const zip40 = createFakePackageZip(t, { version: '0.4.0', build: 400 });

  const staged30 = await stageZipVersion({ homeDir, zipPath: zip30.zipPath, targetVersion: '0.3.0', targetBuild: 300 });
  const staged40 = await stageZipVersion({ homeDir, zipPath: zip40.zipPath, targetVersion: '0.4.0', targetBuild: 400 });
  assert.equal(staged40.reused, false);
  const staged40Again = await stageZipVersion({ homeDir, zipPath: zip40.zipPath, targetVersion: '0.4.0', targetBuild: 400 });
  assert.equal(staged40Again.reused, true);

  const reloaded = [];
  const reloadImpl = async (origin, version) => { reloaded.push({ root: origin.stableRoot, version }); };

  await activateManagedVersion({
    homeDir,
    versionDir: staged30.versionDir,
    version: '0.3.0',
    build: 300,
    reloadImpl,
  });
  await activateManagedVersion({
    homeDir,
    versionDir: staged40.versionDir,
    version: '0.4.0',
    build: 400,
    reloadImpl,
  });
  assert.equal(reloaded.at(-1).version, '0.4.0');
  assert.equal(readConfig(homeDir).dockWidth, 488);
  assert.equal(fs.readFileSync(wpPath, 'utf8'), 'keep-me');

  const rb = await rollbackManagedVersion({ homeDir, reloadImpl });
  assert.equal(rb.restored.version, '0.3.0');
  assert.equal(reloaded.at(-1).version, '0.3.0');
  assert.equal(readConfig(homeDir).dockWidth, 488);
  assert.equal(fs.readFileSync(wpPath, 'utf8'), 'keep-me');
});

test('runtime health check verifies Node, bundle, LaunchAgent, daemon version, Dock, binding and multi-window remount', async (t) => {
  const homeDir = makeTempDir(t);
  const pages = [
    { id: 'main', webSocketDebuggerUrl: 'ws://127.0.0.1:45001/devtools/page/main' },
    { id: 'detached', webSocketDebuggerUrl: 'ws://127.0.0.1:45001/devtools/page/detached' },
  ];

  const baseDeps = {
    nodeVersion: '22.14.0',
    verifyBundle: async () => ({ ok: true }),
    getTaskStatus: () => ({ exists: true, loaded: true, state: 'running' }),
    readDaemonPid: () => 4242,
    readState: () => ({ status: 'ready', daemonPid: 4242, instance: 'new-inst', uiVersion: '0.4.0', bundleVersion: 'abc123456789', attachedWindows: 2 }),
    discoverEndpoint: async () => ({ reachable: true, port: 45001 }),
    listPages: async () => pages,
    probePage: async () => ({ status: 'ready', hasDock: true, hasBinding: true, version: 'abc123456789' }),
    sleep: async () => {},
  };

  const healthy = await runRuntimeHealthCheck({
    homeDir,
    origin: { stableRoot: homeDir },
    targetVersion: '0.4.0',
    previousInstance: 'old-inst',
    requireLaunchAgent: true,
    waitMs: 50,
    deps: baseDeps,
  });
  assert.equal(healthy.ok, true);
  assert.equal(healthy.checks.multiWindow.healthy, 2);
  assert.equal(healthy.checks.multiWindow.total, 2);

  // Detached window missing Dock host fails health check!
  const degraded = await runRuntimeHealthCheck({
    homeDir,
    origin: { stableRoot: homeDir },
    targetVersion: '0.4.0',
    waitMs: 50,
    deps: {
      ...baseDeps,
      probePage: async (p) => p.id === 'main'
        ? { status: 'ready', hasDock: true, hasBinding: true, version: 'abc123456789' }
        : { status: 'unmounted', hasDock: false, hasBinding: true, version: '' },
    },
  });
  assert.equal(degraded.ok, false);
  assert.ok(degraded.failures.includes('dock'));
  assert.ok(degraded.failures.includes('multiWindow'));
});

test('coordinator orchestrates signed ZIP check/download/task-aware apply, health check, and automatic rollback', async (t) => {
  const homeDir = makeTempDir(t);
  const kp = generateEd25519KeyPair();
  const prevDir = makeTempDir(t, 'prism-prev-');
  fs.mkdirSync(path.join(prevDir, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(prevDir, 'src', 'runtime'), { recursive: true });
  fs.writeFileSync(path.join(prevDir, 'package.json'), JSON.stringify({ name: 'codex-prism-mac', version: '0.3.0', type: 'module' }));
  fs.writeFileSync(path.join(prevDir, 'bin', 'codex-prism.mjs'), '#!/usr/bin/env node\n');
  fs.writeFileSync(
    path.join(prevDir, 'src', 'runtime', 'bundle-compiler.mjs'),
    `export const BASE_VERSION = '0.3.0';\nexport function compileRuntimeBundle() { return { version: 'prev12345678', script: '(()=>{})()' }; }\n`
  );

  const zip40 = createFakePackageZip(t, { version: '0.4.0', build: 400 });
  const signed = buildSignedManifest({ keyPair: kp, zip: zip40 });
  const origin = {
    kind: 'archive',
    repoRoot: prevDir,
    stableRoot: prevDir,
    stableCli: path.join(prevDir, 'bin', 'codex-prism.mjs'),
    stableNode: process.execPath,
    packageJsonPath: path.join(prevDir, 'package.json'),
    upgradeCommand: '',
  };

  let healthShouldPass = false;
  const reloads = [];
  const notifications = [];
  const mockRequest = async (url) => {
    if (url.endsWith('release-manifest.json')) return new Response(JSON.stringify(signed), { status: 200 });
    if (url.endsWith(zip40.name)) return new Response(zip40.bytes, { status: 200 });
    return new Response(null, { status: 404 });
  };

  const coord = createUpdateCoordinator({
    homeDir,
    origin,
    currentVersion: '0.3.0',
    currentBuild: 300,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    request: mockRequest,
    reloadImpl: async (orig, ver) => { reloads.push({ root: orig.stableRoot, ver }); },
    healthCheckImpl: async ({ targetVersion }) => healthShouldPass
      ? { ok: true, targetVersion, failures: [], checks: {} }
      : { ok: false, targetVersion, failures: ['windowStatus', 'dock'], checks: {} },
    notify: (st, restore) => notifications.push({ lifecycle: st.lifecycle, restore }),
  });

  // 1. Background auto-check defers when Codex is busy, then runs automatically on idle without stealing focus!
  coord.setTaskContext({ busy: true, typing: false, windowCount: 2 });
  const deferredAuto = await coord.command(null, { action: 'autoCheck' });
  assert.equal(deferredAuto.skipped, true);
  assert.equal(deferredAuto.reason, 'task-busy');
  assert.equal(coord.state().taskContext.deferredAutoCheck, true);

  coord.setTaskContext({ busy: false, typing: false, windowCount: 2 });
  for (let i = 0; i < 40 && coord.state().lifecycle !== 'available'; i++) {
    await new Promise(r => setTimeout(r, 15));
  }
  assert.equal(coord.state().lifecycle, 'available');
  assert.equal(coord.state().available, '0.4.0');
  assert.equal(coord.state().hasVerifiedAsset, true);
  assert.ok(notifications.every(n => n.restore === null));

  // 2. Download & stage into versioned directory
  const dlRes = await coord.command({ id: 'win1' }, { action: 'download' });
  assert.equal(dlRes.ok, true);
  assert.equal(coord.state().lifecycle, 'ready');
  assert.ok(coord.state().staged?.dir);

  // 3. Apply while Codex is typing -> enters waiting-for-idle, then auto-applies when idle,
  //    fails health check -> automatically rolls back to v0.3.0!
  coord.setTaskContext({ busy: false, typing: true, windowCount: 2 });
  const waitRes = await coord.command({ id: 'win1' }, { action: 'apply', version: '0.4.0' });
  assert.equal(waitRes.deferred, true);
  assert.equal(coord.state().lifecycle, 'waiting-for-idle');

  coord.setTaskContext({ busy: false, typing: false, windowCount: 2 });
  for (let i = 0; i < 80 && coord.state().lifecycle !== 'rolled-back'; i++) {
    await new Promise(r => setTimeout(r, 20));
  }
  assert.equal(coord.state().lifecycle, 'rolled-back');
  assert.equal(coord.state().error?.category, 'startup');
  assert.deepEqual(reloads.map(r => r.ver), ['0.4.0', '0.3.0']);

  // State persisted to ~/.codex-prism/update/state.json survives coordinator restart!
  const persisted = readUpdateState(homeDir);
  assert.equal(persisted.lifecycle, 'rolled-back');

  // 4. Now simulate healthy runtime & confirm busy apply succeeds cleanly!
  healthShouldPass = true;
  await coord.command({ id: 'win1' }, { action: 'dismiss' });
  assert.equal(coord.state().lifecycle, 'ready');
  coord.setTaskContext({ busy: true, typing: false, windowCount: 1 });
  const okRes = await coord.command({ id: 'win1' }, { action: 'confirmBusy', version: '0.4.0' });
  assert.equal(okRes.ok, true);
  assert.equal(coord.state().lifecycle, 'succeeded');
  assert.equal(coord.state().canRollback, true);
});

test('release tool generates keys outside repo, builds immutable signed ZIP + manifest, and verifies local & remote', async (t) => {
  const outsideDir = makeTempDir(t, 'prism-keys-');
  const distBase = makeTempDir(t, 'prism-dist-');
  const fakeRepo = makeTempDir(t, 'prism-fake-repo-');

  // Refuse private key inside repository
  assert.throws(
    () => generateReleaseKeyPair({
      privateKeyPath: path.join(fakeRepo, 'secret.jwk'),
      publicKeyPath: path.join(fakeRepo, 'publisher.pub'),
      repoRoot: fakeRepo,
    }),
    /inside the repository/
  );

  const privPath = path.join(outsideDir, 'release-signing.jwk');
  const pubPath = path.join(outsideDir, 'publisher.pub');
  const keyInfo = generateReleaseKeyPair({ privateKeyPath: privPath, publicKeyPath: pubPath, repoRoot: fakeRepo });
  assert.ok(fs.existsSync(privPath));
  assert.ok(fs.existsSync(pubPath));
  assert.equal((fs.statSync(privPath).mode & 0o777), 0o600);

  const repoRoot = path.resolve(import.meta.dirname, '..');
  const repoVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
  const outDir = path.join(distBase, 'v' + repoVersion);
  const packed = await packReleaseArtifacts({
    rootDir: repoRoot,
    outDir,
    build: 300,
    commit: 'b'.repeat(40),
    privateKey: privPath,
    allowDirty: true,
    skipPrivacyGate: true,
  });
  assert.equal(packed.ok, true);
  assert.equal(packed.version, repoVersion);
  assert.equal(packed.build, 300);
  assert.equal(packed.keyId, keyInfo.keyId);
  assert.equal(await computeFileSha256(packed.zipPath), packed.sha256);

  // Immutability: packing the same version into the same dir must refuse to overwrite!
  await assert.rejects(
    packReleaseArtifacts({
      rootDir: repoRoot,
      outDir,
      build: 301,
      commit: 'b'.repeat(40),
      privateKey: privPath,
      allowDirty: true,
      skipPrivacyGate: true,
    }),
    /overwrite/
  );

  // Local verification passes
  const localVerify = await verifyReleaseArtifacts({
    distDir: outDir,
    publicKey: fs.readFileSync(pubPath, 'utf8'),
    expectedVersion: repoVersion,
    expectedBuild: 300,
    expectedCommit: 'b'.repeat(40),
  });
  assert.equal(localVerify.ok, true);

  // Simulated CI remote post-publish re-download verification passes
  const manifestBytes = fs.readFileSync(packed.manifestPath);
  const zipBytes = fs.readFileSync(packed.zipPath);
  const remoteVerify = await verifyPublishedRelease({
    publicKey: fs.readFileSync(pubPath, 'utf8'),
    expectedVersion: repoVersion,
    expectedBuild: 300,
    expectedCommit: 'b'.repeat(40),
    request: async (url) => {
      if (url.endsWith('release-manifest.json')) return new Response(manifestBytes, { status: 200 });
      if (url.endsWith('.zip')) return new Response(zipBytes, { status: 200 });
      return new Response(null, { status: 404 });
    },
  });
  assert.equal(remoteVerify.ok, true);
  assert.equal(remoteVerify.sha256, packed.sha256);
});

test('Dock updateCard renders auto-check switch, release notes, progress bar, busy prompt, and Section 7 failure recovery', () => {
  const viewsSrc = runtimeParts(dockParts);
  const makeEl = (tag) => {
    const attrs = new Map();
    const classes = new Set();
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      classList: { add: (c) => classes.add(c), has: (c) => classes.has(c) },
      children: [],
      textContent: '',
      dataset: {},
      style: {},
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') node.textContent += String(it);
          else node.children.push(it);
        }
      },
    };
    return node;
  };
  const findAll = (root, pred, out = []) => {
    if (!root || typeof root !== 'object') return out;
    if (pred(root)) out.push(root);
    for (const c of (root.children || [])) findAll(c, pred, out);
    return out;
  };
  const allText = (root) => [root.textContent || '', ...(root.children || []).map(allText)].join(' ');

  const patches = [];
  const cfg = createDefaultConfig();
  const ctx = vm.createContext({
    doc: { createElement: makeEl, createElementNS: (_ns, tag) => makeEl(tag) },
    win: {},
    UI_VERSION: '0.3.0',
    setAttr: (n, k, v) => { if (v != null) n.setAttribute(k, v); },
    text: (zh) => zh,
    config: cfg,
    patchConfig: (p) => patches.push(p),
    navigator: { platform: 'MacIntel', userAgent: '', clipboard: { writeText: async () => {} } },
    window: {}, document: {}, Object, Array, Set, Map, Number, Math, String, Boolean,
  });
  vm.runInContext(viewsSrc, ctx);
  const renderCard = (update, updateLogs = null) =>
    vm.runInContext('updateCard', ctx)({
      update,
      updateLogs,
      clearUpdateLogs() {},
      requestUpdate() {},
      toast() {},
      ask() {},
    });

  // 1. Auto-check switch + compact Dock card + dedicated floating Update Modal with multi-version notes
  const availCard = renderCard({
    phase: 'available',
    current: '0.3.0',
    available: '0.4.0',
    installKind: 'archive',
    hasVerifiedAsset: true,
    releaseNotes: { 'zh-CN': '新增签名更新与回滚', en: 'Signed updates' },
  });
  assert.match(allText(availCard), /自动检查更新/);
  assert.match(allText(availCard), /立即更新到 v0\.4\.0/);
  assert.doesNotMatch(allText(availCard), /下载并应用/);

  const renderModal = (update, updateLogs = null) =>
    vm.runInContext('updateModalView', ctx)({
      update,
      updateLogs,
      clearUpdateLogs() {},
      closeUpdateModal() {},
      openUpdateModal() {},
      requestUpdate() {},
      toast() {},
      ask() {},
    });
  const modalTree = renderModal({
    phase: 'available',
    current: '0.3.1',
    available: '0.3.4',
    installKind: 'archive',
    hasVerifiedAsset: true,
    totalBytes: 27 * 1024 * 1024,
    changelog: [
      {
        version: '0.3.4',
        date: '2026-12-25',
        notes: {
          'zh-CN': '**[下载 macOS 完整包](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.4/a.zip)** · [SHA-256](https://github.com/a)\n\n### 新特性\n- **独立更新弹窗**：像 Status Trio 一样居中展示。',
          en: '### New\n- Floating update sheet.',
        },
      },
      {
        version: '0.3.3',
        date: '2026-12-23',
        notes: { 'zh-CN': '- 修复主题细节。', en: '- Theme fixes.' },
      },
      {
        version: '0.3.2',
        date: '2026-12-22',
        notes: { 'zh-CN': '- 新增跳过此版本。', en: '- Skip version support.' },
      },
    ],
  });
  const modalText = allText(modalTree);
  assert.match(modalText, /发现新版本 Codex Prism/);
  assert.match(modalText, /汇总 3 个版本更新/);
  assert.match(modalText, /v0\.3\.4/);
  assert.match(modalText, /v0\.3\.3/);
  assert.match(modalText, /v0\.3\.2/);
  assert.match(modalText, /独立更新弹窗/);
  assert.doesNotMatch(modalText, /下载 macOS 完整包/);
  assert.match(modalText, /跳过此版本/);
  assert.match(modalText, /稍后提醒/);
  assert.match(modalText, /立即更新/);

  const pausedCard = renderCard({ phase: 'paused', current: '0.3.0', available: '0.4.0', bytes: 1024, totalBytes: 2048, progress: 50 });
  assert.match(allText(pausedCard), /继续更新/);

  const okCard = renderCard({ phase: 'succeeded', current: '0.4.0' });
  assert.match(allText(okCard), /已更新到 v0\.4\.0/);

  // 2. Downloading progress bar & pause button
  const dlCard = renderCard({
    phase: 'downloading',
    current: '0.3.0',
    available: '0.4.0',
    bytes: 512 * 1024,
    totalBytes: 1024 * 1024,
    progress: 50,
  });
  const bar = findAll(dlCard, n => n.getAttribute('role') === 'progressbar')[0];
  assert.ok(bar);
  assert.equal(bar.getAttribute('aria-valuenow'), '50');
  assert.match(allText(dlCard), /暂停下载/);

  // 3. Task-busy waiting-for-idle prompt
  const waitCard = renderCard({ phase: 'waiting-for-idle', current: '0.3.0', available: '0.4.0' });
  assert.match(allText(waitCard), /检测到有任务正在运行/);
  assert.match(allText(waitCard), /Codex 不会退出/);
  assert.match(allText(waitCard), /仍然立即应用/);

  // 4. Section 7 recovery states: network, dirty Git, rolled-back + logs, checksum failure
  const netCard = renderCard({ phase: 'network', current: '0.3.0', releaseUrl: `https://github.com/${PROJECT}/releases` });
  assert.match(allText(netCard), /暂时无法连接更新服务器/);
  assert.match(allText(netCard), /重试/);
  assert.match(allText(netCard), /打开发布页/);
  assert.match(allText(netCard), /稍后/);

  const dirtyCard = renderCard({ phase: 'dirty', current: '0.3.0', repoRoot: '/tmp/repo' });
  assert.match(allText(dirtyCard), /检测到 Git 工作区有未提交修改/);
  assert.match(allText(dirtyCard), /查看仓库/);
  assert.match(allText(dirtyCard), /复制检查命令/);

  const rbCard = renderCard({ phase: 'rolled-back', current: '0.3.0' }, 'daemon log line 1');
  assert.match(allText(rbCard), /新版无法正常启动/);
  assert.match(allText(rbCard), /查看日志/);
  assert.match(allText(rbCard), /打开问题反馈/);
  assert.match(allText(rbCard), /知道了/);
  assert.match(allText(rbCard), /daemon log line 1/);

  const sigCard = renderCard({ phase: 'checksum', current: '0.3.0', hasVerifiedAsset: true, available: '0.4.0' });
  assert.match(allText(sigCard), /更新包校验失败/);
  assert.match(allText(sigCard), /重新下载/);
  assert.match(allText(sigCard), /打开发布页/);
});

test('coordinator supports Git auto-rollback on health failure, live download pause/resume, and post-restart health completion', async (t) => {
  // 1. Git auto-rollback resets to recorded previous HEAD when health check fails
  const gitHome = makeTempDir(t, 'prism-git-rb-');
  const gitRepo = makeTempDir(t, 'prism-git-repo-');
  const pkgPath = path.join(gitRepo, 'package.json');
  fs.writeFileSync(pkgPath, JSON.stringify({ version: '0.3.0' }));
  const gitCalls = [];
  const gitReloads = [];
  const gitCoord = createUpdateCoordinator({
    homeDir: gitHome,
    origin: { kind: 'git', repoRoot: gitRepo, stableRoot: gitRepo, packageJsonPath: pkgPath, upgradeCommand: 'git pull --ff-only' },
    currentVersion: '0.3.0',
    publicKey: null,
    request: async () => new Response(null, { status: 302, headers: { location: `https://github.com/${PROJECT}/releases/tag/v0.4.0` } }),
    execFileImpl: async (_bin, args) => {
      gitCalls.push(args);
      if (args[0] === 'rev-parse') return { stdout: '1111111111111111111111111111111111111111\n' };
      if (args[0] === 'status') return { stdout: '' };
      if (args[0] === 'merge') { fs.writeFileSync(pkgPath, JSON.stringify({ version: '0.4.0' })); return { stdout: '' }; }
      if (args[0] === 'reset') { fs.writeFileSync(pkgPath, JSON.stringify({ version: '0.3.0' })); return { stdout: '' }; }
      return { stdout: '' };
    },
    verifyImpl: async () => {},
    reloadImpl: async (_orig, ver) => { gitReloads.push(ver); },
    healthCheckImpl: async () => ({ ok: false, failures: ['daemonVersion'], checks: {} }),
  });

  await gitCoord.command(null, { action: 'check' });
  assert.equal(gitCoord.state().lifecycle, 'available');
  await gitCoord.command(null, { action: 'apply', version: '0.4.0' });
  assert.equal(gitCoord.state().lifecycle, 'rolled-back');
  assert.ok(gitCalls.some(args => args[0] === 'reset' && args[1] === '--hard' && args[2] === '1111111111111111111111111111111111111111'));
  assert.deepEqual(gitReloads, ['0.4.0', '0.3.0']);

  // 2. Post-restart coordinator recovers applying state from dead PID and completes pending health check
  const restartHome = makeTempDir(t, 'prism-restart-');
  const prevState = createInitialUpdateState({ currentVersion: '0.3.0', currentBuild: 300, installKind: 'homebrew' });
  writeUpdateState({
    ...prevState,
    lifecycle: 'applying',
    phase: 'applying',
    ownerPid: 999999,
    available: '0.4.0',
    target: { version: '0.4.0', build: 400 },
  }, restartHome);

  const postCoord = createUpdateCoordinator({
    homeDir: restartHome,
    origin: { kind: 'homebrew', repoRoot: restartHome, stableRoot: restartHome, packageJsonPath: path.join(restartHome, 'package.json') },
    currentVersion: '0.4.0',
    currentBuild: 400,
    healthCheckImpl: async ({ targetVersion }) => ({ ok: true, targetVersion, failures: [], checks: {} }),
  });
  assert.equal(postCoord.state().lifecycle, 'health-check');
  assert.equal(postCoord.state().pendingHealthCheck, true);
  const completed = await postCoord.completePendingHealthCheck();
  assert.equal(completed.ok, true);
  assert.equal(postCoord.state().lifecycle, 'succeeded');
  assert.equal(postCoord.state().pendingHealthCheck, false);
  assert.equal(readUpdateState(restartHome).lifecycle, 'succeeded');

  // 3. CLI `update status` reads isolated persistent state cleanly
  const cliOut = execFileSync(process.execPath, [path.resolve(import.meta.dirname, '..', 'bin', 'codex-prism.mjs'), 'update', 'status'], {
    env: { ...process.env, HOME: restartHome },
    encoding: 'utf8',
    timeout: 8000,
  });
  const parsed = JSON.parse(cliOut);
  assert.equal(parsed.lifecycle, 'succeeded');
});

test('initial ZIP install self-hosts into managed versions dir so deleting download folder never breaks Prism', (t) => {
  const homeDir = makeTempDir(t, 'prism-managed-home-');
  const downloadsDir = makeTempDir(t, 'prism-downloads-');
  const unzipped = path.join(downloadsDir, 'Codex-Prism-macOS-v0.3.1');
  fs.mkdirSync(path.join(unzipped, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(unzipped, 'src'), { recursive: true });
  fs.writeFileSync(path.join(unzipped, 'package.json'), JSON.stringify({ name: 'codex-prism-mac', version: '0.3.1', type: 'module' }));
  fs.writeFileSync(path.join(unzipped, 'release-meta.json'), JSON.stringify({ version: '0.3.1', build: 301, commit: 'c'.repeat(40) }));
  fs.writeFileSync(path.join(unzipped, 'bin', 'codex-prism.mjs'), '#!/usr/bin/env node\n');
  fs.writeFileSync(path.join(unzipped, '.DS_Store'), 'junk');

  const first = ensureManagedArchiveInstall({ sourceRoot: unzipped, homeDir });
  assert.equal(first.copied, true);
  assert.equal(first.version, '0.3.1');
  assert.equal(first.build, 301);
  assert.ok(first.managedRoot.endsWith(path.join('.codex-prism', 'update', 'versions', 'v0.3.1-b301')));
  assert.equal(fs.existsSync(path.join(first.managedRoot, '.DS_Store')), false);

  // User deletes original downloaded folder -> managed copy & version pointer stay intact!
  fs.rmSync(unzipped, { recursive: true, force: true });
  assert.equal(fs.existsSync(first.managedCli), true);
  assert.equal(readVersionPointer(homeDir).active.rootPath, first.managedRoot);
  assert.equal(detectInstallOrigin(first.managedRoot).managed, true);

  // Re-installing from inside the managed dir reuses it in place without copying again.
  const second = ensureManagedArchiveInstall({ sourceRoot: first.managedRoot, homeDir });
  assert.equal(second.copied, false);
  assert.equal(second.managedRoot, first.managedRoot);
});

test('checksum failure resets stale download byte counters before subsequent download', async (t) => {
  const homeDir = makeTempDir(t, 'prism-checksum-reset-');
  const kp = generateEd25519KeyPair();
  const zip = createFakePackageZip(t, { version: '0.4.0', build: 400 });
  const signed = buildSignedManifest({ keyPair: kp, zip });
  let tamper = true;
  const coord = createUpdateCoordinator({
    homeDir,
    origin: { kind: 'archive', repoRoot: homeDir, stableRoot: homeDir, packageJsonPath: path.join(homeDir, 'package.json') },
    currentVersion: '0.3.0',
    currentBuild: 300,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    request: async (url) => {
      if (url.endsWith('release-manifest.json')) return new Response(JSON.stringify(signed), { status: 200 });
      const body = tamper ? Buffer.alloc(zip.size, 0x55) : zip.bytes;
      return new Response(body, { status: 200 });
    },
  });

  await coord.command(null, { action: 'check' });
  const bad = await coord.command(null, { action: 'download' });
  assert.equal(bad.ok, false);
  assert.equal(coord.state().phase, 'checksum');
  assert.equal(coord.state().bytes, 0);

  tamper = false;
  await coord.command(null, { action: 'dismiss' });
  const ok = await coord.command(null, { action: 'download' });
  assert.equal(ok.ok, true);
  assert.equal(coord.state().lifecycle, 'ready');
});

test('multi-version changelog aggregation collects intermediate versions and skip-version silences only background checks', async (t) => {
  // 1. Changelog extractor strips raw download link headers and parses multiple versions
  const sampleChangelog = [
    '# 更新日志 · Changelog',
    '## [v0.3.4](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.4) · 2026-12-25',
    '**[下载 macOS 完整包](https://github.com/Rentrer/codex-prism-mac/releases/download/v0.3.4/x.zip)** · [SHA-256](https://github.com/x)',
    '### 亮点',
    '- 支持跨版本日志聚合。',
    '### English',
    '- Multi-version changelog aggregation.',
    '---',
    '## [v0.3.3](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.3) · 2026-12-23',
    '- 优化壁纸加载。',
    '## [v0.3.2](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.2) · 2026-12-22',
    '- 新增跳过此版本。',
    '## [v0.3.1](https://github.com/Rentrer/codex-prism-mac/releases/tag/v0.3.1) · 2026-12-21',
    '- 首个签名版本。',
  ].join('\n');

  const extracted = extractRecentChangelogEntries(sampleChangelog, '0.3.4', 10);
  assert.deepEqual(extracted.map(e => e.version), ['0.3.4', '0.3.3', '0.3.2', '0.3.1']);
  assert.doesNotMatch(extracted[0].notes['zh-CN'], /下载 macOS 完整包/);
  assert.match(extracted[0].notes['zh-CN'], /跨版本日志聚合/);

  // 2. Signed manifest with multi-version changelog aggregates only versions > currentVersion
  const kp = generateEd25519KeyPair();
  const zip34 = createFakePackageZip(t, { version: '0.3.4', build: 304 });
  const manifest34 = buildSignedManifest({
    keyPair: kp,
    version: '0.3.4',
    build: 304,
    zip: zip34,
    overrides: { changelog: extracted },
  });
  const verified34 = verifyReleaseManifest(manifest34, { publicKey: kp.publicKey, currentVersion: '0.3.1', currentBuild: 301 });
  const missed = collectMissedChangelog(verified34, '0.3.1');
  assert.deepEqual(missed.map(e => e.version), ['0.3.4', '0.3.3', '0.3.2']);

  // 3. Coordinator skip action persists skippedVersion: autoCheck stays quiet, manual check still shows, newer v0.3.5 unskips!
  const homeDir = makeTempDir(t, 'prism-skip-home-');
  const zip35 = createFakePackageZip(t, { version: '0.3.5', build: 305 });
  const manifest35 = buildSignedManifest({
    keyPair: kp,
    version: '0.3.5',
    build: 305,
    zip: zip35,
    overrides: { changelog: [{ version: '0.3.5', date: '2026-12-26', notes: { 'zh-CN': '- 0.3.5 新版', en: '- 0.3.5' } }, ...extracted] },
  });
  let activeManifest = manifest34;
  const coord = createUpdateCoordinator({
    homeDir,
    origin: { kind: 'archive', repoRoot: homeDir, stableRoot: homeDir, packageJsonPath: path.join(homeDir, 'package.json') },
    currentVersion: '0.3.1',
    currentBuild: 301,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    autoCheckIntervalMs: 0,
    request: async () => new Response(JSON.stringify(activeManifest), { status: 200 }),
  });

  await coord.command(null, { action: 'check' });
  assert.equal(coord.state().lifecycle, 'available');
  assert.deepEqual(coord.state().changelog.map(e => e.version), ['0.3.4', '0.3.3', '0.3.2']);

  // User clicks "Skip This Version"
  await coord.command(null, { action: 'skip', version: '0.3.4' });
  assert.equal(coord.state().lifecycle, 'idle');
  assert.equal(coord.state().skippedVersion, '0.3.4');
  assert.equal(readUpdateState(homeDir).skippedVersion, '0.3.4');

  // Background auto-check ignores skipped v0.3.4 silently
  const autoSkipped = await coord.command(null, { action: 'autoCheck', force: true });
  assert.equal(autoSkipped.available, false);
  assert.equal(autoSkipped.skippedVersion, '0.3.4');
  assert.equal(coord.state().lifecycle, 'idle');

  // Manual check still displays v0.3.4!
  const manualShow = await coord.command(null, { action: 'check' });
  assert.equal(manualShow.available, true);
  assert.equal(coord.state().lifecycle, 'available');

  // Newer release v0.3.5 automatically clears skippedVersion on autoCheck!
  activeManifest = manifest35;
  await coord.command(null, { action: 'skip', version: '0.3.4' });
  const autoNewer = await coord.command(null, { action: 'autoCheck', force: true });
  assert.equal(autoNewer.available, true);
  assert.equal(coord.state().available, '0.3.5');
  assert.equal(coord.state().skippedVersion, '');
  assert.deepEqual(coord.state().changelog.map(e => e.version), ['0.3.5', '0.3.4', '0.3.3', '0.3.2']);

  // Unskip clears skippedVersion explicitly
  await coord.command(null, { action: 'skip', version: '0.3.5' });
  assert.equal(coord.state().skippedVersion, '0.3.5');
  await coord.command(null, { action: 'unskip' });
  assert.equal(coord.state().skippedVersion, '');
  assert.equal(readUpdateState(homeDir).skippedVersion, '');
});

test('rollback persists pointer and rolled-back state BEFORE reloadImpl, health check retries window mount, and success prunes caches', async (t) => {
  // 1. Health check retries window probes until late-mounting window becomes ready
  const hcHome = makeTempDir(t, 'prism-hc-retry-');
  let probeCalls = 0;
  const retriedHealth = await runRuntimeHealthCheck({
    homeDir: hcHome,
    origin: { stableRoot: hcHome },
    targetVersion: '0.4.0',
    waitMs: 500,
    pollIntervalMs: 10,
    deps: {
      nodeVersion: '22.15.0',
      verifyBundle: async () => ({ ok: true }),
      getTaskStatus: () => ({ exists: true, loaded: true, state: 'running' }),
      readDaemonPid: () => 5151,
      readState: () => ({ status: 'ready', daemonPid: 5151, instance: 'inst-new', uiVersion: '0.4.0', bundleVersion: 'bndl111', attachedWindows: 1 }),
      discoverEndpoint: async () => ({ reachable: true, port: 45002 }),
      listPages: async () => [{ id: 'w1', webSocketDebuggerUrl: 'ws://127.0.0.1:45002/devtools/page/w1' }],
      probePage: async () => {
        probeCalls++;
        if (probeCalls === 1) return { status: 'unmounted', hasDock: false, hasBinding: false, version: '' };
        return { status: 'ready', hasDock: true, hasBinding: true, version: 'bndl111' };
      },
      sleep: async () => {},
    },
  });
  assert.equal(retriedHealth.ok, true);
  assert.ok(probeCalls >= 2);

  // 2. Rollback writes rolled-back state & restored pointer BEFORE reloadImpl fires (no infinite loop if daemon dies mid-reload)
  const homeDir = makeTempDir(t, 'prism-rb-before-reload-');
  const zip30 = createFakePackageZip(t, { version: '0.3.0', build: 300 });
  const zip40 = createFakePackageZip(t, { version: '0.4.0', build: 400 });
  const staged30 = await stageZipVersion({ homeDir, zipPath: zip30.zipPath, targetVersion: '0.3.0', targetBuild: 300 });
  await activateManagedVersion({
    homeDir,
    versionDir: staged30.versionDir,
    version: '0.3.0',
    build: 300,
    reloadImpl: async () => {},
  });
  const staged40 = await stageZipVersion({ homeDir, zipPath: zip40.zipPath, targetVersion: '0.4.0', targetBuild: 400 });
  await activateManagedVersion({
    homeDir,
    versionDir: staged40.versionDir,
    version: '0.4.0',
    build: 400,
    reloadImpl: async () => {},
  });

  // Put a stale ZIP in downloads/ and an extra old version dir to verify post-success pruning later
  const dlDir = getPaths(homeDir).updateDownloadsDir;
  fs.writeFileSync(path.join(dlDir, 'Codex-Prism-macOS-v0.4.0.zip'), zip40.bytes);
  const oldExtraDir = path.join(getPaths(homeDir).updateVersionsDir, 'v0.2.9-b290');
  fs.mkdirSync(oldExtraDir, { recursive: true });

  // Simulate post-restart health check failing -> auto-rollback must persist state BEFORE reloadImpl runs!
  writeUpdateState({
    ...createInitialUpdateState({ currentVersion: '0.4.0', currentBuild: 400, installKind: 'archive', rootPath: staged40.versionDir }),
    lifecycle: 'applying',
    phase: 'applying',
    ownerPid: 999998,
    available: '0.4.0',
    target: { version: '0.4.0', build: 400 },
    previous: { installKind: 'archive', version: '0.3.0', build: 300, rootPath: staged30.versionDir },
  }, homeDir);

  let stateInsideReload = null;
  let pointerInsideReload = null;
  const rbCoord = createUpdateCoordinator({
    homeDir,
    origin: {
      kind: 'archive',
      managed: true,
      repoRoot: staged40.versionDir,
      stableRoot: staged40.versionDir,
      stableCli: path.join(staged40.versionDir, 'bin', 'codex-prism.mjs'),
      stableNode: process.execPath,
      packageJsonPath: path.join(staged40.versionDir, 'package.json'),
    },
    currentVersion: '0.4.0',
    currentBuild: 400,
    healthCheckImpl: async () => ({ ok: false, failures: ['dock'], checks: {} }),
    reloadImpl: async () => {
      stateInsideReload = readUpdateState(homeDir);
      pointerInsideReload = readVersionPointer(homeDir);
    },
  });
  await rbCoord.completePendingHealthCheck();
  assert.equal(stateInsideReload.lifecycle, 'rolled-back');
  assert.equal(stateInsideReload.pendingHealthCheck, false);
  assert.equal(stateInsideReload.ownerPid, 0);
  assert.equal(pointerInsideReload.active.version, '0.3.0');

  // 3. Successful post-restart health check clears stale target/available/staged and prunes old downloads & extra versions
  await activateManagedVersion({
    homeDir,
    versionDir: staged40.versionDir,
    version: '0.4.0',
    build: 400,
    previous: { installKind: 'archive', version: '0.3.0', build: 300, rootPath: staged30.versionDir },
    reloadImpl: async () => {},
  });
  fs.mkdirSync(oldExtraDir, { recursive: true });
  fs.writeFileSync(path.join(dlDir, 'Codex-Prism-macOS-v0.4.0.zip'), zip40.bytes);
  writeUpdateState({
    ...createInitialUpdateState({ currentVersion: '0.4.0', currentBuild: 400, installKind: 'archive', rootPath: staged40.versionDir }),
    lifecycle: 'applying',
    phase: 'applying',
    ownerPid: 999997,
    available: '0.4.0',
    target: { version: '0.4.0', build: 400 },
    staged: { version: '0.4.0', build: 400, dir: staged40.versionDir },
    previous: { installKind: 'archive', version: '0.3.0', build: 300, rootPath: staged30.versionDir },
  }, homeDir);

  const okCoord = createUpdateCoordinator({
    homeDir,
    origin: {
      kind: 'archive',
      managed: true,
      repoRoot: staged40.versionDir,
      stableRoot: staged40.versionDir,
      stableCli: path.join(staged40.versionDir, 'bin', 'codex-prism.mjs'),
      stableNode: process.execPath,
      packageJsonPath: path.join(staged40.versionDir, 'package.json'),
    },
    currentVersion: '0.4.0',
    currentBuild: 400,
    healthCheckImpl: async () => ({ ok: true, failures: [], checks: {} }),
  });
  await okCoord.completePendingHealthCheck();
  assert.equal(okCoord.state().lifecycle, 'succeeded');
  assert.equal(okCoord.state().available, null);
  assert.equal(okCoord.state().staged, null);
  assert.deepEqual(fs.readdirSync(dlDir), []);
  assert.equal(fs.existsSync(oldExtraDir), false);
  assert.equal(fs.existsSync(staged40.versionDir), true);
  assert.equal(fs.existsSync(staged30.versionDir), true);
  // Dismissing after succeeded returns cleanly to idle (never stale ready!)
  await okCoord.command(null, { action: 'dismiss' });
  assert.equal(okCoord.state().lifecycle, 'idle');
});

test('updateModalView renders dedicated titles & error details for error phases and two-step rollback confirm', () => {
  const viewsSrc = runtimeParts(dockParts);
  const makeEl = (tag) => {
    const attrs = new Map();
    const classes = new Set();
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      classList: { add: (c) => classes.add(c), has: (c) => classes.has(c) },
      children: [],
      textContent: '',
      dataset: {},
      style: {},
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      append(...items) {
        for (const it of items) {
          if (it == null || it === false) continue;
          if (typeof it === 'string' || typeof it === 'number') node.textContent += String(it);
          else node.children.push(it);
        }
      },
    };
    return node;
  };
  const allText = (root) => [root.textContent || '', ...(root.children || []).map(allText)].join(' ');
  const ctx = vm.createContext({
    doc: { createElement: makeEl, createElementNS: (_ns, tag) => makeEl(tag) },
    win: {},
    UI_VERSION: '0.3.1',
    setAttr: (n, k, v) => { if (v != null) n.setAttribute(k, v); },
    text: (zh) => zh,
    config: createDefaultConfig(),
    patchConfig: () => {},
    navigator: { platform: 'MacIntel', userAgent: '', clipboard: { writeText: async () => {} } },
    window: {}, document: {}, Object, Array, Set, Map, Number, Math, String, Boolean,
  });
  vm.runInContext(viewsSrc, ctx);
  const renderModal = (update, extraUi = {}) => vm.runInContext('updateModalView', ctx)({
    update,
    updateLogs: null,
    modalRollbackConfirm: false,
    requestUpdate: () => {},
    closeUpdateModal: () => {},
    renderUpdateModal: () => {},
    toast: () => {},
    ...extraUi,
  });

  const incompatModal = renderModal({
    phase: 'incompatible',
    current: '0.3.0',
    error: { code: 'incompatible', detail: 'minimumCodex: need 27.0.0, have 26.1209.41427' },
  });
  const incompatText = allText(incompatModal);
  assert.match(incompatText, /当前环境不满足新版要求/);
  assert.doesNotMatch(incompatText, /发现新版本 Codex Prism/);
  assert.match(incompatText, /minimumCodex: need 27\.0\.0/);

  const expiredModal = renderModal({ phase: 'expired', current: '0.3.0' });
  assert.match(allText(expiredModal), /更新检查信息已过期/);

  // Two-step rollback confirmation inside succeeded modal
  const succInitial = renderModal({
    phase: 'succeeded',
    current: '0.3.1',
    canRollback: true,
    previous: { version: '0.3.0' },
  });
  assert.match(allText(succInitial), /恢复上一版 v0\.3\.0/);
  assert.doesNotMatch(allText(succInitial), /确认恢复/);

  const succConfirm = renderModal({
    phase: 'succeeded',
    current: '0.3.1',
    canRollback: true,
    previous: { version: '0.3.0' },
  }, { modalRollbackConfirm: true });
  assert.match(allText(succConfirm), /确认恢复/);
});

