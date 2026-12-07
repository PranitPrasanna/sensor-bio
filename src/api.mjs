// Sensor Bio API. Every profile is identified by its own secret key (sk_live_…).
//   SDK / scripts:  Authorization: Bearer <profile key>      → that profile only
//   Admin:          Authorization: Bearer <API_KEY>          → all profiles (pick one with X-Profile-Id)
//   Dashboard:      POST /api/session {key} → HttpOnly SameSite=Strict cookie (key never kept in the browser)
//   Demo (DEMO_MODE=true): no key; anyone can pick from the listed profiles. The choice lives in a cookie (works across serverless instances).
//                    Creating and deleting profiles stays blocked.
import { ProfileStore, ApiError, isRealSecret, sha256, publicProfile, latestScores } from './store.mjs';
import { twinState, guidance, baseEvents, eventRules, IMPORTANCE, STRICTNESS } from './twin.mjs';
import { applyCalendarPlan } from './calendar.mjs';
import { computeInsights } from './insights.mjs';
import { dataAvailability, readingDay } from './availability.mjs';
// Every daily summary in the window (charts and baselines need them) plus the newest 3000 samples, in time order.
function recentReadings(all, since) {
  const inWindow = all.filter(r => Date.parse(r.recordedAt) >= since), samples = inWindow.filter(r => !r.eventId?.startsWith('day:')).slice(-3000);
  const keep = new Set(samples);
  return inWindow.filter(r => keep.has(r) || r.eventId?.startsWith('day:'));
}

const SESSION_COOKIE = 'sb_session', DEMO_COOKIE = 'sb_demo', SESSION_TTL = 12 * 3600e3, MAX_BODY = 64 * 1024;
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
export const aiConfigured = env => Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.startsWith('sk-') && isRealSecret(env.OPENAI_API_KEY));
const cookieOf = (request, name) => (request.headers.get('cookie') || '').split(/;\s*/).map(c => c.split('=')).find(([k]) => k === name)?.[1] || null;
const clientIp = request => request.headers.get('x-sb-client-ip') || request.headers.get('cf-connecting-ip') || 'unknown';

// ---------- Calendar editing (the person's own schedule) ----------
const TYPES = ['meeting', 'focus', 'personal'];
function cleanEvent(input, existing = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'An event must be an object.');
  const e = { ...existing };
  if (input.title !== undefined) { const t = String(input.title).trim().slice(0, 60); if (!t) throw new ApiError(400, 'Give the event a name.'); e.title = t; }
  if (input.start !== undefined) { const v = Math.round(Number(input.start) / 5) * 5; if (!Number.isFinite(v) || v < 0 || v > 1435) throw new ApiError(400, 'Start time must be within the day.'); e.start = v; }
  if (input.duration !== undefined) { const v = Math.round(Number(input.duration) / 5) * 5; if (!Number.isFinite(v) || v < 5 || v > 480) throw new ApiError(400, 'Length must be 5 minutes to 8 hours.'); e.duration = v; }
  if (input.fixed !== undefined) e.fixed = input.fixed === true || input.fixed === 'true' || input.fixed === 'on';
  if (input.importance !== undefined) {
    if (!IMPORTANCE.includes(input.importance)) throw new ApiError(400, 'Importance must be high, normal, or low.');
    e.importance = input.importance;
  }
  if (input.strictness !== undefined) {
    if (!STRICTNESS.includes(input.strictness)) throw new ApiError(400, 'Timing must be fixed, near, or flexible.');
    e.strictness = input.strictness; e.fixed = input.strictness === 'fixed';
  } else if (input.fixed !== undefined) e.strictness = e.fixed ? 'fixed' : 'flexible';
  if (input.type !== undefined) e.type = TYPES.includes(input.type) ? input.type : 'personal';
  if (e.start + e.duration > 1440) throw new ApiError(400, 'The event has to end before midnight.');
  return e;
}
function editCalendar(prefs, body) {
  // Edits apply to the person's base schedule; any adapted split-up version is reset so nothing is lost or duplicated.
  let events = (prefs.baseCalendar ?? baseEvents(prefs.calendar, prefs.unscheduled)).map(e => ({ ...e }));
  const find = () => { const e = events.find(x => x.id === body.id); if (!e) throw new ApiError(404, 'That event is no longer on your calendar.'); return e; };
  if (body.action === 'add') {
    if (events.length >= 30) throw new ApiError(400, 'Your calendar is full (30 events).');
    const e = cleanEvent(body.event, { id: `e-${crypto.randomUUID().slice(0, 8)}`, title: '', start: 600, duration: 30, fixed: false, strictness: 'flexible', importance: 'normal', type: 'personal' });
    if (!e.title) throw new ApiError(400, 'Give the event a name.');
    events.push(e);
  } else if (body.action === 'update') Object.assign(find(), cleanEvent(body.event || {}, find()));
  else if (body.action === 'move') { const e = find(), d = Math.max(-240, Math.min(240, Number(body.minutes) || 0)); Object.assign(e, cleanEvent({ start: Math.max(0, Math.min(1440 - e.duration, e.start + d)) }, e)); }
  else events = events.filter(e => e.id !== find().id);
  const fixed = events.filter(e => eventRules(e).strictness === 'fixed').sort((a, b) => a.start - b.start);
  for (let i = 1; i < fixed.length; i++) if (fixed[i].start < fixed[i - 1].start + fixed[i - 1].duration) throw new ApiError(409, `“${fixed[i].title}” overlaps “${fixed[i - 1].title}”. Two fixed events can’t share the same time.`);
  Object.assign(prefs, { baseCalendar: events.sort((a, b) => a.start - b.start), calendar: events.map(e => ({ ...e })), unscheduled: [], adapted: false, calendarSummary: 'Your schedule, as you set it.' });
}

