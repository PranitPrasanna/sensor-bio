# Set up Supabase for Lumi

The app currently supports a local data file and Supabase. Adding both Supabase environment values switches the server to Supabase at startup. The browser continues using the Lumi API; secret keys stay on the server.

## 1. Create or open a project

Open [Supabase Dashboard](https://supabase.com/dashboard) and create a project in your organization, or open the project you want to use. Keep the database password in your password manager.

In **SQL Editor → New query**, paste and run [supabase/schema.sql](supabase/schema.sql). It creates the five Lumi tables and enables row-level security. Browser roles have no access; the server role can read and write. It can also be rerun to add the respiratory-rate column to an earlier setup without deleting data.

## 2. Configure the server

Find the project's URL and a secret API key in the dashboard. New secret keys start with `sb_secret_` and are under **Settings → API Keys**. See [Supabase's API key guide](https://supabase.com/docs/guides/getting-started/api-keys).

Fill the prepared entries in the local, git-ignored `.env`:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SECRET_KEY=YOUR_SERVER_SECRET_KEY
```

An existing legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported. Use one secret-key variable; `SUPABASE_SECRET_KEY` takes precedence. Keep these values out of chat, browser code, and GitHub.

Check the connection and all required tables/columns:

```sh
npm run supabase:check
```

## 3. Preserve the existing app data

Stop the running app before the final migration so its local data does not change during the copy. Keep `data/sensor-bio.json` as a backup.

Preview the migration (no writes):

```sh
npm run supabase:migrate
```

Copy and verify the existing profiles, readings, alerts, XP, calendar rules, and recorded no-data days:

```sh
npm run supabase:migrate -- --apply
```

This copies from `data/sensor-bio.json`, or the file named by `SENSOR_BIO_DATA`. It keeps the local file, skips readings already present by their UUID or stable device event ID, and preserves existing cloud preferences. Conflicting profile identities stop the migration. Interrupted copies can be rerun. Output contains counts, not names or biometric values. The migration does not copy real identities into `people_identity`; those are separate from the app's aliases.

For additional Sensor Bio CSV exports, the existing importer is still available:

```sh
npm run sensorbio:import -- /path/to/export.zip
```

## 4. Start and verify

```sh
npm run dev
```

The startup line must say `data: Supabase (...)`. The dashboard's `/api/me` response must report `storage: "supabase"`. Verify the same profiles, history, and calendar settings are present before removing any local backup. The app loads the last 30 days of readings into its working set; older imported rows remain in Supabase.

For Vercel, add the same two variables to the Vercel project's server environment and redeploy. Your local `.env` is never deployed automatically. Hosted storage is not enabled until those variables are set there too.

## CLI migrations

If using the Supabase CLI, link the intended project and apply the files in `supabase/migrations/` with `supabase db push`. Choose either a tracked CLI migration workflow or the SQL Editor setup deliberately; the SQL Editor does not record CLI migration history. Do not apply changes to an unrelated project.

## Editing SQL in VS Code

Install the recommended Microsoft PostgreSQL extension (`ms-ossdata.vscode-pgsql`). Its SQL language identifier is `sql`; the workspace associates the Supabase schema and migrations with that registered language.

Microsoft's SQL Server extension also handles `sql`, but validates T-SQL. It reports errors such as “Incorrect syntax near public” on valid PostgreSQL statements. This workspace disables SQL Server IntelliSense and error checking through its supported `mssql.intelliSense` settings. Other workspaces keep their own settings. Reload the VS Code window if old diagnostics remain, and run this schema in Supabase's SQL Editor or a PostgreSQL connection.
