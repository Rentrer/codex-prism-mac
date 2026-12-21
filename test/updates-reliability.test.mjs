/* Codex Prism (macOS) · GPL-3.0-only · Update state machine, stall timeout, proxy transport, keyring & E2E rollback tests */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createDefaultConfig } from '../src/config/schema.mjs';
import { getPaths, readConfig, updateConfigPatch } from '../src/config/store.mjs';
import { triggerSelfReload } from '../src/platform/mac-launcher.mjs';
import { dockParts } from '../src/runtime/bundle-compiler.mjs';
import { renderDownloadProgressLine } from '../src/tools/mac-manager.mjs';
import { createUpdateCoordinator } from '../src/updates/coordinator.mjs';
import { checkAvailableDiskSpace, downloadAndVerifyAsset } from '../src/updates/downloader.mjs';
import { runRuntimeHealthCheck } from '../src/updates/health-check.mjs';
import {
  exportRawPublicKeyBase64,
  generateEd25519KeyPair,
  hasConfiguredPublicKey,
  parseEd25519PublicKeys,
  readBundledPublicKey,
  signReleaseManifest,
  verifyManifestSignature,
  verifyReleaseManifest,
} from '../src/updates/manifest.mjs';
import {
  buildProxyChildEnv,
  clearSystemProxyCache,
  createProxyAwareFetch,
  parseProxyUrl,
  parseScutilProxyOutput,
  resolveProxyForUrl,
} from '../src/updates/proxy-fetch.mjs';
import { applyGitUpgrade, applyHomebrewUpgrade } from '../src/updates/adapters.mjs';
import { PROJECT } from '../src/updates/release.mjs';
import {
  backupConfigBeforeUpgrade,
  createInitialUpdateState,
  readUpdateState,
  readVersionPointer,
  restoreConfigBackupIfNeeded,
  touchDaemonWake,
  writeUpdateState,
} from '../src/updates/state-store.mjs';
import { activateManagedVersion, stageZipVersion } from '../src/updates/zip-adapter.mjs';
import { runtimeParts } from './optics/fixture.mjs';

