/* Obsidian Prism © 2026 RMvdesi · GPL-3.0-only · RMvdesi/obsidian-prism @ 7a8f205
 * Adapted for Codex Prism, 2026-12-14. Private renderer scope and Codex DOM bindings. */
function createMascotPoses({ min, round, floor, sin, PI, hasOwn, recolorFrame, CLAWD_PARTS, CAT_PARTS, DRAGON_PARTS, WHALE_PARTS,
  rightFin, catFeet, PROPS, SYMS, shiftFrame }) {
  const BLINKABLE_POSES = new Set(['idle', 'walk', 'lookNod', 'readAlong', 'gaze']);
  const SLOW_TAIL_POSES = new Set(['idle', 'lookNod', 'readAlong', 'gaze']);
  const CRYSTAL_HIDE_POSES = new Set([
    'siren', 'onFire', 'cheerSticks', 'peek', 'flat', 'rickroll', 'carry', 'whaleSpout',
    'slashGoal', 'slashBoost', 'slashSchedule', 'slashGrill', 'slashLearnBulb',
  ]);
  const CRYSTAL_OK_SYMS = new Set([SYMS.sweat, SYMS.z1, SYMS.z2, SYMS.dozeZ0, SYMS.dozeZ1, SYMS.dozeZ2, SYMS.sleepBubble0, SYMS.sleepBubble1]);
  const YAWN_STRETCH_SPLIT = 10;

  const PLANT_STAGES_C = [[5, 'seed'], [9, 'p1'], [13, 'p2'], [17, 'p3'], [23, 'p4'], [27, 'wilt1'], [31, 'wilt2']];
  const PLANT_STAGES_K = [[5, 'seed'], [9, 'p1'], [13, 'p2'], [17, 'p3'], [23, 'p4']];
  const pickStage = (t, v, fb) => { for (const [lim, k] of t) if (v < lim) return k; return fb; };

  const POSE_DSL_RAW =
    'flat:sh=w14,b=flat,e=flatEyes,l=~,C:L=flatLeft,C:R=flatRight,K:a=flat,K:w=~,K:t=curl|' +
    'dangle:sh=~,e=wide,l=dangle/flailA/dangle2/flailB~4,C:b=turnL/turnR~f,K:a=airplane,K:t=puff|' +
    'taskThink:1=bulbOff/bulbOff/bulbOn/bulbOn~4,e=half/half/open/happy~4,C:R=front,K:a=nod/nod/stand/stand~4,K:t=curl|' +
    'taskBook:1=book0/book0/book0/book1~4,e=open/open/half/open~4,C:R=front,K:a=stand/nod~f,K:w=write1,K:t=sway|' +
    'taskScan:1=lensLeft/lensLeft/lensRight/lensRight~4,e=wide/open~f,C:R=up,K:w=upR,K:t=sway/curl~f|' +
    'taskRun:1=console1/console2/console3/console3~4,C:R=front,K:w=write1,K:a=stand/nod~f,K:t=sway|' +
    'taskWait:e=open/open/open/half~4,C:L=front,C:R=front,K:t=curl,K:w=tuck|' +
    'taskDesk:l=crouch,1=terminalA/terminalB~c,2=keysL/keysR~f,C:L=front,C:R=write1/write2~f,K:a=stand/nod~f,K:w=write1/write2~f,K:t=sway/curl~f|' +
    'taskLab:e=wide,1=safetyGlasses,2=flaskA/flaskB~c,K:a=stand,K:w=up,K:t=puff,C:R=up|' +
    'taskPermit:1=confirmSign,e=open/half~14-,C:R=up,C:L=front,K:a=stand/nod~c,K:w=upR,K:t=sway|' +
    'taskKeys:l=crouch,1=keysL/keysR~f,C:b=stand/turnR~f,C:L=front,C:R=write1/write2~f,K:a=stand/nod~f,K:w=write1/write2~f,K:t=sway/curl~f|' +
    'taskOops:e=squint/half~c,l=tuck,1=holdHead,y=sweat,C:L=up,C:R=up,K:a=airplane,K:t=curl,K:w=up|' +
    'happy:e=happy,C:z=1/0~f,C:l=crouch/stand~f,K:a=nod/stand~f,K:w=cheer,K:t=up/puff~f|' +
    'jiggle:l=flailA/flailB/flailC~3,e=happy,K:a=stand,K:t=puff|' +
    'peek:z=1,N:l=crouch,e=open/open/open/half~4,C:L=front,C:R=front,K:t=curl,W:e=peekOpen/peekOpen/peekOpen/loafHalf~4,W:w=tuck,W:t=loaf|' +
    'angry:b=squash/stand~f,l=walkA/walkB~f,C:e=squint,K:a=airplane,K:e=wide,K:t=puff|' +
    'tilt:b=turnL,e=half,K:a=nod,K:t=curl|' +
    'wow:e=wide,C:b=tall,K:a=stand,K:w=up,K:t=puff|' +
    'sulk:b=turnL,e=squint/shut~c,l=tuck,y=vein,C:L=front,C:R=front,K:a=airplane,K:t=curl|' +
    'polish:b=turnR,e=open/open/happy/open~4,1=mug,2=cloth1/cloth2~c,C:R=front,K:a=stand|' +
    'chaseDot:S:a=airplane,S:b=squash/stretch~c,S:e=wide,S:l=walkA/stand~c,S:t=puff,S:1=laser0/laser1/laser2~l,S:y=spark|' +
    'stretch:e=shut,y=tilde,C:b=tall,C:l=stand,K:a=stand,K:b=stretch,K:t=puff|' +
    'spinHop:b=turnR/stand/turnL/squash~4,e=open/open/open/happy~4,l=tuck/tuck/tuck/crouch~4,K:t=puff|' +
    'cheerSticks:b=squash/stand~f,l=crouch/stand~f,e=happy,1=stickLT/stickUp/stickRT/stickUp~4,2=stickRTM/stickUpM/stickLTM/stickUpM~4,y=note,C:L=up,C:R=up,K:a=stand/nod~c,K:w=up,K:t=puff|' +
    'chatGreet:b=stand/squash~c,e=happy,y=heart/note~c,K:a=nod,K:t=up/puff~c|' +
    'balance:e=wide,C:L=open,C:R=open,K:a=airplane,K:w=cheer,K:t=puff|' +
    'worry:e=half/squint~c,l=tuck,y=sweat,C:L=front,C:R=front,K:a=airplane,K:t=curl|' +
    'salute:e=happy,y=spark,C:z=1/0~1-3,C:l=crouch/stand~1-3,K:a=stand,K:w=upR,K:t=up|' +
    'carry:C:e=up,C:L=open,C:R=open|' +
    'eat:C:b=stand/squash~23-,K:b=stand/squash~21-,C:l=stand/crouch~23-,K:l=stand/crouch~21-,C:e=half/open~c,C:e=happy/~23-,K:e=happy/half~21-,C:1=bowlEmpty/bowl~21-,K:1=bowlEmpty/bowl~19-,2=chop2/chop1~c,C:2=~/~21-,K:2=~/~19-,C:Y=heart/~23-,K:Y=heart/~21-,K:a=nod|' +
    'eatFish:b=stand/squash~21-,l=stand/crouch~21-,C:e=half,K:e=half/open~c,e=happy/~21-,1=fishBone/fishDish~19-,Y=heart/~21-,K:a=stand/nod~21-,K:t=sway/up~c|' +
    'catStretch:S:a=loaf/nod~18-,S:b=loaf/stretch~18-,S:e=loafHalf/shut~18-,S:l=~/~18-,S:t=loaf/up~18-,S:Y=z1/tilde~18-|' +
    'letter:b=turnR,e=open,e=half/~10-19,e=happy/~19-,1=envS/letter~0-6,1=envSOpen/~6-11,Y=heart/~19-,K:a=nod|' +
    'rickroll:b=leanR/squash/leanL/stand~4,e=happy/open~c,1=micStand/micSink1~0-31,1=micSink2/~34-,y=note,K:a=stand/nod~c,K:w=cheer|' +
    'readAlong:e=open/open/half/half~l,e=open/~0-2,e=open/~14-,z=0/0/1/1~l,z=0/~0-2,z=0/~14-,N:l=stand/stand/crouch/crouch~l,N:l=stand/~0-2,N:l=stand/~14-,C:y=note|' +
    'yawn:e=half,e=shut/~2-9,m=small/~0-2,m=yawn/~2-9,y=tilde/~4-9,K:a=nod/~0-9,K:t=puff/~2-9,K:t=curl/~9-,C:b=tall/~2-9|' +
    'wave:e=happy,K:a=nod,K:w=upR/upR/none/none~l,K:w=none/~12-,K:y=note,C:z=1/0~3-6,C:l=crouch/stand~3-6,C:y=note/heart~0-12|' +
    'slashPlan:b=turnR,1=blueprint,e=happy/open~14-,z=1/~8-11,l=crouch/~8-11,y=spark/note~14-,K:a=nod,K:w=write1,K:t=sway,C:R=front|' +
    'slashGoal:0=goalFlame1/goalFlame0~c,b=squash/stand~0-8,l=crouch/stand~0-8,e=happy/squint~14-,1=headband,y=spark,K:a=nod/stand~0-8,K:w=cheer/up~0-8,K:t=puff,C:L=front/up~0-8,C:R=front/up~0-8|' +
    'slashBoost:e=wide,1=goggles,2=iceCrystal/iceCrystalSpin/iceCrystalHi/iceCrystalSpin~4,y=spark,K:a=stand,K:w=up,K:t=puff,C:L=up,C:R=up|' +
    'slashTeam:e=happy,1=flag0/flag1~c,y=spark,C:R=up,K:a=stand,K:w=upR,K:t=puff|' +
    'slashBrowser:0=waveSplash1/waveSplash0~c,b=leanR/turnR~c,1=shadesProp,2=surfboard,y=spark,K:a=airplane,K:t=puff|' +
    'slashCompact:b=squash/leanR~c,b=stand/~16-,l=crouch/stand~c,l=stand/~16-,e=happy/squint~16-,1=cloudBig/cubeGlow~0-9,1=cloudMid/~9-16,y=spark/~16-,K:a=stand/nod~16-,K:w=up/cheer~16-,K:t=puff/sway~16-,C:L=up/front~16-,C:R=up/front~16-|' +
    'slashSchedule:1=hourglass1/hourglass0~c,2=pocketWatch,e=half/open~c,e=happy/~10-14,z=1/~10-14,l=crouch/~10-14,y=note,K:a=nod,K:t=sway,C:R=front|' +
    'slashGrill:e=squint,1=spotlight,2=micHand,y=q,C:R=front,K:a=nod,K:w=write1,K:t=curl|' +
    'slashLearnBook:e=half/open~c,1=book0/book1~c,y=note,C:R=front,K:a=nod,K:w=write1,K:t=sway|' +
    'slashLearnBulb:1=bulbOn/bulbOff~9-,e=happy/half~9-,y=spark/q~9-,K:a=stand/nod~9-,K:t=puff/curl~9-,C:R=up/~9-|' +
    'nightSip:e=half/happy~c,1=hotCup0/hotCup1~c,y=tilde,C:R=front,K:a=nod,K:t=curl|' +
    'feedCoffee:e=happy,1=hotCup0/hotCup1~c,y=heart,C:R=front,K:a=nod/stand~f,K:t=up/puff~f|' +
    'feedDonut:b=squash/stand~c,l=crouch/stand~c,e=happy,1=donut0/donut1~0-10,y=heart,K:a=nod/stand~c,K:t=up/puff~c,C:R=front';

  const DSL_KEY_MAP = { 0: 'backProp', sh: 'shadow', b: 'body', e: 'eyes', l: 'legs', L: 'clawL', R: 'clawR', a: 'ears', w: 'paws', t: 'tail', m: 'mouth', 1: 'prop1', 2: 'prop2', y: 'extraSym', Y: 'forceSym', z: 'sink' };
  const POSE_DSL = Object.create(null);
  for (const seg of POSE_DSL_RAW.split('|')) {
    const idx = seg.indexOf(':');
    POSE_DSL[seg.slice(0, idx)] = seg.slice(idx + 1).split(',').map((kv) => {
      let scope = '';
      let rest = kv;
      if (rest[1] === ':') { scope = rest[0]; rest = rest.slice(2); }
      const eq = rest.indexOf('=');
      const prop = DSL_KEY_MAP[rest.slice(0, eq)];
      const rawV = rest.slice(eq + 1);
      if (rawV === '~') return [scope, prop, 0, null];
      const tIdx = rawV.lastIndexOf('~');
      if (tIdx >= 0) {
        const m = rawV.slice(tIdx + 1);
        const parts = rawV.slice(0, tIdx).split('/').map((x) => (x === '~' ? null : x));
        const di = m.indexOf('-');
        return [scope, prop, di >= 0 ? [+m.slice(0, di), m.slice(di + 1) ? +m.slice(di + 1) : 1e9] : m, parts];
      }
      return [scope, prop, 0, prop === 'sink' ? +rawV : rawV];
    });
  }

  function applyDslPose(s, rules, c) {
    for (const [sc, prop, mode, val] of rules) {
      if (sc && (sc === 'C' ? c.isFelineRig : sc === 'K' ? !c.isFelineRig : sc === 'S' ? !c.isCat : sc === 'W' ? !c.isWhale : c.isWhale)) continue;
      let v = val;
      if (mode) {
        if (Array.isArray(mode)) v = val[c.lt >= mode[0] && c.lt < mode[1] ? 0 : 1];
        else if (mode === 'f') v = val[c.frameMod ? 0 : 1];
        else if (mode === 'c') v = val[c.clipMod ? 0 : 1];
        else if (mode === '4') v = val[c.phase4];
        else if (mode === '3') v = val[c.tickIdx % 3];
        else if (mode === 'l') v = val[c.lt % val.length];
        if (v === '') continue;
      }
      if (prop === 'extraSym') { if (!c.sym) s.extraSym = v; }
      else if (prop === 'forceSym') s.extraSym = v;
      else s[prop] = prop === 'sink' && v !== null ? +v : v;
    }
  }

  // Keep trajectories on the sprite grid. Each shifted layer is cached by offset.
  function catchProp(prop, rising=false) {
    return (s,{lt,isFelineRig}) => {
      const t = min(1,lt/24);
      const x = round(7 + 8*sin(t*PI*1.5) + 7*t);
      const y = round(rising ? 5 - t*14 : -11 + 15*t*t);
      s.prop1 = shiftFrame(PROPS[prop],x,y);
      s.eyes = t===1 ? 'happy' : x<6 ? 'openL' : 'openR';
      if (isFelineRig) {
        s.ears = t===1 ? 'nod' : 'stand';
        s.paws = t>0.65 ? 'upR' : 'none';
        s.tail = t>0.65 ? 'puff' : 'sway';
      } else s.clawR = t>0.65 ? 'up' : 'front';
      if (t===1) {
        if (rising) s.prop1=null;
        s.extraSym=SYMS.spark;
      }
    };
  }
  // Wake, poke and theater use the same burst for 1.2–2.4 s. Fit one
  // breath to that window and hold a single expressive frame in reduced motion.
  const breathFrame = (lt, opts) => opts.reduced ? 5 : min(11, floor(lt * 12 / (opts.clipTicks || 14)));
  // Nib coordinates in sprite cells. The paper stays planted at y=8.
  const PEN_PATH = [[14,6], [14,7], [13,8], [14,8], [15,7], [15,8], [16,8], [17,7], [16,6], [15,6]];
  const PAW_PATH = [[0,2], [-1,2], [-2,1], [-1,0], [0,-2], [0,-1], [0,1]];
  const FLAME_TIPS = [0,1,2,2,1,0], SPOUT_TIPS = [0,1,2,1,2,2];
  // From the mouth to the right cheek, then drift clear of the hat and crystal.
  const BUBBLE_PATH = [
    [PROPS.bubbleSeed, 9, 3], [PROPS.bubbleBud, 10, 3], [PROPS.bubbleRing, 12, 2],
    [PROPS.bubblePearl, 14, 0], [PROPS.bubblePearl, 15, -1], [PROPS.bubblePearl, 16, -3],
    [PROPS.bubblePearl, 16, -5], [PROPS.bubblePearl, 15, -7], [PROPS.bubblePearl, 15, -8],
    [PROPS.bubblePop, 15, -8], [PROPS.bubbleMist, 14, -9],
  ];
  const POSE_RECIPES = {
    crabBubble(s, { lt, opts, sym, p, isFelineRig }) {
      if (isFelineRig) return;
      if (sym === SYMS.spark) s.extraSym = null;
      const t = opts.reduced ? 8 : floor(lt);
      const bubble = BUBBLE_PATH[t - 3];
      if (bubble) s.prop1 = shiftFrame(...bubble);
      if (t < 2 || t === 14) {
        s.legs = 'crouch'; s.sink = 1;
        if (s.shadow) s.shadow = 'w14';
        s.eyes = t === 0 ? 'half' : 'shut';
      } else if (t < 6) {
        s.body = 'turnR'; s.eyes = shiftFrame(p.eyes.shut, 0, -1);
        s.mouth = p.puff;
      } else if (t < 12) {
        s.eyes = t < 8 ? 'openR' : 'upR';
      } else if (t === 12) {
        s.eyes = 'wide'; s.body = 'tall';
      } else if (t === 13) {
        s.body = 'squash'; s.eyes = shiftFrame(p.eyes.shut, 0, 2);
        if (s.shadow) s.shadow = 'w14';
      } else if (t < 17) {
        s.eyes = 'happy'; s.mouth = p.blush;
      }
    },
    write(s, { tickIdx, opts, isFelineRig }) {
      const t = opts.reduced ? 3 : floor(tickIdx) % PEN_PATH.length;
      const [x, y] = PEN_PATH[t];
      s.legs = 'crouch';
      s.sink = 1;
      s.eyes = t === 8 ? 'half' : 'openR';
      s.prop1 = t < 3 ? 'sheetBlank' : t < 6 ? 'sheet' : 'sheetFull';
      s.prop2 = shiftFrame(PROPS.quill1, x - 15, y - 5);
      if (isFelineRig) {
        s.ears = t >= 2 && t < 7 ? 'nod' : 'stand';
        s.paws = y === 8 ? 'write2' : 'write1';
        s.tail = t >= 4 && t < 9 ? 'curl' : 'sway';
      } else {
        s.body = t >= 4 && t < 8 ? 'turnR' : 'stand';
        s.clawR = y === 8 ? 'write1' : 'write2';
      }
    },
    pet(s, { lt, opts, sym, p, isFelineRig, isWhale, isDragon }) {
      const t = opts.reduced ? 5 : min(10, lt);
      const side = opts.clipParam < 0 ? -1 : opts.clipParam > 0 ? 1 : 0;
      const dip = t >= 2 && t < 5, perk = t >= 5 && t < 9;
      s.eyes = t === 0 ? (side ? (side < 0 ? 'openL' : 'openR') : 'up')
        : t === 1 || t === 10 ? 'half' : dip ? 'shut' : 'happy';
      if (dip) {
        if (s.shadow) s.shadow = 'w14';
        if (isWhale) s.body = 'squash';
        else {
          s.sink = 1; s.legs = 'crouch';
          if (side) {
            s.body = side < 0 ? 'leanL' : 'leanR';
            s.eyes = shiftFrame(p.eyes.shut, side, 0);
          }
        }
      }
      if (isFelineRig) {
        s.ears = dip ? 'nod' : t === 1 || t === 7 ? (side < 0 ? 'twitchL' : 'twitchR') : 'stand';
        s.tail = t < 3 ? 'sway' : t < 6 ? 'curl' : t < 9 ? 'puff' : 'up';
        if (isWhale) s.paws = dip ? 'tuck' : perk ? 'flap' : 'none';
        else if (isDragon) s.paws = dip ? 'tuck' : perk ? 'cheer' : 'none';
        else if (perk) s.paws = 'cheer';
      } else if (perk) s.mouth = p.blush;
      const hatClearance = !isFelineRig && opts.winter ? 2 : 0;
      s.extraSym = shiftFrame(sym || SYMS.heart, side * floor(t / 4), -floor(t / 3) - hatClearance);
    },
    groom(s, { lt, opts, p }) {
      // A short tap gets one face wash. A longer idle wash repeats the stroke.
      const t = opts.reduced ? 3 : floor(lt) % 8;
      s.eyes = !t ? 'openR' : t === 7 ? 'happy' : 'shut';
      s.ears = t < 4 ? 'nod' : t === 5 ? 'twitchR' : 'stand';
      s.tail = t < 5 ? 'curl' : 'sway';
      if (t < PAW_PATH.length && p.paws) s.paws = shiftFrame(p.paws.groom1, ...PAW_PATH[t]);
    },
    dragonFlame(s, { lt, opts }) {
      const t = breathFrame(lt, opts);
      const fire = t >= 3 && t <= 8;
      s.eyes = t < 2 ? 'openR' : t <= 4 ? 'squint' : t < 11 ? 'happy' : 'open';
      s.body = t < 2 ? 'leanL' : t < 9 ? 'turnR' : 'stand';
      s.ears = t < 2 ? 'nod' : fire ? 'airplane' : 'stand';
      s.tail = t < 3 ? 'curl' : t <= 9 ? 'puff' : 'sway';
      s.paws = t < 2 ? 'tuck' : t <= 4 ? 'up' : t <= 8 ? 'cheer' : 'none';
      if (t < 2) { s.sink = 1; s.legs = 'crouch'; }
      if (fire) {
        s.mouth = 'small';
        s.prop1 = 'dragonFlame' + FLAME_TIPS[t - 3];
      }
      if (t >= 5 && t <= 10) s.prop2 = shiftFrame(PROPS.embers, 15 + t - 5, 7 - t);
    },
    whaleSpout(s, { lt, opts, sym }) {
      const t = breathFrame(lt, opts);
      s.eyes = t < 2 ? 'shut' : t < 9 ? 'happy' : t < 11 ? 'up' : 'open';
      s.tail = t < 2 ? 'curl' : t < 5 ? 'up' : t <= 8 ? 'puff' : 'sway';
      s.paws = t < 2 ? 'tuck' : t < 6 ? 'cheer' : t < 9 ? 'flap' : 'none';
      if (t < 2) s.body = 'squash';
      const cap = opts.winter ? -5 : 0;
      if (t >= 2 && t <= 7) {
        const jet = SPOUT_TIPS[t - 2];
        s.prop1 = shiftFrame(PROPS['whaleSpout' + jet], 0, cap);
      }
      // Two drops peel away from the jet, then accelerate down either side.
      if (t >= 8 && t <= 10) {
        const d = t - 8;
        const y = -5 + d * d * 2 + round(cap * (1 - d / 2));
        s.prop1 = shiftFrame(PROPS.spoutDrop, 3 - d * 2, y);
        s.prop2 = shiftFrame(PROPS.spoutDrop, 12 + d * 2, y - 1);
      }
      if (sym) s.extraSym = shiftFrame(sym, -8, -2);
    },
    catchPetal:catchProp('petal'), chaseBubble:catchProp('bubble',true),
    catchLeaf:catchProp('maple'), catchSnow:catchProp('flake'),
    weather(s, {lt, opts, isCat, isDragon, isWhale, isFelineRig}) {
      const weather = opts.weather;
      if (!weather) return;
      const t = min(1, lt/17);
      const firefly = weather === 'fireflies', rain = weather === 'rain';
      const snow = weather === 'snow', leaf = weather === 'leaves';
      const reach = lt >= (rain ? 5 : 9) && lt < 15;
      const flutter = lt % 4 < 2;
      let x, y, prop;
      if (firefly) {
        x = round(7 + 10*sin(2*PI*t));
        y = round(-7 + 2*sin(4*PI*t));
        prop = flutter ? PROPS.glowWings : PROPS.glowBug;
      } else if (rain) {
        x = lt < 6 ? 10 - floor(lt/2) : 6;
        y = lt < 6 ? -15 + 2*lt : -6 - round(3*sin((lt-6)*PI/5));
        prop = lt < 6 ? PROPS.drizzle : PROPS.spray;
      } else {
        const fall = min(1, t*1.45);
        x = round(5 + 8*fall + (leaf ? 6 : 3)*sin(2*PI*fall));
        y = round(-15 + 12*fall*fall);
        prop = snow ? PROPS.flake : leaf ? PROPS.maple : PROPS.petal;
      }
      if (lt < (rain ? 11 : 16)) s.prop1 = shiftFrame(prop,x,y);
      s.eyes = x < 5 ? 'upL' : x > 9 ? 'upR' : 'up';
      if (rain && lt >= 6 && lt <= 9) s.eyes = 'squint';
      else if (lt >= 14) s.eyes = 'happy';
      if (isFelineRig) {
        s.tail = reach ? (flutter ? 'up' : 'puff') : 'sway';
        if (isCat) {
          s.ears = reach ? (flutter ? 'twitchL' : 'twitchR') : 'stand';
          if (reach && !rain && !firefly) s.paws = 'upR';
        } else if (isDragon) {
          s.paws = reach ? (flutter ? 'up' : 'cheer') : 'none';
          if (reach && snow) s.ears = flutter ? 'nod' : 'stand';
        } else if (isWhale) {
          s.sink = -round(2*sin(PI*t));
          s.paws = reach && flutter ? 'flap' : 'none';
          if (rain && lt >= 11 && lt < 16) s.prop1 = flutter ? 'whaleSpout0' : 'whaleSpout1';
        }
      } else if (reach) {
        s.clawL = rain || x < 5 ? 'up' : 'open';
        s.clawR = firefly && x < 5 ? 'open' : 'up';
      }
      if (snow && reach) {
        s.prop2 = shiftFrame(PROPS.flake, 4 - round(lt-9), -6 + floor((lt-9)**2/4));
      }
    },
    idle: null,
    squash(s, { isFelineRig, isWhale, p }) {
      s.shadow = 'w14'; s.body = 'squash'; s.legs = isWhale ? null : 'crouch';
      if (isFelineRig) { s.ears = 'nod'; s.eyes = 'half'; if (isWhale) s.paws = 'tuck'; } else s.eyes = shiftFrame(p.eyes.squint, 0, 1);
    },
    loaf(s, { isCat, isWhale, poseKey, tickIdx }) {
      if (!isCat && !isWhale) return;
      s.shadow = 'w14'; s.ears = 'loaf'; s.body = 'loaf'; s.legs = null;
      if (isWhale) s.paws = 'tuck';
      s.eyes = 'loafShut';
      s.tail = poseKey === 'sleep' || isWhale ? 'loaf' : floor(tickIdx / 4) % 2 ? 'loaf' : 'curl';
    },
    sleep(s, c) {
      if (c.isCat || c.isWhale) POSE_RECIPES.loaf(s, c);
      else if (c.isDragon) { s.shadow = 'w14'; s.body = 'squash'; s.ears = 'loaf'; s.eyes = 'shut'; s.legs = 'tuck'; s.paws = 'tuck'; s.tail = 'curl'; }
      else { s.body = 'squash'; s.eyes = 'shut'; s.legs = 'tuck'; }
    },
    walk(s, { isCat, isDragon, isWhale, tickIdx, opts, p }) {
      const left = opts.dir === 'left';
      const b = (opts.stride ?? floor(tickIdx / 2)) % 4;
      const moving = !opts.strollPhase || opts.strollPhase === 'move';
      s.eyes = left ? 'openL' : 'openR';
      s.body = left ? 'turnL' : 'turnR';
      if (p.tail) {
        const tail = !moving ? 'curl' : b < 2 ? (isWhale ? 'puff' : 'up') : 'sway';
        s.tail = (left ? p.tail : p.leftTail)[tail];
      }
      if (isWhale) {
        const fin = moving && (b === 0 || b === 3) ? 'flap' : 'none';
        s.paws = left ? p.paws[fin] : rightFin[fin];
        if (moving && (b === 1 || b === 2)) s.sink = -1;
        return;
      }
      if (!moving) {
        if (opts.strollPhase === 'turn' && (isCat || isDragon)) s.ears = left ? 'twitchL' : 'twitchR';
        return;
      }
      const step = left ? b : (b + 2) % 4;
      if (isCat) {
        s.legs = catFeet[step];
        if (b === 2) s.ears = 'nod';
      } else {
        s.legs = ['walkA', 'stand', 'walkB', 'stand'][step];
        if (b % 2 === 0) s.sink = 1;
        if (isDragon) s.paws = b < 2 ? 'cheer' : 'none';
        else s[step < 2 ? 'clawL' : 'clawR'] = 'open';
      }
    },
    plant(s, { isFelineRig, lt, sym, p }) {
      s.legs = lt < 8 ? 'crouch' : 'stand';
      if (isFelineRig) {
        s.ears = 'nod'; s.body = lt < 8 ? 'squash' : 'stand'; s.eyes = lt >= 16 && lt <= 24 ? 'happy' : 'open';
        s.prop1 = pickStage(PLANT_STAGES_K, lt, 'wilt2'); s.prop2 = lt >= 17 && lt < 21 ? 'd1' : null;
      } else {
        s.body = lt < 8 ? 'squash2' : 'stand'; s.clawR = lt < 8 ? 'low' : 'stub';
        s.eyes = lt < 8 ? shiftFrame(p.eyes.open, 0, 3) : lt >= 16 && lt <= 24 ? 'happy' : lt > 24 ? 'half' : 'open';
        s.prop1 = pickStage(PLANT_STAGES_C, lt, 'wilt3');
        s.prop2 = lt >= 17 && lt < 21 ? 'd1' : lt >= 21 && lt < 23 ? 'd2' : null;
        s.extraSym = lt > 28 ? SYMS.sweat : sym;
      }
    },
    butterfly(s, { isFelineRig, lt, clipMod, sym }) {
      const lp = lt % 16 >= 8, r = lt >= 24 && lt <= 30;
      s.eyes = r ? 'happy' : lp ? 'openL' : 'openR';
      s.prop1 = r ? 'bfRest' : lp ? (clipMod ? 'bfLeftUp' : 'bfLeftDn') : clipMod ? 'bfUp' : 'bfDn';
      s.extraSym = r ? SYMS.spark : sym;
      if (isFelineRig) { s.ears = r ? 'nod' : 'stand'; s.tail = clipMod ? 'sway' : 'puff'; } else s.clawR = lt % 10 < 5 ? 'reach1' : 'stub';
    },
    onFire(s, { lt }) {
      const cool = lt >= 30;
      s.backProp = cool ? null : 'fire' + (lt < 5 ? 1 : lt < 10 ? 2 : 3) + (lt % 4);
      s.prop1 = 'mug'; s.eyes = 'open'; s.extraSym = cool ? PROPS.smoke : SYMS['fireSpark' + (lt % 3)];
    },
    siren(s, { isFelineRig, lt, clipMod }) {
      const x = floor(lt / 6) % 2 ? 'B' : '', i = lt % 4, bn = ['beamL', 'beamF', 'beamR', null][i];
      s.body = clipMod ? 'squash' : 'stand'; s.eyes = 'wide';
      s.prop1 = ['sirenL', 'sirenF', 'sirenR', 'sirenDim'][i] + x; s.prop2 = bn ? bn + x : null;
      s.extraSym = clipMod ? SYMS.bang : SYMS.sweat; if (isFelineRig) s.ears = 'airplane';
    },
    lookNod(s, { isFelineRig, lt, opts, sym }) {
      const fL = opts.dir === 'left', at = Number(opts.clipParam ?? (isFelineRig ? 9 : 5)), nod = lt >= at && lt < at + 2;
      s.body = fL ? 'turnL' : 'turnR'; s.eyes = nod ? 'happy' : fL ? 'openL' : 'openR';
      if (nod) { s.sink = 1; s.legs = 'crouch'; }
      s.extraSym = sym || (lt >= at + 2 && lt < at + 8 ? (isFelineRig ? SYMS.heart : SYMS.note) : null);
    },
    gaze(s, { isCat, isDragon, opts }) {
      const fL = opts.dir === 'left', up = opts.clipParam === 1;
      s.body = fL ? 'turnL' : 'turnR'; s.eyes = up ? (fL ? 'upL' : 'upR') : fL ? 'openL' : 'openR';
      if ((isCat || isDragon) && (opts.earTwitch === 'L' || opts.earTwitch === 'R')) s.ears = opts.earTwitch === 'L' ? 'twitchL' : 'twitchR';
    },
  };

  const ALL_POSE_KEYS = Array.from(new Set([...Object.keys(POSE_DSL), ...Object.keys(POSE_RECIPES), 'yawnStretch']));

  function resolvePart(dict, val) {
    return typeof val === 'string' ? dict[val] || null : val || null;
  }

  function buildClipLayers(kind, poseKey, tickIdx, opts = {}) {
    if (poseKey === 'yawnStretch') {
      const lt = Number(opts.clipTick ?? tickIdx);
      const first = lt < YAWN_STRETCH_SPLIT;
      return buildClipLayers(kind, first ? 'yawn' : 'stretch', tickIdx, {
        ...opts,
        clipTick: first ? lt : lt - YAWN_STRETCH_SPLIT,
      });
    }
    const isCat = kind === 'cat';
    const isDragon = kind === 'dragon';
    const isWhale = kind === 'whale';
    const isFelineRig = isCat || isDragon || isWhale;
    const p = isCat ? CAT_PARTS : isDragon ? DRAGON_PARTS : isWhale ? WHALE_PARTS : CLAWD_PARTS;
    const frameMod = tickIdx % 2;
    const phase4 = tickIdx % 4;
    const sym = opts.sym ? SYMS[opts.sym] : null;
    const lt = Number(opts.clipTick ?? tickIdx);
    const clipMod = lt % 2;
    const blinkStage = opts.blinkStage || (opts.blink ? 'closed' : null);

    const s = {
      backProp: null,
      shadow: opts.noShadow ? null : 'w12',
      body: 'stand',
      eyes: opts.eyeScan === -1 ? 'openL' : opts.eyeScan === 1 ? 'openR' : 'open',
      legs: isWhale ? null : 'stand',
      mouth: null,
      prop1: null,
      prop2: null,
      extraSym: sym,
      sink: 0,
      clawL: isFelineRig ? null : 'stub',
      clawR: isFelineRig ? null : 'stub',
      ears: isFelineRig ? 'stand' : null,
      paws: isFelineRig ? 'none' : null,
      tail: isFelineRig ? ['up', 'sway', 'curl', 'up'][phase4] : null,
    };

    const ctx = { isCat, isDragon, isWhale, isFelineRig, p, poseKey, tickIdx, lt, frameMod, clipMod, phase4, opts, sym };
    if (hasOwn(POSE_RECIPES, poseKey)) {
      if (POSE_RECIPES[poseKey]) POSE_RECIPES[poseKey](s, ctx);
    } else if (POSE_DSL[poseKey]) {
      applyDslPose(s, POSE_DSL[poseKey], ctx);
    }

    if (isFelineRig && s.body === 'squash' && s.ears === 'stand') s.ears = 'nod';
    if (isDragon && poseKey === 'happy') s.paws = frameMod ? 'up' : 'cheer';
    if (isDragon && poseKey === 'peek') s.paws = 'tuck';
    if (isWhale && poseKey === 'happy') s.prop1 = frameMod ? 'whaleSpout1' : 'whaleSpout0';
    if (isWhale && poseKey === 'flat') s.tail = 'loaf';
    if (isFelineRig && SLOW_TAIL_POSES.has(poseKey)) {
      s.tail = opts.reduced ? 'up' : floor(tickIdx / 3) % 2 ? 'sway' : 'up';
    }
    if (poseKey === 'idle') {
      if (isCat || isDragon) {
        if (opts.earTwitch === 'L' || opts.earTwitch === 'R') s.ears = 'twitch' + opts.earTwitch;
        if (isDragon && opts.clawSnap) s.paws = 'cheer';
      } else if (isWhale) {
        if (opts.earTwitch) s.tail = 'puff';
        if (opts.clawSnap) s.paws = 'flap';
      }
      if (opts.breath) {
        s.sink = 1;
        if (!isWhale) s.legs = 'crouch';
        if (s.shadow) s.shadow = 'w14';
      }
    }
    if (isWhale && s.sink > 0) {
      if (s.body === 'stand') s.body = 'squash';
      s.sink = 0;
    }

    let backProp = resolvePart(PROPS, s.backProp);
    let shadow = resolvePart(p.shadow, s.shadow);
    let legs = resolvePart(p.legs, s.legs);
    let body = resolvePart(p.body, s.body);
    let mouth = resolvePart(p.mouth, s.mouth);
    let eyes = resolvePart(p.eyes, s.eyes);
    let prop1 = resolvePart(PROPS, s.prop1);
    if (poseKey === 'taskLab' && !isFelineRig) prop1 = shiftFrame(prop1,0,-1);
    let prop2 = resolvePart(PROPS, s.prop2);
    let extraSym = resolvePart(SYMS, s.extraSym) || (typeof s.extraSym === 'object' ? s.extraSym : null);

    if (blinkStage && BLINKABLE_POSES.has(poseKey)) {
      const eyeDx = eyes === p.eyes.open ? 0 : eyes === p.eyes.openL ? -1 : eyes === p.eyes.openR ? 1 : null;
      if (eyeDx !== null) eyes = shiftFrame(blinkStage === 'half' ? p.eyes.half : p.eyes.blink, eyeDx, 0);
    }

    const sh = (f) => (s.sink ? shiftFrame(f, 0, s.sink) : f);
    if (!isFelineRig) {
      let clawL = resolvePart(p.clawL, s.clawL), clawR = resolvePart(p.clawR, s.clawR);
      if (s.body === 'squash') {
        if (clawL === p.clawL.up) clawL = shiftFrame(clawL, 0, 2);
        if (clawR === p.clawR.up) clawR = shiftFrame(clawR, 0, 2);
      }
      let crystal = null;
      if (opts.crystal && !CRYSTAL_HIDE_POSES.has(poseKey) && !(extraSym && !CRYSTAL_OK_SYMS.has(extraSym))) {
        crystal = opts.crystalBob ? PROPS.iceCrystalHi : PROPS.iceCrystal;
      }
      const wDec = opts.winter
        ? winterDecor?.buildWinterLayers?.({
            kind, poseKey, bodyKey: s.body, body, clawLKey: s.clawL, clawRKey: s.clawR,
            tickIdx, reduced: !!opts.reduced, crystal: !!crystal, hasTopProp: !!(prop1 || prop2),
          })
        : null;
      return [backProp, shadow, legs, sh(body), sh(mouth), sh(eyes), sh(clawL), sh(clawR), ...(wDec ? wDec.map(sh) : []), prop1, prop2, crystal, extraSym].filter(Boolean);
    }

    const ears = resolvePart(p.ears, s.ears), paws = resolvePart(p.paws, s.paws), tail = resolvePart(p.tail, s.tail);
    const costume = opts.winter ? winterDecor.buildWinterLayers({
      kind, poseKey, bodyKey:s.body, body, tickIdx, reduced:!!opts.reduced,
      // The jet clears the hat and the embers travel outside the visor.
      hasTopProp:poseKey !== 'whaleSpout' && poseKey !== 'dragonFlame' &&
        !!(prop1 && prop1.oy < body?.oy || prop2 && prop2.oy < body?.oy),
    }) : null;
    return [backProp, shadow, sh(tail), legs, sh(body), sh(ears), ...(costume ? costume.map(sh) : []),
      sh(mouth), sh(eyes), sh(paws), prop1, prop2, extraSym].filter(Boolean);
  }

  const BLINK_SINGLE = ['half', 'closed', 'half'];
  const BLINK_DOUBLE = ['half', 'closed', 'half', 'closed', 'half'];
  // 迷你蟹眨眼帧缓存：把竖瞳 o 替换为暗面色 s
  const MINI_BLINK_CACHE = new WeakMap();
  function miniBlinkFrame(fr) {
    let out = MINI_BLINK_CACHE.get(fr);
    if (!out) {
      out = recolorFrame(fr, { o: 's' });
      MINI_BLINK_CACHE.set(fr, out);
    }
    return out;
  }

  return { ALL_POSE_KEYS, buildClipLayers, BLINK_SINGLE, BLINK_DOUBLE, miniBlinkFrame };
}
