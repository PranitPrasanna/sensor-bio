import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateLocalData } from '../src/supabase-migrate.mjs';
import { supabaseConfig, SupabaseRest, loadFromSupabase } from '../src/supabase.mjs';

const reading = (eventId = 'bio:one') => ({ id: crypto.randomUUID(), eventId, device: 'Sensor Bio', recordedAt: new Date().toISOString(), heartRate: 65, respiratoryRate: 14, source: 'sensorbio' });
const person = (id = 'one') => ({ id, name: `Alias ${id}`, initials: 'A', color: 'sage', twinName: 'Sprout', createdAt: new Date().toISOString(), keyHash: 'hash-only', keyHint: 'Sensor Bio', sensorbio: { userId: `member-${id}`, lastSyncAt: null },
  prefs: { xp: 120, autoCalendar: true, baseCalendar: [{ id: 'task', title: 'Focus', start: 600, duration: 30, importance: 'high', strictness: 'near' }] }, alerts: [{ id: 'alert', message: 'Rest reminder' }], readings: [reading()], noData: [{ day: '2026-12-01', metrics: ['sleep'] }] });
function memoryDb(initial = {}) {
  const tables = { people: [], readings: [], profile_state: [], no_data_days: [], people_identity: [], ...structuredClone(initial) }, writes = [];
  return { tables, writes,
    async selectAll(table) { return structuredClone(tables[table]); },
    async upsert(table, rows, options) {
      writes.push({ table, count: rows.length, options });
      const keys = options.onConflict.split(',');
      for (const r of rows) {
        const old = tables[table].find(x => keys.every(k => x[k] === r[k]));
        if (!old) tables[table].push(structuredClone(r));
        else if (!options.ignoreDuplicates) Object.assign(old, structuredClone(r));
      }
    } };
}

test('setup refuses partial credentials and publishable keys, and keeps secret keys out of Authorization', () => {
  assert.equal(supabaseConfig({ SUPABASE_URL: '', SUPABASE_SECRET_KEY: '' }), null);
  for (const env of [{ SUPABASE_URL: 'https://project.supabase.co' }, { SUPABASE_SECRET_KEY: 'sb_secret_example' }, { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_SECRET_KEY: 'sb_publishable_example' }]) assert.throws(() => supabaseConfig(env));
  const cfg = supabaseConfig({ SUPABASE_URL: 'https://project.supabase.co/', SUPABASE_SECRET_KEY: ' sb_secret_test ', SUPABASE_SERVICE_ROLE_KEY: 'legacy' });
  assert.equal(cfg.url, 'https://project.supabase.co'); assert.equal(cfg.key, 'sb_secret_test');
  assert.equal(new SupabaseRest(cfg).headers().Authorization, undefined);
  assert.equal(new SupabaseRest({ url: cfg.url, key: 'legacy-jwt' }).headers().Authorization, 'Bearer legacy-jwt');
});

test('migration preview works before credentials exist and never changes local or destination data', async () => {
  const data = { profiles: [person()] }, before = structuredClone(data), db = memoryDb();
  assert.equal((await migrateLocalData(null, data)).source.readings, 1);
  const plan = await migrateLocalData(db, data);
  assert.equal(plan.applied, false); assert.equal(plan.newProfiles, 1); assert.equal(plan.newReadings, 1);
  assert.deepEqual(db.writes, []); assert.deepEqual(data, before);
  await assert.rejects(migrateLocalData(null, data, { apply: true }), /Configure Supabase/);
});

