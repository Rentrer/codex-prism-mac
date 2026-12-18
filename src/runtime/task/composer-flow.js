/* Codex Prism · GPL-3.0-only */
function createComposerFlow(view, currentThread, isAway) {
  let beam, flowAnim;
  function stopFlow() {
    flowAnim?.cancel(); flowAnim = null;
    beam?.remove(); beam = null;
  }

  let effortSession = null;
  function selectedEffort() {
    const button = view.box.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"]');
    const label = view.box.querySelector('[data-reasoning-effort]');
    const levels = {minimal:'minimal',low:'low',medium:'medium',high:'high',xhigh:'xhigh',extrahigh:'xhigh',
      max:'xhigh',ultra:'xhigh','极低':'minimal','低':'low','中':'medium','高':'high','极高':'xhigh','超高':'xhigh'};
    for (const raw of [view.box.dataset.selectedReasoningEffort,button?.dataset.selectedReasoningEffort,
      label?.dataset.reasoningEffort,label?.textContent,button?.textContent,
      effortSession?.threadId === currentThread() && effortSession?.effort]) {
      const key = String(raw || '').toLowerCase().replace(/[\s_-]/g,'');
      if (Object.hasOwn(levels,key)) return levels[key];
    }
  }
  function sweep(end = false) {
    stopFlow();
    if (!config.taskFlow || !moving() || !view.box?.isConnected || doc.hidden || isAway()) return;
    const w = view.box.offsetWidth, h = view.box.offsetHeight;
    if (w < 40 || h < 16) return;
    const ns = 'http://www.w3.org/2000/svg';
    beam = doc.createElementNS(ns, 'svg');
    beam.classList.add('cp-task-flow');
    beam.setAttribute('aria-hidden', 'true');
    const radius = parseFloat(getComputedStyle(view.box).borderTopLeftRadius) || 18;
    const path = doc.createElementNS(ns, 'rect');
    for (const [k, v] of Object.entries({ x: 1, y: 1, width: w - 2, height: h - 2, rx: radius - 1, pathLength: 1000 })) path.setAttribute(k, v);
    beam.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    beam.setAttribute('preserveAspectRatio', 'none');
    beam.dataset.finish = String(end);
    if (!end && config.effortGlow) {
      const effort = selectedEffort();
      if (effort) beam.dataset.effort = effort;
    }
    beam.append(path.cloneNode(), path.cloneNode(), path.cloneNode(), path);
    view.box.append(beam);
    const from = end ? -965 : -472, to = end ? -1400 : -1380;
    flowAnim = beam.animate([
      { strokeDashoffset: String(from), opacity: 0 },
      { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.8 },
      { strokeDashoffset: String(to), opacity: 0 },
    ], { duration: end ? 690 : 1020, easing: 'cubic-bezier(.3,.12,.2,1)' });
    const animation = flowAnim;
    animation.onfinish = () => { if (animation === flowAnim) stopFlow(); };
  }

  return { stopFlow, sweep, setEffort(session) { effortSession = session; } };
}
