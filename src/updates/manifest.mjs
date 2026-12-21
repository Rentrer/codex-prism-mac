/* Codex Prism (macOS) · GPL-3.0-only · Signed release manifest schema, canonicalization & Ed25519 verification */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CONFIG_SCHEMA_VERSION,
  MANIFEST_SCHEMA_VERSION,
  PROJECT,
  RUNTIME_PROTOCOL_VERSION,
  compare,
  compareFlexibleVersion,
  validBuildNumber,
  validCommitSha,
  validFlexibleVersion,
  validSafeAssetName,
  validSha256,
  validVersion,
} from './release.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PUBLISHER_PUB_PATH = path.join(__dirname, 'publisher.pub');
export const MANIFEST_SIGNING_DOMAIN = 'codex-prism-release-manifest-v1\n';
export const MAX_MANIFEST_BYTES = 512 * 1024;
export const MAX_ASSET_BYTES = 256 * 1024 * 1024;
const MAX_RELEASE_NOTE_CHARS = 16 * 1024;
const MAX_CHANGELOG_ITEMS = 16;
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export function makeUpdateError(code, detail = '', extra = {}) {
  const err = new Error(code);
  err.code = code;
  if (detail) err.detail = detail;
  Object.assign(err, extra);
  return err;
}

export function detectMacOSVersion() {
  if (process.platform !== 'darwin') return '';
  try {
    const out = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
    return validFlexibleVersion(out) ? out : '';
  } catch {
    return '';
  }
}

export function parseEd25519PublicKey(keyInput) {
  if (!keyInput) throw makeUpdateError('signature', 'Missing publisher public key');
  if (keyInput instanceof crypto.KeyObject) {
    if (keyInput.type !== 'public' || keyInput.asymmetricKeyType !== 'ed25519') {
      throw makeUpdateError('signature', 'Public key must be an Ed25519 public key');
    }
    return keyInput;
  }
  let raw = keyInput;
  if (typeof raw === 'object' && !Buffer.isBuffer(raw)) {
    raw = raw.publicKey || raw.spki || raw.key || '';
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) throw makeUpdateError('signature', 'Empty publisher public key');
    if (trimmed.startsWith('{')) {
      try {
        return parseEd25519PublicKey(JSON.parse(trimmed));
      } catch {
        throw makeUpdateError('signature', 'Malformed publisher public key JSON');
      }
    }
    if (trimmed.startsWith('-----BEGIN PUBLIC KEY-----')) {
      try {
        const keyObj = crypto.createPublicKey(trimmed);
        return parseEd25519PublicKey(keyObj);
      } catch {
        throw makeUpdateError('signature', 'Invalid PEM public key');
      }
    }
    const cleanB64 = trimmed.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(cleanB64)) {
      throw makeUpdateError('signature', 'Invalid base64 public key');
    }
    const bytes = Buffer.from(cleanB64, 'base64');
    return parseEd25519PublicKey(bytes);
  }
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
    const buf = Buffer.from(raw);
    let spkiDer;
    if (buf.length === 32) {
      spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, buf]);
    } else if (buf.length === 44 && buf.subarray(0, 12).equals(ED25519_SPKI_PREFIX)) {
      spkiDer = buf;
    } else {
      throw makeUpdateError('signature', 'Unexpected Ed25519 public key length');
    }
    try {
      const keyObj = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
      return parseEd25519PublicKey(keyObj);
    } catch {
      throw makeUpdateError('signature', 'Failed to import Ed25519 public key');
    }
  }
  throw makeUpdateError('signature', 'Unsupported public key input');
}

export function exportRawPublicKeyBase64(publicKey) {
  const keyObj = parseEd25519PublicKey(publicKey);
  const der = keyObj.export({ format: 'der', type: 'spki' });
  if (der.length !== 44 || !der.subarray(0, 12).equals(ED25519_SPKI_PREFIX)) {
    throw makeUpdateError('signature', 'Unexpected SPKI DER encoding');
  }
  return der.subarray(12).toString('base64');
}

export function publicKeyFingerprint(publicKey) {
  const keyObj = parseEd25519PublicKey(publicKey);
  const der = keyObj.export({ format: 'der', type: 'spki' });
  return crypto.createHash('sha256').update(der).digest('hex').slice(0, 16);
}

