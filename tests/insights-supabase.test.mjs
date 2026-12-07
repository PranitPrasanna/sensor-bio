import test from 'node:test';
import assert from 'node:assert/strict';
import { computeInsights, stressEstimate } from '../src/insights.mjs';
import { SupabaseRest, supabasePersist, loadFromSupabase, supabaseConfig } from '../src/supabase.mjs';
import { ProfileStore } from '../src/store.mjs';

const DAY = 864e5, noon = new Date(); noon.setHours(15, 0, 0, 0); const now = noon.getTime();
const at = (daysAgo, h = 3) => { const d = new Date(now - daysAgo * DAY); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daily = (daysAgo, v) => ({ recordedAt: at(daysAgo, 7), eventId: `day:${dayKey(at(daysAgo, 7))}`, device: 'Sensor Bio', ...v });

test('insights compare today with the person’s own 7-day baseline', () => {
  const readings = [];
  for (let d = 7; d >= 1; d--) readings.push(daily(d, { hrv: 60, heartRate: 55, sleepHours: 7, fatigue: 30, steps: 9000 }));
  readings.push(daily(0, { hrv: 45, heartRate: 62, sleepHours: 5, fatigue: 60 }));
  const i = computeInsights(readings, { now });
  assert.equal(i.baseline.days, 7); assert.equal(i.baseline.hrv, 60); assert.equal(i.baseline.restingHr, 55); assert.equal(i.baseline.recovery, 70);
  assert.deepEqual([i.deltas.hrvPct, i.deltas.restingHrBpm, i.deltas.sleepHours, i.deltas.recovery], [-25, 7, -2, -30]);
  assert.ok(i.today.stress > 70 && i.today.stressEstimated, 'low HRV + high resting HR → higher stress estimate');
  assert.equal(i.today.fatigue, 60);
  assert.equal(i.sleepDebt, 5.5, 'last 7 days: 6 nights × 0.5 h + today’s 2.5 h');
  assert.ok(i.notes.some(n => n.includes('HRV is 25% below')));
});

test('no data today, thin baselines and steps early in the day never produce misleading numbers', () => {
  const i = computeInsights([daily(2, { hrv: 50 })], { now });
  assert.equal(i.today.hasData, false); assert.equal(i.today.stress, null); assert.equal(i.deltas, null);
  assert.match(i.notes[0], /No data from Sensor Bio today/);
  const thin = computeInsights([daily(1, { hrv: 50 }), daily(0, { hrv: 30 })], { now });
  assert.equal(thin.baselineReady, false); assert.match(thin.notes.join(' '), /Building your baseline/);
  assert.equal(thin.today.stressBasis, 'building', 'thin baseline still gives a stress score, labelled as building'); assert.ok(thin.today.stress > 50, 'HRV 30 vs 50 the day before reads as more stress');
  assert.equal(stressEstimate({ hrv: 60, restingHr: 55 }, { days: 5, hrv: 60, restingHr: 55 }), 50, 'usual day = 50');
  const early = new Date(now); early.setHours(8, 0, 0, 0);
  const r = []; for (let d = 5; d >= 1; d--) r.push(daily(d, { steps: 10000, hrv: 50 }));
  r.push({ recordedAt: new Date(early.getTime() - 1000).toISOString(), eventId: 'day:x', steps: 200, hrv: 50 });
  assert.equal(computeInsights(r, { now: early.getTime() }).deltas?.stepsPct ?? null, null, 'no pace comparison in the first hours');
});

test('Supabase store writes only new rows, replaces daily totals, and loads aliases only', async () => {
  const tables = { people: [], readings: [], profile_state: [], no_data_days: [], people_identity: [{ person_id: 'sb-x', real_name: 'Secret Name' }] }, log = [];
  const fetchImpl = async (url, o) => {
    const u = new URL(url), t = u.pathname.split('/').pop(); log.push(`${o.method} ${t}`);
    assert.equal(o.headers.apikey, 'sb_secret_test'); assert.ok(!url.includes('sb_secret'));
    if (o.method === 'GET') return new Response(JSON.stringify(t === 'people_identity' ? [] : tables[t]), { status: 200 });
    if (o.method === 'DELETE') { const ids = decodeURIComponent(u.searchParams.get('id') || '').match(/"([^"]+)"/g)?.map(s => s.slice(1, -1)) || []; tables[t] = tables[t].filter(r => !ids.includes(r.id)); return new Response(null, { status: 204 }); }
    const key = { people: 'id', readings: 'id', profile_state: 'person_id' }[t];
    for (const row of JSON.parse(o.body)) { const i = tables[t].findIndex(r => r[key] === row[key]); if (i < 0) tables[t].push(row); else tables[t][i] = { ...tables[t][i], ...row }; }
    return new Response('', { status: 201 });
  };
  assert.equal(supabaseConfig({}), null); assert.throws(() => supabaseConfig({ SUPABASE_URL: 'ftp://x', SUPABASE_SERVICE_ROLE_KEY: 'k' }));
  const db = new SupabaseRest({ url: 'https://demo.supabase.co', key: 'sb_secret_test', fetchImpl });
  const initial = await loadFromSupabase(db), persist = supabasePersist(db, initial, { debounceMs: 0 });
  const store = new ProfileStore({ data: initial, persist });
  const { profile } = await store.create({ name: 'Quiet Fern', id: 'sb-x' });
  profile.sensorbio = { userId: 'x', lastSyncAt: null, lastBioTs: null };
  store.ingest(profile, [{ recordedAt: at(1, 9), heartRate: 60, device: 'Sensor Bio', eventId: 'bio:1' }, daily(1, { sleepHours: 7 })], { source: 'sensorbio', now });
  await persist.flushNow();
  assert.equal(tables.readings.length, 2); assert.equal(tables.people[0].alias, 'Quiet Fern');
  const writes = log.length;
  store.save(); await persist.flushNow();
  assert.equal(log.length, writes, 'nothing changed → nothing written');
  store.removeEvents(profile, 'Sensor Bio', [daily(1, {}).eventId]);
  store.ingest(profile, [daily(1, { sleepHours: 7.5 })], { source: 'sensorbio', now }); await persist.flushNow();
  assert.equal(tables.readings.length, 2, 'old daily total replaced, not duplicated'); assert.equal(tables.readings.find(r => r.event_id?.startsWith('day:')).sleep_hours, 7.5);
  const loaded = await loadFromSupabase(db);
  assert.equal(loaded.profiles[0].name, 'Quiet Fern'); assert.ok(!JSON.stringify(loaded).includes('Secret Name'), 'identity table is never loaded');
  assert.ok(!log.some(l => l.includes('people_identity')));
});

test('the reading cap trims old samples but never the daily summaries baselines use', async () => {
  const store = new ProfileStore(), { profile } = await store.create({ name: 'Quiet Fern' });
  for (let d = 10; d >= 1; d--) profile.readings.push({ id: `d${d}`, recordedAt: at(d, 7), eventId: `day:${d}`, device: 'Sensor Bio', sleepHours: 7, source: 'sensorbio' });
  for (let i = 0; i < 20000; i++) profile.readings.push({ id: `s${i}`, recordedAt: new Date(now - 10 * DAY + i * 30e3).toISOString(), heartRate: 60, eventId: `bio:${i}`, device: 'Sensor Bio', source: 'sensorbio' });
  profile.readings.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  store.ingest(profile, [{ recordedAt: new Date(now - 1000).toISOString(), heartRate: 61, device: 'Sensor Bio', eventId: 'bio:new' }], { source: 'sensorbio', now });
  assert.equal(profile.readings.length, 20000);
  assert.equal(profile.readings.filter(r => r.eventId.startsWith('day:')).length, 10);
});

test('stress is calculated for every day with heart data and fills the 7-day chart', async () => {
  const { stressDetail } = await import('../src/insights.mjs');
  const r = []; for (let d = 6; d >= 0; d--) r.push(daily(d, { hrv: d === 0 ? 35 : 60, heartRate: d === 0 ? 70 : 58 }));
  const i = computeInsights(r, { now });
  const withData = i.week.filter(w => w.hasData);
  assert.ok(withData.length >= 6 && withData.every(w => Number.isFinite(w.stress)), 'every day with data has a stress value');
  assert.equal(withData[0].stressBasis, 'reference', 'first day has no history: general reference values');
  assert.ok(i.today.stress >= 75, `low HRV + high resting HR today reads as high stress (got ${i.today.stress})`);
  assert.equal(i.week.at(-1).stress, i.today.stress, 'chart and today agree');
  assert.equal(stressDetail({ hrv: null, restingHr: null }, null), null, 'no heart data, no score');
  assert.equal(stressDetail({ hrv: 55, restingHr: 62 }, null).stress, 50, 'reference-level day = 50');
});
