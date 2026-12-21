/* Codex Prism (macOS) · GPL-3.0-only · Persistent update state (~/.codex-prism/update/state.json) & cycle lock */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertNoSymlink, atomicWriteFileSync, ensureDataDirs, getPaths } from '../config/store.mjs';
import { PROJECT, validVersion } from './release.mjs';

export const UPDATE_STATE_SCHEMA = 1;

export const LIFECYCLE_STATES = Object.freeze([
  'idle',
  'checking',
  'available',
  'downloading',
  'paused',
  'downloaded',
  'verifying',
  'ready',
  'waiting-for-idle',
  'applying',
  'health-check',
  'succeeded',
  'failed',
  'rolled-back',
]);

export const LIFECYCLE_SET = new Set(LIFECYCLE_STATES);
export const ACTIVE_CYCLE_STATES = new Set(['checking', 'downloading', 'verifying', 'applying', 'health-check']);
export const MAX_HISTORY_ITEMS = 24;

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function ensureUpdateDirs(homeDir = os.homedir()) {
  const paths = ensureDataDirs(homeDir);
  for (const dir of [paths.updateDir, paths.updateDownloadsDir, paths.updateVersionsDir, paths.updateStagingDir, paths.updateBackupsDir]) {
    assertNoSymlink(dir);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  return paths;
}

export function buildFailureInfo(code, detail = '', extra = {}) {
  const cleanCode = String(code || 'failed');
  let category = 'failed';
  let actions = ['retry', 'view-logs', 'release-page'];

  if (['network', 'timeout', 'rate', 'denied'].includes(cleanCode)) {
    category = 'network';
    actions = ['retry', 'release-page', 'later'];
  } else if (cleanCode === 'dirty') {
    category = 'dirty';
    actions = ['open-repo', 'copy-status-cmd', 'cancel'];
  } else if (['startup', 'health-check', 'rolled-back', 'rollback'].includes(cleanCode)) {
    category = 'startup';
    actions = ['view-logs', 'report-issue', 'dismiss'];
  } else if (['signature', 'checksum', 'manifest'].includes(cleanCode)) {
    category = 'integrity';
    actions = ['redownload', 'release-page'];
  } else if (cleanCode === 'incompatible') {
    category = 'incompatible';
    actions = ['release-page', 'dismiss'];
  } else if (cleanCode === 'manual') {
    category = 'manual';
    actions = ['release-page', 'dismiss'];
  } else if (cleanCode === 'unpublished') {
    category = 'unpublished';
    actions = ['retry', 'release-page'];
  } else if (cleanCode === 'expired') {
    category = 'expired';
    actions = ['retry'];
  } else if (cleanCode === 'disk-space') {
    category = 'disk';
    actions = ['retry', 'dismiss'];
  }

  return {
    code: cleanCode,
    category,
    detail: String(detail || '').slice(0, 512),
    at: new Date().toISOString(),
    actions,
    ...(extra && typeof extra === 'object' ? extra : {}),
  };
}

export function createInitialUpdateState({
  currentVersion = '',
  currentBuild = 0,
  installKind = 'archive',
  rootPath = '',
  upgradeCommand = '',
} = {}) {
  return {
    schemaVersion: UPDATE_STATE_SCHEMA,
    lifecycle: 'idle',
    phase: 'idle',
    cycleId: '',
    ownerPid: 0,
    trigger: 'manual',
    current: {
      version: currentVersion,
      build: currentBuild,
      installKind,
      rootPath,
      upgradeCommand,
    },
    published: null,
    available: null,
    skippedVersion: '',
    releaseUrl: `https://github.com/${PROJECT}/releases`,
    target: null,
    download: null,
    staged: null,
    previous: null,
    health: null,
    error: null,
    taskContext: {
      busy: false,
      typing: false,
      windowCount: 0,
      deferredAutoCheck: false,
      waitingSince: 0,
      userConfirmedBusy: false,
    },
    offerExpiresAt: 0,
    snoozeUntil: 0,
    lastCheckedAt: 0,
    pendingHealthCheck: false,
    updatedAt: new Date().toISOString(),
    history: [],
  };
}

export function normalizeUpdateState(raw, defaults = {}) {
  const base = createInitialUpdateState(defaults);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const lifecycle = LIFECYCLE_SET.has(raw.lifecycle) ? raw.lifecycle : base.lifecycle;
  const phase = typeof raw.phase === 'string' && raw.phase ? raw.phase : lifecycle;
  const curSrc = raw.current && typeof raw.current === 'object' ? raw.current : {};
  const taskSrc = raw.taskContext && typeof raw.taskContext === 'object' ? raw.taskContext : {};

  return {
    ...base,
    lifecycle,
    phase,
    cycleId: typeof raw.cycleId === 'string' ? raw.cycleId.slice(0, 64) : '',
    ownerPid: Number.isInteger(raw.ownerPid) && raw.ownerPid >= 0 ? raw.ownerPid : 0,
    trigger: ['manual', 'auto', 'disk'].includes(raw.trigger) ? raw.trigger : 'manual',
    current: {
      version: defaults.currentVersion || (typeof curSrc.version === 'string' ? curSrc.version : ''),
      build: defaults.currentBuild ?? (Number.isInteger(curSrc.build) ? curSrc.build : 0),
      installKind: defaults.installKind || (typeof curSrc.installKind === 'string' ? curSrc.installKind : 'archive'),
      rootPath: defaults.rootPath || (typeof curSrc.rootPath === 'string' ? curSrc.rootPath : ''),
      upgradeCommand: defaults.upgradeCommand ?? (typeof curSrc.upgradeCommand === 'string' ? curSrc.upgradeCommand : ''),
    },
    published: typeof raw.published === 'string' ? raw.published : null,
    available: typeof raw.available === 'string' ? raw.available : null,
    skippedVersion: validVersion(raw.skippedVersion) ? raw.skippedVersion : '',
    releaseUrl: typeof raw.releaseUrl === 'string' && raw.releaseUrl.startsWith('https://')
      ? raw.releaseUrl
      : base.releaseUrl,
    target: raw.target && typeof raw.target === 'object' && !Array.isArray(raw.target) ? raw.target : null,
    download: raw.download && typeof raw.download === 'object' && !Array.isArray(raw.download) ? raw.download : null,
    staged: raw.staged && typeof raw.staged === 'object' && !Array.isArray(raw.staged) ? raw.staged : null,
    previous: raw.previous && typeof raw.previous === 'object' && !Array.isArray(raw.previous) ? raw.previous : null,
    health: raw.health && typeof raw.health === 'object' && !Array.isArray(raw.health) ? raw.health : null,
    error: raw.error && typeof raw.error === 'object' && !Array.isArray(raw.error) ? raw.error : null,
    taskContext: {
      busy: Boolean(taskSrc.busy),
      typing: Boolean(taskSrc.typing),
      windowCount: Number.isInteger(taskSrc.windowCount) && taskSrc.windowCount >= 0 ? taskSrc.windowCount : 0,
      deferredAutoCheck: Boolean(taskSrc.deferredAutoCheck),
      waitingSince: Number.isFinite(taskSrc.waitingSince) ? taskSrc.waitingSince : 0,
      userConfirmedBusy: Boolean(taskSrc.userConfirmedBusy),
    },
    offerExpiresAt: Number.isFinite(raw.offerExpiresAt) ? raw.offerExpiresAt : 0,
    snoozeUntil: Number.isFinite(raw.snoozeUntil) && raw.snoozeUntil >= 0 ? raw.snoozeUntil : 0,
    lastCheckedAt: Number.isFinite(raw.lastCheckedAt) ? raw.lastCheckedAt : 0,
    pendingHealthCheck: Boolean(raw.pendingHealthCheck),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
    history: Array.isArray(raw.history) ? raw.history.slice(-MAX_HISTORY_ITEMS) : [],
  };
}

function parseJsonObject(bytes) {
  const value = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new SyntaxError('Invalid update state JSON');
  }
  return value;
}

