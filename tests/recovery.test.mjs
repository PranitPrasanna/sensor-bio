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

test('no scores yet still gives a gentle default plan', () => {
  const p = recoveryPlan({});
  assert.equal(p.needs.level, 'steady'); assert.ok(p.items.some(i => i.kind === 'break')); assert.ok(p.items.some(i => i.kind === 'water'));
});