export function parseEd25519PublicKeys(keyInput, { now = Date.now, allowExpired = false } = {}) {
  if (!keyInput) throw makeUpdateError('signature', 'Missing publisher public key');

  let raw = keyInput;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) throw makeUpdateError('signature', 'Empty publisher public key');
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        raw = JSON.parse(trimmed);
      } catch {
        throw makeUpdateError('signature', 'Malformed publisher public key JSON');
      }
    }
  }

  const rawEntries = [];
  if (Array.isArray(raw)) {
    rawEntries.push(...raw);
  } else if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw) && !(raw instanceof Uint8Array) && !(raw instanceof crypto.KeyObject)) {
    const list = Array.isArray(raw.keys) ? raw.keys : (Array.isArray(raw.publicKeys) ? raw.publicKeys : null);
    if (list) {
      rawEntries.push(...list);
      // Support dual-format keyring objects that also keep a top-level `publicKey` for older clients.
      if (raw.publicKey || raw.spki || raw.key) {
        rawEntries.push({
          keyId: raw.keyId,
          publicKey: raw.publicKey || raw.spki || raw.key,
          status: raw.status || 'active',
          expiresAt: raw.expiresAt,
        });
      }
    } else {
      rawEntries.push(raw);
    }
  } else {
    rawEntries.push(raw);
  }

  const resolved = [];
  const seenKeyIds = new Set();
  const nowTs = now();

  for (const item of rawEntries) {
    if (!item) continue;
    let status = 'active';
    let declaredKeyId = '';
    if (typeof item === 'object' && !Buffer.isBuffer(item) && !(item instanceof Uint8Array) && !(item instanceof crypto.KeyObject)) {
      status = String(item.status || 'active').trim().toLowerCase();
      if (status === 'revoked' || status === 'disabled') continue;
      if (!allowExpired && item.expiresAt) {
        const expTs = Date.parse(String(item.expiresAt));
        if (Number.isFinite(expTs) && expTs <= nowTs) continue;
      }
      if (typeof item.keyId === 'string') {
        declaredKeyId = item.keyId.trim().toLowerCase();
      }
    }
    const keyObj = parseEd25519PublicKey(item);
    const keyId = publicKeyFingerprint(keyObj);
    if (declaredKeyId && declaredKeyId !== keyId) {
      throw makeUpdateError('signature', `Publisher keyring entry keyId mismatch (expected ${keyId}, got ${declaredKeyId})`);
    }
    if (seenKeyIds.has(keyId)) continue;
    seenKeyIds.add(keyId);
    resolved.push({ keyObj, keyId, status });
  }

  if (resolved.length === 0) {
    throw makeUpdateError('signature', 'No valid active publisher public keys configured');
  }
  return resolved;
}

export function hasConfiguredPublicKey(publicKey) {
  if (!publicKey) return false;
  if (Array.isArray(publicKey)) return publicKey.length > 0;
  if (typeof publicKey === 'object' && !Buffer.isBuffer(publicKey) && !(publicKey instanceof Uint8Array) && !(publicKey instanceof crypto.KeyObject)) {
    if (Array.isArray(publicKey.keys)) return publicKey.keys.length > 0 || Boolean(publicKey.publicKey || publicKey.spki || publicKey.key);
    if (Array.isArray(publicKey.publicKeys)) return publicKey.publicKeys.length > 0 || Boolean(publicKey.publicKey || publicKey.spki || publicKey.key);
  }
  return true;
}

export function readBundledPublicKeys(pubPath = DEFAULT_PUBLISHER_PUB_PATH) {
  try {
    if (!pubPath || !fs.existsSync(pubPath)) return [];
    const text = fs.readFileSync(pubPath, 'utf8').trim();
    if (!text) return [];
    return parseEd25519PublicKeys(text).map(entry => entry.keyObj);
  } catch {
    return [];
  }
}

export function readBundledPublicKey(pubPath = DEFAULT_PUBLISHER_PUB_PATH) {
  const keys = readBundledPublicKeys(pubPath);
  if (keys.length === 0) return null;
  return keys.length === 1 ? keys[0] : keys;
}

