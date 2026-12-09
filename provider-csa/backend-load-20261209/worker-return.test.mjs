import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import{readdirSync,readFileSync}from'node:fs';import{join,relative}from'node:path';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const root=fileURLToPath(new URL('../releases/backend-stability-20261209/',import.meta.url));
const baseline=fileURLToPath(new URL('../releases/catalog-withdrawal-20261209/',import.meta.url));
const walk=p=>readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name)):[join(p,e.name)]);
const digest=s=>createHash('sha256').update(s).digest('hex'),origin='https://superwinn.net',id='11111111-1111-4111-8111-111111111111';
test('all 33 Provider 134 modules and every dashboard asset remain byte-identical',()=>{
 const names=walk(baseline).filter(p=>p.endsWith('.mjs')).map(p=>relative(baseline,p));assert.equal(names.length,33);
 for(const n of names)assert.equal(digest(readFileSync(join(root,n))),digest(readFileSync(join(baseline,n))),n);
 assert.deepEqual(walk(root).filter(p=>p.endsWith('.mjs')).map(p=>relative(root,p)).filter(n=>!names.includes(n)),['stability-entry.mjs']);
});
test('actual Worker return keeps the existing lobby, child-frame message and explicit-exit guard without any provider or wallet request',async()=>{
 const main=join(root,'stability-entry.mjs'),modules=[main,...walk(root).filter(p=>p!==main&&p.endsWith('.mjs'))].map(path=>({type:'ESModule',path,contents:readFileSync(path,'utf8')}));let network=0;
 const options={workers:[{name:'return-recovery-fixture',modules,modulesRoot:root,compatibilityDate:'2026-12-01',compatibilityFlags:['global_fetch_strictly_public','fetch_redirect_error'],kvNamespaces:['SSG_OFFICIAL_REFERENCES'],bindings:{PORTAL:'player',PLAYER_ORIGIN:origin},outboundService:()=>{network++;throw Error('RETURN_MUST_NOT_LAUNCH_OR_MOVE_MONEY');}}]};
 const runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 try{
  const response=await runtime.dispatchFetch(origin+'/api/csa/play-exit?id='+id+'&game_id=fixture');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const html=await response.text();assert.match(html,/play-exit\.mjs\?v=return-recovery-20261209-r1/);assert.match(html,/href="\/\?view=games"/);
  const asset=await runtime.dispatchFetch(origin+'/csa-assets-r3/play-exit.mjs?v=return-recovery-20261209-r1');assert.equal(asset.status,200);assert.equal(asset.headers.get('cache-control'),'no-store');assert.match(asset.headers.get('content-type'),/javascript/);const script=await asset.text();
  let target='',message;const self={};vm.runInNewContext(script,{window:self,parent:self,location:{origin,replace:p=>target=p},document:{body:{dataset:{playId:id}}}});assert.equal(target,'/?view=games');
  target='';vm.runInNewContext(script,{window:self,parent:{postMessage:(m,o)=>message={m,o}},location:{origin,replace:p=>target=p},document:{body:{dataset:{playId:id}}}});assert.equal(target,'');assert.deepEqual(JSON.parse(JSON.stringify(message)),{m:{type:'nextwin.returned',id},o:origin});
  const invalid=await runtime.dispatchFetch(origin+'/api/csa/play-exit?id=undefined',{redirect:'manual'});assert.equal(invalid.status,303);assert.equal(invalid.headers.get('location'),origin+'/?view=games');
  const end=await runtime.dispatchFetch(origin+'/api/csa/play-session',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'end',id})});assert.equal(end.status,409);assert.deepEqual(await end.json(),{error:'PLAY_EXIT_INTENT_REQUIRED'});assert.equal(network,0);
 }finally{await runtime.dispose();}
});
