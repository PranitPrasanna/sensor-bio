/** Small server-side client. Never expose the API key in browser code. */
export class SensorBioClient {
  constructor({baseUrl='http://localhost:5173',apiKey}={}){this.baseUrl=baseUrl.replace(/\/$/,'');this.apiKey=apiKey;}
  async request(path,body){const response=await fetch(this.baseUrl+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(this.apiKey?{Authorization:`Bearer ${this.apiKey}`}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Sensor Bio API request failed.');return data;}
  profiles(){return this.request('/api/profiles');}
  createProfile({name}){return this.request('/api/profiles',{name});}
  status(){return this.request('/api/status');}
  simulate({profileId='demo',stress,fatigue}){return this.request('/api/simulate',{profileId,stress,fatigue});}
  coach({stress,fatigue,question='next'}){return this.request('/api/coach',{stress,fatigue,question});}
}
