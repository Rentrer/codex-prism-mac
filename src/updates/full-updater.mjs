/* Codex Prism (macOS) · GPL-3.0-only · Unified full-version updater (Archive / Git / Homebrew) */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BASE_VERSION } from '../runtime/bundle-compiler.mjs';
import { detectInstallOrigin, triggerSelfReload } from '../platform/mac-launcher.mjs';
import {
  applyArchiveUpgrade,
  applyGitUpgrade,
  applyHomebrewUpgrade,
  readDiskPackageVersion,
} from './adapters.mjs';
import { createUpdateCoordinator } from './coordinator.mjs';
import { verifyBundleInFreshProcess } from './health-check.mjs';
import { readBundledPublicKey } from './manifest.mjs';
import { proxyFetch } from './proxy-fetch.mjs';
import { validVersion } from './release.mjs';
import { buildReleaseSources } from './sources.mjs';

const execFileAsync = promisify(execFile);

export { readDiskPackageVersion };

export async function performFullUpgrade({
  homeDir = '',
  origin = detectInstallOrigin(),
  targetVersion,
  targetBuild = 0,
  targetCommit = '',
  tag = 'v' + targetVersion,
  zipPath = '',
  stagedDir = '',
  previous = null,
  verifyImpl = verifyBundleInFreshProcess,
  phase = () => {},
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  autoReload = true,
} = {}) {
  if (!validVersion(targetVersion) || ![targetVersion, 'v' + targetVersion].includes(tag)) {
    throw Error('incompatible');
  }
  if (origin.kind === 'archive') {
    if (!zipPath && !stagedDir) throw Error('manual');
    return applyArchiveUpgrade({
      homeDir,
      zipPath,
      stagedDir,
      targetVersion,
      targetBuild,
      targetCommit,
      previous,
      nodeExe: origin.stableNode || process.execPath,
      verifyImpl,
      execFileImpl,
      reloadImpl,
      phase,
      autoReload,
    });
  }
  if (origin.kind === 'homebrew') {
    return applyHomebrewUpgrade({
      origin,
      targetVersion,
      tag,
      verifyImpl,
      execFileImpl,
      reloadImpl,
      phase,
      autoReload,
    });
  }
  if (origin.kind === 'git') {
    return applyGitUpgrade({
      origin,
      targetVersion,
      tag,
      verifyImpl,
      execFileImpl,
      reloadImpl,
      phase,
      autoReload,
    });
  }
  throw Error('manual');
}

export function createFullUpdater({
  homeDir = '',
  origin = detectInstallOrigin(),
  currentVersion = BASE_VERSION,
  currentBuild,
  publicKey = readBundledPublicKey(),
  sources = buildReleaseSources(),
  allowLegacyTagFallback = true,
  requireSignedManifest = false,
  verifyImpl = verifyBundleInFreshProcess,
  request = proxyFetch,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  healthCheckImpl = null,
  getCodexVersion,
  notify = () => {},
  log = () => {},
  now = Date.now,
  compatMode = true,
} = {}) {
  return createUpdateCoordinator({
    homeDir,
    origin,
    currentVersion,
    currentBuild,
    publicKey,
    sources,
    allowLegacyTagFallback,
    requireSignedManifest,
    verifyImpl,
    request,
    execFileImpl,
    reloadImpl,
    healthCheckImpl,
    getCodexVersion,
    notify,
    log,
    now,
    compatMode,
  });
}

