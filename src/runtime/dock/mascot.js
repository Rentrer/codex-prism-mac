/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
function autoWeatherNote(pet, active = petWorld.weather(petWorld.resolve(Date.now(), pet.season, pet.daypart))) {
  if (pet.season === 'off') return text('开启伙伴小世界后会自动联动天气。','Enable Little World to sync atmosphere weather automatically.');
  const name = {sakura:text('樱花','Cherry blossoms'),leaves:text('落叶','Autumn leaves'),snow:text('飘雪','Snow'),rain:text('细雨','Light rain'),fireflies:text('萤火','Fireflies')}[active];
  return text(`当前联动：${name}（春樱、夏雨、秋叶、冬雪，非冬季傍晚起有萤火）。`,
    `Active: ${name} (Spring blossoms, summer rain, autumn leaves and winter snow. Fireflies from dusk except in winter).`);
}
function mascotView(ui) {
  const pet = config.mascot, update = obj => patchConfig({mascot:obj});
  const title = text('像素伙伴','Pixel companions');
  const names={cat:text('紫猫','Cat'),clawd:'Clawd',dragon:text('小龙','Dragon'),whale:text('蓝鲸','Whale')};
  const members=petLineup(pet), all=Object.keys(names);
  const custom=text('自由编队','Custom team');
  const winter=text('全员冬装','Winter wardrobe');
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
      text('为选中的桌宠穿上冬装。氛围天气可在上方小世界卡片独立设置。','Dress selected pets for winter. Atmosphere weather is configured independently above.'))),
    pet.winter && outfitRow);
  wardrobe.classList.toggle('winter-wardrobe',pet.winter);
  function worldChoices(key,attr,choices,onPick) {
    const current = key === 'weather' ? (pet.weather || (pet.snow ? 'snow' : 'off')) : pet[key];
    return el('div','tricks',...choices.map(([value,zh,en])=>{
      const label=text(zh,en);
      const choice=pressed(button('chip',label,()=>onPick?onPick(value):update({[key]:value}),label),current===value);
      choice.dataset[attr]=value;
      return choice;
    }));
  }
  const weatherPref = pet.weather || (pet.snow ? 'snow' : 'off');
  const weatherNote = weatherPref === 'auto'
    ? autoWeatherNote(pet)
    : weatherPref === 'sakura'
      ? text('樱花瓣随风轻旋，轻拂输入框上沿会扬起花瓣。伙伴散步后偶尔会伸手接住一片。','Petals drift in the breeze. Brush the edge to lift them. Pets sometimes catch one after a walk.')
    : weatherPref === 'leaves'
      ? text('金黄与橙红的枫叶在空中翻转，打字时会卷起小片落叶。','Gold and amber maple leaves tumble in the breeze and swirl up as you type.')
    : weatherPref === 'snow'
      ? text('输入框顶部的柔和积雪与飘雪，打字、发送或轻拂时会抖落雪雾与雪粒。','Soft snowdrift and snowfall along the input edge, shedding snowy mist and dust as you type, send or brush.')
    : weatherPref === 'rain'
      ? text('斜落细雨在输入框顶边溅开微水花，打字或轻拂会激起细小水珠。','Slanted light rain splashing softly along the input edge, reacting gently as you type or brush.')
    : weatherPref === 'fireflies'
      ? text('暖金色的萤火在输入框上方缓缓漂浮，忽明忽暗。','Warm golden fireflies drift and pulse gently above the composer.')
    : text('按本地时间和北半球季节换景，也可以固定喜欢的时刻。氛围天气与冬装均可独立设置。',
        'Follow local time and northern seasons, or pin a favorite scene. Weather and winter outfits stay independent.');
  const weatherHint=note(weatherNote);
  if (weatherPref==='auto') weatherHint.dataset.autoWeather='';
  const world=card(heading(text('伙伴小世界','Little world')),
    worldChoices('season','seasonChoice',[
      ['auto','四季自动','Auto'],['spring','春樱','Spring'],['summer','盛夏','Summer'],
      ['autumn','金秋','Autumn'],['winter','冬雪','Winter'],['off','关闭','Off'],
    ]),
    pet.season!=='off' && worldChoices('daypart','periodChoice',[
      ['auto','跟随时间','Local time'],['dawn','清晨','Dawn'],['morning','上午','Morning'],
      ['noon','正午','Noon'],['afternoon','午后','Afternoon'],['dusk','黄昏','Dusk'],['night','夜晚','Night'],
    ]),
    heading(text('氛围天气','Atmosphere weather')),
    worldChoices('weather','weatherChoice',[
      ['off','关闭','Off'],['auto','跟随小世界','Follow world'],
      ['sakura','樱花','Blossoms'],['leaves','落叶','Leaves'],
      ['snow','飘雪','Snow'],['rain','细雨','Light rain'],['fireflies','萤火','Fireflies'],
    ],v=>update({weather:v,snow:v==='snow'})),
    weatherHint);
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
      note(!moving()?text('顺滑或灵动模式下可以互动。','Select Smooth or Ultra to play.'):text('拖动伙伴可以换位置，长按或来回轻扫可以抚摸。','Drag to move a companion. Hold or stroke back and forth to pet it.'))),
    card(heading(text('桌面摆件','Desk ornaments')),
      el('div','tricks',...catalogs.habitats.map((key,i)=>pressed(button('chip',habitats[i],()=>update({habitat:key})),pet.habitat===key)))),
    card(bondPanel(ui)),
  ];
}
