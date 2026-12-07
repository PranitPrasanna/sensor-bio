import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickHabits, HABIT_IDS, HABITS_PER_DAY } from '../src/habits.mjs';

const ids = hs => hs.map(h => h.id);

test('no data still gives three general habits', () => {
  const hs = pickHabits();
  assert.equal(hs.length, HABITS_PER_DAY);
  assert.deepEqual(ids(hs).sort(), ['pause', 'sleep', 'walk']);
  assert.ok(hs.every(h => !h.goal), 'no made-up step target without a baseline');
});

test('HR up + HRV down swaps training for an easy day and breathing', () => {
  const hs = ids(pickHabits({ stress: 72, fatigue: 65, hrvPct: -18, restingHrBpm: 5 }));
  assert.ok(hs.includes('easy') && hs.includes('breathe'));
  assert.ok(!hs.includes('move'));
});

test('short night with fatigue suggests a nap; sleep debt brings the bedtime habit with a time', () => {
  assert.ok(ids(pickHabits({ fatigue: 68, sleepHours: 5.2 })).includes('nap'));
  const sleep = pickHabits({ sleepDebt: 4, windDown: 21 * 60 }).find(h => h.id === 'sleep');
  assert.match(sleep.why, /4 h short.*9:00 pm/);
});

test('rested day keeps a step goal from the personal baseline', () => {
  const move = pickHabits({ stress: 40, fatigue: 35, baseSteps: 8730, steps: 3000 }).find(h => h.id === 'move');
  assert.deepEqual(move.goal, { field: 'steps', target: 8730, value: 3000 });
});

test('completed habits stay listed when the data changes', () => {
  const hs = ids(pickHabits({ stress: 85, fatigue: 85, hrvPct: -25, restingHrBpm: 6 }, ['move']));
  assert.ok(hs.includes('move'));
  assert.equal(hs.length, HABITS_PER_DAY);
});

test('every suggestion is a valid server habit id', () => {
  for (const s of [0, 50, 90]) for (const f of [0, 50, 90])
    for (const h of pickHabits({ stress: s, fatigue: f, sleepHours: 5, sleepDebt: 3, hrvPct: -20, restingHrBpm: 4 })) assert.ok(HABIT_IDS.includes(h.id));
});

test('every browser module is served locally, on Vercel and in the Worker build', async () => {
  const { readFile } = await import('node:fs/promises');
  const [app, server, vercel, build] = await Promise.all(['app.js', 'server.mjs', 'tools/vercel-static.mjs', 'build.mjs'].map(f => readFile(f, 'utf8')));
  for (const [, mod] of app.matchAll(/from '\.\/(src\/[\w-]+\.mjs)'/g)) {
    assert.ok(server.includes(`'/${mod}'`), `server.mjs does not serve ${mod}`);
    assert.ok(vercel.includes(`'${mod}'`), `vercel-static.mjs does not copy ${mod}`);
    assert.ok(build.includes(`'${mod}'`), `build.mjs does not embed ${mod}`);
  }
});

test('every habit has an activity with proof, and breathing phases follow the pattern', async () => {
  const { HABIT_ACTIVITY, activityLabel, breathPhase } = await import('../src/habits.mjs');
  for (const id of HABIT_IDS) { assert.ok(HABIT_ACTIVITY[id]?.type, `${id} has an activity`); assert.ok(activityLabel(id), `${id} has a label`); }
  assert.deepEqual([0, 3.9, 4, 9.9, 10].map(t => breathPhase([4, 0, 6, 0], t).phase), ['in', 'in', 'out', 'out', 'in']);
  assert.deepEqual([0, 4, 8, 12].map(t => breathPhase([4, 4, 4, 4], t).phase), ['in', 'hold', 'out', 'rest']);
});

test('the server keeps habit proof, rejects unknown kinds, and resets it each day', async () => {
  const { ProfileStore } = await import('../src/store.mjs');
  const store = new ProfileStore({ kind: 'memory' });
  const { profile } = await store.create({ name: 'Test' });
  store.updateProgress(profile, { day: '2026-12-06', checked: ['breathe'], habitLog: { breathe: { proof: 'guided', at: '2026-12-06T10:00:00Z', note: '3 min' }, nap: { proof: 'magic' }, bogus: { proof: 'timer' } } });
  assert.deepEqual(Object.keys(profile.prefs.habitLog), ['breathe']);
  assert.equal(profile.prefs.habitLog.breathe.note, '3 min');
  store.updateProgress(profile, { day: '2026-12-07' });
  assert.deepEqual(profile.prefs.habitLog, {});
});
