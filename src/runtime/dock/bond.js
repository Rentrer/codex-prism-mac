/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
const BOND_PET_META = [
  { kind: 'clawd', hex: '#d97757', zh: 'Clawd', en: 'Clawd' },
  { kind: 'cat', hex: '#947fd6', zh: '紫猫', en: 'Cat' },
  { kind: 'dragon', hex: '#94bbfa', zh: '小龙', en: 'Dragon' },
  { kind: 'whale', hex: '#4e6fff', zh: '蓝鲸', en: 'Whale' },
];
const BOND_TIER_LABELS = {
  1: ['初识', 'Acquainted'],
  2: ['熟络', 'Friendly'],
  3: ['默契', 'In Sync'],
  4: ['挚友', 'Besties'],
  5: ['灵魂羁绊', 'Soulbound'],
};
const BOND_CAT_META = [
  { cat: 'direct', zh: '直接互动', en: 'Direct Touch' },
  { cat: 'workflow', zh: '输入与指令', en: 'Typing & Commands' },
  { cat: 'ecosystem', zh: '任务与协作', en: 'Tasks & Collabs' },
];
const BOND_ENTRY_COPY = {
  poke: ['轻戳回应', 'Gentle Poke', '点击任意桌宠即可触发专属反应', 'Click any mascot on the composer stage'],
  pet: ['连环抚摸', 'Cozy Petting', '鼠标在桌宠身上来回轻扫触发开心呼噜', 'Move cursor back and forth over a mascot'],
  feed_donut: ['甜甜圈加餐', 'Donut Treat', '通过投喂互动或 /donut 喂它吃甜甜圈', 'Feed a donut via /donut or treat action'],
  feed_coffee: ['热咖啡续命', 'Coffee Break', '通过 /coffee 或咖啡互动端上热咖啡', 'Serve coffee via /coffee or drink action'],
  sleep_wake: ['唤醒打盹', 'Sleepy Wake', '点击正在打盹闭眼的桌宠将它叫醒', 'Click a dozing mascot to wake it up'],
  tower_stack: ['叠叠乐高塔', 'Mascot Tower', '拖拽一只桌宠落到另一只头顶叠罗汉', 'Drag one mascot onto another to stack'],
  toss_angry: ['连续抛飞', 'Dizzy Fling', '短时间内连续甩抛同一只桌宠 3 次以上', 'Fling the same mascot 3+ times in a row'],
  chroma_cat: ['七彩星虹猫', 'Chroma Resonance', '快速双击紫猫切换七彩幻光共振', 'Double-click Cat to toggle Chroma Resonance'],
  typing_punct: ['标点共鸣', 'Punctuation Spark', '在输入框敲下以 ? 或 ! 结尾的句子', 'Type text ending with ? or ! in the composer'],
  send_salute: ['发送致敬', 'Send Salute', '发送消息时工作中的桌宠会向你敬礼欢送', 'Send a prompt to make active mascots salute'],
  slash_theater: ['斜杠小剧场', 'Slash Theater', '输入 /boost、/dance、/flip 等斜杠彩蛋指令', 'Trigger /boost, /dance, /flip or /coffee commands'],
  camp_handoff: ['阵营交接', 'Camp Handoff', '切换桌宠阵营或换班接力时触发', 'Switch mascot lineup or relay handoff'],
  code_copied: ['代码复制欢呼', 'Code Copied', '复制回复中的代码块时桌宠会开心比心', 'Copy a code block from any AI reply'],
  ripple_gaze: ['波纹注视', 'Ripple Gaze', '点击首页或对话背景触发矩阵字符波纹', 'Click the background to trigger matrix ripple'],
  task_complete: ['任务凯旋', 'Task Triumph', '等待一次 AI 生成任务顺利完成', 'Wait for an AI response stream to finish'],
  files_changed: ['文件变更围观', 'File Watch', '导入壁纸或工作区文件变更时探头围观', 'React when workspace files change or wallpapers import'],
  drag_social: ['社交碰头', 'Buddy Bump', '拖动桌宠靠近同伴触发碰头或转身打招呼', 'Drag mascots together to bump or greet'],
  mini_crabs: ['迷你小蟹联动', 'Mini Crab Crew', '轻点角落里的迷你小蟹或触发小蟹巡游', 'Tap the mini crabs in the corner to trigger their crew'],
};

