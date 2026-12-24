/* Codex Prism · GPL-3.0-only */
function createHomeQuotas(source, { mk, requestStats }) {
  function mergeRateLimits(rl) {
    if (!rl || (!rl.primary && !rl.secondary)) return false;
    const curTs = Number.isFinite(source.liveRateLimits?.sampledAt) ? source.liveRateLimits.sampledAt : 0;
    const nextTs = Number.isFinite(rl.sampledAt) ? rl.sampledAt : 0;
    if (source.liveRateLimits && nextTs < curTs) return false;
    source.liveRateLimits = rl;
    return true;
  }

  function resolveQuotaData() {
    const rl = source.liveRateLimits || source.statsSnap?.rateLimits;
    const quota = resolveQuotaWindows(rl);
    return quota && { ...quota, planType: rl.planType || '', credits: rl.credits || null };
  }

  function renderQuotasTab(q) {
    const wrap = mk('div', 'cp-hs-q-wrap');
    const toolbar = mk('div', 'cp-hs-q-toolbar');
    toolbar.append(mk('span', '', text('实时配额', 'Live Quotas')));
    const refreshBtn = mk('button', 'cp-hs-q-refresh', source.refreshing ? text('同步中…', 'Syncing…') : text('刷新', 'Refresh'), { type: 'button' });
    refreshBtn.disabled = source.refreshing;
    refreshBtn.onclick = () => {
      requestStats(true);
      sendHost({ type: 'requestTelemetry', force: true });
    };
    toolbar.append(refreshBtn);
    wrap.append(toolbar);

    if (!q) {
      wrap.append(mk('div', 'cp-hs-empty', text('暂无本地配额记录，发送任意消息后自动同步。', 'No local quota snapshot yet. Send a message to sync.')));
      return wrap;
    }

    const grid = mk('div', 'cp-hs-q-grid');
    const card = mk('div', 'cp-hs-q-card', null, { 'data-quota-kind': 'codex' });
    const head = mk('div', 'cp-hs-q-card-head');
    const nameEl = mk('span', 'cp-hs-q-name', q.planType ? `Codex · ${q.planType.toUpperCase()}` : 'Codex');
    const pace = mk('span', 'cp-hs-q-pace', q.paceLabel, { 'data-pace': q.pace });
    head.append(nameEl, pace);
    card.append(head);

    for (const w of q.windows) {
      const winEl = mk('div', 'cp-hs-q-win', null, w.warn ? { 'data-warn': w.warn } : null);
      const row = mk('div', 'cp-hs-q-win-row');
      row.append(
        mk('span', 'cp-hs-q-win-lbl', w.fullLbl),
        mk('span', 'cp-hs-q-win-val', w.detail)
      );
      const bar = mk('div', 'cp-hs-q-bar');
      const fill = mk('i', 'cp-hs-qbar-solid');
      fill.style.width = (w.rem ?? 0) + '%';
      bar.append(fill);
      winEl.append(row, bar);
      card.append(winEl);
    }

    if (q.credits?.unlimited || q.credits?.hasCredits) {
      const creditText = q.credits.unlimited ? text('无限积分', 'Unlimited credits') : text(`剩余积分 ${q.credits.balance}`, `Credits ${q.credits.balance}`);
      card.append(mk('div', 'cp-hs-q-foot', creditText));
    }
    grid.append(card);
    wrap.append(grid);
    return wrap;
  }

  return { mergeRateLimits, resolveQuotaData, renderQuotasTab };
}
