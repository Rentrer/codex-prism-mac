/* Codex Prism · GPL-3.0-only */
function createVialMetrics(ui, panel, { computeResolvedState, applyBlockOrder, format }) {
  const { formatTok, formatTokPrecise, formatTps, formatEffortLabel, formatSec, formatWindowLabel } = format;
  let copyTimer;
  function syncShadowTheme(critical = false, band = 'normal', quotaWarn = 0) {
    if (!ui.host) return;
    const dk = mode() === 'dark';
    setAttr(ui.host, 'data-theme', dk ? 'dark' : 'light');
    setAttr(ui.host, 'data-skin', palette());
    setAttr(ui.host, 'data-accent', config.accent || 'follow');
    setAttr(ui.host, 'data-corners', config.cornerStyle || 'balanced');
    setAttr(ui.host, 'data-motion', motion());
    setAttr(ui.host, 'data-critical', critical ? '1' : null);
    setAttr(ui.host, 'data-band', band === 'high' ? 'high' : band === 'near' ? 'near' : null);
    setAttr(ui.host, 'data-quota-warn', quotaWarn === 2 ? '2' : quotaWarn === 1 ? '1' : null);
    const tinted = de.getAttribute('data-codex-prism-tint') === '1';
    setAttr(ui.host, 'data-tinted', tinted ? '1' : null);
    if (tinted) {
      for (let i = 0; i < 3; i++) {
        const val = de.style.getPropertyValue('--codex-prism-tone-' + i).trim();
        if (val) ui.host.style.setProperty('--cp-wp-' + i, val);
      }
    } else {
      for (let i = 0; i < 3; i++) ui.host.style.removeProperty('--cp-wp-' + i);
    }
  }

  function renderTelemetryLine(s) {
    if (!ui.legDotsEl || !ui.legTipEl) return;
    for (let i = 0; i < 3; i++) {
      if (ui.legLabels[i]) ui.legLabels[i].textContent = s.layerNames[i] || '';
    }
    if (panel.hoveredSlice >= 0) {
      const r = s.ratios[panel.hoveredSlice] || 0;
      const tok = Math.round(r * s.maxTokens);
      const pct = (r * 100).toFixed(1).replace(/\.0$/, '');
      ui.legTipEl.textContent = `${s.layerNames[panel.hoveredSlice]} · ~${formatTokPrecise(tok)} (${pct}%)`;
      ui.legDotsEl.hidden = true;
      ui.legTipEl.hidden = false;
    } else {
      ui.legDotsEl.hidden = false;
      ui.legTipEl.hidden = true;
    }
  }

  function timingLabel(source) {
    return source === 'reported' ? text('实测','Actual') : text('估算','Est.');
  }

  async function copyUsage(event) {
    event.stopPropagation();
    const button = event.currentTarget;
    const s = computeResolvedState();
    const speed = s.latestTps ?? s.avgTps;
    const fmt = n => n.toLocaleString('en-US');
    const lines = [
      text('上下文 ','Context ') + (s.pending || !s.hasContext ? '—' : fmt(s.usedTokens)+' / '+fmt(s.maxTokens)+' ('+s.pct+'%)'),
      s.autoCompactLimit && text('自动压缩 ','Auto-compact ')+fmt(s.autoCompactLimit),
      s.totalSessionTokens && text('会话累计 ','Session total ')+fmt(s.totalSessionTokens),
      Number.isFinite(speed) && text('速率 ','Speed ')+speed.toFixed(1)+' tok/s',
      Number.isFinite(s.ttftSeconds) && text('首字 ','TTFT ')+formatSec(s.ttftSeconds)+' ('+timingLabel(s.ttftSource)+')',
      Number.isFinite(s.cacheHitRate) && text('单轮缓存 ','Latest cache ')+(100*s.cacheHitRate).toFixed(1)+'%',
      Number.isFinite(s.avgCacheRate) && text('平均缓存 ','Average cache ')+(100*s.avgCacheRate).toFixed(1)+'%',
    ];
    try {
      await win.navigator.clipboard.writeText(lines.filter(Boolean).join('\n'));
      button.textContent = text('已复制','Copied');
    } catch { button.textContent = text('复制失败','Failed'); }
    if (!button.isConnected) return;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(()=>{button.textContent=text('复制','Copy');},1800);
  }

  function renderTrend(el,turns,delay) {
    const points = turns.slice(-8);
    const values = points.map(t=>delay ? t.ttftSeconds : t.latestTps ?? t.avgTps);
    const valid = values.filter(Number.isFinite);
    const labels = values.map((n,i)=>!Number.isFinite(n) ? '—' :
      delay ? formatSec(n)+' ('+timingLabel(points[i].ttftSource)+')' : n.toFixed(1)+' tok/s');
    const tip = valid.length < 2 ? '' : text('最近 '+points.length+' 轮','Last '+points.length+' turns')+' · '+labels.join(' → ');
    if (el.dataset.key === tip) return;
    el.dataset.key = tip;
    el.hidden = !tip;
    el.title = tip;
    el.setAttribute('aria-label',tip);
    const peak = Math.max(0.01,...valid);
    el.replaceChildren(...(tip ? values.map(n=>{
      const bar = doc.createElement('i');
      bar.style.height = Number.isFinite(n) ? Math.max(2,Math.round(14*n/peak))+'px' : '0';
      return bar;
    }) : []));
  }

  function renderContent(resolved) {
    if (!ui.card || !panel.open) return;
    const s = resolved ?? computeResolvedState();
    const quotaWarn = Math.max(s.primary?.warn || 0, s.secondary?.warn || 0);
    syncShadowTheme(s.critical, s.band, quotaWarn);

    ui.card.dataset.mode = panel.viewMode;
    ui.card.dataset.pending = s.pending ? '1' : '0';
    ui.railPct.textContent = s.pending ? '—' : s.pct + '%';
    ui.railPct.dataset.band = s.band;
    const tps = s.latestTps ?? s.avgTps;
    ui.railFoot.textContent = Number.isFinite(tps) && tps > 0 ? formatTps(tps) : (formatEffortLabel(s.effortRaw) || formatTok(s.maxTokens));

    ui.compactBtn.hidden = !s.warnHold;
    // Match Obsidian Prism: button displays the CURRENT active mode with glowing dot
    ui.modeBtn.dataset.mode = panel.viewMode;
    ui.modeBtn.setAttribute('aria-pressed', String(panel.viewMode === 'vial'));
    ui.modeBtn.textContent = panel.viewMode === 'vial' ? text('实体试管', 'Vial') : text('极简长条', 'Bar');

    // Tier 1: Context Hero + Model + Specs + 3-Segment Bar + Dot Legend
    ui.heroPct.dataset.band = s.band;
    ui.heroPct.textContent = ui.railPct.textContent;
    ui.heroSub.textContent = s.pending ? text('已压缩，等待更新','Waiting for usage') :
      text('已用 · '+s.remPct+'% 剩余','used · '+s.remPct+'% free');
    const fmt = n => n.toLocaleString('en-US');
    ui.heroTok.textContent = s.pending ? '—' : formatTokPrecise(s.usedTokens)+' / '+formatTokPrecise(s.maxTokens);
    ui.heroTok.title = s.pending ? '' : fmt(s.usedTokens)+' / '+fmt(s.maxTokens);
    const limit = s.autoCompactLimit;
    const ratio = limit && limit <= s.maxTokens ? limit / s.maxTokens : null;
    ui.thresholdEl.hidden = !ratio;
    if (ratio) ui.thresholdEl.style.left = (ratio * 100)+'%';
    if (ui.vialTick) {
      ui.vialTick.hidden = !ratio;
      // Match the water surface range in vial-core (hem + 14 to lip + 8).
      if (ratio) ui.vialTick.style.top = (212 - ratio * 188)+'px';
    }
    const labels = [];
    if (s.warningTokens) labels.push(text('预警 ','Warn at ')+fmt(s.warningTokens));
    if (s.configuredWindow) labels.push(text('配置窗口 ','Configured ')+fmt(s.configuredWindow));
    if (s.configResolved) labels.push(text('自动压缩 ','Auto-compact ')+(limit ? fmt(limit) : text('模型默认','Model default')));
    if (limit && !s.pending && s.hasContext) labels.push(text('距阈值 ','Until threshold ')+fmt(Math.max(0,limit-s.usedTokens)));
    ui.limitsEl.hidden = !labels.length;
    if (ui.limitsEl.dataset.key !== labels.join('|')) {
      ui.limitsEl.dataset.key = labels.join('|');
      ui.limitsEl.replaceChildren(...labels.map(label=>{
        const span=doc.createElement('span');
        span.textContent=label;
        return span;
      }));
    }

    const eff = formatEffortLabel(s.effortRaw);
    ui.modelTextEl.textContent = eff ? `${s.displayName} (${eff})` : s.displayName;
    const rawEfforts = s.spec?.supportedEfforts || [];
    const shortEffort = (raw) => {
      const k = String(raw || '').trim().toLowerCase();
      if (k === 'persistent') return text('持久', 'pers.');
      return formatEffortLabel(k);
    };
    const effRange = rawEfforts.length >= 2
      ? `${shortEffort(rawEfforts[0])}–${shortEffort(rawEfforts[rawEfforts.length - 1])}`
      : rawEfforts.length === 1 ? shortEffort(rawEfforts[0]) : '';
    const mods = s.spec?.modalities?.length
      ? s.spec.modalities.map((m) => (m === 'text' ? text('文', 'T') : m === 'image' ? text('图', 'I') : m === 'audio' ? text('音', 'A') : m)).join('/')
      : '';
    const winPair = s.spec?.contextWindow ? `${formatTok(s.maxTokens, true)}/${formatTok(s.spec.contextWindow, true)}` : formatTok(s.maxTokens, true);
    ui.modelSpecEl.textContent = [winPair, mods].filter(Boolean).join(' · ');
    const fullSpecTip = [
      ui.modelTextEl.textContent,
      s.spec?.contextWindow ? `${formatTokPrecise(s.maxTokens)} / ${formatTokPrecise(s.spec.contextWindow)} (${Math.round(100 * s.maxTokens / s.spec.contextWindow)}%)` : '',
      effRange ? `${text('推理', 'Effort')}: ${effRange}` : '',
      s.spec?.modalities?.length ? s.spec.modalities.join(', ') : '',
    ].filter(Boolean).join(' · ');
    ui.modelTextEl.title = fullSpecTip;
    ui.modelSpecEl.title = fullSpecTip;

    ui.bwEl.dataset.warn = s.critical ? '1' : '0';
    ui.segEls.forEach((el, idx) => {
      const r = s.ratios[idx] || 0;
      el.style.width = `${Math.max(0, Math.min(100, r * 100)).toFixed(2)}%`;
      el.dataset.active = r > 0.002 ? '1' : '0';
    });
    renderTelemetryLine(s);

    // Tier 2: 3-Cell Horizontal Performance KPI Strip
    const hasTps = Number.isFinite(tps) && tps > 0;
    ui.kpiSpeedVal.textContent = hasTps ? tps.toFixed(1) : '—';
    ui.kpiSpeedUnit.textContent = hasTps ? 'tok/s' : '';

    const hasTtft = Number.isFinite(s.ttftSeconds) && s.ttftSeconds >= 0;
    ui.kpiTtftVal.textContent = hasTtft ? formatSec(s.ttftSeconds).replace(/s$/, '') : '—';
    ui.kpiTtftUnit.textContent = hasTtft ? 's' : '';
    ui.kpiTtftLabel.textContent = text('首字','TTFT') + (hasTtft ? ' · '+timingLabel(s.ttftSource) : '');
    ui.kpiTtftLabel.title = !hasTtft ? '' : s.ttftSource === 'reported'
      ? text('由 Codex 报告的首字耗时','Time to first token reported by Codex')
      : text('根据首条输出事件估算','Estimated from the first output event');
    renderTrend(ui.speedTrend,s.recentTurns,false);
    renderTrend(ui.ttftTrend,s.recentTurns,true);

    const priCache = panel.showAvgCache ? s.avgCacheRate : s.cacheHitRate;
    const secCache = panel.showAvgCache ? s.cacheHitRate : s.avgCacheRate;
    const shownCache = Number.isFinite(priCache) ? priCache : secCache;
    ui.kpiCacheLbl.textContent = `${text('缓存', 'Cache')} · ${panel.showAvgCache ? text('均值', 'Avg') : text('单轮', 'Latest')}`;
    ui.kpiCacheVal.textContent = Number.isFinite(shownCache) ? `${(shownCache * 100).toFixed(1)}%` : '—';
    ui.kpiCacheSub.textContent = Number.isFinite(priCache) && Number.isFinite(secCache)
      ? `${panel.showAvgCache ? text('单', 'L') : text('均', 'avg')} ${Math.round(secCache * 100)}%`
      : '';
    ui.kpiCacheBtn.dataset.cacheMode = panel.showAvgCache ? 'avg' : 'latest';
    ui.kpiCacheBtn.setAttribute('aria-pressed', String(panel.showAvgCache));
    ui.kpiCacheBtn.dataset.warn = !panel.showAvgCache && s.cacheBreak ? String(s.cacheBreak) : '0';

    const cacheTips = [];
    if (s.cacheDetails?.request) {
      const d = s.cacheDetails.request;
      cacheTips.push(`${text('本次请求', 'Latest request')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
    }
    if (s.cacheDetails?.session) {
      const d = s.cacheDetails.session;
      cacheTips.push(`${text('会话累计', 'Session total')}: ${(d.rate * 100).toFixed(1)}% (${d.cached.toLocaleString('en-US')} / ${d.input.toLocaleString('en-US')} tok)`);
    }
    if (s.cacheBreak) {
      cacheTips.push(text('⚠ 检测到本轮缓存命中率大幅回落（可能发生前缀失效）', '⚠ Sharp cache hit-rate drop detected'));
    }
    cacheTips.push(text('点击切换单轮 / 均值缓存命中率', 'Click to toggle Latest / Avg cache hit rate'));
    ui.kpiCacheBtn.title = cacheTips.join('\n');

    // Tier 3: Codex Quota Block
    const windows = [];
    if (s.primary) windows.push(['primary', s.primary]);
    if (s.secondary) windows.push(['secondary', s.secondary]);
    const hideQuota = !windows.length && !s.totalSessionTokens && !s.turns && !s.totalSteps;
    if (ui.blkMap.quota) ui.blkMap.quota.hidden = hideQuota;
    if (!hideQuota) {
      const weeklyWin = windows.find(([k, w]) => w.windowMinutes >= 9000 || (k === 'secondary' && !(w.windowMinutes > 0 && w.windowMinutes < 9000)))?.[1] || null;
      const shortWin = windows.find(([, w]) => w !== weeklyWin)?.[1] || null;
      const weeklyDepleted = Boolean(weeklyWin && Math.round(weeklyWin.rem) <= 0);
      const shortDepleted = Boolean(!weeklyDepleted && shortWin && Math.round(shortWin.rem) <= 0);
      const minRem = windows.length ? Math.min(...windows.map(([, w]) => w.rem)) : 100;
      const pace = weeklyDepleted || shortDepleted || minRem <= 15 ? 'low' : minRem <= 35 ? 'tight' : 'ok';
      ui.paceEl.dataset.pace = pace;
      ui.paceEl.textContent = weeklyDepleted
        ? text('周额已耗尽', 'Weekly Depleted')
        : shortDepleted
          ? text('5h 冷却中', '5h Cooldown')
          : pace === 'low'
            ? text('额度偏低', 'Low Quota')
            : pace === 'tight'
              ? text('余量偏紧', 'Running Low')
              : text('充裕', 'Healthy');
      ui.planTag.textContent = s.planType || '';

      ui.quotaRows.replaceChildren();
      windows.forEach(([, w], i) => {
        const row = doc.createElement('div');
        row.className = 'pv-qrow';
        row.dataset.warn = String(w.warn);
        const lbl = doc.createElement('span');
        lbl.className = 'pv-qlbl';
        lbl.textContent = formatWindowLabel(w.windowMinutes, i);
        const bar = doc.createElement('div');
        bar.className = 'pv-qbar';
        const fill = doc.createElement('i');
        fill.className = 'pv-qs';
        fill.style.width = `${Math.max(0, Math.min(100, w.rem))}%`;
        bar.append(fill);
        const val = doc.createElement('span');
        val.className = 'pv-qval';
        val.textContent = `${Math.round(w.rem)}%${w.eta ? ' · ' + w.eta : ''}`;
        row.append(lbl, bar, val);
        ui.quotaRows.append(row);
      });

      const taskParts = [];
      if (s.totalSessionTokens) taskParts.push(text(`会话累计 · ${formatTok(s.totalSessionTokens, true)}`, `Session · ${formatTok(s.totalSessionTokens, true)}`));
      if (s.turns > 0 && s.totalSteps > 0) {
        taskParts.push(
          s.turns > 1 && s.turnSteps > 0 && s.turnSteps < s.totalSteps
            ? text(`第 ${s.turns} 轮 · ${s.turnSteps}/${s.totalSteps} 步`, `T${s.turns} · ${s.turnSteps}/${s.totalSteps} steps`)
            : text(`${s.turns} 轮 · ${s.totalSteps} 步`, `${s.turns}T · ${s.totalSteps} steps`)
        );
      } else if (s.totalSteps > 0) {
        taskParts.push(text(`${s.totalSteps} 步`, `${s.totalSteps} steps`));
      } else if (s.turns > 0) {
        taskParts.push(text(`${s.turns} 轮`, `${s.turns}T`));
      }
      if (s.credits?.unlimited) taskParts.push(text('无限积分', 'Unlimited'));
      else if (s.credits?.hasCredits) taskParts.push(text(`积分 ${s.credits.balance}`, `Credits ${s.credits.balance}`));
      ui.qTaskEl.hidden = !taskParts.length;
      ui.qTaskEl.textContent = taskParts.join(' · ');
      ui.qTaskEl.title = (s.turns > 0 || s.totalSteps > 0)
        ? text(
            `共 ${s.turns} 轮 · 本轮 ${s.turnSteps} 步 · 累计 ${s.totalSteps} 步`,
            `${s.turns} turns · ${s.turnSteps} steps this turn · ${s.totalSteps} total steps`
          )
        : '';
    }
    applyBlockOrder();
  }

  return { renderTelemetryLine, renderContent, copyUsage, cancelCopy: () => clearTimeout(copyTimer) };
}
