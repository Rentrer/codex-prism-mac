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
const bundleCache = new Map(); // cacheKey -> { file, mtimeMs, size, info }

// The daemon must keep handling stop requests while macOS utilities run.
// Synchronous callers (launch and install) share the same parsers and checks.
function outputSync(command, args, timeout = 5000) {
  try { return execFileSync(command, args, {encoding:'utf8', timeout, stdio:['ignore','pipe','ignore']}); }
  catch { return ''; }
}

async function output(command, args, signal, timeout = 5000) {
  if (signal?.aborted) return '';
  try { return (await execFileAsync(command, args, {encoding:'utf8', timeout, signal})).stdout; }
  catch { return ''; }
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

const spotlightArgs = ['kMDItemCFBundleIdentifier == "' + CODEX_BUNDLE_ID + '"'];
const plistArgs = file => ['-convert','json','-o','-',file];
function* bundleFiles(candidates) {
  for (const bundlePath of candidates) {
    if (!bundlePath) continue;
    const file = path.join(bundlePath, 'Contents', 'Info.plist');
    if (fs.existsSync(file)) yield {bundlePath, file};
  }
}

const spotlightPaths = output => output.split('\n').map(line => line.trim());
const missingBundle = () => ({ok:false,error:'Could not find official ChatGPT/Codex app (com.openai.codex).'});

function describeBundle(bundlePath, raw) {
  if (!raw) return null;
  let info;
  try { info = JSON.parse(raw); } catch { return null; }
  if (info?.CFBundleIdentifier !== CODEX_BUNDLE_ID || !info.CFBundleExecutable) return null;
  const executablePath = path.join(bundlePath, 'Contents', 'MacOS', info.CFBundleExecutable);
  if (!fs.existsSync(executablePath)) return null;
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

function bundleCacheKey(homeDir) {
  return `${path.resolve(homeDir)}|${process.env.CODEX_APP_BUNDLE || ''}`;
}

function readCachedBundle(homeDir) {
  const hit = bundleCache.get(bundleCacheKey(homeDir));
  if (!hit) return null;
  try {
    const st = fs.statSync(hit.file);
    if (st.mtimeMs === hit.mtimeMs && st.size === hit.size && fs.existsSync(hit.info.executablePath)) {
      return hit.info;
    }
  } catch {}
  bundleCache.delete(bundleCacheKey(homeDir));
  return null;
}

function storeCachedBundle(homeDir, file, info) {
  if (!info?.ok || !file) return info;
  try {
    const st = fs.statSync(file);
    bundleCache.set(bundleCacheKey(homeDir), { file, mtimeMs: st.mtimeMs, size: st.size, info });
  } catch {}
  return info;
}

export function discoverCodexBundleSync(homeDir = os.homedir()) {
  const cached = readCachedBundle(homeDir);
  if (cached) return cached;
  function find(candidates) {
    for (const {bundlePath, file} of bundleFiles(candidates)) {
      const found = describeBundle(bundlePath, outputSync(PLUTIL, plistArgs(file)));
      if (found) return storeCachedBundle(homeDir, file, found);
    }
  }
  return find(candidateAppBundles(homeDir)) ||
    find(spotlightPaths(outputSync(MDFIND, spotlightArgs))) || missingBundle();
}

async function discoverCodexBundle(homeDir, signal) {
  const cached = readCachedBundle(homeDir);
  if (cached) return cached;
  async function find(candidates) {
    for (const {bundlePath, file} of bundleFiles(candidates)) {
      if (signal?.aborted) break;
      const found = describeBundle(bundlePath, await output(PLUTIL, plistArgs(file), signal));
      if (found) return storeCachedBundle(homeDir, file, found);
    }
  }
  return await find(candidateAppBundles(homeDir)) ||
    await find(spotlightPaths(await output(MDFIND, spotlightArgs, signal))) || missingBundle();
}

const psArgs = ['-axo', 'pid=,command='];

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

const listenArgs = pids => ['-nP', '-a', '-p', pids.join(','), '-iTCP', '-sTCP:LISTEN', '-Fn'];

function listeningPorts(out) {
  const ports = [];
  for (const line of String(out || '').split(/\r?\n/)) {
    const m = line.match(/^n(?:127\.0\.0\.1|localhost|\[::1\]|\*):(\d+)$/);
    if (m) {
      const port = Number.parseInt(m[1], 10);
      if (port >= 1024 && port <= 65535 && !ports.includes(port)) ports.push(port);
    }
  }
  return ports;
}

async function verifyPortOwnerAsync(port, bundle, signal, preFetchedRows = null) {
  if (signal?.aborted || !bundle?.ok) return false;
  try {
    const { stdout } = await execFileAsync(
      LSOF_BIN,
      ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'],
      { encoding: 'utf8', timeout: 4000, signal }
    );
    const pids = String(stdout || '')
      .split(/\r?\n/)
      .filter((line) => line.startsWith('p'))
      .map((line) => Number.parseInt(line.slice(1), 10))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (!pids.length) return false;

    const matchRows = (rows) => {
      const byPid = new Map(rows.map((r) => [r.pid, r.command]));
      return pids.some((pid) => {
        const cmd = byPid.get(pid) || '';
        return cmd === bundle.executablePath || cmd.startsWith(`${bundle.executablePath} `) || cmd.startsWith(`${bundle.bundlePath}/`);
      });
    };
    if (Array.isArray(preFetchedRows) && matchRows(preFetchedRows)) return true;
    return matchRows(parseProcessTable(await output(PS_BIN, psArgs, signal)));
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

function packageInfo(bundle, mains, ports) {
  if (!bundle.ok) return bundle;
  const pids = mains.map(m => m.pid);
  const cmdPorts = mains.map(m => extractRemoteDebugPortFromCommand(m.command)).filter(Boolean);
  const verifiedListeningPorts = listeningPorts(ports);
  const cdpPorts = [...new Set([...cmdPorts, ...verifiedListeningPorts])];
  return {
    ...bundle,
    packageFamily: bundle.bundleId,
    installLocation: bundle.bundlePath,
    running: mains.length > 0,
    pids,
    mainPids: pids,
    cdpPorts,
    bareCodexRunning: mains.length > 0 && cdpPorts.length === 0,
  };
}

function cacheProbe(info) {
  cachedProbe = info;
  cachedProbeAt = Date.now();
  return info;
}

export function probeCodexPackageSync({ force = false, homeDir = os.homedir() } = {}) {
  if (!force && cachedProbe && Date.now() - cachedProbeAt < 30000) return cachedProbe;
  const bundle = discoverCodexBundleSync(homeDir);
  if (!bundle.ok) return cacheProbe(bundle);
  const mains = findCodexMainProcesses(parseProcessTable(outputSync(PS_BIN,psArgs)),bundle);
  const ports = mains.length ? outputSync(LSOF_BIN,listenArgs(mains.map(m=>m.pid)),4000) : '';
  return cacheProbe(packageInfo(bundle,mains,ports));
}

export async function probeCodexPackage({ force = false, homeDir = os.homedir(), signal } = {}) {
  if (!force && cachedProbe && Date.now() - cachedProbeAt < 30000) return cachedProbe;
  const bundle = await discoverCodexBundle(homeDir,signal);
  const rows = bundle.ok ? parseProcessTable(await output(PS_BIN,psArgs,signal)) : [];
  const mains = findCodexMainProcesses(rows,bundle);
  const ports = mains.length ? await output(LSOF_BIN,listenArgs(mains.map(m=>m.pid)),signal,4000) : '';
  if (signal?.aborted) return null;
  return cacheProbe(packageInfo(bundle,mains,ports));
}

export async function verifyLoopbackEndpoint(port, expectedWsPath = '', {
  verifyProcessOwner = false, homeDir = os.homedir(), signal, bundle = null, processRows = null, ownerVerified = false,
} = {}) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(1500)]) : AbortSignal.timeout(1500),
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
    if (verifyProcessOwner && !ownerVerified) {
      const resolvedBundle = bundle?.ok ? bundle : await discoverCodexBundle(homeDir, signal);
      const owned = await verifyPortOwnerAsync(port, resolvedBundle, signal, processRows);
      if (!owned) return null;
    }
    return { port: Number(port), wsPath: wsUrl.pathname, browser: String(info?.Browser || '') };
  } catch {
    return null;
  }
}

