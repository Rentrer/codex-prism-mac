/**
 * Codex Prism (macOS) — LaunchAgent Daemon, Shell Entrypoints & Native .app Launcher
 * Licensed under GPL-3.0-only (Ported from XiGuaOhh/codex-prism & RMvdesi/obsidian-prism)
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendLog, atomicWriteFileSync, ensureDataDirs, getPaths } from '../config/store.mjs';
import { daemonStatus } from '../daemon/daemon-lock.mjs';
import { ensureManagedArchiveInstall } from '../updates/managed-install.mjs';
import { readVersionPointer } from '../updates/state-store.mjs';
import { CODEX_BUNDLE_ID, launchCodexWithCdp, probeCodexPackageSync } from './codex-env.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const BIN_CLI = path.join(REPO_ROOT, 'bin', 'codex-prism.mjs');
const BASE_VERSION = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')).version;

export const TASK_NAME = 'com.codex-prism.daemon';
export const LAUNCHER_BUNDLE_ID = 'com.codex-prism.launcher';
const LAUNCHCTL = '/bin/launchctl';
const CODESIGN = '/usr/bin/codesign';
const PLUTIL = '/usr/bin/plutil';

export function detectInstallOrigin(repoRoot = REPO_ROOT) {
  const resolved = path.resolve(repoRoot);
  let realRoot = resolved;
  try {
    if (fs.existsSync(resolved)) realRoot = fs.realpathSync(resolved);
  } catch {}

  const brewMatch =
    resolved.match(/^(\/opt\/homebrew|\/usr\/local)\/(?:Cellar|opt)\/([a-z0-9@._-]+)(?:\/|$)/i) ||
    realRoot.match(/^(\/opt\/homebrew|\/usr\/local)\/(?:Cellar|opt)\/([a-z0-9@._-]+)(?:\/|$)/i);
  if (brewMatch) {
    const brewPrefix = brewMatch[1];
    const formula = brewMatch[2];
    const optBase = path.join(brewPrefix, 'opt', formula);
    const libexecRoot = path.join(optBase, 'libexec');
    const stableRoot = fs.existsSync(path.join(libexecRoot, 'bin', 'codex-prism.mjs')) ? libexecRoot : optBase;
    const stableCli = path.join(stableRoot, 'bin', 'codex-prism.mjs');
    const candidateNode = path.join(brewPrefix, 'opt', 'node', 'bin', 'node');
    const stableNode = fs.existsSync(candidateNode) ? candidateNode : process.execPath;
    return {
      kind: 'homebrew',
      repoRoot: realRoot,
      brewPrefix,
      brewBin: path.join(brewPrefix, 'bin', 'brew'),
      formula,
      stableRoot,
      stableCli,
      stableNode,
      packageJsonPath: path.join(stableRoot, 'package.json'),
      upgradeCommand: `brew upgrade ${formula}`,
    };
  }

  if (fs.existsSync(path.join(resolved, '.git'))) {
    return {
      kind: 'git',
      repoRoot: resolved,
      stableRoot: resolved,
      stableCli: path.join(resolved, 'bin', 'codex-prism.mjs'),
      stableNode: process.execPath,
      packageJsonPath: path.join(resolved, 'package.json'),
      upgradeCommand: 'git pull --ff-only && npm run install:codex',
    };
  }

  const managed = /[\\/]\.codex-prism[\\/]update[\\/]versions[\\/]/.test(resolved);
  return {
    kind: 'archive',
    managed,
    repoRoot: resolved,
    stableRoot: resolved,
    stableCli: path.join(resolved, 'bin', 'codex-prism.mjs'),
    stableNode: process.execPath,
    packageJsonPath: path.join(resolved, 'package.json'),
    upgradeCommand: '',
  };
}

export function triggerSelfReload(origin, version, {spawnImpl=spawn, timeoutMs=45000}={}) {
  const cliPath = origin?.stableCli && fs.existsSync(origin.stableCli) ? origin.stableCli : BIN_CLI;
  const nodeExe = origin?.stableNode && fs.existsSync(origin.stableNode) ? origin.stableNode : process.execPath;
  const cwd = origin?.stableRoot && fs.existsSync(origin.stableRoot) ? origin.stableRoot : REPO_ROOT;
  return new Promise((resolve,reject)=>{
    let logPath = '';
    let logFd = null;
    let stdio = 'ignore';
    try {
      logPath = path.join(
        os.tmpdir(),
        `codex-prism-reload-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.log`
      );
      logFd = fs.openSync(logPath, 'w', 0o600);
      stdio = ['ignore', logFd, logFd];
    } catch {
      logPath = '';
      logFd = null;
      stdio = 'ignore';
    }
    const readAndCleanupLog = () => {
      let tail = '';
      if (logPath) {
        try {
          if (fs.existsSync(logPath)) {
            const raw = fs.readFileSync(logPath, 'utf8').trim();
            tail = raw.length > 2048 ? raw.slice(-2048) : raw;
          }
        } catch {}
        try { fs.unlinkSync(logPath); } catch {}
      }
      return tail;
    };
    let child;
    try {
      child = spawnImpl(nodeExe, [cliPath, 'install', '--expect-version', version], {
        detached: true, stdio, cwd,
      });
    } catch (spawnErr) {
      if (logFd !== null) { try { fs.closeSync(logFd); } catch {} }
      readAndCleanupLog();
      reject(spawnErr);
      return;
    }
    if (logFd !== null) {
      try { fs.closeSync(logFd); } catch {}
      logFd = null;
    }
    const timer = setTimeout(()=>{
      const tail = readAndCleanupLog();
      reject(new DOMException(tail ? `Reload timeout: ${tail}` : 'Reload timeout','TimeoutError'));
    },timeoutMs);
    child.once('error',err=>{
      clearTimeout(timer);
      readAndCleanupLog();
      reject(err);
    });
    child.once('exit',(code, signal)=>{
      clearTimeout(timer);
      const tail = readAndCleanupLog();
      if (code===0) resolve();
      else {
        const reason = signal ? `signal ${signal}` : `exit code ${code}`;
        const detail = tail ? `Reload failed (${reason}): ${tail}` : `Reload failed (${reason})`;
        const err = new Error(detail);
        err.exitCode = code;
        err.signal = signal || null;
        err.detail = detail;
        reject(err);
      }
    });
  });
}

function xmlEscape(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function shQuote(str) {
  return `'${String(str).replaceAll("'", "'\\''")}'`;
}

export function getLaunchAgentPath(homeDir = os.homedir()) {
  return path.join(path.resolve(homeDir), 'Library', 'LaunchAgents', `${TASK_NAME}.plist`);
}

export function getLauncherAppPath(homeDir = os.homedir()) {
  return path.join(path.resolve(homeDir), 'Applications', 'Codex (Prism).app');
}

export function buildLaunchAgentPlist({ nodeExe, cliPath, dataRoot, logFile }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xmlEscape(TASK_NAME)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(nodeExe)}</string>
    <string>${xmlEscape(cliPath)}</string>
    <string>daemon</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xmlEscape(dataRoot)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>ProcessType</key>
  <string>Background</string>
  <key>StandardOutPath</key>
  <string>${xmlEscape(logFile)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(logFile)}</string>
</dict>
</plist>
`;
}

export function buildLauncherScript({ nodeExe, cliPath, interactive = false }) {
  const nodeQ = shQuote(nodeExe);
  const cliQ = shQuote(cliPath);
  if (!interactive) {
    return `#!/bin/bash
set -euo pipefail
exec ${nodeQ} ${cliQ} launch "$@"
`;
  }
  return `#!/bin/bash
set -euo pipefail
OUT="$(${nodeQ} ${cliQ} launch 2>&1 || true)"
if printf '%s' "$OUT" | /usr/bin/grep -q '"bareCodexRunning": true'; then
  if /usr/bin/osascript -e 'display dialog "ChatGPT / Codex 当前正在普通模式下运行。是否重启并启用 Codex Prism？" buttons {"取消", "重启并启用"} default button "重启并启用" with title "Codex Prism"' >/dev/null 2>&1; then
    exec ${nodeQ} ${cliQ} launch --restart >/dev/null 2>&1
  fi
elif printf '%s' "$OUT" | /usr/bin/grep -q '"stuckStartup": true'; then
  if /usr/bin/osascript -e 'display dialog "启动超时。强制退出可能丢失未保存内容，是否继续？" buttons {"取消", "强制退出并重启"} default button "取消" with title "Codex Prism"' >/dev/null 2>&1; then
    exec ${nodeQ} ${cliQ} launch --restart --force-stuck >/dev/null 2>&1
  fi
fi
`;
}

export function buildOfficialFallbackScript(bundlePath) {
  return `#!/bin/bash
# Launch unmodified official ChatGPT / Codex without Codex Prism
exec /usr/bin/open -na ${shQuote(bundlePath)}
`;
}

function readAppBundleId(appPath) {
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  if (!fs.existsSync(plistPath)) return '';
  try {
    const raw = execFileSync(PLUTIL, ['-convert', 'json', '-o', '-', plistPath], {
      encoding: 'utf8',
      timeout: 5000,
    });
    return String(JSON.parse(raw)?.CFBundleIdentifier || '');
  } catch {
    return '';
  }
}

function isOwnedLauncherApp(appPath) {
  return fs.lstatSync(appPath, { throwIfNoEntry: false })?.isDirectory() &&
    readAppBundleId(appPath) === LAUNCHER_BUNDLE_ID;
}

export function removeOwnedLauncher(appPath) {
  if (!isOwnedLauncherApp(appPath)) return false;
  fs.rmSync(appPath, { recursive: true });
  return true;
}

export function createLauncherAppBundle({ appPath, nodeExe, cliPath, codexBundlePath, sign = true }) {
  const parentDir = path.dirname(appPath);
  fs.mkdirSync(parentDir, { recursive: true, mode: 0o755 });

  let keepBackup = false;
  const stageDir = fs.mkdtempSync(path.join(parentDir, '.codex-prism-stage-'));
  const stageApp = path.join(stageDir, path.basename(appPath));
  try {
    const contentsDir = path.join(stageApp, 'Contents');
    const macosDir = path.join(contentsDir, 'MacOS');
    const resourcesDir = path.join(contentsDir, 'Resources');
    fs.mkdirSync(macosDir, { recursive: true, mode: 0o755 });
    fs.mkdirSync(resourcesDir, { recursive: true, mode: 0o755 });

    let iconFile = '';
    const sourceIcon = codexBundlePath ? path.join(codexBundlePath, 'Contents', 'Resources', 'electron.icns') : '';
    if (sourceIcon && fs.existsSync(sourceIcon)) {
      fs.copyFileSync(sourceIcon, path.join(resourcesDir, 'app.icns'));
      iconFile = 'app.icns';
    }

    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Codex (Prism)</string>
  <key>CFBundleDisplayName</key>
  <string>Codex (Prism)</string>
  <key>CFBundleIdentifier</key>
  <string>${LAUNCHER_BUNDLE_ID}</string>
  <key>CFBundleVersion</key>
  <string>${BASE_VERSION}</string>
  <key>CFBundleShortVersionString</key>
  <string>${BASE_VERSION}</string>
  <key>CFBundleExecutable</key>
  <string>CodexPrismLauncher</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSUIElement</key>
  <true/>
${iconFile ? `  <key>CFBundleIconFile</key>\n  <string>${iconFile}</string>\n` : ''}</dict>
</plist>
`;
    fs.writeFileSync(path.join(contentsDir, 'Info.plist'), plist, 'utf8');
    const execFile = path.join(macosDir, 'CodexPrismLauncher');
    fs.writeFileSync(execFile, buildLauncherScript({ nodeExe, cliPath, interactive: true }), { mode: 0o755 });
    fs.chmodSync(execFile, 0o755);

    let signed = false;
    if (sign && fs.existsSync(CODESIGN)) {
      try {
        execFileSync(CODESIGN, ['--force', '--sign', '-', stageApp], { stdio: 'ignore', timeout: 10000 });
        signed = true;
      } catch {}
    }

    const backupApp = path.join(stageDir, 'previous.app');
    const hadExisting = fs.lstatSync(appPath, { throwIfNoEntry: false });
    if (hadExisting && !isOwnedLauncherApp(appPath)) {
      throw new Error(`Refusing to overwrite unrelated app at ${appPath}.`);
    }
    if (hadExisting) fs.renameSync(appPath, backupApp);
    try {
      fs.renameSync(stageApp, appPath);
    } catch (err) {
      if (hadExisting) {
        keepBackup = true;
        try {
          if (fs.lstatSync(appPath, { throwIfNoEntry: false })) throw Error('Destination occupied');
          fs.renameSync(backupApp, appPath);
          keepBackup = false;
        } catch (cause) {
          throw new Error('Launcher restore failed. Previous application retained at ' + backupApp, { cause });
        }
      }
      throw err;
    }

    return { appPath, signed };
  } finally {
    if (!keepBackup) fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

function getGuiDomain() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : 501;
  return `gui/${uid}`;
}

export function installEntrypoints(homeDir = os.homedir()) {
  const paths = ensureDataDirs(homeDir);
  const pkg = probeCodexPackageSync({ force: true, homeDir });
  if (!pkg?.ok) {
    throw new Error(`OpenAI Codex app (${CODEX_BUNDLE_ID}) unavailable: ${pkg?.error || 'not found'}`);
  }

  const origin = detectInstallOrigin(REPO_ROOT);
  const nodeExe = origin.kind === 'homebrew' && fs.existsSync(origin.stableNode) ? origin.stableNode : process.execPath;
  let cliPath = origin.kind === 'homebrew' && fs.existsSync(origin.stableCli) ? origin.stableCli : BIN_CLI;
  let managedRoot = '';
  let managedCopied = false;

  // Standard ZIP installs self-host into ~/.codex-prism/update/versions/vX.Y.Z/
  // so users can safely delete the unzipped download folder and receive unified in-app updates.
  if (origin.kind === 'archive') {
    try {
      const managed = ensureManagedArchiveInstall({ sourceRoot: REPO_ROOT, homeDir });
      cliPath = managed.managedCli;
      managedRoot = managed.managedRoot;
      managedCopied = Boolean(managed.copied);
    } catch (err) {
      appendLog(`Managed archive install warning: ${err?.message || err}`, homeDir);
    }
  }

  // Shell launcher & unmodified official fallback script
  atomicWriteFileSync(paths.launcherSh, buildLauncherScript({ nodeExe, cliPath, interactive: false }));
  fs.chmodSync(paths.launcherSh, 0o700);
  atomicWriteFileSync(paths.officialSh, buildOfficialFallbackScript(pkg.bundlePath));
  fs.chmodSync(paths.officialSh, 0o700);

  // macOS native .app launcher under ~/Applications/Codex (Prism).app
  const launcherAppPath = getLauncherAppPath(homeDir);
  let launcherAppCreated = false;
  let launcherAppSigned = false;
  try {
    const res = createLauncherAppBundle({
      appPath: launcherAppPath,
      nodeExe,
      cliPath,
      codexBundlePath: pkg.bundlePath,
    });
    launcherAppCreated = true;
    launcherAppSigned = Boolean(res?.signed);
  } catch (err) {
    appendLog(`Launcher app creation warning: ${err?.message || err}`, homeDir);
  }

  // Register user-level LaunchAgent
  const plistPath = getLaunchAgentPath(homeDir);
  const plistContent = buildLaunchAgentPlist({
    nodeExe,
    cliPath,
    dataRoot: paths.root,
    logFile: paths.logFile,
  });
  atomicWriteFileSync(plistPath, plistContent);

  let launchAgentLoaded = false;
  const domain = getGuiDomain();
  try {
    execFileSync(LAUNCHCTL, ['bootout', `${domain}/${TASK_NAME}`], { stdio: 'ignore', timeout: 5000 });
  } catch {}
  try {
    execFileSync(LAUNCHCTL, ['bootstrap', domain, plistPath], { stdio: 'ignore', timeout: 5000 });
    launchAgentLoaded = true;
  } catch (err) {
    appendLog(`LaunchAgent bootstrap warning: ${err?.message || err}`, homeDir);
  }

  return {
    launcherSh: paths.launcherSh,
    officialSh: paths.officialSh,
    launcherAppPath: launcherAppCreated ? launcherAppPath : '',
    launcherAppSigned,
    launchAgentPath: plistPath,
    scheduledTask: TASK_NAME,
    launchAgentLoaded,
    autostartRegistered: launchAgentLoaded || fs.existsSync(plistPath),
    installKind: origin.kind,
    managedRoot,
    managedCopied,
    packageFamily: pkg.packageFamily,
    codexVersion: pkg.version,
    codexBundlePath: pkg.bundlePath,
  };
}

export function uninstallEntrypoints({ purge = false } = {}, homeDir = os.homedir()) {
  const paths = getPaths(homeDir);
  const plistPath = getLaunchAgentPath(homeDir);
  const launcherAppPath = getLauncherAppPath(homeDir);
  const removed = [];

  try {
    execFileSync(LAUNCHCTL, ['bootout', `${getGuiDomain()}/${TASK_NAME}`], { stdio: 'ignore', timeout: 5000 });
    removed.push(`LaunchAgent:${TASK_NAME}`);
  } catch {}

  if (fs.existsSync(plistPath)) {
    try {
      fs.unlinkSync(plistPath);
      removed.push(plistPath);
    } catch {}
  }

  if (removeOwnedLauncher(launcherAppPath)) removed.push(launcherAppPath);

  const runtimeFiles = [
    paths.launcherSh,
    paths.officialSh,
    paths.portHintFile,
    paths.stateFile,
    paths.pidFile,
    paths.wakeFile,
    paths.stopFlagFile,
    paths.logFile,
  ];
  for (const f of runtimeFiles) {
    if (fs.existsSync(f)) {
      try {
        fs.unlinkSync(f);
        removed.push(f);
      } catch {}
    }
  }

  if (purge && fs.existsSync(paths.root)) {
    fs.rmSync(paths.root, { recursive: true, force: true });
    removed.push(paths.root);
  }

  return { removed, purged: Boolean(purge), taskName: TASK_NAME, launchAgentPath: plistPath, launcherAppPath };
}

export function startDaemonDetached(homeDir = os.homedir()) {
  ensureDataDirs(homeDir);
  const {pid:existingPid,issue} = daemonStatus(homeDir);
  if (!existingPid && issue) throw Error(`Cannot start Prism (${issue}). Inspect ${getPaths(homeDir).lockDir}.`);
  if (existingPid) {
    atomicWriteFileSync(getPaths(homeDir).wakeFile,Date.now()+'\n');
    return;
  }
  const plistPath = getLaunchAgentPath(homeDir);
  const domain = getGuiDomain();
  if (fs.existsSync(plistPath)) {
    try {
      execFileSync(LAUNCHCTL, ['kickstart', `${domain}/${TASK_NAME}`], { stdio: 'ignore', timeout: 5000 });
      return;
    } catch {}
  }
  let daemonCli = BIN_CLI;
  const origin = detectInstallOrigin(REPO_ROOT);
  if (origin.kind === 'archive') {
    const activeCli = readVersionPointer(homeDir).active?.cliPath;
    if (activeCli && fs.existsSync(activeCli)) daemonCli = activeCli;
  }
  const child = spawn(process.execPath, [daemonCli, 'daemon'], {
    detached: true,
    stdio: 'ignore',
    cwd: getPaths(homeDir).root,
  });
  child.unref();
}

export async function launchCodexAndEnsureDaemon(homeDir = os.homedir(), { restart = false, forceStuck = false, port = 0 } = {}) {
  startDaemonDetached(homeDir);
  const wake = () => {
    try {
      atomicWriteFileSync(getPaths(homeDir).wakeFile, Date.now() + '\n');
    } catch {}
  };
  const launchRes = await launchCodexWithCdp({ homeDir, restart, forceStuck, port, onLaunched: wake });
  startDaemonDetached(homeDir);
  return launchRes;
}

export function getScheduledTaskStatus(homeDir = os.homedir()) {
  const plistPath = getLaunchAgentPath(homeDir);
  const exists = fs.existsSync(plistPath);
  let loaded = false;
  let state = 'not-loaded';
  if (exists) {
    try {
      const out = execFileSync(LAUNCHCTL, ['print', `${getGuiDomain()}/${TASK_NAME}`], {
        encoding: 'utf8',
        timeout: 4000,
      });
      loaded = true;
      const m = out.match(/state\s*=\s*([^\n]+)/);
      state = m ? m[1].trim() : 'loaded';
    } catch {}
  }
  return { exists, loaded, state, plistPath, autostartEnabled: exists };
}

export function isInstalled(homeDir = os.homedir()) {
  const paths = getPaths(homeDir);
  return fs.existsSync(getLaunchAgentPath(homeDir)) || fs.existsSync(paths.launcherSh);
}
