import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptCalendar, DEFAULT_EVENTS, twinState, newTwin } from '../src/twin.mjs';
import { renderTwin, renderCalendar, profileModalContent } from '../src/twin-ui.mjs';

test('simulation states distinguish stress, fatigue, and their combination',()=>{
 for(const [s,f,m] of [[0,0,'balanced'],[64,69,'balanced'],[65,0,'stressed'],[0,70,'tired'],[65,70,'overloaded'],[100,100,'overloaded']])assert.equal(twinState(s,f).key,m);
 for(const [s,f] of [[NaN,0],[0,101],[-1,0],['65',30]])assert.throws(()=>twinState(s,f));
});

test('planner preserves fixed commitments and all work across a matrix of scores',()=>{
 for(let stress=0;stress<=100;stress+=5)for(let fatigue=0;fatigue<=100;fatigue+=5){
  const {events,unscheduled}=adaptCalendar(stress,fatigue);
  for(const fixed of DEFAULT_EVENTS.filter(e=>e.fixed)){const after=events.find(e=>e.id===fixed.id);assert.deepEqual(after,fixed);}
  for(let i=1;i<events.length;i++)assert.ok(events[i].start>=events[i-1].start+events[i-1].duration,`Overlap at ${stress}/${fatigue}`);
  const work=events.filter(e=>!e.fixed&&e.type!=='recovery').reduce((a,e)=>a+e.duration,0)+unscheduled.reduce((a,e)=>a+e.duration,0);
  assert.equal(work,240);assert.equal(new Set(events.map(e=>e.id)).size,events.length);
 }
});

test('adaptation adds recovery and smaller focus blocks without duplicating on rerun',()=>{
 const first=adaptCalendar(80,85),second=adaptCalendar(80,85,first.events);
 assert.equal(first.adapted,true);assert.equal(first.unscheduled.length,0);
 assert.ok(first.events.some(e=>e.type==='recovery'&&e.duration===20));
 assert.ok(first.events.some(e=>e.type==='recovery'&&e.duration===5));
 assert.ok(first.events.filter(e=>e.type==='focus').every(e=>e.duration<=30));
 assert.deepEqual(second,first);
 assert.deepEqual(adaptCalendar(30,30).events,DEFAULT_EVENTS);
});

test('fully booked calendars explicitly report work that cannot fit',()=>{
 const source=[{id:'full',title:'Fixed day',start:540,duration:540,fixed:true,type:'meeting'},{id:'task',title:'Important flexible task',start:540,duration:60,fixed:false,type:'focus'}];
 const result=adaptCalendar(90,90,source);assert.equal(result.unscheduled[0].duration,60);assert.equal(result.events.length,1);
 assert.throws(()=>adaptCalendar(90,90,[...source,{id:'overlap',title:'Overlap',start:600,duration:30,fixed:true,type:'meeting'}]),/overlap/);
});

test('profile twins do not share calendar or progress objects',()=>{
 const a=newTwin(),b=newTwin();a.calendar[0].title='Changed';a.quests.push('pause');a.alerts.push({id:'test'});
 assert.equal(b.calendar[0].title,'Team stand-up');assert.deepEqual(b.quests,[]);assert.deepEqual(b.alerts,[]);
});

test('rendered profiles escape names and label scores as simulation',()=>{
 const profile={id:'test',name:'<script>alert(1)</script>',initials:'T',twinName:'<img src=x>',color:'sage',description:'A demo'};
 const state={twin:newTwin(),checked:[]};const twin=renderTwin(state,profile),calendar=renderCalendar(state,profile);
 assert.ok(twin.includes('&lt;script&gt;'));assert.ok(!twin.includes('<script>'));assert.ok(twin.includes('not measured stress'));
 assert.ok(calendar.includes('In-app simulation only'));assert.ok(calendar.includes('Fixed commitment'));
 assert.ok(profileModalContent({activeId:'test',profiles:[profile]}).includes('&lt;script&gt;'));
});