function makeTempDir(t, prefix = 'prism-rel-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createFakeReleaseZip(t, {
  version = '0.4.0',
  build = 400,
  commit = 'a'.repeat(40),
  includeReleaseMeta = true,
} = {}) {
  const work = makeTempDir(t, 'prism-zip-rel-');
  const pkgRoot = path.join(work, `Codex-Prism-macOS-v${version}`);
  fs.mkdirSync(path.join(pkgRoot, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(pkgRoot, 'src', 'runtime'), { recursive: true });
  fs.writeFileSync(path.join(pkgRoot, 'package.json'), JSON.stringify({ name: 'codex-prism-mac', version, type: 'module' }, null, 2));
  if (includeReleaseMeta) {
    fs.writeFileSync(
      path.join(pkgRoot, 'release-meta.json'),
      JSON.stringify({ version, build, commit, publishedAt: '2026-12-20T00:00:00.000Z' }, null, 2)
    );
  }
  fs.writeFileSync(path.join(pkgRoot, 'bin', 'codex-prism.mjs'), '#!/usr/bin/env node\nconsole.log("ok");\n', { mode: 0o755 });
  fs.writeFileSync(
    path.join(pkgRoot, 'src', 'runtime', 'bundle-compiler.mjs'),
    `export const BASE_VERSION = ${JSON.stringify(version)};\nexport function compileRuntimeBundle() { return { version: 'bundle-${version}', script: '(()=>{})()' }; }\n`
  );
  const zipPath = path.join(work, `Codex-Prism-macOS-v${version}.zip`);
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--norsrc', '--keepParent', pkgRoot, zipPath]);
  const bytes = fs.readFileSync(zipPath);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return { zipPath, bytes, size: bytes.byteLength, sha256, version, build, commit, name: path.basename(zipPath) };
}

function makeSignedManifest(keyPair, zip, overrides = {}) {
  return signReleaseManifest({
    schemaVersion: 1,
    project: PROJECT,
    version: zip.version,
    build: zip.build,
    commit: zip.commit,
    publishedAt: '2026-12-20T12:00:00.000Z',
    minimumNode: '22.0.0',
    minimumMacOS: '13.0.0',
    minimumCodex: '26.0.0',
    configSchema: 1,
    runtimeProtocol: 1,
    releaseNotes: { 'zh-CN': `发布 v${zip.version}`, en: `Release v${zip.version}` },
    releaseUrl: `https://github.com/${PROJECT}/releases/tag/v${zip.version}`,
    assets: [
      {
        kind: 'zip',
        platform: 'darwin',
        name: zip.name,
        url: `https://github.com/${PROJECT}/releases/download/v${zip.version}/${zip.name}`,
        size: zip.size,
        sha256: zip.sha256,
      },
    ],
    ...overrides,
  }, keyPair.privateKey);
}

test('expired offer silently refreshes on apply, snooze persists across restarts, and cancelDownload wipes .part', async (t) => {
  const homeDir = makeTempDir(t);
  const kp = generateEd25519KeyPair();
  const zip40 = createFakeReleaseZip(t, { version: '0.4.0', build: 400 });
  const zip41 = createFakeReleaseZip(t, { version: '0.4.1', build: 410, commit: 'b'.repeat(40) });
  const manifest40 = makeSignedManifest(kp, zip40);
  const manifest41 = makeSignedManifest(kp, zip41);

  let clock = 1_700_000_000_000;
  let activeManifest = manifest40;
  let activeZip = zip40;
  let manifestFetches = 0;

  const coord = createUpdateCoordinator({
    homeDir,
    origin: { kind: 'archive', repoRoot: homeDir, stableRoot: homeDir, packageJsonPath: path.join(homeDir, 'package.json') },
    currentVersion: '0.3.0',
    currentBuild: 300,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    offerTtlMs: 1000,
    snoozeDurationMs: 5000,
    autoCheckIntervalMs: 0,
    now: () => clock,
    reloadImpl: async () => {},
    healthCheckImpl: async ({ targetVersion }) => ({ ok: true, targetVersion, failures: [], checks: {} }),
    request: async (url) => {
      if (url.endsWith('release-manifest.json')) {
        manifestFetches++;
        return new Response(JSON.stringify(activeManifest), { status: 200 });
      }
      if (url.endsWith(activeZip.name)) {
        return new Response(activeZip.bytes, { status: 200 });
      }
      return new Response(null, { status: 404 });
    },
  });

  // 1. Check -> remindLater persists snoozeUntil and marks state.snoozed = true
  await coord.command(null, { action: 'check' });
  assert.equal(coord.state().lifecycle, 'available');
  assert.equal(coord.state().snoozed, false);

  await coord.command(null, { action: 'remindLater' });
  assert.equal(coord.state().snoozed, true);
  assert.equal(coord.state().snoozeUntil, clock + 5000);
  assert.equal(readUpdateState(homeDir).snoozeUntil, clock + 5000);

  // Background autoCheck for the same version stays snoozed
  clock += 500;
  await coord.command(null, { action: 'autoCheck', force: true });
  assert.equal(coord.state().snoozed, true);

  // 2. Advance past offer TTL (1000ms) -> clicking apply silently re-checks and seamlessly installs!
  clock += 2000;
  const fetchesBeforeApply = manifestFetches;
  const applied = await coord.command(null, { action: 'apply', version: '0.4.0' });
  assert.equal(applied.ok, true);
  assert.equal(coord.state().lifecycle, 'succeeded');
  assert.equal(coord.state().snoozed, false);
  assert.ok(manifestFetches > fetchesBeforeApply);

  // 3. When a newer version publishes while an offer expired, apply refreshes to the new version instead of installing blind
  activeManifest = manifest40;
  activeZip = zip40;
  const coord2 = createUpdateCoordinator({
    homeDir: makeTempDir(t),
    origin: { kind: 'archive', repoRoot: homeDir, stableRoot: homeDir, packageJsonPath: path.join(homeDir, 'package.json') },
    currentVersion: '0.3.0',
    currentBuild: 300,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    offerTtlMs: 500,
    now: () => clock,
    request: async (url) => {
      if (url.endsWith('release-manifest.json')) return new Response(JSON.stringify(activeManifest), { status: 200 });
      return new Response(activeZip.bytes, { status: 200 });
    },
  });
  await coord2.command(null, { action: 'check' });
  assert.equal(coord2.state().available, '0.4.0');
  activeManifest = manifest41;
  activeZip = zip41;
  clock += 1000;
  const refreshedNew = await coord2.command(null, { action: 'apply', version: '0.4.0' });
  assert.equal(refreshedNew.ok, true);
  assert.equal(refreshedNew.versionChanged, true);
  assert.equal(coord2.state().lifecycle, 'available');
  assert.equal(coord2.state().available, '0.4.1');

  // 4. cancelDownload during active download aborts cleanly, deletes .part/.meta.json, and returns to available (NOT paused)
  const cancelHome = makeTempDir(t);
  let releaseSecondChunk;
  const secondChunkGate = new Promise(r => { releaseSecondChunk = r; });
  const half = Math.floor(zip40.size / 2);
  let cancelCoord;
  cancelCoord = createUpdateCoordinator({
    homeDir: cancelHome,
    origin: { kind: 'archive', repoRoot: cancelHome, stableRoot: cancelHome, packageJsonPath: path.join(cancelHome, 'package.json') },
    currentVersion: '0.3.0',
    currentBuild: 300,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    request: async (url) => {
      if (url.endsWith('release-manifest.json')) return new Response(JSON.stringify(manifest40), { status: 200 });
      let sentFirst = false;
      const stream = new ReadableStream({
        async pull(controller) {
          if (!sentFirst) {
            sentFirst = true;
            controller.enqueue(zip40.bytes.subarray(0, half));
            setTimeout(() => {
              void cancelCoord.command(null, { action: 'cancelDownload' });
              releaseSecondChunk();
            }, 15);
            return;
          }
          await secondChunkGate;
          controller.enqueue(zip40.bytes.subarray(half));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-length': String(zip40.size) } });
    },
  });
  await cancelCoord.command(null, { action: 'check' });
  const cancelRes = await cancelCoord.command(null, { action: 'download' });
  assert.equal(cancelRes.cancelled, true);
  assert.equal(cancelCoord.state().lifecycle, 'available');
  assert.equal(cancelCoord.state().bytes, 0);
  assert.deepEqual(fs.readdirSync(getPaths(cancelHome).updateDownloadsDir), []);
});

test('downloader uses inactivity stall timeout (allows slow steady streams, aborts true stalls, checks disk space & reports ETA)', async (t) => {
  const payload = crypto.randomBytes(40 * 1024);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const asset = {
    kind: 'zip',
    platform: 'darwin',
    name: 'Codex-Prism-macOS-v0.4.0.zip',
    url: `https://github.com/${PROJECT}/releases/download/v0.4.0/Codex-Prism-macOS-v0.4.0.zip`,
    size: payload.byteLength,
    sha256,
  };

  // 1. Slow-but-active stream exceeding stallTimeoutMs in total duration succeeds AND reports speed/ETA
  const homeSlow = makeTempDir(t);
  const progressEvents = [];
  const slowRes = await downloadAndVerifyAsset({
    homeDir: homeSlow,
    asset,
    version: '0.4.0',
    stallTimeoutMs: 140,
    connectTimeoutMs: 1000,
    onProgress: (p) => progressEvents.push(p),
    request: async () => {
      const chunkCount = 4;
      const chunkSize = payload.byteLength / chunkCount;
      let idx = 0;
      const stream = new ReadableStream({
        async pull(controller) {
          if (idx >= chunkCount) {
            controller.close();
            return;
          }
          await new Promise(r => setTimeout(r, 55)); // 4 * 55ms = 220ms > 140ms stallTimeoutMs!
          controller.enqueue(payload.subarray(idx * chunkSize, (idx + 1) * chunkSize));
          idx++;
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-length': String(payload.byteLength) } });
    },
  });
  assert.equal(slowRes.sha256, sha256);
  assert.ok(progressEvents.some(e => e.speedBps > 0));
  assert.ok(progressEvents.some(e => Number.isFinite(e.etaSeconds)));

  // 2. Truly stalled stream aborts after stallTimeoutMs and automatically resumes via Range 206 on retry!
  const homeStall = makeTempDir(t);
  let callNum = 0;
  const half = payload.byteLength / 2;
  const resumedAfterStall = await downloadAndVerifyAsset({
    homeDir: homeStall,
    asset,
    version: '0.4.0',
    stallTimeoutMs: 80,
    retryDelayMs: 10,
    request: async (_url, opts) => {
      callNum++;
      if (callNum === 1) {
        let sent = false;
        const stream = new ReadableStream({
          async pull(controller) {
            if (!sent) {
              sent = true;
              controller.enqueue(payload.subarray(0, half));
              return;
            }
            await new Promise(() => {}); // Hang forever to trigger stall timeout
          },
        });
        return new Response(stream, { status: 200, headers: { 'accept-ranges': 'bytes' } });
      }
      const m = String(opts.headers?.Range || '').match(/^bytes=(\d+)-$/);
      assert.equal(Number(m?.[1]), half);
      const slice = payload.subarray(half);
      return new Response(slice, {
        status: 206,
        headers: { 'content-range': `bytes ${half}-${payload.byteLength - 1}/${payload.byteLength}` },
      });
    },
  });
  assert.equal(callNum, 2);
  assert.equal(resumedAfterStall.resumed, true);
  assert.equal(resumedAfterStall.sha256, sha256);

  // 3. Low disk space fails immediately with `disk-space` BEFORE hitting network
  const homeFull = makeTempDir(t);
  let netHits = 0;
  await assert.rejects(
    downloadAndVerifyAsset({
      homeDir: homeFull,
      asset,
      version: '0.4.0',
      minFreeBytes: 500 * 1024 * 1024,
      statfsSyncImpl: () => ({ bsize: 4096, bavail: 1024 }), // 4 MB available
      request: async () => { netHits++; return new Response(payload, { status: 200 }); },
    }),
    (err) => err.code === 'disk-space' && /Insufficient disk space/.test(err.detail)
  );
  assert.equal(netHits, 0);
  assert.equal(checkAvailableDiskSpace(homeFull, 1024, { statfsSyncImpl: () => ({ bsize: 4096, bavail: 100 }) }).ok, true);
});

test('health check preserves listPages failure, triggerSelfReload captures stderr, and zip-adapter rejects missing release-meta.json', async (t) => {
  // 1. health-check.mjs: listPages exception is preserved even when daemon status is waiting-for-window
  const hcHome = makeTempDir(t);
  const failed = await runRuntimeHealthCheck({
    homeDir: hcHome,
    origin: { stableRoot: hcHome },
    targetVersion: '0.4.0',
    waitMs: 20,
    deps: {
      nodeVersion: '22.15.0',
      verifyBundle: async () => ({ ok: true }),
      getTaskStatus: () => ({ exists: true, loaded: true, state: 'running' }),
      readDaemonPid: () => 7777,
      readState: () => ({ status: 'waiting-for-window', daemonPid: 7777, instance: 'inst-2', uiVersion: '0.4.0' }),
      discoverEndpoint: async () => ({ reachable: true, port: 45005 }),
      listPages: async () => { throw new Error('cdp-socket-refused'); },
      sleep: async () => {},
    },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.checks.windowStatus.status, 'list-failed');
  assert.match(failed.checks.windowStatus.error, /cdp-socket-refused/);
  assert.deepEqual(failed.failures.filter(f => f === 'windowStatus'), ['windowStatus']);

  // 2. mac-launcher.mjs: triggerSelfReload captures real child stderr and exit code
  const fakeCliDir = makeTempDir(t);
  const fakeCli = path.join(fakeCliDir, 'bin', 'codex-prism.mjs');
  fs.mkdirSync(path.dirname(fakeCli), { recursive: true });
  fs.writeFileSync(fakeCli, 'console.error("fatal-install-boom"); process.exit(7);\n');
  await assert.rejects(
    triggerSelfReload({
      stableCli: fakeCli,
      stableNode: process.execPath,
      stableRoot: fakeCliDir,
    }, '0.4.0', { timeoutMs: 5000 }),
    (err) => /exit code 7/.test(err.message) && /fatal-install-boom/.test(err.message) && err.exitCode === 7
  );

  // 3. zip-adapter.mjs: missing release-meta.json is rejected when targetBuild or targetCommit is required
  const noMetaZip = createFakeReleaseZip(t, { version: '0.4.0', build: 400, includeReleaseMeta: false });
  await assert.rejects(
    stageZipVersion({
      homeDir: makeTempDir(t),
      zipPath: noMetaZip.zipPath,
      targetVersion: '0.4.0',
      targetBuild: 400,
      targetCommit: 'a'.repeat(40),
    }),
    (err) => err.code === 'extract' && /missing/.test(err.detail)
  );
});

test('config backup protects against corrupt/schema-downgraded config on rollback and manifest supports multi-key rotation', (t) => {
  // 1. Pre-upgrade config backup + selective restore
  const homeDir = makeTempDir(t);
  const paths = getPaths(homeDir);
  updateConfigPatch({ dockWidth: 460, autoCheckUpdates: false }, homeDir);

  const bk = backupConfigBeforeUpgrade(homeDir, { fromVersion: '0.3.0', toVersion: '0.4.0', maxBackups: 2 });
  assert.equal(bk.backedUp, true);
  assert.equal(fs.existsSync(bk.backupPath), true);

  // Healthy current config is NOT overwritten on restore
  updateConfigPatch({ dockWidth: 500 }, homeDir);
  const healthyRes = restoreConfigBackupIfNeeded(homeDir, bk.backupPath);
  assert.equal(healthyRes.restored, false);
  assert.equal(readConfig(homeDir).dockWidth, 500);

  // Corrupt config IS automatically restored from backup
  fs.writeFileSync(paths.configFile, '{corrupt-by-new-ver');
  const corruptRes = restoreConfigBackupIfNeeded(homeDir, bk.backupPath);
  assert.equal(corruptRes.restored, true);
  assert.equal(corruptRes.reason, 'config-corrupt');
  assert.equal(readConfig(homeDir).dockWidth, 460);

  // Higher schemaVersion written by a future release IS restored on downgrade rollback
  fs.writeFileSync(paths.configFile, JSON.stringify({ ...readConfig(homeDir), schemaVersion: 2, dockWidth: 512 }));
  const schemaRes = restoreConfigBackupIfNeeded(homeDir, bk.backupPath);
  assert.equal(schemaRes.restored, true);
  assert.equal(schemaRes.reason, 'schema-downgrade');
  assert.equal(readConfig(homeDir).dockWidth, 460);

  // 2. Multi-key publisher.pub rotation (old retiring key + new active key + revoked/expired keys ignored)
  const keyOld = generateEd25519KeyPair();
  const keyNew = generateEd25519KeyPair();
  const keyRevoked = generateEd25519KeyPair();
  const keyExpired = generateEd25519KeyPair();
  const zip = createFakeReleaseZip(t, { version: '0.4.0', build: 400 });

  const keyringObj = {
    version: 2,
    keys: [
      { keyId: keyOld.keyId, publicKey: exportRawPublicKeyBase64(keyOld.publicKey), status: 'retiring' },
      { keyId: keyNew.keyId, publicKey: exportRawPublicKeyBase64(keyNew.publicKey), status: 'active' },
      { keyId: keyRevoked.keyId, publicKey: exportRawPublicKeyBase64(keyRevoked.publicKey), status: 'revoked' },
      { keyId: keyExpired.keyId, publicKey: exportRawPublicKeyBase64(keyExpired.publicKey), status: 'active', expiresAt: '2020-01-01T00:00:00.000Z' },
    ],
  };
  const pubPath = path.join(makeTempDir(t), 'publisher.pub');
  fs.writeFileSync(pubPath, JSON.stringify(keyringObj, null, 2));

  const bundled = readBundledPublicKey(pubPath);
  assert.equal(Array.isArray(bundled), true);
  assert.equal(bundled.length, 2);
  assert.equal(hasConfiguredPublicKey(bundled), true);
  assert.equal(hasConfiguredPublicKey([]), false);
  assert.equal(parseEd25519PublicKeys(keyringObj).length, 2);

  // Manifests signed by either old or new key verify cleanly
  const mOld = makeSignedManifest(keyOld, zip);
  const mNew = makeSignedManifest(keyNew, zip);
  const mRevoked = makeSignedManifest(keyRevoked, zip);
  const mExpired = makeSignedManifest(keyExpired, zip);

  assert.equal(verifyManifestSignature(mOld, bundled).keyId, keyOld.keyId);
  assert.equal(verifyReleaseManifest(mNew, { publicKey: bundled, currentVersion: '0.3.0', currentBuild: 300 }).signature.keyId, keyNew.keyId);
  assert.throws(() => verifyManifestSignature(mRevoked, bundled), /signature/);
  assert.throws(() => verifyManifestSignature(mExpired, bundled), /signature/);
});

test('macOS system proxy parser and zero-dependency HTTP CONNECT + SOCKS5 transport work with strict TLS verification', async (t) => {
  clearSystemProxyCache();
  const scutilSample = `
<dictionary> {
  ExceptionsList : <array> {
    0 : *.local
    1 : 169.254/16
    2 : internal.example.com
  }
  HTTPEnable : 1
  HTTPPort : 7890
  HTTPProxy : 127.0.0.1
  HTTPSEnable : 1
  HTTPSPort : 7891
  HTTPSProxy : 127.0.0.1
  SOCKSEnable : 1
  SOCKSPort : 7892
  SOCKSProxy : 127.0.0.1
}
`;
  const parsed = parseScutilProxyOutput(scutilSample);
  assert.equal(parsed.httpsEnable, true);
  assert.equal(parsed.httpsPort, 7891);
  assert.equal(parsed.socksPort, 7892);
  assert.deepEqual(parsed.exceptions, ['*.local', '169.254/16', 'internal.example.com']);

  // Env HTTPS_PROXY overrides macOS system proxy; ExceptionsList & NO_PROXY & loopback bypass proxy
  assert.equal(resolveProxyForUrl('https://github.com/a', { env: { HTTPS_PROXY: 'http://127.0.0.1:9999' }, systemProxy: parsed }).port, 9999);
  assert.equal(resolveProxyForUrl('https://github.com/a', { env: {}, systemProxy: parsed }).port, 7891);
  assert.equal(resolveProxyForUrl('https://internal.example.com/a', { env: {}, systemProxy: parsed }), null);
  assert.equal(resolveProxyForUrl('https://127.0.0.1:8443/a', { env: {}, systemProxy: parsed }), null);
  assert.equal(resolveProxyForUrl('https://github.com/a', { env: { HTTPS_PROXY: 'http://127.0.0.1:9999', NO_PROXY: 'github.com' }, systemProxy: parsed }), null);

  // Spin up a real local TLS target server using ephemeral cert generated in temp dir
  const certDir = makeTempDir(t, 'prism-tls-');
  const keyFile = path.join(certDir, 'server.tmp');
  const certFile = path.join(certDir, 'cert.tmp');
  execFileSync('/usr/bin/openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', keyFile, '-out', certFile,
    '-days', '1', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost',
  ], { stdio: 'ignore' });
  const serverKey = fs.readFileSync(keyFile);
  const serverCert = fs.readFileSync(certFile);

  const tlsTarget = https.createServer({ key: serverKey, cert: serverCert }, (req, res) => {
    res.writeHead(200, { 'content-type': 'application/json', 'x-via-test': 'ok' });
    res.end(JSON.stringify({ path: req.url, ua: req.headers['user-agent'] || '' }));
  });
  await new Promise(r => tlsTarget.listen(0, '127.0.0.1', r));
  t.after(() => { tlsTarget.closeAllConnections?.(); tlsTarget.close(); });
  const targetPort = tlsTarget.address().port;

  // 1. Real local HTTP CONNECT proxy server
  let connectCount = 0;
  const connectProxy = http.createServer((_req, res) => { res.writeHead(405); res.end(); });
  connectProxy.on('connect', (req, clientSocket, head) => {
    connectCount++;
    const [host, portStr] = req.url.split(':');
    const upstream = net.connect(Number(portStr), host, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head?.length) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    upstream.on('error', () => clientSocket.destroy());
    clientSocket.on('error', () => upstream.destroy());
  });
  await new Promise(r => connectProxy.listen(0, '127.0.0.1', r));
  t.after(() => { connectProxy.closeAllConnections?.(); connectProxy.close(); });
  const connectPort = connectProxy.address().port;

  const proxiedFetch = createProxyAwareFetch({
    env: {},
    systemProxy: { httpsEnable: true, httpsHost: '127.0.0.1', httpsPort: connectPort, exceptions: [] },
    bypassLoopback: false,
    tlsOptions: { ca: serverCert },
  });
  const res1 = await proxiedFetch(`https://127.0.0.1:${targetPort}/manifest`, { headers: { 'User-Agent': 'Prism-Test' } });
  assert.equal(res1.status, 200);
  assert.equal(res1.headers.get('x-via-test'), 'ok');
  const json1 = await res1.json();
  assert.equal(json1.path, '/manifest');
  assert.equal(json1.ua, 'Prism-Test');
  assert.equal(connectCount, 1);

  // TLS verification MUST reject untrusted self-signed cert when `ca` is not trusted!
  const strictFetch = createProxyAwareFetch({
    env: {},
    systemProxy: { httpsEnable: true, httpsHost: '127.0.0.1', httpsPort: connectPort, exceptions: [] },
    bypassLoopback: false,
  });
  await assert.rejects(
    strictFetch(`https://127.0.0.1:${targetPort}/manifest`),
    (err) => err.transient === false
  );

  // 2. Real local SOCKS5 proxy server
  let socksCount = 0;
  const socksServer = net.createServer((client) => {
    let stage = 0;
    let buf = Buffer.alloc(0);
    client.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0) {
        if (buf.length < 2) return;
        const nMethods = buf[1];
        if (buf.length < 2 + nMethods) return;
        buf = buf.subarray(2 + nMethods);
        stage = 1;
        client.write(Buffer.from([0x05, 0x00]));
      }
      if (stage === 1) {
        if (buf.length < 5) return;
        const atyp = buf[3];
        if (atyp !== 0x03) return;
        const hostLen = buf[4];
        if (buf.length < 5 + hostLen + 2) return;
        const destHost = buf.subarray(5, 5 + hostLen).toString('utf8');
        const destPort = buf.readUInt16BE(5 + hostLen);
        const rest = buf.subarray(5 + hostLen + 2);
        stage = 2;
        socksCount++;
        const upstream = net.connect(destPort, destHost, () => {
          client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0]));
          if (rest.length) upstream.write(rest);
          client.removeAllListeners('data');
          upstream.pipe(client);
          client.pipe(upstream);
        });
        upstream.on('error', () => client.destroy());
        client.on('error', () => upstream.destroy());
      }
    });
  });
  await new Promise(r => socksServer.listen(0, '127.0.0.1', r));
  t.after(() => socksServer.close());
  const socksPort = socksServer.address().port;

  const socksFetch = createProxyAwareFetch({
    env: {},
    systemProxy: { socksEnable: true, socksHost: '127.0.0.1', socksPort, exceptions: [] },
    bypassLoopback: false,
    tlsOptions: { ca: serverCert },
  });
  const res2 = await socksFetch(`https://127.0.0.1:${targetPort}/via-socks`);
  assert.equal(res2.status, 200);
  assert.equal((await res2.json()).path, '/via-socks');
  assert.equal(socksCount, 1);
});

test('offline E2E hot-update downloads from local HTTP server, verifies, switches, fails health check & auto-rolls back with config recovery', async (t) => {
  const homeDir = makeTempDir(t, 'prism-e2e-');
  const paths = getPaths(homeDir);
  const kp = generateEd25519KeyPair();

  // Seed existing user config + wallpaper + active managed v0.3.0 installation
  updateConfigPatch({ dockWidth: 472, autoCheckUpdates: true }, homeDir);
  const wpFile = path.join(paths.wallpapersDir, 'e2e-keep.png');
  fs.writeFileSync(wpFile, 'wallpaper-bytes');

  const zip30 = createFakeReleaseZip(t, { version: '0.3.0', build: 300, commit: '1'.repeat(40) });
  const zip40 = createFakeReleaseZip(t, { version: '0.4.0', build: 400, commit: '2'.repeat(40) });
  const signedManifest40 = makeSignedManifest(kp, zip40);

  const staged30 = await stageZipVersion({
    homeDir,
    zipPath: zip30.zipPath,
    targetVersion: '0.3.0',
    targetBuild: 300,
    targetCommit: zip30.commit,
  });
  await activateManagedVersion({
    homeDir,
    versionDir: staged30.versionDir,
    version: '0.3.0',
    build: 300,
    reloadImpl: async () => {},
  });

  // Real local HTTP server serving the signed manifest & ZIP with Range 206 support
  const server = http.createServer((req, res) => {
    if (req.url === '/release-manifest.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(signedManifest40));
      return;
    }
    if (req.url === '/' + zip40.name) {
      const range = req.headers.range;
      if (range) {
        const m = String(range).match(/^bytes=(\d+)-$/);
        const start = m ? Number(m[1]) : 0;
        const slice = zip40.bytes.subarray(start);
        res.writeHead(206, {
          'content-range': `bytes ${start}-${zip40.size - 1}/${zip40.size}`,
          'content-length': String(slice.byteLength),
          'accept-ranges': 'bytes',
        });
        res.end(slice);
        return;
      }
      res.writeHead(200, { 'content-length': String(zip40.size), 'accept-ranges': 'bytes' });
      res.end(zip40.bytes);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections?.(); server.close(); });
  const localBase = `http://127.0.0.1:${server.address().port}`;

  // Route GitHub HTTPS release URLs to our local offline server while exercising real sources.mjs + downloader.mjs + zip-adapter.mjs!
  const localTransport = (url, init) => {
    const u = new URL(String(url));
    const localPath = u.pathname.endsWith('release-manifest.json')
      ? '/release-manifest.json'
      : '/' + path.basename(u.pathname);
    return fetch(localBase + localPath, init);
  };

  const reloadedVersions = [];
  const coord = createUpdateCoordinator({
    homeDir,
    origin: staged30.origin,
    currentVersion: '0.3.0',
    currentBuild: 300,
    publicKey: kp.publicKey,
    requireSignedManifest: true,
    allowLegacyTagFallback: false,
    request: localTransport,
    reloadImpl: async (_orig, ver) => {
      reloadedVersions.push(ver);
      // Inject fault on v0.4.0 boot: corrupt config.json to prove pre-upgrade backup rescues it!
      if (ver === '0.4.0') {
        fs.writeFileSync(paths.configFile, '{broken-by-v040');
      }
    },
    healthCheckImpl: ({ origin: targetOrigin, targetVersion }) => runRuntimeHealthCheck({
      homeDir,
      origin: targetOrigin,
      targetVersion,
      waitMs: 30,
      pollIntervalMs: 10,
      deps: {
        nodeVersion: '22.15.0',
        getTaskStatus: () => ({ exists: true, loaded: true, state: 'running' }),
        readDaemonPid: () => 9001,
        readState: () => ({ status: 'ready', daemonPid: 9001, instance: 'inst-40', uiVersion: '0.4.0', bundleVersion: 'bundle-0.4.0', attachedWindows: 1 }),
        discoverEndpoint: async () => ({ reachable: true, port: 45010 }),
        listPages: async () => [{ id: 'main', webSocketDebuggerUrl: 'ws://127.0.0.1:45010/devtools/page/main' }],
        // Injected fault: Dock failed to mount after upgrade!
        probePage: async () => ({ status: 'unmounted', hasDock: false, hasBinding: false, version: '' }),
        sleep: async () => {},
      },
    }),
  });

  const chk = await coord.command(null, { action: 'check' });
  assert.equal(chk.ok, true);
  assert.equal(chk.available, true);

  const res = await coord.command(null, { action: 'apply', version: '0.4.0' });
  assert.equal(res.rolledBack, true);
  assert.equal(coord.state().lifecycle, 'rolled-back');
  assert.deepEqual(reloadedVersions, ['0.4.0', '0.3.0']);

  // Version pointer rolled back to v0.3.0, persisted state is clean rolled-back, config & wallpaper recovered!
  assert.equal(readVersionPointer(homeDir).active.version, '0.3.0');
  assert.equal(readUpdateState(homeDir).lifecycle, 'rolled-back');
  assert.equal(readUpdateState(homeDir).pendingHealthCheck, false);
  assert.equal(readConfig(homeDir).dockWidth, 472);
  assert.equal(fs.readFileSync(wpFile, 'utf8'), 'wallpaper-bytes');
});

test('UI polish renders lastCheckedAt, speed/ETA, diagnostics copy, modal log collapse, localized incompatible hints, CLI bar & wake', (t) => {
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

  const sentActions = [];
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
    clearUpdateLogs: () => {},
    closeUpdateModal: () => {},
    renderUpdateModal: () => {},
    requestUpdate: (_ev, action) => sentActions.push(action),
    toast: () => {},
    ...extraUi,
  });

  // 1. Downloading modal shows speed, ETA, and Cancel download button
  const dlModal = renderModal({
    phase: 'downloading',
    current: '0.3.1',
    available: '0.4.0',
    bytes: 5 * 1024 * 1024,
    totalBytes: 20 * 1024 * 1024,
    progress: 25,
    speedBps: 1.5 * 1024 * 1024,
    etaSeconds: 10,
    lastCheckedAt: Date.now() - 120_000,
  });
  const dlText = allText(dlModal);
  assert.match(dlText, /1\.5 MB\/s/);
  assert.match(dlText, /剩余约 10 秒/);
  assert.match(dlText, /上次检查：2 分钟前/);
  assert.match(dlText, /取消下载/);

  // 2. Rolled-back modal with logs renders Hide logs, Copy diagnostics, and prefilled GitHub Issue URL
  const rbModal = renderModal({
    phase: 'rolled-back',
    current: '0.3.1',
    available: '0.4.0',
    installKind: 'archive',
    error: { code: 'rolled-back', detail: 'dock failed to mount' },
  }, { updateLogs: 'line1\nline2' });
  const rbText = allText(rbModal);
  assert.match(rbText, /收起日志/);
  assert.match(rbText, /复制诊断信息/);
  const issueLinks = findAll(rbModal, n => n.tagName === 'A' && String(n.href || '').includes('/issues/new?'));
  assert.equal(issueLinks.length, 1);
  assert.match(issueLinks[0].href, /rolled-back/);

  // 3. Incompatible modal renders localized Chinese guidance alongside raw detail
  const incompatModal = renderModal({
    phase: 'incompatible',
    current: '0.3.1',
    error: {
      code: 'incompatible',
      detail: 'minimumNode: need 24.0.0, have 22.15.0',
      issues: [{ requirement: 'minimumNode', required: '24.0.0', actual: '22.15.0' }],
    },
  });
  const incText = allText(incompatModal);
  assert.match(incText, /Node\.js 版本过低/);
  assert.match(incText, /brew upgrade node/);
  assert.match(incText, /minimumNode: need 24\.0\.0/);

  // 4. Ready & paused modals send `remindLater` when clicking Remind Later
  const readyModal = renderModal({
    phase: 'ready',
    current: '0.3.1',
    available: '0.4.0',
    staged: { version: '0.4.0', dir: '/tmp/v0.4.0' },
  });
  const remindBtn = findAll(readyModal, n => n.tagName === 'BUTTON' && allText(n).includes('稍后提醒'))[0];
  assert.ok(remindBtn?.onclick);
  remindBtn.onclick({});
  assert.ok(sentActions.includes('remindLater'));

  // 5. CLI progress bar & daemon wake helper
  const line = renderDownloadProgressLine({
    progress: 50,
    bytes: 10 * 1024 * 1024,
    totalBytes: 20 * 1024 * 1024,
    speedBps: 2 * 1024 * 1024,
    etaSeconds: 5,
  });
  assert.match(line, /50%/);
  assert.match(line, /10\.0 MB \/ 20\.0 MB/);
  assert.match(line, /2\.0 MB\/s/);
  assert.match(line, /剩余约 5s/);

  const wakeHome = makeTempDir(t);
  assert.equal(touchDaemonWake(wakeHome), true);
  assert.equal(fs.existsSync(getPaths(wakeHome).wakeFile), true);
});