export function readUpdateState(homeDir = os.homedir(), defaults = {}) {
  const paths = getPaths(homeDir);
  if (!fs.existsSync(paths.updateStateFile)) {
    return createInitialUpdateState(defaults);
  }
  let bytes;
  try {
    bytes = fs.readFileSync(assertNoSymlink(paths.updateStateFile));
    return normalizeUpdateState(parseJsonObject(bytes), defaults);
  } catch (err) {
    if (err?.code === 'ENOENT') return createInitialUpdateState(defaults);
    if (!(err instanceof SyntaxError)) throw err;
    try {
      ensureUpdateDirs(homeDir);
      atomicWriteFileSync(paths.updateStateFile + '.corrupt', bytes);
    } catch {}
    try {
      const bakBytes = fs.readFileSync(assertNoSymlink(paths.updateStateFile + '.bak'));
      return normalizeUpdateState(parseJsonObject(bakBytes), defaults);
    } catch {
      return createInitialUpdateState(defaults);
    }
  }
}

export function writeUpdateState(state, homeDir = os.homedir()) {
  const paths = ensureUpdateDirs(homeDir);
  const payload = {
    ...state,
    schemaVersion: UPDATE_STATE_SCHEMA,
    updatedAt: new Date().toISOString(),
    history: Array.isArray(state.history) ? state.history.slice(-MAX_HISTORY_ITEMS) : [],
  };
  const json = JSON.stringify(payload, null, 2) + '\n';
  atomicWriteFileSync(paths.updateStateFile, json);
  atomicWriteFileSync(paths.updateStateFile + '.bak', json);
  return payload;
}

