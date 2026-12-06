export const DEFAULT_EVENTS = [
  {id:'sync', title:'Team stand-up', start:540, duration:30, fixed:true, type:'meeting'},
  {id:'focus', title:'Deep work', start:570, duration:90, fixed:false, type:'focus'},
  {id:'checkin', title:'Project check-in', start:660, duration:30, fixed:true, type:'meeting'},
  {id:'planning', title:'Project planning', start:690, duration:60, fixed:false, type:'focus'},
  {id:'lunch', title:'Lunch break', start:750, duration:30, fixed:true, type:'personal'},
  {id:'review', title:'Design review', start:780, duration:90, fixed:true, type:'meeting'},
  {id:'research', title:'Research & ideas', start:870, duration:90, fixed:false, type:'focus'},
  {id:'wrapup', title:'Team wrap-up', start:960, duration:30, fixed:true, type:'meeting'}
];
export const copyEvents = () => DEFAULT_EVENTS.map(e=>({...e}));
export function validateScores(stress, fatigue) {
  if (![stress,fatigue].every(n=>Number.isFinite(n)&&n>=0&&n<=100)) throw new Error('Stress and fatigue must be numbers between 0 and 100.');
}
export function twinState(stress, fatigue) {
  validateScores(stress, fatigue);
  if (stress>=65 && fatigue>=70) return {key:'overloaded',label:'Let’s make a little room.',short:'Feeling overloaded',color:'peach',alert:true,description:'Your reported stress and fatigue are both high. A lighter schedule could give you some breathing room.'};
  if (fatigue>=70) return {key:'tired',label:'A little time to recharge.',short:'Time to recharge',color:'lavender',alert:true,description:'Your reported energy is running low. Consider a rest break and smaller blocks of focused work.'};
  if (stress>=65) return {key:'stressed',label:'One thing at a time.',short:'Feeling stretched',color:'peach',alert:true,description:'Your reported stress is elevated. A quiet pause and some breathing room in your calendar may help.'};
  return {key:'balanced',label:'In a steady rhythm.',short:'Feeling balanced',color:'sage',alert:false,description:'There’s a little space to focus and a little space to recharge. Keep checking in with yourself.'};
}

/** Rule-based guidance from the latest reported stress and fatigue scores (0–100). */
export function guidance(stress, fatigue, question='next') {
  const mood=twinState(stress,fatigue);
  if(question==='calendar') return mood.alert ? `Keep your fixed meetings and split flexible work into ${fatigue>=70?'30':'45'}-minute blocks, with a ${fatigue>=70?'20':'15'}-minute recovery break in the first open gap. Review the adapted plan before you rely on it.` : 'Your day has room for longer focus blocks. Keep your fixed commitments, protect lunch, and leave some space between demanding tasks.';
  if(mood.key==='overloaded')return 'Let’s take one thing at a time. Step away from the current task if you can, breathe comfortably, and consider a quiet rest. Adapting your calendar adds a recovery break and smaller blocks of flexible work.';
  if(mood.key==='tired')return 'A little rest can be a useful next step. Give yourself permission to pause and keep upcoming work manageable. If fatigue lasts for weeks, affects your daily life, or worries you, contact a healthcare professional.';
  if(mood.key==='stressed')return 'Try a quiet pause and comfortable, unforced breathing. Pick one manageable next task. Adapting your calendar protects some recovery time around your fixed meetings.';
  return 'Your latest readings look steady. Choose a small habit that feels useful, make space for breaks, and keep paying attention to how you actually feel. Your avatar reflects reported scores, not a medical assessment.';
}

export const IMPORTANCE = ['high', 'normal', 'low'];
export const STRICTNESS = ['fixed', 'near', 'flexible'];
export const eventRules = e => ({ importance: e.importance || 'normal', strictness: e.fixed ? 'fixed' : e.strictness || 'flexible' });

/** Recover editable originals, including work that did not fit in the last plan. */
export function baseEvents(events = [], unscheduled = []) {
  const grouped = new Map();
  for (const e of [...events, ...unscheduled]) {
    if (e.type === 'recovery' && !e.fixed) continue;
    const id = e.sourceId || e.id, old = grouped.get(id);
    if (old) { if (!old.fixed) old.duration = e.sourceDuration ?? (old.duration + e.duration); continue; }
    const { sourceId, sourceTitle, sourceStart, sourceDuration, why, reason, ...original } = e;
    grouped.set(id, { ...original, id, title: sourceTitle || e.title, start: sourceStart ?? e.start ?? 540, duration: sourceDuration ?? e.duration });
  }
  return [...grouped.values()].sort((a, b) => a.start - b.start);
}

