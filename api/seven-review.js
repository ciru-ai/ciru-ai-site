import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
const base='/seven/', cookie='seven_session', STATE='seven-review-20261023/worklist-state.json', TTL=8*3600*1000;
const eq=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const sign=(v,p)=>createHmac('sha256',p).update('seven-review:'+v).digest('hex');
const pages = new Map([
 [base, 'index.html'], [base+'index.html', 'index.html'],
 [base+'cost-summary', 'cost-summary.html'], [base+'infrastructure', 'infrastructure.html'], [base+'architecture', 'architecture.html']
]);
function form(error='', destination=base){return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Seven To-Do Review</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f3;color:#1c2620;font:16px system-ui}main{width:min(420px,calc(100% - 40px));padding:36px;background:white;border:1px solid #d8ddd2;border-radius:14px}h1{font-size:28px;margin:0 0 10px}p{color:#5d6a61;line-height:1.5}label{display:block;margin:22px 0 8px}input,button{font:inherit;width:100%;padding:13px;border:1px solid #b9c2b5;border-radius:8px}button{margin-top:16px;background:#2d6a4f;border-color:#2d6a4f;color:white;cursor:pointer;font-weight:700}@media(prefers-color-scheme:dark){body{background:#121815;color:#e6ece7}main{background:#1a221e;border-color:#2e3a33}p{color:#9daaa1}input{background:#121815;color:#e6ece7;border-color:#2e3a33}}</style><main><h1>Seven Organics</h1><p>Enter the Seven password to open this page.</p><form method="post" action="${destination}"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus>${error?'<p role="alert">That password didn\'t work. Please try again.</p>':''}<button>Continue</button></form></main></html>`}
async function readState(){
 // Blob reads occasionally fail with a transient 500; retry before failing the save.
 let r;
 for(let i=0;;i++){try{r=await get(STATE,{access:'private',useCache:false});break}catch(e){if(i>=3)throw e;await new Promise(z=>setTimeout(z,300*(i+1)))}}
 if(!r||r.statusCode!==200)return {state:{marks:{},updated:null},etag:null};
 const text=await new Response(r.stream).text();
 return {state:JSON.parse(text),etag:r.blob.etag};
}
const clean=(v,n)=>typeof v==='string'?v.slice(0,n):'';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive, nosnippet');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
 const password=process.env.SEVEN_REVIEW_PASSWORD;
 if(!password)return res.status(503).send('Access is not configured.');
 const pathname=new URL(req.url,'https://ciru.ai').pathname;
 if(pathname==='/seven'){res.setHeader('Location',base);return res.status(308).end()}
 if(!pathname.startsWith(base))return res.status(404).end();
 const pageFile=pages.get(pathname);
 const sameOrigin=['https://ciru.ai','https://www.ciru.ai'].includes(req.headers.origin);
 if(req.method==='POST'&&pageFile){
  if(!sameOrigin)return res.status(403).end();
  const supplied=typeof req.body==='string'?new URLSearchParams(req.body).get('password'):req.body?.password;
  if(typeof supplied!=='string'||!eq(supplied,password)){res.setHeader('Content-Type','text/html; charset=utf-8');return res.status(401).send(form('wrong',pathname))}
  const exp=String(Date.now()+TTL);res.setHeader('Set-Cookie',`${cookie}=${exp}.${sign(exp,password)}; Path=/seven/; Secure; HttpOnly; SameSite=Strict; Max-Age=${TTL/1000}`);res.setHeader('Location',pathname);return res.status(303).end();
 }
 const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
 const [exp,sig]=token.split('.');
 const valid=exp&&sig&&/^\d+$/.test(exp)&&Number(exp)>Date.now()&&Number(exp)<=Date.now()+TTL&&eq(sig,sign(exp,password));
 if(!valid){if(pageFile&&['GET','HEAD'].includes(req.method)){res.setHeader('Content-Type','text/html; charset=utf-8');return res.status(200).send(form('',pathname))}return res.status(401).json({error:'signed out'})}
 try{
  if(pathname===base+'api/state'&&req.method==='GET'){const {state}=await readState();return res.status(200).json(state)}
  if(pathname===base+'api/mark'&&req.method==='POST'){
   if(!sameOrigin)return res.status(403).end();
   const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
   const id=clean(b.id,12);if(!/^(SEV-\d{3}|P\d{2})$/.test(id))return res.status(400).json({error:'bad id'});
   const fields={};
   if('pick' in b){const p=b.pick??'';if(!['','imp','wait','drop'].includes(p))return res.status(400).json({error:'bad pick'});fields.pick=p}
   if('note' in b)fields.note=clean(b.note??'',4000);
   const by=clean(b.by,40)||'Someone', at=new Date().toISOString();
   for(let i=0;i<6;i++){
    const {state,etag}=await readState();
    const cur=state.marks[id]||{};
    const next={...cur,...fields,by,at};
    if(!next.pick&&!(next.note||'').trim())delete state.marks[id];else state.marks[id]=next;
    state.updated={by,at,id};
    try{await put(STATE,JSON.stringify(state),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json',cacheControlMaxAge:60,...(etag?{ifMatch:etag}:{})});return res.status(200).json(state)}
    catch(e){if(!(e instanceof BlobPreconditionFailedError))throw e}
   }
   return res.status(409).json({error:'busy, try again'});
  }
  if(pageFile&&['GET','HEAD'].includes(req.method)){
   const data=await readFile(path.join(process.cwd(),'private-content/seven-review',pageFile));
   res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Content-Length',data.length);return req.method==='HEAD'?res.status(200).end():res.status(200).send(data);
  }
  return res.status(404).end();
 }catch(e){console.error('seven-review',e);return res.status(500).json({error:'storage failed'})}
}