function bondPanel(ui) {
  const snapshot = mascot.bond();
  const pets = snapshot?.pets || {};
  const codex = snapshot?.codex || {};
  const selectedPet = ui?.codexPet && BOND_PET_META.some(m => m.kind === ui.codexPet) ? ui.codexPet : null;
  const expanded = Boolean(ui?.codexExpanded);
  const root = el('div', 'bond');
  root.dataset.codexExpanded = expanded ? '1' : '0';
  root.dataset.codexFilter = selectedPet || 'all';
  const rerenderBond = () => {
    const next = bondPanel(ui);
    root.replaceWith(next);
  };

  let visibleTotal = 0, visibleDiscovered = 0;
  for (const e of bondCore.CODEX_CATALOG) {
    if (selectedPet && Array.isArray(e.species) && !e.species.includes(selectedPet)) continue;
    visibleTotal += 1;
    const rec = codex[e.id] || { n: 0, p: [] };
    const pList = Array.isArray(rec.p) ? rec.p : [];
    const hit = selectedPet ? pList.includes(selectedPet) : (pList.length > 0 || (Number(rec.n) || 0) > 0);
    if (hit) visibleDiscovered += 1;
  }

  const toggleBtn = button(
    'chip bond-expand-btn',
    expanded ? text('收起图鉴', 'Compact') : text('展开完整图鉴', 'Full Codex'),
    () => {
      if (ui) ui.codexExpanded = !ui.codexExpanded;
      rerenderBond();
    },
    expanded ? text('收起', 'Compact') : text('完整图鉴', 'Codex')
  );
  toggleBtn.dataset.codexToggle = '1';
  const rightMeta = el('div', 'bond-head-right', el('span', 'metric', `${visibleDiscovered} / ${visibleTotal}`), toggleBtn);
  root.append(heading(text('桌宠羁绊与图鉴', 'Mascot Bond & Codex'), rightMeta));

  const petRow = el('div', 'bond-pets');
  for (const meta of BOND_PET_META) {
    const info = bondCore.resolveBondLevel(pets[meta.kind]?.xp || 0);
    const tierPair = BOND_TIER_LABELS[info.lv] || BOND_TIER_LABELS[1];
    const sel = selectedPet === meta.kind;
    const dot = el('span', 'bond-pet-dot');
    dot.setAttribute('aria-hidden', 'true');
    dot.style.background = meta.hex;
    const fill = el('div', 'bond-bar-fill');
    fill.style.background = meta.hex;
    fill.style.width = `${Math.round((info.progress || 0) * 100)}%`;
    const petCard = pressed(
      button(
        'bond-pet-card',
        text(meta.zh, meta.en) + ` Lv.${info.lv}`,
        () => {
          if (ui) {
            ui.codexPet = ui.codexPet === meta.kind ? null : meta.kind;
            ui.codexExpanded = true;
          }
          rerenderBond();
        },
        el('div', 'bond-pet-top', el('span', 'bond-pet-left', dot, el('span', 'bond-pet-name', text(meta.zh, meta.en))), el('span', 'bond-pet-lv', `Lv.${info.lv}`)),
        el('div', 'bond-pet-tier', el('span', '', text(tierPair[0], tierPair[1])), el('span', '', info.nextMinXp ? `${info.xp}/${info.nextMinXp}` : `${info.xp} · MAX`)),
        el('div', 'bond-bar', fill)
      ),
      sel
    );
    petCard.dataset.codexPet = meta.kind;
    petCard.dataset.selected = sel ? '1' : '0';
    petRow.append(petCard);
  }
  root.append(petRow);

  if (!expanded) {
    const compact = el('div', 'bond-grid', ...bondCore.CODEX_CATALOG.map(e => {
      const rec = codex[e.id] || { n: 0, p: [] };
      const count = Number(rec.n) || 0;
      const found = count > 0 || (Array.isArray(rec.p) && rec.p.length > 0);
      const copy = BOND_ENTRY_COPY[e.id] || [e.id, e.id, '', ''];
      const masked = Boolean(e.secret && !found);
      const label = masked ? '???' : text(copy[0], copy[1]);
      const chip = el('button', found ? 'bond-chip found' : 'bond-chip', label);
      chip.type = 'button';
      chip.dataset.codexEntry = e.id;
      chip.title = masked
        ? text('某只紫色猫咪身上似乎藏着彩虹秘密…', 'A certain purple cat hides a prismatic secret…')
        : (found ? `${label} × ${Math.max(1, count)}` : `${text(copy[2], copy[3])} (+${e.xp} XP)`);
      chip.onclick = () => {
        if (ui) ui.codexExpanded = true;
        rerenderBond();
      };
      return chip;
    }));
    root.append(compact);
    return root;
  }

  const allBtn = pressed(
    button('chip bond-filter-btn', text('全部宠物', 'All Pets'), () => {
      if (ui) ui.codexPet = null;
      rerenderBond();
    }),
    selectedPet === null
  );
  allBtn.dataset.codexFilterBtn = 'all';
  root.append(
    el('div', 'bond-toolbar', allBtn, el('span', 'bond-hint', text('点击上方宠物卡片可筛选专属条目', 'Click a pet card above to filter entries')))
  );

  const catsWrap = el('div', 'bond-cats');
  for (const cd of BOND_CAT_META) {
    const items = bondCore.CODEX_CATALOG.filter(
      e => e.cat === cd.cat && (!selectedPet || !Array.isArray(e.species) || e.species.includes(selectedPet))
    );
    if (!items.length) continue;
    let catDone = 0;
    const grid = el('div', 'bond-entry-grid');
    for (const e of items) {
      const rec = codex[e.id] || { n: 0, p: [] };
      const pList = Array.isArray(rec.p) ? rec.p : [];
      const nCount = Number(rec.n) || 0;
      const discovered = selectedPet ? pList.includes(selectedPet) : (pList.length > 0 || nCount > 0);
      if (discovered) catDone += 1;
      const copy = BOND_ENTRY_COPY[e.id] || [e.id, e.id, '', ''];
      const masked = Boolean(e.secret && !discovered);
      const entryTitle = masked ? text('??? · 隐藏彩蛋', '??? · Secret') : text(copy[0], copy[1]);
      const entryDesc = masked
        ? text('某只紫色猫咪身上似乎藏着彩虹秘密…', 'A certain purple cat hides a prismatic secret…')
        : text(copy[2], copy[3]);
      const mark = el('span', 'bond-entry-mark', discovered ? '✓' : e.secret ? '?' : '•');
      const pill = el('span', 'bond-entry-pill', discovered ? (nCount > 0 ? `×${nCount}` : '✓') : `+${e.xp} XP`);
      const spRow = el('div', 'bond-entry-sps');
      const allowed = Array.isArray(e.species) && e.species.length ? e.species : BOND_PET_META.map(m => m.kind);
      for (const sp of allowed) {
        const meta = BOND_PET_META.find(m => m.kind === sp);
        if (!meta) continue;
        const hasSp = pList.includes(sp);
        const dot = el('span', 'bond-sp-dot');
        dot.dataset.species = sp;
        dot.dataset.unlocked = hasSp ? '1' : '0';
        dot.title = text(meta.zh, meta.en);
        dot.style.background = meta.hex;
        dot.style.opacity = hasSp ? '1' : '0.22';
        spRow.append(dot);
      }
      const entryCard = el(
        'div',
        'bond-entry',
        el('div', 'bond-entry-top', el('span', 'bond-entry-left', mark, el('span', 'bond-entry-title', entryTitle)), pill),
        el('div', 'bond-entry-desc', entryDesc),
        spRow
      );
      entryCard.dataset.codexEntry = e.id;
      entryCard.dataset.discovered = discovered ? '1' : '0';
      if (e.secret) entryCard.dataset.secret = '1';
      grid.append(entryCard);
    }
    const sec = el('div', 'bond-cat', el('div', 'bond-cat-hdr', el('span', '', text(cd.zh, cd.en)), el('span', 'metric', `${catDone}/${items.length}`)), grid);
    sec.dataset.codexCat = cd.cat;
    catsWrap.append(sec);
  }
  root.append(catsWrap);
  return root;
}
