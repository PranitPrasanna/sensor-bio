// Sensor Bio connector: pulls real wearable data for selected organization members into Lumi profiles.
// Server-side only. Auth: Authorization: APIKey <organization key>; one member is chosen per request with ?user_id=.
// Endpoints used: /v1/organizations/users, /v1/biometrics (cursor: last-timestamp), /v1/scores, /v1/sleep, /v1/step/details (one date each).
import { ApiError, isRealSecret } from './store.mjs';
import { assignAliases, initialsOf } from './alias.mjs';
import { applyCalendarPlan } from './calendar.mjs';
import { dayAt, shiftDay } from './availability.mjs';

export const DEFAULT_BASE = 'https://api.sensorbio.com';
const DAY = 864e5, BIO_PAGE = 100, MAX_BIO_PAGES = 80, BACKFILL_DAYS = 14, REFRESH_DAYS = 2;

export function sensorBioKey(env = {}) {
  const key = [env.SENSORBIO_ORG_KEY, env.SENSOR_BIO_ORG_KEY, env.API_KEY].find(isRealSecret);
  return key || null;
}

/** Thin HTTP client with pacing and retry on 429/5xx. */
export class SensorBioClient {
  constructor({ key, baseUrl = DEFAULT_BASE, fetchImpl = globalThis.fetch, pauseMs = 80 } = {}) {
    if (!key) throw new Error('Sensor Bio organization key missing.');
    this.key = key; this.base = baseUrl.replace(/\/$/, ''); this.fetch = fetchImpl; this.pauseMs = pauseMs;
  }
  async get(path, params = {}) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null)).toString();
    const url = `${this.base}${path}${qs ? `?${qs}` : ''}`;
    for (let attempt = 0; ; attempt++) {
      let res;
      try { res = await this.fetch(url, { headers: { Authorization: `APIKey ${this.key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); }
      catch (e) { if (attempt < 2) { await pause(800 * (attempt + 1)); continue; } throw new ApiError(502, 'Sensor Bio could not be reached. Try again in a moment.'); }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) { await pause(1200 * (attempt + 1)); continue; }
      const body = await res.json().catch(() => null);
      if (this.pauseMs) await pause(this.pauseMs);
      if (!res.ok) {
        const title = body?.errors?.[0]?.title || `HTTP ${res.status}`;
        throw new ApiError(res.status === 401 || res.status === 403 ? 502 : res.status >= 500 ? 502 : 400, `Sensor Bio: ${title}`);
      }
      return body;
    }
  }
  async users() {
    const all = [];
    for (let page = 1, pages = 1; page <= pages && page <= 50; page++) {
      const j = await this.get('/v1/organizations/users', { page, items_per_page: 100 });
      all.push(...(j?.users || [])); pages = j?.pagination?.available_pages || 1;
    }
    return all;
  }
  /** Continuous samples since `sinceMs`, following the last-timestamp cursor. */
  async biometrics(userId, sinceMs) {
    const out = []; let cursor = Math.floor(sinceMs);
    for (let page = 0; page < MAX_BIO_PAGES; page++) {
      const j = await this.get('/v1/biometrics', { user_id: userId, limit: BIO_PAGE, 'last-timestamp': cursor });
      const data = Array.isArray(j?.data) ? j.data : [];
      out.push(...data);
      const next = j?.links?.next && Number(new URL(j.links.next).searchParams.get('last-timestamp'));
      if (!data.length || !Number.isFinite(next) || next <= cursor || next > Date.now()) break;
      cursor = next;
    }
    return out;
  }
  scores(userId, date) { return this.get('/v1/scores', { user_id: userId, date }); }
  sleep(userId, date) { return this.get('/v1/sleep', { user_id: userId, date }); }
  steps(userId, date) { return this.get('/v1/step/details', { user_id: userId, date, granularity: 'day' }).catch(() => null); }
}

const pause = ms => new Promise(r => setTimeout(r, ms));
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const within = (v, lo, hi) => v !== null && v >= lo && v <= hi;
const r1 = v => Math.round(v * 10) / 10;

/** One continuous sample → reading (or null when it carries nothing usable). Zero means "not measured" in Sensor Bio. */
export function sampleToReading(s, now = Date.now()) {
  const ts = num(s?.timestamp); if (!ts || ts > now + 5 * 60e3 || ts < now - 29 * DAY) return null;
  const bpm = num(s.bpm), spo2 = num(s.spo2), hrv = num(s.hrv);
  const r = { recordedAt: new Date(ts).toISOString(), device: 'Sensor Bio', eventId: `bio:${ts}`,
    context: /active|exercis|workout|walk|run/i.test(String(s.state || '')) ? 'active' : 'resting' };
  if (within(bpm, 20, 250)) r.heartRate = Math.round(bpm);
  if (within(spo2, 50, 100)) r.spo2 = r1(spo2);
  if (within(hrv, 1, 300)) r.hrv = Math.round(hrv);
  return r.heartRate !== undefined || r.spo2 !== undefined || r.hrv !== undefined ? r : null;
}

/** One day's scores/sleep/steps → a daily reading, or null when Sensor Bio recorded nothing that day. */
export function dayToReading(date, { scores, sleep, steps } = {}, now = Date.now()) {
  const sessions = Array.isArray(sleep?.data) ? sleep.data : [];
  const sleepMins = sessions.reduce((n, s) => n + (num(s.light_sleep_mins) || 0) + (num(s.deep_sleep_mins) || 0) + (num(s.rem_sleep_mins) || 0), 0);
  const durSecs = num(scores?.sleep?.duration_secs) || 0;
  const hours = sleepMins > 0 ? sleepMins / 60 : durSecs > 0 ? durSecs / 3600 : 0;
  const recovery = num(scores?.recovery?.value);
  const stepCount = extractSteps(steps);
  const r = { device: 'Sensor Bio', eventId: `day:${date}` };
  if (hours > 0) r.sleepHours = r1(Math.min(hours, 24));
  if (recovery !== null && recovery > 0 && !scores?.recovery?.processing) r.fatigue = Math.max(0, Math.min(100, Math.round(100 - recovery)));
  if (stepCount !== null && stepCount > 0) r.steps = Math.min(200000, Math.round(stepCount));
  const night = sessions.map(s => s.biometrics).find(b => b && (num(b.hrv) || num(b.spo2)));
  if (night && within(num(night.hrv), 1, 300)) r.hrv = Math.round(night.hrv);
  if (night && within(num(night.spo2), 50, 100)) r.spo2 = r1(night.spo2);
  const rest = sessions.map(s => num(s.biometrics?.resting_bpm)).find(v => within(v, 25, 150));
  if (rest) r.heartRate = Math.round(rest); // overnight resting heart rate
  if (Object.keys(r).length <= 2) return null;
  // Time the reading at wake-up when known, otherwise at noon that day (never in the future).
  const wake = Math.max(0, ...sessions.map(s => num(s.wakeup_time) || num(s.end_timestamp) || 0));
  const noon = Date.parse(`${date}T12:00:00`);
  const t = Math.min(now, wake > 0 ? (wake < 1e12 ? wake * 1000 : wake) : noon);
  if (!Number.isFinite(t) || t < now - 29 * DAY) return null;
  r.recordedAt = new Date(t).toISOString();
  return r;
}

function extractSteps(j) {
  if (!j) return null;
  const direct = num(j.steps) ?? num(j.value) ?? num(j.total_steps);
  if (direct !== null) return direct;
  const m = (j.metrics || []).find(x => /step/i.test(`${x.type} ${x.name}`) && !/avg|goal/i.test(`${x.type} ${x.name}`));
  return m ? num(m.value) : null;
}

/**
 * Connector bound to a ProfileStore. `active` is the list of people you chose (name + email);
 * only they can be selected. Sync is incremental and idempotent (stable event IDs).
 */
export function createSensorBio({ env = {}, store, active = [], client, fromStore = false, saveIdentity = null } = {}) {
  const key = sensorBioKey(env);
  if (!client && !key) return null;
  client ||= new SensorBioClient({ key, baseUrl: env.SENSORBIO_BASE_URL || DEFAULT_BASE });
  let usersCache = null, usersAt = 0;
  const inflight = new Map();

  // People are only ever exposed by pseudonym. Real names stay server-side (people_identity in Supabase).
  const view = (userId, alias) => {
    const profile = store.list().find(p => p.sensorbio?.userId === userId);
    return { userId, name: profile?.name || alias, matched: true, profileId: profile?.id || null,
      lastSyncAt: profile?.sensorbio?.lastSyncAt || null, lastReadingAt: profile?.readings.at(-1)?.recordedAt || null };
  };
  const linkedAliases = () => new Map(store.list().filter(p => p.sensorbio).map(p => [p.sensorbio.userId, p.name]));
  async function directory() {
    if (!usersCache || Date.now() - usersAt > 10 * 60e3) { usersCache = await client.users(); usersAt = Date.now(); }
    const byEmail = new Map(usersCache.map(u => [String(u.email || '').toLowerCase(), u]));
    const byName = new Map(usersCache.map(u => [String(u.name || '').toLowerCase(), u]));
    const chosen = active.length ? active.map(a => byEmail.get(String(a.email || '').toLowerCase()) || byName.get(String(a.name || '').toLowerCase())).filter(Boolean) : usersCache;
    return { chosen, aliases: assignAliases(chosen.map(u => u.id), linkedAliases(), usersCache.map(u => u.name || '')) };
  }
  async function people() {
    if (fromStore) return store.list().filter(p => p.sensorbio).map(p => view(p.sensorbio.userId, p.name)).sort((x, y) => x.name.localeCompare(y.name));
    const { chosen, aliases } = await directory();
    return chosen.map(u => view(u.id, aliases.get(u.id))).sort((x, y) => x.name.localeCompare(y.name));
  }

  async function select(userId) {
    const list = await people();
    const person = list.find(p => p.userId === userId);
    if (!person) throw new ApiError(404, 'That person isn’t on your Sensor Bio list.');
    let profile = store.list().find(p => p.sensorbio?.userId === userId);
    if (!profile) {
      ({ profile } = await store.create({ name: person.name, id: `sb-${userId}`.slice(0, 64) }));
      Object.assign(profile, { initials: initialsOf(person.name), keyHint: 'Sensor Bio', sensorbio: { userId, lastSyncAt: null, lastBioTs: null } });
      store.save();
      const u = usersCache?.find(x => x.id === userId);
      if (saveIdentity && u) await saveIdentity(profile.id, { realName: u.name, email: u.email }).catch(e => console.warn('Could not store identity:', e.message));
    }
    await sync(profile);
    return profile;
  }

  function sync(profile, { force = false } = {}) {
    if (!profile?.sensorbio?.userId) return Promise.resolve(null);
    if (inflight.has(profile.id)) return inflight.get(profile.id);
    const job = runSync(profile, force).finally(() => inflight.delete(profile.id));
    inflight.set(profile.id, job); return job;
  }

  async function runSync(profile, force) {
    const sb = profile.sensorbio, now = Date.now(), userId = sb.userId;
    const timeZone = profile.prefs.calendarTimeZone || env.DEFAULT_TIME_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const today = dayAt(now, timeZone);
    const firstRun = !sb.lastSyncAt || force;
    const since = firstRun ? now - BACKFILL_DAYS * DAY : Math.max(now - BACKFILL_DAYS * DAY, (sb.lastBioTs || now - DAY) + 1);
    const alertSince = now - DAY; // history fills charts; only the last day can raise alerts
    let added = 0;

    const samples = (await client.biometrics(userId, since)).map(s => sampleToReading(s, now)).filter(Boolean);
    for (let i = 0; i < samples.length; i += 100) added += store.ingest(profile, samples.slice(i, i + 100), { source: 'sensorbio', now, alertSince, adapt: () => {} }).accepted;
    const lastBio = samples.reduce((m, r) => Math.max(m, Date.parse(r.recordedAt)), sb.lastBioTs || 0);

    const dayCount = firstRun ? BACKFILL_DAYS : REFRESH_DAYS;
    const days = Array.from({ length: dayCount }, (_, i) => shiftDay(today, -i)).reverse();
    for (const date of days) {
      const [scores, sleep, steps] = await Promise.all([client.scores(userId, date).catch(() => null), client.sleep(userId, date).catch(() => null), client.steps(userId, date)]);
      const fresh = dayToReading(date, { scores, sleep, steps }, now);
      if (!fresh) continue; // nothing from the API for this day: keep whatever we already have (e.g. from an imported export)
      // Totals change during the day: replace the old copy, keeping fields only the old one had (e.g. overnight resting HR).
      const old = profile.readings.find(r => r.eventId === `day:${date}` && r.device === 'Sensor Bio');
      const keep = old ? Object.fromEntries(['heartRate', 'hrv', 'spo2', 'sleepHours', 'steps', 'fatigue'].filter(k => old[k] != null).map(k => [k, old[k]])) : {};
      store.removeEvents(profile, 'Sensor Bio', [`day:${date}`]);
      added += store.ingest(profile, [{ ...keep, ...fresh }], { source: 'sensorbio', now, alertSince, adapt: () => {} }).accepted;
    }
    Object.assign(sb, { lastSyncAt: new Date(now).toISOString(), lastBioTs: lastBio || sb.lastBioTs || null });
    profile.prefs.calendarTimeZone ||= timeZone;
    if (profile.prefs.autoCalendar) applyCalendarPlan(profile, { now, timeZone });
    store.save();
    return { added, lastSyncAt: sb.lastSyncAt };
  }

  return { people, select, sync, client };
}
