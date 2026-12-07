// Daily habits chosen from the person's own data: stress, fatigue, sleep, HRV, resting HR and steps.
// Pure functions; used by the browser app (to pick and show habits) and the server (to validate ids).
// Picks follow common HRV-guided recovery practice: on strained days swap hard effort for easy movement,
// breathing and rest; on recovered days keep movement and routine.

const fmt = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m >= 720 ? 'pm' : 'am'}`;

/** Every habit the app can suggest. `xp` is fixed server-side (20 per habit). */
export const HABIT_POOL = {
  breathe:  { icon: 'leaf',    color: 'green',  title: 'Slow breathing, 5 minutes', text: 'Breathe in for 4, out for 6. Longer out-breaths calm the stress response.', tag: '5 min · Calm' },
  pause:    { icon: 'leaf',    color: 'green',  title: 'Make room for a mindful pause', text: 'Take 5 quiet minutes to slow down and check in with yourself.', tag: '5 min · Mindfulness' },
  easy:     { icon: 'steps',   color: 'blue',   title: 'Keep exercise easy today', text: 'Swap hard training for an easy walk, yoga or light cycling.', tag: 'Today · Recovery' },
  walk:     { icon: 'steps',   color: 'blue',   title: 'Gentle 15-minute walk', text: 'Easy pace, ideally outside. Light movement helps recovery more than sitting still.', tag: '15 min · Movement' },
  move:     { icon: 'steps',   color: 'blue',   title: 'Move in a way that feels good', text: 'Reach your usual step count with walks or anything active you enjoy.', tag: 'Your pace · Movement' },
  nap:      { icon: 'moon',    color: 'purple', title: 'Take a short nap', text: '20 minutes, early afternoon, alarm set. Longer naps can leave you groggy.', tag: 'Afternoon · Rest' },
  sleep:    { icon: 'moon',    color: 'purple', title: 'Set yourself up for restful sleep', text: 'Choose a consistent bedtime and give yourself time to wind down.', tag: 'This evening · Rest' },
  caffeine: { icon: 'clock',   color: 'peach',  title: 'No caffeine after 2 pm', text: 'Caffeine stays in your system for hours and makes sleep lighter.', tag: 'Afternoon · Sleep' },
  hydrate:  { icon: 'drop',    color: 'blue',   title: 'Drink water through the day', text: 'Aim for a glass with each meal and one between. Dehydration raises heart rate.', tag: 'All day · Hydration' },
  daylight: { icon: 'sun',     color: 'peach',  title: 'Get morning daylight', text: '10 minutes outside before noon helps set your body clock for better sleep.', tag: 'Morning · Rhythm' },
};
export const HABIT_IDS = Object.keys(HABIT_POOL);
export const HABITS_PER_DAY = 3;

/**
 * Choose today's habits.
 * inputs: { stress, fatigue, sleepHours, sleepDebt, hrvPct, restingHrBpm, steps, baseSteps, windDown }
 *   stress/fatigue 0-100 (50 = usual); hrvPct = today's HRV vs baseline in %; restingHrBpm = difference in bpm;
 *   windDown = minutes after midnight to start winding down (from the recovery plan).
 * keep: habit ids already completed today; they stay on the list so progress never disappears.
 * Returns [{ id, ...HABIT_POOL[id], why, goal? }] of length HABITS_PER_DAY.
 */
export function pickHabits(inputs = {}, keep = []) {
  const { stress = null, fatigue = null, sleepHours = null, sleepDebt = null, hrvPct = null, restingHrBpm = null, steps = null, baseSteps = null, windDown = null } = inputs;
  const s = stress ?? 50, f = fatigue ?? 50;
  const hrvDown = hrvPct != null && hrvPct <= -10, hrUp = restingHrBpm != null && restingHrBpm >= 3;
  const strained = hrvDown && hrUp; // HR up + HRV down: classic sympathetic-strain pattern
  const shortNight = sleepHours != null && sleepHours < 6, debt = sleepDebt != null && sleepDebt >= 2;
  const stepGoal = Number.isFinite(baseSteps) && baseSteps > 0 ? Math.round(baseSteps) : null;
  const known = stress != null || fatigue != null || hrvPct != null || sleepHours != null;

  const c = []; // [id, priority, why, extra]
  const add = (id, p, why, extra = {}) => c.push([id, p, why, extra]);

  // Stress side
  if (s >= 60 || hrvDown) add('breathe', 60 + (s - 50) + (hrvDown ? 15 : 0),
    hrvDown ? `HRV is ${Math.abs(hrvPct)}% below your usual${s >= 60 ? ` and stress is ${s}` : ''}.` : `Stress is ${s}, above your usual.`);
  else add('pause', 30, known ? 'A small daily reset keeps stress in check.' : 'A simple way to start building the habit.');

  // Fatigue / load side
  if (f >= 70 || strained) add('easy', 70 + (f - 50) + (strained ? 20 : 0),
    strained ? `Resting heart rate is up ${restingHrBpm} bpm and HRV is down: your body is still recovering.` : `Fatigue is ${f}. Hard training now slows recovery.`);
  else if (f >= 55 || hrUp) add('walk', 45 + (f - 50),
    hrUp ? `Resting heart rate is ${restingHrBpm} bpm above usual. Keep movement light.` : `Fatigue is ${f}, a bit above usual.`);
  else if (stepGoal != null) add('move', 40, `You usually get about ${stepGoal.toLocaleString('en-US')} steps. Your device tracks this one.`, { goal: { field: 'steps', target: stepGoal, value: steps } });
  else add('walk', 40, 'Optional gentle movement while your device builds your personal step baseline.');

  // Sleep side
  if (shortNight && f >= 55) add('nap', 75 + (f - 50), `Short night (${sleepHours} h) and fatigue ${f}.`);
  if (shortNight || debt) add('sleep', 65 + (debt ? sleepDebt * 3 : 0),
    debt ? `You're ${sleepDebt} h short on sleep this week.${windDown ? ` Start winding down at ${fmt(windDown)}.` : ''}` : `Last night was ${sleepHours} h.${windDown ? ` Start winding down at ${fmt(windDown)}.` : ''}`);
  else add('sleep', 25, sleepHours != null ? `You slept ${sleepHours} h. A steady bedtime keeps it that way.` : 'A steady bedtime supports everything else.');
  if (shortNight || debt) add('caffeine', 50 + (debt ? sleepDebt * 2 : 0), 'Protect tonight’s sleep to pay back sleep debt.');
  if (hrUp) add('hydrate', 45 + restingHrBpm * 2, `Resting heart rate is ${restingHrBpm} bpm above usual; fluids help.`);
  add('daylight', 20, 'Morning light helps you fall asleep at a steady time.');

  // One habit per theme (calm / movement / rest), highest priority first, then fill.
  const theme = { breathe: 'calm', pause: 'calm', easy: 'move', walk: 'move', move: 'move', nap: 'rest', sleep: 'rest', caffeine: 'rest', hydrate: 'other', daylight: 'other' };
  const ranked = [...new Map(c.sort((a, b) => b[1] - a[1]).map(x => [x[0], x])).values()];
  const out = [], seen = new Set();
  const take = ([id, , why, extra]) => { if (out.length < HABITS_PER_DAY && !out.some(h => h.id === id)) { out.push({ id, ...HABIT_POOL[id], why, ...extra }); seen.add(theme[id]); } };
  for (const id of keep.filter(id => HABIT_POOL[id])) take(ranked.find(x => x[0] === id) || [id, 0, 'Completed today.', {}]);
  for (const x of ranked) if (!seen.has(theme[x[0]])) take(x);
  for (const x of ranked) take(x);
  return out;
}

