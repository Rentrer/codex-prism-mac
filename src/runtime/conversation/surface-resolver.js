/* Codex Prism · GPL-3.0-only */
function createSurfaceResolver() {
  function isHomeComposer(box) {
    if (!box) return false;
    if (box.closest('[data-composer-placement="thread"],[data-thread-find-composer],[data-thread-scroll-footer],[data-dot-composer],.messaging-root,.conversation-footer,.reply-chain-host,main.thread-pane')) {
      return false;
    }
    const placement = box.closest('[data-composer-placement]')?.getAttribute('data-composer-placement');
    if (placement) return placement === 'home';
    const railSurface = box.closest('[data-rail-home-surface]')?.getAttribute('data-rail-home-surface');
    if (railSurface === 'other') return false;
    return Boolean(box.closest('[class*="group/home-composer-layout"]'));
  }
  function resolve(host) {
    const candidates = config.enabled ? [...host.querySelectorAll(composerSel)] : [];
    const activeCandidates = candidates.filter(el => {
      if (el.closest('[role="dialog"]') || inactiveSurface(el)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 90 && r.height > 10 && el.querySelector('.ProseMirror,[contenteditable="true"],textarea');
    });
    const inViewport = activeCandidates.filter(el => {
      const r = el.getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0;
    });
    // When Home Studio pushes the home composer below the fold in a short window,
    // keep the active layout-present composer so the Home Studio never flickers or unmounts.
    const visible = inViewport.length ? inViewport : activeCandidates;
    const next = visible.find(el => el.contains(doc.activeElement)) || visible.at(-1);
    const main = next?.closest('[data-app-shell-main-surface],main') || next?.closest('[data-app-shell-main-pane]');
    return { candidates, main, next };
  }
  return { resolve, isHomeComposer };
}
