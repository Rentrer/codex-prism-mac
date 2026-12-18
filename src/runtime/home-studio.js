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
  const COMPACT_WIDTH_PX = 520;
  const EXPAND_DURATION_MS = 240;
  const COLLAPSE_FADE_MS = 110;
  const COLLAPSE_SETTLE_MS = 190;
  const HOME_MODEL_ROWS = 6;

  // Exact 65-book yardstick ported from RMvdesi/obsidian-prism usage-core.js
  const wrapTitle = (s, l, r) => (s[0] === l ? s : l + s + r);
  const HOME_BOOKS = `tao|7607|道德经|Tao Te Ching
yellow|7778|黄色壁纸|The Yellow Wallpaper
meta|27557|变形记|Metamorphosis
jekyll|34713|化身博士|The Strange Case of Dr Jekyll and Mr Hyde
alice|37248|爱丽丝漫游奇境|Alice's Adventures in Wonderland
animal|39000|动物农场|Animal Farm
carol|40306|圣诞颂歌|A Christmas Carol
wild|42383|野性的呼唤|The Call of the Wild
time|42817|时间机器|The Time Machine
oz|51004|绿野仙踪|The Wonderful Wizard of Oz
darkness|52163|黑暗之心|Heart of Darkness
faust|53930|浮士德|Faust
screw|57484|螺丝在拧紧|The Turn of the Screw
aesop|60707|伊索寓言|Aesop's Fables
peter|63821|彼得·潘|Peter Pan
gatsby|65763|了不起的盖茨比|The Great Gatsby
prince|66670|君主论|The Prince
invisible|68163|隐形人|The Invisible Man
andersen|73931|安徒生童话|Andersen's Fairy Tales
worlds|80168|世界大战|The War of the Worlds
beyond|89836|善恶的彼岸|Beyond Good and Evil
whitefang|96418|白牙|White Fang
meditations|96973|沉思录|Meditations
frankenstein|97886|弗兰肯斯坦|Frankenstein
stone|100000|哈利·波特与魔法石|Harry Potter and the Philosopher's Stone
dorian|106339|道林·格雷的画像|The Picture of Dorian Gray
tolive|115000|活着|To Live
hobbit|123000|霍比特人|The Hobbit
grimm|132467|格林童话|Grimms' Fairy Tales
1984|136278|一九八四|Nineteen Eighty-Four
sherlock|138725|福尔摩斯冒险史|The Adventures of Sherlock Holmes
gulliver|138958|格列佛游记|Gulliver's Travels
walden|152659|瓦尔登湖|Walden
crusoe|153596|鲁滨逊漂流记|Robinson Crusoe
huck|154263|哈克贝利·费恩历险记|Adventures of Huckleberry Finn
divine|157765|神曲|The Divine Comedy
bovary|159575|包法利夫人|Madame Bovary
zarathustra|161488|查拉图斯特拉如是说|Thus Spoke Zarathustra
pride|171701|傲慢与偏见|Pride and Prejudice
odyssey|173150|奥德赛|The Odyssey
twocities|187333|双城记|A Tale of Two Cities
threebody|202000|三体|The Three-Body Problem
dracula|213648|德古拉|Dracula
expectations|252176|远大前程|Great Expectations
janeeyre|256179|简·爱|Jane Eyre
republic|279539|理想国|The Republic
crime|285009|罪与罚|Crime and Punishment
leviathan|304696|利维坦|Leviathan
moby|306522|白鲸|Moby-Dick
darkforest|307000|三体Ⅱ·黑暗森林|The Dark Forest
deathsend|336000|三体Ⅲ·死神永生|Death's End
anna|481659|安娜·卡列尼娜|Anna Karenina
karamazov|487590|卡拉马佐夫兄弟|The Brothers Karamazov
quixote|574243|堂吉诃德|Don Quixote
lotr|625000|魔戒|The Lord of the Rings
kingdoms|638009|三国演义|Romance of the Three Kingdoms
montecristo|651128|基督山伯爵|The Count of Monte Cristo
warpeace|769001|战争与和平|War and Peace
journeywest|783200|西游记|Journey to the West
miserables|801791|悲惨世界|Les Misérables
redchamber|903956|红楼梦|Dream of the Red Chamber
watermargin|958242|水浒传|Water Margin
ordinary|998000|平凡的世界|Ordinary World
harrypotter|1409000|《哈利·波特》全集|the entire Harry Potter series
losttime|1647000|追忆似水年华|In Search of Lost Time`.split('\n').map((row) => {
    const [key, tk, zh0, en] = row.split('|');
    return { key, tokens: +tk, zh: wrapTitle(zh0, '《', '》'), en };
  });

  // Camp-aware dual-polarity palettes ported from RMvdesi/obsidian-prism home-studio-models-chart.js
  const parsePal = (s) => s.split(' ').map((p) => p.split('/').map((x) => '#' + x));
  const [P_GM, P_CL, P_GP, P_DS, P_OV] =
    '4F8BFF/2563EB 22D3EE/0891B2 818CF8/4F46E5 2DD4BF/0D9488 93C5FD/1E40AF|F59E0B/D97706 FB7185/E11D48 F97316/C2410C FBBF24/B45309 F43F5E/BE123C|34D399/059669 A3E635/65A30D 4ADE80/16A34A 5EEAD4/0F766E|A78BFA/7C3AED E879F9/C026D3 C084FC/9333EA F472B6/DB2777|38BDF8/0284C7 EC4899/BE185D 84CC16/4D7C0F FB923C/EA580C C4B5FD/6D28D9 FACC15/CA8A04 14B8A6/115E59 94A3B8/475569'
      .split('|')
      .map(parsePal);
  const CAMP_PALS = { gemini: P_GM, claude: P_CL, gpt: P_GP, deepseek: P_DS };
  const FALLBACK_PALS = [...P_OV, ...P_GM, ...P_CL, ...P_GP, ...P_DS];

  let seat = null, panelEl = null, bodyEl = null, heatTip = null, hostScrollEl = null, layoutEl = null, fitPaneEl = null, fitRo = null;
  let anchorComposer = null, isHomeNow = false, requested = false, refreshing = false;
  let petsAboveRail = false;
  let retryTimer = 0, heatTipRaf = 0, fitRaf = 0;
  let shownHeatCell = null, pendingHeatCell = null, pendingHeatGrid = null;
  let statsSnap = null, liveRateLimits = null;
  let activeTab = 'overview'; // 'overview' | 'models' | 'quotas'
  let activeRange = 'all'; // 'all' | '30d' | '7d'
  let activeProject = 'all', agentScope = 'all', heatDays = 182, refreshTimeout = 0;
  let includeArchived = true;
  let metricMode = 'all'; // 'all' | 'billable'
  let isExpanded = false;
  let focusedModel = '';
  let modelsFocusCtl = null;
  let modelsExpanded = false;
  let selectedDay = '';
  let bookPick = Math.random();
  let lastRenderKey = '';
  let animSeq = 0, animTimer = 0, animCleanTimer = 0, animRaf = 0;

  function mergeRateLimits(rl) {
    if (!rl || (!rl.primary && !rl.secondary)) return false;
    const curTs = Number.isFinite(liveRateLimits?.sampledAt) ? liveRateLimits.sampledAt : 0;
    const nextTs = Number.isFinite(rl.sampledAt) ? rl.sampledAt : 0;
    if (liveRateLimits && nextTs < curTs) return false;
    liveRateLimits = rl;
    return true;
  }

  // Retire persistent usage snapshots without touching host preferences.
  try {
    win.localStorage?.removeItem(CACHE_KEY);
    win.localStorage?.removeItem(LIVE_RL_KEY);
  } catch {}

  try {
    const scope = win.localStorage?.getItem(SCOPE_KEY);
    if (scope === 'main' || scope === 'subagent') agentScope = scope;
    if (win.localStorage?.getItem(HEAT_KEY) === '365') heatDays = 365;
    if (win.localStorage?.getItem(EXPAND_KEY) === '1') isExpanded = true;
    if (win.localStorage?.getItem(ARCHIVE_KEY) === 'active') includeArchived = false;
    if (win.localStorage?.getItem(METRIC_KEY) === 'billable') metricMode = 'billable';
  } catch {}

  const isFn = (v) => typeof v === 'function';
  const notifyRim = () => { try { onLayoutChange?.(); } catch {} };

  // Pure-CSS viewport-height fit (only needed in fallback mode when not hosted directly in home-composer-layout;
  // inside home-composer-layout native flex: 0 1 auto + min-height: 0 shrinks the panel to exact available space)
  function syncViewportFit() {
    fitRaf = 0;
    if (disposed || !seat?.isConnected || !anchorComposer?.isConnected) return;
    if (layoutEl?.isConnected) {
      seat.style?.removeProperty?.('--hs-max-h');
      const lr = isFn(layoutEl.getBoundingClientRect) ? layoutEl.getBoundingClientRect() : null;
      const lh = lr && lr.height > 160 ? lr.height : (Number(win.innerHeight) > 160 ? Number(win.innerHeight) - 46 : 0);
      setAttr(seat, 'data-compact', lh > 0 && lh < 620 ? '1' : null);
      notifyRim();
      return;
    }
    const paneEl = anchorComposer.closest?.('[data-app-shell-main-surface],main,[role="main"],[data-app-shell-main-pane]') || hostScrollEl;
    const paneRect = isFn(paneEl?.getBoundingClientRect) ? paneEl.getBoundingClientRect() : null;
    const winCap = Number(win.innerHeight) > 160 ? Number(win.innerHeight) - 46 : 0;
    const rawPaneH = paneRect && paneRect.height > 160 ? paneRect.height : 0;
    const paneH = rawPaneH && winCap ? Math.min(rawPaneH, winCap) : (rawPaneH || winCap);
    if (!(paneH > 160)) {
      seat.style?.removeProperty?.('--hs-max-h');
      setAttr(seat, 'data-compact', null);
      return;
    }

    const gcs = isFn(win.getComputedStyle) ? win.getComputedStyle.bind(win) : null;
    let nonSeatH = 0;
    let cur = seat;
    let depth = 0;
    while (cur && cur.parentElement && cur !== paneEl && depth < 14) {
      const p = cur.parentElement;
      const csP = gcs ? gcs(p) : null;
      const isContents = csP && csP.display === 'contents';
      const isRowFlex = csP && /flex/.test(csP.display || '') && /^row/.test(csP.flexDirection || '');
      if (!isContents && !isRowFlex) {
        const pt = parseFloat(csP?.paddingTop) || 0;
        const pb = parseFloat(csP?.paddingBottom) || 0;
        const gap = parseFloat(csP?.rowGap || csP?.gap) || 0;
        let visChildren = 0;
        for (const ch of p.children || []) {
          if (ch.hidden) continue;
          const csCh = gcs ? gcs(ch) : null;
          if (csCh && (csCh.position === 'absolute' || csCh.position === 'fixed' || csCh.display === 'none')) continue;
          const isEmptySpacer = ch.tagName === 'DIV' && !ch.childElementCount && !String(ch.textContent || '').trim();
          if (ch !== cur && isEmptySpacer) continue;
          visChildren += 1;
          if (ch === cur) continue;
          const r = isFn(ch.getBoundingClientRect) ? ch.getBoundingClientRect() : null;
          if (r && r.height > 0) {
            const mt = Math.min(28, Math.max(0, parseFloat(csCh?.marginTop) || 0));
            const mb = Math.min(28, Math.max(0, parseFloat(csCh?.marginBottom) || 0));
            nonSeatH += r.height + mt + mb;
          }
        }
        nonSeatH += pt + pb + Math.max(0, visChildren - 1) * gap;
      }
      cur = p;
      depth += 1;
    }

    if (nonSeatH <= 0) nonSeatH = 260;
    const baseSeatMargins = petsAboveRail ? 88 : config.mascot?.enabled ? 46 : 16;
    const rawAvail = Math.floor(paneH - nonSeatH - baseSeatMargins - 8);
    const compact = rawAvail < 380;
    const seatMargins = compact && config.mascot?.enabled && !petsAboveRail ? 32 : baseSeatMargins;
    const availH = Math.max(132, Math.floor(paneH - nonSeatH - seatMargins - 8));

    setAttr(seat, 'data-compact', compact ? '1' : null);
    seat.style?.setProperty?.('--hs-max-h', availH + 'px');
    notifyRim();
  }

  function scheduleViewportFit() {
    if (disposed || !isHomeNow || !seat?.isConnected) return;
    if (isFn(win.requestAnimationFrame)) {
      if (!fitRaf) fitRaf = win.requestAnimationFrame(syncViewportFit);
    } else {
      syncViewportFit();
    }
  }

  function bindFitObserver() {
    const paneEl = layoutEl || anchorComposer?.closest?.('[data-app-shell-main-surface],main,[role="main"],[data-app-shell-main-pane]') || hostScrollEl;
    if (fitPaneEl === paneEl) return;
    fitRo?.disconnect?.();
    fitRo = null;
    fitPaneEl = paneEl || null;
    if (fitPaneEl && isFn(win.ResizeObserver)) {
      fitRo = new win.ResizeObserver(scheduleViewportFit);
      fitRo.observe(fitPaneEl);
    }
  }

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

  function displayModelName(slug) {
    if (!slug) return '—';
    const map = statsSnap?.modelNames;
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

  function aggregate() {
    const allRecords = Array.isArray(statsSnap?.records) ? statsSnap.records : [];
    const records = agentScope === 'all' ? allRecords : allRecords.filter(r=>Boolean(r.subagent) === (agentScope === 'subagent'));
    let estimated = false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const rangeDays = activeRange === '7d' ? 7 : activeRange === '30d' ? 30 : 0;
    let cutoffKey = '';
    if (rangeDays > 0) {
      const cut = new Date(today);
      cut.setDate(cut.getDate() - (rangeDays - 1));
      cutoffKey = dayKeyFromDate(cut);
    }

    const projTotals = new Map();
    let hasArchivedAny = false;
    for (const rec of records) {
      if (rec.archived) hasArchivedAny = true;
      if (!includeArchived && rec.archived) continue;
      if (!rec.project) continue;
      let pt = 0;
      for (const [dk, d] of Object.entries(rec.days || {})) {
        if (cutoffKey && dk < cutoffKey) continue;
        pt += metricMode === 'billable' ? (d.b || 0) : (d.t || 0);
      }
      if (pt > 0) projTotals.set(rec.project, (projTotals.get(rec.project) || 0) + pt);
    }
    const projects = [...projTotals.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, tokens]) => ({ name, tokens }));

    if (activeProject !== 'all' && !projects.some((p) => p.name === activeProject)) {
      activeProject = 'all';
    }

    let sessions = 0, activeSessions = 0, archivedSessions = 0, subagentSessions = 0;
    let messages = 0, totalTokens = 0, subagentTokens = 0;
    let totalInput = 0, totalCached = 0;
    const allDayMap = new Map();
    const rangeDaySet = new Set();
    const modelDayMap = new Map(); // dayKey -> { modelName: tokens }
    const modelMap = new Map(); // modelId -> { id, tokens, input, cached, output, subagentTokens, sessions }

    for (const rec of records) {
      if (!includeArchived && rec.archived) continue;
      if (activeProject !== 'all' && rec.project !== activeProject) continue;

      let recTok = 0;
      let recMsg = 0;
      let touched = false;
      const seenModels = new Set();

      for (const [dk, d] of Object.entries(rec.days || {})) {
        const tok = metricMode === 'billable' ? (d.b || 0) : (d.t || 0);
        const rawTok = d.t || 0;
        const m = d.m || 0;

        // Heatmap & 30d model chart day buckets (project + archive filtered, full date span)
        if (tok > 0) {
          let hm = allDayMap.get(dk);
          if (!hm) {
            hm = { tokens: 0, input: 0, cached: 0, sessions: 0 };
            allDayMap.set(dk, hm);
          }
          hm.tokens += tok;
          hm.input += d.i || 0;
          hm.cached += d.c || 0;
          hm.sessions += 1;
        }
        for (const [mId, tuple] of Object.entries(d.ms || {})) {
          const mt = metricMode === 'billable' ? (tuple[1] || 0) : (tuple[0] || 0);
          if (mt > 0) {
            let md = modelDayMap.get(dk);
            if (!md) { md = Object.create(null); modelDayMap.set(dk, md); }
            md[mId] = (md[mId] || 0) + mt;
          }
        }

        if (cutoffKey && dk < cutoffKey) continue;
        if (rawTok <= 0 && m <= 0) continue;
        touched = true;
        rangeDaySet.add(dk);
        recTok += tok;
        recMsg += m;
        totalInput += d.i || 0;
        totalCached += d.c || 0;

        for (const [mId, tuple] of Object.entries(d.ms || {})) {
          const mt = metricMode === 'billable' ? (tuple[1] || 0) : (tuple[0] || 0);
          const mIn = tuple[2] != null ? tuple[2] : (d.i || 0);
          const mCached = tuple[3] != null ? tuple[3] : (d.c || 0);
          const mOut = tuple[4] != null ? tuple[4] : (d.o || 0);
          if (mt <= 0 && (tuple[0] || 0) <= 0) continue;
          let mo = modelMap.get(mId);
          if (!mo) {
            mo = { id: mId, tokens: 0, input: 0, cached: 0, output: 0, subagentTokens: 0, sessions: 0 };
            modelMap.set(mId, mo);
          }
          mo.tokens += mt;
          mo.input += mIn;
          mo.cached += mCached;
          mo.output += mOut;
          if (rec.subagent) mo.subagentTokens += mt;
          if ((!rec.subagent || agentScope === 'subagent') && !seenModels.has(mId)) { seenModels.add(mId); mo.sessions += 1; }
        }
      }

      if (!touched) continue;
      if (rec.estimated) estimated = true;
      if (rec.subagent) {
        subagentSessions += 1;
        subagentTokens += recTok;
      }
      if (!rec.subagent || agentScope === 'subagent') {
        sessions += 1;
        if (rec.archived) archivedSessions += 1;
        else activeSessions += 1;
      }
      messages += recMsg || rec.messages || 0;
      totalTokens += recTok;
    }

    const activeDays = rangeDaySet.size;
    const cacheHitRate = totalInput > 0 ? totalCached / totalInput : null;
    const models = [...modelMap.values()]
      .map((m) => ({
        ...m,
        cacheHitRate: m.input > 0 ? m.cached / m.input : null,
      }))
      .sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id));
    const favoriteModel = models[0]?.id || '';

    // Count calendar days in local time, including DST transitions.
    const startDay = new Date(today);
    startDay.setDate(startDay.getDate() - heatDays + 1);
    const cells = [];
    let peak = 0;
    for (const cur = new Date(startDay); cur <= today; cur.setDate(cur.getDate() + 1)) {
      const key = dayKeyFromDate(cur);
      const dm = allDayMap.get(key);
      const tokens = dm?.tokens || 0;
      if (tokens > peak) peak = tokens;
      cells.push({
        date: key,
        tokens,
        sessions: dm?.sessions || 0,
        cachePct: dm && dm.input > 0 ? (dm.cached / dm.input) * 100 : null,
        level: 0,
      });
    }
    for (const c of cells) {
      if (c.tokens > 0 && peak > 0) c.level = Math.max(1, Math.min(5, Math.ceil((c.tokens / peak) * 5)));
    }

    // Selected-day drilldown (hourly 00-23 distribution + main/subagent split + day models)
    let dayDetail = null;
    const selIdx = selectedDay ? cells.findIndex((c) => c.date === selectedDay) : -1;
    if (selectedDay && selIdx < 0) selectedDay = '';
    if (selectedDay && selIdx >= 0) {
      const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, main: 0, subagent: 0, total: 0 }));
      const dayModels = new Map();
      let dTotal = 0, dMain = 0, dSub = 0, dMainSess = 0, dSubSess = 0;
      let dMessages = 0, dInput = 0, dCached = 0, dHasHourly = false, dEstimated = false;
      for (const rec of records) {
        if (!includeArchived && rec.archived) continue;
        if (activeProject !== 'all' && rec.project !== activeProject) continue;
        const d = rec.days?.[selectedDay];
        if (!d) continue;
        const tok = metricMode === 'billable' ? (d.b || 0) : (d.t || 0);
        const rawTok = d.t || 0;
        const msg = d.m || 0;
        if (tok <= 0 && rawTok <= 0 && msg <= 0) continue;
        if (rec.estimated) dEstimated = true;
        dTotal += tok;
        dMessages += msg;
        dInput += d.i || 0;
        dCached += d.c || 0;
        if (rec.subagent) {
          dSub += tok;
          if (tok > 0 || msg > 0) dSubSess += 1;
        } else {
          dMain += tok;
          if (tok > 0 || msg > 0) dMainSess += 1;
        }
        for (const [hk, pair] of Object.entries(d.h || {})) {
          const hi = Number(hk);
          if (!Number.isInteger(hi) || hi < 0 || hi > 23 || !Array.isArray(pair)) continue;
          const ht = metricMode === 'billable' ? (pair[1] || 0) : (pair[0] || 0);
          if (ht <= 0) continue;
          dHasHourly = true;
          hours[hi].total += ht;
          if (rec.subagent) hours[hi].subagent += ht;
          else hours[hi].main += ht;
        }
        for (const [mId, tuple] of Object.entries(d.ms || {})) {
          const mt = metricMode === 'billable' ? (tuple[1] || 0) : (tuple[0] || 0);
          if (mt > 0) dayModels.set(mId, (dayModels.get(mId) || 0) + mt);
        }
      }
      let peakHour = -1, maxHourTokens = 0;
      for (const h of hours) {
        if (h.total > maxHourTokens) { maxHourTokens = h.total; peakHour = h.hour; }
      }
      let prevDate = '', nextDate = '';
      for (let i = selIdx - 1; i >= 0; i--) {
        if (cells[i].tokens > 0) { prevDate = cells[i].date; break; }
      }
      for (let i = selIdx + 1; i < cells.length; i++) {
        if (cells[i].tokens > 0) { nextDate = cells[i].date; break; }
      }
      dayDetail = {
        date: selectedDay,
        totalTokens: dTotal,
        mainTokens: dMain,
        subagentTokens: dSub,
        mainSessions: dMainSess,
        subagentSessions: dSubSess,
        messages: dMessages,
        cachePct: dInput > 0 ? (dCached / dInput) * 100 : null,
        hasHourly: dHasHourly,
        estimated: dEstimated,
        hours,
        peakHour,
        maxHourTokens,
        models: [...dayModels.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3),
        prevDate,
        nextDate,
      };
    }

    // Daily columns for Models chart (exact obsidian-prism semantics: days with data >= cutoff, up to 30d or 7d)
    const chartSpan = rangeDays > 0 && rangeDays < 30 ? rangeDays : 30;
    const chartStart = new Date(today);
    chartStart.setDate(chartStart.getDate() - (chartSpan - 1));
    const chartCutoff = dayKeyFromDate(chartStart);
    const modelDays = [...modelDayMap.keys()]
      .filter((dk) => dk >= chartCutoff)
      .sort()
      .map((dk) => ({ date: dk, models: modelDayMap.get(dk) }));

    // Exact 65-book yardstick matching obsidian-prism usage-core.js
    let funText = '';
    if (totalTokens > 0) {
      const pk = Math.max(0, Math.min(0.999999, bookPick));
      let idx = Math.min(HOME_BOOKS.length - 1, Math.floor(pk * HOME_BOOKS.length));
      while (idx >= 0 && totalTokens < HOME_BOOKS[idx].tokens) idx -= 1;
      if (idx >= 0) {
        const b = HOME_BOOKS[idx];
        const copies = Math.max(1, Math.round(totalTokens / b.tokens));
        funText = metricMode === 'billable'
          ? text(`你的计费 Token 用量相当于 ${fmtInt(copies)} 本${b.zh}。`, `Your billable token usage equals ~${fmtInt(copies)}× ${b.en}.`)
          : text(`你的 Token 用量相当于 ${fmtInt(copies)} 本${b.zh}。`, `You've used ~${fmtInt(copies)}× the tokens in ${b.en}.`);
      }
    }

    return {
      heatOffset: startDay.getDay(),
      estimated,
      hasData: Boolean(statsSnap),
      hasArchivedAny,
      projects,
      sessions,
      activeSessions,
      archivedSessions,
      subagentSessions,
      messages,
      totalTokens,
      subagentTokens,
      activeDays,
      totalInput,
      totalCached,
      cacheHitRate,
      favoriteModel,
      models,
      cells,
      dayDetail,
      modelDays,
      funText,
    };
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

  function resolveQuotaData() {
    const rl = liveRateLimits || statsSnap?.rateLimits;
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

  function requestStats(force = false) {
    if (disposed || !config.enabled || !config.homeStudio) return;
    requested = true;
    if (force) {
      refreshing = true;
      clearTimeout(refreshTimeout);
      refreshTimeout = setTimeout(()=>{
        refreshing = false;
        if (!disposed && isHomeNow) render(true);
      },15000);
      render(true);
    }
    sendHost({ type: 'requestHomeStats', force });
    clearTimeout(retryTimer);
    if (!statsSnap) {
      retryTimer = setTimeout(() => {
        retryTimer = 0;
        if (!disposed && isHomeNow && !statsSnap && config.enabled && config.homeStudio) {
          sendHost({ type: 'requestHomeStats', force: false });
        }
      }, 1500);
    }
  }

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
    if (heatTip) {
      heatTip.removeAttribute('data-shown');
      try { heatTip.hidePopover?.(); } catch {}
    }
  }

  function flushHeatTip() {
    heatTipRaf = 0;
    const cell = pendingHeatCell, grid = pendingHeatGrid;
    const tipText = cell?.isConnected !== false && grid && heatTip ? cell.getAttribute('data-tip') : '';
    if (!tipText) return;
    const prev = shownHeatCell;
    const anchor = useAnchorTip() && isFn(cell.style?.setProperty);
    shownHeatCell = cell;
    if (anchor) {
      if (prev && prev !== cell) prev.style?.removeProperty?.('anchor-name');
      cell.style.setProperty('anchor-name', '--cp-heat-cell');
      setAttr(heatTip, 'data-cp-anchor', '1');
      setAttr(heatTip, 'popover', 'manual');
    } else {
      const gW = grid.clientWidth || 480, gH = grid.clientHeight || 96;
      const cL = cell.offsetLeft || 0, cT = cell.offsetTop || 0, cW = cell.offsetWidth || 10, cH = cell.offsetHeight || 10;
      const estW = Math.max(88, Math.min(240, tipText.length * 6.8 + 18));
      const left = Math.min(Math.max(cL + (cW - estW) * 0.5, 0), Math.max(0, gW - estW));
      const bH = gH - cT - cH;
      const top = bH > cT && bH >= 30 ? cT + cH + 6 : cT - 30;
      heatTip.style.transform = `translate3d(${Math.round(left)}px,${Math.round(top)}px,0)`;
    }
    if (heatTip.textContent !== tipText) heatTip.textContent = tipText;
    setAttr(heatTip, 'data-shown', 'true');
    if (anchor) {
      try { if (!heatTip.matches?.(':popover-open')) heatTip.showPopover?.(); } catch {}
    }
  }

  function showHeatTip(cell, grid) {
    if (!cell || !heatTip || cell === shownHeatCell) return;
    pendingHeatCell = cell;
    pendingHeatGrid = grid;
    if (isFn(win.requestAnimationFrame)) heatTipRaf ||= win.requestAnimationFrame(flushHeatTip);
    else flushHeatTip();
  }

  // Exact 300Hz GPU FLIP expand/collapse animation ported from RMvdesi/obsidian-prism home-studio-expand.js
  function isMotionDisabled() {
    if (config.performanceMode || config.motionLevel === 'off') return true;
    const m = de?.getAttribute?.('data-codex-prism-motion');
    if (m === 'off') return true;
    return false;
  }

  function resetPanelInlineAnim() {
    if (!panelEl) return;
    panelEl.removeAttribute('data-cp-hs-anim');
    const st = panelEl.style;
    if (!st) return;
    st.transition = '';
    st.transform = '';
    st.transformOrigin = '';
    st.clipPath = '';
    st.willChange = '';
  }

  function cancelPanelAnim() {
    animSeq += 1;
    if (animTimer) { clearTimeout(animTimer); animTimer = 0; }
    if (animCleanTimer) { clearTimeout(animCleanTimer); animCleanTimer = 0; }
    if (animRaf && isFn(win.cancelAnimationFrame)) { win.cancelAnimationFrame(animRaf); animRaf = 0; }
    resetPanelInlineAnim();
    return animSeq;
  }

  function syncExpandedAttrs() {
    for (const node of [seat, panelEl]) {
      if (!node) continue;
      setAttr(node, 'data-expanded', isExpanded ? '1' : null);
    }
  }

  function animatePanelToggle(nextExpanded, commitDomFn) {
    const seq = cancelPanelAnim();
    const firstRect = isFn(panelEl?.getBoundingClientRect) ? panelEl.getBoundingClientRect() : null;
    const hasGeometry = !!(firstRect && firstRect.width > 0 && firstRect.height > 0);
    const raf = isFn(win.requestAnimationFrame) ? win.requestAnimationFrame.bind(win) : null;

    if (!panelEl || !hasGeometry || !raf || isMotionDisabled()) {
      commitDomFn();
      notifyRim();
      return;
    }

    if (nextExpanded) {
      commitDomFn();
      notifyRim();
      const lastRect = panelEl.getBoundingClientRect();
      const dx = Math.round(firstRect.left - lastRect.left);
      const dy = Math.round(firstRect.top - lastRect.top);
      const clipRight = Math.max(0, Math.round(lastRect.width - firstRect.width));
      const clipBottom = Math.max(0, Math.round(lastRect.height - firstRect.height));
      if (clipRight <= 2 && Math.abs(dx) <= 1 && Math.abs(dy) <= 1) return;
      panelEl.setAttribute('data-cp-hs-anim', 'expand');
      const st = panelEl.style;
      st.willChange = 'transform, clip-path';
      st.transition = 'none';
      st.transformOrigin = '0 0';
      st.transform = `translate3d(${dx}px,${dy}px,0)`;
      st.clipPath = `inset(0 ${clipRight}px ${clipBottom}px 0 round 13px)`;
      void panelEl.offsetWidth;
      animRaf = raf(() => {
        animRaf = 0;
        if (animSeq !== seq) return;
        st.transition = `transform ${EXPAND_DURATION_MS}ms cubic-bezier(.22,1,.36,1),clip-path ${EXPAND_DURATION_MS}ms cubic-bezier(.22,1,.36,1)`;
        st.transform = 'translate3d(0,0,0)';
        st.clipPath = 'inset(0 0 0 0 round 13px)';
      });
      animCleanTimer = setTimeout(() => {
        animCleanTimer = 0;
        if (animSeq !== seq) return;
        cancelPanelAnim();
        notifyRim();
      }, EXPAND_DURATION_MS + 145);
      return;
    }

    const hasSidePane = !!panelEl.querySelector?.('.cp-hs-side');
    const finishCollapse = () => {
      if (animSeq !== seq) return;
      if (animRaf && isFn(win.cancelAnimationFrame)) { win.cancelAnimationFrame(animRaf); animRaf = 0; }
      resetPanelInlineAnim();
      commitDomFn();
      notifyRim();
      panelEl.setAttribute('data-cp-hs-anim', 'collapse-in');
      const st = panelEl.style;
      st.willChange = 'transform';
      st.transition = 'none';
      st.transformOrigin = '0 0';
      st.transform = 'translate3d(0,0,0) scale(1.015,.994)';
      void panelEl.offsetWidth;
      animRaf = raf(() => {
        animRaf = 0;
        if (animSeq !== seq) return;
        st.transition = `transform ${COLLAPSE_SETTLE_MS}ms cubic-bezier(.22,1,.36,1)`;
        st.transform = 'translate3d(0,0,0) scale(1,1)';
      });
      animCleanTimer = setTimeout(() => {
        animCleanTimer = 0;
        if (animSeq !== seq) return;
        cancelPanelAnim();
        notifyRim();
      }, COLLAPSE_SETTLE_MS + 35);
    };

    if (hasSidePane && firstRect.width > COMPACT_WIDTH_PX + 2) {
      const targetClip = Math.max(0, Math.round(firstRect.width - COMPACT_WIDTH_PX));
      panelEl.setAttribute('data-cp-hs-anim', 'collapse-out');
      const st = panelEl.style;
      st.willChange = 'clip-path';
      st.transition = 'none';
      st.clipPath = 'inset(0 0 0 0 round 13px)';
      void panelEl.offsetWidth;
      animRaf = raf(() => {
        animRaf = 0;
        if (animSeq !== seq) return;
        st.transition = `clip-path ${COLLAPSE_FADE_MS}ms cubic-bezier(.32,0,.67,0)`;
        st.clipPath = `inset(0 ${targetClip}px 0 0 round 13px)`;
      });
      animTimer = setTimeout(() => {
        animTimer = 0;
        finishCollapse();
      }, COLLAPSE_FADE_MS + 8);
      return;
    }

    finishCollapse();
  }

  function renderQuotasTab(q) {
    const wrap = mk('div', 'cp-hs-q-wrap');
    const toolbar = mk('div', 'cp-hs-q-toolbar');
    toolbar.append(mk('span', '', text('实时配额', 'Live Quotas')));
    const refreshBtn = mk('button', 'cp-hs-q-refresh', refreshing ? text('同步中…', 'Syncing…') : text('刷新', 'Refresh'), { type: 'button' });
    refreshBtn.disabled = refreshing;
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

  function renderExpandedSideRail(q) {
    // Use <div role="region"> instead of <aside> so Prism Rim never mistakes it for app sidebar
    const sideCol = mk('div', 'cp-hs-side', null, { role: 'region', 'aria-label': text('实时配额', 'Live Quotas') });
    const sideHead = mk('div', 'cp-hs-side-head');
    const sideTitle = mk('span', 'cp-hs-side-title');
    sideTitle.append(
      mk('i', 'cp-hs-dot', null, { 'aria-hidden': 'true', 'data-pace': q?.pace || 'ok' }),
      mk('span', '', text('实时配额', 'Live Quotas'))
    );
    const syncBtn = mk('button', 'cp-hs-sync', refreshing ? '…' : text('同步', 'Sync'), { type: 'button' });
    syncBtn.disabled = refreshing;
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
  function renderModelsTab(data) {
    if (!data.models.length) {
      const wrap = mk('div', 'cp-hs-models-wrap');
      const emptyMsg = !includeArchived && data.hasArchivedAny
        ? text('当前筛选范围内暂无模型用量数据（已隐藏归档）。', 'No model usage data in active sessions.')
        : text('暂无模型用量数据。', 'No model usage data yet.');
      wrap.append(
        mk('div', 'cp-hs-empty', emptyMsg),
        mk('div', 'cp-hs-local-note', localNote(data))
      );
      modelsFocusCtl = null;
      return wrap;
    }

    const columns = data.modelDays || [];
    const ids = data.models.map((m) => m.id);
    for (const col of columns) for (const id in col.models || {}) ids.push(id);
    const uniqueIds = new Set(ids);
    let activeFocus = focusedModel && uniqueIds.has(focusedModel) ? focusedModel : '';
    focusedModel = activeFocus;

    const colourSpecs = resolveModelColours(ids);
    const mcOf = (id) => colourSpecs[id] || { idx: 0, dark: '#4F8BFF', light: '#2563EB' };
    const lightNow = mode() === 'light';
    const totalAll = data.models.reduce((s, m) => s + m.tokens, 0);

    const wrap = mk('div', 'cp-hs-models-wrap', null, {
      'data-has-focus': activeFocus ? '1' : '0',
      'data-focused-model': activeFocus,
      'data-metric-mode': metricMode,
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
      focusedModel = activeFocus;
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
    modelsFocusCtl = { setFocus };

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

    const shown = modelsExpanded ? data.models : data.models.slice(0, HOME_MODEL_ROWS);
    const listEl = mk('div', 'cp-hs-model-list');
    for (const m of shown) {
      const row = mk('div', 'cp-hs-model-row', null, { 'data-model-id': m.id });
      const dispName = displayModelName(m.id);
      const inp = metricMode === 'billable' ? Math.max(0, m.input - m.cached) : m.input;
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
      const more = mk('button', 'cp-hs-models-more', modelsExpanded ? text('收起', 'Show less') : text(`展开其余 ${hc} 个模型`, `Show ${hc} more`), { type: 'button' });
      more.onclick = (ev) => {
        ev?.stopPropagation?.();
        modelsExpanded = !modelsExpanded;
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

  function localNote(data) {
    return text('仅统计本机已保存会话（不含云端）', 'Counts saved local sessions only (excludes cloud)') +
      (data.estimated ? text(' · 部分用量按最后更新日估算',' · Some usage estimated by last update date') : '');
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
        selectedDay = extraAttr?.['data-day-close'] ? '' : targetDate;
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
      : (!includeArchived ? text('仅当前', 'Current') : '');
    const tokSub = subPct > 0
      ? text(`主会话 ${100 - subPct}% · 子代理 ${subPct}%`, `Main ${100 - subPct}% · Subagent ${subPct}%`)
      : text('仅本地', 'Local only');
    const cacheVal = data.cacheHitRate != null ? `${(data.cacheHitRate * 100).toFixed(1)}%` : '—';
    const cacheTip = data.totalInput > 0
      ? `${text('缓存', 'Cache')}: ${fmtCompact(data.totalCached)} / ${fmtCompact(data.totalInput)}`
      : '—';
    const favName = displayModelName(data.favoriteModel);

    const kpis = [
      ['sessions', text('会话数', 'Sessions'), fmtInt(data.sessions), archSub, `${data.sessions}${agentScope === 'all' && data.subagentSessions > 0 ? ` + ${data.subagentSessions} ${text('子代理', 'subagents')}` : ''}`],
      ['messages', text('消息数', 'Messages'), fmtInt(data.messages), '', String(data.messages)],
      ['tokens', metricMode === 'billable' ? text('计费 Token', 'Billable tokens') : text('Token 总量', 'Total tokens'), fmtCompact(data.totalTokens), tokSub, `${fmtInt(data.totalTokens)} ${text('Token', 'tokens')}`],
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
        'aria-pressed':String(heatDays===n),...(heatDays===n ? {'data-active':''} : {})});
      b.onclick=()=>{
        heatDays=n;
        try { win.localStorage?.setItem(HEAT_KEY,String(n)); } catch {}
        render(true);
      };
      span.append(b);
    }
    frag.push(span);
    const heat = mk('div', 'cp-hs-heat', null, { ...skA, 'data-local-only': '1' });
    const heatFrag = isFn(doc.createDocumentFragment) ? doc.createDocumentFragment() : heat;
    heat.setAttribute('data-span', String(heatDays));
    for (let i=0;i<data.heatOffset;i++) heatFrag.append(mk('span','',null,{'aria-hidden':'true'}));
    for (const c of data.cells) {
      const tipParts = [`${fmtShortDay(c.date)} — ${fmtCompact(c.tokens)} ${text('Token', 'tokens')}`];
      if (c.sessions > 0) tipParts.push(text(`${c.sessions} 会话`, `${c.sessions} sess`));
      if (c.cachePct != null) tipParts.push(text(`缓存 ${c.cachePct.toFixed(1)}%`, `Cache ${c.cachePct.toFixed(1)}%`));
      const tip = skeleton ? '' : tipParts.join(' · ');
      const isSel = !skeleton && selectedDay === c.date;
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
          selectedDay = selectedDay === c.date ? '' : c.date;
          render(true);
        };
      }
      heatFrag.append(cellEl);
    }
    if (heatFrag !== heat) heat.append(heatFrag);
    heatTip = mk('span', 'cp-hs-tip', '', { 'aria-hidden': 'true' });
    heat.append(heatTip);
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
      selectedDay = selectedDay === dk ? '' : dk;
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

  function ensureSeat() {
    if (!isHomeNow || !config.enabled || !config.homeStudio || !anchorComposer?.isConnected) {
      unmount();
      return false;
    }
    const homeLayout = anchorComposer.closest?.('[class*="group/home-composer-layout"]') || null;
    const composerRegion = homeLayout ? anchorComposer.closest?.('[class*="ComposerRegion-"]') : null;
    const rootWrap = anchorComposer.closest('[data-codex-composer-root]') || anchorComposer.parentElement;
    const mountRef = (homeLayout && composerRegion?.parentElement) ? composerRegion : rootWrap;
    const parent = mountRef?.parentElement;
    if (!parent) return false;

    let newlyMounted = false;
    if (!seat) {
      seat = mk('div', '', null, { id: 'codex-prism-home-studio-seat' });
      panelEl = mk('section', 'cp-hs-panel cp-home-panel', null, {
        'aria-label': text('Codex Prism 首页用量统计', 'Codex Prism Home Studio'),
        'data-codex-prism-prism-box': '1',
        'data-codex-prism-prism-mirror': '1',
      });
      bodyEl = mk('div', 'cp-hs-body');
      panelEl.append(bodyEl);
      seat.append(panelEl);
      newlyMounted = true;
    }

    syncExpandedAttrs();
    setAttr(seat, 'data-mascot-clear', config.mascot?.enabled ? '1' : null);
    setAttr(seat, 'data-pets-above-rail', petsAboveRail ? '1' : null);
    if (layoutEl !== homeLayout) {
      layoutEl?.removeAttribute?.('data-cp-hs-layout');
      layoutEl = homeLayout;
      if (layoutEl) setAttr(layoutEl, 'data-cp-hs-layout', '1');
    }
    if (hostScrollEl !== parent) {
      hostScrollEl?.removeAttribute?.('data-cp-hs-host');
      hostScrollEl = parent;
      setAttr(hostScrollEl, 'data-cp-hs-host', '1');
    }
    if (!seat.isConnected || seat.parentElement !== parent || seat.nextSibling !== mountRef) {
      parent.insertBefore(seat, mountRef);
      newlyMounted = true;
    }
    bindFitObserver();
    syncViewportFit();
    if (newlyMounted) notifyRim();
    return true;
  }

  function render(force = false) {
    if (disposed || !ensureSeat()) return;
    const data = aggregate();
    const q = resolveQuotaData();
    const key = [
      config.language, de.lang, mode(), palette(), config.accent,
      activeTab, activeRange, activeProject, agentScope, heatDays, selectedDay, +includeArchived, metricMode, +isExpanded,
      +modelsExpanded, +refreshing, statsSnap?.sig || '',
      q ? `${q.pace}:${q.windows.map((w) => Math.round(w.rem)).join(',')}` : '',
    ].join('|');
    if (!force && key === lastRenderKey && bodyEl.childElementCount > 0) return;
    lastRenderKey = key;

    hideHeatTip();
    bodyEl.replaceChildren();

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
        if (id !== 'models') { focusedModel = ''; modelsFocusCtl = null; }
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
        sel.value = activeProject;
        sel.onchange = () => {
          activeProject = sel.value || 'all';
          render(true);
        };
        headRight.append(sel);
      }

      const scope = mk('select','cp-hs-select',null,{'data-agent-scope':'1','aria-label':text('会话类型','Session type')});
      for (const [value,label] of [['all',text('全部会话','All sessions')],['main',text('主会话','Main')],['subagent',text('子代理','Subagents')]]) {
        scope.append(mk('option','',label,{value}));
      }
      scope.value=agentScope;
      scope.onchange=()=>{
        agentScope=scope.value;
        try { win.localStorage?.setItem(SCOPE_KEY,agentScope); } catch {}
        render(true);
      };
      headRight.append(scope);

      if (data.hasData && (data.hasArchivedAny || !includeArchived)) {
        const archBtn = mk('button', 'cp-hs-tg', null, {
          type: 'button',
          'aria-pressed': String(!includeArchived),
          title: text('切换含归档 / 仅当前会话', 'Toggle All / Current sessions'),
        });
        archBtn.append(
          svgIcon('M7 10h14l-4-4m0 8H3l4 4'),
          mk('span', '', includeArchived ? text('含归档', 'All') : text('仅当前', 'Current'))
        );
        archBtn.onclick = () => {
          includeArchived = !includeArchived;
          try { win.localStorage?.setItem(ARCHIVE_KEY, includeArchived ? 'all' : 'active'); } catch {}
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
          'aria-pressed': String(metricMode === mId),
          title: mTip,
          ...(metricMode === mId ? { 'data-active': '' } : null),
        });
        b.onclick = () => {
          if (metricMode === mId) return;
          metricMode = mId;
          try { win.localStorage?.setItem(METRIC_KEY, metricMode); } catch {}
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
          ...(activeRange === rId ? { 'data-active': '' } : null),
        });
        b.onclick = () => {
          if (activeRange === rId) return;
          activeRange = rId;
          render(true);
        };
        rangePills.append(b);
      }
      headRight.append(rangePills);
    }

    // Two-column expand button matching obsidian-prism home-studio-expand.js
    const expTip = isExpanded ? text('收起紧凑视图', 'Collapse to compact view') : text('展开双栏视图', 'Expand two-column view');
    const expBtn = mk('button', 'cp-hs-exp-btn', null, {
      type: 'button',
      'data-cp-hs-expand': '1',
      'aria-expanded': String(isExpanded),
      'aria-label': expTip,
      title: expTip,
    });
    expBtn.append(svgIcon(isExpanded ? 'M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'));
    expBtn.onclick = () => {
      isExpanded = !isExpanded;
      try { win.localStorage?.setItem(EXPAND_KEY, isExpanded ? '1' : '0'); } catch {}
      if (isExpanded) sendHost({ type: 'requestTelemetry', force: false });
      animatePanelToggle(isExpanded, () => {
        syncExpandedAttrs();
        render(true);
      });
    };
    head.append(headLeft, headRight, expBtn);
    bodyEl.append(head);

    if (activeTab === 'quotas') {
      bodyEl.append(renderQuotasTab(q));
      return;
    }

    if (activeTab === 'models') {
      bodyEl.append(renderModelsTab(data));
      return;
    }

    const mainNodes = renderOverviewMain(data);
    if (isExpanded) {
      const split = mk('div', 'cp-hs-split');
      const mainCol = mk('div', 'cp-hs-main');
      mainCol.append(...mainNodes);
      split.append(mainCol, renderExpandedSideRail(q));
      bodyEl.append(split);
    } else {
      bodyEl.append(...mainNodes);
    }
  }

  function unmount() {
    clearTimeout(refreshTimeout);
    refreshing = false;
    clearTimeout(retryTimer);
    retryTimer = 0;
    if (fitRaf && isFn(win.cancelAnimationFrame)) {
      win.cancelAnimationFrame(fitRaf);
      fitRaf = 0;
    }
    fitRo?.disconnect?.();
    fitRo = null;
    fitPaneEl = null;
    hideHeatTip();
    cancelPanelAnim();
    if (layoutEl) {
      layoutEl.removeAttribute?.('data-cp-hs-layout');
      layoutEl = null;
    }
    if (hostScrollEl) {
      hostScrollEl.removeAttribute?.('data-cp-hs-host');
      hostScrollEl = null;
    }
    if (seat?.isConnected) seat.remove();
    lastRenderKey = '';
  }

  listen(win, 'resize', scheduleViewportFit);
  listen(win, 'keydown', (ev) => {
    if (ev.key !== 'Escape' || !seat?.isConnected) return;
    if (focusedModel && activeTab === 'models') {
      focusedModel = '';
      modelsFocusCtl?.setFocus?.('');
    } else if (selectedDay && activeTab === 'overview') {
      selectedDay = '';
      render(true);
    }
  });

  function update({ box, home, aboveRail }) {
    petsAboveRail = Boolean(aboveRail && config.mascot?.enabled);
    const enteringHome = Boolean(home) && !isHomeNow;
    anchorComposer = box || null;
    isHomeNow = Boolean(home);
    if (!isHomeNow || !config.enabled || !config.homeStudio) {
      unmount();
      return;
    }
    if (enteringHome) {
      if (!statsSnap) bookPick = Math.random();
    }
    if (enteringHome || !requested) requestStats(false);
    render(false);
  }

  function setStats(payload) {
    clearTimeout(refreshTimeout);
    refreshing = false;
    clearTimeout(retryTimer);
    retryTimer = 0;
    if (!payload || typeof payload !== 'object') return;
    statsSnap = payload;
    if (payload.rateLimits) mergeRateLimits(payload.rateLimits);
    if (isHomeNow && config.enabled && config.homeStudio) render(true);
  }

  function setRateLimits(rl) {
    if (!mergeRateLimits(rl)) return;
    if (isHomeNow && config.enabled && config.homeStudio && (activeTab === 'quotas' || isExpanded)) render(true);
  }

  function applyTheme() {
    if (!config.enabled || !config.homeStudio) {
      statsSnap = liveRateLimits = null;
      requested = false;
      unmount();
      return;
    }
    if (isHomeNow) {
      if (!requested) requestStats(false);
      render(true);
    }
  }

  function destroy() {
    unmount();
    seat = panelEl = bodyEl = heatTip = anchorComposer = modelsFocusCtl = null;
    if (disposed) statsSnap = liveRateLimits = null;
    isHomeNow = requested = refreshing = false;
  }

  return { update, setStats, setRateLimits, applyTheme, destroy };
}
