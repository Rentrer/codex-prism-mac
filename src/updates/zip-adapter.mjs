/* Codex Prism (macOS) · GPL-3.0-only · Safe ZIP inspection, staging, versioned activation & rollback */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { assertNoSymlink } from '../config/store.mjs';
import { triggerSelfReload } from '../platform/mac-launcher.mjs';
import { checkAvailableDiskSpace } from './downloader.mjs';
import { verifyBundleInFreshProcess } from './health-check.mjs';
import { makeUpdateError } from './manifest.mjs';
import { readBuildMetadata, validBuildNumber, validVersion } from './release.mjs';
import { ensureUpdateDirs, readVersionPointer, writeVersionPointer } from './state-store.mjs';

const execFileAsync = promisify(execFile);
const DITTO_BIN = '/usr/bin/ditto';
const UNZIP_BIN = '/usr/bin/unzip';
const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const MAX_ZIP_ENTRIES = 5000;
const MAX_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
const UNIX_MODE_MASK = 0o170000;
const UNIX_SYMLINK = 0o120000;
const UNIX_REGULAR = 0o100000;
const UNIX_DIR = 0o040000;

export function inspectZipArchive(zipPath, {
  maxEntries = MAX_ZIP_ENTRIES,
  maxUncompressedBytes = MAX_UNCOMPRESSED_BYTES,
} = {}) {
  assertNoSymlink(zipPath);
  const st = fs.lstatSync(zipPath);
  if (!st.isFile() || st.size < 22) {
    throw makeUpdateError('extract', 'Invalid or truncated ZIP archive');
  }
  const fd = fs.openSync(zipPath, 'r');
  try {
    const tailLen = Math.min(st.size, 65557);
    const tail = Buffer.allocUnsafe(tailLen);
    fs.readSync(fd, tail, 0, tailLen, st.size - tailLen);

    let eocdPos = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIG) {
        const commentLen = tail.readUInt16LE(i + 20);
        if (i + 22 + commentLen === tailLen) {
          eocdPos = i;
          break;
        }
      }
    }
    if (eocdPos < 0) {
      throw makeUpdateError('extract', 'ZIP End of Central Directory record not found');
    }

    const totalEntries = tail.readUInt16LE(eocdPos + 10);
    const cdSize = tail.readUInt32LE(eocdPos + 12);
    const cdOffset = tail.readUInt32LE(eocdPos + 16);

    if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      throw makeUpdateError('extract', 'Unsupported ZIP64 archive');
    }
    if (totalEntries === 0 || totalEntries > maxEntries) {
      throw makeUpdateError('extract', `ZIP entry count out of bounds (${totalEntries})`);
    }
    if (cdOffset + cdSize > st.size) {
      throw makeUpdateError('extract', 'Corrupt ZIP central directory bounds');
    }

    const cdBuf = Buffer.allocUnsafe(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    const entries = [];
    let offset = 0;
    let totalUncompressed = 0;

    for (let i = 0; i < totalEntries; i++) {
      if (offset + 46 > cdBuf.length || cdBuf.readUInt32LE(offset) !== CD_SIG) {
        throw makeUpdateError('extract', `Malformed ZIP central directory entry #${i}`);
      }
      const versionMadeBy = cdBuf.readUInt16LE(offset + 4);
      const flags = cdBuf.readUInt16LE(offset + 8);
      const compressedSize = cdBuf.readUInt32LE(offset + 20);
      const uncompressedSize = cdBuf.readUInt32LE(offset + 24);
      const nameLen = cdBuf.readUInt16LE(offset + 28);
      const extraLen = cdBuf.readUInt16LE(offset + 30);
      const commentLen = cdBuf.readUInt16LE(offset + 32);
      const externalAttrs = cdBuf.readUInt32LE(offset + 38);

      const nameStart = offset + 46;
      const nameEnd = nameStart + nameLen;
      if (nameEnd + extraLen + commentLen > cdBuf.length) {
        throw makeUpdateError('extract', `Truncated ZIP entry metadata #${i}`);
      }
      if ((flags & 0x1) !== 0) {
        throw makeUpdateError('extract', 'Encrypted ZIP entries are not allowed');
      }

      const name = cdBuf.subarray(nameStart, nameEnd).toString('utf8');
      if (!name || name.includes('\0') || name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/.test(name)) {
        throw makeUpdateError('extract', `Unsafe ZIP entry path: ${name}`);
      }
      const segments = name.split('/').filter(Boolean);
      if (segments.some(seg => seg === '..' || seg === '.')) {
        throw makeUpdateError('extract', `Path traversal entry in ZIP: ${name}`);
      }

      const hostOs = versionMadeBy >>> 8;
      const unixMode = (externalAttrs >>> 16) & UNIX_MODE_MASK;
      if (hostOs === 3 || unixMode !== 0) {
        if (unixMode === UNIX_SYMLINK) {
          throw makeUpdateError('extract', `Symbolic link entry not allowed in ZIP: ${name}`);
        }
        if (unixMode !== 0 && unixMode !== UNIX_REGULAR && unixMode !== UNIX_DIR) {
          throw makeUpdateError('extract', `Special file entry not allowed in ZIP: ${name}`);
        }
      }

      totalUncompressed += uncompressedSize;
      if (totalUncompressed > maxUncompressedBytes) {
        throw makeUpdateError('extract', 'ZIP archive exceeds uncompressed size limit');
      }

      entries.push({
        name,
        compressedSize,
        uncompressedSize,
        isDirectory: name.endsWith('/'),
      });
      offset = nameEnd + extraLen + commentLen;
    }

    return { entries, totalEntries, totalUncompressed };
  } finally {
    fs.closeSync(fd);
  }
}

