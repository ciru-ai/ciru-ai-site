import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const root=path.join(process.cwd(),'private-content/bost');
const manifest=JSON.parse(await readFile(path.join(root,'access-manifest.json'),'utf8'));
for(const f of manifest.files){const b=await readFile(path.join(root,f.path));if(b.length!==f.bytes||createHash('sha256').update(b).digest('hex')!==f.sha256)throw new Error('Bost payload does not match manifest: '+f.path);}
for(const p of ['public/bost','public/private-content/bost']){let exists=false;try{await access(p);exists=true;}catch{}if(exists)throw new Error('Bost content must stay out of public: '+p);}
const config=JSON.parse(await readFile('vercel.json','utf8'));
if(config.functions?.['api/bost.js']?.includeFiles!=='private-content/bost/**')throw new Error('Bost private function payload is not configured');
for(const route of ['/bost','/bost/:path*'])if(!config.rewrites.some(r=>r.source===route&&r.destination==='/api/bost'))throw new Error('Missing protected Bost route: '+route);
console.log('Bost private payload verified: '+manifest.files.length+' files');
