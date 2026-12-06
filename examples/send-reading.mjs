// Send one reading to Sensor Bio with a profile key.
//   npm run send -- --heart 72 --spo2 98 --stress 40 --fatigue 30
// Uses SDK_KEY from .env (or SENSOR_BIO_KEY to target another profile) and PORT for the local server.
import { SensorBioClient } from '../src/sdk.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(s => s.trim().split(/\s+/)));
const map = { heart: 'heartRate', spo2: 'spo2', hrv: 'hrv', sleep: 'sleepHours', steps: 'steps', stress: 'stress', fatigue: 'fatigue' };
const reading = {};
for (const [flag, field] of Object.entries(map)) if (args[flag] !== undefined) reading[field] = Number(args[flag]);
if (args.active !== undefined) reading.context = 'active';
if (!Object.keys(reading).length) {
  console.log('Usage: npm run send -- [--heart 72] [--spo2 98] [--hrv 55] [--sleep 7.5] [--steps 6400] [--stress 40] [--fatigue 30] [--active]');
  process.exit(1);
}
const apiKey = process.env.SENSOR_BIO_KEY || process.env.SDK_KEY;
if (!apiKey) { console.error('Set SDK_KEY in .env, or SENSOR_BIO_KEY for another profile.'); process.exit(1); }
const bio = new SensorBioClient({ baseUrl: process.env.SENSOR_BIO_URL || `http://localhost:${process.env.PORT || 5173}`, apiKey, siteAccessToken: process.env.SENSOR_BIO_SITE_ACCESS_TOKEN });
try {
  const result = await bio.sendReading({ ...reading, device: 'cli' });
  console.log(`Saved ${result.accepted} reading.${result.twin ? ` Twin: ${result.twin.short}.` : ''}`);
  for (const a of result.alerts) console.log(`Alert: ${a.kind === 'twin' ? a.title : a.result.title}`);
} catch (e) { console.error(e.message); process.exit(1); }
