import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApi } from '../src/api.mjs';
const origin='http://localhost:5173';
const post=(route,body,headers={})=>new Request(origin+route,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify(body)});

test('API exposes fictional profiles and configuration status without secrets',async()=>{
 const r=await handleApi(new Request(origin+'/api/profiles'));const data=await r.json();assert.equal(data.profiles.length,3);assert.equal(data.simulated,true);
 const status=await handleApi(new Request(origin+'/api/status'),{OPENAI_API_KEY:'sk-replace-with-your-own-api-key'});const body=await status.json();assert.equal(body.aiConfigured,false);assert.equal(body.backgroundMonitoring,false);assert.ok(!JSON.stringify(body).includes('sk-'));
});
test('API profile creation returns an isolated caller-managed simulation',async()=>{
 const r=await handleApi(post('/api/profiles',{name:'Taylor Demo'}));assert.equal(r.status,201);const data=await r.json();assert.equal(data.profile.name,'Taylor Demo');assert.ok(data.profile.id);assert.match(data.storage,/caller-managed/);
 assert.equal((await handleApi(post('/api/profiles',{name:''}))).status,400);
});
test('simulate API validates scores and maintains supplied profile reference',async()=>{
 const result=await handleApi(post('/api/simulate',{profileId:'test-profile',stress:85,fatigue:90}));const data=await result.json();assert.equal(data.profileId,'test-profile');assert.equal(data.twin.key,'overloaded');assert.equal(data.calendar.adapted,true);
 for(const stress of [-1,101,'80',null])assert.equal((await handleApi(post('/api/simulate',{stress,fatigue:20}))).status,400);
});
test('cross-origin requests and unauthenticated SDK callers cannot spend an API key',async()=>{
 assert.equal((await handleApi(post('/api/coach',{stress:50,fatigue:50},{Origin:'https://attacker.example'}))).status,403);
 const request=new Request(origin+'/api/simulate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stress:50,fatigue:50})});assert.equal((await handleApi(request)).status,403);
 const sdk=new Request(origin+'/api/simulate',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer local-test-secret'},body:JSON.stringify({stress:50,fatigue:50})});assert.equal((await handleApi(sdk,{SENSOR_BIO_API_KEY:'local-test-secret'})).status,200);
});
test('coach uses an honest rule-based fallback without a provider key',async()=>{
 const response=await handleApi(post('/api/coach',{stress:80,fatigue:85}));const data=await response.json();assert.equal(data.mode,'simulation');assert.match(data.reason,/No valid/);assert.ok(data.message.length>30);
});
test('AI integration keeps its key server-side and sends only synthetic score context',async()=>{
 const previous=globalThis.fetch;let payload;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.headers.Authorization,'Bearer sk-test-private-example');payload=JSON.parse(options.body);return new Response(JSON.stringify({output:[{content:[{type:'output_text',text:'Take a comfortable pause and consider a smaller next task.'}]}]}),{status:200});};
 try{const response=await handleApi(post('/api/coach',{stress:80,fatigue:40,name:'DO NOT SEND',readings:[72]}),{OPENAI_API_KEY:'sk-test-private-example'});const data=await response.json();assert.equal(data.mode,'openai');assert.equal(payload.store,false);assert.ok(!JSON.stringify(payload).includes('DO NOT SEND'));assert.ok(!JSON.stringify(data).includes('sk-test'));}
 finally{globalThis.fetch=previous;}
});
