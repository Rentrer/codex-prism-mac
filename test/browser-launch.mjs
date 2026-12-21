/* Codex Prism · GPL-3.0-only · Shared browser launch resolver for Playwright tests. */
import fs from 'node:fs';

const MAC_BROWSER_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

export function resolveChromiumLaunchOptions(chromium, {
  env = process.env,
  platform = process.platform,
  existsSync = fs.existsSync,
} = {}) {
  const custom = typeof env?.PRISM_BROWSER_PATH === 'string' ? env.PRISM_BROWSER_PATH.trim() : '';
  if (custom) return { executablePath: custom };

  try {
    const bundled = chromium?.executablePath?.();
    if (bundled && existsSync(bundled)) return {};
  } catch {}

  if (platform === 'darwin') {
    for (const candidate of MAC_BROWSER_CANDIDATES) {
      if (existsSync(candidate)) return { executablePath: candidate };
    }
    return {};
  }

  return { channel: 'msedge' };
}
