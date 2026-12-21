/**
 * Codex Prism — Single-source Configuration Schema & Sanitization
 * Licensed under GPL-3.0-only (Ported from RMvdesi/obsidian-prism for OpenAI Codex Desktop)
 */

import { SPECTRUM } from './spectrum.mjs';

export const LANGUAGES = Object.freeze(['auto', 'zh-CN', 'en']);
export const DARK_PALETTES = Object.freeze(['obsidian', 'warm', 'host']);
export const LIGHT_PRESETS = Object.freeze(['crystal', 'alabaster', 'host']);
export const MOTION_LEVELS = Object.freeze(['ultra', 'smooth', 'reduced', 'off']);
export const CORNER_STYLES = Object.freeze(['balanced', 'soft', 'sharp']);
export const BUBBLE_STYLES = Object.freeze(['prism', 'aura', 'classic']);
export const DARK_AURAS = Object.freeze(['subtle', 'balanced', 'vivid']);
export const DARK_AURA_STYLES = Object.freeze(['prism', 'neon']);
export const QUOTA_DISPLAY_MODES = Object.freeze(['smart', 'both']);
export const WALLPAPER_KINDS = Object.freeze(['none', 'image', 'video']);
export const WALLPAPER_FITS = Object.freeze(['cover', 'contain']);
export const WALLPAPER_POSITIONS = Object.freeze(['center', 'top', 'bottom', 'left', 'right']);
export const MASCOT_SPECIES = Object.freeze(['cat', 'clawd', 'whale', 'dragon']);
export const SCENES = Object.freeze(['aurora', 'ember', 'moon', 'mist', 'dune', 'lagoon']);
export const HABITATS = Object.freeze(['auto', 'lamp', 'lantern', 'candle', 'campfire', 'crystal', 'starjar', 'cactus', 'hourglass', 'coffee', 'books', 'vinyl']);
export const WEATHER_MODES = Object.freeze(['off', 'auto', 'snow', 'rain', 'fireflies', 'sakura', 'leaves']);
export const MAX_LIBRARY = 16;
export const MASCOT_SIZES = Object.freeze(['sm', 'md']);

