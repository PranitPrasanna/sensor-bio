import { readFile } from 'node:fs/promises';
import { supabaseConfig, SupabaseRest } from '../src/supabase.mjs';
import { migrateLocalData } from '../src/supabase-migrate.mjs';

try {
  const args = process.argv.slice(2);
  if (args.some(a => a !== '--apply')) throw new Error('Usage: npm run supabase:migrate -- [--apply]');
  const data = JSON.parse(await readFile(process.env.SENSOR_BIO_DATA || 'data/sensor-bio.json', 'utf8'));
  const cfg = supabaseConfig(process.env), apply = args.includes('--apply');
  console.log(apply ? 'Copying local Lumi data to Supabase. Local data and existing cloud rows are kept.' : 'Preview only: nothing will be written. Add --apply to copy.');
  const result = await migrateLocalData(cfg ? new SupabaseRest(cfg) : null, data, { apply, onProgress: console.log });
  console.log(JSON.stringify(result, null, 2));
  if (!cfg) console.log('Next: create the Supabase tables and configure SUPABASE_URL + SUPABASE_SECRET_KEY in .env.');
} catch (e) { console.error(`Migration stopped: ${e.message}`); process.exitCode = 1; }