test('completePendingHealthCheck catches thrown errors and triggers auto-rollback without unhandled rejection', async (t) => {
  const homeDir = makeTempDir(t, 'prism-hc-throw-');
  const zip30 = createFakeReleaseZip(t, { version: '0.3.0', build: 300, commit: '1'.repeat(40) });
  const zip40 = createFakeReleaseZip(t, { version: '0.4.0', build: 400, commit: '2'.repeat(40) });
  const staged30 = await stageZipVersion({ homeDir, zipPath: zip30.zipPath, targetVersion: '0.3.0', targetBuild: 300, targetCommit: zip30.commit });
  await activateManagedVersion({ homeDir, versionDir: staged30.versionDir, version: '0.3.0', build: 300, reloadImpl: async () => {} });
  const staged40 = await stageZipVersion({ homeDir, zipPath: zip40.zipPath, targetVersion: '0.4.0', targetBuild: 400, targetCommit: zip40.commit });
  await activateManagedVersion({ homeDir, versionDir: staged40.versionDir, version: '0.4.0', build: 400, reloadImpl: async () => {} });

  writeUpdateState({
    ...createInitialUpdateState({ currentVersion: '0.4.0', currentBuild: 400, installKind: 'archive', rootPath: staged40.versionDir }),
    lifecycle: 'applying',
    phase: 'applying',
    ownerPid: 999996,
    available: '0.4.0',
    target: { version: '0.4.0', build: 400 },
    previous: { installKind: 'archive', version: '0.3.0', build: 300, rootPath: staged30.versionDir },
  }, homeDir);

  const reloaded = [];
  const coord = createUpdateCoordinator({
    homeDir,
    origin: staged40.origin,
    currentVersion: '0.4.0',
    currentBuild: 400,
    healthCheckImpl: async () => { throw new Error('unexpected-probe-crash'); },
    reloadImpl: async (_orig, ver) => { reloaded.push(ver); },
  });
  assert.equal(coord.state().pendingHealthCheck, true);
  const res = await coord.completePendingHealthCheck();
  assert.equal(res.rolledBack, true);
  assert.equal(coord.state().lifecycle, 'rolled-back');
  assert.equal(coord.state().pendingHealthCheck, false);
  assert.deepEqual(reloaded, ['0.3.0']);
  assert.equal(readVersionPointer(homeDir).active.version, '0.3.0');
});

