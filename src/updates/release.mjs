/* Codex Prism · GPL-3.0-only · Release project identity & semver comparison helpers. */

export const PROJECT = 'Rentrer/codex-prism-mac';
export const validVersion = v => typeof v === 'string' && /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
export function compare(a, b) {
  if (!validVersion(a) || !validVersion(b)) throw Error('version');
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
