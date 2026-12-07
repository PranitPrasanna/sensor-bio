import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api.mjs';
import { ProfileStore } from '../src/store.mjs';

const ADMIN = 'sba_test_admin_key_0123456789abcdef0123456789', SDK = 'sbs_test_sdk_key_0123456789abcdef01234567890';
const tick = () => new Promise(r => setTimeout(r, 20));

test('app signs in with a profile key, shows live readings, and isolates profiles for admins', async () => {
  const saved = Object.fromEntries(['document', 'window', 'fetch', 'FormData', 'matchMedia', 'location', 'setInterval'].map(k => [k, globalThis[k]]));
  const store = new ProfileStore();
  const api = createApi({ store, env: { API_KEY: ADMIN, SDK_KEY: SDK } });
  let holdNextMe = false, releaseHeldMe = null;
  let cookie = '';
  const listeners = new Map(), app = { innerHTML: '' }, toast = { textContent: '', classList: { add() {}, remove() {} } };
  const modal = { innerHTML: '', open: false, addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; } };
  globalThis.document = { hidden: false, body: { classList: { add() {}, remove() {} } }, getElementById: id => ({ app, modal, toast })[id] || null,
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(fn); } };
  globalThis.window = { scrollTo() {}, focus() {} };
  globalThis.location = { origin: 'http://localhost:5173' };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.setInterval = () => 0;
  globalThis.FormData = class { constructor(form) { this.v = form.values; } get(k) { return this.v[k] ?? null; } };
  globalThis.fetch = async (path, opts = {}) => {
    const r = await api(new Request('http://localhost:5173' + path, { ...opts, headers: { ...opts.headers, Origin: 'http://localhost:5173', ...(cookie ? { Cookie: cookie } : {}) } }));
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    if (holdNextMe && path === '/api/me') { holdNextMe = false; return new Promise(resolve => { releaseHeldMe = () => resolve(r); }); }
    return r;
  };
  const fire = async (name, event) => { for (const fn of listeners.get(name) || []) await fn(event); await tick(); };
  const click = dataset => fire('click', { target: { closest: () => ({ dataset, classList: { contains: () => false }, disabled: false }) } });
  const submit = (id, values) => fire('submit', { preventDefault() {}, target: { id, values, querySelector: () => ({ disabled: false }) } });
  try {
    await import('../app.js'); await tick(); await tick();
    assert.ok(app.innerHTML.includes('Welcome back.'), 'signed-out users see the sign-in screen');
    await submit('signin-form', { key: 'sk_live_wrong_wrong_wrong_wrong_wrong' });
    assert.ok(app.innerHTML.includes('doesn’t match a profile'));

    await submit('signin-form', { key: SDK });
    assert.ok(app.innerHTML.includes('twin-scene-card')); assert.ok(app.innerHTML.includes('Waiting for your first reading'));
    assert.ok(!/demo|simulat|sample data/i.test(app.innerHTML.replace(/<[^>]*>/g, ' ')), 'no demo or simulated data in visible text');

    assert.ok(!/data-twin3d|twin-avatar|drag-hint|twin-xp/.test(app.innerHTML), 'empty profile has no avatar');
    await click({ page: 'overview' });
    assert.ok(!/goal 7.5|Sleep debt|Team stand-up|Deep work/.test(app.innerHTML));
    await click({ page: 'calendar' });
    assert.ok(!/Team stand-up|Deep work/.test(app.innerHTML));

    // Only yesterday's data: the twin reflects the overall picture; History says there is no data today.
    const sdk = body => api(new Request('http://localhost:5173/api/v1/readings', { method: 'POST', headers: { Authorization: `Bearer ${SDK}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); yesterday.setHours(12, 0, 0, 0);
    await sdk({ heartRate: 64, stress: 90, fatigue: 88, recordedAt: yesterday.toISOString() });
    for (const page of ['twin', 'overview', 'biometrics', 'calendar', 'alerts', 'history', 'plan', 'settings']) {
      await fire('visibilitychange', {}); await click({ page });
      assert.ok(!/undefined|NaN|\[object/.test(app.innerHTML), `${page} renders cleanly with no data today`);
    }
    await click({ page: 'twin' });
    assert.ok(!app.innerHTML.includes('No data available today'), 'the landing page shows the overall picture, not a no-data notice');
    assert.ok(app.innerHTML.includes('overall, last 1 day') && app.innerHTML.includes('>90<'), 'twin reflects recent stress');
    await click({ page: 'history' }); assert.ok(app.innerHTML.includes('No data available today'));
    await click({ page: 'overview' }); assert.ok(!app.innerHTML.includes('>90<'), 'today’s rings never show yesterday as today'); assert.ok(!app.innerHTML.includes('Log a reading'), 'no manual entry');

    // A device sends readings with the profile key; the dashboard reflects them.
    await api(new Request('http://localhost:5173/api/v1/readings', { method: 'POST', headers: { Authorization: `Bearer ${SDK}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ heartRate: 76, spo2: 97, stress: 82, fatigue: 40, steps: 3200 }) }));
    await fire('visibilitychange', {}); await click({ page: 'twin' }); await click({ action: 'adapt-calendar' });
    assert.ok(app.innerHTML.includes('data-mood="stressed"')); assert.ok(app.innerHTML.includes('overall, last 2 days'));
    await click({ page: 'overview' }); assert.ok(app.innerHTML.includes('>82<'), 'today’s stress on the overview');
    await click({ page: 'alerts' }); assert.ok(app.innerHTML.includes('Your stress is rising'));
    await click({ page: 'calendar' }); assert.ok(app.innerHTML.includes('Mindful reset'));
    await click({ action: 'add-event' });
    assert.ok(modal.innerHTML.includes('name="importance"') && modal.innerHTML.includes('name="strictness"'));
    await fire('submit', { preventDefault() {}, target: { id: 'event-form', dataset: {}, values: { title: 'My important work', start: '09:30', duration: '60', type: 'focus', importance: 'high', strictness: 'near', autoCalendar: 'on' } } });
    const savedEvent = store.get('primary').prefs.baseCalendar.find(e => e.title === 'My important work');
    assert.equal(savedEvent.importance, 'high'); assert.equal(savedEvent.strictness, 'near'); assert.equal(savedEvent.duration, 60);
    assert.ok(store.get('primary').prefs.autoCalendar);
    assert.ok(app.innerHTML.includes('High importance') && app.innerHTML.includes('±30 min'));

    // A walk with an unknown starting count must not be verified against a made-up zero.
    const date = new Date();
    store.get('primary').prefs.day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    store.get('primary').prefs.habitLog = { walk: { proof: 'pending', at: date.toISOString() } };
    await fire('visibilitychange', {}); await click({ page: 'plan' }); await tick();
    assert.ok(!store.get('primary').prefs.checked.includes('walk'), 'missing start steps never auto-complete a walk');
    assert.ok(app.innerHTML.includes('starting step count unavailable'));
    assert.ok(!app.innerHTML.includes('now +3,200'));

    // A later device reading is checked like any other.
    await sdk({ heartRate: 121, context: 'resting' }); await fire('visibilitychange', {}); await click({ page: 'alerts' });
    assert.ok(app.innerHTML.includes('Resting heart rate is elevated'));

    // Background corrections must render even if the record count and newest ID do not change.
    await click({ page: 'history' });
    const newestId = store.get('primary').readings.at(-1).id;
    store.get('primary').readings[0].heartRate = 99;
    await fire('visibilitychange', {});
    assert.ok(app.innerHTML.includes('99<small'), 'a corrected historical value reaches the visible app without clicking another page');
    assert.equal(store.get('primary').readings.at(-1).id, newestId);

    // Admin: create a second profile and confirm it starts empty.
    await click({ action: 'signout' }); assert.ok(app.innerHTML.includes('Welcome back.'));
    await submit('signin-form', { key: ADMIN });
    await submit('profile-form', { name: 'Sam Rivera' });
    assert.match(modal.innerHTML, /sk_live_[0-9a-f]{48}/); await click({ page: 'history' });
    assert.ok(app.innerHTML.includes('Sam Rivera')); assert.ok(app.innerHTML.includes('Your first reading starts here'));
    await click({ page: 'twin' });
    assert.ok(!/data-twin3d|twin-avatar|drag-hint|twin-xp/.test(app.innerHTML), 'switching to an empty profile removes the previous avatar');
    await click({ profile: 'primary' }); await click({ page: 'history' });
    assert.ok(app.innerHTML.includes('121'), 'switching back shows the primary profile’s own readings');
    // A delayed response for the old profile must not overwrite a newly selected profile.
    const other = store.list().find(p => p.name === 'Sam Rivera');
    holdNextMe = true; await fire('visibilitychange', {});
    assert.ok(releaseHeldMe, 'the old profile response is pending');
    await click({ profile: other.id });
    assert.ok(app.innerHTML.includes('Sam Rivera'));
    releaseHeldMe(); releaseHeldMe = null; await tick(); await tick();
    assert.ok(app.innerHTML.includes('Sam Rivera'), 'late data from the previous profile is ignored');

  } finally { if (releaseHeldMe) { releaseHeldMe(); await tick(); } Object.assign(globalThis, saved); }
});
