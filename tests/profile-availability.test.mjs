import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api.mjs';
import { ProfileStore } from '../src/store.mjs';
import { dataAvailability, dayAt, readingDay } from '../src/availability.mjs';
import { dailySummaries, computeInsights } from '../src/insights.mjs';

const DAY=864e5,origin='http://localhost:5173',admin='profile_availability_admin_01234567890123456789';
const call=async(api,path,{key=admin,profileId,method='GET',body,headers={}}={})=>{
 const response=await api(new Request(origin+path,{method,headers:{Authorization:`Bearer ${key}`,...(profileId?{'X-Profile-Id':profileId}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})}));
 return {status:response.status,data:await response.json()};
};

test('empty profiles and absent days return HTTP 200 with an explicit no-data message',async()=>{
 const store=new ProfileStore(),api=createApi({store,env:{API_KEY:admin}});
 const created=await call(api,'/api/admin/profiles',{method:'POST',body:{name:'Empty profile'}});
 const empty=await call(api,'/api/v1/readings?timeZone=America%2FChicago',{key:created.data.secret});
 assert.equal(empty.status,200);assert.deepEqual(empty.data.readings,[]);assert.equal(empty.data.availability.hasData,false);
 assert.equal(empty.data.availability.message,'No data available today.');assert.deepEqual(empty.data.availability.availableDays,[]);
 const missing=await call(api,'/api/v1/readings?day=2024-02-29&timeZone=America%2FChicago',{key:created.data.secret});
 assert.equal(missing.status,200);assert.deepEqual(missing.data.readings,[]);assert.equal(missing.data.availability.message,'No data available for 2024-02-29.');
 const me=await call(api,'/api/v1/me',{key:created.data.secret});assert.equal(me.status,200);assert.deepEqual(me.data.readings,[]);
});

test('each profile reports its own available days and partial readings remain partial',async()=>{
 const store=new ProfileStore(),api=createApi({store,env:{API_KEY:admin}});
 const a=await call(api,'/api/admin/profiles',{method:'POST',body:{name:'History only'}});
 const b=await call(api,'/api/admin/profiles',{method:'POST',body:{name:'Data today'}});
 const older=new Date(Date.now()-2*DAY).toISOString(),today=dayAt(Date.now(),'America/Chicago'),oldDay=dayAt(older,'America/Chicago');
 await call(api,'/api/v1/readings',{key:a.data.secret,method:'POST',body:{heartRate:70,recordedAt:older}});
 await call(api,'/api/v1/readings',{key:b.data.secret,method:'POST',body:{spo2:98}});
 const list=await call(api,'/api/admin/profiles?timeZone=America%2FChicago');
 const first=list.data.profiles.find(p=>p.id===a.data.profile.id),second=list.data.profiles.find(p=>p.id===b.data.profile.id);
 assert.equal(first.availability.hasData,false);assert.equal(first.availability.availableDays[0].day,oldDay);assert.equal(second.availability.hasData,true);
 const current=await call(api,`/api/v1/readings?day=${today}&timeZone=America%2FChicago`,{key:b.data.secret});
 assert.equal(current.data.readings.length,1);assert.equal(current.data.readings[0].spo2,98);assert.equal(current.data.readings[0].heartRate,undefined);
 const previous=await call(api,`/api/v1/readings?day=${oldDay}&timeZone=America%2FChicago`,{key:a.data.secret});
 assert.equal(previous.data.readings[0].heartRate,70);assert.equal(previous.data.availability.readingCount,1);
 const none=await call(api,`/api/v1/readings?day=${today}&timeZone=America%2FChicago`,{key:a.data.secret});assert.deepEqual(none.data.readings,[]);
});

test('local-day boundaries and explicit Sensor Bio summary dates do not shift into the wrong day',()=>{
 const samples=[{recordedAt:'2026-12-06T02:00:00Z'},{recordedAt:'2026-12-06T15:00:00Z'}];
 const r=dataAvailability(samples,{day:'2026-12-05',timeZone:'America/Chicago',now:Date.parse('2026-12-06T18:00:00Z')});
 assert.equal(r.readingCount,1);assert.equal(r.availableDays.length,2);
 assert.equal(readingDay({recordedAt:'2026-12-06T02:00:00Z',eventId:'day:2026-12-06'},'America/Chicago'),'2026-12-06');
 assert.equal(dataAvailability(null,{day:'2026-12-06',now:Date.parse('2026-12-06T18:00:00Z')}).hasData,false);
});

test('a high-frequency profile still sends all daily summaries needed for history and charts',async()=>{
 const store=new ProfileStore(),api=createApi({store,env:{API_KEY:admin}});
 const made=await call(api,'/api/admin/profiles',{method:'POST',body:{name:'High-frequency profile'}});
 const p=store.get(made.data.profile.id),now=Date.now();
 store.ingest(p,[{heartRate:65,sleepHours:7,device:'Sensor Bio',eventId:`day:${dayAt(now-5*DAY)}`,recordedAt:new Date(now-5*DAY).toISOString()}]);
 for(let i=0;i<31;i++)store.ingest(p,Array.from({length:100},(_,j)=>({heartRate:72,recordedAt:new Date(now-1000000+(i*100+j)*100).toISOString(),device:'test'})));
 const result=await call(api,'/api/v1/me',{key:made.data.secret});
 assert.equal(result.status,200);assert.ok(result.data.readings.some(r=>r.sleepHours===7));
 assert.ok(result.data.readings.length>=3001,'daily summaries survive the continuous-sample display cap');
});

test('invalid dates are rejected while valid missing days never throw',async()=>{
 const api=createApi({env:{API_KEY:admin}});
 for(const query of ['day=2026-02-30','day=garbage','day=','timeZone=NotATimeZone'])assert.equal((await call(api,'/api/admin/profiles?'+query)).status,400);
});

test('daily oxygen summaries and stress-only readings are displayed as actual available data',()=>{
 const days=dailySummaries([
  {eventId:'day:2026-12-06',recordedAt:'2026-12-05T23:30:00Z',spo2:97.5},
  {recordedAt:'2026-12-04T12:00:00Z',stress:0},
 ]);
 const overnight=days.find(d=>d.date==='2026-12-06');
 assert.equal(overnight.spo2,97.5);assert.equal(overnight.hasData,true);assert.equal(overnight.restingHr,null);
 assert.ok(days.some(d=>d.reportedStress===0&&d.hasData),'a reported zero is a value, not missing data');
});

test('API availability and daily insights agree on today in the viewer’s time zone',()=>{
 const now=Date.parse('2026-12-06T02:00:00Z');
 const readings=[{recordedAt:'2026-12-06T01:00:00Z',heartRate:72,stress:42}];
 const availability=dataAvailability(readings,{now,timeZone:'America/Chicago'});
 const insights=computeInsights(readings,{now,timeZone:'America/Chicago'});
 assert.equal(availability.day,'2026-12-05');assert.equal(insights.today.date,availability.day);
 assert.equal(insights.today.hasData,true);assert.equal(insights.today.stress,42);
});
