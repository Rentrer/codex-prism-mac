/**
 * Codex Prism — Unit Test Suite (node:test)
 * Licensed under GPL-3.0-only
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { isEligibleCodexTarget } from '../src/cdp/target-filter.mjs';
import { createDefaultConfig, normalizeConfig } from '../src/config/schema.mjs';
import { clearWallpaper, readConfig, saveWallpaperBuffer, updateConfigPatch } from '../src/config/store.mjs';
import { compileRuntimeBundle } from '../src/runtime/bundle-compiler.mjs';
import { buildLauncherScript } from '../src/platform/mac-launcher.mjs';
import { formatDoctorReport } from '../src/tools/mac-manager.mjs';
import { inspectPrismLayout } from '../src/tools/probe-codex-compat.mjs';
import { runPrivacyAndLicenseGate } from '../src/tools/privacy-gate.mjs';

test('schema normalization clamps ranges and rejects unsafe filenames', () => {
  const norm = normalizeConfig({
    darkPalette: 'invalid',
    wallpaper: {
      enabled: true,
      file: '../../secret.png',
      mime: 'image/png',
      dim: 999,
      blur: -5,
      convOverlay: 120,
    },
    mascot: {
      species: 'dragon_unknown',
      size: 'sm',
    },
  });
  assert.equal(norm.darkPalette, 'obsidian');
  assert.equal(norm.wallpaper.file, '');
  assert.equal(norm.wallpaper.enabled, false);
  assert.equal(norm.wallpaper.kind, 'none');
  assert.equal(norm.wallpaper.dim, 90);
  assert.equal(norm.wallpaper.blur, 0);
  assert.equal(norm.wallpaper.convOverlay, 85);
  assert.equal(norm.mascot.species, 'cat');
  assert.equal(norm.mascot.size, 'sm');
  assert.equal(norm.quotaDisplay, 'smart');
  assert.equal(normalizeConfig({ quotaDisplay: 'both' }).quotaDisplay, 'both');
  assert.equal(normalizeConfig({ quotaDisplay: 'bogus' }).quotaDisplay, 'smart');
});

test('target filter accepts main & detached windows while rejecting avatar-overlay and devtools', () => {
  assert.equal(
    isEligibleCodexTarget({
      type: 'page',
      url: 'app://-/index.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:53749/devtools/page/1',
    }),
    true
  );
  assert.equal(
    isEligibleCodexTarget({
      type: 'page',
      url: 'app://-/detached-window.html?threadId=123',
      webSocketDebuggerUrl: 'ws://127.0.0.1:53749/devtools/page/2',
    }),
    true
  );
  assert.equal(
    isEligibleCodexTarget({
      type: 'page',
      url: 'app://-/index.html?initialRoute=/avatar-overlay',
      webSocketDebuggerUrl: 'ws://127.0.0.1:53749/devtools/page/3',
    }),
    false
  );
  assert.equal(
    isEligibleCodexTarget({
      type: 'page',
      url: 'devtools://devtools/bundled/inspector.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:53749/devtools/page/4',
    }),
    false
  );
});

test('runtime bundle compiles with valid JavaScript syntax and no unresolved placeholders', () => {
  const { version, script } = compileRuntimeBundle(createDefaultConfig());
  assert.match(version, /^[0-9a-f]{12}$/);
  assert.equal(script.includes('__CODEX_PRISM_VERSION__'), false);
  assert.equal(script.includes('__CODEX_PRISM_CSS__'), false);
  assert.equal(script.includes('__CODEX_PRISM_INITIAL_CONFIG__'), false);
  assert.doesNotThrow(() => new Function(script));
});

test('store persists config and wallpaper atomically in isolated temp dir', () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-prism-test-'));
  try {
    const def = readConfig(tmpHome);
    assert.equal(def.darkPalette, 'obsidian');

    const patched = updateConfigPatch({ darkPalette: 'warm', mascot: { species: 'whale' } }, tmpHome);
    assert.equal(patched.darkPalette, 'warm');
    assert.equal(patched.mascot.species, 'whale');

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const saved = saveWallpaperBuffer({ buffer: fakePng, name: 'test.png', mime: 'image/png' }, tmpHome);
    assert.equal(saved.config.wallpaper.enabled, true);
    assert.equal(saved.config.wallpaper.kind, 'image');
    assert.equal(fs.existsSync(saved.target), true);

    const cleared = clearWallpaper(tmpHome);
    assert.equal(cleared.wallpaper.enabled, false);
    assert.equal(cleared.wallpaper.file, '');
    assert.equal(fs.existsSync(saved.target), false);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('only pinned wallpaper assets pass the media check and stray binaries are rejected', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-support-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const assets = path.join(dir, 'assets/spectrum');
  fs.mkdirSync(assets, { recursive: true });
  fs.writeFileSync(path.join(assets, 'Prism-Spectrum.mp4'), 'changed');
  fs.writeFileSync(path.join(assets, 'other.mp4'), 'other');
  const { errors } = runPrivacyAndLicenseGate({ rootDir: dir });
  assert.ok(errors.some(msg => msg.includes('modified wallpaper asset: assets/spectrum/Prism-Spectrum.mp4')));
  assert.ok(errors.some(msg => msg.includes('media artifact inside repository: assets/spectrum/other.mp4')));
});

test('privacy and GPL-3.0 compliance gate passes cleanly', () => {
  const res = runPrivacyAndLicenseGate();
  assert.equal(res.ok, true, `Gate errors: ${res.errors.join('; ')}`);
});

test('gate CLI checks the tree even through a symlinked directory', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-gate-'));
  const link = path.join(tmp, 'checkout');
  t.after(() => {
    if (fs.existsSync(link)) fs.unlinkSync(link);
    fs.rmdirSync(tmp);
  });
  fs.symlinkSync(path.resolve(import.meta.dirname, '..'), link, process.platform === 'win32' ? 'junction' : 'dir');
  const result = execFileSync(process.execPath, [path.join(link, 'src/tools/privacy-gate.mjs')], { encoding: 'utf8' });
  assert.ok(result.trim(), 'gate returned success without checking the tree');
  const report = JSON.parse(result);
  assert.equal(report.ok, true);
  assert.ok(report.checkedFiles > 0);
});

test('compiled runtime CSS and compat probe cover Codex 26.1212 shell rules', () => {
  const { script } = compileRuntimeBundle(createDefaultConfig());
  assert.ok(script.includes('[data-composer-body]'), 'expected 26.1212 composer body wallpaper transparency rule');
  assert.ok(script.includes('.app-shell-left-panel'), 'expected 26.1212 left panel sidebar blur rule');
  assert.ok(script.includes('[data-settings-panel] .electron\\\\:bg-surface:not(.settings-dialog-content)'), 'expected full-page settings surface transparency rule');
  assert.ok(script.includes('[data-settings-panel] .sticky.bg-surface'), 'expected settings sticky controls transparency rule');
  const probeSrc = inspectPrismLayout.toString();
  assert.ok(probeSrc.includes('left-panel-261212'));
  assert.ok(probeSrc.includes('workspaceOpaque'));
  assert.ok(probeSrc.includes('composerBodyOpaque'));
  assert.ok(probeSrc.includes('settingsSurfaceOpaque'));
});

test('macOS interactive launcher script handles bare Codex and stuck startup recovery', () => {
  const script = buildLauncherScript({
    nodeExe: '/opt/homebrew/bin/node',
    cliPath: '/tmp/codex-prism/bin/codex-prism.mjs',
    interactive: true,
  });
  assert.ok(script.includes('"bareCodexRunning": true'));
  assert.ok(script.includes('"stuckStartup": true'));
  assert.ok(script.includes('launch --restart'));
});

test('doctor formatter produces readable reports for healthy and degraded states', () => {
  const healthy = formatDoctorReport({
    ok: true,
    nodeVersion: 'v22.14.0',
    launcherAppExists: true,
    launcherAppPath: '/tmp/Applications/Codex (Prism).app',
    package: { ok: true, bundlePath: '/Applications/ChatGPT.app', version: '26.1212.1' },
    daemonPid: 4321,
    daemonAlive: true,
    scheduledTask: { exists: true, loaded: true, state: 'running' },
    endpoint: { reachable: true, port: 9341, source: 'process' },
    state: { status: 'ready', attachedWindows: 1, bundleVersion: 'abc123def456' },
    compatProbe: {
      ok: true,
      theme: 'dark',
      prismVersion: 'abc123def456',
      missingRequired: [],
      layout: {
        sidebar: 'left-panel-261212',
        sidebarBlur: true,
        workspaceClear: true,
        composerBodyClear: true,
        visibleTitlebars: 1,
        issues: [],
      },
    },
    dataDir: '/tmp/.codex-prism',
  });
  assert.ok(healthy.includes('Codex 26.1212 新壳层'));
  assert.ok(healthy.includes('一切正常'));

  const degraded = formatDoctorReport({
    ok: false,
    nodeVersion: 'v20.11.0',
    launcherAppExists: false,
    package: { ok: true, bundlePath: '/Applications/ChatGPT.app', bareCodexRunning: true, running: true },
    daemonPid: 0,
    daemonAlive: false,
    scheduledTask: { exists: false, loaded: false },
    endpoint: { reachable: false, port: 0 },
    state: null,
    compatProbe: {
      ok: false,
      theme: 'dark',
      prismVersion: null,
      missingRequired: [],
      layout: {
        sidebar: 'left-panel-261212',
        sidebarBlur: false,
        workspaceClear: false,
        composerBodyClear: false,
        visibleTitlebars: 1,
        issues: ['workspaceOpaque', 'composerBodyOpaque'],
      },
    },
    dataDir: '/tmp/.codex-prism',
  });
  assert.ok(degraded.includes('普通模式运行'));
  assert.ok(degraded.includes('workspaceOpaque'));
  assert.ok(degraded.includes('composerBodyOpaque'));
  assert.ok(degraded.includes('建议操作'));
});

test('double-clickable macOS manager command exists and is executable', () => {
  const cmdPath = path.resolve(import.meta.dirname, '..', 'Codex-Prism-Manager.command');
  assert.equal(fs.existsSync(cmdPath), true);
  const st = fs.statSync(cmdPath);
  assert.ok((st.mode & 0o111) !== 0, 'Codex-Prism-Manager.command should be executable');
});
