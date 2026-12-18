/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
const rippleCore = (function (G) {
  const M = Math, isFin = Number.isFinite, isA = Array.isArray, clamp = (v, a, b) => M.max(a, M.min(b, v)), _c01 = (v) => clamp(v, 0, 1);
  function clampFinite(val, fallback, min, max) {
    const n = Number(val);
    return isFin(n) ? clamp(n, min, max) : fallback;
  }
  function isCanvasDocHidden(canvas) {
    const owner = canvas && canvas.ownerDocument;
    if (owner && typeof owner.hidden === 'boolean') return owner.hidden;
    return typeof document !== 'undefined' && Boolean(document && document.hidden === true);
  }
  const readPerfMode = (m) => {
    if (typeof m === 'string') return m.trim().toLowerCase();
    const h = m?.documentElement || m?.ownerDocument?.documentElement || (typeof document !== 'undefined' ? document.documentElement : null);
    return String(h?.dataset?.agCsPerfMode || h?.getAttribute?.('data-codex-prism-perf-mode') || '').trim().toLowerCase();
  };
  const pickRen = (cv, o, glFn, c2dFn) => {
    if (o?.externalRenderer) return o.externalRenderer;
    const h2 = Boolean(o?.force2D) || (typeof globalThis !== 'undefined' && globalThis.__agRippleForce2D === true);
    const m = readPerfMode(cv);
    return (h2 || o?.prefer2D ? null : glFn()) || (!h2 && (o?.no2DFallback || m === 'performance' || m === 'eco') ? null : c2dFn());
  };
  const expClamp = (v) => (v > 40 ? 0 : M.exp(-v));
  const { RIPPLE, WAVE_STEP, MAX_ADVANCE, REST_HEIGHT, GLYPHS, INVISIBLE_ALPHA, TAU, SPECTRUM, SPECTRUM_LIGHT,
    PRISM_LEVELS, HUE_LEVELS, TANH_LUT, fTanh, hash, valueNoise, fractalNoise, glyphIndex, smooth,
    cloudClear, patchClear, GLYPH_SPECTRA_DARK, GLYPH_SPECTRA_LIGHT, spectrumRgb, HORIZON_SPECTRUM,
    computeNebulaLobes } = createRippleSpectrum({
    M,
  });
  const { clampDim, createWaveField } = createRippleWaveField({
    M, isFin, clamp, _c01, RIPPLE, WAVE_STEP, MAX_ADVANCE, REST_HEIGHT, TAU, fTanh, fractalNoise,
  });
  const { parseCssColorToRgb, VERTEX_SHADER, FRAGMENT_SHADER, getGlyphSpectrumStops, readAura,
    packFieldDrawParams, glClearDraw, glDispose, linkGlProgram, paintGlyphAtlas, createWebGL2Renderer } = createRippleWebgl({
    M, RIPPLE, GLYPHS, SPECTRUM, SPECTRUM_LIGHT, GLYPH_SPECTRA_DARK, GLYPH_SPECTRA_LIGHT, clampFinite,
  });
  const { LITTLE_ENDIAN, create2DRenderer } = createRippleCanvas({
    M, isFin, RIPPLE, GLYPHS, TAU, PRISM_LEVELS, HUE_LEVELS, spectrumRgb, readAura, paintGlyphAtlas,
  });
  const { DEFAULT_HORIZON_AURA, HORIZON_SPECTRUM_MODES, HORIZON_SEMANTIC_MODES, resolveHorizonSpectrumCode,
    resolveHorizonSemanticCode, resolveHorizonDpr, detectHostSpectrumCode, HORIZON_PRISM_STOPS,
    HORIZON_DAYLIGHT_STOPS, horizonPrismRgb, GLOW_VERT_SHADER, HORIZON_FRAGMENT_SHADER, GLOW_FRAG_SHADER,
    U, _wpN, computeHorizonUniforms, createBrandHorizonGLRenderer } = createRippleHorizonWebgl({
    M, isFin, isA, clamp, _c01, smooth, parseCssColorToRgb, glClearDraw, glDispose, linkGlProgram,
    readPerfMode,
  });
  const { createBrandHorizon2DRenderer } = createRippleHorizonCanvas({
    M, _c01, TAU, valueNoise, smooth, LITTLE_ENDIAN, DEFAULT_HORIZON_AURA, horizonPrismRgb, expClamp,
  });
  const { createGlyphField } = createRippleGlyphField({
    M, isFin, isA, clamp, RIPPLE, INVISIBLE_ALPHA, TAU, PRISM_LEVELS, HUE_LEVELS, fTanh, fractalNoise,
    glyphIndex, smooth, cloudClear, patchClear, computeNebulaLobes, clampDim, createWebGL2Renderer,
    create2DRenderer, clampFinite, isCanvasDocHidden, pickRen, resolveHorizonSpectrumCode,
    detectHostSpectrumCode,
  });
  const { parseAmbientScale, mountBrandHorizonGlow } = createRippleHorizon({
    M, isFin, _c01, clampFinite, isCanvasDocHidden, pickRen, DEFAULT_HORIZON_AURA,
    resolveHorizonSpectrumCode, resolveHorizonSemanticCode, detectHostSpectrumCode, U,
    _wpN, createBrandHorizonGLRenderer, createBrandHorizon2DRenderer,
  });
  return {
    RIPPLE, SPECTRUM, SPECTRUM_LIGHT, HORIZON_SPECTRUM, HORIZON_PRISM_STOPS, HORIZON_DAYLIGHT_STOPS,
    HORIZON_SPECTRUM_MODES, HORIZON_SEMANTIC_MODES, HORIZON_FRAGMENT_SHADER, GLOW_VERT_SHADER, GLOW_FRAG_SHADER,
    VERTEX_SHADER, FRAGMENT_SHADER, getGlyphSpectrumStops, computeHorizonUniforms, packFieldDrawParams, detectHostSpectrumCode,
    DEFAULT_HORIZON_AURA, GLYPHS, TANH_LUT, fTanh, hash, valueNoise, fractalNoise, glyphIndex, cloudClear, patchClear,
    spectrumRgb, horizonPrismRgb, resolveHorizonSpectrumCode, resolveHorizonSemanticCode, resolveHorizonDpr,
    computeNebulaLobes, createWaveField, parseCssColorToRgb, parseAmbientScale, createGlyphField, mountBrandHorizonGlow,
  };
})(window);