test('buildProxyChildEnv propagates macOS system proxy to Git/Homebrew and proxy-fetch rejects cleanly on response-time abort', async (t) => {
  // 1. buildProxyChildEnv injects system proxy only when env has no explicit proxy
  const sysProxy = {
    httpsEnable: true,
    httpsHost: '127.0.0.1',
    httpsPort: 7890,
    exceptions: ['*.local', '10.0.0.0/8'],
  };
  const injected = buildProxyChildEnv({}, { systemProxy: sysProxy });
  assert.equal(injected.HTTPS_PROXY, 'http://127.0.0.1:7890');
  assert.equal(injected.ALL_PROXY, 'http://127.0.0.1:7890');
  assert.match(injected.NO_PROXY, /127\.0\.0\.1/);
  assert.match(injected.NO_PROXY, /\*\.local/);

  // Existing HTTPS_PROXY in env is respected without override
  assert.equal(buildProxyChildEnv({ HTTPS_PROXY: 'http://127.0.0.1:8888' }, { systemProxy: sysProxy }), null);
  assert.equal(buildProxyChildEnv({}, { systemProxy: { httpsEnable: false, httpEnable: false, socksEnable: false, exceptions: [] } }), null);

  // Verify applyGitUpgrade & applyHomebrewUpgrade still execute cleanly with mock execFileImpl
  const gitDir = makeTempDir(t);
  const pkgPath = path.join(gitDir, 'package.json');
  fs.writeFileSync(pkgPath, JSON.stringify({ version: '0.3.0' }));
  await applyGitUpgrade({
    origin: { kind: 'git', repoRoot: gitDir, stableRoot: gitDir, packageJsonPath: pkgPath },
    targetVersion: '0.4.0',
    execFileImpl: async (_bin, args) => {
      if (args[0] === 'merge') fs.writeFileSync(pkgPath, JSON.stringify({ version: '0.4.0' }));
      return { stdout: '' };
    },
    verifyImpl: async () => {},
    autoReload: false,
  });
  await applyHomebrewUpgrade({
    origin: { kind: 'homebrew', brewBin: '/opt/homebrew/bin/brew', formula: 'codex-prism-mac', packageJsonPath: pkgPath },
    targetVersion: '0.4.0',
    execFileImpl: async () => ({ stdout: '' }),
    verifyImpl: async () => {},
    autoReload: false,
  });

  // 2. Response-time abort in proxy-fetch rejects cleanly instead of hanging forever
  const httpTarget = http.createServer((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('delayed');
    }, 80);
  });
  await new Promise(r => httpTarget.listen(0, '127.0.0.1', r));
  t.after(() => { httpTarget.closeAllConnections?.(); httpTarget.close(); });
  const targetPort = httpTarget.address().port;

  const abortProxy = http.createServer((req, res) => {
    const upstream = http.request({ host: '127.0.0.1', port: targetPort, path: new URL(req.url).pathname }, (upRes) => {
      res.writeHead(upRes.statusCode || 200, upRes.headers);
      upRes.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    upstream.end();
  });
  await new Promise(r => abortProxy.listen(0, '127.0.0.1', r));
  t.after(() => { abortProxy.closeAllConnections?.(); abortProxy.close(); });
  const proxyPort = abortProxy.address().port;

  const pFetch = createProxyAwareFetch({
    env: {},
    systemProxy: { httpEnable: true, httpHost: '127.0.0.1', httpPort: proxyPort, exceptions: [] },
    bypassLoopback: false,
  });
  const ac = new AbortController();
  setTimeout(() => ac.abort(new DOMException('aborted', 'AbortError')), 20);
  await assert.rejects(
    pFetch(`http://127.0.0.1:${targetPort}/slow`, { signal: ac.signal }),
    (err) => err.name === 'AbortError'
  );
});

