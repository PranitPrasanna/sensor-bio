# Sensor Bio

A gamified digital wellness twin with isolated simulated profiles, stress and fatigue scenarios, biometric reading alerts, and an adaptive in-app calendar.

## Run locally

Requires Node.js 22 or later. No dependencies or API keys are needed.

```sh
cp .env.example .env  # only if .env does not already exist
npm run dev
```

Open http://localhost:5173. `PORT` in `.env` configures the local server. The `.env` is ignored by Git and never served or included in the production build. `APP_NAME` and `DATA_MODE` document the current prototype configuration; the UI and sample mode are fixed in source.

The `.env` includes **placeholder keys, not working credentials**:

- `OPENAI_API_KEY`: replace with your own OpenAI secret key to enable the optional AI coach. Keep it server-side.
- `OPENAI_MODEL`: defaults to `gpt-4.1-mini`; choose an available Responses API model in your account.
- `SENSOR_BIO_API_KEY`: replace with a long random value if calling mutation endpoints from the server-side SDK. This key is separate from the OpenAI key. Browser requests use same-origin checks.

Without a real OpenAI key, the app works fully in simulation mode and labels its guidance as rule-based. The coach sends only synthetic stress/fatigue scores and a fixed question to OpenAI. It does not send names, logged biometric readings, or free-text health details. AI never decides clinical escalation rules or applies calendar changes.

```sh
npm test
npm run build
```

The build produces a dependency-free Cloudflare Worker at `dist/server/index.js`, with embedded frontend assets and shared server modules. The `.openai/hosting.json` configures private Sites hosting. `server.mjs` adapts the same API handler for local Node development. Hosted runtime secrets must be configured separately through Sites; local `.env` values are not deployed.

## What works

- Animated digital twin expressions for balanced, stressed, tired, and overloaded simulations.
- Three fictional profiles plus local profile creation, with separate saved readings, alerts, XP, habits, twin state, and calendar changes. These are browser-local profiles, not authenticated accounts.
- Scenario buttons and sliders for simulated stress and fatigue. Product thresholds (stress ≥65, fatigue ≥70) trigger demo alerts; these are not clinically validated thresholds.
- Care XP and levels earned through optional check-ins, a mindful pause, calendar review, and wellness habits. XP does not depend on biometric values.
- A 60-second optional mindful pause, with reduced-motion support.
- Adaptive in-app calendar: fixed commitments never move; flexible work is split into 45-minute or 30-minute blocks; recovery time is added where it fits. All work is preserved or explicitly reported as unscheduled.
- Optional auto-adjust when simulation controls change, restore-original action, and `.ics` export for review. No external calendar connections or invitations.
- Optional server-side OpenAI Responses API coach, with a transparent rule-based fallback.
- Heart rate and blood oxygen manual entry, with validation and resting/activity context.
- Adult reference rules with evidence-linked guidance and immediate escalation for concerning symptoms.
- In-app alerts, review status, manual reading history, and JSON export.
- Browser notifications after explicit permission, while the app remains open. Notification text omits biometric values.
- A daily wellness checklist that resets each calendar day when the page is reloaded.
- Browser-local persistence and local-data deletion.
- Responsive layouts, keyboard controls, native modal focus management, and reduced-motion support.

## Data and limitations

Dashboard charts, sleep, movement, and the initial 108 bpm alert are illustrative sample data. Manually entered heart rate and oxygen readings update the snapshot and are stored separately in history and exports. Demo charts do not depict manual readings. Nothing is connected to a real wearable. No background monitoring, account, cloud sync, diagnosis, or personalized medical advice is implemented.

Profiles and readings persist in localStorage, which is unencrypted browser storage. All local profiles are accessible to anyone using the same browser. Use a private device, export when needed, and clear the active profile’s local data from Settings. Manually logged biometric readings stay local. Creating a profile sends its name to the app's own stateless API, which returns a profile template without storing it. Synthetic simulation scores are sent to the app’s API; they reach OpenAI only when you explicitly ask the twin for coaching and a valid server key is configured. The interface loads optional fonts from Google Fonts, with system font fallbacks.

General adult guidance is based on the [American Heart Association](https://www.heart.org/en/health-topics/high-blood-pressure/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse) and [MedlinePlus](https://medlineplus.gov/lab-tests/pulse-oximetry/). Reference ranges do not account for an individual's medical conditions, altitude, medication, or care plan. Concerning symptoms require medical attention regardless of a reading.

Real wearable syncing and notifications when the app is closed require a selected provider, server-side credential handling, user authentication and consent, and a reliable event/push delivery service.

Real stress/fatigue detection is not implemented and cannot be inferred reliably from a single heart rate. Simulated profiles are not multi-user authentication. Calendar planning is a product simulation, not clinical advice. Stress/fatigue suggestions reference [NHS stress guidance](https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/) and [NHS fatigue guidance](https://www.nhs.uk/symptoms/tiredness-and-fatigue/).

## API and small SDK

`GET /api/status` reports simulation/AI availability. `GET /api/profiles` returns fictional templates. `POST /api/profiles` returns a new caller-managed simulated profile. `POST /api/simulate` takes `{profileId, stress, fatigue}` and returns the twin state, guidance, and adapted calendar. `POST /api/coach` takes `{stress, fatigue, question}` (`next` or `calendar`) and returns `{mode, message}`.

Mutation endpoints accept same-origin JSON browser requests or server-side `Authorization: Bearer <SENSOR_BIO_API_KEY>`. The API is stateless; callers own profile storage. Hosted Sites access remains owner-private. The coach has a per-process/per-isolate rate limit of 10 calls per minute; this is a prototype limit, not durable distributed abuse protection.

```js
// Run server-side with environment variables loaded. Never use server keys in browser code.
import { SensorBioClient } from './src/sdk.mjs';
const bio = new SensorBioClient({ apiKey: process.env.SENSOR_BIO_API_KEY });
const { profile } = await bio.createProfile({ name: 'Taylor Demo' });
const simulation = await bio.simulate({ profileId: profile.id, stress: 78, fatigue: 82 });
console.log(simulation.twin, simulation.calendar);
```

The test suite covers medical escalation boundaries, symptom overrides, API input/auth checks, AI secret handling, profile isolation, frontend state transitions, and calendar preservation/overlap/idempotence over 441 score combinations. Browser visual QA requires local computer-use permission and has not been completed in this environment.
