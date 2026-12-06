// Import a Sensor Bio data export (zip or extracted folder) into Lumi, by pseudonym.
//   npm run sensorbio:import -- <export.zip> [--dry-run] [--local]
// Default target: Supabase (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY). --local writes data/sensor-bio.json instead (stop the app first).
// Real names/emails (looked up with the Sensor Bio org key) go only to people_identity; the app shows aliases.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdtempSync, mkdirSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeReading, defaultPrefs, ProfileStore } from '../src/store.mjs';
import { SensorBioClient, sensorBioKey } from '../src/sensorbio.mjs';
import { assignAliases, initialsOf } from '../src/alias.mjs';
import { supabaseConfig, SupabaseRest, readingToRow } from '../src/supabase.mjs';
import { parseCsv } from './csv.mjs';

const args = process.argv.slice(2), input = args.find(a => !a.startsWith('--'));
const DRY = args.includes('--dry-run'), LOCAL = args.includes('--local');
if (!input) { console.error('Usage: npm run sensorbio:import -- <export.zip|folder> [--dry-run] [--local]'); process.exit(1); }

// ---- 1. Unpack into a fresh, private temp folder (the export is treated as data only) ----
let dir = path.resolve(input);
if (statSync(dir).isFile()) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'lumi-sb-export-'));
  execFileSync('unzip', ['-q', '-o', dir, '-d', tmp]); dir = tmp;
}
const findRoot = d => existsSync(path.join(d, 'manifest.csv')) ? d : readdirSync(d).map(n => path.join(d, n)).filter(p => statSync(p).isDirectory()).map(findRoot).find(Boolean);
const root = findRoot(dir);
if (!root) { console.error('No manifest.csv found: is this a Sensor Bio export?'); process.exit(1); }
const read = (folder, id) => { const f = path.join(root, folder, `${id}.csv`); return existsSync(f) ? parseCsv(readFileSync(f, 'utf8')) : []; };
const manifest = parseCsv(readFileSync(path.join(root, 'manifest.csv'), 'utf8'));

// ---- 2. Who: the people you chose (data/sensorbio-people.json), matched to Sensor Bio users ----
const key = sensorBioKey(process.env);
const users = key ? await new SensorBioClient({ key, baseUrl: process.env.SENSORBIO_BASE_URL || undefined }).users() : [];
const userById = new Map(users.map(u => [u.id, u]));
const peopleFile = path.resolve(process.env.SENSORBIO_PEOPLE || 'data/sensorbio-people.json');
const chosen = existsSync(peopleFile) ? JSON.parse(readFileSync(peopleFile, 'utf8')).people : null;
const isChosen = id => { if (!chosen) return true; const u = userById.get(id); if (!u) return false;
  return chosen.some(c => (c.email && c.email.toLowerCase() === String(u.email || '').toLowerCase()) || c.name.toLowerCase() === String(u.name || '').toLowerCase()); };
const hasData = m => ['activity_rows', 'biometrics_rows', 'sleep_and_scores_rows', 'workouts_rows'].some(k => Number(m[k] || 0) > 0);
const participants = manifest.filter(m => isChosen(m.user_id) && (hasData(m) || Number(m.no_data_rows || 0) > 0));

// ---- 3. Aliases: keep existing ones (Supabase or local file), assign new ones deterministically ----
const sb = !LOCAL && !DRY ? supabaseConfig(process.env) : (DRY ? supabaseConfig(process.env) : null);
const db = sb ? new SupabaseRest(sb) : null;
const localFile = path.resolve(process.env.SENSOR_BIO_DATA || 'data/sensor-bio.json');
const localData = LOCAL && existsSync(localFile) ? JSON.parse(readFileSync(localFile, 'utf8')) : null;
const existing = new Map();
if (db) for (const p of await db.selectAll('people', 'select=sensorbio_user_id,alias&sensorbio_user_id=not.is.null')) existing.set(p.sensorbio_user_id, p.alias);
// Local file: profiles synced before pseudonyms existed may carry real names, so aliases are always recomputed (they are deterministic).
// Assign over everyone we know (this export + people already in Lumi), so names don't depend on which export is imported.
const knownIds = [...participants.map(m => m.user_id), ...(localData?.profiles || []).filter(p => p.sensorbio).map(p => p.sensorbio.userId), ...(chosen ? users.filter(u => isChosen(u.id)).map(u => u.id) : [])];
const aliases = assignAliases(knownIds, existing, [...users.map(u => u.name || ''), ...(chosen || []).map(c => c.name)]);

