import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptCalendar, baseEvents, eventRules } from '../src/twin.mjs';
import { applyCalendarPlan } from '../src/calendar.mjs';
import { recoveryPlan } from '../src/recovery.mjs';
import { ProfileStore } from '../src/store.mjs';
import { createApi } from '../src/api.mjs';
import { createSensorBio } from '../src/sensorbio.mjs';
import { dayAt } from '../src/availability.mjs';

const task = (id, start, duration, importance = 'normal', strictness = 'flexible', type = 'focus') =>
  ({ id, title: id, start, duration, importance, strictness, fixed: strictness === 'fixed', type });
const noOverlap = events => { for (let i = 1; i < events.length; i++) assert.ok(events[i].start >= events[i - 1].start + events[i - 1].duration, `${events[i - 1].id} overlaps ${events[i].id}`); };

test('higher importance moves ahead of earlier low-importance work while exact times stay protected', () => {
  const source = [task('low', 540, 60, 'low'), task('meeting', 660, 30, 'low', 'fixed', 'meeting'), task('urgent', 840, 60, 'high')];
  const plan = adaptCalendar(85, 85, source);
  assert.ok(plan.events.find(e => e.sourceId === 'urgent').start < plan.events.find(e => e.sourceId === 'low').start);
  assert.deepEqual(plan.events.find(e => e.id === 'meeting'), source[1]);
  assert.ok(plan.events.filter(e => e.type === 'focus').every(e => e.duration <= 30));
  assert.ok(plan.events.some(e => e.type === 'recovery' && e.duration === 20));
  noOverlap(plan.events);
  assert.deepEqual(baseEvents(plan.events, plan.unscheduled), source);
});

test('near-time events obey the 30-minute limit and cannot be silently moved farther or split', () => {
  const source = [task('exact', 600, 30, 'normal', 'fixed', 'meeting'), task('near', 600, 30, 'high', 'near', 'meeting')];
  const p = adaptCalendar(80, 80, source), moved = p.events.find(e => e.sourceId === 'near');
  assert.equal(moved.start, 570); assert.equal(moved.duration, 30); noOverlap(p.events);
  const blocked = adaptCalendar(80, 80, [task('long', 540, 120, 'normal', 'fixed', 'meeting'), task('bounded', 570, 30, 'high', 'near', 'meeting')]);
  assert.equal(blocked.unscheduled.find(e => e.id === 'bounded').duration, 30);
  assert.match(blocked.unscheduled[0].reason, /within 30/);
});

test('flexible meetings remain whole and steady scores still resolve schedule conflicts', () => {
  const source = [task('meeting', 600, 60, 'high', 'flexible', 'meeting'), task('work', 600, 60)];
  for (const scores of [[80, 90], [25, 25]]) {
    const p = adaptCalendar(...scores, source); noOverlap(p.events);
    assert.equal(p.events.filter(e => e.sourceId === 'meeting').length, 1);
    assert.equal(p.events.find(e => e.sourceId === 'meeting').duration, 60);
  }
});

test('overflow retains full original metadata, survives replans, and preserves every minute of work', () => {
  const source = [task('busy', 540, 450, 'normal', 'fixed', 'meeting'), task('big', 600, 120, 'high'), task('small', 700, 60, 'low')];
  const first = adaptCalendar(90, 90, source);
  assert.ok(first.unscheduled.length > 0);
  assert.deepEqual(baseEvents(first.events, first.unscheduled), source);
  const second = adaptCalendar(90, 90, baseEvents(first.events, first.unscheduled));
  assert.deepEqual(second, first);
  for (const t of source.filter(e => !e.fixed)) {
    assert.equal([...first.events.filter(e => e.sourceId === t.id), ...first.unscheduled.filter(e => e.id === t.id)].reduce((sum, e) => sum + e.duration, 0), t.duration);
    assert.equal(eventRules(first.unscheduled.find(e => e.id === t.id) || first.events.find(e => e.sourceId === t.id)).importance, t.importance);
  }
});

test('a legacy split schedule recovers its unscheduled work when upgraded', () => {
  const base = baseEvents([{ id: 'a-1', sourceId: 'a', sourceTitle: 'Work', sourceStart: 600, title: 'Work · 1', start: 630, duration: 30, type: 'focus' }], [{ id: 'a', title: 'Work', duration: 60 }, { id: 'b', title: 'Unplaced', duration: 30 }]);
  assert.equal(base.find(e => e.id === 'a').duration, 90);
  assert.equal(base.find(e => e.id === 'b').start, 540);
  assert.doesNotThrow(() => adaptCalendar(90, 90, base));
});

test('mixed timing and importance rules preserve work and avoid overlaps across varied days', () => {
  for (let day = 0; day < 30; day++) for (const [stress, fatigue] of [[20, 20], [85, 35], [40, 90]]) {
    const source = [task('fixed-am', 540, 30, 'normal', 'fixed', 'meeting'), task('fixed-pm', 780, 60, 'high', 'fixed', 'meeting')];
    for (let i = 0; i < 8; i++) source.push(task(`work-${i}`, 540 + ((day * 7 + i * 11) % 96) * 5, [30, 60, 90][(i + day) % 3], ['high', 'normal', 'low'][i % 3], i % 3 === 0 ? 'near' : 'flexible', i % 4 === 0 ? 'meeting' : 'focus'));
    const plan = adaptCalendar(stress, fatigue, source); noOverlap(plan.events);
    for (const e of source) {
      const pieces = plan.events.filter(x => (x.sourceId || x.id) === e.id), backlog = plan.unscheduled.filter(x => x.id === e.id);
      assert.equal([...pieces, ...backlog].reduce((n, x) => n + x.duration, 0), e.duration);
      if (e.fixed) assert.deepEqual(pieces, [e]);
      if (e.strictness === 'near') assert.ok(pieces.every(x => Math.abs(x.start - e.start) <= 30 && x.duration === e.duration));
    }
    assert.deepEqual(baseEvents(plan.events, plan.unscheduled).sort((a, b) => a.id.localeCompare(b.id)), [...source].sort((a, b) => a.id.localeCompare(b.id)));
  }
});

