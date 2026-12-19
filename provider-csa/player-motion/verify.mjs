// node verify.mjs /path/to/extracted/edge-and-public-modules
// Input files: worker.mjs and its relative imports, dashboard-live.mjs, dashboard-catalogue.mjs.
import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {patch} from './patch.mjs';
const dir=process.argv[2];
const read=name=>readFile(resolve(dir,name+'.mjs'),'utf8');
const [edge,live,catalogue]=await Promise.all(['worker','dashboard-live','dashboard-catalogue'].map(read));
const changed=patch(edge,live);
const file=resolve(dir,'verify-'+process.pid+'.mjs');
await writeFile(file,changed,{flag:'wx'});
try {
 const {default:app}=await import(pathToFileURL(file));
 const base='https://superwinn.net';
 let calls=0;
 const env={PLAYER:{async fetch(req){
   calls++;
   const u=new URL(req.url);
   if(u.pathname.endsWith('.mjs'))return new Response(catalogue,{headers:{'content-type':'text/javascript'}});
   if(u.pathname==='/')return new Response('<html><head></head><body></body></html>',{headers:{'content-type':'text/html'}});
   if(u.pathname.endsWith('lobby'))return Response.json({games:[],limit:48,offset:Number(u.searchParams.get('offset'))});
   throw Error('Unexpected request');
 }}};
 const get=(path,opts)=>app.fetch(new Request(base+path,opts),env,{waitUntil(){}});
 const asset='/csa-assets-r3/dashboard-catalogue.mjs?v=direct-play-20261214-r1';
 const result=await get(asset);
 assert.equal(result.headers.get('x-sw-touch'),'motion-1');
 const text=await result.text();
 assert.ok(text.includes("period='day',order='recent'"));
 assert.ok(text.includes("game.playPath!==game.accountPath") && text.includes('row.amount_minor>0'));
 assert.ok(!text.includes('/dashboard-live.mjs?'));
 assert.ok((await (await get('/')).text()).includes('href="'+asset+'"'));
 for(const n of [0,48,96]){
   const path='/api/csa/lobby?offset='+n+'&filter=all';
   const before=calls;
   for(const r of await Promise.all([get(path),get(path),get(path)]))assert.equal((await r.json()).offset,n);
   assert.equal(calls-before,1);
   await get(path,{headers:{cookie:'private=1'}});
   await get(path,{headers:{authorization:'test'}});
   await get(path,{method:'POST'});
   await get(path+'&q=test');
   assert.equal(calls-before,5);
 }
 console.log('Verified dashboard import, real payout checks and isolated anonymous page cache');
} finally {await unlink(file);}
