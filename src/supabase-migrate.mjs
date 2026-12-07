// Copy the existing local working set into Supabase. No local files or existing cloud rows are deleted.
import { readingToRow } from './supabase.mjs';

const eventKey = (person, device, event) => event == null ? null : JSON.stringify([person, device || '', event]);
const personRow = p => ({ id: p.id, alias: p.name, initials: p.initials, color: p.color, twin_name: p.twinName,
  created_at: p.createdAt, source: p.sensorbio ? 'sensorbio' : 'local', sensorbio_user_id: p.sensorbio?.userId ?? null,
  key_hash: p.keyHash ?? null, key_hint: p.keyHint ?? null, last_sync_at: p.sensorbio?.lastSyncAt ?? null, last_bio_ts: p.sensorbio?.lastBioTs ?? null });

export async function migrateLocalData(db, data, { apply = false, onProgress = () => {} } = {}) {
  if (!data || !Array.isArray(data.profiles)) throw new Error('The source is not a valid Lumi data file.');
  const profiles = data.profiles, ids = new Set(), aliases = new Set(), members = new Set(), readings = [], seenIds = new Map(), seenEvents = new Set();
  for (const p of profiles) {
    if (!p.id || !p.name || !p.initials || !Array.isArray(p.readings) || ids.has(p.id) || aliases.has(p.name) || (p.sensorbio?.userId && members.has(p.sensorbio.userId))) throw new Error('The source has missing or conflicting profile fields. No cloud writes were made.');
    ids.add(p.id); aliases.add(p.name); if (p.sensorbio?.userId) members.add(p.sensorbio.userId);
    for (const r of p.readings) {
      if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(r.id) || !Number.isFinite(Date.parse(r.recordedAt))) throw new Error('A source reading has no valid UUID or timestamp. No cloud writes were made.');
      const key = eventKey(p.id, r.device, r.eventId);
      if (seenIds.has(r.id) && seenIds.get(r.id) !== p.id) throw new Error('A source reading ID belongs to multiple profiles. No cloud writes were made.');
      if (seenIds.has(r.id) || (key && seenEvents.has(key))) continue;
      seenIds.set(r.id, p.id); if (key) seenEvents.add(key);
      readings.push(readingToRow(p.id, r));
    }
  }
  const source = { profiles: profiles.length, readings: readings.length, states: profiles.length,
    noDataDays: profiles.reduce((n, p) => n + (p.noData || []).length, 0) };
  if (!db) {
    if (apply) throw new Error('Configure Supabase and run npm run supabase:check before applying the migration.');
    return { applied: false, configured: false, source };
  }
  onProgress('Checking destination profiles and reading IDs…');
  const people = await db.selectAll('people', 'select=id,alias,sensorbio_user_id');
  const existingById = new Map(people.map(p => [p.id, p]));
  for (const p of profiles) {
    const old = existingById.get(p.id);
    if (old && (old.alias !== p.name || (old.sensorbio_user_id || null) !== (p.sensorbio?.userId || null))) throw new Error('A destination profile has a different identity for the same ID. No cloud writes were made.');
    if (people.some(x => x.id !== p.id && (x.alias === p.name || (p.sensorbio?.userId && x.sensorbio_user_id === p.sensorbio.userId)))) throw new Error('A destination alias or Sensor Bio member is linked to another profile ID. No cloud writes were made.');
  }
  const existing = await db.selectAll('readings', 'select=id,person_id,device,event_id&order=id.asc');
  const byId = new Map(existing.map(r => [r.id, r])), events = new Set(existing.map(r => eventKey(r.person_id, r.device, r.event_id)).filter(Boolean));
  for (const r of readings) if (byId.has(r.id) && byId.get(r.id).person_id !== r.person_id) throw new Error('A reading ID belongs to a different destination profile. No cloud writes were made.');
  const fresh = readings.filter(r => !byId.has(r.id) && !(r.event_id != null && events.has(eventKey(r.person_id, r.device, r.event_id))));
  const newPeople = profiles.filter(p => !existingById.has(p.id));
  const result = { applied: false, configured: true, source, newProfiles: newPeople.length, newReadings: fresh.length, existingReadings: readings.length - fresh.length };
  if (!apply) return result;
  onProgress('Copying profiles and calendar/preferences…');
  await db.upsert('people', newPeople.map(personRow), { onConflict: 'id', ignoreDuplicates: true });
  await db.upsert('profile_state', profiles.map(p => ({ person_id: p.id, prefs: p.prefs || {}, alerts: p.alerts || [] })), { onConflict: 'person_id', ignoreDuplicates: true });
  for (let i = 0; i < fresh.length; i += 500) {
    // Null event IDs deduplicate by UUID; device events deduplicate by their stable upstream identity.
    const batch = fresh.slice(i, i + 500);
    await db.upsert('readings', batch.filter(r => r.event_id != null), { onConflict: 'person_id,device,event_id', ignoreDuplicates: true });
    await db.upsert('readings', batch.filter(r => r.event_id == null), { onConflict: 'id', ignoreDuplicates: true });
    if (i % 5000 === 0 || i + 500 >= fresh.length) onProgress(`Copied ${Math.min(i + 500, fresh.length)} of ${fresh.length} new readings…`);
  }
  const noData = new Map();
  for (const p of profiles) for (const d of p.noData || []) noData.set(JSON.stringify([p.id, d.day]), { person_id: p.id, day: d.day, metrics: d.metrics || [] });
  await db.upsert('no_data_days', [...noData.values()], { onConflict: 'person_id,day', ignoreDuplicates: true });
  onProgress('Verifying copied profiles, readings and saved state…');
  const savedPeople = new Set((await db.selectAll('people', 'select=id')).map(p => p.id));
  const savedState = new Set((await db.selectAll('profile_state', 'select=person_id')).map(p => p.person_id));
  const saved = await db.selectAll('readings', 'select=id,person_id,device,event_id&order=id.asc');
  const savedIds = new Set(saved.map(r => r.id)), savedEvents = new Set(saved.map(r => eventKey(r.person_id, r.device, r.event_id)).filter(Boolean));
  if (profiles.some(p => !savedPeople.has(p.id) || !savedState.has(p.id)) || readings.some(r => !savedIds.has(r.id) && !(r.event_id != null && savedEvents.has(eventKey(r.person_id, r.device, r.event_id))))) throw new Error('Migration verification failed. Keep the local file and rerun; previously copied rows will be skipped.');
  return { ...result, applied: true, verified: true };
}
