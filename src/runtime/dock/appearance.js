/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
function nativeExportCard(ui) {
  const label=text('原生主题导出','Native theme export');
  const group=card(heading(label,toggle(label,config.nativeExport,v=>patchConfig({nativeExport:v}),
    text('显示主题复制工具，方便把当前配色和字体导入 Codex。','Show the tool for copying the current colors and fonts into Codex.'))));
  if (!config.nativeExport) return group;
  const dark=mode()==='dark';
  const variant=dark?text('深色','Dark'):text('浅色','Light');
  const sample=el('span','cp-export-palette',el('i'),el('i'),el('i'),variant);
  const manual=el('textarea','cp-export-code');
  manual.readOnly=manual.hidden=true;
  manual.setAttribute('aria-label',text('主题导入码','Theme import code'));
  manual.spellcheck=false;
  const title=text('复制原生主题','Copy native theme');
  const copy=button('chip primary',title,async()=>{
    let host;
    if (palette()==='host') {
      const style=getComputedStyle(de);
      const ctx=doc.createElement('canvas').getContext('2d');
      const hex=key=>{
        const raw=style.getPropertyValue('--codex-base-'+key).trim();
        if (!ctx || !CSS.supports('color',raw)) return null;
        ctx.fillStyle=raw;
        return ctx.fillStyle;
      };
      host=[mode(),hex('surface'),hex('ink'),hex('accent')];
    }
    const code=nativeTheme({skin:palette(),accent:config.accent,tint:colors.colors?.[1],host,
      uiFont:config.uiFont,codeFont:config.codeFont});
    if (!code) {ui.toast(text('请选择一套 Prism 配色后重试','Choose a Prism palette first'));return;}
    try {
      await navigator.clipboard.writeText(code);
      manual.hidden=true;
      ui.toast(text('已复制。请到设置 → 外观 → ','Copied. Import under Settings → Appearance → ')+variant);
    } catch {
      manual.value=code;
      manual.hidden=false;
      manual.focus(); manual.select();
      ui.toast(text(isMacPlatform?'按 ⌘C 复制已选中的主题码':'按 Ctrl+C 复制已选中的主题码',isMacPlatform?'Press ⌘C to copy the selected theme':'Press Ctrl+C to copy the selected theme'));
    }
  },icon('copy',15),title);
  group.append(el('div','cp-export-line',sample,copy),
    note(text('在设置 → 外观中导入对应主题。仅包含配色和字体，关闭 Prism 后也能用。','Import into the matching theme in Settings → Appearance. Colors and fonts work without Prism.')),manual);
  return group;
}
const SPECIMEN_ACCENTS = {
  follow: { d: '#8ab4f8', l: '#3b82f6', g: 'rgba(138,180,248,0.26)' },
  cobalt: { d: '#4f8ef7', l: '#2563eb', g: 'rgba(79,142,247,0.30)' },
  iris: { d: '#9a7cf7', l: '#6d4aff', g: 'rgba(154,124,247,0.28)' },
  amber: { d: '#e09a3c', l: '#b4690e', g: 'rgba(224,154,60,0.28)' },
  mono: { d: '#b4bac8', l: '#1e222a', g: 'rgba(180,186,200,0.18)' },
};
const SPECIMEN_RADII = { sharp: '2px', balanced: '5px', soft: '9px' };
// Preserve the reason for hiding across Focus -> Eco and daemon restarts.
function hideForPreset(pet) {
  return { enabled: false, hiddenByPreset: pet.enabled || pet.hiddenByPreset === true };
}

const SCENE_PRESETS = [
  {
    id: 'ultra',
    zh: '灵动',
    en: 'Ultra',
    match: c => !c.performanceMode && c.motionLevel === 'ultra' && c.ambientGlow && c.intensity >= 90 && c.ripple !== 'off',
    patch: pet => ({ enabled: true, motionLevel: 'ultra', performanceMode: false, ambientGlow: true, intensity: 100, ripple: 'home', smoothCaret: true, liquidGlass: true,
      ...(pet.hiddenByPreset && { mascot: { enabled: true, hiddenByPreset: false } }) }),
  },
  {
    id: 'focus',
    zh: '专注',
    en: 'Focus',
    match: c => !c.performanceMode && c.motionLevel === 'reduced' && c.ripple === 'off' && c.intensity > 0 && c.intensity <= 45,
    patch: pet => ({ enabled: true, motionLevel: 'reduced', performanceMode: false, ambientGlow: true, intensity: 35, ripple: 'off', smoothCaret: true, mascot: hideForPreset(pet) }),
  },
  {
    id: 'eco',
    zh: '省电',
    en: 'Eco',
    match: c => c.performanceMode && c.motionLevel === 'off' && c.ripple === 'off' && (!c.ambientGlow || c.intensity === 0),
    patch: pet => ({ enabled: true, motionLevel: 'off', performanceMode: true, ambientGlow: false, intensity: 0, ripple: 'off', smoothCaret: false, mascot: hideForPreset(pet) }),
  },
];

