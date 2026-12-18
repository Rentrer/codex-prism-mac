/* Codex Prism · GPL-3.0-only */
// Sidebar rows and notifications can carry either an unqualified ID or host:ID.
function taskIdentity(raw, host) {
  if (typeof raw !== 'string') return null;
  const parts = /^(?:([\w.-]{1,100}):)?([\w-]{1,100})$/.exec(raw);
  if (!parts || (host && parts[1] && host !== parts[1])) return null;
  const owner = host || parts[1] || 'local';
  if (typeof owner !== 'string' || !/^[\w.-]{1,100}$/.test(owner)) return null;
  const id = parts[2].toLowerCase();
  return { id, host: owner, scope: owner + ':' + id, provisional: !host && !parts[1] };
}
const STREAM_SELECTED_SEL = '[data-app-action-sidebar-thread-selected="true"][data-app-action-sidebar-thread-id]';
function selectedThreadRow(target) {
  return (target?.closest?.('[data-app-shell-frame]') || doc)?.querySelector?.(STREAM_SELECTED_SEL);
}
function rowIdentity(row) {
  return taskIdentity(row?.dataset?.appActionSidebarThreadId, row?.dataset?.appActionSidebarThreadHostId);
}
function readThreadId(target) {
  try {
    const uuidRe = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
    if (location.search) {
      const sp = new URLSearchParams(location.search);
      const qId = sp.get('threadId') || sp.get('conversationId') || sp.get('id') || '';
      const fromQuery = qId.match(uuidRe)?.[1];
      if (fromQuery) return fromQuery.toLowerCase();
    }
    const fromPath = (location.pathname + ' ' + location.hash).match(uuidRe)?.[1];
    if (fromPath) return fromPath.toLowerCase();
    const activeScope = target?.closest?.('[data-app-shell-active-page="true"]');
    const attrNode =
      target?.closest?.('[data-thread-id],[data-conversation-id],[data-above-composer-conversation-id]') ||
      activeScope?.querySelector?.('[data-above-composer-conversation-id],[data-thread-id],[data-conversation-id]') ||
      doc.querySelector('[data-app-shell-active-page="true"] [data-above-composer-conversation-id], [data-app-shell-active-page="true"] [data-thread-id]');
    const fromAttr = (
      attrNode?.getAttribute?.('data-above-composer-conversation-id') ||
      attrNode?.getAttribute?.('data-thread-id') ||
      attrNode?.getAttribute?.('data-conversation-id') ||
      ''
    ).match(uuidRe)?.[1];
    if (fromAttr) return fromAttr.toLowerCase();
    const selRow = selectedThreadRow(target);
    const fromRow = (selRow?.dataset?.appActionSidebarThreadId || '').match(uuidRe)?.[1];
    if (fromRow) return fromRow.toLowerCase();

  } catch {}
  return '';
}
