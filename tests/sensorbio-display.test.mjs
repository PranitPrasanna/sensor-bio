import test from 'node:test';
import assert from 'node:assert/strict';
import { ProfileStore } from '../src/store.mjs';
import { createSensorBio } from '../src/sensorbio.mjs';
import { createApi } from '../src/api.mjs';

const DAY=864e5,admin='sensorbio_display_test_admin_0123456789012345';
const localDay=t=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};

test('Sensor Bio profiles display their own current, historical, or empty data through the app API',async()=>{
 const now=Date.now(),today=localDay(now),yesterday=localDay(now-DAY),store=new ProfileStore();
 const client={
  users:async()=>[{id:'history-member',name:'Fixture A'},{id:'today-member',name:'Fixture B'},{id:'empty-member',name:'Fixture C'}],
  biometrics:async id=>id==='history-member'?[{timestamp:now-2*DAY,bpm:61,hrv:42,state:'resting'}]:id==='today-member'?[{timestamp:now,bpm:88,spo2:97,state:'resting'}]:[],
  scores:async(id,date)=>id==='today-member'&&date===today?{recovery:{value:75},sleep:{duration_secs:25200}}:null,
  sleep:async(id,date)=>id==='history-member'&&date===yesterday?{data:[{light_sleep_mins:240,deep_sleep_mins:120,rem_sleep_mins:60}]}:{data:[]},
  steps:async(id,date)=>id==='today-member'&&date===today?{steps:4600}:null,
 };
 const sensorBio=createSensorBio({store,client});
 const [history,current,empty]=await Promise.all(['history-member','today-member','empty-member'].map(id=>sensorBio.select(id)));
 const api=createApi({store,sensorBio,env:{API_KEY:admin}});
 const view=async p=>{
  const response=await api(new Request('http://localhost/api/me',{headers:{Authorization:`Bearer ${admin}`,'X-Profile-Id':p.id,'X-Time-Zone':Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}}));
  assert.equal(response.status,200);return response.json();
 };
 const a=await view(history),b=await view(current),c=await view(empty);
 assert.equal(a.profile.id,history.id);assert.ok(a.readings.some(r=>r.heartRate===61));assert.ok(!a.readings.some(r=>r.heartRate===88));
 assert.equal(a.availability.hasData,false);assert.equal(a.availability.message,'No data available today.');
 assert.equal(b.profile.id,current.id);assert.ok(b.readings.some(r=>r.heartRate===88));assert.ok(!b.readings.some(r=>r.heartRate===61));
 assert.equal(b.availability.hasData,true);assert.ok(b.readings.some(r=>r.steps===4600));assert.equal(b.scores.fatigue,25);
 assert.equal(c.profile.id,empty.id);assert.deepEqual(c.readings,[]);assert.equal(c.availability.hasData,false);assert.equal(c.availability.message,'No data available today.');
 for(const result of [a,b,c])assert.ok(result.insights&&Array.isArray(result.alerts),'the dashboard receives a complete renderable response even without today’s data');
});
