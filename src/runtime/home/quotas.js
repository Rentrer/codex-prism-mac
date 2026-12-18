/* Codex Prism · GPL-3.0-only */
function createHomeQuotas(source, { fmtReset, mk, requestStats }) {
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
    if (!rl || (!rl.primary && !rl.secondary)) return null;
    const nowMs = Date.now();
    const parseWin = (w, fallback) => {
      if (!w) return null;
      const expired = Number.isFinite(w.resetsAt) && w.resetsAt < nowMs - 60_000;
      const rem = expired ? 100 : Math.max(0, Math.min(100, Number(w.remainingPercent) || 0));
      const warn = rem <= 15 ? 2 : rem <= 35 ? 1 : 0;
      const eta = expired ? text('已重置', 'reset') : fmtReset(w.resetsAt);
      const isWeekly = w.windowMinutes >= 9000;
      const lbl = isWeekly ? text('周', 'Wk') : w.windowMinutes >= 240 ? '5h' : fallback;
      const fullLbl = isWeekly ? text('周额度', 'Weekly') : w.windowMinutes >= 240 ? '5h' : fallback;
      return { rem, warn, eta, lbl, fullLbl, isWeekly };
    };
    const windows = [parseWin(rl.primary, '5h'), parseWin(rl.secondary, text('周', 'Wk'))].filter(Boolean);
    if (!windows.length) return null;
    const weeklyWin = windows.find((w) => w.isWeekly) || null;
    const shortWin = windows.find((w) => !w.isWeekly) || null;
    const weeklyDepleted = Boolean(weeklyWin && Math.round(weeklyWin.rem) <= 0);
    const shortDepleted = Boolean(!weeklyDepleted && shortWin && Math.round(shortWin.rem) <= 0);
    const minRem = Math.min(...windows.map((w) => w.rem));
    const pace = weeklyDepleted || shortDepleted || minRem <= 15 ? 'low' : minRem <= 35 ? 'tight' : 'ok';
    const paceLabel = weeklyDepleted
      ? text('周额已耗尽', 'Weekly Depleted')
      : shortDepleted
        ? text('5h 冷却中', '5h Cooldown')
        : pace === 'low'
          ? text('额度偏低', 'Low Quota')
          : pace === 'tight'
            ? text('余量偏紧', 'Running Low')
            : text('充裕', 'Healthy');
    return {
      planType: rl.planType || '',
      credits: rl.credits || null,
      windows,
      pace,
      paceLabel,
    };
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
        mk('span', 'cp-hs-q-win-val', `${Math.round(w.rem)}%${w.eta ? ' · ' + w.eta : ''}`)
      );
      const bar = mk('div', 'cp-hs-q-bar');
      const fill = mk('i', 'cp-hs-qbar-solid');
      fill.style.width = `${w.rem.toFixed(1)}%`;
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
