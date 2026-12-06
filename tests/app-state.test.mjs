import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApi } from '../src/api.mjs';

test('application boots and isolates profile progress, alerts, and calendar changes',async()=>{
 const original={document:globalThis.document,window:globalThis.window,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
 const listeners=new Map(),store=new Map(),modalListeners=new Map();
 const app={innerHTML:''},modal={innerHTML:'',open:false,addEventListener(name,fn){modalListeners.set(name,fn);},showModal(){this.open=true;},close(){this.open=false;modalListeners.get('close')?.();}};
 const toast={textContent:'',classList:{add(){},remove(){}}};
 const elements={app,modal,toast};let apiCalls=0;
 globalThis.document={getElementById(id){return elements[id];},addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);}};
 globalThis.window={scrollTo(){},focus(){}};
 globalThis.localStorage={getItem(key){return store.get(key)||null;},setItem(key,value){store.set(key,value);}};
 globalThis.fetch=async(path,options={})=>{apiCalls++;return handleApi(new Request('http://localhost:5173'+path,{...options,headers:{...options.headers,Origin:'http://localhost:5173'}}));};
 const click=async dataset=>{const button={dataset,disabled:false,classList:{contains(){return false;}}};for(const fn of listeners.get('click')||[])await fn({target:{closest(){return button;}}});};
 const saved=()=>JSON.parse(store.get('sensor-bio-profiles-v1'));
 const profile=id=>saved().profiles.find(p=>p.id===id);
 try{
  await import('../app.js');assert.ok(app.innerHTML.includes('A little more in tune with you.'));assert.ok(app.innerHTML.includes('Alex Morgan'));
  await click({scenario:'stress'});assert.equal(apiCalls,1);assert.equal(profile('alex').data.twin.stress,78);assert.equal(profile('alex').data.twin.alerts.length,1);
  await click({scenario:'stress'});assert.equal(profile('alex').data.twin.alerts.length,1,'same state does not duplicate an alert');
  await click({action:'adapt-calendar'});assert.equal(profile('alex').data.twin.adapted,true);
  await click({action:'profiles'});assert.ok(modal.open);assert.ok(modal.innerHTML.includes('Sam Rivera'));
  await click({profile:'sam'});assert.equal(saved().activeId,'sam');assert.equal(profile('sam').data.twin.adapted,false);assert.equal(profile('sam').data.twin.alerts.length,0);
  await click({scenario:'overload'});assert.equal(profile('sam').data.twin.stress,86);assert.equal(profile('sam').data.twin.alerts.length,1);assert.equal(profile('alex').data.twin.stress,78);
  await click({profile:'alex'});assert.ok(app.innerHTML.includes('Feeling stretched'));assert.equal(profile('alex').data.twin.adapted,true);
  await click({action:'complete-checkin'});assert.deepEqual(profile('alex').data.twin.quests,['checkin']);assert.deepEqual(profile('sam').data.twin.quests,[]);
  await click({page:'calendar'});assert.ok(app.innerHTML.includes('A schedule that moves with you.'));assert.ok(app.innerHTML.includes('Mindful reset'));
  await click({action:'restore-calendar'});assert.equal(profile('alex').data.twin.adapted,false);assert.equal(profile('alex').data.twin.autoCalendar,false);
  await click({page:'alerts'});assert.ok(app.innerHTML.includes('SIMULATED WELLNESS ALERT'));assert.ok(app.innerHTML.includes('Resting heart rate is elevated'));
 }finally{Object.assign(globalThis,original);}
});
