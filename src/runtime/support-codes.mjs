/* Codex Prism (macOS) · GPL-3.0-only
 * Maintainer-supplied reward images may be pinned here; left empty by default. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const supportImages = [];

export function readSupportCode(asset, rootDir = root) {
  try {
    const bytes = readFileSync(join(rootDir, asset.file));
    if (createHash('sha256').update(bytes).digest('hex') === asset.sha256) {
      return 'data:' + asset.mime + ';base64,' + bytes.toString('base64');
    }
  } catch {
    // A missing image must not disable the rest of the dock.
  }
  return null;
}
