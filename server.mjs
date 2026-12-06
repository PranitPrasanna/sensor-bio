import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { handleApi } from './src/api.mjs';
const root = process.cwd();
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml' };
const allowed = new Set(['/index.html', '/styles.css', '/twin.css', '/app.js', '/src/health.mjs', '/src/twin.mjs', '/src/twin-ui.mjs', '/src/sdk.mjs']);
http.createServer(async (req, res) => {
  let name = new URL(req.url, 'http://localhost').pathname;
  if (name.startsWith('/api/')) {
    try {
      const chunks=[];let size=0;
      for await (const chunk of req) { size+=chunk.length;if(size>4096){res.writeHead(413);res.end('Request too large');return;}chunks.push(chunk); }
      const request=new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
      const response=await handleApi(request,process.env);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    }catch {res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'The request could not be processed.'}));}
    return;
  }
  if (name === '/') name = '/index.html';
  if (!allowed.has(name)) { res.writeHead(404); return res.end('Not found'); }
  try {
    const data = await readFile(path.join(root, name));
    res.writeHead(200, { 'Content-Type': `${mime[path.extname(name)]}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(Number(process.env.PORT || 5173), '127.0.0.1', () => console.log(`Sensor Bio: http://localhost:${process.env.PORT || 5173}`));
