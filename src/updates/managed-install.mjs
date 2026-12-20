/* Codex Prism (macOS) · GPL-3.0-only · Self-managed runtime installation under ~/.codex-prism/update/versions */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertNoSymlink } from '../config/store.mjs';
import { readBuildMetadata, validBuildNumber, validVersion } from './release.mjs';
import { ensureUpdateDirs, readVersionPointer, writeVersionPointer } from './state-store.mjs';

export const MANAGED_RUNTIME_ENTRIES = Object.freeze([
  'bin',
  'src',
  'assets',
  'packaging',
  'Codex-Prism-Manager.command',
  'package.json',
  'release-meta.json',
  'config.example.json',
  'LICENSE',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'README.md',
  'README.zh-CN.md',
  'CHANGELOG.md',
  'UPDATES.md',
]);

export function buildManagedDirName(version, build = 0) {
  if (!validVersion(version)) throw Error(`Invalid version: ${version}`);
  return `v${version}${validBuildNumber(build) ? `-b${build}` : ''}`;
}

export function isInsideManagedVersionsDir(targetPath, homeDir = os.homedir()) {
  if (!targetPath) return false;
  const resolved = path.resolve(targetPath);
  const versionsDir = path.resolve(ensureUpdateDirs(homeDir).updateVersionsDir);
  const rel = path.relative(versionsDir, resolved);
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function copyCleanRuntimeTree(srcRoot, dstRoot) {
  fs.mkdirSync(dstRoot, { recursive: true, mode: 0o755 });
  for (const rel of MANAGED_RUNTIME_ENTRIES) {
    const src = path.join(srcRoot, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dstRoot, rel);
    fs.cpSync(src, dst, {
      recursive: true,
      dereference: false,
      filter: (item) => {
        const base = path.basename(item);
        return base !== '.DS_Store' && base !== '.git' && base !== 'node_modules' && base !== 'dist';
      },
    });
  }
}

function assertNoSymlinksInTree(rootDir) {
  const stack = [rootDir];
  while (stack.length) {
    const dir = stack.pop();
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink()) throw Error(`Refusing symbolic link in runtime tree: ${dir}`);
    if (!st.isDirectory()) continue;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      const child = fs.lstatSync(full);
      if (child.isSymbolicLink()) throw Error(`Refusing symbolic link in runtime tree: ${ent.name}`);
      if (child.isDirectory()) stack.push(full);
    }
  }
}

/**
 * Ensures a non-Git archive installation runs from ~/.codex-prism/update/versions/v<ver>[-b<build>]/
 * so the user can safely delete the unzipped download folder and receive unified in-app updates.
 */
export function ensureManagedArchiveInstall({
  sourceRoot,
  homeDir = os.homedir(),
} = {}) {
  const resolvedSrc = path.resolve(sourceRoot);
  const paths = ensureUpdateDirs(homeDir);
  const meta = readBuildMetadata(resolvedSrc);
  if (!validVersion(meta.version)) {
    throw Error(`Cannot manage archive install without valid package.json version at ${resolvedSrc}`);
  }

  const currentPointer = readVersionPointer(homeDir);
  const recordActive = (rootPath, copied) => {
    const cliPath = path.join(rootPath, 'bin', 'codex-prism.mjs');
    const active = {
      version: meta.version,
      build: meta.build || 0,
      installKind: 'archive',
      rootPath,
      cliPath,
      activatedAt: new Date().toISOString(),
    };
    const prev = currentPointer.active && currentPointer.active.rootPath !== rootPath
      ? currentPointer.active
      : currentPointer.previous;
    writeVersionPointer({
      active,
      previous: prev,
      history: [...(currentPointer.history || []), active].slice(-10),
    }, homeDir);
    return {
      managedRoot: rootPath,
      managedCli: cliPath,
      version: meta.version,
      build: meta.build || 0,
      copied,
    };
  };

  // Already running inside ~/.codex-prism/update/versions/
  if (isInsideManagedVersionsDir(resolvedSrc, homeDir)) {
    return recordActive(resolvedSrc, false);
  }

  const targetDir = path.join(paths.updateVersionsDir, buildManagedDirName(meta.version, meta.build));
  const stageDir = path.join(paths.updateStagingDir, `install-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);

  try {
    assertNoSymlink(targetDir);
    copyCleanRuntimeTree(resolvedSrc, stageDir);
    assertNoSymlinksInTree(stageDir);
    if (!fs.existsSync(path.join(stageDir, 'bin', 'codex-prism.mjs')) || !fs.existsSync(path.join(stageDir, 'package.json'))) {
      throw Error('Incomplete Prism archive runtime');
    }

    // Replace an existing same-version managed dir atomically via swap-and-clean.
    let backupDir = '';
    if (fs.existsSync(targetDir)) {
      backupDir = path.join(paths.updateStagingDir, `prev-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
      fs.renameSync(targetDir, backupDir);
    }
    try {
      fs.renameSync(stageDir, targetDir);
    } catch (err) {
      if (backupDir && fs.existsSync(backupDir) && !fs.existsSync(targetDir)) {
        try { fs.renameSync(backupDir, targetDir); } catch {}
      }
      throw err;
    }
    if (backupDir) {
      try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch {}
    }

    return recordActive(targetDir, true);
  } finally {
    if (fs.existsSync(stageDir)) {
      try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
    }
  }
}
