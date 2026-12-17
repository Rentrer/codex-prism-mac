/**
 * Codex Prism (macOS) — Dynamic OpenAI Codex App & Loopback CDP Endpoint Discovery
 * Automatically adapts across ChatGPT / Codex macOS updates without modifying official app files.
 * Licensed under GPL-3.0-only (Ported from XiGuaOhh/codex-prism & RMvdesi/obsidian-prism)
 */
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { atomicWriteFileSync, ensureDataDirs, getPaths } from '../config/store.mjs';

const execFileAsync = promisify(execFile);

export const CODEX_BUNDLE_ID = 'com.openai.codex';
export const DEFAULT_CDP_PORT = 9341;

const PLUTIL = '/usr/bin/plutil';
const MDFIND = '/usr/bin/mdfind';
const OPEN_BIN = '/usr/bin/open';
const OSASCRIPT = '/usr/bin/osascript';
const PS_BIN = '/bin/ps';
const LSOF_BIN = '/usr/sbin/lsof';

let cachedProbe = null;
let cachedProbeAt = 0;

function readPlistJsonSync(plistPath) {
  try {
    if (!fs.existsSync(plistPath)) return null;
    const raw = execFileSync(PLUTIL, ['-convert', 'json', '-o', '-', plistPath], {
      encoding: 'utf8',
      timeout: 5000,
    });
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function candidateAppBundles(homeDir = os.homedir()) {
  const list = [];
  if (process.env.CODEX_APP_BUNDLE) list.push(process.env.CODEX_APP_BUNDLE);
  list.push(
    '/Applications/ChatGPT.app',
    path.join(homeDir, 'Applications', 'ChatGPT.app'),
    '/Applications/Codex.app',
    path.join(homeDir, 'Applications', 'Codex.app')
  );
  return list;
}

export function discoverCodexBundleSync(homeDir = os.homedir()) {
  for (const bundlePath of candidateAppBundles(homeDir)) {
    const plistPath = path.join(bundlePath, 'Contents', 'Info.plist');
    const info = readPlistJsonSync(plistPath);
    if (info?.CFBundleIdentifier === CODEX_BUNDLE_ID && info?.CFBundleExecutable) {
      const executablePath = path.join(bundlePath, 'Contents', 'MacOS', info.CFBundleExecutable);
      if (fs.existsSync(executablePath)) {
        return {
          ok: true,
          bundlePath,
          executablePath,
          bundleId: info.CFBundleIdentifier,
          displayName: info.CFBundleDisplayName || info.CFBundleName || 'ChatGPT',
          version: String(info.CFBundleShortVersionString || ''),
          build: String(info.CFBundleVersion || ''),
          chromiumVersion: String(info.ChromiumBaseVersion || ''),
        };
      }
    }
  }

  try {
    const out = execFileSync(MDFIND, [`kMDItemCFBundleIdentifier == "${CODEX_BUNDLE_ID}"`], {
      encoding: 'utf8',
      timeout: 5000,
    });
    for (const line of String(out || '').split(/\r?\n/)) {
      const bundlePath = line.trim();
      if (!bundlePath) continue;
      const plistPath = path.join(bundlePath, 'Contents', 'Info.plist');
      const info = readPlistJsonSync(plistPath);
      if (info?.CFBundleIdentifier === CODEX_BUNDLE_ID && info?.CFBundleExecutable) {
        const executablePath = path.join(bundlePath, 'Contents', 'MacOS', info.CFBundleExecutable);
        if (fs.existsSync(executablePath)) {
          return {
            ok: true,
            bundlePath,
            executablePath,
            bundleId: info.CFBundleIdentifier,
            displayName: info.CFBundleDisplayName || info.CFBundleName || 'ChatGPT',
            version: String(info.CFBundleShortVersionString || ''),
            build: String(info.CFBundleVersion || ''),
            chromiumVersion: String(info.ChromiumBaseVersion || ''),
          };
        }
      }
    }
  } catch {}

  return { ok: false, error: 'Could not find official ChatGPT/Codex app (com.openai.codex).' };
}

function listProcessTableSync() {
  try {
    const out = execFileSync(PS_BIN, ['-axo', 'pid=,command='], {
      encoding: 'utf8',
      timeout: 5000,
    });
    return parseProcessTable(out);
  } catch {
    return [];
  }
}

async function listProcessTableAsync() {
  try {
    const { stdout } = await execFileAsync(PS_BIN, ['-axo', 'pid=,command='], {
      encoding: 'utf8',
      timeout: 5000,
    });
    return parseProcessTable(stdout);
  } catch {
    return [];
  }
}

export function parseProcessTable(raw) {
  const rows = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s+(.+)$/);
    if (!m) continue;
    rows.push({ pid: Number.parseInt(m[1], 10), command: m[2] });
  }
  return rows;
}

