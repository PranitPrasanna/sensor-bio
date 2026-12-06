import { DEMO_PROFILES, twinState, simulationAdvice, adaptCalendar, validateScores } from './twin.mjs';

const rates=new Map();
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const configured = env => Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.startsWith('sk-') && !/replace|your[-_ ]|placeholder/i.test(env.OPENAI_API_KEY));
export async function handleApi(request,env={}) {
 const url=new URL(request.url),route=url.pathname;
 if(route==='/api/status'&&request.method==='GET')return json({mode:'simulation',aiConfigured:configured(env),profileStorage:'browser-local',calendar:'simulated',backgroundMonitoring:false});
 if(route==='/api/profiles'&&request.method==='GET')return json({profiles:DEMO_PROFILES,simulated:true});
 if(!['/api/simulate','/api/coach','/api/profiles'].includes(route))return json({error:'API route not found.'},404);
 if(request.method!=='POST')return json({error:'Use POST.'},405);
 const origin=request.headers.get('origin');
 const apiKey=env.SENSOR_BIO_API_KEY;
 const validApiKey=apiKey&&!/replace|placeholder/i.test(apiKey)&&request.headers.get('authorization')===`Bearer ${apiKey}`;
 // JSON browser requests must be same-origin; non-browser SDK/API callers need a server key.
 if(origin!==url.origin&&!validApiKey)return json({error:'A same-origin browser request or valid server API key is required.'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Use application/json.'},415);
 const raw=await request.text();if(raw.length>4096)return json({error:'Request is too large.'},413);
 let body;try{body=JSON.parse(raw);}catch{return json({error:'Invalid JSON.'},400);}
 if(!body||typeof body!=='object')return json({error:'Invalid request body.'},400);
 if(route==='/api/profiles'){
   const name=typeof body.name==='string'?body.name.trim().slice(0,40):'';
   if(!name)return json({error:'A profile name is required.'},400);
   return json({profile:{id:crypto.randomUUID(),name,initials:name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase(),description:'Your own local simulation',twinName:'Sprout',stress:32,fatigue:28,color:'sage'},simulated:true,storage:'caller-managed; not a user account'},201);
 }
 const {stress,fatigue}=body;
 try{validateScores(stress,fatigue);}catch(e){return json({error:e.message},400);}
 if(route==='/api/simulate')return json({profileId:typeof body.profileId==='string'?body.profileId.slice(0,80):'demo',simulated:true,twin:twinState(stress,fatigue),guidance:simulationAdvice(stress,fatigue),calendar:adaptCalendar(stress,fatigue)});
 const question=body.question==='calendar'?'calendar':'next';
 if(!configured(env))return json({mode:'simulation',message:simulationAdvice(stress,fatigue,question),reason:'No valid OpenAI API key configured.'});
 const user=request.headers.get('oai-authenticated-user-id')||'local-session';
 const minute=Math.floor(Date.now()/60000),key=`${user}:${minute}`;
 for(const entry of rates.keys())if(!entry.endsWith(`:${minute}`))rates.delete(entry);
 rates.set(key,(rates.get(key)||0)+1);if(rates.get(key)>10)return json({error:'Please wait a minute before requesting more AI guidance.'},429);
 try{
   const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',signal:AbortSignal.timeout(20000),headers:{'Authorization':`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:env.OPENAI_MODEL||'gpt-4.1-mini',store:false,max_output_tokens:260,instructions:'You are a kind nonclinical wellness companion in a fictional digital-twin simulation. The scores are manually simulated, not measured or medically validated. Reply in 2-3 short plain sentences, under 90 words. Suggest optional rest, comfortable unforced breathing, and smaller flexible work blocks. Never diagnose, claim accurate stress detection, prescribe treatment, or claim you changed a calendar. Fixed meetings must be preserved. Do not recommend exercise for unexplained fatigue. Mention that persistent concerning fatigue warrants professional advice when fatigue is high. No markdown.',input:`Fictional simulated stress: ${stress}/100. Fictional simulated fatigue: ${fatigue}/100. Request: ${question==='calendar'?'How could I adjust my simulated calendar?':'What is one manageable next step?'}`})});
   if(!response.ok)throw new Error('provider');
   const data=await response.json();const message=(data.output||[]).flatMap(item=>item.content||[]).filter(item=>item.type==='output_text').map(item=>item.text).join('\n');
   if(!message)throw new Error('empty');return json({mode:'openai',message});
 }catch{return json({mode:'simulation',message:simulationAdvice(stress,fatigue,question),reason:'AI is unavailable. Showing rule-based simulation guidance.'});}
}
