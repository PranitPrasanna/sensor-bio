import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptCalendar, DEFAULT_EVENTS, twinState, copyEvents } from '../src/twin.mjs';
import { renderTwin, renderCalendar, profileModalContent, renderSignIn } from '../src/twin-ui.mjs';

test('twin states distinguish stress, fatigue, and their combination', () => {
  for (const [s, f, m] of [[0, 0, 'balanced'], [64, 69, 'balanced'], [65, 0, 'stressed'], [0, 70, 'tired'], [65, 70, 'overloaded'], [100, 100, 'overloaded']]) assert.equal(twinState(s, f).key, m);
  for (const [s, f] of [[NaN, 0], [0, 101], [-1, 0], ['65', 30]]) assert.throws(() => twinState(s, f));
});

test('planner preserves fixed commitments and all work across a matrix of scores', () => {
  for (let stress = 0; stress <= 100; stress += 5) for (let fatigue = 0; fatigue <= 100; fatigue += 5) {
    const { events, unscheduled } = adaptCalendar(stress, fatigue, copyEvents());
    for (const fixed of DEFAULT_EVENTS.filter(e => e.fixed)) assert.deepEqual(events.find(e => e.id === fixed.id), fixed);
    for (let i = 1; i < events.length; i++) assert.ok(events[i].start >= events[i - 1].start + events[i - 1].duration, `Overlap at ${stress}/${fatigue}`);
    const work = events.filter(e => !e.fixed && e.type !== 'recovery').reduce((a, e) => a + e.duration, 0) + unscheduled.reduce((a, e) => a + e.duration, 0);
    assert.equal(work, 240); assert.equal(new Set(events.map(e => e.id)).size, events.length);
  }
});

test('adaptation adds recovery and smaller focus blocks without duplicating on rerun', () => {
  const first = adaptCalendar(80, 85, copyEvents()), second = adaptCalendar(80, 85, first.events);
  assert.equal(first.adapted, true); assert.equal(first.unscheduled.length, 0);
  assert.ok(first.events.some(e => e.type === 'recovery' && e.duration === 20));
  assert.ok(first.events.filter(e => e.type === 'focus').every(e => e.duration <= 30));
  assert.deepEqual(second, first);
  assert.deepEqual(adaptCalendar(30, 30, copyEvents()).events, DEFAULT_EVENTS);
});

test('a fixed recovery appointment is kept, not replaced by planner breaks', () => {
  const source = [...copyEvents(), { id: 'physio', title: 'Physio', start: 1020, duration: 45, fixed: true, type: 'recovery' }];
  for (const [s, f] of [[80, 40], [10, 10]]) assert.ok(adaptCalendar(s, f, source).events.some(e => e.id === 'physio'));
});

test('fully booked calendars explicitly report work that cannot fit', () => {
  const source = [{ id: 'full', title: 'Fixed day', start: 540, duration: 540, fixed: true, type: 'meeting' }, { id: 'task', title: 'Important flexible task', start: 540, duration: 60, fixed: false, type: 'focus' }];
  const result = adaptCalendar(90, 90, source); assert.equal(result.unscheduled[0].duration, 60); assert.equal(result.events.length, 1);
  assert.throws(() => adaptCalendar(90, 90, [...source, { id: 'overlap', title: 'Overlap', start: 600, duration: 30, fixed: true, type: 'meeting' }]), /overlap/);
});

const view = (over = {}) => ({ live: true, readingCount: 0, lastReadingAt: null, latest: {},
  twin: { stress: null, fatigue: null, hasScores: false, scoresAt: null, quests: [], xp: 0, calendar: copyEvents(), unscheduled: [], adapted: false, calendarSummary: '', coachText: '', coachMode: 'rules', autoCalendar: false, ...over } });

test('views escape user text and show a waiting state before any data', () => {
  const profile = { id: 'test', name: '<script>alert(1)</script>', initials: 'T', twinName: '<img src=x>', color: 'sage', keyHint: 'sk_live_…abcd', readingCount: 0 };
  const twin = renderTwin(view(), profile), calendar = renderCalendar(view(), profile);
  assert.ok(twin.includes('&lt;img src=x&gt;')); assert.ok(!twin.includes('<img src=x>')); assert.ok(!twin.includes('<script>')); assert.ok(twin.includes('Waiting for your first reading'));
  assert.ok(!/data-twin3d|twin-avatar|drag-hint|twin-xp|STAGE/.test(twin), 'no avatar, mood, or growth before data');
  assert.ok(!renderSignIn({}).includes('data-twin3d'), 'signed-out screen has no data-backed avatar');
  assert.ok(!/simulat|demo/i.test((twin + calendar).replace(/<[^>]*>/g, ' ')), 'no simulation language in visible text');
  assert.ok(calendar.includes('disabled')); assert.ok(calendar.includes('Team stand-up'));
  const live = renderTwin(view({ stress: 81, fatigue: 30, hasScores: true, scoresAt: new Date().toISOString() }), profile);
  assert.ok(live.includes('data-mood="stressed"')); assert.ok(live.includes('>81<'));
  const modal = profileModalContent({ role: 'admin', profile, profiles: [profile] });
  assert.ok(modal.includes('&lt;script&gt;')); assert.ok(modal.includes('profile-form'));
  assert.ok(!profileModalContent({ role: 'profile', profile }).includes('profile-form'));
  assert.ok(renderSignIn({ profiles: 2, aiConfigured: false }, '<b>bad</b>').includes('&lt;b&gt;'));
});
