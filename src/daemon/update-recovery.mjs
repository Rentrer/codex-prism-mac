/* Codex Prism (macOS) · GPL-3.0-only · Post-Codex-update automatic recovery.
 * Inspired by XiGuaOhh/codex-prism (#14) and adapted for macOS osascript & LaunchAgent daemon. */
import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { launchCodexWithCdp, probeCodexPackage } from '../platform/codex-env.mjs';

const execFileAsync = promisify(execFile);
const OSASCRIPT = '/usr/bin/osascript';

export const ARMED_RECOVERY_WINDOW_MS = 10 * 60 * 1000;
const PROMPT_TIMEOUT_SEC = 90;

function detectLocale(preferredLanguage = '') {
  const pref = String(preferredLanguage || '').trim();
  if (pref && pref !== 'auto') return pref;
  try {
    const intl = Intl.DateTimeFormat().resolvedOptions().locale;
    if (intl) return intl;
  } catch {}
  return process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || 'en';
}

export function buildRecoveryDialogScript(language = '') {
  const isZh = detectLocale(language).toLowerCase().startsWith('zh');
  if (isZh) {
    return [
      'set res to display dialog "Codex 更新或重启后，Prism 暂时无法连接。是否在你下次正常退出 Codex 后自动以 Prism 模式重开一次？请先保存工作。选择「是」后，请在 10 分钟内按 ⌘Q 退出 Codex。选择「否」或 90 秒无操作将跳过本次恢复。" with title "Codex Prism" buttons {"否", "是"} default button "否" cancel button "否" giving up after ' + PROMPT_TIMEOUT_SEC,
      'if gave up of res then return "timeout"',
      'if button returned of res is "是" then return "yes"',
      'return "no"',
    ].join('\n');
  }
  return [
    'set res to display dialog "Prism cannot connect after a Codex update or restart. Reopen Codex once with Prism after you quit normally? Save your work first. After choosing Yes, quit Codex (Cmd+Q) within 10 minutes. No or a 90-second timeout skips recovery." with title "Codex Prism" buttons {"No", "Yes"} default button "No" cancel button "No" giving up after ' + PROMPT_TIMEOUT_SEC,
    'if gave up of res then return "timeout"',
    'if button returned of res is "Yes" then return "yes"',
    'return "no"',
  ].join('\n');
}

export async function promptForRecovery({ language = '', signal } = {}) {
  const script = buildRecoveryDialogScript(language);
  try {
    const { stdout } = await execFileAsync(
      OSASCRIPT,
      ['-e', script],
      { encoding: 'utf8', timeout: (PROMPT_TIMEOUT_SEC + 15) * 1000, signal }
    );
    return String(stdout || '').trim() === 'yes';
  } catch (err) {
    // AppleScript returns exit code 1 with error -128 when user clicks Cancel ("No"/"否") or presses Esc.
    const msg = String(err?.stderr || err?.message || '');
    if (msg.includes('-128') || /user canceled/i.test(msg)) return false;
    throw err;
  }
}

function versionStamp(info) {
  const v = String(info?.version || '').trim();
  const b = String(info?.build || '').trim();
  return v || b ? `${v}#${b}` : '';
}

function pidSignature(info) {
  const pids = Array.isArray(info?.mainPids)
    ? [...info.mainPids].filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b)
    : [];
  return pids.join(',');
}

// Polling continues while the user decides. Ignore replies for an obsolete attempt.
export function createUpdateRecovery({
  homeDir = os.homedir(),
  signal,
  log = () => {},
  getLanguage = () => 'auto',
  ask = ({ language, signal: promptSignal } = {}) => promptForRecovery({ language, signal: promptSignal }),
  launch = () => launchCodexWithCdp({ restart: false, homeDir }),
  probe = () => probeCodexPackage({ force: true, homeDir, signal }),
  onLaunched = null,
  now = Date.now,
} = {}) {
  const seen = new Set();
  let pending = null;
  let lastKnownVersion = '';
  let hadAttachedSession = false;
  let launching = false;

  return function tick(info) {
    if (signal?.aborted || !info?.ok) return;

    if (pending?.armed && now() >= pending.expiresAt) {
      pending = null;
      log('Prism recovery expired');
    }

    const ver = versionStamp(info);
    const mainCount = Array.isArray(info.mainPids)
      ? info.mainPids.length
      : (info.running ? 1 : 0);
    const activePorts = Array.isArray(info.cdpPorts) ? info.cdpPorts.length : 0;
    const isAttached = !info.bareCodexRunning && activePorts > 0;

    if (isAttached) {
      hadAttachedSession = true;
      if (ver) lastKnownVersion = ver;
      pending = null;
      return;
    }

    const versionChanged = Boolean(ver && lastKnownVersion && ver !== lastKnownVersion);
    const isBare = Boolean(info.bareCodexRunning && mainCount > 0);

    if (!isBare) {
      const shouldRun = Boolean(pending?.armed && mainCount === 0 && activePorts === 0 && !launching);
      pending = null;
      if (ver && !lastKnownVersion) lastKnownVersion = ver;
      if (shouldRun) {
        launching = true;
        Promise.resolve()
          .then(async () => {
            if (signal?.aborted) return;
            const current = await probe();
            if (signal?.aborted) return;
            if (!current?.ok) {
              log('Prism recovery check unavailable');
              return;
            }
            const curMains = Array.isArray(current.mainPids)
              ? current.mainPids.length
              : (current.running ? 1 : 0);
            const curPorts = Array.isArray(current.cdpPorts) ? current.cdpPorts.length : 0;
            if (curMains > 0 || curPorts > 0) return;
            const res = await launch();
            if (res?.ok && res?.launched) {
              log(`Prism recovery launched Codex on CDP port ${res.port || 'managed'}`);
              try { onLaunched?.(res); } catch {}
            } else if (res?.ok && res?.alreadyDebuggable) {
              log('Prism recovery skipped: Codex already debuggable');
            } else {
              log('Prism recovery failed: ' + (res?.error || res?.message || 'unknown error'));
            }
          })
          .catch((err) => {
            log('Prism recovery failed: ' + (err?.message || String(err)));
          })
          .finally(() => {
            launching = false;
          });
      }
      return;
    }

    // Bare Codex is running. Only prompt if Codex actually updated (version/build changed)
    // or if this daemon previously held an attached Prism session in this run.
    if (!versionChanged && !hadAttachedSession) {
      if (ver && !lastKnownVersion) lastKnownVersion = ver;
      return;
    }

    const key = `${ver || 'unknown'}@${pidSignature(info) || 'bare'}`;
    // Require a second consecutive bare probe to give the CDP endpoint time to bind.
    if (pending?.key !== key) {
      pending = { key, armed: false, expiresAt: 0 };
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    if (ver) lastKnownVersion = ver;

    const attempt = pending;
    let reply;
    try {
      reply = Promise.resolve(ask({
        language: getLanguage(),
        version: info.version || '',
        build: info.build || '',
        signal,
      }));
    } catch (err) {
      log('Prism prompt failed: ' + (err?.message || String(err)));
      return;
    }
    reply.then((ok) => {
      if (signal?.aborted || pending !== attempt) return;
      attempt.armed = Boolean(ok);
      if (attempt.armed) attempt.expiresAt = now() + ARMED_RECOVERY_WINDOW_MS;
      log('Prism recovery ' + (ok ? 'armed' : 'skipped'));
    }).catch((err) => {
      if (signal?.aborted) return;
      log('Prism prompt failed: ' + (err?.message || String(err)));
    });
  };
}
