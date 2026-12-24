/* Codex Prism · GPL-3.0-only · 2026-12-14 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { usageParts, taskParts, quotaPart, vialParts, homeParts } from '../../src/runtime/bundle-compiler.mjs';

export function runtimeParts(parts) {
  const read = name => fs.readFileSync(new URL('../../src/runtime/'+name,import.meta.url),'utf8');
  const css = parts === vialParts ? 'const VIAL_POPOVER_CSS = '+JSON.stringify(read('vial/popover.css'))+';\n' : '';
  const shared = parts === taskParts || parts === vialParts ? [...usageParts] : [];
  if (parts === vialParts || parts === homeParts) shared.push(quotaPart);
  return css + [...shared,...parts].map(read).join('\n;\n');
}

export function isolated(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-prism-gallery-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
