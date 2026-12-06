import test from 'node:test';
import assert from 'node:assert/strict';
import { ProfileStore } from '../src/store.mjs';
import { createApi } from '../src/api.mjs';
import { createSensorBio, SensorBioClient, sampleToReading, dayToReading } from '../src/sensorbio.mjs';
import { aliasFor, assignAliases } from '../src/alias.mjs';

const KEY = 'sbo_test_org_key_0123456789abcdef0123456789';
const DAY = 864e5, now = Date.now();
const localDate = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Fake Sensor Bio API: two people with data, one without; "today" has nothing recorded for Ava.
function fakeSensorBio() {
  const calls = [];
  const users = [{ id: 'ava_123', name: 'Ava Stone', email: 'ava@example.test' }, { id: 'ben_456', name: 'Ben Ray', email: 'ben@example.test' }, { id: 'cat_789', name: 'Cat Off-list', email: 'cat@example.test' }];
  const samples = Array.from({ length: 30 }, (_, i) => ({ timestamp: now - DAY * 3 + i * 3600e3, state: i % 7 ? 'resting' : 'active', bpm: i % 5 ? 64 + i % 9 : 0, spo2: i % 3 ? 97 : 0, hrv: i % 4 ? 48 : 0 }));
  const fetchImpl = async (url, opts) => {
    const u = new URL(url); calls.push({ path: u.pathname, params: Object.fromEntries(u.searchParams), auth: opts.headers.Authorization });
    if (opts.headers.Authorization !== `APIKey ${KEY}`) return new Response(JSON.stringify({ errors: [{ status: 401, title: 'Invalid API Key' }] }), { status: 401 });
    const p = u.searchParams, json = b => new Response(JSON.stringify(b), { status: 200 });
    if (u.pathname === '/v1/organizations/users') return json({ users, pagination: { page: 1, available_pages: 1 } });
    if (u.pathname === '/v1/biometrics') { const since = Number(p.get('last-timestamp')), data = samples.filter(s => s.timestamp > since).slice(0, Number(p.get('limit'))); return json({ data, links: data.length ? { next: `https://api.getsensr.io/v1/biometrics?last-timestamp=${data.at(-1).timestamp}&limit=100` } : {} }); }
    const today = p.get('date') === localDate(now);
    if (u.pathname === '/v1/scores') return json(today ? { activity: { avg: 40, value: 0 }, recovery: { avg: 55, value: 0, text: 'sleep not recorded' }, sleep: { avg: 80, duration_secs: 0, value: 0, text: 'sleep not recorded' } }
      : { activity: { avg: 40, value: 30 }, recovery: { avg: 55, value: 62 }, sleep: { avg: 80, duration_secs: 25200, value: 70 } });
    if (u.pathname === '/v1/sleep') return json(today ? { data: [] } : { data: [{ light_sleep_mins: 240, deep_sleep_mins: 90, rem_sleep_mins: 90, end_timestamp: Date.parse(`${p.get('date')}T07:00:00`), biometrics: { hrv: 52, spo2: 96.5 } }] });
    if (u.pathname === '/v1/step/details') return json({ metrics: [{ type: 'Steps', name: 'Steps', value: today ? 0 : 8123 }] });
    return new Response('404 page not found', { status: 404 });
  };
  return { calls, fetchImpl };
}

test('Sensor Bio zeros and "not recorded" days never become readings', () => {
  assert.equal(sampleToReading({ timestamp: now - 1000, bpm: 0, spo2: 0, hrv: 0 }, now), null);
  const r = sampleToReading({ timestamp: now - 1000, bpm: 71.6, spo2: 0, hrv: 44, state: 'resting' }, now);
  assert.deepEqual([r.heartRate, r.spo2, r.hrv, r.context, r.eventId], [72, undefined, 44, 'resting', `bio:${now - 1000}`]);
  assert.equal(dayToReading(localDate(now), { scores: { recovery: { value: 0 }, sleep: { duration_secs: 0, value: 0 } }, sleep: { data: [] }, steps: null }, now), null);
  const d = dayToReading(localDate(now - DAY), { scores: { recovery: { value: 62 }, sleep: { duration_secs: 25200 } }, sleep: { data: [{ light_sleep_mins: 240, deep_sleep_mins: 90, rem_sleep_mins: 90 }] }, steps: { metrics: [{ type: 'Steps', value: 8123 }] } }, now);
  assert.deepEqual([d.sleepHours, d.fatigue, d.steps], [7, 38, 8123], 'fatigue is 100 − Sensor Bio recovery');
});

