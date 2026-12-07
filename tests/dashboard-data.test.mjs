import test from 'node:test';
import assert from 'node:assert/strict';
import { computeInsights, stressDetail } from '../src/insights.mjs';
import { ProfileStore } from '../src/store.mjs';
import { adaptCalendar, copyEvents } from '../src/twin.mjs';
import { renderTwin } from '../src/twin-ui.mjs';

const now = Date.parse('2026-12-07T18:00:00Z');
const daily = (daysAgo, fields) => {
  const date = new Date(now - daysAgo * 864e5).toISOString().slice(0, 10);
  return { recordedAt: `${date}T12:00:00Z`, eventId: `day:${date}`, ...fields };
};

test('missing sleep target and missing score history never invent personal numbers', () => {
  const empty = computeInsights([], { now, timeZone: 'UTC' });
  assert.equal(empty.today.stress, null); assert.equal(empty.today.fatigue, null);
  assert.equal(empty.sleepTarget, null); assert.equal(empty.sleepDebt, null);
  const sleep = computeInsights([daily(0, { sleepHours: 5 })], { now, timeZone: 'UTC' });
  assert.equal(sleep.today.sleepHours, 5); assert.equal(sleep.sleepDebt, null);
  assert.ok(!sleep.notes.some(n => n.includes('Sleep debt')));
});

test('unrelated data days cannot qualify a thin stress baseline', () => {
  const readings = [daily(4, { steps: 8000 }), daily(3, { sleepHours: 8 }), daily(2, { hrv: 60 }), daily(1, { hrv: 55 }), daily(0, { hrv: 35 })];
  const insight = computeInsights(readings, { now, timeZone: 'UTC' });
  assert.equal(insight.baselineReady, true);
  assert.equal(insight.today.stress, null, 'only two prior HRV days');
  readings.unshift(daily(5, { hrv: 65 }));
  assert.ok(computeInsights(readings, { now, timeZone: 'UTC' }).today.stress > 50);
  assert.equal(stressDetail({ restingHr: 70 }, { days: 7, hrvDays: 7, hrv: 60, restingHrDays: 0, restingHr: null }), null);
});

test('personal estimates vary by profile and retain their estimate label overall', () => {
  const readings = base => [daily(3, { hrv: base }), daily(2, { hrv: base }), daily(1, { hrv: base }), daily(0, { hrv: 40 })];
  const a = computeInsights(readings(80), { now, timeZone: 'UTC' });
  const b = computeInsights(readings(30), { now, timeZone: 'UTC' });
  assert.ok(a.today.stress > b.today.stress);
  assert.equal(a.cumulative.stressEstimated, true);
  const reported = computeInsights([daily(0, { stress: 0, fatigue: 0 })], { now, timeZone: 'UTC' });
  assert.equal(reported.today.stress, 0); assert.equal(reported.today.fatigue, 0);
  assert.equal(reported.today.stressBasis, 'reported');
  assert.equal(reported.cumulative.stressEstimated, false);
});

test('fresh profiles have no sample calendar and legacy sample days are retired', async () => {
  const store = new ProfileStore();
  const { profile } = await store.create({ name: 'Empty' });
  assert.deepEqual(profile.prefs.calendar, []);
  const legacy = structuredClone(store.data);
  legacy.profiles[0].prefs.calendar = copyEvents();
  assert.deepEqual(new ProfileStore({ data: legacy }).list()[0].prefs.calendar, []);
  const adapted = adaptCalendar(90, 90, copyEvents());
  legacy.profiles[0].prefs = { calendar: adapted.events, baseCalendar: copyEvents(), unscheduled: adapted.unscheduled, adapted: true };
  const cleaned = new ProfileStore({ data: legacy }).list()[0].prefs;
  assert.deepEqual(cleaned.calendar, []); assert.deepEqual(cleaned.baseCalendar, []);
});

test('personal changes to a starter schedule survive reload', async () => {
  const store = new ProfileStore();
  const { profile } = await store.create({ name: 'Personal' });
  for (const mutate of [
    events => { events[0].title = 'My appointment'; },
    events => { events[1].strictness = 'near'; },
    events => { events.push({ id: 'own', title: 'My event', start: 1100, duration: 30, type: 'personal', fixed: true }); },
  ]) {
    profile.prefs.calendar = copyEvents(); mutate(profile.prefs.calendar);
    const before = structuredClone(profile.prefs.calendar);
    assert.deepEqual(new ProfileStore({ data: structuredClone(store.data) }).list()[0].prefs.calendar, before);
  }
});

test('empty and insufficient-data avatar states contain no 2D or 3D avatar', () => {
  for (const hadDataBefore of [false, true]) {
    const html = renderTwin({ twin: { hasScores: false, overall: true, hadDataBefore } }, { twinName: 'Sprout', source: 'sensorbio' });
    assert.ok(!/data-twin3d|twin-avatar|drag-hint|twin-xp|STAGE/.test(html));
    assert.ok(html.includes('Sync Sensor Bio'));
  }
});