export function extractRemoteDebugPortFromCommand(command) {
  const m = String(command || '').match(/--remote-debugging-port=(\d{1,5})\b/);
  if (!m) return 0;
  const port = Number.parseInt(m[1], 10);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 0;
}

function findCodexMainProcesses(rows, bundle) {
  if (!bundle?.ok || !bundle.executablePath) return [];
  return rows.filter(
    (r) =>
      (r.command === bundle.executablePath || r.command.startsWith(`${bundle.executablePath} `)) &&
      !r.command.includes('--type=')
  );
}

function findListeningPortsForPidsSync(pids) {
  const ports = [];
  if (!pids.length) return ports;
  try {
    const out = execFileSync(
      LSOF_BIN,
      ['-nP', '-a', '-p', pids.join(','), '-iTCP', '-sTCP:LISTEN', '-Fn'],
      { encoding: 'utf8', timeout: 4000 }
    );
    for (const line of String(out || '').split(/\r?\n/)) {
      const m = line.match(/^n(?:127\.0\.0\.1|localhost|\[::1\]|\*):(\d+)$/);
      if (m) {
        const port = Number.parseInt(m[1], 10);
        if (port >= 1024 && port <= 65535 && !ports.includes(port)) ports.push(port);
      }
    }
  } catch {}
  return ports;
}

async function verifyPortOwnerAsync(port, bundle) {
  if (!bundle?.ok) return false;
  try {
    const { stdout } = await execFileAsync(
      LSOF_BIN,
      ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'],
      { encoding: 'utf8', timeout: 4000 }
    );
    const pids = String(stdout || '')
      .split(/\r?\n/)
      .filter((line) => line.startsWith('p'))
      .map((line) => Number.parseInt(line.slice(1), 10))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (!pids.length) return false;

    const rows = await listProcessTableAsync();
    const byPid = new Map(rows.map((r) => [r.pid, r.command]));
    return pids.some((pid) => {
      const cmd = byPid.get(pid) || '';
      return cmd === bundle.executablePath || cmd.startsWith(`${bundle.executablePath} `) || cmd.startsWith(`${bundle.bundlePath}/`);
    });
  } catch {
    return false;
  }
}

export function findPortFileFast(homeDir = os.homedir()) {
  const candidates = [
    path.join(homeDir, 'Library', 'Application Support', 'Codex', 'DevToolsActivePort'),
    path.join(homeDir, 'Library', 'Application Support', 'Codex', 'web', 'Codex', 'DevToolsActivePort'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { portFile: candidate, packageFamily: CODEX_BUNDLE_ID };
    }
  }
  return null;
}

export function readPortFileDetails(portFile) {
  try {
    if (!portFile || !fs.existsSync(portFile)) return null;
    const st = fs.statSync(portFile);
    if (!st.isFile() || st.size > 4096) return null;
    const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
    if (lines.length < 2) return null;
    const port = Number.parseInt(lines[0], 10);
    const wsPath = String(lines[1] || '').trim();
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !wsPath.startsWith('/devtools/browser/')) {
      return null;
    }
    return { port, wsPath };
  } catch {
    return null;
  }
}

export function readManagedPort(homeDir = os.homedir()) {
  try {
    const { portHintFile } = getPaths(homeDir);
    if (!fs.existsSync(portHintFile)) return 0;
    const n = Number.parseInt(fs.readFileSync(portHintFile, 'utf8').trim(), 10);
    return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 0;
  } catch {
    return 0;
  }
}

export function writeManagedPort(port, homeDir = os.homedir()) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return;
  const { portHintFile } = ensureDataDirs(homeDir);
  atomicWriteFileSync(portHintFile, `${port}\n`);
}

export function probeCodexPackageSync({ force = false, homeDir = os.homedir() } = {}) {
  if (!force && cachedProbe && Date.now() - cachedProbeAt < 30000) {
    return cachedProbe;
  }
  const bundle = discoverCodexBundleSync(homeDir);
  if (!bundle.ok) {
    cachedProbe = bundle;
    cachedProbeAt = Date.now();
    return bundle;
  }
  const rows = listProcessTableSync();
  const mains = findCodexMainProcesses(rows, bundle);
  const pids = mains.map((m) => m.pid);
  const cmdPorts = mains.map((m) => extractRemoteDebugPortFromCommand(m.command)).filter(Boolean);
  const listenPorts = findListeningPortsForPidsSync(pids);
  const cdpPorts = [...new Set([...cmdPorts, ...listenPorts])];
  const info = {
    ...bundle,
    packageFamily: bundle.bundleId,
    installLocation: bundle.bundlePath,
    running: mains.length > 0,
    pids,
    mainPids: pids,
    cdpPorts,
    bareCodexRunning: mains.length > 0 && cdpPorts.length === 0,
  };
  cachedProbe = info;
  cachedProbeAt = Date.now();
  return info;
}

