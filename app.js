import { evaluateReading, validateReading, SOURCES } from './src/health.mjs';
import { DEMO_PROFILES, SCENARIOS, newTwin, twinState, simulationAdvice, adaptCalendar, copyEvents, formatTime } from './src/twin.mjs';
import { renderTwin, renderCalendar, renderTwinAlert, profileModalContent, avatar } from './src/twin-ui.mjs';

const icons = {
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
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.pulse}</svg>`;
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TODAY = new Date().toLocaleDateString('en-CA');
const storageKey = 'sensor-bio-v1';
let storageAvailable = true;
let persisted;
try { persisted = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch { storageAvailable = false; }
const state = { page: 'overview', metric: 'heart', range: '24h', alertFilter: 'active', ...{ readings: [], resolved: [], checked: [], planDay: TODAY, notifications: false }, ...(persisted && typeof persisted === 'object' ? persisted : {}) };
for (const key of ['readings','resolved','checked']) if (!Array.isArray(state[key])) state[key] = [];
if (state.planDay !== TODAY) { state.checked = []; state.planDay = TODAY; }
let registry;
try { registry=JSON.parse(localStorage.getItem('sensor-bio-profiles-v1')||'null'); } catch { registry=null; }
if(!registry||!Array.isArray(registry.profiles)||!registry.profiles.length)registry={activeId:'alex',profiles:DEMO_PROFILES.map((p,i)=>({...p,data:{readings:i===0?state.readings:[],resolved:[],checked:[],planDay:TODAY,notifications:false,twin:newTwin(p)}}))};
if(!registry.profiles.some(p=>p.id===registry.activeId))registry.activeId=registry.profiles[0].id;
const currentProfile=()=>registry.profiles.find(p=>p.id===registry.activeId);
Object.assign(state,currentProfile().data);
state.twin ||= newTwin(currentProfile());
if(state.planDay!==TODAY){state.checked=[];state.twin.quests=[];state.planDay=TODAY;}
state.page = 'twin';
state.metric = 'heart';
state.range = '24h';
state.alertFilter = 'active';
let toastTimer;
const plans = [
  { id:'pause', icon:'leaf', color:'green', title:'Make room for a mindful pause', text:'Take 5 quiet minutes to slow down and check in with yourself.', tag:'5 min · Mindfulness' },
  { id:'move', icon:'steps', color:'blue', title:'Move in a way that feels good', text:'A gentle walk or stretch can be a simple part of your routine.', tag:'Your pace · Movement' },
  { id:'sleep', icon:'moon', color:'purple', title:'Set yourself up for restful sleep', text:'Choose a consistent bedtime and give yourself time to wind down.', tag:'This evening · Rest' }
];
const demoAlert = { id:'demo-heart', metric:'heart', value:108, context:'resting', symptoms:false, time: new Date(new Date().setHours(9,41,0,0)).toISOString(), demo:true, result:evaluateReading({metric:'heart',value:108}) };
const allAlerts = () => [ ...state.twin.alerts.slice().reverse(), ...state.readings.filter(r => r.result.severity !== 'routine').slice().reverse(), demoAlert ];
const activeAlerts = () => allAlerts().filter(r => !state.resolved.includes(r.id));
const time = value => new Date(value).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
const latest = metric => state.readings.filter(r => r.metric === metric).at(-1);
function save() {
  currentProfile().data={readings:state.readings,resolved:state.resolved,checked:state.checked,planDay:state.planDay,notifications:state.notifications,twin:state.twin};
  try { localStorage.setItem('sensor-bio-profiles-v1',JSON.stringify(registry)); }
  catch { storageAvailable = false; toast('Browser storage is unavailable. Changes will last for this session only.'); }
}
function toast(message) {
  const el = document.getElementById('toast'); el.textContent = message; el.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('visible'), 4500);
}
function brand() { return `<div class="brand-mark"><svg viewBox="0 0 30 30" fill="none" aria-hidden="true"><path d="M6 10c0-5 7-7 9-2 2-5 9-3 9 2 0 7-9 13-9 13S6 17 6 10Z" stroke="currentColor" stroke-width="2.1"/><path d="M4 15h6l2-4 4 8 2-4h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></div><span>sensor<span class="brand-light">bio</span><span class="brand-dot">.</span></span>`; }
function render() {
  const nav = [['twin','spark','Digital twin'],['overview','grid','Overview'],['biometrics','pulse','Biometrics'],['alerts','bell','Health alerts'],['calendar','clock','My calendar'],['plan','leaf','Wellness plan'],['history','clock','History']];
  document.getElementById('app').innerHTML = `<aside class="sidebar" id="sidebar"><a href="#overview" class="brand" aria-label="Sensor Bio home">${brand()}</a><div class="workspace-label">YOUR WELLNESS SPACE</div><nav aria-label="Main navigation">${nav.map(([id,ic,label])=>`<button data-page="${id}" class="nav-item ${state.page===id?'selected':''}">${icon(ic)}<span>${label}</span>${id==='alerts'&&activeAlerts().length?`<span class="nav-count">${activeAlerts().length}</span>`:''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="device-promo"><div class="device-promo-icon">${icon('device')}</div><strong>A more connected you.</strong><p>Your wellness journey starts with a little awareness.</p><button class="text-button" data-action="devices">Explore your data ${icon('chevron')}</button></div><button class="nav-item ${state.page==='settings'?'selected':''}" data-page="settings">${icon('settings')}<span>Settings</span></button><button class="nav-item" data-action="help">${icon('help')}<span>Help & resources</span></button><button class="profile profile-button" data-action="profiles"><div class="avatar">${escape(currentProfile().initials)}</div><div><strong>${escape(currentProfile().name)}</strong><small>Switch local profile</small></div>${icon('down')}</button></div></aside>
  <div class="main-shell"><header class="topbar"><div class="topbar-left"><button class="icon-button mobile-menu" data-action="menu" aria-label="Toggle navigation">${icon('menu')}</button><span class="breadcrumb">My workspace</span><span class="breadcrumb-separator">/</span><strong>${nav.find(x=>x[0]===state.page)?.[2] || 'Settings'}</strong></div><div class="topbar-right"><span class="demo-pill"><span></span>Demo workspace</span><button class="icon-button notification-button" data-page="alerts" aria-label="View health alerts">${icon('bell')}${activeAlerts().length?'<i></i>':''}</button><button class="avatar small" data-action="profiles" aria-label="Switch profile">${escape(currentProfile().initials)}</button></div></header>
  <main id="main" tabindex="-1">${pageContent()}</main><footer><span>${icon('shield')} Your biometric readings stay in this browser.</span><span>Wellness awareness. Informed next steps.</span></footer></div>`;
}
function pageContent() {
  if (state.page === 'twin') return renderTwin(state,currentProfile());
  if (state.page === 'calendar') return renderCalendar(state,currentProfile());
  if (state.page === 'overview') return overview();
  if (state.page === 'biometrics') return `${heading('Your body, in perspective.','A closer look at your readings and the changes worth noticing.',true)}${demoNote()}${metrics()}${chart()}<section class="section-top"><h2>Understand your numbers</h2></section><div class="education-grid">${Object.entries(SOURCES).map(([id,s])=>`<article class="card education-card"><div class="metric-icon ${id==='heart'?'rose':'blue'}">${icon(id==='heart'?'heart':'drop')}</div><h3>${id==='heart'?'Resting heart rate':'Blood oxygen'}</h3><p>${id==='heart'?'The usual resting range for adults is 60–100 bpm. Your fitness, medication, and personal baseline matter.':'The usual range is 95–100%. Altitude, health conditions, skin pigmentation, and sensor accuracy can affect readings.'}</p><a href="${s.url}" target="_blank" rel="noopener noreferrer">Read the guidance ${icon('chevron')}</a></article>`).join('')}</div>`;
  if (state.page === 'alerts') return `${heading('A little awareness goes a long way.','Review changes in your readings and find a clear next step.',true)}<div class="alerts-toolbar"><div class="segmented"><button class="${state.alertFilter==='active'?'active':''}" data-filter="active">Needs attention <span>${activeAlerts().length}</span></button><button class="${state.alertFilter==='all'?'active':''}" data-filter="all">All alerts</button></div><button class="button secondary" data-action="notifications">${icon('bell')}${notificationEnabled()?'Notifications enabled':'Enable notifications'}</button></div><div class="alert-list">${(state.alertFilter==='active'?activeAlerts():allAlerts()).map(a=>alertCard(a,true)).join('') || empty('All caught up','No active alerts. Keep tracking your readings and how you feel.','check')}</div><div class="quiet-note">${icon('info')} Alerts use general adult reference ranges. They cannot diagnose a condition or rule out an emergency.</div>`;
  if (state.page === 'plan') return `${heading('Small steps. A steadier routine.','Make a little space for your wellbeing today.')}<div class="plan-hero card"><div><span class="eyebrow">YOUR DAILY CHECK-IN</span><h2>Progress is a practice.</h2><p>Choose the habits that work for you.<br>Every small step counts.</p></div>${progressRing(150)}</div><div class="plan-page-list">${plans.map(planCard).join('')}</div><div class="quiet-note">${icon('info')} These optional habits are for general wellbeing. Follow your clinician’s advice about exercise, rest, and fluid intake.</div>`;
  if (state.page === 'history') return `${heading('Your story, one reading at a time.','Your manually logged readings, stored only in this browser.',true)}<div class="card history-card"><div class="card-header"><h2>Reading history <span class="count-label">${state.readings.length}</span></h2><button class="button secondary" data-action="export">${icon('download')}Export data</button></div>${state.readings.length ? `<div class="history-table"><div class="history-row history-head"><span>Biometric</span><span>Reading</span><span>Recorded</span><span>Review</span></div>${state.readings.slice().reverse().map(r=>`<div class="history-row"><span class="history-metric">${icon(r.metric==='heart'?'heart':'drop')} ${r.metric==='heart'?'Heart rate':'Blood oxygen'}<small>${r.context==='active'?'During activity':'At rest'}</small></span><strong>${r.value} <small>${r.metric==='heart'?'bpm':'%'}</small></strong><span>${new Date(r.time).toLocaleDateString([], {month:'short',day:'numeric'})}<small>${time(r.time)}</small></span><button class="status-badge ${r.result.severity==='urgent'?'red':r.result.severity==='attention'?'amber':'green'}" data-detail="${escape(r.id)}">${r.result.severity==='routine'?'Recorded':r.result.severity==='urgent'?'Urgent':'Review'} ${icon('chevron')}</button></div>`).join('')}</div>` : empty('Your first reading starts here','Log a heart rate or blood oxygen reading to see your history.','pulse','log','Log a reading')}</div><div class="quiet-note">${icon('shield')} This history contains your manual entries only. Sample dashboard readings are not included in exports.</div>`;
  return settings();
}
function heading(title, subtitle, log=false) { return `<section class="page-heading"><div><div class="eyebrow">${state.page==='overview'?'A MOMENT FOR YOU':'YOUR WELLNESS, YOUR PACE'}</div><h1>${title}</h1><p>${subtitle}</p></div><div class="heading-actions">${log?`<button class="button primary" data-action="log">${icon('plus')}Log a reading</button>`:`<span class="date-label">${icon('clock')}${new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</span>`}</div></section>`; }
function demoNote() { return `<div class="demo-note">${icon('info')}<span>You’re exploring sample data. Log your own readings to start a personal history.</span><button data-action="devices">About this workspace ${icon('chevron')}</button></div>`; }
function overview() {
  const alerts = activeAlerts();
  return `${heading('Your wellness, at a glance.','Listen to your body. Notice the changes. Take the next small step.',true)}${demoNote()}<section class="welcome-banner"><div class="welcome-content"><span class="eyebrow">A HEALTHIER PERSPECTIVE</span><h2>Know your body.<br>Care for your wellbeing.</h2><p>Bring your numbers into focus, with thoughtful<br class="desktop-break"> insights and a clear path forward.</p><button class="button banner-button" data-page="plan">Your wellness plan ${icon('leaf')}</button></div><div class="orb-art" aria-hidden="true"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit orbit-three"></div><div class="orb-core">${icon('pulse')}</div><div class="floating-label float-heart">${icon('heart')} A little more in tune.</div><span class="orb-spark spark-one">✦</span><span class="orb-spark spark-two">✦</span><span class="orb-point point-one"></span><span class="orb-point point-two"></span></div><span class="banner-caption">YOUR EVERYDAY WELLNESS COMPANION</span></section>
  <section class="section-top"><div><h2>Your daily snapshot</h2><span class="section-subtitle">A little context for how you’re doing.</span></div><span class="sample-label">${icon('clock')} ${state.readings.length?'Latest entries + sample data':'Illustrative sample data'}</span></section>${metrics()}
  <div class="dashboard-grid">${chart()}<section class="card attention-card"><div class="card-header"><h2>Worth your attention</h2><span class="count-label">${alerts.length}</span></div><p class="card-description">Small changes. Clear next steps.</p>${alerts.length?alertCard(alerts[0]):empty('All caught up','No active reading alerts.','check')}<button class="text-button all-alerts" data-page="alerts">View all health alerts ${icon('chevron')}</button></section></div>
  <section class="section-top plan-section-top"><div><h2>Small steps for today</h2><span class="section-subtitle">A little care, built into your day.</span></div><button class="text-button" data-page="plan">View your plan ${icon('chevron')}</button></section><div class="daily-plans">${plans.map(planCard).join('')}</div><div class="quiet-note medical-note">${icon('info')}For adult wellness awareness, not diagnosis. If you have chest pain, severe breathing difficulty, or fainting, seek emergency help regardless of your readings.</div>`;
}
function sparkline(values,color) {
  const points = values.map((v,i)=>`${i*100/(values.length-1)},${40-(v-Math.min(...values))/(Math.max(...values)-Math.min(...values)||1)*28}`).join(' ');
  return `<svg class="sparkline" viewBox="0 0 100 45" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function metrics() {
  const heart=latest('heart'), oxygen=latest('oxygen');
  const data=[{id:'heart',icon:'heart',color:'rose',label:'Heart rate',value:heart?.value??72,unit:'bpm',status:heart?(heart.result.severity==='routine'?'Recorded':'Review reading'):'Within usual range',badge:heart?.result.severity==='urgent'?'red':heart?.result.severity==='attention'?'amber':'green',note:heart?`Manual · ${time(heart.time)}`:'Sample · At rest',spark:[9,11,9,16,13,18,9,13,12,10,15,13],stroke:'#d58f94'}, {id:'oxygen',icon:'drop',color:'blue',label:'Blood oxygen',value:oxygen?.value??98,unit:'%',status:oxygen?(oxygen.result.severity==='routine'?'Recorded':'Review reading'):'Within usual range',badge:oxygen?.result.severity==='urgent'?'red':oxygen?.result.severity==='attention'?'amber':'green',note:oxygen?`Manual · ${time(oxygen.time)}`:'Sample · SpO₂',spark:[10,10,15,15,15,12,12,17,17,15,15,15],stroke:'#7facc4'}, {id:'sleep',icon:'moon',color:'purple',label:'Sleep duration',value:'7',unit:'h 24m',status:'Sample only',badge:'neutral',note:'Sample · Last night',spark:[8,12,10,12,17,14,17,16,20,17,19,20],stroke:'#a69ac4'}, {id:'steps',icon:'steps',color:'sand',label:'Daily movement',value:'6,420',unit:'steps',status:'64% of sample goal',badge:'neutral',note:'Sample · Goal: 10,000',spark:[1,2,3,5,5,10,15,15,20,24,30,35],stroke:'#c5a275'}];
  return `<div class="metrics-grid">${data.map(m=>`<button class="card metric-card" data-${['heart','oxygen'].includes(m.id)?`metric="${m.id}"`:'action="sample"'}><div class="metric-top"><span class="metric-icon ${m.color}">${icon(m.icon)}</span><span>${m.label}</span>${icon('chevron','metric-chevron')}</div><div class="metric-reading"><strong>${m.value}</strong><span>${m.unit}</span>${sparkline(m.spark,m.stroke)}</div><div class="metric-bottom"><span class="status-badge ${m.badge}">${m.badge==='green'?icon('check'):''}${m.status}</span><span>${m.note}</span></div></button>`).join('')}</div>`;
}
function chart() {
  const heart=state.metric==='heart';
  const vals = state.range==='24h' ? heart?[66,64,65,63,62,65,68,72,70,76,108,83,73,75,70,74,69,72,68,71,70,74,72,72]:[98,98,97,98,98,97,98,98,98,97,98,98,99,98,98,98,97,98,98,99,98,98,98,98] : heart?[70,73,69,74,68,71,72]:[98,97,98,99,98,97,98];
  const min=heart?40:90,max=heart?120:100;
  const x=i=>45+i*655/(vals.length-1),y=v=>167-(v-min)/(max-min)*140;
  const pts=vals.map((v,i)=>`${x(i)},${y(v)}`).join(' ');
  const grid=heart?[40,60,80,100,120]:[90,92,94,96,98,100];
  const labels=state.range==='24h'?['12 am','4 am','8 am','12 pm','4 pm','8 pm']:Array.from({length:7},(_,i)=>{let d=new Date();d.setDate(d.getDate()-6+i);return d.toLocaleDateString('en-US',{weekday:'short'});});
  return `<section class="card chart-card"><div class="card-header"><div><h2>Your biometric trends</h2><p class="card-description">A wider view of the little changes.</p></div><div class="segmented range-switch"><button data-range="24h" class="${state.range==='24h'?'active':''}">24h</button><button data-range="7d" class="${state.range==='7d'?'active':''}">7 days</button></div></div><div class="chart-controls"><div class="chart-tabs" role="group" aria-label="Chart biometric"><button class="${heart?'active':''}" data-chart="heart">${icon('heart')}Heart rate</button><button class="${!heart?'active':''}" data-chart="oxygen">${icon('drop')}Blood oxygen</button></div><span class="chart-unit">${heart?'bpm':'SpO₂ %'}</span></div><div class="chart-wrap"><svg viewBox="0 0 730 204" role="img" aria-label="Illustrative ${state.range} ${heart?'heart rate':'blood oxygen'} sample chart; not live readings"><defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#7bb6a2" stop-opacity=".22"/><stop offset="100%" stop-color="#7bb6a2" stop-opacity="0"/></linearGradient></defs>${grid.map(v=>`<line x1="42" y1="${y(v)}" x2="704" y2="${y(v)}" stroke="#edf0ee" stroke-dasharray="3 4"/><text x="27" y="${y(v)+4}" text-anchor="end" class="chart-axis">${v}</text>`).join('')}<rect x="44" y="${y(heart?100:100)}" width="660" height="${y(heart?60:95)-y(heart?100:100)}" fill="#dcefe5" opacity=".24"/><path d="M${pts.replaceAll(' ',' L')} L700 167 L45 167 Z" fill="url(#chart-fill)"/><polyline points="${pts}" fill="none" stroke="#428f75" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${heart&&state.range==='24h'?`<line x1="${x(10)}" x2="${x(10)}" y1="${y(108)}" y2="168" stroke="#d2aa69" stroke-dasharray="3 4"/><circle cx="${x(10)}" cy="${y(108)}" r="5" fill="#d2a054" stroke="white" stroke-width="2.5"/><rect x="${x(10)-29}" y="${y(108)-29}" width="58" height="21" rx="6" fill="#faf3e5"/><text x="${x(10)}" y="${y(108)-15}" text-anchor="middle" class="chart-tooltip">108 bpm</text>`:''}${labels.map((v,i)=>`<text x="${48+i*650/(labels.length-1)}" y="195" text-anchor="${i===0?'start':i===labels.length-1?'end':'middle'}" class="chart-axis">${v}</text>`).join('')}</svg></div><div class="chart-footer"><div><span class="legend-line"></span>${heart?'Heart rate':'Blood oxygen'}<span class="legend-zone"></span>Usual adult range</div><span>Illustrative demo data</span></div></section>`;
}
function alertCard(a,full=false) {
  if(a.kind==='twin')return renderTwinAlert(a,state.resolved.includes(a.id));
  const resolved=state.resolved.includes(a.id), urgent=a.result.severity==='urgent';
  return `<article class="reading-alert ${urgent?'urgent':''} ${full?'full-alert':''}"><div class="alert-label"><span>${icon(urgent?'alert':'pulse')}${resolved?'REVIEWED':urgent?'URGENT':'CHECK IN WITH YOURSELF'}</span><small>${a.demo?'Sample alert':time(a.time)}</small></div><h3>${escape(a.result.title)}</h3><p>${a.demo?'An earlier sample reading was above the usual adult resting range. Take a moment to recheck.':escape(a.result.summary)}</p><div class="alert-reading"><strong>${a.value}<small>${a.metric==='heart'?'bpm':'%'}</small></strong><span>${a.metric==='heart'?'Resting heart rate':'Blood oxygen'}<small>${a.demo?'Sample reading · 9:41 am':`${a.context==='active'?'During activity':'At rest'} · Manual entry`}</small></span></div><button class="button ${urgent?'danger':'alert-button'}" data-detail="${escape(a.id)}">${urgent?'Get urgent next steps':'See what you can do'}${icon('chevron')}</button></article>`;
}
function planCard(p) { const done=state.checked.includes(p.id); return `<article class="card plan-card ${done?'completed':''}"><div class="plan-card-top"><span class="metric-icon ${p.color}">${icon(p.icon)}</span><button class="check-button ${done?'checked':''}" data-check="${p.id}" aria-label="${done?'Mark incomplete':'Complete'}: ${p.title}" aria-pressed="${done}">${done?icon('check'):''}</button></div><h3>${p.title}</h3><p>${p.text}</p><span class="plan-tag">${done?`${icon('check')}Completed today`:p.tag}</span></article>`; }
function progressRing(size=120) { const count=state.checked.length;return `<div class="progress-ring" style="--progress:${count/3*100}%;--ring-size:${size}px"><div><strong>${count}<small>/ 3</small></strong><span>daily steps</span></div></div>`; }
function empty(title,text,ic='info',action,label) { return `<div class="empty-state"><div class="empty-icon">${icon(ic)}</div><h3>${title}</h3><p>${text}</p>${action?`<button class="button primary" data-action="${action}">${icon('plus')}${label}</button>`:''}</div>`; }
function notificationEnabled() { return 'Notification' in window && Notification.permission === 'granted' && state.notifications; }
function settings() { return `${heading('Make this space yours.','Simple preferences for a more thoughtful wellness routine.')}<div class="settings-grid"><section class="card settings-card"><div class="card-header"><h2>Notifications</h2>${icon('bell')}</div><p>Receive a private browser notification when a logged reading or stress/fatigue simulation triggers an alert. The notification never includes biometric values.</p><div class="setting-row"><div><strong>Reading alerts</strong><small>Works while this app is open. No background monitoring.</small></div><button role="switch" aria-checked="${notificationEnabled()}" aria-label="Browser reading alerts" class="toggle ${notificationEnabled()?'on':''}" data-action="notifications"><span></span></button></div><span class="status-badge ${notificationEnabled()?'green':'neutral'}">${notificationEnabled()?'Enabled':'Not enabled'}</span></section><section class="card settings-card"><div class="card-header"><h2>Data & privacy</h2>${icon('shield')}</div><p>Your manual readings and completed habits are stored in this browser. Profiles are local simulations, not authenticated accounts. There is no cloud sync or connected wearable.</p><div class="setting-row"><div><strong>Your reading history</strong><small>${state.readings.length} manual entries saved on this device</small></div><button class="button secondary" data-action="export">${icon('download')}Export</button></div><button class="text-button delete-button" data-action="reset">Clear local data</button></section><section class="card settings-card"><div class="card-header"><h2>Connected devices</h2>${icon('device')}</div><p>This is a demo workspace. No real-time sensor or wearable is connected. You can log your own heart rate and blood oxygen readings manually.</p><button class="button secondary" data-action="devices">View data sources</button></section><section class="card settings-card"><div class="card-header"><h2>Health guidance</h2>${icon('help')}</div><p>Alert rules use general adult reference ranges. They do not account for your full medical history, medications, altitude, or clinician-set targets.</p><button class="button secondary" data-action="help">View guidance & sources</button></section></div>`; }
function openModal(content) {
  const modal=document.getElementById('modal'); modal.innerHTML=`<button class="modal-close icon-button" data-action="close" aria-label="Close dialog">${icon('close')}</button>${content}`;
  if(!modal.open)modal.showModal();
}
function closeModal(){document.getElementById('modal').close();}
function logModal(){openModal(`<span class="modal-eyebrow">A MOMENT TO CHECK IN</span><h2 id="modal-title">Log a reading</h2><p class="modal-intro">Add a reading from your device. General alert rules are for adults at rest.</p><form id="reading-form"><label for="reading-metric">Biometric</label><div class="select-wrap"><select id="reading-metric" name="metric"><option value="heart">Heart rate · bpm</option><option value="oxygen">Blood oxygen · %</option></select>${icon('down')}</div><div class="form-grid"><div><label for="reading-value">Reading <span id="value-unit">(bpm)</span></label><input id="reading-value" name="value" type="number" step="1" min="20" max="250" placeholder="e.g. 72" required inputmode="numeric"/><small id="reading-range">Enter 20–250 bpm</small></div><div><label for="reading-context">Taken while</label><div class="select-wrap"><select id="reading-context" name="context"><option value="resting">At rest</option><option value="active">During activity</option></select>${icon('down')}</div></div></div><label class="symptom-check"><input type="checkbox" name="symptoms" id="symptom-check"/><span>I’m experiencing chest pain, severe breathing difficulty, fainting, or sudden severe dizziness.</span></label><div class="symptom-emergency" id="symptom-emergency" hidden>${icon('alert')}<span>Call your local emergency number now (911 in the US). Do not wait to submit a reading.</span></div><p class="form-error" id="form-error" role="alert"></p><button class="button primary form-submit" type="submit">${icon('plus')}Save & review reading</button><p class="form-privacy">${icon('shield')}Stored in this browser only. No data is sent to a server.</p></form>`);}
function detailModal(id){const r=[...state.readings,demoAlert].find(x=>x.id===id);if(!r)return;const urgent=r.result.severity==='urgent';openModal(`<div class="modal-status-icon ${urgent?'red':r.result.severity==='attention'?'amber':'green'}">${icon(urgent?'alert':r.result.severity==='attention'?'heart':'check')}</div><span class="modal-eyebrow">${r.demo?'SAMPLE READING':`MANUAL READING · ${time(r.time)}`}</span><h2 id="modal-title">${escape(r.result.title)}</h2><p class="modal-intro">${escape(r.result.summary)}</p><div class="guidance-steps">${r.result.steps.map((step,i)=>`<div><span class="step-number">${i+1}</span><p>${escape(step)}</p></div>`).join('')}</div><a class="source-link" href="${r.result.source.url}" target="_blank" rel="noopener noreferrer">${icon('info')}${r.result.source.title}${icon('chevron')}</a><p class="guidance-note">General adult guidance, not a diagnosis. Follow your clinician’s personal care plan. Sensor readings can be inaccurate, and symptoms matter even with a typical reading.</p><div class="modal-actions"><button class="button secondary" data-action="log">Log another reading</button>${r.result.severity!=='routine'?`<button class="button primary" data-resolve="${escape(r.id)}">${icon('check')}${state.resolved.includes(r.id)?'Reviewed':'Mark reviewed'}</button>`:`<button class="button primary" data-action="close">Done</button>`}</div>`);}
function helpModal(){openModal(`<span class="modal-eyebrow">A LITTLE CONTEXT</span><h2 id="modal-title">Thoughtful guidance.<br>Trusted sources.</h2><p class="modal-intro">Sensor Bio helps you notice changes and find a next step. It does not diagnose conditions, detect heart rhythm disorders, or replace medical care.</p><div class="resource-list">${Object.entries(SOURCES).map(([id,s])=>`<a href="${s.url}" target="_blank" rel="noopener noreferrer"><span class="metric-icon ${id==='heart'?'rose':'blue'}">${icon(id==='heart'?'heart':'drop')}</span><span><strong>${id==='heart'?'Understanding your heart rate':'Understanding blood oxygen'}</strong><small>${id==='heart'?'American Heart Association':'MedlinePlus · US National Library of Medicine'}</small></span>${icon('chevron')}</a>`).join('')}</div><div class="emergency-note">${icon('alert')}<p>Chest pain, severe shortness of breath, fainting, or sudden severe dizziness? Call your local emergency number (911 in the US). Don’t wait for an app alert.</p></div><p class="guidance-note">This prototype uses general adult ranges, not personalized clinical thresholds. Sleep and movement values are illustrative and do not generate medical alerts.</p>`);}
function devicesModal(){openModal(`<span class="modal-eyebrow">YOUR DATA, IN FOCUS</span><h2 id="modal-title">A place to start.</h2><p class="modal-intro">Explore a sample wellness dashboard, then add your own readings whenever you’re ready.</p><div class="data-source"><div class="metric-icon green">${icon('pulse')}</div><div><strong>Manual readings</strong><p>Log heart rate and blood oxygen from your device. Entries are saved in this browser.</p></div><span class="status-badge green">Available</span></div><div class="data-source"><div class="metric-icon neutral">${icon('device')}</div><div><strong>Wearable connection</strong><p>No provider is connected. Automatic sensor syncing and background alerts are not available.</p></div><span class="status-badge neutral">Not connected</span></div><div class="quiet-note">${icon('info')}Dashboard charts, sleep, movement, and the initial heart-rate alert use clearly labeled illustrative data.</div><button class="button primary form-submit" data-action="log">${icon('plus')}Log your first reading</button>`);}
async function notifications(){
  if(notificationEnabled()){state.notifications=false;save();render();toast('Browser notifications paused. In-app alerts remain available.');return;}
  if(!('Notification' in window)){toast('This browser does not support notifications. In-app alerts are available.');return;}
  try{const permission=await Notification.requestPermission();state.notifications=permission==='granted';save();render();toast(permission==='granted'?'Reading notifications enabled while this app is open.':'Notifications are unavailable or blocked. You can still review in-app alerts.');}catch{toast('Could not enable notifications. In-app alerts are available.');}
}
function notify(result){if(notificationEnabled()){try{const n=new Notification('Sensor Bio · A reading needs attention',{body:'Open Sensor Bio to review your reading and recommended next steps.',tag:'sensor-bio-reading'});n.onclick=()=>{window.focus();state.page='alerts';render();n.close();};}catch{toast('Your reading needs attention. Review the in-app alert for next steps.');}}}
function exportData(){if(!state.readings.length){toast('Log a reading first to create an export.');return;}const payload={app:'Sensor Bio',exportedAt:new Date().toISOString(),dataType:'Manually entered readings only',readings:state.readings.map(({id,metric,value,context,symptoms,time,result})=>({id,metric,value,unit:metric==='heart'?'bpm':'%',context,symptoms,recordedAt:time,review:result.severity}))};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`sensor-bio-readings-${TODAY}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Your reading history has been exported.');}
function navigate(page){state.page=page;render();window.scrollTo({top:0,behavior:'instant'});}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button,a');if(!el)return;
 if(el.classList.contains('brand')){e.preventDefault();navigate('twin');return;}
 if(el.dataset.page){navigate(el.dataset.page);return;}
 if(el.dataset.metric){state.metric=el.dataset.metric;state.page='biometrics';render();return;}
 if(el.dataset.chart){state.metric=el.dataset.chart;render();return;}
 if(el.dataset.range){state.range=el.dataset.range;render();return;}
 if(el.dataset.filter){state.alertFilter=el.dataset.filter;render();return;}
 if(el.dataset.detail){detailModal(el.dataset.detail);return;}
 if(el.dataset.resolve){if(!state.resolved.includes(el.dataset.resolve))state.resolved.push(el.dataset.resolve);save();closeModal();render();toast('Marked reviewed. Your reading stays in history.');return;}
 if(el.dataset.check){const id=el.dataset.check;state.checked=state.checked.includes(id)?state.checked.filter(x=>x!==id):[...state.checked,id];save();render();return;}
 switch(el.dataset.action){
  case 'log':logModal();break;
  case 'close':closeModal();break;
  case 'devices':devicesModal();break;
  case 'help':helpModal();break;
  case 'notifications':await notifications();break;
  case 'sample':toast('Sleep and movement are illustrative samples. Heart rate and blood oxygen support manual entries.');break;
  case 'export':exportData();break;
  case 'menu':document.getElementById('sidebar').classList.toggle('mobile-open');break;
  case 'reset':openModal(`<span class="modal-eyebrow">YOUR DATA & PRIVACY</span><h2 id="modal-title">Clear this profile’s data?</h2><p class="modal-intro">This removes manually logged readings, simulated alerts, twin progress, calendar changes, daily checklist progress, and app preferences for the active profile in this browser. Other profiles are preserved. Export your reading history first if you want a copy.</p><div class="modal-actions"><button class="button secondary" data-action="close">Keep my data</button><button class="button danger" data-action="confirm-reset">Clear local data</button></div>`);break;
  case 'confirm-reset':state.readings=[];state.resolved=[];state.checked=[];state.notifications=false;state.twin=newTwin(currentProfile());save();closeModal();render();toast('Local data cleared. The sample dashboard is still available.');break;
 }
});
document.addEventListener('change',e=>{
 if(e.target.id==='reading-metric'){const heart=e.target.value==='heart';const input=document.getElementById('reading-value');input.min=heart?'20':'50';input.max=heart?'250':'100';input.placeholder=heart?'e.g. 72':'e.g. 98';input.value='';document.getElementById('value-unit').textContent=heart?'(bpm)':'(%)';document.getElementById('reading-range').textContent=heart?'Enter 20–250 bpm':'Enter 50–100%';const context=document.getElementById('reading-context');context.disabled=!heart;if(!heart)context.value='resting';}
 if(e.target.id==='symptom-check')document.getElementById('symptom-emergency').hidden=!e.target.checked;
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='reading-form')return;e.preventDefault();const form=new FormData(e.target);
 try{const reading=validateReading({metric:form.get('metric'),value:form.get('value'),context:form.get('context')||'resting',symptoms:form.get('symptoms')==='on'});reading.id=crypto.randomUUID();reading.time=new Date().toISOString();state.readings.push(reading);save();render();detailModal(reading.id);if(reading.result.severity!=='routine')notify(reading.result);}
 catch(error){document.getElementById('form-error').textContent=error.message;}
});
document.getElementById('modal').addEventListener('click',e=>{if(e.target.id==='modal'){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});

function switchProfile(id){
  if(!registry.profiles.some(p=>p.id===id))return;save();registry.activeId=id;
  Object.assign(state,currentProfile().data);state.twin ||= newTwin(currentProfile());
  if(state.planDay!==TODAY){state.checked=[];state.twin.quests=[];state.planDay=TODAY;}
  save();closeModal();state.page='twin';render();toast(`Now exploring ${currentProfile().name}’s profile.`);
}
function awardQuest(id){if(!state.twin.quests.includes(id)){state.twin.quests.push(id);save();render();toast('+30 Care XP · A small act of care, just for you.');}else toast('Already completed today. Your twin appreciates the care.');}
function applyCalendar({quiet=false}={}){
 const result=adaptCalendar(state.twin.stress,state.twin.fatigue);
 Object.assign(state.twin,{calendar:result.events,unscheduled:result.unscheduled,adapted:result.adapted,calendarSummary:result.summary});
 save();render();if(!quiet)toast(result.adapted?'Demo calendar adapted. Fixed commitments stay in place.':'Balanced simulation: your original schedule is a good starting point.');
}
async function simulate(stress,fatigue){
 const t=state.twin,previous=twinState(t.stress,t.fatigue),mood=twinState(stress,fatigue),profileId=registry.activeId;
 Object.assign(t,{stress,fatigue,coachText:'',coachMode:'simulation'});
 if(mood.alert && mood.key!==previous.key){const a={id:crypto.randomUUID(),kind:'twin',time:new Date().toISOString(),title:mood.key==='tired'?'A little time to recharge':mood.key==='overloaded'?'Your simulated day needs some breathing room':'Your twin noticed rising simulated stress',message:simulationAdvice(stress,fatigue),stress,fatigue};t.alerts.push(a);t.alerts=t.alerts.slice(-30);toast('Your twin has a new simulated wellness alert.');if(notificationEnabled()){try{new Notification('Sensor Bio · Time for a check-in',{body:'Your digital twin has a simulated wellbeing update. Open the app to review.',tag:'sensor-bio-twin'});}catch{}}}
 if(t.autoCalendar)applyCalendar({quiet:true});else{save();render();}
 try{const response=await fetch('/api/simulate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profileId,stress,fatigue})});if(!response.ok)throw new Error('unavailable');await response.json();}
 catch{if(registry.activeId===profileId)toast('Simulation is running locally. The API is unavailable.');}
}
async function askTwin(question,button){
 const profileId=registry.activeId,t=state.twin;const stress=t.stress,fatigue=t.fatigue;
 if(button){button.disabled=true;button.textContent='Thinking…';}
 try{const response=await fetch('/api/coach',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stress,fatigue,question})});if(!response.ok)throw new Error('unavailable');const data=await response.json();if(registry.activeId!==profileId||state.twin.stress!==stress||state.twin.fatigue!==fatigue)return;t.coachText=data.message;t.coachMode=data.mode;save();render();if(data.reason)toast(data.mode==='simulation'?'Showing simulation guidance. Add a valid server-side OpenAI key to enable AI.':data.reason);}
 catch{if(registry.activeId===profileId){t.coachText=simulationAdvice(stress,fatigue,question);t.coachMode='simulation';save();render();toast('AI is unavailable. Showing rule-based simulation guidance.');}}
}
let pauseTimer;
function pauseModal(){
 clearInterval(pauseTimer);const profileId=registry.activeId;
 openModal(`<span class="modal-eyebrow">A LITTLE ROOM TO BREATHE</span><h2 id="modal-title">One minute, just for you.</h2><p class="modal-intro">Sit comfortably. Let your breathing find its own easy rhythm, without forcing it. Stop if you feel uncomfortable.</p><div class="pause-orb"><span id="pause-seconds">60</span><small>Take your time.</small></div><p class="pause-note">This timer does not measure or change your actual stress. Take a moment to notice how you feel afterward.</p><button class="button primary form-submit" data-action="complete-pause" id="complete-pause" disabled>Finish your mindful pause</button><a class="source-link" href="https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/" target="_blank" rel="noopener noreferrer">${icon('info')}NHS · Breathing exercises for stress ${icon('chevron')}</a>`);
 const end=Date.now()+60000;pauseTimer=setInterval(()=>{if(!document.getElementById('modal').open||profileId!==registry.activeId){clearInterval(pauseTimer);return;}const remaining=Math.max(0,Math.ceil((end-Date.now())/1000));document.getElementById('pause-seconds').textContent=remaining;if(!remaining){clearInterval(pauseTimer);document.getElementById('complete-pause').disabled=false;}},250);
}
document.getElementById('modal').addEventListener('close',()=>clearInterval(pauseTimer));
function twinDetail(id){const a=state.twin.alerts.find(a=>a.id===id);if(!a)return;openModal(`<span class="modal-eyebrow">SIMULATED WELLNESS ALERT</span><h2 id="modal-title">${escape(a.title)}</h2><p class="modal-intro">${escape(a.message)}</p><div class="guidance-steps"><div><span class="step-number">1</span><p>Check how you actually feel. These simulated scores are not measured biomarkers.</p></div><div><span class="step-number">2</span><p>Consider a quiet pause and a manageable next task. You can adapt your demo calendar to add a recovery break.</p></div><div><span class="step-number">3</span><p>If real fatigue persists, affects daily life, or worries you, seek medical advice. For chest pain, severe breathing difficulty, or fainting, call your local emergency number.</p></div></div><a class="source-link" href="https://www.nhs.uk/symptoms/tiredness-and-fatigue/" target="_blank" rel="noopener noreferrer">${icon('info')}NHS · Tiredness and fatigue ${icon('chevron')}</a><div class="modal-actions"><button class="button secondary" data-action="adapt-and-view">Adapt demo calendar</button><button class="button primary" data-resolve="${escape(a.id)}">${icon('check')}Mark reviewed</button></div>`);}
function exportCalendar(){
 const date=TODAY.replaceAll('-','');const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
 const icsEscape=s=>String(s).replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(',','\\,').replaceAll(';','\\;');
 const dt=m=>`${date}T${formatTime(m).replace(':','')}00`;
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Sensor Bio//Simulated Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',...state.twin.calendar.flatMap(e=>['BEGIN:VEVENT',`UID:${registry.activeId}-${e.id}-${date}@sensorbio.local`,`DTSTAMP:${stamp}`,`DTSTART:${dt(e.start)}`,`DTEND:${dt(e.start+e.duration)}`,`SUMMARY:${icsEscape(e.title)}`,`DESCRIPTION:Simulated Sensor Bio event. Review before importing. ${e.fixed?'Fixed commitment.':'Flexible planning suggestion.'}`,'END:VEVENT']),'END:VCALENDAR'];
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`sensor-bio-demo-${TODAY}.ics`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Simulated calendar downloaded for your review.');
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button');if(!el)return;
 if(el.dataset.profile){switchProfile(el.dataset.profile);return;}
 if(el.dataset.scenario){const s=SCENARIOS[el.dataset.scenario];if(s)await simulate(s.stress,s.fatigue);return;}
 if(el.dataset.coach){await askTwin(el.dataset.coach,el);return;}
 if(el.dataset.twinDetail){twinDetail(el.dataset.twinDetail);return;}
 if(el.dataset.quest){
  const id=el.dataset.quest;if(state.twin.quests.includes(id)){toast('Already completed today.');return;}
  if(id==='pause'){pauseModal();return;}
  if(id==='plan'){navigate('calendar');awardQuest('plan');return;}
  openModal(`<span class="modal-eyebrow">YOUR DAILY CHECK-IN</span><h2 id="modal-title">How are you, really?</h2><p class="modal-intro">Take a moment to notice your energy, mood, and what you need today. You don’t need a perfect answer, and no health information is recorded by this check-in.</p><button class="button primary form-submit" data-action="complete-checkin">${icon('check')}I took a moment to check in</button>`);return;
 }
 switch(el.dataset.action){
  case 'profiles':openModal(profileModalContent(registry));break;
  case 'adapt-calendar':applyCalendar();break;
  case 'adapt-and-view':applyCalendar();closeModal();navigate('calendar');break;
  case 'auto-calendar':state.twin.autoCalendar=!state.twin.autoCalendar;if(state.twin.autoCalendar)applyCalendar();else{save();render();toast('Automatic demo-calendar adjustments paused.');}break;
  case 'restore-calendar':state.twin.calendar=copyEvents();state.twin.unscheduled=[];state.twin.adapted=false;state.twin.autoCalendar=false;state.twin.calendarSummary='Your original simulated schedule has been restored.';save();render();toast('Original simulated schedule restored. Auto-adjust is off.');break;
  case 'export-calendar':exportCalendar();break;
  case 'breathing':pauseModal();break;
  case 'complete-pause':if(!el.disabled){closeModal();awardQuest('pause');}break;
  case 'complete-checkin':closeModal();awardQuest('checkin');break;
 }
});
document.addEventListener('change',e=>{
 if(e.target.id==='stress-score')simulate(Number(e.target.value),state.twin.fatigue);
 if(e.target.id==='fatigue-score')simulate(state.twin.stress,Number(e.target.value));
});
document.addEventListener('input',e=>{if(['stress-score','fatigue-score'].includes(e.target.id)){e.target.closest('.simulation-slider').querySelector('strong').innerHTML=`${e.target.value}<small>/100</small>`;}});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='profile-form')return;e.preventDefault();
 const name=String(new FormData(e.target).get('name')||'').trim().slice(0,40);
 if(!name){document.getElementById('profile-error').textContent='Enter a name for this profile.';return;}
 save();let p;try{const response=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});if(!response.ok)throw new Error('unavailable');p=(await response.json()).profile;}catch{p={id:crypto.randomUUID(),name,initials:name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase(),description:'Your own local simulation',twinName:'Sprout',stress:32,fatigue:28,color:'sage'};}p.data={readings:[],resolved:[],checked:[],planDay:TODAY,notifications:false,twin:newTwin(p)};registry.profiles.push(p);switchProfile(p.id);
});
render();
if(!storageAvailable)toast('Browser storage is unavailable. Changes will last for this session only.');
