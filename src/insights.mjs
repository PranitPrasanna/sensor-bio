// Turn raw readings into personal, comparable numbers: daily summaries, 7-day baselines, today vs usual,
// sleep debt, data coverage, and a transparent stress estimate. Pure functions; safe in Node and the browser.
import { readingDay, dayAt, shiftDay } from './availability.mjs';
const DAY = 864e5;
export const MIN_BASELINE_DAYS = 3;
// Share of a typical waking day (07:00–22:00) that has passed, for fair "so far today" comparisons.
export const dayElapsed = (now, timeZone) => {
  const d = new Date(now);
  let h = d.getHours() + d.getMinutes() / 60;
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d);
    h = Number(parts.find(p => p.type === 'hour').value) + Number(parts.find(p => p.type === 'minute').value) / 60;
  }
  return clamp((h - 7) / 15, 0, 1);
};

const median = xs => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const mean = xs => { const a = xs.filter(Number.isFinite); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
const pct = (xs, p) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
const round = (v, d = 0) => v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const localDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** One summary per local day. Daily totals (sleep, steps, recovery) come from the day's summary reading; vitals from continuous samples. */
export function dailySummaries(readings, { timeZone } = {}) {
  const days = new Map(), get = d => days.get(d) || days.set(d, { date: d, hr: [], restHr: [], hrv: [], spo2: [], hours: new Set(), sleepHours: null, steps: null, recovery: null, nightHrv: null, nightRestHr: null, nightSpo2: null, reportedStress: null }).get(d);
  for (const r of readings || []) {
    const t = Date.parse(r.recordedAt); if (!Number.isFinite(t)) continue;
    const d = get(/^day:\d{4}-\d{2}-\d{2}$/.test(r.eventId || '') ? readingDay(r) : timeZone ? dayAt(t, timeZone) : localDay(t));
    if (r.eventId?.startsWith('day:')) {
      if (r.stress != null) d.reportedStress = r.stress;
      if (r.sleepHours != null) d.sleepHours = r.sleepHours;
      if (r.steps != null) d.steps = r.steps;
      if (r.fatigue != null) d.recovery = 100 - r.fatigue;
      if (r.hrv != null) d.nightHrv = r.hrv;
      if (r.spo2 != null) d.nightSpo2 = r.spo2;
      if (r.heartRate != null) d.nightRestHr = r.heartRate; // overnight resting heart rate from the sleep summary
      continue;
    }
    d.hours.add(new Date(t).getHours());
    if (r.heartRate != null) { d.hr.push(r.heartRate); if (r.context !== 'active') d.restHr.push(r.heartRate); }
    if (r.hrv != null) d.hrv.push(r.hrv);
    if (r.spo2 != null) d.spo2.push(r.spo2);
    if (r.stress != null) d.reportedStress = r.stress;
    if (r.sleepHours != null) d.sleepHours ??= r.sleepHours;
    if (r.steps != null) d.steps = Math.max(d.steps || 0, r.steps);
    if (r.fatigue != null) d.recovery ??= 100 - r.fatigue;
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map(d => ({
    date: d.date,
    samples: d.hr.length + d.hrv.length + d.spo2.length,
    coverageHours: d.hours.size,
    // Overnight resting HR when Sensor Bio reports it; otherwise the 10th percentile of at-rest samples, only once most of the day is covered.
    restingHr: d.nightRestHr ?? (d.restHr.length >= 6 && d.hours.size >= 14 ? round(pct(d.restHr, 0.1)) : null),
    // Partial-day fallback, used only for the stress estimate: the lowest tenth of at-rest samples.
    restHrPartial: d.restHr.length >= 6 ? round(pct(d.restHr, 0.1)) : null,
    avgHr: round(mean(d.hr)),
    hrv: round(d.nightHrv ?? median(d.hrv)),                             // overnight average when available
    spo2: round(mean(d.spo2) ?? d.nightSpo2, 1),
    sleepHours: d.sleepHours, steps: d.steps, recovery: d.recovery != null ? round(d.recovery) : null, reportedStress: d.reportedStress,
    hasData: d.hr.length + d.hrv.length + d.spo2.length > 0 || d.sleepHours != null || d.steps != null || d.recovery != null || d.nightHrv != null || d.nightRestHr != null || d.nightSpo2 != null || d.reportedStress != null,
  }));
}

/**
 * Stress estimate (0–100, 50 = your usual) from how a day's HRV and resting heart rate sit against a baseline.
 * Lower HRV (log-ratio, as HRV research uses lnRMSSD) and higher resting HR than usual both point to more stress.
 *   HRV  −20% → about +11; resting HR +10% → +18.
 * Only compare a metric with at least MIN_BASELINE_DAYS of that person's own prior measurements.
 * Insufficient history stays unknown; population reference values never fill missing personal data.
 */
export function stressDetail(today, base) {
  const hrv = today?.hrv ?? null, rhr = today?.restingHr ?? today?.restHrPartial ?? null;
  if (hrv == null && rhr == null) return null;
  const n = base?.days || 0;
  const bHrv = (base?.hrvDays ?? n) >= MIN_BASELINE_DAYS && base?.hrv > 0 ? base.hrv : null;
  const bRhr = (base?.restingHrDays ?? n) >= MIN_BASELINE_DAYS && base?.restingHr > 0 ? base.restingHr : null;
  const parts = {};
  if (hrv != null && hrv > 0 && bHrv != null) parts.hrv = clamp(-Math.log(hrv / bHrv) * 50, -45, 45);
  if (rhr != null && bRhr != null) parts.restingHr = clamp((rhr - bRhr) / bRhr * 180, -45, 45);
  if (!Object.keys(parts).length) return null;
  const sum = Object.values(parts).reduce((s, x) => s + x, 0);
  return { stress: Math.round(clamp(50 + sum, 5, 95)), basis: 'personal', baselineDays: n,
    hrv, restingHr: rhr, baseHrv: round(bHrv), baseRestingHr: round(bRhr), parts: { hrv: round(parts.hrv ?? null), restingHr: round(parts.restingHr ?? null) } };
}
export function stressEstimate(today, base) { return stressDetail(today, base)?.stress ?? null; }

/** Baseline from the days before `date` (up to `window` days back). */
function baselineBefore(days, date, window = 7) {
  const prior = days.filter(p => p.date < date && p.date >= shiftDay(date, -window) && p.hasData);
  return prior.length ? { days: prior.length, hrvDays: prior.filter(p => p.hrv != null).length,
    restingHrDays: prior.filter(p => (p.restingHr ?? p.restHrPartial) != null).length,
    hrv: median(prior.map(p => p.hrv)), restingHr: median(prior.map(p => p.restingHr ?? p.restHrPartial)) } : null;
}
/** Stress for one day: the reported score if the device sent one, otherwise the estimate. */
export function dayStress(d, days) {
  if (d.reportedStress != null) return { stress: d.reportedStress, basis: 'reported' };
  return stressDetail(d, baselineBefore(days, d.date));
}

export function computeInsights(readings, { now = Date.now(), baselineDays = 7, timeZone, sleepTargetHours = null } = {}) {
  const days = dailySummaries(readings, { timeZone }), todayKey = timeZone ? dayAt(now, timeZone) : localDay(now);
  const today = days.find(d => d.date === todayKey) || { date: todayKey, hasData: false, samples: 0, coverageHours: 0 };
  const prior = days.filter(d => d.date < todayKey && d.date >= shiftDay(todayKey, -baselineDays) && d.hasData);
  const base = prior.length ? {
    days: prior.length,
    restingHr: round(median(prior.map(d => d.restingHr))), hrv: round(median(prior.map(d => d.hrv))),
    sleepHours: round(mean(prior.map(d => d.sleepHours)), 1), steps: round(mean(prior.map(d => d.steps))), recovery: round(mean(prior.map(d => d.recovery))),
    spo2: round(mean(prior.map(d => d.spo2)), 1),
  } : null;
  const stressInfo = today.hasData ? dayStress(today, days) : null, stress = stressInfo?.stress ?? null;
  const recovery = today.recovery ?? null;
  const elapsed = dayElapsed(now, timeZone), ready = base && base.days >= MIN_BASELINE_DAYS;
  const deltas = ready && today.hasData ? {
    hrvPct: today.hrv != null && base.hrv ? round((today.hrv - base.hrv) / base.hrv * 100) : null,
    restingHrBpm: today.restingHr != null && base.restingHr != null ? round(today.restingHr - base.restingHr) : null,
    sleepHours: today.sleepHours != null && base.sleepHours != null ? round(today.sleepHours - base.sleepHours, 1) : null,
    stepsPct: today.steps != null && base.steps && elapsed >= 0.25 ? round((today.steps - base.steps * elapsed) / (base.steps * elapsed) * 100) : null,
    recovery: recovery != null && base.recovery != null ? round(recovery - base.recovery) : null,
  } : null;
  const week = days.filter(d => d.date > shiftDay(todayKey, -7));
  const sleepNights = week.filter(d => d.sleepHours != null);
  const sleepTarget = Number.isFinite(sleepTargetHours) && sleepTargetHours > 0 && sleepTargetHours <= 24 ? sleepTargetHours : null;
  const sleepDebt = sleepTarget != null && sleepNights.length ? round(sleepNights.reduce((s, d) => s + Math.max(0, sleepTarget - d.sleepHours), 0), 1) : null;
  const lastData = [...days].reverse().find(d => d.hasData)?.date || null;
  const cumulative = cumulativeLoad(days, { now, todayStress: stress, timeZone });

  const notes = [];
  if (!today.hasData) notes.push(lastData ? `No data from Sensor Bio today yet. The last day with data was ${lastData}.` : 'No data yet.');
  if (deltas?.hrvPct != null && Math.abs(deltas.hrvPct) >= 10) notes.push(`HRV is ${Math.abs(deltas.hrvPct)}% ${deltas.hrvPct < 0 ? 'below' : 'above'} your ${base.days}-day baseline (${today.hrv} vs ${base.hrv} ms).`);
  if (deltas?.restingHrBpm != null && Math.abs(deltas.restingHrBpm) >= 3) notes.push(`Resting heart rate is ${Math.abs(deltas.restingHrBpm)} bpm ${deltas.restingHrBpm > 0 ? 'above' : 'below'} usual (${today.restingHr} vs ${base.restingHr}).`);
  if (deltas?.sleepHours != null && Math.abs(deltas.sleepHours) >= 0.75) notes.push(`Slept ${Math.abs(deltas.sleepHours)} h ${deltas.sleepHours < 0 ? 'less' : 'more'} than your average (${today.sleepHours} vs ${base.sleepHours} h).`);
  if (deltas?.recovery != null && Math.abs(deltas.recovery) >= 10) notes.push(`Recovery is ${recovery}, ${Math.abs(deltas.recovery)} points ${deltas.recovery < 0 ? 'below' : 'above'} your average.`);
  if (deltas?.stepsPct != null && Math.abs(deltas.stepsPct) >= 25) notes.push(`Steps are ${Math.abs(deltas.stepsPct)}% ${deltas.stepsPct < 0 ? 'behind' : 'ahead of'} your usual pace for this time of day.`);
  if (sleepDebt != null && sleepDebt >= 2) notes.push(`Sleep debt this week: ${sleepDebt} h short of your ${sleepTarget} h target across ${sleepNights.length} night${sleepNights.length === 1 ? '' : 's'}.`);
  if (today.hasData && !ready) notes.push(`Building your baseline: ${base?.days || 0} of ${MIN_BASELINE_DAYS} days so far. Comparisons start after that.`);
  else if (today.hasData && notes.length === 0) notes.push('Today is in line with your usual numbers.');

  return {
    today: { ...today, stress, stressEstimated: today.reportedStress == null && stress != null, stressBasis: stressInfo?.basis ?? null, stressDetail: stressInfo, recovery, fatigue: recovery != null ? 100 - recovery : null },
    baseline: base, baselineReady: !!ready, deltas, cumulative, sleepDebt, sleepTarget, lastDataDate: lastData,
    week: week.map(d => { const st = d.hasData ? (d.date === todayKey ? stressInfo : dayStress(d, days)) : null;
      return { date: d.date, hasData: d.hasData, restingHr: d.restingHr, hrv: d.hrv, spo2: d.spo2, sleepHours: d.sleepHours, steps: d.steps, recovery: d.recovery, coverageHours: d.coverageHours,
        stress: st?.stress ?? null, stressBasis: st?.basis ?? null, fatigue: d.recovery != null ? 100 - d.recovery : null }; }),
    notes,
  };
}

/**
 * Overall load: stress and fatigue across the last `window` days, weighted toward recent days
 * (each day back counts 0.7× the day after it). A day's stress is the reported score, or estimated
 * from that day's HRV and resting HR against the 7 days before it; fatigue is 100 − recovery.
 */
export function cumulativeLoad(days, { now = Date.now(), window = 7, decay = 0.7, todayStress = null, timeZone } = {}) {
  const todayKey = timeZone ? dayAt(now, timeZone) : localDay(now), from = shiftDay(todayKey, -(window - 1));
  let sw = 0, sv = 0, fw = 0, fv = 0; const used = new Set(), perDay = [];
  for (const d of days.filter(d => d.date >= from && d.date <= todayKey && d.hasData)) {
    const age = Math.round((Date.parse(`${todayKey}T12:00:00`) - Date.parse(`${d.date}T12:00:00`)) / DAY), w = decay ** age;
    const detail = dayStress(d, days);
    const stress = d.date === todayKey && todayStress != null ? todayStress : detail?.stress ?? null;
    const fatigue = d.recovery != null ? 100 - d.recovery : null;
    if (stress != null) { sw += w; sv += w * stress; used.add(d.date); }
    if (fatigue != null) { fw += w; fv += w * fatigue; used.add(d.date); }
    if (stress != null || fatigue != null) perDay.push({ date: d.date, stress, fatigue, stressEstimated: stress != null && detail?.basis !== 'reported' });
  }
  return { stress: sw ? Math.round(sv / sw) : null, stressEstimated: perDay.some(d => d.stressEstimated), fatigue: fw ? Math.round(fv / fw) : null, days: used.size, window, perDay };
}