export async function probeCodexPackage(opts = {}) {
  return probeCodexPackageSync(opts);
}

export async function verifyLoopbackEndpoint(port, expectedWsPath = '', { verifyProcessOwner = false, homeDir = os.homedir() } = {}) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const info = await res.json();
    const wsUrl = new URL(String(info?.webSocketDebuggerUrl || ''));
    if (
      wsUrl.protocol !== 'ws:' ||
      wsUrl.hostname !== '127.0.0.1' ||
      Number(wsUrl.port) !== Number(port) ||
      !wsUrl.pathname.startsWith('/devtools/browser/') ||
      (expectedWsPath && wsUrl.pathname !== expectedWsPath)
    ) {
      return null;
    }
    if (verifyProcessOwner) {
      const bundle = discoverCodexBundleSync(homeDir);
      const owned = await verifyPortOwnerAsync(port, bundle);
      if (!owned) return null;
    }
    return { port: Number(port), wsPath: wsUrl.pathname, browser: String(info?.Browser || '') };
  } catch {
    return null;
  }
}

export async function discoverActiveCodexEndpoint({ verifyProcessOwner = false, homeDir = os.homedir() } = {}) {
  const candidates = [];
  const seen = new Set();
  const push = (port, wsPath = '', source = '') => {
    if (!Number.isInteger(port) || port < 1 || port > 65535 || seen.has(port)) return;
    seen.add(port);
    candidates.push({ port, wsPath, source });
  };

  // 1. Live listening / CLI debug ports on running official Codex process
  const pkg = probeCodexPackageSync({ force: true, homeDir });
  if (pkg?.ok && Array.isArray(pkg.cdpPorts)) {
    for (const p of pkg.cdpPorts) push(p, '', 'process');
  }

  // 2. Recorded managed port from previous launch
  const managed = readManagedPort(homeDir);
  if (managed) push(managed, '', 'managed');

  // 3. Chromium DevToolsActivePort file in Codex user data dir
  const fast = findPortFileFast(homeDir);
  const details = fast ? readPortFileDetails(fast.portFile) : null;
  if (details) push(details.port, details.wsPath, 'port-file');

  // 4. Default macOS port fallback
  push(DEFAULT_CDP_PORT, '', 'default');

  for (const cand of candidates) {
    const verified = await verifyLoopbackEndpoint(cand.port, cand.wsPath, { verifyProcessOwner, homeDir });
    if (verified) {
      return {
        reachable: true,
        port: verified.port,
        wsPath: verified.wsPath,
        browser: verified.browser,
        source: cand.source,
        portFile: fast?.portFile || '',
        packageFamily: CODEX_BUNDLE_ID,
      };
    }
  }

  return {
    reachable: false,
    port: 0,
    wsPath: '',
    portFile: fast?.portFile || '',
    packageFamily: CODEX_BUNDLE_ID,
  };
}

export function findAvailablePort(preferred = DEFAULT_CDP_PORT) {
  const check = (port) =>
    new Promise((resolve) => {
      const server = net.createServer();
      server.unref();
      server.once('error', () => resolve(0));
      server.listen({ host: '127.0.0.1', port }, () => {
        const addr = server.address();
        const chosen = typeof addr === 'object' && addr ? addr.port : 0;
        server.close(() => resolve(chosen));
      });
    });

  return (async () => {
    for (let p = preferred; p < preferred + 40; p++) {
      const ok = await check(p);
      if (ok) return ok;
    }
    return check(0);
  })();
}

async function waitForCodexExit(timeoutMs, homeDir) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const cur = probeCodexPackageSync({ force: true, homeDir });
    if (!cur.running) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return !probeCodexPackageSync({ force: true, homeDir }).running;
}

function signalCodexMainPids(pkg, signal) {
  const pids = Array.isArray(pkg?.mainPids)
    ? pkg.mainPids
    : Array.isArray(pkg?.pids)
      ? pkg.pids
      : [];
  let sent = 0;
  for (const pid of pids) {
    if (!Number.isInteger(pid) || pid <= 1) continue;
    try {
      process.kill(pid, signal);
      sent += 1;
    } catch {}
  }
  return sent;
}

