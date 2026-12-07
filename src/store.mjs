// Server-side profile store. Each profile owns a secret key (stored only as a SHA-256 hash),
// its ingested readings, the alerts derived from them, and its app progress.
import { evaluateReading } from './health.mjs';
import { HABIT_IDS, PROOF_KINDS } from './habits.mjs';
import { twinState, guidance, DEFAULT_EVENTS, baseEvents, eventRules } from './twin.mjs';
import { applyCalendarPlan } from './calendar.mjs';

export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

const enc = new TextEncoder();
export async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function newSecret(prefix = 'sk_live_') {
  return prefix + [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** A configured key, not an empty value or a template placeholder. */
export const isRealSecret = v => typeof v === 'string' && v.length >= 24 && !/replace|placeholder|your[-_ ]|example/i.test(v);
export const keyHint = key => `${key.slice(0, key.startsWith('sk_live_') ? 8 : 4)}…${key.slice(-4)}`;

export const FIELDS = {
  heartRate: { min: 20, max: 250, unit: 'bpm' }, spo2: { min: 50, max: 100, unit: '%' }, hrv: { min: 1, max: 300, unit: 'ms' },
  sleepHours: { min: 0, max: 24, unit: 'h' }, steps: { min: 0, max: 200000, unit: 'steps' },
  stress: { min: 0, max: 100, unit: '/100' }, fatigue: { min: 0, max: 100, unit: '/100' }
};
const MAX_READINGS = 20000, MAX_ALERTS = 200, MAX_BATCH = 100;
const COLORS = ['sage', 'peach', 'lavender'], TWINS = ['Sprout', 'Moss', 'Fern'];
const HABITS = HABIT_IDS, QUESTS = ['checkin', 'pause', 'plan'];
const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0]).join('').toUpperCase() || '?';

export function defaultPrefs() {
  return { day: '', checked: [], quests: [], xp: 0, resolved: [], notifications: false, autoCalendar: false,
    calendar: [], unscheduled: [], adapted: false, calendarSummary: 'Add your own events to plan your day.', coachText: '', coachMode: 'rules' };
}

// Retire the old starter day only when the saved source is still exactly the sample.
// Any edited event, added appointment or changed timing rule makes it a personal schedule.
function removeStarterDay(prefs) {
  const source = prefs.baseCalendar ?? baseEvents(prefs.calendar, prefs.unscheduled);
  const same = source.length === DEFAULT_EVENTS.length && DEFAULT_EVENTS.every(sample => {
    const event = source.find(e => e.id === sample.id);
    return event && ['title', 'start', 'duration', 'fixed', 'type'].every(k => event[k] === sample[k])
      && JSON.stringify(eventRules(event)) === JSON.stringify(eventRules(sample));
  });
  if (same) Object.assign(prefs, { calendar: [], baseCalendar: [], unscheduled: [], adapted: false, autoCalendar: false,
    calendarSummary: 'Add your own events to plan your day.' });
}

/** Validate one device (SDK/API) reading. Unknown fields are ignored; every known field is range-checked. */
export function normalizeReading(input, { now = Date.now(), source = 'sdk' } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'Each reading must be a JSON object.');
  const r = {};
  for (const [k, { min, max }] of Object.entries(FIELDS)) {
    if (input[k] === undefined || input[k] === null) continue;
    const v = input[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new ApiError(400, `${k} must be a number from ${min} to ${max}.`);
    r[k] = k === 'steps' ? Math.round(v) : Math.round(v * 10) / 10;
  }
  if (!Object.keys(r).length && input.symptoms !== true) throw new ApiError(400, `A reading needs at least one of: ${Object.keys(FIELDS).join(', ')}.`);
  const t = input.recordedAt === undefined ? now : Date.parse(input.recordedAt);
  if (!Number.isFinite(t) || t > now + 5 * 60e3 || t < now - 30 * 864e5) throw new ApiError(400, 'recordedAt must be an ISO 8601 time within the last 30 days.');
  if (input.context !== undefined && !['resting', 'active'].includes(input.context)) throw new ApiError(400, 'context must be "resting" or "active".');
  if (input.symptoms !== undefined && typeof input.symptoms !== 'boolean') throw new ApiError(400, 'symptoms must be true or false.');
  if (input.eventId !== undefined && (typeof input.eventId !== 'string' || !input.eventId.trim() || input.eventId.length > 128))
    throw new ApiError(400, 'eventId must be a nonempty string of at most 128 characters.');
  const device = typeof input.device === 'string' ? input.device.trim().slice(0, 40) : '';
  return { id: crypto.randomUUID(), recordedAt: new Date(t).toISOString(), receivedAt: new Date(now).toISOString(), source,
    ...(input.eventId !== undefined ? { eventId: input.eventId.trim() } : {}),
    ...(device ? { device } : {}), context: input.context || 'resting', symptoms: input.symptoms === true, ...r };
}

