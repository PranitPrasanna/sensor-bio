/**
 * Sensor Bio SDK for servers, scripts, and device bridges (Node 18+, Deno, Bun, Workers).
 * Never ship a profile key or admin key inside browser or mobile app code.
 *
 *   const bio = new SensorBioClient({ apiKey: process.env.SDK_KEY });
 *   await bio.sendReading({ heartRate: 72, spo2: 98, stress: 41, fatigue: 30 });
 */
export class SensorBioClient {
  constructor({ baseUrl = 'http://localhost:5173', apiKey, profileId, siteAccessToken, timeoutMs = 30000 } = {}) {
    if (!apiKey) throw new Error('SensorBioClient needs an apiKey (a profile sk_ key or the admin API_KEY).');
    const url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      throw new Error('baseUrl must be an HTTP(S) URL without credentials, query parameters, or a fragment.');
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      throw new Error('Use HTTPS to protect profile keys. HTTP is supported only on localhost.');
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
      throw new Error('timeoutMs must be between 1 and 120000 milliseconds.');
    this.baseUrl = url.href.replace(/\/$/, ''); this.apiKey = apiKey; this.profileId = profileId;
    this.siteAccessToken = siteAccessToken; this.timeoutMs = timeoutMs;
  }
  async request(path, { method = 'GET', body } = {}) {
    if (!path.startsWith('/api/')) throw new Error('SDK requests must target a Sensor Bio API path.');
    let response;
    try {
      response = await fetch(this.baseUrl + path, { method, redirect: 'manual', signal: AbortSignal.timeout(this.timeoutMs), headers: { Authorization: `Bearer ${this.apiKey}`,
        ...(this.siteAccessToken ? { 'OAI-Sites-Authorization': `Bearer ${this.siteAccessToken}` } : {}),
        ...(this.profileId ? { 'X-Profile-Id': this.profileId } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
    } catch (cause) {
      if (cause.name === 'TimeoutError' || cause.name === 'AbortError') {
        const error = new Error('Sensor Bio request timed out. Check the connection before retrying a reading.'); error.code = 'TIMEOUT'; throw error;
      }
      throw new Error('Could not reach Sensor Bio. Check the server URL and connection.', { cause });
    }
    if (response.status >= 300 && response.status < 400)
      throw new Error('Sensor Bio redirected this API request. For a private hosted Site, configure siteAccessToken in addition to the profile key.');
    if (!/\bjson\b/i.test(response.headers.get('content-type') || ''))
      throw new Error('Sensor Bio did not return JSON. Check baseUrl and, for a private hosted Site, its service access credential.');
    let data;
    try { data = await response.json(); } catch { throw new Error('Sensor Bio returned invalid JSON.'); }
    if (!response.ok) { const err = new Error(data.error || `Sensor Bio request failed (${response.status}).`); err.status = response.status; throw err; }
    return data;
  }
  /** One reading: { heartRate, spo2, hrv, sleepHours, steps, stress, fatigue, context, symptoms, recordedAt, device, eventId } — any subset.
   * Use a stable device + eventId pair to make retries idempotent within a profile's retained reading history. */
  sendReading(reading) { return this.request('/api/v1/readings', { method: 'POST', body: reading }); }
  /** Up to 100 readings at once. */
  sendReadings(readings) { return this.request('/api/v1/readings', { method: 'POST', body: { readings } }); }
  /** Empty days return [] and availability metadata instead of an error. */
  readings({ day, timeZone } = {}) {
    const query = new URLSearchParams({ ...(day ? { day } : {}), ...(timeZone ? { timeZone } : {}) });
    return this.request('/api/v1/readings' + (query.size ? `?${query}` : ''));
  }
  me({ day, timeZone } = {}) {
    const query = new URLSearchParams({ ...(day ? { day } : {}), ...(timeZone ? { timeZone } : {}) });
    return this.request('/api/v1/me' + (query.size ? `?${query}` : ''));
  }
  coach(question = 'next') { return this.request('/api/v1/coach', { method: 'POST', body: { question } }); }
  /** Read this profile's in-app calendar; no external calendar is changed. */
  calendar() { return this.request('/api/v1/calendar'); }
  /** importance: high|normal|low; strictness: fixed|near (±30 min)|flexible. */
  addEvent(event, { autoCalendar } = {}) { return this.request('/api/v1/calendar', { method: 'POST', body: { action: 'add', event, ...(autoCalendar !== undefined ? { autoCalendar } : {}) } }); }
  updateEvent(id, event, { autoCalendar } = {}) { return this.request('/api/v1/calendar', { method: 'POST', body: { action: 'update', id, event, ...(autoCalendar !== undefined ? { autoCalendar } : {}) } }); }
  removeEvent(id) { return this.request('/api/v1/calendar', { method: 'POST', body: { action: 'remove', id } }); }
  adaptCalendar() { return this.request('/api/v1/calendar', { method: 'POST', body: { action: 'adapt' } }); }
  restoreCalendar() { return this.request('/api/v1/calendar', { method: 'POST', body: { action: 'restore' } }); }
  setAutoCalendar(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('setAutoCalendar needs true or false.');
    return this.request('/api/v1/calendar', { method: 'POST', body: { action: enabled ? 'auto-on' : 'auto-off' } });
  }
  status() { return this.request('/api/status'); }
  // Admin key only:
  profiles({ day, timeZone } = {}) {
    const query = new URLSearchParams({ ...(day ? { day } : {}), ...(timeZone ? { timeZone } : {}) });
    return this.request('/api/admin/profiles' + (query.size ? `?${query}` : ''));
  }
  createProfile({ name }) { return this.request('/api/admin/profiles', { method: 'POST', body: { name } }); }
  deleteProfile(id) { return this.request(`/api/admin/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
}