/** Deterministic day planner: protect strict times, reserve recovery, then schedule by importance. */
export function adaptCalendar(stress, fatigue, source=DEFAULT_EVENTS) {
  validateScores(stress,fatigue);
  if (!Array.isArray(source) || source.some(e=>!e || typeof e.id!=='string' || typeof e.title!=='string' || !Number.isInteger(e.start) || !Number.isInteger(e.duration) || e.duration<=0 || e.start<0 || e.start+e.duration>1440 || !IMPORTANCE.includes(eventRules(e).importance) || !STRICTNESS.includes(eventRules(e).strictness))) throw new Error('Invalid calendar events.');
  const original=baseEvents(source);
  const high=stress>=65||fatigue>=70;
  const fixed=original.filter(e=>eventRules(e).strictness==='fixed').sort((a,b)=>a.start-b.start);
  for(let i=1;i<fixed.length;i++)if(fixed[i].start<fixed[i-1].start+fixed[i-1].duration)throw new Error('Fixed calendar events already overlap. Resolve them before adapting.');
  const overlaps=original.some((e,i)=>i>0&&original.slice(0,i).some(o=>o.start+o.duration>e.start));
  if(!high&&!overlaps) return {events:original,unscheduled:[],adapted:false,summary:'Your latest scores are steady, so your original schedule is unchanged.'};
  const placed=fixed.map(e=>({...e})),unscheduled=[];
  const dayStart=540,dayEnd=1080,chunkSize=fatigue>=70?30:stress>=65?45:90,recoveryDuration=fatigue>=70?20:15;
  const free=(start,duration)=>!placed.some(e=>e.start<start+duration&&e.start+e.duration>start);
  const priority=(a,b)=>IMPORTANCE.indexOf(eventRules(a).importance)-IMPORTANCE.indexOf(eventRules(b).importance)||a.start-b.start||a.id.localeCompare(b.id);
  const defer=(task,duration,reason)=>unscheduled.push({...task,duration,sourceDuration:task.duration,reason});
  // Near-time events remain whole and may move at most 30 minutes either way.
  for(const task of original.filter(e=>eventRules(e).strictness==='near').sort(priority)) {
    const candidates=Array.from({length:13},(_,i)=>task.start+(i-6)*5).filter(t=>t>=0&&t+task.duration<=1440).sort((a,b)=>Math.abs(a-task.start)-Math.abs(b-task.start)||a-b);
    const start=candidates.find(t=>free(t,task.duration));
    if(start===undefined)defer(task,task.duration,'No free slot within 30 minutes of the preferred time.');
    else placed.push({...task,start,sourceId:task.id,sourceStart:task.start,sourceTitle:task.title,sourceDuration:task.duration,why:start===task.start?'Preferred time protected.':'Moved within your 30-minute timing limit.'});
  }
  const findGap=(duration)=>{let cursor=dayStart;for(const e of placed.slice().sort((a,b)=>a.start-b.start)){if(e.start+e.duration<=cursor)continue;if(cursor+duration<=e.start&&cursor+duration<=dayEnd)return cursor;cursor=Math.max(cursor,e.start+e.duration);}return cursor+duration<=dayEnd?cursor:null;};
  const recoveryStart=high?findGap(recoveryDuration):null;
  if(recoveryStart!==null)placed.push({id:'recovery-break',title:fatigue>=70?'Rest & recharge':'Mindful reset',start:recoveryStart,duration:recoveryDuration,fixed:false,type:'recovery',why:fatigue>=70?'Recovery time reserved because fatigue is elevated.':'Recovery time reserved because stress is elevated.'});
  const tasks=original.filter(e=>eventRules(e).strictness==='flexible').sort(priority);
  for(const [index,task] of tasks.entries()){
    const splittable=task.type==='focus',limit=splittable?chunkSize:task.duration;
    let remaining=task.duration,part=0;
    while(remaining>0){let duration=Math.min(limit,remaining);let start=findGap(duration);
      while(splittable&&start===null&&duration>5){duration=Math.max(5,duration-5);start=findGap(duration);}
      if(start===null){defer(task,remaining,'No room in the 09:00–18:00 planning window after protected events and recovery.');break;}
      part++;placed.push({...task,id:`${task.id}-part-${part}`,sourceId:task.id,sourceTitle:task.title,sourceStart:task.start,sourceDuration:task.duration,title:task.duration>limit?`${task.title} · ${part}`:task.title,start,duration,why:`${eventRules(task).importance==='high'?'High-importance work scheduled first.':'Flexible work fitted around protected events.'}${splittable&&high?` Focus blocks capped at ${chunkSize} minutes for your energy.`:''}`});remaining-=duration;
      const pauseStart=start+duration;
      if(high&&(remaining>0||index<tasks.length-1)&&pauseStart+5<=dayEnd&&free(pauseStart,5))placed.push({id:`recovery-${task.id}-${part}`,title:'A little breathing room',start:pauseStart,duration:5,fixed:false,type:'recovery',why:'A short pause between work blocks.'});
    }
  }
  const breaks=placed.filter(e=>e.type==='recovery'&&!e.fixed).length;
  return {events:placed.sort((a,b)=>a.start-b.start),unscheduled,adapted:true,summary:`Reordered flexible events by importance. Fixed times stay protected; near-time events move by at most 30 minutes. ${breaks?`Reserved ${breaks} recovery breaks${high?` with focus blocks up to ${chunkSize} minutes`:''}.`:high?'No free room for recovery breaks.':'Resolved conflicting event times.'}${unscheduled.length?` ${unscheduled.length} task${unscheduled.length===1?' needs':'s need'} another time slot; all work is saved.`:''}`};
}
export function formatTime(minutes){return `${Math.floor(minutes/60).toString().padStart(2,'0')}:${(minutes%60).toString().padStart(2,'0')}`;}
