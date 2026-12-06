import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createApi } from './src/api.mjs';
import { ProfileStore } from './src/store.mjs';
import { createSensorBio } from './src/sensorbio.mjs';
import { supabaseConfig, SupabaseRest, loadFromSupabase, supabasePersist } from './src/supabase.mjs';

const root = process.cwd();
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml' };
const allowed = new Set(['/index.html', '/styles.css', '/twin.css', '/live.css', '/brand.css', '/calm.css', '/pages.css', '/favicon.svg', '/app.js', '/src/health.mjs', '/src/twin.mjs', '/src/twin-ui.mjs', '/src/twin3d.mjs', '/src/recovery.mjs', '/src/habits.mjs', '/src/evolution.mjs', '/src/sdk.mjs', '/vendor/three.module.min.js']);

// Profiles, hashed keys, and readings persist in data/ (git-ignored, owner-only file permissions).
const dataFile = path.resolve(process.env.SENSOR_BIO_DATA || path.join(root, 'data', 'sensor-bio.json'));
let initial = null;
try { initial = JSON.parse(readFileSync(dataFile, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { console.error(`Could not read ${dataFile}: ${e.message}`); process.exit(1); } }
let writing = Promise.resolve(), timer = null;
const persist = data => { clearTimeout(timer); timer = setTimeout(() => { writing = writing.then(async () => {
  await mkdir(path.dirname(dataFile), { recursive: true, mode: 0o700 });
  const tmp = `${dataFile}.${process.pid}.tmp`; await writeFile(tmp, JSON.stringify(data), { mode: 0o600 }); await rename(tmp, dataFile);
}).catch(e => console.error('Could not save profile data:', e.message)); }, 150); };
// Supabase (when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set) replaces the local file as the database.
const sbConfig = supabaseConfig(process.env), db = sbConfig ? new SupabaseRest(sbConfig) : null;
if (db) {
  try { initial = await loadFromSupabase(db); }
  catch (e) { console.error(`Could not load from Supabase: ${e.message}\nDid you run supabase/schema.sql in the SQL editor?`); process.exit(1); }
}
const store = db ? new ProfileStore({ data: initial, persist: supabasePersist(db, initial), kind: 'supabase' }) : new ProfileStore({ data: initial, persist, kind: 'file' });
const saveIdentity = db ? (personId, { realName, email }) => db.upsert('people_identity', [{ person_id: personId, real_name: realName || '', email: email || null, updated_at: new Date().toISOString() }], { onConflict: 'person_id' }) : null;
// Sensor Bio: the people you chose (npm run sensorbio:people -- export.csv); data is pulled with the organization API key.
let people = [];
try { people = JSON.parse(readFileSync(path.resolve(process.env.SENSORBIO_PEOPLE || path.join(root, 'data', 'sensorbio-people.json')), 'utf8')).people || []; } catch {}
const sensorBio = process.env.SENSORBIO_DISABLED === 'true' ? null : createSensorBio({ env: process.env, store, active: people, saveIdentity });
const handleApi = createApi({ store, env: process.env, localOwner: process.env.SENSOR_BIO_REQUIRE_KEY !== 'true', sensorBio });

http.createServer(async (req, res) => {
  const name0 = new URL(req.url, 'http://localhost').pathname;
  if (name0.startsWith('/api/')) {
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 64 * 1024) { res.writeHead(413, { 'Content-Type': 'application/json' }); res.end('{"error":"Request is too large."}'); return; } chunks.push(chunk); }
      const headers = new Headers(req.headers); headers.set('x-sb-client-ip', req.socket.remoteAddress || 'unknown');
      const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) });
      const response = await handleApi(request);
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'The request could not be processed.' })); }
    return;
  }
  const name = name0 === '/' ? '/index.html' : name0;
  if (!allowed.has(name)) { res.writeHead(404); return res.end('Not found'); }
  try {
    const data = await readFile(path.join(root, name));
    res.writeHead(200, { 'Content-Type': `${mime[path.extname(name)]}; charset=utf-8`, 'Cache-Control': name.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(Number(process.env.PORT || 5173), '127.0.0.1', () => console.log(`Lumi: http://localhost:${process.env.PORT || 5173}  ·  data: ${db ? `Supabase (${new URL(sbConfig.url).host})` : path.relative(root, dataFile)}  ·  Sensor Bio: ${sensorBio ? `${people.length || 'all'} people` : 'off'}`));
