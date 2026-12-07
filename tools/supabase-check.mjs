// Checks the Supabase setup without printing any secret: config present, tables reachable, row counts.
import { supabaseConfig, SupabaseRest } from '../src/supabase.mjs';
let cfg;
try { cfg = supabaseConfig(process.env); } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
if (!cfg) { console.error('✗ Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env (see SUPABASE.md).'); process.exit(1); }
console.log(`✓ Config found for ${new URL(cfg.url).host}`);
const db = new SupabaseRest(cfg);
let ok = true;
const columns = { people: 'id,alias,sensorbio_user_id,last_sync_at,last_bio_ts,key_hash', people_identity: 'person_id,real_name,email',
  readings: 'id,person_id,recorded_at,heart_rate,hrv,stress,fatigue,respiratory_rate', no_data_days: 'person_id,day,metrics', profile_state: 'person_id,prefs,alerts' };
for (const [t, select] of Object.entries(columns)) {
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${t}?select=${select}&limit=0`, { method: 'HEAD', headers: { ...db.headers(), Prefer: 'count=exact' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(res.status === 404 || res.status === 400 ? 'table/column missing: run supabase/schema.sql in the SQL editor' : res.status === 401 || res.status === 403 ? 'key or permission rejected: use the server secret key and apply the schema' : `HTTP ${res.status}`);
    console.log(`✓ ${t.padEnd(16)} ${res.headers.get('content-range')?.split('/')[1] ?? '?'} rows`);
  } catch (e) { ok = false; console.error(`✗ ${t.padEnd(16)} ${e.message}`); }
}
console.log(ok ? '\nReady. Preserve existing local data: npm run supabase:migrate, then npm run supabase:migrate -- --apply. Restart the app after migration.' : '\nNot ready yet: fix the items marked ✗.');
process.exit(ok ? 0 : 1);