test('modal disk-space phase renders Retry/Dismiss buttons, floating toast z-index sits above modal, and CLI emergency rollback restores config backup', () => {
  // 1. updateModalView disk-space branch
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
  const diskModal = vm.runInContext('updateModalView', ctx)({
    update: {
      phase: 'disk-space',
      current: '0.3.1',
      available: '0.4.0',
      hasVerifiedAsset: true,
      error: { code: 'disk-space', detail: 'Insufficient disk space (need at least 64 MB, available 12 MB)' },
    },
    updateLogs: null,
    closeUpdateModal: () => {},
    requestUpdate: () => {},
    toast: () => {},
  });
  const diskText = allText(diskModal);
  assert.match(diskText, /磁盘可用空间不足/);
  assert.match(diskText, /重试/);
  assert.match(diskText, /知道了/);
  assert.match(diskText, /复制诊断信息/);

  // 2. Floating toast z-index > modal z-index and prism-dock routes modal toasts to floating toast
  const repoRoot = path.resolve(import.meta.dirname, '..');
  const dockCss = fs.readFileSync(path.join(repoRoot, 'src', 'runtime', 'dock.css'), 'utf8');
  const modalZ = Number(dockCss.match(/\.update-modal-root\s*\{[^}]*z-index\s*:\s*(\d+)/)?.[1] || 0);
  const toastZ = Number(dockCss.match(/\.update-floating-toast\s*\{[^}]*z-index\s*:\s*(\d+)/)?.[1] || 0);
  assert.ok(toastZ > modalZ, `Expected floating toast z-index (${toastZ}) > modal z-index (${modalZ})`);

  const dockJs = fs.readFileSync(path.join(repoRoot, 'src', 'runtime', 'prism-dock.js'), 'utf8');
  assert.match(dockJs, /if\s*\(modalOpen\s*\|\|\s*!open\)\s*\{\s*showFloatingUpdateToast\(/);

  // 3. CLI emergency install rollback wires restoreConfigBackupIfNeeded & logs rollback errors
  const cliSrc = fs.readFileSync(path.join(repoRoot, 'bin', 'codex-prism.mjs'), 'utf8');
  assert.match(cliSrc, /restoreConfigBackupIfNeeded/);
  assert.match(cliSrc, /Emergency install rollback failed/);
});

test('parseProxyUrl normalizes socks schemes and preserves credentials in url', () => {
  const socks = parseProxyUrl('socks://127.0.0.1:1080');
  assert.equal(socks.protocol, 'socks5:');
  assert.equal(socks.url, 'socks5://127.0.0.1:1080');

  const socks5h = parseProxyUrl('socks5h://user%40org:p%40ss@127.0.0.1:1081');
  assert.equal(socks5h.protocol, 'socks5:');
  assert.equal(socks5h.username, 'user@org');
  assert.equal(socks5h.password, 'p@ss');
  assert.equal(socks5h.url, 'socks5://user%40org:p%40ss@127.0.0.1:1081');

  const authHttp = parseProxyUrl('https://alice:s%3Aecret@proxy.example.com:8443');
  assert.equal(authHttp.protocol, 'https:');
  assert.equal(authHttp.url, 'https://alice:s%3Aecret@proxy.example.com:8443');

  const ipv6 = parseProxyUrl('http://[::1]:8080');
  assert.equal(ipv6.host, '::1');
  assert.equal(ipv6.url, 'http://[::1]:8080');
});

test('proxy-fetch forwards plain http:// target through an https:// proxy with TLS verification', async (t) => {
  const certDir = makeTempDir(t, 'prism-https-proxy-');
  const keyFile = path.join(certDir, 'proxy.tmp');
  const certFile = path.join(certDir, 'proxy-cert.tmp');
  execFileSync('/usr/bin/openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', keyFile, '-out', certFile,
    '-days', '1', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost',
  ], { stdio: 'ignore' });
  const proxyKey = fs.readFileSync(keyFile);
  const proxyCert = fs.readFileSync(certFile);

  let seenUrl = '';
  let seenAuth = '';
  const httpsProxy = https.createServer({ key: proxyKey, cert: proxyCert }, (req, res) => {
    seenUrl = req.url;
    seenAuth = req.headers['proxy-authorization'] || '';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ proxied: true, target: req.url }));
  });
  await new Promise(r => httpsProxy.listen(0, '127.0.0.1', r));
  t.after(() => { httpsProxy.closeAllConnections?.(); httpsProxy.close(); });
  const proxyPort = httpsProxy.address().port;

  const pFetch = createProxyAwareFetch({
    env: { HTTP_PROXY: `https://alice:secret@127.0.0.1:${proxyPort}` },
    bypassLoopback: false,
    proxyTlsOptions: { ca: proxyCert },
  });
  const res = await pFetch('http://example.test/release.zip');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.proxied, true);
  assert.equal(seenUrl, 'http://example.test/release.zip');
  assert.equal(seenAuth, `Basic ${Buffer.from('alice:secret').toString('base64')}`);

  // Untrusted self-signed HTTPS proxy cert must fail without being marked transient
  const strictFetch = createProxyAwareFetch({
    env: { HTTP_PROXY: `https://127.0.0.1:${proxyPort}` },
    bypassLoopback: false,
  });
  await assert.rejects(
    strictFetch('http://example.test/release.zip'),
    (err) => err.transient === false
  );
});

