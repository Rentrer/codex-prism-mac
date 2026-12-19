/* Codex Prism · GPL-3.0-only */
function createIslandView(task, view, drawer, {
  clocks, activeScope, resolveKind, animateIsland, elapsedSince, finishedElapsed, syncClockFromLive,
  scheduleReturnCleanup, onDrop, LONG_TASK_MS,
}) {
  let bar, clockTimer, placed = false, stamp = '';
  const interaction = bindTaskInteraction(task, view, drawer, {
    watchModel, renderDetails, dropIsland, scheduleFade, scheduleReturnCleanup,
  });
  const size = new ResizeObserver(position);
  listen(win, 'resize', position);

  function fmtTok(n) {
    const v = Number(n) || 0;
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(Math.round(v));
  }

  function fmtInt(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function fmtElapsed(ms) {
    const secs = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
      : m + ':' + String(s).padStart(2, '0');
  }

  function readModelLabel(target) {
    if (!target?.querySelector) return '';
    const effortBtn = target.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"]');
    const effort = effortBtn?.getAttribute?.('data-selected-reasoning-effort') ||
      effortBtn?.querySelector?.('[data-reasoning-effort]')?.textContent?.trim() || '';
    const label = target.querySelector('[data-model-selection-label],[data-selected-model]');
    let model = label?.getAttribute?.('data-selected-model') || label?.textContent?.trim() || '';
    if (!model && effortBtn?.parentElement) {
      const sib = [...effortBtn.parentElement.querySelectorAll('button')].find(
        (b) => b !== effortBtn && b.textContent?.trim() && /gpt|codex|o[134]|astra|sol|terra|luna/i.test(b.textContent)
      );
      if (sib) model = sib.textContent.trim();
    }
    return model ? (effort ? `${model} · ${effort}` : model) : '';
  }

  const modelControls = '[data-model-selection-label],[data-selected-model],[data-selected-reasoning-effort],[data-composer-navigation-target="reasoning"],[data-reasoning-effort]';
  function refreshModel() {
    if (view.ui && !doc.hidden) write(view.ui.model, text('模型：', 'Model: ') + (readModelLabel(view.box) || 'Codex'));
  }
  // Only watch the open drawer's composer. Ignore typing and unrelated UI changes.
  const modelObserver = typeof MutationObserver === 'undefined' ? null : new MutationObserver(changes => {
    for (const change of changes) {
      const parent = change.target.nodeType === 1 ? change.target : change.target.parentElement;
      if (change.type === 'attributes' || parent?.closest(modelControls) ||
          [...change.addedNodes, ...change.removedNodes].some(n=>n.matches?.(modelControls) || n.querySelector?.(modelControls))) {
        refreshModel();
        break;
      }
    }
  });
  function watchModel() {
    modelObserver?.disconnect();
    if (!drawer.expanded || !view.box) return;
    refreshModel();
    modelObserver?.observe(view.box, {subtree:true,childList:true,characterData:true,
      attributeFilter:['data-selected-model','data-selected-reasoning-effort','data-model-selection-label','data-reasoning-effort']});
  }

  // Always center to the active main pane directly below the titlebar.
  // Top-anchored (translateX(-50%)) so hover-expanding grows smoothly downward.
  function position() {
    if (!view.chip || !view.pane?.isConnected) return;
    const r = view.pane.getBoundingClientRect();
    const top = bar?.isConnected ? bar.getBoundingClientRect() : null;
    const x = r.left + r.width / 2;
    const y = (top?.width && top.height >= 24) ? top.bottom + 12 : r.top + 12;
    const maxIslandW = Math.max(120, Math.min(416, Math.round(r.width - 24)));
    view.chip.style.left = Math.round(x) + 'px';
    view.chip.style.top = Math.round(y) + 'px';
    view.chip.style.maxWidth = maxIslandW + 'px';
    const bottom = Math.min(win.innerHeight || r.bottom, r.bottom ?? r.top + r.height);
    const room = Math.floor(bottom - y);
    const limit = Math.min(280, Math.max(166, Math.floor(room * .45)));
    view.ui.inner.style.maxHeight = Math.max(0, Math.min(limit, room - 42)) + 'px';
    setAttr(view.chip, 'data-tiny', r.width < 282 ? '' : null);
    setAttr(view.chip, 'data-compact', r.width < 360 ? '' : null);
  }

  function scrollToLatest() {
    if (!view.pane?.isConnected) return;
    const candidates = [
      view.pane.querySelector?.('[data-thread-scroll-container],[data-autoscroll-viewport]'),
      ...[...(view.pane.querySelectorAll?.('[role="main"], .overflow-y-auto, [style*="overflow"]') || [])],
      view.pane,
    ].filter(Boolean);
    for (const elNode of candidates) {
      if (elNode.scrollHeight > elNode.clientHeight + 24) {
        try { elNode.scrollTo({ top: elNode.scrollHeight, behavior: moving() ? 'smooth' : 'auto' }); }
        catch { elNode.scrollTop = elNode.scrollHeight; }
        return;
      }
    }
  }

  function dropIsland() {
    modelObserver?.disconnect();
    clearTimeout(clockTimer); clockTimer = 0;
    clearTimeout(view.expiry); view.expiry = 0;
    interaction.reset();
    onDrop();
    view.enter?.cancel(); view.enter = null; size.disconnect();
    view.chip?.remove();
    view.chip = bar = view.clock = view.ui = null;
    stamp = ''; placed = false; view.fading = false;
  }

  function tick() {
    clearTimeout(clockTimer); clockTimer = 0;
    if (!view.clock) return;
    if (!task.demo && task.live.phase === 'working') syncClockFromLive(false);
    const elapsed = elapsedSince(task.started);
    write(view.clock, fmtElapsed(elapsed));
    if (!doc.hidden) {
      clockTimer = setTimeout(tick, Math.ceil(1000 - (elapsed % 1000)));
    }
  }

  function scheduleFade(phase, customMs = 0) {
    clearTimeout(view.expiry); view.expiry = 0;
    if (!animateIsland() || drawer.hovered || drawer.expanded) return;
    const delay = customMs || (phase === 'stopped' ? 810 : 2200);
    view.expiry = setTimeout(() => {
      if (view.chip && !drawer.hovered && !drawer.expanded) {
        view.fading = true;
        view.enter = view.chip.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-3px) scale(.96)' }], { duration: 180, fill: 'forwards' });
      }
    }, delay);
  }

  function mountIsland() {
    const label = el('span', 'cp-status-title');
    label.setAttribute('role', 'status');
    const orbit = el('span', 'cp-status-orbit', el('i'));
    const mark = el('span', 'cp-ti-mark');
    const check = el('span', 'cp-ti-check', icon('check', 14));
    const glyph = el('span', 'cp-status-glyph', orbit, mark, check);
    glyph.setAttribute('aria-hidden', 'true');
    const steps = el('span', 'cp-status-steps');
    const files = el('span', 'cp-status-files');
    const passed = el('span', 'cp-pass');
    const failed = el('span', 'cp-fail');
    const speed = el('span', 'cp-status-tps');
    const meta = el('span', 'cp-status-meta', steps, files, passed, speed);
    view.clock = el('span', 'cp-status-clock');
    const pin = el('span', 'cp-ti-pin', icon('pin', 13));
    const row = el('button', 'cp-ti-row', glyph, label, failed, meta, view.clock, pin);
    row.type = 'button';
    row.setAttribute('aria-controls', 'cp-ti-drawer');

    const ns = 'http://www.w3.org/2000/svg';
    const wave = doc.createElementNS(ns, 'svg');
    wave.setAttribute('viewBox', '0 0 48 14');
    wave.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(ns, 'path');
    wave.append(path);
    const stats = el('div', 'cp-ti-stats');
    const captions = [];
    const stat = (zh, en, extra) => {
      const value = el('span', 'cp-ti-stat-val', '—');
      const caption = el('span');
      captions.push({caption, zh, en});
      const name = el('span', 'cp-ti-stat-lbl', caption, extra);
      stats.append(el('div', 'cp-ti-stat', name, value));
      return value;
    };
    const output = stat('本轮输出', 'Output');
    const rate = stat('速率', 'Speed', wave);
    const cache = stat('缓存命中', 'Cache');
    const changes = stat('改动 / 测试', 'Changes');
    const calls = stat('工具调用', 'Tool calls');
    const context = stat('上下文', 'Context');
    const fill = el('div', 'cp-ti-fill');
    const progress = el('div', 'cp-ti-progress', fill);
    progress.setAttribute('role', 'progressbar');
    const fraction = el('span', 'cp-ti-fraction');
    const planRow = el('div', 'cp-ti-plan', progress, fraction);
    const model = el('span', 'cp-ti-model');
    const background = el('span', 'cp-ti-background');
    const jump = el('button', 'cp-ti-scroll-btn');
    jump.type = 'button';
    jump.addEventListener('click', ev => { ev.stopPropagation(); scrollToLatest(); });
    const inner = el('div', 'cp-ti-detail-inner', planRow, stats, el('div', 'cp-ti-foot', model, background, jump));
    const drawer = el('div', 'cp-ti-detail', inner);
    drawer.id = 'cp-ti-drawer';
    view.ui = { row, label, orbit, mark, check, steps, files, passed, failed, speed, drawer, inner, captions, jump,
      output, rate, cache, changes, calls, context, path, planRow, progress, fill, fraction, model, background };
    view.chip = el('div', 'cp-task-island', row, drawer);
    view.chip.id = 'codex-prism-task-island';
    interaction.bindRow(row);
    doc.body.append(view.chip);
    bar = [...doc.querySelectorAll('[data-app-shell-titlebar]')].find(n => n.offsetWidth);
    size.observe(view.pane);
    if (bar) size.observe(bar);
    position();
  }

  function write(node, value, smooth = false) {
    if (node.textContent === value) return;
    // Keep the text node stable. Replacing it wakes subtree childList
    // observers in the host on every clock tick and streaming update.
    const child = node.firstChild;
    if (child?.nodeType === 3 && child === node.lastChild && value !== '') child.data = value;
    else node.textContent = value;
    if (smooth) for (const animation of node.getAnimations?.() || []) animation.cancel();
    if (smooth && drawer.expanded && animateIsland() && value !== '—') {
      node.animate([{ opacity: .62, transform: 'translateY(1px)' }, { opacity: 1, transform: 'none' }],
        { duration: 145, easing: 'ease-out' });
    }
  }

  function renderDetails() {
    const { state, kind, plan, calls, context, data, speed } = view.ui.details;
    const others = task.demo ? 0 : clocks.otherTasks(task.stream?.thread.scope || activeScope());
    write(view.ui.background, others ? text('另有 ' + others + ' 个任务', '+' + others + ' running') : '');
    const cache = data?.cacheHitRate ?? data?.avgCacheRate;
    const samples = animateIsland() ? task.stream?.samples : null;
    const detailKey = [kind, state.files, state.test, plan?.done, plan?.total, calls, context, data?.turnOut,
      speed, cache, samples, text('zh','en')].join(':');
    if (view.ui.detailKey === detailKey) return;
    view.ui.detailKey = detailKey;
    const fraction = plan ? plan.done + '/' + plan.total : '';
    if (view.ui.planRow.hidden !== !plan) view.ui.planRow.hidden = !plan;
    if (plan) {
      write(view.ui.fraction, fraction);
      setAttr(view.ui.progress, 'aria-valuenow', plan.done);
      setAttr(view.ui.progress, 'aria-valuemax', plan.total);
      view.ui.fill.style.transform = 'scaleX(' + plan.done / plan.total + ')';
    }
    const parts = [];
    if (state.files > 0) parts.push(fmtInt(state.files) + text(' 文件', state.files === 1 ? ' file' : ' files'));
    if (state.test === 'passed') parts.push(text('通过', 'Passed'));
    else if (state.test === 'failed') parts.push(text('失败', 'Failed'));
    else if (kind === 'testing') parts.push(text('测试中', 'Testing'));
    write(view.ui.changes, parts.join(' · ') || '—');
    write(view.ui.calls, calls == null ? '—' : fmtInt(calls), true);
    write(view.ui.context, context == null ? '—' : context + '%', true);
    write(view.ui.output, data?.turnOut > 0 ? '+' + fmtInt(data.turnOut) + ' tok' : '—');
    write(view.ui.rate, speed || '—');
    write(view.ui.cache, cache == null ? '—' : (cache * 100).toFixed(1) + '%', true);
    if (samples?.length > 1) {
      const peak = Math.max(1, ...samples);
      const line = samples.map((v, i) => (i ? 'L' : 'M') + (i * 48 / (samples.length - 1)).toFixed(1) +
        ' ' + (13 - 12 * v / peak).toFixed(1)).join(' ');
      setAttr(view.ui.path, 'd', line);
    } else setAttr(view.ui.path, 'd', null);
  }

  function updateIsland(state, opts = null) {
    const activeReturn = opts?.returnHold && task.pendingReturn;
    if (view.chip && config.taskIsland && !doc.hidden && state.phase === 'idle' && !activeReturn && (drawer.pinned || drawer.expanded)) {
      translateDrawer();
      return;
    }
    if (!config.taskIsland || !view.pane || doc.hidden || (state.phase === 'idle' && !activeReturn)) {
      if (view.chip) dropIsland();
      return;
    }
    const effective = activeReturn ? task.pendingReturn.state : state;
    const { phase, files, test } = effective;
    const running = phase === 'working';
    const kind = resolveKind(effective);
    if (!view.chip) mountIsland();
    if (running && !clockTimer) tick();
    const stream = task.demo ? null : task.stream;
    const data = stream?.metrics;
    const plan = stream?.plan;
    const calls = task.demo ? null : task.telemetryProgress.calls;
    const context = task.demo ? null : data?.context ?? task.telemetryProgress.context;
    const speed = running && kind !== 'approval' && data?.speed > 0
      ? (data.speed >= 10000 ? fmtTok(data.speed) : data.speed.toFixed(1)) + ' tok/s' : '';
    const animated = animateIsland();
    // Keep just the latest inputs. Opening flushes them before the drawer transition starts.
    view.ui.details = { state: effective, kind, plan, calls, context, data, speed };
    if (drawer.expanded) renderDetails();
    const key = [kind, files, test, calls, plan?.done, plan?.total, speed, kind === 'done' && data?.turnOut,
      !!task.demo, +task.returnPulse, config.language, de.lang, animated].join(':');
    if (key === stamp) return;
    translateDrawer();

    const names = {
      working: text('处理中', 'Working'),
      thinking: text('思考中', 'Thinking'),
      generating: text('生成中', 'Generating'),
      searching: text('正在搜索', 'Searching'),
      reading: text('正在阅读', 'Reading'),
      editing: text('正在编辑', 'Editing'),
      running: text('运行命令', 'Running'),
      testing: text('正在测试', 'Testing'),
      approval: text('等待确认', 'Needs input'),
      done: text('回复完成', 'Reply ready'),
      error: text('任务出错', 'Task error'),
      stopped: text('已停止', 'Stopped'),
    };

    const prior = view.chip.dataset.phase;
    stamp = key;
    if (!animated) {
      for (const animation of view.chip.getAnimations?.({subtree:true}) || []) animation.cancel();
    }
    if (running && view.fading) { view.enter?.cancel(); view.fading = false; }
    setAttr(view.chip, 'data-still', animated ? null : '');
    setAttr(view.chip, 'data-morph', animated ? '1' : null);
    setAttr(view.chip, 'data-return-pulse', task.returnPulse ? '1' : null);
    write(view.ui.label, (task.demo ? text('预览 · ', 'Preview · ') : '') + (names[kind] || names.working));
    if (prior !== kind) {
      view.chip.dataset.phase = kind;
      view.ui.orbit.hidden = !running || kind === 'approval';
      view.ui.check.hidden = kind !== 'done';
      write(view.ui.mark, kind === 'stopped' ? '■' : ['approval','error'].includes(kind) ? '!' : '');
      if (kind === 'approval' && animated) view.ui.mark.animate([{opacity:.55},{opacity:1}],{duration:180});
      if (animated && prior) view.ui.label.animate([{opacity:.45, transform:'translateY(2px)'}, {opacity:1, transform:'none'}],
        {duration:160, easing:'ease-out'});
    }
    const progress = plan ? plan.done + '/' + plan.total + text(' 步', ' steps')
      : calls > 0 ? calls + text(' 次调用', calls === 1 ? ' call' : ' calls') : '';
    write(view.ui.steps, progress);
    setAttr(view.ui.steps, 'data-fraction', plan ? plan.done + '/' + plan.total : null);
    write(view.ui.files, files > 0 ? files + text(' 个文件', files === 1 ? ' file' : ' files') : '');
    write(view.ui.passed, test === 'passed' ? text('测试通过', 'Tests passed') : '');
    write(view.ui.failed, test === 'failed' ? text('测试失败', 'Tests failed') : '');
    write(view.ui.speed, test === 'failed' || test === 'passed' ? '' : speed ||
      (kind === 'done' && data?.turnOut > 0 ? '+' + fmtTok(data.turnOut) + ' tok' : ''));
    setAttr(view.chip, 'data-plan', plan ? '' : null);

    if (animated && !placed) {
      view.enter?.cancel();
      view.enter = view.chip.animate(
        [{ transform: 'translateY(-6px) scale(.9)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }],
        { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }
    placed = true;

    clearTimeout(view.expiry); view.expiry = 0;
    if (!running) {
      clearTimeout(clockTimer); clockTimer = 0;
      const elapsedMs = activeReturn ? task.pendingReturn.durationMs : finishedElapsed();
      write(view.clock, fmtElapsed(elapsedMs));
      const isLongDone = (phase === 'done' || phase === 'error') && elapsedMs >= LONG_TASK_MS;
      if (isLongDone) {
        setAttr(view.chip, 'data-return-pulse', '1');
      }
      scheduleFade(phase, activeReturn || isLongDone ? 4200 : 0);
    }
  }

  function translateDrawer() {
    const language = text('zh','en');
    if (view.ui.language === language) return;
    view.ui.language = language;
    if (drawer.expanded) refreshModel();
    for (const {caption,zh,en} of view.ui.captions) write(caption,text(zh,en));
    write(view.ui.jump,text('跳到最新 ↓','Latest ↓'));
    setAttr(view.ui.progress,'aria-label',text('任务计划','Task plan'));
    view.ui.row.title = drawer.pinned ? text('取消固定','Unpin') : text('点击固定详情','Pin details');
  }

  function rebind(previousPane) {
    if (view.chip && previousPane !== view.pane) {
      if (previousPane) size.unobserve(previousPane);
      size.observe(view.pane);
    }
    stamp = '';
    position();
    if (drawer.expanded) watchModel();
  }

  function refreshClock() {
    if (view.clock) write(view.clock, fmtElapsed(elapsedSince(task.started)));
  }
  return { dropIsland, updateIsland, tick, refreshClock, rebind };
}
