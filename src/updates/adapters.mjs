/* Codex Prism (macOS) · GPL-3.0-only · Install-origin adapters (Archive/ZIP, Git, Homebrew) */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { promisify } from 'node:util';
import { detectInstallOrigin, triggerSelfReload } from '../platform/mac-launcher.mjs';
import { verifyBundleInFreshProcess } from './health-check.mjs';
import { makeUpdateError } from './manifest.mjs';
import { buildProxyChildEnv } from './proxy-fetch.mjs';
import { readBuildMetadata, validVersion } from './release.mjs';
import { restoreConfigBackupIfNeeded } from './state-store.mjs';
import { activateManagedVersion, rollbackManagedVersion, stageZipVersion } from './zip-adapter.mjs';

const execFileAsync = promisify(execFile);
const GIT_BIN = '/usr/bin/git';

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

export async function captureOriginSnapshot(origin, { execFileImpl = execFileAsync } = {}) {
  const rootPath = origin?.stableRoot || origin?.repoRoot || '';
  const meta = readBuildMetadata(rootPath);
  const snapshot = {
    installKind: origin?.kind || 'archive',
    version: meta.version || readDiskPackageVersion(origin),
    build: meta.build || 0,
    commit: meta.commit || '',
    rootPath,
    cliPath: origin?.stableCli || '',
    formula: origin?.formula || '',
    brewBin: origin?.brewBin || '',
    gitHead: '',
    capturedAt: new Date().toISOString(),
  };
  if (origin?.kind === 'git' && origin.repoRoot) {
    try {
      const res = await execFileImpl(GIT_BIN, ['rev-parse', 'HEAD'], {
        cwd: origin.repoRoot,
        timeout: 10000,
        maxBuffer: 256 * 1024,
      });
      snapshot.gitHead = String(res?.stdout || '').trim();
    } catch {}
  }
  return snapshot;
}

export async function applyGitUpgrade({
  origin,
  targetVersion,
  tag = 'v' + targetVersion,
  verifyImpl = verifyBundleInFreshProcess,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  phase = () => {},
  autoReload = true,
} = {}) {
  if (!validVersion(targetVersion) || ![targetVersion, 'v' + targetVersion].includes(tag)) {
    throw makeUpdateError('incompatible', 'Invalid Git target version or tag');
  }
  const statusRes = await execFileImpl(GIT_BIN, ['status', '--porcelain'], {
    cwd: origin.repoRoot,
    timeout: 10000,
    maxBuffer: 1024 * 1024,
  });
  if (String(statusRes?.stdout || '').trim().length > 0) {
    throw makeUpdateError('dirty', 'Git worktree has uncommitted local modifications', {
      repoRoot: origin.repoRoot,
      statusCommand: 'git status --short',
    });
  }
  const proxyEnv = buildProxyChildEnv();
  await execFileImpl(GIT_BIN, ['fetch', '--tags', 'origin'], {
    cwd: origin.repoRoot,
    timeout: 60000,
    maxBuffer: 2 * 1024 * 1024,
    ...(proxyEnv ? { env: proxyEnv } : {}),
  });
  await execFileImpl(GIT_BIN, ['merge', '--ff-only', 'refs/tags/' + tag], {
    cwd: origin.repoRoot,
    timeout: 60000,
    maxBuffer: 2 * 1024 * 1024,
  });

  phase('verifying');
  const diskVersion = readDiskPackageVersion(origin);
  if (diskVersion !== targetVersion) {
    throw makeUpdateError('version', `Disk version mismatch after Git merge (expected ${targetVersion}, got ${diskVersion})`);
  }
  await verifyImpl(origin, diskVersion);
  if (autoReload) {
    phase('restarting');
    await reloadImpl(origin, diskVersion);
  }
  return { ok: true, kind: 'git', diskVersion, origin };
}

export async function rollbackGitUpgrade({
  origin,
  previous,
  verifyImpl = verifyBundleInFreshProcess,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
} = {}) {
  if (!previous?.gitHead || !origin?.repoRoot) {
    throw makeUpdateError('rollback', 'Missing previous Git HEAD for rollback');
  }
  await execFileImpl(GIT_BIN, ['reset', '--hard', previous.gitHead], {
    cwd: origin.repoRoot,
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  });
  const restoredVersion = readDiskPackageVersion(origin) || previous.version;
  if (restoredVersion) {
    await verifyImpl(origin, restoredVersion);
    await reloadImpl(origin, restoredVersion);
  }
  return { ok: true, kind: 'git', restored: { ...previous, version: restoredVersion } };
}