test('downloader retries transient failures with exponential backoff and jitter', async (t) => {
  const payload = crypto.randomBytes(1024);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const asset = {
    kind: 'zip',
    platform: 'darwin',
    name: 'Codex-Prism-macOS-v0.4.0.zip',
    url: `https://github.com/${PROJECT}/releases/download/v0.4.0/Codex-Prism-macOS-v0.4.0.zip`,
    size: payload.byteLength,
    sha256,
  };

  const homeDir = makeTempDir(t, 'prism-backoff-');
  const recordedDelays = [];
  let attempts = 0;
  const randomSeq = [0.2, 0.8];
  let randIdx = 0;

  const res = await downloadAndVerifyAsset({
    homeDir,
    asset,
    version: '0.4.0',
    retryDelayMs: 100,
    maxAttemptsPerSource: 3,
    sleepImpl: async (ms) => { recordedDelays.push(ms); },
    randomImpl: () => randomSeq[randIdx++] ?? 0.5,
    request: async () => {
      attempts++;
      if (attempts < 3) {
        const err = new TypeError('fetch failed');
        err.cause = { code: 'ECONNRESET' };
        throw err;
      }
      return new Response(payload, { status: 200, headers: { 'content-length': String(payload.byteLength) } });
    },
  });

  assert.equal(res.sha256, sha256);
  assert.equal(attempts, 3);
  assert.equal(recordedDelays.length, 2);
  // Attempt 0: base = 100 * 2^0 = 100, with jitter factor in [0.5, 1.5] -> 100 * (0.5 + 0.2) = 70
  // Attempt 1: base = 100 * 2^1 = 200, with jitter factor -> 200 * (0.5 + 0.8) = 260
  assert.ok(recordedDelays[1] > recordedDelays[0], `Expected exponential growth: ${JSON.stringify(recordedDelays)}`);
  assert.equal(recordedDelays[0], 70);
  assert.equal(recordedDelays[1], 260);
});

