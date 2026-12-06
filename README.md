# Sensor Bio

A gamified digital wellness twin that reacts to a profile's incoming biometric and reported stress/fatigue scores, raises reading alerts, and adapts an in-app calendar.

## Run locally

Requires Node.js 22 or later. The app has no install step; its Three.js browser dependency is vendored.

```sh
cp .env.example .env  # only if .env does not already exist
# Configure API_KEY and/or SDK_KEY in .env using your own server-side secrets.
npm run dev
```

Open http://localhost:5173 and sign in with a profile key or the admin API key. `SDK_KEY` provisions a primary profile; an admin can create additional profiles with separate keys. `.env` is ignored by Git and is neither served nor included in the build. A valid OpenAI key is optional: without it, coaching is clearly labeled as rule-based.

## Integration model

Each profile has its own readings, alerts, twin state, progress, and in-app calendar. Server/device bridges send readings through `SensorBioClient` or authenticated HTTP endpoints. The dashboard reads those same records and polls for updates while open. Stress/fatigue inputs are reported values, not a diagnosis or an inference from heart rate alone.

See [the integration guide](docs/integrations.md) for key roles, profile isolation, SDK examples, private-Site service access, supported reading fields, calendar controls, and provider limitations.

```js
import { SensorBioClient } from './src/sdk.mjs';
const bio = new SensorBioClient({
  baseUrl: process.env.SENSOR_BIO_URL || 'http://localhost:5173',
  apiKey: process.env.SDK_KEY,
  siteAccessToken: process.env.SENSOR_BIO_SITE_ACCESS_TOKEN,
});
const profile = await bio.me();
const calendar = await bio.calendar();
```

Calendar adjustments affect the in-app example schedule only. Fixed commitments are preserved; flexible work and recovery time are reorganized around them. There is no external calendar connection. Readings arrive only from devices through the SDK or API (there is no manual entry) and are subject to general adult alert rules; medical escalation remains independent of AI coaching.

## Build and checks

```sh
npm test
npm run test:integration
npm run build
```

The build produces a Cloudflare Worker at `dist/server/index.js` with embedded frontend assets and shared server modules. Hosted environment variables are configured separately; local `.env` values are never deployed.

Local Node storage persists to `data/`. The current hosted Worker store and sessions are in memory, so durable hosted persistence remains necessary for production use. Direct wearable-provider adapters and closed-app push notifications are not implemented. Browser notifications work only while the app is open and permission is granted.

Clinical reference links: [American Heart Association — heart rate](https://www.heart.org/en/health-topics/high-blood-pressure/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse), [MedlinePlus — pulse oximetry](https://medlineplus.gov/lab-tests/pulse-oximetry/), [NHS — stress](https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/), and [NHS — fatigue](https://www.nhs.uk/symptoms/tiredness-and-fatigue/). The app supports wellness awareness and does not diagnose a medical condition.