function canonicalizeValue(value) {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'number') {
    if (!Number.isFinite(value)) throw makeUpdateError('manifest', 'Non-finite number in manifest');
    return JSON.stringify(value);
  }
  if (type === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalizeValue).join(',') + ']';
  }
  if (type === 'object') {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalizeValue(value[k])).join(',') + '}';
  }
  throw makeUpdateError('manifest', 'Unsupported value type in manifest');
}

export function canonicalizeManifestPayload(rawManifest) {
  if (!rawManifest || typeof rawManifest !== 'object' || Array.isArray(rawManifest)) {
    throw makeUpdateError('manifest', 'Manifest must be an object');
  }
  const unsigned = {};
  for (const key of Object.keys(rawManifest)) {
    if (key === 'signature') continue;
    unsigned[key] = rawManifest[key];
  }
  return Buffer.from(MANIFEST_SIGNING_DOMAIN + canonicalizeValue(unsigned), 'utf8');
}

function sanitizeNoteText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, MAX_RELEASE_NOTE_CHARS);
}

function normalizeReleaseNotes(raw) {
  if (typeof raw === 'string') {
    const text = sanitizeNoteText(raw);
    if (!text) throw makeUpdateError('manifest', 'releaseNotes must not be empty');
    return { 'zh-CN': text, en: text };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw makeUpdateError('manifest', 'releaseNotes must be an object or string');
  }
  const notes = {};
  for (const [lang, val] of Object.entries(raw)) {
    if (!/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{2,8})?$/.test(lang)) continue;
    const cleaned = sanitizeNoteText(val);
    if (cleaned) notes[lang] = cleaned;
  }
  if (!Object.keys(notes).length) {
    throw makeUpdateError('manifest', 'releaseNotes must contain at least one language entry');
  }
  return notes;
}

function validateAsset(raw, index) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw makeUpdateError('manifest', `Asset #${index} must be an object`);
  }
  const kind = String(raw.kind || '').trim();
  if (!['zip', 'tarball', 'checksums'].includes(kind)) {
    throw makeUpdateError('manifest', `Unsupported asset kind: ${kind}`);
  }
  const platform = String(raw.platform || 'darwin').trim();
  if (!['darwin', 'any'].includes(platform)) {
    throw makeUpdateError('manifest', `Unsupported asset platform: ${platform}`);
  }
  const name = String(raw.name || '').trim();
  if (!validSafeAssetName(name)) {
    throw makeUpdateError('manifest', `Unsafe asset filename: ${name}`);
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(String(raw.url || ''));
  } catch {
    throw makeUpdateError('manifest', `Invalid asset URL for ${name}`);
  }
  if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) {
    throw makeUpdateError('manifest', `Asset URL must be clean HTTPS: ${name}`);
  }
  const size = raw.size;
  if (!Number.isInteger(size) || size <= 0 || size > MAX_ASSET_BYTES) {
    throw makeUpdateError('manifest', `Invalid asset size for ${name}`);
  }
  const sha256 = String(raw.sha256 || '').trim().toLowerCase();
  if (!validSha256(sha256)) {
    throw makeUpdateError('manifest', `Invalid asset sha256 for ${name}`);
  }
  return Object.freeze({
    kind,
    platform,
    name,
    url: parsedUrl.toString(),
    size,
    sha256,
  });
}

function validateChangelog(rawChangelog) {
  if (rawChangelog === undefined || rawChangelog === null) return Object.freeze([]);
  if (!Array.isArray(rawChangelog) || rawChangelog.length > MAX_CHANGELOG_ITEMS) {
    throw makeUpdateError('manifest', `changelog must be an array of at most ${MAX_CHANGELOG_ITEMS} entries`);
  }
  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < rawChangelog.length; i++) {
    const item = rawChangelog[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw makeUpdateError('manifest', `changelog entry #${i} must be an object`);
    }
    const ver = String(item.version || '').trim();
    if (!validVersion(ver)) {
      throw makeUpdateError('manifest', `Invalid changelog entry version: ${ver}`);
    }
    if (seen.has(ver)) {
      throw makeUpdateError('manifest', `Duplicate changelog entry version: ${ver}`);
    }
    seen.add(ver);
    const date = typeof item.date === 'string'
      ? item.date.trim().slice(0, 32)
      : '';
    if (date && !/^\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?$/.test(date)) {
      throw makeUpdateError('manifest', `Invalid changelog entry date for v${ver}`);
    }
    const notes = normalizeReleaseNotes(item.notes ?? item.releaseNotes);
    normalized.push(Object.freeze({
      version: ver,
      date,
      notes: Object.freeze(notes),
    }));
  }
  normalized.sort((a, b) => compare(b.version, a.version));
  return Object.freeze(normalized);
}

