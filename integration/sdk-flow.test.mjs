import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApi } from '../src/api.mjs';
import { ProfileStore } from '../src/store.mjs';
import { SensorBioClient } from '../src/sdk.mjs';
import { DEFAULT_EVENTS } from '../src/twin.mjs';

test('real HTTP: SDK profiles → readings → alerts → calendar → dashboard session',async()=>{
 const adminKey='integration_admin_'+crypto.randomUUID();
 const api=createApi({store:new ProfileStore(),env:{API_KEY:adminKey}});
 const server=http.createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const request=new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
   const response=await api(request);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}));}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const baseUrl=`http://127.0.0.1:${server.address().port}`;
 try{
  const admin=new SensorBioClient({baseUrl,apiKey:adminKey});
  const created=await Promise.all(['Alex Integration','Sam Integration','Jordan Integration'].map(name=>admin.createProfile({name})));
  const [alex,sam,jordan]=created.map(p=>new SensorBioClient({baseUrl,apiKey:p.secret}));
  await alex.sendReading({heartRate:72,spo2:98,stress:32,fatigue:28,device:'synthetic-test-device'});
  const stress=await sam.sendReading({heartRate:108,spo2:98,stress:82,fatigue:40,device:'synthetic-test-device'});
  const fatigue=await jordan.sendReading({stress:35,fatigue:85,device:'synthetic-test-device'});
  assert.ok(stress.alerts.some(a=>a.kind==='twin'));assert.ok(stress.alerts.some(a=>a.kind==='reading'));
  assert.ok(fatigue.alerts.some(a=>a.kind==='twin'));
  for(let i=0;i<3;i++){
   const client=[alex,sam,jordan][i],me=await client.me();
   assert.equal(me.profile.id,created[i].profile.id);assert.equal(me.readings.length,1);assert.equal(me.profiles,undefined);
   assert.deepEqual(me.prefs.calendar,[], 'each profile starts without sample appointments');
  }
  const forged=new SensorBioClient({baseUrl,apiKey:created[0].secret,profileId:created[1].profile.id});
  assert.equal((await forged.me()).profile.id,created[0].profile.id,'profile keys cannot use another profile ID to change ownership');
  for(const event of DEFAULT_EVENTS)await sam.addEvent(event);
  const adapted=await sam.adaptCalendar();assert.equal(adapted.prefs.adapted,true);
  await sam.setAutoCalendar(true);await sam.sendReading({fatigue:89,device:'synthetic-test-device'});
  const calendar=await sam.calendar();assert.equal(calendar.autoCalendar,true);assert.equal(calendar.profileId,created[1].profile.id);
  assert.ok(calendar.events.some(e=>e.type==='recovery'&&e.duration===20));
  for(const fixed of DEFAULT_EVENTS.filter(e=>e.fixed))assert.ok(calendar.events.some(e=>e.fixed&&e.title===fixed.title&&e.start===fixed.start&&e.duration===fixed.duration));
  for(let i=1;i<calendar.events.length;i++)assert.ok(calendar.events[i].start>=calendar.events[i-1].start+calendar.events[i-1].duration);
  const added=await sam.addEvent({title:'Priority appointment',start:1020,duration:30,type:'meeting',importance:'high',strictness:'near'},{autoCalendar:true});
  const event=added.prefs.baseCalendar.find(e=>e.title==='Priority appointment');assert.ok(event);
  await sam.updateEvent(event.id,{importance:'low'});
  const edited=await sam.calendar();assert.equal(edited.baseEvents.find(e=>e.id===event.id).importance,'low');
  assert.ok(edited.events.filter(e=>e.sourceId===event.id).every(e=>Math.abs(e.start-1020)<=30&&e.duration===30));
  await sam.removeEvent(event.id);assert.ok(!(await sam.calendar()).baseEvents.some(e=>e.id===event.id));
  assert.equal((await alex.calendar()).adapted,false,'one profile’s calendar changes do not affect another');
  const coach=await sam.coach('calendar');assert.equal(coach.mode,'rules');assert.ok(coach.message.length>20);
  const signedIn=await fetch(baseUrl+'/api/session',{method:'POST',headers:{Origin:baseUrl,'Content-Type':'application/json'},body:JSON.stringify({key:created[1].secret})});
  assert.equal(signedIn.status,200);const cookie=signedIn.headers.get('set-cookie').split(';')[0];
  const dashboard=await(await fetch(baseUrl+'/api/me',{headers:{Cookie:cookie}})).json();
  assert.equal(dashboard.profile.id,created[1].profile.id);assert.equal(dashboard.scores.fatigue,89);assert.equal(dashboard.readings.length,2);
  await sam.restoreCalendar();assert.equal((await sam.calendar()).autoCalendar,false);
 }finally{
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
});
