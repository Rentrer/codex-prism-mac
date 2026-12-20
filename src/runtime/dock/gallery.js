/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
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
  const pendingThumbs = [];
  for (const {key,scene,name,media,featured} of list) {
    const selected = key === active && wp.enabled;
    const fav = wp.favorites.includes(key);
    const cachedSceneThumb = scene && typeof sceneImageCached === 'function' ? sceneImageCached(key, false) : '';
    const thumb = featured ? catalogs.videoPreview : scene ? cachedSceneThumb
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
    const preview = (thumb || scene) ? el('img','') : icon(media?.mime.startsWith('video/')?'play':'wallpaper',22);
    if (thumb) {preview.src=thumb; preview.alt='';}
    else if (scene) {
      preview.alt='';
      const bg = typeof sceneBackdropGradient === 'function' ? sceneBackdropGradient(key) : '';
      if (bg) preview.style.background = bg;
      pendingThumbs.push([key, preview]);
    }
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
  if (pendingThumbs.length) {
    const scheduleThumb = win.requestAnimationFrame || (fn => setTimeout(fn, 0));
    const pumpThumbs = () => {
      if (disposed || !pendingThumbs.length) return;
      const [sceneKey, img] = pendingThumbs.shift();
      if (img.isConnected) {
        const src = sceneImage(sceneKey, false);
        if (src) img.src = src;
      }
      if (pendingThumbs.length) scheduleThumb(pumpThumbs);
    };
    scheduleThumb(pumpThumbs);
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
