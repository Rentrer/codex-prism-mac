/* Codex Prism (macOS) · GPL-3.0-only · Unified persistent update coordinator */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BASE_VERSION } from '../runtime/bundle-compiler.mjs';
import { detectInstallOrigin, triggerSelfReload } from '../platform/mac-launcher.mjs';
import {
  applyArchiveUpgrade,
  applyGitUpgrade,
  applyHomebrewUpgrade,
  captureOriginSnapshot,
  readDiskPackageVersion,
  rollbackOriginUpgrade,
} from './adapters.mjs';
import { clearAssetDownloadFiles, downloadAndVerifyAsset, pruneOldDownloadFiles } from './downloader.mjs';
import { runRuntimeHealthCheck, verifyBundleInFreshProcess } from './health-check.mjs';
import { collectMissedChangelog, makeUpdateError, readBundledPublicKey } from './manifest.mjs';
import { proxyFetch } from './proxy-fetch.mjs';
import { compare, PROJECT, readBuildMetadata, validVersion } from './release.mjs';
import { buildReleaseSources, fetchManifestWithFallback, isTimedOutError } from './sources.mjs';
import {
  acquireUpdateCycleLock,
  appendStateHistory,
  backupConfigBeforeUpgrade,
  buildFailureInfo,
  createInitialUpdateState,
  readUpdateState,
  readVersionPointer,
  recoverInterruptedUpdateState,
  restoreConfigBackupIfNeeded,
  writeUpdateState,
} from './state-store.mjs';
import { pruneOldManagedVersions, stageZipVersion } from './zip-adapter.mjs';

const execFileAsync = promisify(execFile);

const OFFER_TTL_MS = 10 * 60 * 1000;
const DEFAULT_AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_SNOOZE_MS = 24 * 60 * 60 * 1000;

const BUSY_PHASES = new Set([
  'checking',
  'downloading',
  'verifying',
  'applying',
  'updating',
  'restarting',
  'health-check',
]);

const KNOWN_ERROR_PHASES = new Set([
  'rate',
  'denied',
  'unpublished',
  'incompatible',
  'redirect',
  'dirty',
  'manual',
  'network',
  'timeout',
  'expired',
  'signature',
  'checksum',
  'manifest',
  'extract',
  'rollback',
  'disk-space',
]);