export const ALLOWED_IMAGE_MIMES = Object.freeze([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);
export const ALLOWED_VIDEO_MIMES = Object.freeze(['video/mp4', 'video/webm']);

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const FONT_PRESETS = Object.freeze({
  ui: Object.freeze(['default', '-apple-system', 'SF Pro Text', 'PingFang SC', 'Inter', 'Helvetica Neue', 'system-ui']),
  code: Object.freeze(['default', 'SF Mono', 'JetBrains Mono', 'Fira Code', 'Menlo', 'Monaco', 'monospace']),
});

const balanced = {
  motionLevel:'smooth', performanceMode:false, adaptiveFps:true, highRefresh:true,
  freezeOnScroll:true, onDemand:true, smartVideo:true, blurSaver:true, inputPriority:true, deepSleep:true,
};
export const PERFORMANCE_PRESETS = {
  light: {...balanced, motionLevel:'reduced', performanceMode:true, highRefresh:false},
  balanced,
  full: {...balanced, motionLevel:'ultra', freezeOnScroll:false, onDemand:false, smartVideo:false},
};

function performanceRestore(value) {
  const keys = Object.keys(balanced);
  if (!value || !keys.every(k => k === 'motionLevel' ? MOTION_LEVELS.includes(value[k]) : typeof value[k] === 'boolean')) return null;
  return Object.fromEntries(keys.map(k => [k,value[k]]));
}

export function createDefaultConfig() {
  return {
    enabled: true,
    autoCheckUpdates: true,
    language: 'auto',
    themeMode: 'auto',
    darkPalette: 'obsidian',
    accent: 'follow',
    autoTint: true,
    liquidGlass: true,
    glassStrength: 58,
    contextVial: true,
    quotaDisplay: 'smart',
    hideNativeRing: true,
    contextWarning: 80,
    effortGlow: false,
    performanceRestore: null,
    homeLayout: 'studio',
    homeStudio: true,
    intensity: 78,
    ripple: 'home',
    dockWidth: 424,
    hiddenTabs: [],
    keepOpen: false,
    lightPreset: 'crystal',
    motionLevel: 'smooth',
    smoothCaret: true,
    performanceMode: false,
    adaptiveFps: true,
    freezeOnScroll: true,
    longChat: true,
    blurSaver: true,
    batterySaver: false,
    inputPriority: true,
    onDemand: true,
    smartVideo: true,
    nativeExport: true,
    dotBackground: true,
    immersiveTitle: true,
    titleStyle: 'veil',
    deepSleep: true,
    highRefresh: true,
    taskFlow: true,
    taskIsland: true,
    petWorkbench: true,
    reduceCodexMotion: false,
    cornerStyle: 'balanced',
    bubbleStyle: 'prism',
    ambientGlow: true,
    darkAura: 'balanced',
    darkAuraStyle: 'prism',
    uiFont: 'default',
    codeFont: 'default',
    codeLigatures: true,
    wallpaper: {
      enabled: false,
      kind: 'none',
      scene: '',
      library: [],
      favorites: [],
      recent: [],
      file: '',
      name: '',
      mime: '',
      dim: 8,
      blur: 0,
      panelAlpha: 38,
      bubbleAlpha: 50,
      convOverlay: 4,
      fit: 'cover',
      position: 'center',
      pauseOnBlur: true,
    },
    mascot: {
      enabled: true,
      hiddenByPreset: false,
      species: 'cat',
      size: 'md',
      sleepOnIdle: true,
      taskReactions: true,
      group: 'pair',
      customTeam: false,
      lineup: [],
      minis: false,
      winter: false,
      winterPets: [...MASCOT_SPECIES],
      snow: false,
      weather: 'off',
      habitat: 'auto',
      season: 'auto',
      daypart: 'auto',
    },
  };
}

function pickEnum(value, allowed, fallback) {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function sanitizeSafeFileName(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..') || trimmed.includes('\0')) {
    return '';
  }
  return /^[A-Za-z0-9._-]{1,128}$/.test(trimmed) ? trimmed : '';
}

function sanitizeDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 128);
}

function sanitizeFontValue(raw) {
  if (typeof raw !== 'string') return 'default';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f;"'<>\\]/g, '').trim().slice(0, 80);
  return cleaned || 'default';
}