export async function quitCodexGracefully(timeoutMs = 10000, homeDir = os.homedir(), {
  forceFallback = false, initialPids, probe = probeCodexPackageSync, wait = waitForCodexExit,
  quit = () => execFileAsync(OSASCRIPT, ['-e', `tell application id "${CODEX_BUNDLE_ID}" to quit`], { timeout: 5000 }),
} = {}) {
  const pkg = probe({ force: true, homeDir });
  if (!pkg?.ok || !pkg.running) return { exited: true, wasRunning: false, method: 'none' };
  const original = new Set(initialPids ?? pkg.mainPids);
  if (!pkg.mainPids?.length || pkg.mainPids.some(pid => !original.has(pid))) {
    return { exited: false, wasRunning: true, method: 'changed' };
  }
  try {
    await quit();
  } catch {
    // A stuck startup modal on Codex 26.1212 can swallow AppleEvent quit; fall through to signals.
  }
  const gracefulWait = forceFallback ? Math.min(4000, timeoutMs) : timeoutMs;
  if (await wait(gracefulWait, homeDir)) {
    return { exited: true, wasRunning: true, method: 'applescript' };
  }
  if (!forceFallback) return { exited: false, wasRunning: true, method: 'timeout' };

  const curTerm = probe({ force: true, homeDir });
  if (!curTerm.running) return { exited: true, wasRunning: true, method: 'applescript' };
  signalCodexMainPids({mainPids: curTerm.mainPids.filter(pid => original.has(pid))}, 'SIGTERM');
  if (await wait(2500, homeDir)) {
    return { exited: true, wasRunning: true, method: 'sigterm' };
  }

  const curKill = probe({ force: true, homeDir });
  if (!curKill.running) return { exited: true, wasRunning: true, method: 'sigterm' };
  signalCodexMainPids({mainPids: curKill.mainPids.filter(pid => original.has(pid))}, 'SIGKILL');
  if (await wait(2000, homeDir)) {
    return { exited: true, wasRunning: true, method: 'sigkill' };
  }
  return { exited: false, wasRunning: true, method: 'timeout' };
}

export async function launchCodexWithCdp({ port = 0, restart = false, forceStuck = false, homeDir = os.homedir() } = {}) {
  const pkg = probeCodexPackageSync({ force: true, homeDir });
  if (!pkg?.ok) {
    return { ok: false, error: pkg?.error || 'Codex app not found' };
  }

  const active = pkg.cdpPorts.length > 0
    ? await discoverActiveCodexEndpoint({ verifyProcessOwner: true, homeDir })
    : { reachable: false };
  if (active.reachable) {
    try {
      execFileSync(OPEN_BIN, ['-a', pkg.bundlePath], { stdio: 'ignore', timeout: 5000 });
    } catch {}
    return {
      ok: true,
      alreadyDebuggable: true,
      port: active.port,
      bundlePath: pkg.bundlePath,
    };
  }

  if (pkg.running) {
    if (!restart) {
      return {
        ok: false,
        bareCodexRunning: true,
        bundlePath: pkg.bundlePath,
        message: 'ChatGPT/Codex is already running without a CDP debug port. Quit it first or run `npm run launch -- --restart`.',
      };
    }
    const quitRes = await quitCodexGracefully(10000, homeDir, {forceFallback:forceStuck, initialPids:pkg.mainPids});
    if (!quitRes.exited) {
      return {
        ok: false,
        bareCodexRunning: true,
        message: 'Timed out waiting for ChatGPT/Codex to quit cleanly. Please quit it manually and retry.',
      };
    }
  }

  const targetPort = port || (await findAvailablePort(readManagedPort(homeDir) || DEFAULT_CDP_PORT));
  if (!targetPort) {
    return { ok: false, error: 'Could not allocate a free loopback CDP port' };
  }

  writeManagedPort(targetPort, homeDir);
  execFileSync(
    OPEN_BIN,
    [
      '-na',
      pkg.bundlePath,
      '--args',
      '--remote-debugging-address=127.0.0.1',
      `--remote-debugging-port=${targetPort}`,
    ],
    { stdio: 'ignore', timeout: 10000 }
  );

  // Wait up to 15s for the CDP endpoint to come online (fast 100ms loopback check,
  // then verify process ownership once the socket responds).
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const fastEp = await verifyLoopbackEndpoint(targetPort, '', { verifyProcessOwner: false, homeDir });
    if (fastEp) {
      const ep = await verifyLoopbackEndpoint(targetPort, fastEp.wsPath, { verifyProcessOwner: true, homeDir });
      if (ep) {
        return {
          ok: true,
          launched: true,
          port: ep.port,
          wsPath: ep.wsPath,
          bundlePath: pkg.bundlePath,
        };
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  return {
    ok: false,
    launched: true,
    stuckStartup: true,
    port: targetPort,
    bundlePath: pkg.bundlePath,
    error: `Codex launched, but CDP port ${targetPort} did not respond within 15s (startup dialog may be stuck).`,
  };
}
