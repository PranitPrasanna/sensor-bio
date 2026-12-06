import test from 'node:test';
import assert from 'node:assert/strict';
import { SensorBioClient } from '../src/sdk.mjs';

const key='sk_live_sdk_test_012345678901234567890123';
const response=body=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});

test('SDK sends profile and private-Site credentials to the API without following redirects',async()=>{
 const previous=globalThis.fetch;let captured;
 globalThis.fetch=async(url,options)=>{captured={url,options};return response({events:[]});};
 try{
  const bio=new SensorBioClient({baseUrl:'https://sensor-bio.test',apiKey:key,siteAccessToken:'test-private-site-token',profileId:'profile-a'});
  await bio.calendar();
  assert.equal(captured.url,'https://sensor-bio.test/api/v1/calendar');
  assert.equal(captured.options.headers.Authorization,`Bearer ${key}`);
  assert.equal(captured.options.headers['OAI-Sites-Authorization'],'Bearer test-private-site-token');
  assert.equal(captured.options.headers['X-Profile-Id'],'profile-a');
  assert.equal(captured.options.redirect,'manual');assert.ok(captured.options.signal instanceof AbortSignal);
  await bio.setAutoCalendar(true);assert.equal(JSON.parse(captured.options.body).action,'auto-on');
  await bio.restoreCalendar();assert.equal(JSON.parse(captured.options.body).action,'restore');
  await bio.addEvent({title:'Focus',start:600,duration:60,importance:'high',strictness:'near'},{autoCalendar:true});
  assert.deepEqual(JSON.parse(captured.options.body),{action:'add',event:{title:'Focus',start:600,duration:60,importance:'high',strictness:'near'},autoCalendar:true});
  await bio.updateEvent('work',{importance:'low'});assert.deepEqual(JSON.parse(captured.options.body),{action:'update',id:'work',event:{importance:'low'}});
  await bio.removeEvent('work');assert.deepEqual(JSON.parse(captured.options.body),{action:'remove',id:'work'});
 }finally{globalThis.fetch=previous;}
});

test('SDK identifies private-Site sign-in redirects and unexpected HTML',async()=>{
 const previous=globalThis.fetch,bio=new SensorBioClient({apiKey:key});
 try{
  globalThis.fetch=async()=>new Response(null,{status:302,headers:{Location:'https://signin.example'}});
  await assert.rejects(()=>bio.me(),/siteAccessToken/);
  globalThis.fetch=async()=>new Response('<html>Sign in</html>',{headers:{'Content-Type':'text/html'}});
  await assert.rejects(()=>bio.me(),/did not return JSON/);
  globalThis.fetch=async()=>new Response('{invalid',{headers:{'Content-Type':'application/json'}});
  await assert.rejects(()=>bio.me(),/invalid JSON/);
 }finally{globalThis.fetch=previous;}
});

test('SDK rejects unsafe destinations and handles timeouts without exposing keys',async()=>{
 assert.throws(()=>new SensorBioClient({baseUrl:'http://remote.example',apiKey:key}),/HTTPS/);
 assert.throws(()=>new SensorBioClient({baseUrl:'https://user:password@remote.example',apiKey:key}),/credentials/);
 assert.throws(()=>new SensorBioClient({apiKey:key,timeoutMs:0}),/timeoutMs/);
 const bio=new SensorBioClient({apiKey:key});
 assert.throws(()=>bio.setAutoCalendar('yes'),/true or false/);
 await assert.rejects(()=>bio.request('https://another.example'),/API path/);
 const previous=globalThis.fetch;
 globalThis.fetch=async()=>{throw new DOMException('The operation timed out','TimeoutError');};
 try{await assert.rejects(()=>bio.me(),error=>error.code==='TIMEOUT'&&!error.message.includes(key));}
 finally{globalThis.fetch=previous;}
});