export async function applyHomebrewUpgrade({
  origin,
  targetVersion,
  tag = 'v' + targetVersion,
  verifyImpl = verifyBundleInFreshProcess,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  phase = () => {},
  autoReload = true,
} = {}) {
  if (!validVersion(targetVersion) || ![targetVersion, 'v' + targetVersion].includes(tag)) {
    throw makeUpdateError('incompatible', 'Invalid Homebrew target version or tag');
  }
  if (!origin.brewBin || !origin.formula) {
    throw makeUpdateError('manual', 'Homebrew binary or formula name unavailable');
  }
  const proxyEnv = buildProxyChildEnv();
  await execFileImpl(origin.brewBin, ['upgrade', origin.formula], {
    timeout: 180000,
    maxBuffer: 4 * 1024 * 1024,
    ...(proxyEnv ? { env: proxyEnv } : {}),
  });
  phase('verifying');
  const diskVersion = readDiskPackageVersion(origin);
  if (diskVersion !== targetVersion) {
    throw makeUpdateError('version', `Disk version mismatch after Homebrew upgrade (expected ${targetVersion}, got ${diskVersion})`);
  }
  await verifyImpl(origin, diskVersion);
  if (autoReload) {
    phase('restarting');
    await reloadImpl(origin, diskVersion);
  }
  return { ok: true, kind: 'homebrew', diskVersion, origin };
}

export async function applyArchiveUpgrade({
  homeDir = os.homedir(),
  zipPath,
  stagedDir = '',
  targetVersion,
  targetBuild = 0,
  targetCommit = '',
  previous = null,
  nodeExe = process.execPath,
  verifyImpl = verifyBundleInFreshProcess,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
  phase = () => {},
  autoReload = true,
} = {}) {
  if (!stagedDir && !zipPath) {
    throw makeUpdateError('manual', 'No verified ZIP archive available for automatic installation');
  }
  let versionDir = stagedDir;
  let stagedOrigin = null;
  if (!versionDir || !fs.existsSync(versionDir)) {
    phase('verifying');
    const staged = await stageZipVersion({
      homeDir,
      zipPath,
      targetVersion,
      targetBuild,
      targetCommit,
      verifyImpl,
      execFileImpl,
      nodeExe,
    });
    versionDir = staged.versionDir;
    stagedOrigin = staged.origin;
  } else {
    phase('verifying');
    stagedOrigin = {
      kind: 'archive',
      managed: true,
      repoRoot: versionDir,
      stableRoot: versionDir,
      stableCli: `${versionDir}/bin/codex-prism.mjs`,
      stableNode: nodeExe,
      packageJsonPath: `${versionDir}/package.json`,
      upgradeCommand: '',
    };
    await verifyImpl(stagedOrigin, targetVersion);
  }

  if (autoReload) {
    phase('restarting');
    const activated = await activateManagedVersion({
      homeDir,
      versionDir,
      version: targetVersion,
      build: targetBuild,
      previous,
      nodeExe,
      reloadImpl,
    });
    return {
      ok: true,
      kind: 'archive',
      diskVersion: targetVersion,
      versionDir,
      origin: activated.origin,
      pointer: activated.pointer,
    };
  }
  return {
    ok: true,
    kind: 'archive',
    diskVersion: targetVersion,
    versionDir,
    origin: stagedOrigin,
  };
}

export async function rollbackOriginUpgrade({
  homeDir = os.homedir(),
  origin,
  previous,
  verifyImpl = verifyBundleInFreshProcess,
  execFileImpl = execFileAsync,
  reloadImpl = triggerSelfReload,
} = {}) {
  if (homeDir && previous?.configBackupPath) {
    try {
      restoreConfigBackupIfNeeded(homeDir, previous.configBackupPath, { force: false });
    } catch {}
  }
  const kind = previous?.installKind || origin?.kind || 'archive';
  if (kind === 'archive') {
    return rollbackManagedVersion({
      homeDir,
      previous,
      nodeExe: origin?.stableNode || process.execPath,
      verifyImpl,
      reloadImpl,
    });
  }
  if (kind === 'git') {
    return rollbackGitUpgrade({
      origin,
      previous,
      verifyImpl,
      execFileImpl,
      reloadImpl,
    });
  }
  throw makeUpdateError('rollback', `Automatic rollback is not supported for ${kind} installations`);
}
