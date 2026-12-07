import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api.mjs';
import { ProfileStore } from '../src/store.mjs';
import { DEFAULT_EVENTS } from '../src/twin.mjs';

const origin = 'http://localhost:5173';
const ADMIN = 'sba_test_admin_key_0123456789abcdef0123456789', SDK = 'sbs_test_sdk_key_0123456789abcdef01234567890';
const setup = (env = {}) => { const store = new ProfileStore(); return { store, api: createApi({ store, env: { API_KEY: ADMIN, SDK_KEY: SDK, ...env } }) }; };
const req = (path, { method = 'GET', body, key, cookie, headers = {} } = {}) => new Request(origin + path, { method,
  headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
  ...(body ? { body: JSON.stringify(body) } : {}) });
const call = async (api, path, opts) => { const r = await api(req(path, opts)); return { status: r.status, headers: r.headers, body: await r.json() }; };
async function signIn(api, key) { const r = await call(api, '/api/session', { method: 'POST', body: { key }, headers: { Origin: origin } }); return { ...r, cookie: r.headers.get('set-cookie')?.split(';')[0] }; }

test('status is public, reports live mode, and never leaks keys', async () => {
  const { api } = setup({ OPENAI_API_KEY: 'sk-replace-with-your-own-api-key' });
  const { status, body } = await call(api, '/api/status');
  assert.equal(status, 200); assert.equal(body.mode, 'live'); assert.equal(body.aiConfigured, false); assert.equal(body.adminConfigured, true); assert.equal(body.profiles, 1);
  assert.ok(!JSON.stringify(body).includes('sb'));
});

test('SDK_KEY maps to a ready-made primary profile that can send readings', async () => {
  const { api, store } = setup();
  const r = await call(api, '/api/v1/readings', { method: 'POST', key: SDK, body: { heartRate: 72, spo2: 98, stress: 30, fatigue: 25, device: 'ring' } });
  assert.equal(r.status, 201); assert.equal(r.body.accepted, 1); assert.equal(r.body.twin.key, 'balanced');
  const me = await call(api, '/api/v1/me', { key: SDK });
  assert.equal(me.body.profile.id, 'primary'); assert.equal(me.body.readings[0].heartRate, 72); assert.equal(me.body.readings[0].device, 'ring');
  assert.ok(!JSON.stringify(me.body).includes('keyHash'));
  assert.notEqual(store.get('primary').keyHash, SDK, 'keys are stored only as hashes');
});

test('every profile key sees only its own data', async () => {
  const { api } = setup();
  const created = await call(api, '/api/admin/profiles', { method: 'POST', key: ADMIN, body: { name: 'Sam Rivera' } });
  assert.equal(created.status, 201); assert.match(created.body.secret, /^sk_live_[0-9a-f]{48}$/);
  const sam = created.body.secret;
  await call(api, '/api/v1/readings', { method: 'POST', key: sam, body: { heartRate: 64, stress: 80 } });
  await call(api, '/api/v1/readings', { method: 'POST', key: SDK, body: { heartRate: 90 } });
  const mine = await call(api, '/api/v1/me', { key: sam }), primary = await call(api, '/api/v1/me', { key: SDK });
  assert.deepEqual(mine.body.readings.map(r => r.heartRate), [64]); assert.deepEqual(primary.body.readings.map(r => r.heartRate), [90]);
  assert.equal(mine.body.alerts.length, 1); assert.equal(primary.body.alerts.length, 0);
  assert.equal(mine.body.profiles, undefined, 'profile keys cannot list other profiles');
  assert.equal((await call(api, '/api/admin/profiles', { key: sam })).status, 403);
  const admin = await call(api, '/api/admin/profiles', { key: ADMIN }); assert.equal(admin.body.profiles.length, 2);
  const asSam = await call(api, '/api/v1/me', { key: ADMIN, headers: { 'X-Profile-Id': created.body.profile.id } }); assert.equal(asSam.body.readings[0].heartRate, 64);
});

test('missing, wrong, and placeholder keys are rejected', async () => {
  const { api } = setup({ SENSOR_BIO_API_KEY: 'replace-with-a-long-random-server-key' });
  assert.equal((await call(api, '/api/v1/me')).status, 401);
  assert.equal((await call(api, '/api/v1/me', { key: 'sk_live_not_a_real_key_000000000000' })).status, 401);
  assert.equal((await call(api, '/api/v1/me', { key: 'replace-with-a-long-random-server-key' })).status, 401);
});

