// Supabase storage for Lumi (server-side only). Talks to Supabase's REST API with the service-role key;
// all tables have RLS on with no policies (see supabase/schema.sql), so nothing is reachable from a browser.
// Real names live only in people_identity and are never loaded into the app.
import { defaultPrefs } from './store.mjs';

export function supabaseConfig(env = {}) {
  const url = (env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = (env.SUPABASE_SECRET_KEY || '').trim() || (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url && !key) return null;
  if (!url || !key) throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY (or the legacy SUPABASE_SERVICE_ROLE_KEY) in the server environment.');
  if (!/^https:\/\/[\w.-]+$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new Error('SUPABASE_URL must look like https://<project>.supabase.co');
  if (key.startsWith('sb_publishable_')) throw new Error('Use a server-only Supabase secret key, not a publishable key.');
  return { url, key };
}

export class SupabaseRest {
  constructor({ url, key, fetchImpl = globalThis.fetch }) { this.url = url; this.key = key; this.fetch = fetchImpl; }
  headers(extra = {}) {
    // New-style secret keys (sb_secret_…) go in apikey only; legacy service_role JWTs also go in Authorization.
    return { apikey: this.key, ...(this.key.startsWith('sb_') ? {} : { Authorization: `Bearer ${this.key}` }), 'Content-Type': 'application/json', ...extra };
  }
  async req(method, table, { query = '', body, prefer, range } = {}) {
    const res = await this.fetch(`${this.url}/rest/v1/${table}${query ? `?${query}` : ''}`, {
      method, headers: this.headers({ ...(prefer ? { Prefer: prefer } : {}), ...(range ? { Range: range, 'Range-Unit': 'items' } : {}) }),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
    const text = await res.text();
    if (!res.ok) { let msg = text; try { const j = JSON.parse(text); msg = j.message || j.hint || text; } catch {} throw new Error(`Supabase ${method} ${table}: ${res.status} ${String(msg).slice(0, 200)}`); }
    return text ? JSON.parse(text) : null;
  }
  /** Select every matching row, 1000 at a time. */
  async selectAll(table, query = '') {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const page = await this.req('GET', table, { query, range: `${from}-${from + 999}` });
      out.push(...page); if (page.length < 1000) return out;
    }
  }
  async upsert(table, rows, { onConflict, ignoreDuplicates = false } = {}) {
    for (let i = 0; i < rows.length; i += 500)
      await this.req('POST', table, { query: onConflict ? `on_conflict=${onConflict}` : '', body: rows.slice(i, i + 500), prefer: `resolution=${ignoreDuplicates ? 'ignore' : 'merge'}-duplicates,return=minimal` });
  }
  async remove(table, query) { return this.req('DELETE', table, { query, prefer: 'return=minimal' }); }
}

const inList = ids => `(${ids.map(id => `"${String(id).replace(/"/g, '')}"`).join(',')})`;
const COLS = { heartRate: 'heart_rate', spo2: 'spo2', hrv: 'hrv', sleepHours: 'sleep_hours', steps: 'steps', stress: 'stress', fatigue: 'fatigue', respiratoryRate: 'respiratory_rate' };

export function readingToRow(personId, r) {
  const row = { id: r.id, person_id: personId, recorded_at: r.recordedAt, received_at: r.receivedAt || r.recordedAt, source: r.source || 'sdk',
    device: r.device || '', event_id: r.eventId ?? null, context: r.context || 'resting', symptoms: !!r.symptoms };
  for (const [k, c] of Object.entries(COLS)) row[c] = r[k] ?? null;
  return row;
}
export function rowToReading(row) {
  const r = { id: row.id, recordedAt: new Date(row.recorded_at).toISOString(), receivedAt: new Date(row.received_at).toISOString(), source: row.source,
    ...(row.event_id ? { eventId: row.event_id } : {}), ...(row.device ? { device: row.device } : {}), context: row.context, symptoms: row.symptoms };
  for (const [k, c] of Object.entries(COLS)) if (row[c] !== null && row[c] !== undefined) r[k] = row[c];
  return r;
}

/** Load Lumi's working set (last 30 days) from Supabase into the shape ProfileStore expects. */
export async function loadFromSupabase(db, { days = 30 } = {}) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const [people, readings, states, noData] = await Promise.all([
    db.selectAll('people', 'select=*&order=created_at.asc'),
    db.selectAll('readings', `select=*&recorded_at=gte.${encodeURIComponent(since)}&order=recorded_at.asc`),
    db.selectAll('profile_state', 'select=*'),
    db.selectAll('no_data_days', `select=*&day=gte.${since.slice(0, 10)}`),
  ]);
  const byPerson = new Map(people.map(p => [p.id, []]));
  for (const row of readings) byPerson.get(row.person_id)?.push(rowToReading(row));
  const stateOf = new Map(states.map(s => [s.person_id, s]));
  const profiles = people.map(p => ({
    id: p.id, name: p.alias, initials: p.initials, color: p.color, twinName: p.twin_name, createdAt: new Date(p.created_at).toISOString(),
    keyHash: p.key_hash || null, keyHint: p.key_hint || (p.source === 'sensorbio' ? 'Sensor Bio' : ''),
    readings: byPerson.get(p.id) || [], alerts: stateOf.get(p.id)?.alerts || [], prefs: { ...defaultPrefs(), ...(stateOf.get(p.id)?.prefs || {}) },
    noData: noData.filter(d => d.person_id === p.id).map(d => ({ day: d.day, metrics: d.metrics })),
    ...(p.sensorbio_user_id ? { sensorbio: { userId: p.sensorbio_user_id, lastSyncAt: p.last_sync_at, lastBioTs: p.last_bio_ts } } : {}),
  }));
  return { version: 1, profiles };
}