function assertTreeHasNoSymlinks(rootDir) {
  const stack = [rootDir];
  while (stack.length) {
    const dir = stack.pop();
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink()) {
      throw makeUpdateError('extract', `Symbolic link detected in extracted tree: ${dir}`);
    }
    if (!st.isDirectory()) continue;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      const childStat = fs.lstatSync(full);
      if (childStat.isSymbolicLink()) {
        throw makeUpdateError('extract', `Symbolic link detected in extracted archive: ${ent.name}`);
      }
      if (childStat.isDirectory()) stack.push(full);
    }
  }
}

function resolveExtractedPackageRoot(extractDir) {
  if (fs.existsSync(path.join(extractDir, 'package.json'))) {
    return extractDir;
  }
  const visible = fs.readdirSync(extractDir, { withFileTypes: true })
    .filter(ent => ent.name !== '__MACOSX' && !ent.name.startsWith('.'));
  if (visible.length === 1 && visible[0].isDirectory()) {
    const nested = path.join(extractDir, visible[0].name);
    if (fs.existsSync(path.join(nested, 'package.json'))) {
      return nested;
    }
  }
  throw makeUpdateError('extract', 'Extracted ZIP does not contain a valid Prism package root');
}

export async function safeExtractZip(zipPath, targetDir, { execFileImpl = execFileAsync, statfsSyncImpl = fs.statfsSync } = {}) {
  const audit = inspectZipArchive(zipPath);
  checkAvailableDiskSpace(path.dirname(targetDir), Math.max(audit.totalUncompressed * 2, 32 * 1024 * 1024), { statfsSyncImpl });
  assertNoSymlink(targetDir);
  fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });

  if (process.platform === 'darwin' && fs.existsSync(DITTO_BIN)) {
    await execFileImpl(DITTO_BIN, ['-xk', '--noqtn', zipPath, targetDir], {
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024,
    });
  } else if (fs.existsSync(UNZIP_BIN)) {
    await execFileImpl(UNZIP_BIN, ['-q', '-o', zipPath, '-d', targetDir], {
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024,
    });
  } else {
    throw makeUpdateError('extract', 'No ZIP extraction binary available');
  }

  assertTreeHasNoSymlinks(targetDir);
  const packageRoot = resolveExtractedPackageRoot(targetDir);
  return { packageRoot, audit };
}

export function buildVersionDirName(version, build = 0) {
  if (!validVersion(version)) throw makeUpdateError('manifest', `Invalid target version: ${version}`);
  const safeBuild = validBuildNumber(build) ? `-b${build}` : '';
  return `v${version}${safeBuild}`;
}

export function createManagedVersionOrigin(versionDir, nodeExe = process.execPath) {
  const resolved = path.resolve(versionDir);
  return {
    kind: 'archive',
    managed: true,
    repoRoot: resolved,
    stableRoot: resolved,
    stableCli: path.join(resolved, 'bin', 'codex-prism.mjs'),
    stableNode: nodeExe,
    packageJsonPath: path.join(resolved, 'package.json'),
    upgradeCommand: '',
  };
}

function validateExtractedReleaseMetadata(rootDir, { targetVersion, targetBuild = 0, targetCommit = '' }) {
  const meta = readBuildMetadata(rootDir);
  if (meta.version !== targetVersion) {
    throw makeUpdateError('extract', `Extracted package version mismatch (expected ${targetVersion}, got ${meta.version || 'none'})`);
  }
  if (targetBuild > 0 && meta.build !== targetBuild) {
    throw makeUpdateError('extract', `Extracted build number mismatch (expected ${targetBuild}, got ${meta.build || 'missing'})`);
  }
  if (targetCommit && meta.commit !== targetCommit) {
    throw makeUpdateError('extract', `Extracted commit mismatch (expected ${targetCommit}, got ${meta.commit || 'missing'})`);
  }
  const cliPath = path.join(rootDir, 'bin', 'codex-prism.mjs');
  if (!fs.existsSync(cliPath)) {
    throw makeUpdateError('extract', 'Extracted release is missing bin/codex-prism.mjs');
  }
  return meta;
}

