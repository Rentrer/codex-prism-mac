/* Codex Prism · GPL-3.0-only */
function createVialCanvas(ui, panel, model, computeResolvedState) {
  let rafId = 0, frameTimer = 0, lastFrameAt = 0;
  function resolveAccentForVial() {
    if (config.accent && config.accent !== 'follow') return config.accent;
    const pal = palette();
    if (pal === 'warm' || pal === 'alabaster') return 'amber';
    return 'cobalt';
  }

  function stopVialFrames() {
    clearTimeout(frameTimer);
    cancelAnimationFrame(rafId);
    frameTimer = rafId = lastFrameAt = 0;
  }

  function unmountVialCanvas() {
    clearTimeout(panel.unmountVialTimer);
    panel.unmountVialTimer = 0;
    stopVialFrames();
    if (panel.vial) {
      try { panel.vial.dispose(); } catch {}
      panel.vial = null;
    }
    if (ui.vialSlot) ui.vialSlot.replaceChildren();
    ui.vialTick = null;
    ui.vialCanvas = null;
  }

  function mountVialCanvas() {
    if (disposed || panel.viewMode !== 'vial' || !ui.vialSlot) return;
    if (panel.vial && ui.vialCanvas?.isConnected) return wakeVial(false);
    unmountVialCanvas();
    ui.vialCanvas = doc.createElement('canvas');
    ui.vialCanvas.className = 'pv-cv';
    ui.vialCanvas.width = 104;
    ui.vialCanvas.height = 236;
    ui.vialTick = doc.createElement('i');
    ui.vialTick.className = 'pv-tick';
    ui.vialTick.hidden = true;
    ui.vialSlot.append(ui.vialCanvas,ui.vialTick);
    const st0 = computeResolvedState();
    panel.vial = vialCore.mountPhysicalWaterVial(ui.vialCanvas, {
      doc,
      win,
      isDark: mode() === 'dark',
      fill: Math.max(0.06, st0.fraction),
      maxTokens: st0.maxTokens,
      streaming: st0.streaming,
      ambientWave: true,
      onWake: () => wakeVial(false),
      getState: () => {
        const s = computeResolvedState();
        return {
          isDark: mode() === 'dark',
          lightPreset: config.lightPreset || 'crystal',
          accentTone: resolveAccentForVial(),
          palette: palette(),
          motion: motion(),
          camp: 'gemini',
          critical: s.critical,
          fill: Math.max(0.06, s.fraction),
          maxTokens: s.maxTokens,
          hoveredSlice: panel.hoveredSlice,
          streaming: s.streaming,
          ratios: s.ratios,
        };
      },
    });
    wakeVial(true);
  }

  function tickVial(now) {
    rafId = 0;
    if (disposed || !panel.open || panel.viewMode !== 'vial' || !panel.vial || doc.hidden || panel.windowBlurred) {
      lastFrameAt = 0;
      return;
    }
    // Match Obsidian Prism frame pacing: full refresh during interaction/splashes,
    // calm 30fps (or 15fps in performance mode) during passive ambient wave.
    const dbg = panel.vial.getDebugState?.();
    const calmAmbient = !model.live.streaming && !panel.dragging && panel.hoveredSlice < 0 &&
      (Date.now() - panel.lastPointerAt > 650) &&
      (!dbg || (!dbg.fallingCount && dbg.waveEnergy < 0.45));
    const minGap = perfActive() ? (calmAmbient ? 66 : 33) : (calmAmbient ? 33 : 0);
    const dt = lastFrameAt > 0 ? Math.min(0.05, Math.max(0.004, (now - lastFrameAt) / 1000)) : 0.016;
    lastFrameAt = now;
    try { panel.vial.step(dt); } catch {}
    if (!panel.vial.isSettled()) {
      if (minGap) {
        frameTimer = setTimeout(() => {
          frameTimer = 0;
          if (!rafId) rafId = requestAnimationFrame(tickVial);
        }, minGap - 7);
      } else rafId = requestAnimationFrame(tickVial);
    } else {
      lastFrameAt = 0;
    }
  }

  function wakeVial(force = false) {
    if (disposed || !panel.open || panel.viewMode !== 'vial' || !panel.vial || doc.hidden || panel.windowBlurred) {
      stopVialFrames();
      return;
    }
    if (frameTimer && !force && !model.live.streaming && !panel.dragging && panel.hoveredSlice < 0 && Date.now() - panel.lastPointerAt > 650) return;
    clearTimeout(frameTimer);
    frameTimer = 0;
    if (force) panel.vial.wake?.();
    if (!rafId && (force || !panel.vial.isSettled())) {
      rafId = requestAnimationFrame(tickVial);
    }
  }

  return { mountVialCanvas, unmountVialCanvas, stopVialFrames, wakeVial, tickVial };
}