test('only chosen people are listed and selectable; sync is idempotent and keeps the key in the header', async () => {
  const { calls, fetchImpl } = fakeSensorBio(), store = new ProfileStore();
  const identities = [];
  const sb = createSensorBio({ store, active: [{ name: 'Ava Stone', email: 'AVA@example.test' }, { name: 'Ben Ray', email: '' }], client: new SensorBioClient({ key: KEY, fetchImpl, pauseMs: 0 }), saveIdentity: async (id, who) => identities.push([id, who.realName]) });
  const people = await sb.people();
  assert.deepEqual(people.map(p => p.userId).sort(), ['ava_123', 'ben_456'], 'matched by email, then by name; off-list people hidden');
  assert.ok(!JSON.stringify(people).match(/Ava Stone|Ben Ray|example\.test/), 'the people list carries pseudonyms only');
  assert.ok(people.every(p => /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(p.name)), 'each person gets a realistic alias like “Maya Bennett”');
  assert.equal((await sb.people()).find(p => p.userId === 'ava_123').name, people.find(p => p.userId === 'ava_123').name, 'aliases are stable');
  await assert.rejects(sb.select('cat_789'), /isn’t on your Sensor Bio list/);
  const ava = await sb.select('ava_123');
  const count = ava.readings.length;
  assert.ok(ava.name !== 'Ava Stone', 'profile is named by pseudonym'); assert.deepEqual(identities, [[ava.id, 'Ava Stone']], 'real name goes only to the identity sink');
  assert.ok(count > 20); assert.ok(ava.readings.every(r => r.source === 'sensorbio' && r.device === 'Sensor Bio'));
  assert.ok(!ava.readings.some(r => r.eventId === `day:${localDate(now)}`), 'no reading for a day Sensor Bio didn’t record');
  assert.ok(ava.readings.some(r => r.eventId === `day:${localDate(now - DAY)}` && r.fatigue === 38));
  await sb.sync(ava); await sb.sync(ava, { force: true });
  assert.equal(ava.readings.length, count, 're-syncing never duplicates readings');
  assert.ok(calls.every(c => c.auth === `APIKey ${KEY}` && !JSON.stringify(c.params).includes(KEY)), 'key only in the Authorization header');
  assert.ok(calls.filter(c => c.path !== '/v1/organizations/users').every(c => c.params.user_id === 'ava_123'));
  assert.equal((await sb.select('ava_123')).id, ava.id, 'selecting again reuses the same profile');
});

test('admin picks a person in the dashboard; profile keys and other sessions cannot', async () => {
  const { fetchImpl } = fakeSensorBio(), store = new ProfileStore(), origin = 'http://localhost:5173';
  const sensorBio = createSensorBio({ store, active: [{ name: 'Ava Stone', email: 'ava@example.test' }], client: new SensorBioClient({ key: KEY, fetchImpl, pauseMs: 0 }) });
  const api = createApi({ store, env: { API_KEY: KEY }, localOwner: true, sensorBio });
  const local = await api(new Request(origin + '/api/session/local', { method: 'POST', headers: { Origin: origin, Host: 'localhost:5173', 'Content-Type': 'application/json' }, body: '{}' }));
  const cookie = local.headers.get('set-cookie').split(';')[0], h = { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' };
  assert.equal((await (await api(new Request(origin + '/api/status'))).json()).sensorBio, true);
  const list = await (await api(new Request(origin + '/api/admin/sensorbio/people', { headers: h }))).json();
  assert.equal(list.people.length, 1); assert.ok(!/Ava Stone|example/.test(JSON.stringify(list)), 'no real names reach the browser');
  assert.equal((await api(new Request(origin + '/api/admin/sensorbio/select', { method: 'POST', headers: h, body: JSON.stringify({ userId: '../../etc' }) }))).status, 400);
  const sel = await api(new Request(origin + '/api/admin/sensorbio/select', { method: 'POST', headers: h, body: JSON.stringify({ userId: 'ava_123' }) }));
  assert.equal(sel.status, 200);
  const me = await (await api(new Request(origin + '/api/me', { headers: { Cookie: cookie } }))).json();
  assert.equal(me.profile.name, list.people[0].name); assert.ok(!/Ava Stone|Stone/.test(JSON.stringify(me))); assert.equal(me.profile.source, 'sensorbio'); assert.ok(me.readings.length > 20);
  assert.equal(me.alerts.filter(a => Date.parse(a.time) < Date.now() - DAY).length, 0, 'backfilled history raises no alerts');
  const sync = await api(new Request(origin + '/api/me/sensorbio/sync', { method: 'POST', headers: h, body: '{}' }));
  assert.equal(sync.status, 200);
  const created = await (await api(new Request(origin + '/api/admin/profiles', { method: 'POST', headers: h, body: JSON.stringify({ name: 'Device profile' }) }))).json();
  assert.equal((await api(new Request(origin + '/api/admin/sensorbio/people', { headers: { Authorization: `Bearer ${created.secret}` } }))).status, 403, 'profile keys cannot list Sensor Bio people');
  assert.equal((await api(new Request(origin + '/api/admin/sensorbio/select', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: 'ava_123' }) }))).status, 403, 'cross-site requests are blocked');
});

test('aliases are stable, unique and independent of input order', () => {
  const ids = Array.from({ length: 300 }, (_, i) => `user_${i}`);
  const a = assignAliases(ids), b = assignAliases([...ids].reverse());
  assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort());
  assert.equal(new Set(a.values()).size, ids.length);
  assert.equal(aliasFor('ava_123'), aliasFor('ava_123'));
});
