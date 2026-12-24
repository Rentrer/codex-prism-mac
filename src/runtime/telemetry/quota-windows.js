/* Codex Prism (macOS) · GPL-3.0-only · 2026-12-24
 * Account windows are identified by duration. The host may return just one,
 * reverse their order, or omit a duration entirely. */
function quotaLabels(minutes) {
  if (minutes === 10080) return [text('周', 'Wk'), text('周额度', 'Weekly')];
  if (minutes === 300) return ['5h', text('5h窗口', '5h Win')];
  const label = !minutes ? text('额度', 'Limit') : minutes % 60 ? minutes + 'm' : minutes / 60 + 'h';
  return [label, label];
}

function quotaResetEta(diff, compact) {
  if (diff <= 60000) return text('即将刷新', 'soon');
  const mins = Math.round(diff / 60000);
  if (mins < 60) return compact ? mins + 'm' : text(mins + '分钟', mins + 'm');
  const hours = Math.floor(mins / 60);
  const days = hours >= 24;
  const major = days ? Math.floor(hours / 24) : hours;
  const minor = days ? hours % 24 : mins % 60;
  const unit = days ? 'd' : 'h', sub = days ? 'h' : 'm';
  const short = major + unit + (minor ? (compact ? '' : ' ') + minor + sub : '');
  if (compact) return short;
  const long = major + (days ? '天' : '小时') + (minor ? minor + (days ? '小时' : '分') : '');
  return text(long, short);
}

function resolveQuotaWindows(rl, compact = false, now = Date.now()) {
  if (!rl) return null;
  const windows = [];
  let nextReset = 0;
  const pending = text('待刷新', 'Pending');
  for (const raw of [rl.primary, rl.secondary]) {
    if (!Number.isFinite(raw?.remainingPercent)) continue;
    const minutes = Number.isFinite(raw.windowMinutes) && raw.windowMinutes > 0 ? raw.windowMinutes : 0;
    const [lbl, fullLbl] = quotaLabels(minutes);
    const reset = Number.isFinite(raw.resetsAt) && raw.resetsAt > 0 ? raw.resetsAt : 0;
    // A passed deadline invalidates this sample. Only the host can confirm a refill.
    const expired = reset > 0 && reset <= now;
    const rem = expired ? null : Math.max(0, Math.min(100, raw.remainingPercent));
    const warn = expired ? 0 : rem <= 15 ? 2 : rem <= 35 ? 1 : 0;
    const value = expired ? pending : Math.round(rem) + '%';
    const eta = reset > now ? quotaResetEta(reset - now, compact) : '';
    if (reset > now && (!nextReset || reset < nextReset)) nextReset = reset;
    windows.push({ minutes, lbl, fullLbl, rem, warn, value, eta, detail: eta ? value + ' · ' + eta : value });
  }
  if (!windows.length) return null;
  windows.sort((a, b) => (a.minutes || Infinity) - (b.minutes || Infinity));
  const current = windows.filter(w => w.rem !== null);
  const weekly = current.find(w => w.minutes === 10080);
  const short = current.find(w => w.minutes === 300);
  const exhausted = w => w && Math.round(w.rem) === 0;
  const warn = Math.max(...windows.map(w => w.warn));
  const pace = warn === 2 ? 'low' : warn === 1 ? 'tight' : current.length < windows.length ? 'pending' : 'ok';
  const paceLabel = exhausted(weekly) ? text('周额已耗尽', 'Weekly Depleted')
    : exhausted(short) ? text('5h 冷却中', '5h Cooldown')
    : current.some(exhausted) ? text('额度已耗尽', 'Depleted')
    : pace === 'low' ? text('额度偏低', 'Low Quota')
    : pace === 'tight' ? text('余量偏紧', 'Running Low')
    : pace === 'pending' ? pending : text('充裕', 'Healthy');
  // Smart mode normally leads with the shorter window. A depleted week
  // takes priority even when both windows are empty.
  const [first, second] = current;
  const lead = exhausted(weekly) ? weekly
    : second && second.rem <= 20 && second.rem < first.rem ? second : first || windows[0];
  return { windows, lead, warn, pace, paceLabel, nextReset };
}

// One wake-up at the next visible deadline, even if the user leaves the UI idle.
// Calling without an argument disarms the timer when the view unmounts.
function createQuotaExpiry(refresh) {
  let timer = 0, deadline = 0;
  return (at = 0) => {
    if (at === deadline) return;
    clearTimeout(timer);
    deadline = at;
    if (!at) return;
    timer = setTimeout(() => {
      timer = deadline = 0;
      refresh();
    }, Math.max(0, Math.min(at - Date.now(), 2147483647)));
  };
}