test('readings are validated field by field', async () => {
  const { api } = setup();
  const post = body => call(api, '/api/v1/readings', { method: 'POST', key: SDK, body });
  for (const bad of [{ heartRate: 400 }, { spo2: '98' }, { stress: -1 }, {}, { heartRate: 70, context: 'sleeping' }, { heartRate: 70, recordedAt: '2099-01-01T00:00:00Z' }, { heartRate: 70, symptoms: 'yes' }])
    assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await post({ readings: Array.from({ length: 101 }, () => ({ heartRate: 70 })) })).status, 413);
  const batch = await post({ readings: [{ heartRate: 70, recordedAt: new Date(Date.now() - 3600e3).toISOString() }, { steps: 5400.4 }] });
  assert.equal(batch.status, 201); assert.equal(batch.body.accepted, 2);
});

test('alerts come from real readings, and twin alerts fire once per mood change', async () => {
  const { api } = setup();
  const post = body => call(api, '/api/v1/readings', { method: 'POST', key: SDK, body });
  const hr = await post({ heartRate: 118 }); assert.equal(hr.body.alerts[0].result.title, 'Resting heart rate is elevated');
  assert.equal((await post({ heartRate: 118, context: 'active' })).body.alerts.length, 0);
  assert.equal((await post({ spo2: 87 })).body.alerts[0].result.severity, 'urgent');
  const stress = await post({ stress: 80 }); assert.equal(stress.body.alerts[0].kind, 'twin'); assert.equal(stress.body.twin.key, 'stressed');
  assert.equal((await post({ stress: 84 })).body.alerts.length, 0, 'same mood does not repeat the alert');
  assert.equal((await post({ fatigue: 85 })).body.alerts[0].title, 'Stress and fatigue are both high');
});

