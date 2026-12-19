/* Codex Prism · GPL-3.0-only · 2026-12-14
 * The overlay only reads ranges and is a sibling of the editable. Chromium
 * retains the real selection, composition text and IME candidate anchor. */
function mountSmoothCaret() {
  let controller, owner, suspended = false, retireTimer;
  const available = () => config.smoothCaret && !(config.deepSleep && doc.hidden) && moving() && doc.hasFocus();
  const enabled = () => available() && doc.activeElement?.matches(editorSel) && doc.activeElement.isContentEditable;
  function stop() {
    clearTimeout(retireTimer);
    suspended = false;
    owner = null;
    controller?.teardown();
    controller = null;
  }
  function onBlur(event) {
    if (!controller || event.target !== owner) return;
    const next = event.relatedTarget;
    if (!available() || (next && !owner.closest(composerSel)?.contains(next) &&
        !next.closest?.('[data-app-action-sidebar-thread-row],[data-sidebar-destination]'))) return stop();
    // Keep the same overlay through menu focus and queueing, but never pin an abandoned editor.
    suspended = true;
    controller.suspend();
    retireTimer = setTimeout(stop, 2000);
  }
  function queue(typing = false, refresh = false) {
    if (!enabled()) {
      if (suspended && available() && owner?.isConnected) return;
      return stop();
    }
    if (owner && owner !== doc.activeElement) stop();
    if (suspended) {
      clearTimeout(retireTimer);
      suspended = false;
      refresh = true;
    }
    owner = doc.activeElement;
    if (!controller) controller = caretCore.createSmoothCaretController({
      isDestroyed: () => disposed, isEnabled: enabled, setAttrIfChanged: setAttr, runGuardedMut: fn => fn(),
    });
    // IMEs can replace a syllable with another of the same length and offset.
    // Re-read its geometry on the next frame, once the browser updates the range.
    if (typing) controller.invalidateSelection();
    if (refresh) controller.bumpMetricsEpoch();
    controller.queue(typing, false, refresh, typing);
  }
  listen(doc, 'selectionchange', () => { if (controller || enabled()) queue(); });
  listen(doc, 'focusin', () => queue(false, true));
  listen(doc, 'focusout', onBlur);
  listen(win, 'blur', stop);
  listen(win, 'focus', () => queue(false, true));
  for (const event of ['input', 'compositionstart', 'compositionupdate', 'compositionend']) {
    listen(doc, event, ev => {
      if (ev.target.closest?.(editorSel)) queue(true, event === 'compositionend');
    }, { capture: true });
  }
  return { apply: () => queue(false, true), destroy: stop };
}