test('missing scores today never reuse yesterday and local Sensor Bio day labels are respected', () => {
  const now = Date.parse('2026-12-06T02:00:00Z'), base = [task('mine', 600, 60)];
  const p = { prefs: { calendar: base, calendarTimeZone: 'America/Chicago' }, readings: [{ eventId: 'day:2026-12-04', recordedAt: '2026-12-04T12:00:00Z', stress: 90 }] };
  assert.equal(applyCalendarPlan(p, { now }), false); assert.deepEqual(p.prefs.calendar, base); assert.match(p.prefs.calendarSummary, /No data available today/);
  p.readings.push({ eventId: 'day:2026-12-05', recordedAt: '2026-12-05T12:00:00Z', fatigue: 90 });
  assert.equal(applyCalendarPlan(p, { now }), true); assert.ok(p.prefs.calendar.some(e => e.type === 'recovery'));
  assert.deepEqual(p.prefs.baseCalendar, base);
});

test('planner recovery blocks fire through the reminder system without duplicate breaks in that window', () => {
  const calendar = adaptCalendar(90, 90, [task('work', 540, 180)]).events;
  const plan = recoveryPlan({ stress: 90, fatigue: 90 }, calendar);
  const planned = calendar.filter(e => e.type === 'recovery');
  for (const e of planned) assert.equal(plan.items.filter(i => i.id === e.id && i.calendarEvent).length, 1);
  noOverlap(plan.items);
  for (const i of plan.items.filter(i => !i.calendarEvent)) assert.ok(!calendar.some(e => i.start < e.start + e.duration && i.start + i.duration > e.start));
});

test('profile edits, auto-ingestion, reload and overflow edits always use the saved source schedule', async () => {
  const store = new ProfileStore(), { profile, secret } = await store.create({ name: 'Planner' });
  profile.prefs.calendar = [task('busy', 540, 450, 'normal', 'fixed', 'meeting'), task('work', 600, 150, 'low')];
  const other = (await store.create({ name: 'Other' })).profile, otherBefore = structuredClone(other.prefs);
  const api = createApi({ store });
  const post = async body => {
    const r = await api(new Request('http://localhost/api/v1/calendar', { method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', 'X-Time-Zone': 'UTC' }, body: JSON.stringify(body) }));
    return { status: r.status, data: await r.json() };
  };
  assert.equal((await post({ action: 'auto-on' })).status, 200);
  store.ingest(profile, [{ stress: 90, fatigue: 90 }]); // SDK and direct store ingestion use the same planner.
  assert.ok(profile.prefs.unscheduled.some(e => e.id === 'work'));
  let r = await post({ action: 'update', id: 'work', event: { importance: 'high', duration: 60 } });
  assert.equal(r.status, 200); assert.equal(profile.prefs.baseCalendar.find(e => e.id === 'work').duration, 60);
  assert.ok(!profile.prefs.calendar.some(e => e.id === 'sync'), 'sample events never replace a custom schedule');
  const before = structuredClone(profile.prefs);
  for (const event of [{ importance: 'urgent' }, { strictness: 'sometimes' }, { start: 550, strictness: 'fixed' }]) {
    r = await post({ action: 'update', id: 'work', event }); assert.ok([400, 409].includes(r.status)); assert.deepEqual(profile.prefs, before);
  }
  assert.deepEqual(other.prefs, otherBefore);
  const reloaded = new ProfileStore({ data: structuredClone(store.data) }).get(profile.id);
  store.ingest(profile, [{ fatigue: 85 }]); applyCalendarPlan(reloaded);
  assert.deepEqual(profile.prefs.baseCalendar, reloaded.prefs.baseCalendar);
  r = await post({ action: 'remove', id: 'work' }); assert.equal(r.status, 200); assert.ok(!profile.prefs.baseCalendar.some(e => e.id === 'work'));
  assert.equal((await post({ action: 'add', event: { title: 'New', start: 600, duration: 30, importance: 'high', strictness: 'flexible' }, autoCalendar: true })).status, 200);
  assert.ok(profile.prefs.baseCalendar.some(e => e.title === 'New'));
});

test('Sensor Bio sync automatically replans custom events once daily scores have arrived', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-07T00:02:00Z') });
  const store = new ProfileStore(), today = dayAt(Date.now(), 'UTC');
  const { profile } = await store.create({ id: 'sb-person', name: 'Sensor person' });
  Object.assign(profile, { sensorbio: { userId: 'person' } });
  Object.assign(profile.prefs, { autoCalendar: true, calendarTimeZone: 'UTC', calendar: [task('custom', 600, 90, 'high')] });
  const sensor = createSensorBio({ store, client: { biometrics: async () => [], scores: async (id, day) => day === today ? { recovery: { value: 10 } } : null, sleep: async () => null, steps: async () => null } });
  await sensor.sync(profile);
  assert.equal(profile.prefs.adapted, true); assert.equal(profile.prefs.baseCalendar[0].id, 'custom');
  assert.ok(profile.prefs.calendar.filter(e => e.type === 'focus').every(e => e.duration <= 30));
  assert.ok(profile.prefs.calendar.some(e => e.type === 'recovery'));
});