function validateAssets(rawAssets) {
  let list = [];
  if (Array.isArray(rawAssets)) {
    list = rawAssets;
  } else if (rawAssets && typeof rawAssets === 'object') {
    list = Object.entries(rawAssets).map(([kind, entry]) =>
      entry && typeof entry === 'object' ? { kind: entry.kind || kind, ...entry } : entry
    );
  } else {
    throw makeUpdateError('manifest', 'assets must be a non-empty array or object');
  }
  if (list.length === 0 || list.length > 16) {
    throw makeUpdateError('manifest', 'assets count must be between 1 and 16');
  }
  const seenNames = new Set();
  const normalized = [];
  for (let i = 0; i < list.length; i++) {
    const asset = validateAsset(list[i], i);
    if (seenNames.has(asset.name)) {
      throw makeUpdateError('manifest', `Duplicate asset name: ${asset.name}`);
    }
    seenNames.add(asset.name);
    normalized.push(asset);
  }
  return Object.freeze(normalized);
}

function parseSignatureField(sigField) {
  if (typeof sigField === 'string') {
    const value = sigField.trim();
    if (!value) throw makeUpdateError('signature', 'Missing manifest signature');
    return { algorithm: 'ed25519', keyId: '', value };
  }
  if (!sigField || typeof sigField !== 'object' || Array.isArray(sigField)) {
    throw makeUpdateError('signature', 'Missing or malformed manifest signature');
  }
  const algorithm = String(sigField.algorithm || '').trim().toLowerCase();
  if (algorithm !== 'ed25519') {
    throw makeUpdateError('signature', `Unsupported signature algorithm: ${algorithm || 'none'}`);
  }
  const keyId = typeof sigField.keyId === 'string' ? sigField.keyId.trim().toLowerCase() : '';
  if (keyId && !/^[0-9a-f]{8,64}$/.test(keyId)) {
    throw makeUpdateError('signature', 'Malformed signature keyId');
  }
  const value = typeof sigField.value === 'string' ? sigField.value.trim() : '';
  if (!value) throw makeUpdateError('signature', 'Empty signature value');
  return { algorithm, keyId, value };
}