function opticalSpecimenCard(ui) {
  const isLight = mode() === 'light';
  const pal = palette();
  const accKey = SPECIMEN_ACCENTS[config.accent] ? config.accent : 'follow';
  const accDef = SPECIMEN_ACCENTS[accKey];
  const tinted = accKey === 'follow' && colors?.colors?.[1];
  const warmPal = pal === 'warm' || pal === 'alabaster';
  const accentHex = tinted || (accKey === 'follow' && warmPal ? (isLight ? '#c25934' : '#e08a58') : (isLight ? accDef.l : accDef.d));
  const glowTint = tinted ? `color-mix(in srgb,${tinted} 30%,transparent)` : (accKey === 'follow' && warmPal ? 'rgba(224,138,88,0.28)' : accDef.g);
  const palName = pal === 'host' ? text('原生', 'Native')
    : pal === 'warm' ? text('暖炭', 'Charcoal')
    : pal === 'crystal' ? text('冷晶', 'Crystal')
    : pal === 'alabaster' ? text('暖白', 'Alabaster')
    : text('黑曜', 'Obsidian');
  const bubName = config.bubbleStyle === 'aura' ? text('柔雾', 'Aura')
    : config.bubbleStyle === 'classic' ? text('经典', 'Classic')
    : text('棱镜', 'Prism');
  const ambNum = config.ambientGlow && !config.performanceMode ? Math.max(0, Math.min(100, Number(config.intensity) || 0)) : 0;
  const auraMul = !isLight ? ({ subtle: 0.72, vivid: 1.2 }[config.darkAura] || 1) : 1;
  const neonOn = !isLight && config.darkAuraStyle === 'neon' && !warmPal;
  const rimGrad = neonOn
    ? 'linear-gradient(90deg,transparent,#38bdf8 22%,#a855f7 52%,#f472b6 80%,transparent)'
    : warmPal
    ? 'linear-gradient(90deg,transparent,#e08a58 22%,#eab34d 54%,#d97757 82%,transparent)'
    : `linear-gradient(90deg,transparent,${accentHex} 28%,#a78bfa 62%,transparent)`;
  const saving = typeof batteryGuard !== 'undefined' && batteryGuard?.isSaving?.();

  const spec = el('div', 'swiss-specimen');
  spec.dataset.specimen = '1';
  spec.dataset.skin = pal;
  spec.dataset.light = isLight ? '1' : '0';
  spec.setAttribute('aria-hidden', 'true');
  spec.style.setProperty('--spec-radius', SPECIMEN_RADII[config.cornerStyle] || '5px');
  spec.style.setProperty('--spec-accent', accentHex);
  spec.style.setProperty('--spec-accent-glow', glowTint);
  spec.style.setProperty('--spec-bg-glow', Math.min(1, (ambNum / 100) * 0.78 * auraMul).toFixed(2));
  spec.style.setProperty('--spec-rim-gradient', rimGrad);
  spec.style.setProperty('--spec-rim-opacity', config.performanceMode || !config.enabled ? '0.18' : (ambNum > 0 ? '0.92' : '0.45'));
  if (config.bubbleStyle !== 'classic') {
    spec.style.setProperty('--spec-bubble-bg', isLight ? `color-mix(in srgb,${accentHex} 11%,#fbf9f4)` : `color-mix(in srgb,${accentHex} 17%,#1d212d)`);
    spec.style.setProperty('--spec-bubble-border', isLight ? `color-mix(in srgb,${accentHex} 28%,transparent)` : `color-mix(in srgb,${accentHex} 38%,transparent)`);
  }

  const side = el('div', 'swiss-spec-side',
    el('div', 'swiss-spec-dots', el('span'), el('span'), el('span')),
    el('div', 'swiss-spec-line is-active'),
    el('div', 'swiss-spec-line w64'),
    el('div', 'swiss-spec-line w52'),
    el('div', 'swiss-spec-line w64')
  );
  const chat = el('div', 'swiss-spec-chat',
    el('div', 'swiss-spec-msgs',
      el('div', 'swiss-spec-ai', el('div', 'swiss-spec-line w92'), el('div', 'swiss-spec-line w66')),
      el('div', 'swiss-spec-user', el('div', 'swiss-spec-line w92'), el('div', 'swiss-spec-line w66'))
    ),
    el('div', 'swiss-spec-comp', el('span', 'swiss-spec-comp-bar'), el('span', 'swiss-spec-comp-send'))
  );
  const topMeta = el('span', 'swiss-spec-meta', `${palName} · ${bubName}` + (saving ? text(' · 离电省电', ' · Battery') : ''));
  const dot = el('span', 'swiss-signal-dot' + (!config.enabled ? ' is-off' : saving ? ' is-warn' : ''));
  spec.append(
    el('div', 'swiss-spec-ambient'),
    el('div', 'swiss-spec-top', el('span', 'swiss-spec-label', el('span', '', text('实时光学样板', 'Optical Specimen')), topMeta), dot),
    el('div', 'swiss-spec-ide', side, chat)
  );

  const presetsRow = el('div', 'swiss-presets');
  for (const p of SCENE_PRESETS) {
    const active = p.match(config);
    const b = pressed(
      button('chip swiss-preset-btn', text(p.zh, p.en), () => {
        patchConfig(p.patch(config.mascot));
        ui.toast(text(`已切换「${p.zh}」场景预设`, `Switched to ${p.en} preset`));
      }),
      active
    );
    b.dataset.scenePreset = p.id;
    presetsRow.append(b);
  }
  return card(spec, el('div', 'swiss-preset-bar', el('span', 'swiss-preset-label', text('场景预设', 'Presets')), presetsRow));
}

