/* Codex Prism · GPL-3.0-only · Browser launch resolver unit tests. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChromiumLaunchOptions } from './browser-launch.mjs';

test('resolveChromiumLaunchOptions honors explicit PRISM_BROWSER_PATH first', () => {
  const opts = resolveChromiumLaunchOptions(
    { executablePath: () => '/bundled/chromium' },
    { env: { PRISM_BROWSER_PATH: ' /custom/chrome ' }, platform: 'darwin', existsSync: () => true }
  );
  assert.deepEqual(opts, { executablePath: '/custom/chrome' });
});

test('resolveChromiumLaunchOptions prefers bundled Playwright Chromium when installed', () => {
  const opts = resolveChromiumLaunchOptions(
    { executablePath: () => '/cache/chromium' },
    { env: {}, platform: 'darwin', existsSync: (p) => p === '/cache/chromium' }
  );
  assert.deepEqual(opts, {});
});

test('resolveChromiumLaunchOptions falls back to installed macOS browser when bundled Chromium is missing', () => {
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const opts = resolveChromiumLaunchOptions(
    { executablePath: () => '/missing/chromium' },
    { env: {}, platform: 'darwin', existsSync: (p) => p === chrome }
  );
  assert.deepEqual(opts, { executablePath: chrome });
});

test('resolveChromiumLaunchOptions preserves msedge channel on non-macOS when bundled Chromium is missing', () => {
  const opts = resolveChromiumLaunchOptions(
    { executablePath: () => '/missing/chromium' },
    { env: {}, platform: 'win32', existsSync: () => false }
  );
  assert.deepEqual(opts, { channel: 'msedge' });
});