/**
 * What each habit asks you to actually do, and what counts as proof. The app runs the activity;
 * a habit is completed only by finishing it, never by ticking a box.
 *   breathing  guided paced-breathing session (pattern in seconds: in, hold, out, hold)
 *   timer      timed activity with step-by-step prompts; optional photo instead of the timer
 *   walk       timed walk, verified by the wearable's step count rising (or a photo if it can't sync)
 *   steps      verified only by the wearable reaching today's step goal
 *   plan       pick a bedtime and finish the wind-down steps
 *   checkin    honest yes/no check-in, available from a set time
 *   counter    log each glass until the target
 */
export const HABIT_ACTIVITY = {
  breathe:  { type: 'breathing', minutes: 5, pattern: [4, 0, 6, 0], start: 'Start guided breathing', proof: 'Guided breathing' },
  pause:    { type: 'breathing', minutes: 5, pattern: [4, 4, 4, 4], start: 'Start box breathing', proof: 'Guided box breathing' },
  easy:     { type: 'timer', minutes: 15, start: 'Start an easy session', proof: 'Easy session',
              choices: ['Easy walk', 'Gentle yoga', 'Light cycling', 'Stretching'],
              prompts: ['Warm up slowly for the first few minutes.', 'Keep it conversational: you should be able to talk easily.', 'Relax your shoulders and breathe through your nose.', 'Ease off if your heart is racing or you feel drained.'] },
  walk:     { type: 'walk', minutes: 15, stepTarget: 1000, start: 'Start a 15-minute walk', proof: 'Walk' },
  move:     { type: 'steps', start: 'Check my steps', proof: 'Step goal' },
  nap:      { type: 'timer', minutes: 20, start: 'Start a 20-minute nap', proof: 'Nap', alarm: true,
              prompts: ['Lie down somewhere dark and quiet.', 'Let your breathing slow down. No need to fall fully asleep.', 'Rest your eyes and relax your jaw.', 'The alarm will sound at 20 minutes so you wake before deep sleep.'] },
  sleep:    { type: 'plan', start: 'Plan tonight', proof: 'Bedtime plan',
              items: ['Phone charging away from the bed', 'Lights dimmed an hour before bed', 'Alarm set for a steady wake-up time', 'No screens for the last 30 minutes'] },
  caffeine: { type: 'checkin', after: 14 * 60, start: 'Check in', proof: 'Caffeine check-in', question: 'Have you had any coffee, tea, energy drinks or cola since 2 pm?' },
  hydrate:  { type: 'counter', target: 6, unit: 'glasses', start: 'Log a glass', proof: 'Water' },
  daylight: { type: 'timer', minutes: 10, photo: true, start: 'Start 10 minutes outside', proof: 'Daylight',
              prompts: ['Step outside, no sunglasses if it is comfortable.', 'Look toward the sky (never at the sun).', 'Walk slowly or just stand and notice the light.', 'Morning light helps set your body clock for tonight.'] },
};
export const PROOF_KINDS = ['guided', 'timer', 'device', 'photo', 'plan', 'checkin', 'counter', 'pending'];

/** Short label for what a habit asks for, shown on its card. */
export function activityLabel(id) {
  const a = HABIT_ACTIVITY[id]; if (!a) return '';
  return { breathing: `Guided · ${a.minutes} min`, timer: a.photo ? `Timer or photo · ${a.minutes} min` : `Guided timer · ${a.minutes} min`, walk: `${a.minutes} min · verified by wearable`,
    steps: 'Verified by your wearable', plan: 'Plan + wind-down steps', checkin: 'Check-in after 2 pm', counter: `Log ${a.target} ${a.unit}` }[a.type];
}

/** Phase of a paced-breathing session at `t` seconds: { phase: 'in'|'hold'|'out'|'rest', left, cycle }. */
export function breathPhase(pattern, t) {
  const total = pattern.reduce((s, x) => s + x, 0), cycle = Math.floor(t / total); let r = t % total;
  const names = ['in', 'hold', 'out', 'rest'];
  for (let i = 0; i < 4; i++) { if (!pattern[i]) continue; if (r < pattern[i]) return { phase: names[i], left: Math.ceil(pattern[i] - r), cycle, length: pattern[i] }; r -= pattern[i]; }
  return { phase: 'in', left: pattern[0], cycle: cycle + 1, length: pattern[0] };
}