test('dashboard sessions use an HttpOnly cookie and block cross-site and forged requests', async () => {
  const { api } = setup();
  assert.equal((await call(api, '/api/session', { method: 'POST', body: { key: SDK } })).status, 403, 'sign-in requires same origin');
  assert.equal((await signIn(api, 'sk_live_wrong_wrong_wrong_wrong_wrong')).status, 401);
  const s = await signIn(api, SDK);
  assert.equal(s.status, 200); assert.match(s.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal((await call(api, '/api/me', { cookie: s.cookie })).body.profile.id, 'primary');
  assert.equal((await call(api, '/api/me/progress', { method: 'POST', cookie: s.cookie, body: {} })).status, 403, 'cookie mutation without Origin');
  assert.equal((await call(api, '/api/me/progress', { method: 'POST', cookie: s.cookie, body: {}, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call(api, '/api/me/progress', { method: 'POST', cookie: s.cookie, body: {}, headers: { Origin: origin } })).status, 200);
  assert.equal((await call(api, '/api/me/readings', { method: 'POST', cookie: s.cookie, body: { heartRate: 70 }, headers: { Origin: origin } })).status, 404, 'no manual entry: readings come only from device keys');
  assert.equal((await call(api, '/api/v1/readings', { method: 'POST', cookie: s.cookie, body: { heartRate: 70 }, headers: { Origin: origin } })).status, 403, 'a browser session cannot post readings either');
  assert.equal((await call(api, '/api/me', { cookie: s.cookie })).body.readings.length, 0);
  assert.equal((await call(api, '/api/me/coach', { method: 'POST', body: { question: 'next' }, headers: { Origin: origin } })).status, 401, 'a forged Origin alone is not enough');
  assert.equal((await call(api, '/api/session/profile', { method: 'POST', cookie: s.cookie, body: { profileId: 'primary' }, headers: { Origin: origin } })).status, 403);
  await call(api, '/api/session', { method: 'DELETE', cookie: s.cookie, headers: { Origin: origin } });
  assert.equal((await call(api, '/api/me', { cookie: s.cookie })).status, 401);
});

test('admin sessions can switch between profiles', async () => {
  const { api } = setup();
  const created = await call(api, '/api/admin/profiles', { method: 'POST', key: ADMIN, body: { name: 'Jordan' } });
  const s = await signIn(api, ADMIN); assert.equal(s.body.role, 'admin');
  assert.equal((await call(api, '/api/me', { cookie: s.cookie })).body.profiles.length, 2);
  await call(api, '/api/session/profile', { method: 'POST', cookie: s.cookie, body: { profileId: created.body.profile.id }, headers: { Origin: origin } });
  assert.equal((await call(api, '/api/me', { cookie: s.cookie })).body.profile.name, 'Jordan');
});

test('AI coach sends only the two scores, keeps its key server-side, and rate-limits per profile', async () => {
  const { api } = setup({ OPENAI_API_KEY: 'sk-test-private-key-0123456789abcd' });
  await call(api, '/api/v1/readings', { method: 'POST', key: SDK, body: { heartRate: 131, spo2: 93, stress: 80, fatigue: 40 } });
  const previous = globalThis.fetch; let payload, calls = 0;
  globalThis.fetch = async (url, options) => { calls++; assert.equal(url, 'https://api.openai.com/v1/responses'); assert.equal(options.headers.Authorization, 'Bearer sk-test-private-key-0123456789abcd'); payload = JSON.parse(options.body);
    return new Response(JSON.stringify({ output: [{ content: [{ type: 'output_text', text: 'Take a comfortable pause.' }] }] }), { status: 200 }); };
  try {
    const r = await call(api, '/api/v1/coach', { method: 'POST', key: SDK, body: { question: 'next' } });
    assert.equal(r.body.mode, 'openai'); assert.equal(payload.store, false);
    const sent = JSON.stringify(payload); assert.match(sent, /stress score: 80/); assert.ok(!sent.includes('131') && !sent.includes('93') && !sent.includes('My profile'));
    assert.ok(!JSON.stringify(r.body).includes('sk-test'));
    for (let i = 0; i < 9; i++) await call(api, '/api/v1/coach', { method: 'POST', key: SDK, body: {}, headers: { 'oai-authenticated-user-id': `u${i}` } });
    assert.equal((await call(api, '/api/v1/coach', { method: 'POST', key: SDK, body: {}, headers: { 'oai-authenticated-user-id': 'fresh' } })).status, 429);
    assert.equal(calls, 10);
  } finally { globalThis.fetch = previous; }
  const { api: noAi } = setup();
  assert.match((await call(noAi, '/api/v1/coach', { method: 'POST', key: SDK, body: {} })).body.message, /waiting for its first/);
});

test('calendar adapts to real scores, auto-adjusts on new readings, and never moves fixed events', async () => {
  const { api } = setup();
  const cal = action => call(api, '/api/me/calendar', { method: 'POST', key: SDK, body: { action } });
  assert.equal((await cal('adapt')).status, 409, 'needs a score first');
  for (const event of DEFAULT_EVENTS) await call(api, '/api/me/calendar', { method: 'POST', key: SDK, body: { action: 'add', event } });
  await cal('auto-on');
  await call(api, '/api/v1/readings', { method: 'POST', key: SDK, body: { stress: 82, fatigue: 75 } });
  const prefs = (await call(api, '/api/v1/me', { key: SDK })).body.prefs;
  assert.equal(prefs.adapted, true); assert.ok(prefs.calendar.some(e => e.type === 'recovery'));
  for (const f of DEFAULT_EVENTS.filter(e => e.fixed)) assert.ok(prefs.calendar.some(e => e.fixed && e.title === f.title && e.start === f.start && e.duration === f.duration));
  const sorted = [...prefs.calendar].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].start >= sorted[i - 1].start + sorted[i - 1].duration);
  const saved = prefs.baseCalendar;
  const restored = (await cal('restore')).body.prefs;
  assert.equal(restored.adapted, false); assert.deepEqual(restored.calendar, saved, 'restore uses the personal source with its saved IDs');
  assert.equal((await cal('nonsense')).status, 400);
});

test('XP persists across days; daily habits reset', async () => {
  const { api } = setup();
  const progress = body => call(api, '/api/me/progress', { method: 'POST', key: SDK, body });
  let p = (await progress({ day: '2026-12-06', checked: ['pause', 'move', 'bogus'], quests: ['checkin'] })).body.prefs;
  assert.deepEqual(p.checked, ['pause', 'move']); assert.equal(p.xp, 70);
  p = (await progress({ day: '2026-12-06', quests: ['checkin'] })).body.prefs; assert.equal(p.xp, 70, 'completing twice does not double XP');
  p = (await progress({ day: '2026-12-07' })).body.prefs; assert.deepEqual(p.checked, []); assert.deepEqual(p.quests, []); assert.equal(p.xp, 70);
});

test('key rotation revokes the old key; SDK_KEY profile rotates via .env only', async () => {
  const { api } = setup();
  const { body } = await call(api, '/api/admin/profiles', { method: 'POST', key: ADMIN, body: { name: 'Rotating' } });
  const rotated = await call(api, '/api/me/rotate-key', { method: 'POST', key: body.secret, body: {} });
  assert.equal(rotated.status, 200); assert.equal((await call(api, '/api/v1/me', { key: body.secret })).status, 401);
  assert.equal((await call(api, '/api/v1/me', { key: rotated.body.secret })).status, 200);
  assert.equal((await call(api, '/api/me/rotate-key', { method: 'POST', key: SDK, body: {} })).status, 409);
});

test('deleting data clears one profile only', async () => {
  const { api } = setup();
  const other = (await call(api, '/api/admin/profiles', { method: 'POST', key: ADMIN, body: { name: 'Other' } })).body.secret;
  await call(api, '/api/v1/readings', { method: 'POST', key: SDK, body: { heartRate: 70 } });
  await call(api, '/api/v1/readings', { method: 'POST', key: other, body: { heartRate: 71 } });
  await call(api, '/api/me/data', { method: 'DELETE', key: SDK });
  assert.equal((await call(api, '/api/v1/me', { key: SDK })).body.readings.length, 0);
  assert.equal((await call(api, '/api/v1/me', { key: other })).body.readings.length, 1);
});

test('key-free sign-in works only on the owner’s own computer', async () => {
  const local = createApi({ store: new ProfileStore(), env: {}, localOwner: true });
  const post = (api, host, o = origin) => api(new Request(`http://${host}/api/session/local`, { method: 'POST', headers: { 'Content-Type': 'application/json', Host: host, Origin: o.replace('localhost:5173', host) }, body: '{}' }));
  const ok = await post(local, 'localhost:5173');
  assert.equal(ok.status, 200); assert.match(ok.headers.get('set-cookie'), /HttpOnly/);
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  const me = await (await local(new Request(origin + '/api/me', { headers: { Cookie: cookie } }))).json();
  assert.equal(me.profile.id, 'primary', 'a first profile is created automatically'); assert.equal(me.role, 'admin');
  assert.equal((await post(local, 'evil.example:5173')).status, 403, 'DNS-rebinding hosts are refused');
  assert.equal((await local(new Request(origin + '/api/session/local', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' }))).status, 403);
  assert.equal((await post(createApi({ store: new ProfileStore(), env: {} }), 'localhost:5173')).status, 403, 'off unless enabled');
  assert.equal((await (await local(new Request(origin + '/api/status'))).json()).localSignIn, true);
});

test('demo mode: no key, pick any listed profile, but no creating, deleting, key rotation or data wipes', async () => {
  const host = 'https://lumi.example';
  const store = new ProfileStore(), api = createApi({ store, env: { API_KEY: ADMIN, DEMO_MODE: 'true' } });
  await store.create({ name: 'Nina Coleman', id: 'sb-nina' }); await store.create({ name: 'Adrian Murphy', id: 'sb-adrian' });
  const r = (path, { method = 'GET', body, cookie, o = host } = {}) => api(new Request(host + path, { method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), Origin: o }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  assert.equal((await (await r('/api/status')).json()).localSignIn, true);
  assert.equal((await r('/api/me')).status, 401, 'nobody is signed in until the app asks');
  const signIn = await r('/api/session/local', { method: 'POST', body: {} });
  assert.equal(signIn.status, 200);
  const setCookie = signIn.headers.get('set-cookie'); assert.match(setCookie, /sb_demo=sb-nina; HttpOnly; SameSite=Strict/); assert.match(setCookie, /Secure/);
  let cookie = setCookie.split(';')[0];
  const me = await (await r('/api/me', { cookie })).json();
  assert.equal(me.profile.id, 'sb-nina'); assert.equal(me.profiles.length, 2, 'the profile list is shown');
  const sw = await r('/api/session/profile', { method: 'POST', body: { profileId: 'sb-adrian' }, cookie });
  assert.equal(sw.status, 200); cookie = sw.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await r('/api/me', { cookie })).json()).profile.id, 'sb-adrian', 'switching works with no server session (serverless-safe)');
  assert.equal((await r('/api/me', { cookie: 'sb_demo=nope' })).status, 401, 'unknown profile ids are ignored');
  assert.equal((await r('/api/admin/profiles', { method: 'POST', body: { name: 'X' }, cookie })).status, 403);
  assert.equal((await r('/api/admin/profiles/sb-nina', { method: 'DELETE', cookie })).status, 403);
  assert.equal((await r('/api/me/rotate-key', { method: 'POST', body: {}, cookie })).status, 403);
  assert.equal((await r('/api/me/data', { method: 'DELETE', cookie })).status, 403);
  assert.equal((await r('/api/session/profile', { method: 'POST', body: { profileId: 'sb-nina' }, cookie, o: 'https://evil.example' })).status, 403, 'cross-site changes are blocked');
  assert.equal(store.list().length, 2);
  const out = await r('/api/session', { method: 'DELETE', cookie });
  assert.match(out.headers.get('set-cookie'), /^sb_demo=; .*Max-Age=0/);
});

test('without DEMO_MODE a hosted site still needs a key', async () => {
  const { api } = setup();
  const r = await api(new Request('https://lumi.example/api/session/local', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://lumi.example' }, body: '{}' }));
  assert.equal(r.status, 403);
  assert.equal((await call(api, '/api/me', { cookie: 'sb_demo=primary' })).status, 401);
});
