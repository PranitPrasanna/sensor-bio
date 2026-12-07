import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryPlan, recoveryNeeds, dueBetween } from '../src/recovery.mjs';
import { DEFAULT_EVENTS } from '../src/twin.mjs';

const overlaps = (a, b) => a.start < b.start + b.duration && b.start < a.start + a.duration;

test('naps and breaks scale with stress, fatigue and sleep', () => {
  assert.equal(recoveryNeeds({ stress: 30, fatigue: 30, sleepHours: 8 }).napMinutes, 0);
  assert.equal(recoveryNeeds({ stress: 30, fatigue: 65 }).napMinutes, 20);
  assert.equal(recoveryNeeds({ stress: 30, fatigue: 85 }).napMinutes, 30);
  assert.equal(recoveryNeeds({ stress: 30, fatigue: 40, sleepHours: 5 }).napMinutes, 20, 'short night → nap');
  assert.ok(recoveryNeeds({ stress: 85 }).breakEvery < recoveryNeeds({ stress: 30 }).breakEvery, 'more stress → more frequent breaks');
  const calm = recoveryPlan({ stress: 25, fatigue: 25, sleepHours: 8 }), stressed = recoveryPlan({ stress: 85, fatigue: 85, sleepHours: 4.5, sleepDebt: 9 });
  assert.ok(!calm.items.some(i => i.kind === 'nap'));
  const nap = stressed.items.find(i => i.kind === 'nap');
  assert.ok(nap && nap.duration === 30 && nap.start >= 13 * 60 && nap.start + nap.duration <= 15 * 60 + 30, 'nap in the early-afternoon window');
  assert.ok(stressed.items.filter(i => i.kind === 'break').length > calm.items.filter(i => i.kind === 'break').length);
  assert.ok(stressed.items.find(i => i.kind === 'sleep').start < calm.items.find(i => i.kind === 'sleep').start, 'earlier wind-down when short on sleep');
});

test('plan items never overlap calendar commitments or each other, and fire once', () => {
  const plan = recoveryPlan({ stress: 80, fatigue: 75 }, DEFAULT_EVENTS);
  for (const i of plan.items) {
    assert.ok(!DEFAULT_EVENTS.some(e => overlaps(i, e)), `${i.title} at ${i.time} overlaps the calendar`);
    assert.ok(!plan.items.some(o => o !== i && overlaps(i, o)), `${i.title} overlaps another item`);
  }
  assert.ok(plan.items.every(i => i.why && i.text && /^\d\d:\d\d$/.test(i.time)));
  const all = dueBetween(plan.items, -1, 1440), halves = [...dueBetween(plan.items, -1, 720), ...dueBetween(plan.items, 720, 1440)];
  assert.equal(halves.length, all.length, 'each reminder fires exactly once across ticks');
});

test('no readings produce no invented recovery plan', () => {
  const p = recoveryPlan({});
  assert.equal(p.needs.level, 'unknown'); assert.deepEqual(p.items, []);
});

test('people can add, edit, move, remove events and skip plan items; fixed clashes are refused', async () => {
  const { ProfileStore } = await import('../src/store.mjs'), { createApi } = await import('../src/api.mjs');
  const store = new ProfileStore(), api = createApi({ store, env: {}, localOwner: true }), origin = 'http://localhost:5173';
  const r = await api(new Request(origin + '/api/session/local', { method: 'POST', headers: { Origin: origin, Host: 'localhost:5173', 'Content-Type': 'application/json' }, body: '{}' }));
  const h = { Cookie: r.headers.get('set-cookie').split(';')[0], Origin: origin, 'Content-Type': 'application/json' };
  const post = async body => { const res = await api(new Request(origin + '/api/me/calendar', { method: 'POST', headers: h, body: JSON.stringify(body) })); return { status: res.status, data: await res.json() }; };
  let { data } = await post({ action: 'add', event: { title: 'Doctor', start: 1020, duration: 30, fixed: true } });
  const doc = data.prefs.calendar.find(e => e.title === 'Doctor'); assert.ok(doc && doc.fixed);
  ({ data } = await post({ action: 'move', id: doc.id, minutes: 15 })); assert.equal(data.prefs.calendar.find(e => e.id === doc.id).start, 1035);
  ({ data } = await post({ action: 'update', id: doc.id, event: { title: 'Dentist', duration: 45 } })); assert.deepEqual([data.prefs.calendar.find(e => e.id === doc.id).title, data.prefs.calendar.find(e => e.id === doc.id).duration], ['Dentist', 45]);
  await post({ action: 'add', event: { title: 'My meeting', start: 540, duration: 30, fixed: true } });
  assert.equal((await post({ action: 'update', id: doc.id, event: { start: 540 } })).status, 409, 'fixed events cannot overlap');
  assert.equal((await post({ action: 'add', event: { title: '', start: 600 } })).status, 400);
  ({ data } = await post({ action: 'remove', id: doc.id })); assert.ok(!data.prefs.calendar.some(e => e.id === doc.id));
  ({ data } = await post({ action: 'skip', id: 'nap' })); assert.deepEqual(data.prefs.skipped, ['nap']);
  ({ data } = await post({ action: 'unskip', id: 'nap' })); assert.deepEqual(data.prefs.skipped, []);
});

test('the avatar evolves with care and data days, through five stages', async () => {
  const { growthPoints, evolution } = await import('../src/evolution.mjs');
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
  assert.equal(evolution(0).key, 'seed'); assert.equal(evolution(600).key, 'radiant'); assert.equal(evolution(10_000).next, null);
  const g = growthPoints({ xp: 40, dataDays: [day(0), day(1), day(2), day(5)] });
  assert.deepEqual([g.days, g.streak, g.points], [4, 3, 40 + 60 + 30]);
  assert.equal(growthPoints({ dataDays: [day(1), day(2)] }).streak, 2, 'streak holds until today’s data arrives');
  assert.ok(evolution(g.points).index >= 1 && evolution(g.points).toNext > 0);
});