export function appendStateHistory(state, lifecycle, detail = '', now = Date.now) {
  const history = Array.isArray(state.history) ? [...state.history] : [];
  history.push({
    lifecycle,
    detail: String(detail || '').slice(0, 200),
    at: new Date(now()).toISOString(),
  });
  return history.slice(-MAX_HISTORY_ITEMS);
}

export function recoverInterruptedUpdateState(state, {
  currentPid = process.pid,
  isPidAlive = isProcessAlive,
  now = Date.now,
} = {}) {
  if (!state || typeof state !== 'object') return { state, recovered: false };
  const ownerDead = state.ownerPid > 0 && state.ownerPid !== currentPid && !isPidAlive(state.ownerPid);
  if (!ownerDead) return { state, recovered: false };

  const next = { ...state, ownerPid: 0 };
  if (state.lifecycle === 'checking') {
    const hasOffer = Boolean(state.available && state.offerExpiresAt > now());
    next.lifecycle = hasOffer ? 'available' : 'idle';
    next.phase = next.lifecycle;
    next.history = appendStateHistory(next, next.lifecycle, 'recovered-interrupted-check', now);
    return { state: next, recovered: true };
  }
  if (state.lifecycle === 'downloading') {
    const partPath = state.download?.partPath || '';
    const hasPartial = Boolean(partPath && fs.existsSync(partPath) && fs.statSync(partPath).size > 0);
    if (hasPartial) {
      next.lifecycle = 'paused';
      next.phase = 'paused';
      next.download = { ...state.download, receivedBytes: fs.statSync(partPath).size };
      next.history = appendStateHistory(next, 'paused', 'recovered-interrupted-download', now);
    } else {
      next.lifecycle = state.available ? 'available' : 'idle';
      next.phase = next.lifecycle;
      next.history = appendStateHistory(next, next.lifecycle, 'recovered-empty-download', now);
    }
    return { state: next, recovered: true };
  }
  if (state.lifecycle === 'verifying') {
    const filePath = state.download?.filePath || '';
    const hasArchive = Boolean(filePath && fs.existsSync(filePath));
    next.lifecycle = hasArchive ? 'downloaded' : (state.available ? 'available' : 'idle');
    next.phase = next.lifecycle;
    next.history = appendStateHistory(next, next.lifecycle, 'recovered-interrupted-verify', now);
    return { state: next, recovered: true };
  }
  if (state.lifecycle === 'applying' || state.lifecycle === 'health-check') {
    next.lifecycle = 'health-check';
    next.phase = 'health-check';
    next.pendingHealthCheck = true;
    next.history = appendStateHistory(next, 'health-check', 'pending-post-restart-health-check', now);
    return { state: next, recovered: true };
  }
  return { state: next, recovered: false };
}

