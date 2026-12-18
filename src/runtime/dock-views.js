/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
const tabInfo = () => [
  ['appearance',text('外观','Look')],['wallpaper',text('壁纸','Gallery')],
  ['motion',text('动效','Motion')],['mascot',text('伙伴','Pets')],['system',text('系统','System')],
];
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
