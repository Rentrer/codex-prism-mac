/* Codex Prism (macOS) · GPL-3.0-only · Unified full-version updater (Homebrew / Git / Archive) */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { BASE_VERSION } from '../runtime/bundle-compiler.mjs';
import { detectInstallOrigin, triggerSelfReload } from '../platform/mac-launcher.mjs';
import { latestReleaseTag } from './github.mjs';
import { PROJECT, compare, validVersion } from './release.mjs';

const execFileAsync = promisify(execFile);
const GIT_BIN = '/usr/bin/git';
const BUSY = new Set(['checking', 'updating', 'restarting']);
const KNOWN_ERRORS = new Set([
  'rate',
  'denied',
  'unpublished',
  'incompatible',
  'redirect',
  'dirty',
  'manual',
  'network',
  'expired',
]);

const isTimedOut = (err) =>
  err?.name === 'TimeoutError' ||
  err?.cause?.name === 'TimeoutError' ||
  err?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT' ||
  err?.killed === true;

export function readDiskPackageVersion(origin = detectInstallOrigin()) {
  try {
    const pkgFile = origin?.packageJsonPath;
    if (!pkgFile || !fs.existsSync(pkgFile)) return '';
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    const ver = typeof pkg?.version === 'string' ? pkg.version.trim() : '';
    return validVersion(ver) ? ver : '';
  } catch {
    return '';
  }
}

export async function performFullUpgrade({
  origin = detectInstallOrigin(),
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  autoReload = true,
} = {}) {
  if (origin.kind === 'archive') {
    throw Error('manual');
  }

  if (origin.kind === 'homebrew') {
    if (!origin.brewBin || !origin.formula) throw Error('manual');
    await execFileImpl(origin.brewBin, ['upgrade', origin.formula], {
      timeout: 180000,
      maxBuffer: 4 * 1024 * 1024,
    });
    if (autoReload) reloadImpl(origin);
    return { ok: true, kind: 'homebrew', diskVersion: readDiskPackageVersion(origin) };
  }

  if (origin.kind === 'git') {
    const statusRes = await execFileImpl(GIT_BIN, ['status', '--porcelain'], {
      cwd: origin.repoRoot,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    if (String(statusRes?.stdout || '').trim().length > 0) {
      throw Error('dirty');
    }
    await execFileImpl(GIT_BIN, ['fetch', '--tags', 'origin'], {
      cwd: origin.repoRoot,
      timeout: 60000,
      maxBuffer: 2 * 1024 * 1024,
    });
    await execFileImpl(GIT_BIN, ['pull', '--ff-only'], {
      cwd: origin.repoRoot,
      timeout: 60000,
      maxBuffer: 2 * 1024 * 1024,
    });
    if (autoReload) reloadImpl(origin);
    return { ok: true, kind: 'git', diskVersion: readDiskPackageVersion(origin) };
  }

  throw Error('manual');
}

export function createFullUpdater({
  origin = detectInstallOrigin(),
  currentVersion = BASE_VERSION,
  request = fetch,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  notify = () => {},
  now = Date.now,
} = {}) {
  let phase = 'idle';
  let published = null;
  let available = null;
  let releaseUrl = `https://github.com/${PROJECT}/releases`;
  let offerExpires = 0;
  let selfReloading = false;

  function state() {
    return {
      mode: 'full',
      phase,
      current: currentVersion,
      base: currentVersion,
      published,
      available,
      bytes: 0,
      previous: null,
      installKind: origin.kind,
      releaseUrl,
      upgradeCommand: origin.upgradeCommand || '',
    };
  }

  function update(nextPhase, restore = null) {
    phase = nextPhase;
    notify(state(), restore);
  }

  async function command(entry, msg) {
    const action = String(msg?.action || '');
    if (BUSY.has(phase) || !['check', 'upgrade', 'install'].includes(action)) return;
    const checking = action === 'check';
    try {
      if (checking) {
        available = null;
        published = null;
        offerExpires = 0;
        update('checking');
        const info = await latestReleaseTag(request);
        published = info.version;
        releaseUrl = info.releaseUrl;
        if (compare(info.version, currentVersion) <= 0) {
          return update('current');
        }
        available = info.version;
        offerExpires = now() + 600000;
        return update('available');
      }

      // Unified upgrade (accepts both 'upgrade' and legacy 'install' action names)
      if (phase !== 'available' || !available || (msg.version && msg.version !== available) || now() >= offerExpires) {
        throw Error('expired');
      }
      if (origin.kind === 'archive') {
        return update('manual');
      }
      update('updating');
      await performFullUpgrade({
        origin,
        execFileImpl,
        reloadImpl,
        autoReload: true,
      });
      selfReloading = true;
      return update('restarting', entry);
    } catch (err) {
      if (checking) available = null;
      const code = isTimedOut(err)
        ? 'timeout'
        : KNOWN_ERRORS.has(err?.message)
          ? err.message
          : checking
            ? 'network'
            : 'failed';
      update(code);
    }
  }

  function checkDiskUpgrade() {
    if (selfReloading || BUSY.has(phase)) return false;
    const diskVer = readDiskPackageVersion(origin);
    if (!diskVer) return false;
    try {
      if (compare(diskVer, currentVersion) > 0) {
        selfReloading = true;
        available = diskVer;
        published = diskVer;
        update('restarting');
        reloadImpl(origin);
        return true;
      }
    } catch {}
    return false;
  }

  return {
    command,
    state,
    checkDiskUpgrade,
    apply: async () => {},
    get ui() {
      return null;
    },
    get pending() {
      return false;
    },
  };
}
