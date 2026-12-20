/* Codex Prism · GPL-3.0-only · 2026-12-14 · Modified 2026-12-19
 * Atmosphere weather stage above the composer:
 * - snow: organic snowdrift hugging the rounded input edge, soft glowing snowfall,
 *   and Obsidian Prism's 3-layer powdery mist/dust/flake snow-shedding FX
 *   (adapted from RMvdesi/obsidian-prism).
 * - rain & fireflies: slanted light rain with composer-edge micro splashes and
 *   warm breathing fireflies (inspired by huan646943/obsidian-prism-for-codex, GPL-3.0-only). */
const snowSceneCore = (() => {
  const supports = mode => ['snow','rain','fireflies','sakura','leaves'].includes(mode);
  const SKY_H = 132;
  const FALL_H = 92;
  const CANVAS_H = SKY_H + FALL_H;
  const STEP = 3;
  const MAX_HEIGHT = 13;
  const MAX_EXTRA = 2.5;
  const MAX_PARTICLES = 128;
  const RAIN_SLANT = Math.tan(Math.PI / 18);
  const RAIN_TABLE = [
    [4, 1370, 276, 14, 0.79], [13, 1040, 655, 19, 0.62], [22, 1670, 830, 11, 0.74],
    [33, 1210, 1031, 22, 0.90], [43, 1440, 51, 14, 0.75], [54, 1090, 508, 17, 0.88],
    [65, 1490, 1028, 12, 0.69], [74, 1280, 382, 20, 0.86], [85, 1720, 613, 13, 0.68],
    [94, 1190, 919, 16, 0.81],
  ];
  const FIREFLY_TABLE = [
    [9, 64, 8200, 1320, 18, 0.82], [23, 37, 11000, 7820, -15, 0.64],
    [31, 52, 10400, 4580, 16, 0.69], [37, 79, 9500, 5120, 13, 0.72],
    [53, 48, 7600, 3040, -20, 0.86], [66, 68, 12000, 6740, 21, 0.72],
    [73, 43, 9900, 5720, -16, 0.67], [81, 35, 8900, 2400, 14, 0.69],
    [93, 60, 10200, 8190, -19, 0.80],
  ];
  const linear = k => k;
  const easeInOut = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const easeOut = k => 1 - (1 - k) * (1 - k);
  function track(points, t, ease) {
    let i = 1;
    while (i < points.length - 1 && t > points[i][0]) i++;
    const [from, ...start] = points[i - 1];
    const [to, ...end] = points[i];
    const k = ease(Math.max(0, Math.min(1, (t - from) / Math.max(1e-6, to - from))));
    return start.map((v, idx) => v + (end[idx] - v) * k);
  }

  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function buildSnowProfile(cols, radiusPx = 18, stepPx = STEP, seed = 2.3) {
    const out = new Float32Array(Math.max(0, cols));
    if (cols <= 0) return out;
    const widthPx = Math.max(1, (cols - 1) * stepPx);
    const startPx = Math.max(5, radiusPx * 0.42);
    const taperPx = Math.max(16, radiusPx * 1.35);
    const spanPx = Math.max(1, widthPx - startPx * 2);
    for (let i = 0; i < cols; i++) {
      const x = i * stepPx;
      const distEdge = Math.min(x - startPx, widthPx - startPx - x);
      if (distEdge <= 0) continue;
      const edgeT = Math.min(1, distEdge / taperPx);
      // Smooth S-curve taper into the rounded corner edge.
      const edge = edgeT * edgeT * (3 - 2 * edgeT);
      const u = (x - startPx) / spanPx;
      const macro =
        Math.sin(u * Math.PI * 3.2 + seed) * 1.0 +
        Math.cos(u * Math.PI * 6.8 + seed * 1.7) * 0.75;
      const medium =
        Math.sin(u * Math.PI * 14.5 + seed * 0.9) * 0.6 +
        Math.cos(u * Math.PI * 26.0 + seed * 2.4) * 0.4;
      const micro =
        Math.sin(u * Math.PI * 42.0 + seed * 1.3) * 0.22 +
        (hash(i * 1.13 + seed) - 0.5) * 0.36;
      const raw = (7.6 + macro + medium + micro) * edge;
      out[i] = Math.max(0, Math.min(11.2, raw));
    }
    // Single light smoothing pass keeps crisp organic snow crests without sharp spikes.
    const smooth = new Float32Array(cols);
    for (let i = 0; i < cols; i++) {
      if (out[i] <= 0) continue;
      const a = i > 0 ? out[i - 1] : 0;
      const b = out[i];
      const c = i + 1 < cols ? out[i + 1] : 0;
      smooth[i] = a * 0.2 + b * 0.6 + c * 0.2;
    }
    return smooth;
  }

  function bakeRadialSprite(doc, size, stops) {
    const c = doc.createElement?.('canvas');
    if (!c) return null;
    c.width = size;
    c.height = size;
    const c2 = c.getContext?.('2d');
    if (c2 && typeof c2.createRadialGradient === 'function' && typeof c2.fillRect === 'function') {
      const half = size / 2;
      const g = c2.createRadialGradient(half, half, 0, half, half, half);
      for (const [pos, col] of stops) g.addColorStop(pos, col);
      c2.fillStyle = g;
      c2.fillRect(0, 0, size, size);
    }
    return c;
  }

  function createSnowScene(host, composer, opts = {}) {
    const w = opts.win || window;
    const d = opts.doc || document;
    let hostEl = host, composerEl = composer;
    const canvas = d.createElement('canvas');
    canvas.id = 'codex-prism-snow-scene';
    canvas.className = 'cp-snow-scene';
    canvas.setAttribute('aria-hidden', 'true');
    const stageSibling = hostEl.querySelector?.('#codex-prism-mascot-host');
    if (stageSibling) hostEl.insertBefore(canvas, stageSibling);
    else hostEl.append(canvas);

    const ctx = canvas.getContext('2d', { alpha: true });
    let width = 0, height = 0, dpr = 1, cols = 0, radius = 18;
    const targetHeight = () => weather === 'snow' ? CANVAS_H : SKY_H + 2;
    let base = new Float32Array(0);
    let back = new Float32Array(0);
    let heights = new Float32Array(0);
    let flakes = [];
    let rainDrops = [];
    let fireflies = [];
    let foliage = [];
    const falling = () => weather === 'sakura' || weather === 'leaves';
    const pool = [];
    let writeCursor = 0;
    let weather = supports(opts.weather) ? opts.weather : 'snow';
    let spriteTheme = '', mistSprite = null, dustSprite = null, rainSprite = null, fireflySprite = null;
    let moving = opts.moving !== false;
    let dark = opts.dark !== false;
    let paused = !!opts.paused;
    let frameId = 0, lastPaint = null, simTime = 0, clockMs = 0, lastBrush = 0, lastPointerCheck = 0, lastPointerX = null;
    let cachedRect = null, cachedRectAt = 0;
    let destroyed = false;
    canvas.setAttribute('data-weather', weather);

    function ensureSprites() {
      const key = dark ? 'dark' : 'light';
      if (spriteTheme === key && mistSprite && dustSprite && rainSprite && fireflySprite) return;
      spriteTheme = key;
      mistSprite = bakeRadialSprite(d, 32, dark
        ? [[0, 'rgba(238,246,255,0.92)'], [0.28, 'rgba(220,236,255,0.58)'], [0.58, 'rgba(206,228,252,0.20)'], [0.82, 'rgba(196,222,250,0.05)'], [1, 'rgba(196,222,250,0)']]
        : [[0, 'rgba(164,196,228,0.72)'], [0.28, 'rgba(178,206,234,0.46)'], [0.58, 'rgba(192,216,240,0.16)'], [0.82, 'rgba(202,222,244,0.04)'], [1, 'rgba(202,222,244,0)']]);
      dustSprite = bakeRadialSprite(d, 12, dark
        ? [[0, 'rgba(255,255,255,0.98)'], [0.42, 'rgba(226,240,255,0.44)'], [1, 'rgba(220,236,255,0)']]
        : [[0, 'rgba(156,188,220,0.82)'], [0.42, 'rgba(176,204,232,0.34)'], [1, 'rgba(186,212,236,0)']]);
      rainSprite = bakeRadialSprite(d, 12, dark
        ? [[0, 'rgba(227,246,255,0.96)'], [0.45, 'rgba(165,203,229,0.52)'], [1, 'rgba(165,203,229,0)']]
        : [[0, 'rgba(168,204,232,0.92)'], [0.45, 'rgba(79,129,177,0.46)'], [1, 'rgba(79,129,177,0)']]);
      fireflySprite = bakeRadialSprite(d, 32, dark
        ? [[0, 'rgba(255,244,200,0.98)'], [0.18, 'rgba(255,214,128,0.90)'], [0.42, 'rgba(255,214,128,0.46)'], [1, 'rgba(255,214,128,0)']]
        : [[0, 'rgba(224,162,48,0.96)'], [0.22, 'rgba(182,122,24,0.80)'], [0.48, 'rgba(161,107,19,0.36)'], [1, 'rgba(161,107,19,0)']]);
    }

    function flakeCount(pxWidth) {
      return Math.max(26, Math.min(76, Math.round(pxWidth / 11)));
    }

    function makeFlake(initial) {
      const r = Math.random();
      const rad = r < 0.52 ? 0.65 + Math.random() * 0.35 : r < 0.88 ? 1.0 + Math.random() * 0.4 : 1.4 + Math.random() * 0.4;
      const pad = 10;
      const span = Math.max(20, width - pad * 2);
      return {
        x: pad + Math.random() * span,
        y: initial ? Math.random() * (SKY_H - 12) : -4 - Math.random() * 24,
        vy: 10 + rad * 7.5 + Math.random() * 8,
        vx: (Math.random() - 0.5) * 4.5,
        r: rad,
        phase: Math.random() * Math.PI * 2,
        amp: 6 + Math.random() * 14,
        freq: 0.45 + Math.random() * 0.9,
        alpha: 0.34 + (rad / 2.35) * 0.42 + Math.random() * 0.22,
      };
    }

    function readCornerRadius(el = composerEl) {
      try {
        const raw = el ? w.getComputedStyle?.(el)?.borderTopLeftRadius : '';
        const parsed = parseFloat(raw);
        return Number.isFinite(parsed) && parsed > 0 ? Math.min(28, parsed) : 18;
      } catch {
        return 18;
      }
    }

    function cornerDropAt(x) {
      const r = Math.min(radius, width * 0.25);
      if (r <= 1) return 0;
      if (x < r) {
        const dx = r - x;
        return r - Math.sqrt(Math.max(0, r * r - dx * dx));
      }
      if (x > width - r) {
        const dx = x - (width - r);
        return r - Math.sqrt(Math.max(0, r * r - dx * dx));
      }
      return 0;
    }

    function resize(force = false, preWidth = 0, preRadius = 0) {
      if (destroyed || !ctx) return false;
      // The upper project rail can resize independently of the editor.
      const nextW = preWidth >= 40 ? Math.round(preWidth) : canvas.clientWidth;
      if (nextW < 40) return false;
      const nextH = targetHeight();
      const nextDpr = 1;
      const nextRadius = preRadius > 0 ? preRadius : readCornerRadius();
      const widthChanged = nextW !== width || nextDpr !== dpr || Math.abs(nextRadius - radius) >= 0.5;
      if (!force && !widthChanged && nextH === height) return false;
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      radius = nextRadius;
      cachedRect = null;
      cachedRectAt = 0;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (force || widthChanged) {
        cols = Math.max(2, Math.floor(width / STEP) + 1);
        base = buildSnowProfile(cols, radius, STEP, 2.3);
        back = buildSnowProfile(cols, radius, STEP, 5.1);
        heights = new Float32Array(base);
        layoutFoliage();
        const target = flakeCount(width);
        flakes = Array.from({ length: target }, () => makeFlake(true));
        rainDrops = RAIN_TABLE.map(([xPct, period, phase, size, intensity], i) => {
          const x = (xPct / 100) * width;
          const inset = i === 0 || i === RAIN_TABLE.length - 1 ? 4 : 0;
          return [x, period, phase, size, intensity, inset];
        });
        fireflies = FIREFLY_TABLE.map(([xPct, yPct, period, phase, dist, intensity]) => [
          (xPct / 100) * width, (yPct / 100) * SKY_H, period, phase, dist, intensity,
        ]);
      }
      return true;
    }

    // Stagger depth, wind and fall periods so nearby pieces do not move as a sheet.
    function layoutFoliage() {
      if (!falling()) { foliage = []; return; }
      const leaf = weather === 'leaves';
      const count = Math.max(5, Math.min(28, Math.round(width / (leaf ? 62 : 40))));
      foliage = Array.from({length:count}, (_,i) => ({
        x: width * (i + 0.5) / count,
        phase: hash(i+12), spin: hash(i+40)*6.28,
        frequency: (leaf ? 1.45 : 1.05) + hash(i+56)*0.65,
        duration: (leaf ? 4.2 : 5.6) + hash(i+19)*3.4,
        size: (leaf ? 9 : 6) + hash(i+7)*4,
        swing: (leaf ? 26 : 14) + hash(i+32)*17,
      }));
    }

    // A notched cherry petal or a lobed maple leaf, with a contrasting fold.
    function drawFoliage(x,y,size,angle,tilt,tone) {
      const leaf = weather === 'leaves';
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.scale(size / 12, size / 12 * tilt);
      ctx.fillStyle = leaf
        ? (tone < 0.5 ? '#efa033' : '#df6234')
        : (dark ? (tone < 0.5 ? '#ffb7ce' : '#ffe0eb') : (tone < 0.5 ? '#e86698' : '#ef8eac'));
      ctx.beginPath();
      if (leaf) {
        ctx.moveTo(0,-7);
        ctx.lineTo(2,-3); ctx.lineTo(4,-4); ctx.lineTo(3,0);
        ctx.lineTo(6,-1); ctx.lineTo(5,2); ctx.lineTo(6,3);
        ctx.lineTo(1,4); ctx.lineTo(-1,4);
        ctx.lineTo(-6,3); ctx.lineTo(-5,2); ctx.lineTo(-6,-1);
        ctx.lineTo(-3,0); ctx.lineTo(-4,-4); ctx.lineTo(-2,-3);
      } else {
        ctx.moveTo(0,6);
        ctx.bezierCurveTo(-7,2,-6,-10,0,-4);
        ctx.bezierCurveTo(5,-10,8,0,0,6);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = leaf ? '#803511bb' : '#b5377380';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0,leaf ? 7 : 5);
      ctx.quadraticCurveTo(-1,2,0,leaf ? -4 : 0);
      ctx.stroke();
      ctx.restore();
    }

    function paintFoliage() {
      const leaf = weather === 'leaves';
      const breeze = 13 * Math.sin(simTime*0.8);
      for (const f of foliage) {
        const t = (simTime / f.duration + f.phase) % 1;
        const wave = simTime * f.frequency + f.spin;
        const x = f.x + f.swing * Math.sin(wave) + breeze;
        const y = -6 + t * (SKY_H+6) + 3 * Math.sin(2*wave);
        const fade = Math.min(1,t*6,(1-t)*9,x/20,(width-x)/20);
        if (fade <= 0) continue;
        ctx.globalAlpha = fade * (0.58 + 0.34*f.phase);
        drawFoliage(x,y,f.size,leaf ? 1.35*Math.sin(wave-0.35) : wave*0.8,
          0.65 + 0.35*Math.cos(wave*1.74),f.phase);
      }
      ctx.globalAlpha = 1;
    }

    function ridgeAtX(px) {
      if (!cols) return 0;
      const col = Math.max(0, Math.min(cols - 1, Math.round(px / STEP)));
      return heights[col] || 0;
    }

    function deposit(col, amount) {
      for (let offset = -2; offset <= 2; offset++) {
        const idx = col + offset;
        if (idx <= 0 || idx >= cols - 1 || base[idx] <= 0.4) continue;
        const limit = Math.min(MAX_HEIGHT, base[idx] + MAX_EXTRA);
        const weight = offset === 0 ? 1 : Math.abs(offset) === 1 ? 0.55 : 0.2;
        if (heights[idx] < limit) heights[idx] = Math.min(limit, heights[idx] + amount * weight);
      }
    }

    function dent(px, depth, spreadCols = 5) {
      if (!cols) return;
      const center = Math.round(px / STEP);
      for (let dCol = -spreadCols; dCol <= spreadCols; dCol++) {
        const idx = center + dCol;
        if (idx <= 0 || idx >= cols - 1 || base[idx] <= 0.4) continue;
        const t = 1 - Math.abs(dCol) / (spreadCols + 1);
        const weight = t * t;
        const floor = Math.min(base[idx] * 0.52, 4.2);
        heights[idx] = Math.max(floor, heights[idx] - depth * weight);
      }
    }

    function pushParticle(p) {
      if (pool.length < MAX_PARTICLES) pool.push(p);
      else {
        pool[writeCursor] = p;
        writeCursor = (writeCursor + 1) % MAX_PARTICLES;
      }
    }

    // 3-layer mist + fine dust + snow-flake emitter matching Obsidian Prism's holiday-snow-enhancer.js.
    function emitShed(cx, mistCount, dustCount, flakeCount, spread = 1, lift = 0, windBias = 0) {
      if (!moving || !width) return;
      const pad = Math.max(14, radius * 0.8);
      const clampX = x => Math.max(pad, Math.min(width - pad, x));
      const x0 = clampX(cx);
      const ridgeTop = SKY_H - Math.max(4, ridgeAtX(x0)) + 2;
      const R = Math.random;
      for (let i = 0; i < mistCount; i++) {
        pushParticle({
          kind: 0,
          x: clampX(x0 + (R() - 0.5) * 34 * spread),
          y: ridgeTop + (R() - 0.5) * 4,
          vx: windBias * 0.45 + (R() - 0.5) * 36 * spread,
          vy: lift * 0.4 - 4 + R() * 20,
          r: 10 + R() * 11,
          alpha: (0.11 + R() * 0.06),
          age: 0,
          life: 0.54 + R() * 0.3,
          sway: 6 + R() * 8,
          freq: 2.8 + R() * 2.2,
          phase: R() * 6.283,
          drag: 1.9 + R() * 0.7,
          g: 18 + R() * 24,
        });
      }
      for (let i = 0; i < dustCount; i++) {
        pushParticle({
          kind: 1,
          x: clampX(x0 + (R() - 0.5) * 42 * spread),
          y: ridgeTop + (R() - 0.5) * 4,
          vx: windBias + (R() - 0.5) * 60 * spread,
          vy: lift - 8 + R() * 26,
          r: 0.7 + R() * 0.85,
          alpha: 0.54 + R() * 0.28,
          age: 0,
          life: 0.48 + R() * 0.34,
          sway: 8 + R() * 10,
          freq: 4.2 + R() * 3.3,
          phase: R() * 6.283,
          drag: 2.2 + R() * 1.1,
          g: 36 + R() * 42,
        });
      }
      for (let i = 0; i < flakeCount; i++) {
        pushParticle({
          kind: 2,
          x: clampX(x0 + (R() - 0.5) * 36 * spread),
          y: ridgeTop + (R() - 0.5) * 3,
          vx: windBias * 0.8 + (R() - 0.5) * 44 * spread,
          vy: lift - 12 + R() * 28,
          r: 1.45 + R() * 0.7,
          alpha: 0.66 + R() * 0.24,
          age: 0,
          life: 0.54 + R() * 0.32,
          sway: 10 + R() * 10,
          freq: 4.0 + R() * 2.6,
          phase: R() * 6.283,
          drag: 1.6 + R() * 0.7,
          g: 54 + R() * 40,
        });
      }
    }

    function emitAtmosphereReact(cx, count, windBias = 0) {
      if (!moving || !width) return;
      const pad = Math.max(14, radius * 0.8);
      const x0 = Math.max(pad, Math.min(width - pad, cx));
      const baseY = SKY_H + cornerDropAt(x0) - 1;
      const R = Math.random;
      if (falling()) {
        for (let i=0; i<Math.ceil(count/2); i++) {
          pushParticle({
            kind:5, x:x0+(R()-0.5)*18, y:baseY-4,
            vx:windBias+(R()-0.5)*42, vy:-36-R()*26,
            r:(weather==='leaves'?8:5)+R()*3, alpha:0.95,
            age:0, life:0.8+R()*0.36, sway:18, freq:5, phase:R()*6.28, drag:0.8, g:76,
          });
        }
      } else if (weather === 'rain') {
        for (let i = 0; i < count; i++) {
          pushParticle({
            kind: 3,
            x: x0 + (R() - 0.5) * 18,
            y: baseY,
            vx: windBias * 0.4 + (R() - 0.5) * 46,
            vy: -(18 + R() * 26),
            r: 0.9 + R() * 0.7,
            alpha: 0.62 + R() * 0.25,
            age: 0,
            life: 0.28 + R() * 0.16,
            sway: 0, freq: 0, phase: 0,
            drag: 1.4, g: 135,
          });
        }
      } else if (weather === 'fireflies') {
        for (let i = 0; i < Math.max(1, Math.round(count * 0.5)); i++) {
          pushParticle({
            kind: 4,
            x: x0 + (R() - 0.5) * 28,
            y: baseY - 6 - R() * 14,
            vx: windBias * 0.25 + (R() - 0.5) * 16,
            vy: -(10 + R() * 14),
            r: 2.6 + R() * 2.0,
            alpha: 0.65 + R() * 0.25,
            age: 0,
            life: 0.72 + R() * 0.45,
            sway: 8 + R() * 8, freq: 2.6 + R() * 1.8, phase: R() * 6.283,
            drag: 1.1, g: -6,
          });
        }
      }
    }

    function onType(localX, strong = false) {
      if (destroyed || !moving || paused || !width) return;
      const pad = Math.max(16, radius);
      const x = Number.isFinite(localX) ? Math.max(pad, Math.min(width - pad, localX))
        : pad + Math.random() * Math.max(12, width - pad * 2);
      if (weather === 'snow') {
        dent(x, strong ? 1.8 : 1.0, strong ? 6 : 4);
        emitShed(x, strong ? 7 : 4, strong ? 11 : 7, strong ? 3 : 1, strong ? 1.15 : 0.9, strong ? -12 : -4, 0);
      } else {
        emitAtmosphereReact(x, strong ? 6 : 3, 0);
      }
      ensureLoop();
    }

    function onBurst() {
      if (destroyed || !moving || paused || !width) return;
      const pad = Math.max(20, radius + 6);
      const usable = Math.max(20, width - pad * 2);
      const stops = weather === 'snow' ? 7 : 5;
      for (let i = 0; i < stops; i++) {
        const x = pad + (usable * (i + 0.5)) / stops + (Math.random() - 0.5) * 20;
        if (weather === 'snow') {
          dent(x, 1.35, 5);
          emitShed(x, 3, 5, 1, 1.1, -18, (Math.random() - 0.5) * 22);
        } else {
          emitAtmosphereReact(x, 3, (Math.random() - 0.5) * 16);
        }
      }
      ensureLoop();
    }

    function onPointer(clientX, clientY) {
      if (destroyed || !moving || !width || (paused && !opts.onBrush)) return;
      const now = performance.now();
      if (now - lastBrush < 45 || now - lastPointerCheck < 32) return;
      lastPointerCheck = now;
      // Bound layout reads while waiting for a brush, even far from the editor.
      if (paused) lastBrush = now;
      if (!cachedRect || now - cachedRectAt > 350) {
        cachedRect = canvas.getBoundingClientRect();
        cachedRectAt = now;
      }
      const rect = cachedRect;
      if (!rect.width) return;
      const ly = clientY - rect.top;
      if (ly < SKY_H - 24 || ly > SKY_H + 10) {
        lastPointerX = null;
        return;
      }
      const lx = clientX - rect.left;
      if (lx < radius * 0.3 || lx > width - radius * 0.3) {
        lastPointerX = null;
        return;
      }
      const dx = lastPointerX === null ? 0 : lx - lastPointerX;
      lastPointerX = lx;
      if (paused || Math.abs(dx) >= 3) opts.onBrush?.();
      if (paused) return;
      if (Math.abs(dx) < 3) return;
      lastBrush = now;
      if (weather === 'snow') {
        dent(lx, 0.8, 4);
        emitShed(lx, 2, 4, 1, 0.85, -10, Math.max(-40, Math.min(40, dx * 1.6)));
      } else {
        emitAtmosphereReact(lx, 2, Math.max(-30, Math.min(30, dx * 1.2)));
      }
      ensureLoop();
    }

    function step(dt) {
      simTime += dt;
      clockMs += dt * 1000;
      if (weather === 'snow') {
        for (let i = 0; i < cols; i++) {
          if (heights[i] < base[i]) heights[i] = Math.min(base[i], heights[i] + 0.45 * dt);
        }
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.y += f.vy * dt;
          const sway = Math.cos(simTime * f.freq + f.phase) * f.amp * f.freq;
          f.x += (f.vx + sway * 0.42) * dt;
          if (f.x < 4) f.x = width - 4;
          else if (f.x > width - 4) f.x = 4;
          const col = Math.max(0, Math.min(cols - 1, Math.round(f.x / STEP)));
          const surfaceY = SKY_H + cornerDropAt(f.x) - (heights[col] || 0);
          if (f.y >= surfaceY) {
            deposit(col, 0.22);
            flakes[i] = makeFlake(false);
          }
        }
      }
      let writeIdx = 0;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy = p.vy * damp + p.g * dt;
        const swayVx = p.sway ? Math.sin(p.age * p.freq + p.phase) * p.sway : 0;
        p.x += (p.vx + swayVx) * dt;
        p.y += p.vy * dt;
        if (p.y > (height || CANVAS_H) + 24 || p.x < -32 || p.x > width + 32) continue;
        pool[writeIdx++] = p;
      }
      pool.length = writeIdx;
      if (writeCursor >= pool.length) writeCursor = 0;
    }

    function traceSmoothRidge(arr, yOffset = 0, scale = 1) {
      let start = -1, end = -1;
      for (let i = 0; i < cols; i++) {
        if (arr[i] > 0.08) {
          if (start < 0) start = i;
          end = i;
        }
      }
      if (start < 0 || end <= start) return false;
      const sx = Math.max(0, (start - 1) * STEP);
      const ex = Math.min(width, (end + 1) * STEP);
      const sy = SKY_H + cornerDropAt(sx) + 0.6;
      const ey = SKY_H + cornerDropAt(ex) + 0.6;

      ctx.beginPath();
      ctx.moveTo(sx, sy);
      // Smooth quadratic curve along the upper snow crest.
      let prevX = sx, prevY = sy;
      for (let i = start; i <= end; i++) {
        const x = Math.min(width, i * STEP);
        const y = SKY_H + cornerDropAt(x) - arr[i] * scale + yOffset;
        const mx = (prevX + x) * 0.5;
        const my = (prevY + y) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, mx, my);
        prevX = x;
        prevY = y;
      }
      ctx.quadraticCurveTo(prevX, prevY, ex, ey);

      // Follow the composer's rounded top edge back along the bottom seam so corners hug seamlessly.
      for (let i = end; i >= start; i--) {
        const x = Math.min(width, i * STEP);
        ctx.lineTo(x, SKY_H + cornerDropAt(x) + 0.8);
      }
      ctx.closePath();
      return { start, end, sx, ex, sy, ey };
    }

    function paintRain(canDrawImg) {
      const rainRgb = dark ? '165,203,229' : '79,129,177';
      const glintRgb = dark ? '227,246,255' : '168,204,232';
      for (let i = 0; i < rainDrops.length; i++) {
        const [x, period, phase, size, intensity, inset] = rainDrops[i];
        const t = ((clockMs + phase) % period) / period;
        const floor = SKY_H + cornerDropAt(x) - inset;
        if (t > 0.17 && t < 0.68) {
          const fall = Math.max(0, (0.67 - t) / 0.5);
          const [alpha] = track([[0.17, 0], [0.29, intensity], [0.67, intensity], [0.68, 0]], t, linear);
          const botX = x + 22 * fall;
          const botY = floor - 124 * fall;
          const topX = botX + RAIN_SLANT * size;
          const topY = botY - size;
          ctx.globalAlpha = alpha * (dark ? 0.92 : 0.78);
          const grad = ctx.createLinearGradient(topX, topY, botX, botY);
          grad.addColorStop(0, `rgba(${rainRgb},0)`);
          grad.addColorStop(0.55, `rgba(${rainRgb},0.36)`);
          grad.addColorStop(0.96, `rgba(${rainRgb},0.96)`);
          grad.addColorStop(1, `rgba(${rainRgb},0)`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.65;
          ctx.beginPath();
          ctx.moveTo(topX, topY);
          ctx.lineTo(botX, botY);
          ctx.stroke();
          if (canDrawImg) {
            ctx.globalAlpha = alpha * 0.75;
            ctx.drawImage(rainSprite, botX - 2.2, botY - 3.6, 4.4, 4.4);
          } else if (typeof ctx.arc === 'function') {
            ctx.fillStyle = `rgba(${glintRgb},0.75)`;
            ctx.beginPath();
            ctx.arc(botX, botY - 1.5, 1.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (t > 0.67 && t < 0.87) {
          const [alpha] = track([[0.67, 0], [0.70, intensity], [0.87, 0]], t, easeOut);
          const [lift, sx, sy] = track([[0.67, 0, 0.1, 0.2], [0.76, -1, 0.65, 0.78], [0.87, 0, 1.05, 0.28]], t, easeOut);
          const cy = floor + lift;
          ctx.globalAlpha = alpha * (dark ? 0.92 : 0.78);
          for (const [ox, oy, rad] of [[-8.1, -7.2, 1.35], [-3.3, -9.8, 1.5], [4.2, -8.1, 1.45], [8.4, -5.9, 1.3]]) {
            const px = x + ox * sx;
            const py = cy + oy * sy;
            if (canDrawImg) {
              ctx.drawImage(rainSprite, px - rad, py - rad, rad * 2, rad * 2);
            } else if (typeof ctx.arc === 'function') {
              ctx.fillStyle = `rgba(${rainRgb},0.9)`;
              ctx.beginPath();
              ctx.arc(px, py, rad * 0.7, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          // Soft flat ripple along the composer edge
          const rw = 8 * sx;
          ctx.strokeStyle = `rgba(${rainRgb},0.7)`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x - rw, cy);
          ctx.lineTo(x + rw, cy);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    function paintFireflies(canDrawImg) {
      for (let i = 0; i < fireflies.length; i++) {
        const [x, y, period, phase, dist, intensity] = fireflies[i];
        const t = ((clockMs + phase) % period) / period;
        const [dx, dy, size] = track([[0, -5, 7, 7.2], [0.42, dist, -14, 12], [1, -5, 7, 7.2]], t, easeInOut);
        const [alpha] = track([
          [0, 0], [0.22, intensity * 0.55], [0.42, intensity], [0.61, 0.12], [0.74, intensity * 0.7], [1, 0],
        ], t, easeInOut);
        if (alpha <= 0.015) continue;
        const cx = x + dx;
        const cy = Math.max(8, Math.min(SKY_H - 6, y + dy));
        const rad = size * 0.65;
        ctx.globalAlpha = alpha * (dark ? 0.96 : 0.84);
        if (canDrawImg) {
          ctx.drawImage(fireflySprite, cx - rad, cy - rad, rad * 2, rad * 2);
        } else if (typeof ctx.arc === 'function') {
          ctx.fillStyle = dark ? '#ffd680' : '#a16b13';
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    function paint() {
      if (destroyed || !ctx || !width) return;
      ensureSprites();
      ctx.clearRect(0, 0, width, height || CANVAS_H);
      const canDrawImg = typeof ctx.drawImage === 'function' && mistSprite && dustSprite && rainSprite && fireflySprite;

      if (falling()) {
        paintFoliage();
      } else if (weather === 'rain') {
        paintRain(canDrawImg);
      } else if (weather === 'fireflies') {
        paintFireflies(canDrawImg);
      } else {
        // 1. Soft glowing falling snowflakes in the sky above the composer.
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          if (f.y < -4 || f.y > SKY_H + 8) continue;
          const topFade = Math.min(1, Math.max(0, (f.y + 4) / 38));
          const sideFade = Math.min(1, Math.min(f.x, width - f.x) / 22);
          const a = f.alpha * topFade * sideFade * (dark ? 0.94 : 0.62);
          if (a <= 0.015) continue;
          ctx.globalAlpha = a;
          if (canDrawImg) {
            const rad = f.r * 1.75;
            ctx.drawImage(dustSprite, f.x - rad, f.y - rad, rad * 2, rad * 2);
          } else if (typeof ctx.arc === 'function') {
            ctx.fillStyle = dark ? '#eef6ff' : '#94b8dc';
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;

        // 2. Plush, smooth organic snowdrift resting along the rounded top edge of the composer.
        if (cols > 2) {
          // Subtle distant back ridge on dark surfaces only (keeps light backgrounds crisp and ghost-free).
          if (dark && traceSmoothRidge(back, -0.9, 0.82)) {
            ctx.fillStyle = 'rgba(198,220,248,0.22)';
            ctx.fill();
          }
          // Main snowbank body with soft volumetric ambient lift instead of a hard light-mode outline.
          const span = traceSmoothRidge(heights, 0, 1);
          if (span) {
            const grad = ctx.createLinearGradient(0, SKY_H - 12, 0, SKY_H + 2);
            if (dark) {
              grad.addColorStop(0, '#ffffff');
              grad.addColorStop(0.45, '#f2f7ff');
              grad.addColorStop(0.82, '#dceaf9');
              grad.addColorStop(1, '#c4d8f0');
              ctx.shadowColor = 'rgba(180,214,255,0.24)';
              ctx.shadowBlur = 5;
              ctx.shadowOffsetX = 0;
              ctx.shadowOffsetY = -0.5;
            } else {
              grad.addColorStop(0, '#ffffff');
              grad.addColorStop(0.42, '#f4f8fe');
              grad.addColorStop(0.82, '#e2edf9');
              grad.addColorStop(1, '#d3e3f5');
              ctx.shadowColor = 'rgba(104,142,188,0.28)';
              ctx.shadowBlur = 6;
              ctx.shadowOffsetX = 0;
              ctx.shadowOffsetY = -0.5;
            }
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.shadowColor = 'transparent';

            // Delicate upper specular rim on dark surfaces; light mode relies on soft volume shadow.
            if (dark) {
              ctx.beginPath();
              ctx.moveTo(span.sx, span.sy);
              let prevX = span.sx, prevY = span.sy;
              for (let i = span.start; i <= span.end; i++) {
                const x = Math.min(width, i * STEP);
                const y = SKY_H + cornerDropAt(x) - heights[i];
                ctx.quadraticCurveTo(prevX, prevY, (prevX + x) * 0.5, (prevY + y) * 0.5);
                prevX = x;
                prevY = y;
              }
              ctx.quadraticCurveTo(prevX, prevY, span.ex, span.ey);
              ctx.lineWidth = 0.85;
              ctx.strokeStyle = 'rgba(255,255,255,0.68)';
              ctx.stroke();
            }
          }
        }
      }

      // 3. Interactive reaction particles (snow mist/dust/flakes, rain splash droplets, firefly motes).
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const progress = p.age / p.life;
        const rem = 1 - progress;
        const fadeIn = p.age < 0.06 ? p.age / 0.06 : 1;
        const bottomFade = weather === 'snow' && p.y > (height || CANVAS_H) - 22 ? Math.max(0, ((height || CANVAS_H) - p.y) / 22) : 1;
        const a = p.alpha * fadeIn * rem * rem * bottomFade;
        if (a <= 0.005) continue;
        ctx.globalAlpha = a;
        if (p.kind === 5) {
          drawFoliage(p.x,p.y,p.r,p.phase+p.age*4,0.4+0.6*Math.abs(Math.cos(p.age*5)),p.phase/6.28);
        } else if (canDrawImg) {
          const isMist = p.kind === 0;
          const sprite = p.kind === 3 ? rainSprite : p.kind === 4 ? fireflySprite : (isMist ? mistSprite : dustSprite);
          const rad = isMist ? p.r * (0.7 + 0.9 * progress) : p.kind === 4 ? p.r * (0.8 + 0.4 * progress) : p.r * (p.kind === 2 ? 2.1 : 1.9);
          ctx.drawImage(sprite, p.x - rad, p.y - rad, rad * 2, rad * 2);
        } else if (typeof ctx.arc === 'function') {
          ctx.fillStyle = p.kind === 4 ? (dark ? '#ffd680' : '#a16b13') : (dark ? '#dcecff' : '#94b8dc');
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.kind === 0 ? p.r * 0.4 : p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    function stopLoop() {
      lastPaint = null;
      if (frameId) {
        w.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    }

    function ensureLoop() {
      if (destroyed || paused || !moving || frameId) return;
      frameId = w.requestAnimationFrame(loop);
    }

    function loop(now) {
      frameId = 0;
      if (destroyed || paused || !moving) return;
      // Sample each vsync, even on skipped paints. A timeout before rAF adds
      // another refresh interval and makes fast-moving particles jump.
      const gap = opts.frameGap?.(now) ?? 16;
      // Integer millisecond clocks can deliver two 60 Hz frames in 32 ms.
      if (lastPaint !== null && now - lastPaint + 1 < gap) return ensureLoop();
      const dt = lastPaint === null ? 1/60 : Math.min(0.05, (now - lastPaint) / 1000);
      lastPaint = now;
      step(dt);
      paint();
      ensureLoop();
    }

    function update(next = {}, preWidth = 0, preRadius = 0) {
      if (destroyed) return;
      const nextMoving = next.moving !== undefined ? !!next.moving : moving;
      const nextDark = next.dark !== undefined ? !!next.dark : dark;
      const nextPaused = next.paused !== undefined ? !!next.paused : paused;
      const nextWeather = supports(next.weather) ? next.weather : weather;
      const weatherChanged = nextWeather !== weather;
      const visualChanged = nextDark !== dark || nextMoving !== moving || weatherChanged;
      moving = nextMoving;
      dark = nextDark;
      paused = nextPaused;
      if (weatherChanged) {
        weather = nextWeather;
        layoutFoliage();
        canvas.setAttribute('data-weather', weather);
        pool.length = 0;
        writeCursor = 0;
      }
      const resized = resize(false, preWidth, preRadius);
      cachedRect = null;
      cachedRectAt = 0;
      if (!moving || paused) {
        stopLoop();
        if (!moving) {
          pool.length = 0;
          writeCursor = 0;
        }
        if (resized || visualChanged) paint();
        return;
      }
      if (resized || visualChanged) paint();
      ensureLoop();
    }

    function retarget(nextHost, nextComposer, nextOpts) {
      if (destroyed || !nextHost) return;
      // Measure clean geometry BEFORE moving the canvas to avoid a forced sync reflow.
      const preW = (nextComposer?.clientWidth >= 40 ? nextComposer.clientWidth : nextHost.clientWidth) || 0;
      const preR = readCornerRadius(nextComposer || null);
      hostEl = nextHost;
      composerEl = nextComposer || null;
      const stageSibling = hostEl.querySelector?.('#codex-prism-mascot-host');
      if (canvas.parentElement !== hostEl || (stageSibling && canvas.nextSibling !== stageSibling)) {
        if (stageSibling) hostEl.insertBefore(canvas, stageSibling);
        else hostEl.append(canvas);
      }
      cachedRect = null;
      cachedRectAt = 0;
      lastPointerX = null;
      if (nextOpts) update(nextOpts, preW, preR);
      else if (resize(false, preW, preR)) paint();
    }

    function detach() {
      if (destroyed) return;
      paused = true;
      stopLoop();
      cachedRect = null;
      cachedRectAt = 0;
      lastPointerX = null;
      composerEl = null;
      hostEl = null;
      canvas.remove();
    }

    const observer = typeof w.ResizeObserver === 'function' ? new w.ResizeObserver((entries) => {
      const rw = entries?.[entries.length - 1]?.contentRect?.width || 0;
      if (resize(false, rw)) paint();
    }) : null;
    observer?.observe(canvas);

    resize(true);
    paint();
    if (moving && !paused) ensureLoop();

    return {
      canvas,
      update,
      retarget,
      detach,
      onType,
      onBurst,
      onPointer,
      // Waking from idle may run inside beforeinput. Geometry belongs to
      // resize/config updates, not the pause/resume path.
      setPaused(value) {
        if (destroyed || paused === !!value) return;
        paused = !!value;
        cachedRect = null;
        if (paused) stopLoop();
        else ensureLoop();
      },
      getStats: () => {
        let mist = 0, dust = 0;
        for (const p of pool) { if (p.kind === 0) mist++; else dust++; }
        return { weather, width, height, cols, flakes: flakes.length, drops: rainDrops.length, fireflies: fireflies.length, shed: dust, puffs: mist, particles: pool.length, moving, paused, active: !!frameId };
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        stopLoop();
        observer?.disconnect();
        pool.length = 0;
        mistSprite = dustSprite = rainSprite = fireflySprite = null;
        canvas.remove();
      },
    };
  }

  return Object.freeze({ supports, SKY_H, FALL_H, CANVAS_H, STEP, buildSnowProfile, createSnowScene });
})();
