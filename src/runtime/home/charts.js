/* Codex Prism · GPL-3.0-only */
function createHomeCharts(ui, filters, source, {
  isFn, fmtCompact, fmtShortDay, mk, mkSv, localNote, render,
}) {
  const HOME_MODEL_ROWS = 6;
  // Camp-aware dual-polarity palettes ported from RMvdesi/obsidian-prism home-studio-models-chart.js
  const parsePal = (s) => s.split(' ').map((p) => p.split('/').map((x) => '#' + x));
  const [P_GM, P_CL, P_GP, P_DS, P_OV] =
    '4F8BFF/2563EB 22D3EE/0891B2 818CF8/4F46E5 2DD4BF/0D9488 93C5FD/1E40AF|F59E0B/D97706 FB7185/E11D48 F97316/C2410C FBBF24/B45309 F43F5E/BE123C|34D399/059669 A3E635/65A30D 4ADE80/16A34A 5EEAD4/0F766E|A78BFA/7C3AED E879F9/C026D3 C084FC/9333EA F472B6/DB2777|38BDF8/0284C7 EC4899/BE185D 84CC16/4D7C0F FB923C/EA580C C4B5FD/6D28D9 FACC15/CA8A04 14B8A6/115E59 94A3B8/475569'
      .split('|')
      .map(parsePal);
  const CAMP_PALS = { gemini: P_GM, claude: P_CL, gpt: P_GP, deepseek: P_DS };
  const FALLBACK_PALS = [...P_OV, ...P_GM, ...P_CL, ...P_GP, ...P_DS];
  function displayModelName(slug) {
    if (!slug) return '—';
    const map = source.statsSnap?.modelNames;
    if (map && map[slug]) return map[slug];
    return slug;
  }

  function detectCamp(id) {
    const s = String(id || '').toLowerCase();
    if (/gemini|neon|carbon|hydrogen|argon|orchestrator/.test(s)) return 'gemini';
    if (/claude|anthropic|opus|sonnet|haiku/.test(s)) return 'claude';
    if (/gpt|openai|codex|sol|terra|astra|luna|\bo[134](?:-|\b)/.test(s)) return 'gpt';
    if (/deepseek/.test(s)) return 'deepseek';
    return 'other';
  }

  function hslToHex(hDeg, sPct, lPct) {
    const h = (((hDeg % 360) + 360) % 360) / 360, s = sPct / 100, l = lPct / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const ch = (t) => {
      const k = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
      const v = k < 1 / 6 ? p + (q - p) * 6 * k : k < 0.5 ? q : k < 2 / 3 ? p + (q - p) * (2 / 3 - k) * 6 : p;
      return Math.round(v * 255).toString(16).padStart(2, '0').toUpperCase();
    };
    return '#' + ch(h + 1 / 3) + ch(h) + ch(h - 1 / 3);
  }

  function resolveModelColours(ids) {
    const usedD = new Set(), usedL = new Set();
    const out = Object.create(null);
    let seq = 0;
    for (const id of [...new Set((ids || []).filter(Boolean))].sort()) {
      const camp = detectCamp(id);
      let picked = [...(CAMP_PALS[camp] || []), ...FALLBACK_PALS].find((p) => !usedD.has(p[0]) && !usedL.has(p[1])) || null;
      if (!picked) {
        let h = 2166136261;
        for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
        for (let st = 0, bH = (h >>> 0) % 360; st < 360; st++) {
          const hue = (bH + st * 137.508) % 360;
          const dH = hslToHex(hue, 76, st % 2 ? 54 : 64);
          const lH = hslToHex(hue, 72, st % 2 ? 34 : 42);
          if (!usedD.has(dH) && !usedL.has(lH)) { picked = [dH, lH]; break; }
        }
      }
      usedD.add(picked[0]);
      usedL.add(picked[1]);
      out[id] = { idx: seq % 10, dark: picked[0], light: picked[1], camp };
      seq += 1;
    }
    return out;
  }

  function applySwatchColor(el, spec, lightNow) {
    if (!el || !spec) return el;
    const c = lightNow ? spec.light : spec.dark;
    el.setAttribute('data-ag-mc', c);
    if (el.style?.setProperty) {
      el.style.setProperty('--_mc-d', spec.dark);
      el.style.setProperty('--_mc-l', spec.light);
    }
    return el;
  }

  function axisMax(peak) {
    const p = Number(peak) || 0;
    if (!(p > 0)) return 0;
    const m = 10 ** Math.floor(Math.log10(p));
    const s = p / m;
    return (s <= 1 ? 1 : s <= 2 ? 2 : s <= 2.5 ? 2.5 : s <= 5 ? 5 : 10) * m;
  }

  function computeChartTicks(widths, axisW, gap = 8, colGap = 2) {
    const n = widths.length;
    const col = n && axisW > 0 ? (axisW - colGap * (n - 1)) / n : 0;
    if (!(col > 0)) return [];
    const w0 = Math.max(0, ...widths);
    const need = w0 + gap + Math.max(0, (w0 - col) / 2);
    let step = 1;
    while (step < n && step * (col + colGap) < need) step += 1;
    const boxes = [], kept = [];
    for (let i = n - 1; i >= 0; i -= step) {
      boxes.unshift({
        index: i,
        left: Math.min(Math.max(i * (col + colGap) + (col - widths[i]) / 2, 0), Math.max(axisW - widths[i], 0)),
      });
    }
    for (let i = boxes.length - 1; i >= 0; i--) {
      if (!kept[0] || boxes[i].left + widths[boxes[i].index] + gap <= kept[0].left) kept.unshift(boxes[i]);
    }
    return kept;
  }

  // Exact spline math ported from RMvdesi/obsidian-prism home-studio-models-chart.js
  function buildSplinePaths(series, top) {
    const nP = series.length;
    const f = (v) => v.toFixed(1);
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const pts = series.map((v, i) => [
      nP < 2 ? 500 : ((i + 0.5) / nP) * 1000,
      Math.max(2, 160 - (top > 0 ? (v / top) * 160 : 0)),
    ]);
    let lineD = nP < 2 ? `M0 ${f(pts[0][1])} L1000 ${f(pts[0][1])}` : `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 0; i < nP - 1; i++) {
      const a = pts[i ? i - 1 : 0];
      const b = pts[i];
      const c = pts[i + 1];
      const e = pts[i + 2 < nP ? i + 2 : nP - 1];
      const lo = Math.min(b[1], c[1]);
      const hi = Math.max(b[1], c[1]);
      lineD += ` C${f(b[0] + (c[0] - a[0]) / 6)} ${f(cl(b[1] + (c[1] - a[1]) / 6, lo, hi))} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(cl(c[1] - (e[1] - b[1]) / 6, lo, hi))} ${f(c[0])} ${f(c[1])}`;
    }
    const areaD = `${lineD} L${nP < 2 ? 1000 : f(pts[nP - 1][0])} 160 L${nP < 2 ? 0 : f(pts[0][0])} 160 Z`;
    return { pts, lineD, areaD };
  }

  function renderModelsTab(data) {
    if (!data.models.length) {
      const wrap = mk('div', 'cp-hs-models-wrap');
      const emptyMsg = !filters.includeArchived && data.hasArchivedAny
        ? text('当前筛选范围内暂无模型用量数据（已隐藏归档）。', 'No model usage data in active sessions.')
        : text('暂无模型用量数据。', 'No model usage data yet.');
      wrap.append(
        mk('div', 'cp-hs-empty', emptyMsg),
        mk('div', 'cp-hs-local-note', localNote(data))
      );
      ui.modelsFocusCtl = null;
      return wrap;
    }

    const columns = data.modelDays || [];
    const ids = data.models.map((m) => m.id);
    for (const col of columns) for (const id in col.models || {}) ids.push(id);
    const uniqueIds = new Set(ids);
    let activeFocus = ui.focusedModel && uniqueIds.has(ui.focusedModel) ? ui.focusedModel : '';
    ui.focusedModel = activeFocus;

    const colourSpecs = resolveModelColours(ids);
    const mcOf = (id) => colourSpecs[id] || { idx: 0, dark: '#4F8BFF', light: '#2563EB' };
    const lightNow = mode() === 'light';
    const totalAll = data.models.reduce((s, m) => s + m.tokens, 0);

    const wrap = mk('div', 'cp-hs-models-wrap', null, {
      'data-has-focus': activeFocus ? '1' : '0',
      'data-focused-model': activeFocus,
      'data-metric-mode': filters.metricMode,
    });
    const interactiveTargets = [];
    let trendAreaEl = null, trendLineEl = null, peakDotEl = null;
    let dayTotals = [], chartTop = 0;

    // Focus bar
    const focusBar = mk('div', 'cp-hs-focus-bar');
    const focusInfo = mk('span', 'cp-hs-focus-info');
    const focusSwatch = mk('span', 'cp-hs-focus-swatch');
    const focusText = mk('span', 'cp-hs-focus-text');
    focusInfo.append(focusSwatch, focusText);
    const resetBtn = mk('button', 'cp-hs-focus-reset', text('恢复全览', 'Reset View'), { type: 'button' });
    resetBtn.onclick = (ev) => {
      ev?.stopPropagation?.();
      setFocus('');
    };
    focusBar.append(focusInfo, resetBtn);
    focusBar.hidden = !activeFocus;

    const updateFocusUi = (nextId) => {
      activeFocus = nextId && uniqueIds.has(nextId) ? nextId : '';
      ui.focusedModel = activeFocus;
      wrap.setAttribute('data-has-focus', activeFocus ? '1' : '0');
      wrap.setAttribute('data-focused-model', activeFocus);
      for (const item of interactiveTargets) {
        const mId = item.getAttribute('data-model-id') || '';
        item.setAttribute('data-focus', !activeFocus ? 'none' : mId === activeFocus ? 'active' : 'dim');
      }
      if (activeFocus) {
        const rec = data.models.find((m) => m.id === activeFocus);
        const pct = rec && totalAll > 0 ? ((Math.round((rec.tokens / totalAll) * 1000) / 10).toFixed(1) + '%') : '';
        applySwatchColor(focusSwatch, mcOf(activeFocus), lightNow);
        focusText.textContent = `${text('聚焦模型', 'Focused')}: ${displayModelName(activeFocus)}${rec ? ` (${fmtCompact(rec.tokens)}${pct ? ' · ' + pct : ''})` : ''}`;
      }
      focusBar.hidden = !activeFocus;

      if (trendLineEl && trendAreaEl && columns.length && chartTop > 0) {
        const series = activeFocus
          ? columns.map((col) => (col.models && col.models[activeFocus]) || 0)
          : dayTotals;
        const { lineD, areaD } = buildSplinePaths(series, chartTop);
        trendAreaEl.setAttribute('d', areaD);
        trendLineEl.setAttribute('d', lineD);
        if (peakDotEl) {
          let pVal = 0, pIdx = 0;
          for (let i = 0; i < series.length; i++) {
            if (series[i] > pVal) { pVal = series[i]; pIdx = i; }
          }
          peakDotEl.style.left = `${columns.length < 2 ? 50 : ((pIdx + 0.5) / columns.length) * 100}%`;
          peakDotEl.style.bottom = `${Math.min(99, (pVal / chartTop) * 100).toFixed(2)}%`;
        }
      }
    };

    const setFocus = (nextId) => {
      const target = nextId === activeFocus ? '' : (nextId || '');
      updateFocusUi(target);
    };
    ui.modelsFocusCtl = { setFocus };

    if (columns.length) {
      let peak = 0, peakIdx = -1;
      dayTotals = columns.map((col, ci) => {
        let sum = 0;
        for (const k in col.models) sum += col.models[k];
        if (sum > peak) { peak = sum; peakIdx = ci; }
        return sum;
      });
      chartTop = axisMax(peak);
      const chart = mk('div', 'cp-hs-chart');
      const plot = mk('div', 'cp-hs-chart-plot');
      const bars = mk('div', 'cp-hs-chart-bars');

      for (const at of [1, 0.75, 0.5, 0.25, 0]) {
        const tick = mk('span', 'cp-hs-chart-tick', chartTop > 0 ? fmtCompact(chartTop * at) : '');
        tick.style.bottom = `${at * 100}%`;
        plot.append(tick);
      }

      const dayTopModels = [];
      for (let ci = 0; ci < columns.length; ci++) {
        const col = columns[ci];
        const dayTotal = dayTotals[ci];
        const colEl = mk('span', 'cp-hs-chart-col');
        colEl.title = `${fmtShortDay(col.date)} · ${fmtCompact(dayTotal)}`;
        colEl.style.height = `${chartTop > 0 ? (dayTotal / chartTop) * 100 : 0}%`;
        const sortedSegs = Object.entries(col.models || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        if (sortedSegs[0]) dayTopModels[ci] = sortedSegs[0][0];
        for (const [mId, tok] of sortedSegs) {
          const seg = applySwatchColor(mk('span', 'cp-hs-chart-seg', null, { 'data-model-id': mId }), mcOf(mId), lightNow);
          seg.style.height = `${dayTotal > 0 ? (tok / dayTotal) * 100 : 0}%`;
          seg.title = `${fmtShortDay(col.date)} · ${displayModelName(mId)}: ${fmtCompact(tok)}`;
          seg.onclick = (ev) => { ev?.stopPropagation?.(); setFocus(mId); };
          interactiveTargets.push(seg);
          colEl.append(seg);
        }
        bars.append(colEl);
      }
      plot.append(bars);

      if (chartTop > 0) {
        const nP = dayTotals.length;
        const svg = mkSv('svg', ['class', 'cp-hs-chart-svg', 'viewBox', '0 0 1000 160', 'preserveAspectRatio', 'none', 'aria-hidden', 'true']);
        const defs = mkSv('defs', []);
        const lg = mkSv('linearGradient', ['id', 'cp-hs-ag', 'x1', 0, 'y1', 0, 'x2', 0, 'y2', 1]);
        for (const [o, p] of [[0, 0.22], [62, 0.05], [100, 0]]) {
          lg.append(mkSv('stop', ['offset', o + '%', 'stop-color', 'currentColor', 'stop-opacity', p]));
        }
        defs.append(lg);
        svg.append(defs);
        for (const y of [0, 40, 80, 120]) {
          svg.append(mkSv('line', ['class', 'cp-hs-chart-grid', 'x1', 0, 'y1', y, 'x2', 1000, 'y2', y, 'vector-effect', 'non-scaling-stroke']));
        }
        const { pts, lineD, areaD } = buildSplinePaths(dayTotals, chartTop);
        trendAreaEl = mkSv('path', ['class', 'cp-hs-chart-area', 'd', areaD, 'fill', 'url(#cp-hs-ag)']);
        trendLineEl = mkSv('path', ['class', 'cp-hs-chart-line', 'd', lineD, 'fill', 'none', 'vector-effect', 'non-scaling-stroke']);
        svg.append(trendAreaEl, trendLineEl);

        for (let ci = 0; ci < pts.length; ci++) {
          const domModel = dayTopModels[ci];
          if (!domModel) continue;
          const dotNode = mkSv('circle', [
            'class', 'cp-hs-chart-dot',
            'cx', pts[ci][0].toFixed(1),
            'cy', pts[ci][1].toFixed(1),
            'r', '3',
            'fill', lightNow ? mcOf(domModel).light : mcOf(domModel).dark,
            'data-model-id', domModel,
          ]);
          dotNode.addEventListener?.('click', (ev) => { ev?.stopPropagation?.(); setFocus(domModel); });
          interactiveTargets.push(dotNode);
          svg.append(dotNode);
        }
        plot.append(svg);

        if (peak > 0 && peakIdx >= 0) {
          peakDotEl = mk('span', 'cp-hs-chart-peak', null, { 'aria-hidden': 'true' });
          peakDotEl.style.left = `${nP < 2 ? 50 : ((peakIdx + 0.5) / nP) * 100}%`;
          peakDotEl.style.bottom = `${Math.min(99, (peak / chartTop) * 100).toFixed(2)}%`;
          plot.append(peakDotEl);
        }
      }

      const axis = mk('div', 'cp-hs-chart-axis');
      chart.append(plot, axis);
      wrap.append(chart);

      const paintAxisTicks = () => {
        if (disposed || !axis.isConnected) return;
        const labels = columns.map((c) => fmtShortDay(c.date));
        const ticks = computeChartTicks(labels.map((l) => Math.max(32, l.length * 6.5)), plot.clientWidth || 420);
        axis.replaceChildren();
        for (const tk of ticks) {
          const lb = mk('span', 'cp-hs-chart-lbl', labels[tk.index]);
          lb.style.left = `${tk.left}px`;
          axis.append(lb);
        }
      };
      if (isFn(win.requestAnimationFrame)) win.requestAnimationFrame(paintAxisTicks);
      else paintAxisTicks();
    }

    wrap.append(focusBar);

    const shown = ui.modelsExpanded ? data.models : data.models.slice(0, HOME_MODEL_ROWS);
    const listEl = mk('div', 'cp-hs-model-list');
    for (const m of shown) {
      const row = mk('div', 'cp-hs-model-row', null, { 'data-model-id': m.id });
      const dispName = displayModelName(m.id);
      const inp = filters.metricMode === 'billable' ? Math.max(0, m.input - m.cached) : m.input;
      const hasSplit = m.input > 0 || m.output > 0;
      const splitStr = hasSplit
        ? `${fmtCompact(inp)} ${text('入', 'in')} · ${fmtCompact(m.output)} ${text('出', 'out')}${m.cacheHitRate != null ? ` · ${Math.round(m.cacheHitRate * 100)}% ${text('缓存', 'Cache')}` : ''}`
        : `${fmtCompact(m.tokens)} tok`;
      const shareStr = totalAll > 0 ? (Math.round((m.tokens / totalAll) * 1000) / 10).toFixed(1) + '%' : '—';
      row.title = `${dispName} · ${fmtCompact(m.tokens)} tok${m.sessions > 0 ? ` · ${m.sessions} ${text('会话', 'sessions')}` : ''}`;
      row.append(
        applySwatchColor(mk('span', 'cp-hs-model-swatch'), mcOf(m.id), lightNow),
        mk('span', 'cp-hs-model-name', dispName),
        mk('span', 'cp-hs-model-split', splitStr),
        mk('span', 'cp-hs-model-share', shareStr)
      );
      row.onclick = (ev) => { ev?.stopPropagation?.(); setFocus(m.id); };
      interactiveTargets.push(row);
      listEl.append(row);
    }

    if (data.models.length > HOME_MODEL_ROWS) {
      const hc = data.models.length - HOME_MODEL_ROWS;
      const more = mk('button', 'cp-hs-models-more', ui.modelsExpanded ? text('收起', 'Show less') : text(`展开其余 ${hc} 个模型`, `Show ${hc} more`), { type: 'button' });
      more.onclick = (ev) => {
        ev?.stopPropagation?.();
        ui.modelsExpanded = !ui.modelsExpanded;
        render(true);
      };
      listEl.append(more);
    }

    wrap.addEventListener?.('click', () => {
      if (activeFocus) setFocus('');
    });

    updateFocusUi(activeFocus);
    wrap.append(
      listEl,
      mk('div', 'cp-hs-local-note', localNote(data))
    );
    return wrap;
  }

  return { displayModelName, renderModelsTab };
}
