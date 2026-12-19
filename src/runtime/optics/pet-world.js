/* Codex Prism · GPL-3.0-only
 * A miniature orchard on the left end of the composer. All dates are local. */
const petWorld = (() => {
  const periods = [[5,'dawn'],[8,'morning'],[12,'noon'],[14,'afternoon'],[17,'dusk'],[20,'night']];
  const colors = {
    spring:['#ffe2ed','#fc97bc','#c75d8d','#a6da78'],
    summer:['#ceef76','#6bc66d','#368765','#73c45a'],
    autumn:['#ffe18a','#ff994e','#c54d35','#e4ac53'],
    winter:['#f4fbff','#b9def7','#6794bb','#d0eeff'],
  };
  function resolve(now, season, period) {
    if (season === 'off') return null;
    const date = new Date(now);
    const hour = date.getHours();
    const next = new Date(now);
    // Midnight is also a season boundary, even in a pinned time of day.
    next.setHours(period === 'auto' ? periods.find(([h]) => h > hour)?.[0] ?? 24 : 24, 0, 0, 0);
    return {
      season: season === 'auto' ? ['winter','spring','summer','autumn'][Math.floor((date.getMonth()+1)%12/3)] : season,
      period: period === 'auto' ? periods.findLast(([h]) => hour >= h)?.[1] ?? 'night' : period,
      next: next.getTime(),
    };
  }

  // Each row is one pixel high. The base image only changes at a scene boundary.
  function draw(ctx, {season,period}) {
    const [light,leaf,shade,grass] = colors[season];
    const night = period === 'night', winter = season === 'winter';
    const box = (x,y,w,h,color) => { ctx.fillStyle=color; ctx.fillRect(x,y,w,h); };
    const stamp = (x,y,rows,pal) => rows.forEach((row,j) => {
      for (let i=0;i<row.length;i++) if (row[i]!=='.') box(x+i,y+j,1,1,pal[row[i]]);
    });
    ctx.clearRect(0,0,64,24);
    const [x,y,sun] = {
      dawn:[18,8,'#ffb38c'], morning:[22,3,'#ffe791'], noon:[30,1,'#fff6ac'],
      afternoon:[40,3,'#ffd368'], dusk:[47,8,'#ff9063'], night:[37,2,'#fff2cb'],
    }[period];
    stamp(x,y,night ? ['..mm..','.mm...','mm....','mm...m','.mmmm.','..mm..']
      : ['.mmmm.','mmmmmm','mmmmmm','mmmmmm','mmmmmm','.mmmm.'],{m:sun});
    if (night) {
      for (const [sx,sy] of [[19,6],[28,2],[48,5],[56,9],[32,10]]) box(sx,sy,1,1,'#ffeab1');
    } else {
      const cloud = period === 'dusk' ? '#ffcaab' : '#e0f2ff';
      stamp(x>32?24:42,6,['....ccc..','..cccccc.','ccccccccc'],{c:cloud});
    }
    // Stepped ground, a fruit tree, a cottage with a chimney and a lit attic.
    box(3,21,58,2,'#765753'); box(6,23,51,1,'#543f50');
    box(1,20,62,2,grass); box(6,19,14,1,grass); box(35,19,22,1,grass);
    box(10,12,3,8,'#78474d'); box(11,13,1,6,'#bb7862');
    stamp(3,4,[
      '......aaa.......','....aaaaabb.....','...aabaabbbba...','..aabbbbbbaabb..',
      '..abbbbbbbbbbb..','aaabbbbabbabbbbb','abbaaabbbbbbabbc','bbbbbbbbbccbbbbc',
      '.cbbbbbbccccbbc.','..ccbbcc..cccc..','....cc..........',
    ],{a:light,b:leaf,c:shade});
    if (season==='summer') for (const [fx,fy] of [[7,10],[12,7],[15,11]]) box(fx,fy,2,2,'#ff6652');
    box(39,9,2,5,'#76505a');
    stamp(34,9,[
      '......rr......','.....rrrr.....','....rrrrrr....','...rrraarrr...','..rrrawwarrr..',
      '.rrraaaaaarrr.','rrrrrrrrrrrrrr','..aaaddaaawa..','..awaddaaawa..','..aaaddaaaaa..','..aaaddaaaaa..',
    ],{r:winter?light:'#ad5360',a:'#ffc992',d:'#805259',w:night||period==='dusk'?'#fff88a':'#597391'});
    for (const i of [23,26,29]) {
      box(i,16,1,4,'#b37a5e'); box(i,17,3,1,'#e5ae7d');
    }
    if (winter) {
      stamp(51,12,['.rrr.','rrrrr','.wbw.','.wow.','..r..','.www.','wwbww','wwwww'],
        {w:light,b:'#314770',o:'#ff873e',r:'#e75863'});
    } else if (season==='autumn') {
      stamp(50,15,['..g..','.oooc','ooooo','cooco','.ccc.'],{g:'#648442',o:'#ff952e',c:'#ca5934'});
    } else {
      for (const i of [50,54,57]) {
        box(i,17,1,3,shade); box(i-1,16,3,2,season==='spring'?leaf:'#ffbf39'); box(i,16,1,1,'#fffaab');
      }
    }
    if (night || period==='dusk' || period==='dawn') {
      ctx.globalCompositeOperation='source-atop';
      box(0,9,64,15,night?'#23367055':period==='dawn'?'#ef99e52a':'#ff76373a');
      ctx.globalCompositeOperation='source-over';
      if (night || period==='dusk') box(44,16,1,2,'#ffef8a');
    }
  }

  // Only sampled by the existing idle theater. Most draws keep the normal pool.
  function routine(scene,kind,roll,activeWeather) {
    if (!scene || roll >= 0.42) return null;
    if (roll < 0.22 && activeWeather && activeWeather !== 'off') return null;
    if (roll < 0.22) return {spring:'catchPetal',summer:'chaseBubble',autumn:'catchLeaf',winter:'catchSnow'}[scene.season];
    return {
      dawn:kind==='cat'?'catStretch':'stretch', morning:'plant',
      noon:kind==='cat'||kind==='whale'?'eatFish':'eat', afternoon:'butterfly',
      dusk:'nightSip', night:'yawnStretch',
    }[scene.period];
  }

  // Resolve automatic atmosphere weather from Little World's current season & daypart.
  function weather(scene) {
    if (!scene) return 'off';
    if (scene.season === 'winter') return 'snow';
    if (scene.period === 'dusk' || scene.period === 'night') return 'fireflies';
    if (scene.season === 'spring') return 'sakura';
    if (scene.season === 'autumn') return 'leaves';
    return 'rain';
  }

  function mount(stage, onChange) {
    const canvas = stage.ownerDocument.createElement('canvas');
    canvas.className='cp-pet-world';
    canvas.setAttribute('aria-hidden','true');
    const ctx=canvas.getContext('2d');
    if (!ctx) return null;
    stage.prepend(canvas);
    let timer, scene, season, period;
    function sync() {
      clearTimeout(timer);
      if (stage.ownerDocument.hidden) {
        canvas.width=canvas.height=0;
        scene=null;
        return;
      }
      if (!scene) { canvas.width=64; canvas.height=24; }
      const now=Date.now();
      const next=resolve(now,season,period);
      const changed = scene?.period !== next?.period || scene?.season !== next?.season;
      if (next && changed) {
        draw(ctx,next);
        canvas.dataset.season=next.season;
        canvas.dataset.period=next.period;
      }
      scene=next;
      if (changed) onChange?.(scene);
      if (next && (season==='auto' || period==='auto')) {
        timer=setTimeout(sync,Math.max(1,next.next-now));
      }
    }
    return {
      update(s,p) {
        if (s===season && p===period) return;
        season=s; period=p; sync();
      },
      sync,
      current:()=>scene,
      destroy() { clearTimeout(timer); canvas.remove(); canvas.width=canvas.height=0; },
    };
  }
  return {resolve,mount,routine,weather};
})();