/**
 * Persist callback for ProfileStore: writes only what changed since the last flush
 * (new readings, replaced daily readings, profile metadata, alerts/prefs). Serialised and debounced.
 */
export function supabasePersist(db, initial, { debounceMs = 400, onError = e => console.error('Supabase save failed:', e.message) } = {}) {
  const seen = new Map(); // profileId -> { ids:Set, dayIds:Set, meta, state }
  const metaOf = p => JSON.stringify([p.name, p.initials, p.color, p.twinName, p.keyHash, p.keyHint, p.sensorbio?.lastSyncAt, p.sensorbio?.lastBioTs]);
  const stateOf = p => JSON.stringify([p.prefs, p.alerts]);
  for (const p of initial.profiles) seen.set(p.id, { ids: new Set(p.readings.map(r => r.id)), dayIds: new Set(p.readings.filter(r => r.eventId?.startsWith('day:')).map(r => r.id)), meta: metaOf(p), state: stateOf(p) });
  let timer = null, chain = Promise.resolve(), latest = initial;

  async function flush(data) {
    const current = new Set(data.profiles.map(p => p.id));
    const gone = [...seen.keys()].filter(id => !current.has(id));
    if (gone.length) { await db.remove('people', `id=in.${inList(gone)}`); gone.forEach(id => seen.delete(id)); }
    for (const p of data.profiles) {
      let s = seen.get(p.id);
      const meta = metaOf(p);
      if (!s || s.meta !== meta) {
        await db.upsert('people', [{ id: p.id, alias: p.name, initials: p.initials, color: p.color, twin_name: p.twinName, source: p.sensorbio ? 'sensorbio' : 'local',
          sensorbio_user_id: p.sensorbio?.userId ?? null, key_hash: p.keyHash ?? null, key_hint: p.keyHint ?? null,
          last_sync_at: p.sensorbio?.lastSyncAt ?? null, last_bio_ts: p.sensorbio?.lastBioTs ?? null, created_at: p.createdAt }], { onConflict: 'id' });
        if (!s) { s = { ids: new Set(), dayIds: new Set(), meta, state: '' }; seen.set(p.id, s); }
        s.meta = meta;
      }
      const ids = new Set(p.readings.map(r => r.id));
      // Daily totals are replaced when re-pulled; drop the old copies (other readings are never deleted from history).
      const replaced = [...s.dayIds].filter(id => !ids.has(id));
      if (replaced.length) { await db.remove('readings', `id=in.${inList(replaced)}`); replaced.forEach(id => { s.dayIds.delete(id); s.ids.delete(id); }); }
      const fresh = p.readings.filter(r => !s.ids.has(r.id));
      if (fresh.length) {
        await db.upsert('readings', fresh.map(r => readingToRow(p.id, r)), { onConflict: 'id', ignoreDuplicates: true });
        for (const r of fresh) { s.ids.add(r.id); if (r.eventId?.startsWith('day:')) s.dayIds.add(r.id); }
      }
      const state = stateOf(p);
      if (s.state !== state) { await db.upsert('profile_state', [{ person_id: p.id, prefs: p.prefs, alerts: p.alerts, updated_at: new Date().toISOString() }], { onConflict: 'person_id' }); s.state = state; }
    }
  }
  const persist = data => {
    latest = data; clearTimeout(timer);
    timer = setTimeout(() => { chain = chain.then(() => flush(latest)).catch(onError); }, debounceMs);
  };
  persist.flushNow = () => { clearTimeout(timer); chain = chain.then(() => flush(latest)).catch(onError); return chain; };
  return persist;
}
