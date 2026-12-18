/* Codex Prism · GPL-3.0-only */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { safeStat, safeInt } from './utils.mjs';

const modelCache = new Map(); // filePath -> { stamp, models }
function normalizeModelEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const slug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const displayName = typeof raw.display_name === 'string' ? raw.display_name.trim() : slug;
  if (!slug && !displayName) return null;
  const contextWindow = safeInt(raw.context_window);
  const effectivePercent = safeInt(raw.effective_context_window_percent) ?? 95;
  const effectiveContextWindow = contextWindow
    ? Math.round((contextWindow * Math.min(100, Math.max(50, effectivePercent))) / 100)
    : null;
  const supportedEfforts = Array.isArray(raw.supported_reasoning_levels)
    ? raw.supported_reasoning_levels
        .map((item) => (typeof item === 'string' ? item : item?.effort))
        .filter((x) => typeof x === 'string' && x.trim())
    : [];
  const modalities = Array.isArray(raw.input_modalities)
    ? raw.input_modalities.filter((x) => typeof x === 'string' && x.trim())
    : [];
  return {
    slug: slug || displayName.toLowerCase(),
    displayName: displayName || slug,
    visibility: typeof raw.visibility === 'string' ? raw.visibility : 'list',
    contextWindow,
    effectivePercent,
    effectiveContextWindow,
    defaultEffort: typeof raw.default_reasoning_level === 'string' ? raw.default_reasoning_level : '',
    supportedEfforts,
    modalities,
  };
}

export function readCodexModelCatalog(homeDir = os.homedir()) {
  const codexDir = path.join(homeDir, '.codex');
  const candidates = [
    path.join(codexDir, 'models_cache.json'),
    path.join(codexDir, 'models_cache.codex_work_desktop.json'),
  ];
  for (const filePath of candidates) {
    const stat = safeStat(filePath);
    if (!stat || !stat.isFile()) continue;
    const stamp = `${stat.mtimeMs}/${stat.size}`;
    const cached = modelCache.get(filePath);
    if (cached && cached.stamp === stamp) return cached.models;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const models = (Array.isArray(parsed?.models) ? parsed.models : [])
        .map(normalizeModelEntry)
        .filter(Boolean);
      modelCache.set(filePath, { stamp, models });
      return models;
    } catch {
      // Ignore malformed cache and try fallback
    }
  }
  return [];
}
