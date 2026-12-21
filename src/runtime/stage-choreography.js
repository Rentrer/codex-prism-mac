/* Codex Prism · GPL-3.0-only
 * Stage choreography: send launch recoil, fresh bubble rise, Home liftoff ring,
 * conversation stage glide, caustic sweep & model/effort fiber pulse.
 * Adapted from RMvdesi/obsidian-prism v1.1.1 stream-choreography.js. */
function mountStageChoreography({ getSession, wake }) {
  const BUBBLE_SEL = '[data-user-message-bubble],.bg-user-message,[class*="compactMessageBubble-"],[class*="accentedBubble-"]';
  const SEND_BTN_SEL = 'button[type="submit"],button:is([aria-label="发送"],[aria-label="發送"],[aria-label^="发送"],[aria-label^="發送"],[aria-label="Send" i],[aria-label^="Send " i],[aria-label="Submit" i])';
  const MODEL_CTRL_SEL = '[data-selected-reasoning-effort],[data-selected-model],[data-model-selection-label],[data-reasoning-effort],[data-composer-navigation-target="reasoning"]';
  const CAUSTIC_CARD_SEL = 'diffs-container,[data-turn-summary-slot],[data-changed-file-count]';
  const LONG_CAUSTIC_MS = 6000;
  const EASE_OUT = 'cubic-bezier(.22,1,.36,1)';
  const K0 = { transform: 'translate3d(0,0,0) scale(1)' };

  let lastHomeRect = null;
  let sentBubbleUntil = 0;
  let liftoffBubbleUntil = 0;
  let stageAnim = null;
  let boundComposer = null;
  let modelObs = null;
  let modelSig = '';
  let lastSendAt = 0;

  const seenBubbles = new WeakSet();
  const seenCaustics = new WeakSet();
  const activeAnims = new Set();
  const activeVeils = new Set();
  const timers = new Set();
  const attrTimers = new Map();

  const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const canGpu = () => !disposed && config.enabled && moving() && !config.reduceCodexMotion && !perfActive() && !doc.hidden && !reducedQuery.matches;
  const canUltra = () => canGpu() && motion() === 'ultra';

  function after(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function runAnim(el, frames, opts) {
    if (!el?.animate || !canGpu()) return null;
    try {
      const anim = el.animate(frames, opts);
      activeAnims.add(anim);
      const clean = () => activeAnims.delete(anim);
      anim.onfinish = clean;
      anim.oncancel = clean;
      return anim;
    } catch {
      return null;
    }
  }

  function stampTempAttr(el, attr, val, ms) {
    if (!el?.isConnected) return;
    let map = attrTimers.get(el);
    if (!map) attrTimers.set(el, (map = new Map()));
    const prev = map.get(attr);
    if (prev) {
      clearTimeout(prev);
      timers.delete(prev);
    }
    el.removeAttribute(attr);
    if (el.isConnected && typeof el.offsetWidth === 'number') void el.offsetWidth;
    setAttr(el, attr, val);
    const id = after(() => {
      if (map.get(attr) === id) map.delete(attr);
      if (!map.size) attrTimers.delete(el);
      if (el.isConnected && el.getAttribute(attr) === String(val)) el.removeAttribute(attr);
    }, ms);
    map.set(attr, id);
  }

  function seedVisible(pane) {
    if (!pane?.querySelectorAll) return;
    for (const b of pane.querySelectorAll(BUBBLE_SEL)) seenBubbles.add(b);
    for (const c of pane.querySelectorAll(CAUSTIC_CARD_SEL)) seenCaustics.add(c);
  }

  function readModelSignal(composer) {
    if (!composer?.querySelectorAll) return { sig: '', tone: 'prism', anchor: null };
    const nodes = composer.querySelectorAll(MODEL_CTRL_SEL);
    if (!nodes.length) return { sig: '', tone: 'prism', anchor: null };
    let effort = '';
    const parts = [];
    let anchor = null;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const eAttr = n.getAttribute('data-selected-reasoning-effort') || n.getAttribute('data-reasoning-effort') || '';
      const mAttr = n.getAttribute('data-selected-model') || n.getAttribute('data-model-selection-label') || '';
      const txt = (n.textContent || '').trim().slice(0, 48);
      if (eAttr) effort = eAttr;
      else if (!effort && n.getAttribute('data-composer-navigation-target') === 'reasoning') effort = txt;
      if (!anchor && (mAttr || eAttr || txt)) anchor = n;
      parts.push(mAttr || eAttr || txt);
    }
    const sig = parts.filter(Boolean).join('|');
    const norm = effort.toLowerCase().replace(/[\s_-]/g, '');
    const map = {
      minimal: 'minimal', 极低: 'minimal',
      low: 'low', 低: 'low',
      medium: 'medium', 中: 'medium',
      high: 'high', 高: 'high',
      xhigh: 'xhigh', extrahigh: 'xhigh', max: 'xhigh', ultra: 'xhigh', 极高: 'xhigh', 超高: 'xhigh',
    };
    return { sig, tone: map[norm] || 'prism', anchor };
  }

  function triggerFiberPulse(composer, tone = 'prism', anchor = null) {
    if (!canUltra() || !composer?.isConnected) return false;
    stampTempAttr(composer, 'data-cp-fiber-pulse', tone, 480);
    const glyph = anchor?.querySelector?.('svg') || anchor;
    if (glyph && glyph !== composer) {
      runAnim(glyph, [
        { transform: 'scale(0.84) rotate(-8deg)' },
        { transform: 'scale(1.12) rotate(3deg)' },
        { transform: 'scale(1) rotate(0deg)' },
      ], { duration: 320, easing: EASE_OUT });
    }
    return true;
  }

  function watchModelControls(composer) {
    if (boundComposer === composer) return;
    modelObs?.disconnect?.();
    modelObs = null;
    boundComposer = composer || null;
    modelSig = '';
    if (!boundComposer || disposed || typeof MutationObserver !== 'function') return;
    modelSig = readModelSignal(boundComposer).sig;
    modelObs = new MutationObserver(() => {
      if (disposed || !boundComposer?.isConnected) return;
      const next = readModelSignal(boundComposer);
      if (!next.sig) return;
      if (modelSig && next.sig !== modelSig) {
        triggerFiberPulse(boundComposer, next.tone, next.anchor);
      }
      modelSig = next.sig;
    });
    modelObs.observe(boundComposer, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-selected-reasoning-effort', 'data-selected-model', 'data-model-selection-label', 'data-reasoning-effort'],
    });
  }

  function triggerCaustic(el) {
    if (!canUltra() || !el?.isConnected) return false;
    stampTempAttr(el, 'data-cp-caustic', '1', 920);
    return true;
  }

  function triggerStageGlide(pane, dir) {
    if (!canGpu() || !pane?.isConnected) return false;
    const target = pane.querySelector?.('[data-thread-scroll-container]') || pane;
    if (!target?.isConnected) return false;
    try { stageAnim?.cancel?.(); } catch {}
    const dy = dir === 'down' ? -22 : 22;
    stageAnim = runAnim(target, [
      { transform: `translate3d(0,${dy}px,0)`, opacity: 0.92 },
      { transform: 'translate3d(0,0,0)', opacity: 1 },
    ], { duration: 240, easing: EASE_OUT, fill: 'backwards' });
    return Boolean(stageAnim);
  }

  function animateFreshBubble(bubble, mode) {
    if (!bubble?.isConnected || seenBubbles.has(bubble)) return false;
    seenBubbles.add(bubble);
    if (mode === 'liftoff') {
      if (!canUltra()) return false;
      stampTempAttr(bubble, 'data-cp-liftoff-bubble', '1', 440);
      return true;
    }
    return Boolean(runAnim(bubble, [
      { transform: 'translate3d(0,18px,0) scale(0.982)', opacity: 0 },
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
    ], { duration: 340, easing: EASE_OUT }));
  }

  function triggerLiftoff(composer, pane) {
    if (!canUltra() || !composer?.isConnected) return false;
    const r = lastHomeRect;
    const veil = doc.createElement('div');
    veil.className = 'cp-liftoff-veil';
    veil.setAttribute('aria-hidden', 'true');
    veil.dataset.cpOwned = '1';
    if (r && r.width > 0) {
      veil.style.setProperty('--cp-lift-x', Math.round(r.left + r.width * 0.5) + 'px');
      veil.style.setProperty('--cp-lift-y', Math.round(r.top + r.height * 0.5) + 'px');
    }
    const ring = doc.createElement('div');
    ring.className = 'cp-liftoff-ring';
    veil.appendChild(ring);
    if (doc.body) {
      doc.body.appendChild(veil);
      activeVeils.add(veil);
      after(() => {
        activeVeils.delete(veil);
        veil.remove();
      }, 540);
    }

    const nr = composer.getBoundingClientRect?.();
    const rawDelta = r && nr ? Math.round(r.top - nr.top) : -140;
    const dy = Math.max(-340, Math.min(-24, rawDelta === 0 ? -120 : rawDelta));
    const solved = typeof springLinear === 'function' ? springLinear({ stiffness: 310, damping: 28, mass: 1 }) : null;
    runAnim(composer, [
      { transform: `translate3d(0,${dy}px,0) scale(0.985)` },
      K0,
    ], {
      duration: solved ? Math.min(480, Math.max(320, solved.durationMs)) : 420,
      easing: solved ? solved.easing : EASE_OUT,
    });

    const bubbles = pane?.querySelectorAll?.(BUBBLE_SEL) || [];
    const last = bubbles.length ? bubbles[bubbles.length - 1] : null;
    if (last && !seenBubbles.has(last)) {
      animateFreshBubble(last, 'liftoff');
      liftoffBubbleUntil = 0;
    } else {
      liftoffBubbleUntil = nowMs() + 950;
    }
    wake?.(600);
    return true;
  }

  function triggerSendLaunch(composer, btn, pane) {
    const now = nowMs();
    if (!canGpu() || !composer?.isConnected || now - lastSendAt < 120) return false;
    lastSendAt = now;
    runAnim(composer, [
      K0,
      { transform: 'translate3d(0,3px,0) scale(0.994)' },
      K0,
    ], { duration: 240, easing: EASE_OUT });
    if (btn?.isConnected) {
      runAnim(btn, [
        K0,
        { transform: 'translate3d(0,-5px,0) scale(1.14)' },
        K0,
      ], { duration: 260, easing: EASE_OUT });
    }
    if (pane?.querySelectorAll) {
      for (const b of pane.querySelectorAll(BUBBLE_SEL)) seenBubbles.add(b);
    }
    sentBubbleUntil = now + 950;
    return true;
  }

  function syncRoute({ composer, pane, home, prevHome, sameComposer }) {
    if (disposed) return;
    if (home && composer?.isConnected) {
      const r = composer.getBoundingClientRect?.();
      if (r && r.width > 40 && r.height > 20) {
        lastHomeRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }
    if (prevHome && !home && composer?.isConnected) {
      triggerLiftoff(composer, pane);
    } else if (!sameComposer || (prevHome !== home && !home)) {
      if (nowMs() > sentBubbleUntil && nowMs() > liftoffBubbleUntil) seedVisible(pane);
    }
    watchModelControls(composer);
  }

  function onDomAdded(el, pane, streaming) {
    if (disposed || !el || el.nodeType !== 1) return;
    const now = nowMs();
    if (liftoffBubbleUntil > now || sentBubbleUntil > now) {
      const bubble = el.matches?.(BUBBLE_SEL) ? el : el.querySelector?.(BUBBLE_SEL);
      if (bubble && (!pane || pane.contains(bubble)) && !seenBubbles.has(bubble)) {
        const mode = liftoffBubbleUntil > now ? 'liftoff' : 'sent';
        if (animateFreshBubble(bubble, mode)) {
          if (mode === 'liftoff') liftoffBubbleUntil = 0;
          else sentBubbleUntil = 0;
        }
      }
    }
    if (streaming && canUltra()) {
      const card = el.matches?.(CAUSTIC_CARD_SEL) ? el : el.querySelector?.(CAUSTIC_CARD_SEL);
      if (card && (!pane || pane.contains(card)) && !seenCaustics.has(card)) {
        seenCaustics.add(card);
        triggerCaustic(card);
      }
    }
  }

  function onTaskFinished({ composer, phase, durationMs }) {
    if (phase === 'done' && durationMs >= LONG_CAUSTIC_MS) {
      triggerCaustic(composer);
    }
  }

  listen(doc, 'click', ev => {
    if (disposed) return;
    const s = getSession?.();
    if (!s?.composer?.contains(ev.target)) return;
    const btn = ev.target.closest?.(SEND_BTN_SEL);
    if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.matches?.(stopControl)) return;
    triggerSendLaunch(s.composer, btn, s.pane);
  }, { capture: true, passive: true });

  listen(doc, 'keydown', ev => {
    if (disposed || ev.key !== 'Enter' || ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.altKey || ev.isComposing) return;
    const s = getSession?.();
    if (!s?.composer?.contains(ev.target)) return;
    const editor = ev.target.closest?.(editorSel);
    if (!editor) return;
    const raw = String(editor.value ?? editor.textContent ?? '').replace(/\u200B/g, '').trim();
    if (!raw) return;
    const btn = s.composer.querySelector?.(SEND_BTN_SEL);
    triggerSendLaunch(s.composer, btn, s.pane);
  }, { capture: true, passive: true });

  function clear() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const [el, map] of attrTimers) {
      for (const attr of map.keys()) el.removeAttribute?.(attr);
    }
    attrTimers.clear();
    for (const anim of [...activeAnims]) {
      try { anim.cancel(); } catch {}
    }
    activeAnims.clear();
    stageAnim = null;
    for (const v of activeVeils) v.remove?.();
    activeVeils.clear();
    sentBubbleUntil = liftoffBubbleUntil = 0;
  }

  function destroy() {
    clear();
    modelObs?.disconnect?.();
    modelObs = null;
    boundComposer = null;
    modelSig = '';
    lastHomeRect = null;
  }

  return {
    syncRoute,
    onDomAdded,
    onTaskFinished,
    triggerStageGlide,
    triggerSendLaunch,
    triggerLiftoff,
    triggerCaustic,
    triggerFiberPulse,
    clear,
    destroy,
  };
}