export async function discoverActiveCodexEndpoint({ verifyProcessOwner = false, homeDir = os.homedir(), signal } = {}) {
  const candidates = [];
  const seen = new Set();
  const push = (port, wsPath = '', source = '', ownerVerified = false) => {
    if (!Number.isInteger(port) || port < 1 || port > 65535 || seen.has(port)) return;
    seen.add(port);
    candidates.push({ port, wsPath, source, ownerVerified });
  };

  // 1. Live listening / CLI debug ports on running official Codex process
  const bundle = await discoverCodexBundle(homeDir, signal);
  if (signal?.aborted) return null;
  const rows = bundle.ok ? parseProcessTable(await output(PS_BIN, psArgs, signal)) : [];
  if (signal?.aborted) return null;
  const mains = findCodexMainProcesses(rows, bundle);
  const rawPorts = mains.length ? await output(LSOF_BIN, listenArgs(mains.map(m => m.pid)), signal, 4000) : '';
  if (signal?.aborted) return null;
  const ownedPorts = new Set(listeningPorts(rawPorts));
  const pkg = cacheProbe(packageInfo(bundle, mains, rawPorts));
  if (pkg?.ok && Array.isArray(pkg.cdpPorts)) {
    for (const p of pkg.cdpPorts) push(p, '', 'process', ownedPorts.has(p));
  }

  // 2. Recorded managed port from previous launch
  const managed = readManagedPort(homeDir);
  if (managed) push(managed, '', 'managed', ownedPorts.has(managed));

  // 3. Chromium DevToolsActivePort file in Codex user data dir
  const fast = findPortFileFast(homeDir);
  const details = fast ? readPortFileDetails(fast.portFile) : null;
  if (details) push(details.port, details.wsPath, 'port-file', ownedPorts.has(details.port));

  // 4. Default macOS port fallback
  push(DEFAULT_CDP_PORT, '', 'default', ownedPorts.has(DEFAULT_CDP_PORT));

  for (const cand of candidates) {
    if (signal?.aborted) return null;
    const verified = await verifyLoopbackEndpoint(cand.port, cand.wsPath, {
      verifyProcessOwner, homeDir, signal, bundle, processRows: rows, ownerVerified: cand.ownerVerified,
    });
    if (verified) {
      return {
        reachable: true,
        port: verified.port,
        wsPath: verified.wsPath,
        browser: verified.browser,
        source: cand.source,
        portFile: fast?.portFile || '',
        packageFamily: CODEX_BUNDLE_ID,
        pkg,
      };
    }
  }

  return {
    reachable: false,
    bareCodexRunning: Boolean(pkg?.bareCodexRunning),
    port: 0,
    wsPath: '',
    portFile: fast?.portFile || '',
    packageFamily: CODEX_BUNDLE_ID,
    pkg,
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

export async function launchCodexWithCdp({ port = 0, restart = false, forceStuck = false, homeDir = os.homedir(), onLaunched = null } = {}) {
  const pkg = probeCodexPackageSync({ force: true, homeDir });
  if (!pkg?.ok) {
    return { ok: false, error: pkg?.error || 'Codex app not found' };
  }

  let active = null;
  if (pkg.cdpPorts.length > 0) {
    for (const p of pkg.cdpPorts) {
      const ep = await verifyLoopbackEndpoint(p, '', { verifyProcessOwner: true, homeDir, bundle: pkg });
      if (ep) {
        active = { reachable: true, port: ep.port };
        break;
      }
    }
  }
  if (active?.reachable) {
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
  try { onLaunched?.(targetPort); } catch {}

  // Wait up to 15s for the CDP endpoint to come online (fast 50ms loopback check,
  // then verify process ownership once the socket responds).
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const fastEp = await verifyLoopbackEndpoint(targetPort, '', { verifyProcessOwner: false, homeDir });
    if (fastEp) {
      const ep = await verifyLoopbackEndpoint(targetPort, fastEp.wsPath, { verifyProcessOwner: true, homeDir, bundle: pkg });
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
    await new Promise((r) => setTimeout(r, 50));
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
