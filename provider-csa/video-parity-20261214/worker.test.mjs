import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {patchPublicBundle} from './worker.mjs';
import {patches,accountPatches} from './release/patches.mjs';

const source=patches.map(([before])=>before).join('\n');
test('presentation updates require exactly one match for every original control',()=>{
 const result=patchPublicBundle(source);
 for(const [,after]of patches)if(after)assert(result.includes(after));
 assert(result.includes('video-parity-20261214-r1'));
 assert.throws(()=>patchPublicBundle(source.replace(patches[0][0],'')),/PRESENTATION_SOURCE_CHANGED/);
 assert.throws(()=>patchPublicBundle(source+'\n'+patches[0][0]),/PRESENTATION_SOURCE_CHANGED/);
 if(process.env.LIVE_PUBLIC_BUNDLE){const live=readFileSync(process.env.LIVE_PUBLIC_BUNDLE,'utf8');new Script(patchPublicBundle(live));}
});
test('account changes and scoped styles require the complete matching Agent source',()=>{
 const accountSource=accountPatches.map(([before])=>before).join('\n');
 const result=patchPublicBundle(source+'\n'+accountSource);
 for(const [,after] of accountPatches)assert(result.includes(after));
 assert(result.includes('agent-account-actions-20261215'));
 assert(result.includes('.aw-app[data-agent-role=agent]'));
 const drift=patchPublicBundle(source+'\n'+accountSource.replace(accountPatches.at(-1)[0],''));
 assert(!drift.includes('agent-account-actions-20261215'));
 assert(!drift.includes('.aw-app[data-agent-role=agent]'));
});
test('only the public script changes; source drift, origin errors, HEAD and host boundaries are safe',async()=>{
 const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
 const script=readFileSync(new URL('./release/worker.mjs',import.meta.url),'utf8');
 const original=`export default {fetch(request){const u=new URL(request.url);if(u.searchParams.has('error'))return new Response('temporarily unavailable',{status:503});return new Response(u.searchParams.has('changed')?'upstream changed':${JSON.stringify(source)},{headers:{'content-type':'application/javascript','etag':'original','cache-control':'max-age=86400'}})}}`;
 const options={workers:[{name:'presentation',modules:true,script,compatibilityDate:'2026-12-14',serviceBindings:{AGENT_ORIGIN:'original'}},{name:'original',modules:true,script:original,compatibilityDate:'2026-12-14'}]};
 const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 try{
  const path='https://agentsystem.superwinn.net/assets/agent-reference-v2134.js';
  const r=await mf.dispatchFetch(path,{headers:{'if-none-match':'original','range':'bytes=1-30'}});
  assert.equal(r.status,200);assert.equal(r.headers.get('x-sw-presentation'),'video-parity-20261214-r1');assert.equal(r.headers.get('etag'),null);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(await r.text(),patchPublicBundle(source));
  const head=await mf.dispatchFetch(path,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  const drift=await mf.dispatchFetch(path+'?changed=1');assert.equal(drift.headers.get('x-sw-presentation'),'unchanged');assert.equal(await drift.text(),'upstream changed');
  assert.equal((await mf.dispatchFetch(path+'?error=1')).status,503);
  assert.equal((await mf.dispatchFetch(path,{method:'POST',body:'test'})).status,404);
  assert.equal((await mf.dispatchFetch('https://agentsystem.superwinn.net/api/me')).status,404);
  assert.equal((await mf.dispatchFetch(path.replace('agentsystem.',''))).status,404);
  assert.equal((await mf.dispatchFetch(path.replace('agentsystem.','agent.'))).status,200);
 }finally{await mf.dispose();}
});
