# Sensor Bio integrations

The integration path is a profile-scoped server API. Devices or server-side bridges send readings; the dashboard reads the same profile and updates its twin, alerts, and in-app calendar.

## Keys and profile isolation

- `API_KEY` is the admin credential. It creates and lists profiles and can select one with `X-Profile-Id`. `SENSOR_BIO_API_KEY` is a supported admin alias.
- `SDK_KEY` provisions the primary profile when the server starts. Other profiles receive their own generated `sk_live_…` key when created.
- Each profile key can read and write only its own profile, even if a caller supplies another profile ID.
- `OPENAI_API_KEY` is a separate provider credential used only by the optional AI coach.
- Private Sites hosting has an additional access boundary. A server-side bridge may also need `SENSOR_BIO_SITE_ACCESS_TOKEN`; the SDK sends it as `OAI-Sites-Authorization`. This does not replace the profile key, and the profile key alone cannot bypass the private Site's access controls.

Keep these values in server environment variables. The dashboard exchanges a profile/admin key for an HttpOnly, SameSite session cookie. Sensor Bio stores profile-key hashes, not the original keys.

## Send readings through the SDK

```js
import { SensorBioClient } from '../src/sdk.mjs';

const bio = new SensorBioClient({
  baseUrl: process.env.SENSOR_BIO_URL || 'http://localhost:5173',
  apiKey: process.env.SDK_KEY,
  siteAccessToken: process.env.SENSOR_BIO_SITE_ACCESS_TOKEN, // optional private-Site service access
  timeoutMs: 30000, // allows the coach's bounded 20-second provider call to finish
});

// Map your device's payload into Sensor Bio units before submitting.
await bio.sendReading({
  heartRate: deviceReading.bpm,
  spo2: deviceReading.oxygenPercent,
  stress: deviceReading.stressScore,
  fatigue: deviceReading.fatigueScore,
  recordedAt: deviceReading.isoTimestamp,
  device: 'my-device-bridge',
  eventId: deviceReading.id, // stable ID for retry-safe ingestion
});
```

Accepted fields are `heartRate` (bpm), `spo2` (%), `hrv` (ms), `sleepHours` (hours), `steps` (count), `stress` and `fatigue` (0–100), `context` (`resting` or `active`), `symptoms` (boolean), `recordedAt` (ISO timestamp), and `device` (label). Send any subset of numeric fields. `sendReadings([...])` accepts up to 100 records per call. Provider-specific scores must be mapped deliberately; this app does not derive stress or fatigue from heart rate.

The CLI example supports the same flow using `npm run send -- --heart 72 --spo2 98 --stress 40 --fatigue 30`. These numbers are synthetic examples; use a dedicated test profile for simulations.

The SDK requires HTTPS outside localhost, uses bounded request timeouts, and never automatically follows redirects with credentials. HTML sign-in pages or gateway redirects produce an actionable error rather than a false successful JSON result. A timed-out reading may have reached the server; inspect history before resending and resend the same `device` + `eventId` to avoid duplicating it. The response reports `duplicates` and `duplicateIds`; deduplication applies within the profile’s retained history.

## Profile data and missing days

`GET /api/v1/readings?day=YYYY-MM-DD&timeZone=America/Chicago` returns that profile’s readings for the chosen day. An empty day returns HTTP 200 with `readings: []` and `availability.message` such as “No data available today.” It does not fabricate values or return a missing-record error.

`availability` includes `day`, `timeZone`, `hasData`, `readingCount`, and `availableDays`. Admin profile listings include the same metadata for each profile. The dashboard supplies the browser’s time zone using `X-Time-Zone`; SDK clients can pass `{day, timeZone}` to `readings()`, `me()`, or `profiles()`.

The app’s profile response retains recent history alongside availability for today. Daily summaries keep their Sensor Bio source date, even when a UTC wake-up timestamp falls on a neighboring day. High-frequency samples do not displace daily totals needed for history and charts. Partial records remain partial; an absent oxygen, heart-rate, or sleep value stays unavailable.

Sensor Bio organization members map to separate app profiles. Selecting one pulls and displays only that member’s records. Background refreshes detect changed values and daily totals even when the number of records is unchanged, and delayed responses from a previously selected profile cannot overwrite the new profile’s view.

## Calendar integration

```js
const current = await bio.calendar();
await bio.adaptCalendar();
await bio.setAutoCalendar(true); // new reported scores can replan the in-app day
await bio.restoreCalendar();    // original plan; auto-adjust turns off
```

The calendar uses example commitments in the app. Fixed commitments stay in place; flexible work is split into smaller blocks and recovery time is added when space is available. Work that cannot fit is reported as unscheduled. There is no Google Calendar or Outlook connection. Downloaded `.ics` files require the user to review and import them.

Relevant routes:

- `GET /api/v1/me` — current profile, its scores, readings, alerts, and progress.
- `POST /api/v1/readings` — ingest one record or `{readings: [...]}`.
- `GET /api/v1/readings` — recent profile readings.
- `GET /api/v1/calendar` — events, planning status, and unscheduled work.
- `POST /api/v1/calendar` — `{action: 'adapt' | 'restore' | 'auto-on' | 'auto-off'}`.
- `POST /api/v1/coach` — `{question: 'next' | 'calendar'}`.
- `GET/POST /api/admin/profiles` — admin-only profile management.

The dashboard polls its profile every eight seconds while open. Browser notifications require permission and an open app. There is no closed-app monitoring or push delivery service.

## AI coach

`bio.coach('next')` and `bio.coach('calendar')` use the server-side OpenAI Responses API when a valid `OPENAI_API_KEY` is configured. The request contains the latest stress and fatigue scores and a fixed question, not profile names, raw biometric histories, or free-text health details. The response never controls clinical alert escalation or applies a calendar change.

The coach explicitly reports `mode: 'rules'` when the key is absent or the provider is unavailable. The live OpenAI provider call has not been verified with a real key in this workspace; request construction and failure behavior are covered by stubbed provider tests.

## Storage and provider status

Local Node development persists profiles and readings in the git-ignored `data/` directory (`SENSOR_BIO_DATA` can override the file). The current Worker build uses an in-memory profile and session store. Hosted profiles, keys, sessions, and readings can be lost on an isolate restart; durable hosted database/session storage remains an integration requirement.

The generic ingestion API, SDK, and Sensor Bio organization connector are implemented. Direct Apple HealthKit, Health Connect, Fitbit, Oura, Garmin, or other independent wearable-vendor adapters are not implemented. Those need a selected provider, its user authorization flow, and an explicit mapping of data units and identifiers.

## Verification

```sh
npm test
npm run test:integration
npm run build
```

The HTTP integration test starts its own temporary localhost server and uses synthetic test keys and profiles. It verifies three isolated SDK profiles, incoming readings, reading/twin alerts, calendar adaptation and auto-adjustment, rule-based coaching, and the dashboard session's view of the same readings. It does not touch the user's saved data or call an external AI provider.