export function acquireUpdateCycleLock(homeDir = os.homedir(), {
  cycleId = crypto.randomUUID(),
  action = 'update',
  pid = process.pid,
  staleMs = 30 * 60 * 1000,
  isPidAlive = isProcessAlive,
  now = Date.now,
} = {}) {
  const paths = ensureUpdateDirs(homeDir);
  const lockDir = paths.updateLockDir;
  const ownerFile = path.join(lockDir, 'owner.json');

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      assertNoSymlink(lockDir);
      fs.mkdirSync(lockDir, { mode: 0o700 });
      const record = { cycleId, pid, action, startedAt: now() };
      atomicWriteFileSync(ownerFile, JSON.stringify(record, null, 2) + '\n');
      let released = false;
      return {
        cycleId,
        pid,
        release() {
          if (released) return;
          released = true;
          try {
            if (fs.existsSync(ownerFile)) {
              const current = JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
              if (current?.cycleId !== cycleId) return;
            }
            fs.rmSync(lockDir, { recursive: true, force: true });
          } catch {}
        },
      };
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      let stale = false;
      try {
        if (!fs.existsSync(ownerFile)) {
          const st = fs.statSync(lockDir);
          stale = now() - st.mtimeMs > 5000;
        } else {
          const existing = JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
          const alive = isPidAlive(existing?.pid);
          const expired = Number.isFinite(existing?.startedAt) && (now() - existing.startedAt > staleMs);
          stale = !alive || expired;
        }
      } catch {
        stale = true;
      }
      if (!stale || attempt === 1) return null;
      try {
        fs.rmSync(lockDir, { recursive: true, force: true });
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function readVersionPointer(homeDir = os.homedir()) {
  const paths = getPaths(homeDir);
  try {
    if (!fs.existsSync(paths.updateCurrentFile)) return { active: null, previous: null, history: [] };
    const parsed = JSON.parse(fs.readFileSync(assertNoSymlink(paths.updateCurrentFile), 'utf8'));
    if (!parsed || typeof parsed !== 'object') return { active: null, previous: null, history: [] };
    return {
      active: parsed.active && typeof parsed.active === 'object' ? parsed.active : null,
      previous: parsed.previous && typeof parsed.previous === 'object' ? parsed.previous : null,
      history: Array.isArray(parsed.history) ? parsed.history.slice(-10) : [],
    };
  } catch {
    return { active: null, previous: null, history: [] };
  }
}

export function writeVersionPointer(pointer, homeDir = os.homedir()) {
  const paths = ensureUpdateDirs(homeDir);
  const payload = {
    active: pointer?.active || null,
    previous: pointer?.previous || null,
    history: Array.isArray(pointer?.history) ? pointer.history.slice(-10) : [],
    updatedAt: new Date().toISOString(),
  };
  atomicWriteFileSync(paths.updateCurrentFile, JSON.stringify(payload, null, 2) + '\n');
  return payload;
}

export function backupConfigBeforeUpgrade(homeDir = os.homedir(), {
  fromVersion = '',
  toVersion = '',
  maxBackups = 5,
  now = Date.now,
} = {}) {
  const paths = ensureUpdateDirs(homeDir);
  if (!fs.existsSync(paths.configFile)) {
    return { backedUp: false, backupPath: '', reason: 'no-config' };
  }
  assertNoSymlink(paths.configFile);
  const raw = fs.readFileSync(paths.configFile);
  const safeFrom = String(fromVersion || 'unknown').replace(/[^0-9A-Za-z._-]/g, '_').slice(0, 32);
  const safeTo = String(toVersion || 'next').replace(/[^0-9A-Za-z._-]/g, '_').slice(0, 32);
  const fileName = `config-${safeFrom}-to-${safeTo}-${now()}.json`;
  const backupPath = path.join(paths.updateBackupsDir, fileName);
  atomicWriteFileSync(backupPath, raw);

  try {
    const entries = fs.readdirSync(paths.updateBackupsDir, { withFileTypes: true })
      .filter(ent => ent.isFile() && /^config-.*\.json$/.test(ent.name))
      .map(ent => {
        const full = path.join(paths.updateBackupsDir, ent.name);
        let mtimeMs = 0;
        try { mtimeMs = fs.statSync(full).mtimeMs; } catch {}
        return { full, name: ent.name, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
    const keep = Math.max(1, Number(maxBackups) || 5);
    for (const stale of entries.slice(keep)) {
      try { fs.unlinkSync(stale.full); } catch {}
    }
  } catch {}

  return { backedUp: true, backupPath };
}

export function restoreConfigBackupIfNeeded(homeDir = os.homedir(), backupPath = '', { force = false } = {}) {
  if (!backupPath || typeof backupPath !== 'string' || !fs.existsSync(backupPath)) {
    return { restored: false, reason: 'missing-backup' };
  }
  const paths = ensureUpdateDirs(homeDir);
  const resolvedBackup = assertNoSymlink(backupPath);
  const rel = path.relative(path.resolve(paths.updateBackupsDir), resolvedBackup);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return { restored: false, reason: 'outside-backups-dir' };
  }

  let backupBytes;
  let backupObj;
  try {
    backupBytes = fs.readFileSync(resolvedBackup);
    backupObj = parseJsonObject(backupBytes);
  } catch {
    return { restored: false, reason: 'corrupt-backup' };
  }

  let shouldRestore = Boolean(force);
  let reason = force ? 'forced' : 'current-config-healthy';
  if (!shouldRestore) {
    if (!fs.existsSync(paths.configFile)) {
      shouldRestore = true;
      reason = 'config-missing';
    } else {
      try {
        const curBytes = fs.readFileSync(assertNoSymlink(paths.configFile));
        const curObj = parseJsonObject(curBytes);
        const curSchema = Number(curObj.schemaVersion || 1);
        const bakSchema = Number(backupObj.schemaVersion || 1);
        if (Number.isFinite(curSchema) && Number.isFinite(bakSchema) && curSchema > bakSchema) {
          shouldRestore = true;
          reason = 'schema-downgrade';
        }
      } catch {
        shouldRestore = true;
        reason = 'config-corrupt';
      }
    }
  }

  if (!shouldRestore) {
    return { restored: false, reason };
  }

  atomicWriteFileSync(paths.configFile, backupBytes);
  atomicWriteFileSync(paths.configFile + '.bak', backupBytes);
  return { restored: true, backupPath: resolvedBackup, reason };
}

export function touchDaemonWake(homeDir = os.homedir()) {
  try {
    const paths = ensureDataDirs(homeDir);
    atomicWriteFileSync(paths.wakeFile, `${Date.now()}\n`);
    return true;
  } catch {
    return false;
  }
}
