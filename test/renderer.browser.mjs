/* Codex Prism · GPL-3.0-only · desktop renderer regressions.
 * Run with npm run test:renderer. Only this optional suite uses playwright-core.
 * It creates an isolated browser context, never connects to a Codex session. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolveChromiumLaunchOptions } from './browser-launch.mjs';
import { compileRuntimeBundle, rigParts } from '../src/runtime/bundle-compiler.mjs';
import { runtimeParts } from './optics/fixture.mjs';
import { SPECTRUM } from '../src/config/spectrum.mjs';
import { transferWallpaper } from '../src/daemon/wallpaper-media.mjs';
import { normalizeConfig } from '../src/config/schema.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const launch = resolveChromiumLaunchOptions(chromium);
let browser;
before(async () => { browser = await chromium.launch({ ...launch, headless:true }); });
after(async () => { await browser?.close(); });

// The windows app paints a sibling behind main and two inset pseudo-elements
// on a wrapper outside the footer. A simple <main> fixture misses all three.
const html = `<!doctype html><html data-theme="dark" lang="zh-CN"><style>
  *{box-sizing:border-box} body,p{margin:0} body{font:14px/20px system-ui}
  [data-app-shell-frame]{display:flex;height:100vh;padding-top:36px}
  header{position:absolute;inset:0 0 auto;height:36px}
  [data-app-shell-surface-backing]{position:absolute;inset:36px 0 0 268px;background:#0e0e11}
  aside{width:268px} main{flex:1;position:relative;isolation:isolate}
  [data-app-shell-fade]{position:absolute;inset:46px 0 auto;height:40px;background:linear-gradient(#0e0e11,transparent)}
  .host-footer{position:absolute;inset:auto 0 0;pointer-events:none}
  .host-footer::before,.host-footer::after{content:"";position:absolute;inset:49px 16px 16px;background:linear-gradient(transparent,#0e0e11)}
  .host-footer::after{inset:auto 16px 0;height:16px;background:#0e0e11}
  [data-thread-scroll-footer]{position:relative;padding:0 16px 16px}
  [data-composer-surface-variant]{position:relative;pointer-events:auto;margin:auto;max-width:736px;min-height:98px;padding-top:12px}
  [data-composer-input-layout]{overflow:auto;padding:0 12px;max-height:72px}
  /* Desktop applies its two-row minimum to every child, including overlays. */
  [data-rich-text-layout] > * {min-height:var(--composer-editor-min-height,40px)}
  .vertical-scroll-fade-mask {mask-image:linear-gradient(black calc(100% - 10px),transparent)}
  .ProseMirror{min-height:40px;outline:0;white-space:pre-wrap;overflow-wrap:anywhere}