function appearanceView(ui) {
  const themes = el('div','theme-grid');
  const auto = config.themeMode === 'auto';
  const native = palette() === 'host';
  for (const [key,variant,name] of [
    ['obsidian','dark',text('黑曜','Obsidian')],['warm','dark',text('暖炭','Charcoal')],
    ['crystal','light',text('冷晶','Crystal')],['alabaster','light',text('暖白','Alabaster')],
  ]) {
    const selected = palette() === key;
    const image = el('div','model',el('div','model-side',el('i'),el('i'),el('i')),el('div','model-chat',el('b'),el('i'),el('i'),el('div','model-input',el('span'))));
    const label = el('span','model-name',icon(variant==='dark'?'moon':'sun',14),name,selected && el('span','checked',icon('check',13)));
    const b = button('theme-card',name,() => {
      if (selected && config.enabled) {
        patchConfig({ themeMode:'auto', darkPalette:'host', lightPreset:'host' });
        return;
      }
      patchConfig({ enabled:true, themeMode:auto && mode()===variant ? 'auto' : variant, [variant==='dark'?'darkPalette':'lightPreset']:key });
    }, image,label);
    b.title = name + (selected && config.enabled ? text(' · 再次点击恢复原生配色',' · Click again for native colors') : '');
    b.dataset.themeKey = key;
    themes.append(pressed(b,selected));
  }
  const follow = text('跟随 Codex','Follow Codex');
  const tone = el('div','swatches');
  for (const [key,label] of [['follow',text('随主题','Theme')],['cobalt',text('钴蓝','Cobalt')],['iris',text('鸢尾','Iris')],['amber',text('琥珀','Amber')],['mono',text('银灰','Silver')]]) {
    const b = pressed(button('dot',label,()=>patchConfig({accent:key}),config.accent===key ? icon('check',14) : el('i')),config.accent===key);
    b.title=label; b.dataset.tone=key;
    tone.append(b);
  }
  const autoLabel=text('壁纸智能取色','Wallpaper colors');
  const glassLabel=text('液态玻璃','Liquid glass');
  const vialLabel=text('上下文玻璃瓶','Context vial');
  const hideRingLabel=text('隐藏原生上下文圆环','Hide native context ring');
  const studioLabel=text('首页布局','Home layout');
  const autoOn=config.autoTint && config.accent==='follow';
  const tintStrip=el('div','tint-strip',...Array.from({length:4},()=>el('i')));
  tintStrip.setAttribute('aria-hidden','true');
  const nativeLabel=text('原生配色','Native colors');
  const dotLabel=text('Dot 背景适配','Dot background');
  const titleLabel=text('沉浸式标题栏','Immersive title bar');
  const surfaces=card(
    line(dotLabel,toggle(dotLabel,config.dotBackground,v=>patchConfig({dotBackground:v}),
      text('让 Dot 小窗口也显示你的 Prism 壁纸。','Show your Prism wallpaper in the Dot window too.'))),
    line(titleLabel,toggle(titleLabel,config.immersiveTitle,v=>patchConfig({immersiveTitle:v}),
      text('把壁纸延伸到顶部菜单后方，可选择透明度和模糊效果。','Extend the wallpaper behind the top menu and choose a finish.'))),
    config.immersiveTitle && segments(text('标题栏样式','Title style'),[
      ['clear',text('通透','Clear')],['mist',text('磨砂','Frosted')],['veil',text('沉浸','Focus')]],
      config.titleStyle,v=>patchConfig({titleStyle:v}),'wide bar-styles'),
    config.immersiveTitle && note(!config.wallpaper.enabled
      ? text('开启壁纸后，画面会延伸到菜单栏。','Enable wallpaper to extend it behind the menu.')
      : config.titleStyle==='veil' ? text('菜单常驻，悬停或键盘聚焦时提亮。','Menus brighten on hover and keyboard focus.')
      : config.titleStyle==='mist' ? text('只柔化顶部菜单，轻量模式下保留底色。','Softens the top row. Lightweight mode keeps only the tint.')
      : text('壁纸直接延伸至窗口顶端。','Extends wallpaper to the window edge.')));
  const bubble=text('气泡材质','Message style'), corner=text('圆角','Corners'), glow=text('环境光','Ambient light');
  return [
    opticalSpecimenCard(ui),
    el('section','themes',heading(text('配色方案','Palette'),el('label','mini-switch',follow,toggle(follow,auto,on=>patchConfig({themeMode:on?'auto':mode()}),
      text('跟随 Codex 的深色或浅色模式切换配色。','Match the light or dark mode selected in Codex.')))),themes),
    surfaces,
    card(line(el('span','tint-label',autoLabel,tintStrip),
          toggle(autoLabel,autoOn,on=>patchConfig(on?{accent:'follow',autoTint:true}:{autoTint:false}),
            text('从壁纸提取强调色。手动选择强调色会关闭自动取色。','Pick an accent from the wallpaper. Choosing an accent manually overrides it.'))),
      autoOn && !config.wallpaper.enabled && note(text('打开壁纸后，强调色会随画面变化。','Enable a wallpaper to sample its colors.')),
      line(text('强调色','Accent'),tone),
      line(glassLabel,toggle(glassLabel,config.liquidGlass,on=>patchConfig({liquidGlass:on}),
        text('给输入框添加玻璃折射和跟随鼠标的高光。','Add refraction and a moving highlight to the input box.'))),
      config.liquidGlass && slider(text('折射强度','Refraction'),'glassStrength',100),
      line(vialLabel,toggle(vialLabel,config.contextVial,on=>patchConfig({contextVial:on}),
        text('在输入框下方显示液态上下文试管、缓存命中率与实时配额。','Show the liquid context vial, cache hit rate and live quotas beside the input box.'))),
      line(hideRingLabel,toggle(hideRingLabel,config.hideNativeRing,on=>patchConfig({hideNativeRing:on}),
        text('独立隐藏 Codex 自带的上下文圆环，与上下文玻璃瓶开关互不影响。','Hide the native Codex context ring independently of the context vial toggle.'))),
      config.contextVial && line(text('底栏配额','Quota strip'),segments(text('底栏配额','Quota strip'),[
        ['smart',text('智能','Smart')],['both',text('5h + 周','5h + Wk')]],
        config.quotaDisplay||'smart',v=>patchConfig({quotaDisplay:v}))),
      config.contextVial && note((config.quotaDisplay||'smart')==='both'
        ? text('宽屏同时显示 5h 与周额度，窗口较窄时自动折叠为智能单槽。','Shows both 5h and Weekly when wide; falls back to smart single-slot when narrow.')
        : text('默认显示 5h；仅当周额度 ≤ 20% 且更紧（或已耗尽）时自动切为周额度。','Shows 5h by default; switches to Weekly only when Weekly ≤ 20% and tighter (or exhausted).')),
      config.contextVial && heading(text('上下文预警','Context warning')),
      config.contextVial && segments(text('上下文预警','Context warning'),[[0,text('关闭','Off')],...[75,80,85,90].map(n=>[n,n+'%'])],
        config.contextWarning,v=>patchConfig({contextWarning:v}),'wide'),
      config.contextVial && note(text('按自动压缩阈值和上下文窗口中较小的值预警。','Uses the smaller of the auto-compact limit and context window.')),
      line(studioLabel,segments(studioLabel,[
        ['studio',text('看板','Studio')],['centered',text('居中','Centered')],['native',text('原生','Native')]],
        config.homeLayout,homeLayout=>patchConfig({homeLayout,homeStudio:homeLayout==='studio'}))),
      note(config.homeLayout==='studio' ? text('显示本地用量、热力图与配额。','Show local usage, activity and quotas.') :
        config.homeLayout==='centered' ? text('居中显示输入区，保留光晕和字符波纹。','Center the composer and keep home effects.') :
        text('使用 Codex 首页布局，暂停首页光晕和字符波纹。','Use the Codex layout and pause home effects.')),
      line(bubble,segments(bubble,[['prism',text('棱镜','Prism')],['aura',text('柔雾','Mist')],['classic',text('经典','Classic')]],config.bubbleStyle,v=>patchConfig({bubbleStyle:v}))),
      line(corner,segments(corner,[['sharp',text('利落','Crisp')],['balanced',text('均衡','Balanced')],['soft',text('圆润','Soft')]],config.cornerStyle,v=>patchConfig({cornerStyle:v})))),
    card(line(glow,toggle(glow,config.ambientGlow,v=>patchConfig({ambientGlow:v}),
      text('显示输入框附近的柔和光晕。字符波纹可单独设置。','Show a soft glow near the input box. Character ripples have a separate setting.'))),slider(text('光效强度','Intensity'),'intensity',100),
      mode()==='dark' && line(text('暗色光晕','Dark aura'),segments(text('暗色光晕','Dark aura'),[['subtle',text('微光','Subtle')],['balanced',text('均衡','Balanced')],['vivid',text('鲜明','Vivid')]],config.darkAura,v=>patchConfig({darkAura:v}))),
      mode()==='dark' && palette()==='obsidian' && config.accent==='follow' && line(text('极光光谱','Aura style'),segments(text('极光光谱','Aura style'),[['prism',text('棱镜','Prism')],['neon',text('霓虹','Neon')]],config.darkAuraStyle,v=>patchConfig({darkAuraStyle:v}))),
      line(text('字符波纹','Character ripples'),segments(text('字符波纹','Character ripples'),[['off',text('关闭','Off')],['home',text('新对话','New chat')],['all',text('全部','All')]],config.ripple,v=>patchConfig({ripple:v}))),
      note(config.performanceMode ? text('要显示字符波纹，请先关闭「动效 → Prism 轻量模式」。','Turn off Lightweight Prism in Motion to show character ripples.') :
        !config.intensity ? text('光效强度为 0，调高后才能看到字符波纹。','Raise intensity above zero to see character ripples.') :
        !moving() ? text('当前只显示静态字符。启用「顺滑」或「灵动」并允许系统动画后，字符才会动。','For moving characters, select Smooth or Ultra and allow system animations.') :
        text('背景字符会跟随鼠标变化。选「全部」也会在已有对话中显示。','Show characters that react to the pointer. New chat shows them before the first message. All also shows them in existing chats.'))),
    nativeExportCard(ui),
    line(nativeLabel,toggle(nativeLabel,native,on=>patchConfig(on ? {themeMode:'auto',darkPalette:'host',lightPreset:'host'} : {darkPalette:'obsidian',lightPreset:'crystal'}),
      text('使用 Codex 自带的深浅配色，保留 Prism 的其他效果。','Use the built-in Codex palette and keep other Prism effects.'))),
  ];
}
