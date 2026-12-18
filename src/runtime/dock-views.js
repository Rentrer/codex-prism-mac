/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
const isMacPlatform = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const paths = {
  appearance:'M12 3a9 9 0 1 0 0 18c1.7 0 2.1-1.4 1.3-2.6-1.1-1.7.1-3.5 2.2-3.5H18a3 3 0 0 0 3-3C21 7 17 3 12 3ZM7.4 11h.1m2.4-3.8h.1m4.2.1h.1m2.8 3.2h.1',
  wallpaper:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 16l5-5 5 5 3-3 5 5M14.5 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z',
  motion:'M2 13h4l3.5-9 5 16 3.5-10 2 3h2',
  mascot:'M4 13V4l5 3h6l5-3v9c0 4-3 7-8 7s-8-3-8-7Zm5-1v1m6-1v1m-4 3h2',
  system:'m9 4 1-2h4l1 2 2 1 2.4-.1 2 3.6L20 11v2l1.4 2.5-2 3.6L17 19l-2 1-1 2h-4l-1-2-2-1-2.4.1-2-3.6L4 13v-2L2.6 8.5l2-3.6L7 5l2-1Zm-.5 8a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0Z',
  close:'M6 6l12 12m0-12L6 18', pin:'M8 3h8l-1 7 3 3v2H6v-2l3-3-1-7Zm4 12v6', check:'m5 12 4.2 4.2L19 6.5',
  add:'M12 4v16M4 12h16', heart:'M20 5c-2.5-2.5-6.2-1.6-8 1-1.8-2.6-5.5-3.5-8-1-5.4 5.4 1 10 8 16 7-6 13.4-10.6 8-16Z',
  star:'m12 2.5 3 6.1 6.8 1-4.9 4.7 1.2 6.7-6.1-3.2L5.9 21l1.2-6.7-4.9-4.7 6.8-1Z',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',
  upload:'M5 15v4q0 1 1 1h12q1 0 1-1v-4M12 16V4m-5 5 5-5 5 5',
  undo:'M4 10h10a6 6 0 0 1 0 12M9 5 4 10l5 5', play:'M7 4v16l13-8Z', arrow:'m9 6 6 6-6 6',
  moon:'M20 14A8 8 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z',
  sun:'M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  eye:'M2 12q10-15 20 0-10 15-20 0ZM9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z',
  hide:'m3 3 18 18M6 7q-2 2-4 5 6 9 13 6m3-2q2-1 4-4-5-8-12-7M9 10q-2 6 5 5',
  reload:'M4 11a8 8 0 1 1 2 7M4 4v7h7', keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Zm3 4h.1m3 0h.1m3 0h.1m3 0h.1M7 12h.1m3 0h.1m3 0h.1m3 0h.1M9 15h6',
};
function el(tag, cls, ...content) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  for (const item of content) if (item != null && item !== false) node.append(item);
  return node;
}
function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns,'svg');
  const attr = (item,obj) => Object.entries(obj).forEach(([k,v])=>item.setAttribute(k,v));
  attr(svg,{ width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true });
  const path = doc.createElementNS(ns,'path');
  attr(path,{ d: paths[name] });
  svg.append(path);
  return svg;
}
const mark = () => el('span','prism-logo',el('i'),el('i'),el('i'));
function button(cls,label,run,...content) {
  const node = el('button',cls,...(content.length ? content : [label]));
  node.type = 'button';
  node.setAttribute('aria-label',label);
  node.dataset.focus = label;
  node.onclick = run;
  return node;
}
function action(name,label,run) {
  const node = button('icon-button',label,run,icon(name,16));
  node.title = label;
  return node;
}
const pressed = (b,on) => { setAttr(b,'aria-pressed',!!on);return b; };
const note = label => el('p','hint',label);
const line = (label,control) => el('div','setting',el('span','setting-label',label),control);
const card = (...items) => el('section','dock-group',...items);
const heading = (label,end) => el('div','section-head',el('h3','',label),end);
function toggle(label,on,run,help='') {
  const b = button('switch',label,()=>run(!on),el('span'));
  b.setAttribute('role','switch');
  if(help){b.title=help;b.setAttribute('aria-description',help);}
  setAttr(b,'aria-checked',!!on);
  return b;
}
function prismSwitch(label) {
  return toggle(label,config.enabled,v=>patchConfig({enabled:v}),
    text('总开关。关闭后恢复 Codex 原界面，保留你的 Prism 设置。','Turn off Prism to restore the native interface and keep your preferences.'));
}
function segments(label,pairs,current,pick,cls='') {
  const bar = el('div','segments '+cls);
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label',label);
  for (const [value,title] of pairs) {
    const b = pressed(button('segment',title,()=>pick(value)),current === value);
    b.dataset.focus=label+'/'+value;
    bar.append(b);
  }
  return bar;
}
function slider(title,key,max,group='',unit='%') {
  const value = group ? config[group][key] : config[key];
  const control = el('input','slider');
  const output = el('output','metric');
  Object.assign(control,{type:'range', min:'0',max:String(max),value});
  control.setAttribute('aria-label',title);
  control.dataset.focus=key;
  const update = () => {
    control.style.setProperty('--amount', (+control.value / max * 100)+'%');
    output.textContent = control.value + unit;
  };
  update();
  const change = save => {
    update();
    const patch = { [key]: +control.value };
    patchConfig(group ? { [group]:patch } : patch,save);
  };
  control.oninput = () => change(false);
  control.onchange = () => change(true);
  return el('label','range-row',el('span','',title),control,output);
}
const tabInfo = () => [
  ['appearance',text('外观','Look')],['wallpaper',text('壁纸','Gallery')],
  ['motion',text('动效','Motion')],['mascot',text('伙伴','Pets')],['system',text('系统','System')],
];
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
function wallpaperView(ui) {
  const wp = config.wallpaper;
  const update = obj => patchConfig({wallpaper:obj});
  const active = wp.scene || wp.file;
  const names = [
    text('极光湾','Aurora'),text('晚霞','Afterglow'),text('月海','Moonrise'),
    text('雾岚','Haze'),text('暖沙','Dunes'),text('碧湖','Lagoon'),
  ];
  const items = [
    {key:catalogs.spectrum.file,name:text('极光流光','Prism Spectrum'),media:catalogs.spectrum,featured:true},
    ...catalogs.scenes.map((key,i)=>({key,name:names[i],scene:true})),
    ...wp.library.map(m=>({key:m.file,name:m.name,media:m})),
  ];
  const filters = [['all',text('精选','Scenes')],['local',text('本地','Local')],['favorites',text('收藏','Saved')],['recent',text('最近','Recent')]];
  const tabs = segments(text('图库','Gallery'),filters,ui.filter,v=>{ui.filter=v;ui.refresh();},'wide');
  const list = ui.filter==='all' ? items.filter(x=>x.scene || x.featured) : ui.filter==='local' ? items.filter(x=>x.media && !x.featured)
    : wp[ui.filter].map(key=>items.find(x=>x.key===key)).filter(Boolean);
  const tiles = el('div','scene-grid');
  for (const {key,scene,name,media,featured} of list) {
    const selected = key === active && wp.enabled;
    const fav = wp.favorites.includes(key);
    const thumb = featured ? catalogs.videoPreview : scene ? sceneImage(key)
      : thumbs[key] || (!media.mime.startsWith('video/') && paper.getPreviewUrl(key));
    const tile = el('div',featured ? 'scene-tile featured-video' : 'scene-tile');
    const apply = () => {
      if (selected) {
        update({enabled:false});
        return;
      }
      const recent = [key,...wp.recent.filter(x=>x!==key)].slice(0,12);
      if (media && !paper.getPreviewUrl(key)) ui.loading();
      patchConfig({enabled:true,wallpaper:{enabled:true,scene:scene?key:'',recent,
        ...(media && {...media,kind:media.mime.startsWith('video/')?'video':'image'})}});
    };
    const preview = thumb ? el('img','') : icon(media?.mime.startsWith('video/')?'play':'wallpaper',22);
    if (thumb) {preview.src=thumb; preview.alt='';}
    const pick = pressed(button('preview',name,apply,preview,
      el('span','scene-name',name),selected && el('span','checked',icon('check',13))),selected);
    const toggleHint = selected ? text(' · 再次点击取消',' · Click again to turn off') : '';
    if (featured) {
      pick.append(el('span','scene-video-label',icon('play',12),text('视频','Video'),' · 0:12'));
      pick.title=name+' · 1080p60'+toggleHint;
      pick.setAttribute('aria-description',text('演示同款视频壁纸，12 秒循环','Video wallpaper from the demo, 12-second loop'));
    } else pick.title=name+toggleHint;
    const like = pressed(action('heart',(fav?text('取消收藏 ','Unsave '):text('收藏 ','Save '))+name,
      ()=> update({favorites:fav?wp.favorites.filter(f=>f!==key):[key,...wp.favorites]})),fav);
    tile.append(pick,like);
    if (media && !featured && ui.filter==='local') tile.append(action('close',text('移除 ','Remove ')+name,()=>
      ui.ask(text('从图库移除这张壁纸？','Remove from library?'),text('移除','Remove'),()=>sendHost({type:'wallpaperClear',file:key}))));
    tiles.append(tile);
  }
  const title = text('壁纸','Wallpaper');
  const power = toggle(title,wp.enabled,v=>update({enabled:v}),
    text('显示所选图片或视频。关闭后仍会保留选择。','Show the selected wallpaper. Turning it off keeps your selection.'));
  power.disabled = !active;
  const uploadLabel = text('导入图片或视频','Import image or video');
  const upload = button('upload',uploadLabel,ui.pick,icon('upload',16),uploadLabel);
  upload.disabled = ui.busy;
  const empty = ui.filter==='local' ? text('可导入 25 MB 内的图片或 50 MB 内的视频。','Images up to 25 MB or videos up to 50 MB.') :
    ui.filter==='favorites' ? text('点击缩略图上的心形即可收藏。','Select a heart to save a wallpaper.') : text('用过的壁纸会出现在这里。','Recently used wallpapers appear here.');
  const fit=text('填充方式','Fit'),pos=text('对齐','Align'),pause=text('失焦时暂停视频','Pause video on blur');
  return [
    el('section','themes',heading(text('壁纸画廊','Wallpapers'),power),tabs,list.length?tiles:note(empty),upload),
    card(heading(text('光学调节','Optics')),
      ...[['dim',text('底色遮罩','Tint'),90],['blur',text('景深模糊','Blur'),24],['panelAlpha',text('面板浓度','Panels'),100],['bubbleAlpha',text('气泡浓度','Bubbles'),100],['convOverlay',text('对话蒙版','Chat mask'),85]].map(([key,label,max])=>slider(label,key,max,'wallpaper',key==='blur'?'px':'%'))),
    card(line(fit,segments(fit,[['cover',text('铺满','Cover')],['contain',text('完整','Contain')]],wp.fit,v=>update({fit:v}))),
      segments(pos,[['left','←'],['top','↑'],['center',text('居中','Center')],['bottom','↓'],['right','→']],wp.position,v=>update({position:v}),'wide'),
      line(pause,toggle(pause,wp.pauseOnBlur,v=>update({pauseOnBlur:v}),
        text('切换到其他窗口时暂停视频壁纸，保留当前帧。不影响字符波纹。','Pause video wallpaper on the current frame when switching windows. Character ripples are controlled separately.')))),
  ];
}
function motionView(ui) {
  function option(key,label,hint) {
    const control=toggle(label,config[key],v=>patchConfig({[key]:v}),hint);
    control.dataset.setting=key;
    return el('div','cp-motion-option',el('div','',el('strong','',label),note(hint)),control);
  }
  const previews=el('div','tricks task-previews');
  for(const [kind,name] of [
    ['thinking',text('思考','Think')],['searching',text('搜索','Search')],['reading',text('阅读','Read')],
    ['editing',text('写代码','Code')],['running',text('运行','Run')],['testing',text('测试','Test')],
    ['approval',text('待确认','Approval')],['generating',text('写回复','Reply')],['working',text('处理中','Work')],
  ]) {
    const b=button('chip',name,()=>{
      if(!effects.preview(kind))ui.toast(text('打开对话后即可预览','Open a conversation to preview'));
    },icon('play',12),name);
    b.dataset.activity=kind;
    b.disabled=!config.enabled || !(config.taskIsland || (moving() && (config.taskFlow || (config.petWorkbench && config.mascot.enabled))));
    previews.append(b);
  }
  const light=text('Prism 轻量模式','Lightweight Prism'), reduce=text('简化 Codex 动效','Reduce Codex motion');
  const caretTitle=text('平滑光标','Smooth caret'),liga=text('代码连字','Code ligatures');
  function font(key,label,sample) {
    const preview = el('p','font-sample',sample);
    if (config[key]!=='default') preview.style.fontFamily=config[key];
    else if (key==='codeFont') preview.style.fontFamily='var(--font-mono)';
    const input = el('input','font-input');
    input.placeholder=text('输入本机字体名称','Local font name');
    input.value=config[key]==='default'?'':config[key];
    input.dataset.focus=key;
    input.setAttribute('aria-label',label);
    input.maxLength=80;
    input.onkeydown = e => { if (e.key==='Enter') input.blur(); };
    input.onchange = () => patchConfig({[key]:input.value.replace(/[\u0000-\u001f\u007f;"'<>\\]/g,'').trim()||'default'});
    const choices = key==='codeFont'
      ? (isMacPlatform ? ['SF Mono','JetBrains Mono','Menlo'] : ['Cascadia Code','Consolas','JetBrains Mono'])
      : (isMacPlatform ? ['SF Pro Text','PingFang SC','Inter'] : ['Segoe UI Variable Text','Microsoft YaHei UI','Inter']);
    return card(heading(label),preview,input,el('div','wrap',...['default',...choices].map(val=>pressed(
      button('chip',val==='default'?text('默认','Default'):val,()=>patchConfig({[key]:val})),config[key]===val))));
  }
  const presets=catalogs.performancePresets;
  const keys=Object.keys(presets.balanced);
  const current=Object.keys(presets).find(id=>keys.every(k=>config[k]===presets[id][k]));
  const chooser=segments(text('性能档位','Performance preset'),[
    ['light',text('轻量','Light')],['balanced',text('均衡','Balanced')],['full',text('完整','Full')],
  ],current,id=>{
    const performanceRestore=config.performanceRestore || Object.fromEntries(keys.map(k=>[k,config[k]]));
    patchConfig({...presets[id],performanceRestore});
  },'wide');
  chooser.dataset.performancePresets='1';
  const restore=config.performanceRestore && button('segment',text('恢复原设置','Restore previous'),()=>
    patchConfig({...config.performanceRestore,performanceRestore:null}));
  if(restore) restore.dataset.performanceRestore='1';
  return [
    card(heading(text('性能档位','Performance preset'),restore),chooser,
      note(text('切换档位会调整动效和节能选项，可恢复到首次切换前的设置。','Changes motion and power options. Restore returns to your settings before the first switch.'))),
    card(heading(text('动效强度','Motion')),
      segments('motion',[['off',text('关闭','Off')],['reduced',text('轻微','Minimal')],['smooth',text('顺滑','Smooth')],['ultra',text('灵动','Ultra')]],config.motionLevel,v=>patchConfig({motionLevel:v}),'wide'),
      line(caretTitle,toggle(caretTitle,config.smoothCaret,v=>patchConfig({smoothCaret:v}),
        text('打字时光标会平滑移动。需要选择顺滑或灵动。','Animate the caret as you type. Requires Smooth or Ultra.'))),
      !moving() && note(text('轻微、关闭或系统减少动态效果时，使用原生光标。','Minimal, Off and reduced motion use the native caret.'))),
    card(heading(text('任务反馈','Task feedback'),icon('motion',16)),
      option('taskFlow',text('任务流光','Task glow'),
        text('任务开始或完成时，输入框边缘会闪过一道光。','A light runs around the input box when a task starts or finishes.')),
      option('effortGlow',text('流光跟随推理强度','Glow by reasoning effort'),
        text('任务流光开启时，起始颜色随推理强度变化，完成时仍为绿色。','With task glow on, the start color follows reasoning effort. Completion stays green.')),
      option('taskIsland',text('顶部任务进度','Task progress at the top'),
        text('显示当前步骤和用时，切换对话或窗口可续计。文件数和测试结果由 Codex 提供。','Show the current step and keep time across chats and windows. File counts and test results come from Codex.')),
      option('petWorkbench',text('桌宠工作台','Pet workbench'),
        text('领队跟随任务阶段换道具，其他伙伴分工协作。','The leader shows the current step while teammates help.')),
      !config.mascot.enabled && note(text('在「伙伴」中打开桌宠即可看到工作台。','Enable a companion in Pets to see its desk.')),
      previews,note(text('只在本机预览，不会执行命令或发送消息。','Local previews never run commands or send messages.'))),
    card(heading(text('渲染性能','Rendering'),icon('system',16)),
      option('adaptiveFps',text('自适应帧率','Adaptive frame rate'),
        text('卡顿时降低光效帧率。滚动或快速划过左栏时，桌宠会短暂停住。','Slow down lighting effects under load. Pets briefly hold still during scrolls and fast sidebar sweeps.')),
      option('highRefresh',text('高刷新率适配','High refresh rate'),
        text('让边光和玻璃高光更紧跟鼠标。视频壁纸仍按自身帧率播放。','Make edge and glass highlights follow the pointer more closely. Video frame rate is unchanged.')),
      option('longChat',text('长对话优化','Long conversations'),
        text('对话达到 24 轮后，只给屏幕附近和最新一轮的消息绘制气泡特效。','From 24 turns on, draw bubble effects only near the screen and on the latest turn.')),
      option('deepSleep',text('最小化时深度休眠','Free effects when hidden'),
        text('窗口隐藏或最小化后，暂停视频并释放光效和桌宠占用的显存。返回时自动恢复。','Pause video and free graphics memory for lighting and pets while hidden or minimized. Restore them when visible.'))),
    card(heading(text('智能节能','Smart power saving'),icon('motion',16)),
      option('onDemand',text('空闲时暂停装饰','Pause idle effects'),
        text('约 5 秒没有操作时，光晕和闲置桌宠会定格。新对话的字符波纹仍会缓慢变化。','After about 5 seconds of inactivity, pause the glow and idle pets. New chat ripples keep moving slowly.')),
      option('smartVideo',text('阅读时降低视频帧率','Lower video FPS when idle'),
        text('静置时极光流光降至 30 帧，导入视频也会尝试降帧。播放速度不变。','When idle, Spectrum drops from 60 to 30 fps. Prism also tries to limit high-FPS imports. Playback speed stays the same.')),
      option('freezeOnScroll',text('滚动时暂停视频','Pause video while scrolling'),
        text('滚动正文或左栏时定格，停稳后续播。开启自适应帧率时，快速划过左栏也会定格。','Hold the video while scrolling a chat or the sidebar. With adaptive frame rate on, fast sidebar sweeps also pause it.')),
      option('blurSaver',text('切换窗口时暂停动效','Pause effects on blur'),
        text('切到其他窗口时暂停光效、边光和桌宠，任务进度照常更新。视频壁纸由「壁纸 → 失焦时暂停视频」独立控制。','Pause lighting and pets on blur while task progress stays live. Video wallpaper is controlled independently in Gallery.')),
      option('batterySaver',text('离电自动省电','Auto eco on battery'),
        text('笔记本使用电池供电时临时暂停动效与折射，接通电源自动恢复，不修改已保存设置。','Temporarily pause motion and refraction on battery power and restore when plugged in, without changing saved settings.')),
      option('inputPriority',text('打字时暂停视频','Pause video while typing'),
        text('打字或选词结束约 0.3 秒后续播。新对话的字符波纹保持动态。','Pause video and defer glass updates during typing and IME composition. Video resumes after about 0.3 s. New chat ripples keep moving.'))),
    card(heading(text('性能','Performance')),
      line(light,toggle(light,config.performanceMode,v=>patchConfig({performanceMode:v}),
        text('保留壁纸、光标和桌宠，关闭字符波纹、动态边光和玻璃折射。','Keep wallpaper, the caret and pets. Turn off character ripples, moving edges and refraction.'))),
      note(text('关闭字符波纹、动态边光和玻璃折射。保留壁纸、静态光晕、光标和桌宠。','Turn off character ripples, moving edges and refraction. Keep wallpaper, a static glow, the caret and pets.')),
      line(reduce,toggle(reduce,config.reduceCodexMotion,v=>patchConfig({reduceCodexMotion:v}),
        text('缩短 Codex 界面过渡，保留进度提示和 Prism 特效。','Shorten Codex transitions and keep progress indicators and Prism effects.'))),
      note(text('减少左栏、对话和菜单的过渡动画。保留进度提示和 Prism 字符波纹。','Reduce sidebar, chat and menu transitions. Keep progress indicators and Prism ripples.'))),
    font('uiFont',text('界面字体','Interface font'),text('光线穿过棱镜 Aa 0123','Light through glass Aa 0123')),
    font('codeFont',text('代码字体','Code font'),'const hue = x => x * 360'),
    line(liga,toggle(liga,config.codeLigatures,v=>patchConfig({codeLigatures:v}),
      text('支持连字的字体会把 !=、=> 等符号组合显示，复制的代码不变。','Supported fonts join symbols such as != and =>. Copied code stays the same.'))),
  ];
}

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
function mascotView(ui) {
  const pet = config.mascot, update = obj => patchConfig({mascot:obj});
  const title = text('像素伙伴','Pixel companions');
  const names={cat:text('紫猫','Cat'),clawd:'Clawd',dragon:text('小龙','Dragon'),whale:text('蓝鲸','Whale')};
  const members=petLineup(pet), all=Object.keys(names);
  const custom=text('自由编队','Custom team');
  const winter=text('全员冬装','Winter wardrobe');
  const snow=text('冬日雪景','Winter snow');
  const roster=el('div','roster pet-gallery');
  const outfitRow=el('div','outfit-picks');
  const pick=(kind)=>{
    const lineup=members.includes(kind)?members.filter(k=>k!==kind):[...members,kind];
    if(!lineup.length)return ui.toast(text('至少保留一只伙伴','Keep at least one companion'));
    update({lineup});
  };
  for(const [kind,label] of Object.entries(names)){
    const canvas=el('canvas','portrait');
    canvas.width=104;canvas.height=80;
    canvas.setAttribute('aria-hidden','true');
    const wears=pet.winterPets.includes(kind);
    mascotRig.mascotArt.drawMainActor(canvas.getContext('2d'),kind,'idle',0,5,7,4,{winter:pet.winter && wears,reduced:true});
    const index=members.indexOf(kind);
    const active=pet.customTeam ? index>=0 : pet.species===kind;
    const choose=()=>pet.customTeam?pick(kind):patchConfig({enabled:true,mascot:{species:kind,enabled:true,hiddenByPreset:false}});
    const badge=el('span','pet-index',pet.customTeam && index>=0 ? String(index+1) : icon('check',11));
    badge.setAttribute('aria-hidden','true');
    const tile=pressed(button('portrait-button',label,choose,active && badge,canvas,label),active);
    tile.dataset.species=kind;
    roster.append(tile);
    if(pet.winter){
      const dress=pressed(button('chip',label+text('冬装',' outfit'),()=>{
        const winterPets=wears?pet.winterPets.filter(k=>k!==kind):[...pet.winterPets,kind];
        update({winterPets,winter:!!winterPets.length});
      },wears && icon('check',12),label),wears);
      outfitRow.append(dress);
    }
  }
  function orderRow(){
    const row=el('div','team-slots');
    let dragged=-1;
    const move=(from,to)=>{
      if(from<0 || to<0 || from>=members.length || to>=members.length || from===to)return;
      const lineup=[...members];
      lineup.splice(to,0,...lineup.splice(from,1));
      update({lineup});
    };
    members.forEach((kind,i)=>{
      const btn=button('team-slot',text('设为领队 · ','Lead with ')+names[kind],()=>move(i,0),
        el('span','team-dot'),names[kind]);
      btn.dataset.species=kind;
      btn.title=i?text('移到首位','Move to front'):text('领队 · 负责任务反馈','Leader · Handles tasks');
      btn.draggable=members.length>1;
      btn.onkeydown=e=>{
        if(e.key==='ArrowLeft' || e.key==='ArrowRight'){
          e.preventDefault();
          move(i,i+(e.key==='ArrowLeft'?-1:1));
        }
      };
      btn.ondragstart=e=>{dragged=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-codex-prism-pet',kind);e.stopPropagation();};
      btn.ondragover=e=>{
        if(dragged<0)return;
        e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
        btn.classList.add('drop');
      };
      btn.ondragleave=()=>btn.classList.remove('drop');
      btn.ondragend=()=>{dragged=-1;row.querySelectorAll('.drop').forEach(n=>n.classList.remove('drop'));};
      btn.ondrop=e=>{
        if(dragged<0)return;
        e.preventDefault();e.stopPropagation();btn.classList.remove('drop');
        move(dragged,i);dragged=-1;
      };
      row.append(btn);
    });
    return row;
  }
  const modeTitle=text('出场阵容','Group'),sizeTitle=text('尺寸','Size'),tiny=text('迷你蟹','Mini crabs');
  const sleep=text('空闲时打盹','Nap when idle');
  const team=card(line(custom,toggle(custom,pet.customTeam,v=>update({customTeam:v,
      lineup:pet.lineup.length?pet.lineup:members}),
      text('自由挑选 1 到 4 只出场伙伴，并拖动调整领队顺序。','Choose 1 to 4 companions and reorder who leads tasks.'))),
    pet.customTeam ? heading(text('出场顺序','Team order'),el('span','metric',members.length+' / 4')) :
      line(modeTitle,segments(modeTitle,[['solo',text('单只','Solo')],['pair',text('双宠','Pair')],['quad',text('全员','All')]],pet.group,v=>update({group:v}))),
    pet.customTeam && orderRow(),
    pet.customTeam && note(text('点头像增减成员，拖动名字排序。点名字设为领队。','Tap a portrait to add or remove. Drag names or use arrow keys to sort. Click a name to lead.')));
  const wardrobe=card(
    line(winter,toggle(winter,pet.winter,v=>update({winter:v,winterPets:pet.winterPets.length?pet.winterPets:all}),
      text('为选中的桌宠穿上冬装。冬日雪景可单独开启。','Dress selected pets for winter. Winter snow is independent.'))),
    pet.winter && outfitRow,
    line(snow,toggle(snow,pet.snow,v=>update({snow:v}),
      text('在输入框上方显示柔和积雪，打字或轻拂时会飘落雪雾，无需开启冬装。','Show soft snowdrift and snowfall above the input box, with or without winter outfits.'))),
    note(text('输入框顶部的柔和积雪与飘雪，打字、发送或轻拂时会抖落雪雾与雪粒。','Soft snowdrift and snowfall along the input edge, shedding snowy mist and dust as you type, send or brush.')));
  wardrobe.classList.toggle('winter-wardrobe',pet.winter);
  function worldChoices(key,attr,choices) {
    return el('div','tricks',...choices.map(([value,zh,en])=>{
      const label=text(zh,en);
      const choice=pressed(button('chip',label,()=>update({[key]:value}),label),pet[key]===value);
      choice.dataset[attr]=value;
      return choice;
    }));
  }
  const world=card(heading(text('伙伴小世界','Little world')),
    worldChoices('season','seasonChoice',[
      ['auto','四季自动','Auto'],['spring','春樱','Spring'],['summer','盛夏','Summer'],
      ['autumn','金秋','Autumn'],['winter','冬雪','Winter'],['off','关闭','Off'],
    ]),
    pet.season!=='off' && worldChoices('daypart','periodChoice',[
      ['auto','跟随时间','Local time'],['dawn','清晨','Dawn'],['morning','上午','Morning'],
      ['noon','正午','Noon'],['afternoon','午后','Afternoon'],['dusk','黄昏','Dusk'],['night','夜晚','Night'],
    ]),
    note(text('按本地时间和北半球季节换景，也可以固定喜欢的时刻。冬装和飘雪独立设置。',
      'Follow local time and northern seasons, or pin a favorite scene. Outfits and snowfall stay independent.')));
  const taskLabel=text('任务联动','Task reactions');
  const taskButtons=el('div','tricks task-previews');
  for(const [phase,label] of [['working',text('敲键盘','Typing')],['done',text('庆祝','Cheer')],['error',text('抱头','Oops')]]) {
    const preview=button('chip',label,()=>{
      if (!mascot.previewTask(phase)) ui.toast(text('请先打开带输入框的对话','Open a conversation to preview'));
    },icon('play',12),label);
    preview.dataset.previewTask=phase;
    preview.disabled=!config.enabled || !pet.enabled || !moving() || !pet.taskReactions;
    taskButtons.append(preview);
  }
  const actions = el('div','tricks');
  for (const [k,l] of [['poke',text('摸摸','Pet')],['feedDonut',text('甜甜圈','Donut')],['feedCoffee',text('咖啡','Coffee')],
      ['stack',text('叠叠乐','Stack')],['toss',text('抛高高','Toss')],['theater',text('小剧场','Duet')],
      ['slash',text('做计划','Plan')],['switch',text('换班','Switch')],['doze',text('打个盹','Nap')]]) {
    const play=button('chip',l,()=>{
      if(!mascot.play(k)) ui.toast(text('请先打开带输入框的对话','Open a conversation to play'));
    },icon('play',12),l);
    play.disabled=!config.enabled || !pet.enabled || !moving() || (members.length<2 && ['stack','theater','switch'].includes(k));
    actions.append(play);
  }
  const habitats=text('昼夜自动,台灯,灯笼,蜡烛,篝火,水晶,星光瓶,仙人掌,沙漏,咖啡,书堆,黑胶',
    'Auto,Lamp,Lantern,Candle,Campfire,Crystal,Star jar,Cactus,Sandglass,Coffee,Books,Vinyl').split(',');
  return [
    el('section','themes',heading(title,toggle(title,pet.enabled,v=>update({enabled:v,hiddenByPreset:false}),
      text('在输入框上方显示选中的像素桌宠。','Show your selected pixel companions above the input box.'))),roster),
    team,world,wardrobe,
    card(line(sizeTitle,segments(sizeTitle,[['sm',text('小巧','Small')],['md',text('标准','Regular')]],pet.size,v=>update({size:v}))),
      line(tiny,toggle(tiny,pet.minis,v=>update({minis:v}),
        text('在主力桌宠旁显示小螃蟹。','Add small crabs beside the main companions.'))),
      line(sleep,toggle(sleep,pet.sleepOnIdle,v=>update({sleepOnIdle:v}),
        text('长时间没有操作时，桌宠会摆出睡觉的姿势。','Let pets take a nap after a long period of inactivity.')))),
    card(heading(taskLabel,toggle(taskLabel,pet.taskReactions,v=>update({taskReactions:v}),
      text('让桌宠在发送、完成、出错和停止时做出动作。','Let pets react to sending, completion, errors and stops.'))),
      taskButtons,note(text('点击预览动作。手动停止时，伙伴会点头收工。','Preview a reaction. Stopping a reply gets a nod.'))),
    card(heading(text('互动','Play')),actions,
      note(!moving()?text('顺滑或灵动模式下可以互动。','Select Smooth or Ultra to play.'):text('拖动伙伴可以换位置，长按可以抚摸。','Drag a companion to move it. Hold to pet it.'))),
    card(heading(text('桌面摆件','Desk ornaments')),
      el('div','tricks',...catalogs.habitats.map((key,i)=>pressed(button('chip',habitats[i],()=>update({habitat:key})),pet.habitat===key)))),
    card(bondPanel(ui)),
  ];
}
function supportCard(ui) {
  const repo = 'https://github.com/Rentrer/codex-prism-mac';
  const codexUpstream = 'https://github.com/XiGuaOhh/codex-prism';
  const prismUpstream = 'https://github.com/RMvdesi/obsidian-prism';
  const star = el('a','chip project-star',icon('star',15),'GitHub Star');
  Object.assign(star, { href:repo, target:'_blank', rel:'noopener noreferrer', title:repo });
  star.dataset.focus='project-star';
  const codexLink = el('a','chip project-star',icon('star',15),text('致谢 Codex Prism','Codex Prism'));
  Object.assign(codexLink, { href:codexUpstream, target:'_blank', rel:'noopener noreferrer', title:codexUpstream });
  const prismLink = el('a','chip project-star',icon('star',15),text('致谢 Obsidian Prism','Obsidian Prism'));
  Object.assign(prismLink, { href:prismUpstream, target:'_blank', rel:'noopener noreferrer', title:prismUpstream });
  const copy = action('copy',text('复制仓库链接','Copy repository link'),async()=>{
    try {
      await navigator.clipboard.writeText(repo);
      ui.toast(text('已复制仓库链接','Repository link copied'));
    } catch {
      address.hidden=false;
    }
  });
  const address = el('code','source',repo);
  address.hidden=true;
  const actions = el('div','project-actions',star,codexLink,prismLink);
  const group = card(heading(text('支持与致谢','Support & credits'),copy),actions,address);
  return group;
}
function updateCard(ui) {
  const {
    phase,
    current,
    available,
    published,
    installKind,
    releaseUrl,
    upgradeCommand,
  } = ui.update;
  const busy = ['checking', 'updating', 'verifying', 'restarting'].includes(phase);
  const canAutoUpgrade = installKind === 'homebrew' || installKind === 'git';
  const viaLabel = installKind === 'homebrew'
    ? text('Homebrew 自动升级并热重启', 'Homebrew upgrade + auto reload')
    : text('Git 拉取并热重启', 'Git pull + auto reload');
  const messages = {
    idle: [
      '手动检查 GitHub 正式版，前后端将统一升级至同一版本。',
      'Manually check GitHub releases. Frontend and daemon stay on one unified version.',
    ],
    checking: ['正在检查 GitHub 正式版…', 'Checking GitHub for releases…'],
    current: published && published !== current
      ? [
          '本机版本（v' + current + '）高于 GitHub 正式版 v' + published + '，无需更新。',
          'Your local build (v' + current + ') is newer than release v' + published + '.',
        ]
      : ['已是最新版本。', 'You are up to date.'],
    available: canAutoUpgrade
      ? [
          '发现新版本 v' + available + '，支持一键统一升级（' + viaLabel + '），设置与壁纸将完整保留。',
          'v' + available + ' is available. One-click unified upgrade (' + viaLabel + ') preserves all settings and wallpapers.',
        ]
      : [
          '发现新版本 v' + available + '。下载新版解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装即可，壁纸与设置自动保留。',
          'v' + available + ' is available. Download the archive and run Codex-Prism-Manager.command [1] to upgrade in place; settings and wallpapers stay intact.',
        ],
    updating: [
      '正在升级到 v' + (available || '') + '，请稍候（完成后将自动热重启，无需重开 Codex）…',
      'Upgrading to v' + (available || '') + '… Daemon will auto-reload without restarting Codex.',
    ],
    verifying: ['正在校验磁盘版本和界面代码…','Verifying the installed version and UI…'],
    ready: ['新版后台已就绪。','The new daemon is ready.'],
    restarting: [
      '版本校验通过，正在等待新版后台接管…',
      'Version verified. Waiting for the new daemon…',
    ],
    manual: [
      '当前为独立压缩包安装，请打开发布页下载新版，解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装（无需先卸载旧版）。',
      'Archive installation detected. Download the latest release and run Codex-Prism-Manager.command [1] to upgrade in place.',
    ],
    dirty: [
      '检测到当前 Git 仓库有未提交的本地修改，为保护你的改动未自动拉取。请先提交或暂存后再试。',
      'Uncommitted local Git changes detected. Commit or stash them before auto-upgrading.',
    ],
    unpublished: ['暂未找到正式发布的版本。', 'No published release found yet.'],
    incompatible: ['线上版本格式暂不兼容，请前往发布页查看说明。', 'Release format is incompatible. Check the releases page.'],
    network: ['无法连接 GitHub，请检查网络后重试。', 'Cannot reach GitHub. Check your connection and try again.'],
    timeout: ['连接或升级超时，请核对本地版本后重试。', 'Connection or upgrade timed out. Check the installed version before retrying.'],
    denied: ['GitHub 拒绝访问，请检查网络或稍后重试。', 'GitHub denied access. Check your connection and try again.'],
    rate: ['GitHub 暂时限制了请求，请稍后重试。', 'GitHub request limit reached. Try again later.'],
    expired: ['版本信息已过期，请重新检查更新。', 'The update check expired. Please check again.'],
    failed: [
      '无法确认升级完成，请核对本地版本和后台状态后重试。',
      'Auto-upgrade did not finish. Copy the command to run in Terminal or open the releases page.',
    ],
    offline: ['守护进程未响应，请检查 Prism 是否正在运行。', 'No response from the Prism daemon.'],
  };

  const detail = note(text(...(messages[phase] || messages.idle)));
  detail.setAttribute('role', 'status');
  const check = button(
    'chip',
    text('检查更新', 'Check for updates'),
    (ev) => ui.requestUpdate(ev, 'check'),
    icon('reload', 14),
    text('检查更新', 'Check for updates')
  );
  check.disabled = busy;
  const actions = el('div', 'wrap update-actions', check);

  if (phase === 'available' && available && canAutoUpgrade) {
    const label = text('一键升级到 v' + available, 'Upgrade to v' + available);
    const cmdPreview = installKind === 'git' ? text('Git 快进到发布标签','Git fast-forward to the release tag') : upgradeCommand;
    const question = text(
      '确认将前后端统一升级到 v' + available + '？（将执行 ' + cmdPreview + ' 并自动热重启后台，壁纸与配置完整保留，无需重开 Codex）',
      'Upgrade both daemon and UI to v' + available + '? Runs ' + cmdPreview + ' and reloads automatically without restarting Codex.'
    );
    const upBtn = button('chip primary', label, (ev) => {
      if (ev.isTrusted) ui.ask(question, label, (event) => ui.requestUpdate(event, 'upgrade', available, current));
    });
    actions.append(upBtn);
  }

  if (upgradeCommand && ['failed', 'timeout', 'dirty'].includes(phase)) {
    const copyLabel = text('复制升级命令', 'Copy upgrade command');
    const copyBtn = button('chip', copyLabel, async () => {
      try {
        await navigator.clipboard.writeText(upgradeCommand);
        ui.toast(text('已复制升级命令，可在终端粘贴运行', 'Upgrade command copied'));
      } catch {
        ui.toast(upgradeCommand);
      }
    });
    actions.append(copyBtn);
  }

  if (releaseUrl && ['available', 'manual', 'failed', 'dirty', 'incompatible'].includes(phase)) {
    const relLink = el('a', 'chip link-chip', text('打开发布页', 'Release notes'));
    relLink.href = releaseUrl;
    relLink.target = '_blank';
    relLink.rel = 'noopener noreferrer';
    actions.append(relLink);
  }

  const badge = el('span', 'update-version', el('i'), 'v' + current);
  const group = card(heading(text('软件更新', 'Software updates'), badge), detail, actions);
  group.classList.add('update-card');
  group.dataset.phase = phase;
  return group;
}
function systemView(ui) {
  const title=text('启用 Codex Prism','Enable Codex Prism');
  const lang=text('界面语言','Language');
  return [
    card(line(title,prismSwitch(title)),
      line(lang,segments(lang,[['auto',text('自动','Auto')],['zh-CN','中文'],['en','EN']],config.language,v=>patchConfig({language:v}))),
      line(text('面板宽度','Dock width'),button('chip',config.dockWidth+' px',()=>patchConfig({dockWidth:424}),config.dockWidth+' px',icon('reload',13)))),
    updateCard(ui),
    supportCard(ui),
    card(heading(text('显示页签','Visible tabs')),...tabInfo().slice(0,-1).map(([id,label])=>line(label,toggle(label,!config.hiddenTabs.includes(id),v=>ui.hide(id,!v),
      text('在面板右侧显示这个页签。隐藏后可在这里恢复。','Show this tab on the right. You can restore hidden tabs here.')))),
      note(text('右键点击右侧页签也可以隐藏。','Right-click a tab to hide it.'))),
    card(heading(text('快捷键','Keyboard'),icon('keyboard')),
      line(text('开关面板','Toggle dock'),el('kbd','',/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent)?'⌥ + ⇧ + P':'Alt + Shift + P')),
      line(text('切换页签','Switch tab'),el('kbd','','1 – 5')),line(text('收起面板','Close'),el('kbd','','Esc'))),
    card(heading('Codex Prism (macOS)',el('span','metric','GPL-3.0')),
      note(text('非官方 macOS 移植版，基于 XiGuaOhh / Codex Prism 与 RMvdesi / Obsidian Prism。','Unofficial macOS port based on XiGuaOhh/codex-prism & RMvdesi/obsidian-prism.')),
      el('code','source','github.com/XiGuaOhh/codex-prism'),
      el('code','source','github.com/RMvdesi/obsidian-prism'),
      note('0DNANCY · AG Pulse · LLYSH-HANNARI · yiheng8023 · chimney'),
      el('code','source',VERSION)),
    button('upload',text('重置界面设置','Reset appearance'),()=>ui.ask(text('恢复初始设置？保留壁纸图库和收藏。','Restore defaults and keep the gallery?'),text('重置','Reset'),resetConfig)),
  ];
}
