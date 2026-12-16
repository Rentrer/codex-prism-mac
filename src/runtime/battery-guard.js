/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 41c4070
 * Adapted for Codex Prism, 2026-12-16. Transient laptop battery power guard (never writes config.json). */
function mountBatteryGuard(opts = {}) {
  const targetDoc = opts.doc || (typeof doc !== 'undefined' ? doc : document);
  const targetWin = opts.win || (typeof win !== 'undefined' ? win : window);
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};
  const ATTR = 'data-codex-prism-battery-saving';

  let enabled = false, saving = false, disposed = false, seq = 0;
  let battery = null, chargingHandler = null;

  const setSaving = (next) => {
    const want = Boolean(next) && enabled && !disposed;
    if (saving === want) return false;
    saving = want;
    const root = targetDoc && targetDoc.documentElement;
    if (root) {
      if (saving) root.setAttribute(ATTR, '1');
      else root.removeAttribute(ATTR);
    }
    try { onChange(saving); } catch {}
    return true;
  };

  const detachBattery = () => {
    if (battery && chargingHandler && typeof battery.removeEventListener === 'function') {
      try { battery.removeEventListener('chargingchange', chargingHandler); } catch {}
    }
    battery = null;
    chargingHandler = null;
  };

  const evaluate = (bm) => {
    if (disposed || !enabled || !bm) { setSaving(false); return; }
    setSaving(bm.charging === false);
  };

  function setEnabled(next) {
    const want = Boolean(next) && !disposed;
    if (enabled === want) {
      if (want && battery) evaluate(battery);
      return;
    }
    enabled = want;
    seq += 1;
    const token = seq;
    if (!enabled) {
      detachBattery();
      setSaving(false);
      return;
    }
    const nav = targetWin && targetWin.navigator;
    if (!nav || typeof nav.getBattery !== 'function') {
      setSaving(false);
      return;
    }
    try {
      Promise.resolve(nav.getBattery()).then((bm) => {
        if (disposed || !enabled || token !== seq || !bm) return;
        detachBattery();
        battery = bm;
        chargingHandler = () => evaluate(bm);
        if (typeof bm.addEventListener === 'function') {
          try { bm.addEventListener('chargingchange', chargingHandler); } catch {}
        }
        evaluate(bm);
      }, () => {
        if (!disposed && token === seq) setSaving(false);
      });
    } catch {
      setSaving(false);
    }
  }

  return {
    setEnabled,
    isSaving: () => saving,
    isEnabled: () => enabled,
    destroy() {
      if (disposed) return;
      disposed = true;
      seq += 1;
      detachBattery();
      saving = false;
      const root = targetDoc && targetDoc.documentElement;
      if (root) { try { root.removeAttribute(ATTR); } catch {} }
    },
  };
}
