/* Codex Prism · GPL-3.0-only */
function createHomeAggregate({ fmtInt, dayKeyFromDate }) {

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

  let cache;
  function keyFor(filters) {
    const { activeRange, activeProject, agentScope, heatDays, selectedDay, includeArchived, metricMode, bookPick } = filters;
    return JSON.stringify([dayKeyFromDate(new Date()), activeRange, activeProject, agentScope, heatDays,
      selectedDay, includeArchived, metricMode, bookPick, config.language, de.lang]);
  }
  function aggregate(statsSnap, filters) {
    const key = keyFor(filters);
    if (cache?.source === statsSnap && cache.key === key) return cache;
    const { data, activeProject, selectedDay } = computeAggregate(statsSnap, filters);
    cache = { source: statsSnap, key: keyFor({ ...filters, activeProject, selectedDay }), data, activeProject, selectedDay };
    return cache;
  }

  function computeAggregate(statsSnap, { activeRange, activeProject, agentScope, heatDays, selectedDay, includeArchived, metricMode, bookPick }) {
    const allRecords = Array.isArray(statsSnap?.records) ? statsSnap.records : [];
    const records = agentScope === 'all' ? allRecords : allRecords.filter(r=>Boolean(r.subagent) === (agentScope === 'subagent'));
    let estimated = false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const rangeDays = activeRange === '7d' ? 7 : activeRange === '30d' ? 30 : 0;
    const todayKey = dayKeyFromDate(today);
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
        if (cutoffKey && (dk < cutoffKey || dk > todayKey)) continue;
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
      let recMsg = 0, hasDailyMessages = false;
      let touched = false;
      const seenModels = new Set();

      for (const [dk, d] of Object.entries(rec.days || {})) {
        const tok = metricMode === 'billable' ? (d.b || 0) : (d.t || 0);
        const rawTok = d.t || 0;
        const m = d.m || 0;
        if (d.m != null) hasDailyMessages = true;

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

        if (cutoffKey && (dk < cutoffKey || dk > todayKey)) continue;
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

      // Only legacy all-time snapshots without daily counts use the record total.
      if (!cutoffKey && !hasDailyMessages) recMsg = rec.messages || 0;
      if (!touched && !recMsg) continue;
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
      messages += recMsg;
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
      .filter((dk) => dk >= chartCutoff && dk <= todayKey)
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

    const data = {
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
    return { data, activeProject, selectedDay };
  }
  return { aggregate, invalidate() { cache = null; } };
}
