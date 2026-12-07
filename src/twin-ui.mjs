// Lumi — digital twin, calendar, profile, and sign-in views. All user text is escaped.
import { twinState, guidance, formatTime, baseEvents, eventRules } from './twin.mjs';
const esc = v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg = path=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const I={spark:svg('<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z"/>'),calendar:svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18m-12 5 2 2 4-4"/>'),leaf:svg('<path d="M20 3C8 1 1 9 6 17s16 0 14-14Z"/><path d="m4 21 12-13"/>'),chevron:svg('<path d="m9 5 7 7-7 7"/>'),heart:svg('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>'),battery:svg('<rect x="2" y="6" width="18" height="12" rx="3"/><path d="M23 10v4M6 10v4M10 10v4M14 10v4"/>'),check:svg('<path d="m5 12 4 4L19 6"/>'),bell:svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>'),lock:svg('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),info:svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'),download:svg('<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>'),reset:svg('<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>'),drop:svg('<path d="M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13Z"/>'),pulse:svg('<path d="M2 12h5l3-8 4 16 3-8h5"/>'),moon:svg('<path d="M20.7 13A9 9 0 0 1 11 3.3 9 9 0 1 0 20.7 13Z"/>'),steps:svg('<path d="M8 3c2 0 3 2 3 5s-1 6-3 6-3-3-3-6 1-5 3-5ZM16 9c2 0 3 2 3 5s-1 6-3 6-3-3-3-6 1-5 3-5Z"/>'),shield:svg('<path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6Z"/>'),plug:svg('<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0Z"/><path d="M12 18v4"/>'),copy:svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>')};

export function avatar(mood='balanced',name='Sprout') {
 const stressed=['stressed','overloaded'].includes(mood),tired=mood==='tired'||mood==='overloaded';
 const fill=stressed?'#ffbe83':tired?'#c8b6e7':'#ad98e5',dark=stressed?'#d97018':tired?'#7766bc':'#5d39c3';
 return `<svg class="twin-avatar mood-${mood}" viewBox="0 0 320 290" role="img" aria-label="${esc(name)} looks ${mood}, reflecting your latest readings"><defs><radialGradient id="body-${mood}" cx="35%" cy="25%" r="80%"><stop offset="0" stop-color="${stressed?'#ffe3c9':tired?'#e5daf8':'#d0c0f9'}"/><stop offset="1" stop-color="${fill}"/></radialGradient></defs><ellipse class="twin-shadow" cx="160" cy="263" rx="69" ry="12" fill="${dark}" opacity=".13"/><g class="avatar-body"><path d="M135 93c-7-29 0-41 17-49 11 18 9 32-4 48" fill="${fill}" stroke="${dark}" stroke-width="1.7"/><path d="M151 85c9-30 29-36 47-27-6 24-23 34-42 34" fill="${fill}" stroke="${dark}" stroke-width="1.7"/><path d="m147 88 2-23m6 21 23-15" stroke="${dark}" stroke-width="1.5" fill="none"/><path d="M106 190c-31-1-41-22-34-31 7-10 21 17 41 8m101 23c31-1 41-22 34-31-7-10-21 17-41 8" fill="${fill}" stroke="${dark}" stroke-width="1.8"/><path d="M116 224v21c0 17 25 17 25 0v-12m38-9v21c0 17 25 17 25 0v-20" fill="${fill}" stroke="${dark}" stroke-width="1.8"/><path d="M104 123c0-44 112-44 112 0v69c0 62-112 62-112 0Z" fill="url(#body-${mood})" stroke="${dark}" stroke-width="1.8"/><ellipse cx="125" cy="160" rx="9" ry="5" fill="#f58f9d" opacity=".4"/><ellipse cx="195" cy="160" rx="9" ry="5" fill="#f58f9d" opacity=".4"/>${tired?'<path d="m132 144 13 3m30 0 13-3" stroke="#42337d" stroke-width="3.7" stroke-linecap="round"/>':'<ellipse class="avatar-eye" cx="139" cy="148" rx="3.3" ry="5" fill="#3f307b"/><ellipse class="avatar-eye" cx="181" cy="148" rx="3.3" ry="5" fill="#3f307b"/>'}${stressed?'<path d="m132 133 14 4m28 0 14-4M150 174q10-9 20 0" stroke="#b05d14" stroke-width="2.5" fill="none" stroke-linecap="round"/>':tired?'<ellipse cx="160" cy="171" rx="5" ry="6" fill="#7a6cb1"/>':'<path d="M148 168q12 14 24 0" stroke="#4f30a6" stroke-width="2.5" fill="none" stroke-linecap="round"/>'}<path d="M151 207q9-11 18 0-9 17-18 0" fill="${dark}" opacity=".35"/>${stressed?'<path class="stress-drop" d="M226 119c-6 10-8 13-8 17a8 8 0 0 0 16 0c0-4-2-7-8-17Z" fill="#a396e1"/>':''}</g>${tired?'<g fill="#9688cd" font-family="Manrope,sans-serif" font-weight="600"><text x="237" y="106" font-size="20">z</text><text x="259" y="84" font-size="14">z</text></g>':''}${!tired&&!stressed?'<path class="avatar-spark" d="m64 101 4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill="#9c85db"/><path d="m253 181 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#ad99e2"/>':''}</svg>`;
}

const ago = iso => { if (!iso) return 'never'; const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000); if (s < 45) return 'just now'; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} d ago`; };
export { ago };
const meter = (label, value, tone, iconName) => `<div class="score-meter ${tone}"><div class="score-meter-top"><span>${I[iconName]}${label}</span><strong>${value ?? '—'}<small>/100</small></strong></div><div class="score-track"><span style="--v:${value ?? 0}%"></span><i style="left:${label === 'Stress' ? 65 : 70}%"></i></div></div>`;

/** Mood shown by the twin; "waiting" until a stress or fatigue reading has arrived. */
export function moodFor(t) {
  if (!t.hasScores && t.overall) return { key: 'balanced', label: t.hadDataBefore ? 'Getting to know you.' : 'Waiting to meet you.', short: t.hadDataBefore ? 'Not enough data yet' : 'Waiting for data', color: 'sage', alert: false, waiting: true, description: t.hadDataBefore ? 'Your avatar needs a few days of stress, HRV or recovery data to show how you’re doing overall.' : 'Once your device sends readings, your avatar will reflect your overall stress and fatigue.' };
  if (!t.hasScores && t.hadDataBefore) return { key: 'balanced', label: 'No data available today.', short: 'No data today', color: 'sage', alert: false, waiting: true, description: `Your devices haven’t sent stress or fatigue scores today${t.lastDayLabel ? ` (the last reading arrived ${t.lastDayLabel})` : ''}. Your avatar will update when today’s first reading arrives.` };
  if (!t.hasScores) return { key: 'balanced', label: 'Waiting to meet you.', short: 'Waiting for data', color: 'sage', alert: false, waiting: true, description: 'Send a stress or fatigue reading from your device or the SDK, and your avatar will start reflecting how your day is going.' };
  return twinState(t.stress ?? 0, t.fatigue ?? 0);
}

export function renderTwin(state, profile) {
  const t = state.twin, m = moodFor(t), L = state.latest, evo = state.evo || { index: 1, name: 'Sprout', points: 0, pct: 0, toNext: 0, next: null, blurb: '', streak: 0 };
  if (!t.hasScores) return `<div class="twin-main-grid"><section class="card twin-scene-card depth-card mood-waiting">
    <div class="twin-scene-top"><span class="twin-name">${I.leaf}${esc(profile.twinName)}</span>${profile.source === 'sensorbio' ? '<button class="live-pill source-pill" data-action="sync-sensorbio">Sync Sensor Bio</button>' : ''}</div>
    <div class="pg-empty"><span>${I.info}</span><strong>${t.hadDataBefore ? 'Not enough data for your avatar' : 'Waiting for your first reading'}</strong><p>${esc(m.description)}</p></div>
    </section></div>`;
  return `  <div class="twin-main-grid">
   <section class="card twin-scene-card depth-card theme-${m.color} mood-${m.waiting ? 'waiting' : m.key}">
    <div class="twin-scene-top"><span class="twin-name">${I.leaf}${esc(profile.twinName)}<small>STAGE ${evo.index + 1} · ${esc(evo.name.toUpperCase())}</small></span>${profile.source === 'sensorbio' ? `<button class="live-pill on source-pill" data-action="sync-sensorbio" title="Pull the latest from Sensor Bio"><i></i>Sensor Bio · ${profile.lastSyncAt ? esc(ago(profile.lastSyncAt)) : 'syncing'}</button>` : `<span class="live-pill ${state.live ? 'on' : ''}"><i></i>${state.live ? 'Live' : 'Offline'}</span>`}</div>
    <div class="twin-scene"><div class="twin-3d-mount" data-twin3d data-mood="${m.waiting ? 'balanced' : m.key}" data-name="${esc(profile.twinName)}" data-stage="${evo.index}"></div>${avatar(m.key, profile.twinName)}
     ${t.hasScores ? `<div class="glass-chip chip-left" title="${t.overall ? 'Overall stress across recent days, weighted toward the most recent' : t.stressEstimated ? 'Estimated from today’s HRV and resting heart rate compared with the last 7 days' : 'Reported stress score'}">${I.heart}<span>Stress${t.stressEstimated ? '<small> est.</small>' : ''}</span><strong>${t.stress ?? '—'}</strong></div><div class="glass-chip chip-right">${I.battery}${t.recovery != null ? `<span>Recovery</span><strong>${t.recovery}</strong>` : `<span>Fatigue</span><strong>${t.fatigue ?? '—'}</strong>`}</div>` : `<div class="glass-chip chip-center">${I.info}<span>${t.hadDataBefore ? `Last reading ${esc(t.lastDayLabel || 'earlier')}` : 'Waiting for your first reading'}</span></div>`}
    </div>
    <div class="twin-scene-copy"><span class="twin-mood-pill">${esc(m.short)}${t.overall && t.hasScores ? ` <span>· overall, last ${t.overallDays} day${t.overallDays === 1 ? '' : 's'}</span>` : t.hasScores ? ` <span>· ${esc(ago(t.scoresAt))}</span>` : ''}</span><h2>${esc(m.label)}</h2><p>${esc(m.description)}</p></div>
    <div class="twin-xp evo-${evo.index}"><div><span>${I.spark}${esc(evo.name)}</span><strong>${evo.points} growth${evo.streak > 1 ? ` <small>· ${evo.streak}-day streak</small>` : ''}</strong></div><div class="xp-track evo-track">${[0, 1, 2, 3, 4].map(i => `<i class="${i <= evo.index ? 'on' : ''}"></i>`).join('')}<span style="width:${Math.round((evo.overall ?? 0) * 100)}%"></span></div><small>${evo.next ? `${evo.toNext} more to evolve into ${esc(evo.next.name)}. Grows with daily habits and every day your device records data.` : esc(evo.blurb)}</small></div>
    <p class="drag-hint">${I.spark}Drag ${esc(profile.twinName)} to turn · tap to say hello</p>
   </section>
  </div>`;
}

const PLAN_ICON = { nap: I.moon, break: I.leaf, water: I.drop, checkin: I.heart, caffeine: I.info, sleep: I.moon };
/** One reminder row: used on the calendar and the overview. `nowMin` marks past items as done. */
export function reminderRow(item, nowMin, { actions = false, skipped = false } = {}) {
  const past = nowMin != null && item.start + Math.max(item.duration, 1) <= nowMin;
  return `<li class="reminder kind-${item.kind} ${past ? 'is-past' : ''} ${skipped ? 'is-skipped' : ''}"><span class="reminder-time">${item.time}</span><span class="reminder-icon">${PLAN_ICON[item.kind] || I.bell}</span><div><strong>${esc(item.title)}${item.duration > 1 ? ` <small>${item.duration} min</small>` : ''}</strong><p>${esc(item.text)}</p><small class="reminder-why">${skipped ? 'Skipped today' : esc(item.why)}</small></div>${actions ? `<button class="sched-btn" data-skip="${esc(item.id)}" data-skipped="${skipped}">${skipped ? `${I.reset}Bring back` : 'Skip'}</button>` : ''}</li>`;
}

export function renderCalendar(state, profile) {
  const t = state.twin, plan = state.plan || { items: [], needs: {} }, nowD = new Date(), nowMin = nowD.getHours() * 60 + nowD.getMinutes();
  const skipped = new Set(state.skipped || []), active = plan.items.filter(i => !skipped.has(i.id));
  const originals = t.baseCalendar ?? baseEvents(t.calendar, t.unscheduled);
  const blocks = [...t.calendar.filter(e => e.type !== 'recovery' || e.fixed || !skipped.has(e.id)).map(e => ({ ...e, editable: e.type !== 'recovery' || e.fixed })), ...active.filter(i => i.duration >= 5 && !i.calendarEvent).map(i => ({ ...i, type: i.kind, fixed: false }))];
  const startMin = Math.min(480, ...blocks.map(e => e.start)), endMin = Math.max(1140, ...blocks.map(e => Math.ceil((e.start + e.duration) / 60) * 60));
  const level = { high: 'Your body is under a lot of load today', raised: 'A little more rest than usual today', steady: 'A steady day' }[plan.needs.level] || '';
  const scores = t.hasScores ? `Stress ${t.stress ?? '—'} · Fatigue ${t.fatigue ?? '—'}` : (t.hadDataBefore ? 'No data available today' : 'Waiting for your first reading');
  return `<header class="pg-head"><div><span class="pg-eyebrow">${nowD.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span><h1>${level || 'Your day'}.</h1><p>${esc(scores)}. Naps, breaks and reminders fit around your commitments.</p></div><div class="pg-actions"><button class="pg-pill primary" data-action="add-event">+ Add event</button><button class="pg-pill" data-action="adapt-calendar" ${t.hasScores ? '' : 'disabled'}>${I.spark}${t.autoCalendar ? 'Replan my day' : 'Plan & auto-adjust'}</button><button class="pg-pill" data-action="simulate-reminders">${I.bell}Preview reminders</button></div></header>
  <p class="calendar-plan-note" role="status">${esc(t.calendarSummary || 'Set each event’s importance and timing rule, then let Lumi plan your day.')}</p>
  <div class="calendar-layout"><section class="calendar-day"><div class="calendar-legend"><span>${I.lock}Fixed</span><span><i></i>Flexible</span><span><i class="recovery-dot"></i>Nap / break</span></div>
   <div class="timeline" style="--rows:${Math.ceil((endMin - startMin) / 5)}">${Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => `<span class="timeline-hour" style="--row:${i * 12 + 1}">${formatTime(startMin + i * 60)}</span>`).join('')}
    ${blocks.map(e => `<div ${e.editable ? `data-edit-event="${esc(e.sourceId || e.id)}" role="button" tabindex="0"` : ''} class="timeline-event event-${e.type} ${e.fixed ? 'is-fixed' : ''} ${e.duration < 15 ? 'is-tiny' : e.duration < 40 ? 'is-short' : ''}" style="--start:${Math.round((e.start - startMin) / 5) + 1};--span:${Math.max(1, Math.round(e.duration / 5))}" title="${esc(e.title)} · ${formatTime(e.start)}–${formatTime(e.start + e.duration)}${e.why ? ` · ${esc(e.why)}` : ''}"><div><h3>${esc(e.title)}</h3><p>${formatTime(e.start)}–${formatTime(e.start + e.duration)} · ${e.duration} min</p></div>${e.fixed ? `<span class="event-lock">${I.lock}</span>` : ['recovery', 'nap', 'break'].includes(e.type) ? `<span class="event-leaf">${e.type === 'nap' ? I.moon : I.leaf}</span>` : ''}</div>`).join('')}</div>
   ${t.unscheduled.length ? `<div class="calendar-overflow"><h3>Needs another time slot</h3><p>Saved for another slot. Timing limits and recovery time are protected.</p>${t.unscheduled.map(e => `<div><strong>${esc(e.title)}</strong> · ${e.duration} min remaining<p>${esc(e.reason || 'No free slot.')}</p><button class="sched-btn" data-edit-event="${esc(e.sourceId || e.id)}">Edit rules</button></div>`).join('')}</div>` : ''}</section>
  <aside class="calendar-sidebar"><h2 class="plain-h2">Your schedule</h2><p class="sched-hint">Choose what matters and how much it can move. Lumi handles the order and recovery breaks.</p>
   <ul class="sched-list">${originals.length ? originals.map(e => { const rules = eventRules(e), planned = t.calendar.filter(x => (x.sourceId || x.id) === e.id), first = planned.length ? Math.min(...planned.map(x => x.start)) : null; return `<li class="sched-item ${rules.strictness === 'fixed' ? 'is-fixed' : ''}"><div><strong>${esc(e.title)}</strong><small>${formatTime(e.start)} preferred · ${e.duration} min</small><span class="schedule-rule priority-${rules.importance}">${{ high: 'High importance', normal: 'Normal importance', low: 'Low importance' }[rules.importance]} · ${{ fixed: 'Exact time', near: '±30 min', flexible: 'Flexible' }[rules.strictness]}</span>${t.adapted ? `<small>${first == null ? 'Needs a time slot' : `Planned from ${formatTime(first)}`}</small>` : ''}</div><div class="sched-btns"><button class="sched-btn" data-edit-event="${esc(e.id)}" aria-label="Edit rules for ${esc(e.title)}">Edit rules</button><button class="sched-btn danger" data-remove-event="${esc(e.id)}" aria-label="Remove ${esc(e.title)}">✕</button></div></li>`; }).join('') : '<li class="sched-empty">Nothing scheduled. Add your first event.</li>'}</ul>
   <button class="pg-pill sched-add" data-action="add-event">+ Add event</button>
   <h2 class="plain-h2" style="margin-top:30px">Naps, breaks & reminders</h2><ul class="reminder-list">${plan.items.map(i => reminderRow(i, nowMin, { actions: true, skipped: skipped.has(i.id) })).join('')}</ul>
   <div class="calendar-actions"><label class="plain-toggle"><button class="toggle ${t.autoCalendar ? 'on' : ''}" role="switch" aria-label="Auto-adjust calendar" aria-checked="${t.autoCalendar}" data-action="auto-calendar"><span></span></button>Auto-adjust my day</label>
   <button class="text-button" data-action="restore-calendar">${I.reset}Restore my saved schedule</button><button class="text-button" data-action="export-calendar">${I.download}Download .ics</button></div></aside></div>`;
}

export function renderTwinAlert(alert, resolved = false) {
  return `<article class="reading-alert full-alert twin-reading-alert"><div class="alert-label"><span>${I.bell}${resolved ? 'REVIEWED' : 'AVATAR ALERT'}</span><small>${new Date(alert.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div><h3>${esc(alert.title)}</h3><p>${esc(alert.message)}</p><div class="sim-alert-scores"><span>Stress <strong>${alert.stress ?? '—'}/100</strong></span><span>Fatigue <strong>${alert.fatigue ?? '—'}/100</strong></span></div><button class="button alert-button" data-twin-detail="${esc(alert.id)}">Review my next step ${I.chevron}</button></article>`;
}

/** Profile picker: admins see every profile and can create one; a profile session sees only itself. */
/** Sensor Bio people picker (admin). `busy` is the userId being loaded. */
export function peoplePickerContent(people, { currentProfileId = null, busy = null, error = '', loading = false } = {}) {
  const todayKey = new Date().toDateString();
  const status = p => {
    if (busy === p.userId) return `<small class="person-status loading">${I.spark}Pulling 14 days from Sensor Bio…</small>`;
    if (!p.matched) return '<small class="person-status">Not found in Sensor Bio</small>';
    if (!p.lastSyncAt) return '<small class="person-status">Tap to load from Sensor Bio</small>';
    const today = p.lastReadingAt && new Date(p.lastReadingAt).toDateString() === todayKey;
    return `<small class="person-status ${today ? 'ok' : 'quiet'}">${today ? 'Data today' : 'No data today'} · synced ${esc(ago(p.lastSyncAt))}</small>`;
  };
  const initialsOf = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0]?.toUpperCase() || '').join('') || '?';
  return `<span class="modal-eyebrow">SENSOR BIO · ${people.length} PEOPLE</span><h2 id="modal-title">Whose day are we looking at?</h2>
  <p class="modal-intro">Pick someone from your Sensor Bio list. Lumi pulls their last 14 days straight from Sensor Bio and keeps it fresh while you look.</p>
  ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
  ${loading ? `<div class="people-loading">${I.spark}Loading your Sensor Bio list…</div>` : `<div class="people-list" role="list">${people.map(p => {
    const current = p.profileId && p.profileId === currentProfileId;
    return `<button role="listitem" class="person-option ${current ? 'active' : ''}" ${p.matched && !busy ? `data-person="${esc(p.userId)}"` : 'disabled'} aria-label="${esc(p.name)}${current ? ' (viewing)' : ''}"><span class="person-avatar">${esc(initialsOf(p.name))}</span><span class="person-text"><strong>${esc(p.name)}</strong>${status(p)}</span>${current ? I.check : I.chevron}</button>`;
  }).join('')}</div>`}
  <div class="modal-actions"><button class="button secondary" data-action="signout">${I.lock}Sign out</button></div>`;
}

export function profileModalContent(me) {
  const list = me.role === 'admin' ? me.profiles : [me.profile];
  return `<span class="modal-eyebrow">${me.role === 'admin' ? 'ADMIN · ALL PROFILES' : 'YOUR PROFILE'}</span><h2 id="modal-title">${me.role === 'admin' ? 'Choose a profile' : 'Signed in'}</h2><p class="modal-intro">${me.role === 'admin' ? 'Each profile has its own secret key. Devices use that key to send readings, and the profile sees only its own data.' : 'This session can only see this profile’s data. Sign in with a different key to open another profile.'}</p>
  <div class="profile-options">${list.filter(Boolean).map(p => `<button class="profile-option ${me.profile?.id === p.id ? 'active' : ''}" ${me.role === 'admin' ? `data-profile="${esc(p.id)}"` : 'data-action="close"'}><span class="profile-option-avatar ${p.color}">${esc(p.initials)}</span><span><strong>${esc(p.name)}</strong><small>${esc(p.keyHint)} · ${p.readingCount.toLocaleString()} readings</small></span>${me.profile?.id === p.id ? I.check : I.chevron}</button>`).join('')}</div>
  ${me.role === 'admin' ? `<form id="profile-form" class="new-profile-form"><label for="profile-name">Create a profile</label><div><input id="profile-name" name="name" type="text" maxlength="40" placeholder="Profile name" required autocomplete="off"/><button class="button primary" type="submit">Create & get key</button></div><p class="form-error" id="profile-error" role="alert"></p></form>` : ''}
  <div class="modal-actions"><button class="button secondary" data-action="signout">${I.lock}Sign out</button></div>`;
}

export function keyRevealContent(title, secret, profileName) {
  return `<span class="modal-eyebrow">SHOWN ONCE</span><h2 id="modal-title">${esc(title)}</h2><p class="modal-intro">This is the secret key for <strong>${esc(profileName)}</strong>. Store it in a password manager or your device’s server environment. Lumi keeps only a hash, so it can’t show this key again.</p><div class="key-reveal"><code id="secret-key">${esc(secret)}</code><button class="button secondary" data-copy="secret-key">${I.copy}Copy</button></div><p class="guidance-note">Never put this key in browser or mobile app code. Send readings from a server, script, or device bridge.</p><div class="modal-actions"><button class="button primary" data-action="close">I’ve saved it</button></div>`;
}

export function connectContent(profile, origin) {
  const curl = `curl -X POST ${origin}/api/v1/readings \\\n  -H "Authorization: Bearer $SENSOR_BIO_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"heartRate":72,"spo2":98,"hrv":54,"stress":41,"fatigue":30}'`;
  const js = `import { SensorBioClient } from './src/sdk.mjs';\n\nconst bio = new SensorBioClient({\n  baseUrl: '${origin}',\n  apiKey: process.env.SENSOR_BIO_KEY,\n});\nawait bio.sendReading({ heartRate: 72, stress: 41, fatigue: 30 });`;
  return `<span class="modal-eyebrow">CONNECT A DEVICE</span><h2 id="modal-title">Send readings to ${esc(profile.twinName)}</h2><p class="modal-intro">Use <strong>${esc(profile.name)}</strong>’s key (<code>${esc(profile.keyHint)}</code>) from a server, script, or device bridge. Readings appear here within seconds.</p>
  <div class="code-tabs"><span class="eyebrow">CURL</span><pre class="code-block"><code id="code-curl">${esc(curl)}</code></pre><button class="text-button" data-copy="code-curl">${I.copy}Copy</button></div>
  <div class="code-tabs"><span class="eyebrow">SDK · NODE</span><pre class="code-block"><code id="code-js">${esc(js)}</code></pre><button class="text-button" data-copy="code-js">${I.copy}Copy</button></div>
  <div class="field-list"><span><code>heartRate</code> bpm</span><span><code>spo2</code> %</span><span><code>hrv</code> ms</span><span><code>sleepHours</code></span><span><code>steps</code></span><span><code>stress</code> 0–100</span><span><code>fatigue</code> 0–100</span><span><code>context</code> resting | active</span><span><code>recordedAt</code> ISO time</span></div>
  <p class="guidance-note">Local test: <code>npm run send -- --heart 72 --stress 40 --fatigue 30</code> uses <code>SDK_KEY</code> from <code>.env</code>.</p>`;
}

export function logoMark(id = 'pb') {
  const petals = [0, 60, 120, 180, 240, 300].map((a, i) => `<ellipse cx="32" cy="21.5" rx="6.6" ry="11.5" transform="rotate(${a} 32 32)" fill="url(#${id}p${i % 2})" opacity=".62"/>`).join('');
  return `<svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true"><defs>`
    + `<radialGradient id="${id}bg" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#2a1868"/><stop offset=".6" stop-color="#160c3a"/><stop offset="1" stop-color="#0b0620"/></radialGradient>`
    + `<radialGradient id="${id}glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#9b7dff" stop-opacity=".55"/><stop offset="1" stop-color="#9b7dff" stop-opacity="0"/></radialGradient>`
    + `<linearGradient id="${id}p0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9a6ff"/><stop offset="1" stop-color="#6a4bff"/></linearGradient>`
    + `<linearGradient id="${id}p1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc49b"/><stop offset="1" stop-color="#ff6f8a"/></linearGradient>`
    + `<radialGradient id="${id}core" cx="50%" cy="45%" r="50%"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#ffe7d6"/><stop offset="1" stop-color="#ffb37a" stop-opacity="0"/></radialGradient></defs>`
    + `<rect width="64" height="64" rx="15" fill="url(#${id}bg)"/><circle cx="32" cy="32" r="26" fill="url(#${id}glow)"/>`
    + `<g style="mix-blend-mode:screen">${petals}</g><circle cx="32" cy="32" r="7.5" fill="url(#${id}core)"/>`
    + `<rect x=".5" y=".5" width="63" height="63" rx="14.5" fill="none" stroke="#fff" stroke-opacity=".08"/></svg>`;
}

export function renderSignIn(status, error = '') {
  return `<div class="signin-shell"><div class="signin-art" aria-hidden="true"><div class="signin-orb"></div><div class="signin-ring one"></div><div class="signin-ring two"></div></div>
  <section class="signin-card depth-card"><div class="brand-row"><span class="signin-logo">${logoMark('pbs')}</span><strong>lu<span>mi</span>.</strong></div><h1>Welcome back.</h1>${status?.localSignIn ? `<button class="button primary form-submit local-signin" data-action="local-signin">${I.spark}Continue on this computer</button><p class="signin-or"><span>or use a key</span></p>` : ''}<p>Sign in with your profile key to meet your avatar. Admins can use the server API key to manage every profile.</p>
   <form id="signin-form"><label for="signin-key">Profile key or admin API key</label><div class="key-input">${I.lock}<input id="signin-key" name="key" type="password" autocomplete="current-password" placeholder="sk_live_…" required spellcheck="false"/></div><p class="form-error" role="alert" id="signin-error">${esc(error)}</p><button class="button primary form-submit" type="submit">Sign in ${I.chevron}</button></form>
   <ul class="signin-facts"><li>${I.shield}Your key is exchanged for a secure session cookie and never stored in this browser.</li><li>${I.plug}${status?.profiles ? `${status.profiles} profile${status.profiles === 1 ? '' : 's'} on this server.` : 'No profiles yet. Sign in with the admin API key to create one.'} ${status?.aiConfigured ? 'AI coaching is on.' : 'AI coaching is off until an OpenAI key is configured.'}</li></ul></section></div>`;
}
