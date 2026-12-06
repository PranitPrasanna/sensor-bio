import { mkdir, copyFile, rm, readFile, writeFile } from 'node:fs/promises';
await rm('dist', { recursive: true, force: true });
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
const files = ['index.html', 'styles.css', 'twin.css', 'live.css', 'brand.css', 'calm.css', 'pages.css', 'favicon.svg', 'app.js', 'src/health.mjs', 'src/twin.mjs', 'src/twin-ui.mjs', 'src/twin3d.mjs', 'src/recovery.mjs', 'src/habits.mjs', 'src/evolution.mjs', 'src/sdk.mjs', 'vendor/three.module.min.js'];
const assets = Object.fromEntries(await Promise.all(files.map(async file => ['/' + file, await readFile(file, 'utf8')])));
// The Worker keeps profiles in isolate memory. For durable hosted storage, back ProfileStore with a KV or database binding.
const worker = `import { createApi } from './api.mjs';
import { ProfileStore } from './store.mjs';
const assets=${JSON.stringify(assets)};
const mime={svg:'image/svg+xml',html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript'};
let handleApi;
export default { async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/')){handleApi||=createApi({store:new ProfileStore({kind:'memory'}),env});return handleApi(request);}
 const path=url.pathname==='/'?'/index.html':url.pathname;
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 if(!Object.hasOwn(assets,path))return new Response('Not found',{status:404});
 return new Response(request.method==='HEAD'?null:assets[path],{headers:{'Content-Type':(mime[path.split('.').at(-1)]||'text/plain')+'; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cache-Control':path.startsWith('/vendor/')?'public, max-age=86400':'no-cache'}});
}};
`;
await writeFile('dist/server/index.js', worker);
for (const file of ['api.mjs', 'store.mjs', 'calendar.mjs', 'twin.mjs', 'health.mjs', 'insights.mjs', 'availability.mjs', 'habits.mjs']) await copyFile('src/' + file, 'dist/server/' + file);
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
console.log('Built Lumi Worker with embedded static assets. No secrets included.');