export function createUpdateCoordinator({
  homeDir = '',
  origin = detectInstallOrigin(),
  currentVersion = BASE_VERSION,
  currentBuild = readBuildMetadata(origin?.stableRoot || origin?.repoRoot).build || 0,
  publicKey = readBundledPublicKey(),
  sources = buildReleaseSources(),
  allowLegacyTagFallback = true,
  requireSignedManifest = false,
  autoCheckIntervalMs = DEFAULT_AUTO_CHECK_INTERVAL_MS,
  offerTtlMs = OFFER_TTL_MS,
  snoozeDurationMs = DEFAULT_SNOOZE_MS,
  verifyImpl = verifyBundleInFreshProcess,
  request = proxyFetch,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  healthCheckImpl = null,
  getCodexVersion = () => '',
  notify = () => {},
  log = () => {},
  now = Date.now,
  compatMode = false,
} = {}) {
  const defaults = {
    currentVersion,
    currentBuild,
    installKind: origin?.kind || 'archive',
    rootPath: origin?.stableRoot || origin?.repoRoot || '',
    upgradeCommand: origin?.upgradeCommand || '',
  };

  let internal = homeDir
    ? readUpdateState(homeDir, defaults)
    : createInitialUpdateState(defaults);

  // Sync current running version/install identity and recover any crashed cycle.
  internal.current = { ...defaults };
  if (homeDir) {
    const pointer = readVersionPointer(homeDir);
    if (!internal.previous && pointer.previous) {
      internal.previous = pointer.previous;
    }
    const recovery = recoverInterruptedUpdateState(internal, { now });
    internal = recovery.state;
    if (recovery.recovered) {
      try { writeUpdateState(internal, homeDir); } catch {}
    }
  }

  let activeCycle = false;
  let activeAbort = null;
  let activeAbortReason = '';
  let activeLock = null;
  let attemptedDiskVersion = '';
  let pendingApply = null;

  function persist() {
    if (!homeDir) return;
    try {
      internal = writeUpdateState(internal, homeDir);
    } catch {}
  }

  function hasVerifiedAsset() {
    return Boolean(internal.target?.verified && internal.target?.asset?.kind === 'zip');
  }

  function canAutoUpgrade() {
    if (origin.kind === 'homebrew' || origin.kind === 'git') return true;
    return origin.kind === 'archive' && hasVerifiedAsset();
  }

  function canRollback() {
    const prev = internal.previous;
    if (!prev || !prev.version) return false;
    if (prev.installKind === 'archive') {
      return Boolean(prev.rootPath && fs.existsSync(prev.rootPath));
    }
    if (prev.installKind === 'git') {
      return Boolean(prev.gitHead && origin?.repoRoot);
    }
    return false;
  }

  function projectState() {
    const dl = internal.download;
    const totalBytes = dl?.totalBytes || internal.target?.asset?.size || 0;
    const receivedBytes = dl?.receivedBytes || 0;
    const progress = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0;

    return {
      mode: 'full',
      lifecycle: internal.lifecycle,
      phase: internal.phase,
      cycleId: internal.cycleId,
      trigger: internal.trigger,
      current: currentVersion,
      base: currentVersion,
      currentBuild,
      published: internal.published,
      available: internal.available,
      skippedVersion: internal.skippedVersion || '',
      snoozeUntil: internal.snoozeUntil || 0,
      snoozed: Boolean(internal.snoozeUntil && now() < internal.snoozeUntil),
      targetBuild: internal.target?.build || 0,
      bytes: receivedBytes,
      totalBytes,
      progress,
      speedBps: Number(dl?.speedBps || 0),
      etaSeconds: Number.isFinite(dl?.etaSeconds) ? dl.etaSeconds : null,
      previous: internal.previous ? { ...internal.previous } : null,
      canRollback: canRollback(),
      installKind: origin.kind,
      hasVerifiedAsset: hasVerifiedAsset(),
      canAutoUpgrade: canAutoUpgrade(),
      releaseUrl: internal.releaseUrl || `https://github.com/${PROJECT}/releases`,
      releaseNotes: internal.target?.releaseNotes || null,
      changelog: Array.isArray(internal.target?.changelog) ? internal.target.changelog : [],
      publishedAt: internal.target?.publishedAt || '',
      sourceId: internal.target?.sourceId || dl?.sourceId || '',
      upgradeCommand: origin.upgradeCommand || '',
      repoRoot: origin.kind === 'git' ? (origin.repoRoot || '') : '',
      staged: internal.staged ? { ...internal.staged } : null,
      health: internal.health ? { ...internal.health } : null,
      error: internal.error ? { ...internal.error } : null,
      taskContext: { ...internal.taskContext },
      lastCheckedAt: internal.lastCheckedAt,
      pendingHealthCheck: Boolean(internal.pendingHealthCheck),
      updatedAt: internal.updatedAt,
    };
  }

  function transition(lifecycle, {
    phase = lifecycle,
    detail = '',
    restore = null,
    recordHistory = true,
    patch = null,
  } = {}) {
    internal.lifecycle = lifecycle;
    internal.phase = phase;
    if (patch && typeof patch === 'object') {
      Object.assign(internal, patch);
    }
    if (recordHistory) {
      internal.history = appendStateHistory(internal, lifecycle, detail || phase, now);
    }
    persist();
    notify(projectState(), restore);
  }

  function beginCycle(action) {
    if (activeCycle) return null;
    const cycleId = crypto.randomUUID().slice(0, 12);
    if (homeDir) {
      const lock = acquireUpdateCycleLock(homeDir, { cycleId, action, now });
      if (!lock) return null;
      activeLock = lock;
    }
    activeCycle = true;
    internal.cycleId = cycleId;
    internal.ownerPid = process.pid;
    return cycleId;
  }

  function endCycle() {
    activeCycle = false;
    activeAbort = null;
    activeAbortReason = '';
    internal.ownerPid = 0;
    if (activeLock) {
      activeLock.release();
      activeLock = null;
    }
    persist();
  }

  function isTaskBusy() {
    return Boolean(internal.taskContext.busy || internal.taskContext.typing);
  }

  function mapErrorCode(err, checking = false) {
    if (isTimedOutError(err)) return 'timeout';
    const candidate = String(err?.code || err?.message || '');
    if (KNOWN_ERROR_PHASES.has(candidate)) return candidate;
    return checking ? 'network' : 'failed';
  }

  async function runCheck({ entry = null, trigger = 'manual', force = false } = {}) {
    const isAuto = trigger === 'auto';
    if (isAuto) {
      if (!force && internal.lastCheckedAt > 0 && now() - internal.lastCheckedAt < autoCheckIntervalMs) {
        return { skipped: true, reason: 'cooldown', state: projectState() };
      }
      if (isTaskBusy()) {
        internal.taskContext.deferredAutoCheck = true;
        persist();
        return { skipped: true, reason: 'task-busy', state: projectState() };
      }
    }

    const cycleId = beginCycle(isAuto ? 'autoCheck' : 'check');
    if (!cycleId) return { skipped: true, reason: 'busy', state: projectState() };

    const restoreTarget = isAuto ? null : entry;
    try {
      internal.trigger = trigger;
      internal.error = null;
      internal.taskContext.deferredAutoCheck = false;
      if (!isAuto) {
        internal.available = null;
        internal.published = null;
        internal.offerExpiresAt = 0;
        internal.snoozeUntil = 0;
      }
      transition('checking', { phase: 'checking', detail: trigger, restore: restoreTarget });

      const fetched = await fetchManifestWithFallback({
        sources,
        request,
        publicKey,
        currentVersion,
        currentBuild,
        codexVersion: typeof getCodexVersion === 'function' ? getCodexVersion() : '',
        allowLegacyTagFallback,
        requireSignedManifest,
      });

      internal.lastCheckedAt = now();
      internal.published = fetched.version;
      internal.releaseUrl = fetched.releaseUrl;

      if (compare(fetched.version, currentVersion) <= 0) {
        internal.available = null;
        internal.target = null;
        internal.offerExpiresAt = 0;
        internal.snoozeUntil = 0;
        // Background auto-check returns silently to idle; manual check shows 'current'.
        transition('idle', {
          phase: isAuto ? 'idle' : 'current',
          detail: `up-to-date:${fetched.version}`,
          restore: restoreTarget,
        });
        return { ok: true, available: false, state: projectState() };
      }

      if (internal.skippedVersion && compare(fetched.version, internal.skippedVersion) > 0) {
        internal.skippedVersion = '';
      }

      if (isAuto && internal.skippedVersion && fetched.version === internal.skippedVersion) {
        internal.available = null;
        internal.target = null;
        internal.offerExpiresAt = 0;
        transition('idle', {
          phase: 'idle',
          detail: `skipped:${fetched.version}`,
          restore: null,
        });
        return { ok: true, available: false, skippedVersion: fetched.version, state: projectState() };
      }

      const manifest = fetched.manifest;
      const changelog = manifest ? collectMissedChangelog(manifest, currentVersion) : [];
      const target = {
        version: fetched.version,
        build: fetched.build || 0,
        tag: fetched.tag,
        commit: manifest?.commit || '',
        publishedAt: manifest?.publishedAt || '',
        releaseUrl: fetched.releaseUrl,
        releaseNotes: manifest?.releaseNotes || null,
        changelog,
        asset: manifest?.zipAsset || null,
        sourceId: fetched.sourceId || 'github',
        verified: fetched.mode === 'manifest' && Boolean(manifest),
        minimumNode: manifest?.minimumNode || '',
        minimumMacOS: manifest?.minimumMacOS || '',
      };

      // Preserve staged dir if it already matches this exact version/build.
      if (internal.staged && (internal.staged.version !== target.version || internal.staged.build !== target.build)) {
        internal.staged = null;
      }

      // Clear prior snooze if a newer version has appeared since snooze was set.
      if (internal.snoozeUntil && internal.available && compare(target.version, internal.available) > 0) {
        internal.snoozeUntil = 0;
      }

      internal.available = target.version;
      internal.target = target;
      internal.offerExpiresAt = now() + offerTtlMs;

      transition('available', {
        phase: 'available',
        detail: `${target.version} via ${target.sourceId}`,
        restore: restoreTarget,
      });
      return { ok: true, available: true, state: projectState() };
    } catch (err) {
      if (!isAuto) internal.available = null;
      const code = mapErrorCode(err, true);
      internal.error = buildFailureInfo(code, err?.detail || err?.message || '', {
        issues: err?.issues,
        attempts: err?.attempts,
      });
      if (isAuto) {
        // Background auto-check failure should not hijack UI or wipe a prior available notice.
        log(`Auto-check failed (${code}): ${err?.detail || err?.message || ''}`);
        transition(internal.available ? 'available' : 'idle', {
          phase: internal.available ? 'available' : 'idle',
          detail: `auto-check-failed:${code}`,
          restore: null,
        });
      } else {
        transition('failed', {
          phase: code,
          detail: err?.detail || code,
          restore: restoreTarget,
        });
      }
      return { ok: false, code, state: projectState() };
    } finally {
      endCycle();
    }
  }

  async function downloadAndStageInternal({ entry = null, reset = false } = {}) {
    const target = internal.target;
    if (!target || !hasVerifiedAsset()) {
      throw makeUpdateError('manual', 'No signed ZIP release asset available');
    }
    if (!homeDir) {
      throw makeUpdateError('manual', 'Persistent homeDir is required for ZIP staging');
    }
    const asset = target.asset;
    if (reset) {
      clearAssetDownloadFiles(homeDir, asset.name);
      internal.download = null;
      internal.staged = null;
    }

    const abortController = new AbortController();
    activeAbort = abortController;
    activeAbortReason = '';
    internal.error = null;
    const prevPartPath = internal.download?.name === asset.name ? (internal.download.partPath || '') : '';
    const actualPartBytes = prevPartPath && fs.existsSync(prevPartPath) ? fs.statSync(prevPartPath).size : 0;
    internal.download = {
      name: asset.name,
      sourceId: target.sourceId,
      receivedBytes: actualPartBytes,
      totalBytes: asset.size,
      expectedSha256: asset.sha256,
      partPath: actualPartBytes > 0 ? prevPartPath : '',
      filePath: internal.download?.name === asset.name ? (internal.download.filePath || '') : '',
    };
    transition('downloading', { phase: 'downloading', detail: asset.name, restore: entry });

    const dl = await downloadAndVerifyAsset({
      homeDir,
      asset,
      version: target.version,
      sources,
      preferredSourceId: target.sourceId,
      request,
      signal: abortController.signal,
      onProgress(progress) {
        internal.download = {
          ...(internal.download || {}),
          receivedBytes: progress.receivedBytes,
          totalBytes: progress.totalBytes,
          sourceId: progress.sourceId || target.sourceId,
          partPath: progress.partPath || internal.download?.partPath || '',
          speedBps: Number(progress.speedBps || 0),
          etaSeconds: Number.isFinite(progress.etaSeconds) ? progress.etaSeconds : null,
        };
        notify(projectState(), null);
      },
    });

    internal.download = {
      name: asset.name,
      filePath: dl.filePath,
      partPath: dl.partPath,
      receivedBytes: dl.size,
      totalBytes: asset.size,
      expectedSha256: asset.sha256,
      sourceId: dl.sourceId,
      reused: dl.reused,
      resumed: dl.resumed,
      speedBps: 0,
      etaSeconds: 0,
    };
    transition('downloaded', { phase: 'downloaded', detail: `${asset.name} (${dl.size}B)`, restore: entry });

    transition('verifying', { phase: 'verifying', detail: `staging:${target.version}`, restore: entry });
    const staged = await stageZipVersion({
      homeDir,
      zipPath: dl.filePath,
      targetVersion: target.version,
      targetBuild: target.build,
      targetCommit: target.commit,
      verifyImpl,
      execFileImpl,
      nodeExe: origin?.stableNode || process.execPath,
    });

    internal.staged = {
      version: target.version,
      build: target.build,
      dir: staged.versionDir,
      assetSha256: dl.sha256,
      reused: staged.reused,
      verifiedAt: new Date(now()).toISOString(),
    };
    transition('ready', { phase: 'ready', detail: `staged:${target.version}`, restore: entry });
    return staged;
  }

  async function runDownload({ entry = null, reset = false } = {}) {
    if (!internal.available || !internal.target) {
      throw makeUpdateError('expired', 'No available update to download');
    }
    const cycleId = beginCycle('download');
    if (!cycleId) return { skipped: true, reason: 'busy', state: projectState() };

    try {
      await downloadAndStageInternal({ entry, reset });
      return { ok: true, state: projectState() };
    } catch (err) {
      if (activeAbortReason === 'cancel') {
        const assetName = internal.download?.name || internal.target?.asset?.name || '';
        if (homeDir && assetName) {
          try { clearAssetDownloadFiles(homeDir, assetName); } catch {}
        }
        internal.download = null;
        const nextLife = internal.available ? 'available' : 'idle';
        transition(nextLife, { phase: nextLife, detail: 'cancelled-download', restore: entry });
        return { ok: false, cancelled: true, state: projectState() };
      }
      if (err?.paused || err?.code === 'paused') {
        internal.download = {
          ...(internal.download || {}),
          receivedBytes: err.receivedBytes ?? internal.download?.receivedBytes ?? 0,
          partPath: err.partPath || internal.download?.partPath || '',
          speedBps: 0,
          etaSeconds: null,
        };
        transition('paused', { phase: 'paused', detail: 'download-paused', restore: entry });
        return { ok: false, paused: true, state: projectState() };
      }
      const code = mapErrorCode(err, false);
      if (err?.deleted || code === 'checksum' || code === 'signature') {
        internal.download = null;
        internal.staged = null;
      }
      internal.error = buildFailureInfo(code, err?.detail || err?.message || '', {
        deleted: Boolean(err?.deleted),
        attempts: err?.attempts,
      });
      transition('failed', { phase: code, detail: err?.detail || code, restore: entry });
      return { ok: false, code, state: projectState() };
    } finally {
      endCycle();
    }
  }

  function finalizeSuccessfulUpgrade({ detail = '', restore = null, compat = false } = {}) {
    internal.skippedVersion = '';
    internal.available = null;
    internal.target = null;
    internal.download = null;
    internal.staged = null;
    internal.offerExpiresAt = 0;
    internal.snoozeUntil = 0;
    internal.error = null;
    internal.pendingHealthCheck = false;
    if (homeDir) {
      try {
        const ptr = readVersionPointer(homeDir);
        const keepDirs = [
          ptr.active?.rootPath,
          ptr.previous?.rootPath,
          internal.previous?.rootPath,
          origin?.stableRoot,
        ].filter(Boolean);
        if (keepDirs.length > 0) {
          pruneOldManagedVersions(homeDir, keepDirs);
        }
        pruneOldDownloadFiles(homeDir, []);
      } catch {}
    }
    transition('succeeded', {
      phase: compat ? 'ready' : 'succeeded',
      detail,
      restore,
    });
  }

  async function attemptAutoRollback({ entry = null, reason = 'health-check', previousSnapshot }) {
    const restoredVersion = previousSnapshot?.version || currentVersion;
    const preRollbackError = buildFailureInfo('rolled-back', reason, { restoredVersion });
    try {
      // Persist rolled-back snapshot to disk BEFORE reloadImpl kills the current daemon so
      // the restored previous daemon boots straight into clean rolled-back state with no loop,
      // while keeping in-memory lifecycle active until rollbackOriginUpgrade completes.
      if (homeDir) {
        try {
          writeUpdateState({
            ...internal,
            lifecycle: 'rolled-back',
            phase: 'rolled-back',
            pendingHealthCheck: false,
            ownerPid: 0,
            error: preRollbackError,
            history: appendStateHistory(internal, 'rolled-back', `rolled-back:${reason}`, now),
          }, homeDir);
        } catch {}
      }

      if (homeDir && previousSnapshot?.configBackupPath) {
        try {
          const cfgRestore = restoreConfigBackupIfNeeded(homeDir, previousSnapshot.configBackupPath, { force: false });
          if (cfgRestore.restored) log(`Restored pre-upgrade config backup (${cfgRestore.reason})`);
        } catch {}
      }

      const rolled = await rollbackOriginUpgrade({
        homeDir,
        origin,
        previous: previousSnapshot,
        verifyImpl,
        execFileImpl,
        reloadImpl,
      });
      const finalRestored = rolled?.restored?.version || restoredVersion;
      internal.error = buildFailureInfo('rolled-back', reason, { restoredVersion: finalRestored });
      internal.pendingHealthCheck = false;
      transition('rolled-back', {
        phase: 'rolled-back',
        detail: `rolled-back:${reason}`,
        restore: entry,
      });
      return { ok: false, rolledBack: true, state: projectState() };
    } catch (rbErr) {
      internal.error = buildFailureInfo('startup', `${reason}; rollback failed: ${rbErr?.detail || rbErr?.message || ''}`);
      internal.pendingHealthCheck = false;
      transition('failed', {
        phase: 'failed',
        detail: `rollback-failed:${rbErr?.message || ''}`,
        restore: entry,
      });
      return { ok: false, rolledBack: false, state: projectState() };
    }
  }

  async function runApply({ entry = null, version = '', confirmBusy = false, waitForIdle = true } = {}) {
    const validPhases = new Set(['available', 'paused', 'downloaded', 'ready', 'waiting-for-idle']);
    let isPrepared = Boolean(internal.staged?.dir && fs.existsSync(internal.staged.dir));
    let targetVer = internal.available || internal.staged?.version || '';
    const offerExpired = !isPrepared && internal.offerExpiresAt > 0 && now() >= internal.offerExpiresAt;

    if (!validPhases.has(internal.lifecycle) || !targetVer || (version && version !== targetVer)) {
      internal.error = buildFailureInfo('expired', 'Update offer expired');
      transition('failed', { phase: 'expired', detail: 'expired', restore: entry });
      return { ok: false, code: 'expired', state: projectState() };
    }

    if (offerExpired) {
      const priorVer = targetVer;
      const refreshed = await runCheck({ entry, trigger: 'manual', force: true });
      if (!refreshed?.ok) return refreshed;
      if (!refreshed.available || !internal.available) {
        return { ok: true, available: false, refreshed: true, state: projectState() };
      }
      isPrepared = Boolean(internal.staged?.dir && fs.existsSync(internal.staged.dir));
      targetVer = internal.available || internal.staged?.version || '';
      if (version && targetVer !== priorVer) {
        return { ok: true, refreshed: true, versionChanged: true, state: projectState() };
      }
    }

    internal.snoozeUntil = 0;

    if (origin.kind === 'archive' && !hasVerifiedAsset() && !isPrepared) {
      internal.error = buildFailureInfo('manual', 'Archive install requires manual download without a signed manifest');
      transition('failed', { phase: 'manual', detail: 'manual-archive', restore: entry });
      return { ok: false, code: 'manual', state: projectState() };
    }

    // Task-aware guard: defer apply if Codex is actively running a task or user is typing.
    if (isTaskBusy() && !confirmBusy) {
      pendingApply = waitForIdle ? { entry, version: targetVer, waitForIdle: true } : null;
      internal.taskContext.waitingSince = now();
      internal.taskContext.userConfirmedBusy = false;
      transition('waiting-for-idle', {
        phase: 'waiting-for-idle',
        detail: 'waiting-for-codex-idle',
        restore: entry,
      });
      return { ok: true, deferred: true, state: projectState() };
    }

    pendingApply = null;
    internal.taskContext.waitingSince = 0;
    internal.taskContext.userConfirmedBusy = Boolean(confirmBusy);

    const cycleId = beginCycle('apply');
    if (!cycleId) return { skipped: true, reason: 'busy', state: projectState() };

    let previousSnapshot = null;
    let appliedOrigin = origin;
    try {
      internal.error = null;
      previousSnapshot = await captureOriginSnapshot(origin, { execFileImpl });
      if (!previousSnapshot.version) previousSnapshot.version = currentVersion;
      if (!previousSnapshot.build) previousSnapshot.build = currentBuild;
      if (homeDir) {
        try {
          const bk = backupConfigBeforeUpgrade(homeDir, {
            fromVersion: previousSnapshot.version,
            toVersion: targetVer,
            now,
          });
          if (bk.backedUp) previousSnapshot.configBackupPath = bk.backupPath;
        } catch {}
      }
      internal.previous = previousSnapshot;

      if (origin.kind === 'archive') {
        if (!internal.staged?.dir || !fs.existsSync(internal.staged.dir)) {
          await downloadAndStageInternal({ entry });
        }
        transition('applying', {
          phase: compatMode ? 'updating' : 'applying',
          detail: `archive:${targetVer}`,
          restore: entry,
        });
        const res = await applyArchiveUpgrade({
          homeDir,
          zipPath: internal.download?.filePath || '',
          stagedDir: internal.staged?.dir || '',
          targetVersion: targetVer,
          targetBuild: internal.target?.build || 0,
          targetCommit: internal.target?.commit || '',
          previous: previousSnapshot,
          nodeExe: origin?.stableNode || process.execPath,
          verifyImpl,
          execFileImpl,
          reloadImpl,
          phase: next => transition(
            next === 'verifying' ? 'verifying' : 'applying',
            { phase: next, detail: next, restore: entry }
          ),
          autoReload: true,
        });
        appliedOrigin = res.origin;
      } else if (origin.kind === 'git') {
        transition('applying', {
          phase: compatMode ? 'updating' : 'applying',
          detail: `git:${targetVer}`,
          restore: entry,
        });
        const res = await applyGitUpgrade({
          origin,
          targetVersion: targetVer,
          tag: internal.target?.tag || 'v' + targetVer,
          verifyImpl,
          execFileImpl,
          reloadImpl,
          phase: next => transition(
            next === 'verifying' ? 'verifying' : 'applying',
            { phase: next, detail: next, restore: entry }
          ),
          autoReload: true,
        });
        appliedOrigin = res.origin;
      } else if (origin.kind === 'homebrew') {
        transition('applying', {
          phase: compatMode ? 'updating' : 'applying',
          detail: `homebrew:${targetVer}`,
          restore: entry,
        });
        const res = await applyHomebrewUpgrade({
          origin,
          targetVersion: targetVer,
          tag: internal.target?.tag || 'v' + targetVer,
          verifyImpl,
          execFileImpl,
          reloadImpl,
          phase: next => transition(
            next === 'verifying' ? 'verifying' : 'applying',
            { phase: next, detail: next, restore: entry }
          ),
          autoReload: true,
        });
        appliedOrigin = res.origin;
      } else {
        throw makeUpdateError('manual', `Unsupported install kind: ${origin.kind}`);
      }

      attemptedDiskVersion = targetVer;

      if (healthCheckImpl) {
        internal.pendingHealthCheck = true;
        transition('health-check', { phase: 'health-check', detail: `checking:${targetVer}`, restore: entry });
        const health = await healthCheckImpl({
          homeDir,
          origin: appliedOrigin,
          targetVersion: targetVer,
          minimumNode: internal.target?.minimumNode || undefined,
        });
        internal.health = health;
        internal.pendingHealthCheck = false;
        if (!health?.ok) {
          const reason = `Runtime health check failed (${(health?.failures || []).join(', ') || 'unknown'})`;
          return await attemptAutoRollback({ entry, reason, previousSnapshot });
        }
        finalizeSuccessfulUpgrade({
          detail: `healthy:${targetVer}`,
          restore: entry,
          compat: compatMode,
        });
        return { ok: true, health, state: projectState() };
      }

      finalizeSuccessfulUpgrade({
        detail: `applied:${targetVer}`,
        restore: entry,
        compat: compatMode,
      });
      return { ok: true, state: projectState() };
    } catch (err) {
      if (activeAbortReason === 'cancel') {
        const assetName = internal.download?.name || internal.target?.asset?.name || '';
        if (homeDir && assetName) {
          try { clearAssetDownloadFiles(homeDir, assetName); } catch {}
        }
        internal.download = null;
        const nextLife = internal.available ? 'available' : 'idle';
        transition(nextLife, { phase: nextLife, detail: 'cancelled-download', restore: entry });
        return { ok: false, cancelled: true, state: projectState() };
      }
      if (err?.paused || err?.code === 'paused') {
        internal.download = {
          ...(internal.download || {}),
          receivedBytes: err.receivedBytes ?? internal.download?.receivedBytes ?? 0,
          partPath: err.partPath || internal.download?.partPath || '',
          speedBps: 0,
          etaSeconds: null,
        };
        transition('paused', { phase: 'paused', detail: 'download-paused', restore: entry });
        return { ok: false, paused: true, state: projectState() };
      }
      attemptedDiskVersion = readDiskPackageVersion(origin);
      const code = mapErrorCode(err, false);

      // If apply failed after mutating disk (e.g. reload/startup failure), attempt automatic rollback for ZIP/Git!
      const canAutoRb = previousSnapshot &&
        ['archive', 'git'].includes(origin.kind) &&
        !['dirty', 'manual', 'expired', 'signature', 'checksum', 'manifest', 'incompatible', 'network', 'timeout', 'disk-space'].includes(code) &&
        (origin.kind === 'archive' ? Boolean(previousSnapshot.rootPath && fs.existsSync(previousSnapshot.rootPath)) : Boolean(previousSnapshot.gitHead));

      if (canAutoRb && !compatMode) {
        return await attemptAutoRollback({
          entry,
          reason: err?.detail || err?.message || code,
          previousSnapshot,
        });
      }

      internal.error = buildFailureInfo(code, err?.detail || err?.message || '', {
        repoRoot: err?.repoRoot || (origin.kind === 'git' ? origin.repoRoot : ''),
        statusCommand: err?.statusCommand || (code === 'dirty' ? 'git status --short' : ''),
      });
      transition('failed', { phase: code, detail: err?.detail || code, restore: entry });
      return { ok: false, code, state: projectState() };
    } finally {
      endCycle();
    }
  }

  async function runManualRollback({ entry = null } = {}) {
    const prev = internal.previous;
    if (!canRollback()) {
      internal.error = buildFailureInfo('rollback', 'No previous version available to roll back');
      transition('failed', { phase: 'rollback', detail: 'no-previous', restore: entry });
      return { ok: false, code: 'rollback', state: projectState() };
    }
    const cycleId = beginCycle('rollback');
    if (!cycleId) return { skipped: true, reason: 'busy', state: projectState() };
    try {
      internal.error = null;
      internal.lifecycle = 'applying';
      internal.phase = 'applying';
      notify(projectState(), entry);

      // Persist rolled-back snapshot to disk BEFORE reloadImpl kills the current daemon so the
      // restored previous daemon never inherits applying/pendingHealthCheck.
      if (homeDir) {
        try {
          writeUpdateState({
            ...internal,
            lifecycle: 'rolled-back',
            phase: 'rolled-back',
            pendingHealthCheck: false,
            ownerPid: 0,
            available: null,
            target: null,
            download: null,
            staged: null,
            offerExpiresAt: 0,
            error: buildFailureInfo('rolled-back', `Restored v${prev.version}`, {
              manual: true,
              restoredVersion: prev.version,
            }),
            history: appendStateHistory(internal, 'rolled-back', `restored:${prev.version}`, now),
          }, homeDir);
        } catch {}
      }

      if (homeDir && prev?.configBackupPath) {
        try {
          const cfgRestore = restoreConfigBackupIfNeeded(homeDir, prev.configBackupPath, { force: false });
          if (cfgRestore.restored) log(`Restored pre-upgrade config backup (${cfgRestore.reason})`);
        } catch {}
      }

      const res = await rollbackOriginUpgrade({
        homeDir,
        origin,
        previous: prev,
        verifyImpl,
        execFileImpl,
        reloadImpl,
      });
      const restoredVer = res.restored?.version || prev.version;
      internal.available = null;
      internal.target = null;
      internal.download = null;
      internal.staged = null;
      internal.offerExpiresAt = 0;
      internal.pendingHealthCheck = false;
      internal.error = buildFailureInfo('rolled-back', `Restored v${restoredVer}`, {
        manual: true,
        restoredVersion: restoredVer,
      });
      transition('rolled-back', {
        phase: 'rolled-back',
        detail: `restored:${restoredVer}`,
        restore: entry,
      });
      return { ok: true, restored: res.restored, state: projectState() };
    } catch (err) {
      internal.error = buildFailureInfo('rollback', err?.detail || err?.message || 'Rollback failed');
      transition('failed', { phase: 'failed', detail: 'rollback-error', restore: entry });
      return { ok: false, code: 'rollback', state: projectState() };
    } finally {
      endCycle();
    }
  }

  async function completePendingHealthCheck(deps = {}) {
    if (!internal.pendingHealthCheck || activeCycle) return null;
    const cycleId = beginCycle('health-check');
    if (!cycleId) return null;
    try {
      const expected = internal.target?.version || currentVersion;
      const checker = healthCheckImpl || ((opts) => runRuntimeHealthCheck({ ...opts, deps }));
      const health = await checker({
        homeDir,
        origin,
        targetVersion: expected,
        minimumNode: internal.target?.minimumNode || undefined,
      });
      internal.health = health;
      internal.pendingHealthCheck = false;
      if (health?.ok) {
        finalizeSuccessfulUpgrade({
          detail: `post-restart-healthy:${expected}`,
          restore: null,
          compat: false,
        });
        return { ok: true, health };
      }
      if (canRollback()) {
        return await attemptAutoRollback({
          reason: `Post-restart health check failed (${(health?.failures || []).join(', ')})`,
          previousSnapshot: internal.previous,
        });
      }
      internal.error = buildFailureInfo('startup', `Post-restart health check failed (${(health?.failures || []).join(', ')})`);
      transition('failed', { phase: 'failed', detail: 'post-restart-unhealthy' });
      return { ok: false, health };
    } catch (err) {
      const detail = err?.detail || err?.message || String(err || 'unknown error');
      log(`Post-restart health check threw: ${detail}`);
      internal.pendingHealthCheck = false;
      if (canRollback()) {
        return await attemptAutoRollback({
          reason: `Post-restart health check error (${detail})`,
          previousSnapshot: internal.previous,
        });
      }
      internal.error = buildFailureInfo('startup', `Post-restart health check error (${detail})`);
      transition('failed', { phase: 'failed', detail: 'post-restart-health-error' });
      return { ok: false, error: detail, state: projectState() };
    } finally {
      endCycle();
    }
  }

  async function command(entry, msg) {
    const action = String(msg?.action || '');

    // Allow pausing an active download immediately!
    if (action === 'pause') {
      if (internal.lifecycle === 'downloading' && activeAbort) {
        activeAbortReason = 'pause';
        activeAbort.abort();
      }
      return projectState();
    }

    if (action === 'cancelWait') {
      if (internal.lifecycle === 'waiting-for-idle') {
        pendingApply = null;
        internal.taskContext.waitingSince = 0;
        const nextLife = internal.staged?.dir ? 'ready' : (internal.available ? 'available' : 'idle');
        transition(nextLife, { phase: nextLife, detail: 'cancelled-wait', restore: entry });
      }
      return projectState();
    }

    if (action === 'cancelDownload') {
      if (internal.lifecycle === 'downloading' && activeAbort) {
        activeAbortReason = 'cancel';
        activeAbort.abort();
      } else if (internal.lifecycle === 'paused') {
        if (homeDir && internal.download?.name) {
          clearAssetDownloadFiles(homeDir, internal.download.name);
        }
        internal.download = null;
        const nextLife = internal.available ? 'available' : 'idle';
        transition(nextLife, { phase: nextLife, detail: 'cancelled-download', restore: entry });
      }
      return projectState();
    }

    if (action === 'skip') {
      if (!BUSY_PHASES.has(internal.phase)) {
        const ver = validVersion(msg?.version) ? msg.version : (validVersion(internal.available) ? internal.available : '');
        if (ver) {
          if (homeDir && internal.download?.name) {
            clearAssetDownloadFiles(homeDir, internal.download.name);
          }
          internal.skippedVersion = ver;
          internal.snoozeUntil = 0;
          internal.available = null;
          internal.target = null;
          internal.download = null;
          internal.staged = null;
          internal.offerExpiresAt = 0;
          internal.error = null;
          pendingApply = null;
          transition('idle', { phase: 'idle', detail: `skipped:${ver}`, restore: entry });
        }
      }
      return projectState();
    }

    if (action === 'unskip') {
      if (!BUSY_PHASES.has(internal.phase) && internal.skippedVersion) {
        const cleared = internal.skippedVersion;
        internal.skippedVersion = '';
        const nextLife = internal.available ? 'available' : 'idle';
        transition(nextLife, { phase: nextLife, detail: `unskipped:${cleared}`, restore: entry });
      }
      return projectState();
    }

    if (action === 'remindLater') {
      if (!BUSY_PHASES.has(internal.phase)) {
        internal.snoozeUntil = now() + snoozeDurationMs;
        internal.history = appendStateHistory(internal, internal.lifecycle, `snoozed:${internal.available || 'update'}`, now);
        persist();
        notify(projectState(), null);
      }
      return projectState();
    }

    if (action === 'dismiss') {
      if (!BUSY_PHASES.has(internal.phase)) {
        internal.error = null;
        const nextLife = internal.staged?.dir
          ? 'ready'
          : (internal.available && (!internal.offerExpiresAt || now() < internal.offerExpiresAt) ? 'available' : 'idle');
        transition(nextLife, { phase: nextLife, detail: 'dismissed', restore: entry });
      }
      return projectState();
    }

    if (BUSY_PHASES.has(internal.phase) || activeCycle) return projectState();

    if (action === 'check') {
      return runCheck({ entry, trigger: 'manual', force: true });
    }
    if (action === 'autoCheck') {
      return runCheck({ entry: null, trigger: 'auto', force: Boolean(msg?.force) });
    }
    if (action === 'download' || action === 'resume') {
      return runDownload({ entry, reset: false });
    }
    if (action === 'redownload') {
      return runDownload({ entry, reset: true });
    }
    if (action === 'upgrade' || action === 'install' || action === 'apply') {
      return runApply({
        entry,
        version: msg?.version || '',
        confirmBusy: Boolean(msg?.confirmBusy),
        waitForIdle: msg?.waitForIdle !== false,
      });
    }
    if (action === 'confirmBusy') {
      return runApply({
        entry,
        version: msg?.version || '',
        confirmBusy: true,
        waitForIdle: false,
      });
    }
    if (action === 'rollback') {
      return runManualRollback({ entry });
    }
    return projectState();
  }

  function setTaskContext(next = {}) {
    const wasBusy = isTaskBusy();
    internal.taskContext = {
      ...internal.taskContext,
      busy: Boolean(next.busy),
      typing: Boolean(next.typing),
      windowCount: Number.isInteger(next.windowCount) ? next.windowCount : internal.taskContext.windowCount,
    };
    const nowBusy = isTaskBusy();

    // When Codex transitions from busy -> idle, execute deferred actions automatically.
    if (wasBusy && !nowBusy && !activeCycle) {
      if (internal.lifecycle === 'waiting-for-idle' && pendingApply?.waitForIdle) {
        const saved = pendingApply;
        pendingApply = null;
        void runApply({ entry: saved.entry, version: saved.version, confirmBusy: false, waitForIdle: false });
        return;
      }
      if (internal.taskContext.deferredAutoCheck) {
        internal.taskContext.deferredAutoCheck = false;
        void runCheck({ trigger: 'auto', force: false });
      }
    }
  }

  async function checkDiskUpgrade() {
    if (BUSY_PHASES.has(internal.phase) || activeCycle) return false;
    const diskVer = readDiskPackageVersion(origin);
    if (!diskVer || diskVer === attemptedDiskVersion) return false;
    if (compare(diskVer, currentVersion) <= 0) return false;

    const cycleId = beginCycle('disk-upgrade');
    if (!cycleId) return false;
    try {
      attemptedDiskVersion = diskVer;
      internal.trigger = 'disk';
      internal.available = diskVer;
      internal.published = diskVer;
      transition('verifying', { phase: 'verifying', detail: `disk:${diskVer}` });
      await verifyImpl(origin, diskVer);
      transition('applying', { phase: 'restarting', detail: `disk-reload:${diskVer}` });
      await reloadImpl(origin, diskVer);
      transition('succeeded', { phase: 'ready', detail: `disk-ready:${diskVer}` });
      return true;
    } catch (err) {
      const code = isTimedOutError(err) ? 'timeout' : 'failed';
      internal.error = buildFailureInfo(code, err?.detail || err?.message || 'Disk upgrade reload failed');
      transition('failed', { phase: code, detail: `disk-failed:${code}` });
      return false;
    } finally {
      endCycle();
    }
  }

  function reloadPersistedState() {
    if (!homeDir || activeCycle) return projectState();
    internal = readUpdateState(homeDir, defaults);
    internal.current = { ...defaults };
    return projectState();
  }

  return {
    command,
    state: projectState,
    setTaskContext,
    checkDiskUpgrade,
    completePendingHealthCheck,
    reloadPersistedState,
    check: (opts = {}) => runCheck({ trigger: 'manual', ...opts }),
    autoCheck: (opts = {}) => runCheck({ trigger: 'auto', ...opts }),
    download: (opts = {}) => runDownload(opts),
    apply: (opts = {}) => runApply(opts),
    rollback: (opts = {}) => runManualRollback(opts),
  };
}