export function normalizeConfig(raw) {
  const def = createDefaultConfig();
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const homeLayout = pickEnum(src.homeLayout, ['studio','centered','native'], src.homeStudio === false ? 'centered' : 'studio');
  const wpSrc = src.wallpaper && typeof src.wallpaper === 'object' && !Array.isArray(src.wallpaper) ? src.wallpaper : {};
  const msSrc = src.mascot && typeof src.mascot === 'object' && !Array.isArray(src.mascot) ? src.mascot : {};

  const media = item => {
    const mime = typeof item?.mime === 'string' ? item.mime.trim().toLowerCase() : '';
    const file = sanitizeSafeFileName(item?.file);
    if (!file || ![...ALLOWED_IMAGE_MIMES, ...ALLOWED_VIDEO_MIMES].includes(mime)) return null;
    return { file, name: sanitizeDisplayName(item.name) || file, mime };
  };
  const active = wpSrc.file === SPECTRUM.file ? SPECTRUM : media(wpSrc);
  const unique = new Map();
  // Only imported files count against MAX_LIBRARY. The built-in video stays in Scenes.
  for (const entry of [active, ...(Array.isArray(wpSrc.library) ? wpSrc.library : [])]) {
    const item = media(entry);
    if (item && !unique.has(item.file)) unique.set(item.file, item);
    if (unique.size === MAX_LIBRARY) break;
  }
  const scene = pickEnum(wpSrc.scene, SCENES, '');
  const gallery = new Set([...SCENES, SPECTRUM.file, ...unique.keys()]);
  const subset = (keys, allowed) => [...new Set(Array.isArray(keys) ? keys.filter(k => allowed.has(k)) : [])];

  const species=pickEnum(msSrc.species, MASCOT_SPECIES, def.mascot.species);
  const allowedPets=new Set(MASCOT_SPECIES);
  const lineup=subset(msSrc.lineup,allowedPets);
  if(msSrc.customTeam===true && !lineup.length)lineup.push(species);
  const winterPets=subset(msSrc.winterPets,allowedPets);
  const useDefaultWardrobe=!Array.isArray(msSrc.winterPets) || (msSrc.winter===true && !winterPets.length);

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : def.enabled,
    autoCheckUpdates: typeof src.autoCheckUpdates === 'boolean' ? src.autoCheckUpdates : def.autoCheckUpdates,
    language: pickEnum(src.language, LANGUAGES, def.language),
    themeMode: pickEnum(src.themeMode, ['auto', 'dark', 'light'], def.themeMode),
    accent: pickEnum(src.accent, ['follow', 'cobalt', 'iris', 'amber', 'mono'], def.accent),
    autoTint: typeof src.autoTint === 'boolean' ? src.autoTint : def.autoTint,
    liquidGlass: typeof src.liquidGlass === 'boolean' ? src.liquidGlass : def.liquidGlass,
    glassStrength: clampInt(src.glassStrength, 0, 100, def.glassStrength),
    contextVial: src.contextVial !== false,
    quotaDisplay: pickEnum(src.quotaDisplay, QUOTA_DISPLAY_MODES, def.quotaDisplay),
    hideNativeRing: typeof src.hideNativeRing === 'boolean' ? src.hideNativeRing : def.hideNativeRing,
    contextWarning: [0,75,80,85,90].includes(src.contextWarning) ? src.contextWarning : def.contextWarning,
    effortGlow: src.effortGlow === true,
    performanceRestore: performanceRestore(src.performanceRestore),
    homeLayout,
    homeStudio: homeLayout === 'studio',
    intensity: clampInt(src.intensity, 0, 100, def.intensity),
    ripple: pickEnum(src.ripple, ['off', 'home', 'all'], def.ripple),
    dockWidth: clampInt(src.dockWidth, 380, 560, def.dockWidth),
    hiddenTabs: subset(src.hiddenTabs, new Set(['appearance', 'wallpaper', 'motion', 'mascot'])),
    keepOpen: src.keepOpen === true,
    darkPalette: pickEnum(src.darkPalette, DARK_PALETTES, def.darkPalette),
    lightPreset: pickEnum(src.lightPreset, LIGHT_PRESETS, def.lightPreset),
    motionLevel: pickEnum(src.motionLevel, MOTION_LEVELS, def.motionLevel),
    performanceMode: src.performanceMode === true,
    adaptiveFps: src.adaptiveFps !== false,
    freezeOnScroll: typeof src.freezeOnScroll === 'boolean' ? src.freezeOnScroll : def.freezeOnScroll,
    longChat: src.longChat !== false,
    blurSaver: typeof src.blurSaver === 'boolean' ? src.blurSaver : def.blurSaver,
    batterySaver: src.batterySaver === true,
    inputPriority: typeof src.inputPriority === 'boolean' ? src.inputPriority : def.inputPriority,
    onDemand: typeof src.onDemand === 'boolean' ? src.onDemand : def.onDemand,
    smartVideo: typeof src.smartVideo === 'boolean' ? src.smartVideo : def.smartVideo,
    nativeExport: typeof src.nativeExport === 'boolean' ? src.nativeExport : def.nativeExport,
    dotBackground: src.dotBackground !== false,
    immersiveTitle: src.immersiveTitle !== false,
    titleStyle: pickEnum(src.titleStyle,['clear','mist','veil'],def.titleStyle),
    deepSleep: src.deepSleep !== false,
    highRefresh: src.highRefresh !== false,
    taskFlow: src.taskFlow !== false,
    taskIsland: src.taskIsland !== false,
    petWorkbench: src.petWorkbench !== false,
    reduceCodexMotion: src.reduceCodexMotion === true,
    smoothCaret: typeof src.smoothCaret === 'boolean' ? src.smoothCaret : def.smoothCaret,
    cornerStyle: pickEnum(src.cornerStyle, CORNER_STYLES, def.cornerStyle),
    bubbleStyle: pickEnum(src.bubbleStyle, BUBBLE_STYLES, def.bubbleStyle),
    ambientGlow: typeof src.ambientGlow === 'boolean' ? src.ambientGlow : def.ambientGlow,
    darkAura: pickEnum(src.darkAura, DARK_AURAS, def.darkAura),
    darkAuraStyle: pickEnum(src.darkAuraStyle, DARK_AURA_STYLES, def.darkAuraStyle),
    uiFont: sanitizeFontValue(src.uiFont),
    codeFont: sanitizeFontValue(src.codeFont),
    codeLigatures: typeof src.codeLigatures === 'boolean' ? src.codeLigatures : def.codeLigatures,
    wallpaper: {
      enabled: wpSrc.enabled === true && Boolean(scene || active),
      kind: active ? ALLOWED_VIDEO_MIMES.includes(active.mime) ? 'video' : 'image' : 'none',
      file: active?.file || '',
      name: active?.name || '',
      mime: active?.mime || '',
      scene,
      library: [...unique.values()],
      favorites: subset(wpSrc.favorites, gallery),
      recent: subset(wpSrc.recent, gallery).slice(0, 12),
      dim: clampInt(wpSrc.dim, 0, 90, def.wallpaper.dim),
      blur: clampInt(wpSrc.blur, 0, 24, def.wallpaper.blur),
      panelAlpha: clampInt(wpSrc.panelAlpha, 0, 100, def.wallpaper.panelAlpha),
      bubbleAlpha: clampInt(wpSrc.bubbleAlpha, 0, 100, def.wallpaper.bubbleAlpha),
      convOverlay: clampInt(wpSrc.convOverlay, 0, 85, def.wallpaper.convOverlay),
      fit: pickEnum(wpSrc.fit, WALLPAPER_FITS, def.wallpaper.fit),
      position: pickEnum(wpSrc.position, WALLPAPER_POSITIONS, def.wallpaper.position),
      pauseOnBlur: typeof wpSrc.pauseOnBlur === 'boolean' ? wpSrc.pauseOnBlur : def.wallpaper.pauseOnBlur,
    },
    mascot: {
      enabled: typeof msSrc.enabled === 'boolean' ? msSrc.enabled : def.mascot.enabled,
      hiddenByPreset: msSrc.enabled === false && msSrc.hiddenByPreset === true,
      species,
      customTeam: msSrc.customTeam===true,
      lineup,
      size: pickEnum(msSrc.size, MASCOT_SIZES, def.mascot.size),
      taskReactions: typeof msSrc.taskReactions === 'boolean' ? msSrc.taskReactions : def.mascot.taskReactions,
      group: pickEnum(msSrc.group, ['solo', 'pair', 'quad'], def.mascot.group),
      minis: msSrc.minis === true,
      winter: msSrc.winter === true,
      winterPets: useDefaultWardrobe ? def.mascot.winterPets : winterPets,
      // v0.2.0 stored the outfit and typing snow under a single switch.
      snow: (() => {
        const legacySnow = typeof msSrc.snow === 'boolean' ? msSrc.snow : msSrc.winter === true;
        const weather = pickEnum(msSrc.weather, WEATHER_MODES, '');
        return weather ? weather === 'snow' : legacySnow;
      })(),
      weather: (() => {
        const legacySnow = typeof msSrc.snow === 'boolean' ? msSrc.snow : msSrc.winter === true;
        return pickEnum(msSrc.weather, WEATHER_MODES, legacySnow ? 'snow' : 'off');
      })(),
      season: pickEnum(msSrc.season, ['auto','spring','summer','autumn','winter','off'], def.mascot.season),
      daypart: pickEnum(msSrc.daypart, ['auto','dawn','morning','noon','afternoon','dusk','night'], def.mascot.daypart),
      habitat: pickEnum(msSrc.habitat, HABITATS, def.mascot.habitat),
      sleepOnIdle: typeof msSrc.sleepOnIdle === 'boolean' ? msSrc.sleepOnIdle : def.mascot.sleepOnIdle,
    },
  };
}
