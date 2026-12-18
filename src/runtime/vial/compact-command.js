/* Codex Prism · GPL-3.0-only */
function createVialCompactCommand(anchor, ui) {
  let compactTimer;
  function insertCompactCommand() {
    if (!anchor.composerEl?.isConnected) return;
    const editor = anchor.composerEl.querySelector('.ProseMirror, [contenteditable="true"], textarea');
    if (!editor?.isConnected || editor.disabled || editor.readOnly ||
        (editor.getClientRects && !editor.getClientRects().length)) return;
    const plain = editor.tagName === 'TEXTAREA';
    if (plain ? editor.value : editor.textContent || editor.querySelector('[contenteditable="false"],img,video')) return;
    let inserted = false;
    if (editor) {
      try {
        editor.focus();
        if (plain) {
          editor.value = '/compact';
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          inserted = true;
        } else {
          if (doc.activeElement === editor && editor.contains(doc.getSelection()?.anchorNode) &&
              editor.contains(doc.getSelection()?.focusNode)) {
            inserted = Boolean(doc.execCommand?.('insertText', false, '/compact'));
          }
        }
      } catch {}
    }
    if (inserted && ui.compactBtn) {
      clearTimeout(compactTimer);
      ui.compactBtn.textContent = text('✓ 已填入', '✓ Inserted');
      compactTimer = setTimeout(() => {
        if (ui.compactBtn) ui.compactBtn.textContent = '/compact';
      }, 1400);
    }
  }

  return { insertCompactCommand, cancelCompact: () => clearTimeout(compactTimer) };
}
