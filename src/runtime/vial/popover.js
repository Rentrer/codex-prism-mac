/* Codex Prism · GPL-3.0-only */
function createVialPopover(ui, panel, order, {
  CACHE_MODE_KEY, BLOCK_IDS, insertCompactCommand, toggleViewMode, copyUsage, wakeVial, setHoveredSlice,
  renderContent, renderInlineBar, bindBlockDrag, applyBlockOrder, scheduleHoverClose,
}) {
  function ensurePopover() {
    if (ui.host?.isConnected) return;
    ui.host = doc.createElement('div');
    ui.host.id = 'codex-prism-vial-host';
    ui.shadow = ui.host.attachShadow({ mode: 'open' });

    const st = doc.createElement('style');
    st.textContent = VIAL_POPOVER_CSS;

    ui.card = doc.createElement('div');
    ui.card.className = 'pv-card';
    ui.card.dataset.mode = panel.viewMode;
    ui.card.setAttribute('role', 'dialog');
    ui.card.setAttribute('aria-label', text('上下文窗口与模型额度', 'Context Window & Model Quota'));
    ui.card.addEventListener('click', (e) => {
      if (Date.now() < order.suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    // Left physical vial rail (always in DOM, smoothly glides via CSS)
    const rail = doc.createElement('aside');
    rail.className = 'pv-rail';
    const well = doc.createElement('div');
    well.className = 'pv-well';

    const hd = doc.createElement('div');
    hd.className = 'pv-hd';
    const ctxTag = doc.createElement('span');
    ctxTag.textContent = 'CTX';
    ui.railPct = doc.createElement('strong');
    ui.railPct.textContent = '0%';
    hd.append(ctxTag, ui.railPct);

    ui.vialSlot = doc.createElement('div');
    ui.vialSlot.className = 'pv-slot';

    ui.railFoot = doc.createElement('div');
    ui.railFoot.className = 'pv-ft';
    well.append(hd, ui.vialSlot, ui.railFoot);
    rail.append(well);

    // Right main column
    const main = doc.createElement('div');
    main.className = 'pv-main';

    ui.headEl = doc.createElement('div');
    ui.headEl.className = 'pv-heading';
    const titleEl = doc.createElement('span');
    titleEl.className = 'pv-title';
    titleEl.textContent = text('上下文窗口', 'Context Window');

    const acts = doc.createElement('span');
    acts.className = 'pv-acts';
    ui.compactBtn = doc.createElement('button');
    ui.compactBtn.type = 'button';
    ui.compactBtn.className = 'pv-cmp';
    ui.compactBtn.textContent = '/compact';
    ui.compactBtn.hidden = true;
    ui.compactBtn.title = text('填入 /compact 压缩上下文', 'Insert /compact');
    ui.compactBtn.onclick = (e) => { e.stopPropagation(); insertCompactCommand(); };

    ui.modeBtn = doc.createElement('button');
    ui.modeBtn.type = 'button';
    ui.modeBtn.className = 'pv-btn';
    ui.modeBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleViewMode();
    };
    ui.copyBtn = doc.createElement('button');
    ui.copyBtn.type = 'button';
    ui.copyBtn.className = 'pv-copy';
    ui.copyBtn.textContent = text('复制','Copy');
    ui.copyBtn.title = text('复制用量统计','Copy usage summary');
    ui.copyBtn.setAttribute('aria-label',ui.copyBtn.title);
    ui.copyBtn.setAttribute('aria-live','polite');
    ui.copyBtn.onclick = copyUsage;
    acts.append(ui.compactBtn, ui.copyBtn, ui.modeBtn);
    ui.headEl.append(titleEl, acts);

    // Drag header horizontally to slosh liquid
    ui.headEl.addEventListener('pointerdown', (e) => {
      if (panel.viewMode !== 'vial' || e.target.closest('button')) return;
      panel.dragging = true;
      panel.dragLastX = e.clientX;
      ui.headEl.dataset.dragging = '1';
      wakeVial(true);
    });

    // 3-Tier Reorderable Deck
    ui.deckEl = doc.createElement('div');
    ui.deckEl.className = 'pvl-deck';

    // Block 1: Context (Hero % + Model Row + 3-Segment Bar + 3-Color Dot Legend)
    const blkCtx = doc.createElement('section');
    blkCtx.className = 'pvl-blk';
    blkCtx.dataset.blk = 'ctx';

    const ctxTop = doc.createElement('div');
    ctxTop.className = 'pvl-ctx-top';
    const ctxLeft = doc.createElement('span');
    ctxLeft.className = 'pvl-ctx-l';
    ui.heroPct = doc.createElement('strong');
    ui.heroPct.className = 'pvl-pct';
    ui.heroSub = doc.createElement('span');
    ui.heroSub.className = 'pvl-sub';
    ctxLeft.append(ui.heroPct, ui.heroSub);
    ui.heroTok = doc.createElement('span');
    ui.heroTok.className = 'pvl-tok';
    ctxTop.append(ctxLeft, ui.heroTok);

    const modelRow = doc.createElement('div');
    modelRow.className = 'pvl-model';
    const mDot = doc.createElement('span');
    mDot.className = 'pvl-mdot';
    ui.modelTextEl = doc.createElement('span');
    ui.modelTextEl.className = 'pvl-mtxt';
    ui.modelSpecEl = doc.createElement('span');
    ui.modelSpecEl.className = 'pvl-mspec';
    modelRow.append(mDot, ui.modelTextEl, ui.modelSpecEl);

    ui.bwEl = doc.createElement('div');
    ui.bwEl.className = 'pv-bw';
    ui.barTrackEl = doc.createElement('div');
    ui.barTrackEl.className = 'pv-trk';
    ui.segEls = [0, 1, 2].map((idx) => {
      const seg = doc.createElement('span');
      seg.className = 'pv-seg';
      seg.dataset.slice = String(idx);
      seg.dataset.hover = '0';
      seg.addEventListener('pointerenter', () => setHoveredSlice(idx));
      seg.addEventListener('pointerleave', () => { if (panel.hoveredSlice === idx) setHoveredSlice(-1); });
      return seg;
    });
    ui.thresholdEl = doc.createElement('i');
    ui.thresholdEl.className = 'pv-th';
    ui.barTrackEl.append(...ui.segEls, ui.thresholdEl);

    const legRow = doc.createElement('div');
    legRow.className = 'pvl-leg';
    ui.legDotsEl = doc.createElement('span');
    ui.legDotsEl.className = 'pvl-leg-dots';
    ui.legLabels = [0, 1, 2].map((idx) => {
      const item = doc.createElement('span');
      item.className = 'pvl-ld';
      item.dataset.slice = String(idx);
      const dot = doc.createElement('i');
      const lbl = doc.createElement('span');
      item.append(dot, lbl);
      item.addEventListener('pointerenter', () => setHoveredSlice(idx));
      item.addEventListener('pointerleave', () => { if (panel.hoveredSlice === idx) setHoveredSlice(-1); });
      ui.legDotsEl.append(item);
      return lbl;
    });
    ui.legTipEl = doc.createElement('span');
    ui.legTipEl.className = 'pvl-leg-tip';
    ui.legTipEl.hidden = true;
    legRow.append(ui.legDotsEl, ui.legTipEl);
    ui.bwEl.append(ui.barTrackEl, legRow);

    ui.limitsEl = doc.createElement('div');
    ui.limitsEl.className = 'pv-limits';
    blkCtx.append(ctxTop, modelRow, ui.bwEl, ui.limitsEl);

    // Block 2: 3-Cell Horizontal Performance KPI Strip
    const blkPerf = doc.createElement('section');
    blkPerf.className = 'pvl-blk';
    blkPerf.dataset.blk = 'perf';
    const kpis = doc.createElement('div');
    kpis.className = 'pvl-kpis';

    const makeKpi = (key, label, isBtn = false) => {
      const cell = doc.createElement(isBtn ? 'button' : 'div');
      if (isBtn) cell.type = 'button';
      cell.className = 'pvl-kpi';
      cell.dataset.kpi = key;
      const kl = doc.createElement('span');
      kl.className = 'pvl-kl';
      kl.textContent = label;
      const kv = doc.createElement('span');
      kv.className = 'pvl-kv';
      const val = doc.createElement('span');
      val.textContent = '—';
      const sub = doc.createElement('small');
      kv.append(val, sub);
      cell.append(kl, kv);
      kpis.append(cell);
      return { cell, kl, val, sub };
    };
    const kSpeed = makeKpi('speed', text('速率', 'Speed'));
    ui.kpiSpeedVal = kSpeed.val;
    ui.kpiSpeedUnit = kSpeed.sub;
    const kTtft = makeKpi('ttft', text('首字', 'TTFT'));
    ui.kpiTtftLabel = kTtft.kl;
    ui.speedTrend = doc.createElement('span');
    ui.ttftTrend = doc.createElement('span');
    for (const chart of [ui.speedTrend,ui.ttftTrend]) {
      chart.className = 'pvl-trend';
      chart.setAttribute('role','img');
    }
    kSpeed.cell.append(ui.speedTrend);
    kTtft.cell.append(ui.ttftTrend);
    ui.kpiTtftVal = kTtft.val;
    ui.kpiTtftUnit = kTtft.sub;
    const kCache = makeKpi('cache', text('缓存 · 单轮', 'Cache · Latest'), true);
    ui.kpiCacheBtn = kCache.cell;
    ui.kpiCacheLbl = kCache.kl;
    ui.kpiCacheVal = kCache.val;
    ui.kpiCacheSub = kCache.sub;
    const toggleCacheMode = (e) => {
      e.preventDefault();
      e.stopPropagation();
      panel.showAvgCache = !panel.showAvgCache;
      try { win.localStorage?.setItem(CACHE_MODE_KEY, panel.showAvgCache ? 'avg' : 'latest'); } catch {}
      renderContent();
      renderInlineBar();
    };
    ui.kpiCacheBtn.addEventListener('click', toggleCacheMode);
    ui.kpiCacheBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggleCacheMode(e);
    });
    blkPerf.append(kpis);

    // Block 3: Codex Quota Block
    const blkQuota = doc.createElement('section');
    blkQuota.className = 'pvl-blk';
    blkQuota.dataset.blk = 'quota';
    ui.quotaBox = doc.createElement('div');
    ui.quotaBox.className = 'pv-qt';
    const qh = doc.createElement('div');
    qh.className = 'pv-qh';
    const qtWrap = doc.createElement('span');
    qtWrap.className = 'pv-qtitle';
    ui.qTitleEl = doc.createElement('span');
    ui.qTitleEl.textContent = 'Codex';
    ui.paceEl = doc.createElement('span');
    ui.paceEl.className = 'pv-pace';
    qtWrap.append(ui.qTitleEl, ui.paceEl);
    ui.planTag = doc.createElement('span');
    ui.planTag.className = 'pv-plan';
    qh.append(qtWrap, ui.planTag);

    ui.quotaRows = doc.createElement('div');
    ui.quotaRows.className = 'pv-qrows';
    ui.qTaskEl = doc.createElement('div');
    ui.qTaskEl.className = 'pv-qtask';
    ui.qTaskEl.hidden = true;
    ui.quotaBox.append(qh, ui.quotaRows, ui.qTaskEl);
    blkQuota.append(ui.quotaBox);

    ui.blkMap = { ctx: blkCtx, perf: blkPerf, quota: blkQuota };
    ui.deckEl.append(blkCtx, blkPerf, blkQuota);
    for (const id of BLOCK_IDS) bindBlockDrag(id, ui.blkMap[id]);
    applyBlockOrder();

    main.append(ui.headEl, ui.deckEl);
    ui.card.append(rail, main);

    ui.card.addEventListener('pointerenter', () => {
      panel.lastPointerAt = Date.now();
      clearTimeout(panel.hoverCloseTimer);
      panel.hoverCloseTimer = 0;
      if (panel.vial && panel.open && panel.viewMode === 'vial') { panel.vial.impulse(0.14); wakeVial(false); }
    });
    ui.card.addEventListener('pointermove', () => { panel.lastPointerAt = Date.now(); }, { passive: true });
    ui.card.addEventListener('pointerleave', () => {
      if (!panel.pinned && Date.now() >= panel.switchingUntil) scheduleHoverClose();
    });

    ui.bridgeEl = doc.createElement('div');
    ui.bridgeEl.className = 'pv-bridge';
    ui.bridgeEl.addEventListener('pointerenter', () => {
      clearTimeout(panel.hoverCloseTimer);
      panel.hoverCloseTimer = 0;
    });
    ui.bridgeEl.addEventListener('pointerleave', () => {
      if (!panel.pinned && Date.now() >= panel.switchingUntil) scheduleHoverClose();
    });

    ui.shadow.append(st, ui.card, ui.bridgeEl);
    doc.body.append(ui.host);
  }

  return ensurePopover;
}
