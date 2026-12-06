// Stable pseudonyms: the same Sensor Bio user id always maps to the same realistic-sounding alias.
// Real names are never derived from or stored alongside aliases in the app; see people_identity in Supabase.
// Realistic but invented names: a first name and a surname drawn independently, so no alias is a real person's identity.
const ADJ = ['Olivia', 'Liam', 'Maya', 'Noah', 'Ava', 'Ethan', 'Sofia', 'Lucas', 'Chloe', 'Mateo', 'Priya', 'Daniel', 'Emma', 'Owen', 'Zara', 'Caleb',
  'Nina', 'Julian', 'Leah', 'Adrian', 'Grace', 'Marcus', 'Isla', 'Ravi', 'Hannah', 'Theo', 'Amara', 'Samuel', 'Elena', 'Kai', 'Naomi', 'Felix',
  'Aisha', 'Gabriel', 'Ruby', 'Jonah', 'Mei', 'Diego', 'Clara', 'Omar'];
const NOUN = ['Bennett', 'Carter', 'Hayes', 'Morales', 'Patel', 'Nguyen', 'Brooks', 'Foster', 'Kim', 'Reyes', 'Sullivan', 'Lawson', 'Murphy', 'Ortiz', 'Shah', 'Coleman',
  'Hughes', 'Park', 'Russo', 'Mendez', 'Fischer', 'Walsh', 'Grant', 'Ibrahim', 'Holland', 'Tanaka', 'Rivera', 'Barnes', 'Silva', 'Doyle', 'Okafor', 'Price',
  'Chen', 'Harper', 'Novak', 'Ellis', 'Santos', 'Webb', 'Kapoor', 'Lindqvist'];

function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }

/** Alias for one id; `taken` (a Set of aliases already used) resolves rare collisions deterministically. */
export function aliasFor(id, taken = new Set(), avoid = new Set()) {
  // First and last name come from different bits of the hash, so collisions move to a new first name but keep a varied surname.
  const h = hash(id), F = ADJ.length, L = NOUN.length, f = h % F, l = Math.floor(h / F) % L;
  for (let k = 0; k < F * L; k++) {
    const a = `${ADJ[(f + k) % F]} ${NOUN[(l + Math.floor(k / F) + k * 7) % L]}`;
    if (!taken.has(a) && !avoid.has(a.split(' ')[0].toLowerCase())) return a;
  }
  return `Member ${String(id).slice(0, 6)}`;
}
/** Aliases for many ids, assigned in sorted-id order so the result doesn't depend on input order. */
/** `realNames`: participants' real names; aliases never reuse their first names. */
export function assignAliases(ids, existing = new Map(), realNames = []) {
  const avoid = new Set(realNames.map(n => String(n).trim().split(/\s+/)[0].toLowerCase()).filter(Boolean));
  const out = new Map(existing), taken = new Set(existing.values());
  for (const id of [...new Set(ids)].sort()) if (!out.has(id)) { // Prefer a first name nobody else has yet, so people are easy to tell apart in a list.
    const used = new Set([...avoid, ...[...taken].map(t => t.split(' ')[0].toLowerCase())]);
    let a = aliasFor(id, taken, used); if (a.startsWith('Member ')) a = aliasFor(id, taken, avoid);
    out.set(id, a); taken.add(a); }
  return out;
}
export const initialsOf = name => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0]?.toUpperCase() || '').join('') || '?';
