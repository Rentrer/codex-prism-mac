/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotRoster({ min, clamp, hasOwn }) {
  // Mascot roster codec (5 presets + dual alias, 0/1 flags, max 4)
  const MASCOT_SPECIES_ORDER = ['c', 'k', 'd', 'w'];
  const MASCOT_MAX_PER_SPECIES = 1;
  const MASCOT_MAX_TOTAL = 4;
  const mkR = (c, k, d, w, m) => ({ c, k, d, w, minis: !!m });
  const MASCOT_PRESET_MAP = { off: mkR(0, 0, 0, 0), crab: mkR(1, 1, 0, 0), dual: mkR(1, 1, 0, 0), minis: mkR(1, 1, 0, 0, 1), quad: mkR(1, 1, 1, 1), 'quad-minis': mkR(1, 1, 1, 1, 1) };

  function parseMascotSpec(raw) {
    if (raw === false) return mkR(0, 0, 0, 0);
    if (typeof raw !== 'string') return null;
    if (hasOwn(MASCOT_PRESET_MAP, raw)) return { ...MASCOT_PRESET_MAP[raw] };
    if (!raw.startsWith('r:') || raw.length <= 2) return null;
    const m = /^r:(?:([ckdw][0-4](?:,[ckdw][0-4])*)?(\+m)?)$/.exec(raw);
    if (!m) return null;
    const out = mkR(0, 0, 0, 0, m[2]);
    const seen = new Set();
    let rawTotal = 0;
    let total = 0;
    if (m[1]) {
      for (const tok of m[1].split(',')) {
        const sp = tok[0];
        const cnt = Number(tok.slice(1));
        if (seen.has(sp) || !Number.isInteger(cnt) || cnt < 0 || cnt > 4) return null;
        seen.add(sp);
        rawTotal += cnt;
        const clamped = cnt > 0 ? 1 : 0;
        out[sp] = clamped;
        total += clamped;
      }
    }
    if (rawTotal > 6 || total > MASCOT_MAX_TOTAL) return null;
    return out;
  }

  function encodeMascotSpec(spec) {
    const src = spec && typeof spec === 'object' ? spec : {};
    const counts = { c: 0, k: 0, d: 0, w: 0 };
    let rem = MASCOT_MAX_TOTAL;
    for (const sp of MASCOT_SPECIES_ORDER) {
      const n = clamp(Number(src[sp]) > 0 ? 1 : 0, 0, min(MASCOT_MAX_PER_SPECIES, rem));
      counts[sp] = n;
      rem -= n;
    }
    const minis = Boolean(src.minis);
    const total = counts.c + counts.k + counts.d + counts.w;
    if (total === 0 && !minis) return 'off';
    if (counts.c === 1 && counts.k === 1 && counts.d === 0 && counts.w === 0) return minis ? 'minis' : 'crab';
    if (counts.c === 1 && counts.k === 1 && counts.d === 1 && counts.w === 1) return minis ? 'quad-minis' : 'quad';
    const parts = [];
    for (const sp of MASCOT_SPECIES_ORDER) {
      if (counts[sp] > 0) parts.push(sp + counts[sp]);
    }
    return 'r:' + parts.join(',') + (minis ? '+m' : '');
  }

  function normalizeMascotValue(raw, fallback = 'crab') {
    const parsed = parseMascotSpec(raw);
    return parsed ? encodeMascotSpec(parsed) : fallback;
  }

  function isValidMascotValue(raw) {
    return typeof raw === 'string' && parseMascotSpec(raw) !== null;
  }

  return { MASCOT_SPECIES_ORDER, MASCOT_MAX_PER_SPECIES, MASCOT_MAX_TOTAL, parseMascotSpec, encodeMascotSpec,
    normalizeMascotValue, isValidMascotValue };
}