export function validateManifestBody(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw makeUpdateError('manifest', 'Manifest must be a JSON object');
  }
  const schemaVersion = raw.schemaVersion === undefined ? MANIFEST_SCHEMA_VERSION : raw.schemaVersion;
  if (schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    throw makeUpdateError('manifest', `Unsupported manifest schemaVersion: ${schemaVersion}`);
  }
  const project = raw.project === undefined ? PROJECT : String(raw.project || '').trim();
  if (project !== PROJECT) {
    throw makeUpdateError('manifest', `Manifest project mismatch: ${project}`);
  }
  const version = String(raw.version || '').trim();
  if (!validVersion(version)) {
    throw makeUpdateError('manifest', `Invalid release version: ${version}`);
  }
  const build = raw.build;
  if (!validBuildNumber(build)) {
    throw makeUpdateError('manifest', `Invalid build number: ${build}`);
  }
  const commit = raw.commit === undefined || raw.commit === '' ? '' : String(raw.commit).trim().toLowerCase();
  if (commit && !validCommitSha(commit)) {
    throw makeUpdateError('manifest', 'Invalid commit SHA');
  }
  const publishedAt = String(raw.publishedAt || '').trim();
  const parsedTime = Date.parse(publishedAt);
  if (!publishedAt || !Number.isFinite(parsedTime)) {
    throw makeUpdateError('manifest', 'Invalid publishedAt timestamp');
  }
  const minimumNode = String(raw.minimumNode || '').trim();
  if (!validFlexibleVersion(minimumNode)) {
    throw makeUpdateError('manifest', `Invalid minimumNode: ${minimumNode}`);
  }
  const minimumMacOS = String(raw.minimumMacOS || '').trim();
  if (!validFlexibleVersion(minimumMacOS)) {
    throw makeUpdateError('manifest', `Invalid minimumMacOS: ${minimumMacOS}`);
  }
  const minimumCodex = raw.minimumCodex === undefined || raw.minimumCodex === null
    ? ''
    : String(raw.minimumCodex).trim();
  if (minimumCodex && !validFlexibleVersion(minimumCodex)) {
    throw makeUpdateError('manifest', `Invalid minimumCodex: ${minimumCodex}`);
  }
  const configSchema = raw.configSchema;
  if (!Number.isInteger(configSchema) || configSchema < 1 || configSchema > 1000) {
    throw makeUpdateError('manifest', `Invalid configSchema: ${configSchema}`);
  }
  const runtimeProtocol = raw.runtimeProtocol;
  if (!Number.isInteger(runtimeProtocol) || runtimeProtocol < 1 || runtimeProtocol > 1000) {
    throw makeUpdateError('manifest', `Invalid runtimeProtocol: ${runtimeProtocol}`);
  }
  const releaseNotes = normalizeReleaseNotes(raw.releaseNotes);
  const changelog = validateChangelog(raw.changelog);
  const defaultReleaseUrl = `https://github.com/${PROJECT}/releases/tag/v${version}`;
  let releaseUrl = defaultReleaseUrl;
  if (raw.releaseUrl !== undefined && raw.releaseUrl !== '') {
    try {
      const u = new URL(String(raw.releaseUrl));
      if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.pathname !== `/${PROJECT}/releases/tag/v${version}`) {
        throw Error('bad releaseUrl');
      }
      releaseUrl = u.toString();
    } catch {
      throw makeUpdateError('manifest', 'Invalid releaseUrl');
    }
  }
  const assets = validateAssets(raw.assets);

  return Object.freeze({
    schemaVersion,
    project,
    version,
    build,
    commit,
    publishedAt: new Date(parsedTime).toISOString(),
    minimumNode,
    minimumMacOS,
    minimumCodex,
    configSchema,
    runtimeProtocol,
    releaseNotes: Object.freeze(releaseNotes),
    changelog,
    releaseUrl,
    assets,
  });
}

export function signReleaseManifest(manifestBody, privateKey) {
  const normalized = validateManifestBody(manifestBody);
  const keyObj = privateKey instanceof crypto.KeyObject ? privateKey : crypto.createPrivateKey(privateKey);
  if (keyObj.type !== 'private' || keyObj.asymmetricKeyType !== 'ed25519') {
    throw makeUpdateError('signature', 'Private key must be an Ed25519 private key');
  }
  const pubKey = crypto.createPublicKey(keyObj);
  const keyId = publicKeyFingerprint(pubKey);
  const unsigned = {
    schemaVersion: normalized.schemaVersion,
    project: normalized.project,
    version: normalized.version,
    build: normalized.build,
    ...(normalized.commit ? { commit: normalized.commit } : {}),
    publishedAt: normalized.publishedAt,
    minimumNode: normalized.minimumNode,
    minimumMacOS: normalized.minimumMacOS,
    minimumCodex: normalized.minimumCodex,
    configSchema: normalized.configSchema,
    runtimeProtocol: normalized.runtimeProtocol,
    releaseNotes: { ...normalized.releaseNotes },
    ...(normalized.changelog.length ? {
      changelog: normalized.changelog.map(entry => ({
        version: entry.version,
        ...(entry.date ? { date: entry.date } : {}),
        notes: { ...entry.notes },
      })),
    } : {}),
    releaseUrl: normalized.releaseUrl,
    assets: normalized.assets.map(a => ({ ...a })),
  };
  const payload = canonicalizeManifestPayload(unsigned);
  const value = crypto.sign(null, payload, keyObj).toString('base64');
  return {
    ...unsigned,
    signature: {
      algorithm: 'ed25519',
      keyId,
      value,
    },
  };
}

