// Recovery plan: naps, breaks and health reminders placed into free time around the day's calendar,
// sized by stress, fatigue and sleep. Pure functions; used by the app and its tests.
// Times are minutes after local midnight.

const fmt = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const DAY_START = 8 * 60, DAY_END = 21 * 60;

/** Stress, fatigue and sleep → how much recovery the day needs. Missing scores are treated as unknown, not as calm. */
export function recoveryNeeds({ stress = null, fatigue = null, sleepHours = null, sleepDebt = null } = {}) {
  const s = stress ?? 50, f = fatigue ?? 50;
  const shortNight = sleepHours != null && sleepHours < 6, debt = sleepDebt != null && sleepDebt >= 3;
  // Nap: tired or short on sleep. 20 min is the "power nap" sweet spot; 30 only when very tired (longer naps cause grogginess).
  const napMinutes = f >= 80 || (shortNight && f >= 60) ? 30 : f >= 60 || shortNight || debt ? 20 : 0;
  // Breaks: more often and longer as stress rises.
  const breakEvery = s >= 75 ? 60 : s >= 60 ? 75 : s >= 40 ? 90 : 120;
  const breakMinutes = s >= 75 || f >= 75 ? 10 : 5;
  const level = s >= 75 || f >= 80 ? 'high' : s >= 60 || f >= 60 || shortNight || debt ? 'raised' : 'steady';
  return { level, napMinutes, breakEvery, breakMinutes, windDown: debt || shortNight || f >= 70 ? 21 * 60 : 21 * 60 + 30, stress, fatigue, shortNight, debt };
}

const BREAKS = {
  high: [['breathe', 'Box breathing', 'Breathe in 4 · hold 4 · out 4 · hold 4, for a few rounds.'], ['walk', 'Step outside', 'A slow walk and some daylight help bring stress down.'], ['stretch', 'Shoulder & neck release', 'Roll your shoulders and loosen your jaw.']],
  raised: [['stretch', 'Stretch break', 'Stand up, reach overhead, loosen your back.'], ['breathe', 'Slow breathing', 'Six slow breaths, longer out than in.'], ['walk', 'Walk & water', 'A short walk, then a glass of water.']],
  steady: [['walk', 'Move a little', 'Stand up and walk around for a few minutes.'], ['stretch', 'Stretch break', 'Reach, twist, and reset your posture.']],
};

/**
 * Build today's plan. `events` are calendar blocks ({start, duration}); plan items never overlap them.
 * Returns items sorted by time: { id, kind, title, text, why, start, duration, time }.
 */
export function recoveryPlan(inputs = {}, events = []) {
  const n = recoveryNeeds(inputs), busy = events.map(e => [e.start, e.start + e.duration]);
  if (![inputs.stress, inputs.fatigue, inputs.sleepHours, inputs.sleepDebt].some(Number.isFinite)) return { needs: { ...n, level: 'unknown' }, items: [] };
  // Planner-reserved recovery blocks are the same reminders, not a second layer of breaks.
  const planned = events.filter(e => e.type === 'recovery' && !e.fixed);
  const items = planned.map(e => ({ ...e, calendarEvent: true, kind: 'break', time: fmt(e.start),
    text: 'Step away if you can and take a quiet pause.', why: e.why || 'Recovery time protected in your adapted schedule.' }));
  const free = (start, dur) => start >= DAY_START && start + dur <= 22 * 60 && !busy.some(([a, b]) => start < b && start + dur > a);
  const place = (from, to, dur) => { for (let t = Math.ceil(from / 5) * 5; t + dur <= to; t += 5) if (free(t, dur)) return t; return null; };
  const add = (item, from, to) => { const start = place(from, to, item.duration); if (start === null) return false; items.push({ ...item, start, time: fmt(start) }); busy.push([start, start + item.duration]); return true; };
  const why = [n.stress != null ? `stress ${n.stress}` : null, n.fatigue != null ? `fatigue ${n.fatigue}` : null].filter(Boolean).join(', ') || 'no scores yet';

  // Nap: early afternoon dip (13:00–15:30); never late enough to hurt tonight's sleep.
  if (n.napMinutes) add({ id: 'nap', kind: 'nap', title: `${n.napMinutes}-minute nap`, duration: n.napMinutes,
    text: 'Lie down somewhere quiet and set an alarm. Short naps restore alertness without grogginess.',
    why: n.shortNight ? `Short night (${inputs.sleepHours} h) and ${why}.` : n.debt ? `Sleep debt of ${inputs.sleepDebt} h this week and ${why}.` : `Fatigue is high (${n.fatigue}).` }, 13 * 60, 15 * 60 + 30);

  // Breaks through the working day.
  const kinds = BREAKS[n.level];
  for (let t = DAY_START + n.breakEvery, i = 0; t < 18 * 60; t += n.breakEvery, i++) {
    if (planned.some(e => e.start <= t + 30 && e.start + e.duration >= t - 15)) continue;
    const [kind, title, text] = kinds[i % kinds.length];
    add({ id: `break-${i}`, kind: 'break', sub: kind, title, text, duration: n.breakMinutes, why: n.level === 'steady' ? 'A regular reset keeps you fresh.' : `Every ${n.breakEvery} min because of ${why}.` }, t - 15, t + 30);
  }
  // Health reminders.
  for (const [i, t] of [10 * 60, 12 * 60 + 30, 15 * 60 + 30].entries()) add({ id: `water-${i}`, kind: 'water', title: 'Drink some water', text: 'A full glass. Mild dehydration can feel like tiredness.', duration: 1, why: 'Hydration reminder.' }, t, t + 45);
  if (n.level !== 'steady') add({ id: 'checkin', kind: 'checkin', title: 'How are you feeling?', text: 'A quick check-in: note your energy and mood. If you feel unwell, take it easy.', duration: 1, why: `Your body is under more load than usual (${why}).` }, 16 * 60, 17 * 60);
  add({ id: 'caffeine', kind: 'caffeine', title: 'Last call for caffeine', text: 'Switch to water or herbal tea to protect tonight’s sleep.', duration: 1, why: n.debt || n.shortNight ? 'You’re short on sleep this week.' : 'Caffeine lingers for hours.' }, 14 * 60, 15 * 60);
  add({ id: 'wind-down', kind: 'sleep', title: 'Start winding down', text: 'Dim the lights, put screens away, and get ready for bed.', duration: 1, why: n.windDown < 21 * 60 + 30 ? 'An earlier night to catch up on sleep.' : 'A steady bedtime routine.' }, n.windDown, n.windDown + 30);
  return { needs: n, items: items.sort((a, b) => a.start - b.start) };
}

/** Items due between two minute marks (exclusive start, inclusive end), for firing reminders. */
export const dueBetween = (items, fromMin, toMin) => items.filter(i => i.start > fromMin && i.start <= toMin);
