export const DEMO_PROFILES = [
  { id:'alex', name:'Alex Morgan', initials:'AM', description:'Product designer · A full day ahead', twinName:'Sprout', stress:32, fatigue:28, color:'sage' },
  { id:'sam', name:'Sam Rivera', initials:'SR', description:'Developer · Finding a steadier rhythm', twinName:'Moss', stress:72, fatigue:46, color:'peach' },
  { id:'jordan', name:'Jordan Lee', initials:'JL', description:'Researcher · Making room to recharge', twinName:'Fern', stress:43, fatigue:78, color:'lavender' }
];
export const SCENARIOS = {
  balanced:{ label:'Balanced day', stress:32, fatigue:28 },
  stress:{ label:'Rising stress', stress:78, fatigue:42 },
  fatigue:{ label:'Low energy', stress:40, fatigue:82 },
  overload:{ label:'Feeling overloaded', stress:86, fatigue:87 }
};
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
  if (stress>=65 && fatigue>=70) return {key:'overloaded',label:'Let’s make a little room.',short:'Feeling overloaded',color:'peach',alert:true,description:'Your simulated stress and fatigue are elevated. A lighter schedule could give you some breathing room.'};
  if (fatigue>=70) return {key:'tired',label:'A little time to recharge.',short:'Time to recharge',color:'lavender',alert:true,description:'Your simulated energy is running low. Consider a rest break and smaller blocks of focused work.'};
  if (stress>=65) return {key:'stressed',label:'One thing at a time.',short:'Feeling stretched',color:'peach',alert:true,description:'Your simulated stress is elevated. A quiet pause and some breathing room in your calendar may help.'};
  return {key:'balanced',label:'In a steady rhythm.',short:'Feeling balanced',color:'sage',alert:false,description:'There’s a little space to focus and a little space to recharge. Keep checking in with yourself.'};
}

export function simulationAdvice(stress, fatigue, question='next') {
  const mood=twinState(stress,fatigue);
  if(question==='calendar') return mood.alert ? `For this simulation, keep your fixed meetings and split flexible work into ${fatigue>=70?'30':'45'}-minute blocks. Add a ${fatigue>=70?'20':'15'}-minute recovery break in the first available gap. Review the adapted calendar before using it in real life.` : 'Your simulated day has room for longer focus blocks. Keep your fixed commitments, protect lunch, and leave some space between demanding tasks.';
  if(mood.key==='overloaded')return 'Let’s take one thing at a time. Step away from the current task if you can, breathe comfortably, and consider a quiet rest. I can add a recovery break and break flexible work into smaller pieces in your demo calendar.';
  if(mood.key==='tired')return 'A little rest can be a useful next step. Give yourself permission to pause and keep upcoming work manageable. If real fatigue lasts for weeks, affects your daily life, or worries you, contact a healthcare professional.';
  if(mood.key==='stressed')return 'Try a quiet pause and comfortable, unforced breathing. Pick one manageable next task. I can protect some recovery time around your fixed meetings in the simulated calendar.';
  return 'You’re exploring a balanced simulated day. Choose a small habit that feels useful, make space for breaks, and keep paying attention to how you actually feel. The twin reflects the simulation controls, not a medical assessment.';
}

/** Deterministic, stateless calendar planner. Never moves fixed events or drops work. */
export function adaptCalendar(stress, fatigue, source=DEFAULT_EVENTS) {
  validateScores(stress,fatigue);
  if (!Array.isArray(source) || source.some(e=>!e || typeof e.id!=='string' || typeof e.title!=='string' || !Number.isFinite(e.start) || !Number.isFinite(e.duration) || e.duration<=0 || e.start<0 || e.start+e.duration>1440)) throw new Error('Invalid calendar events.');
  const grouped=new Map();
  for(const e of source.filter(e=>e.type!=='recovery')){
    const id=e.sourceId||e.id;
    if(!e.fixed&&grouped.has(id)){grouped.get(id).duration+=e.duration;continue;}
    grouped.set(id,{...e,id,title:e.sourceTitle||e.title,start:e.sourceStart??e.start});
  }
  const original=[...grouped.values()];
  const high=stress>=65||fatigue>=70;
  if(!high) return {events:original.sort((a,b)=>a.start-b.start),unscheduled:[],adapted:false,summary:'A balanced simulation. Your original schedule is unchanged.'};
  const fixed=original.filter(e=>e.fixed).sort((a,b)=>a.start-b.start);
  for(let i=1;i<fixed.length;i++)if(fixed[i].start<fixed[i-1].start+fixed[i-1].duration)throw new Error('Fixed calendar events already overlap. Resolve them before adapting.');
  const placed=fixed.map(e=>({...e})),unscheduled=[];
  const dayStart=540,dayEnd=1080,chunkSize=fatigue>=70?30:45,recoveryDuration=fatigue>=70?20:15;
  const findGap=(duration)=>{let cursor=dayStart;for(const e of placed.slice().sort((a,b)=>a.start-b.start)){if(e.start+e.duration<=cursor)continue;if(cursor+duration<=e.start&&cursor+duration<=dayEnd)return cursor;cursor=Math.max(cursor,e.start+e.duration);}return cursor+duration<=dayEnd?cursor:null;};
  const recoveryStart=findGap(recoveryDuration);
  if(recoveryStart!==null)placed.push({id:'recovery-break',title:fatigue>=70?'Rest & recharge':'Mindful reset',start:recoveryStart,duration:recoveryDuration,fixed:false,type:'recovery'});
  for(const task of original.filter(e=>!e.fixed)){
    let remaining=task.duration,part=0;
    while(remaining>0){let duration=Math.min(chunkSize,remaining);let start=findGap(duration);
      // Use shorter free gaps rather than silently losing work near a fixed meeting.
      while(start===null&&duration>5){duration=Math.max(5,duration-5);start=findGap(duration);}
      if(start===null){unscheduled.push({id:task.id,title:task.title,duration:remaining});break;}
      part++;placed.push({...task,id:`${task.id}-part-${part}`,sourceId:task.id,sourceTitle:task.title,sourceStart:task.start,title:task.duration>chunkSize?`${task.title} · ${part}`:task.title,start,duration});remaining-=duration;
      const pauseStart=start+duration;
      if(remaining>0&&pauseStart+5<=dayEnd&&!placed.some(e=>e.start<pauseStart+5&&e.start+e.duration>pauseStart))placed.push({id:`recovery-${task.id}-${part}`,title:'A little breathing room',start:pauseStart,duration:5,fixed:false,type:'recovery'});
    }
  }
  return {events:placed.sort((a,b)=>a.start-b.start),unscheduled,adapted:true,summary:`Added ${recoveryStart===null?'no available':`a ${recoveryDuration}-minute`} recovery break and short pauses where they fit. Flexible work uses blocks up to ${chunkSize} minutes; fixed commitments stay in place.${unscheduled.length?' Some work needs another time slot.':''}`};
}
export function formatTime(minutes){return `${Math.floor(minutes/60).toString().padStart(2,'0')}:${(minutes%60).toString().padStart(2,'0')}`;}
export function newTwin(profile={stress:32,fatigue:28}){return {stress:profile.stress??32,fatigue:profile.fatigue??28,quests:[],alerts:[],autoCalendar:false,calendar:copyEvents(),unscheduled:[],adapted:false,calendarSummary:'Your original simulated schedule.',coachText:'',coachMode:'simulation'};}