export function verifyManifestSignature(rawManifest, publicKey) {
  const candidates = parseEd25519PublicKeys(publicKey);
  const sig = parseSignatureField(rawManifest?.signature);
  if (!/^[A-Za-z0-9+/]+=*$/.test(sig.value)) {
    throw makeUpdateError('signature', 'Signature is not valid base64');
  }
  const sigBytes = Buffer.from(sig.value, 'base64');
  if (sigBytes.length !== 64) {
    throw makeUpdateError('signature', 'Ed25519 signature must be 64 bytes');
  }

  const matching = sig.keyId
    ? candidates.filter(c => c.keyId === sig.keyId)
    : candidates;
  if (sig.keyId && matching.length === 0) {
    const trustedIds = candidates.map(c => c.keyId).join(', ');
    throw makeUpdateError('signature', `Publisher keyId mismatch (expected ${trustedIds}, got ${sig.keyId})`);
  }

  const payload = canonicalizeManifestPayload(rawManifest);
  for (const candidate of matching) {
    let valid = false;
    try {
      valid = crypto.verify(null, payload, candidate.keyObj, sigBytes);
    } catch {
      valid = false;
    }
    if (valid) {
      return { algorithm: 'ed25519', keyId: candidate.keyId };
    }
  }
  throw makeUpdateError('signature', 'Ed25519 manifest signature verification failed');
}

export function checkManifestCompatibility(manifest, {
  nodeVersion = process.versions.node,
  macOSVersion = detectMacOSVersion(),
  codexVersion = '',
  configSchema = CONFIG_SCHEMA_VERSION,
  runtimeProtocol = RUNTIME_PROTOCOL_VERSION,
} = {}) {
  const issues = [];
  if (nodeVersion && compareFlexibleVersion(nodeVersion, manifest.minimumNode) < 0) {
    issues.push({
      requirement: 'minimumNode',
      required: manifest.minimumNode,
      actual: nodeVersion,
    });
  }
  if (macOSVersion && compareFlexibleVersion(macOSVersion, manifest.minimumMacOS) < 0) {
    issues.push({
      requirement: 'minimumMacOS',
      required: manifest.minimumMacOS,
      actual: macOSVersion,
    });
  }
  if (manifest.minimumCodex && codexVersion && validFlexibleVersion(String(codexVersion).trim())) {
    if (compareFlexibleVersion(codexVersion, manifest.minimumCodex) < 0) {
      issues.push({
        requirement: 'minimumCodex',
        required: manifest.minimumCodex,
        actual: codexVersion,
      });
    }
  }
  if (manifest.configSchema > configSchema) {
    issues.push({
      requirement: 'configSchema',
      required: manifest.configSchema,
      actual: configSchema,
    });
  }
  if (manifest.runtimeProtocol > runtimeProtocol) {
    issues.push({
      requirement: 'runtimeProtocol',
      required: manifest.runtimeProtocol,
      actual: runtimeProtocol,
    });
  }
  if (issues.length > 0) {
    throw makeUpdateError(
      'incompatible',
      issues.map(i => `${i.requirement}: need ${i.required}, have ${i.actual}`).join('; '),
      { issues }
    );
  }
  return { compatible: true, issues: [] };
}

export function selectReleaseNote(releaseNotes, language = 'zh-CN') {
  if (!releaseNotes || typeof releaseNotes !== 'object') return '';
  if (language && releaseNotes[language]) return releaseNotes[language];
  const isZh = String(language || '').toLowerCase().startsWith('zh');
  if (isZh && releaseNotes['zh-CN']) return releaseNotes['zh-CN'];
  if (!isZh && releaseNotes.en) return releaseNotes.en;
  return releaseNotes['zh-CN'] || releaseNotes.en || Object.values(releaseNotes)[0] || '';
}