</style><div id="root"><div data-app-shell-frame data-app-shell-page-surface="true">
  <header data-app-shell-titlebar></header><div data-app-shell-surface-backing></div>
  <aside data-app-shell-left-panel-appearance></aside><main data-app-shell-main-surface>
  <div data-app-shell-fade="true"></div><div data-app-action-timeline-scroll>
    <div class="host-footer"><div data-thread-scroll-footer><div data-thread-composer-backdrop>
      <div data-composer-placement="thread"><div data-composer-surface-variant="default">
        <div data-composer-input-layout data-rich-text-layout class="vertical-scroll-fade-mask"><div class="ProseMirror" contenteditable="true"><p><br></p></div></div>
      </div></div>
    </div></div></div>
  </div></main></div></div></html>`;

async function fixture(t, settings={}, fixedRandom, markup=html, engine=browser) {
  const page = await engine.newPage({viewport:{width:1920,height:1032}});
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors,[]); });
  await page.setContent(markup);
  if(fixedRandom!==undefined)await page.evaluate(n=>{ Math.random=()=>n; },fixedRandom);
  const { script } = compileRuntimeBundle({ motionLevel:'ultra', mascot:{enabled:false}, ...settings });
  await page.evaluate(source => {
    window.__codexPrismHostCall = () => {};
    // Supply a synthetic renderer location to the unmodified production script.
    Function('location', source)({ protocol:'app:',host:'-',pathname:'/index.html',search:'' });
  }, script);
  await page.waitForSelector('#codex-prism-dock-host',{state:'attached',timeout:3000});
  return page;
}

test('System links to the macOS project and both upstreams',async t => {
  const page = await fixture(t,{language:'zh-CN',dockWidth:380});
  page.setDefaultTimeout(4000);
  const requests = [];
  page.on('request',request=>requests.push(request.url()));
  await page.setViewportSize({width:1060,height:550});
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=system]').click();
  const repo='https://github.com/Rentrer/codex-prism-mac';
  const star=page.getByRole('link',{name:'GitHub Star'});
  assert.equal(await star.getAttribute('href'),repo);
  assert.equal(await star.getAttribute('target'),'_blank');
  assert.equal(await star.getAttribute('rel'),'noopener noreferrer');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{
    configurable:true, value:{writeText:async value=>{window.copied=value;}}
  }));
  await page.getByRole('button',{name:'复制仓库链接'}).click();
  assert.equal(await page.evaluate(()=>window.copied),repo);
  assert.equal(await page.locator('.project-actions a').count(),3);
  assert.equal(await page.locator('.project-actions a[href$="/XiGuaOhh/codex-prism"]').count(),1);
  assert.equal(await page.locator('.project-actions a[href$="/RMvdesi/obsidian-prism"]').count(),1);
  assert.deepEqual(requests,[]);
});

test('Prism Spectrum goes from an offline poster to the actual looping MP4 and back to a landscape',async t=>{
  const page=await fixture(t,{language:'zh-CN',dockWidth:380});
  page.setDefaultTimeout(8000);
  const requests=[];
  page.on('request',request=>{if (/^https?:/.test(request.url())) requests.push(request.url());});
  await page.evaluate(()=>{
    window.patches=[];
    window.__codexPrismHostCall=raw=>window.patches.push(JSON.parse(raw).patch);
  });
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=wallpaper]').click();
  const tile=page.getByRole('button',{name:'极光流光',exact:true});
  assert.equal(await page.locator('.scene-tile').count(),7);
  assert.equal(await page.locator('.scene-tile').first().locator('.preview').getAttribute('aria-label'),'极光流光');
  assert.equal(await page.locator('video').count(),0);
  await tile.locator('img').evaluate(img=>img.decode());
  await page.getByRole('button',{name:'收藏 极光流光'}).click();
  await page.getByRole('button',{name:'收藏',exact:true}).click();
  await tile.click();
  const patches=await page.evaluate(()=>window.patches);
  assert.deepEqual(patches[0].wallpaper.favorites,[SPECTRUM.file]);
  assert.deepEqual(patches[1].wallpaper.recent,[SPECTRUM.file]);
  assert.equal(patches[1].wallpaper.file,SPECTRUM.file);
  const cfg=normalizeConfig({language:'zh-CN',dockWidth:380,mascot:{enabled:false},
    wallpaper:{...patches[0].wallpaper,...patches[1].wallpaper}});
  const poster=page.locator('img.cp-wp-media');
  await poster.evaluate(img=>img.decode());
  assert.equal(await poster.evaluate(img=>img.naturalWidth),640);
  // Exercise the daemon's actual local chunk transport in this isolated page.
  await transferWallpaper({evaluate:expression=>page.evaluate(expression)},cfg);
  await page.evaluate(settings=>window.__codexPrismApplyHostState(settings,true),cfg);
  const video=page.locator('video.cp-wp-media');
  await page.waitForFunction(()=>document.querySelector('video.cp-wp-media')?.currentTime>0);
  assert.deepEqual(await video.evaluate(v=>[v.videoWidth,v.videoHeight,v.duration,v.loop,v.muted,v.paused,
    v.src.startsWith('blob:'),window.__codexPrismIncomingMedia===undefined]),[1920,1080,12,true,true,false,true,true]);
  await page.waitForSelector('html[data-codex-prism-tint="1"]');
  const hide=hidden=>page.evaluate(value=>{
    Object.defineProperty(document,'hidden',{configurable:true,value});
    document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  await hide(true);
  assert.equal(await video.evaluate(v=>v.paused),true);
  await hide(false);
  await page.waitForFunction(()=>!document.querySelector('video.cp-wp-media').paused);
  // Watch playback cross the original 12 s boundary without a native seek.
  // Speed up this regression, but don't alter currentTime or skip the seam.
  await video.evaluate(v=>{
    window.seam={src:v.src,seeks:0};
    v.addEventListener('seeking',()=>window.seam.seeks++);
    v.playbackRate=2;
  });
  await page.waitForFunction(()=>document.querySelector('video.cp-wp-media')?.currentTime>12.25,null,{timeout:13000});
  assert.deepEqual(await video.evaluate(v=>[v.src===window.seam.src,window.seam.seeks,v.buffered.length,
    v.buffered.start(0)>0,v.buffered.end(0)>13,v.buffered.end(0)<20,v.paused]),[true,0,1,true,true,true,false]);
  await page.getByRole('button',{name:'最近',exact:true}).click();
  assert.equal(await tile.getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'本地',exact:true}).click();
  assert.equal(await tile.count(),0);
  await page.getByRole('button',{name:'精选',exact:true}).click();
  await page.getByRole('button',{name:'极光湾',exact:true}).click();
  await poster.evaluate(img=>img.decode());
  assert.equal(await poster.getAttribute('data-source'),'aurora');
  assert.equal(await video.count(),0);
  assert.deepEqual(requests,[]);
});

test('Prism Spectrum falls back to a muted native loop when the stream cannot open',async t=>{
  const cfg=normalizeConfig({mascot:{enabled:false},wallpaper:{...SPECTRUM,enabled:true}});
  const page=await fixture(t,cfg);
  await page.evaluate(()=>{
    window.streamAttempts=0;
    MediaSource.prototype.addSourceBuffer=()=>{window.streamAttempts++;throw new Error('buffer unavailable');};
  });
  await transferWallpaper({evaluate:expression=>page.evaluate(expression)},cfg);
  await page.evaluate(settings=>window.__codexPrismApplyHostState(settings,true),cfg);
  await page.waitForFunction(()=>document.querySelector('video.cp-wp-media')?.currentTime>0.1,null,{timeout:8000});
  const native=page.locator('video.cp-wp-media');
  assert.deepEqual(await native.evaluate(v=>[window.streamAttempts,v.duration,v.muted,v.loop,v.paused,v.error]),[1,12,true,true,false,null]);
  await page.waitForSelector('html[data-codex-prism-tint="1"]');
});

const transparent = 'rgba(0, 0, 0, 0)';
test('wallpaper shows through the backing and the conversation, then restores the shell',async t => {
  const page = await fixture(t,{wallpaper:{enabled:true,scene:'aurora',convOverlay:0}});
  await page.locator('.cp-wp-media').evaluate(img=>img.decode());
  // Compare rendered pixels to catch an opaque sibling even if the main
  // element's computed background looks correct.
  async function sample() {
    const png = await page.screenshot({clip:{x:0,y:495,width:1920,height:4}});
    return page.evaluate(async encoded => {
      const img = new Image();
      img.src='data:image/png;base64,'+encoded;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.width;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      return [125,780,1600].map(x=>[...ctx.getImageData(x,1,1,1).data].slice(0,3));
    },png.toString('base64'));
  }
  const painted=await sample();
  const paint = () => page.evaluate(() => {
    const style = sel => getComputedStyle(document.querySelector(sel));
    return [style('[data-app-shell-surface-backing]').backgroundColor,
      style('main').backgroundColor,style('[data-app-shell-fade]').backgroundImage];
  });
  const [back,main,fade] = await paint();
  assert.ok(back===transparent || /\/ 0\)$/.test(back),back);
  assert.doesNotMatch(main,/^rgb\(/);
  assert.doesNotMatch(fade,/\brgb\(/);
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({mascot:{enabled:false}}));
  assert.equal((await paint())[0],'rgb(14, 14, 17)');
  assert.equal(await page.locator('#codex-prism-wallpaper-layer').count(),0);
  const plain=await sample();
  painted.forEach((sample,i)=>{
    const delta=sample.reduce((sum,channel,k)=>sum+Math.abs(channel-plain[i][k]),0);
    assert.ok(delta>10,'no scene behind sample '+i);
  });
});

test('composer glow has no opaque inset strips across window sizes',async t => {
  const page = await fixture(t);
  for (const width of [1920,1081]) {
    await page.setViewportSize({width,height:800});
    const layers = await page.locator('.host-footer').evaluate(footer =>
      ['::before','::after'].map(pseudo=>{
        const cs=getComputedStyle(footer,pseudo);
        return [cs.content,cs.left,cs.right,cs.backgroundColor,cs.backgroundImage];
      }));
    for (const [content,left,right,color,image] of layers) {
      if (content==='none' || content==='normal') continue;
      assert.deepEqual([left,right],['0px','0px']);
      assert.equal(color,transparent);
      assert.doesNotMatch(image,/\brgb\(/);
    }
  }
});

async function editor(t) {
  const page=await fixture(t,{intensity:0});
  await page.locator('.ProseMirror').focus();
  await page.waitForSelector('[data-codex-prism-caret-visible]',{timeout:2500});
  return page;
}
async function caret(page) {
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  return page.evaluate(()=>{
    const node=document.querySelector('[data-codex-prism-caret-visible]');
    const pos=getSelection().getRangeAt(0).getBoundingClientRect();
    return { visible:!!node, native:getComputedStyle(document.querySelector('.ProseMirror p')).caretColor,
      x:node?.getBoundingClientRect().left, target:pos.left, y:node?.getBoundingClientRect().top };
  });
}
test('Chinese composition keeps one moving caret, commits in place and respects selection',async t => {
  const page=await editor(t);
  const ime=await page.context().newCDPSession(page);
  await page.keyboard.type('abc');
  for (const text of ['n','ni','nihao']) {
    await ime.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
    const state=await caret(page);
    assert.equal(state.visible,true,'lost the Prism caret while composing '+text);
    assert.equal(state.native,transparent);
  }
  await ime.send('Input.insertText',{text:'你好'});
  await page.waitForTimeout(210);
  const end=await caret(page);
  assert.equal(await page.locator('.ProseMirror').textContent(),'abc你好');
  assert.ok(Math.abs(end.target-end.x)<1.5);
  await page.keyboard.press('Shift+ArrowLeft');
  assert.equal((await caret(page)).visible,false);
  await page.keyboard.press('ArrowRight');
  assert.equal((await caret(page)).visible,true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForSelector('.cp-smooth-caret',{state:'detached',timeout:2000});
  assert.notEqual((await caret(page)).native,transparent);
});

test('hard line break and empty paragraph do not lose the caret',async t => {
  const page=await editor(t);
  await page.keyboard.type('text');
  const start=await caret(page);
  await page.keyboard.press('Shift+Enter');
  const next=await caret(page);
  assert.equal(next.visible,true);
  assert.ok(next.y>start.y+12);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  assert.equal((await caret(page)).visible,true);
});

test('continuous typing animates horizontally and stays aligned after a multiline scroll',async t => {
  const page=await editor(t);
  await page.keyboard.type('alpha');
  await page.waitForTimeout(220);
  await page.evaluate(()=>{
    window.motionSeen = false;
    document.addEventListener('transitionrun',ev=>{
      if (ev.target.matches('.cp-smooth-caret') && ev.propertyName==='transform') window.motionSeen=true;
    });
  });
  await page.keyboard.type('beta');
  await page.waitForFunction(()=>window.motionSeen,null,{timeout:2000});
  await page.keyboard.insertText(('\n测试换行').repeat(10));
  await page.keyboard.type('xy');
  await page.waitForTimeout(200);
  const pos=await page.evaluate(()=>{
    const r=document.querySelector('[data-codex-prism-caret-visible]').getBoundingClientRect();
    const line=getSelection().getRangeAt(0).getBoundingClientRect();
    const parent=document.querySelector('[data-composer-input-layout]');
    return {dy:Math.abs((r.y+r.height/2)-(line.y+line.height/2)),dx:Math.abs(r.x-line.x),scroll:parent.scrollTop};
  });
  assert.ok(pos.scroll>0);
  assert.ok(pos.dx<1.5 && pos.dy<1.5,JSON.stringify(pos));
});

// XiGuaOhh/codex-prism #5. Desktop forces all direct children to fill the frame.
for (const placement of ['home','thread']) {
  test('single-line '+placement+' centers the caret despite forced child height',async t=>{
    const markup=html.replace('data-composer-placement="thread"',`data-composer-placement="${placement}"`)
      .replace('data-composer-surface-variant="default"','data-composer-surface-variant="default" data-composer-layout="single-line"')
      .replace('data-composer-input-layout data-rich-text-layout class','data-composer-input-layout="single-line" data-rich-text-layout="single-line" class')
      .replace('<p><br></p>','<p class="placeholder" data-placeholder="询问 ChatGPT"><br class="ProseMirror-trailingBreak"></p>')
      .replace('</style>',`
        [data-composer-surface-variant]{min-height:0;height:44px;padding:0;display:flex;align-items:center}
        [data-rich-text-layout]{width:100%;display:flex;height:20px}
        [data-composer-placement="thread"] [data-rich-text-layout]{height:36px}
        [data-composer-placement="thread"] [data-rich-text-layout]>*{padding-block:8px}
        [data-rich-text-layout]>*{flex:1;height:100%!important;min-height:0!important;overflow:hidden}
        .ProseMirror p{position:relative}
        .placeholder::before{content:attr(data-placeholder);position:absolute;inset:0 0 auto}
      </style>`);
    const page=await fixture(t,{smoothCaret:true},undefined,markup);
    await page.locator('.ProseMirror').click();
    await page.waitForSelector('[data-codex-prism-caret-visible]',{timeout:2500});
    await caret(page);
    const geometry=await page.evaluate(()=>{
      const line=document.querySelector('.ProseMirror p').getBoundingClientRect();
      const mark=document.querySelector('[data-codex-prism-caret-visible]').getBoundingClientRect();
      return {line:line.height,height:mark.height,above:mark.top-line.top,below:line.bottom-mark.bottom};
    });
    assert.deepEqual(geometry,{line:20,height:14,above:3,below:3});
  });
}

test('14px editor keeps a compact caret even next to a tall placeholder and attachments',async t=>{
  const page=await editor(t);
  const size=()=>page.evaluate(()=>{
    const ed=document.querySelector('.ProseMirror');
    const mark=document.querySelector('[data-codex-prism-caret-visible]');
    const r=mark?.getBoundingClientRect();
    return [r?.height,r?.width,r?.top-ed.getBoundingClientRect().top];
  });
  await page.evaluate(()=>{
    const ed=document.querySelector('.ProseMirror');
    const attachment=document.createElement('div');
    attachment.style.height='132px';
    ed.closest('[data-composer-surface-variant]').prepend(attachment);
    ed.innerHTML='<p><span style="font:30px/40px system-ui"><br></span></p>';
    getSelection().collapse(ed.firstChild.firstChild,0);
    ed.dispatchEvent(new InputEvent('input',{bubbles:true}));
  });
  await caret(page);
  await page.waitForTimeout(170);
  const [h,w,top]=await size();
  assert.ok(h>=13 && h<=15 && w<=1.6 && top>=0 && top+h<=21,JSON.stringify({h,w,top}));
  await page.evaluate(()=>{
    const ed=document.querySelector('.ProseMirror');
    ed.innerHTML='<p><br></p>';
    getSelection().collapse(ed.firstChild,0);
  });
  const ime=await page.context().newCDPSession(page);
  await ime.send('Input.imeSetComposition',{text:'ni',selectionStart:2,selectionEnd:2});
  await caret(page);
  const [height,width,y]=await size();
  assert.ok(height<=15 && width<=1.6 && y+height<=20);
});

test('wallpaper sample drives the host and dock, respects overrides and clears stale color',async t=>{
  const page=await fixture(t,{wallpaper:{enabled:true,scene:'aurora'}});
  const palette=()=>page.evaluate(()=>{
    const root=document.documentElement;
    const dock=document.getElementById('codex-prism-dock-host');
    return [root.dataset.codexPrismTint || '',getComputedStyle(root).getPropertyValue('--cp-tint').trim(),
      getComputedStyle(dock).getPropertyValue('--accent').trim(),root.style.getPropertyValue('--codex-prism-tone-1')];
  });
  const ready=()=>page.waitForSelector('html[data-codex-prism-tint="1"]',{timeout:3600});
  await ready();
  const cold=await palette();
  assert.equal(cold[1],cold[2]);
  assert.equal(cold[1],cold[3]);
  const change=cfg=>page.evaluate(c=>window.__codexPrismApplyHostState(c,false),normalizeConfig({mascot:{enabled:false},...cfg}));
  const wallpaper={enabled:true,scene:'ember'};
  await change({wallpaper});
  // The previous wallpaper remains tinted until the new scene has decoded.
  await page.waitForFunction(old=>{
    const img=document.querySelector('img.cp-wp-media');
    const tint=getComputedStyle(document.documentElement).getPropertyValue('--cp-tint').trim();
    return img?.dataset.source==='ember' && img.naturalWidth>=1600 && tint && tint!==old &&
      getComputedStyle(document.getElementById('codex-prism-dock-host')).getPropertyValue('--accent').trim()===tint;
  },cold[1],{timeout:3600});
  await ready();
  assert.notEqual((await palette())[1],cold[1]);
  await change({wallpaper,accent:'iris'});
  assert.equal((await palette())[0],'');
  await change({wallpaper,autoTint:false});
  assert.equal((await palette())[3],'');
  await change({});
  assert.equal((await palette())[3],'');
});

test('cold mount yields the first editor frame before wallpaper encoding, pets and weather',async t=>{
  const page=await browser.newPage();
  t.after(()=>page.close());
  await page.setContent(html);
  const cfg=normalizeConfig({motionLevel:'ultra',mascot:{enabled:true,group:'quad',weather:'snow'},
    wallpaper:{enabled:true,scene:'lagoon'},liquidGlass:true,ambientGlow:true});
  const result=await page.evaluate(async script=>{
    const editor=document.querySelector('.ProseMirror');
    editor.focus();
    let encodes=0;
    for(const key of ['toDataURL','toBlob']){
      const original=HTMLCanvasElement.prototype[key];
      HTMLCanvasElement.prototype[key]=function(...args){encodes++;return original.apply(this,args)};
    }
    window.__codexPrismHostCall=()=>{};
    Function('location',script)({protocol:'app:',host:'-',pathname:'/index.html',search:''});
    const sync=encodes;
    await new Promise(requestAnimationFrame);
    return {sync,encodes,focused:document.activeElement===editor,
      ready:!!document.querySelector('#codex-prism-dock-host') && !!window.__codexPrismApplyHostState,
      glass:editor.closest('[data-composer-surface-variant]').dataset.cpGlass,
      pets:!!document.querySelector('#codex-prism-mascot-host,canvas[data-weather]')};
  },compileRuntimeBundle(cfg).script);
  assert.deepEqual(result,{sync:0,encodes:0,focused:true,ready:true,glass:'frost',pets:false});
  await page.waitForFunction(()=>document.querySelector('img.cp-wp-media')?.naturalWidth>=1600 &&
    document.querySelector('#codex-prism-mascot-host') && document.querySelector('canvas[data-weather]') &&
    document.querySelector('.cp-horizon') && document.querySelector('[data-cp-glass="lens"]'),null,{timeout:3000});
  assert.equal(await page.locator('.ProseMirror:focus').count(),1);
});

test('history arriving before the editor still binds a late editor and themes restored diffs',async t=>{
  const page=await fixture(t,{longChat:true,darkPalette:'obsidian'},undefined,
    html.replace('class="ProseMirror" contenteditable="true"','class="pending-editor"'));
  await page.evaluate(()=>{
    const list=document.querySelector('[data-app-action-timeline-scroll]');
    list.style.cssText='height:100%;overflow:auto';
    const rows=document.createDocumentFragment();
    for(let i=0;i<120;i++){
      const row=document.createElement('section');
      row.dataset.turnTranscript='';
      row.dataset.turnId='turn-'+i;
      row.style.height='120px';
      rows.append(row);
    }
    rows.append(document.createElement('diffs-container'));
    list.prepend(rows);
  });
  await page.waitForSelector('diffs-container[data-cp-diff-theme]',{state:'attached',timeout:2000});
  await page.evaluate(()=>{
    const editor=document.createElement('div');
    editor.className='ProseMirror';
    editor.contentEditable='true';
    document.querySelector('.pending-editor').replaceWith(editor);
  });
  await page.waitForSelector('[data-cp-glass="lens"]',{timeout:2000});
  await page.waitForSelector('[data-cp-distant]',{state:'attached',timeout:2000});
});

test('restoring a batch of conversation turns reconciles identity once per delivery',async t=>{
  const page=await fixture(t,{longChat:true,contextVial:true});
  await page.waitForSelector('[data-cp-glass="lens"]',{timeout:2000});
  const reads=await page.evaluate(async()=>{
    const main=document.querySelector('main');
    const query=main.querySelectorAll;
    let reads=0;
    main.querySelectorAll=function(sel){
      if(sel==='[data-content-search-turn-key],[data-turn-id]')reads++;
      return query.call(this,sel);
    };
    const list=main.querySelector('[data-app-action-timeline-scroll]');
    list.style.cssText='height:100%;overflow:auto';
    for(let i=0;i<120;i++){
      const row=document.createElement('section');
      row.style.height='120px';
      row.dataset.turnTranscript='';
      row.dataset.turnId='turn-'+i;
      list.prepend(row);
    }
    await Promise.resolve();
    return reads;
  });
  assert.equal(reads,1,'history lookups in one mutation delivery');
  await page.waitForSelector('[data-cp-distant]',{state:'attached',timeout:2000});
});

test('the first composer frame precedes lens encoding and background canvas creation',async t=>{
  const page=await fixture(t,{ambientGlow:true,liquidGlass:true,ripple:'all'},undefined,
    html.replace('data-composer-surface-variant="default"','data-waiting-for-composer'));
  const first=await page.evaluate(async()=>{
    const box=document.querySelector('[data-waiting-for-composer]');
    const editor=box.querySelector('.ProseMirror');
    editor.focus();
    let encodes=0;
    const encode=HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL=function(...args){encodes++;return encode.apply(this,args)};
    box.setAttribute('data-composer-surface-variant','default');
    box.setAttribute('data-composer-layout','single-line');
    // Register after the host mutation observer has queued the composer scan.
    await Promise.resolve();
    await new Promise(requestAnimationFrame);
    return {focused:document.activeElement===editor,glass:box.dataset.cpGlass,encodes,
      canvases:document.querySelectorAll('.cp-atmosphere canvas,.cp-prism-rim-cv').length};
  });
  assert.deepEqual(first,{focused:true,glass:'frost',encodes:0,canvases:0});
  await page.waitForSelector('[data-cp-glass="lens"]',{timeout:2000});
  await page.waitForSelector('.cp-horizon',{state:'attached',timeout:2000});
  assert.equal(await page.locator('.cp-runes').count(),1);
  assert.equal(await page.locator('.ProseMirror:focus').count(),1);
});

test('glass follows the pointer, resizes with attachments and releases its filter',async t=>{
  const page=await fixture(t,{intensity:0});
  const box=page.locator('[data-composer-surface-variant]');
  await page.waitForSelector('[data-cp-glass="lens"]',{timeout:2000});
  const r=await box.boundingBox();
  const map=()=>page.locator('#codex-prism-lens feImage').getAttribute('href');
  assert.equal(await box.getAttribute('data-cp-glass'),'lens');
  const initial=await map();
  assert.ok(initial.startsWith('data:image/png;base64,'));
  await page.mouse.move(r.x+100,r.y+40);
  await page.waitForFunction(()=>document.querySelector('.cp-glass-light').style.getPropertyValue('--cp-hot')==='1.00');
  assert.equal(await page.locator('.ProseMirror .cp-glass-light').count(),0);
  await box.evaluate(el=>el.style.minHeight='230px');
  await page.waitForFunction(src=>document.querySelector('#codex-prism-lens feImage').getAttribute('href')!==src,initial);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.querySelector('.cp-glass-light').style.getPropertyValue('--cp-hot'));
  await box.evaluate(el=>{
    const copy=el.cloneNode(true);
    copy.hidden=true;
    el.parentElement.append(copy);
  });
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({liquidGlass:false,mascot:{enabled:false}}));
  assert.equal(await page.locator('#codex-prism-lens-defs,.cp-glass-light,[data-cp-glass]').count(),0);
});

test('task reactions follow the current turn, not history or manual stop',async t=>{
  const page=await fixture(t,{intensity:0,mascot:{enabled:true,group:'solo',species:'dragon'}});
  const phase=value=>page.waitForSelector('#codex-prism-mascot-host[data-task="'+value+'"]',{state:'attached',timeout:2600});
  const begin=()=>page.evaluate(()=>{
    const turn=document.createElement('div');
    turn.setAttribute('data-turn-transcript','');
    turn.innerHTML='<div data-live-response-surface></div>';
    document.querySelector('main').append(turn);
    const stop=document.createElement('button');
    stop.setAttribute('aria-label','停止');
    document.querySelector('[data-composer-surface-variant]').append(stop);
  });
  const finish=value=>page.evaluate(status=>{
    const last=[...document.querySelectorAll('[data-turn-transcript]')].at(-1);
    const stop=document.querySelector('button[aria-label="停止"]');
    if (status==='cancel') stop.click();
    if (status==='error') last.setAttribute('data-turn-error','true');
    if (status==='done' || status==='cancel') last.firstChild.setAttribute('data-final-response','true');
    stop.remove();
  },value);
  await page.evaluate(()=>{
    const prev=document.createElement('div');
    prev.dataset.turnTranscript='';
    prev.setAttribute('data-turn-error','true');
    document.querySelector('main').append(prev);
  });
  await phase('idle');
  for(const [event,expect] of [['done','done'],['error','error'],['cancel','stopped']]){
    await begin();await phase('working');await finish(event);await phase(expect);
  }
  await begin();await phase('working');
  await finish('unknown');
  await phase('idle');
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({mascot:{taskReactions:false}}));
  await begin();
  await page.waitForTimeout(250);
  await phase('idle');
  await page.evaluate(()=>window.__codexPrismDispose());
  assert.equal(await page.locator('[id^=codex-prism-],.cp-glass-light').count(),0);
});

test('a 14px caret never creates overflow or a tapered second line in the real frame',async t=>{
  const page=await editor(t);
  await page.locator('[data-composer-input-layout]').evaluate(n=>n.style.maxHeight='40px');
  const read=async()=>{
    await caret(page);
    return page.evaluate(()=>{
      const el=document.querySelector('[data-codex-prism-caret-visible]');
      const frame=document.querySelector('[data-composer-input-layout]');
      const a=el.getBoundingClientRect(),b=frame.getBoundingClientRect();
      return {height:a.height,overflow:frame.scrollHeight-frame.clientHeight,scroll:frame.scrollTop,
        top:a.top-b.top,base:a.bottom-b.top,mask:getComputedStyle(frame).maskImage};
    });
  };
  const empty=await read();
  assert.ok(empty.height<=14.5 && empty.overflow===0,JSON.stringify(empty));
  await page.keyboard.insertText('第一行');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.insertText('第二行');
  const two=await read();
  assert.ok(two.overflow===0 && two.top>=20 && two.base<=40 && two.mask==='none',JSON.stringify(two));
  await page.locator('.ProseMirror').blur();
  assert.equal(await page.locator('[data-composer-input-layout]').evaluate(el=>getComputedStyle(el).maskImage),'none');
  await page.locator('.ProseMirror').focus();
  // Simulate IMEs updating a document before the platform scrolls the editor.
  await page.evaluate(()=>{
    const ed=document.querySelector('.ProseMirror');
    ed.innerHTML='<p>一</p><p>二</p><p>三</p><p>四</p>';
    getSelection().collapse(ed.lastChild.firstChild,1);
    ed.parentElement.scrollTop=0;
    ed.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText'}));
  });
  const end=await read();
  assert.ok(end.scroll>=39 && end.top>=19 && end.base<=40,JSON.stringify(end));
});

test('soft wrapping Chinese text keeps the whole second line visible alongside attachments',async t=>{
  const page=await editor(t);
  await page.locator('[data-composer-input-layout]').evaluate(el=>{
    el.style.maxHeight='40px';
    el.insertAdjacentHTML('beforebegin','<div data-composer-attachments style="height:132px"></div>');
  });
  await page.keyboard.insertText('这是一段用来验证自动换行的中文。'.repeat(4));
  await caret(page);
  const result=await page.evaluate(()=>{
    const frame=document.querySelector('[data-composer-input-layout]'),r=frame.getBoundingClientRect();
    const glyph=getSelection().getRangeAt(0).getBoundingClientRect();
    const mark=document.querySelector('[data-codex-prism-caret-visible]').getBoundingClientRect();
    return {overflow:frame.scrollHeight-frame.clientHeight,offset:mark.top-r.top,
      bottom:Math.max(glyph.bottom,mark.bottom)-r.bottom,height:mark.height};
  });
  assert.ok(result.overflow===0 && result.offset>=19 && result.bottom<=.5 && result.height<=14.5,JSON.stringify(result));
});

async function controls(t) {
  const page=await fixture(t,{intensity:0,darkPalette:'warm'});
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.insertAdjacentHTML('beforeend',`<div data-composer-trailing-controls>
      <span><span class="icon-xs" aria-label="上下文用量：79%" aria-describedby="context">
        <svg width="16" height="16"><circle cx="8" cy="8" r="6" stroke-dasharray="10 2"/></svg></span>
        <button data-selected-reasoning-effort>Model</button></span>
      <button class="size-token-button-composer rounded-full" aria-label="提交消息">↑</button>
      <button class="size-token-button-composer rounded-full" aria-label="停止">■</button>
      <button data-dictation-button>Voice</button>
    </div>`);
    document.body.insertAdjacentHTML('beforeend',`<div role="tooltip" id="context" data-side="top"><div><span>上下文窗口</span><span>79% 已用</span>已用 203k，共 258k</div></div>
      <div role="tooltip" id="other">Other</div>
      <div role="menu" id="models" data-state="open"><div data-model-picker-view="simple">
        <div data-model-picker-power-slider><span class="Track-example"><span class="Range-example"></span></span></div>
        <div data-active="true"><div data-model-picker-list><div role="menuitemradio" aria-checked="true">Model</div></div></div>
      </div></div><div role="menu" id="files">Files</div>`);
  });
  await page.waitForSelector('[data-cp-context-panel]',{timeout:1800});
  return page;
}
test('primary action, usage tooltip and model picker share the accent without recoloring other controls',async t=>{
  const page=await controls(t);
  const snap=()=>page.evaluate(()=>{
    const css=(selector,pseudo)=>getComputedStyle(document.querySelector(selector),pseudo);
    return {send:css('[aria-label="提交消息"]').backgroundImage,stop:css('[aria-label="停止"]').backgroundImage,
      voice:css('[data-dictation-button]').backgroundImage,slider:css('.Range-example').backgroundImage,
      panel:css('#models').animationName,other:css('#files').animationName,tip:css('#context').animationName,
      plain:css('#other').animationName,progress:css('#context').getPropertyValue('--cp-usage').trim()};
  });
  const one=await snap();
  assert.match(one.send,/linear-gradient/);
  assert.equal(one.send,one.slider);
  assert.deepEqual([one.stop,one.voice,one.other,one.plain],['none','none','none','none']);
  assert.equal(one.tip,'cp-panel-in');
  assert.equal(one.panel,one.tip);
  assert.equal(one.progress,'79%');
  assert.equal(await page.locator('#context > div').evaluate(el=>getComputedStyle(el,'::before').backgroundSize),'79% 100%, auto');
  const fills=new Set([one.send]);
  for (const accent of ['cobalt','iris','amber','mono']) {
    await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({intensity:0,accent,mascot:{enabled:false}}));
    const state=await snap();
    assert.equal(state.send,state.slider);
    fills.add(state.send);
  }
  for(const palette of [{themeMode:'dark',darkPalette:'obsidian'},{themeMode:'light'},{themeMode:'light',lightPreset:'alabaster'}]) {
    await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({...palette,intensity:0,mascot:{enabled:false}}));
    const state=await snap();
    assert.equal(state.send,state.slider);
    fills.add(state.send);
  }
  assert.equal(fills.size,8);
  await page.locator('.icon-xs').evaluate(el=>el.setAttribute('aria-label','Context usage: 93%'));
  await page.waitForSelector('[data-cp-context-panel="high"]',{timeout:1200});
  assert.equal((await snap()).progress,'93%');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.documentElement.dataset.codexPrismMotion==='off');
  assert.equal((await snap()).panel,'none');
  await page.evaluate(()=>window.__codexPrismDispose());
  assert.equal(await page.locator('[data-cp-context],[data-cp-context-panel]').count(),0);
});

test('six image cards fit, later attachments auto-reveal, and native delete buttons remain hit-testable',async t=>{
  const page=await fixture(t,{intensity:0});
  await page.addStyleTag({content:`
    [data-composer-attachments-scroll-container]{display:flex;gap:8px;overflow-x:auto;padding-inline:12px;mask-image:linear-gradient(90deg,black 90%,transparent)}
    .tile{position:relative;flex:none;width:122px;height:122px;background:tan}
    .tile button{position:absolute;right:-6px;top:0;opacity:0;pointer-events:none;}
    .tile:hover button{opacity:1;pointer-events:auto}
  `});
  await page.evaluate(()=>{
    const b=document.querySelector('[data-composer-surface-variant]');
    b.insertAdjacentHTML('afterbegin','<div data-composer-attachments><div data-composer-attachments-scroll-container></div></div>');
    window.addTiles=count=>{
      for(let i=0;i<count;i++){
        const tile=document.createElement('div');
        tile.className='tile group/composer-attachment';
        tile.innerHTML='<div class="composer-attachment-surface"></div><button aria-label="删除图片">×</button>';
        tile.querySelector('button').onclick=()=>tile.remove();
        document.querySelector('[data-composer-attachments-scroll-container]').append(tile);
      }
    };
    window.addTiles(6);
  });
  await page.waitForSelector('[data-cp-rail]',{timeout:1800});
  const verify=async()=>{
    const tile=page.locator('.tile').last();
    const inside=await tile.evaluate(el=>{
      const rail=el.parentElement.getBoundingClientRect(),a=el.getBoundingClientRect(),b=el.querySelector('button').getBoundingClientRect();
      return a.left>=rail.left && a.right<=rail.right && b.right<=a.right && b.top>=a.top;
    });
    assert.equal(inside,true);
    await tile.hover();
    await tile.locator('button').click({timeout:1600});
  };
  assert.equal(await page.locator('[data-cp-rail]').evaluate(el=>el.scrollWidth-el.clientWidth),0);
  await verify();
  assert.equal(await page.locator('.tile').count(),5);
  await page.setViewportSize({width:660,height:720});
  await page.waitForTimeout(120);
  await page.evaluate(()=>window.addTiles(3));
  await page.waitForFunction(()=>{
    const rail=document.querySelector('[data-cp-rail]');
    return rail.lastElementChild.hasAttribute('data-cp-tile') && rail.scrollLeft>0;
  },null,{timeout:1600});
  await verify();
  assert.equal(await page.locator('.tile').count(),7);
  // Removing a tail card must not be mistaken for appending a new one.
  // The preceding scroll offset can be nonzero before our observer runs.
  await page.locator('[data-cp-rail]').evaluate(el=>{
    el.scrollLeft=0;
    el.lastElementChild.remove();
  });
  await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
  assert.equal(await page.locator('[data-cp-rail]').evaluate(el=>el.scrollLeft),0);
  await page.evaluate(()=>window.__codexPrismDispose());
  assert.equal(await page.locator('[data-cp-tile],[data-cp-remove],[data-cp-rail],[data-cp-thumb]').count(),0);
});

test('a separately wrapped remove button stays inside its own preview',async t=>{
  const page=await fixture(t,{intensity:0});
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    const slot=`<div class="slot" style="flex:none;width:122px;height:122px">
      <button class="composer-attachment-surface" style="display:block;width:122px;height:122px"></button>
      <span style="position:absolute;width:22px;height:22px;right:-6px;top:-5px"><button aria-label="Remove image">×</button></span>
    </div>`;
    box.insertAdjacentHTML('afterbegin','<div data-composer-attachments><div data-composer-attachments-scroll-container style="display:flex;overflow-x:auto;gap:8px;padding-inline:12px">'+slot.repeat(6)+'</div></div>');
    for(const tile of box.querySelectorAll('.slot')) tile.querySelector('[aria-label]').onclick=()=>tile.remove();
  });
  await page.waitForSelector('[data-cp-remove-wrap]',{state:'attached',timeout:1600});
  const last=page.locator('.slot').last();
  assert.equal(await last.evaluate(el=>{
    const b=el.querySelector('[aria-label]').getBoundingClientRect(), a=el.firstElementChild.getBoundingClientRect();
    const edge=el.parentElement.getBoundingClientRect();
    return b.right<=a.right && a.right<=edge.right && b.top>=a.top && b.left>=a.left;
  }),true);
  await last.locator('[aria-label]').click({timeout:1500});
  assert.equal(await page.locator('.slot').count(),5);
});

test('localized context usage clears the heading and the picker animates as a single list',async t=>{
  const page=await controls(t);
  await page.evaluate(()=>{
    document.querySelector('#context>div').innerHTML='<span>背景信息窗口:</span><span>36% 已用（剩余 64%）</span>已用 93k 标记，共 258k';
    document.querySelector('.icon-xs').setAttribute('aria-label','上下文用量：36%');
    const list=document.querySelector('[data-model-picker-list]');
    list.innerHTML+='<div role="menuitemradio" aria-checked="false">Option</div>'.repeat(30);
  });
  await page.waitForTimeout(300);
  // Collapse the desktop sidebar at phone widths just as the host does.
  // Otherwise the fixture leaves a zero-width composer and detaches its tooltip.
  await page.addStyleTag({content:'@media(max-width:500px){aside{display:none}}'});
  for(const width of [1366,240]){
    await page.setViewportSize({width,height:720});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    assert.ok(await page.locator('[data-composer-surface-variant]').evaluate(el=>el.offsetWidth>90));
    const metrics=await page.evaluate(()=>{
      const el=document.querySelector('#context'),a=el.querySelector('span'),b=a.nextElementSibling;
      const rect=span=>{ const r=document.createRange();r.selectNodeContents(span);return r.getBoundingClientRect(); };
      const ar=rect(a),br=rect(b);
      return {gap:Math.round(br.left-ar.right),below:br.top>=ar.bottom,overflow:el.scrollWidth-el.clientWidth,
        layer:getComputedStyle(document.querySelector('#models')).backdropFilter,
        items:[...document.querySelectorAll('[role=menuitemradio]')].filter(e=>getComputedStyle(e).animationName!=='none').length};
    });
    assert.ok((metrics.gap>=10 || metrics.below) && !metrics.overflow,JSON.stringify(metrics));
    assert.equal(metrics.items,0);
    assert.equal(metrics.layer,'none');
  }
});

test('typing, swapping send and opening the model picker do not restart the horizon or rescan the shell',async t=>{
  const page=await fixture(t,{ambientGlow:true,motionLevel:'ultra',ripple:'off'});
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.insertAdjacentHTML('beforeend','<div data-composer-trailing-controls><button data-selected-reasoning-effort>Max</button><button aria-label="Voice">○</button></div>');
    document.querySelector('.ProseMirror').focus();
  });
  await page.waitForTimeout(900);
  await page.evaluate(()=>{
    // A normal ambient frame can run between Playwright calls. Start measuring
    // at the first input event, before the document's capture listeners run.
    window.addEventListener('beforeinput',()=>{window.counts={scans:0,draws:0,encodes:0}},
      {capture:true,once:true});
    const root=document.getElementById('root'),query=root.querySelectorAll;
    root.querySelectorAll=function(s){if(window.counts && s==='[data-composer-surface-variant]') counts.scans++;return query.call(this,s)};
    for(const [proto,key] of [[WebGL2RenderingContext.prototype,'drawArrays'],[CanvasRenderingContext2D.prototype,'clearRect']]){
      const prev=proto[key];proto[key]=function(...args){if(window.counts && this.canvas.matches?.('.cp-horizon')) counts.draws++;return prev.apply(this,args)};
    }
    const png=HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL=function(...args){if(window.counts)counts.encodes++;return png.apply(this,args)};
  });
  await page.keyboard.insertText('你');
  await page.evaluate(()=>{
    const node=document.querySelector('[data-composer-trailing-controls]');
    node.lastElementChild.outerHTML='<button aria-label="发送">↑</button>';
    node.firstElementChild.focus();
    node.firstElementChild.setAttribute('aria-expanded','true');
  });
  await page.waitForTimeout(220);
  assert.deepEqual(await page.evaluate(()=>window.counts),{scans:0,draws:0,encodes:0});
});

test('lightweight optics and Codex transitions can be toggled independently without losing settings',async t=>{
  const page=await fixture(t,{performanceMode:true,ripple:'all',mascot:{enabled:true,group:'solo'}});
  const state=()=>page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    return {glass:!!document.querySelector('#codex-prism-lens-defs'),canvases:document.querySelectorAll('.cp-atmosphere canvas,.cp-prism-rim-cv').length,
      light:document.documentElement.dataset.codexPrismPerfMode,pet:!!document.querySelector('#codex-prism-mascot-host'),
      blur:getComputedStyle(box).backdropFilter,fade:getComputedStyle(document.querySelector('.sidebar-item')).transitionDuration};
  });
  await page.evaluate(()=>document.querySelector('aside').innerHTML='<button class="sidebar-item" style="transition:background 350ms">Item</button>');
  assert.deepEqual(await state(),{glass:false,canvases:0,light:'performance',pet:true,blur:'none',fade:'0.35s'});
  await page.locator('.ProseMirror').focus();
  await page.waitForSelector('[data-codex-prism-caret-visible]',{timeout:1800});
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({reduceCodexMotion:true}));
  await page.waitForSelector('#codex-prism-lens-defs',{state:'attached',timeout:1800});
  const regular=await state();
  assert.ok(regular.glass && regular.canvases>0 && regular.fade==='0s',JSON.stringify(regular));
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({enabled:false,performanceMode:true,reduceCodexMotion:true}));
  assert.equal((await state()).fade,'0.35s');
  assert.equal((await state()).light,undefined);
});

async function scrollFixture(t, settings={}) {
  const page=await fixture(t,{ambientGlow:true,liquidGlass:true,...settings});
  await page.evaluate(()=>{
    const scroller=document.querySelector('[data-app-action-timeline-scroll]');
    scroller.style.cssText='height:100%;overflow:auto;scrollbar-width:none';
    scroller.insertAdjacentHTML('afterbegin','<div style="height:4400px"></div>');
  });
  await page.waitForSelector('[data-cp-glass="lens"]',{timeout:2500});
  return page;
}

test('scrolling the transcript pauses refraction without changing the footer, glass tint or blur',async t=>{
  const page=await scrollFixture(t,{wallpaper:{enabled:true,scene:'aurora'}});
  await page.waitForSelector('html[data-codex-prism-tint="1"]',{timeout:3600});
  const state=()=>page.evaluate(()=>{
    const box=getComputedStyle(document.querySelector('[data-composer-surface-variant]'));
    const footer=getComputedStyle(document.querySelector('.host-footer'),'::before');
    return {lens:box.backdropFilter,tint:box.backgroundColor,paint:box.backgroundImage,
      footer:footer.backdropFilter,overlay:footer.backgroundImage,base:footer.backgroundColor};
  });
  const before=await state();
  assert.match(before.lens,/codex-prism-lens/);
  assert.match(before.footer,/blur/);
  const scroller=page.locator('[data-app-action-timeline-scroll]');
  await scroller.evaluate(el=>el.scrollTop=480);
  await page.waitForSelector('[data-cp-scrolling]',{state:'attached',timeout:1700});
  assert.deepEqual(await state(),{...before,lens:before.lens.split(' url(')[0]});
  await page.waitForSelector('[data-cp-scrolling]',{state:'detached',timeout:1700});
  assert.deepEqual(await state(),before);
  assert.equal(await scroller.evaluate(el=>el.scrollTop),480);
});

test('warm glow and particles stay equally bright during a scroll without a shell rescan',async t=>{
  const page=await scrollFixture(t,{darkPalette:'warm',accent:'amber',intensity:81,glassStrength:58,reduceCodexMotion:true});
  const clip={x:268,y:1032-278,width:1920-268,height:278};
  async function brightness() {
    const png=await page.screenshot({clip});
    return page.evaluate(async encoded=>{
      const img=new Image();
      img.src='data:image/png;base64,'+encoded;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      // Left and right glow, inside the glass, and the particle field above it.
      return [[150,190],[img.width-300,190],[img.width/2-240,202],[150,74]].map(([x,y])=>{
        const px=ctx.getImageData(x,y,128,40).data;
        let sum=0;
        for(let i=0;i<px.length;i+=4) sum+=.213*px[i]+.715*px[i+1]+.072*px[i+2];
        return sum/(px.length/4);
      });
    },png.toString('base64'));
  }
  await page.waitForTimeout(650);
  const before=await brightness();
  assert.ok(before[0]>25 && before[1]>25,'expected a visible glow');
  await page.evaluate(()=>{
    const root=document.getElementById('root'),query=root.querySelectorAll;
    window.scans=0;
    root.querySelectorAll=function(s){if(s==='[data-composer-surface-variant]') window.scans++;return query.call(this,s)};
    const scroller=document.querySelector('[data-app-action-timeline-scroll]');
    function move(){scroller.scrollTop+=5;window.scrollFrame=requestAnimationFrame(move)}
    move();
  });
  await page.waitForSelector('[data-cp-scrolling]',{state:'attached',timeout:1700});
  const during=await brightness();
  await page.evaluate(()=>cancelAnimationFrame(window.scrollFrame));
  await page.waitForSelector('[data-cp-scrolling]',{state:'detached',timeout:1700});
  const after=await brightness();
  for(const sample of [during,after]) {
    assert.ok(sample.every((v,i)=>Math.abs(v-before[i])<3),JSON.stringify({before,during,after}));
  }
  assert.equal(await page.evaluate(()=>window.scans),0);
});

test('intermediate composer heights do not encode new lens maps and returning to a cached size reuses it',async t=>{
  const page=await fixture(t,{intensity:0});
  await page.evaluate(()=>{
    const src=HTMLCanvasElement.prototype.toDataURL;window.encodes=0;
    HTMLCanvasElement.prototype.toDataURL=function(...args){window.encodes++;return src.apply(this,args)};
  });
  const size=h=>page.locator('[data-composer-surface-variant]').evaluate((el,h)=>el.style.minHeight=h+'px',h);
  for(const h of [113,127,154,170]){await size(h);await page.waitForTimeout(40)}
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>window.encodes),1);
  await size(98);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>window.encodes),1);
});

test('native picker changes height once without stacking transitions and particle loops',async t=>{
  const page=await controls(t);
  const result=await page.evaluate(()=>{
    const menu=document.querySelector('#models [data-model-picker-view]'), layer=menu.querySelector('[data-active]');
    menu.dataset.transitionsReady='true';
    menu.style.transition='height .32s ease';
    layer.style.transition='opacity .18s ease,translate .32s ease';
    const slider=menu.querySelector('[data-model-picker-power-slider]');
    slider.innerHTML+='<div class="FastTrackParticles-test"><i class="FastTrackParticlePath-test" style="animation:cp-blink 2s infinite"></i></div>';
    const find=node=>getComputedStyle(node);
    return [find(menu).transitionDuration,find(layer).transitionDuration,find(slider.querySelector('i')).animationName,
      find(layer.firstElementChild).animationName];
  });
  assert.deepEqual(result,['0s','0s','none','cp-choice-in']);
  // Chromium expands a nested :has() parent into each selector below it.
  // Verify the real stylesheet's structure instead of asserting a machine-
  // specific frame time. A portal condition must stay on the surface alone.
  const nested=await page.evaluate(()=>[...document.getElementById('codex-prism-styles').sheet.cssRules]
    .filter(r=>r.selectorText?.includes('[role="menu"]:has(') && r.cssRules.length)
    .map(r=>r.cssRules.length));
  assert.deepEqual(nested,[]);
});

test('an empty composer aligns the caret with the first line on either side of a suggestion',async t=>{
  const page=await editor(t);
  await page.addStyleTag({content:`
    .ProseMirror{font:14px/20px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    .ProseMirror p.placeholder{position:relative;display:flow-root}
    .placeholder::before{content:attr(data-placeholder);position:absolute;inset:0;white-space:nowrap}
    .placeholder:has([data-cumberbatch])::before{content:none}
    .ProseMirror [data-cumberbatch]{float:inline-start;width:100%;margin-inline-end:-100%}
    .cumberbatch-content>p:last-child{display:inline}
  `});
  const ed=page.locator('.ProseMirror');
  const snap=async()=>{
    await caret(page);
    return ed.evaluate(el=>{
      const row=el.firstElementChild, area=row.getBoundingClientRect();
      const mark=el.parentElement.querySelector('[data-codex-prism-caret-visible]')?.getBoundingClientRect();
      const hint=row.querySelector('[data-cumberbatch]');
      const css=hint?getComputedStyle(hint):getComputedStyle(row,'::before');
      return {x:mark?.left-area.left,y:mark?.top-area.top,h:mark?.height,gap:parseFloat(css.paddingInlineStart),
        height:el.parentElement.scrollHeight,offset:getSelection().anchorOffset};
    });
  };
  const hint=async(offset,tall=false)=>{
    await ed.evaluate((el,{offset,tall})=>{
      el.innerHTML='<p class="placeholder" data-empty-paragraph="true" data-placeholder="输入消息"><br></p>';
      const row=el.firstElementChild;
      if(offset!==null){
        const ghost=document.createElement('span');
        ghost.setAttribute('contenteditable','false');
        ghost.setAttribute('data-cumberbatch','');
        ghost.innerHTML='<span class="cumberbatch-content"><p>试试另一种配色</p></span>';
        if(tall)ghost.style.height='40px';
        row.prepend(ghost);
      }
      getSelection().collapse(row,offset??0);
      el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
    },{offset,tall});
    return snap();
  };
  for(const [offset,tall] of [[0,false],[1,false],[0,true],[null,false]]){
    const pos=await hint(offset,tall);
    assert.ok(pos.x===0 && pos.y===3 && pos.h===14 && pos.height===40,JSON.stringify(pos));
    assert.equal(pos.offset,offset??0);
    assert.ok(pos.gap>=2 && pos.gap<=4,JSON.stringify(pos));
  }
  // During IME composition the placeholder attributes may survive a commit.
  await ed.evaluate(el=>{
    const row=el.firstElementChild;
    row.textContent='中文';
    getSelection().collapse(row.firstChild,2);
    el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText'}));
  });
  await page.waitForTimeout(190);
  const typed=await snap();
  assert.ok(typed.x>20 && Math.abs(typed.y-3)<=1,JSON.stringify(typed));
  const cleared=await hint(0);
  assert.equal(cleared.x,0);
  assert.equal(cleared.y,3);
  await hint(null);
  const ime=await page.context().newCDPSession(page);
  await ime.send('Input.imeSetComposition',{text:'ni',selectionStart:2,selectionEnd:2});
  await page.waitForTimeout(185);
  const active=await snap();
  assert.ok(active.x>0 && active.h===14,JSON.stringify(active));
  await ime.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});
  const cancelled=await snap();
  assert.equal(await ed.textContent(),'');
  assert.ok(cancelled.x===0 && cancelled.y===3 && cancelled.h===14,JSON.stringify(cancelled));
});

const workSettings={language:'zh-CN',darkPalette:'warm',accent:'amber',reduceCodexMotion:true,motionLevel:'ultra',
  mascot:{enabled:true,group:'solo',species:'dragon',taskReactions:false}};
const hostPatch=(page,extra)=>page.evaluate(async cfg=>{
  await window.__codexPrismApplyHostState(cfg,false);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
},normalizeConfig({...workSettings,...extra}));
async function taskStart(page, {turnId, notifyStart}={}) {
  await page.evaluate(({turnId,notifyStart})=>{
    const t=document.createElement('article');t.dataset.turnTranscript='';
    if(turnId)t.dataset.turnId=turnId;
    t.innerHTML='<div data-live-response-surface><span data-activity-text-slot>正在编辑</span></div>';
    document.querySelector('main').append(t);
    const button=document.createElement('button');
    button.setAttribute('aria-label','停止');document.querySelector('[data-composer-surface-variant]').append(button);
    if(notifyStart)notify('turn/started',turnId);
  },{turnId,notifyStart});
}
async function weatherFixture(t,mascot={},settings={}) {
  const page=await fixture(t,{onDemand:false,smartVideo:false},0.5);
  await page.clock.install({time:new Date('2026-06-18T16:59:51')});
  await page.evaluate(()=>{
    const proto=CanvasRenderingContext2D.prototype, clear=proto.clearRect;
    window.weatherPaints=0;
    proto.clearRect=function(...args){
      if(this.canvas.classList.contains('cp-snow-scene'))window.weatherPaints++;
      return clear.apply(this,args);
    };
  });
  await hostPatch(page,{onDemand:true,smartVideo:false,...settings,
    mascot:{...workSettings.mascot,weather:'rain',season:'summer',daypart:'noon',...mascot}});
  // The first mount yields to the editor. Let it finish before advancing
  // the clock past the idle deadline, including in weather-only tests.
  await page.locator('.cp-snow-scene').first().waitFor({state:'attached',timeout:900});
  if(mascot.enabled!==false)await page.locator('[data-mascot-id]').first().waitFor({state:'attached',timeout:900});
  await page.clock.pauseAt(new Date('2026-06-18T16:59:52'));
  await page.clock.runFor(500);
  return page;
}
const weatherPaints=page=>page.evaluate(()=>window.weatherPaints);

test('weather: active leaves follow display frames and respect performance mode',async t=>{
  for(const [motionLevel,performanceMode] of [['ultra',false],['ultra',true],['smooth',false]]){
    const page=await weatherFixture(t,{weather:'leaves'},{motionLevel,performanceMode});
    const start=await weatherPaints(page);
    await page.clock.runFor(1000);
    const frames=await weatherPaints(page)-start;
    const limited=performanceMode || motionLevel==='smooth';
    assert.ok(limited ? frames>=29 && frames<=32 : frames>=60 && frames<=64, String(frames));
    if(performanceMode){
      await page.clock.runFor(4500);
      const idle=await weatherPaints(page);
      await page.clock.runFor(1000);
      assert.equal(await weatherPaints(page),idle);
    }
  }
});

test('weather: master switch removes the scene and pets, then restores exactly one of each',async t=>{
  const page=await weatherFixture(t);
  const layers=page.locator('.cp-snow-scene,.cp-pet-world,#codex-prism-mascot-host');
  assert.equal(await layers.count(),3);
  await page.keyboard.press('Alt+Shift+p');
  const toggle=async()=>{
    await page.locator('.dock-head-actions [role=switch]').evaluate(el=>el.click());
    await page.clock.runFor(250);
  };
  await toggle();
  assert.equal(await layers.count(),0);
  const stopped=await weatherPaints(page);
  await page.clock.runFor(5500);
  assert.equal(await weatherPaints(page),stopped);
  await toggle();
  assert.equal(await layers.count(),3);
  assert.ok(await weatherPaints(page)>stopped);
});

for(const weather of ['sakura','leaves','rain','fireflies','snow']){
  test('weather: standalone '+weather+' keeps moving after the idle deadline',async t=>{
    const page=await weatherFixture(t,{enabled:false,weather});
    const sky=page.locator('.cp-snow-scene');
    await page.clock.runFor(5500);
    const idle=await sky.evaluate(el=>el.toDataURL());
    await page.clock.runFor(850);
    assert.ok(await sky.evaluate((el,frame)=>el.toDataURL()!==frame,idle));
  });
}

test('weather: coalesce IME commits and pointer samples outside event dispatch',async t=>{
  const page=await fixture(t,{smoothCaret:false,inputPriority:true,mascot:{enabled:false,weather:'snow'}});
  await page.waitForSelector('.cp-snow-scene');
  await page.locator('.ProseMirror').focus();
  const result=await page.evaluate(async()=>{
    const editor=document.activeElement, canvas=document.querySelector('.cp-snow-scene');
    const frame=()=>new Promise(requestAnimationFrame);
    const rangeRect=Range.prototype.getBoundingClientRect, canvasRect=canvas.getBoundingClientRect;
    const reads={range:0,canvas:0};
    Range.prototype.getBoundingClientRect=function(){reads.range++;return rangeRect.call(this);};
    canvas.getBoundingClientRect=function(){reads.canvas++;return canvasRect.call(this);};
    try {
      getSelection().collapse(editor.querySelector('p'),0);
      editor.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,data:'!'}));
      await frame();
      const composing={...reads};
      editor.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'！'}));
      for(let i=0;i<5;i++)editor.dispatchEvent(new InputEvent('input',{bubbles:true,data:'!'}));
      const duringCommit={...reads};
      await frame();
      const afterCommit={...reads};
      for(let i=0;i<5;i++)editor.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:100+i,clientY:5}));
      const duringPointer=reads.canvas;
      await frame();
      const afterPointer=reads.canvas;
      editor.dispatchEvent(new InputEvent('input',{bubbles:true,data:'!'}));
      window.__codexPrismDispose();
      await frame();
      return {composing,duringCommit,afterCommit,duringPointer,afterPointer,afterDispose:reads.range};
    } finally {
      Range.prototype.getBoundingClientRect=rangeRect;
      delete canvas.getBoundingClientRect;
    }
  });
  assert.deepEqual(result,{composing:{range:0,canvas:0},duringCommit:{range:0,canvas:0},
    afterCommit:{range:1,canvas:1},duringPointer:1,afterPointer:2,afterDispose:1});
});

test('weather: performance mode pauses standalone rain on idle and resumes on input',async t=>{
  const page=await weatherFixture(t,{enabled:false},{performanceMode:true});
  assert.equal(await page.locator('#codex-prism-mascot-host').count(),0);
  await page.clock.runFor(5200);
  const idle=await weatherPaints(page);
  assert.ok(idle>0);
  await page.clock.runFor(2200);
  assert.equal(await weatherPaints(page),idle);
  const box=await page.locator('[data-composer-surface-variant]').boundingBox();
  await page.mouse.move(box.x+40,box.y-3);
  await page.clock.runFor(2000);
  const brushed=await weatherPaints(page);
  assert.ok(brushed>idle);
  await page.clock.runFor(300);
  assert.equal(await weatherPaints(page),brushed);
  await page.keyboard.press('Shift');
  await page.clock.runFor(250);
  assert.ok(await weatherPaints(page)>brushed);
});

test('weather: normal thread follows the centered editor and asymmetric resizes without moving pets',async t=>{
  const page=await fixture(t,{mascot:{enabled:true,weather:'rain'}});
  page.setDefaultTimeout(3000);
  const bounds=()=>page.evaluate(()=>{
    const canvas=document.querySelector('.cp-snow-scene'), c=canvas.getBoundingClientRect();
    const b=document.querySelector('[data-composer-surface-variant]').getBoundingClientRect();
    return [c.left-b.left,c.right-b.right,c.top+132-b.top,canvas.width-b.width];
  });
  const stage=page.locator('#codex-prism-mascot-host');
  const w=(await stage.boundingBox()).width;
  assert.ok(w>736);
  await page.waitForFunction(()=>document.querySelector('.cp-snow-scene')?.width===736);
  assert.deepEqual(await bounds(),[0,0,0,0]);
  await page.locator('[data-composer-surface-variant]').evaluate(el=>{
    el.style.cssText='width:512px;margin-inline:42px auto';
    el.parentElement.style.paddingTop='10px';
  });
  await page.waitForFunction(()=>document.querySelector('.cp-snow-scene').width===512);
  assert.deepEqual(await bounds(),[0,0,0,0]);
  assert.equal((await stage.boundingBox()).width,w);
});

test('weather: brushing the edge keeps rain moving without interrupting a stroll',async t=>{
  const page=await weatherFixture(t,{sleepOnIdle:false,season:'off'});
  const box=await page.locator('[data-composer-surface-variant]').boundingBox();
  await page.clock.runFor(6350);
  const idle=await weatherPaints(page);
  await page.mouse.move(box.x+20,box.y+30);
  await page.clock.runFor(300);
  assert.ok(await weatherPaints(page)>idle);
  assert.equal(await page.locator('[data-cp-strolling]').count(),1);
  const position=await petXs(page);
  const beforeBrush=await weatherPaints(page);
  for(let i=0;i<4;i++){
    await page.mouse.move(box.x+20+i*10,box.y-3);
    await page.clock.runFor(80);
  }
  assert.ok(await weatherPaints(page)>beforeBrush);
  assert.notDeepEqual(await petXs(page),position);
  assert.equal(await page.locator('#codex-prism-mascot-host[data-cp-resting]').count(),1);
  // Rain continues past the 1.5s brush timeout, before the pet reaction.
  await page.clock.runFor(1550);
  const afterBrush=await weatherPaints(page);
  await page.clock.runFor(200);
  assert.equal(await page.locator('[data-cp-weather-reaction]').count(),0);
  assert.ok(await weatherPaints(page)>afterBrush);
});

for(const enabled of [true,false]){
  test('weather: open Dock follows dusk in place with pets '+enabled,async t=>{
    const page=await weatherFixture(t,{enabled,weather:'auto',daypart:'auto'});
    await page.keyboard.press('Alt+Shift+p');
    await page.locator('[data-tab=mascot]').evaluate(el=>el.click());
    const choice=page.locator('[data-weather-choice=auto]');
    const read=()=>choice.evaluate(el=>el.parentElement.parentElement.textContent);
    assert.match(await read(),/当前联动：细雨/);
    await choice.evaluate(el=>window.originalChoice=el);
    await page.clock.runFor(8100);
    assert.equal(await page.locator('.cp-snow-scene').getAttribute('data-weather'),'fireflies');
    assert.match(await read(),/当前联动：萤火/);
    assert.ok(await choice.evaluate(el=>el===window.originalChoice));
  });

  test('weather: one snow burst per confirmed send with reactions off and pets '+enabled,async t=>{
    const page=await weatherFixture(t,{enabled,weather:'snow',taskReactions:false});
    await page.evaluate(()=>{
      const proto=CanvasRenderingContext2D.prototype, draw=proto.drawImage;
      window.mist=0;
      proto.drawImage=function(sprite,...args){
        if(this.canvas.classList.contains('cp-snow-scene') && sprite.width===32)window.mist++;
        return draw.call(this,sprite,...args);
      };
    });
    const mist=()=>page.evaluate(()=>window.mist);
    if (enabled) {
      await page.locator('[data-composer-surface-variant]').evaluate(box=>{
        const send=document.createElement('button');
        send.setAttribute('aria-label','Send');
        box.append(send);
        send.click();
      });
    } else {
      await page.locator('.ProseMirror').dispatchEvent('keydown',{key:'Enter',bubbles:true});
    }
    await page.clock.runFor(200);
    assert.equal(await mist(),0,'send intent alone should not emit particles');
    await taskStart(page);
    await page.clock.runFor(400);
    assert.ok(await mist()>0,'a real task emits snow mist');
    await page.clock.runFor(1200);
    const settled=await mist();
    await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
    await page.clock.runFor(300);
    assert.equal(await mist(),settled,'rescans must not repeat a burst');
  });
}

test('seasonal weather: Dock switches between pink petals and amber leaves, including automatic seasons',async t=>{
  const page=await weatherFixture(t,{weather:'auto',season:'spring'});
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=mascot]').evaluate(el=>el.click());
  const canvas=page.locator('.cp-snow-scene');
  const pick=async selector=>{
    await page.locator(selector).evaluate(el=>el.click());
    await page.clock.runFor(300);
  };
  const check=async mode=>{
    assert.equal(await canvas.getAttribute('data-weather'),mode);
    assert.equal(await page.locator('#codex-prism-mascot-host').getAttribute('data-weather'),mode);
    const colors=await canvas.evaluate(c=>{
      const data=c.getContext('2d').getImageData(0,0,c.width,132).data;
      let pink=0,amber=0;
      for(let i=0;i<data.length;i+=4){
        const [r,g,b,a]=data.subarray(i,i+4);
        if(a<50 || r<180)continue;
        if(b>g+8) pink++;
        if(g>b+30) amber++;
      }
      return {pink,amber};
    });
    assert.ok(mode==='sakura'?colors.pink>20:colors.amber>20,JSON.stringify(colors));
    const frame=await canvas.evaluate(c=>c.toDataURL());
    await page.clock.runFor(500);
    assert.ok(await canvas.evaluate((c,prev)=>c.toDataURL()!==prev,frame));
  };
  await check('sakura');
  await pick('[data-season-choice=autumn]');
  await check('leaves');
  await pick('[data-weather-choice=sakura]');
  await pick('[data-season-choice=off]');
  await check('sakura');
  await pick('[data-weather-choice=leaves]');
  await check('leaves');
  await pick('[data-weather-choice=off]');
  assert.equal(await canvas.count(),0);
});

for(const weather of ['sakura','leaves','rain','fireflies','snow']){
  test('seasonal weather: '+weather+' reaction follows actual weather and yields to input',async t=>{
    const page=await weatherFixture(t,{weather,season:'off',sleepOnIdle:false});
    await page.clock.runFor(9000);
    const pet=page.locator('[data-mascot-id][data-cp-weather-reaction]');
    for(let i=0;i<20 && !await pet.count();i++)await page.clock.runFor(100);
    assert.equal(await pet.count(),1);
    assert.equal(await pet.getAttribute('data-cp-weather-reaction'),weather);
    const start=await weatherPaints(page);
    const frame=()=>pet.locator('canvas').evaluate(c=>c.toDataURL());
    const before=await frame();
    const frames=new Set([before]);
    for(let i=0;i<10;i++){
      await page.clock.runFor(50);
      frames.add(await frame());
    }
    assert.ok(frames.size>=(weather==='fireflies' ? 9 : 3),String(frames.size));
    assert.ok(await weatherPaints(page)>start,'weather moves while the pet reacts');
    await page.locator('.ProseMirror').dispatchEvent('beforeinput',{data:'x'});
    assert.equal(await pet.count(),0);
  });
}

test('seasonal weather: snow tracks fade after walking and are cleared on task start',async t=>{
  const page=await weatherFixture(t,{weather:'snow',season:'off',sleepOnIdle:false});
  const tracks=page.locator('.cp-snow-track');
  await page.clock.runFor(8000);
  const count=await tracks.count();
  assert.ok(count>0 && count<=4);
  const first=await tracks.first().evaluate(el=>{ window.track=el;return +el.style.opacity; });
  await page.clock.runFor(300);
  assert.ok(await page.evaluate(prev=>!window.track.isConnected || +window.track.style.opacity<prev,first));
  await taskStart(page);
  await page.clock.runFor(300);
  assert.equal(await tracks.count(),0);
  assert.equal(await page.locator('[data-cp-weather-reaction]').count(),0);
});

test('weather: leaves keep drifting through rest and after the pet reaction, but stop on blur',async t=>{
  const page=await weatherFixture(t,{weather:'leaves',sleepOnIdle:false},{blurSaver:true});
  await page.addStyleTag({content:'#codex-prism-mascot-host { width:160px }'});
  const sky=page.locator('.cp-snow-scene');
  const snapshot=()=>sky.evaluate(el=>el.toDataURL());
  await page.clock.runFor(5200);
  assert.equal(await page.locator('#codex-prism-mascot-host[data-cp-resting]').count(),1);
  const idle=await snapshot();
  await page.clock.runFor(500);
  assert.ok(await snapshot()!==idle,'leaves should move while the pets rest');
  await page.clock.runFor(1300);
  assert.equal(await page.locator('[data-cp-weather-reaction=leaves]').count(),1);
  await page.clock.runFor(2500);
  assert.equal(await page.locator('[data-cp-weather-reaction]').count(),0);
  const done=await snapshot();
  await page.clock.runFor(1000);
  assert.ok(await snapshot()!==done);
  const focus=focused=>page.evaluate(value=>{
    Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>value});
    window.dispatchEvent(new Event(value?'focus':'blur'));
  },focused);
  await focus(false);
  const stopped=await weatherPaints(page);
  await page.clock.runFor(1000);
  assert.equal(await weatherPaints(page),stopped);
  await focus(true);
  await page.clock.runFor(300);
  assert.ok(await weatherPaints(page)>stopped);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hidden=await weatherPaints(page);
  await page.clock.runFor(1000);
  assert.equal(await weatherPaints(page),hidden);
});

test('weather: automatic autumn leaves and dusk fireflies both animate while idle',async t=>{
  const page=await weatherFixture(t,{enabled:false,weather:'auto',season:'autumn',daypart:'auto'});
  await page.clock.runFor(5200);
  const start=await weatherPaints(page);
  await page.clock.runFor(1000);
  assert.equal(await page.locator('.cp-snow-scene[data-weather=leaves]').count(),1);
  assert.ok(await weatherPaints(page)>start);
  await page.clock.runFor(2000);
  assert.equal(await page.locator('.cp-snow-scene[data-weather=fireflies]').count(),1);
  const dusk=await weatherPaints(page);
  await page.clock.runFor(1000);
  assert.ok(await weatherPaints(page)>dusk);
});

test('weather: petals drift before, during and after a stationary reaction',async t=>{
  const page=await weatherFixture(t,{weather:'sakura',sleepOnIdle:false});
  await page.addStyleTag({content:'#codex-prism-mascot-host { width:160px }'});
  const active=page.locator('[data-cp-weather-reaction=sakura]');
  await page.clock.runFor(5200);
  const idle=await weatherPaints(page);
  await page.clock.runFor(550);
  assert.ok(await weatherPaints(page)>idle);
  for(let i=0;i<20 && !await active.count();i++)await page.clock.runFor(100);
  assert.equal(await active.count(),1);
  const reacting=await weatherPaints(page);
  await page.clock.runFor(1600);
  assert.equal(await active.count(),1);
  assert.ok(await weatherPaints(page)>reacting);
  await page.clock.runFor(300);
  assert.equal(await active.count(),0);
  const done=await weatherPaints(page);
  await page.clock.runFor(1500);
  assert.ok(await weatherPaints(page)>done);
});

test('seasonal weather: small lanes allow a stationary reaction but reduced motion and performance mode suppress it',async t=>{
  for(const settings of [{},{performanceMode:true},{motionLevel:'reduced'}]){
    const page=await strollFixture(t,{...settings,mascot:{...workSettings.mascot,weather:'leaves',season:'autumn'}},160);
    const home=await petXs(page);
    await page.clock.runFor(7200);
    const active=page.locator('[data-cp-weather-reaction=leaves]');
    assert.equal(await active.count(),settings.performanceMode || settings.motionLevel ? 0 : 1);
    assert.deepEqual(await petXs(page),home);
    await page.clock.runFor(2200);
    assert.equal(await active.count(),0);
  }
});

test('little world changes by local time, supports pinned scenes and releases with the stage',async t=>{
  const page=await fixture(t,{...workSettings,mascot:{...workSettings.mascot,habitat:'lamp',winter:true,snow:false}});
  page.setDefaultTimeout(3000);
  const world=page.locator('canvas.cp-pet-world');
  await world.waitFor();
  const time=async (month,hour)=>page.evaluate(([m,h])=>{
    Date.now=()=>new Date(2026,m-1,1,h).getTime();
    window.dispatchEvent(new Event('focus'));
  },[month,hour]);
  const frame=()=>world.evaluate(el=>el.toDataURL());
  const seasons=new Set();
  for(const [m,season] of [[3,'spring'],[6,'summer'],[9,'autumn'],[12,'winter']]){
    await time(m,8);
    assert.equal(await world.getAttribute('data-season'),season);
    seasons.add(await frame());
  }
  assert.equal(seasons.size,4);
  const hours=new Set();
  for(const h of [5,8,12,14,17,20]){
    await time(12,h);
    hours.add(await frame());
  }
  assert.equal(hours.size,6);
  assert.equal(await world.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=mascot]').click();
  await page.locator('[data-season-choice=spring]').click();
  await page.locator('[data-period-choice=dusk]').click();
  await page.waitForSelector('.cp-pet-world[data-period=dusk]');
  await time(7,12);
  assert.equal(await world.getAttribute('data-season'),'spring');
  assert.equal(await world.getAttribute('data-period'),'dusk');
  assert.equal(await page.locator('[data-habitat-mode=lamp]').count(),1);
  assert.equal(await page.locator('.cp-snow-scene').count(),0);
  await page.locator('[data-season-choice=off]').click();
  await world.waitFor({state:'detached'});
  await page.locator('[data-season-choice=auto]').click();
  await world.waitFor();
  assert.equal(await world.count(),1);
  await page.evaluate(()=>window.__codexPrismDispose());
  assert.equal(await world.count(),0);
});

test('hidden task details skip caption and file scans but preserve approvals and completion',async t=>{
  const hidden={...workSettings,taskIsland:false,petWorkbench:true,mascot:{enabled:false}};
  const page=await fixture(t,hidden);
  page.setDefaultTimeout(3000);
  await taskStart(page);
  await page.locator('.cp-task-flow').waitFor({state:'attached'});
  await afterLayout(page);
  const counts=await page.evaluate(async()=>{
    const root=document.getElementById('root'),turn=root.querySelector('article');
    const slot=turn.querySelector('[data-activity-text-slot]');
    const query=root.querySelectorAll,local=turn.querySelectorAll;
    let scans=0,queries=0;
    const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    try {
      root.querySelectorAll=function(s){if(s==='[data-composer-surface-variant]')scans++;return query.call(this,s);};
      turn.querySelectorAll=function(s){queries++;return local.call(this,s);};
      slot.firstChild.data='Reading file';
      await settle();
      slot.textContent='正在测试';
      await settle();
      turn.dataset.changedFileCount='6';
      turn.insertAdjacentHTML('beforeend','<span data-turn-summary-slot aria-label="Changed 6 files"></span>');
      await settle();
      return {scans,queries};
    } finally {
      delete root.querySelectorAll;
      delete turn.querySelectorAll;
    }
  });
  assert.deepEqual(counts,{scans:0,queries:0});
  await hostPatch(page,{...hidden,taskIsland:true});
  const island=page.locator('#codex-prism-task-island[data-phase=testing]');
  await island.waitFor();
  assert.match(await island.innerText(),/6 个文件/);
  await hostPatch(page,hidden);
  await page.evaluate(()=>{
    document.querySelector('article').insertAdjacentHTML('beforeend','<div data-approval-request></div>');
    document.querySelector('button[aria-label="停止"]').remove();
  });
  await afterLayout(page);
  assert.equal(await page.locator('.cp-task-flow:not([data-finish=true])').count(),1);
  await page.locator('article').evaluate(turn=>{
    turn.querySelector('[data-approval-request]').remove();
    turn.dataset.turnStatus='completed';
  });
  await page.locator('.cp-task-flow[data-finish=true]').waitFor({state:'attached'});
});

test('pet crew changes tools across live stages even with the task island hidden',async t=>{
  const page=await fixture(t,{...workSettings,taskIsland:false,mascot:{...workSettings.mascot,group:'quad',winter:true}});
  await taskStart(page);
  const pose=async (kind,action)=>page.waitForSelector(
    `[data-mascot-id="${kind}"][data-work-pose="${action}"]`,{state:'attached',timeout:2600});
  await pose('dragon','taskDesk');
  await pose('cat','taskScan');
  await pose('clawd','taskKeys');
  await pose('whale','taskBook');
  const change=caption=>page.locator('[data-activity-text-slot]').evaluate((n,s)=>n.textContent=s,caption);
  for(const [caption,action] of [['正在搜索','taskScan'],['Reading file','taskBook'],['Running command','taskRun'],
      ['正在测试','taskLab'],['等待确认','taskPermit'],['Working','taskKeys']]){
    await change(caption);
    await pose('dragon',action);
  }
  const signal=(method,total)=>page.evaluate(({method,total})=>window.dispatchEvent(new MessageEvent('message',{
    origin:window.location.origin,source:window,data:{type:'mcp-notification',method,params:{
      threadId:'pet-fixture',turnId:'one',tokenUsage:{total:{outputTokens:total}}}}
  })),{method,total});
  await signal('turn/started',0);
  await pose('dragon','taskThink');
  await signal('thread/tokenUsage/updated',0);
  await signal('thread/tokenUsage/updated',8);
  await pose('dragon','write');
  await change('正在测试');
  await pose('dragon','taskLab');
  await hostPatch(page,{petWorkbench:false});
  await page.waitForSelector('[data-work-pose]',{state:'detached',timeout:1500});
});

async function islandLayout(island) {
  return island.evaluate(async chip=>{
    await Promise.all(chip.getAnimations({subtree:true})
      .filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));
    const row=chip.querySelector('.cp-ti-row');
    const clipped=[...chip.querySelectorAll('.cp-status-title,.cp-status-clock,.cp-status-meta>span,.cp-ti-stat-lbl,.cp-ti-stat-val,.cp-ti-model')]
      .filter(n=>n.closest('.cp-ti-row') || chip.hasAttribute('data-expanded'))
      .filter(n=>n.getClientRects().length && (n.scrollWidth>n.clientWidth+1 ||
        n.getBoundingClientRect().right>chip.getBoundingClientRect().right+1))
      .map(n=>n.textContent);
    return {width:chip.offsetWidth,overflow:row.scrollWidth-row.clientWidth,clipped};
  });
}

test('island layout grows when live progress arrives and recovers after narrowing the pane',async t=>{
  const page=await fixture(t,{language:'zh-CN'});
  await taskStart(page);
  const island=page.locator('#codex-prism-task-island');
  const initial=await islandLayout(island);
  assert.deepEqual(initial.clipped,[]);
  await page.locator('article').evaluate(n=>{n.dataset.changedFileCount='12';n.dataset.testStatus='running';});
  await page.waitForSelector('#codex-prism-task-island[data-phase=testing]');
  await page.evaluate(()=>window.__codexPrismTelemetry({session:{turns:12,turnSteps:45,totalSteps:72}}));
  await page.waitForSelector('.cp-status-steps');
  const full=await islandLayout(island);
  assert.ok(full.width>initial.width,JSON.stringify({initial,full}));
  assert.deepEqual(full.clipped,[]);
  assert.equal(full.overflow,0);
  await page.setViewportSize({width:540,height:640});
  await page.waitForSelector('#codex-prism-task-island[data-compact]');
  const narrow=await islandLayout(island);
  assert.deepEqual(narrow.clipped,[]);
  assert.ok(narrow.width<=540-268-24);
  await page.setViewportSize({width:1280,height:720});
  await page.waitForSelector('#codex-prism-task-island:not([data-compact])');
  assert.deepEqual(await islandLayout(island),full);
  await page.evaluate(()=>window.__codexPrismTelemetry({session:{
    turns:12,turnSteps:45,totalSteps:72,activeTaskStartedAt:Date.now()-37800000
  }}));
  assert.match(await island.locator('.cp-status-clock').innerText(),/^10:/);
  const long=await islandLayout(island);
  assert.ok(long.width>full.width);
  assert.deepEqual(long.clipped,[]);
  await island.hover();
  await page.waitForSelector('#codex-prism-task-island[data-expanded]');
  const expanded=await islandLayout(island);
  assert.ok(expanded.width>=348 && expanded.width>=long.width);
  await page.setViewportSize({width:488,height:640});
  await page.waitForSelector('#codex-prism-task-island[data-compact]');
  assert.ok(await island.evaluate(n=>n.offsetWidth<=parseFloat(n.style.maxWidth)),
    'the expanded island must respect the new pane width even during animation');
  await island.hover();
  await page.waitForSelector('#codex-prism-task-island[data-expanded]');
  const small=await islandLayout(island);
  assert.ok(small.width<=488-268-24);
  assert.deepEqual(small.clipped,[],JSON.stringify(small));
});

test('island layout keeps the clock, status and expanded details legible with long metrics',async t=>{
  const page=await fixture(t,{language:'en'});
  await page.emulateMedia({reducedMotion:'reduce'});
  await taskStart(page);
  const island=page.locator('#codex-prism-task-island');
  await island.waitFor();
  await page.locator('article').evaluate(n=>{
    n.dataset.changedFileCount='12345';n.dataset.testStatus='failed';n.dataset.approvalPending='true';
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=approval]');
  await page.evaluate(()=>window.__codexPrismTelemetry({session:{
    turns:12345,turnSteps:12345,totalSteps:23456,activeTaskStartedAt:Date.now()-37800000
  }}));
  await island.hover();
  await page.waitForSelector('#codex-prism-task-island[data-expanded]');
  const open=await islandLayout(island);
  assert.deepEqual(open.clipped,[],JSON.stringify(open));
  assert.equal(open.overflow,0);
  assert.match(await island.locator('.cp-ti-stats').innerText(),/12,345/);
  assert.doesNotMatch(await island.innerText(),/23456/);
  await page.mouse.move(0,0);
  await page.waitForSelector('#codex-prism-task-island:not([data-expanded])');
  const closed=await islandLayout(island);
  assert.deepEqual(closed.clipped,[]);
  assert.equal(closed.overflow,0);
  assert.ok(await island.locator('.cp-fail').evaluate(n=>{
    const metric=n.getBoundingClientRect(),line=n.parentElement.getBoundingClientRect();
    return metric.width>0 && metric.bottom<=line.bottom && metric.right<=line.right;
  }),'test failure should stay on the visible line ahead of secondary counts');
});

test('island pins, ignores drag, closes on Escape and keeps the drawer reachable in a split pane',async t=>{
  const page=await fixture(t,{language:'zh-CN'});
  page.setDefaultTimeout(2500);
  await taskStart(page);
  const island=page.locator('#codex-prism-task-island'),row=island.locator('.cp-ti-row');
  await island.waitFor();
  await island.dispatchEvent('pointerenter',{buttons:1});
  await page.waitForTimeout(200);
  assert.equal(await island.getAttribute('data-expanded'),null);
  await island.evaluate(n=>{
    const dataTransfer=new DataTransfer();
    dataTransfer.items.add(new File(['a'],'test.txt'));
    n.dispatchEvent(new DragEvent('dragenter',{bubbles:true,dataTransfer}));
    n.dispatchEvent(new PointerEvent('pointerenter',{buttons:0}));
  });
  await page.waitForTimeout(230);
  assert.equal(await island.getAttribute('data-expanded'),null);
  await page.evaluate(()=>window.dispatchEvent(new DragEvent('drop')));
  await island.dispatchEvent('pointerenter',{buttons:0});
  await page.waitForSelector('#codex-prism-task-island[data-expanded]');
  await row.click();
  await page.mouse.move(0,0);
  await page.waitForTimeout(350);
  assert.equal(await row.getAttribute('aria-pressed'),'true');
  await island.locator('.cp-ti-scroll-btn').click();
  assert.equal(await island.getAttribute('data-expanded'),'1');
  await page.setViewportSize({width:488,height:212});
  await page.waitForSelector('#codex-prism-task-island[data-compact]');
  await islandLayout(island);
  assert.ok(await island.evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight-6));
  await island.locator('.cp-ti-scroll-btn').click();
  await page.keyboard.press('Escape');
  assert.equal(await island.getAttribute('data-expanded'),null);
  await row.focus();
  await page.keyboard.press('Enter');
  assert.equal(await row.getAttribute('aria-pressed'),'true');
  await row.click();
  assert.equal(await row.getAttribute('aria-pressed'),'false');
});

for (const exit of ['window exit','missing final dragleave']) {
  test('island recovers hover after a file drag with '+exit,async t=>{
    const page=await fixture(t,{language:'zh-CN'});
    await taskStart(page);
    const island=page.locator('#codex-prism-task-island');
    await island.waitFor();
    await island.evaluate(n=>{
      const dataTransfer=new DataTransfer();
      dataTransfer.items.add(new File(['a'],'test.txt'));
      const drag=(node,type,relatedTarget=null)=>node.dispatchEvent(new DragEvent(type,{bubbles:true,dataTransfer,relatedTarget}));
      const child=document.body.appendChild(document.createElement('div'));
      drag(document.body,'dragenter');
      drag(child,'dragenter',document.body);
      drag(document.body,'dragleave',child);
      child.remove(); // Its dragleave can no longer reach the window.
      drag(n,'dragenter',child);
      n.dispatchEvent(new PointerEvent('pointerenter',{buttons:0}));
    });
    await page.waitForTimeout(230);
    assert.equal(await island.getAttribute('data-expanded'),null);
    if (exit==='window exit') {
      await island.dispatchEvent('dragleave',{relatedTarget:null});
      await island.dispatchEvent('pointerenter',{buttons:0});
    } else {
      await island.hover();
    }
    await page.waitForSelector('#codex-prism-task-island[data-expanded]',{timeout:1200});
  });
}

async function startIslandStream(t,settings={}) {
  const page=await fixture(t,{language:'zh-CN',...settings});
  page.setDefaultTimeout(3000);
  await taskStart(page);
  const island=page.locator('#codex-prism-task-island');
  await island.waitFor();
  await page.evaluate(()=>{
    window.sendIsland=(method,params={})=>window.dispatchEvent(new MessageEvent('message',{
      origin:location.origin,source:window,data:{type:'mcp-notification',method,params:{threadId:'fixture',turnId:'one',...params}}
    }));
    window.hideIsland=value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    };
    sendIsland('turn/started');
  });
  return {page,island};
}

async function openIslandDetails(island) {
  await island.evaluate(node=>{
    if(!node.hasAttribute('data-expanded'))node.querySelector('.cp-ti-row').click();
  });
}

async function trackedIsland(t) {
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>{
    const row=document.createElement('div');
    row.dataset.appActionSidebarThreadId='fixture';
    row.dataset.appActionSidebarThreadSelected='true';
    document.querySelector('aside').append(row);
    document.querySelector('article').dataset.turnId='one';
    document.querySelector('article').dataset.changedFileCount='1';
    sendIsland('turn/plan/updated',{plan:[{status:'completed'},{status:'inProgress'}]});
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:120},last:{outputTokens:20}}});
  });
  await page.waitForFunction(()=>document.querySelector('.cp-status-files')?.textContent==='1 个文件');
  return {page,island};
}

test('island keeps the foreground stream when sidebar and transcript IDs are absent',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>{
    sendIsland('turn/plan/updated',{plan:[{status:'pending'}]});
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:100}}});
    const other={threadId:'other',turnId:'two'};
    sendIsland('turn/started',other);
    sendIsland('thread/tokenUsage/updated',{...other,tokenUsage:{total:{outputTokens:999},last:{outputTokens:77}}});
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:130}}});
  });
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+30 tok');
  assert.equal(await island.locator('.cp-status-steps').textContent(),'0/1 步');
  assert.equal(await island.locator('.cp-ti-background').textContent(),'另有 1 个任务');
});

test('island retains pin and metrics across a same-turn composer remount',async t=>{
  const {page,island}=await trackedIsland(t);
  await island.locator('.cp-ti-row').click();
  await page.mouse.move(0,0);
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.replaceWith(box.cloneNode(true));
    document.querySelector('article').dataset.changedFileCount='2';
  });
  await page.waitForFunction(()=>document.querySelectorAll('.cp-ti-stat-val')[3]?.textContent==='2 文件');
  assert.equal(await island.getAttribute('data-pinned'),'1');
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+20 tok');
  assert.equal(await island.locator('.cp-status-steps').textContent(),'1/2 步');
});

test('island follows the replacement frame when the detached sidebar changes',async t=>{
  const {page,island}=await trackedIsland(t);
  await island.locator('.cp-ti-row').click();
  await page.mouse.move(0,0);
  await page.evaluate(()=>{
    const old=document.querySelector('[data-app-shell-frame]');
    old.replaceWith(old.cloneNode(true));
    old.querySelector('[data-app-action-sidebar-thread-id]').dataset.appActionSidebarThreadId='other';
    document.querySelector('article').dataset.changedFileCount='2';
  });
  await page.waitForFunction(()=>document.querySelectorAll('.cp-ti-stat-val')[3]?.textContent==='2 文件');
  assert.equal(await island.getAttribute('data-pinned'),'1');
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+20 tok');
});

test('island uses the registered host start before the next transcript mounts',async t=>{
  const {page,island}=await trackedIsland(t);
  await page.evaluate(()=>sendIsland('turn/started',{turnId:'two',turn:{id:'two',startedAtMs:Date.now()-67000}}));
  assert.equal(await island.locator('.cp-status-clock').textContent(),'1:07');
  await page.evaluate(()=>{
    document.querySelector('button[aria-label="停止"]').remove();
    document.querySelector('article').dataset.turnStatus='completed';
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=done]');
  await page.evaluate(()=>{
    document.querySelector('[data-app-action-sidebar-thread-id]').dataset.appActionSidebarThreadId='another';
    sendIsland('turn/started',{threadId:'another',turnId:'three'});
  });
  await taskStart(page);
  await page.locator('article').last().evaluate(n=>n.dataset.turnId='three');
  await page.waitForSelector('#codex-prism-task-island[data-phase=editing]');
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-background').textContent(),'','DOM completion retires the registered record');
});

test('island accepts a new turn ahead of its transcript and retires old telemetry',async t=>{
  const {page,island}=await trackedIsland(t);
  await page.evaluate(()=>{
    const old={session:{threadId:'fixture',turnSteps:9,activeTaskStartedAt:Date.now()-120000}};
    window.__codexPrismTelemetry(old);
    sendIsland('turn/started',{turnId:'two'});
    sendIsland('turn/plan/updated',{turnId:'two',plan:[{status:'pending'}]});
    sendIsland('thread/tokenUsage/updated',{turnId:'two',tokenUsage:{total:{outputTokens:150}}});
    window.__codexPrismTelemetry(old);
    document.querySelector('article').dataset.changedFileCount='2';
  });
  await openIslandDetails(island);
  await page.waitForFunction(()=>document.querySelectorAll('.cp-ti-stat-val')[3]?.textContent==='2 文件');
  await page.evaluate(()=>{
    sendIsland('turn/plan/updated',{plan:[{status:'completed'}]});
    document.querySelector('article').dataset.turnId='two';
    document.querySelector('article').dataset.changedFileCount='3';
  });
  await page.waitForFunction(()=>document.querySelectorAll('.cp-ti-stat-val')[3]?.textContent==='3 文件');
  assert.equal(await island.locator('.cp-status-steps').textContent(),'0/1 步');
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+30 tok');
  assert.equal(await island.locator('.cp-ti-stat-val').nth(4).textContent(),'—');
  assert.match(await island.locator('.cp-status-clock').textContent(),/^0:0/);
  await page.evaluate(()=>window.__codexPrismTelemetry({session:{threadId:'fixture',turnSteps:1,activeTaskStartedAt:Date.now()}}));
  assert.equal(await island.locator('.cp-ti-stat-val').nth(4).textContent(),'1');
});

test('island accepts the first packet after completion before a new transcript mounts',async t=>{
  const {page,island}=await trackedIsland(t);
  await page.evaluate(()=>{
    document.querySelector('button[aria-label="停止"]').remove();
    document.querySelector('article').dataset.turnStatus='completed';
    sendIsland('turn/completed',{turn:{id:'one',status:'completed'}});
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=done]');
  await page.evaluate(()=>{
    sendIsland('turn/started',{turnId:'two'});
    sendIsland('turn/plan/updated',{turnId:'two',plan:[{status:'in_progress'}]});
    sendIsland('thread/tokenUsage/updated',{turnId:'two',tokenUsage:{total:{outputTokens:150}}});
  });
  await taskStart(page);
  await page.locator('article').last().evaluate(n=>n.dataset.turnId='two');
  await page.waitForSelector('#codex-prism-task-island[data-phase=editing]');
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+30 tok');
  assert.equal(await island.locator('.cp-status-steps').textContent(),'0/1 步');
});

test('island clock advances without replacing its text node', async t => {
  const {page, island} = await startIslandStream(t);
  const clock = island.locator('.cp-status-clock');
  const original = await clock.evaluateHandle(el => el.firstChild);
  const initial = await clock.textContent();
  await page.waitForFunction(value => document.querySelector('.cp-status-clock')?.textContent !== value, initial);
  assert.equal(await clock.evaluate((el, old) => el.firstChild === old, original), true);
});

test('island restores elapsed time without transcript ID or telemetry',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.waitForFunction(()=>document.querySelector('.cp-status-clock').textContent!=='0:00');
  await page.evaluate(()=>hideIsland(true));
  await page.waitForTimeout(1050);
  await page.evaluate(()=>hideIsland(false));
  await island.waitFor();
  assert.ok(Number((await island.locator('.cp-status-clock').textContent()).split(':')[1])>=2);
});

for(const language of ['zh-CN','en'])test('island avoids partially clipped narrow metrics in '+language,async t=>{
  const {page,island}=await startIslandStream(t,{language});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(lang=>{
    const turn=document.querySelector('article');
    turn.dataset.testStatus='failed';
    turn.dataset.approvalPending='true';
    window.__codexPrismTelemetry({session:{turnSteps:123,activeTaskStartedAt:Date.now()-37800000}});
    if(lang==='en')sendIsland('turn/plan/updated',{plan:Array.from({length:12},(_,i)=>({status:i<10?'completed':'pending'}))});
  },language);
  await page.waitForSelector('#codex-prism-task-island[data-phase=approval]');
  await island.locator('.cp-ti-row').click();
  await page.mouse.move(0,0);
  for(const width of [466,488,550,560,580,628,650,960]){
    await page.setViewportSize({width,height:840});
    await page.waitForFunction(w=>document.querySelector('.cp-task-island').style.maxWidth===Math.min(416,w-292)+'px',width);
    const layout=await islandLayout(island);
    assert.deepEqual(layout.clipped,[],JSON.stringify({width,layout}));
    assert.equal(layout.overflow,0);
    assert.ok(await island.locator('.cp-fail').isVisible());
    assert.ok(await island.locator('.cp-ti-pin').isVisible());
    if(width<550)assert.ok(await island.evaluate(n=>{
      const pin=n.querySelector('.cp-ti-pin').getBoundingClientRect();
      const clock=n.querySelector('.cp-status-clock').getBoundingClientRect();
      return pin.bottom<=clock.top;
    }),'the compact pin stays above the clock');
    assert.ok(await island.locator('.cp-status-meta').evaluate((meta,wide)=>{
      const r=meta.getBoundingClientRect(),s=meta.firstElementChild.getBoundingClientRect();
      return (!wide && (!s.width || s.top>=r.bottom)) || (s.width>0 && s.right<=r.right+0.5 && s.bottom<=r.bottom+0.5);
    },width===960),'show the complete metric or omit it');
  }
});

test('island credits the first nonzero response without counting historical tokens',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>{
    document.querySelector('[data-activity-text-slot]').textContent='Working';
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{
      total:{outputTokens:925,reasoningOutputTokens:340},last:{outputTokens:25,reasoningOutputTokens:10}
    }});
  });
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+25 tok');
  await page.waitForSelector('#codex-prism-task-island[data-phase=generating]');
});

for(const deepSleep of [true,false])test('island preserves hidden usage, plan and completion with deep sleep '+deepSleep,async t=>{
  const {page,island}=await startIslandStream(t,{deepSleep});
  await page.evaluate(()=>{
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:400}}});
    hideIsland(true);
    sendIsland('turn/plan/updated',{plan:[{status:'completed'},{status:'inProgress'}]});
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:460}}});
    sendIsland('turn/started',{threadId:'another',turnId:'other'});
    sendIsland('thread/tokenUsage/updated',{threadId:'another',turnId:'other',tokenUsage:{total:{outputTokens:999}}});
  });
  assert.equal(await island.count(),0);
  await page.evaluate(()=>hideIsland(false));
  await island.waitFor();
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+60 tok');
  assert.equal(await island.locator('.cp-ti-fraction').textContent(),'1/2');
  await page.evaluate(()=>{
    hideIsland(true);
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:478}}});
    sendIsland('turn/completed',{turn:{id:'one',status:'completed'}});
    document.querySelector('button[aria-label="停止"]').remove();
    document.querySelector('article').dataset.turnStatus='completed';
    hideIsland(false);
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=done]');
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+78 tok');
  assert.equal(await island.locator('.cp-ti-fraction').textContent(),'1/2');
  assert.match(await island.locator('.cp-status-clock').textContent(),/^0:0\d$/);
  await taskStart(page);
  await page.waitForSelector('#codex-prism-task-island[data-phase=editing]');
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'—');
  assert.equal(await island.locator('.cp-status-steps').textContent(),'');
});

test('island never replays an already displayed return on a second wake',async t=>{
  const {page,island}=await startIslandStream(t,{deepSleep:true});
  await page.evaluate(()=>{
    hideIsland(true);
    sendIsland('turn/completed',{turn:{id:'one',status:'completed'}});
    document.querySelector('button[aria-label="停止"]').remove();
    document.querySelector('article').dataset.turnStatus='completed';
    hideIsland(false);
  });
  await page.waitForSelector('#codex-prism-task-island[data-return-pulse]');
  await page.evaluate(()=>{hideIsland(true);hideIsland(false);window.dispatchEvent(new Event('focus'));});
  assert.equal(await island.count(),0);
});

for(const [status,phase] of [['completed','done'],['failed','error'],['interrupted','stopped']]){
  test('island freezes the '+phase+' clock on wake before terminal status expires',async t=>{
    const {page,island}=await startIslandStream(t,{deepSleep:false});
    await page.evaluate(status=>{
      window.__codexPrismTelemetry({session:{activeTaskStartedAt:Date.now()-2000}});
      hideIsland(true);
      sendIsland('turn/completed',{turn:{id:'one',status}});
      document.querySelector('button[aria-label="停止"]').remove();
      document.querySelector('article').dataset.turnStatus=status;
      hideIsland(false);
    },status);
    await page.waitForSelector('#codex-prism-task-island[data-phase='+phase+']');
    assert.equal(await island.locator('.cp-status-clock').textContent(),'0:02');
    assert.equal(await island.getAttribute('data-return-pulse'),null);
  });
}

test('island preserves a foreground finish across hiding without a completion notification',async t=>{
  const {page,island}=await startIslandStream(t,{deepSleep:false});
  await page.evaluate(()=>{
    window.__codexPrismTelemetry({session:{activeTaskStartedAt:Date.now()-2000}});
    document.querySelector('button[aria-label="停止"]').remove();
    document.querySelector('article').dataset.turnStatus='completed';
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=done]');
  await page.evaluate(()=>hideIsland(true));
  await page.waitForTimeout(1100);
  await page.evaluate(()=>hideIsland(false));
  await island.waitFor();
  assert.equal(await island.locator('.cp-status-clock').textContent(),'0:02');
  assert.equal(await island.getAttribute('data-return-pulse'),null);
});

test('island follows a new turn during sleep and discards it when the selected thread changes',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>{
    const row=document.createElement('div');
    row.dataset.appActionSidebarThreadId='fixture';
    row.dataset.appActionSidebarThreadSelected='true';
    document.querySelector('aside').append(row);
    sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:100}}});
    hideIsland(true);
    sendIsland('turn/started',{turnId:'two'});
    sendIsland('turn/plan/updated',{turnId:'two',plan:[{status:'pending'}]});
    sendIsland('thread/tokenUsage/updated',{turnId:'two',tokenUsage:{total:{outputTokens:122}}});
    sendIsland('turn/completed',{turn:{id:'one',status:'completed'}});
    hideIsland(false);
  });
  await island.waitFor();
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+22 tok');
  assert.equal(await island.locator('.cp-ti-fraction').textContent(),'0/1');
  await page.evaluate(()=>{
    hideIsland(true);
    document.querySelector('[data-app-action-sidebar-thread-id]').dataset.appActionSidebarThreadId='other';
    hideIsland(false);
  });
  await island.waitFor();
  await openIslandDetails(island);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'—');
  assert.equal(await island.locator('.cp-ti-plan').isVisible(),false);
});

test('island translates a pinned drawer in place and fits wrapped details in tall panes',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>{
    const model=document.createElement('span');
    model.dataset.modelSelectionLabel='';
    model.textContent='GPT-5.3 Codex · Extra High';
    document.querySelector('[data-composer-surface-variant]').append(model);
    sendIsland('turn/plan/updated',{plan:[{status:'pending'}]});
    sendIsland('turn/started',{threadId:'second',turnId:'two'});
  });
  await island.locator('.cp-ti-row').click();
  await hostPatch(page,{language:'en',mascot:{enabled:false}});
  await page.waitForFunction(()=>document.querySelector('.cp-status-title').textContent==='Editing');
  assert.deepEqual(await island.locator('.cp-ti-stat-lbl').allTextContents(),['Output','Speed','Cache','Changes','Tool calls','Context']);
  assert.equal(await island.locator('[role=progressbar]').getAttribute('aria-label'),'Task plan');
  assert.equal(await island.locator('.cp-ti-row').getAttribute('title'),'Unpin');
  assert.equal(await island.locator('.cp-ti-scroll-btn').textContent(),'Latest ↓');
  assert.equal(await island.locator('.cp-ti-stat-lbl svg').count(),1);
  await page.setViewportSize({width:488,height:900});
  await page.waitForSelector('#codex-prism-task-island[data-tiny]');
  await islandLayout(island);
  const dimensions=await island.locator('.cp-ti-detail-inner').evaluate(n=>[n.clientHeight,n.scrollHeight]);
  assert.ok(dimensions[1]>166 && dimensions[1]<=dimensions[0]+1,JSON.stringify(dimensions));
});

test('island refreshes the model on open and selection without scanning on token bursts',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    const model=document.createElement('span');
    model.dataset.modelSelectionLabel='';
    model.textContent='GPT-5.3 Codex';
    box.append(model);
  });
  await island.locator('.cp-ti-row').click();
  assert.match(await island.locator('.cp-ti-model').textContent(),/GPT-5.3/);
  await page.locator('[data-model-selection-label]').evaluate(n=>n.textContent='GPT-5.4');
  await page.waitForFunction(()=>document.querySelector('.cp-ti-model').textContent.includes('GPT-5.4'));
  const result=await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]'),select=box.querySelector.bind(box);
    let scans=0;
    box.querySelector=s=>{if(s.includes('data-model-selection-label'))scans++;return select(s);};
    for(let outputTokens=0;outputTokens<=5;outputTokens++)
      sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens}}});
    return [scans,document.querySelector('.cp-ti-stat-val').getAnimations().length];
  });
  assert.deepEqual(result,[0,0]);
});

test('island draws real plan and inline speed samples only with motion and power available',async t=>{
  const page=await fixture(t,{language:'zh-CN'});
  page.setDefaultTimeout(3000);
  await taskStart(page);
  const island=page.locator('#codex-prism-task-island');
  await island.waitFor();
  await page.evaluate(()=>{
    window.notifyIsland=(method,params={})=>window.dispatchEvent(new MessageEvent('message',{
      origin:location.origin,source:window,data:{type:'mcp-notification',method,params:{threadId:'fixture',turnId:'one',...params}}
    }));
    window.sampleIsland=outputTokens=>notifyIsland('thread/tokenUsage/updated',{tokenUsage:{
      total:{outputTokens,inputTokens:10000},last:{inputTokens:100,cachedInputTokens:85,totalTokens:120},modelContextWindow:200
    }});
    notifyIsland('turn/started');
    notifyIsland('turn/plan/updated',{plan:[{status:'completed'},{status:'inProgress'}]});
    sampleIsland(0);
  });
  await island.locator('.cp-ti-row').click();
  assert.equal(await island.locator('[role=progressbar]').getAttribute('aria-valuenow'),'1');
  assert.equal(await island.locator('[role=progressbar]').getAttribute('aria-valuemax'),'2');
  for(const value of [10,17,31]){
    await page.waitForTimeout(215);
    await page.evaluate(v=>sampleIsland(v),value);
  }
  await islandLayout(island);
  const path=island.locator('.cp-ti-stat-lbl svg path');
  assert.match(await path.getAttribute('d'),/L/);
  const history=await path.getAttribute('d');
  await page.waitForFunction(()=>document.querySelectorAll('.cp-ti-stat-val')[1].textContent==='—',null,{timeout:5200});
  assert.equal(await path.getAttribute('d'),history);
  assert.ok(await island.evaluate(n=>n.offsetHeight<=204));
  assert.match(await island.innerText(),/60%/);
  await page.evaluate(()=>sampleIsland(12860));
  await page.waitForFunction(()=>document.querySelector('.cp-ti-stat-val').textContent==='+12,860 tok');
  for(const width of [580,488]){
    await page.setViewportSize({width,height:640});
    await page.waitForFunction(w=>document.querySelector('.cp-task-island').offsetWidth===w-268-24,width);
    await islandLayout(island);
    const metrics=await island.locator('.cp-ti-detail-inner').evaluate(n=>({
      full:n.scrollHeight<=n.clientHeight+1, height:n.closest('.cp-task-island').offsetHeight,
      singleLine:n.querySelector('svg').parentElement.offsetHeight<=14
    }));
    assert.ok(metrics.full && metrics.singleLine && metrics.height<=200, JSON.stringify({width,metrics}));
  }
  await page.locator('article').evaluate(n=>{n.dataset.approvalPending='true';n.dataset.testStatus='failed';});
  await page.waitForSelector('#codex-prism-task-island[data-phase=approval]');
  assert.equal(await island.locator('.cp-ti-stat-val').nth(1).textContent(),'—');
  assert.equal(await path.getAttribute('d'),null);
  await page.setViewportSize({width:488,height:600});
  await page.waitForSelector('#codex-prism-task-island[data-compact]');
  assert.ok(await island.locator('.cp-fail').isVisible());
  assert.ok(await island.evaluate(n=>n.getAnimations({subtree:true}).some(a=>a.animationName==='cp-ti-attention')));
  await hostPatch(page,{performanceMode:true,mascot:{enabled:false}});
  await page.waitForSelector('#codex-prism-task-island[data-still]');
  await page.evaluate(()=>sampleIsland(48));
  assert.equal(await path.getAttribute('d'),null);
  assert.equal(await island.evaluate(n=>n.getAnimations({subtree:true}).length),0);
  await page.evaluate(()=>{
    window.power=Object.assign(new EventTarget(),{charging:false});
    Object.defineProperty(navigator,'getBattery',{value:async()=>power});
  });
  await hostPatch(page,{batterySaver:true,mascot:{enabled:false}});
  await page.waitForSelector('[data-codex-prism-battery-saving]',{state:'attached'});
  await page.evaluate(()=>sampleIsland(58));
  assert.equal(await path.getAttribute('d'),null);
  assert.equal(await island.evaluate(n=>n.getAnimations({subtree:true}).length),0);
});

test('the island, a single perimeter sweep and workbench use live evidence and separate switches',async t=>{
  const page=await fixture(t,{...workSettings,effortGlow:true});
  await page.evaluate(()=>document.querySelector('[data-composer-surface-variant]').dataset.selectedReasoningEffort='high');
  await taskStart(page);
  const island=page.locator('#codex-prism-task-island'),pet=page.locator('#codex-prism-mascot-host');
  await page.waitForSelector('.cp-task-flow',{state:'attached',timeout:2200});
  assert.equal(await page.locator('.cp-task-flow').getAttribute('data-effort'),'high');
  await page.waitForSelector('[data-workbench="editing"]',{state:'attached',timeout:2200});
  assert.equal(await island.getAttribute('data-phase'),'editing');
  assert.equal(await island.evaluate(n=>getComputedStyle(n).pointerEvents),'auto');
  assert.doesNotMatch(await island.innerText(),/文件|通过/);
  assert.equal(await pet.getAttribute('data-task'),'idle');
  await hostPatch(page,{taskFlow:false});
  assert.equal(await page.locator('.cp-task-flow').count(),0);
  await page.evaluate(()=>{
    const t=document.querySelector('article');
    t.dataset.testStatus='running';t.dataset.changedFileCount='3';
  });
  await page.waitForSelector('[data-workbench="testing"]',{timeout:1800});
  assert.match(await island.innerText(),/3 个文件/);
  await hostPatch(page,{taskIsland:false});
  assert.equal(await island.count(),0);
  assert.equal(await pet.getAttribute('data-workbench'),'testing');
  await hostPatch(page,{petWorkbench:false});
  assert.equal(await pet.getAttribute('data-workbench'),null);
  assert.equal(await island.getAttribute('data-phase'),'testing');
  await hostPatch(page,{});
  await page.locator('article').evaluate(n=>n.dataset.approvalPending='true');
  await page.waitForSelector('[data-workbench="approval"]',{timeout:1800});
  await page.evaluate(()=>{
    const t=document.querySelector('article');
    t.dataset.approvalPending='false';t.dataset.testStatus='passed';t.dataset.turnStatus='completed';
    document.querySelector('button[aria-label="停止"]').remove();
  });
  await page.waitForSelector('.cp-task-flow[data-finish=true]',{state:'attached',timeout:1800});
  assert.equal(await island.getAttribute('data-phase'),'done');
  assert.match(await island.innerText(),/测试通过/);
  await page.waitForSelector('#codex-prism-task-island',{state:'detached',timeout:3600});
  assert.equal(await page.locator('.cp-task-flow').count(),0);
});
test('manual stop and reduced motion never trigger a success sweep',async t=>{
  const page=await fixture(t,workSettings);
  await page.emulateMedia({reducedMotion:'reduce'});
  await taskStart(page);
  await page.waitForSelector('#codex-prism-task-island[data-still]',{timeout:1800});
  assert.equal(await page.locator('.cp-task-flow,[data-workbench]').count(),0);
  await page.evaluate(()=>{
    const stop=document.querySelector('button[aria-label="停止"]');
    stop.click();stop.remove();
    document.querySelector('article').dataset.turnStatus='completed';
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase="stopped"]',{timeout:1800});
  assert.equal(await page.locator('.cp-task-flow').count(),0);
});

test('the dock persists each motion switch and previews stay local',async t=>{
  const page=await fixture(t,workSettings);
  await page.evaluate(()=>{
    window.requests=[];window.__codexPrismHostCall=s=>window.requests.push(JSON.parse(s));
    window.sends=0;document.querySelector('main').addEventListener('click',()=>window.sends++);
  });
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=motion]').click({timeout:2400});
  const presets=page.locator('[data-performance-presets] button');
  await presets.first().click({timeout:2000});
  const patch=()=>page.evaluate(()=>window.requests.filter(m=>m.type==='patchConfig').at(-1).patch);
  const original=(await patch()).performanceRestore;
  assert.equal(original.motionLevel,workSettings.motionLevel);
  await presets.last().click();
  assert.deepEqual((await patch()).performanceRestore,original);
  await page.locator('[data-performance-restore]').click();
  assert.deepEqual(await patch(),{...original,performanceRestore:null});
  const controls=page.locator('[data-setting]');
  assert.deepEqual((await controls.evaluateAll(list=>list.map(b=>b.dataset.setting))).sort(),
    ['adaptiveFps','highRefresh','longChat','deepSleep','taskFlow','effortGlow','taskIsland','petWorkbench','blurSaver','inputPriority','onDemand','smartVideo','freezeOnScroll','batterySaver'].sort());
  for(const key of await controls.evaluateAll(list=>list.map(b=>b.dataset.setting))){
    const control=page.locator('[data-setting="'+key+'"]');
    const before=await control.getAttribute('aria-checked')==='true';
    await control.click({timeout:2000});
    assert.equal(await control.getAttribute('aria-checked'),String(!before));
    assert.deepEqual(await page.evaluate(()=>window.requests.filter(m=>m.type==='patchConfig').at(-1)),{type:'patchConfig',patch:{[key]:!before}});
    await control.click({timeout:2000});
    assert.equal(await control.getAttribute('aria-checked'),String(before));
  }
  await page.locator('[data-activity=testing]').click();
  await page.waitForSelector('#codex-prism-task-island[data-phase=testing]',{timeout:1800});
  assert.match(await page.locator('#codex-prism-task-island').innerText(),/预览/);
  assert.equal(await page.evaluate(()=>window.sends),0);
  await page.evaluate(()=>window.__codexPrismDispose());
  assert.equal(await page.locator('.cp-task-flow,#codex-prism-task-island,#codex-prism-mascot-host').count(),0);
});

test('hidden windows release renderers, restore once and respect the opt-out',async t=>{
  const page=await fixture(t,workSettings);
  const hidden=flag=>page.evaluate(value=>{
    Object.defineProperty(document,'hidden',{configurable:true,value});
    document.dispatchEvent(new Event('visibilitychange'));
  },flag);
  const list=['.cp-horizon','.cp-glass-light','#codex-prism-lens-defs','#codex-prism-mascot-host'];
  const count=()=>page.evaluate(keys=>keys.map(k=>document.querySelectorAll(k).length),list);
  await taskStart(page);await page.waitForSelector('#codex-prism-task-island',{timeout:2000});
  const actor=await page.locator('[data-mascot-id=dragon]').elementHandle();
  const position=await actor.evaluate(el=>el.style.transform);
  const widths=()=>page.locator('.cp-pet-world,.cp-rig-mascot-canvas').evaluateAll(nodes=>nodes.map(n=>n.width));
  const awake=await widths();
  assert.equal(awake.length,2);
  assert.ok(awake.every(w=>w>0));
  for(let i=0;i<2;i++){
    await hidden(true);assert.deepEqual(await count(),[0,0,0,1]);
    assert.deepEqual(await widths(),[0,0]);
    assert.equal(await page.locator('.cp-prism-rim-cv,.cp-task-flow,#codex-prism-task-island').count(),0);
    await hidden(false);assert.deepEqual(await count(),[1,1,1,1]);
    assert.deepEqual(await widths(),awake);
    assert.ok(await actor.evaluate(el=>el.isConnected));
    assert.equal(await actor.evaluate(el=>el.style.transform),position);
    assert.equal(await page.locator('#codex-prism-task-island').count(),1);
    assert.equal(await page.locator('.cp-task-flow').count(),0);
  }
  await hostPatch(page,{deepSleep:false});
  await hidden(true);assert.deepEqual(await count(),[1,1,1,1]);
  await hidden(false);
  await page.evaluate(()=>window.__codexPrismDispose());
  await hidden(true);await hidden(false);
  assert.deepEqual(await count(),[0,0,0,0]);
});

test('long conversations bound bubble queries and keep native scroll height and selection',async t=>{
  const page=await fixture(t,workSettings);
  const rail=page.locator('[data-app-action-timeline-scroll]');
  const height=await rail.evaluate(el=>{
    el.style.cssText='height:100%;overflow:auto';
    const rows=Array.from({length:160},(_,i)=>'<section data-turn-transcript style="height:220px"><div data-user-message-bubble>Turn '+i+'</div></section>');
    el.insertAdjacentHTML('afterbegin',rows.join(''));
    return el.scrollHeight;
  });
  await page.waitForSelector('[data-cp-distant]',{state:'attached',timeout:2200});
  const visible=()=>page.locator('[data-turn-transcript]:not([data-cp-distant])').count();
  const n=await visible();
  assert.ok(n<16 && n>=4,String(n));
  await page.evaluate(()=>{
    const query=document.querySelectorAll;
    window.fullBubbles=0;
    document.querySelectorAll=function(selector){if(selector==='[data-user-message-bubble]')window.fullBubbles++;return query.call(this,selector)};
  });
  await rail.evaluate(el=>el.scrollTop=220*83);
  await page.waitForFunction(()=>document.querySelectorAll('section')[0].hasAttribute('data-cp-distant') && !document.querySelectorAll('section')[83].hasAttribute('data-cp-distant'));
  await page.mouse.move(600,160);
  await page.waitForTimeout(310);
  assert.ok(await visible()<16);
  assert.equal(await page.evaluate(()=>window.fullBubbles),0);
  assert.equal(await rail.evaluate(el=>el.scrollHeight),height);
  assert.equal(await rail.evaluate(el=>el.scrollTop),220*83);
  const selected=await rail.evaluate(el=>{
    const selection=getSelection();selection.selectAllChildren(el.querySelector('section'));return selection.toString();
  });
  assert.equal(selected,'Turn 0');
  await hostPatch(page,{longChat:false});
  await page.waitForSelector('[data-cp-distant]',{state:'detached',timeout:1800});
  assert.equal(await visible(),160);
  assert.equal(await rail.evaluate(el=>el.scrollHeight),height);
});


test('a new thread can replace the home editor during send and report activity without a stop button while awaiting approval',async t=>{
  const page=await fixture(t,workSettings);
  await page.locator('.ProseMirror').focus();
  await page.keyboard.press('Enter');
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.replaceWith(box.cloneNode(true));
  });
  await taskStart(page);
  await page.waitForSelector('.cp-task-flow',{state:'attached',timeout:1800});
  const turn=page.locator('article');
  await turn.evaluate(n=>{
    n.insertAdjacentHTML('beforeend','<div data-turn-summary-slot aria-label="已修改 4 个文件"></div>');
    n.querySelector('[data-activity-text-slot]').firstChild.data='正在测试';
  });
  await page.waitForSelector('[data-workbench=testing]',{timeout:1700});
  assert.match(await page.locator('#codex-prism-task-island').innerText(),/4 个文件/);
  await turn.evaluate(n=>n.querySelector('[data-activity-text-slot]').firstChild.data='Running command');
  await page.waitForSelector('[data-workbench=running]',{timeout:1700});
  await turn.evaluate(n=>{
    n.dataset.approvalPending='true';
    document.querySelector('button[aria-label="停止"]').remove();
  });
  await page.waitForSelector('[data-workbench=approval]',{timeout:1700});
  await page.waitForTimeout(1260);
  assert.equal(await page.locator('#codex-prism-task-island').getAttribute('data-phase'),'approval');
  await turn.evaluate(n=>{n.dataset.approvalPending='false';n.dataset.turnStatus='failed';});
  await page.waitForSelector('#codex-prism-task-island[data-phase=error]',{timeout:1800});
  assert.equal(await page.locator('.cp-task-flow').count(),0);
});

async function homeAndDot(t) {
  const page=await fixture(t,{language:'zh-CN',darkPalette:'warm',accent:'amber',intensity:0});
  await page.addStyleTag({content:`
    .mock-rail {margin-inline:13px;display:flex;background:var(--color-background-composer-action-bar);border-radius:16px 16px 0 0}
    [data-composer-utility-bar-scroll-area] {display:flex;gap:6px;min-width:0;padding:6px 8px;overflow-x:auto}
    [data-composer-utility-bar-scroll-area] button {border:none;background:none;display:flex;align-items:center;height:28px;gap:6px;white-space:nowrap;padding:0 8px;font:13px/1.3 system-ui}
    [data-composer-dropdown-foreground]{--composer-dropdown-label-color:var(--color-text-tertiary);color:var(--composer-dropdown-label-color)}
    .bg-composer-primary {background:rgb(0,177,255);color:#fff;border:0;width:28px;height:28px}
    .opacity-50 {opacity:.5}
  `});
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    const wrapper=box.parentElement;
    wrapper.dataset.composerPlacement='home';
    wrapper.style.cssText='max-width:736px;margin:100px auto 0';
    document.querySelector('main').append(wrapper);
    const stage=document.createElement('div');
    stage.style.position='relative';wrapper.append(stage);stage.append(box);
    wrapper.insertAdjacentHTML('afterbegin',`<div class="mock-rail" data-composer-utility-rail data-composer-rail-placement="responsive">
      <div data-responsive-home-utility-bar><div data-composer-utility-bar-scroll-area>
        <button id="device" data-composer-navigation-target="environment" aria-haspopup="menu">
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none"><rect x="2" y="3" width="12" height="9" rx="1.5"/><path d="M1 14h14"/></svg>此计算机</button>
        <button id="project" data-composer-navigation-target="project" aria-expanded="false">
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none"><path d="M1.5 4q0-1.5 1.5-1.5h4l1.5 2H13q1.5 0 1.5 1.5v6q0 1.5-1.5 1.5H3q-1.5 0-1.5-1.5Z M2 6h12"/></svg>
          <span data-composer-dropdown-foreground="tertiary">选择项目</span></button>
      </div></div></div>`);
    const dot=document.createElement('div');
    dot.className='composer-wrap';
    dot.innerHTML=`<div data-role="composer"><div data-codex-composer-root><div data-composer-surface-variant="default">
      <div data-composer-body><div data-composer-trailing-controls>
        <button id="dot-send" aria-label="发送" class="size-token-button-composer rounded-full bg-composer-primary opacity-50" disabled aria-disabled="true">
          <svg class="icon-primary-action" width="20" height="20"><path d="M10 16V4M4 10l6-6 6 6" fill="none" stroke="currentColor"/></svg></button>
        <button id="dictation" data-dictation-button disabled>Mic</button><button id="stop-dot" class="size-token-button-composer rounded-full" aria-label="停止" disabled>■</button>
      </div></div></div></div></div>`;
    document.querySelector('main').prepend(dot);
    document.querySelector('aside').innerHTML='<button id="other-project" aria-label="选择项目">选择项目</button>';
  });
  return page;
}

test('Dot send follows the accent while empty, aria-disabled and ready without enabling other actions',async t=>{
  const page=await homeAndDot(t);
  const send=page.locator('#dot-send');
  const style=()=>send.evaluate(b=>{
    const s=getComputedStyle(b);
    return [s.backgroundColor,s.backgroundImage,s.color,s.opacity,b.offsetWidth,b.offsetHeight];
  });
  const warm=await style();
  assert.notEqual(warm[0],'rgb(0, 177, 255)');
  assert.equal(await send.isDisabled(),true);
  assert.deepEqual(warm.slice(4),[28,28]);
  await send.evaluate(b=>{b.disabled=false;b.classList.remove('opacity-50');b.setAttribute('aria-label','Send')});
  assert.deepEqual(await style(),warm);
  await send.evaluate(b=>b.removeAttribute('aria-disabled'));
  const ready=await style();
  assert.match(ready[1],/linear-gradient/);
  assert.notDeepEqual(ready,warm);
  await send.evaluate(b=>b.disabled=true);
  await hostPatch(page,{themeMode:'light',accent:'iris'});
  assert.notDeepEqual(await style(),warm);
  for(const id of ['#dictation','#stop-dot'])assert.equal(await page.locator(id).evaluate(b=>getComputedStyle(b).backgroundImage),'none');
  await hostPatch(page,{enabled:false});
  assert.equal((await style())[0],'rgb(0, 177, 255)');
});

test('new chat utility bar follows palette and focus without changing the native layout',async t=>{
  const page=await homeAndDot(t);
  page.setDefaultTimeout(2500);
  const project=page.locator('#project'),bar=page.locator('.mock-rail');
  const state=()=>page.evaluate(()=>{
    const css=s=>getComputedStyle(document.querySelector(s));
    return {face:css('.mock-rail').backgroundImage,inside:css('[data-responsive-home-utility-bar]').backgroundImage,
      icon:css('#device svg').color,text:css('#device').color,project:css('#project').backgroundColor};
  });
  const start=await state();
  assert.match(start.face,/gradient/);
  assert.equal(start.inside,'none');
  assert.equal(await page.locator('#other-project').evaluate(n=>getComputedStyle(n).backgroundImage),'none');
  assert.notEqual(start.icon,start.text);
  const dims=await project.boundingBox();
  await project.hover();
  await page.waitForTimeout(260);
  assert.notEqual((await state()).project,start.project);
  await page.mouse.move(4,4);
  await project.evaluate(b=>b.setAttribute('aria-expanded','true'));
  await page.waitForTimeout(260);
  assert.notEqual((await state()).project,start.project);
  assert.deepEqual(await project.boundingBox(),dims);
  await hostPatch(page,{themeMode:'light',accent:'iris',performanceMode:true});
  const light=await state();
  assert.notEqual(light.face,start.face);assert.notEqual(light.icon,start.icon);
  assert.equal(await bar.evaluate(b=>getComputedStyle(b).backdropFilter),'none');
  await page.setViewportSize({width:674,height:680});
  assert.ok(await project.isVisible());
  await bar.evaluate(b=>b.dataset.composerRailPlacement='below');
  const width=await bar.evaluate(b=>b.offsetWidth);
  assert.deepEqual(await bar.evaluate(b=>{
    const s=getComputedStyle(b);return [s.borderTopLeftRadius,s.borderBottomLeftRadius];
  }),['0px','18px']);
  await hostPatch(page,{accent:'follow',wallpaper:{enabled:true,scene:'aurora'}});
  await page.waitForSelector('[data-codex-prism-tint="1"]');
  assert.notEqual((await state()).icon,start.icon);
  await bar.evaluate(b=>b.removeAttribute('data-composer-utility-rail'));
  assert.match((await state()).inside,/gradient/);
  await hostPatch(page,{enabled:false});
  assert.equal((await state()).face,'none');
  assert.equal((await state()).inside,'none');
  assert.equal(await bar.evaluate(b=>b.offsetWidth),width);
});

async function playingPaper(t,overrides={}) {
  const cfg=normalizeConfig({language:'zh-CN',mascot:{enabled:false},wallpaper:{...SPECTRUM,enabled:true,pauseOnBlur:false},...overrides});
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4500);
  await transferWallpaper({evaluate:s=>page.evaluate(s)},cfg);
  const update=async(patch={},load=false)=>page.evaluate(([c,media])=>window.__codexPrismApplyHostState(c,media),[Object.assign(cfg,patch),load]);
  await update({},true);
  await page.waitForFunction(()=>document.querySelector('video.cp-wp-media')?.currentTime>0);
  const video=page.locator('video.cp-wp-media');
  const scroll=()=>page.locator('[data-app-action-timeline-scroll]').dispatchEvent('scroll');
  return {page,video,scroll,update};
}

test('scroll freeze holds the current frame and resumes the same video even with lightweight optics',async t=>{
  const {page,video,scroll,update}=await playingPaper(t,{performanceMode:true});
  const src=await video.evaluate(v=>v.src);
  await page.locator('.ProseMirror').dispatchEvent('scroll');
  assert.equal(await video.evaluate(v=>v.paused),false);
  await scroll();
  assert.deepEqual(await video.evaluate(v=>[v.paused,v.readyState>=2,v.src]),[true,true,src]);
  await page.waitForFunction(()=>!document.querySelector('video').paused);
  assert.equal(await video.evaluate(v=>v.src),src);
  await scroll();
  await update({freezeOnScroll:false});
  await scroll();
  assert.equal(await video.evaluate(v=>v.paused),false);
});

test('blur saver keeps the last visible frame and never overrides a manual pause or an active scroll',async t=>{
  const {page,video,scroll,update}=await playingPaper(t);
  const focus=value=>page.evaluate(focused=>{
    Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>focused});
    window.dispatchEvent(new Event(focused?'focus':'blur'));
  },value);
  const paused=()=>video.evaluate(v=>v.paused);
  await focus(false);
  assert.equal(await paused(),false);
  assert.equal(await page.locator('.cp-horizon').count(),1);
  await update({blurSaver:false});
  assert.equal(await paused(),false);
  await scroll();
  await focus(true);
  assert.equal(await paused(),true);
  await page.waitForFunction(()=>!document.querySelector('video').paused);
  await update({blurSaver:true,wallpaper:{...SPECTRUM,enabled:true,kind:'video',pauseOnBlur:true}});
  await focus(false);
  assert.equal(await paused(),true);
  await focus(true);
  assert.equal(await paused(),false);
});

test('input priority protects IME composition, keeps the caret line and releases on cancel or opt-out',async t=>{
  const {page,video,update}=await playingPaper(t,{freezeOnScroll:false});
  const editor=page.locator('.ProseMirror');
  const paused=()=>video.evaluate(v=>v.paused);
  await editor.focus();
  await editor.dispatchEvent('compositionstart');
  await page.waitForTimeout(460);
  assert.equal(await paused(),true);
  await editor.dispatchEvent('compositionend');
  await page.waitForFunction(()=>!document.querySelector('video').paused);
  await page.keyboard.insertText('打字测试');
  assert.equal(await paused(),true);
  assert.equal(await editor.innerText(),'打字测试');
  await update({inputPriority:false});
  await page.keyboard.insertText('A');
  assert.equal(await paused(),false);
  await update({inputPriority:true});
  await editor.dispatchEvent('compositionstart');
  await editor.blur();
  await page.waitForFunction(()=>!document.querySelector('video').paused);
  assert.equal(await editor.innerText(),'打字测试A');
});

test('on demand holds idle pet frames without removing the scene, wakes for work and respects opt-out',async t=>{
  const page=await fixture(t,{...workSettings,smartVideo:false});
  const stage=page.locator('#codex-prism-mascot-host');
  const rest=()=>page.waitForSelector('#codex-prism-mascot-host[data-cp-resting]',{state:'attached',timeout:7800});
  await stage.evaluate(s=>window.petReference=s);
  await rest();
  assert.equal(await page.locator('.cp-horizon').count(),1);
  await page.mouse.move(400,275);
  assert.equal(await stage.getAttribute('data-cp-resting'),'');
  const box=await stage.locator('[data-mascot-id]').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height-18);
  assert.equal(await stage.getAttribute('data-cp-resting'),null);
  await rest();
  await page.locator('[data-composer-surface-variant]').evaluate(b=>b.insertAdjacentHTML('beforeend','<button data-stop-response>Stop</button>'));
  await page.waitForSelector('#codex-prism-mascot-host[data-workbench]',{state:'attached',timeout:2200});
  assert.equal(await stage.getAttribute('data-cp-resting'),null);
  await hostPatch(page,{onDemand:false,smartVideo:false});
  await page.locator('[data-stop-response]').evaluate(b=>b.remove());
  assert.equal(await stage.evaluate(s=>s===window.petReference),true);
  assert.equal(await stage.getAttribute('data-cp-resting'),null);
});

test('smart Spectrum really switches decode cadence on one timeline and keeps normal speed',async t=>{
  const {page,video,update}=await playingPaper(t,{onDemand:false});
  const src=await video.evaluate(v=>{window.seeks=0; v.addEventListener('seeking',()=>window.seeks++); return v.src;});
  const sample=()=>video.evaluate(async v=>{
    const start=v.currentTime, q=v.getVideoPlaybackQuality();
    await new Promise(r=>setTimeout(r,1350));
    const dt=v.currentTime-start;
    return (v.getVideoPlaybackQuality().totalVideoFrames-q.totalVideoFrames)/dt;
  });
  await page.mouse.move(430,260);
  assert.ok(await sample()>49);
  await page.waitForTimeout(5450);
  const idle=await sample();
  assert.ok(idle>=25 && idle<=36,'expected about 30 decoded frames/s, got '+idle);
  await page.mouse.move(460,280);
  await page.waitForTimeout(1650);
  assert.ok(await sample()>49);
  await update({smartVideo:false});
  await page.waitForTimeout(5100);
  assert.ok(await sample()>49);
  assert.deepEqual(await video.evaluate(v=>[v.src,v.playbackRate,window.seeks,v.currentTime>12]),[src,1,0,true]);
});

test('native theme export is explicit, theme-only, supports light, auto tint and clipboard fallback',async t=>{
  const page=await fixture(t,{...workSettings,uiFont:'Inter',codeFont:'Cascadia Code'});
  page.setDefaultTimeout(3500);
  const external=[];
  page.on('request',req=>{if (/^https?:/.test(req.url())) external.push(req.url());});
  await page.evaluate(()=>{
    window.copies=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async v=>window.copies.push(v)}});
  });
  await page.keyboard.press('Alt+Shift+p');
  const toggle=page.getByRole('switch',{name:'原生主题导出',exact:true});
  const copy=page.getByRole('button',{name:'复制原生主题',exact:true});
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  await toggle.click();
  assert.equal(await copy.count(),0);
  await toggle.click();
  assert.deepEqual(await page.evaluate(()=>window.copies),[]);
  await copy.click();
  const unpack=s=>{
    assert.ok(s.startsWith('codex-theme-v1:'));
    const json=JSON.parse(s.slice('codex-theme-v1:'.length));
    assert.deepEqual(Object.keys(json).sort(),['codeThemeId','theme','variant']);
    assert.deepEqual(Object.keys(json.theme).sort(),['accent','contrast','fonts','ink','opaqueWindows','semanticColors','surface']);
    assert.equal(json.codeThemeId,'codex');
    return json;
  };
  const dark=unpack(await page.evaluate(()=>window.copies.at(-1)));
  assert.equal(dark.variant,'dark');assert.equal(dark.theme.surface,'#141413');
  assert.equal(dark.theme.accent,'#f5bc67');assert.equal(dark.theme.ink,'#f5f0e6');
  assert.deepEqual(dark.theme.fonts,{ui:'Inter',code:'Cascadia Code'});
  await hostPatch(page,{themeMode:'light',accent:'follow',wallpaper:{enabled:true,scene:'aurora',name:'private-file.png'}});
  await page.waitForSelector('html[data-codex-prism-tint="1"]');
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('not available')}});
  await copy.click();
  const value=await page.getByRole('textbox',{name:'主题导入码'}).inputValue();
  assert.ok(!value.includes('private-file') && !value.includes('aurora'));
  const light=unpack(value);
  assert.equal(light.variant,'light');assert.equal(light.theme.surface,'#f4f7fb');
  assert.equal(light.theme.accent,await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--codex-prism-tone-1').trim()));
  assert.deepEqual(external,[]);
});

test('standalone theme picker produces four offline imports without the daemon, network or automatic clipboard use',async t=>{
  const page=await browser.newPage({viewport:{width:380,height:730},locale:'zh-CN'});
  t.after(()=>page.close());
  const traffic=[];
  page.on('request',r=>{if(!r.url().startsWith('file:'))traffic.push(r.url())});
  await page.addInitScript(()=>{
    window.copies=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>window.copies.push(s)}});
  });
  await page.goto(new URL('../native-themes.html',import.meta.url).href);
  page.setDefaultTimeout(1800);
  for(const [skin,surface,mode] of [
    ['obsidian','#0e0e11','dark'],['warm','#141413','dark'],['crystal','#f4f7fb','light'],['alabaster','#f6f4ee','light']]){
    await page.locator('[data-skin="'+skin+'"]').click();
    await page.locator('[data-accent="iris"]').click();
    const code=await page.locator('#code').inputValue();
    assert.equal(code.slice(0,15),'codex-theme-v1:');
    const obj=JSON.parse(code.slice(15));
    assert.deepEqual([obj.variant,obj.theme.surface,obj.theme.accent],[mode,surface,mode==='light'?'#7543bd':'#b398fa']);
  }
  assert.deepEqual(await page.evaluate(()=>[window.copies,window.__codexPrismVersion,document.body.scrollWidth<=innerWidth]),[[],undefined,true]);
  await page.locator('#copy').click();
  assert.deepEqual(await page.evaluate(()=>window.copies),[await page.locator('#code').inputValue()]);
  assert.deepEqual(traffic,[]);
});

test('a high-rate local import caps presentation while reading and returns to the same decoder on interaction',async t=>{
  const settings=normalizeConfig({mascot:{enabled:false},onDemand:false,
    wallpaper:{enabled:true,file:'local.mp4',name:'local.mp4',mime:'video/mp4'}});
  const page=await fixture(t,settings);
  // Reuse the known 60 fps fixture as an ordinary import, with no companion rendition.
  await transferWallpaper({evaluate:expression=>page.evaluate(expression)},normalizeConfig({wallpaper:{...SPECTRUM,enabled:true}}));
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,true),settings);
  const video=page.locator('video.cp-wp-media');
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.1,null,{timeout:5000});
  const src=await video.evaluate(v=>v.src);
  await page.mouse.move(400,460);
  const canvas=page.locator('canvas.cp-reading-frame');
  await canvas.waitFor({state:'visible',timeout:7500});
  assert.equal(await video.evaluate(v=>v.playbackRate),1);
  await page.mouse.move(460,430);
  assert.equal(await canvas.count(),0);
  assert.deepEqual(await video.evaluate(v=>[v.src,v.paused,v.style.opacity]),[src,false,'']);
});

test('30 fps imports stay on the original presentation surface',async t=>{
  const cfg=normalizeConfig({onDemand:false,mascot:{enabled:false},wallpaper:{enabled:true,file:'already-30.mp4',mime:'video/mp4'}});
  const page=await fixture(t,cfg);
  await transferWallpaper({evaluate:expression=>page.evaluate(expression)},normalizeConfig({wallpaper:{...SPECTRUM,enabled:true}}));
  await page.evaluate(settings=>{
    window.__codexPrismIncomingMedia=window.__codexPrismIncomingMedia.low;
    window.__codexPrismApplyHostState(settings,true);
  },cfg);
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.1,null,{timeout:5000});
  await page.mouse.move(200,200);
  await page.waitForTimeout(5700);
  assert.equal(await page.locator('canvas.cp-reading-frame').count(),0);
  assert.deepEqual(await page.locator('video').evaluate(v=>[v.style.opacity,v.paused,v.currentTime>4]),['',false,true]);
});

const petXs=page=>page.evaluate(()=>[...document.querySelectorAll('[data-mascot-id]')]
  .map(el=>new DOMMatrix(el.style.transform).m41));
async function strollFixture(t,extra={},width) {
  const page=await fixture(t,{onDemand:false,smartVideo:false},0.5);
  if(width)await page.addStyleTag({content:'#codex-prism-mascot-host { width:'+width+'px }'});
  await page.clock.install({time:new Date('2026-06-18T11:15:00')});
  await hostPatch(page,{smartVideo:false,petWorkbench:false,...extra});
  await page.locator('[data-mascot-id]').first().waitFor({state:'attached',timeout:900});
  await page.clock.pauseAt(new Date('2026-06-18T11:15:01'));
  return page;
}
test('idle stroll moves one pet at a time and leaves it in place between walks',async t=>{
  const page=await strollFixture(t,{mascot:{...workSettings.mascot,group:'quad',sleepOnIdle:false}});
  const home=await petXs(page);
  assert.equal(home.length,4);
  const slots=home.toSorted((a,b)=>a-b);
  assert.ok(slots.slice(1).every((x,i)=>x-slots[i]>=72 && x-slots[i]<=96),slots.join(','));
  await page.clock.runFor(4500);
  assert.deepEqual(await petXs(page),home);
  await page.clock.runFor(6500);
  const after=await petXs(page);
  const distances=after.map((x,i)=>Math.abs(x-home[i])).filter(Boolean);
  assert.equal(distances.length,1);
  assert.ok(distances[0]>=24 && distances[0]<=96);
  const ordered=after.toSorted((a,b)=>a-b);
  assert.ok(ordered.slice(1).every((x,i)=>x-ordered[i]>=50));
  assert.ok(await page.locator('#codex-prism-mascot-host[data-cp-resting]').count());
  await page.clock.runFor(9500);
  assert.deepEqual(await petXs(page),after);
  await page.clock.runFor(12000);
  assert.notDeepEqual(await petXs(page),after);
});

test('idle stroll ignores distant mouse movement, eases into a linear glide and yields on approach',async t=>{
  const page=await strollFixture(t);
  const home=await petXs(page);
  for(let i=0;i<8;i++){
    await page.mouse.move(300+i,280);
    await page.clock.runFor(1000);
  }
  const walking=await petXs(page);
  assert.notDeepEqual(walking,home);
  const pet=page.locator('[data-mascot-id][data-cp-strolling]');
  assert.deepEqual(await pet.evaluate(el=>[getComputedStyle(el).transitionTimingFunction,getComputedStyle(el).transitionDuration]),['linear','0.1s']);
  await page.mouse.move(320,280);
  await page.clock.runFor(400);
  const mid=await petXs(page);
  assert.notDeepEqual(mid,walking);
  await pet.dispatchEvent('pointermove',{bubbles:true});
  await page.clock.runFor(1000);
  assert.deepEqual(await petXs(page),mid);
  assert.equal(await pet.count(),0);
});

test('idle stroll turns, accelerates, brakes and settles without reversing',async t=>{
  const page=await strollFixture(t);
  const x=async()=>(await petXs(page))[0];
  const start=await x();
  const walker=page.locator('[data-cp-strolling]');
  await page.clock.runFor(6000);
  for(let i=0;i<20 && !await walker.count();i++)await page.clock.runFor(100);
  assert.equal(await walker.count(),1);
  assert.equal(await x(),start);
  const steps=[];
  let previous=start;
  for(let i=0;i<45 && await walker.count();i++){
    await page.clock.runFor(100);
    const current=await x();
    if(previous!==current)steps.push(previous-current);
    previous=current;
  }
  assert.equal(await walker.count(),0);
  assert.ok(steps.length>10 && steps.every(dx=>dx>0 && dx<3.7));
  assert.ok(steps[0]<steps[1] && steps[1]<steps[2]);
  assert.ok(steps.at(-1)<steps.at(-2) && steps.at(-2)<steps.at(-3));
  assert.equal(start-previous,60);
});

test('idle stroll yields to typing and tasks even with task reactions and workbench off',async t=>{
  const page=await strollFixture(t);
  const home=await petXs(page);
  await page.clock.runFor(8500);
  const walking=await petXs(page);
  assert.notDeepEqual(walking,home);
  await page.locator('.ProseMirror').dispatchEvent('beforeinput',{data:'a'});
  await page.clock.runFor(2500);
  assert.deepEqual(await petXs(page),walking);
  await taskStart(page);
  await page.clock.runFor(15500);
  assert.deepEqual(await petXs(page),walking);
});

test('idle stroll works without on-demand rendering and stops on scroll and blur',async t=>{
  const page=await strollFixture(t,{onDemand:false,adaptiveFps:false});
  const home=await petXs(page);
  await page.clock.runFor(8500);
  const walking=await petXs(page);
  assert.notDeepEqual(walking,home);
  await page.locator('[data-app-shell-main-surface]').dispatchEvent('wheel',{deltaY:120});
  await page.clock.runFor(1400);
  assert.deepEqual(await petXs(page),walking);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.clock.runFor(14000);
  assert.deepEqual(await petXs(page),walking);
});

test('idle stroll respects motion and power settings',async t=>{
  for(const settings of [{performanceMode:true},{motionLevel:'reduced'}]){
    const page=await strollFixture(t,settings);
    const home=await petXs(page);
    await page.clock.runFor(16000);
    assert.deepEqual(await petXs(page),home);
  }
});

test('idle stroll skips a narrow lane occupied by the little world',async t=>{
  const page=await strollFixture(t,{mascot:{...workSettings.mascot,season:'spring'}},160);
  const home=await petXs(page);
  assert.ok(home[0]<40);
  assert.equal(await page.locator('.cp-pet-world').count(),1);
  await page.clock.runFor(14000);
  assert.deepEqual(await petXs(page),home);
});

test('idle stroll does not wake the mini crabs in on-demand mode',async t=>{
  const page=await strollFixture(t,{mascot:{...workSettings.mascot,minis:true}});
  const minis=()=>page.locator('[data-mini-crab]').evaluateAll(nodes=>nodes.map(n=>n.style.transform));
  await page.clock.runFor(7000);
  const before=await minis(), home=await petXs(page);
  assert.ok(before.length);
  await page.clock.runFor(4500);
  assert.notDeepEqual(await petXs(page),home);
  assert.deepEqual(await minis(),before);
});

for(const [hour,delay] of [['11',90000],['01',45000]]){
  test('on demand keeps the scheduled sleeping pose after '+delay/1000+' seconds without recurring idle draws',async t=>{
    const page=await fixture(t,{onDemand:false,smartVideo:false},0.5);
    await page.clock.install({time:new Date('2026-06-18T'+hour+':15:00')});
    await hostPatch(page,{smartVideo:false,mascot:{enabled:true,species:'dragon',group:'solo',sleepOnIdle:true}});
    const pose=()=>page.evaluate(()=>document.querySelector('[data-mascot-id] canvas').toDataURL());
    await page.clock.runFor(delay-1000);
    const before=await pose();
    await page.clock.runFor(4000);
    const asleep=await pose();
    assert.ok(asleep!==before,'the pet should change pose at the sleep deadline');
    assert.equal(await page.locator('[data-cp-strolling]').count(),0);
    const position=await petXs(page);
    await page.clock.runFor(20000);
    assert.deepEqual(await petXs(page),position);
    assert.ok(await pose()===asleep);
    await page.keyboard.press('Shift');
    assert.equal(await page.locator('#codex-prism-mascot-host').getAttribute('data-cp-resting'),null);
  });
}

test('temporary menu masking preserves the visible editor, optics, live task and pet on open and close',async t=>{
  const page=await fixture(t,workSettings);
  await taskStart(page);
  await page.waitForSelector('#codex-prism-task-island[data-phase="editing"]',{timeout:2400});
  const result=await page.evaluate(async()=>{
    const wait=async phase=>{
      const until=performance.now()+750;
      do { await new Promise(r=>requestAnimationFrame(r)); }
      while (original[3]?.dataset.phase!==phase && performance.now()<until);
    };
    const root=document.getElementById('root'), box=root.querySelector('[data-composer-surface-variant]');
    const turn=root.querySelector('[data-turn-transcript]');
    const surfaces=['.cp-horizon','#codex-prism-lens-defs','#codex-prism-mascot-host','#codex-prism-task-island'];
    const original=surfaces.map(s=>document.querySelector(s));
    const stable=()=>original.every((node,i)=>node?.isConnected && document.querySelector(surfaces[i])===node);
    const results=[];
    for(const type of ['model','permission','quota']){
      const button=document.createElement('button');button.setAttribute('aria-haspopup','menu');
      if(type==='model')button.setAttribute('data-selected-reasoning-effort','');
      (type==='quota'?root.querySelector('aside'):box).append(button);
      button.focus();button.setAttribute('aria-expanded','true');
      const mask=type==='permission'?box.closest('main'):root;
      mask.setAttribute('aria-hidden','true');
      if(mask!==root)mask.setAttribute('data-aria-hidden','true');
      document.body.dataset.scrollLocked='1';
      document.body.insertAdjacentHTML('beforeend','<div data-radix-popper-content-wrapper><div role="menu" tabindex="-1" data-state="open"><div role="menuitemradio">Choice</div></div></div>');
      const menu=document.querySelector('[role=menu]');menu.focus();
      turn.setAttribute('data-tool-kind','test');
      await wait('testing');
      results.push([stable(),original[3]?.dataset.phase]);
      menu.parentNode.remove();mask.removeAttribute('aria-hidden');mask.removeAttribute('data-aria-hidden');
      delete document.body.dataset.scrollLocked;
      button.setAttribute('aria-expanded','false');button.focus();turn.setAttribute('data-tool-kind','edit');
      await wait('editing');
      results.push([stable(),original[3]?.dataset.phase]);button.remove();
    }
    return results;
  });
  for(const [index,state] of result.entries())assert.deepEqual(state,[true,index%2===0?'testing':'editing']);
  await page.locator('[data-composer-placement]').evaluate(e=>{
    e.setAttribute('aria-hidden','true');
    e.setAttribute('data-app-shell-active-page','false');
  });
  await page.waitForSelector('#codex-prism-lens-defs',{state:'detached',timeout:1800});
});

test('menu triggers and portals leave pointer optics still, then release them on dismissal',async t=>{
  const page=await fixture(t,{motionLevel:'ultra',liquidGlass:true,hideNativeRing:false});
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.insertAdjacentHTML('beforeend','<button data-selected-reasoning-effort>Model</button><button aria-haspopup="menu" id="permissions">Permissions</button><span data-context-usage aria-label="Context usage 45%">Gauge</span>');
    document.querySelector('aside').innerHTML='<button aria-haspopup="menu" id="quota">Quota</button>';
    document.body.insertAdjacentHTML('beforeend','<div data-radix-popper-content-wrapper><div role="menu"><span role="menuitem">Option</span></div></div>');
    window.point=(selector,x)=>{
      const r=box.getBoundingClientRect();
      document.querySelector(selector).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:r.left+x,clientY:r.top+30}));
    };
  });
  await page.waitForSelector('[data-cp-context]',{timeout:1800});
  const regular='.ProseMirror';
  const light=()=>page.locator('.cp-glass-light').evaluate(el=>el.style.getPropertyValue('--cp-x'));
  const point=async(selector,x)=>{
    await page.evaluate(([s,x])=>window.point(s,x),[selector,x]);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  };
  await page.waitForFunction(s=>{
    window.point(s,80);
    return document.querySelector('.cp-glass-light')?.style.getPropertyValue('--cp-x')==='80px';
  },regular,{timeout:2000});
  assert.equal(await light(),'80px');
  for(const selector of ['[data-selected-reasoning-effort]','#permissions','#quota','[data-cp-context]','[role=menuitem]']){
    await point(selector,240);
    assert.equal(await light(),'80px',selector);
  }
  // Keyboard-driven opening produces no pointerdown. Keep the light still
  // even after the short click budget, and release it if the trigger unmounts.
  await page.locator('#permissions').evaluate(el=>el.setAttribute('aria-expanded','true'));
  await page.waitForTimeout(350);
  await point(regular,280);
  assert.equal(await light(),'80px');
  await page.locator('#permissions').evaluate(el=>{
    el.remove();
    // An accessible description can outlive the visible tooltip.
    document.body.insertAdjacentHTML('beforeend','<div hidden role="tooltip" id="usage">Usage</div>');
    document.querySelector('[data-cp-context]').setAttribute('aria-describedby','usage');
  });
  await page.waitForTimeout(300);
  await point(regular,320);
  assert.equal(await light(),'320px');
});

test('updates require trusted clicks and confirmation for Git and Homebrew, archives stay manual',async t=>{
  const page=await fixture(t,{language:'zh-CN',dockWidth:380});
  page.setDefaultTimeout(4800);
  const {UPDATE_ACCESS,BASE_VERSION}=await import('../src/runtime/bundle-compiler.mjs');
  const version='8001.0.1';
  const requests=[];
  page.on('request',req=>requests.push(req.url()));
  await page.setViewportSize({width:900,height:670});
  await page.evaluate(()=>{
    window.changes=[];
    window.__codexPrismHostCall=s=>{const msg=JSON.parse(s);if(msg.type==='uiUpdate')window.changes.push(msg);};
    window.savedEditor=document.querySelector('.ProseMirror');
    savedEditor.firstChild.textContent='保留输入';
  });
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=system]').click();
  const card=page.locator('.update-card');
  const check=card.getByRole('button',{name:'检查更新'});
  const actions=()=>page.evaluate(()=>window.changes.map(m=>m.action));
  await check.evaluate(b=>{b.click();b.onclick({isTrusted:true,currentTarget:b});});
  assert.deepEqual(await actions(),[]);
  await check.click();
  assert.deepEqual(await actions(),['check']);
  assert.equal(await check.isDisabled(),true);
  const show=installKind=>page.evaluate(s=>window.__codexPrismUpdateState(s),
    {phase:'available',available:version,current:BASE_VERSION,installKind});
  const upgrade=card.getByRole('button',{name:/一键升级到/});
  await show('archive');
  assert.equal(await upgrade.count(),0);
  for (const kind of ['git','homebrew']) {
    await show(kind);
    await upgrade.click();
    await page.getByRole('button',{name:'取消',exact:true}).click();
    assert.deepEqual(await actions(),['check']);
  }
  await upgrade.click();
  await page.getByRole('alertdialog').getByRole('button',{name:/升级到/}).click();
  assert.deepEqual(await actions(),['check','upgrade']);
  assert.ok(await page.evaluate(({access,version})=>changes.every(m=>m.access===access)&&changes[1].version===version,
    {access:UPDATE_ACCESS,version}));
  for (const phase of ['verifying','restarting','failed']) {
    await page.evaluate(phase=>window.__codexPrismUpdateState({phase,installKind:'homebrew'}),phase);
    assert.equal(await check.isDisabled(),phase!=='failed');
    assert.ok(await page.evaluate(()=>savedEditor===document.querySelector('.ProseMirror') && savedEditor.textContent==='保留输入'));
    assert.equal(await card.evaluate(c=>c.scrollWidth<=c.clientWidth+1),true);
  }
  assert.deepEqual(requests.filter(url=>/^https?:/.test(url)),[]);
});

test('a new daemon instance rebinds a surviving Dock once even for an identical build',async t=>{
  const page=await fixture(t);
  const fresh=await import('../src/runtime/bundle-compiler.mjs?restart');
  const built=fresh.compileRuntimeBundle();
  const result=await page.evaluate(({script,version,instance})=>{
    const before=document.getElementById('codex-prism-dock-host');
    for(let i=0;i<2;i++){
      Function('location',script)({protocol:'app:',host:'-',pathname:'/index.html',search:''});
      if(!i)window.secondDock=document.getElementById('codex-prism-dock-host');
    }
    return [!before.isConnected,secondDock.isConnected,window.__codexPrismInstance===instance,window.__codexPrismVersion===version];
  },{...built,instance:fresh.UI_INSTANCE});
  assert.deepEqual(result,[true,true,true,true]);
});

test('Dot wallpaper crosses nested panes without erasing bubbles or leaking onto other screens',async t=>{
  const cfg={language:'zh-CN',themeMode:'dark',wallpaper:{enabled:true,scene:'aurora'},mascot:{enabled:false}};
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4000);
  await page.addStyleTag({content:`
    .messaging-root,.thread-pane,.message-list,.conversation-footer{background:#fff}
    .messaging-root .messaging-root,.messaging-root .thread-pane{background:#0e0e11}
    .message-bubble{background:#723456;color:white}
    .combined-test{background:linear-gradient(transparent,black)}
  `});
  await page.locator('[data-app-shell-main-surface]').evaluate(main=>main.insertAdjacentHTML('beforeend',`
    <div class="thread-pane" id="other"></div>
    <div class="messaging-root messaging-embedded"><div class="workspace"><main class="thread-pane">
      <div class="messaging-root messaging-embedded"><div class="thread-pane">
        <div class="message-list"><div class="message-bubble"></div></div>
        <div class="conversation-footer"><div class="composer-wrap" data-role="composer">
          <div data-codex-composer-root><div class="transcriptBackdrop-test">
            <div class="pointer-events-none background-test combined-test"></div>
          </div></div>
        </div></div>
      </div></div>
    </main></div></div>`));
  const colors=()=>page.locator('.messaging-root,.messaging-root :is(.workspace,.thread-pane,.message-list,.conversation-footer)')
    .evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor));
  const paint=sel=>page.locator(sel).evaluate(n=>getComputedStyle(n).backgroundColor);
  const backdrop=()=>page.locator('.combined-test').evaluate(n=>getComputedStyle(n).backgroundImage);
  await page.waitForSelector('html[data-codex-prism-wallpaper="1"]');
  assert.deepEqual(await colors(),Array(7).fill(transparent));
  assert.equal(await backdrop(),'none');
  assert.equal(await paint('.message-bubble'),'rgb(114, 52, 86)');
  assert.equal(await paint('#other'),'rgb(255, 255, 255)');
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=appearance]').click();
  await page.getByRole('switch',{name:'Dot 背景适配',exact:true}).click();
  assert.equal((await colors())[0],'rgb(255, 255, 255)');
  assert.equal((await colors())[3],'rgb(14, 14, 17)');
  assert.match(await backdrop(),/linear-gradient/);
  assert.equal(await page.locator('html').getAttribute('data-codex-prism-title-style'),'veil');
  await hostPatch(page,{...cfg,themeMode:'light',immersiveTitle:false});
  assert.deepEqual(await colors(),Array(7).fill(transparent));
  await hostPatch(page,{...cfg,wallpaper:{enabled:false}});
  assert.notEqual((await colors())[0],transparent);
  assert.equal((await colors())[3],transparent);
});

test('Immersive title bar keeps the host menu and drag region live in each style',async t=>{
  const cfg={language:'zh-CN',themeMode:'dark',wallpaper:{enabled:true,scene:'aurora'},mascot:{enabled:false}};
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4000);
  await page.addStyleTag({content:`
    .h-toolbar-sm{position:absolute;inset:0 0 auto;height:36px;z-index:99;background:var(--codex-titlebar-tint,#050505);-webkit-app-region:drag}
    .h-toolbar-sm button{-webkit-app-region:no-drag}
  `});
  await page.locator('[data-app-shell-frame]').evaluate(frame=>{
    frame.dataset.appShellApplicationMenuBar='true';
    frame.insertAdjacentHTML('afterbegin','<div class="h-toolbar-sm"><div role="menubar"><button>文件</button></div></div>');
    frame.querySelector('button').onclick=e=>e.target.dataset.used='1';
  });
  const bar=page.locator('.h-toolbar-sm');
  const view=()=>bar.evaluate(node=>{
    const s=getComputedStyle(node);
    return [s.backgroundColor,s.backdropFilter,s.webkitAppRegion,getComputedStyle(node.firstChild).opacity,
      getComputedStyle(node.parentElement).backgroundImage];
  });
  await page.mouse.move(200,250);
  await page.waitForSelector('html[data-codex-prism-wallpaper="1"]');
  const veil=await view();
  assert.deepEqual(veil.slice(0,4),[transparent,'none','drag','0.84']);
  await bar.locator('button').click();
  assert.equal(await bar.locator('button').getAttribute('data-used'),'1');
  await page.mouse.move(200,250);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('[role=menubar]')).opacity==='1');
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=appearance]').click();
  const modes=page.getByRole('group',{name:'标题栏样式'});
  await modes.getByRole('button',{name:'通透'}).click();
  const clear=await view();
  assert.notEqual(clear[4],veil[4]);
  assert.deepEqual(clear.slice(0,4),[transparent,'none','drag','1']);
  await modes.getByRole('button',{name:'磨砂'}).click();
  const mist=await view();
  assert.notEqual(mist[0],transparent);
  assert.match(mist[1],/blur\(14px\)/);
  await page.getByRole('switch',{name:'沉浸式标题栏'}).click();
  assert.equal(await modes.count(),0);
  assert.notEqual((await view())[0],transparent);
  assert.equal(await page.locator('html').getAttribute('data-codex-prism-dot-background'),'1');
  await hostPatch(page,{...cfg,titleStyle:'mist',performanceMode:true});
  assert.equal((await view())[1],'none');
});

test('Free team supports 1–4 members, keyboard and drag reorder, per-pet outfits and the old solo preset',async t=>{
  const cfg={language:'zh-CN',dockWidth:380,motionLevel:'off',mascot:{enabled:true,group:'solo',species:'dragon'}};
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4500);
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=mascot]').click();
  const toggle=name=>page.getByRole('switch',{name,exact:true});
  const actor=kind=>page.locator('[data-mascot-id="'+kind+'"]');
  const add=kind=>page.locator('.pet-gallery button[data-species="'+kind+'"]').click();
  const chip=kind=>page.locator('.team-slot[data-species="'+kind+'"]');
  const order=async()=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    return page.locator('[data-mascot-id]').evaluateAll(els=>els
      .sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(a=>a.dataset.mascotId));
  };
  const pose=kind=>actor(kind).locator('canvas').evaluate(async c=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    return c.toDataURL();
  });
  assert.deepEqual(await order(),['dragon']);
  await toggle('自由编队').click();
  await add('dragon');
  assert.deepEqual(await order(),['dragon']);
  await add('whale');
  await add('cat');
  assert.deepEqual(await order(),['dragon','whale','cat']);
  assert.equal(await actor('clawd').count(),0);
  await chip('cat').press('ArrowLeft');
  assert.deepEqual(await order(),['dragon','cat','whale']);
  await chip('whale').click();
  assert.deepEqual(await order(),['whale','dragon','cat']);
  await add('clawd');
  await chip('clawd').dragTo(chip('dragon'));
  assert.deepEqual(await order(),['whale','clawd','dragon','cat']);
  assert.equal(await page.locator('.team-slots').evaluate(row=>row.scrollWidth<=row.clientWidth),true);
  const plain=await Promise.all(['cat','whale','clawd','dragon'].map(pose));
  await toggle('全员冬装').click();
  const warm=await Promise.all(['cat','whale','clawd','dragon'].map(pose));
  assert.ok(plain.every((p,i)=>p!==warm[i]),'each actor must repaint in its own costume');
  assert.equal(await page.locator('[data-weather-choice="snow"]').getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'紫猫冬装',exact:true}).click();
  assert.equal(await pose('cat'),plain[0]);
  assert.equal(await pose('dragon'),warm[3]);
  await toggle('自由编队').click();
  assert.deepEqual(await order(),['dragon']);
  assert.equal(await pose('dragon'),warm[3]);
  await toggle('自由编队').click();
  assert.deepEqual(await order(),['whale','clawd','dragon','cat']);
  await toggle('全员冬装').click();
  assert.equal(await pose('dragon'),plain[3]);
});

test('Typing snow can run without costumes, stops on disable and respects reduced motion',async t=>{
  const cfg={motionLevel:'smooth',mascot:{enabled:true,group:'solo',species:'dragon',snow:true,winter:false}};
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4000);
  const stage=page.locator('#codex-prism-mascot-host');
  await stage.waitFor({state:'attached'});
  const snow=page.locator('canvas.cp-snow-scene');
  const paint=()=>snow.evaluate(c=>c.toDataURL());
  const first=await paint();
  await page.locator('.ProseMirror').pressSequentially('!');
  await page.waitForFunction(first=>document.querySelector('canvas.cp-snow-scene').toDataURL()!==first,first);
  await hostPatch(page,{...cfg,mascot:{...cfg.mascot,winter:true,snow:false}});
  await snow.waitFor({state:'detached'});
  await hostPatch(page,{...cfg,motionLevel:'off'});
  const still=await paint();
  await page.locator('.ProseMirror').pressSequentially('!');
  await page.waitForTimeout(100);
  assert.equal(await paint()===still,true);
});

test('Dot wallpaper reaches the anchored header and the 16px space under the editor',async t=>{
  const cfg={themeMode:'dark',wallpaper:{enabled:true,scene:'aurora'},mascot:{enabled:false}};
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4500);
  await page.waitForSelector('html[data-codex-prism-wallpaper="1"]');
  // Deliberately show one flat color behind Dot so a one-pixel seam is visible.
  // The pinned header belongs to the main pane, outside both messaging roots.
  await page.addStyleTag({content:`
    #dot-pane{position:relative;height:480px;background:#3286a8;isolation:isolate}
    #dot-pane .conversation-footer{position:absolute;inset:auto 0 0}
    #dot-pane .thread-pane{position:static}
    .composer-wrap{border-bottom:16px solid #0e0e11}
    .bg-surface{background:#0e0e11}
    .text-surface{position:absolute;inset:0 0 auto;height:144px;color:#0e0e11;
      background-image:var(--app-shell-content-fade,linear-gradient(currentColor,transparent))}
  `});
  await page.locator('[data-app-shell-main-surface]').evaluate(main=>main.insertAdjacentHTML('beforeend',`
    <div data-app-shell-main-pane id="dot-pane">
      <div class="messaging-root messaging-embedded"><main class="thread-pane">
        <div class="messaging-root messaging-embedded"></div>
        <div class="conversation-footer"><div class="composer-wrap"><div style="height:44px"></div></div></div>
      </main></div>
      <div style="display:contents">
        <div class="header-test pointer-events-none text-surface bg-[image:var(--app-shell-content-fade)]"
          style="position-anchor:--orbit-messaging-header-test"></div>
        <div class="header-test pointer-events-none" style="position-anchor:--orbit-messaging-header-test">
          <div class="group/orbit-profile"><span class="pointer-events-none absolute bg-surface"></span></div>
        </div>
      </div>
    </div>
    <div id="outside" hidden>
      <div class="header-test pointer-events-none text-surface bg-[image:var(--app-shell-content-fade)]" style="position-anchor:--other"></div>
      <div class="conversation-footer"><div class="composer-wrap"></div></div>
    </div>`));
  const styles=()=>page.evaluate(()=>{
    const css=s=>getComputedStyle(document.querySelector(s));
    const footer=css('#dot-pane .composer-wrap');
    return [css('#dot-pane .text-surface').backgroundImage,footer.borderBottomColor,
      footer.borderBottomWidth,css('#dot-pane .bg-surface').backgroundColor,
      css('#outside .text-surface').backgroundImage,css('#outside .composer-wrap').borderBottomColor];
  });
  const strip=async()=>{
    const rect=await page.locator('#dot-pane').boundingBox();
    const png=await page.screenshot({clip:{x:rect.x+50,y:rect.y,width:2,height:rect.height}});
    return page.evaluate(async encoded=>{
      const image=new Image();
      image.src='data:image/png;base64,'+encoded;
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.height=image.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      const color=y=>Array.from(ctx.getImageData(0,y,1,1).data).slice(0,3);
      return [0,72,240,464,479].map(color);
    },png.toString('base64'));
  };
  assert.deepEqual(await strip(),Array(5).fill([50,134,168]));
  const [top,bottom,height,pill,otherTop,otherBottom]=await styles();
  assert.deepEqual([top,bottom,height],['none',transparent,'16px']);
  assert.notEqual(pill,'rgb(14, 14, 17)');
  assert.match(otherTop,/linear-gradient/);
  assert.equal(otherBottom,'rgb(14, 14, 17)');
  await hostPatch(page,{...cfg,themeMode:'light',immersiveTitle:false,performanceMode:true});
  assert.deepEqual((await styles()).slice(0,3),['none',transparent,'16px']);
  for(const reset of [{dotBackground:false},{wallpaper:{enabled:false}},{enabled:false}]){
    await hostPatch(page,{...cfg,...reset});
    assert.deepEqual((await styles()).slice(0,4),[otherTop,otherBottom,'16px',otherBottom]);
  }
});

test('legacy winter preferences survive full bundle sync and reset through the host',async t=>{
  const cfg=normalizeConfig({language:'zh-CN',motionLevel:'off',
    mascot:{species:'dragon',group:'solo',enabled:true,winter:true}});
  const page=await fixture(t,cfg);
  page.setDefaultTimeout(4600);
  await page.evaluate(()=>{
    window.patches=[];
    window.__codexPrismHostCall=raw=>{
      const msg=JSON.parse(raw);
      if(msg.type==='patchConfig') patches.push(msg.patch);
      if(msg.type==='resetConfig') window.reset=true;
    };
  });
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=mascot]').click();
  const snowBtn=page.locator('[data-weather-choice="snow"]');
  const offBtn=page.locator('[data-weather-choice="off"]');
  assert.equal(await snowBtn.getAttribute('aria-pressed'),'true');
  await offBtn.click();
  const patch=await page.evaluate(()=>patches.at(-1));
  assert.equal(patch.mascot.snow,false);
  assert.equal(patch.mascot.weather,'off');
  await hostPatch(page,{...cfg,mascot:{...cfg.mascot,...patch.mascot}});
  assert.equal(await offBtn.getAttribute('aria-pressed'),'true');
  assert.equal(await snowBtn.getAttribute('aria-pressed'),'false');
  assert.equal(await page.getByRole('switch',{name:'全员冬装'}).getAttribute('aria-checked'),'true');
  await page.locator('[data-tab=system]').click();
  await page.getByRole('button',{name:'重置界面设置',exact:true}).click();
  await page.getByRole('button',{name:'重置',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.reset),true);
});

test('Focus and Eco hide the team, Ultra restores it unless manually disabled',async t=>{
  const lineup=['dragon','whale','cat','clawd'];
  const page=await fixture(t,{language:'zh-CN',mascot:{enabled:true,customTeam:true,lineup}});
  page.setDefaultTimeout(3000);
  const preset=id=>page.locator('[data-scene-preset='+id+']').click();
  const team=page.locator('#codex-prism-mascot-host [data-mascot-id]');
  await team.nth(3).waitFor();
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=appearance]').click();
  await preset('focus');
  await team.first().waitFor({state:'detached'});
  await preset('eco');
  await preset('ultra');
  await team.nth(3).waitFor();
  assert.deepEqual((await team.evaluateAll(nodes=>nodes.map(n=>n.dataset.mascotId))).sort(),lineup.sort());
  await preset('eco');
  await page.locator('[data-tab=mascot]').click();
  const toggle=page.getByRole('switch',{name:'像素伙伴',exact:true});
  await toggle.click();
  await team.nth(3).waitFor();
  await toggle.click();
  await team.first().waitFor({state:'detached'});
  await page.locator('[data-tab=appearance]').click();
  await preset('ultra');
  await page.locator('[data-tab=mascot]').click();
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  assert.equal(await team.count(),0);
});

test('battery guard releases lens resources and restores them once on charge',async t=>{
  const page=await fixture(t,{liquidGlass:true});
  page.setDefaultTimeout(3000);
  await page.evaluate(()=>{
    window.power=Object.assign(new EventTarget(),{charging:false});
    Object.defineProperty(navigator,'getBattery',{value:async()=>power});
  });
  await hostPatch(page,{batterySaver:true,liquidGlass:true});
  await page.waitForSelector('[data-codex-prism-battery-saving]',{state:'attached'});
  assert.equal(await page.locator('[data-cp-glass],.cp-glass-light').count(),0);
  await page.evaluate(()=>{power.charging=true;power.dispatchEvent(new Event('chargingchange'));});
  await page.waitForSelector('[data-cp-glass="lens"]');
  assert.equal(await page.locator('.cp-glass-light').count(),1);
  await page.evaluate(()=>window.__codexPrismDispose());
  assert.equal(await page.locator('[data-cp-glass],.cp-glass-light').count(),0);
});

test('Changing the free team order returns stacked actors to their new slots',async t=>{
  const page=await fixture(t,{language:'zh-CN',motionLevel:'smooth',mascot:{enabled:true,customTeam:true,lineup:['cat','dragon']}});
  page.setDefaultTimeout(4600);
  await page.keyboard.press('Alt+Shift+p');
  await page.locator('[data-tab=mascot]').click();
  await page.getByRole('button',{name:'叠叠乐',exact:true}).click();
  await page.waitForFunction(()=>{
    const rect=k=>document.querySelector('[data-mascot-id='+k+']').getBoundingClientRect();
    return Math.abs(rect('cat').top-rect('dragon').top)>10;
  });
  await page.locator('.team-slot[data-species=dragon]').click();
  await page.waitForFunction(()=>{
    const rect=k=>document.querySelector('[data-mascot-id='+k+']').getBoundingClientRect();
    return rect('cat').left-rect('dragon').left>45 && Math.abs(rect('cat').top-rect('dragon').top)<5;
  });
});

test('Title bar also follows alternate menu rows and a direct menu without tinting unrelated menus',async t=>{
  const cfg={themeMode:'dark',wallpaper:{enabled:true,scene:'aurora'},motionLevel:'off',mascot:{enabled:false}};
  const page=await fixture(t,cfg);
  await page.mouse.move(150,300);
  await page.locator('[data-app-shell-frame]').evaluate(frame=>frame.insertAdjacentHTML('afterbegin',
    '<div data-app-shell-application-menu-bar><div role="menubar"><button>File</button></div></div>'+
    '<div role="menubar"><button>Edit</button></div><section><div role="menubar"></div></section>'));
  const menus=page.locator('[role=menubar]');
  const opacity=()=>menus.evaluateAll(items=>items.map(n=>getComputedStyle(n).opacity));
  assert.deepEqual(await opacity(),['0.84','0.84','1']);
  await menus.nth(1).locator('button').focus();
  assert.deepEqual(await opacity(),['0.84','1','1']);
  await hostPatch(page,{...cfg,titleStyle:'mist'});
  const glass=await menus.evaluateAll(([wrapped,direct,other])=>[wrapped.parentElement,direct,other].map(n=>getComputedStyle(n).backdropFilter));
  assert.match(glass[0],/blur/);
  assert.match(glass[1],/blur/);
  assert.equal(glass[2],'none');
});

test('full install ignores stale UI-only preferences in either storage and host event order',async t=>{
  const cfg=normalizeConfig({language:'zh-CN',mascot:{enabled:false}});
  const {script}=compileRuntimeBundle(cfg);
  const page=await browser.newPage();
  t.after(()=>page.close());
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.goto('https://prism.invalid/index.html');
  for(const hostFirst of [true,false]){
    const result=await page.evaluate(({script,cfg,hostFirst})=>{
      const key='codex-prism:view-v1';
      localStorage.setItem('codex-prism:hs-cache-v1','old');
      localStorage.setItem('codex-prism:live-rl-v1','old');
      localStorage.setItem('host-pref','keep');
      localStorage.setItem(key,JSON.stringify({dotBackground:false,immersiveTitle:true,titleStyle:'mist',
        mascot:{customTeam:false,lineup:[],winter:false,winterPets:['dragon'],snow:true}}));
      window.__codexPrismHostCall=()=>{};
      Function('location',script)({protocol:'app:',host:'-',pathname:'/index.html',search:''});
      const style=()=>document.documentElement.dataset.codexPrismTitleStyle;
      const first=style();
      window.__codexPrismHomeStats({records:[],generatedAt:Date.now()});
      const retained=['codex-prism:hs-cache-v1','codex-prism:live-rl-v1','host-pref'].map(k=>localStorage.getItem(k));
      const host=()=>window.__codexPrismApplyHostState(cfg,false);
      const storage=()=>{
        localStorage.removeItem(key);
        window.dispatchEvent(new StorageEvent('storage',{key,newValue:null}));
      };
      if(hostFirst){host();storage();}else{storage();host();}
      const last=style();
      window.__codexPrismDispose();
      return [first,last,...retained];
    },{script,cfg,hostFirst});
    assert.deepEqual(result,['veil','veil',null,null,'keep']);
  }
});

test('context card uses the session window and waits for fresh tokens after compaction',async t=>{
  const page=await fixture(t,{language:'zh-CN'});
  page.setDefaultTimeout(3000);
  const threadId='12345678-1234-1234-1234-123456789abc';
  await page.evaluate(id=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.dataset.threadId=id;
    box.insertAdjacentHTML('beforeend','<div><span data-context-usage aria-label="Context usage 91%">91%</span><div data-composer-trailing-controls></div></div>');
  },threadId);
  const chip=page.locator('.cp-pb-chip[data-role=ctx]');
  await chip.waitFor({state:'attached'});
  const update=extra=>page.evaluate(session=>window.__codexPrismTelemetry({session}),{
    threadId,matchedExact:true,model:'gpt-5-codex',contextWindow:100000,autoCompactLimit:80000,
    configuredWindow:110000,configResolved:true,...extra});
  await update({lastUsage:{totalTokens:40000},sampledAt:1000,latestTps:34.1,ttftSeconds:4.63});
  assert.equal(await chip.textContent(),'40%');
  await chip.click();
  await page.locator('.pv-card.open').waitFor();
  const speed=page.locator('[data-kpi="speed"] .pvl-kv');
  const ttft=page.locator('[data-kpi="ttft"] .pvl-kv');
  assert.ok(await speed.isVisible() && await ttft.isVisible());
  assert.equal(await speed.textContent(),'34.1tok/s');
  assert.equal(await ttft.textContent(),'4.63s');
  assert.match(await page.locator('.pv-limits').textContent(),/80,000/);
  assert.equal(await page.locator('.pvl-blk[data-blk=quota]').isVisible(),false);
  assert.ok(await page.locator('.pv-ft').evaluate(n=>n.clientHeight>=12));
  assert.equal(await page.locator('.pv-th').evaluate(el=>el.style.left),'80%');
  const points=[{latestTps:21,ttftSeconds:3},{latestTps:38,ttftSeconds:4.63,ttftSource:'reported'}];
  await update({lastUsage:{totalTokens:64000},...points[1],recentTurns:points});
  assert.equal(await chip.getAttribute('data-warn'),'1');
  assert.equal(await chip.textContent(),'64%');
  assert.match(await page.locator('[data-kpi=ttft] .pvl-kl').textContent(),/实测/);
  assert.equal(await page.locator('.pvl-trend i').count(),4);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>window.copied=t}}));
  await page.locator('.pv-copy').click();
  assert.match(await page.evaluate(()=>window.copied),/64,000.*100,000/);
  assert.doesNotMatch(await page.evaluate(()=>window.copied),/12345678/);
  await hostPatch(page,{contextWarning:0,language:'zh-CN'});
  assert.equal(await chip.getAttribute('data-warn'),'0');
  await update({lastUsage:{totalTokens:64000},...points[0],ttftSource:'estimated'});
  assert.match(await page.locator('[data-kpi=ttft] .pvl-kl').textContent(),/估算/);
  assert.equal(await page.locator('.pvl-trend i').count(),0);
  assert.ok(await page.locator('.pv-tick').isVisible());
  await page.evaluate(threadId=>window.dispatchEvent(new MessageEvent('message',{
    origin:window.location.origin,source:window,data:{type:'mcp-response',requestMethod:'config/read',threadId,
      result:{config:{model_context_window:120000,model_auto_compact_token_limit:70000}}}
  })),threadId);
  assert.match(await page.locator('.pv-limits').textContent(),/70,000/);
  await hostPatch(page,{contextWarning:90,language:'zh-CN'});
  await update({lastUsage:{totalTokens:64000},...points[1],recentTurns:points});
  assert.equal(await chip.getAttribute('data-warn'),'1');
  assert.equal(await page.locator('.pvl-trend i').count(),4);
  await page.evaluate(threadId=>window.dispatchEvent(new MessageEvent('message',{
    origin:window.location.origin,source:window,data:{type:'mcp-notification',method:'thread/compacted',params:{threadId}}
  })),threadId);
  assert.equal(await speed.textContent(),'—');
  assert.equal(await ttft.textContent(),'—');
  assert.equal(await page.locator('.pvl-trend i').count(),0);
  await update({compacted:true});
  assert.equal(await speed.textContent(),'—');
  assert.equal(await ttft.textContent(),'—');
  assert.equal(await chip.textContent(),'64%');
  assert.match(await chip.getAttribute('title'),/等待更新/);
  assert.match(await page.locator('.pvl-sub').textContent(),/等待/);
  await update({lastUsage:{totalTokens:6000},sampledAt:2000,autoCompactLimit:null,latestTps:42,ttftSeconds:1.78});
  assert.equal(await speed.textContent(),'42.0tok/s');
  assert.equal(await ttft.textContent(),'1.78s');
  assert.equal(await chip.textContent(),'6%');
  assert.equal(await page.locator('.pv-tick').isVisible(),false);
  assert.match(await page.locator('.pv-limits').textContent(),/模型默认/);
});

test('wallpaper clips only the active transcript, leaving the right workspace and footer alone',async t=>{
  const page=await fixture(t,{wallpaper:{enabled:true,scene:'aurora'}});
  await page.evaluate(()=>{
    const main=document.querySelector('main');
    main.style.cssText='--app-shell-header-height:52px;--app-shell-main-content-frame-top-offset:8px';
    main.querySelector('[data-app-action-timeline-scroll]').insertAdjacentHTML('afterbegin',
      '<div data-thread-scroll-container id="transcript"><article data-turn-transcript>content</article></div>');
    main.insertAdjacentHTML('beforeend','<aside data-app-shell-tab-panel-controller="right"><div data-app-shell-fade id="right-fade"></div><div data-thread-scroll-container id="right-scroll"></div></aside>');
  });
  const clip=sel=>page.locator(sel).evaluate(n=>getComputedStyle(n).clipPath);
  assert.equal(await clip('#transcript'),'inset(44px 0px 0px)');
  assert.equal(await clip('.host-footer'),'none');
  assert.equal(await clip('#right-scroll'),'none');
  assert.match(await page.locator('#right-fade').evaluate(n=>getComputedStyle(n).backgroundImage),/gradient/);
  await hostPatch(page,{wallpaper:{enabled:false}});
  assert.equal(await clip('#transcript'),'none');
});

test('thread pets clear queued instructions at CSS zoom, then return on placement change and removal',async t=>{
  const page=await fixture(t,{motionLevel:'off',mascot:{enabled:true,group:'quad',weather:'snow'}},0.5);
  page.setDefaultTimeout(3500);
  const stage=page.locator('#codex-prism-mascot-host');
  await stage.waitFor();
  await stage.evaluate(el=>{
    const anchor=el.parentElement, root=anchor.parentElement;
    root.dataset.codexComposerRoot='';
    root.style.zoom='1.25';
    anchor.insertAdjacentHTML('beforebegin','<button data-composer-rail data-composer-rail-placement="above" style="display:block;width:96%;margin:0 auto -6px;height:42px;position:relative;pointer-events:auto">Queue</button>');
  });
  const queue=page.locator('[data-composer-rail]');
  const check=async()=>{
    await afterLayout(page);
    const geometry=await queue.evaluate(el=>{
      const q=el.getBoundingClientRect(), stage=document.querySelector('.cp-dual-stage');
      const r=stage.getBoundingClientRect(), snow=document.querySelector('.cp-snow-scene').getBoundingClientRect();
      const a=stage.querySelector('.cp-rig-mascot-actor').getBoundingClientRect();
      return {gap:q.top-r.bottom, snow:q.top-snow.top-132*el.currentCSSZoom, width:q.width-r.width,
        hit:document.elementFromPoint(a.left+a.width/2,q.bottom-18)===el};
    });
    assert.ok(geometry.gap>=0 && geometry.gap<5 && geometry.snow>=0 && geometry.snow<6 &&
      Math.abs(geometry.width)<1 && geometry.hit,JSON.stringify(geometry));
  };
  for (const height of [42,112,32]) {
    await queue.evaluate((el,h)=>el.style.height=h+'px',height);
    await check();
  }
  await queue.evaluate(el=>{
    const second=el.cloneNode(true);
    second.id='upper';
    second.setAttribute('data-composer-utility-rail','');
    second.removeAttribute('data-composer-rail');
    el.before(second);
  });
  await afterLayout(page);
  const gap=await page.locator('#upper').evaluate(el=>el.getBoundingClientRect().top-
    document.querySelector('.cp-dual-stage').getBoundingClientRect().bottom);
  assert.ok(gap>=0 && gap<5,String(gap));
  await page.locator('#upper').evaluate(el=>el.remove());
  await check();
  await queue.evaluate(el=>el.dataset.composerRailPlacement='below');
  await page.locator('.cp-dual-stage[data-cp-above-rail]').waitFor({state:'detached'});
  await queue.evaluate(el=>el.dataset.composerRailPlacement='above');
  await check();
  await queue.evaluate(el=>el.remove());
  await page.waitForFunction(()=>!document.querySelector('[data-cp-above-rail]'));
  assert.equal(await stage.evaluate(el=>getComputedStyle(el).top),'-75px');
});

test('thread pets avoid only the latest active prompt and release it when the turn ends',async t=>{
  const page=await fixture(t,{motionLevel:'off',mascot:{enabled:true}},0.5);
  page.setDefaultTimeout(3500);
  const stage=page.locator('#codex-prism-mascot-host');
  await stage.waitFor();
  await taskStart(page);
  await afterLayout(page);
  const resting=await stage.evaluate(el=>el.getBoundingClientRect().bottom);
  await page.locator('[data-turn-transcript]').evaluate((turn,bottom)=>{
    turn.insertAdjacentHTML('afterbegin','<div><div data-user-message-bubble></div></div><div><button data-user-message-bubble id="latest">Steer</button></div>');
    for (const el of turn.querySelectorAll('[data-user-message-bubble]')) {
      Object.assign(el.parentElement.style,{position:'fixed',bottom:(innerHeight-bottom+14)+'px',left:'400px'});
      Object.assign(el.style,{display:'block',width:'580px',height:el.id?'32px':'144px'});
    }
  },resting);
  const bubble=page.locator('#latest');
  for (const height of [32,66]){
    await bubble.evaluate((el,h)=>el.style.height=h+'px',height);
    await afterLayout(page);
    const gap=await bubble.evaluate(el=>el.getBoundingClientRect().top-document.querySelector('.cp-dual-stage').getBoundingClientRect().bottom);
    assert.ok(gap>=0 && gap<=6,String(gap));
  }
  // Scrolling changes position without notifying ResizeObserver.
  const movePrompt=dy=>bubble.evaluate((el,dy)=>{
    el.parentElement.style.transform='translateY('+dy+'px)';
    document.querySelector('[data-app-action-timeline-scroll]').dispatchEvent(new Event('scroll'));
  },dy);
  await movePrompt(-300);
  await page.waitForFunction(y=>document.querySelector('.cp-dual-stage').getBoundingClientRect().bottom===y,resting);
  await movePrompt(0);
  await page.waitForFunction(()=>document.querySelector('.cp-dual-stage').getBoundingClientRect().bottom <=
    document.querySelector('#latest').getBoundingClientRect().top);
  await page.locator('[data-turn-transcript]').evaluate(el=>el.dataset.turnStatus='completed');
  await afterLayout(page);
  assert.equal(await stage.evaluate(el=>el.getBoundingClientRect().bottom),resting);
});

test('home pets and snow follow the upper project rail and leave its controls clear',async t=>{
  const page=await homeAndDot(t);
  page.setDefaultTimeout(3500);
  const home=page.locator('[data-composer-placement=home]');
  const rail=home.locator('.mock-rail');
  const draft=home.locator('.ProseMirror');
  await draft.fill('draft');
  await rail.evaluate(el=>{
    el.parentElement.dataset.codexComposerRoot='';
    el.removeAttribute('data-composer-utility-rail');
    el.dataset.composerRail='';
    el.dataset.composerRailPlacement='above';
    // Desktop tucks the last 20px of the rail behind the editor.
    el.style.cssText='position:relative;height:60px;margin-bottom:-20px';
  });
  const mascot={enabled:true,group:'quad',season:'winter',snow:true,habitat:'lamp'};
  await hostPatch(page,{homeLayout:'native',mascot});
  await home.locator('.cp-pet-world').waitFor();
  const checkWidth=async target=>{
    const bounds=await home.evaluate((root,selector)=>{
      const {left,right}=root.querySelector(selector).getBoundingClientRect();
      return [...root.querySelectorAll('.cp-dual-stage,.cp-snow-scene')].map(el=>{
        const r=el.getBoundingClientRect();
        return [r.left-left,r.right-right,el instanceof HTMLCanvasElement ? el.width-el.clientWidth : 0];
      });
    },target);
    assert.ok(bounds.length && bounds.flat().every(delta=>Math.abs(delta)<1),JSON.stringify(bounds));
  };
  const geometry=()=>home.evaluate(root=>{
    const rect=sel=>root.querySelector(sel)?.getBoundingClientRect();
    const top=rect('.mock-rail').top;
    return {
      clearance:[...root.querySelectorAll('.cp-pet-world,.cp-rig-mascot-actor,.cp-rig-habitat-prop')]
        .map(el=>top-el.getBoundingClientRect().bottom),
      snow:top-(rect('.cp-snow-scene').top+132),
      editor:rect('[data-composer-surface-variant]').top-rect('.cp-snow-scene').top,
    };
  });
  const checkAbove=async()=>{
    await page.waitForSelector('.cp-dual-stage[data-cp-hop]',{state:'detached'});
    const {clearance,snow}=await geometry();
    assert.equal(clearance.length,6);
    assert.ok(clearance.every(n=>n>=0 && n<=18),JSON.stringify(clearance));
    assert.ok(snow>=0 && snow<=14,String(snow));
    await checkWidth('.mock-rail');
  };
  await checkAbove();
  // Width alone can change, and the two insets need not be equal.
  await rail.evaluate(el=>{el.style.marginInline='27px 10px';});
  await page.waitForFunction(()=>document.querySelector('.cp-snow-scene').width===document.querySelector('.mock-rail').offsetWidth);
  await checkWidth('.mock-rail');
  await home.locator('#device').click();
  await home.locator('#project').click();
  await home.evaluate(el=>el.style.marginTop='0');
  await hostPatch(page,{homeLayout:'studio',mascot});
  await checkAbove();
  assert.ok(await page.evaluate(()=>document.querySelector('#codex-prism-home-studio-seat').getBoundingClientRect().bottom
    <=document.querySelector('.cp-dual-stage').getBoundingClientRect().top));
  await hostPatch(page,{homeLayout:'centered',mascot});
  await page.setViewportSize({width:830,height:700});
  await rail.evaluate(el=>{el.style.height='78px';});
  await page.waitForFunction(()=>document.querySelector('.cp-dual-stage').getBoundingClientRect().bottom
    <=document.querySelector('.mock-rail').getBoundingClientRect().top);
  await checkAbove();
  await rail.evaluate(el=>{
    el.dataset.composerRailPlacement='below';
    el.parentElement.append(el);
  });
  await page.waitForSelector('.cp-snow-scene[data-cp-above-rail]',{state:'detached'});
  assert.equal((await geometry()).editor,132);
  await checkWidth('[data-composer-surface-variant]');
  await rail.evaluate(el=>{
    el.dataset.composerRailPlacement='responsive';
    el.setAttribute('data-composer-utility-rail','');
    el.removeAttribute('data-composer-rail');
    el.parentElement.prepend(el);
  });
  await hostPatch(page,{homeLayout:'native',mascot:{...mascot,enabled:false}});
  assert.ok((await geometry()).snow>=0);
  await checkWidth('.mock-rail');
  await rail.evaluate(el=>el.style.display='none');
  await page.waitForSelector('.cp-snow-scene[data-cp-above-rail]',{state:'detached'});
  assert.equal((await geometry()).editor,132);
  await checkWidth('[data-composer-surface-variant]');
  assert.equal(await draft.textContent(),'draft');
});

test('home layouts switch between Studio, centered and native without touching drafts',async t=>{
  const page=await homeAndDot(t);
  const home=page.locator('[data-composer-placement=home]');
  const draft=home.locator('.ProseMirror');
  await draft.fill('draft');
  const change=homeLayout=>hostPatch(page,{homeLayout,mascot:{enabled:false}});
  await change('centered');
  assert.equal(await home.getAttribute('data-cp-home-layout'),'centered');
  assert.equal(await page.locator('#codex-prism-home-studio-seat').count(),0);
  await change('native');
  assert.equal(await home.getAttribute('data-cp-home-layout'),null);
  assert.equal(await page.locator('.cp-atmosphere[data-home="1"]').count(),0);
  await change('studio');
  await page.locator('#codex-prism-home-studio-seat').waitFor({state:'attached',timeout:3000});
  assert.equal(await draft.textContent(),'draft');
});

test('home usage scope filters projects and supports a full year',async t=>{
  const page=await homeAndDot(t);
  page.setDefaultTimeout(3000);
  await page.locator('.cp-hs-heat').waitFor({state:'attached'});
  await page.evaluate(()=>window.__codexPrismHomeStats({sig:'scope',records:[
    {project:'main',days:{'2026-01-01':{t:200}}},
    {project:'agent',subagent:true,estimated:true,days:{'2026-01-02':{t:123}}}
  ]}));
  assert.equal(await page.locator('.cp-hs-cell').count(),182);
  await page.locator('[data-heat-days="365"]').click();
  assert.equal(await page.locator('.cp-hs-cell').count(),365);
  const scope=page.locator('[data-agent-scope]');
  await scope.selectOption('subagent');
  assert.equal(await page.locator('[data-stat=tokens] .cp-hs-stat-val').textContent(),'123');
  assert.equal(await page.locator('[data-stat=sessions] .cp-hs-stat-val').textContent(),'1');
  assert.match(await page.locator('.cp-hs-local-note').first().textContent(),/估算/);
  await scope.selectOption('main');
  assert.equal(await page.locator('[data-stat=tokens] .cp-hs-stat-val').textContent(),'200');
  assert.equal(await page.locator('option[value=agent]').count(),0);
});

async function usageFixture(t, host, deepSleep=true) {
  const page=await fixture(t,{language:'zh-CN',contextVial:true,taskIsland:true,deepSleep});
  page.setDefaultTimeout(3000);
  await page.evaluate(host=>{
    const threadId='12345678-1234-1234-1234-123456789abc';
    const box=document.querySelector('[data-composer-surface-variant]');
    box.dataset.threadId=threadId;
    box.insertAdjacentHTML('beforeend','<div><span data-context-usage aria-label="Context usage 91%">91%</span><div data-composer-trailing-controls></div></div>');
    const row=document.createElement('div');
    row.dataset.appActionSidebarThreadId=threadId;
    if (host) row.dataset.appActionSidebarThreadHostId=host;
    row.dataset.appActionSidebarThreadSelected='true';
    document.querySelector('aside').append(row);
    window.notify=(method,turnId,params={})=>window.dispatchEvent(new MessageEvent('message',{
      origin:location.origin,source:window,data:{type:'mcp-notification',method,params:{threadId,turnId,...params}}
    }));
    window.usage=(turnId,used)=>notify('thread/tokenUsage/updated',turnId,{tokenUsage:{
      total:{inputTokens:90000,outputTokens:100},last:{totalTokens:used,outputTokens:100},modelContextWindow:100000
    }});
    window.sample=data=>window.__codexPrismTelemetry({session:{threadId,matchedExact:true,contextWindow:100000,...data}});
    window.openDetails=()=>{
      const row=document.querySelector('.cp-ti-row');
      if(row.getAttribute('aria-expanded')!=='true')row.click();
    };
    window.percentages=()=>{
      openDetails();
      return [document.querySelector('.cp-pb-chip[data-role=ctx]').textContent,
        document.querySelectorAll('.cp-ti-stat-val')[5].textContent];
    };
  },host);
  await page.locator('.cp-pb-chip[data-role=ctx]').waitFor({state:'attached'});
  return page;
}

test('one batch of sidebar replacements checks the active transcript at most once',async t=>{
  const page=await usageFixture(t);
  const scans=await page.evaluate(async()=>{
    const list=document.createElement('div');
    list.dataset.sidebarNavigationRoot='';
    list.innerHTML='<span>x</span>'.repeat(20);
    document.querySelector('aside').append(list);
    notify('turn/started','one');
    usage('one',34000);
    await new Promise(requestAnimationFrame);
    const main=document.querySelector('main'), query=main.querySelectorAll;
    let scans=0;
    main.querySelectorAll=function(selector){
      if(selector==='[data-content-search-turn-key],[data-turn-id]')scans++;
      return query.call(this,selector);
    };
    try {
      for(const row of list.children)row.textContent='updated';
      await Promise.resolve();
      return scans;
    } finally { delete main.querySelectorAll; }
  });
  assert.ok(scans<=1, 'repeated transcript queries: '+scans);
});

test('changing percentages reuse the inline text node',async t=>{
  const page=await usageFixture(t);
  assert.deepEqual(await page.evaluate(()=>{
    notify('turn/started','one');
    usage('one',34000);
    const value=document.querySelector('.cp-pb-chip[data-role=ctx] .cp-pb-val');
    const original=value.firstChild;
    for(let i=1;i<=20;i++)usage('one',34000+1000*i);
    return [value.textContent, original === value.firstChild];
  }),['54%',true]);
});

test('identical usage packets do not mutate the inline bar',async t=>{
  const page=await usageFixture(t);
  assert.deepEqual(await page.evaluate(()=>{
    notify('turn/started','one');
    usage('one',34000);
    const observer=new MutationObserver(()=>{});
    observer.observe(document.querySelector('.cp-pulse-bar'),{subtree:true,attributes:true,childList:true,characterData:true});
    for(let i=0;i<100;i++)usage('one',34000);
    const count=observer.takeRecords().length;
    observer.disconnect();
    usage('one',35000);
    return [count,document.querySelector('.cp-pb-chip[data-role=ctx]').textContent];
  }),[0,'35%']);
});

test('collapsed island leaves details untouched and synchronizes before each expansion',async t=>{
  const page=await usageFixture(t);
  await taskStart(page);
  await page.waitForSelector('.cp-ti-row');
  assert.deepEqual(await page.evaluate(()=>{
    notify('turn/started','one');
    const row=document.querySelector('.cp-ti-row');
    const observer=new MutationObserver(()=>{});
    observer.observe(document.querySelector('.cp-ti-detail'),{subtree:true,attributes:true,childList:true,characterData:true});
    const results=[];
    for(const value of [34000,45000]){
      observer.takeRecords();
      notify('turn/plan/updated','one',{plan:[{status:'completed'},{status:'pending'}]});
      usage('one',value);
      const changes=observer.takeRecords().length;
      row.click();
      results.push([changes,document.querySelector('.cp-ti-fraction').textContent,
        document.querySelector('.cp-ti-stat-val').textContent,...percentages()]);
      row.click();
    }
    observer.disconnect();
    return results;
  }),[[0,'1/2','+100 tok','34%','34%'],[0,'1/2','+100 tok','45%','45%']]);
});

test('collapsed island keeps rate samples for the first frame of hover',async t=>{
  const {page,island}=await startIslandStream(t);
  await page.evaluate(()=>sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens:0}}}));
  for(const outputTokens of [15,25]){
    await page.waitForTimeout(230);
    await page.evaluate(outputTokens=>sendIsland('thread/tokenUsage/updated',{tokenUsage:{total:{outputTokens}}}),outputTokens);
  }
  const path=island.locator('.cp-ti-stat-lbl svg path');
  assert.equal(await path.getAttribute('d'),null);
  await island.locator('.cp-ti-row').hover();
  await page.waitForSelector('#codex-prism-task-island[data-expanded]');
  assert.match(await path.getAttribute('d'),/L/);
  assert.equal(await island.locator('.cp-ti-stat-val').first().textContent(),'+25 tok');
});

async function telemetryFixture(t) {
  const page=await usageFixture(t);
  await page.evaluate(()=>{
    window.forced=[];
    window.__codexPrismHostCall=json=>{
      const msg=JSON.parse(json);
      if(msg.type==='requestTelemetry' && msg.force)forced.push(msg.threadId);
    };
  });
  return page;
}

test('turn telemetry never pairs a reused turn ID across chats',async t=>{
  const page=await telemetryFixture(t);
  await taskStart(page,{turnId:'one'});
  await page.waitForFunction(()=>forced.length===1);
  assert.deepEqual(await page.evaluate(()=>{
    const threadId='12345678-1234-1234-1234-123456789abd';
    document.querySelector('[data-app-action-sidebar-thread-selected]').dataset.appActionSidebarThreadId=threadId;
    document.querySelector('[data-composer-surface-variant]').dataset.threadId=threadId;
    notify('turn/started','one',{threadId});
    return forced;
  }),['12345678-1234-1234-1234-123456789abc','12345678-1234-1234-1234-123456789abd']);
});

for(const order of ['dom-first','message-first','same-tick'])test('turn telemetry pairs start signals once '+order,async t=>{
  const page=await telemetryFixture(t);
  if(order==='message-first')await page.evaluate(()=>notify('turn/started','one'));
  await taskStart(page,{turnId:'one',notifyStart:order==='same-tick'});
  if(order==='dom-first'){
    await page.waitForFunction(()=>forced.length>0);
    await page.evaluate(()=>notify('turn/started','one'));
  }
  await page.waitForSelector('.cp-ti-row');
  assert.deepEqual(await page.evaluate(()=>{
    const first=forced.length;
    notify('turn/started','two');
    const second=forced.length;
    notify('thread/compacted','two');
    return [first,second,forced.length];
  }),[1,2,3]);
});

test('turn telemetry ignores a completed transcript while waiting for the new one',async t=>{
  const page=await telemetryFixture(t);
  await page.evaluate(()=>{
    document.querySelector('main').insertAdjacentHTML('beforeend','<article data-turn-transcript data-turn-id="old" data-turn-status="completed"></article>');
    notify('turn/started','new');
    document.querySelector('[data-composer-surface-variant]').insertAdjacentHTML('beforeend','<button aria-label="停止"></button>');
  });
  await page.waitForSelector('.cp-ti-row');
  assert.equal(await page.evaluate(()=>forced.length),1);
});

test('turn telemetry never pairs different known turns',async t=>{
  const page=await telemetryFixture(t);
  await taskStart(page,{turnId:'one'});
  await page.waitForFunction(()=>forced.length===1);
  await page.evaluate(()=>notify('turn/started','two'));
  assert.equal(await page.evaluate(()=>forced.length),2);
});

async function usagePair(t, host, deepSleep=true) {
  const page=await usageFixture(t,host,deepSleep);
  await taskStart(page);
  await page.waitForSelector('#codex-prism-task-island');
  assert.deepEqual(await page.evaluate(()=>{
    notify('turn/started','one');usage('one',90000);return percentages();
  }),['90%','90%']);
  return page;
}

test('shared usage keeps the composer reading while the island awaits fresh telemetry after compaction',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    notify('thread/compacted','one');
    const waiting=percentages();
    sample({compacted:true,sampledAt:Date.now()});
    sample({lastUsage:{totalTokens:13000},sampledAt:Date.now()+1000});
    return [waiting,percentages()];
  }),[['90%','—'],['13%','13%']]);
});

test('shared usage ignores delayed packets from a retired turn',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    notify('turn/started','two');usage('two',13000);
    usage('one',90000);
    return percentages();
  }),['13%','13%']);
});

test('shared usage avoids identity DOM lookups during deep sleep',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    const queries=[],qs=document.querySelector;
    document.querySelector=function(s){if(/thread-id|conversation-id/.test(s))queries.push(s);return qs.call(this,s)};
    try {sample({lastUsage:{totalTokens:13000},sampledAt:Date.now()})} finally {document.querySelector=qs}
    return queries;
  }),[]);
});

test('island corrects the registered start while waiting for the first transcript',async t=>{
  const page=await fixture(t,{language:'zh-CN'});
  page.setDefaultTimeout(3000);
  await page.evaluate(()=>{
    const row=document.createElement('div');
    row.dataset.appActionSidebarThreadId='fixture';row.dataset.appActionSidebarThreadSelected='true';
    document.querySelector('aside').append(row);
    window.start=at=>window.dispatchEvent(new MessageEvent('message',{origin:location.origin,source:window,
      data:{type:'mcp-notification',method:'turn/started',params:{threadId:'fixture',turn:{id:'one',startedAtMs:at}}}}));
    start();
    const button=document.createElement('button');button.setAttribute('aria-label','停止');
    document.querySelector('[data-composer-surface-variant]').append(button);
  });
  const clock=page.locator('.cp-status-clock');
  await clock.waitFor();
  await page.evaluate(()=>start(Date.now()-67000));
  assert.equal(await clock.textContent(),'1:07');
});

test('Home keeps live quotas without any history and ignores older samples',async t=>{
  const page=await homeAndDot(t);
  page.setDefaultTimeout(3000);
  await hostPatch(page,{homeStudio:true,taskIsland:false,contextVial:false,mascot:{enabled:false}});
  await page.locator('.cp-hs-tab[data-tab=quotas]').click();
  await page.evaluate(()=>{
    window.quota=(sampledAt,remainingPercent)=>window.__codexPrismTelemetry({
      rateLimits:{sampledAt,primary:{remainingPercent,windowMinutes:300}}
    });
    quota(100,83);
    window.__codexPrismHomeStats({sig:'empty',records:[]});
    quota(99,1);
  });
  const label=page.locator('.cp-hs-q-win-val');
  assert.match(await label.innerText(),/83%/);
  await page.evaluate(()=>quota(101,79));
  assert.match(await label.innerText(),/79%/);
});

test('quota windows on Home distinguish a weekly primary, a stale 5h window and a new reading', async t=>{
  const page=await homeAndDot(t);
  page.setDefaultTimeout(3500);
  await hostPatch(page,{homeStudio:true,taskIsland:false,contextVial:false,mascot:{enabled:false}});
  await page.locator('.cp-hs-tab[data-tab=quotas]').click();
  await page.evaluate(()=>{
    const now=Date.now();
    window.showQuota=ms=>window.__codexPrismTelemetry({rateLimits:{
      sampledAt:ms<0 ? now-300000 : now,
      primary:{windowMinutes:10080,remainingPercent:62},
      secondary:{windowMinutes:300,remainingPercent:7,resetsAt:now+ms},
    }});
    showQuota(-120000);
  });
  assert.deepEqual(await page.locator('.cp-hs-q-win-lbl').allTextContents(),['5h窗口','周额度']);
  assert.deepEqual(await page.locator('.cp-hs-q-win-val').allTextContents(),['待刷新','62%']);
  assert.equal(await page.locator('.cp-hs-q-pace').textContent(),'待刷新');
  assert.equal(await page.locator('.cp-hs-qbar-solid').first().evaluate(el=>el.style.width),'0%');
  await page.locator('.cp-hs-tab[data-tab=overview]').click();
  await page.locator('[data-cp-hs-expand]').click();
  await page.locator('.cp-hs-track-pct').first().waitFor({state:'attached'});
  assert.deepEqual(await page.locator('.cp-hs-track-pct').allTextContents(),['待刷新','62%']);
  await page.evaluate(()=>showQuota(3600000));
  assert.deepEqual(await page.locator('.cp-hs-track-pct').allTextContents(),['7%','62%']);
  await page.locator('.cp-hs-tab[data-tab=quotas]').click();
  assert.match(await page.locator('.cp-hs-q-win-val').first().innerText(),/^7%/);
  assert.equal(await page.locator('.cp-hs-q-pace').textContent(),'额度偏低');
});

async function quotaPage(t, quotaDisplay='smart') {
  const markup=html.replace('<div data-composer-input-layout', '<div><div data-composer-trailing-controls></div></div><div data-composer-input-layout');
  const page=await fixture(t,{language:'zh-CN',quotaDisplay,contextVial:true},undefined,markup);
  page.setDefaultTimeout(3500);
  await page.locator('.cp-pb-chip[data-role=ctx]').waitFor();
  return page;
}

test('quota windows use durations for inline and popover labels, order and warnings', async t=>{
  const page=await quotaPage(t,'both');
  const update=rateLimits=>page.evaluate(rl=>window.__codexPrismTelemetry({rateLimits:rl}),rateLimits);
  const chips=page.locator('.cp-pb-chip[data-role^=quota]:visible');
  const weekly={windowMinutes:10080,remainingPercent:32};
  const short={windowMinutes:300,remainingPercent:80};
  await update({primary:weekly});
  assert.deepEqual(await chips.allTextContents(),['周32%']);
  await chips.first().click();
  await page.locator('.pv-card.open').waitFor();
  assert.deepEqual(await page.locator('.pv-qrow').allTextContents(),['周额度32%']);
  await update({primary:weekly,secondary:short});
  assert.deepEqual(await chips.allTextContents(),['5h80%','周32%']);
  assert.deepEqual(await page.locator('.pv-qrow').allTextContents(),['5h窗口80%','周额度32%']);
  await update({secondary:{...short,remainingPercent:0}});
  assert.deepEqual(await chips.allTextContents(),['5h0%']);
  assert.equal(await page.locator('.pv-pace').textContent(),'5h 冷却中');
  await update({primary:{remainingPercent:0}});
  assert.deepEqual(await chips.allTextContents(),['额度0%']);
  assert.doesNotMatch(await page.locator('.pv-qt').textContent(),/周|5h/);
  await update({secondary:{windowMinutes:90,remainingPercent:42}});
  assert.deepEqual(await chips.allTextContents(),['90m42%']);
});

test('quota windows expire in place without inventing a refill or losing a fresh sample', async t=>{
  const page=await quotaPage(t);
  const chip=page.locator('.cp-pb-chip[data-role=quota]');
  await page.locator('.cp-pb-chip[data-role=ctx]').click();
  await page.locator('.pv-card.open').waitFor();
  const update=(sampledAt,delay)=>page.evaluate(([ts,ms])=>window.__codexPrismTelemetry({
    rateLimits:{sampledAt:ts,primary:{windowMinutes:300,remainingPercent:7,resetsAt:Date.now()+ms}}
  }),[sampledAt,delay]);
  await update(100,600);
  assert.equal(await chip.textContent(),'5h7%');
  await page.waitForFunction(()=>document.querySelector('[data-role=quota] .cp-pb-val')?.textContent==='待刷新');
  assert.equal(await page.locator('.pv-qval').textContent(),'待刷新');
  assert.equal(await page.locator('.pv-pace').textContent(),'待刷新');
  assert.equal(await chip.getAttribute('data-warn'),'0');
  assert.equal(await page.locator('.pv-qs').evaluate(el=>el.style.width),'0%');
  await update(102,3600000);
  await update(101,-120000);
  assert.equal(await chip.textContent(),'5h7%');
  assert.match(await page.locator('.pv-qval').textContent(),/^7%/);
  assert.equal(await chip.getAttribute('data-warn'),'2');
});

test('quota windows also expire on a native meter popover without an inline toolbar', async t=>{
  const markup=html.replace('<div data-composer-input-layout','<button data-context-usage aria-label="Context usage 50%">50%</button><div data-composer-input-layout');
  const page=await fixture(t,{language:'en',contextVial:true,hideNativeRing:false},undefined,markup);
  page.setDefaultTimeout(3500);
  await page.locator('[data-cp-vial-trigger]').click();
  await page.locator('.pv-card.open').waitFor();
  assert.equal(await page.locator('.cp-pulse-bar').count(),0);
  await page.evaluate(()=>window.__codexPrismTelemetry({rateLimits:{
    primary:{remainingPercent:42,windowMinutes:300,resetsAt:Date.now()+600}
  }}));
  assert.match(await page.locator('.pv-qval').textContent(),/^42%/);
  await page.locator('.pv-qval').filter({hasText:'Pending'}).waitFor();
});

test('active vial reads the current turn once per frame and responds to compaction',async t=>{
  const page=await usagePair(t);
  await page.locator('.cp-pb-chip[data-role=ctx]').click();
  await page.locator('.pv-cv').waitFor();
  await afterLayout(page);
  const reads=await page.evaluate(async()=>{
    const main=document.querySelector('main'),query=main.querySelectorAll;
    let count=0;
    main.querySelectorAll=function(s){
      if(s==='[data-content-search-turn-key],[data-turn-id]')count++;
      return query.call(this,s);
    };
    try {
      for(let frame=0;frame<12;frame++)await new Promise(requestAnimationFrame);
      return count;
    } finally {delete main.querySelectorAll;}
  });
  assert.ok(reads>0 && reads<=14,'turn queries in 12 frames: '+reads);
  assert.deepEqual(await page.evaluate(()=>{
    notify('thread/compacted','one');
    sample({lastUsage:{totalTokens:13000},sampledAt:Date.now()+1000});
    return percentages();
  }),['13%','13%']);
});

test('home reuses aggregation during layout scans with unchanged filters',async t=>{
  const page=await homeAndDot(t);
  await page.waitForSelector('.cp-hs-heat',{state:'attached',timeout:3000});
  await page.evaluate(()=>{
    window.reads=0;
    window.__codexPrismHomeStats({sig:'same',records:[{project:'x',get days(){reads++;return {'2026-01-01':{t:1000}}}}]});
  });
  assert.equal(await page.evaluate(async()=>{
    reads=0;
    for(let i=0;i<3;i++){
      window.dispatchEvent(new Event('resize'));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }
    return reads;
  }),0);
});

test('both context displays reject a delayed pre-compaction telemetry snapshot',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    const stale={lastUsage:{totalTokens:90000},sampledAt:Date.now()-1000};
    sample(stale);
    notify('thread/compacted','one');
    sample(stale);
    const waiting=percentages();
    notify('thread/tokenUsage/updated','one',{tokenUsage:{
      last_token_usage:{input_tokens:12000,output_tokens:1000},model_context_window:100000
    }});
    return [waiting,percentages()];
  }),[['90%','—'],['13%','13%']]);
});

test('shared usage keeps the live clock identity while sidebar and composer IDs are absent',async t=>{
  const page=await usagePair(t);
  const result=await page.evaluate(async()=>{
    const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    document.querySelector('article').dataset.contentSearchTurnKey='one';
    document.querySelector('[data-app-action-sidebar-thread-selected]').remove();
    delete document.querySelector('[data-composer-surface-variant]').dataset.threadId;
    await settle();
    usage('one',22000);
    await settle();
    sample({turnSteps:2,sampledAt:Date.now()});
    sample({threadId:'22222222-1234-1234-1234-123456789abc',turnSteps:99,
      activeTaskStartedAt:Date.now()-130000,sampledAt:Date.now()});
    return [document.querySelectorAll('.cp-ti-stat-val')[4].textContent,document.querySelector('.cp-status-clock').textContent];
  });
  assert.equal(result[0],'2');
  assert.doesNotMatch(result[1],/2:1/);
});

test('shared usage rejects pre-compaction snapshots even before the first disk sample',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    notify('thread/compacted','one');
    sample({lastUsage:{totalTokens:96000},sampledAt:Date.now()-1000});
    const waiting=percentages();
    usage('one',14000);
    return [waiting,percentages()];
  }),[['90%','—'],['14%','14%']]);
});

test('shared usage ignores replayed starts after switching turns',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    notify('turn/started','two');usage('two',13000);
    notify('turn/started','one');usage('two',16000);
    return percentages();
  }),['16%','16%']);
});

test('shared usage handles nested envelopes and keeps remote host ownership',async t=>{
  const page=await usagePair(t,'remote');
  assert.deepEqual(await page.evaluate(()=>{
    const threadId=document.querySelector('[data-composer-surface-variant]').dataset.threadId;
    const send=data=>window.dispatchEvent(new MessageEvent('message',{origin:location.origin,source:window,
      data:{type:'mcp-notification',...data}}));
    send({hostId:'local',method:'thread/compacted',params:{threadId}});
    const before=percentages();
    send({message:{method:'thread/compacted'},params:{threadId}});
    const waiting=percentages();
    send({message:{method:'thread/tokenUsage/updated',params:{threadId,turnId:'one',
      tokenUsage:{last:{totalTokens:13000},modelContextWindow:100000}}}});
    return [before,waiting,percentages()];
  }),[['90%','90%'],['90%','—'],['13%','13%']]);
});

test('shared usage filters host-specific disk snapshots and preserves newer live counts',async t=>{
  const page=await usagePair(t,'remote');
  assert.deepEqual(await page.evaluate(()=>{
    const calls=()=>document.querySelectorAll('.cp-ti-stat-val')[4].textContent;
    const now=Date.now();
    sample({hostId:'remote',turnSteps:4,sampledAt:now-1500});
    sample({hostId:'local',turnSteps:99,compacted:true,sampledAt:now+100});
    const before=[calls(),...percentages()];
    notify('thread/compacted','one');
    usage('one',14000);
    sample({compacted:true,compactedAt:now-100,sampledAt:now+200});
    return [before,percentages()];
  }),[['4','90%','90%'],['14%','14%']]);
});

test('shared usage keeps the boundary when a marker has no compaction time',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    const now=Date.now();
    sample({sampledAt:now-5000,lastUsage:{totalTokens:90000}});
    notify('thread/compacted','one');
    sample({compacted:true,sampledAt:now-1500});
    sample({sampledAt:now-3000,lastUsage:{totalTokens:97000}});
    const waiting=percentages();
    sample({sampledAt:now+500,lastUsage:{totalTokens:12000}});
    return [waiting,percentages()];
  }),[['90%','—'],['12%','12%']]);
});

test('shared usage pairs both compression notifications without discarding fresh samples',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    const now=Date.now();
    const item=id=>notify('item/completed','one',{item:{type:'contextCompaction',id}});
    item('c1');
    const fresh={compactedAt:now-1500,sampledAt:now-500,lastUsage:{totalTokens:13000}};
    sample(fresh);
    notify('thread/compacted','one');
    const after=percentages();
    sample(fresh);
    const replay=percentages();
    item('c2');
    const next=percentages();
    usage('one',17000);
    notify('thread/compacted','one');
    return [after,replay,next,percentages()];
  }),[['13%','13%'],['13%','13%'],['13%','—'],['17%','17%']]);
});

test('shared usage upgrades provisional ownership and keeps the active plan and clock',async t=>{
  const page=await usagePair(t);
  await page.evaluate(()=>{document.querySelector('article').dataset.contentSearchTurnKey='one'});
  assert.deepEqual(await page.evaluate(async()=>{
    notify('turn/plan/updated','one',{plan:[{status:'completed'},{status:'pending'}]});
    notify('turn/started','one',{turn:{id:'one',startedAtMs:Date.now()-65000}});
    const row=document.querySelector('[data-app-action-sidebar-thread-selected]');
    row.dataset.appActionSidebarThreadHostId='remote';
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    usage('one',19000);
    const first=percentages();
    notify('turn/started','one',{turn:{id:'one',startedAtMs:Date.now()-68000}});
    usage('one',18000);
    return [...first,...percentages(),document.querySelector('.cp-ti-fraction').textContent,
      document.querySelector('.cp-ti-background').textContent,document.querySelector('.cp-status-clock').textContent.slice(0,2)];
  }),['19%','19%','18%','18%','1/2','','1:']);
});

test('shared usage allows a confirmed new start for a completed retired ID only',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    const now=Date.now();
    const start=(id,at)=>notify('turn/started',id,{turn:{id,startedAtMs:at}});
    start('one',now-60000);
    notify('turn/completed','one',{turn:{status:'completed'}});
    start('two',now-30000);usage('two',12000);
    start('one',now-60000);usage('one',94000);
    const active=percentages();
    notify('turn/completed','two',{turn:{status:'completed'}});
    start('one',now-60000);usage('one',94000);
    const stale=percentages();
    start('one',now);usage('one',25000);
    return [active,stale,percentages()];
  }),[['12%','12%'],['12%','12%'],['25%','25%']]);
});

test('shared usage survives a composer gap across multiple scans',async t=>{
  const page=await usagePair(t);
  await page.evaluate(()=>{
    document.querySelector('article').dataset.turnId='one';
    notify('turn/plan/updated','one',{plan:[{status:'completed'},{status:'pending'}]});
    sample({turnSteps:7,sampledAt:Date.now()});
    const box=document.querySelector('[data-composer-surface-variant]');
    const parent=box.parentElement;
    window.restore=()=>{ parent.append(box);window.dispatchEvent(new Event('resize')); };
    box.remove();
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForSelector('#codex-prism-task-island',{state:'detached'});
  await page.evaluate(()=>{usage('one',23000);restore()});
  await page.waitForSelector('#codex-prism-task-island');
  assert.equal(await page.locator('.cp-pb-chip[data-role=ctx]').count(),1);
  assert.deepEqual(await page.evaluate(()=>{
    openDetails();
    const values=document.querySelectorAll('.cp-ti-stat-val');
    return [document.querySelector('.cp-ti-fraction').textContent,values[0].textContent,values[4].textContent,...percentages()];
  }),['1/2','+100 tok','7','23%','23%']);
});

for(const deepSleep of [true,false])test('shared usage replays hidden counts on wake with deep sleep '+deepSleep,async t=>{
  const page=await usagePair(t,undefined,deepSleep);
  await page.evaluate(()=>{
    const hide=window.setPrismHidden=value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    };
    sample({turnSteps:7,sampledAt:Date.now()});
    hide(true);
    usage('one',14000);
    hide(false);
  });
  await page.waitForSelector('#codex-prism-task-island');
  assert.deepEqual(await page.evaluate(()=>[...percentages(),document.querySelectorAll('.cp-ti-stat-val')[4].textContent]),['14%','14%','7']);
  await page.evaluate(()=>{
    setPrismHidden(true);
    notify('turn/started','two');
    usage('two',35000);
    setPrismHidden(false);
  });
  await page.waitForSelector('#codex-prism-task-island');
  assert.deepEqual(await page.evaluate(()=>[...percentages(),document.querySelectorAll('.cp-ti-stat-val')[4].textContent]),['35%','35%','—']);
});

test('shared usage agrees on missing capacity, zero context and cache',async t=>{
  const page=await usagePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    const send=totalTokens=>notify('thread/tokenUsage/updated','one',{tokenUsage:{
      last:{totalTokens,inputTokens:totalTokens,cachedInputTokens:totalTokens/2},total:{outputTokens:100}}});
    send(23000);
    const first=[...percentages(),document.querySelectorAll('.cp-ti-stat-val')[2].textContent,
      document.querySelector('.cp-pb-chip[data-role=cache] .cp-pb-val').textContent];
    send(0);return [first,percentages()];
  }),[['23%','23%','50.0%','50.0%'],['0%','0%']]);
});

test('composer context reserves space and retains the ring, bar and percentage through missing samples',async t=>{
  const page=await fixture(t,{language:'zh-CN',contextVial:true});
  page.setDefaultTimeout(3000);
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    const threadId=box.dataset.threadId='12345678-1234-1234-1234-123456789abc';
    box.insertAdjacentHTML('beforeend','<div><div data-composer-trailing-controls></div></div>');
    window.contextSample=(totalTokens,sampledAt)=>window.__codexPrismTelemetry({session:totalTokens==null ? null :
      {threadId,matchedExact:true,contextWindow:100000,lastUsage:{totalTokens},sampledAt}});
  });
  const chip=page.locator('.cp-pb-chip[data-role=ctx]');
  await chip.waitFor({state:'visible'});
  const read=()=>chip.evaluate(el=>[el.textContent,el.style.getPropertyValue('--cp-pb-deg'),
    el.style.getPropertyValue('--cp-pb-pct'),el.dataset.warn,el.getBoundingClientRect().width]);
  const initial=await read();
  assert.deepEqual(initial.slice(0,4),['','0deg','0%','0']);
  await page.evaluate(()=>contextSample(100000,2000));
  const full=await read();
  assert.deepEqual(full,['100%','360deg','100%','2',initial[4]]);
  await page.evaluate(()=>contextSample(null));
  assert.deepEqual(await read(),full);
  await page.evaluate(()=>contextSample(40000,1000));
  assert.deepEqual(await read(),full);
  await page.evaluate(()=>contextSample(0,3000));
  assert.deepEqual(await read(),['0%','0deg','0%','0',initial[4]]);
});

test('composer cache keeps its width and holds request and session readings independently',async t=>{
  const page=await usageFixture(t);
  const chip=page.locator('.cp-pb-chip[data-role=cache]');
  const value=chip.locator('.cp-pb-val');
  const initial=await chip.boundingBox();
  assert.ok(initial);
  assert.equal(await value.textContent(),'');
  await page.evaluate(()=>{
    notify('turn/started','one');
    notify('thread/tokenUsage/updated','one',{tokenUsage:{
      last:{inputTokens:100,cachedInputTokens:100},total:{inputTokens:200,cachedInputTokens:150}}});
  });
  assert.equal(await value.textContent(),'100.0%');
  assert.equal((await chip.boundingBox()).width,initial.width);
  await page.evaluate(()=>{
    notify('turn/started','two');
    notify('thread/tokenUsage/updated','two',{tokenUsage:{last:{inputTokens:125},total:{outputTokens:10}}});
    sample({lastUsage:{totalTokens:200},cacheHitRate:0.1,sampledAt:1});
  });
  assert.equal(await value.textContent(),'100.0%');
  await chip.evaluate(el=>el.click());
  const toggle=page.locator('[data-kpi=cache]');
  await toggle.evaluate(el=>el.click());
  assert.equal(await value.textContent(),'75.0%');
  await page.evaluate(()=>notify('thread/tokenUsage/updated','two',{tokenUsage:{total:{inputTokens:400,cachedInputTokens:200}}}));
  assert.equal(await value.textContent(),'50.0%');
  await toggle.evaluate(el=>el.click());
  assert.equal(await value.textContent(),'100.0%');
  await page.evaluate(()=>notify('thread/tokenUsage/updated','two',{tokenUsage:{last:{inputTokens:125,cachedInputTokens:0}}}));
  assert.equal(await value.textContent(),'0.0%');
  assert.equal((await chip.boundingBox()).width,initial.width);
});

test('composer reserves space before the first speed and holds the last reading until the next sample',async t=>{
  const page=await usagePair(t);
  const chip=page.locator('.cp-pb-chip[data-role=tps]');
  assert.equal(await chip.textContent(),'tok/s');
  const initial=await chip.boundingBox();
  assert.ok(initial);
  const rates=await page.evaluate(async()=>{
    sample({latestTps:75,avgTps:80,sampledAt:Date.now()});
    for(const outputTokens of [120,180]){
      await new Promise(r=>setTimeout(r,340));
      notify('thread/tokenUsage/updated','one',{tokenUsage:{
        last:{totalTokens:10000,outputTokens:10},total:{outputTokens,inputTokens:10000},modelContextWindow:100000}});
    }
    return [document.querySelector('.cp-pb-chip[data-role=tps] .cp-pb-val').textContent,
      document.querySelectorAll('.cp-ti-stat-val')[1].textContent];
  });
  assert.ok(Number(rates[0])>0);
  assert.equal(rates[1],rates[0]+' tok/s');
  const live=await chip.boundingBox();
  assert.equal(live.width,initial.width);
  await page.waitForFunction(()=>document.querySelectorAll('.cp-ti-stat-val')[1].textContent==='—',null,{timeout:4500});
  assert.equal(await chip.textContent(),rates[0]+'tok/s');
  assert.deepEqual(await chip.boundingBox(),live);
  await page.waitForTimeout(300);
  await page.evaluate(()=>notify('thread/tokenUsage/updated','one',{tokenUsage:{
    last:{totalTokens:10010,outputTokens:5},total:{outputTokens:185,inputTokens:10000}}}));
  assert.match(await chip.textContent(),/^\d+\.\dtok\/s$/);
  assert.notEqual(await chip.textContent(),rates[0]+'tok/s');
});

async function sequencePair(t,deepSleep=true) {
  const page=await usagePair(t,undefined,deepSleep);
  await page.evaluate(async()=>{
    window.turnNode=document.querySelector('article');
    window.chatBox=document.querySelector('[data-composer-surface-variant]');
    window.chatRow=document.querySelector('[data-app-action-sidebar-thread-selected]');
    window.otherId='12345678-1234-1234-1234-123456789abd';
    window.scanTask=async key=>{
      if(key)turnNode.dataset.turnId=key;
      window.dispatchEvent(new Event('resize'));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    };
    window.hideTask=value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    };
    window.output=(turnId,outputTokens,used=30000,threadId=chatBox.dataset.threadId)=>
      notify('thread/tokenUsage/updated',turnId,{threadId,tokenUsage:{
        last:{totalTokens:used,outputTokens:10},total:{outputTokens,inputTokens:90000},modelContextWindow:100000}});
    window.taskValues=()=>{
      openDetails();
      return [document.querySelector('.cp-ti-fraction').textContent,
        document.querySelectorAll('.cp-ti-stat-val')[0].textContent,...percentages()];
    };
    await scanTask('one');
  });
  return page;
}

test('usage sequence preserves early packets when the selected chat changes before a scan',async t=>{
  const page=await sequencePair(t);
  assert.deepEqual(await page.evaluate(async()=>{
    chatRow.dataset.appActionSidebarThreadId=chatBox.dataset.threadId=otherId;
    turnNode.dataset.turnId='two';
    notify('turn/started','two',{threadId:otherId});
    notify('turn/plan/updated','two',{threadId:otherId,plan:[{status:'completed'}]});
    output('two',110,27000);
    await scanTask();
    usage('one',88000);
    return taskValues();
  }),['1/1','+10 tok','27%','27%']);
});

test('usage sequence accepts missing starts after terminal thread status and ignores retired turns',async t=>{
  const page=await sequencePair(t);
  assert.deepEqual(await page.evaluate(async()=>{
    const results=[];
    let previous='one';
    for(const type of ['idle','systemError','notLoaded']){
      notify('thread/status/changed',previous,{status:{type}});
      await scanTask(type);
      output(type,110+results.length*10);
      usage(previous,98000);
      results.push(percentages());
      previous=type;
    }
    return results;
  }),Array(3).fill(['30%','30%']));
});

test('usage sequence binds a plan arriving before start only to its own turn',async t=>{
  const page=await sequencePair(t);
  assert.deepEqual(await page.evaluate(async()=>{
    notify('turn/completed','one',{turn:{status:'completed'}});
    await scanTask('two');
    notify('turn/plan/updated','two',{plan:[{status:'pending'}]});
    const first=taskValues();
    notify('turn/started','two');
    const second=taskValues();
    output('two',140);
    return [[first[0],first[1],first[3]],[second[0],second[1],second[3]],taskValues()];
  }),[['0/1','—','—'],['0/1','—','—'],['0/1','+40 tok','30%','30%']]);
});

test('usage sequence invalidates cached live counts on combined compaction and disk usage',async t=>{
  const page=await sequencePair(t);
  assert.deepEqual(await page.evaluate(async()=>{
    const id=chatBox.dataset.threadId;
    chatRow.dataset.appActionSidebarThreadId=chatBox.dataset.threadId=otherId;
    await scanTask();
    const compactedAt=Date.now();
    chatRow.dataset.appActionSidebarThreadId=chatBox.dataset.threadId=id;
    await scanTask();
    sample({compacted:false,compactedAt,sampledAt:Date.now(),lastUsage:{totalTokens:12000}});
    const after=percentages();
    usage('one',13000);
    sample({compacted:false,compactedAt,sampledAt:Date.now(),lastUsage:{totalTokens:12000}});
    return [after,percentages()];
  }),[['12%','12%'],['13%','13%']]);
});

test('usage sequence suppresses late-bound rates during approval and resumes afterwards',async t=>{
  const page=await sequencePair(t);
  await page.evaluate(async()=>{
    turnNode.dataset.approvalPending='true';
    notify('turn/completed','one',{turn:{status:'completed'}});
    await scanTask('two');
    output('two',110);
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=approval]');
  const rates=await page.evaluate(async()=>{
    openDetails();
    const read=()=>[document.querySelectorAll('.cp-ti-stat-val')[1].textContent,
      document.querySelector('.cp-pb-chip[data-role=tps]').textContent];
    await new Promise(r=>setTimeout(r,300));
    output('two',140);
    const paused=read();
    turnNode.dataset.approvalPending='false';
    await scanTask();
    await new Promise(r=>setTimeout(r,300));
    output('two',165);
    return [paused,read()];
  });
  assert.deepEqual(rates[0],['—','tok/s']);
  assert.match(rates[1][0],/tok\/s/);
  assert.equal(rates[1][1],rates[1][0].replace(' ',''));
  assert.ok(await page.locator('.cp-pb-chip[data-role=tps]').isVisible());
});

test('hideNativeRing hides and restores the native context ring independently of contextVial',async t=>{
  const page=await fixture(t,{language:'zh-CN',contextVial:true,hideNativeRing:true});
  page.setDefaultTimeout(3000);
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.dataset.composerPlacement='thread';
    box.insertAdjacentHTML('beforeend','<div><span data-context-usage aria-label="Context usage 42%">42%</span><div data-composer-trailing-controls></div></div>');
  });
  await page.waitForSelector('[data-cp-context][data-cp-context-source="prism"]',{state:'attached'});
  assert.equal(await page.locator('[data-cp-context]').evaluate(el=>getComputedStyle(el).visibility),'hidden');
  assert.equal(await page.locator('[data-cp-context]').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({language:'zh-CN',contextVial:true,hideNativeRing:false}));
  await page.waitForFunction(()=>!document.querySelector('[data-cp-context]')?.hasAttribute('data-cp-context-source'));
  assert.equal(await page.locator('[data-cp-context]').evaluate(el=>getComputedStyle(el).visibility),'visible');
  await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),normalizeConfig({language:'zh-CN',contextVial:false,hideNativeRing:true}));
  await page.waitForSelector('[data-cp-context][data-cp-context-source="prism"]',{state:'attached'});
  assert.equal(await page.locator('.cp-pulse-bar').count(),0);
  assert.equal(await page.locator('[data-cp-context]').evaluate(el=>getComputedStyle(el).visibility),'hidden');
});

test('Dot composer with data-dot-composer never mounts Home Studio',async t=>{
  const page=await homeAndDot(t);
  await page.waitForSelector('#codex-prism-home-studio-seat',{state:'attached',timeout:3000});
  await page.evaluate(()=>{
    const active=document.querySelector('[data-composer-placement="home"] .ProseMirror');
    active.closest('[data-composer-surface-variant]').setAttribute('data-dot-composer','1');
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(()=>!document.querySelector('#codex-prism-home-studio-seat'),null,{timeout:3000});
});

test('usage sequence restores the transcript owner when the sidebar is absent on wake',async t=>{
  const page=await sequencePair(t);
  assert.deepEqual(await page.evaluate(async()=>{
    turnNode.dataset.contentSearchTurnKey='one';
    chatRow.remove();
    await scanTask();
    usage('one',13000);
    hideTask(true);
    usage('one',21000);
    hideTask(false);
    await scanTask();
    return percentages();
  }),['21%','21%']);
});

for(const deepSleep of [true,false])test('usage sequence keeps a newer hidden turn while the transcript catches up '+deepSleep,async t=>{
  const page=await sequencePair(t,deepSleep);
  assert.deepEqual(await page.evaluate(async()=>{
    hideTask(true);
    notify('turn/started','two');
    notify('turn/plan/updated','two',{plan:[{status:'pending'}]});
    output('two',120);
    hideTask(false);
    await scanTask();
    const early=taskValues();
    await scanTask('two');
    return [early,taskValues()];
  }),Array(2).fill(['0/1','+20 tok','30%','30%']));
});

test('usage sequence resets pinned UI across chats sharing a short turn ID',async t=>{
  const page=await sequencePair(t);
  await page.evaluate(()=>openDetails());
  assert.deepEqual(await page.evaluate(async()=>{
    const island=()=>document.querySelector('#codex-prism-task-island');
    const pinned=island().hasAttribute('data-pinned');
    chatRow.dataset.appActionSidebarThreadId=chatBox.dataset.threadId=otherId;
    notify('turn/started','one',{threadId:otherId});
    notify('turn/plan/updated','one',{threadId:otherId,plan:[{status:'pending'}]});
    output('one',120,45000);
    await scanTask();
    usage('one',87000);
    return [pinned,island().hasAttribute('data-pinned'),taskValues()];
  }),[true,false,['0/1','+10 tok','45%','45%']]);
});

test('usage sequence ignores a delayed terminal status for an older background turn',async t=>{
  const page=await sequencePair(t);
  assert.deepEqual(await page.evaluate(()=>{
    const count=()=>document.querySelector('.cp-ti-background').textContent;
    notify('turn/started','old',{threadId:otherId});
    notify('turn/started','current',{threadId:otherId});
    const active=count();
    notify('thread/status/changed','old',{threadId:otherId,status:{type:'idle'}});
    const late=count();
    notify('thread/status/changed',undefined,{threadId:otherId,status:{type:'idle'}});
    return [active!=='' && active===late,count()];
  }),[true,'']);
});

test('usage sequence pauses a late start after the plan during approval',async t=>{
  const page=await sequencePair(t);
  await page.evaluate(async()=>{
    turnNode.dataset.approvalPending='true';
    await scanTask('two');
    notify('turn/plan/updated','two',{plan:[{status:'pending'}]});
    notify('turn/started','two');
  });
  await page.waitForSelector('#codex-prism-task-island[data-phase=approval]');
  assert.deepEqual(await page.evaluate(async()=>{
    await new Promise(r=>setTimeout(r,310));
    output('two',150);
    return [taskValues(),document.querySelectorAll('.cp-ti-stat-val')[1].textContent,
      document.querySelector('.cp-pb-chip[data-role=tps]').textContent];
  }),[['0/1','+50 tok','30%','30%'],'—','tok/s']);
  assert.ok(await page.locator('.cp-pb-chip[data-role=tps]').isVisible());
});

test('performance mode disables wallpaper blur on menu and listbox',async t=>{
  const page=await fixture(t,{performanceMode:true,wallpaper:{enabled:true,scene:'moon'}});
  assert.deepEqual(await page.evaluate(()=>['menu','listbox'].map(role=>{
    const panel=document.createElement('div');
    panel.setAttribute('role',role);
    document.body.append(panel);
    return getComputedStyle(panel).backdropFilter;
  })),['none','none']);
});

test('full-page settings panels clear opaque electron:bg-surface and sticky tabs over wallpaper while dialogs stay opaque',async t=>{
  const page=await fixture(t,{darkPalette:'warm',wallpaper:{enabled:true,scene:'moon',convOverlay:4}});
  const result=await page.evaluate(()=>{
    document.documentElement.setAttribute('data-codex-window-type','electron');
    const hostCss=document.createElement('style');
    hostCss.textContent=`
      .electron\\:bg-surface{background-color:var(--color-surface)}
      .bg-surface{background-color:var(--color-surface)}
      .sticky.bg-surface::after{content:"";background-image:linear-gradient(to bottom,var(--color-surface),transparent)}
      .shell-test[data-sticky]::before{content:"";background-color:var(--color-surface)}
    `;
    document.head.append(hostCss);
    const main=document.querySelector('[data-app-shell-main-surface]');
    main.innerHTML=`
      <div data-settings-panel="true">
        <div class="flex h-full electron:bg-surface">
          <div class="shell-test" data-sticky="true"></div>
          <div class="shell-test" data-sticky="true" data-scrolled="true"></div>
          <div class="sticky z-30 bg-surface"></div>
          <div class="border-t bg-surface"></div>
        </div>
      </div>`;
    const dialog=document.createElement('div');
    dialog.setAttribute('role','dialog');
    dialog.innerHTML=`<div class="settings-dialog"><div data-settings-panel="true"><div class="electron:bg-surface settings-dialog-content"></div></div></div>`;
    document.body.append(dialog);
    const menu=document.createElement('div');
    menu.setAttribute('role','menu');
    document.body.append(menu);
    const bg=sel=>getComputedStyle(document.querySelector(sel)).backgroundColor;
    const beforeBg=sel=>getComputedStyle(document.querySelector(sel),'::before').backgroundColor;
    const afterImg=sel=>getComputedStyle(document.querySelector(sel),'::after').backgroundImage;
    return {
      panelBg:bg('[data-app-shell-main-surface] [data-settings-panel] [class~="electron:bg-surface"]'),
      stickyBg:bg('[data-app-shell-main-surface] [data-settings-panel] .sticky.bg-surface'),
      stickyAfter:afterImg('[data-app-shell-main-surface] [data-settings-panel] .sticky.bg-surface'),
      footerBg:bg('[data-app-shell-main-surface] [data-settings-panel] .border-t.bg-surface'),
      headerTopBg:beforeBg('[data-app-shell-main-surface] .shell-test[data-sticky]:not([data-scrolled])'),
      headerScrolledBg:beforeBg('[data-app-shell-main-surface] .shell-test[data-sticky][data-scrolled]'),
      dialogBg:bg('[role="dialog"] .settings-dialog-content'),
      menuBlur:getComputedStyle(menu).backdropFilter,
    };
  });
  assert.equal(result.panelBg,'rgba(0, 0, 0, 0)');
  assert.equal(result.stickyBg,'rgba(0, 0, 0, 0)');
  assert.equal(result.stickyAfter,'none');
  assert.notEqual(result.footerBg,'rgb(20, 20, 19)');
  assert.equal(result.headerTopBg,'rgba(0, 0, 0, 0)');
  assert.notEqual(result.headerScrolledBg,'rgb(20, 20, 19)');
  assert.equal(result.dialogBg,'rgb(32, 31, 28)');
  assert.match(result.menuBlur,/blur\(18px\)/);
});

const afterLayout = page => page.evaluate(()=>new Promise(resolve=>
  requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));

// Use a solid native thumb so a pointer-transparent gradient covering it is
// detectable even when ordinary DOM hit tests succeed.
for (const themeMode of ['dark','light']) test('Mac split layout keeps the scrollbar, last line and attachment controls clear in '+themeMode,async t=>{
  const engine=await chromium.launch({...launch,headless:true,ignoreDefaultArgs:['--hide-scrollbars']});
  t.after(()=>engine.close());
  const page=await fixture(t,{themeMode,language:'zh-CN',intensity:60,ambientGlow:true},undefined,html,engine);
  page.setDefaultTimeout(3500);
  await page.addStyleTag({content:`
    main{display:flex;min-width:0}
    [data-app-action-timeline-scroll]{position:relative;flex:1;min-width:0}
    [data-thread-scroll-container]{position:absolute;inset:0;overflow-y:scroll}
    [data-thread-scroll-container]::-webkit-scrollbar{width:14px}
    [data-thread-scroll-container]::-webkit-scrollbar-thumb{background:rgb(0,240,60)}
    [data-app-shell-tab-panel-controller=right]{flex:none;width:340px}
    [data-composer-attachments-scroll-container]{display:flex;gap:8px;overflow:auto;padding-inline:12px}
    [data-composer-attachment]{flex:none;width:122px;height:122px}
    .actions,[data-composer-trailing-controls]{display:flex;align-items:center;gap:4px}
    .actions button{height:32px}
  `});
  await page.evaluate(()=>{
    const timeline=document.querySelector('[data-app-action-timeline-scroll]');
    timeline.insertAdjacentHTML('afterend','<aside data-app-shell-tab-panel-controller="right"><diffs-container>Diff</diffs-container></aside>');
    timeline.insertAdjacentHTML('afterbegin','<div data-thread-scroll-container><article data-turn-transcript style="padding-top:1250px;padding-bottom:264px"><span id="last-line">最后一行</span></article></div>');
    const box=timeline.querySelector('[data-composer-surface-variant]');
    box.dataset.composerLayout='multiline';
    const tile='<div data-composer-attachment><div class="composer-attachment-surface"></div><button aria-label="删除图片">×</button></div>';
    box.insertAdjacentHTML('afterbegin','<div data-composer-attachments><div data-composer-attachments-scroll-container>'+tile.repeat(8)+'</div></div>');
    box.insertAdjacentHTML('beforeend','<div class="actions"><button>+</button><div style="flex:1"></div><div data-composer-trailing-controls><button id="model">模型</button><button id="send" aria-label="发送">↑</button></div></div>');
  });
  await page.locator('.ProseMirror').fill('第一行\n第二行');
  await page.locator('[data-cp-rail]').waitFor();
  const scroll=page.locator('[data-thread-scroll-container]');
  for(const paneWidth of [580,388,720]){
    await page.setViewportSize({width:268+paneWidth+340,height:580});
    await afterLayout(page);
    await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);
    await page.locator('[data-cp-rail]').evaluate(el=>el.scrollLeft=el.scrollWidth);
    await afterLayout(page);
    const result=await scroll.evaluate(el=>{
      const box=document.querySelector('[data-composer-surface-variant]');
      const r=el.getBoundingClientRect(),b=box.getBoundingClientRect();
      const hit=node=>{
        const rect=node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));
      };
      const remove=box.querySelectorAll('[data-cp-remove]');
      const last=document.getElementById('last-line');
      const range=document.createRange();
      range.selectNodeContents(box.querySelector('.ProseMirror'));
      return {width:r.width,gutter:r.width-el.clientWidth,clear:b.right<=r.left+el.clientWidth,
        overflow:box.scrollWidth-box.clientWidth,buttons:[remove[remove.length-1],box.querySelector('#model'),box.querySelector('#send')].map(hit),
        last:hit(last) && last.getBoundingClientRect().bottom<b.top,
        draft:range.getBoundingClientRect().bottom<=box.querySelector('.actions').getBoundingClientRect().top};
    });
    assert.equal(result.width,paneWidth);
    assert.ok(result.clear && !result.overflow && result.buttons.every(Boolean) && result.last && result.draft,JSON.stringify(result));
    const r=await scroll.boundingBox();
    const x=r.x+r.width-7,y=r.y+r.height-16;
    const sample=async()=>page.evaluate(async data=>{
      const img=new Image();
      img.src='data:image/png;base64,'+data;
      await img.decode();
      const ctx=document.createElement('canvas').getContext('2d');
      ctx.drawImage(img,0,0);
      return [...ctx.getImageData(0,0,1,1).data].slice(0,3);
    },(await page.screenshot({clip:{x,y,width:1,height:1}})).toString('base64'));
    const rgb=await sample();
    // A faint composer shadow is allowed. An overlapping fade changes the
    // marker by over 150 levels in both themes.
    assert.ok(rgb[0]<12 && rgb[1]>=228 && Math.abs(rgb[2]-60)<12,JSON.stringify({paneWidth,...result,rgb}));
    const start=await scroll.evaluate(el=>el.scrollTop);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x,y-64,{steps:5});
    await page.mouse.up();
    await page.waitForFunction(top=>document.querySelector('[data-thread-scroll-container]').scrollTop<top,start);
  }
  await scroll.evaluate(el=>el.style.scrollbarWidth='none');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.host-footer'),'::before').right==='0px');
});

test('Mac regression: inline metrics leave room for editing and native controls as widths change',async t=>{
  const markup=html.replace('data-composer-surface-variant="default"',
    'data-composer-surface-variant="default" data-composer-layout="single-line"')
    .replace('<div data-composer-input-layout','<button>+</button><div data-composer-input-layout')
    .replace('</p></div></div>','</p></div></div><div data-composer-trailing-controls style="display:flex"><button id="model" style="width:112px">Model</button><button id="send" style="width:36px">↑</button></div>')
    .replace('</style>',`[data-composer-surface-variant]{display:grid;grid-template-columns:36px minmax(0,1fr) auto;align-items:center}</style>`);
  const page=await fixture(t,{intensity:0,language:'zh-CN'},undefined,markup);
  await page.waitForSelector('.cp-pulse-bar',{timeout:2500});
  const measure=async(width,modelWidth=112)=>{
    await page.evaluate(([w,m])=>{
      document.querySelector('[data-composer-surface-variant]').style.width=w+'px';
      document.querySelector('#model').style.width=m+'px';
    },[width,modelWidth]);
    await afterLayout(page);
    return page.evaluate(()=>{
      const box=document.querySelector('[data-composer-surface-variant]');
      const send=box.querySelector('#send'), r=send.getBoundingClientRect();
      return {width:box.querySelector('.ProseMirror').clientWidth,overflow:box.scrollWidth-box.clientWidth,
        clickable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===send,
        roles:[...box.querySelectorAll('.cp-pb-chip')].filter(el=>el.offsetWidth).map(el=>el.dataset.role)};
    });
  };
  const wide=await measure(736);
  assert.deepEqual(wide.roles,['tps','cache','ctx']);
  for(const [w,m] of [[560,112],[560,220],[440,112],[400,112],[360,112]]){
    const result=await measure(w,m);
    assert.ok(result.width>=96 && result.overflow===0 && result.clickable && result.roles.includes('ctx'),
      JSON.stringify({w,m,...result}));
  }
  // Once even the icon would starve the grid's middle column, give all
  // available space back to the editor. Keep the native controls intact.
  for(const [w,m,min] of [[400,176,96],[360,220,44]]){
    const result=await measure(w,m);
    assert.ok(result.width>=min && result.clickable && !result.overflow,JSON.stringify(result));
    assert.deepEqual(result.roles,[]);
    assert.equal(await page.locator('#model').evaluate(el=>el.offsetWidth),m);
    assert.deepEqual(await measure(736),wide);
  }
  await measure(360);
  await page.locator('.ProseMirror').fill('中文草稿');
  await page.locator('.cp-pb-chip[data-role=ctx]').click({timeout:2000});
  await page.locator('.pv-card.open').waitFor({timeout:2000});
  await page.keyboard.press('Escape');
  assert.deepEqual(await measure(736),wide);
  assert.equal(await page.locator('.ProseMirror').textContent(),'中文草稿');
  // The footer moves below the input after wrapping. An elastic spacer must
  // release space again when the window grows.
  await page.evaluate(()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    box.dataset.composerLayout='multiline';
    box.style.display='block';
    const row=document.createElement('div');
    row.style.cssText='display:flex;align-items:center;gap:4px';
    row.append(box.firstElementChild);
    row.insertAdjacentHTML('beforeend','<div style="flex:1"></div>');
    row.append(box.querySelector('[data-composer-trailing-controls]'));
    box.append(row);
  });
  await page.waitForFunction(()=>document.querySelector('.cp-pulse-bar')?.nextElementSibling?.hasAttribute('data-composer-trailing-controls'),null,{timeout:2000});
  const narrow=await measure(360,220);
  assert.ok(narrow.clickable && narrow.overflow===0 && narrow.roles.join()==='ctx',JSON.stringify(narrow));
  assert.deepEqual((await measure(736)).roles,wide.roles);
});

// Adapted from XiGuaOhh/codex-prism #12 for the Mac two-window strip.
test('Mac priority: overlay toolbar yields to typing and restores both quotas on reflow',async t=>{
  const markup=html.replace('</p></div></div>',`</p></div></div>
    <div data-composer-body style="display:flex;align-items:center;justify-content:space-between;position:absolute;inset:92px 0 auto;height:36px;z-index:10">
      <button style="width:98px">Attach</button>
      <div data-composer-trailing-controls style="display:flex;gap:6px;align-items:center">
        <span data-context-usage aria-label="上下文用量 63%" style="width:16px;height:16px"></span>
        <button data-selected-reasoning-effort style="width:110px">Model</button><button id="send">Send</button>
      </div>
    </div>`);
  const page=await fixture(t,{language:'zh-CN',intensity:0,quotaDisplay:'both'},undefined,markup);
  page.setDefaultTimeout(3000);
  const box=page.locator('[data-composer-surface-variant]');
  const bar=box.locator('.cp-pulse-bar');
  await bar.waitFor();
  await box.evaluate(el=>{
    el.style.height='143px';
    el.querySelector('.ProseMirror p').textContent='测试草稿'.repeat(12);
    window.__codexPrismTelemetry({rateLimits:{
      primary:{windowMinutes:300,remainingPercent:81},secondary:{windowMinutes:10080,remainingPercent:32},
    }});
  });
  const change=async(single,zoom)=>{
    await box.evaluate((el,[one,z])=>{
      el.style.zoom=z;
      el.dataset.composerLayout=one?'single-line':'multi-line';
      const input=el.querySelector('[data-composer-input-layout]');
      input.style.height=one?'40px':'72px';
      input.style.width=one?'71%':'100%';
      el.querySelector('[data-composer-body]').style.top=one?'12px':'92px';
    },[single,zoom]);
    await afterLayout(page);
  };
  const checkVisible=async()=>{
    await bar.waitFor();
    assert.deepEqual(await bar.locator('[data-role^=quota]:visible').allTextContents(),['5h81%','周32%']);
  };
  await checkVisible();
  await bar.locator('[data-role=ctx]').click();
  await page.locator('.pv-card.open').waitFor();
  for(const zoom of [1,1.25]){
    await change(true,zoom);
    assert.ok(!await bar.isVisible(),'strip obscures the single-line input');
    assert.equal(await page.locator('.pv-card.open').count(),0);
    const hits=await box.evaluate(el=>{
      const at=(e,x)=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.left+x*r.width,r.top+r.height/2)};
      const editor=el.querySelector('.ProseMirror');
      const send=el.querySelector('#send');
      return [editor.contains(at(editor,.88)),at(send,.5)===send];
    });
    assert.deepEqual(hits,[true,true]);
    // A position-only change produces no resize notification.
    const toolbar=box.locator('[data-composer-body]');
    await toolbar.evaluate(el=>el.style.top='92px');
    await checkVisible();
    await toolbar.evaluate(el=>el.style.top='12px');
    await bar.waitFor({state:'hidden'});
    // Only the input changes width, without changing the outer composer.
    const input=box.locator('[data-composer-input-layout]');
    await input.evaluate(el=>el.style.width='18%');
    await checkVisible();
    await input.evaluate(el=>el.style.width='71%');
    await bar.waitFor({state:'hidden'});
    await change(false,zoom);
    await checkVisible();
    assert.equal(await box.locator('.ProseMirror').textContent(),'测试草稿'.repeat(12));
  }
  await change(true,1);
  await hostPatch(page,{contextVial:false,mascot:{enabled:false}});
  assert.equal(await page.locator('[data-cp-vial-overlap],.cp-pulse-bar').count(),0);
});

test('Mac regression: transient toolbar, queue and sidebar blur reuse one caret',async t=>{
  const page=await editor(t);
  await page.keyboard.insertText('草稿');
  await caret(page);
  await page.evaluate(()=>{
    document.querySelector('[data-composer-surface-variant]').insertAdjacentHTML('beforeend','<button id="model">Model</button>');
    document.querySelector('aside').innerHTML='<button data-sidebar-destination>Home</button>';
    window.initialCaret=document.querySelector('.cp-smooth-caret');
  });
  for(const selector of ['#model','[data-sidebar-destination]',null]){
    await page.evaluate(sel=>{
      if(sel)document.querySelector(sel).focus();
      else document.querySelector('.ProseMirror').blur();
      document.dispatchEvent(new Event('selectionchange'));
    },selector);
    await afterLayout(page);
    assert.equal(await page.locator('[data-codex-prism-caret-visible]').count(),0);
    assert.equal(await page.locator('[data-codex-prism-smooth-caret]').count(),0);
    await page.locator('.ProseMirror').focus();
    assert.ok((await caret(page)).visible);
    assert.equal(await page.evaluate(()=>initialCaret===document.querySelector('[data-codex-prism-caret-visible]')),true);
    assert.equal(await page.locator('.cp-smooth-caret').count(),1);
  }
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  assert.equal(await page.locator('.cp-smooth-caret').count(),0);
});

async function companionFixture(t,mascot,chance){
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  await page.clock.install({time:new Date('2026-06-18T12:00:00')});
  await page.clock.pauseAt(new Date('2026-06-18T12:00:01'));
  await page.setContent('<div id="stage" style="position:relative;width:840px;height:84px"></div>');
  await page.evaluate(n=>{window.companionRoll=n; Math.random=()=>window.companionRoll;},chance);
  await page.addScriptTag({content:runtimeParts(['optics/bond.js','optics/winter.js',...rigParts])});
  await page.evaluate(mascot=>{
    window.rig=mascotRig.mountDualMascotStage(document.querySelector('#stage'),{mascot,camp:'gemini',streamTier:3});
  },mascot);
  return page;
}

const tapCompanions=page=>page.locator('[data-mascot-id]').evaluateAll(els=>{
  for(const el of els)for(const type of ['pointerdown','pointerup']){
    el.dispatchEvent(new PointerEvent(type,{pointerType:'mouse',pointerId:1,button:0,buttons:type==='pointerdown'?1:0,bubbles:true}));
  }
});

test('companion writing starts from a clean sheet and continuous typing keeps the pen moving',async t=>{
  const page=await companionFixture(t,'r:k1',0.5);
  const type=mark=>page.evaluate(mark=>rig.onUserType(mark),mark);
  const frame=()=>page.evaluate(()=>rig.getLayoutSnapshot().actors[0].renderCache);
  await page.clock.runFor(300);
  await type('a');
  await page.clock.runFor(100);
  const first=await frame();
  assert.equal(first.poseKey,'write');
  const cycle=[first.frameIdx];
  for(let i=0;i<10;i++){
    await type('b');
    await page.clock.runFor(100);
    cycle.push((await frame()).frameIdx);
  }
  assert.ok(new Set(cycle).size>=8);
  assert.equal(cycle.at(-1),first.frameIdx);
  await page.clock.runFor(400);
  assert.equal((await frame()).poseKey,'write');
  await type('？');
  await page.clock.runFor(100);
  assert.equal((await frame()).poseKey,'tilt');
  await page.clock.runFor(800);
  await type('c');
  await page.clock.runFor(100);
  assert.equal((await frame()).frameIdx,first.frameIdx);
});

test('companion taps play the chosen grounded clip, with no delayed launch over the second tap',async t=>{
  const page=await companionFixture(t,'quad',0.2);
  const poses=()=>page.evaluate(()=>Object.fromEntries(rig.getLayoutSnapshot().actors.map(a=>[a.id,a.renderCache.poseKey])));
  await tapCompanions(page);
  await page.clock.runFor(500);
  assert.deepEqual(await poses(),{cat:'groom',clawd:'crabBubble',dragon:'dragonFlame',whale:'whaleSpout'});
  await page.clock.runFor(400);
  assert.deepEqual(await poses(),{cat:'idle',clawd:'crabBubble',dragon:'dragonFlame',whale:'whaleSpout'});
  await tapCompanions(page);
  await page.clock.runFor(300);
  assert.deepEqual(await poses(),{cat:'jiggle',clawd:'jiggle',dragon:'jiggle',whale:'jiggle'});
});

test('a solo crab finishes blowing a bubble in winter and can still hop on a later tap',async t=>{
  const page=await companionFixture(t,'r:c1',0.2);
  const state=()=>page.evaluate(()=>rig.getLayoutSnapshot().actors[0]);
  await page.evaluate(()=>rig.setState({winter:true}));
  await tapCompanions(page);
  const frames=new Set();
  for(let tick=0;tick<18;tick++){
    const actor=await state();
    assert.equal(actor.renderCache.poseKey,'crabBubble');
    assert.equal(actor.y,0);
    frames.add(actor.renderCache.frameIdx);
    await page.clock.runFor(100);
  }
  assert.ok(frames.size>=10);
  assert.equal((await state()).renderCache.poseKey,'idle');
  await page.clock.runFor(2800);
  await page.evaluate(()=>{window.companionRoll=0.9;});
  await tapCompanions(page);
  await page.clock.runFor(320);
  assert.equal((await state()).renderCache.poseKey,'happy');
  assert.ok((await state()).y<0);
});

test('companion hops show the tap expression in flight, keep drag poses and allow rapid taps',async t=>{
  const page=await companionFixture(t,'r:k1',0.9);
  const state=()=>page.evaluate(()=>rig.getLayoutSnapshot().actors[0]);
  await tapCompanions(page);
  await page.clock.runFor(320);
  assert.equal((await state()).renderCache.poseKey,'happy');
  assert.ok((await state()).y<0);
  await page.clock.runFor(900);
  assert.equal((await state()).y,0);
  await tapCompanions(page);
  await tapCompanions(page);
  await tapCompanions(page);
  await page.clock.runFor(280);
  assert.equal((await state()).renderCache.poseKey,'wow');
  await page.clock.runFor(900);
  const pet=page.locator('[data-mascot-id]');
  await pet.dispatchEvent('pointerdown',{pointerType:'mouse',button:0,buttons:1,pointerId:2,clientY:100});
  await pet.dispatchEvent('pointermove',{pointerType:'mouse',buttons:1,pointerId:2,clientY:64});
  assert.equal((await state()).renderCache.poseKey,'dangle');
  await pet.dispatchEvent('pointerup',{pointerType:'mouse',button:0,pointerId:2,clientY:64});
  await page.clock.runFor(1400);
  assert.equal((await state()).y,0);
});

test('companion petting locks one axis and requires two deliberate reversals within the gesture window',async t=>{
  const page=await companionFixture(t,'r:k1',0.5);
  const swipe=points=>page.locator('[data-mascot-id]').evaluate((el,points)=>{
    for(const [x,y] of points)el.dispatchEvent(new PointerEvent('pointermove',
      {pointerType:'mouse',pointerId:1,clientX:x,clientY:y,buttons:0,bubbles:true}));
    return rig.getLayoutSnapshot().actors[0].renderCache.poseKey;
  },points);
  assert.equal(await swipe([[0,0],[9,1],[10,11],[11,0],[10,11]]),'idle');
  await page.clock.runFor(1000);
  assert.equal(await swipe([[0,0],[1,12],[0,0]]),'idle');
  await page.clock.runFor(1000);
  assert.equal(await swipe([[0,12],[0,0]]),'idle');
  assert.equal(await swipe([[1,3],[0,8],[1,12],[0,7],[0,2]]),'pet');
  await page.clock.runFor(1150);
  assert.equal(await swipe([[1,0],[1,12],[1,0],[1,12]]),'idle');
});

test('Mac regression: petting accepts a deliberate rub and a hold, ignores jitter, leave and drags',async t=>{
  const page=await fixture(t,workSettings);
  const pet=page.locator('.cp-rig-mascot-actor').first();
  await pet.waitFor({timeout:2500});
  await page.evaluate(()=>{
    window.pets=[];
    window.addEventListener('codex-prism:mascot-bond-updated',({detail})=>{
      if(detail.entryId==='pet')pets.push(detail.xpGained);
    });
  });
  const swipe=(xs,buttons=0)=>pet.evaluate((el,{xs,buttons})=>{
    const r=el.getBoundingClientRect();
    for(const x of xs)el.dispatchEvent(new PointerEvent(x===null?'pointerleave':'pointermove',
      {pointerType:'mouse',pointerId:1,clientX:r.left+15+x,clientY:r.bottom-15,buttons,bubbles:true}));
  },{xs,buttons});
  await swipe([0,1,2,1,0,12,24,null,24,12,0,null]);
  await swipe([0,12,0,12],1);
  assert.deepEqual(await page.evaluate(()=>pets),[]);
  await swipe([0,12,0,12,0,12,0]);
  assert.deepEqual(await page.evaluate(()=>pets),[6]);
  await pet.dispatchEvent('pointerdown',{pointerType:'mouse',pointerId:1,button:0,buttons:1});
  await page.waitForFunction(()=>pets.length===2,null,{timeout:1300});
  await pet.dispatchEvent('pointerup',{pointerType:'mouse',pointerId:1,button:0});
  assert.deepEqual(await page.evaluate(()=>pets),[6,0]);
});

for(const nativeLayout of [true,false])test('Mac regression: home attachments keep send accessible and restore Studio '+(nativeLayout?'flex':'fallback'),async t=>{
  const page=await homeAndDot(t);
  await page.setViewportSize({width:1040,height:600});
  await page.evaluate(native=>{
    document.querySelector('.composer-wrap').remove();
    const root=document.querySelector('[data-composer-placement=home]');
    root.style.marginTop='0';
    root.setAttribute('data-codex-composer-root','');
    const main=document.querySelector('main');
    main.querySelector('[data-app-action-timeline-scroll]').remove();
    if(native){
      const layout=document.createElement('div');
      layout.className='group/home-composer-layout';
      layout.style.cssText='display:flex;flex-direction:column';
      layout.innerHTML='<div class="Greeting-test">Home</div><div class="ComposerRegion-test"></div>';
      main.append(layout);
      layout.lastChild.append(root);
    }
    const box=root.querySelector('[data-composer-surface-variant]');
    box.insertAdjacentHTML('beforeend','<div data-composer-trailing-controls><button id="home-send" style="height:36px">发送</button></div>');
  },nativeLayout);
  await hostPatch(page,{homeLayout:'studio',mascot:{enabled:true,group:'quad'}});
  await page.locator('#codex-prism-home-studio-seat').waitFor({state:'attached',timeout:2500});
  await page.evaluate(()=>window.__codexPrismHomeStats({records:[],generatedAt:Date.now()}));
  const check=async()=>{
    await afterLayout(page);
    const m=await page.evaluate(()=>{
      const btn=document.querySelector('#home-send'),r=btn.getBoundingClientRect();
      const seat=document.querySelector('#codex-prism-home-studio-seat');
      return {height:seat.offsetHeight,bottom:r.bottom,viewport:innerHeight,
        clickable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===btn};
    });
    assert.ok(m.clickable && m.bottom<=m.viewport,JSON.stringify(m));
    return m.height;
  };
  const draft=page.locator('.ProseMirror');
  await draft.fill('第一行\n第二行\n第三行\n第四行');
  const before=await check();
  assert.ok(before>0);
  await page.locator('[data-composer-surface-variant]').evaluate(box=>
    box.insertAdjacentHTML('afterbegin','<div data-composer-attachments style="height:132px"><button>附件</button></div>'));
  assert.ok(await check()<before);
  await page.setViewportSize({width:1040,height:520});
  await check();
  await page.locator('[data-composer-attachments]').evaluate(el=>el.remove());
  await page.setViewportSize({width:1040,height:600});
  assert.equal(await check(),before);
  assert.match(await draft.innerText(),/第四行/);
});

test('cross-polarity diffs-container resolves readable text instead of light-on-light or dark-on-dark',async t=>{
  const page=await fixture(t,{themeMode:'dark',darkPalette:'warm'});
  await page.emulateMedia({colorScheme:'light'});
  const result=await page.evaluate(async()=>{
    document.documentElement.setAttribute('data-theme','light');
    if(!customElements.get('diffs-container')){
      customElements.define('diffs-container',class extends HTMLElement{
        constructor(){
          super();
          const sr=this.attachShadow({mode:'open'});
          const s=new CSSStyleSheet();
          s.replaceSync('@layer base{:host{color-scheme:light dark;--diffs-bg:#ffffff;--diffs-fg:#0d0d0d;--diffs-addition-base:#40c977;--diffs-bg-addition:var(--diffs-bg-addition-override,light-dark(color-mix(in lab,var(--diffs-bg) 88%,var(--diffs-addition-base)),color-mix(in lab,var(--diffs-bg) 80%,var(--diffs-addition-base))));color:var(--diffs-fg);background:var(--diffs-bg)}[data-line-type="change-addition"]{background:var(--diffs-bg-addition)}}');
          sr.adoptedStyleSheets=[s];
          const pre=document.createElement('pre');
          pre.setAttribute('data-diff','');
          pre.setAttribute('data-theme-type','light');
          pre.style.cssText='color-scheme:light;--diffs-fg:#0d0d0d;color:#0d0d0d';
          const line=document.createElement('div');
          line.setAttribute('data-line','1');
          line.setAttribute('data-line-type','change-addition');
          const tok=document.createElement('span');
          tok.style.color='#0d0d0d';
          tok.textContent='sample line';
          const str=document.createElement('span');
          str.setAttribute('style','color:#008809');
          str.textContent="'ok'";
          line.append(tok,str);
          pre.append(line);
          sr.append(pre);
        }
      });
    }
    const host=document.createElement('diffs-container');
    const panel=document.createElement('div');
    panel.setAttribute('data-search-panel','');
    const psr=panel.attachShadow({mode:'open'});
    const ps=new CSSStyleSheet();
    ps.replaceSync('@layer base{:host{color-scheme:light dark;--diffs-search-panel-fg:light-dark(#000,#fff);color:var(--diffs-search-panel-fg)}}');
    psr.adoptedStyleSheets=[ps];
    document.getElementById('root').append(host,panel);
    await new Promise(r=>setTimeout(r,30));
    const pre=host.shadowRoot.querySelector('pre');
    const [tok,str]=host.shadowRoot.querySelectorAll('span');
    return {
      hostAttr:host.getAttribute('data-cp-diff-theme'),
      crossAttr:host.getAttribute('data-cp-diff-cross'),
      panelCross:panel.getAttribute('data-cp-diff-cross'),
      panelCS:getComputedStyle(panel).colorScheme,
      panelColor:getComputedStyle(panel).color,
      hostCS:getComputedStyle(host).colorScheme,
      preCS:getComputedStyle(pre).colorScheme,
      preColor:getComputedStyle(pre).color,
      tokColor:getComputedStyle(tok).color,
      strColor:getComputedStyle(str).color,
    };
  });
  assert.equal(result.hostAttr,'dark');
  assert.equal(result.crossAttr,'dark');
  assert.equal(result.panelCross,'dark');
  assert.equal(result.panelCS,'dark');
  assert.notEqual(result.panelColor,'rgb(0, 0, 0)');
  assert.equal(result.hostCS,'dark');
  assert.equal(result.preCS,'dark');
  assert.notEqual(result.preColor,'rgb(13, 13, 13)');
  assert.notEqual(result.tokColor,'rgb(13, 13, 13)');
  assert.equal(result.strColor,'rgb(133, 223, 123)');
});

test('conversation observer skips text-only changes and descendant queries on leaves',async t=>{
  const page=await fixture(t,{taskIsland:false,petWorkbench:false});
  await afterLayout(page);
  const counts=await page.evaluate(async()=>{
    const line=document.createElement('p');
    line.textContent='start';
    document.querySelector('main').append(line);
    await Promise.resolve();
    let ancestors=0, descendants=0;
    line.closest=function(s){ ancestors++;return Element.prototype.closest.call(this,s); };
    for(let i=0;i<50;i++)line.textContent='token '+i;
    await Promise.resolve();
    const text=ancestors;
    for(const tag of ['span','diffs-container','span']){
      const leaf=document.createElement(tag);
      leaf.querySelector=function(s){ descendants++;return Element.prototype.querySelector.call(this,s); };
      line.append(leaf);
    }
    line.insertAdjacentHTML('beforeend','<section><div data-search-panel></div></section>');
    await Promise.resolve();
    return {text,descendants,themed:line.querySelectorAll('[data-cp-diff-theme]').length};
  });
  assert.deepEqual(counts,{text:0,descendants:0,themed:2});
});

test('conversation rim reuses measured boxes and clears the final highlight',async t=>{
  const page=await fixture(t,{accent:'iris'});
  const box=await page.locator('[data-composer-surface-variant]').boundingBox();
  await page.mouse.move(box.x+40,box.y+2);
  await page.waitForSelector('.cp-prism-rim-cv',{state:'visible',timeout:2400});
  await afterLayout(page);
  const counts=await page.evaluate(async cfg=>{
    const cv=document.querySelector('.cp-prism-rim-cv'), query=document.querySelectorAll;
    let scans=0;
    document.querySelectorAll=function(s){
      if(s==='[data-codex-prism-prism-box="1"]')scans++;
      return query.call(this,s);
    };
    try {
      window.__codexPrismApplyHostState(cfg,false);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
      return {scans,lit:cv.isConnected && cv.style.display!=='none'};
    } finally { delete document.querySelectorAll; }
  },normalizeConfig({accent:'amber',motionLevel:'ultra',mascot:{enabled:false}}));
  assert.deepEqual(counts,{scans:1,lit:true});
  await page.locator('html').dispatchEvent('pointerleave');
  await page.waitForSelector('.cp-prism-rim-cv',{state:'hidden',timeout:2400});
});

test('conversation navigation yields decorative frames and keeps Ultra composer feedback',async t=>{
  const page=await fixture(t,{motionLevel:'ultra',reduceCodexMotion:false,liquidGlass:true});
  await afterLayout(page);
  const result=await page.evaluate(async()=>{
    const box=document.querySelector('[data-composer-surface-variant]');
    const send=document.createElement('button');
    box.append(send);
    const press=el=>el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));
    press(send);
    const animated=send.getAnimations().some(a=>a.effect.getKeyframes().some(f=>f.scale));
    const tab=document.createElement('div');
    tab.setAttribute('role','tab');
    document.querySelector('main').append(tab);
    const allowed=press(tab);
    const r=box.getBoundingClientRect(), light=box.querySelector('.cp-glass-light');
    const move=()=>box.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:r.left+30,clientY:r.top+10}));
    move();
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const paused=!light.style.getPropertyValue('--cp-hot');
    await new Promise(resolve=>setTimeout(resolve,160));
    move();
    await new Promise(resolve=>requestAnimationFrame(resolve));
    return {animated,allowed,paused,resumed:!!light.style.getPropertyValue('--cp-hot')};
  });
  assert.deepEqual(result,{animated:true,allowed:true,paused:true,resumed:true});
});

const skySettings={motionLevel:'smooth',ambientGlow:true,ripple:'home',homeLayout:'studio',
  batterySaver:false,deepSleep:true,mascot:{enabled:false}};
async function skyFixture(t, settings={}) {
  const page=await fixture(t,{...skySettings,...settings});
  await afterLayout(page);
  await page.evaluate(markup=>{
    const template=new DOMParser().parseFromString(markup,'text/html').querySelector('main');
    const frame=document.querySelector('[data-app-shell-frame]');
    window.switchPane=async kind=>{
      const old=frame.querySelector('main');
      if(!kind) old?.remove();
      else {
        const pane=template.cloneNode(true);
        if(kind==='home'){
          const wrapper=pane.querySelector('[data-composer-placement]');
          wrapper.dataset.composerPlacement='home';
          wrapper.style.cssText='width:736px;margin:100px auto 0';
          const stage=document.createElement('div');
          stage.style.position='relative';
          stage.append(wrapper.querySelector('[data-composer-surface-variant]'));
          wrapper.append(stage);
          pane.append(wrapper);
          pane.querySelector('.host-footer').remove();
        }
        if(old)old.replaceWith(pane);else frame.append(pane);
      }
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    };
  },html);
  return page;
}

test('conversation sky keeps one glow and one WebGL home field across pane switches',async t=>{
  const page=await skyFixture(t);
  const result=await page.evaluate(async()=>{
    const glow=document.querySelector('.cp-horizon');
    await switchPane('home');
    const field=document.querySelector('.cp-runes');
    const gl=field.getContext('webgl2');
    const fullHeight=glow.height;
    let parked=true, restored=true, single=true, mode=true;
    for(let i=0;i<4;i++){
      await switchPane('thread');
      parked &&= !field.isConnected && (gl ? field.width===1 && field.height===1 && !gl.isContextLost() : true);
      mode &&= glow.classList.contains('cp-conv-glow') && glow.height<fullHeight;
      await switchPane('home');
      const current=document.querySelector('.cp-runes');
      restored &&= (gl ? field===current : field!==current) && current.width===document.querySelector('main').clientWidth;
      single &&= glow===document.querySelector('.cp-horizon') && document.querySelectorAll('.cp-atmosphere').length===1 &&
        document.querySelectorAll('.cp-home-panel .cp-prism-rim-cv').length===1;
      mode &&= !glow.classList.contains('cp-conv-glow') && glow.height===fullHeight;
    }
    return {parked,restored,single,mode};
  });
  assert.deepEqual(result,{parked:true,restored:true,single:true,mode:true});
});

test('conversation sky survives a short gap, cancels expiry and releases after a long gap',async t=>{
  const page=await skyFixture(t);
  const state=await page.evaluate(async()=>{
    const glow=document.querySelector('.cp-horizon');
    const delay=ms=>new Promise(r=>setTimeout(r,ms));
    await switchPane(null);
    const detached=!glow.isConnected && !glow.parentElement?.parentElement;
    await switchPane('thread');
    await delay(560);
    const resumed=glow===document.querySelector('.cp-horizon');
    const current=document.querySelector('.cp-horizon');
    await switchPane(null);
    await delay(560);
    await switchPane('thread');
    return {detached,resumed,expired:current!==document.querySelector('.cp-horizon')};
  });
  assert.deepEqual(state,{detached:true,resumed:true,expired:true});
});

test('conversation sky invalidates the parked field on sleep, opt-out, lost context and power saving',async t=>{
  const page=await skyFixture(t);
  const patch=opts=>hostPatch(page,{...skySettings,...opts});
  for(const reason of ['sleep','off','lost','performance','battery','disabled','native','intensity']){
    await page.evaluate(async()=>{
      await switchPane('home');
      window.previousField=document.querySelector('.cp-runes');
      window.previousGL=previousField.getContext('webgl2');
      await switchPane('thread');
    });
    if(reason==='sleep'){
      await page.evaluate(()=>{
        for(const value of [true,false]){
          Object.defineProperty(document,'hidden',{configurable:true,value});
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
    }else if(reason==='lost'){
      await page.evaluate(()=>previousGL?.getExtension('WEBGL_lose_context')?.loseContext());
    }else{
      if(reason==='battery')await page.evaluate(()=>{
        Object.defineProperty(navigator,'getBattery',{value:async()=>({charging:false})});
      });
      await patch({off:{ripple:'off'},performance:{performanceMode:true},battery:{batterySaver:true},
        disabled:{enabled:false},native:{homeLayout:'native'},intensity:{intensity:0}}[reason]);
      if(['performance','battery','disabled','intensity'].includes(reason))
        assert.equal(await page.locator('.cp-atmosphere canvas').count(),0,reason);
      await patch({});
    }
    await page.evaluate(()=>switchPane('home'));
    assert.equal(await page.evaluate(()=>previousField!==document.querySelector('.cp-runes') &&
      !!document.querySelector('.cp-runes') && (!previousGL || previousGL.isContextLost())),true,reason);
  }
});

test('conversation sky restores a resized ripple without ambient glow and drops 2D buffers',async t=>{
  const page=await skyFixture(t,{ambientGlow:false});
  await page.evaluate(async()=>{
    await switchPane('home');
    window.firstField=document.querySelector('.cp-runes');
    await switchPane('thread');
  });
  assert.equal(await page.locator('.cp-atmosphere').count(),0);
  await page.setViewportSize({width:1430,height:840});
  await page.evaluate(()=>switchPane('home'));
  assert.equal(await page.evaluate(()=>{
    const field=document.querySelector('.cp-runes');
    return (!firstField.getContext('webgl2') || firstField===field) && field.width===document.querySelector('main').clientWidth &&
      field.height===document.querySelector('main').clientHeight;
  }),true);
  await page.evaluate(()=>{window.__agRippleForce2D=true;});
  await hostPatch(page,{...skySettings,ripple:'off',ambientGlow:false});
  await hostPatch(page,{...skySettings,ambientGlow:false});
  assert.equal(await page.evaluate(async()=>{
    const field=document.querySelector('.cp-runes');
    await switchPane('thread');
    await switchPane('home');
    return !!field.getContext('2d') && field!==document.querySelector('.cp-runes');
  }),true);
});

test('conversation sky resets all-page waves and replaces a lost glow without waiting for a resize',async t=>{
  const page=await skyFixture(t,{ripple:'all'});
  const result=await page.evaluate(async()=>{
    const field=document.querySelector('.cp-runes'), glow=document.querySelector('.cp-horizon');
    const gl=glow.getContext('webgl2');
    await switchPane('thread');
    const same=field===document.querySelector('.cp-runes') && glow===document.querySelector('.cp-horizon');
    const ext=gl?.getExtension('WEBGL_lose_context');
    if(ext){
      ext.loseContext();
      for(let i=0;i<30 && glow.isConnected;i++)await new Promise(r=>requestAnimationFrame(r));
    }
    return {same,recovered:!ext || (!glow.isConnected && !!document.querySelector('.cp-horizon')),
      field:field===document.querySelector('.cp-runes')};
  });
  assert.deepEqual(result,{same:true,recovered:true,field:true});
});

test('conversation sky clears pointer light when a single editor changes from home to thread',async t=>{
  const page=await skyFixture(t,{ripple:'all'});
  const result=await page.evaluate(async()=>{
    await switchPane('home');
    const field=document.querySelector('.cp-runes'), gl=field.getContext('webgl2');
    const main=document.querySelector('main');
    const settle=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const strength=()=>{
      const program=gl.getParameter(gl.CURRENT_PROGRAM);
      return gl.getUniform(program,gl.getUniformLocation(program,'aura'))[3];
    };
    main.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:440,clientY:200}));
    await settle();
    const lit=!gl || strength()>0;
    main.querySelector('[data-composer-placement]').dataset.composerPlacement='thread';
    await settle();
    return {lit,cleared:!gl || strength()===0,same:field===document.querySelector('.cp-runes'),
      thread:main.querySelector('.cp-atmosphere').dataset.home==='0'};
  });
  assert.deepEqual(result,{lit:true,cleared:true,same:true,thread:true});
});

// Split view and wallpaper checks adapted from XiGuaOhh/codex-prism v0.4.4.
test('Mac priority: split chat resizes both effects without losing the canvas or pointer origin',async t=>{
  const markup=html.replace('<div data-app-shell-fade=',`<div data-app-shell-main-pane data-app-shell-workspace-layout="split"
      style="position:relative;isolation:isolate;margin-left:86px;width:72%;height:100%"><div data-app-shell-fade=`)
    .replace('</main>','</div><section id="summary" style="position:absolute;inset:0 0 0 85%"></section></main>');
  const cfg={ambientGlow:true,liquidGlass:false,mascot:{enabled:false},motionLevel:'ultra',ripple:'all'};
  const page=await fixture(t,cfg,undefined,markup);
  page.setDefaultTimeout(3000);
  const chat=page.locator('[data-app-shell-main-pane]');
  await page.locator('.cp-runes').waitFor();
  await page.evaluate(()=>{window.field=document.querySelector('.cp-runes');window.glow=document.querySelector('.cp-horizon')});
  const aligned=async split=>{
    await afterLayout(page);
    const r=await page.evaluate(split=>{
      const target=document.querySelector(split?'[data-app-shell-main-pane]':'main').getBoundingClientRect();
      const fits=el=>{const r=el.getBoundingClientRect();return Math.abs(r.width-target.width)<2 && Math.abs(r.left-target.left)<2};
      return {single:document.querySelectorAll('.cp-atmosphere').length===1,field:field.isConnected&&fits(field),
        glow:glow.isConnected&&fits(glow),buffer:Math.abs(field.width-target.width)<2};
    },split);
    assert.deepEqual(r,{single:true,field:true,glow:true,buffer:true});
  };
  await aligned(true);
  await chat.evaluate(el=>el.style.width='60%');
  await aligned(true);
  const pointer=await chat.evaluate(async el=>{
    const gl=window.field.getContext('webgl2');
    if(!gl)return null;
    const rect=el.getBoundingClientRect();
    const move=async (target,x)=>{
      target.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:rect.x+x,clientY:rect.y+130}));
      await new Promise(resolve=>setTimeout(resolve,120));
      const prog=gl.getParameter(gl.CURRENT_PROGRAM);
      return gl.getUniform(prog,gl.getUniformLocation(prog,'aura'))[0];
    };
    return [await move(el,170),await move(document.querySelector('#summary'),rect.width+200)];
  });
  if(pointer)for(const x of pointer)assert.ok(Math.abs(x-170)<2,String(x));
  // The workspace can change layout without resizing or replacing the editor.
  await chat.evaluate(el=>el.removeAttribute('data-app-shell-workspace-layout'));
  await aligned(false);
  await chat.evaluate(el=>{el.style.position='';el.dataset.appShellWorkspaceLayout='split'});
  await aligned(true);
  await hostPatch(page,{...cfg,ripple:'home'});
  await page.locator('.cp-runes').waitFor({state:'detached'});
  assert.ok(await chat.locator('.cp-horizon').isVisible());
  await hostPatch(page,{...cfg,enabled:false});
  assert.equal(await page.locator('[data-cp-field-parent],.cp-atmosphere').count(),0);
});

test('Mac priority: wallpaper improves dimmed prompt text only in Prism and Mist',async t=>{
  const markup=html.replace('<div class="host-footer">',`
    <div data-user-message-bubble>
      <div id="prompt" class="break-words whitespace-pre-wrap opacity-70" style="opacity:.7">问题</div>
      <div id="answer" class="break-words whitespace-pre-wrap">回答</div>
      <button class="break-words whitespace-pre-wrap opacity-70" style="opacity:.7">Copy</button>
      <a href="#" class="break-words whitespace-pre-wrap opacity-70" style="opacity:.7;color:#378ade">Link</a>
      <span role="button" class="break-words whitespace-pre-wrap opacity-70" style="opacity:.7">Edit</span>
    </div><div class="host-footer">`);
  const page=await fixture(t,{intensity:0},undefined,markup);
  const read=()=>page.locator('[data-user-message-bubble] > *').evaluateAll(nodes=>nodes.map(el=>{
    const s=getComputedStyle(el);return [Number(s.opacity),s.textShadow!=='none'];
  }));
  const native=[[.7,false],[1,false],[.7,false],[.7,false],[.7,false]];
  assert.deepEqual(await read(),native);
  for(const [themeMode,bubbleStyle,enabled] of [['dark','prism',true],['light','aura',true],['light','classic',true],['dark','prism',false]]){
    await hostPatch(page,{intensity:0,themeMode,bubbleStyle,mascot:{enabled:false},wallpaper:{enabled,scene:'aurora'}});
    const states=await read();
    if(enabled && bubbleStyle!=='classic'){
      assert.ok(states[0][0]>.7 && states[0][0]<1 && states[0][1],JSON.stringify(states));
      assert.deepEqual(states.slice(1),native.slice(1));
    }else assert.deepEqual(states,native);
  }
});

test('switching built-in scenes holds the current crisp wallpaper until the full-resolution replacement is ready',async t=>{
  const page=await fixture(t,{mascot:{enabled:false},wallpaper:{enabled:true,scene:'moon'}});
  await page.waitForFunction(()=>{
    const img=document.querySelector('#codex-prism-wallpaper-layer img.cp-wp-media');
    return img && img.dataset.source==='moon' && img.src.startsWith('blob:') && img.naturalWidth>=1600;
  },null,{timeout:8000});
  await page.evaluate(()=>{
    window.__seen=[];
    const layer=document.getElementById('codex-prism-wallpaper-layer');
    const record=img=>{
      if(!img || img.tagName!=='IMG')return;
      const snap=()=>window.__seen.push({source:img.dataset.source||'',blob:img.src.startsWith('blob:'),w:img.naturalWidth});
      if(img.complete && img.naturalWidth>0) snap();
      else img.addEventListener('load',snap,{once:true});
    };
    new MutationObserver(list=>{
      for(const m of list){
        for(const n of m.addedNodes) record(n);
        if(m.type==='attributes' && m.attributeName==='src') record(m.target);
      }
    }).observe(layer,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
  });
  await page.evaluate(c=>window.__codexPrismApplyHostState(c,false),
    normalizeConfig({mascot:{enabled:false},wallpaper:{enabled:true,scene:'aurora'}}));
  await page.waitForFunction(()=>{
    const img=document.querySelector('#codex-prism-wallpaper-layer img.cp-wp-media');
    return img && img.dataset.source==='aurora' && img.src.startsWith('blob:') && img.naturalWidth>=1600;
  },null,{timeout:8000});
  await page.evaluate(([c1,c2])=>{
    window.__codexPrismApplyHostState(c1,false);
    window.__codexPrismApplyHostState(c2,false);
  },[
    normalizeConfig({mascot:{enabled:false},wallpaper:{enabled:true,scene:'dune'}}),
    normalizeConfig({mascot:{enabled:false},wallpaper:{enabled:true,scene:'ember'}}),
  ]);
  await page.waitForFunction(()=>{
    const img=document.querySelector('#codex-prism-wallpaper-layer img.cp-wp-media');
    return img && img.dataset.source==='ember' && img.src.startsWith('blob:') && img.naturalWidth>=1600;
  },null,{timeout:8000});
  await page.waitForTimeout(320);
  const res=await page.evaluate(()=>{
    const img=document.querySelector('#codex-prism-wallpaper-layer img.cp-wp-media');
    return {source:img?.dataset.source,w:img?.naturalWidth,seen:window.__seen};
  });
  assert.equal(res.source,'ember');
  assert.ok(res.w>=1600);
  assert.ok(res.seen.length>0 && res.seen.every(s=>s.blob && s.w>=1600),'must not flash 336x189 preview during switch');
  assert.equal(res.seen.some(s=>s.source==='dune'),false,'superseded rapid switch must not overwrite final scene');
});

test('Context Vial popover stays anchored and inside viewport under CSS zoom',async t=>{
  const page=await usagePair(t);
  await page.locator('.cp-pb-chip[data-role=ctx]').click();
  await page.locator('.pv-card').waitFor();
  for(const [width,height,zoom] of [[1200,800,1.25],[1200,800,0.8],[500,800,1.25],[1200,800,1]]){
    await page.setViewportSize({width,height});
    await page.evaluate(z=>{
      document.documentElement.style.zoom=String(z);
      const frame=document.querySelector('[data-app-shell-frame]');
      if(frame) frame.style.height=(window.innerHeight/z)+'px';
      window.dispatchEvent(new Event('resize'));
    },zoom);
    await page.waitForTimeout(220);
    const state=await page.evaluate(()=>{
      const anchor=document.querySelector('.cp-pulse-bar');
      const host=document.querySelector('#codex-prism-vial-host');
      const card=host?.shadowRoot?.querySelector('.pv-card');
      const a=anchor.getBoundingClientRect();
      const c=card.getBoundingClientRect();
      return {
        zoom: card.currentCSSZoom || 1,
        vw: window.innerWidth,
        vh: window.innerHeight,
        anchor: { left: a.left, right: a.right, top: a.top, bottom: a.bottom },
        card: { left: c.left, right: c.right, top: c.top, bottom: c.bottom, width: c.width, height: c.height },
      };
    });
    assert.ok(state.card.left >= -1 && state.card.right <= state.vw + 1, 'horizontal clip: '+JSON.stringify(state));
    assert.ok(state.card.top >= -1 && state.card.bottom <= state.vh + 1, 'vertical clip: '+JSON.stringify(state));
    assert.ok(state.card.bottom <= state.anchor.top + 1, 'card overlaps anchor: '+JSON.stringify(state));
    if (width === 1200) {
      assert.ok(Math.abs(state.card.right - state.anchor.right) <= 3, 'right edge drifted under zoom: '+JSON.stringify(state));
      assert.ok(Math.abs((state.anchor.top - state.card.bottom) - 10 * state.zoom) <= 3, 'vertical gap drifted under zoom: '+JSON.stringify(state));
    }
  }
});

test('Browser comment overlays stay transparent when they inherit wallpaper styles',async t=>{
  const page=await fixture(t,{wallpaper:{enabled:true,scene:'aurora'}});
  await page.waitForSelector('#codex-prism-wallpaper-layer',{state:'attached'});
  for(const themeMode of ['dark','light']){
    await page.evaluate(cfg=>window.__codexPrismApplyHostState(cfg,false),
      normalizeConfig({themeMode,wallpaper:{enabled:true,scene:'aurora'}}));
    const colors=await page.evaluate(()=>{
      const frame=document.createElement('iframe');
      document.body.append(frame);
      const overlay=frame.contentDocument;
      for(const attr of document.documentElement.attributes)
        overlay.documentElement.setAttribute(attr.name,attr.value);
      overlay.documentElement.classList.add('compact-window');
      overlay.documentElement.style.background='transparent';
      overlay.body.style.background='transparent';
      for(const style of document.head.querySelectorAll('style'))
        overlay.head.append(overlay.importNode(style,true));
      const host=getComputedStyle(document.documentElement).backgroundColor;
      const popup=frame.contentWindow.getComputedStyle(overlay.documentElement).backgroundColor;
      frame.remove();
      return {host,popup};
    });
    assert.notEqual(colors.host,'rgba(0, 0, 0, 0)');
    assert.equal(colors.popup,'rgba(0, 0, 0, 0)');
  }
});

test('adaptiveFps defers typing/IME decorative budget without pausing video when inputPriority is off',async t=>{
  const {page,video,update}=await playingPaper(t,{inputPriority:false,adaptiveFps:true,freezeOnScroll:false});
  const editor=page.locator('.ProseMirror');
  await editor.focus();
  await page.evaluate(()=>{
    const v=document.querySelector('video.cp-wp-media');
    window.__videoCalls={play:0,pause:0};
    const origPlay=v.play.bind(v), origPause=v.pause.bind(v);
    v.play=()=>{window.__videoCalls.play++; return origPlay();};
    v.pause=()=>{window.__videoCalls.pause++; return origPause();};
  });
  await editor.dispatchEvent('compositionstart');
  const during=await page.evaluate(()=>{
    const v=document.querySelector('video.cp-wp-media');
    return {
      paused: v.paused,
      typingBudget: !!v.__cpTypingBudget,
      calls: {...window.__videoCalls},
    };
  });
  assert.equal(during.paused, false);
  assert.equal(during.typingBudget, true);
  assert.deepEqual(during.calls, {play:0, pause:0});
  await editor.dispatchEvent('compositionend');
  await page.waitForFunction(()=>!document.querySelector('video.cp-wp-media').__cpTypingBudget);
  await update({adaptiveFps:false});
  await editor.dispatchEvent('compositionstart');
  assert.equal(await page.evaluate(()=>!!document.querySelector('video.cp-wp-media').__cpTypingBudget), false);
  await editor.dispatchEvent('compositionend');
});

// Codex 26.1218 · 2026-12-24. Regression scenarios from XiGuaOhh/codex-prism
// v0.4.2 – v0.4.4, including jjj-n's image preview report (#18).
test('Mac 26.1218: wallpaper clears the new backing fill but retains its outline', async t => {
  const sample = html.replace('</style>', `
    [data-app-shell-surface-backing]::before, [data-app-shell-surface-backing]::after {
      position:absolute; inset:0; content:""
    }
    [data-app-shell-surface-backing]::before { background:#162536; z-index:-1 }
    [data-app-shell-surface-backing]::after { outline:1px solid #789 }
  </style>`);
  const page = await fixture(t, {wallpaper:{enabled:true,scene:'aurora',convOverlay:45}}, undefined, sample);
  await page.locator('.cp-wp-media').waitFor({timeout:4000});
  const layers = () => page.locator('[data-app-shell-surface-backing]').evaluate(el => [
    getComputedStyle(el,'::before').backgroundColor, getComputedStyle(el,'::after').outlineWidth,
    getComputedStyle(el).getPropertyValue('--codex-prism-conv-overlay').trim(),
  ]);
  const [fill,line,amount] = await layers();
  assert.equal(fill, transparent);
  assert.equal(line, '1px');
  assert.equal(Number(amount), .45);
  await hostPatch(page, {wallpaper:{enabled:false}});
  assert.deepEqual((await layers()).slice(0,2), ['rgb(22, 37, 54)','1px']);
});

test('Mac 26.1218: zoomed caret follows the range including scrolled Chinese composition', async t => {
  const page = await editor(t);
  const ed = page.locator('.ProseMirror');
  for (const scale of [0.9, 1.1, 1.25]) {
    await ed.evaluate((el,z) => { el.closest('[data-composer-surface-variant]').style.zoom=z; },scale);
    await ed.fill('Mac editor zoom test');
    await page.keyboard.press('End');
    await page.keyboard.insertText(' abc');
    await page.waitForTimeout(300);
    const pos = await caret(page);
    assert.ok(pos.visible && Math.abs(pos.x - pos.target)<1.5, JSON.stringify({scale,pos}));
  }
  await page.keyboard.insertText('\n换行'.repeat(10));
  const input = await page.context().newCDPSession(page);
  await input.send('Input.imeSetComposition',{text:'zhong',selectionStart:5,selectionEnd:5});
  await input.send('Input.insertText',{text:'中'});
  await page.waitForTimeout(300);
  const result = await page.evaluate(() => {
    const c = document.querySelector('[data-codex-prism-caret-visible]').getBoundingClientRect();
    const r = getSelection().getRangeAt(0).getBoundingClientRect();
    return { dx:Math.abs(c.x-r.x), dy:Math.abs((c.top+c.bottom-r.top-r.bottom)/2),
      scroll:document.querySelector('[data-composer-input-layout]').scrollTop };
  });
  assert.ok(result.dx < 1.5 && result.dy < 1.5 && result.scroll > 0, JSON.stringify(result));
});

test('Mac 26.1218: active preview keeps its close target and hidden previews release the trigger', async t => {
  const page = await fixture(t);
  await afterLayout(page);
  const checks = await page.evaluate(() => {
    const host = document.getElementById('codex-prism-dock-host');
    const r = host.shadowRoot.querySelector('.trigger').getBoundingClientRect();
    const target = () => document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
    const results = [];
    for (const flag of ['data-image-preview-navigation','data-image-preview-toolbar']) {
      const wrap = document.createElement('div');
      const close = document.createElement('button');
      close.setAttribute(flag, '');
      Object.assign(close.style,{position:'fixed',top:r.y+'px',left:r.x+'px',width:r.width+'px',height:r.height+'px',zIndex:'10000'});
      wrap.append(close);
      document.body.append(wrap);
      results.push(target()===close);
      wrap.dataset.appShellActivePage='false';
      results.push(target()===host);
      delete wrap.dataset.appShellActivePage;
      wrap.setAttribute('aria-hidden','true');
      results.push(target()===host);
      wrap.removeAttribute('aria-hidden');
      close.hidden=true;
      results.push(target()===host);
      wrap.remove();
      results.push(target()===host);
    }
    return results;
  });
  assert.deepEqual(checks,Array(10).fill(true));
});
