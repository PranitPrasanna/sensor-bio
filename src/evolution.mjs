// Avatar evolution: grows through stages with consistent care (Care XP from habits and quests)
// and with days the person's device recorded data. It never goes backwards.
export const STAGES = [
  { key: 'seed', name: 'Seedling', min: 0, blurb: 'Just sprouted. Wear your device and complete a habit to help it grow.' },
  { key: 'sprout', name: 'Sprout', min: 60, blurb: 'Two leaves and a little curiosity.' },
  { key: 'bloom', name: 'Bloom', min: 180, blurb: 'A flower has opened. Steady care is paying off.' },
  { key: 'glow', name: 'Glow', min: 360, blurb: 'Moons have joined its orbit.' },
  { key: 'radiant', name: 'Radiant', min: 600, blurb: 'Fully grown, crowned and glowing.' },
];

/** Growth points: Care XP, +15 for every day with data, +10 per day of the current daily streak (capped at 14). */
export function growthPoints({ xp = 0, dataDays = [], today = new Date() } = {}) {
  const days = new Set(dataDays), key = d => d.toLocaleDateString('en-CA');
  let streak = 0; const d = new Date(today);
  if (!days.has(key(d))) d.setDate(d.getDate() - 1); // a streak still counts until today's data arrives
  while (days.has(key(d)) && streak < 14) { streak++; d.setDate(d.getDate() - 1); }
  return { points: Math.max(0, Math.round(xp)) + days.size * 15 + streak * 10, streak, days: days.size };
}

export function evolution(points) {
  let i = 0; while (i + 1 < STAGES.length && points >= STAGES[i + 1].min) i++;
  const stage = STAGES[i], next = STAGES[i + 1] || null;
  return { index: i, ...stage, next, toNext: next ? next.min - points : 0, pct: next ? (points - stage.min) / (next.min - stage.min) : 1, points };
}
