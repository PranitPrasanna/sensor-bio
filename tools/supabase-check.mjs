// Checks the Supabase setup without printing any secret: config present, tables reachable, row counts.
import { supabaseConfig, SupabaseRest } from '../src/supabase.mjs';
let cfg;
try { cfg = supabaseConfig(process.env); } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
if (!cfg) { console.error('✗ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set in .env (see SUPABASE.md).'); process.exit(1); }
console.log(`✓ Config found for ${new URL(cfg.url).host}`);
const db = new SupabaseRest(cfg);
let ok = true;
for (const t of ['people', 'people_identity', 'readings', 'no_data_days', 'profile_state']) {
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${t}?select=*&limit=0`, { method: 'HEAD', headers: { ...db.headers(), Prefer: 'count=exact' } });
    if (!res.ok) throw new Error(res.status === 404 ? 'table missing: run supabase/schema.sql in the SQL editor' : res.status === 401 ? 'key rejected: use the service_role / secret key' : `HTTP ${res.status}`);
    console.log(`✓ ${t.padEnd(16)} ${res.headers.get('content-range')?.split('/')[1] ?? '?'} rows`);
  } catch (e) { ok = false; console.error(`✗ ${t.padEnd(16)} ${e.message}`); }
}
console.log(ok ? '\nReady. Next: npm run sensorbio:import -- <export.zip>, then npm run dev.' : '\nNot ready yet: fix the items marked ✗.');
process.exit(ok ? 0 : 1);