test('migration copies profiles, readings, alert and calendar state, and no-data days; reruns do not duplicate', async () => {
  const p = person(), data = { profiles: [p] }, original = structuredClone(data), db = memoryDb();
  let result = await migrateLocalData(db, data, { apply: true });
  assert.equal(result.verified, true); assert.equal(db.tables.readings[0].respiratory_rate, 14);
  assert.deepEqual(db.tables.profile_state[0].prefs, p.prefs); assert.deepEqual(db.tables.profile_state[0].alerts, p.alerts);
  assert.equal(db.tables.people[0].key_hash, 'hash-only'); assert.equal(db.tables.no_data_days[0].day, '2026-12-01');
  assert.deepEqual(db.tables.people_identity, []); assert.deepEqual(data, original);
  // A second source UUID for the same device event must not create a second reading.
  p.readings[0].id = crypto.randomUUID();
  result = await migrateLocalData(db, data, { apply: true });
  assert.equal(result.newReadings, 0); assert.equal(db.tables.readings.length, 1); assert.equal(db.tables.people.length, 1);
  assert.equal(db.tables.no_data_days.length, 1);
  const loaded = await loadFromSupabase(db);
  assert.deepEqual(loaded.profiles[0].prefs.baseCalendar, p.prefs.baseCalendar);
  assert.equal(loaded.profiles[0].readings[0].respiratoryRate, 14);
});

test('migration preserves existing cloud preferences and readings, including SDK readings without event IDs', async () => {
  const p = person(); p.readings.push(reading(undefined)); delete p.readings[1].eventId;
  const db = memoryDb(); await migrateLocalData(db, { profiles: [p] }, { apply: true });
  db.tables.profile_state[0].prefs.xp = 999;
  db.tables.readings[0].heart_rate = 77;
  await migrateLocalData(db, { profiles: [p] }, { apply: true });
  assert.equal(db.tables.profile_state[0].prefs.xp, 999); assert.equal(db.tables.readings[0].heart_rate, 77);
  assert.equal(db.tables.readings.length, 2);
});

test('profile and reading identity conflicts stop before any cloud writes', async () => {
  const p = person();
  for (const initial of [
    { people: [{ id: 'different', alias: p.name }] },
    { people: [{ id: p.id, alias: 'Different alias', sensorbio_user_id: p.sensorbio.userId }] },
    { people: [{ id: 'different', alias: 'Different alias', sensorbio_user_id: p.sensorbio.userId }] },
    { readings: [{ id: p.readings[0].id, person_id: 'different' }] },
  ]) {
    const db = memoryDb(initial);
    await assert.rejects(migrateLocalData(db, { profiles: [p] }, { apply: true }), /No cloud writes/);
    assert.deepEqual(db.writes, []);
  }
  const another = person('two'); another.readings[0].id = p.readings[0].id;
  const db = memoryDb(); await assert.rejects(migrateLocalData(db, { profiles: [p, another] }, { apply: true }), /multiple profiles/);
  assert.deepEqual(db.writes, []);
});

test('an interrupted migration can be rerun without losing or duplicating copied readings', async () => {
  const p = person(); p.readings = Array.from({ length: 1001 }, (_, i) => reading(`bio:${i}`));
  const db = memoryDb(), upsert = db.upsert.bind(db); let fail = true;
  db.upsert = async (table, rows, options) => {
    if (table === 'readings' && db.tables.readings.length >= 500 && rows.length && fail) { fail = false; throw new Error('Connection interrupted'); }
    return upsert(table, rows, options);
  };
  await assert.rejects(migrateLocalData(db, { profiles: [p] }, { apply: true }), /interrupted/);
  assert.equal(db.tables.readings.length, 500);
  const result = await migrateLocalData(db, { profiles: [p] }, { apply: true });
  assert.equal(result.newReadings, 501); assert.equal(result.verified, true); assert.equal(db.tables.readings.length, 1001);
  assert.equal(new Set(db.tables.readings.map(r => r.id)).size, 1001);
});

test('missing destination state fails verification instead of claiming migration succeeded', async () => {
  const db = memoryDb(), upsert = db.upsert.bind(db);
  db.upsert = (table, rows, options) => table === 'profile_state' ? Promise.resolve() : upsert(table, rows, options);
  await assert.rejects(migrateLocalData(db, { profiles: [person()] }, { apply: true }), /verification failed/);
});
