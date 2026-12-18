/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
const mascotRig = (function (G) {
  'use strict';

  /**
   * 双宠像素骨架与物理引擎（Aligned to Official Claude Clawd Pixel Grammar）
   * - 主宠栅格 PX = 3 (每格 3 CSS px), 离散动画节拍 TICK = 100ms
   * - 主体与腿爪耳尾零黑描边、零眼高光噪点、纯方块几何、暗部色 's'、1x2 竖瞳 'o'
   * - 动作道具采用同色系柔和中间调渲染
   */
  const PX = 3;
  const TICK = 100;
  const { max, min, round, abs, floor, random, sin, cos, PI } = Math;
  const clamp = (v, lo, hi) => max(lo, min(hi, v));
  const isFin = Number.isFinite;
  const isFn = (v) => typeof v === 'function';
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const nowMs = () => performance.now();

  const { OFFICIAL_OPEN_REF, PALETTES, RIM_PALS, HABITAT_LIGHT_STYLE_ID, HABITAT_MODES, HABITAT_LIGHT_KIND,
    resolveHabitatModeForTime, HABITAT_LIGHT_CSS, ensureHabitatStyle, releaseHabitatStyle,
    disposeHabitatStyle, recolorFrame, CLAWD_PARTS, CAT_PARTS, DRAGON_PARTS, WHALE_PARTS, rightFin,
    catFeet, PROPS, SYMS, MINI_SPRITES, MINI_ANIM_FRAMES } = createMascotSprites({
    max, min, round, abs, floor, sin, PI, isFin, isFn,
  });
  const { shiftFrame, resolveClawdStandGrid, drawLayerSet, DOZE_TICK, computeLayersFrameIdx, renderPixelLayers } = createMascotLayers({
    max, min, round, abs, PI, clamp, isFn, CLAWD_PARTS, PROPS, SYMS,
  });
  const { ALL_POSE_KEYS, buildClipLayers, BLINK_SINGLE, BLINK_DOUBLE, miniBlinkFrame } = createMascotPoses({
    min, round, floor, sin, PI, hasOwn, recolorFrame, CLAWD_PARTS, CAT_PARTS, DRAGON_PARTS, WHALE_PARTS,
    rightFin, catFeet, PROPS, SYMS, shiftFrame,
  });
  const { classifyPairEncounter, stepMiniCrabCorridor, CHROMA_HEX, evalChromaColorAt, resolveGroundSeparation,
    chooseObstacleAction } = createMascotCollision({
    max, min, round, abs, floor, random, clamp, isFin,
  });
  const { MASCOT_SPECIES_ORDER, MASCOT_MAX_PER_SPECIES, MASCOT_MAX_TOTAL, parseMascotSpec, encodeMascotSpec,
    normalizeMascotValue, isValidMascotValue } = createMascotRoster({
    min, clamp, hasOwn,
  });
  const mountDualMascotStage = createMascotStage({
    PX, TICK, max, min, round, abs, floor, random, sin, cos, PI, clamp, isFin, isFn, hasOwn, nowMs,
    PALETTES, RIM_PALS, HABITAT_MODES, HABITAT_LIGHT_KIND, resolveHabitatModeForTime, ensureHabitatStyle,
    releaseHabitatStyle, PROPS, MINI_SPRITES, MINI_ANIM_FRAMES, DOZE_TICK, computeLayersFrameIdx,
    renderPixelLayers, ALL_POSE_KEYS, buildClipLayers, BLINK_SINGLE, BLINK_DOUBLE, miniBlinkFrame,
    classifyPairEncounter, stepMiniCrabCorridor, CHROMA_HEX, evalChromaColorAt, resolveGroundSeparation,
    chooseObstacleAction, parseMascotSpec, encodeMascotSpec,
  });
  const mascotArt = {
    source: 'ch10-rig', PALETTES, MINI_SPRITES, MINI_ANIM_FRAMES, PROPS, SYMS, buildClipLayers, drawLayerSet,
    drawMainActor(ctx, kind, poseKey, tickIdx, oxGrid, oyGrid, pxSize, opts = {}) {
      if (!ctx) return 0;
      const layers = buildClipLayers(kind, poseKey, tickIdx, opts);
      drawLayerSet(ctx, oxGrid, oyGrid, pxSize, PALETTES[kind] || PALETTES.clawd, layers);
      return layers.length;
    },
    drawMiniCrab(ctx, id, frameKey, oxGrid, oyGrid, pxSize) {
      if (!ctx) return 0;
      const spr = frameKey && MINI_ANIM_FRAMES[id]?.[frameKey] ? MINI_ANIM_FRAMES[id][frameKey] : MINI_SPRITES[id];
      if (!spr) return 0;
      drawLayerSet(ctx, oxGrid, oyGrid, pxSize, PALETTES[id] || PALETTES.cowboy, [spr]);
      return 1;
    },
  };

  return {
    PX, TICK, DOZE_TICK, OFFICIAL_OPEN_REF, PALETTES, CLAWD_PARTS, CAT_PARTS, DRAGON_PARTS, WHALE_PARTS,
    MINI_SPRITES, MINI_ANIM_FRAMES, PROPS, SYMS, mascotArt, MASCOT_SPECIES_ORDER, MASCOT_MAX_PER_SPECIES, MASCOT_MAX_TOTAL,
    HABITAT_MODES, HABITAT_LIGHT_KIND, HABITAT_LIGHT_STYLE_ID, HABITAT_LIGHT_CSS, resolveHabitatModeForTime,
    parseMascotSpec, encodeMascotSpec, normalizeMascotValue, isValidMascotValue, resolveClawdStandGrid,
    drawLayerSet, renderPixelLayers, buildClipLayers, classifyPairEncounter, stepMiniCrabCorridor,
    evalChromaColorAt, resolveGroundSeparation, chooseObstacleAction, mountDualMascotStage, dispose: disposeHabitatStyle,
  };
})(window);
