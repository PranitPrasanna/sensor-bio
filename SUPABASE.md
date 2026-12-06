# Lumi on Supabase

1. Create a project at https://supabase.com/dashboard → **New project** (the free tier is fine). Pick a region near you and save the database password somewhere safe.
2. In the project open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and click **Run**.
3. Open **Project Settings → API** (or **API Keys**) and copy:
   - the **Project URL** (`https://<ref>.supabase.co`)
   - the **service_role** / **secret** key (never the anon/publishable key; never put it in browser code)
4. Add both to `.env` yourself:
   ```
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<secret key>
   ```
5. Check it (prints no secrets): `npm run supabase:check`. Every table should show ✓.
6. Load the Sensor Bio exports (aliases go to `people`, real names only to the locked `people_identity` table):
   ```
   npm run sensorbio:import -- ~/Downloads/csv_from_2026-11-22_….zip
   npm run sensorbio:import -- ~/Downloads/csv_from_2026-11-29_….zip
   ```
7. Restart the app (`npm run dev`). The startup line says `data: Supabase (<ref>.supabase.co)`.

All tables have row-level security on with no policies, so only the server (service key) can read them.
To look up who an alias is: Supabase **Table Editor → people_identity** (join on `person_id` = `people.id`).

Using the Supabase CLI instead of the dashboard: `brew install supabase/tap/supabase`, `supabase login`, `supabase link --project-ref <ref>`, `supabase db push` (applies `supabase/migrations/`).
