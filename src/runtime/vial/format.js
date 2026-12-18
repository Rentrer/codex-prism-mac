/* Codex Prism · GPL-3.0-only */
function createVialFormatters() {
  function normKey(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function formatTok(n, upper = false) {
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 10e6 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
    if (n >= 1e3) {
      const num = (n / 1e3).toFixed(n >= 100e3 ? 0 : 1).replace(/\.0$/, '');
      return num + (upper ? 'K' : 'k');
    }
    return String(Math.round(n));
  }

  function formatTokPrecise(n) {
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(Math.round(n));
  }

  function formatSec(s) {
    if (!Number.isFinite(s) || s < 0) return '—';
    return s < 10 ? s.toFixed(2) + 's' : s.toFixed(1) + 's';
  }

  function formatTps(r) {
    if (!Number.isFinite(r) || r <= 0) return '—';
    return r.toFixed(1) + ' tok/s';
  }

  function formatResetCompact(ms) {
    if (!Number.isFinite(ms)) return '';
    const diff = ms - Date.now();
    if (diff <= -60_000) return text('已重置', 'reset');
    if (diff <= 60_000) return text('即将刷新', 'soon');
    const mins = Math.round(diff / 60_000);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    if (hrs < 24) return remM ? `${hrs}h${remM}m` : `${hrs}h`;
    const days = Math.floor(hrs / 24);
    const remH = hrs % 24;
    return remH ? `${days}d${remH}h` : `${days}d`;
  }

  function formatWindowLabel(minutes, fallbackIdx) {
    if (minutes >= 9000) return text('周额度', 'Weekly');
    if (minutes >= 240 && minutes <= 360) return text('5h窗口', '5h Win');
    if (minutes >= 60) return `${Math.round(minutes / 60)}h`;
    return fallbackIdx === 1 ? text('周额度', 'Weekly') : text('5h窗口', '5h Win');
  }

  function formatEffortLabel(raw) {
    const k = String(raw || '').trim().toLowerCase();
    const map = {
      low: text('低', 'Low'),
      medium: text('中', 'Med'),
      high: text('高', 'High'),
      xhigh: text('超高', 'XHigh'),
      'extra high': text('超高', 'XHigh'),
      max: 'Max',
      ultra: 'Ultra',
      persistent: text('持久', 'Persistent'),
    };
    return map[k] || raw || '';
  }

  function parseTokenCount(raw) {
    if (!raw) return null;
    const m = String(raw).trim().match(/^(\d+(?:[.,]\d+)?)\s*([kKmM])?$/);
    if (!m) return null;
    const unit = (m[2] || '').toLowerCase();
    const num = unit ? Number(m[1].replace(',', '.')) : Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(num)) return null;
    return Math.round(num * (unit === 'm' ? 1e6 : unit === 'k' ? 1e3 : 1));
  }

  function parseTooltipTokens(tipEl) {
    const raw = tipEl?.textContent || '';
    if (!raw) return null;
    const zh = raw.match(/已用\s*(\d+(?:[.,]\d+)?\s*[kKmM]?)\s*[，,\/]\s*共\s*(\d+(?:[.,]\d+)?\s*[kKmM]?)/);
    if (zh) {
      const used = parseTokenCount(zh[1]);
      const max = parseTokenCount(zh[2]);
      if (used !== null && max > 0) return { used, max };
    }
    const pair = raw.match(/(\d+(?:[.,]\d+)?\s*[kKmM]?)\s*(?:\/|of|out of)\s*(\d+(?:[.,]\d+)?\s*[kKmM]?)(?:\s*tokens?)?/i);
    if (pair) {
      const used = parseTokenCount(pair[1]);
      const max = parseTokenCount(pair[2]);
      if (used !== null && max > 0 && max >= 1000) return { used, max };
    }
    return null;
  }

  return { normKey, formatTok, formatTokPrecise, formatSec, formatTps, formatResetCompact,
    formatWindowLabel, formatEffortLabel, parseTooltipTokens };
}
