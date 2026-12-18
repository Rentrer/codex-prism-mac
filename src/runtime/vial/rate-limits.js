/* Codex Prism · GPL-3.0-only */
function createVialLimits(model, onLiveRateLimits, refresh) {
  let liveRlSynced = false;
  function normalizeLiveWindow(raw, sampledAt = Date.now()) {
    if (!raw || typeof raw !== 'object') return null;
    const rawUsed = raw.usedPercent ?? raw.used_percent;
    const rawRem = raw.remainingPercent ?? raw.remaining_percent;
    let used = rawUsed != null && rawUsed !== '' && Number.isFinite(Number(rawUsed)) ? Number(rawUsed) : null;
    if (used === null && rawRem != null && rawRem !== '' && Number.isFinite(Number(rawRem))) used = 100 - Number(rawRem);
    if (used === null) return null;
    const usedPercent = Math.min(100, Math.max(0, Math.round(used * 10) / 10));
    const remainingPercent = Math.min(100, Math.max(0, Math.round((100 - usedPercent) * 10) / 10));
    const rawMin = raw.windowDurationMins ?? raw.windowMinutes ?? raw.window_minutes ?? raw.window_duration_mins;
    const rawSec = raw.limit_window_seconds ?? raw.limitWindowSeconds;
    const wm = rawMin != null && rawMin !== '' ? Number(rawMin) : rawSec != null && rawSec !== '' ? Number(rawSec) / 60 : NaN;
    const windowMinutes = Number.isFinite(wm) && wm >= 0 ? Math.round(wm) : 0;
    const rawReset = raw.resetsAt ?? raw.resets_at ?? raw.reset_at ?? raw.resetAt;
    const rawAfter = raw.reset_after_seconds ?? raw.resetAfterSeconds;
    let resetsAt = null;
    if (rawReset != null && rawReset !== '' && Number.isFinite(Number(rawReset)) && Number(rawReset) > 0) {
      const ra = Number(rawReset);
      resetsAt = ra < 1e12 ? Math.round(ra * 1000) : Math.round(ra);
    } else if (rawAfter != null && rawAfter !== '' && Number.isFinite(Number(rawAfter)) && Number(rawAfter) >= 0) {
      resetsAt = Math.round(sampledAt + Number(rawAfter) * 1000);
    }
    return { usedPercent, remainingPercent, windowMinutes, resetsAt };
  }

  function normalizeLiveRateLimits(container, sampledAt = Date.now()) {
    if (!container || typeof container !== 'object') return null;
    const byId = container.rateLimitsByLimitId || container.rate_limits_by_limit_id;
    let raw = container.rateLimits || container.rate_limits || container.rate_limit || null;
    if (byId && typeof byId === 'object') {
      const preferred =
        byId.codex ||
        Object.values(byId).find((v) => v && (v.primary || v.secondary || v.primary_window || v.secondary_window));
      if (preferred) raw = preferred;
    }
    if (!raw && (container.primary || container.secondary || container.primary_window || container.secondary_window)) {
      raw = container;
    }
    if (!raw || typeof raw !== 'object') return null;
    const primary = normalizeLiveWindow(raw.primary || raw.primary_window, sampledAt);
    const secondary = normalizeLiveWindow(raw.secondary || raw.secondary_window, sampledAt);
    if (!primary && !secondary) return null;
    const rawCredits =
      (raw.credits && typeof raw.credits === 'object' ? raw.credits : null) ||
      (container.credits && typeof container.credits === 'object' ? container.credits : null);
    const credits = rawCredits
      ? {
          hasCredits: Boolean(rawCredits.hasCredits ?? rawCredits.has_credits),
          unlimited: Boolean(rawCredits.unlimited),
          balance: rawCredits.balance != null ? String(rawCredits.balance) : '0',
        }
      : null;
    return {
      limitId: String(raw.limitId ?? raw.limit_id ?? 'codex'),
      limitName: raw.limitName ?? raw.limit_name ?? null,
      planType: String(raw.planType ?? raw.plan_type ?? container.planType ?? container.plan_type ?? ''),
      primary,
      secondary,
      credits,
      sampledAt: Number.isFinite(sampledAt) ? sampledAt : Date.now(),
    };
  }

  function pickFresherRateLimits(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    const ta = Number.isFinite(a.sampledAt) ? a.sampledAt : 0;
    const tb = Number.isFinite(b.sampledAt) ? b.sampledAt : 0;
    return ta >= tb ? a : b;
  }

  function sameRateLimits(a, b) {
    if (!a || !b) return false;
    const sameWin = (x, y) =>
      (!x && !y) ||
      (x && y && x.usedPercent === y.usedPercent && x.windowMinutes === y.windowMinutes && x.resetsAt === y.resetsAt);
    return (
      a.sampledAt === b.sampledAt &&
      a.planType === b.planType &&
      sameWin(a.primary, b.primary) &&
      sameWin(a.secondary, b.secondary) &&
      (a.credits?.balance ?? null) === (b.credits?.balance ?? null) &&
      Boolean(a.credits?.unlimited) === Boolean(b.credits?.unlimited)
    );
  }

  function ingestLiveRateLimits(container, sampledAt = Date.now()) {
    const ts = Number.isFinite(sampledAt) && sampledAt > 0 ? Math.round(sampledAt) : Date.now();
    const parsed = normalizeLiveRateLimits(container, ts);
    if (!parsed) return false;
    // Do not let an auxiliary/non-codex single-window bucket erase an existing primary codex bucket.
    if (model.liveRateLimits?.limitId === 'codex' && parsed.limitId !== 'codex' && !parsed.secondary && model.liveRateLimits.secondary) {
      return false;
    }
    const next = pickFresherRateLimits(parsed, model.liveRateLimits);
    if (sameRateLimits(next, model.liveRateLimits) && liveRlSynced) return false;
    model.liveRateLimits = next;
    liveRlSynced = true;
    try {
      onLiveRateLimits?.(model.liveRateLimits);
    } catch {}
    if (config.enabled && config.contextVial) refresh();
    return true;
  }

  return { ingestLiveRateLimits, pickFresherRateLimits };
}
