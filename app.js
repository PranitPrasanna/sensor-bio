import { evaluateReading, SOURCES } from './src/health.mjs';
import { formatTime, baseEvents, eventRules } from './src/twin.mjs';
import { recoveryPlan, dueBetween } from './src/recovery.mjs';
import { growthPoints, evolution, STAGES } from './src/evolution.mjs';
import { pickHabits, HABIT_ACTIVITY, activityLabel, breathPhase } from './src/habits.mjs';
import { renderTwin, renderCalendar, renderTwinAlert, profileModalContent, renderSignIn, connectContent, keyRevealContent, moodFor, ago, logoMark, peoplePickerContent, reminderRow } from './src/twin-ui.mjs';

const icons = {
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4M12 8v4l3 2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  pulse: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  leaf: '<path d="M20 3C8 1 1 9 6 17s16 0 14-14Z"/><path d="m4 21 12-13M9 15v-5m0 5h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  settings: '<path d="m9 3-1 3-3 1-2 4 2 3 1 4 4 3 3-1 4-1 3-4-1-3-1-4-4-3-3 1Z"/><circle cx="12" cy="12" r="3"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  drop: '<path d="M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13Z"/><path d="M9 16a3 3 0 0 0 3 3"/>',
  moon: '<path d="M20.7 13A9 9 0 0 1 11 3.3 9 9 0 1 0 20.7 13Z"/>',
  steps: '<ellipse cx="8" cy="7" rx="3" ry="5" transform="rotate(-20 8 7)"/><ellipse cx="16" cy="15" rx="3" ry="5" transform="rotate(20 16 15)"/><path d="m5 14 1 3m13-13-1 3"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  alert: '<path d="m10.3 3.7-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  device: '<rect x="6" y="6" width="12" height="12" rx="4"/><path d="M9 6V2h6v4M9 18v4h6v-4m-9-8 2 2 2-3 2 3 2-2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  shield: '<path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6Z"/><path d="m8 12 3 3 5-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  spark: '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3h.01"/>',
};
Object.assign(icons, {
  plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0Z"/><path d="M12 18v4"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/>',
  logout: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
  battery: '<rect x="2" y="6" width="18" height="12" rx="3"/><path d="M23 10v4M6 10v4M10 10v4M14 10v4"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'
});
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.pulse}</svg>`;
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function localToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
const FIELD_META = {
  heartRate: { label: 'Heart rate', unit: 'bpm', icon: 'heart', tone: 'rose', stroke: '#ec7888' },
  spo2: { label: 'Blood oxygen', unit: '%', icon: 'drop', tone: 'blue', stroke: '#6eaad5' },
  hrv: { label: 'Heart rate variability', unit: 'ms', icon: 'pulse', tone: 'green', stroke: '#6046c9' },
  sleepHours: { label: 'Sleep', unit: 'h', icon: 'moon', tone: 'purple', stroke: '#a487d7' },
  steps: { label: 'Daily movement', unit: 'steps', icon: 'steps', tone: 'sand', stroke: '#eb9a4f' },
  stress: { label: 'Stress', unit: '/100', icon: 'heart', tone: 'peach', stroke: '#ff9d4c' },
  fatigue: { label: 'Fatigue', unit: '/100', icon: 'battery', tone: 'lavender', stroke: '#9f80d5' }
};
const state = { page: 'twin', metric: 'heart', range: '24h', alertFilter: 'active', me: null, status: null, live: false, booted: false, signinError: '' };
const seenAlerts = new Set();
let toastTimer, pollTimer, lastSignature = '';

// ---------- Data from the server ----------
async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'X-Time-Zone': Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(method !== 'GET' && path.startsWith('/api/me/') && state.me?.profile?.id ? { 'X-Profile-Id': state.me.profile.id } : {}) };
  const response = await fetch(path, { method, credentials: 'same-origin', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== '/api/session' && path !== '/api/me' && state.me) { state.me = null; stopPolling(); render(); }
  if (!response.ok) { const err = new Error(data.error || 'Something went wrong. Please try again.'); err.status = response.status; throw err; }
  return data;
}
const me = () => state.me;
const prefs = () => state.me?.prefs || { checked: [], quests: [], xp: 0, resolved: [], calendar: [], unscheduled: [] };
const readings = () => state.me?.readings || [];
const prefsDayFresh = () => prefs().day === localToday();
const checked = () => prefsDayFresh() ? prefs().checked : [];
const quests = () => prefsDayFresh() ? prefs().quests : [];
const habitLog = () => prefsDayFresh() ? prefs().habitLog || {} : {};
// Day-scoped views only use readings from today (local time). Older data stays in history and trends.
function isToday(iso) { const d = new Date(iso); return !Number.isNaN(d.getTime()) && d.toDateString() === new Date().toDateString(); }
function lastSeenField(field) { const rs = readings(); for (let i = rs.length - 1; i >= 0; i--) if (rs[i] && rs[i][field] !== undefined && rs[i][field] !== null) return { value: rs[i][field], at: rs[i].recordedAt, context: rs[i].context, reading: rs[i] }; return null; }
function isReadingToday(r) {
  const sourceDay = /^day:(\d{4}-\d{2}-\d{2})$/.exec(r?.eventId || '')?.[1];
  return sourceDay ? sourceDay === localToday() : isToday(r?.recordedAt);
}
function latestField(field) {
  const rs = readings();
  for (let i=rs.length-1;i>=0;i--) if (rs[i] && Number.isFinite(rs[i][field]) && isReadingToday(rs[i]))
    return { value: rs[i][field], at: rs[i].recordedAt, context: rs[i].context, reading: rs[i] };
  return null;
}
function dayLabel(iso) { const d = new Date(iso); if (Number.isNaN(d.getTime())) return ''; const y = new Date(); y.setDate(y.getDate() - 1); return d.toDateString() === y.toDateString() ? 'yesterday' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
const todayCount = () => state.me?.availability?.day === localToday() ? state.me.availability.readingCount : readings().filter(isReadingToday).length;
function series(field, sinceMs) { return readings().filter(r => r && typeof r[field] === 'number' && Date.parse(r.recordedAt) >= sinceMs && !(r.eventId?.startsWith('day:') && ['heartRate', 'spo2', 'hrv'].includes(field))).map(r => ({ t: Date.parse(r.recordedAt), v: r[field] })); }
function twinView({ overall = false } = {}) {
  const sc = state.me?.scores || {}, p = prefs();
  const at = [sc.stressAt, sc.fatigueAt].filter(Boolean).sort().at(-1) || null;
  // Reported scores win; otherwise use today's calculated values (stress estimated from HRV and resting HR vs baseline; fatigue = 100 − recovery).
  const ins = state.me?.insights?.today && isToday(`${state.me.insights.today.date}T12:00:00`) ? state.me.insights.today : null;
  const reportedStress = sc.stress != null && isToday(sc.stressAt) ? sc.stress : null;
  const stress = reportedStress ?? ins?.stress ?? null, fatigue = (sc.fatigue != null && isToday(sc.fatigueAt) ? sc.fatigue : null) ?? ins?.fatigue ?? null;
  const lastAt = state.me?.profile?.lastReadingAt || null;
  // Landing page: overall load across recent days (recent days weigh more), not just today.
  const cum = overall ? state.me?.insights?.cumulative : null;
  if (overall && cum && (cum.stress != null || cum.fatigue != null)) {
    const f = cum.fatigue; // cum.stress already includes today's reported or estimated stress at full weight
    return { ...twinView(), stress: cum.stress, fatigue: f, recovery: f != null ? 100 - f : null, stressEstimated: !!cum.stressEstimated, hasScores: true, overall: true, overallDays: cum.days };
  }
  return { stress, fatigue, stressEstimated: reportedStress == null && stress != null, recovery: ins?.recovery ?? (fatigue != null ? 100 - fatigue : null), hasScores: stress != null || fatigue != null, overall, scoresAt: at, hadDataBefore: (me()?.profile?.readingCount || 0) > 0, lastDayLabel: lastAt ? dayLabel(lastAt) : '',
    quests: quests(), xp: p.xp || 0, calendar: p.calendar || [], baseCalendar: p.baseCalendar ?? baseEvents(p.calendar, p.unscheduled), unscheduled: p.unscheduled || [], adapted: !!p.adapted, calendarSummary: p.calendarSummary || '',
    coachText: p.coachText || '', coachMode: p.coachMode || 'rules', autoCalendar: !!p.autoCalendar, alerts: (state.me?.alerts || []).filter(a => a.kind === 'twin') };
}
const allAlerts = () => (state.me?.alerts || []).slice().reverse();
const activeAlerts = () => allAlerts().filter(a => !prefs().resolved.includes(a.id));
const time = value => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const signature = m => m ? JSON.stringify([m.profile, m.readings, m.scores, m.insights, m.availability, m.alerts, m.prefs, m.profiles, m.aiConfigured]) : '';
let refreshRequestId = 0;

async function refresh({ quiet = false } = {}) {
  const requestId = ++refreshRequestId;
  try {
    const next = await api('/api/me');
    if (requestId !== refreshRequestId) return;
    const firstLoad = !state.me || state.me.profile?.id !== next.profile?.id;
    for (const a of next.alerts) { if (!seenAlerts.has(a.id) && !firstLoad && !next.prefs?.resolved.includes(a.id)) announce(a); seenAlerts.add(a.id); }
    state.live = true;
    const sig = signature(next); state.me = next;
    if (sig !== lastSignature || !quiet) { lastSignature = sig; render(); }
    startPolling();
  } catch (e) {
    if (requestId !== refreshRequestId) return;
    if (e.status === 401) { if (await localSignIn()) return; state.me = null; render(); return; }
    state.live = false; if (!quiet) { render(); toast(e.message); } else updateLivePill();
  }
}
async function localSignIn(force = false) {
  if (!state.status?.localSignIn || (!force && sessionStorage.getItem('sb-signed-out'))) return false;
  try { await api('/api/session/local', { method: 'POST', body: {} }); sessionStorage.removeItem('sb-signed-out'); await refresh(); return true; } catch { return false; }
}
// ---------- Sensor Bio people ----------
let people = [];
async function openPeople(error = '') {
  openModal(peoplePickerContent(people, { currentProfileId: me()?.profile?.id, loading: !people.length, error }));
  try { people = (await api('/api/admin/sensorbio/people')).people; } catch (err) { error = err.message; }
  const modal = document.getElementById('modal'); if (modal?.open !== false) modal.innerHTML = modal.innerHTML.slice(0, modal.innerHTML.indexOf('<span class="modal-eyebrow">')) + peoplePickerContent(people, { currentProfileId: me()?.profile?.id, error });
}
async function choosePerson(userId) {
  const modal = document.getElementById('modal'), head = () => modal.innerHTML.slice(0, modal.innerHTML.indexOf('<span class="modal-eyebrow">'));
  modal.innerHTML = head() + peoplePickerContent(people, { currentProfileId: me()?.profile?.id, busy: userId });
  try {
    const r = await api('/api/admin/sensorbio/select', { method: 'POST', body: { userId } });
    people = people.map(p => p.userId === userId ? { ...p, profileId: r.profile.id, lastSyncAt: r.profile.lastSyncAt, lastReadingAt: r.profile.lastReadingAt } : p);
    closeModal(); state.page = 'twin'; await refresh(); toast(`Now viewing ${r.profile.name} · from Sensor Bio.`);
  } catch (err) { modal.innerHTML = head() + peoplePickerContent(people, { currentProfileId: me()?.profile?.id, error: err.message }); }
}
async function syncSensorBio() {
  try { await api('/api/me/sensorbio/sync', { method: 'POST', body: {} }); await refresh({ quiet: true }); toast('Up to date with Sensor Bio.'); }
  catch (err) { toast(err.message); }
}
// ---------- Recovery plan & reminders ----------
function todayPlan() {
  const t = twinView(), ins = state.me?.insights;
  return recoveryPlan({ stress: t.stress, fatigue: t.fatigue, sleepHours: ins?.today?.sleepHours ?? null, sleepDebt: ins?.sleepDebt ?? null }, prefs().calendar || []);
}
// Avatar growth: Care XP + days with device data + current streak. Never goes backwards (highest stage is remembered).
function avatarEvolution() {
  const days = [...new Set(readings().map(r => new Date(r.recordedAt).toLocaleDateString('en-CA')))];
  const g = growthPoints({ xp: prefs().xp || 0, dataDays: days }), evo = evolution(g.points), best = Number(prefs().bestStage) || 0;
  if (evo.index > best && state.me?.profile && state.savingStage !== `${state.me.profile.id}:${evo.index}`) {
    state.savingStage = `${state.me.profile.id}:${evo.index}`; state.me.prefs.bestStage = evo.index; saveProgress({ bestStage: evo.index });
    if (state.evoSeen === state.me.profile.id) setTimeout(() => toast(`${profile().twinName} evolved into ${evo.name}!`), 600);
  }
  state.evoSeen = state.me?.profile?.id;
  const shown = best > evo.index ? { ...evolution(STAGES[best].min), points: g.points } : evo;
  return { ...shown, overall: (shown.index + (shown.next ? Math.max(0, Math.min(1, shown.pct)) : 0)) / 4, streak: g.streak, dataDays: g.days };
}
const skippedToday = () => prefs().skippedDay === new Date().toLocaleDateString('en-CA') ? prefs().skipped || [] : [];
const activePlanItems = () => { const s = new Set(skippedToday()); return todayPlan().items.filter(i => !s.has(i.id)); };
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function remind(item, label = '') {
  toast(`${label}${item.time} · ${item.title}: ${item.text}`);
  if (notificationEnabled() && !label) { try { new Notification(`Lumi · ${item.title}`, { body: `${item.text}\n${item.why}`, tag: `lumi-${item.id}` }); } catch {} }
}
let reminderClock = null, lastReminderMin = null, simTimer = null;
function startReminders() {
  if (reminderClock) return; lastReminderMin = nowMinutes();
  reminderClock = setInterval(() => {
    if (!state.me?.profile) return; const now = nowMinutes();
    if (now < lastReminderMin) lastReminderMin = -1; // new day
    for (const item of dueBetween(activePlanItems(), lastReminderMin, now)) remind(item);
    lastReminderMin = now;
  }, 20000);
}
/** Play the rest of today's reminders (or the whole day, if it's over) as they'd arrive, a few seconds apart. */
function simulateReminders() {
  clearInterval(simTimer);
  const items = activePlanItems(), now = nowMinutes(), queue = items.filter(i => i.start >= now).length ? items.filter(i => i.start >= now) : items;
  if (!queue.length) { toast('No reminders left today.'); return; }
  let k = 0; const step = () => { if (k >= queue.length) { clearInterval(simTimer); toast('Preview finished. Real reminders arrive at these times.'); return; } remind(queue[k++], `Preview ${k}/${queue.length} · `); };
  step(); simTimer = setInterval(step, 3500);
}
function startPolling() { startReminders(); if (pollTimer) return; pollTimer = setInterval(() => { if (!document.hidden && state.me) refresh({ quiet: true }); }, 8000); }
function stopPolling() { clearInterval(pollTimer); pollTimer = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me) refresh({ quiet: true }); });
function updateLivePill() { document.querySelectorAll('.live-pill').forEach(el => { el.classList.toggle('on', state.live); el.lastChild.textContent = state.live ? 'Live' : 'Offline'; }); }
function announce(a) {
  toast(a.kind === 'twin' ? `${profile().twinName}: ${a.title}` : `New reading alert: ${a.result.title}`);
  if (notificationEnabled()) { try { const n = new Notification('Lumi · Time for a check-in', { body: 'A new reading or avatar alert is ready to review. Open Lumi for next steps.', tag: 'lumi-alert' }); n.onclick = () => { window.focus(); navigate('alerts'); n.close(); }; } catch {} }
}
const profile = () => state.me?.profile || { id: '', name: 'No profile', initials: '?', twinName: 'Sprout', color: 'sage', keyHint: '' };
async function saveProgress(patch) {
  const p = prefs();
  const body = { day: localToday(), checked: checked(), quests: quests(), ...patch };
  Object.assign(p, { day: localToday(), ...patch }); render();
  try { const r = await api('/api/me/progress', { method: 'POST', body }); state.me.prefs = r.prefs; lastSignature = signature(state.me); render(); }
  catch (e) { toast(e.message); refresh(); }
}

// ---------- Shell ----------
function toast(message) {
  const el = document.getElementById('toast'); el.textContent = message; el.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('visible'), 4500);
}
function brand() { return `<div class="brand-mark">${logoMark('pbn')}</div><span>lu<span class="brand-light">mi</span><span class="brand-dot">.</span></span>`; }
function render() {
  const root = document.getElementById('app');
  if (!state.booted) { root.innerHTML = `<div class="boot-screen"><div class="boot-orb"></div></div>`; return; }
  if (!state.me) { document.body.classList.add('signed-out'); root.innerHTML = renderSignIn(state.status, state.signinError); sync3D(); return; }
  document.body.classList.remove('signed-out'); if (document.body.dataset) document.body.dataset.page = state.page;
  const p = profile();
  const nav = [['twin','spark','My avatar'],['overview','grid','Overview'],['biometrics','pulse','Your body'],['alerts','bell','Alerts'],['calendar','calendar','My calendar'],['plan','leaf','Daily habits'],['history','history','History']];
  root.innerHTML = `<aside class="sidebar" id="sidebar"><a href="#twin" class="brand" aria-label="Lumi home">${brand()}</a><div class="workspace-label">${me().role === 'admin' ? 'ADMIN WORKSPACE' : 'YOUR WELLNESS SPACE'}</div><nav aria-label="Main navigation">${nav.map(([id,ic,label])=>`<button data-page="${id}" class="nav-item ${state.page===id?'selected':''}" aria-label="${label}" title="${label}" ${state.page===id?'aria-current="page"':''}>${icon(ic)}<span class="nav-label">${label}</span>${id==='alerts'&&activeAlerts().length?`<span class="nav-count">${activeAlerts().length}</span><i class="alert-dot" aria-hidden="true"></i>`:''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="device-promo"><div class="device-promo-icon">${icon('plug')}</div><strong>${readings().length ? 'Your devices are connected.' : 'Connect your first device.'}</strong><p>${readings().length ? `Last reading ${escape(ago(me().profile?.lastReadingAt))}.` : 'Send readings with your profile key and the SDK.'}</p><button class="text-button" data-action="connect">Connection guide ${icon('chevron')}</button></div><button class="nav-item ${state.page==='settings'?'selected':''}" data-page="settings" aria-label="Settings" title="Settings">${icon('settings')}<span class="nav-label">Settings</span></button><button class="nav-item" data-action="help" aria-label="Help & resources" title="Help & resources">${icon('help')}<span class="nav-label">Help & resources</span></button><button class="profile profile-button" data-action="profiles" aria-label="${escape(p.name)} · switch profile or sign out" title="${escape(p.name)}"><div class="avatar">${escape(p.initials)}</div><div><strong>${escape(p.name)}</strong><small>${me().role === 'admin' ? 'Admin · switch profile' : escape(p.keyHint)}</small></div>${icon('down')}</button></div></aside>
  <div class="main-shell"><header class="topbar"><div class="topbar-left"><button class="icon-button mobile-menu" data-action="menu" aria-label="Toggle navigation">${icon('menu')}</button><a href="#twin" data-page="twin" class="topbar-brand" aria-label="Lumi home">lu<span>mi</span><i>.</i></a>${state.page==='twin' ? '' : `<span class="topbar-sep" aria-hidden="true"></span><strong class="topbar-title">${nav.find(x=>x[0]===state.page)?.[2] || 'Settings'}</strong>`}</div><div class="topbar-right"><span class="live-pill ${state.live?'on':''}"><i></i>${state.live?'Live':'Offline'}</span><button class="icon-button notification-button" data-page="alerts" aria-label="View health alerts">${icon('bell')}${activeAlerts().length?'<i></i>':''}</button><button class="avatar small" data-action="profiles" aria-label="Profile and sign out">${escape(p.initials)}</button></div></header>
  <main id="main" tabindex="-1">${me().profile ? pageContent() : noProfile()}</main><footer><span>${icon('shield')} Readings are stored on your Lumi server under this profile.</span><span>Wellness awareness. Informed next steps.</span></footer></div>`;
  sync3D();
}
function noProfile() { return `${heading('Create your first profile.','Each profile gets its own secret key for sending readings.')}<div class="card empty-card">${empty('No profiles yet','Create a profile, then use its key with the SDK or curl to send readings.','spark','profiles','Create a profile')}</div>`; }
function pageContent() {
  state.evo = avatarEvolution(); state.twin = twinView({ overall: state.page === 'twin' }); state.plan = todayPlan(); state.skipped = skippedToday(); state.latest = Object.fromEntries(Object.keys(FIELD_META).map(f => [f, latestField(f)]));
  state.readingCount = me().profile.readingCount; state.lastReadingAt = me().profile.lastReadingAt; state.todayCount = todayCount();
  if (state.page === 'twin') return renderTwin(state, profile());
  if (state.page === 'calendar') return renderCalendar(state, profile());
  if (state.page === 'overview') return overview();
  if (state.page === 'biometrics') return body();
  if (state.page === 'alerts') return alertsPage();
  if (state.page === 'plan') return habitsPage();
  if (state.page === 'history') return history();
  return settings();
}
function heading(title, subtitle) { return `<section class="page-heading"><div><div class="eyebrow">${state.page==='overview'?'A MOMENT FOR YOU':'YOUR WELLNESS, YOUR PACE'}</div><h1>${title}</h1><p>${subtitle}</p></div><div class="heading-actions"><span class="date-label">${icon('clock')}${new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</span></div></section>`; }
// ---------- Insights: today vs this person's own baseline ----------
function sparkline(values,color) {
  if (values.length < 2) return `<svg class="sparkline" viewBox="0 0 100 45" aria-hidden="true"><line x1="0" x2="100" y1="30" y2="30" stroke="${color}" stroke-opacity=".35" stroke-dasharray="3 4"/></svg>`;
  const min=Math.min(...values),max=Math.max(...values);
  const points = values.map((v,i)=>`${i*100/(values.length-1)},${40-(v-min)/(max-min||1)*28}`).join(' ');
  return `<svg class="sparkline" viewBox="0 0 100 45" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function alertCard(a, full = false) {
  if (a.kind === 'twin') return renderTwinAlert(a, prefs().resolved.includes(a.id));
  const resolved = prefs().resolved.includes(a.id), urgent = a.result.severity === 'urgent', metricLabel = a.metric === 'heart' ? 'Heart rate' : a.metric === 'oxygen' ? 'Blood oxygen' : 'Reported symptoms';
  return `<article class="reading-alert ${urgent?'urgent':''} ${full?'full-alert':''}"><div class="alert-label"><span>${icon(urgent?'alert':'pulse')}${resolved?'REVIEWED':urgent?'URGENT':'CHECK IN WITH YOURSELF'}</span><small>${time(a.time)}</small></div><h3>${escape(a.result.title)}</h3><p>${escape(a.result.summary)}${a.similar ? ` ${a.similar} similar reading${a.similar === 1 ? '' : 's'} arrived in the same sync.` : ''}</p>${a.value != null ? `<div class="alert-reading"><strong>${a.value}<small>${a.metric==='heart'?'bpm':'%'}</small></strong><span>${metricLabel}<small>${a.context==='active'?'During activity':'At rest'} · From your device</small></span></div>` : ''}<button class="button ${urgent?'danger':'alert-button'}" data-detail="${escape(a.id)}">${urgent?'Get urgent next steps':'See what you can do'}${icon('chevron')}</button></article>`;
}
function empty(title,text,ic='info',action,label) { return `<div class="empty-state"><div class="empty-icon">${icon(ic)}</div><h3>${title}</h3><p>${text}</p>${action?`<button class="button primary" data-action="${action}">${icon('plus')}${label}</button>`:''}</div>`; }
function notificationEnabled() { return 'Notification' in window && Notification.permission === 'granted' && !!prefs().notifications; }
// ===================== Redesigned inner pages (Lumi Light) =====================
const pgHead = (title, sub = '', actions = '') => `<header class="pg-head"><div><span class="pg-eyebrow">${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="pg-actions">${actions}</div>` : ''}</header>`;
const pgSection = (title, body, link = '') => `<section class="pg-section"><div class="pg-section-head"><h2>${title}</h2>${link}</div>${body}</section>`;
const pgLink = (label, attrs) => `<button class="pg-link" ${attrs}>${label}${icon('chevron')}</button>`;
const fmtNum = (v, unit = '') => v == null || Number.isNaN(v) ? '—' : `${typeof v === 'number' ? v.toLocaleString() : escape(v)}${unit}`;
function noTodayBanner() {
  if (!(me()?.profile?.readingCount || 0)) return '';
  if (!todayCount()) return `<div class="pg-banner">${icon('info')}<span><strong>No data available today.</strong> Last reading ${escape(dayLabel(me().profile.lastReadingAt) || 'earlier')}. This fills in when the device syncs.</span></div>`;
  return '';
}
/** Circular gauge. pct 0–1; tone sets the colour. */
function ring(label, value, pct, tone, sub = '') {
  const r = 34, c = 2 * Math.PI * r, p = pct == null || Number.isNaN(pct) ? 0 : Math.max(0, Math.min(1, pct));
  return `<div class="pg-ring tone-${tone}"><svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${r}" class="track"/><circle cx="42" cy="42" r="${r}" class="fill" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}"/></svg><strong>${value}</strong><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
}
const deltaChip = (v, unit, good) => v == null ? '' : `<span class="pg-delta ${v === 0 ? '' : (v > 0) === (good > 0) ? 'good' : 'bad'}">${v > 0 ? '+' : ''}${v}${unit}</span>`;
function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

function overview() {
  const ins = state.me?.insights || {}, t = ins.today || {}, b = ins.baseline, d = ins.deltas || {}, tv = twinView(), plan = todayPlan();
  const first = escape(String(profile().name).split(' ')[0]);
  const status = !todayCount() ? ((me()?.profile?.readingCount || 0) ? 'No data available today' : 'Waiting for your first reading') : { high: 'Your body is under a lot of load today. Go gently.', raised: 'A little more rest than usual would help today.', steady: 'You’re in a steady place today.', unknown: 'Waiting for stress, fatigue or sleep readings.' }[plan.needs.level];
  const rings = `<div class="pg-rings">
    ${ring(`Stress${tv.stressEstimated ? ' est.' : ''}`, fmtNum(tv.stress), tv.stress == null ? null : tv.stress / 100, tv.stress >= 65 ? 'coral' : 'violet', tv.stress == null ? 'no data today' : tv.stress >= 65 ? 'high' : tv.stress >= 40 ? 'moderate' : 'low')}
    ${ring('Recovery', fmtNum(tv.recovery), tv.recovery == null ? null : tv.recovery / 100, 'mint', tv.recovery == null ? 'no data today' : b?.recovery != null ? `usual ${b.recovery}` : '')}
    ${ring('Sleep', fmtNum(t.sleepHours, 'h'), t.sleepHours == null || !b?.sleepHours ? null : t.sleepHours / b.sleepHours, 'blue', t.sleepHours == null ? 'no data today' : b?.sleepHours != null ? `usual ${b.sleepHours}h` : '')}
    ${ring('Steps', t.steps == null ? '—' : t.steps >= 1000 ? `${(t.steps / 1000).toFixed(1)}k` : String(t.steps), t.steps == null || !b?.steps ? null : t.steps / b.steps, 'amber', t.steps == null ? 'no data today' : b?.steps ? `usual ${(b.steps / 1000).toFixed(1)}k` : '')}
  </div>`;
  const now = nowMinutes(), next = activePlanItems().filter(i => i.start + Math.max(i.duration, 1) > now).slice(0, 3);
  const notes = (ins.notes || []).filter(n => !/^No data/.test(n));
  const rows = [
    ['pulse', 'HRV', fmtNum(t.hrv, ' ms'), b?.hrv, ' ms', deltaChip(d.hrvPct, '%', 1)],
    ['heart', 'Resting heart rate', fmtNum(t.restingHr, ' bpm'), b?.restingHr, ' bpm', deltaChip(d.restingHrBpm, ' bpm', -1)],
    ['moon', 'Sleep', fmtNum(t.sleepHours, ' h'), b?.sleepHours, ' h', deltaChip(d.sleepHours, ' h', 1)],
    ['spark', 'Recovery', fmtNum(tv.recovery), b?.recovery, '', deltaChip(d.recovery, '', 1)],
    ['steps', 'Steps', fmtNum(t.steps), b?.steps, '/day', d.stepsPct == null ? '' : `<span class="pg-delta ${d.stepsPct >= 0 ? 'good' : 'bad'}">${d.stepsPct > 0 ? '+' : ''}${d.stepsPct}% pace</span>`],
    ...(ins.sleepDebt != null && ins.sleepTarget != null ? [['clock', 'Sleep debt · 7 days', fmtNum(ins.sleepDebt, ' h'), null, '', '']] : []),
  ];
  const alerts = activeAlerts();
  return `${pgHead(`${greeting()}, ${first}.`, escape(status))}${rings}
  ${notes.length ? `<ul class="pg-notes">${notes.map(n => `<li>${escape(n)}</li>`).join('')}</ul>` : ''}
  ${pgSection('Up next', next.length ? `<ul class="reminder-list">${next.map(i => reminderRow(i, now)).join('')}</ul>` : `<p class="pg-muted">${todayCount() ? 'No upcoming reminders.' : 'Reminders will appear when readings arrive.'}</p>`, pgLink('Whole day', 'data-page="calendar"'))}
  ${pgSection('Today vs your usual', `<div class="pg-list">${rows.map(([ic, label, val, usual, unit, chip]) => `<div class="pg-row"><span class="pg-ico">${icon(ic)}</span><span class="pg-row-main"><strong>${label}</strong><small>${usual != null ? `usual ${fmtNum(usual, unit)}` : label.startsWith('Sleep debt') ? `vs your ${ins.sleepTarget} h target` : 'building your baseline'}</small></span><span class="pg-row-end"><b>${val}</b>${chip}</span></div>`).join('')}</div>`, b ? `<span class="pg-muted small">${b.days}-day baseline</span>` : '')}
  ${alerts.length ? pgSection('Worth your attention', alertCard(alerts[0]), pgLink(`All alerts (${alerts.length})`, 'data-page="alerts"')) : ''}
  <p class="pg-foot">${icon('info')}Baselines are your own previous 7 days. Stress is estimated from HRV and resting heart rate when it isn’t reported; fatigue is 100 − recovery. Wellness estimates, not a diagnosis.</p>`;
}

// ---------- Body (biometrics) ----------
const BODY_METRICS = [['heart', 'heartRate', 'Heart rate'], ['oxygen', 'spo2', 'Oxygen'], ['hrv', 'hrv', 'HRV'], ['sleep', 'sleepHours', 'Sleep'], ['steps', 'steps', 'Steps'], ['stress', 'stress', 'Stress'], ['fatigue', 'fatigue', 'Fatigue']];
const DAILY_FIELDS = new Set(['sleepHours', 'steps', 'stress', 'fatigue']);
// Stress and fatigue are calculated per day on the server (src/insights.mjs), not sent by the device.
const SCORE_FIELDS = new Set(['stress', 'fatigue']);
const weekScores = () => new Map((state.me?.insights?.week || []).map(w => [w.date, w]));
function todayScore(field) {
  const w = weekScores().get(localToday()), tv = twinView();
  const v = field === 'stress' ? tv.stress ?? w?.stress : tv.fatigue ?? w?.fatigue;
  return v == null ? null : { value: v, at: state.me?.profile?.lastReadingAt || new Date().toISOString(), context: 'resting', basis: field === 'stress' ? state.me?.insights?.today?.stressBasis : 'device' };
}
function dailyValues(field, days = 7) {
  const out = [];
  if (SCORE_FIELDS.has(field)) {
    const wk = weekScores();
    for (let i = days - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = d.toLocaleDateString('en-CA');
      const v = i === 0 ? todayScore(field)?.value ?? null : wk.get(key)?.[field] ?? null;
      out.push({ key, label: d.toLocaleDateString('en-US', { weekday: 'short' }), v, today: i === 0 }); }
    return out;
  }
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i); const key = d.toLocaleDateString('en-CA');
    const day = readings().filter(r => r.eventId === `day:${key}` && r[field] != null).at(-1) || readings().filter(r => r.recordedAt && new Date(r.recordedAt).toLocaleDateString('en-CA') === key && r[field] != null).at(-1);
    out.push({ key, label: d.toLocaleDateString('en-US', { weekday: 'short' }), v: day ? day[field] : null, today: i === 0 });
  }
  return out;
}
function bodyChart(field) {
  const meta = FIELD_META[field], now = Date.now();
  if (DAILY_FIELDS.has(field) || state.range === '7d') {
    const vals = DAILY_FIELDS.has(field) ? dailyValues(field) : dailyValues(field).map(x => { const pts = series(field, now - 8 * 864e5).filter(p => new Date(p.t).toLocaleDateString('en-CA') === x.key); return { ...x, v: pts.length ? Math.round(pts.reduce((s, p) => s + p.v, 0) / pts.length * 10) / 10 : null }; });
    const max = SCORE_FIELDS.has(field) ? 100 : Math.max(1, ...vals.map(x => x.v || 0)), min = field === 'spo2' ? Math.min(90, ...vals.filter(x => x.v != null).map(x => x.v)) : 0;
    return `<div class="pg-bars" role="img" aria-label="${escape(meta.label)}, last 7 days">${vals.map(x => `<div class="pg-bar ${x.today ? 'today' : ''} ${x.v == null ? 'empty' : ''}"><span class="pg-bar-val">${x.v == null ? '—' : field === 'steps' ? (x.v / 1000).toFixed(1) + 'k' : x.v}</span><i style="--h:${x.v == null ? 0 : Math.max(4, (x.v - min) / (max - min || 1) * 100)}%"></i><small>${x.today ? 'Today' : x.label}</small></div>`).join('')}</div>`;
  }
  const start = now - 864e5, pts = series(field, start);
  if (pts.length < 2) return `<div class="pg-empty-chart">${icon('pulse')}<span>${pts.length ? 'Only one reading in the last 24 hours.' : 'No readings in the last 24 hours.'}</span><button class="pg-link" data-range="7d">Show 7 days${icon('chevron')}</button></div>`;
  const vals = pts.map(p => p.v), lo = Math.min(...vals) - 3, hi = Math.max(...vals) + 3;
  const x = t => 10 + (t - start) / 864e5 * 680, y = v => 170 - (v - lo) / (hi - lo || 1) * 150;
  const line = pts.map(p => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' '), last = pts.at(-1);
  const hours = Array.from({ length: 5 }, (_, i) => start + i * 864e5 / 4);
  return `<svg class="pg-line" viewBox="0 0 700 200" role="img" aria-label="${escape(meta.label)}, last 24 hours, ${pts.length} readings"><defs><linearGradient id="pg-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b3df5" stop-opacity=".22"/><stop offset="1" stop-color="#5b3df5" stop-opacity="0"/></linearGradient></defs>
    <path d="M${line.replaceAll(' ', ' L')} L${x(last.t).toFixed(1)} 172 L${x(pts[0].t).toFixed(1)} 172 Z" fill="url(#pg-fill)"/><polyline points="${line}" fill="none" stroke="#5b3df5" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(last.t)}" cy="${y(last.v)}" r="5" fill="#ff8a3d" stroke="#fff" stroke-width="2.5"/>
    ${hours.map((h, i) => `<text x="${x(h)}" y="195" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" class="pg-axis">${new Date(h).toLocaleTimeString([], { hour: 'numeric' })}</text>`).join('')}
    <text x="690" y="14" text-anchor="end" class="pg-axis">${Math.round(hi)}</text><text x="690" y="166" text-anchor="end" class="pg-axis">${Math.round(lo)}</text></svg>`;
}
function body() {
  const sel = BODY_METRICS.find(m => m[0] === state.metric) || BODY_METRICS[0], field = sel[1], meta = FIELD_META[field];
  const last = SCORE_FIELDS.has(field) ? todayScore(field) : latestField(field), seen = last || SCORE_FIELDS.has(field) ? null : lastSeenField(field), daily = DAILY_FIELDS.has(field);
  const todayPts = series(field, new Date().setHours(0, 0, 0, 0)).map(p => p.v), weekPts = dailyValues(field).filter(x => !x.today && x.v != null).map(x => x.v);
  const avg = a => a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length * 10) / 10 : null;
  let status = '';
  if (last && (field === 'heartRate' || field === 'spo2')) { const r = evaluateReading({ metric: field === 'heartRate' ? 'heart' : 'oxygen', value: last.value, context: last.context }); status = `<span class="pg-status ${r.severity === 'urgent' ? 'bad' : r.severity === 'attention' ? 'warn' : 'good'}">${r.severity === 'routine' ? 'Within usual range' : 'Worth a look'}</span>`; }
  const stats = [['Today', daily ? fmtNum(last?.value) : fmtNum(avg(todayPts))], ['Your usual', fmtNum(daily ? avg(weekPts) : avg(series(field, Date.now() - 7 * 864e5).filter(p => !isToday(new Date(p.t).toISOString())).map(p => p.v)))], ['Low today', daily ? '—' : fmtNum(todayPts.length ? Math.min(...todayPts) : null)], ['High today', daily ? '—' : fmtNum(todayPts.length ? Math.max(...todayPts) : null)]].filter(([, v], i) => !(daily && i > 1));
  const sd = state.me?.insights?.today?.stressDetail;
  const comparisons = sd ? [sd.parts?.hrv != null ? `HRV ${fmtNum(sd.hrv)} ms vs ${fmtNum(sd.baseHrv)} usual` : null, sd.parts?.restingHr != null ? `resting heart rate ${fmtNum(sd.restingHr)} bpm vs ${fmtNum(sd.baseRestingHr)} usual` : null].filter(Boolean).join(', ') : '';
  const stressEdu = field === 'stress' ? `<div class="pg-row"><span class="pg-ico tone-peach">${icon('info')}</span><span class="pg-row-main"><strong>How stress is calculated</strong><small>${sd?.basis === 'reported' ? 'Today uses the score your device reported.' : comparisons ? `Today: ${comparisons}, compared with your own ${sd.baselineDays}-day baseline.` : 'Waiting for a device stress score, or today’s HRV or resting heart rate with at least 3 prior days of the same signal.'} Estimates compare your measurements with your own history.</small></span></div>` : '';
  const edu = field === 'stress' ? stressEdu : field === 'heartRate' || field === 'spo2' ? (() => { const s = SOURCES[field === 'heartRate' ? 'heart' : 'oxygen']; return `<a class="pg-row pg-row-link" href="${s.url}" target="_blank" rel="noopener noreferrer"><span class="pg-ico">${icon('info')}</span><span class="pg-row-main"><strong>${field === 'heartRate' ? 'Usual resting range: 60–100 bpm' : 'Usual range: 95–100%'}</strong><small>${field === 'heartRate' ? 'Fitness, medication and your own baseline matter.' : 'Altitude, skin pigmentation and sensor fit can affect readings.'}</small></span>${icon('chevron')}</a>`; })() : '';
  return `${pgHead('Your body', 'Every signal from your devices, compared with your own normal.')}
  <div class="pg-chips" role="tablist">${BODY_METRICS.map(([id, , label]) => `<button role="tab" aria-selected="${id === sel[0]}" class="${id === sel[0] ? 'on' : ''}" data-chart="${id}">${label}</button>`).join('')}</div>
  <section class="pg-hero-metric"><div><span class="pg-ico big tone-${meta.tone}">${icon(meta.icon)}</span><span class="pg-hero-label">${meta.label}</span></div>
    <div class="pg-hero-value"><strong>${last ? (field === 'steps' ? last.value.toLocaleString() : last.value) : '—'}</strong><span>${meta.unit}</span></div>
    <small>${last ? `Latest · ${time(last.at)}${last.context === 'active' ? ' · during activity' : ''}` : seen ? `No data today · last ${escape(dayLabel(seen.at))}` : 'No data yet'}</small>${status}</section>
  ${daily ? '' : `<div class="pg-seg"><button class="${state.range === '24h' ? 'on' : ''}" data-range="24h">24 hours</button><button class="${state.range === '7d' ? 'on' : ''}" data-range="7d">7 days</button></div>`}
  <div class="pg-chart">${bodyChart(field)}</div>
  <div class="pg-stats">${stats.map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>
  ${edu ? pgSection('Understand this number', `<div class="pg-list">${edu}</div>`) : ''}`;
}

// ---------- Alerts ----------
function alertsPage() {
  const list = state.alertFilter === 'active' ? activeAlerts() : allAlerts();
  const groups = new Map(); for (const a of list) { const k = new Date(a.time).toDateString(); groups.set(k, [...(groups.get(k) || []), a]); }
  const dayName = k => k === new Date().toDateString() ? 'Today' : dayLabel(new Date(k).toISOString()).replace(/^y/, 'Y');
  return `${pgHead('Alerts', 'Changes worth noticing, with a clear next step.', `<button class="pg-pill" data-action="notifications">${icon('bell')}${notificationEnabled() ? 'Notifications on' : 'Turn on notifications'}</button>`)}
  <div class="pg-seg"><button class="${state.alertFilter === 'active' ? 'on' : ''}" data-filter="active">Needs attention · ${activeAlerts().length}</button><button class="${state.alertFilter === 'all' ? 'on' : ''}" data-filter="all">All</button></div>
  ${list.length ? [...groups].map(([k, as]) => `<h3 class="pg-day">${escape(dayName(k))}</h3><div class="pg-alerts">${as.map(a => alertCard(a, true)).join('')}</div>`).join('') : `<div class="pg-empty">${icon('check')}<strong>All caught up</strong><p>No active alerts. New readings are checked as soon as they arrive.</p></div>`}
  <p class="pg-foot">${icon('info')}Alerts use general adult reference ranges and your stress and fatigue. They can’t diagnose a condition or rule out an emergency.</p>`;
}

// ---------- Habits (wellness plan) ----------
// Today's habits, picked from stress, fatigue, sleep, HRV, resting HR and steps (see src/habits.mjs).
function todayHabits() {
  const t0 = twinView(), t = t0.hasScores ? t0 : twinView({ overall: true }), ins = state.me?.insights || {}, d = ins.deltas || {};
  return pickHabits({ stress: t.stress, fatigue: t.fatigue, sleepHours: ins.today?.sleepHours ?? null, sleepDebt: ins.sleepDebt ?? null,
    hrvPct: d.hrvPct ?? null, restingHrBpm: d.restingHrBpm ?? null, steps: latestField('steps')?.value ?? null, baseSteps: ins.baseline?.steps ?? null,
    windDown: todayPlan().needs.windDown }, checked());
}
// ---------- Habit activities: every habit is completed by doing it, with proof ----------
const todaySteps = () => latestField('steps')?.value ?? null;
const fmtClock = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m >= 720 ? 'pm' : 'am'}`;
const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
function completeHabit(id, proof, extra = {}) {
  if (checked().includes(id)) return;
  const entry = { proof, at: new Date().toISOString(), ...extra };
  saveProgress({ checked: [...checked(), id], habitLog: { ...habitLog(), [id]: entry } });
  closeModal(); toast(`${HABIT_ACTIVITY[id]?.proof || 'Habit'} done · +20 Care XP for ${profile().twinName}`);
}
function proofText(id) {
  const e = habitLog()[id]; if (!e) return 'Completed';
  const t = time(e.at);
  return { guided: `Guided session finished · ${t}`, timer: `${e.note || 'Timer'} finished · ${t}`, device: `Verified by your wearable${e.value != null ? ` · ${Math.round(e.value).toLocaleString()} steps` : ''}`,
    photo: `Photo proof · ${t}`, plan: e.note || 'Bedtime planned', checkin: `Checked in · ${t}`, counter: `${e.value} glasses logged`, pending: 'Waiting for your wearable' }[e.proof] || 'Completed';
}
// Wearable-verified habits complete themselves once the data shows it.
function autoCompleteHabits(habits) {
  if (state.autoChecking) return;
  const steps = todaySteps();
  for (const h of habits) {
    if (checked().includes(h.id) || steps == null) continue;
    const log = habitLog()[h.id];
    const goalMet = h.goal && steps >= h.goal.target;
    const walkMet = h.id === 'walk' && log?.proof === 'pending' && Number.isFinite(log.value) && steps - log.value >= HABIT_ACTIVITY.walk.stepTarget;
    if (goalMet || walkMet) {
      state.autoChecking = true;
      saveProgress({ checked: [...checked(), h.id], habitLog: { ...habitLog(), [h.id]: { proof: 'device', at: new Date().toISOString(), value: steps } } }).finally(() => { state.autoChecking = false; });
      toast(`${h.title}: verified by your wearable. +20 Care XP`); return;
    }
  }
}
function habitCard(h) {
  const on = checked().includes(h.id), a = HABIT_ACTIVITY[h.id] || {}, log = habitLog()[h.id], g = h.goal, steps = todaySteps();
  let progress = '';
  if (!on && g && steps != null) progress = `<div class="hb-progress"><i style="--p:${Math.min(100, Math.round(steps / g.target * 100))}%"></i><span>${Math.round(steps).toLocaleString()} / ${g.target.toLocaleString()} steps</span></div>`;
  if (!on && a.type === 'counter') { const n = log?.value || 0; progress = `<div class="hb-glasses" aria-label="${n} of ${a.target} glasses">${Array.from({ length: a.target }, (_, i) => `<span class="${i < n ? 'on' : ''}">${icon('drop')}</span>`).join('')}</div>`; }
  if (!on && log?.proof === 'pending') progress = `<div class="hb-pending">${icon('clock')}Walk logged at ${time(log.at)} · ${Number.isFinite(log.value) ? `checking your wearable for +${a.stepTarget.toLocaleString()} steps${steps != null ? ` (now +${Math.max(0, Math.round(steps - log.value)).toLocaleString()})` : ''}` : 'starting step count unavailable; try again once your wearable syncs'}</div>`;
  const locked = a.type === 'checkin' && nowMinutes() < a.after;
  const btn = on ? `<span class="hb-done">${icon('check')}<span>${escape(proofText(h.id))}</span><b>+20 XP</b></span>`
    : `<button class="button primary hb-start" data-hb-start="${h.id}" ${locked ? 'disabled' : ''}>${locked ? `Opens at ${fmtClock(a.after)}` : escape(a.type === 'counter' ? `${a.start} (${log?.value || 0}/${a.target})` : a.start)}</button>`;
  return `<article class="hb-card ${on ? 'is-done' : ''}">
    <header><span class="pg-ico tone-${h.color}">${icon(h.icon)}</span><span class="hb-kind">${escape(activityLabel(h.id))}</span></header>
    <h3>${escape(h.title)}</h3><p>${escape(h.text)}</p>
    <div class="hb-why">${icon('pulse')}<span>${escape(h.why)}</span></div>${progress}
    <div class="hb-actions">${btn}</div></article>`;
}
function habitsPage() {
  const habits = todayHabits(), total = habits.length, done = habits.filter(h => checked().includes(h.id)).length, xp = prefs().xp || 0, tv = twinView();
  setTimeout(() => autoCompleteHabits(habits), 0);
  const chip = (label, v, hi) => `<span class="hb-chip ${v != null && v >= hi ? 'hot' : ''}">${label} <b>${v ?? '—'}</b></span>`;
  const hasData = readings().length > 0;
  return `${pgHead('Daily habits', hasData ? `Suggestions informed by your available readings. Do them here to earn Care XP for ${escape(profile().twinName)}.` : 'General habit suggestions while you wait for your first reading.')}
  <section class="hb-hero">${ring('done today', `${done}/${total}`, total ? done / total : 0, 'violet')}
    <div><strong>${done === total ? 'All done. Lovely work.' : done ? `${total - done} to go` : 'Pick one to start'}</strong><p>${xp.toLocaleString()} Care XP so far</p>
    <div class="hb-chips">${chip('Stress', tv.stress, 60)}${chip('Fatigue', tv.fatigue, 60)}${chip('Sleep', state.me?.insights?.today?.sleepHours != null ? state.me.insights.today.sleepHours + ' h' : null, 99)}</div></div></section>
  <div class="hb-grid">${habits.map(habitCard).join('')}</div>
  ${pgSection('Recovery today', `<p class="pg-muted">${todayPlan().items.length ? `${todayPlan().items.filter(i => i.kind === 'nap' || i.kind === 'break').length} naps and breaks are planned from your available readings.` : 'Waiting for readings to plan recovery reminders.'}</p>`, pgLink('Open calendar', 'data-page="calendar"'))}
  <p class="pg-foot">${icon('info')}Habits change with your stress, fatigue, sleep and heart data, and are completed by doing them: guided sessions, timers, your wearable’s data, or a photo that stays on your device. General wellbeing suggestions only; follow your clinician’s advice about exercise, rest and fluids.</p>`;
}

let hbTimer = null, hbAudio = null;
const stopHabitTimer = () => { clearInterval(hbTimer); hbTimer = null; };
document.getElementById('modal').addEventListener('close', stopHabitTimer);
const hbHead = (h, eyebrow) => `<span class="modal-eyebrow">${eyebrow}</span><h2 id="modal-title">${escape(h.title)}</h2>`;
function chime() { try { hbAudio ||= new AudioContext(); const o = hbAudio.createOscillator(), g = hbAudio.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(.0001, hbAudio.currentTime); g.gain.exponentialRampToValueAtTime(.25, hbAudio.currentTime + .05); g.gain.exponentialRampToValueAtTime(.0001, hbAudio.currentTime + 1.2); o.connect(g).connect(hbAudio.destination); o.start(); o.stop(hbAudio.currentTime + 1.3); } catch {} }

function startHabit(id) {
  const h = todayHabits().find(x => x.id === id), a = HABIT_ACTIVITY[id]; if (!h || !a) return;
  stopHabitTimer();
  if (a.type === 'breathing') return breathingModal(h, a);
  if (a.type === 'timer') return timerModal(h, a);
  if (a.type === 'walk') return walkModal(h, a);
  if (a.type === 'steps') return stepsModal(h);
  if (a.type === 'plan') return planModal(h, a);
  if (a.type === 'checkin') return checkinModal(h, a);
  if (a.type === 'counter') { const n = (habitLog()[id]?.value || 0) + 1; if (n >= a.target) return completeHabit(id, 'counter', { value: n });
    saveProgress({ habitLog: { ...habitLog(), [id]: { proof: 'counter', at: new Date().toISOString(), value: n } } }); toast(`Glass ${n} of ${a.target} logged.`); }
}

// Guided breathing: an orb that grows on the in-breath and shrinks on the out-breath, with a phase cue and countdown.
function breathingModal(h, a) {
  const [i, hold, o, rest] = a.pattern, total = a.minutes * 60, profileId = profile().id;
  openModal(`${hbHead(h, 'GUIDED BREATHING')}<p class="modal-intro">Breathe in for ${i}${hold ? `, hold for ${hold}` : ''}, out for ${o}${rest ? `, hold for ${rest}` : ''}. Follow the circle. Stop if you feel light-headed.</p>
    <div class="hb-breath" id="hb-breath" data-phase="ready"><div class="hb-orb" id="hb-orb"></div><div class="hb-cue"><strong id="hb-cue">Ready</strong><span id="hb-count">${a.minutes}:00</span></div></div>
    <div class="hb-meter"><i id="hb-meter" style="--p:0%"></i></div><p class="hb-sub" id="hb-sub">${a.minutes} minutes · about ${Math.round(total / (i + hold + o + rest))} breaths</p>
    <div class="modal-actions"><button class="button secondary" data-action="close">Stop</button><button class="button primary" id="hb-go" data-hb-breath="${h.id}">${icon('spark')}Begin</button></div>`);
  document.getElementById('hb-go').onclick = () => {
    document.getElementById('hb-go').disabled = true; const t0 = Date.now(), orb = document.getElementById('hb-orb'), box = document.getElementById('hb-breath'); let last = '';
    hbTimer = setInterval(() => {
      if (!document.getElementById('modal').open || profileId !== profile().id) return stopHabitTimer();
      const t = (Date.now() - t0) / 1000;
      if (t >= total) { stopHabitTimer(); chime(); box.dataset.phase = 'done'; document.getElementById('hb-cue').textContent = 'Well done';
        document.getElementById('hb-count').textContent = '0:00'; document.getElementById('hb-meter').style.setProperty('--p', '100%');
        const go = document.getElementById('hb-go'); go.disabled = false; go.innerHTML = `${icon('check')}Complete · +20 XP`; go.onclick = () => completeHabit(h.id, 'guided', { note: `${a.minutes} min` }); return; }
      const ph = breathPhase(a.pattern, t);
      if (ph.phase !== last) { last = ph.phase; box.dataset.phase = ph.phase; orb.style.transitionDuration = `${ph.length}s`; }
      document.getElementById('hb-cue').textContent = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out', rest: 'Hold' }[ph.phase] + ` · ${ph.left}`;
      document.getElementById('hb-count').textContent = mmss(Math.ceil(total - t)); document.getElementById('hb-meter').style.setProperty('--p', `${t / total * 100}%`);
    }, 200);
  };
}

// Timed activity with prompts that change as it goes; optional activity choice and photo alternative.
function timerModal(h, a, note = '') {
  const total = a.minutes * 60, profileId = profile().id;
  openModal(`${hbHead(h, a.alarm ? 'NAP TIMER' : 'GUIDED TIMER')}<p class="modal-intro">${escape(h.text)}</p>
    ${a.choices ? `<div class="hb-choices" role="radiogroup" aria-label="Choose an activity">${a.choices.map((c, k) => `<button role="radio" aria-checked="${k === 0}" class="${k === 0 ? 'on' : ''}" data-hb-choice="${escape(c)}">${escape(c)}</button>`).join('')}</div>` : ''}
    <div class="hb-clock"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="track"/><circle cx="60" cy="60" r="52" class="arc" id="hb-arc" style="--p:0"/></svg><div><strong id="hb-left">${a.minutes}:00</strong><span id="hb-state">Ready</span></div></div>
    <p class="hb-prompt" id="hb-prompt">${escape(a.prompts?.[0] || '')}</p>
    ${a.photo ? `<label class="hb-photo">${icon('sun')}<span>Or add a photo of where you are instead of the timer</span><input type="file" accept="image/*" capture="environment" id="hb-photo"></label><img id="hb-preview" class="hb-preview" alt="Your photo proof" hidden>` : ''}
    <div class="modal-actions"><button class="button secondary" data-action="close">Not now</button><button class="button primary" id="hb-go">${icon('clock')}Start ${a.minutes}-minute timer</button></div>
    ${a.photo ? '<p class="hb-sub">Photos stay on your device; only “photo proof” is saved.</p>' : ''}`);
  let choice = a.choices?.[0] || '';
  document.querySelectorAll('[data-hb-choice]').forEach(b => b.onclick = () => { choice = b.dataset.hbChoice; document.querySelectorAll('[data-hb-choice]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); });
  const photo = document.getElementById('hb-photo');
  if (photo) photo.onchange = () => { const f = photo.files?.[0]; if (!f) return; const img = document.getElementById('hb-preview'); img.src = URL.createObjectURL(f); img.hidden = false;
    const go = document.getElementById('hb-go'); stopHabitTimer(); go.disabled = false; go.innerHTML = `${icon('check')}Submit photo proof · +20 XP`; go.onclick = () => completeHabit(h.id, 'photo'); };
  document.getElementById('hb-go').onclick = () => {
    const go = document.getElementById('hb-go'); go.disabled = true; go.textContent = 'In progress…'; document.querySelectorAll('[data-hb-choice]').forEach(b => b.disabled = true);
    const t0 = Date.now(); document.getElementById('hb-state').textContent = choice || 'In progress';
    hbTimer = setInterval(() => {
      if (!document.getElementById('modal').open || profileId !== profile().id) return stopHabitTimer();
      const t = Math.min(total, (Date.now() - t0) / 1000), left = Math.ceil(total - t);
      document.getElementById('hb-left').textContent = mmss(left); document.getElementById('hb-arc').style.setProperty('--p', t / total);
      if (a.prompts) document.getElementById('hb-prompt').textContent = a.prompts[Math.min(a.prompts.length - 1, Math.floor(t / total * a.prompts.length))];
      if (t >= total) { stopHabitTimer(); chime(); if (a.alarm) { chime(); setTimeout(chime, 1400); } document.getElementById('hb-state').textContent = 'Done';
        go.disabled = false; go.innerHTML = `${icon('check')}Complete · +20 XP`; go.onclick = () => completeHabit(h.id, 'timer', { note: choice ? `${choice}, ${a.minutes} min` : `${a.minutes}-minute ${a.proof.toLowerCase()}` }); }
    }, 250);
  };
}

// Walk: timer, then the wearable confirms the step count went up. Falls back to verifying later, or a photo.
function walkModal(h, a) {
  const start = todaySteps(), total = a.minutes * 60, profileId = profile().id;
  openModal(`${hbHead(h, 'WALK · VERIFIED BY YOUR WEARABLE')}<p class="modal-intro">Walk at an easy pace for ${a.minutes} minutes. When you’re back, Lumi checks your Sensor Bio steps went up by at least ${a.stepTarget.toLocaleString()}.</p>
    <div class="hb-clock"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="track"/><circle cx="60" cy="60" r="52" class="arc" id="hb-arc" style="--p:0"/></svg><div><strong id="hb-left">${a.minutes}:00</strong><span id="hb-state">${start != null ? `${Math.round(start).toLocaleString()} steps now` : 'No steps synced yet today'}</span></div></div>
    <p class="hb-prompt" id="hb-prompt">Keep your wearable on. Steps sync from Sensor Bio after the walk.</p>
    <div class="modal-actions"><button class="button secondary" data-action="close">Not now</button><button class="button primary" id="hb-go">${icon('steps')}Start walk</button></div>`);
  document.getElementById('hb-go').onclick = () => {
    const go = document.getElementById('hb-go'); go.disabled = true; go.textContent = 'Walking…'; const t0 = Date.now();
    hbTimer = setInterval(async () => {
      if (!document.getElementById('modal').open || profileId !== profile().id) return stopHabitTimer();
      const t = Math.min(total, (Date.now() - t0) / 1000);
      document.getElementById('hb-left').textContent = mmss(Math.ceil(total - t)); document.getElementById('hb-arc').style.setProperty('--p', t / total);
      if (t >= total) { stopHabitTimer(); chime(); go.textContent = 'Checking your wearable…';
        try { await api('/api/me/sensorbio/sync', { method: 'POST', body: {} }); await refresh({ quiet: true }); } catch {}
        const now = todaySteps(), gained = now != null && start != null ? now - start : null;
        if (gained != null && gained >= a.stepTarget) return completeHabit(h.id, 'device', { value: now });
        saveProgress({ habitLog: { ...habitLog(), [h.id]: { proof: 'pending', at: new Date().toISOString(), ...(start != null ? { value: start } : {}) } } });
        document.getElementById('hb-prompt').textContent = start == null ? 'The starting step count was unavailable. Sync your wearable before starting another walk to verify the change.' : gained == null ? 'Your wearable hasn’t synced today’s steps yet. Lumi will verify the walk automatically when it does.' : `So far +${Math.max(0, Math.round(gained)).toLocaleString()} steps have synced. Lumi will finish verifying when the rest arrive.`;
        go.disabled = false; go.innerHTML = 'Verify automatically later'; go.onclick = closeModal; }
    }, 250);
  };
}
function stepsModal(h) {
  const steps = todaySteps(), g = h.goal;
  openModal(`${hbHead(h, 'STEP GOAL · VERIFIED BY YOUR WEARABLE')}<p class="modal-intro">This one completes itself when Sensor Bio shows ${g.target.toLocaleString()} steps today. Any walking counts.</p>
    <div class="hb-progress big"><i style="--p:${Math.min(100, Math.round((steps || 0) / g.target * 100))}%"></i><span>${steps != null ? Math.round(steps).toLocaleString() : '—'} / ${g.target.toLocaleString()} steps</span></div>
    <div class="modal-actions"><button class="button secondary" data-action="close">Close</button><button class="button primary" id="hb-sync">${icon('steps')}Sync steps now</button></div>`);
  document.getElementById('hb-sync').onclick = async () => { const b = document.getElementById('hb-sync'); b.disabled = true; b.textContent = 'Syncing…';
    try { await api('/api/me/sensorbio/sync', { method: 'POST', body: {} }); await refresh({ quiet: true }); } catch (e) { toast(e.message); }
    if (checked().includes(h.id)) return; stepsModal(todayHabits().find(x => x.id === h.id) || h); };
}
function planModal(h, a) {
  const def = Math.min(23 * 60 + 30, (todayPlan().needs.windDown || 21 * 60 + 30) + 60), val = `${String(Math.floor(def / 60)).padStart(2, '0')}:${String(def % 60).padStart(2, '0')}`;
  openModal(`${hbHead(h, 'TONIGHT’S PLAN')}<p class="modal-intro">${escape(h.why)}</p>
    <label class="hb-field">Bedtime tonight<input type="time" id="hb-bed" value="${val}"></label>
    <div class="hb-steps">${a.items.map((t, k) => `<label><input type="checkbox" data-hb-item="${k}"><span>${escape(t)}</span></label>`).join('')}</div>
    <p class="hb-sub">Tomorrow, Lumi compares this plan with the sleep your wearable records.</p>
    <div class="modal-actions"><button class="button secondary" data-action="close">Not now</button><button class="button primary" id="hb-go" disabled>Tick every step to commit</button></div>`);
  const boxes = [...document.querySelectorAll('[data-hb-item]')], go = document.getElementById('hb-go');
  boxes.forEach(b => b.onchange = () => { const all = boxes.every(x => x.checked); go.disabled = !all; go.innerHTML = all ? `${icon('check')}Commit to my bedtime · +20 XP` : 'Tick every step to commit'; });
  go.onclick = () => { const [hh, mm] = document.getElementById('hb-bed').value.split(':').map(Number); completeHabit(h.id, 'plan', { note: `Bed by ${fmtClock(hh * 60 + mm)} · wind-down done` }); };
}
function checkinModal(h, a) {
  openModal(`${hbHead(h, 'HONEST CHECK-IN')}<p class="modal-intro">${escape(a.question)}</p>
    <div class="modal-actions"><button class="button secondary" id="hb-yes">Yes, I had some</button><button class="button primary" id="hb-no">${icon('check')}No caffeine since 2 pm</button></div>
    <p class="hb-sub">Honesty helps: Lumi uses this to explain your sleep, not to judge it.</p>`);
  document.getElementById('hb-no').onclick = () => completeHabit(h.id, 'checkin', { note: 'No caffeine after 2 pm' });
  document.getElementById('hb-yes').onclick = () => { closeModal(); toast('Thanks for being honest. Try switching to water or herbal tea for the rest of today.'); };
}
document.addEventListener('click', e => { const b = e.target.closest('[data-hb-start]'); if (b && !b.disabled) startHabit(b.dataset.hbStart); });

// ---------- History ----------
function history() {
  const rows = readings().slice().reverse().slice(0, 300);
  const chips = r => Object.keys(FIELD_META).filter(f => r[f] !== undefined).map(f => `<span class="pg-chip tone-${FIELD_META[f].tone}">${icon(FIELD_META[f].icon)}${f === 'steps' ? r[f].toLocaleString() : r[f]}<small>${FIELD_META[f].unit}</small></span>`).join('');
  const groups = new Map(); for (const r of rows) { const k = new Date(r.recordedAt).toDateString(); groups.set(k, [...(groups.get(k) || []), r]); }
  const dayName = k => k === new Date().toDateString() ? 'Today' : new Date(k).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  return `${pgHead('History', `${readings().length.toLocaleString()} readings for ${escape(profile().name)}.`, `<button class="pg-pill" data-action="export">${icon('download')}Export</button>`)}${noTodayBanner()}
  ${rows.length ? [...groups].map(([k, rs]) => `<h3 class="pg-day">${escape(dayName(k))} <span>${rs.length}</span></h3><div class="pg-list">${rs.map(r => `<div class="pg-row ${r.eventId?.startsWith('day:') ? 'is-summary' : ''}"><span class="pg-time">${r.eventId?.startsWith('day:') ? 'Day' : time(r.recordedAt)}</span><span class="pg-row-main pg-chips-row">${chips(r)}${r.symptoms ? `<span class="pg-chip tone-red">${icon('alert')}Symptoms</span>` : ''}</span><span class="pg-src">${escape(r.eventId?.startsWith('day:') ? 'Daily summary' : r.device || 'SDK')}${r.context === 'active' ? ' · active' : ''}</span></div>`).join('')}</div>`).join('') : `<div class="pg-empty">${icon('pulse')}<strong>Your first reading starts here</strong><p>Connect a device and its readings will appear here.</p><button class="pg-pill" data-action="connect">${icon('plus')}Connect a device</button></div>`}
  <p class="pg-foot">${icon('shield')}Showing the latest ${Math.min(300, rows.length)} readings. Export includes everything shown here.</p>`;
}

// ---------- Settings ----------
function settings() {
  const p = profile(), isPrimary = p.id === 'primary', sb = p.source === 'sensorbio';
  const row = (ic, title, sub, end = '') => `<div class="pg-row"><span class="pg-ico">${icon(ic)}</span><span class="pg-row-main"><strong>${title}</strong><small>${sub}</small></span><span class="pg-row-end">${end}</span></div>`;
  return `${pgHead('Settings', `${escape(p.name)} · ${me().role === 'admin' ? 'admin session' : 'profile session'}`)}
  ${pgSection('Data source', `<div class="pg-list">${sb ? row('plug', 'Sensor Bio', `Synced ${escape(ago(p.lastSyncAt) || 'not yet')}`, `<button class="pg-pill" data-action="sync-sensorbio">${icon('reset')}Sync now</button>`) : ''}${row('key', 'Profile key', `<code>${escape(p.keyHint)}</code>${isPrimary ? ' · from SDK_KEY in .env' : ''}`, `<button class="pg-pill" data-action="connect">Connect</button>`)}${isPrimary || sb ? '' : row('key', 'Rotate key', 'Issue a new key; the old one stops working.', `<button class="pg-pill" data-action="rotate-key">Rotate</button>`)}</div>`)}
  ${pgSection('Reminders & alerts', `<div class="pg-list">${row('bell', 'Browser notifications', 'Naps, breaks and reading alerts while Lumi is open. Never includes biometric values.', `<button role="switch" aria-checked="${notificationEnabled()}" aria-label="Browser notifications" class="toggle ${notificationEnabled() ? 'on' : ''}" data-action="notifications"><span></span></button>`)}${row('calendar', 'Auto-adjust my day', 'Replan work blocks when stress or fatigue changes.', `<button class="toggle ${prefs().autoCalendar ? 'on' : ''}" role="switch" aria-label="Auto-adjust calendar" aria-checked="${!!prefs().autoCalendar}" data-action="auto-calendar"><span></span></button>`)}</div>`)}
  ${pgSection('Data & privacy', `<div class="pg-list">${row('shield', 'Where data lives', escape(me().storage === 'supabase' ? 'Supabase (server-side only)' : me().storage === 'file' ? 'This computer · data/sensor-bio.json' : 'Server memory'))}${row('download', 'Export readings', `${readings().length.toLocaleString()} readings`, `<button class="pg-pill" data-action="export">Export</button>`)}${row('alert', 'Delete this profile’s data', 'Removes readings, alerts and progress.', `<button class="pg-pill danger" data-action="reset">Delete</button>`)}</div>`)}
  ${pgSection('Session', `<div class="pg-list">${row('lock', me().role === 'admin' ? 'Admin' : escape(p.name), `AI coaching is ${me().aiConfigured ? 'on' : 'off'}.`, `<button class="pg-pill" data-action="signout">${icon('logout')}Sign out</button>`)}</div>`)}`;
}

// ---------- Modals ----------
function openModal(content) { const modal=document.getElementById('modal'); modal.innerHTML=`<button class="modal-close icon-button" data-action="close" aria-label="Close dialog">${icon('close')}</button>${content}`; if(!modal.open)modal.showModal(); }
function closeModal(){document.getElementById('modal').close();}
function detailModal(id){const a=(state.me?.alerts||[]).find(x=>x.id===id);if(!a||a.kind!=='reading')return;const r=a.result,urgent=r.severity==='urgent';openModal(`<div class="modal-status-icon ${urgent?'red':'amber'}">${icon(urgent?'alert':'heart')}</div><span class="modal-eyebrow">DEVICE READING · ${time(a.time)}</span><h2 id="modal-title">${escape(r.title)}</h2><p class="modal-intro">${escape(r.summary)}</p><div class="guidance-steps">${r.steps.map((step,i)=>`<div><span class="step-number">${i+1}</span><p>${escape(step)}</p></div>`).join('')}</div><a class="source-link" href="${escape(r.source.url)}" target="_blank" rel="noopener noreferrer">${icon('info')}${escape(r.source.title)}${icon('chevron')}</a><p class="guidance-note">General adult guidance, not a diagnosis. Follow your clinician’s personal care plan. Sensor readings can be inaccurate, and symptoms matter even with a typical reading.</p><div class="modal-actions"><button class="button secondary" data-page="history">See reading history</button><button class="button primary" data-resolve="${escape(a.id)}">${icon('check')}${prefs().resolved.includes(a.id)?'Reviewed':'Mark reviewed'}</button></div>`);}
function twinDetail(id){const a=(state.me?.alerts||[]).find(a=>a.id===id);if(!a)return;openModal(`<span class="modal-eyebrow">AVATAR ALERT · ${time(a.time)}</span><h2 id="modal-title">${escape(a.title)}</h2><p class="modal-intro">${escape(a.message)}</p><div class="guidance-steps"><div><span class="step-number">1</span><p>Check how you actually feel. Stress and fatigue scores are wellness estimates from your device, not medical measurements.</p></div><div><span class="step-number">2</span><p>Consider a quiet pause and a manageable next task. Adapting your calendar adds a recovery break and keeps fixed meetings in place.</p></div><div><span class="step-number">3</span><p>If fatigue persists, affects daily life, or worries you, seek medical advice. For chest pain, severe breathing difficulty, or fainting, call your local emergency number.</p></div></div><a class="source-link" href="https://www.nhs.uk/symptoms/tiredness-and-fatigue/" target="_blank" rel="noopener noreferrer">${icon('info')}NHS · Tiredness and fatigue ${icon('chevron')}</a><div class="modal-actions"><button class="button secondary" data-action="adapt-and-view">Adapt my calendar</button><button class="button primary" data-resolve="${escape(a.id)}">${icon('check')}Mark reviewed</button></div>`);}
function helpModal(){openModal(`<span class="modal-eyebrow">A LITTLE CONTEXT</span><h2 id="modal-title">Thoughtful guidance.<br>Trusted sources.</h2><p class="modal-intro">Lumi helps you notice changes and find a next step. It does not diagnose conditions, detect heart rhythm disorders, or replace medical care.</p><div class="resource-list">${Object.entries(SOURCES).map(([id,s])=>`<a href="${s.url}" target="_blank" rel="noopener noreferrer"><span class="metric-icon ${id==='heart'?'rose':'blue'}">${icon(id==='heart'?'heart':'drop')}</span><span><strong>${id==='heart'?'Understanding your heart rate':'Understanding blood oxygen'}</strong><small>${id==='heart'?'American Heart Association':'MedlinePlus · US National Library of Medicine'}</small></span>${icon('chevron')}</a>`).join('')}</div><div class="emergency-note">${icon('alert')}<p>Chest pain, severe shortness of breath, fainting, or sudden severe dizziness? Call your local emergency number (911 in the US). Don’t wait for an app alert.</p></div><p class="guidance-note">Alerts use general adult ranges, not personalized clinical thresholds. Stress and fatigue scores come from your device and are not medical measurements.</p>`);}
async function notifications(){
  if(notificationEnabled()){await saveProgress({notifications:false});toast('Browser notifications paused. In-app alerts remain available.');return;}
  if(!('Notification' in window)){toast('This browser does not support notifications. In-app alerts are available.');return;}
  try{const permission=await Notification.requestPermission();await saveProgress({notifications:permission==='granted'});toast(permission==='granted'?'Alert notifications enabled while this app is open.':'Notifications are unavailable or blocked. You can still review in-app alerts.');}catch{toast('Could not enable notifications. In-app alerts are available.');}
}
function download(name, type, text){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportData(){if(!readings().length){toast('There are no readings to export yet.');return;}download(`lumi-${profile().name.replace(/\W+/g,'-').toLowerCase()}-${localToday()}.json`,'application/json',JSON.stringify({app:'Lumi',profile:profile().name,exportedAt:new Date().toISOString(),readings:readings(),alerts:state.me.alerts},null,2));toast('Your readings have been exported.');}
function exportCalendar(){
  const date=localToday().replaceAll('-',''),stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const icsEscape=s=>String(s).replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(',','\\,').replaceAll(';','\\;');
  const fold=l=>l.length<=74?l:l.match(/.{1,74}/g).join('\r\n ');
  const dt=m=>`${date}T${formatTime(m).replace(':','')}00`;
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lumi//Planner//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',...[...prefs().calendar.filter(e => e.type !== 'recovery' || e.fixed || !skippedToday().includes(e.id)), ...activePlanItems().filter(i => i.duration >= 5 && !i.calendarEvent)].flatMap(e=>['BEGIN:VEVENT',`UID:${profile().id}-${e.id}-${date}@lumi.local`,`DTSTAMP:${stamp}`,`DTSTART:${dt(e.start)}`,`DTEND:${dt(e.start+e.duration)}`,`SUMMARY:${icsEscape(e.title)}`,`DESCRIPTION:Lumi plan. ${e.fixed?'Fixed commitment.':'Flexible planning suggestion.'}`,'END:VEVENT']),'END:VCALENDAR'];
  download(`lumi-plan-${localToday()}.ics`,'text/calendar;charset=utf-8',lines.map(fold).join('\r\n')+'\r\n');toast('Calendar downloaded for your review.');
}
let pauseTimer;
function pauseModal(){
  clearInterval(pauseTimer);const profileId=profile().id;
  openModal(`<span class="modal-eyebrow">A LITTLE ROOM TO BREATHE</span><h2 id="modal-title">One minute, just for you.</h2><p class="modal-intro">Sit comfortably. Let your breathing find its own easy rhythm, without forcing it. Stop if you feel uncomfortable.</p><div class="pause-orb"><span id="pause-seconds">60</span><small>Take your time.</small></div><p class="pause-note">This timer doesn’t measure your stress. Notice how you feel afterward, and log it if you like.</p><button class="button primary form-submit" data-action="complete-pause" id="complete-pause" disabled>Finish your mindful pause</button><a class="source-link" href="https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/" target="_blank" rel="noopener noreferrer">${icon('info')}NHS · Breathing exercises for stress ${icon('chevron')}</a>`);
  const end=Date.now()+60000;pauseTimer=setInterval(()=>{if(!document.getElementById('modal').open||profileId!==profile().id){clearInterval(pauseTimer);return;}const remaining=Math.max(0,Math.ceil((end-Date.now())/1000));document.getElementById('pause-seconds').textContent=remaining;if(!remaining){clearInterval(pauseTimer);document.getElementById('complete-pause').disabled=false;}},250);
}
document.getElementById('modal').addEventListener('close',()=>clearInterval(pauseTimer));
document.getElementById('modal').addEventListener('click',e=>{if(e.target.id==='modal'){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});

// ---------- Actions ----------
function navigate(page){state.page=page;render();window.scrollTo({top:0,behavior:'instant'});}
function awardQuest(id){if(quests().includes(id)){toast('Already completed today. Your avatar appreciates the care.');return;}saveProgress({quests:[...quests(),id]});toast('+30 Care XP · A small act of care, just for you.');}
// ---------- Editing your schedule ----------
async function editCalendar(body, message) {
  const profileId = profile().id;
  try { const r = await api('/api/me/calendar', { method: 'POST', body }); if (profile().id !== profileId) return; ++refreshRequestId; state.me.prefs = r.prefs; closeModal(); render(); if (message) toast(message); }
  catch (e) { toast(e.message); }
}
function eventForm(id) {
  const originals = prefs().baseCalendar ?? baseEvents(prefs().calendar, prefs().unscheduled);
  const ev = id ? originals.find(e => e.id === id) : null;
  if (id && !ev) { toast('That event is no longer on your calendar.'); return; }
  const rules = ev ? eventRules(ev) : { importance: 'normal', strictness: 'flexible' };
  const start = ev ? (ev.sourceStart ?? ev.start) : Math.min(1380, Math.ceil(nowMinutes() / 30) * 30 + 30);
  const dur = ev?.duration ?? 30;
  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  openModal(`<span class="modal-eyebrow">${ev ? 'EDIT EVENT' : 'NEW EVENT'}</span><h2 id="modal-title">${ev ? escape(ev.sourceTitle || ev.title) : 'Add to your day'}</h2>
  <form id="event-form" class="event-form" data-id="${ev ? escape(id) : ''}">
   <label>Name<input name="title" required maxlength="60" value="${ev ? escape(ev.sourceTitle || ev.title) : ''}" placeholder="e.g. Doctor’s appointment"></label>
   <div class="event-form-row"><label>Preferred start<input name="start" type="time" step="300" required value="${hhmm(start)}"></label>
   <label>Length<select name="duration">${[15, 30, 45, 60, 90, 120, 180, 240].concat(dur).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).map(v => `<option value="${v}" ${v === dur ? 'selected' : ''}>${v < 60 ? `${v} min` : `${v / 60} h`}</option>`).join('')}</select></label></div>
   <label>Kind<select name="type">${[['meeting', 'Meeting'], ['focus', 'Focus work'], ['personal', 'Personal']].map(([v, l]) => `<option value="${v}" ${(ev?.type || 'personal') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
   <div class="event-form-row"><label>Importance<select name="importance">${[['high', 'High — do first'], ['normal', 'Normal'], ['low', 'Low — can wait']].map(([v, l]) => `<option value="${v}" ${rules.importance === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
   <label>Timing rule<select name="strictness">${[['fixed', 'Fixed — exact time'], ['near', 'Within 30 min'], ['flexible', 'Flexible — reorder freely']].map(([v, l]) => `<option value="${v}" ${rules.strictness === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
   <p class="event-help">Lumi protects exact times, keeps near-time events within 30 minutes, and orders flexible work by importance. Focus work can be split for recovery breaks. Meetings stay whole.</p>
   <label class="event-fixed"><input type="checkbox" name="autoCalendar" ${prefs().autoCalendar ? 'checked' : ''}> Automatically replan when scores or events change</label>
   <div class="modal-actions">${ev ? `<button type="button" class="button secondary danger-text" data-remove-event="${escape(id)}">Delete</button>` : ''}<button type="submit" class="button primary">${ev ? 'Save changes' : 'Add event'}</button></div>
  </form>`);
}
async function calendarAction(action, quiet = false){
  const profileId = profile().id;
  try{const r=await api('/api/me/calendar',{method:'POST',body:{action}});if(profile().id!==profileId)return;++refreshRequestId;state.me.prefs=r.prefs;render();refresh({quiet:true});
    if(!quiet)toast(action==='restore'?'Sample day restored. Auto-adjust is off.':action==='auto-off'?'Auto-adjust paused.':r.prefs.calendarSummary);}
  catch(e){toast(e.message);}
}
async function askTwin(question,button){
  const profileId=profile().id;if(button){button.disabled=true;button.textContent='Thinking…';}
  try{const data=await api('/api/me/coach',{method:'POST',body:{question}});if(profile().id!==profileId)return;Object.assign(state.me.prefs,{coachText:data.message,coachMode:data.mode});render();if(data.reason)toast(data.reason);}
  catch(e){toast(e.message);render();}
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('button,a');if(!el)return;
  if(el.classList.contains('brand')){e.preventDefault();navigate('twin');return;}
  if(el.dataset.page){navigate(el.dataset.page);return;}
  if(el.dataset.metric){state.metric=el.dataset.metric;state.page='biometrics';render();return;}
  if(el.dataset.chart){state.metric=el.dataset.chart;render();return;}
  if(el.dataset.range){state.range=el.dataset.range;render();return;}
  if(el.dataset.filter){state.alertFilter=el.dataset.filter;render();return;}
  if(el.dataset.detail){detailModal(el.dataset.detail);return;}
  if(el.dataset.twinDetail){twinDetail(el.dataset.twinDetail);return;}
  if(el.dataset.copy){const text=document.getElementById(el.dataset.copy)?.textContent||'';try{await navigator.clipboard.writeText(text);toast('Copied.');}catch{toast('Select the text and copy it manually.');}return;}
  if(el.dataset.resolve){closeModal();saveProgress({resolved:[el.dataset.resolve]});toast('Marked reviewed. The alert stays in your history.');return;}
  if(el.dataset.check){const id=el.dataset.check;const next=checked().includes(id)?checked().filter(x=>x!==id):[...checked(),id];saveProgress({checked:next});return;}
  if(el.dataset.editEvent){eventForm(el.dataset.editEvent);return;}
  if(el.dataset.moveEvent){await editCalendar({action:'move',id:el.dataset.moveEvent,minutes:Number(el.dataset.minutes)},`Moved ${Number(el.dataset.minutes)>0?'later':'earlier'} by ${Math.abs(Number(el.dataset.minutes))} min.`);return;}
  if(el.dataset.removeEvent){if(typeof confirm==='function'&&!confirm('Remove this event from your day?'))return;await editCalendar({action:'remove',id:el.dataset.removeEvent},'Event removed.');return;}
  if(el.dataset.skip){const back=el.dataset.skipped==='true';await editCalendar({action:back?'unskip':'skip',id:el.dataset.skip},back?'Back on your plan.':'Skipped for today.');return;}
  if(el.dataset.person){await choosePerson(el.dataset.person);return;}
  if(el.dataset.profile){try{await api('/api/session/profile',{method:'POST',body:{profileId:el.dataset.profile}});closeModal();state.page='twin';await refresh();toast(`Now viewing ${profile().name}.`);}catch(err){toast(err.message);}return;}
  if(el.dataset.coach){await askTwin(el.dataset.coach,el);return;}
  if(el.dataset.quest){
    const id=el.dataset.quest;if(quests().includes(id)){toast('Already completed today.');return;}
    if(id==='pause'){pauseModal();return;}
    if(id==='plan'){navigate('calendar');awardQuest('plan');return;}
    openModal(`<span class="modal-eyebrow">YOUR DAILY CHECK-IN</span><h2 id="modal-title">How are you, really?</h2><p class="modal-intro">Take a moment to notice your energy, mood, and what you need today. If you like, log how stressed or tired you feel. Your avatar will respond.</p><div class="modal-actions"><button class="button secondary" data-action="close">Not now</button><button class="button primary" data-action="complete-checkin">${icon('check')}I took a moment</button></div>`);return;
  }
  switch(el.dataset.action){
   case 'close':closeModal();break;
   case 'help':helpModal();break;
   case 'connect':openModal(connectContent(profile(),location.origin));break;
   case 'notifications':await notifications();break;
   case 'export':exportData();break;
   case 'export-calendar':exportCalendar();break;
   case 'simulate-reminders':simulateReminders();break;
   case 'add-event':eventForm(null);break;
   case 'menu':document.getElementById('sidebar').classList.toggle('mobile-open');break;
   case 'profiles':if(state.status?.sensorBio&&me()?.role==='admin')openPeople();else openModal(profileModalContent(state.me));break;
   case 'sync-sensorbio':await syncSensorBio();break;
   case 'local-signin':await localSignIn(true);break;
   case 'signout':refreshRequestId++;try{await api('/api/session',{method:'DELETE'});}catch{}try{sessionStorage.setItem('sb-signed-out','1');}catch{}stopPolling();closeModal();state.me=null;state.page='twin';seenAlerts.clear();lastSignature='';render();break;
   case 'rotate-key':openModal(`<span class="modal-eyebrow">PROFILE KEY</span><h2 id="modal-title">Rotate this key?</h2><p class="modal-intro">Devices using the current key will stop sending readings until you give them the new one. Other sessions signed in with the old key are signed out.</p><div class="modal-actions"><button class="button secondary" data-action="close">Keep current key</button><button class="button danger" data-action="confirm-rotate">${icon('key')}Rotate key</button></div>`);break;
   case 'confirm-rotate':try{const r=await api('/api/me/rotate-key',{method:'POST',body:{}});openModal(keyRevealContent('Your new profile key',r.secret,profile().name));refresh({quiet:true});}catch(err){toast(err.message);}break;
   case 'reset':openModal(`<span class="modal-eyebrow">YOUR DATA & PRIVACY</span><h2 id="modal-title">Delete ${escape(profile().name)}’s data?</h2><p class="modal-intro">This permanently deletes this profile’s readings, alerts, XP, and calendar changes from the server. The profile and its key stay, so devices can keep sending new readings. Export first if you want a copy.</p><div class="modal-actions"><button class="button secondary" data-action="close">Keep my data</button><button class="button danger" data-action="confirm-reset">Delete data</button></div>`);break;
   case 'confirm-reset':try{await api('/api/me/data',{method:'DELETE'});closeModal();await refresh();toast('This profile’s data was deleted.');}catch(err){toast(err.message);}break;
   case 'adapt-calendar':await calendarAction('auto-on');break;
   case 'adapt-and-view':closeModal();await calendarAction('auto-on');navigate('calendar');break;
   case 'auto-calendar':await calendarAction(prefs().autoCalendar?'auto-off':'auto-on');break;
   case 'restore-calendar':await calendarAction('restore');break;
   case 'breathing':pauseModal();break;
   case 'complete-pause':if(!el.disabled){closeModal();awardQuest('pause');}break;
   case 'complete-checkin':closeModal();awardQuest('checkin');break;
  }
});
document.addEventListener('submit',async e=>{
  e.preventDefault();const form=e.target,data=new FormData(form);
  if(form.id==='signin-form'){
    const button=form.querySelector('button[type=submit]');button.disabled=true;
    try{await api('/api/session',{method:'POST',body:{key:String(data.get('key')||'')}});state.signinError='';state.page='twin';await refresh();}
    catch(err){state.signinError=err.message;render();document.getElementById('signin-key')?.focus();}
    return;
  }
  if(form.id==='event-form'){
    const [h,m]=String(data.get('start')||'09:00').split(':').map(Number),id=form.dataset?.id||'';
    const event={title:String(data.get('title')||''),start:h*60+m,duration:Number(data.get('duration')),type:String(data.get('type')||'personal'),importance:String(data.get('importance')||'normal'),strictness:String(data.get('strictness')||'flexible')};
    await editCalendar(id?{action:'update',id,event,autoCalendar:data.get('autoCalendar')==='on'}:{action:'add',event,autoCalendar:data.get('autoCalendar')==='on'},id?'Event updated.':'Added to your day.');
    return;
  }
  if(form.id==='profile-form'){
    const name=String(data.get('name')||'').trim();if(!name){document.getElementById('profile-error').textContent='Enter a name for this profile.';return;}
    try{const r=await api('/api/admin/profiles',{method:'POST',body:{name}});await api('/api/session/profile',{method:'POST',body:{profileId:r.profile.id}});await refresh();openModal(keyRevealContent('Profile created',r.secret,r.profile.name));}
    catch(err){document.getElementById('profile-error').textContent=err.message;}
  }
});

// ---------- 3D twin + depth ----------
let twin3d=null,twin3dFailed=false;
async function sync3D(){
  const mount=document.querySelector('[data-twin3d]');
  if(!mount){twin3d?.attachTwin3D(null);return;}
  if(twin3dFailed)return;
  try{twin3d||=await import('./src/twin3d.mjs');if(!document.contains(mount))return;if(!twin3d.attachTwin3D(mount,{mood:mount.dataset.mood,name:mount.dataset.name,stage:Number(mount.dataset.stage||1)}))twin3dFailed=true;}
  catch(err){twin3dFailed=true;console.warn('3D twin unavailable; showing the 2D twin.',err);}
}
if(matchMedia('(pointer: fine)').matches&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  document.addEventListener('pointermove',e=>{const card=e.target.closest?.('.tilt');document.querySelectorAll('.tilt.tilting').forEach(c=>{if(c!==card){c.classList.remove('tilting');c.style.removeProperty('--rx');c.style.removeProperty('--ry');}});if(!card)return;const r=card.getBoundingClientRect();card.classList.add('tilting');card.style.setProperty('--ry',`${((e.clientX-r.left)/r.width-.5)*7}deg`);card.style.setProperty('--rx',`${-((e.clientY-r.top)/r.height-.5)*7}deg`);},{passive:true});
}

// ---------- Boot ----------
(async()=>{
  render();
  try{state.status=await api('/api/status');}catch{}
  state.booted=true;
  try{await refresh();}catch{render();}
  // Nobody picked yet: start with the Sensor Bio list.
  // Demo: open the list of people on a visitor's first page load in this tab.
  let firstDemoVisit=false;try{firstDemoVisit=!!state.status?.demo&&!sessionStorage.getItem('sb-demo-seen');sessionStorage.setItem('sb-demo-seen','1');}catch{}
  if(state.status?.sensorBio&&me()?.role==='admin'&&(firstDemoVisit||me()?.profile?.source!=='sensorbio'))openPeople();
})();
