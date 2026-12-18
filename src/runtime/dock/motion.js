/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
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
