/* Codex Prism · GPL-3.0-only · Files are selected by the normalized config, never by an arbitrary path. */
import fs from 'node:fs';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '../config/schema.mjs';
import { readBoundedFileSync, resolveWallpaperFilePath } from '../config/store.mjs';
import { SPECTRUM, readSpectrumAsset, spectrumVideo, spectrumReading } from '../config/spectrum.mjs';

const mediaLimit = wp => wp.kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;

export function activeMediaKey(cfg, homeDir) {
  const wp = cfg.wallpaper;
  if (!cfg.enabled || !wp.enabled || wp.scene || !wp.file) return '';
  if (wp.file === SPECTRUM.file) return SPECTRUM.file + (cfg.smartVideo ? '' : ':single');
  try {
    const full = resolveWallpaperFilePath(wp.file, homeDir);
    if (!full) return '';
    const st = fs.lstatSync(full);
    if (!st.isFile() || !st.size || st.size > mediaLimit(wp)) return '';
    return wp.file + ':' + st.size + ':' + Math.trunc(st.mtimeMs);
  } catch {
    return '';
  }
}

export function selectWallpaperFile(wallpaper, patch) {
  const selected = patch.file === SPECTRUM.file ? SPECTRUM : wallpaper.library.find(x => x.file === patch.file);
  for (const field of ['library', 'file', 'mime', 'kind', 'name']) delete patch[field];
  if (selected) Object.assign(patch, selected);
}

// Only our two hash-checked files use this 12 x 1 s fragmented layout.
// Read top-level box lengths once instead of scanning large blobs in each renderer.
function boundaries(bytes) {
  const offsets=[];
  for(let at=0; at<bytes.length;) {
    const length=bytes.readUInt32BE(at);
    if (length<8 || at+length>bytes.length) throw new Error('Invalid Spectrum fragment');
    if (bytes.toString('ascii',at+4,at+8)==='moof') offsets.push(at);
    at+=length;
  }
  if (offsets.length!==12) throw new Error('Unexpected Spectrum duration');
  return [...offsets,bytes.length];
}

// Deliver each slice separately so a full base64 string is never allocated by the daemon.
// The renderer consumes and deletes this per-window queue in __codexPrismApplyHostState.
export async function transferWallpaper(session, cfg, homeDir, isStopping = () => false, { yieldMs = 0 } = {}) {
  async function evaluate(expression) {
    if (session.closed || isStopping()) throw Error('Transfer interrupted');
    await session.evaluate(expression);
    if (session.closed || isStopping()) throw Error('Transfer interrupted');
  }
  const file = cfg.wallpaper.file;
  const bytes = file === SPECTRUM.file
    ? readSpectrumAsset(spectrumVideo)
    : readBoundedFileSync(resolveWallpaperFilePath(file, homeDir), mediaLimit(cfg.wallpaper));
  await evaluate('window.__codexPrismIncomingMedia = []; true;');
  if (!bytes) return;
  const queue='window.__codexPrismIncomingMedia';
  async function send(data, target) {
    // Keep each slice 150 KB (multiple of 3) to bound peak renderer decode memory,
    // while batching 6 slices per .push(...) call to cut CDP round-trips by 6x.
    const chunkBytes=150_000;
    const slicesPerCall=6;
    const slices=[];
    for(let offset=0; offset<data.length; offset+=chunkBytes) {
      slices.push(JSON.stringify(data.toString('base64',offset,offset+chunkBytes)));
      if(slices.length>=slicesPerCall) {
        await evaluate(`${target}.push(${slices.join(',')}); true;`);
        slices.length=0;
        if (yieldMs > 0) await new Promise(r => setTimeout(r, yieldMs));
      }
    }
    if(slices.length) await evaluate(`${target}.push(${slices.join(',')}); true;`);
  }
  await send(bytes,queue);
  if(file===SPECTRUM.file) {
    const low=cfg.smartVideo ? readSpectrumAsset(spectrumReading) : null;
    const index=[boundaries(bytes),low && boundaries(low)];
    await evaluate(queue+'.index='+JSON.stringify(index)+'; '+queue+'.low=[]; true;');
    if(low) await send(low,queue+'.low');
  }
}
