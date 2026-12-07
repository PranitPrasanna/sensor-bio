# Lumi

**Live:** https://sensor-bio-ten.vercel.app

A calm wellness companion built on [Sensor Bio](https://sensorbio.com) wearable data. Each person gets a 3D avatar that evolves over time and whose mood reflects their overall stress and fatigue, a day plan with naps and breaks sized to how they're doing, and plain-language comparisons with their own normal.

Lumi is for wellness awareness. It does not diagnose conditions or replace medical care.

## What it does

- **Avatar (landing page).** A 3D companion whose mood follows stress and fatigue across the last 7 days, with recent days weighted more (each day back counts 0.7× the day after it).
- **Evolution.** The avatar grows through five stages: Seedling → Sprout → Bloom (a flower opens) → Glow (orbiting moons) → Radiant (crown and aura). Growth = Care XP from habits + 15 per day with device data + 10 per day of the current streak (up to 14). It never shrinks.
- **Overview.** Today's stress, recovery, sleep and steps as rings, notes such as "HRV is 27% below your 7-day baseline", and what's coming up next.
- **Your body.** Heart rate, blood oxygen, HRV, sleep, steps, stress and fatigue, as a 24-hour line or a 7-day bar chart, with today / usual / low / high.
- **Automatic schedule.** Give each event high, normal or low importance, and choose exact time, within 30 minutes, or fully flexible. Lumi protects timing rules, reorders flexible work by importance, and splits focus work into 45-minute blocks when stress is elevated or 30-minute blocks when fatigue is elevated. Meetings stay whole. Turn on auto-adjust in the event form or choose “Plan & auto-adjust”; edits and new SDK/Sensor Bio scores then replan the person's saved schedule. Work that cannot fit remains editable in “Needs another time slot.” Missing scores today keep the schedule and show a no-data message. The simulated planning window is 09:00–18:00; fixed and near-time appointments may sit outside it.
- **Calendar with recovery plan.** Naps and breaks are fitted around fixed commitments:
  - 20-minute nap when fatigue is 60+, after a night under 6 h, or when this week's sleep shortfall is 3 h or more; 30 minutes when fatigue is 80+.
  - Breaks every 120 / 90 / 75 / 60 minutes as stress rises (under 40 / 40+ / 60+ / 75+).
  - Reminders for water, last caffeine, a check-in, and an earlier wind-down when short on sleep.
- **Reminders.** In-app and browser notifications at the planned times, plus a "Preview reminders" button that plays the rest of the day.
- **Alerts, daily habits, history and settings.** History says plainly when there is no data today.
- **Privacy by pseudonym.** People appear under realistic invented names (for example "Nina Coleman"). Real names and emails are kept only in a locked database table and never reach the browser.

## How the numbers are calculated

| Value | Method |
|---|---|
| Baseline | Each person's previous 7 days: median for HRV and resting heart rate, average for sleep, steps and recovery. Comparisons start after 3 days of data. |
| Resting heart rate | Overnight value from Sensor Bio's sleep summary. |
| Stress (when not reported) | Starts at 50 and rises when HRV is below, or resting heart rate above, the person's baseline. Requires at least 3 prior days of that same signal; missing history stays blank. |
| Fatigue | 100 − Sensor Bio recovery score. |
| Sleep debt | Only calculated when an explicit sleep target is supplied; no universal sleep target is assigned by the dashboard. |
| Steps pace | Today's steps against the usual amount by this time of day. |

A value of 0 from Sensor Bio means "not measured" and is never shown as a reading.

Profiles start with an empty calendar. Old, unedited sample workdays are removed on load; personal schedule edits are kept. Restoring a calendar returns to the person's saved events. Sleep and step comparisons use recorded personal averages, with no fallback goals. Missing scores show an empty avatar state, and no recovery reminders are generated until relevant readings arrive. General habits remain available and are labeled as suggestions.

## Run locally

Requires Node.js 22 or later. There are no packages to install; Three.js is vendored.

```sh
cp .env.example .env   # only if .env does not exist yet; add your own keys
npm run dev            # http://localhost:5173
```

On this computer you can sign in without a key. Pick a person from your Sensor Bio list; Lumi pulls their last 14 days.

### Environment variables (`.env`, never committed)

| Variable | Purpose |
|---|---|
| `API_KEY` | Sensor Bio organization key (pulls people and data) and Lumi admin key |
| `SDK_KEY` | Creates the primary profile for device/SDK readings |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Optional: store everything in Supabase instead of `data/` |
| `OPENAI_API_KEY` | Optional: AI coaching text |

## Sensor Bio data

```sh
# The people to show (a Sensor Bio daily summary CSV with Name/Email columns)
npm run sensorbio:people -- path/to/daily_summary_report.csv

# Import a Sensor Bio data export (zip): biometrics, sleep & scores, activity, no-data days
npm run sensorbio:import -- path/to/csv_from_….zip            # to Supabase
npm run sensorbio:import -- path/to/csv_from_….zip --local    # to data/sensor-bio.json (stop the app first)
npm run sensorbio:import -- path/to/csv_from_….zip --dry-run  # summary only
```

Imports and live API syncs merge without duplicates (`bio:<timestamp>` for samples, `day:<date>` for daily summaries). A live sync never erases a day it has no data for.

## Supabase

See [SUPABASE.md](SUPABASE.md). In short: run `supabase/schema.sql` in the SQL editor, add the two variables to `.env`, then check the setup without printing secrets:

```sh
npm run supabase:check
```

Every table has row-level security on with no policies, so only the server's service key can read it. `people` holds aliases, and `people_identity` holds real names.

## Project layout

```
server.mjs              Node dev server (static files + API)
app.js                  Browser app (pages, reminders)
src/api.mjs             HTTP API, sessions, admin routes
src/store.mjs           Profiles, readings, alerts
src/sensorbio.mjs       Sensor Bio API connector
src/insights.mjs        Baselines, deltas, stress estimate, overall load
src/recovery.mjs        Naps, breaks and reminders
src/alias.mjs           Pseudonyms
src/supabase.mjs        Supabase storage (REST, no dependencies)
src/twin-ui.mjs, src/twin3d.mjs   Twin and calendar views, 3D scene
tools/                  Import, people list and Supabase check scripts
supabase/               Schema and migration
tests/                  node:test suite
```

## Deploying to Vercel

```sh
npx vercel deploy --prod
```

`vercel.json` serves only the browser files (copied to `public/` by `tools/vercel-static.mjs`) and routes `/api/*` to `api/index.mjs`. `.vercelignore` keeps `.env`, `data/` and tests out of the upload.

Set these in the Vercel project's **Environment Variables**, never in the repo:

| Variable | Without it |
|---|---|
| `API_KEY` | No one can sign in as admin; Sensor Bio sync is off |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Data lives in memory and resets when the function restarts |

The hosted site has no key-free sign-in (that only works on localhost). Sign-in sessions are kept in memory, so you may need to sign in again after the function restarts.

## Checks

```sh
npm test                    # unit and app tests
npm run test:integration    # SDK flow
npm run build               # Cloudflare Worker bundle in dist/
```

The Worker build keeps data in memory and does not include the Sensor Bio connector; use the Node server for real data.

## Medical note

Alerts use general adult reference ranges. Sensor readings can be inaccurate, and symptoms matter even when a reading looks typical. For chest pain, severe breathing difficulty or fainting, call your local emergency number.
