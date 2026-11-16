import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

const BASE='/bost/', COOKIE='bost_demo_session', TTL=24*60*60*1000;
const ROOT=path.join(process.cwd(),'private-content/bost');
const MIME={'.html':'text/html; charset=utf-8','.md':'text/plain; charset=utf-8','.json':'application/json; charset=utf-8','.csv':'text/csv; charset=utf-8','.png':'image/png','.pdf':'application/pdf','.otf':'font/otf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const failures=new Map();
const eq=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const sign=(value,secret)=>createHmac('sha256',secret).update('bost-demo:'+value).digest('hex');
function login(error=''){
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Bost Home · Team access</title><style>*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;background:#f4f1e9;color:#23382b;font:16px system-ui,sans-serif}main{width:min(440px,calc(100% - 40px));background:#fffef9;border:1px solid #d8d8ce;padding:38px}.brand{font-size:12px;letter-spacing:.16em;margin-bottom:30px}h1{font:400 34px Georgia,serif;letter-spacing:-.03em;margin:0 0 14px}p{color:#667066;line-height:1.6;font-size:14px}label{display:block;margin:26px 0 9px;font-size:14px}input,button{font:inherit;width:100%;border-radius:4px;padding:14px;border:1px solid #bfc7bc}input{background:white}button{margin-top:16px;background:#285e49;color:white;border-color:#285e49;cursor:pointer}button:hover{background:#23382b}input:focus-visible,button:focus-visible{outline:3px solid #ae7b31;outline-offset:3px}.error{color:#8b3526}</style></head><body><main><div class="brand">BOST HOME</div><h1>Mehr house estimate</h1><p>Team presentation, calculations and source records.</p><form method="post" action="/bost/"><label for="password">10-digit access password</label><input id="password" name="password" type="password" inputmode="numeric" pattern="[0-9]{10}" minlength="10" maxlength="10" autocomplete="current-password" required autofocus>${error?`<p class="error" role="alert">${error}</p>`:''}<button type="submit">Open presentation →</button></form></main></body></html>`;
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('CDN-Cache-Control','no-store');
 res.setHeader('Vercel-CDN-Cache-Control','no-store');
 res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive, nosnippet');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','same-origin');
 const password=process.env.BOST_DEMO_PASSWORD,secret=process.env.BOST_DEMO_SESSION_SECRET;
 if(!password||!secret){res.statusCode=503;return res.end('Access is not configured.');}
 let pathname;
 try{pathname=decodeURIComponent(new URL(req.url,'https://ciru.ai').pathname);}catch{res.statusCode=400;return res.end();}
 if(pathname==='/bost'){res.statusCode=307;res.setHeader('Location',BASE);return res.end();}
 if(!pathname.startsWith(BASE)||pathname.includes('\0')){res.statusCode=404;return res.end();}
 const isPage=pathname===BASE||pathname===BASE+'index.html';
 if(req.method==='POST'&&isPage){
  if(!['https://ciru.ai','https://www.ciru.ai'].includes(req.headers.origin)){res.statusCode=403;return res.end();}
  const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0].trim();
  const prior=failures.get(ip),now=Date.now();
  if(prior&&prior.until>now&&prior.count>=10){res.statusCode=429;res.setHeader('Retry-After',String(Math.ceil((prior.until-now)/1000)));res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(login('Too many attempts. Please try again in 15 minutes.'));}
  const supplied=typeof req.body==='string'?new URLSearchParams(req.body).get('password'):req.body?.password;
  if(typeof supplied!=='string'||!/^\d{10}$/.test(supplied)||!eq(supplied,password)){
   if(failures.size>10000)for(const [key,value] of failures)if(value.until<now)failures.delete(key);
   failures.set(ip,{count:prior&&prior.until>now?prior.count+1:1,until:prior&&prior.until>now?prior.until:now+15*60*1000});
   res.statusCode=401;res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(login('That password did not match. Please try again.'));
  }
  failures.delete(ip);
  const exp=String(now+TTL);
  res.setHeader('Set-Cookie',`${COOKIE}=${exp}.${sign(exp,secret)}; Path=/bost/; Secure; HttpOnly; SameSite=Lax; Max-Age=${TTL/1000}`);
  res.setHeader('Location',BASE);res.statusCode=303;return res.end();
 }
 if(!['GET','HEAD'].includes(req.method)){res.statusCode=405;res.setHeader('Allow','GET, HEAD, POST');return res.end();}
 const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
 const [exp,sig,...extra]=token.split('.');
 const valid=extra.length===0&&/^\d{13}$/.test(exp||'')&&/^[a-f0-9]{64}$/.test(sig||'')&&Number(exp)>Date.now()&&Number(exp)<=Date.now()+TTL&&eq(sig,sign(exp,secret));
 if(!valid){res.statusCode=isPage?200:401;res.setHeader('Content-Type',isPage?'text/html; charset=utf-8':'text/plain; charset=utf-8');return res.end(req.method==='HEAD'?'':isPage?login():'Password required.');}
 const relative=isPage?'index.html':pathname.slice(BASE.length);
 if(relative.split('/').some(p=>p==='.'||p==='..'||!p)||relative.includes('\\')){res.statusCode=404;return res.end();}
 try{
  const manifest=JSON.parse(await readFile(path.join(ROOT,'access-manifest.json'),'utf8'));
  const file=manifest.files.find(f=>f.path===relative);
  if(!file){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',MIME[path.extname(relative)]||'application/octet-stream');
  res.setHeader('Accept-Ranges','bytes');
  let start=0,end=file.bytes-1;
  if(req.headers.range){
   const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
   if(range&&(range[1]||range[2])){if(range[1]){start=Number(range[1]);end=range[2]?Math.min(Number(range[2]),end):end;}else start=Math.max(0,file.bytes-Number(range[2]));}
   if(!range||(!range[1]&&!range[2])||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=file.bytes){res.statusCode=416;res.setHeader('Content-Range',`bytes */${file.bytes}`);return res.end();}
   res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${file.bytes}`);
  }else res.statusCode=200;
  res.setHeader('Content-Length',end-start+1);
  if(req.method==='HEAD')return res.end();
  await pipeline(createReadStream(path.join(ROOT,relative),{start,end}),res);
 }catch(error){
  console.error('bost-demo-file',error.code||'read-failed');
  if(!res.headersSent){res.statusCode=500;return res.end('Unable to open this file.');}
  res.destroy();
 }
}
