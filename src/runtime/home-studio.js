/* Codex Prism (macOS) · GPL-3.0-only
 * Home Studio Panel — 1:1 port of RMvdesi/obsidian-prism
 * (home-studio-panel.js, usage-core.js, home-studio-models-chart.js, home-studio-expand.js)
 * fed by local read-only Codex rollout & SQLite summaries. */
function mountHomeStudio(onLayoutChange) {
  const EXPAND_KEY = 'codex-prism:hs-expanded-v1';
  const ARCHIVE_KEY = 'codex-prism:hs-archived-v1';
  const SCOPE_KEY = 'codex-prism:hs-agent-v1';
  const HEAT_KEY = 'codex-prism:hs-heat-v1';
  const METRIC_KEY = 'codex-prism:hs-metric-v1';
  const CACHE_KEY = 'codex-prism:hs-cache-v1';
  const LIVE_RL_KEY = 'codex-prism:live-rl-v1';
  const filters = { activeProject: 'all', activeRange: 'all', agentScope: 'all', heatDays: 182,
    includeArchived: true, metricMode: 'all', selectedDay: '', bookPick: Math.random() };
  const ui = { seat: null, panelEl: null, bodyEl: null, heatTip: null, anchorComposer: null, isHomeNow: false,
    petsAboveRail: false, isExpanded: false, focusedModel: '', modelsExpanded: false, modelsFocusCtl: null, lastRenderKey: '' };
  const source = { statsSnap: null, liveRateLimits: null, refreshing: false };
  let requested = false, retryTimer = 0, refreshTimeout = 0;
  let activeTab = 'overview'; // 'overview' | 'models' | 'quotas'
  // Retire persistent usage snapshots without touching host preferences.
  try {
    win.localStorage?.removeItem(CACHE_KEY);
    win.localStorage?.removeItem(LIVE_RL_KEY);
  } catch {}

  try {
    const scope = win.localStorage?.getItem(SCOPE_KEY);
    if (scope === 'main' || scope === 'subagent') filters.agentScope = scope;
    if (win.localStorage?.getItem(HEAT_KEY) === '365') filters.heatDays = 365;
    if (win.localStorage?.getItem(EXPAND_KEY) === '1') ui.isExpanded = true;
    if (win.localStorage?.getItem(ARCHIVE_KEY) === 'active') filters.includeArchived = false;
    if (win.localStorage?.getItem(METRIC_KEY) === 'billable') filters.metricMode = 'billable';
  } catch {}

  const isFn = (v) => typeof v === 'function';
  function fmtInt(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function fmtCompact(n) {
    const v = Number(n) || 0;
    for (const [b, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
      const s = Math.round((v / b) * 10) / 10;
      if (s >= 1) return s + u;
    }
    return String(Math.round(v));
  }

  function fmtReset(ms) {
    if (!Number.isFinite(ms)) return '';
    const diff = ms - Date.now();
    if (diff <= -60_000) return text('已重置', 'reset');
    if (diff <= 60_000) return text('即将刷新', 'soon');
    const mins = Math.max(1, Math.round(diff / 60_000));
    if (mins < 60) return text(`${mins}分钟`, `${mins}m`);
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    if (hrs < 24) return remM ? text(`${hrs}小时${remM}分`, `${hrs}h ${remM}m`) : text(`${hrs}小时`, `${hrs}h`);
    const days = Math.floor(hrs / 24);
    const remH = hrs % 24;
    return remH ? text(`${days}天${remH}小时`, `${days}d ${remH}h`) : text(`${days}天`, `${days}d`);
  }

  function dayKeyFromDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }

  function fmtShortDay(key) {
    const parts = String(key || '').split('-');
    if (parts.length !== 3) return String(key || '');
    const m = Number(parts[1]), d = Number(parts[2]);
    return text(`${m}月${d}日`, `${m}/${d}`);
  }

  function fmtFullDay(key) {
    const parts = String(key || '').split('-');
    if (parts.length !== 3) return String(key || '');
    const y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    const wkZh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dow] || '';
    const wkEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow] || '';
    return text(`${m}月${d}日 ${wkZh}`, `${key} · ${wkEn}`);
  }

  function fmtHour(h) {
    return String(h).padStart(2, '0') + ':00';
  }

  function mk(tag, cls, txt, attrs) {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (txt != null) el.textContent = txt;
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v != null) el.setAttribute(k, String(v));
      }
    }
    return el;
  }

  function mkSv(tag, attrs) {
    const n = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (let i = 0; i < attrs.length; i += 2) n.setAttribute(attrs[i], String(attrs[i + 1]));
    return n;
  }

  function svgIcon(pathD) {
    const s = mkSv('svg', ['viewBox', '0 0 24 24', 'aria-hidden', 'true', 'focusable', 'false']);
    s.append(mkSv('path', ['d', pathD]));
    return s;
  }

  function localNote(data) {
    return text('仅统计本机已保存会话（不含云端）', 'Counts saved local sessions only (excludes cloud)') +
      (data.estimated ? text(' · 部分用量按最后更新日估算',' · Some usage estimated by last update date') : '');
  }

  const { aggregate, invalidate } = createHomeAggregate({ fmtInt, dayKeyFromDate });
  const { mergeRateLimits, resolveQuotaData, renderQuotasTab } = createHomeQuotas(source, { fmtReset, mk, requestStats });
  const { displayModelName, renderModelsTab } = createHomeCharts(ui, filters, source, {
    isFn, fmtCompact, fmtShortDay, mk, mkSv, localNote, render,
  });
  const { hideHeatTip, renderOverviewMain } = createHomeHeatmap(ui, filters, {
    HEAT_KEY, isFn, fmtInt, fmtCompact, fmtShortDay, fmtFullDay, fmtHour, displayModelName, mk, localNote, render,
  });
  const { ensureSeat, unmount, syncExpandedAttrs, animatePanelToggle } =
    createHomeLayout(ui, { onLayoutChange, isFn, mk, hideHeatTip, cancelRequests });

  function cancelRequests() {
    clearTimeout(refreshTimeout);
    source.refreshing = false;
    clearTimeout(retryTimer);
    retryTimer = 0;
  }

  function requestStats(force = false) {
    if (disposed || !config.enabled || !config.homeStudio) return;
    requested = true;
    if (force) {
      source.refreshing = true;
      clearTimeout(refreshTimeout);
      refreshTimeout = setTimeout(()=>{
        source.refreshing = false;
        if (!disposed && ui.isHomeNow) render(true);
      },15000);
      render(true);
    }
    sendHost({ type: 'requestHomeStats', force });
    // Home can be re-enabled with a quota view already selected. Ask for
    // delivery even if the daemon's last telemetry signature is unchanged.
    if (!force && !source.liveRateLimits && (ui.isExpanded || activeTab === 'quotas')) {
      sendHost({ type: 'requestTelemetry', force: false });
    }
    clearTimeout(retryTimer);
    if (!source.statsSnap) {
      retryTimer = setTimeout(() => {
        retryTimer = 0;
        if (!disposed && ui.isHomeNow && !source.statsSnap && config.enabled && config.homeStudio) {
          sendHost({ type: 'requestHomeStats', force: false });
        }
      }, 1500);
    }
  }

  function renderExpandedSideRail(q) {
    // Use <div role="region"> instead of <aside> so Prism Rim never mistakes it for app sidebar
    const sideCol = mk('div', 'cp-hs-side', null, { role: 'region', 'aria-label': text('实时配额', 'Live Quotas') });
    const sideHead = mk('div', 'cp-hs-side-head');
    const sideTitle = mk('span', 'cp-hs-side-title');
    sideTitle.append(
      mk('i', 'cp-hs-dot', null, { 'aria-hidden': 'true', 'data-pace': q?.pace || 'ok' }),
      mk('span', '', text('实时配额', 'Live Quotas'))
    );
    const syncBtn = mk('button', 'cp-hs-sync', source.refreshing ? '…' : text('同步', 'Sync'), { type: 'button' });
    syncBtn.disabled = source.refreshing;
    syncBtn.onclick = () => {
      requestStats(true);
      sendHost({ type: 'requestTelemetry', force: true });
    };
    sideHead.append(sideTitle, syncBtn);
    sideCol.append(sideHead);

    const poolsWrap = mk('div', 'cp-hs-pools');
    if (!q) {
      poolsWrap.append(mk('div', 'cp-hs-side-empty', text('等待实时额度快照…', 'Waiting for live quota snapshot…')));
    } else {
      const poolEl = mk('div', 'cp-hs-pool', null, { 'data-quota-kind': 'codex' });
      const poolHead = mk('div', 'cp-hs-pool-head');
      const label = q.planType ? `Codex (${q.planType})` : 'Codex';
      const nameEl = mk('span', 'cp-hs-pool-name', label);
      nameEl.title = label;
      poolHead.append(nameEl, mk('span', 'cp-hs-pace', q.paceLabel, { 'data-pace': q.pace }));
      poolEl.append(poolHead);

      const tracksEl = mk('div', 'cp-hs-tracks');
      for (const w of q.windows) {
        const trackEl = mk('div', 'cp-hs-track', null, w.warn ? { 'data-warn': w.warn } : null);
        const row = mk('div', 'cp-hs-track-row');
        row.append(mk('span', 'cp-hs-track-lbl', w.lbl));
        const valWrap = mk('span', 'cp-hs-track-val');
        valWrap.append(mk('span', 'cp-hs-track-pct', `${Math.round(w.rem)}%`));
        if (w.eta) valWrap.append(mk('span', 'cp-hs-track-eta', w.eta));
        row.append(valWrap);
        const bar = mk('div', 'cp-hs-bar');
        const fill = mk('i', 'cp-hs-fill');
        fill.style.width = `${w.rem.toFixed(1)}%`;
        bar.append(fill);
        trackEl.append(row, bar);
        tracksEl.append(trackEl);
      }
      poolEl.append(tracksEl);
      poolsWrap.append(poolEl);
    }
    sideCol.append(poolsWrap);

    const sideFoot = mk('div', 'cp-hs-side-foot');
    const summaryEl = mk('span', 'cp-hs-summary');
    if (q) {
      summaryEl.append(
        mk('i', 'cp-hs-dot', null, { 'data-pace': q.pace, 'aria-hidden': 'true' }),
        mk('span', '', `${text(`${q.windows.length} 个窗口`, `${q.windows.length} windows`)} · ${q.paceLabel}`)
      );
    } else {
      summaryEl.append(mk('span', '', text('实时配额', 'Live Quotas')));
    }
    const inspectBtn = mk('button', 'cp-hs-inspect', null, { type: 'button' });
    inspectBtn.append(mk('span', '', text('详情', 'Inspect')), svgIcon('M9 6l6 6-6 6'));
    inspectBtn.onclick = () => {
      activeTab = 'quotas';
      sendHost({ type: 'requestTelemetry', force: false });
      render(true);
    };
    sideFoot.append(summaryEl, inspectBtn);
    sideCol.append(sideFoot);
    return sideCol;
  }

  // Exact Models Chart + In-Place Click-to-Focus Highlight ported from home-studio-models-chart.js
  function render(force = false) {
    if (disposed || !ensureSeat()) return;
    const { data, activeProject, selectedDay, key: aggregateKey } = aggregate(source.statsSnap, filters);
    filters.activeProject = activeProject;
    filters.selectedDay = selectedDay;
    const q = resolveQuotaData();
    const key = [
      config.language, de.lang, mode(), palette(), config.accent,
      activeTab, filters.activeRange, filters.activeProject, filters.agentScope, filters.heatDays, filters.selectedDay, +filters.includeArchived, filters.metricMode, +ui.isExpanded,
      aggregateKey, +ui.modelsExpanded, +source.refreshing, source.statsSnap?.sig || '',
      q ? `${q.pace}:${q.windows.map((w) => Math.round(w.rem)).join(',')}` : '',
    ].join('|');
    if (!force && key === ui.lastRenderKey && ui.bodyEl.childElementCount > 0) return;
    ui.lastRenderKey = key;

    hideHeatTip();
    ui.bodyEl.replaceChildren();

    // Single flex-wrap header matching RMvdesi/obsidian-prism home-studio-panel.js
    const head = mk('div', 'cp-hs-head');
    const headLeft = mk('div', 'cp-hs-head-left');
    const tabs = mk('div', 'cp-hs-pills cp-hs-tabs', null, { role: 'tablist' });
    for (const [id, lbl] of [
      ['overview', text('概览', 'Overview')],
      ['models', text('模型', 'Models')],
      ['quotas', text('模型配额', 'Quotas')],
    ]) {
      const b = mk('button', 'cp-hs-pill cp-hs-tab', lbl, {
        type: 'button',
        role: 'tab',
        'data-tab': id,
        ...(activeTab === id ? { 'data-active': '' } : null),
      });
      b.onclick = () => {
        if (activeTab === id) return;
        activeTab = id;
        if (id !== 'models') { ui.focusedModel = ''; ui.modelsFocusCtl = null; }
        if (id === 'quotas') sendHost({ type: 'requestTelemetry', force: false });
        render(true);
      };
      tabs.append(b);
    }
    headLeft.append(tabs);

    const headRight = mk('div', 'cp-hs-head-right');
    if (activeTab !== 'quotas') {
      if (data.projects.length) {
        const sel = mk('select', 'cp-hs-select', null, { 'aria-label': text('项目筛选', 'Project filter') });
        sel.append(mk('option', '', text('全部项目', 'All Projects'), { value: 'all' }));
        for (const p of data.projects) {
          sel.append(mk('option', '', `${p.name} (${fmtCompact(p.tokens)})`, { value: p.name }));
        }
        sel.value = filters.activeProject;
        sel.onchange = () => {
          filters.activeProject = sel.value || 'all';
          render(true);
        };
        headRight.append(sel);
      }

      const scope = mk('select','cp-hs-select',null,{'data-agent-scope':'1','aria-label':text('会话类型','Session type')});
      for (const [value,label] of [['all',text('全部会话','All sessions')],['main',text('主会话','Main')],['subagent',text('子代理','Subagents')]]) {
        scope.append(mk('option','',label,{value}));
      }
      scope.value=filters.agentScope;
      scope.onchange=()=>{
        filters.agentScope=scope.value;
        try { win.localStorage?.setItem(SCOPE_KEY,filters.agentScope); } catch {}
        render(true);
      };
      headRight.append(scope);

      if (data.hasData && (data.hasArchivedAny || !filters.includeArchived)) {
        const archBtn = mk('button', 'cp-hs-tg', null, {
          type: 'button',
          'aria-pressed': String(!filters.includeArchived),
          title: text('切换含归档 / 仅当前会话', 'Toggle All / Current sessions'),
        });
        archBtn.append(
          svgIcon('M7 10h14l-4-4m0 8H3l4 4'),
          mk('span', '', filters.includeArchived ? text('含归档', 'All') : text('仅当前', 'Current'))
        );
        archBtn.onclick = () => {
          filters.includeArchived = !filters.includeArchived;
          try { win.localStorage?.setItem(ARCHIVE_KEY, filters.includeArchived ? 'all' : 'active'); } catch {}
          render(true);
        };
        headRight.append(archBtn);
      }

      // Metric mode pill switch (总计 | 计费) matching obsidian-prism .ag-cs-home-metrics
      const metrics = mk('div', 'cp-hs-pills cp-hs-metrics', null, { role: 'group', 'data-token-scope': '1' });
      for (const [mId, mLbl, mTip] of [
        ['all', text('总计', 'Total'), text('统计全部 Token 用量（含缓存读取）', 'Includes all tokens (including cache reads)')],
        ['billable', text('计费', 'Billable'), text('不含免计费缓存读取（Cache Read）', 'Excludes non-billable cache reads')],
      ]) {
        const b = mk('button', 'cp-hs-pill cp-hs-metric', mLbl, {
          type: 'button',
          'data-metric-mode': mId,
          'aria-pressed': String(filters.metricMode === mId),
          title: mTip,
          ...(filters.metricMode === mId ? { 'data-active': '' } : null),
        });
        b.onclick = () => {
          if (filters.metricMode === mId) return;
          filters.metricMode = mId;
          try { win.localStorage?.setItem(METRIC_KEY, filters.metricMode); } catch {}
          render(true);
        };
        metrics.append(b);
      }
      headRight.append(metrics);

      // Range pill group (全部 | 30 天 | 7 天)
      const rangePills = mk('div', 'cp-hs-pills cp-hs-ranges', null, { role: 'group' });
      for (const [rId, rLbl] of [['all', text('全部', 'All')], ['30d', text('30 天', '30d')], ['7d', text('7 天', '7d')]]) {
        const b = mk('button', 'cp-hs-pill cp-hs-range', rLbl, {
          type: 'button',
          'data-range': rId,
          ...(filters.activeRange === rId ? { 'data-active': '' } : null),
        });
        b.onclick = () => {
          if (filters.activeRange === rId) return;
          filters.activeRange = rId;
          render(true);
        };
        rangePills.append(b);
      }
      headRight.append(rangePills);
    }

    // Two-column expand button matching obsidian-prism home-studio-expand.js
    const expTip = ui.isExpanded ? text('收起紧凑视图', 'Collapse to compact view') : text('展开双栏视图', 'Expand two-column view');
    const expBtn = mk('button', 'cp-hs-exp-btn', null, {
      type: 'button',
      'data-cp-hs-expand': '1',
      'aria-expanded': String(ui.isExpanded),
      'aria-label': expTip,
      title: expTip,
    });
    expBtn.append(svgIcon(ui.isExpanded ? 'M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'));
    expBtn.onclick = () => {
      ui.isExpanded = !ui.isExpanded;
      try { win.localStorage?.setItem(EXPAND_KEY, ui.isExpanded ? '1' : '0'); } catch {}
      if (ui.isExpanded) sendHost({ type: 'requestTelemetry', force: false });
      animatePanelToggle(ui.isExpanded, () => {
        syncExpandedAttrs();
        render(true);
      });
    };
    head.append(headLeft, headRight, expBtn);
    ui.bodyEl.append(head);

    if (activeTab === 'quotas') {
      ui.bodyEl.append(renderQuotasTab(q));
      return;
    }

    if (activeTab === 'models') {
      ui.bodyEl.append(renderModelsTab(data));
      return;
    }

    const mainNodes = renderOverviewMain(data);
    if (ui.isExpanded) {
      const split = mk('div', 'cp-hs-split');
      const mainCol = mk('div', 'cp-hs-main');
      mainCol.append(...mainNodes);
      split.append(mainCol, renderExpandedSideRail(q));
      ui.bodyEl.append(split);
    } else {
      ui.bodyEl.append(...mainNodes);
    }
  }

  listen(win, 'keydown', (ev) => {
    if (ev.key !== 'Escape' || !ui.seat?.isConnected) return;
    if (ui.focusedModel && activeTab === 'models') {
      ui.focusedModel = '';
      ui.modelsFocusCtl?.setFocus?.('');
    } else if (filters.selectedDay && activeTab === 'overview') {
      filters.selectedDay = '';
      render(true);
    }
  });

  function update({ box, home, aboveRail }) {
    ui.petsAboveRail = Boolean(aboveRail && config.mascot?.enabled);
    const enteringHome = Boolean(home) && !ui.isHomeNow;
    ui.anchorComposer = box || null;
    ui.isHomeNow = Boolean(home);
    if (!ui.isHomeNow || !config.enabled || !config.homeStudio) {
      unmount();
      return;
    }
    if (enteringHome) {
      if (!source.statsSnap) filters.bookPick = Math.random();
    }
    if (enteringHome || !requested) requestStats(false);
    render(false);
  }

  function setStats(payload) {
    clearTimeout(refreshTimeout);
    source.refreshing = false;
    clearTimeout(retryTimer);
    retryTimer = 0;
    if (!payload || typeof payload !== 'object') return;
    invalidate();
    source.statsSnap = payload;
    if (payload.rateLimits) mergeRateLimits(payload.rateLimits);
    if (ui.isHomeNow && config.enabled && config.homeStudio) render(true);
  }

  function setRateLimits(rl) {
    if (!mergeRateLimits(rl)) return;
    if (ui.isHomeNow && config.enabled && config.homeStudio && (activeTab === 'quotas' || ui.isExpanded)) render(true);
  }

  function applyTheme() {
    if (!config.enabled || !config.homeStudio) {
      invalidate();
      source.statsSnap = source.liveRateLimits = null;
      requested = false;
      unmount();
      return;
    }
    if (ui.isHomeNow) {
      if (!requested) requestStats(false);
      render(true);
    }
  }

  function destroy() {
    unmount();
    ui.seat = ui.panelEl = ui.bodyEl = ui.heatTip = ui.anchorComposer = ui.modelsFocusCtl = null;
    invalidate();
    if (disposed) source.statsSnap = source.liveRateLimits = null;
    ui.isHomeNow = requested = source.refreshing = false;
  }

  return { update, setStats, setRateLimits, applyTheme, destroy };
}
