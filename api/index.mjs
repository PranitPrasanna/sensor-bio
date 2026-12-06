// Vercel Function: the whole Lumi API (every /api/* path is rewritten here by vercel.json).
// Storage: Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set in Vercel's environment; otherwise memory (resets on cold start).
// Secrets come only from Vercel environment variables; nothing from the local .env is deployed.
import { createApi } from '../src/api.mjs';
import { ProfileStore } from '../src/store.mjs';
import { createSensorBio, sensorBioKey } from '../src/sensorbio.mjs';
import { supabaseConfig, SupabaseRest, loadFromSupabase, supabasePersist } from '../src/supabase.mjs';

let ready;
async function init() {
  const env = process.env, cfg = supabaseConfig(env), db = cfg ? new SupabaseRest(cfg) : null;
  let store, saveIdentity = null;
  if (db) {
    const data = await loadFromSupabase(db), persist = supabasePersist(db, data, { debounceMs: 0 });
    store = new ProfileStore({ data, persist, kind: 'supabase' }); store.flush = () => persist.flushNow();
    saveIdentity = (personId, { realName, email }) => db.upsert('people_identity', [{ person_id: personId, real_name: realName || '', email: email || null, updated_at: new Date().toISOString() }], { onConflict: 'person_id' });
  } else store = new ProfileStore({ kind: 'memory' });
  // Hosted: people come from the database (already imported, by alias), never from a local file.
  const sensorBio = sensorBioKey(env) && env.SENSORBIO_DISABLED !== 'true' ? createSensorBio({ env, store, fromStore: !!db, saveIdentity }) : null;
  const api = createApi({ store, env, localOwner: false, sensorBio });
  return { api, store };
}
async function handle(request) {
  ready ||= init().catch(e => { ready = null; throw e; });
  let r;
  try { r = await ready; } catch (e) { console.error('Lumi API init failed:', e.message); return Response.json({ error: 'The server is not configured correctly.' }, { status: 500 }); }
  const response = await r.api(request);
  await r.store.flush?.(); // finish database writes before the function is frozen
  return response;
}
export const GET = handle, POST = handle, PUT = handle, PATCH = handle, DELETE = handle, OPTIONS = handle;
