import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api.mjs';
import { ProfileStore } from '../src/store.mjs';

const origin='https://sensorbio.test',admin='admin_reliability_test_01234567890123456789',key='sdk_reliability_test_012345678901234567890';
const request=(path,{method='GET',body,token=key,headers={}}={})=>new Request(origin+path,{method,headers:{...(token?{Authorization:`Bearer ${token}`}:{ }),...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});

test('SDK retries with a stable device event ID do not duplicate readings or alerts',async()=>{
 const store=new ProfileStore(),api=createApi({store,env:{API_KEY:admin,SDK_KEY:key}});
 const reading={heartRate:120,stress:80,device:'watch-bridge',eventId:'reading-1'};
 const first=await(await api(request('/api/v1/readings',{method:'POST',body:reading}))).json();
 const second=await(await api(request('/api/v1/readings',{method:'POST',body:reading}))).json();
 assert.equal(first.accepted,1);assert.equal(second.accepted,0);assert.equal(second.duplicates,1);
 assert.deepEqual(second.duplicateIds,first.ids);assert.deepEqual(second.alerts,[]);assert.equal(store.get('primary').readings.length,1);
 assert.equal(store.get('primary').alerts.length,first.alerts.length);
});

test('deduplication is scoped to a device and profile, including duplicates within one batch',async()=>{
 const store=new ProfileStore(),api=createApi({store,env:{API_KEY:admin,SDK_KEY:key}});
 const a={heartRate:72,device:'device-a',eventId:'same-event'},b={heartRate:73,device:'device-b',eventId:'same-event'};
 const batch=await(await api(request('/api/v1/readings',{method:'POST',body:{readings:[a,a,b]}}))).json();
 assert.equal(batch.accepted,2);assert.equal(batch.duplicates,1);
 const created=await(await api(request('/api/admin/profiles',{method:'POST',token:admin,body:{name:'Independent test profile'}}))).json();
 const other=await(await api(request('/api/v1/readings',{method:'POST',token:created.secret,body:a}))).json();
 assert.equal(other.accepted,1);assert.equal(other.duplicates,0);
 for(const eventId of ['', ' ', 123, 'x'.repeat(129)])assert.equal((await api(request('/api/v1/readings',{method:'POST',body:{...a,eventId}}))).status,400);
 assert.equal(store.get('primary').readings.length,2,'invalid batches leave history unchanged');
});

test('a stale browser tab cannot save a reading to a different active profile',async()=>{
 const store=new ProfileStore(),api=createApi({store,env:{API_KEY:admin,SDK_KEY:key}});
 const created=await(await api(request('/api/admin/profiles',{method:'POST',token:admin,body:{name:'Second test profile'}}))).json();
 const login=await api(request('/api/session',{method:'POST',token:null,body:{key:admin},headers:{Origin:origin}}));
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const headers={Origin:origin,Cookie:cookie};
 await api(request('/api/session/profile',{method:'POST',token:null,body:{profileId:created.profile.id},headers}));
 const stale=await api(request('/api/me/calendar',{method:'POST',token:null,body:{action:'auto-on'},headers:{...headers,'X-Profile-Id':'primary'}}));
 assert.equal(stale.status,409);assert.equal(store.get('primary').prefs.autoCalendar,false);assert.equal(store.get(created.profile.id).prefs.autoCalendar,false);
 const current=await api(request('/api/me/calendar',{method:'POST',token:null,body:{action:'auto-on'},headers:{...headers,'X-Profile-Id':created.profile.id}}));
 assert.equal(current.status,200);assert.equal(store.get(created.profile.id).prefs.autoCalendar,true);assert.equal(store.get('primary').prefs.autoCalendar,false);
});
