/* Codex Prism · GPL-3.0-only */
function createHomeHeatmap(ui, filters, {
  HEAT_KEY, isFn, fmtInt, fmtCompact, fmtShortDay, fmtFullDay, fmtHour, displayModelName, mk, localNote, render,
}) {
  let heatTipRaf = 0;
  let shownHeatCell = null, pendingHeatCell = null, pendingHeatGrid = null;
  // Exact tooltip choreography ported from RMvdesi/obsidian-prism home-studio-panel.js
  const useAnchorTip = () => {
    try { return !!(win.CSS?.supports?.('anchor-name', '--a')); } catch { return false; }
  };

  function hideHeatTip() {
    shownHeatCell?.style?.removeProperty?.('anchor-name');
    shownHeatCell = pendingHeatCell = pendingHeatGrid = null;
    if (heatTipRaf && isFn(win.cancelAnimationFrame)) {
      win.cancelAnimationFrame(heatTipRaf);
      heatTipRaf = 0;
    }
    if (ui.heatTip) {
      ui.heatTip.removeAttribute('data-shown');
      try { ui.heatTip.hidePopover?.(); } catch {}
    }
  }

  function flushHeatTip() {
    heatTipRaf = 0;
    const cell = pendingHeatCell, grid = pendingHeatGrid;
    const tipText = cell?.isConnected !== false && grid && ui.heatTip ? cell.getAttribute('data-tip') : '';
    if (!tipText) return;
    const prev = shownHeatCell;
    const anchor = useAnchorTip() && isFn(cell.style?.setProperty);
    shownHeatCell = cell;
    if (anchor) {
      if (prev && prev !== cell) prev.style?.removeProperty?.('anchor-name');
      cell.style.setProperty('anchor-name', '--cp-heat-cell');
      setAttr(ui.heatTip, 'data-cp-anchor', '1');
      setAttr(ui.heatTip, 'popover', 'manual');
    } else {
      const gW = grid.clientWidth || 480, gH = grid.clientHeight || 96;
      const cL = cell.offsetLeft || 0, cT = cell.offsetTop || 0, cW = cell.offsetWidth || 10, cH = cell.offsetHeight || 10;
      const estW = Math.max(88, Math.min(240, tipText.length * 6.8 + 18));
      const left = Math.min(Math.max(cL + (cW - estW) * 0.5, 0), Math.max(0, gW - estW));
      const bH = gH - cT - cH;
      const top = bH > cT && bH >= 30 ? cT + cH + 6 : cT - 30;
      ui.heatTip.style.transform = `translate3d(${Math.round(left)}px,${Math.round(top)}px,0)`;
    }
    if (ui.heatTip.textContent !== tipText) ui.heatTip.textContent = tipText;
    setAttr(ui.heatTip, 'data-shown', 'true');
    if (anchor) {
      try { if (!ui.heatTip.matches?.(':popover-open')) ui.heatTip.showPopover?.(); } catch {}
    }
  }

  function showHeatTip(cell, grid) {
    if (!cell || !ui.heatTip || cell === shownHeatCell) return;
    pendingHeatCell = cell;
    pendingHeatGrid = grid;
    if (isFn(win.requestAnimationFrame)) heatTipRaf ||= win.requestAnimationFrame(flushHeatTip);
    else flushHeatTip();
  }

  function renderDayDrilldown(detail) {
    const card = mk('div', 'cp-hs-day', null, { 'data-day-drilldown': detail.date, role: 'region', 'aria-label': fmtFullDay(detail.date) });

    // Header row: date + summary badges + prev/next/close controls
    const head = mk('div', 'cp-hs-day-head');
    const titleWrap = mk('div', 'cp-hs-day-title-wrap');
    titleWrap.append(mk('span', 'cp-hs-day-date', fmtFullDay(detail.date)));
    const metaParts = [`${fmtCompact(detail.totalTokens)} tok`];
    const totalSess = detail.mainSessions + detail.subagentSessions;
    if (totalSess > 0) metaParts.push(text(`${totalSess} 会话`, `${totalSess} sess`));
    if (detail.cachePct != null) metaParts.push(text(`缓存 ${detail.cachePct.toFixed(1)}%`, `Cache ${detail.cachePct.toFixed(1)}%`));
    titleWrap.append(mk('span', 'cp-hs-day-meta', metaParts.join(' · ')));

    const nav = mk('div', 'cp-hs-day-nav');
    const mkNav = (label, tip, targetDate, extraAttr) => {
      const btn = mk('button', 'cp-hs-day-btn', label, { type: 'button', title: tip, 'aria-label': tip, ...extraAttr });
      if (!targetDate && !extraAttr?.['data-day-close']) btn.disabled = true;
      btn.onclick = () => {
        filters.selectedDay = extraAttr?.['data-day-close'] ? '' : targetDate;
        render(true);
      };
      return btn;
    };
    nav.append(
      mkNav('‹', text('上一活跃日', 'Previous active day'), detail.prevDate, { 'data-day-prev': detail.prevDate || '' }),
      mkNav('›', text('下一活跃日', 'Next active day'), detail.nextDate, { 'data-day-next': detail.nextDate || '' }),
      mkNav('×', text('收起当日详情', 'Close day details'), '', { 'data-day-close': '1' })
    );
    head.append(titleWrap, nav);
    card.append(head);

    // 24-hour distribution chart
    const hrSection = mk('div', 'cp-hs-day-hours');
    const hrHead = mk('div', 'cp-hs-day-subhead');
    hrHead.append(mk('span', 'cp-hs-day-sublbl', text('当日小时分布', 'Hourly breakdown')));
    const defaultReadout = detail.hasHourly && detail.peakHour >= 0
      ? text(`最忙 ${fmtHour(detail.peakHour)} · ${fmtCompact(detail.maxHourTokens)}`, `Peak ${fmtHour(detail.peakHour)} · ${fmtCompact(detail.maxHourTokens)}`)
      : '';
    const hrReadout = mk('span', 'cp-hs-day-readout', defaultReadout);
    hrHead.append(hrReadout);
    hrSection.append(hrHead);

    if (detail.hasHourly && detail.maxHourTokens > 0) {
      const bars = mk('div', 'cp-hs-hr-bars', null, { 'data-hourly-chart': '1' });
      for (const h of detail.hours) {
        const pct = h.total > 0 ? Math.max(4, Math.round((h.total / detail.maxHourTokens) * 1000) / 10) : 0;
        const mainShare = h.total > 0 ? (h.main / h.total) * 100 : 0;
        const subShare = h.total > 0 ? (h.subagent / h.total) * 100 : 0;
        const spanLbl = `${fmtHour(h.hour)}–${fmtHour((h.hour + 1) % 24)}`;
        const tipParts = [`${spanLbl} · ${fmtCompact(h.total)} tok`];
        if (h.total > 0 && (h.main > 0 || h.subagent > 0)) {
          tipParts.push(text(`主 ${fmtCompact(h.main)} · 子 ${fmtCompact(h.subagent)}`, `Main ${fmtCompact(h.main)} · Sub ${fmtCompact(h.subagent)}`));
        }
        const tipText = tipParts.join(' · ');
        const col = mk('div', 'cp-hs-hr-col', null, {
          'data-hour': String(h.hour),
          ...(h.hour === detail.peakHour ? { 'data-peak': '1' } : null),
          ...(h.total === 0 ? { 'data-empty': '1' } : null),
          'data-tip': tipText,
          title: tipText,
        });
        if (pct > 0) {
          const stack = mk('div', 'cp-hs-hr-stack');
          stack.style.height = `${pct}%`;
          if (subShare > 0) {
            const subSeg = mk('i', 'cp-hs-hr-sub');
            subSeg.style.height = `${subShare.toFixed(1)}%`;
            stack.append(subSeg);
          }
          if (mainShare > 0) {
            const mainSeg = mk('i', 'cp-hs-hr-main');
            mainSeg.style.height = `${mainShare.toFixed(1)}%`;
            stack.append(mainSeg);
          }
          col.append(stack);
        }
        bars.append(col);
      }
      bars.addEventListener?.('mouseover', (ev) => {
        const col = ev.target?.closest?.('.cp-hs-hr-col');
        const t = col?.getAttribute?.('data-tip');
        if (t) hrReadout.textContent = t;
      });
      bars.addEventListener?.('mouseleave', () => {
        hrReadout.textContent = defaultReadout;
      });
      const axis = mk('div', 'cp-hs-hr-axis');
      for (const lbl of ['00', '06', '12', '18', '23']) axis.append(mk('span', '', lbl));
      hrSection.append(bars, axis);
    } else {
      const emptyMsg = detail.totalTokens > 0
        ? text('该日仅含估算总量，暂无逐小时记录', 'Estimated daily total only (no hourly timestamps)')
        : text('该日暂无本地 Token 记录', 'No local token usage recorded on this day');
      hrSection.append(mk('div', 'cp-hs-day-nohr', emptyMsg));
    }
    card.append(hrSection);

    // Main vs Subagent split bar
    const split = mk('div', 'cp-hs-day-split', null, { 'data-day-split': '1' });
    const denom = detail.mainTokens + detail.subagentTokens;
    const mainPct = denom > 0 ? Math.round((detail.mainTokens / denom) * 1000) / 10 : 0;
    const subPct = denom > 0 ? Math.max(0, Math.round((100 - mainPct) * 10) / 10) : 0;
    const legend = mk('div', 'cp-hs-split-legend');
    const mkItem = (kind, lbl, tok, pct, sess) => {
      const it = mk('span', 'cp-hs-split-item', null, { 'data-kind': kind });
      it.append(
        mk('i', 'cp-hs-split-dot', null, { 'aria-hidden': 'true' }),
        mk('span', 'cp-hs-split-lbl', lbl),
        mk('span', 'cp-hs-split-val', `${fmtCompact(tok)}${denom > 0 ? ` (${pct.toFixed(pct % 1 ? 1 : 0)}%)` : ''}`),
        ...(sess > 0 ? [mk('span', 'cp-hs-split-sess', text(`· ${sess} 会话`, `· ${sess}`))] : [])
      );
      return it;
    };
    legend.append(
      mkItem('main', text('主会话', 'Main'), detail.mainTokens, mainPct, detail.mainSessions),
      mkItem('sub', text('子代理', 'Subagent'), detail.subagentTokens, subPct, detail.subagentSessions)
    );
    const bar = mk('div', 'cp-hs-day-split-bar');
    if (denom > 0) {
      if (detail.mainTokens > 0) {
        const mSeg = mk('i', 'cp-hs-split-main');
        mSeg.style.width = `${mainPct}%`;
        bar.append(mSeg);
      }
      if (detail.subagentTokens > 0) {
        const sSeg = mk('i', 'cp-hs-split-sub');
        sSeg.style.width = `${subPct}%`;
        bar.append(sSeg);
      }
    }
    split.append(legend, bar);
    card.append(split);

    if (detail.models.length) {
      const mRow = mk('div', 'cp-hs-day-models');
      for (const [mId, tok] of detail.models) {
        const chip = mk('span', 'cp-hs-day-model');
        chip.append(mk('span', 'cp-hs-day-model-name', displayModelName(mId)), mk('span', 'cp-hs-day-model-tok', fmtCompact(tok)));
        mRow.append(chip);
      }
      card.append(mRow);
    }

    return card;
  }

  function renderOverviewMain(data) {
    const frag = [];
    const skeleton = !data.hasData;
    const skA = skeleton ? { 'data-skeleton': '' } : null;
    const stats = mk('div', 'cp-hs-stats');
    const subPct = data.totalTokens > 0 && data.subagentTokens > 0 ? Math.round((data.subagentTokens / data.totalTokens) * 100) : 0;
    const archSub = data.archivedSessions > 0
      ? text(`当前 ${fmtInt(data.activeSessions)} · 归档 ${fmtInt(data.archivedSessions)}`, `Active ${fmtInt(data.activeSessions)} · Archived ${fmtInt(data.archivedSessions)}`)
      : (!filters.includeArchived ? text('仅当前', 'Current') : '');
    const tokSub = subPct > 0
      ? text(`主会话 ${100 - subPct}% · 子代理 ${subPct}%`, `Main ${100 - subPct}% · Subagent ${subPct}%`)
      : text('仅本地', 'Local only');
    const cacheVal = data.cacheHitRate != null ? `${(data.cacheHitRate * 100).toFixed(1)}%` : '—';
    const cacheTip = data.totalInput > 0
      ? `${text('缓存', 'Cache')}: ${fmtCompact(data.totalCached)} / ${fmtCompact(data.totalInput)}`
      : '—';
    const favName = displayModelName(data.favoriteModel);

    const kpis = [
      ['sessions', text('会话数', 'Sessions'), fmtInt(data.sessions), archSub, `${data.sessions}${filters.agentScope === 'all' && data.subagentSessions > 0 ? ` + ${data.subagentSessions} ${text('子代理', 'subagents')}` : ''}`],
      ['messages', text('消息数', 'Messages'), fmtInt(data.messages), '', String(data.messages)],
      ['tokens', filters.metricMode === 'billable' ? text('计费 Token', 'Billable tokens') : text('Token 总量', 'Total tokens'), fmtCompact(data.totalTokens), tokSub, `${fmtInt(data.totalTokens)} ${text('Token', 'tokens')}`],
      ['days', text('活跃天数', 'Active days'), fmtInt(data.activeDays), '', String(data.activeDays)],
      ['cache', text('缓存命中率', 'Cache Hit Rate'), cacheVal, text('仅本地', 'Local only'), cacheTip],
      ['model', text('最常用模型', 'Favorite model'), favName, '', favName],
    ];

    for (const [key, label, val, sub, tip] of kpis) {
      const card = mk('div', 'cp-hs-stat', null, { 'data-stat': key, ...skA });
      const valEl = mk('span', 'cp-hs-stat-val', skeleton ? '' : val);
      const subEl = !skeleton && sub ? mk('span', 'cp-hs-stat-sub', sub) : null;
      if (!skeleton && tip) {
        valEl.title = tip;
        if (subEl) subEl.title = tip;
      }
      card.append(mk('span', 'cp-hs-stat-label', label), valEl);
      if (subEl) card.append(subEl);
      stats.append(card);
    }
    frag.push(stats);

    const span = mk('div','cp-hs-pills cp-hs-span',null,{role:'group','aria-label':text('热力图范围','Heatmap range')});
    for (const [n,title] of [[182,text('半年','6 months')],[365,text('全年','1 year')]]) {
      const b = mk('button','cp-hs-pill',title,{type:'button','data-heat-days':String(n),
        'aria-pressed':String(filters.heatDays===n),...(filters.heatDays===n ? {'data-active':''} : {})});
      b.onclick=()=>{
        filters.heatDays=n;
        try { win.localStorage?.setItem(HEAT_KEY,String(n)); } catch {}
        render(true);
      };
      span.append(b);
    }
    frag.push(span);
    const heat = mk('div', 'cp-hs-heat', null, { ...skA, 'data-local-only': '1' });
    const heatFrag = isFn(doc.createDocumentFragment) ? doc.createDocumentFragment() : heat;
    heat.setAttribute('data-span', String(filters.heatDays));
    for (let i=0;i<data.heatOffset;i++) heatFrag.append(mk('span','',null,{'aria-hidden':'true'}));
    for (const c of data.cells) {
      const tipParts = [`${fmtShortDay(c.date)} — ${fmtCompact(c.tokens)} ${text('Token', 'tokens')}`];
      if (c.sessions > 0) tipParts.push(text(`${c.sessions} 会话`, `${c.sessions} sess`));
      if (c.cachePct != null) tipParts.push(text(`缓存 ${c.cachePct.toFixed(1)}%`, `Cache ${c.cachePct.toFixed(1)}%`));
      const tip = skeleton ? '' : tipParts.join(' · ');
      const isSel = !skeleton && filters.selectedDay === c.date;
      const cellEl = mk('span', 'cp-hs-cell', null, skeleton ? { 'data-level': c.level } : {
        'data-level': c.level,
        'data-date': c.date,
        'data-tip': tip,
        'aria-label': tip,
        role: 'button',
        tabindex: '0',
        'aria-pressed': String(isSel),
        ...(isSel ? { 'data-selected': '1' } : null),
      });
      if (!skeleton) {
        cellEl.onclick = () => {
          filters.selectedDay = filters.selectedDay === c.date ? '' : c.date;
          render(true);
        };
      }
      heatFrag.append(cellEl);
    }
    if (heatFrag !== heat) heat.append(heatFrag);
    ui.heatTip = mk('span', 'cp-hs-tip', '', { 'aria-hidden': 'true' });
    heat.append(ui.heatTip);
    heat.addEventListener?.('mouseover', (ev) => {
      const cell = ev.target?.closest?.('.cp-hs-cell');
      if (cell) showHeatTip(cell, heat);
    });
    heat.addEventListener?.('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const cell = ev.target?.closest?.('.cp-hs-cell[data-date]');
      if (!cell) return;
      ev.preventDefault?.();
      const dk = cell.getAttribute('data-date') || '';
      if (!dk) return;
      filters.selectedDay = filters.selectedDay === dk ? '' : dk;
      render(true);
    });
    heat.addEventListener?.('mouseleave', hideHeatTip);
    frag.push(heat);

    if (!skeleton && data.dayDetail) {
      frag.push(renderDayDrilldown(data.dayDetail));
    }

    if (data.funText) frag.push(mk('span', 'cp-hs-fun', data.funText));
    frag.push(mk('div', 'cp-hs-local-note', localNote(data)));
    return frag;
  }

  return { hideHeatTip, renderOverviewMain };
}