export function createApi({ store = new ProfileStore(), env = {}, localOwner = false, sensorBio = null } = {}) {
  const sessions = new Map(), rates = new Map();
  const demo = env.DEMO_MODE === 'true';
  // Demo: the profile shown is remembered in a cookie; default to the first Sensor Bio profile.
  const demoDefault = () => (store.list().find(p => p.sensorbio) || store.list()[0])?.id || null;
  const demoCookie = (url, profileId) => `${DEMO_COOKIE}=${profileId}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 86400}${url.protocol === 'https:' ? '; Secure' : ''}`;
  // Switching profile: a session remembers it on the server; demo visitors get a fresh cookie.
  const remember = (who, url, profileId) => { if (who.via === 'cookie') sessions.get(who.token).profileId = profileId; return who.via === 'demo' ? { 'Set-Cookie': demoCookie(url, profileId) } : {}; };
  let adminHashes = null, booted = null;

  // SDK_KEY (if set) is the key for a ready-made "primary" profile; API_KEY / SENSOR_BIO_API_KEY are admin keys.
  async function boot() {
    adminHashes = await Promise.all([env.API_KEY, env.SENSOR_BIO_API_KEY].filter(isRealSecret).map(sha256));
    if (isRealSecret(env.SDK_KEY)) {
      const existing = store.get('primary');
      if (!existing) await store.create({ id: 'primary', name: env.PRIMARY_PROFILE_NAME || 'My profile', secret: env.SDK_KEY });
      else if (existing.keyHash !== await sha256(env.SDK_KEY)) await store.setKey(existing, env.SDK_KEY);
    }
  }
  function limited(bucket, max) {
    const minute = Math.floor(Date.now() / 60e3), key = `${bucket}:${minute}`;
    if (rates.size > 5000) for (const k of rates.keys()) if (!k.endsWith(`:${minute}`)) rates.delete(k);
    rates.set(key, (rates.get(key) || 0) + 1); return rates.get(key) > max;
  }
  async function identify(request) {
    const auth = request.headers.get('authorization');
    if (auth) {
      const key = auth.replace(/^Bearer\s+/i, '').trim();
      if (adminHashes.includes(await sha256(key))) return { role: 'admin', via: 'bearer', profileId: request.headers.get('x-profile-id') || store.list()[0]?.id || null };
      const p = await store.byKey(key);
      if (p) return { role: 'profile', via: 'bearer', profileId: p.id };
      throw new ApiError(401, 'That API key is not valid.');
    }
    const token = cookieOf(request, SESSION_COOKIE), s = token && sessions.get(token);
    if (s && s.exp > Date.now()) return { ...s, via: 'cookie', token };
    if (s) sessions.delete(token);
    if (demo) { const id = cookieOf(request, DEMO_COOKIE); if (id && store.get(id)) return { role: 'admin', via: 'demo', profileId: id }; }
    return null;
  }
  const profileFor = who => { const p = who.profileId && store.get(who.profileId); if (!p) throw new ApiError(404, who.role === 'admin' ? 'Create a profile first.' : 'This profile no longer exists.'); return p; };
  // Profiles linked to a Sensor Bio member refresh in the background when viewed and their data is older than 10 minutes.
  function refreshIfStale(profile) {
    const last = Date.parse(profile?.sensorbio?.lastSyncAt || 0) || 0;
    if (sensorBio && profile?.sensorbio && Date.now() - last > 10 * 60e3) sensorBio.sync(profile).catch(e => console.warn('Sensor Bio sync failed:', e.message));
  }
  function meView(who, profile, dateOptions = {}) {
    const since = Date.now() - 15 * 864e5;
    return { role: who.role, aiConfigured: aiConfigured(env), storage: store.kind,
      profile: profile && publicProfile(profile), profiles: who.role === 'admin' ? store.list().map(publicProfile) : undefined,
      scores: profile ? latestScores(profile.readings) : null,
      readings: profile ? recentReadings(profile.readings, since) : [],
      availability: dataAvailability(profile?.readings || [], dateOptions),
      alerts: profile ? profile.alerts : [], prefs: profile ? profile.prefs : null,
      insights: profile ? computeInsights(profile.readings, { timeZone: dateOptions.timeZone }) : null, noData: profile?.noData || [] };
  }
  async function readBody(request) {
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new ApiError(415, 'Use Content-Type: application/json.');
    const raw = await request.text(); if (raw.length > MAX_BODY) throw new ApiError(413, 'Request is too large.');
    try { const body = JSON.parse(raw); if (body && typeof body === 'object') return body; } catch {}
    throw new ApiError(400, 'Send a valid JSON object.');
  }
  async function coach(profile, question) {
    const sc = latestScores(profile.readings);
    if (sc.stress === null && sc.fatigue === null) return { mode: 'rules', message: 'Your avatar is waiting for its first stress or fatigue reading. Send one from your device or the SDK and I’ll suggest a next step.' };
    const stress = sc.stress ?? 0, fatigue = sc.fatigue ?? 0, fallback = guidance(stress, fatigue, question);
    if (!aiConfigured(env)) return { mode: 'rules', message: fallback, reason: 'Add a valid OPENAI_API_KEY on the server to enable AI guidance.' };
    if (limited(`coach:${profile.id}`, 10)) throw new ApiError(429, 'Please wait a minute before asking again.');
    try {
      const response = await fetch('https://api.openai.com/v1/responses', { method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: env.OPENAI_MODEL || 'gpt-4.1-mini', store: false, max_output_tokens: 260,
          instructions: 'You are a kind, nonclinical wellness companion inside a digital-twin app. The user’s device reports a stress score and a fatigue score from 0 to 100; these are wellness estimates, not medical measurements. Reply in 2-3 short plain sentences, under 90 words. Suggest optional rest, comfortable unforced breathing, and smaller flexible work blocks. Never diagnose, prescribe treatment, or claim you changed a calendar. Fixed meetings must be preserved. Do not recommend exercise for unexplained fatigue. When fatigue is high, mention that persistent or worrying fatigue warrants professional advice. No markdown.',
          input: `Latest stress score: ${Math.round(stress)}/100. Latest fatigue score: ${Math.round(fatigue)}/100. Request: ${question === 'calendar' ? 'How could I adjust my calendar today?' : 'What is one manageable next step?'}` }) });
      if (!response.ok) throw new Error('provider');
      const data = await response.json();
      const message = (data.output || []).flatMap(i => i.content || []).filter(i => i.type === 'output_text').map(i => i.text).join('\n').trim();
      if (!message) throw new Error('empty');
      return { mode: 'openai', message };
    } catch { return { mode: 'rules', message: fallback, reason: 'AI is unavailable right now. Showing rule-based guidance.' }; }
  }

  function startSession(url, s) {
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
    sessions.set(token, { ...s, exp: Date.now() + SESSION_TTL });
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return json({ role: s.role }, 200, { 'Set-Cookie': `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}${secure}` });
  }

  async function route(request) {
    const url = new URL(request.url), path = url.pathname, method = request.method;
    const timeZone = url.searchParams.get('timeZone') || request.headers.get('x-time-zone') || env.DEFAULT_TIME_ZONE || 'UTC';
    const dateOptions = { timeZone, ...(url.searchParams.has('day') ? { day: url.searchParams.get('day') } : {}) };
    if (method === 'GET' && ['/api/me', '/api/v1/me', '/api/v1/readings', '/api/admin/profiles'].includes(path)) {
      try { dataAvailability([], dateOptions); } catch { throw new ApiError(400, 'Use a valid YYYY-MM-DD day and IANA time zone.'); }
    }
    booted ||= boot(); await booted;

    // On the owner's own computer (server bound to 127.0.0.1) the dashboard signs in without a key.
    // The Host check blocks DNS-rebinding pages; the Origin check blocks other sites.
    const isLocal = demo || localOwner && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(request.headers.get('host') || url.host);
    if (path === '/api/status' && method === 'GET')
      return json({ mode: 'live', aiConfigured: aiConfigured(env), adminConfigured: adminHashes.length > 0, profiles: store.list().length, storage: store.kind, localSignIn: isLocal, demo, sensorBio: !!sensorBio });

    if (path === '/api/session/local' && method === 'POST') {
      if (!isLocal) throw new ApiError(403, 'Key-free sign-in is only available on this computer. Sign in with your profile key.');
      if (request.headers.get('origin') !== url.origin) throw new ApiError(403, 'Sign in from the Sensor Bio app.');
      if (demo) { const id = demoDefault(); if (!id) throw new ApiError(404, 'There are no profiles to show yet.'); return json({ role: 'admin' }, 200, { 'Set-Cookie': demoCookie(url, id) }); }
      if (!store.list().length) await store.create({ name: env.PRIMARY_PROFILE_NAME || 'My profile', id: 'primary' });
      return startSession(url, { role: 'admin', profileId: store.list()[0].id, local: true });
    }

    if (path === '/api/session' && method === 'POST') {
      if (request.headers.get('origin') !== url.origin) throw new ApiError(403, 'Sign in from the Sensor Bio app.');
      if (limited(`signin:${clientIp(request)}`, 10)) throw new ApiError(429, 'Too many sign-in attempts. Wait a minute and try again.');
      const { key } = await readBody(request);
      if (typeof key !== 'string' || !key.trim()) throw new ApiError(400, 'Enter your profile key or admin API key.');
      const k = key.trim(); let s;
      if (adminHashes.includes(await sha256(k))) s = { role: 'admin', profileId: store.list()[0]?.id || null };
      else { const p = await store.byKey(k); if (!p) throw new ApiError(401, 'That key doesn’t match a profile.'); s = { role: 'profile', profileId: p.id }; }
      return startSession(url, s);
    }

    const who = await identify(request);
    if (!who) throw new ApiError(401, 'Sign in with your profile key, or send Authorization: Bearer <key>.');
    // Cookie-authenticated changes must come from this origin (CSRF defence in addition to SameSite=Strict).
    const browser = who.via === 'cookie' || who.via === 'demo';
    if (browser && method !== 'GET' && request.headers.get('origin') !== url.origin) throw new ApiError(403, 'Cross-site request blocked.');
    const expectedProfile = request.headers.get('x-profile-id');
    if (browser && method !== 'GET' && path.startsWith('/api/me/') && expectedProfile && expectedProfile !== who.profileId)
      throw new ApiError(409, 'Your active profile changed in another tab. Refresh the profile before saving.');
    if (limited(`${who.role}:${who.profileId}:${who.via}`, 240)) throw new ApiError(429, 'Too many requests. Slow down a little.');

    if (path === '/api/session' && method === 'DELETE') {
      if (who.token) sessions.delete(who.token);
      const clear = who.via === 'demo' ? DEMO_COOKIE : SESSION_COOKIE;
      return json({ ok: true }, 200, { 'Set-Cookie': `${clear}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    }
    if ((path === '/api/me' || path === '/api/v1/me') && method === 'GET') { const p = who.profileId ? store.get(who.profileId) : null; refreshIfStale(p); return json(meView(who, p, dateOptions)); }

    if (path === '/api/session/profile' && method === 'POST') {
      if (who.role !== 'admin' || !browser) throw new ApiError(403, 'Only an admin session can switch profiles.');
      const { profileId } = await readBody(request);
      if (!store.get(profileId)) throw new ApiError(404, 'Profile not found.');
      return json({ ok: true }, 200, remember(who, url, profileId));
    }
    if (path === '/api/admin/profiles') {
      if (who.role !== 'admin') throw new ApiError(403, 'An admin API key is required.');
      if (method === 'GET') return json({ profiles: store.list().map(p => ({ ...publicProfile(p), availability: dataAvailability(p.readings, dateOptions) })) });
      if (method === 'POST') {
        if (who.via === 'demo') throw new ApiError(403, 'This is a demo. New profiles can’t be added here.');
        const { name } = await readBody(request);
        const { profile, secret } = await store.create({ name });
        if (who.via === 'cookie' && !store.get(sessions.get(who.token)?.profileId)) sessions.get(who.token).profileId = profile.id;
        return json({ profile: publicProfile(profile), secret, note: 'Store this key now. It is shown only once.' }, 201);
      }
    }
    // Sensor Bio: list the chosen people, and select one (creates or reuses its Lumi profile and pulls their data).
    if (path.startsWith('/api/admin/sensorbio/')) {
      if (who.role !== 'admin') throw new ApiError(403, 'An admin API key is required.');
      if (!sensorBio) throw new ApiError(503, 'Sensor Bio isn’t configured. Add your organization API key to .env.');
      if (path === '/api/admin/sensorbio/people' && method === 'GET') return json({ people: await sensorBio.people() });
      if (path === '/api/admin/sensorbio/select' && method === 'POST') {
        const { userId } = await readBody(request);
        if (typeof userId !== 'string' || !/^[\w-]{4,64}$/.test(userId)) throw new ApiError(400, 'Choose a person from the list.');
        const profile = await sensorBio.select(userId);
        return json({ profile: publicProfile(profile) }, 200, remember(who, url, profile.id));
      }
    }
    const adminDelete = path.match(/^\/api\/admin\/profiles\/([\w-]{1,80})$/);
    if (adminDelete && method === 'DELETE') {
      if (who.role !== 'admin') throw new ApiError(403, 'An admin API key is required.');
      if (who.via === 'demo') throw new ApiError(403, 'This is a demo. Profiles can’t be deleted here.');
      if (!store.remove(adminDelete[1])) throw new ApiError(404, 'Profile not found.');
      for (const s of sessions.values()) if (s.profileId === adminDelete[1]) s.profileId = s.role === 'admin' ? store.list()[0]?.id || null : '__deleted__';
      return json({ ok: true });
    }

    const profile = profileFor(who);
    if (who.via === 'demo' && ((path === '/api/me/rotate-key' && method === 'POST') || (path === '/api/me/data' && method === 'DELETE')))
      throw new ApiError(403, 'This is a demo. Keys and stored data can’t be changed here.');
    if (path === '/api/me/sensorbio/sync' && method === 'POST') {
      if (!sensorBio || !profile.sensorbio) throw new ApiError(409, 'This profile isn’t linked to Sensor Bio.');
      const result = await sensorBio.sync(profile, { force: false });
      return json({ ...result, profile: publicProfile(profile) });
    }
    if (path === '/api/v1/readings' && method === 'POST') {
      // No manual entry: readings come only from devices and bridges using a profile or admin key.
      if (browser) throw new ApiError(403, 'Readings come from your devices. Send them with the profile key through the SDK or API.');
      const body = await readBody(request);
      const list = Array.isArray(body.readings) ? body.readings : [body];
      const result = store.ingest(profile, list, { source: 'sdk' });
      return json({ ...result, twin: (() => { const sc = latestScores(profile.readings); return sc.stress === null && sc.fatigue === null ? null : twinState(sc.stress ?? 0, sc.fatigue ?? 0); })() }, 201);
    }
    if (path === '/api/v1/readings' && method === 'GET') {
      const availability = dataAvailability(profile.readings, dateOptions);
      const list = dateOptions.day ? profile.readings.filter(r => readingDay(r, timeZone) === availability.day) : profile.readings;
      return json({ readings: list.slice(-500), availability });
    }
    if (path === '/api/me/progress' && method === 'POST') { store.updateProgress(profile, await readBody(request)); return json({ prefs: profile.prefs }); }
    if (path === '/api/v1/calendar' && method === 'GET') {
      const { calendar, baseCalendar, unscheduled, adapted, autoCalendar, calendarSummary } = profile.prefs;
      return json({ profileId: profile.id, events: calendar, baseEvents: baseCalendar ?? baseEvents(calendar, unscheduled), unscheduled, adapted, autoCalendar, summary: calendarSummary });
    }
    if ((path === '/api/me/calendar' || path === '/api/v1/calendar') && method === 'POST') {
      const body = await readBody(request), { action } = body, prefs = profile.prefs;
      const calendarTimeZone = url.searchParams.get('timeZone') || request.headers.get('x-time-zone') || prefs.calendarTimeZone || env.DEFAULT_TIME_ZONE || 'UTC';
      try { dataAvailability([], { timeZone: calendarTimeZone }); } catch { throw new ApiError(400, 'Use a valid IANA time zone.'); }
      // Commit a validated draft only: rejected edits cannot leave half-applied preferences.
      const draft = { ...prefs, calendarTimeZone };
      if (['add', 'update', 'move', 'remove'].includes(action)) {
        if (body.autoCalendar !== undefined) {
          if (typeof body.autoCalendar !== 'boolean') throw new ApiError(400, 'autoCalendar must be true or false.');
          draft.autoCalendar = body.autoCalendar;
        }
        editCalendar(draft, body);
        if (draft.autoCalendar) applyCalendarPlan({ ...profile, prefs: draft });
        Object.assign(prefs, draft);
      }
      else if (action === 'skip' || action === 'unskip') {
        const id = String(body.id || '').slice(0, 40); if (!/^[\w-]+$/.test(id)) throw new ApiError(400, 'Unknown plan item.');
        const today = dataAvailability([], { timeZone: calendarTimeZone }).today, list = prefs.skippedDay === today ? prefs.skipped || [] : [];
        Object.assign(prefs, { skippedDay: today, skipped: action === 'skip' ? [...new Set([...list, id])].slice(-50) : list.filter(x => x !== id) });
      }
      else if (action === 'adapt') { if (!applyCalendarPlan({ ...profile, prefs: draft })) throw new ApiError(409, 'No data available today. New stress or fatigue scores are needed to adapt your calendar.'); Object.assign(prefs, draft); }
      else if (action === 'restore') {
        const source = (prefs.baseCalendar ?? baseEvents(prefs.calendar, prefs.unscheduled)).map(e => ({ ...e }));
        Object.assign(prefs, { baseCalendar: source, calendar: source.map(e => ({ ...e })), unscheduled: [], adapted: false, autoCalendar: false, calendarSummary: 'Your saved schedule has been restored.' });
      }
      else if (action === 'auto-on') { draft.autoCalendar = true; applyCalendarPlan({ ...profile, prefs: draft }); Object.assign(prefs, draft); }
      else if (action === 'auto-off') prefs.autoCalendar = false;
      else throw new ApiError(400, 'action must be add, update, move, remove, skip, unskip, adapt, restore, auto-on, or auto-off.');
      store.save(); return json({ prefs });
    }
    if ((path === '/api/me/coach' || path === '/api/v1/coach') && method === 'POST') {
      const { question } = await readBody(request); const answer = await coach(profile, question === 'calendar' ? 'calendar' : 'next');
      Object.assign(profile.prefs, { coachText: answer.message, coachMode: answer.mode }); store.save(); return json(answer);
    }
    if (path === '/api/me/rotate-key' && method === 'POST') {
      if (profile.id === 'primary' && isRealSecret(env.SDK_KEY)) throw new ApiError(409, 'This profile uses SDK_KEY from the server .env. Change it there to rotate it.');
      const secret = await store.rotate(profile);
      for (const [t, s] of sessions) if (s.role === 'profile' && s.profileId === profile.id && t !== who.token) sessions.delete(t);
      return json({ secret, keyHint: profile.keyHint, note: 'Store this key now. The old key no longer works.' });
    }
    if (path === '/api/me/data' && method === 'DELETE') { store.clearData(profile); return json({ ok: true }); }
    return json({ error: 'API route not found.' }, 404);
  }

  return async function handleApi(request) {
    try { return await route(request); }
    catch (e) { if (e instanceof ApiError) return json({ error: e.message }, e.status); console.error(e); return json({ error: 'The request could not be processed.' }, 500); }
  };
}