export async function stageZipVersion({
  homeDir = os.homedir(),
  zipPath,
  targetVersion,
  targetBuild = 0,
  targetCommit = '',
  verifyImpl = verifyBundleInFreshProcess,
  execFileImpl = execFileAsync,
  nodeExe = process.execPath,
} = {}) {
  const paths = ensureUpdateDirs(homeDir);
  const versionDir = path.join(paths.updateVersionsDir, buildVersionDirName(targetVersion, targetBuild));

  // Reuse an already staged and verified version directory if present.
  if (fs.existsSync(versionDir)) {
    try {
      assertTreeHasNoSymlinks(versionDir);
      const existingMeta = validateExtractedReleaseMetadata(versionDir, { targetVersion, targetBuild, targetCommit });
      const existingOrigin = createManagedVersionOrigin(versionDir, nodeExe);
      await verifyImpl(existingOrigin, targetVersion);
      return {
        versionDir,
        origin: existingOrigin,
        meta: existingMeta,
        reused: true,
      };
    } catch {
      fs.rmSync(versionDir, { recursive: true, force: true });
    }
  }

  const stageDir = path.join(paths.updateStagingDir, `stage-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
  try {
    const { packageRoot } = await safeExtractZip(zipPath, stageDir, { execFileImpl });
    const meta = validateExtractedReleaseMetadata(packageRoot, { targetVersion, targetBuild, targetCommit });
    const stagedOrigin = createManagedVersionOrigin(packageRoot, nodeExe);
    await verifyImpl(stagedOrigin, targetVersion);

    assertNoSymlink(versionDir);
    fs.renameSync(packageRoot, versionDir);
    const finalOrigin = createManagedVersionOrigin(versionDir, nodeExe);
    return {
      versionDir,
      origin: finalOrigin,
      meta,
      reused: false,
    };
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

export function pruneOldManagedVersions(homeDir = os.homedir(), keepDirs = []) {
  const paths = ensureUpdateDirs(homeDir);
  const canonical = (p) => {
    const resolved = path.resolve(p);
    try { return fs.realpathSync(resolved); } catch { return resolved; }
  };
  const keep = new Set(keepDirs.filter(Boolean).map(canonical));
  const removed = [];
  for (const ent of fs.readdirSync(paths.updateVersionsDir, { withFileTypes: true })) {
    const full = path.resolve(paths.updateVersionsDir, ent.name);
    if (keep.has(canonical(full))) continue;
    try {
      fs.rmSync(full, { recursive: true, force: true });
      removed.push(full);
    } catch {}
  }
  return removed;
}

export async function activateManagedVersion({
  homeDir = os.homedir(),
  versionDir,
  version,
  build = 0,
  previous = null,
  nodeExe = process.execPath,
  reloadImpl = triggerSelfReload,
} = {}) {
  const targetOrigin = createManagedVersionOrigin(versionDir, nodeExe);
  const currentPointer = readVersionPointer(homeDir);
  const prevRecord = previous || currentPointer.active || null;

  const nextActive = {
    version,
    build,
    installKind: 'archive',
    rootPath: targetOrigin.stableRoot,
    cliPath: targetOrigin.stableCli,
    activatedAt: new Date().toISOString(),
  };

  // Persist version pointer BEFORE triggering self-reload because the reload helper
  // stops the current daemon process before returning.
  const nextPointer = writeVersionPointer({
    active: nextActive,
    previous: prevRecord && prevRecord.rootPath !== nextActive.rootPath ? prevRecord : currentPointer.previous,
    history: [...(currentPointer.history || []), nextActive].slice(-10),
  }, homeDir);

  try {
    await reloadImpl(targetOrigin, version);
  } catch (err) {
    // Reload threw in-process (e.g. from CLI/manager) — restore prior pointer before rethrowing.
    try { writeVersionPointer(currentPointer, homeDir); } catch {}
    throw err;
  }

  pruneOldManagedVersions(homeDir, [nextPointer.active?.rootPath, nextPointer.previous?.rootPath]);
  return { ok: true, origin: targetOrigin, pointer: nextPointer };
}

export async function rollbackManagedVersion({
  homeDir = os.homedir(),
  previous = null,
  nodeExe = process.execPath,
  verifyImpl = verifyBundleInFreshProcess,
  reloadImpl = triggerSelfReload,
} = {}) {
  const pointer = readVersionPointer(homeDir);
  const target = previous || pointer.previous;
  if (!target?.rootPath || !target?.version || !fs.existsSync(path.join(target.rootPath, 'bin', 'codex-prism.mjs'))) {
    throw makeUpdateError('rollback', 'Previous version directory is unavailable for rollback');
  }
  const prevOrigin = createManagedVersionOrigin(target.rootPath, nodeExe);
  await verifyImpl(prevOrigin, target.version);

  const restored = {
    ...target,
    restoredAt: new Date().toISOString(),
  };
  // Persist version pointer BEFORE triggering self-reload because the reload helper
  // stops the current daemon process before returning.
  const nextPointer = writeVersionPointer({
    active: restored,
    previous: pointer.active && pointer.active.rootPath !== restored.rootPath ? pointer.active : null,
    history: [...(pointer.history || []), { ...restored, rolledBack: true }].slice(-10),
  }, homeDir);

  try {
    await reloadImpl(prevOrigin, target.version);
  } catch (err) {
    try { writeVersionPointer(pointer, homeDir); } catch {}
    throw err;
  }
  return { ok: true, restored, origin: prevOrigin, pointer: nextPointer };
}