// ---- 4. Readings ----
const now = Date.now(), ymd = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const n = v => (v === '' || v === undefined ? null : Number(v));
const offsetIso = mins => { const m = Number(mins) || 0, s = m < 0 ? '-' : '+', a = Math.abs(m); return `${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
function valid(raw) { try { return normalizeReading(raw, { now, source: 'sensorbio' }); } catch { return null; } }

function buildPerson(id) {
  const readings = [], seen = new Set(), push = r => { const v = r && valid(r); if (v && !seen.has(v.eventId)) { seen.add(v.eventId); readings.push(v); } };
  for (const row of read('biometrics', id)) {
    const ts = n(row.timestamp_ms); if (!ts) continue;
    const hr = n(row.heart_rate_bpm), sp = n(row.spo2_pct), hv = n(row.hrv_rmssd_ms);
    if (hr || sp || hv) push({ recordedAt: new Date(ts).toISOString(), device: 'Sensor Bio', eventId: `bio:${ts}`, context: 'resting',
      ...(hr >= 20 && hr <= 250 ? { heartRate: hr } : {}), ...(sp >= 50 && sp <= 100 ? { spo2: sp } : {}), ...(hv >= 1 && hv <= 300 ? { hrv: hv } : {}) });
    const whr = n(row.workout_heart_rate_bpm), whv = n(row.workout_hrv_rmssd_ms);
    if (whr || whv) push({ recordedAt: new Date(ts).toISOString(), device: 'Sensor Bio', eventId: `wbio:${ts}`, context: 'active',
      ...(whr >= 20 && whr <= 250 ? { heartRate: whr } : {}), ...(whv >= 1 && whv <= 300 ? { hrv: whv } : {}) });
  }
  const days = new Map(), day = d => days.get(d) || days.set(d, { sleepMins: 0, mainSleep: null, recovery: null, steps: 0, tz: null }).get(d);
  for (const row of read('sleep_and_scores', id)) {
    const d = day(ymd(row.date)), mins = (n(row.light_sleep_minutes) || 0) + (n(row.deep_sleep_minutes) || 0) + (n(row.rem_sleep_minutes) || 0);
    d.sleepMins += mins; d.tz ??= row.tz_offset_mins;
    if (mins && (!d.mainSleep || mins > d.mainSleep.mins)) d.mainSleep = { mins, wake: row.wakeup_time || row.end_time, hrv: n(row.sleep_avg_hrv_rmssd_ms), rhr: n(row.sleep_resting_heart_rate_bpm) };
    const rec = n(row.daily_recovery_score) ?? n(row.recovery_score); if (rec) d.recovery = rec;
  }
  for (const row of read('activity', id)) { const d = day(ymd(row.date)); d.steps += n(row.steps) || 0; }
  for (const [date, d] of days) {
    const at = d.mainSleep?.wake ? Date.parse(d.mainSleep.wake) : Date.parse(`${date}T12:00:00${offsetIso(d.tz)}`);
    push({ recordedAt: new Date(Math.min(now, at)).toISOString(), device: 'Sensor Bio', eventId: `day:${date}`,
      ...(d.sleepMins > 0 ? { sleepHours: Math.round(d.sleepMins / 6) / 10 } : {}), ...(d.recovery > 0 ? { fatigue: Math.round(100 - d.recovery) } : {}),
      ...(d.steps > 0 ? { steps: Math.round(d.steps) } : {}), ...(d.mainSleep?.hrv >= 1 && d.mainSleep.hrv <= 300 ? { hrv: d.mainSleep.hrv } : {}), ...(d.mainSleep?.rhr >= 25 && d.mainSleep.rhr <= 150 ? { heartRate: d.mainSleep.rhr } : {}) });
  }
  const noData = read('no_data', id).map(r => ({ day: ymd(r.date), metrics: String(r.metrics_without_data || '').split(';').filter(Boolean) }));
  readings.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  return { readings, noData };
}

const people = participants.map(m => ({ userId: m.user_id, id: `sb-${m.user_id}`.slice(0, 64), alias: aliases.get(m.user_id), ...buildPerson(m.user_id) }));

// ---- 5. Summary (pseudonyms only) ----
console.log(`Export ${path.basename(root).split('_').slice(2, 4).join(' → ')}: ${manifest.length} participants, importing ${people.length}${chosen ? ' on your list' : ''}.`);
for (const p of people.sort((a, b) => a.alias.localeCompare(b.alias))) {
  const dayCount = new Set(p.readings.filter(r => r.eventId.startsWith('day:')).map(r => r.eventId)).size;
  console.log(`  ${p.alias.padEnd(18)} ${String(p.readings.length).padStart(5)} readings · ${dayCount} days with sleep/steps · ${p.noData.length} days with no data`);
}
if (DRY) { console.log('\nDry run: nothing written.'); process.exit(0); }

// ---- 6. Write ----
const colors = ['sage', 'peach', 'lavender'], twins = ['Sprout', 'Pebble', 'Willow'];
if (db) {
  await db.upsert('people', people.map((p, i) => ({ id: p.id, sensorbio_user_id: p.userId, alias: p.alias, initials: initialsOf(p.alias), color: colors[i % 3], twin_name: twins[i % 3], source: 'sensorbio', key_hint: 'Sensor Bio' })), { onConflict: 'id' });
  const ids = people.filter(p => userById.has(p.userId));
  if (ids.length) await db.upsert('people_identity', ids.map(p => ({ person_id: p.id, real_name: userById.get(p.userId).name || '', email: userById.get(p.userId).email || null, updated_at: new Date().toISOString() })), { onConflict: 'person_id' });
  await db.upsert('profile_state', people.map(p => ({ person_id: p.id, prefs: defaultPrefs(), alerts: [] })), { onConflict: 'person_id', ignoreDuplicates: true });
  for (const p of people) {
    await db.remove('readings', `person_id=eq.${encodeURIComponent(p.id)}&event_id=like.day%3A*`); // daily totals: the export is authoritative
    await db.upsert('readings', p.readings.map(r => readingToRow(p.id, r)), { onConflict: 'person_id,device,event_id', ignoreDuplicates: true });
    if (p.noData.length) await db.upsert('no_data_days', p.noData.map(d => ({ person_id: p.id, day: d.day, metrics: d.metrics })), { onConflict: 'person_id,day' });
  }
  console.log(`\nSaved to Supabase: ${people.length} people (aliases), ${ids.length} identities (private table), ${people.reduce((s, p) => s + p.readings.length, 0)} readings.`);
} else if (LOCAL) {
  const store = new ProfileStore({ data: localData });
  for (const [i, p] of people.entries()) {
    let prof = store.get(p.id);
    if (prof) Object.assign(prof, { name: p.alias, initials: initialsOf(p.alias) }); // replace any real name with the alias
    if (!prof) { ({ profile: prof } = await store.create({ name: p.alias, id: p.id })); Object.assign(prof, { initials: initialsOf(p.alias), color: colors[i % 3], twinName: twins[i % 3], keyHint: 'Sensor Bio', sensorbio: { userId: p.userId, lastSyncAt: null, lastBioTs: null } }); }
    store.removeEvents(prof, 'Sensor Bio', p.readings.filter(r => r.eventId.startsWith('day:')).map(r => r.eventId));
    const known = new Set(prof.readings.map(r => `${r.device}|${r.eventId}`));
    const fresh = p.readings.filter(r => !known.has(`${r.device}|${r.eventId}`));
    prof.readings.push(...fresh); prof.readings.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    prof.noData = p.noData;
  }
  mkdirSync(path.dirname(localFile), { recursive: true, mode: 0o700 });
  writeFileSync(`${localFile}.tmp`, JSON.stringify(store.data), { mode: 0o600 }); renameSync(`${localFile}.tmp`, localFile);
  console.log(`\nSaved to ${path.relative(process.cwd(), localFile)} (local file).`);
} else {
  console.error('\nSupabase isn’t configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env, or use --local / --dry-run.'); process.exit(1);
}
