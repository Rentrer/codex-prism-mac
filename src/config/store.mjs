/**
 * Codex Prism (macOS) — Atomic Local Config & Wallpaper Storage (~/.codex-prism)
 * Licensed under GPL-3.0-only
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALLOWED_IMAGE_MIMES,
  ALLOWED_VIDEO_MIMES,
  MAX_IMAGE_BYTES,
  MAX_LIBRARY,
  MAX_VIDEO_BYTES,
  createDefaultConfig,
  normalizeConfig,
} from './schema.mjs';

export function getDataRoot(homeDir = os.homedir()) {
  return path.join(path.resolve(homeDir), '.codex-prism');
}

export function getPaths(homeDir = os.homedir()) {
  const root = getDataRoot(homeDir);
  const updateDir = path.join(root, 'update');
  return {
    root,
    configFile: path.join(root, 'config.json'),
    wallpapersDir: path.join(root, 'wallpapers'),
    stateFile: path.join(root, 'state.json'),
    pidFile: path.join(root, 'daemon.pid'),
    lockDir: path.join(root, 'daemon.lock'),
    wakeFile: path.join(root, 'wake.flag'),
    stopFlagFile: path.join(root, 'stop.flag'),
    logFile: path.join(root, 'daemon.log'),
    portHintFile: path.join(root, 'cdp-port'),
    launcherSh: path.join(root, 'LaunchCodexPrism.sh'),
    officialSh: path.join(root, 'LaunchOfficialCodex.command'),
    updateDir,
    updateStateFile: path.join(updateDir, 'state.json'),
    updateLockDir: path.join(updateDir, 'cycle.lock'),
    updateDownloadsDir: path.join(updateDir, 'downloads'),
    updateVersionsDir: path.join(updateDir, 'versions'),
    updateStagingDir: path.join(updateDir, 'staging'),
    updateBackupsDir: path.join(updateDir, 'backups'),
    updateCurrentFile: path.join(updateDir, 'current.json'),
  };
}

const DARWIN_SYSTEM_SYMLINKS = new Set(['/var', '/tmp', '/etc']);

export function assertNoSymlink(targetPath) {
  const resolved = path.resolve(targetPath);
  const parts = [];
  let cur = resolved;
  while (true) {
    parts.unshift(cur);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  for (const p of parts) {
    if (process.platform === 'darwin' && DARWIN_SYSTEM_SYMLINKS.has(p)) continue;
    try {
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) {
        throw new Error(`Refusing symbolic link path: ${p}`);
      }
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      if (err && err.message?.startsWith('Refusing symbolic link')) throw err;
    }
  }
  return resolved;
}

export function atomicWriteFileSync(filePath, content, encoding = 'utf8') {
  const resolved = assertNoSymlink(filePath);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  assertNoSymlink(dir);
  const tmp = path.join(
    dir,
    `.${path.basename(resolved)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
  );
  try {
    if (Buffer.isBuffer(content)) {
      fs.writeFileSync(tmp, content, { mode: 0o600, flag: 'wx' });
    } else {
      fs.writeFileSync(tmp, String(content), { encoding, mode: 0o600, flag: 'wx' });
    }
    fs.renameSync(tmp, resolved);
  } catch (err) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
    throw err;
  }
}

export function ensureDataDirs(homeDir = os.homedir()) {
  const p = getPaths(homeDir);
  assertNoSymlink(p.root);
  fs.mkdirSync(p.root, { recursive: true, mode: 0o700 });
  assertNoSymlink(p.wallpapersDir);
  fs.mkdirSync(p.wallpapersDir, { recursive: true, mode: 0o700 });
  return p;
}

function parseConfig(bytes) {
  const value = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyntaxError('Invalid config');
  return normalizeConfig(value);
}

export function readConfig(homeDir = os.homedir()) {
  const { configFile } = ensureDataDirs(homeDir);
  let bytes;
  try {
    bytes = fs.readFileSync(assertNoSymlink(configFile));
    return parseConfig(bytes);
  } catch (err) {
    if (err.code === 'ENOENT') return writeConfig(createDefaultConfig(), homeDir);
    if (!(err instanceof SyntaxError)) throw err;
    atomicWriteFileSync(configFile + '.corrupt', bytes);
    let recovered;
    try {
      recovered = parseConfig(fs.readFileSync(assertNoSymlink(configFile + '.bak')));
    } catch (backupError) {
      if (backupError.code !== 'ENOENT' && !(backupError instanceof SyntaxError)) throw backupError;
      recovered = createDefaultConfig();
    }
    return writeConfig(recovered, homeDir);
  }
}

export function writeConfig(nextConfig, homeDir = os.homedir()) {
  const p = ensureDataDirs(homeDir);
  const normalized = normalizeConfig(nextConfig);
  const content = JSON.stringify(normalized, null, 2) + '\n';
  atomicWriteFileSync(p.configFile, content);
  atomicWriteFileSync(p.configFile + '.bak', content);
  return normalized;
}

export function updateConfigPatch(patch, homeDir = os.homedir()) {
  const cur = readConfig(homeDir);
  const src = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const mascotPatch = src.mascot && typeof src.mascot === 'object' && !Array.isArray(src.mascot) ? { ...src.mascot } : {};
  if (typeof mascotPatch.snow === 'boolean' && !Object.hasOwn(mascotPatch, 'weather')) {
    mascotPatch.weather = mascotPatch.snow ? 'snow' : (cur.mascot?.weather === 'snow' ? 'off' : cur.mascot?.weather || 'off');
  } else if (typeof mascotPatch.weather === 'string' && !Object.hasOwn(mascotPatch, 'snow')) {
    mascotPatch.snow = mascotPatch.weather === 'snow';
  }
  const merged = {
    ...cur,
    ...src,
    wallpaper: {
      ...cur.wallpaper,
      ...(src.wallpaper && typeof src.wallpaper === 'object' && !Array.isArray(src.wallpaper) ? src.wallpaper : {}),
    },
    mascot: {
      ...cur.mascot,
      ...mascotPatch,
    },
  };
  return writeConfig(merged, homeDir);
}

const MIME_TO_EXT = Object.freeze({
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
});

export function resolveWallpaperFilePath(fileName, homeDir = os.homedir()) {
  if (typeof fileName !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(fileName)) return null;
  const { wallpapersDir } = getPaths(homeDir);
  const candidate = path.resolve(wallpapersDir, fileName);
  const rel = path.relative(path.resolve(wallpapersDir), candidate);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  assertNoSymlink(candidate);
  return candidate;
}

export function saveWallpaperBuffer({ buffer, name, mime, thumb = ''}, homeDir = os.homedir()) {
  const normMime = String(mime || '').trim().toLowerCase();
  const isVideo = ALLOWED_VIDEO_MIMES.includes(normMime);
  const isImage = ALLOWED_IMAGE_MIMES.includes(normMime);
  if (!isVideo && !isImage) {
    throw new Error(`Unsupported media type: ${normMime || 'unknown'}`);
  }
  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (!Buffer.isBuffer(buffer) || buffer.byteLength === 0 || buffer.byteLength > maxBytes) {
    throw new Error(`Media size must be between 1 B and ${Math.round(maxBytes / (1024 * 1024))} MB`);
  }

  const { wallpaper } = readConfig(homeDir);
  const ext = MIME_TO_EXT[normMime];
  const digest = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 24);
  const fileName = `active-wallpaper-${digest}${ext}`;
  if (wallpaper.library.length >= MAX_LIBRARY && !wallpaper.library.some(x => x.file === fileName)) {
    throw new Error('library-full');
  }
  const target = resolveWallpaperFilePath(fileName, homeDir);
  if (!target) throw new Error('Invalid wallpaper target path');
  atomicWriteFileSync(target, buffer);
  if (typeof thumb === 'string' && thumb.length <= 24000 && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(thumb)) {
    atomicWriteFileSync(target + '.preview', Buffer.from(thumb, 'base64'));
  }
  const updated = updateConfigPatch(
    {
      wallpaper: {
        enabled: true,
        scene: '',
        recent: [fileName, ...wallpaper.recent],
        kind: isVideo ? 'video' : 'image',
        file: fileName,
        name: String(name || fileName).slice(0, 128),
        mime: normMime,
      },
    },
    homeDir
  );
  return { fileName, target, config: updated };
}

// Check the opened file as well as the path. Never block on a FIFO or follow
// a replacement symlink. A growing file must not bypass the allocation limit.
export function readBoundedFileSync(file, limit) {
  const fd = fs.openSync(assertNoSymlink(file), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size > limit) throw Error('Invalid local file');
    const data = Buffer.allocUnsafe(stat.size);
    let offset = 0;
    while (offset < data.length) {
      const n = fs.readSync(fd, data, offset, data.length - offset);
      if (!n) throw Error('Truncated local file');
      offset += n;
    }
    return data;
  } finally { fs.closeSync(fd); }
}

// Only thumbnails for registered wallpapers are transported. Originals stay on disk
// until selected. Older installations may have a reference without a thumbnail.
export function readPreviews(wallpaper, homeDir = os.homedir()) {
  const result = Object.create(null);
  for (const { file } of wallpaper.library) {
    if (!/^active-wallpaper-[a-f0-9]+\.[a-z0-9]+$/.test(file)) continue;
    try {
      const full = resolveWallpaperFilePath(file + '.preview', homeDir);
      if (!full) continue;
      const bytes = readBoundedFileSync(full, 18000);
      if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        result[file] = 'data:image/jpeg;base64,' + bytes.toString('base64');
      }
    } catch {} // A missing or unreadable preview only affects this tile.
  }
  return result;
}

export function clearWallpaper(homeDir = os.homedir(), file) {
  const { wallpaper } = readConfig(homeDir);
  const target = file ?? wallpaper.file;
  if (!wallpaper.library.some(item => item.file === target)) return readConfig(homeDir);
  const current = target === wallpaper.file;
  const next = updateConfigPatch({
    wallpaper: {
      ...(current && { enabled: Boolean(wallpaper.scene && wallpaper.enabled), file: '', name: '', mime: '' }),
      library: wallpaper.library.filter(item => item.file !== target),
    },
  }, homeDir);
  // A migrated backup or a user-managed file is never removed from disk.
  if (/^active-wallpaper-[0-9a-f]+\.(png|jpg|webp|gif|avif|mp4|webm)$/.test(target)) {
    for (const name of [target, target + '.preview']) {
      const full = resolveWallpaperFilePath(name, homeDir);
      if (full && fs.existsSync(full)) fs.unlinkSync(full);
    }
  }
  return next;
}

export function writeRuntimeState(state, homeDir = os.homedir()) {
  const p = ensureDataDirs(homeDir);
  const payload = {
    ...(state && typeof state === 'object' ? state : {}),
    updatedAt: new Date().toISOString(),
  };
  try {
    atomicWriteFileSync(p.stateFile, `${JSON.stringify(payload, null, 2)}\n`);
  } catch {}
  return payload;
}

export function readRuntimeState(homeDir = os.homedir()) {
  const p = getPaths(homeDir);
  try {
    if (!fs.existsSync(p.stateFile)) return null;
    assertNoSymlink(p.stateFile);
    return JSON.parse(fs.readFileSync(p.stateFile, 'utf8'));
  } catch {
    return null;
  }
}

export function appendLog(line, homeDir = os.homedir()) {
  const p = ensureDataDirs(homeDir);
  try {
    // Rotate log if > 512 KB
    if (fs.existsSync(p.logFile) && fs.statSync(p.logFile).size > 512 * 1024) {
      const old = fs.readFileSync(p.logFile, 'utf8');
      atomicWriteFileSync(p.logFile, old.slice(-128 * 1024));
    }
    const sanitized = String(line || '').replaceAll(os.homedir(), '<USER_HOME>');
    fs.appendFileSync(p.logFile, `[${new Date().toISOString()}] ${sanitized}\n`, 'utf8');
  } catch {}
}