export function collectMissedChangelog(manifest, currentVersion = '') {
  if (!manifest || typeof manifest !== 'object') return [];
  const hasCur = Boolean(currentVersion && validVersion(currentVersion));
  const list = Array.isArray(manifest.changelog) ? manifest.changelog : [];
  const filtered = list
    .filter(item => {
      if (!item?.version || !validVersion(item.version)) return false;
      if (manifest.version && validVersion(manifest.version) && compare(item.version, manifest.version) > 0) return false;
      if (hasCur && compare(item.version, currentVersion) <= 0) return false;
      return true;
    })
    .sort((a, b) => compare(b.version, a.version))
    .map(item => ({
      version: item.version,
      date: item.date || '',
      notes: { ...item.notes },
    }));

  if (filtered.length > 0) return filtered;
  if (manifest.version && manifest.releaseNotes) {
    return [{
      version: manifest.version,
      date: typeof manifest.publishedAt === 'string' ? manifest.publishedAt.slice(0, 10) : '',
      notes: { ...manifest.releaseNotes },
    }];
  }
  return [];
}

export function verifyReleaseManifest(rawInput, {
  publicKey,
  currentVersion = '',
  currentBuild = 0,
  nodeVersion = process.versions.node,
  macOSVersion = detectMacOSVersion(),
  codexVersion = '',
  configSchema = CONFIG_SCHEMA_VERSION,
  runtimeProtocol = RUNTIME_PROTOCOL_VERSION,
  checkCompatibility = true,
} = {}) {
  let rawObject = rawInput;
  if (Buffer.isBuffer(rawInput)) {
    if (rawInput.byteLength === 0 || rawInput.byteLength > MAX_MANIFEST_BYTES) {
      throw makeUpdateError('manifest', 'Manifest size out of bounds');
    }
    rawInput = rawInput.toString('utf8');
  }
  if (typeof rawInput === 'string') {
    if (Buffer.byteLength(rawInput, 'utf8') > MAX_MANIFEST_BYTES) {
      throw makeUpdateError('manifest', 'Manifest size out of bounds');
    }
    try {
      rawObject = JSON.parse(rawInput.replace(/^\uFEFF/, ''));
    } catch {
      throw makeUpdateError('manifest', 'Malformed manifest JSON');
    }
  }
  if (!rawObject || typeof rawObject !== 'object' || Array.isArray(rawObject)) {
    throw makeUpdateError('manifest', 'Manifest root must be a JSON object');
  }

  // Verify cryptographic signature BEFORE trusting any field.
  const verifiedSig = verifyManifestSignature(rawObject, publicKey);
  const manifest = validateManifestBody(rawObject);

  // Enforce version & build integrity: same version cannot mutate its build number,
  // and newer versions must carry a strictly higher build number when currentBuild is known.
  let versionCmp = 1;
  if (currentVersion && validVersion(currentVersion)) {
    versionCmp = compare(manifest.version, currentVersion);
    if (versionCmp === 0 && currentBuild > 0 && manifest.build !== currentBuild) {
      throw makeUpdateError(
        'manifest',
        `Same version v${manifest.version} published with mismatched build (${manifest.build} !== ${currentBuild})`,
        { reason: 'same-version-build-mismatch' }
      );
    }
    if (versionCmp > 0 && currentBuild > 0 && manifest.build <= currentBuild) {
      throw makeUpdateError(
        'manifest',
        `Newer version v${manifest.version} has non-monotonic build (${manifest.build} <= ${currentBuild})`,
        { reason: 'non-monotonic-build' }
      );
    }
  }

  if (checkCompatibility && versionCmp > 0) {
    checkManifestCompatibility(manifest, {
      nodeVersion,
      macOSVersion,
      codexVersion,
      configSchema,
      runtimeProtocol,
    });
  }

  const zipAsset = manifest.assets.find(a => a.kind === 'zip' && (a.platform === 'darwin' || a.platform === 'any')) || null;

  return Object.freeze({
    ...manifest,
    signature: Object.freeze(verifiedSig),
    zipAsset,
    isNewer: versionCmp > 0,
    isSameVersion: versionCmp === 0,
    tag: 'v' + manifest.version,
  });
}

export function generateEd25519KeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    publicKey,
    privateKey,
    publicKeyBase64: exportRawPublicKeyBase64(publicKey),
    keyId: publicKeyFingerprint(publicKey),
  };
}

export function getHostPlatformInfo() {
  return {
    nodeVersion: process.versions.node,
    macOSVersion: detectMacOSVersion(),
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
  };
}