/** Most recent stress and fatigue values, each with the time it was recorded. */
export function latestScores(readings) {
  const pick = k => { for (let i = readings.length - 1; i >= 0; i--) if (readings[i][k] !== undefined) return readings[i]; return null; };
  const s = pick('stress'), f = pick('fatigue');
  return { stress: s?.stress ?? null, stressAt: s?.recordedAt ?? null, fatigue: f?.fatigue ?? null, fatigueAt: f?.recordedAt ?? null };
}
const moodOf = sc => sc.stress === null && sc.fatigue === null ? null : twinState(sc.stress ?? 0, sc.fatigue ?? 0);

export class ProfileStore {
  constructor({ data, persist, kind = 'memory' } = {}) {
    this.data = data && Array.isArray(data.profiles) ? data : { version: 1, profiles: [] };
    for (const p of this.data.profiles) { p.prefs = { ...defaultPrefs(), ...p.prefs }; removeStarterDay(p.prefs); }
    this.persist = persist || (() => {}); this.kind = kind;
  }
  save() { this.persist(this.data); }
  list() { return this.data.profiles; }
  get(id) { return this.data.profiles.find(p => p.id === id) || null; }
  async byKey(key) {
    if (typeof key !== 'string' || key.length < 16 || key.length > 200) return null;
    const h = await sha256(key); return this.data.profiles.find(p => p.keyHash === h) || null;
  }
  async create({ name, id, secret } = {}) {
    name = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) throw new ApiError(400, 'A profile name is required.');
    if (id && this.get(id)) throw new ApiError(409, 'A profile with that id already exists.');
    const key = secret || newSecret(), n = this.data.profiles.length;
    const profile = { id: id || crypto.randomUUID(), name, initials: initials(name), color: COLORS[n % 3], twinName: TWINS[n % 3],
      createdAt: new Date().toISOString(), keyHash: await sha256(key), keyHint: keyHint(key), readings: [], alerts: [], prefs: defaultPrefs() };
    this.data.profiles.push(profile); this.save();
    return { profile, secret: key };
  }
  async setKey(profile, key) { profile.keyHash = await sha256(key); profile.keyHint = keyHint(key); this.save(); }
  async rotate(profile) { const key = newSecret(); await this.setKey(profile, key); return key; }
  remove(id) { const i = this.data.profiles.findIndex(p => p.id === id); if (i < 0) return false; this.data.profiles.splice(i, 1); this.save(); return true; }
  clearData(profile) { Object.assign(profile, { readings: [], alerts: [], prefs: defaultPrefs() }); this.save(); }

  /** Store readings, derive alerts, and replan the calendar when auto-adjust is on. */
  /** Drop readings with these event IDs from one device (used when a day's totals are re-pulled). */
  removeEvents(profile, device, eventIds) {
    const ids = new Set(eventIds), before = profile.readings.length;
    profile.readings = profile.readings.filter(r => !(r.eventId && ids.has(r.eventId) && (r.device || '') === device));
    return before - profile.readings.length;
  }

  ingest(profile, list, { source = 'sdk', now = Date.now(), adapt, alertSince = -Infinity } = {}) {
    if (!Array.isArray(list) || !list.length) throw new ApiError(400, 'Send a reading object or {"readings": [...]}.');
    if (list.length > MAX_BATCH) throw new ApiError(413, `Send at most ${MAX_BATCH} readings per request.`);
    const normalized = list.map(x => normalizeReading(x, { now, source }));
    const eventKey = r => r.eventId ? JSON.stringify([r.device || '', r.eventId]) : null;
    const knownEvents = new Map(profile.readings.filter(r => r.eventId).map(r => [eventKey(r), r.id]));
    const accepted = [], duplicateIds = [];
    for (const reading of normalized) {
      const key = eventKey(reading);
      if (key && knownEvents.has(key)) { duplicateIds.push(knownEvents.get(key)); continue; }
      accepted.push(reading);
      if (key) knownEvents.set(key, reading.id);
    }
    if (!accepted.length) return { accepted: 0, duplicates: duplicateIds.length, ids: [], duplicateIds, alerts: [] };
    const before = moodOf(latestScores(profile.readings));
    profile.readings.push(...accepted);
    profile.readings.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    if (profile.readings.length > MAX_READINGS) {
      // Trim the oldest moment-to-moment samples; daily summaries (sleep, steps, recovery) are small and feed the baselines, so they stay.
      let drop = profile.readings.length - MAX_READINGS;
      profile.readings = profile.readings.filter(r => drop <= 0 || r.eventId?.startsWith('day:') || (drop--, false));
    }
    const alerts = [];
    for (const r of accepted) {
      if (Date.parse(r.recordedAt) < alertSince) continue; // backfilled history fills charts without raising alerts
      if (r.eventId?.startsWith('day:')) continue;       // daily summaries (overnight resting HR etc.) are context, not spot readings
      const checks = [['heart', r.heartRate], ['oxygen', r.spo2]].filter(([, v]) => v !== undefined);
      if (!checks.length && r.symptoms) checks.push(['symptoms', null]);
      for (const [metric, value] of checks) {
        const result = evaluateReading({ metric: metric === 'symptoms' ? 'heart' : metric, value: value ?? 70, context: r.context, symptoms: r.symptoms });
        if (result.severity !== 'routine') alerts.push({ id: crypto.randomUUID(), kind: 'reading', readingId: r.id, metric, value, context: r.context, symptoms: r.symptoms, time: r.recordedAt, source: r.source, result });
      }
    }
    // A batch (e.g. a device syncing hours of history) raises one alert per metric: the most severe, then most recent.
    const rank = { urgent: 2, attention: 1 }, best = new Map();
    for (const a of alerts) { const cur = best.get(a.metric); if (!cur || rank[a.result.severity] > rank[cur.result.severity] || (rank[a.result.severity] === rank[cur.result.severity] && a.time > cur.time)) best.set(a.metric, a); }
    for (const a of best.values()) a.similar = alerts.filter(x => x.metric === a.metric).length - 1;
    alerts.splice(0, alerts.length, ...best.values());
    const scores = latestScores(profile.readings), after = moodOf(scores);
    const scoredAt = Math.max(Date.parse(scores.stressAt || 0) || 0, Date.parse(scores.fatigueAt || 0) || 0);
    if (after?.alert && after.key !== before?.key && scoredAt >= alertSince) {
      alerts.push({ id: crypto.randomUUID(), kind: 'twin', time: new Date(now).toISOString(), stress: scores.stress, fatigue: scores.fatigue,
        title: after.key === 'tired' ? 'Your energy is running low' : after.key === 'overloaded' ? 'Stress and fatigue are both high' : 'Your stress is rising',
        message: guidance(scores.stress ?? 0, scores.fatigue ?? 0) });
    }
    profile.alerts.push(...alerts);
    if (profile.alerts.length > MAX_ALERTS) profile.alerts.splice(0, profile.alerts.length - MAX_ALERTS);
    if (profile.prefs.autoCalendar) { if (adapt) adapt(profile); else applyCalendarPlan(profile, { now }); }
    this.save();
    return { accepted: accepted.length, duplicates: duplicateIds.length, ids: accepted.map(r => r.id), duplicateIds, alerts };
  }

  /** Apply the user's own progress changes. XP accrues once per newly completed item and persists across days. */
  updateProgress(profile, body) {
    const p = profile.prefs;
    const day = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : null;
    if (day && p.day !== day) { p.day = day; p.checked = []; p.quests = []; p.habitLog = {}; }
    const pickList = (v, allowed) => Array.isArray(v) ? [...new Set(v.filter(x => allowed.includes(x)))] : null;
    const checked = pickList(body.checked, HABITS), quests = pickList(body.quests, QUESTS);
    if (checked) { const added = checked.filter(x => !p.checked.includes(x)).length, removed = p.checked.filter(x => !checked.includes(x)).length; p.xp = Math.max(0, p.xp + 20 * (added - removed)); p.checked = checked; }
    // Proof for each habit (how it was completed). Only known habits and proof kinds; short text only.
    if (body.habitLog && typeof body.habitLog === 'object' && !Array.isArray(body.habitLog)) {
      const log = { ...(p.habitLog || {}) };
      for (const [id, e] of Object.entries(body.habitLog)) {
        if (!HABITS.includes(id) || !e || typeof e !== 'object' || !PROOF_KINDS.includes(e.proof)) continue;
        log[id] = { proof: e.proof, at: typeof e.at === 'string' && !Number.isNaN(Date.parse(e.at)) ? e.at : new Date().toISOString(),
          ...(Number.isFinite(e.value) ? { value: Math.max(0, Math.min(200000, e.value)) } : {}), ...(typeof e.note === 'string' ? { note: e.note.slice(0, 140) } : {}) };
      }
      p.habitLog = log;
    }
    if (quests) { const added = quests.filter(x => !p.quests.includes(x)); p.xp += 30 * added.length; p.quests = [...new Set([...p.quests, ...added])]; }
    if (Array.isArray(body.resolved)) { const ids = new Set(profile.alerts.map(a => a.id)); p.resolved = [...new Set([...p.resolved, ...body.resolved.filter(id => ids.has(id))])].slice(-MAX_ALERTS); }
    if (typeof body.notifications === 'boolean') p.notifications = body.notifications;
    if (Number.isInteger(body.bestStage) && body.bestStage >= 0 && body.bestStage <= 4) p.bestStage = Math.max(p.bestStage || 0, body.bestStage); // avatar never shrinks
    this.save();
  }
}

/** Public view of a profile: never includes the key hash. */
export function publicProfile(p) {
  return { id: p.id, name: p.name, initials: p.initials, color: p.color, twinName: p.twinName, createdAt: p.createdAt, keyHint: p.keyHint,
    readingCount: p.readings.length, lastReadingAt: p.readings.at(-1)?.recordedAt ?? null,
    source: p.sensorbio ? 'sensorbio' : 'local', lastSyncAt: p.sensorbio?.lastSyncAt ?? null };
}
