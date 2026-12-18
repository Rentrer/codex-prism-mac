/* Codex Prism · GPL-3.0-only · 2026-12-14
 * Winter snow scene above the composer: smooth organic snowdrift hugging the
 * rounded input edge, soft glowing snowfall, and Obsidian Prism's 3-layer
 * powdery mist/dust/flake snow-shedding FX (adapted from RMvdesi/obsidian-prism). */
const snowSceneCore = (() => {
  const SKY_H = 132;
  const FALL_H = 92;
  const CANVAS_H = SKY_H + FALL_H;
  const STEP = 3;
  const MAX_HEIGHT = 13;
  const MAX_EXTRA = 2.5;
  const MAX_PARTICLES = 128;
  const FRAME_GAP_MS = 22;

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
    const canvas = d.createElement('canvas');
    canvas.id = 'codex-prism-snow-scene';
    canvas.className = 'cp-snow-scene';
    canvas.setAttribute('aria-hidden', 'true');
    const stageSibling = host.querySelector?.('#codex-prism-mascot-host');
    if (stageSibling) host.insertBefore(canvas, stageSibling);
    else host.append(canvas);

    const ctx = canvas.getContext('2d', { alpha: true });
    let width = 0, dpr = 1, cols = 0, radius = 18;
    let base = new Float32Array(0);
    let back = new Float32Array(0);
    let heights = new Float32Array(0);
    let flakes = [];
    const pool = [];
    let writeCursor = 0;
    let spriteTheme = '', mistSprite = null, dustSprite = null;
    let moving = opts.moving !== false;
    let dark = opts.dark !== false;
    let paused = !!opts.paused;
    let frameId = 0, loopTimer = 0, lastPaint = 0, simTime = 0, lastBrush = 0, lastPointerX = null;
    let destroyed = false;

    function ensureSprites() {
      const key = dark ? 'dark' : 'light';
      if (spriteTheme === key && mistSprite && dustSprite) return;
      spriteTheme = key;
      mistSprite = bakeRadialSprite(d, 32, dark
        ? [[0, 'rgba(238,246,255,0.92)'], [0.28, 'rgba(220,236,255,0.58)'], [0.58, 'rgba(206,228,252,0.20)'], [0.82, 'rgba(196,222,250,0.05)'], [1, 'rgba(196,222,250,0)']]
        : [[0, 'rgba(164,196,228,0.72)'], [0.28, 'rgba(178,206,234,0.46)'], [0.58, 'rgba(192,216,240,0.16)'], [0.82, 'rgba(202,222,244,0.04)'], [1, 'rgba(202,222,244,0)']]);
      dustSprite = bakeRadialSprite(d, 12, dark
        ? [[0, 'rgba(255,255,255,0.98)'], [0.42, 'rgba(226,240,255,0.44)'], [1, 'rgba(220,236,255,0)']]
        : [[0, 'rgba(156,188,220,0.82)'], [0.42, 'rgba(176,204,232,0.34)'], [1, 'rgba(186,212,236,0)']]);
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

    function readCornerRadius() {
      try {
        const raw = composer ? w.getComputedStyle?.(composer)?.borderTopLeftRadius : '';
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

    function resize(force = false) {
      if (destroyed || !ctx) return false;
      // The upper project rail can resize independently of the editor.
      const nextW = canvas.clientWidth;
      if (nextW < 40) return false;
      const nextDpr = 1;
      const nextRadius = readCornerRadius();
      if (!force && nextW === width && nextDpr === dpr && Math.abs(nextRadius - radius) < 0.5) return false;
      width = nextW;
      dpr = nextDpr;
      radius = nextRadius;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(CANVAS_H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(2, Math.floor(width / STEP) + 1);
      base = buildSnowProfile(cols, radius, STEP, 2.3);
      back = buildSnowProfile(cols, radius, STEP, 5.1);
      heights = new Float32Array(base);
      const target = flakeCount(width);
      flakes = Array.from({ length: target }, () => makeFlake(true));
      return true;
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

    function onType(localX, strong = false) {
      if (destroyed || !moving || paused || !width) return;
      const pad = Math.max(16, radius);
      const x = Number.isFinite(localX) ? Math.max(pad, Math.min(width - pad, localX))
        : pad + Math.random() * Math.max(12, width - pad * 2);
      dent(x, strong ? 1.8 : 1.0, strong ? 6 : 4);
      emitShed(x, strong ? 7 : 4, strong ? 11 : 7, strong ? 3 : 1, strong ? 1.15 : 0.9, strong ? -12 : -4, 0);
      ensureLoop();
    }

    function onBurst() {
      if (destroyed || !moving || paused || !width) return;
      const pad = Math.max(20, radius + 6);
      const usable = Math.max(20, width - pad * 2);
      const stops = 7;
      for (let i = 0; i < stops; i++) {
        const x = pad + (usable * (i + 0.5)) / stops + (Math.random() - 0.5) * 20;
        dent(x, 1.35, 5);
        emitShed(x, 3, 5, 1, 1.1, -18, (Math.random() - 0.5) * 22);
      }
      ensureLoop();
    }

    function onPointer(clientX, clientY) {
      if (destroyed || !moving || paused || !width) return;
      const now = performance.now();
      if (now - lastBrush < 45) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const ly = clientY - rect.top;
      if (ly < SKY_H - 24 || ly > SKY_H + 10) {
        lastPointerX = null;
        return;
      }
      const lx = clientX - rect.left;
      if (lx < radius * 0.3 || lx > width - radius * 0.3) return;
      const dx = lastPointerX === null ? 0 : lx - lastPointerX;
      lastPointerX = lx;
      if (Math.abs(dx) < 3) return;
      lastBrush = now;
      dent(lx, 0.8, 4);
      emitShed(lx, 2, 4, 1, 0.85, -10, Math.max(-40, Math.min(40, dx * 1.6)));
      ensureLoop();
    }

    function step(dt) {
      simTime += dt;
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
        if (p.y > CANVAS_H + 24 || p.x < -32 || p.x > width + 32) continue;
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

    function paint() {
      if (destroyed || !ctx || !width) return;
      ensureSprites();
      ctx.clearRect(0, 0, width, CANVAS_H);
      const canDrawImg = typeof ctx.drawImage === 'function' && mistSprite && dustSprite;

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

      // 3. Obsidian Prism 3-layer powdery snow-shedding FX (mist + dust + flakes).
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const progress = p.age / p.life;
        const rem = 1 - progress;
        const fadeIn = p.age < 0.06 ? p.age / 0.06 : 1;
        const bottomFade = p.y > CANVAS_H - 22 ? Math.max(0, (CANVAS_H - p.y) / 22) : 1;
        const a = p.alpha * fadeIn * rem * rem * bottomFade;
        if (a <= 0.005) continue;
        ctx.globalAlpha = a;
        if (canDrawImg) {
          const isMist = p.kind === 0;
          const rad = isMist ? p.r * (0.7 + 0.9 * progress) : p.r * (p.kind === 2 ? 2.1 : 1.9);
          ctx.drawImage(isMist ? mistSprite : dustSprite, p.x - rad, p.y - rad, rad * 2, rad * 2);
        } else if (typeof ctx.arc === 'function') {
          ctx.fillStyle = dark ? '#dcecff' : '#94b8dc';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.kind === 0 ? p.r * 0.4 : p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    function stopLoop() {
      if (loopTimer) {
        w.clearTimeout?.(loopTimer);
        loopTimer = 0;
      }
      if (frameId) {
        w.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    }

    function scheduleNext(delayMs) {
      if (destroyed || paused || !moving || frameId || loopTimer) return;
      if (delayMs > 12 && typeof w.setTimeout === 'function') {
        loopTimer = w.setTimeout(() => {
          loopTimer = 0;
          if (!destroyed && !paused && moving && !frameId) {
            frameId = w.requestAnimationFrame(loop);
          }
        }, delayMs);
        return;
      }
      frameId = w.requestAnimationFrame(loop);
    }

    function loop(now) {
      frameId = 0;
      if (destroyed || paused || !moving) return;
      const targetGap = pool.length > 0 ? Math.max(FRAME_GAP_MS, 33) : 55;
      if (lastPaint && now - lastPaint < targetGap - 2) {
        scheduleNext(Math.ceil(targetGap - (now - lastPaint)));
        return;
      }
      const dt = lastPaint ? Math.min(0.08, Math.max(0.004, (now - lastPaint) / 1000)) : 0.033;
      lastPaint = now;
      step(dt);
      paint();
      scheduleNext(pool.length > 0 ? Math.max(FRAME_GAP_MS, 33) : 55);
    }

    function ensureLoop() {
      if (destroyed || paused || !moving || frameId || loopTimer) return;
      lastPaint = 0;
      frameId = w.requestAnimationFrame(loop);
    }

    function update(next = {}) {
      if (destroyed) return;
      const nextMoving = next.moving !== undefined ? !!next.moving : moving;
      const nextDark = next.dark !== undefined ? !!next.dark : dark;
      const nextPaused = next.paused !== undefined ? !!next.paused : paused;
      const visualChanged = nextDark !== dark || nextMoving !== moving;
      moving = nextMoving;
      dark = nextDark;
      paused = nextPaused;
      const resized = resize();
      if (!moving || paused) {
        stopLoop();
        if (!moving) {
          pool.length = 0;
          writeCursor = 0;
        }
        if (resized || visualChanged || !lastPaint) paint();
        return;
      }
      if (resized || visualChanged) paint();
      ensureLoop();
    }

    const observer = typeof w.ResizeObserver === 'function' ? new w.ResizeObserver(() => {
      if (resize()) paint();
    }) : null;
    observer?.observe(canvas);

    resize(true);
    paint();
    if (moving && !paused) ensureLoop();

    return {
      canvas,
      update,
      onType,
      onBurst,
      onPointer,
      setPaused(value) { update({ paused: !!value }); },
      getStats: () => {
        let mist = 0, dust = 0;
        for (const p of pool) { if (p.kind === 0) mist++; else dust++; }
        return { width, cols, flakes: flakes.length, shed: dust, puffs: mist, particles: pool.length, moving, paused, active: !!(frameId || loopTimer) };
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        stopLoop();
        observer?.disconnect();
        pool.length = 0;
        mistSprite = dustSprite = null;
        canvas.remove();
      },
    };
  }

  return Object.freeze({ SKY_H, FALL_H, CANVAS_H, STEP, buildSnowProfile, createSnowScene });
})();
