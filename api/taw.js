import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const base='/taw/', cookie='taw_session';
const eq=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const sign=(v,p)=>createHmac('sha256',p).update('taw-report:'+v).digest('hex');
function form(error=''){return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TAW Ventures · Private report</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fbfbf9;color:#292923;font:16px system-ui}main{width:min(420px,calc(100% - 40px));padding:36px;background:white;border:1px solid #e5e4df;border-radius:16px}h1{font:32px Georgia;margin:0 0 12px}p{color:#64645c;line-height:1.5}label{display:block;margin:24px 0 8px}input,button{font:inherit;width:100%;padding:13px;border:1px solid #bcbcb2;border-radius:8px}button{margin-top:16px;background:#292923;color:white;cursor:pointer}</style><main><h1>TAW Ventures</h1><p>Enter the Seven password to open the report.</p><form method="post" action="/taw/index.html"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus>${error?'<p role="alert">Incorrect password. Please try again.</p>':''}<button>Open report</button></form></main></html>`}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive, nosnippet');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 const password=process.env.SEVEN_REVIEW_PASSWORD;
 if(!password)return res.status(503).send('Access is not configured.');
 const pathname=new URL(req.url,'https://ciru.ai').pathname;
 if(pathname==='/taw'){res.setHeader('Location',base+'index.html');return res.status(308).end()}
 if(!pathname.startsWith(base))return res.status(404).end();
 if(req.method==='POST'){
  if(!['https://ciru.ai','https://www.ciru.ai'].includes(req.headers.origin))return res.status(403).end();
  const supplied=typeof req.body==='string'?new URLSearchParams(req.body).get('password'):req.body?.password;
  if(typeof supplied!=='string'||!eq(supplied,password)){res.setHeader('Content-Type','text/html; charset=utf-8');return res.status(401).send(form('wrong'))}
  const exp=String(Date.now()+28800000);res.setHeader('Set-Cookie',`${cookie}=${exp}.${sign(exp,password)}; Path=/taw/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800`);res.setHeader('Location',base+'index.html');return res.status(303).end();
 }
 if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
 const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
 const [exp,sig]=token.split('.');
 const valid=exp&&sig&&/^\d+$/.test(exp)&&Number(exp)>Date.now()&&Number(exp)<=Date.now()+28800000&&eq(sig,sign(exp,password));
 if(!valid){res.setHeader('Content-Type','text/html; charset=utf-8');return res.status((pathname===base||pathname===base+'index.html')?200:401).send(form())}
 let relative;try{relative=decodeURIComponent(pathname.slice(base.length))||'index.html'}catch{return res.status(400).end()}
 if(relative.split('/').some(x=>x==='..'||x.startsWith('.'))||relative.includes('\\'))return res.status(404).end();
 const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.mp4':'video/mp4','.webm':'video/webm'};
 const mime=types[path.extname(relative)];if(!mime)return res.status(404).end();
 try{const data=await readFile(path.join(process.cwd(),'private-content/taw',relative));res.setHeader('Content-Type',mime);res.setHeader('Content-Length',data.length);return req.method==='HEAD'?res.status(200).end():res.status(200).send(data)}catch{return res.status(404).end()}
}
