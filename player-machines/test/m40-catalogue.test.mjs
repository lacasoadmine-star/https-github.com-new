import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ID,THUMB,URL as THUMB_URL,CATALOG,adapt} from '../ssg72/multi-hot-40/catalogue.mjs';
import {buildM40PlayerEntry} from '../ssg72/multi-hot-40/worker.mjs';
const model={id:ID,enabled:true,currency:'ETB',reels:5,rows:4,paylines:40,mathVersion:'m40-own-9674275995-v1',engineVersion:'ssg72-m40-strip24-20261201-v1',mathSha256:'c21127c7cbf735a425729f63b5bb649802401a06d83956e383124b1f704fd9a4'};
const old={id:'multihot40_native',name:'Multi Hot 40',studio:'ZPLAY',launch:'/games/multihot40_native',thumbnail:'/assets/zplay.svg'};
const protectedCards=['multi_hot_5_native','foxy_hot_20_native','habesha_fortune_5_native'].map(id=>({id,launch:'/games/'+id,settings:{retain:id}}));
const config={portal:'player',version:'fixture',settings:{marker:'retained'},games:[protectedCards[0],old,...protectedCards.slice(1)],provider_games:{fixture:'retained'}};
const staticCard={id:'ind74_official_multihot40',sourceKey:'multihot40',title:'Multi Hot 40',group:'all',accountPath:'/games/multihot40_native',pagePath:'/games/multihot40_native',detailsPath:'/games/multihot40_native',cover:'/new-machines/catalog/multihot40-official-card.webp',status:'available'};
const cardSource=JSON.stringify(staticCard,null,2).replaceAll('\n','\n  ');
const staticSource='export const CATALOG_RELEASE="fixture";\nexport const games=Object.freeze([\n  '+JSON.stringify(protectedCards[0])+',\n  '+cardSource+',\n  '+JSON.stringify(protectedCards[1])+'\n].map(Object.freeze));\n';

test('exact model gates both catalogue formats; missing release, currency, geometry or any pin preserves input identity',()=>{
 for(const c of [config,staticSource])for(const m of [null,{},...Object.keys(model).map(k=>({...model,[k]:k==='enabled'?false:'wrong'}))])assert.equal(adapt(c,m),c);
 assert.equal(adapt({...config,portal:'admin'},model).games,config.games);
});
test('config replaces only M40 identity with honest studio/native metadata and preserves unrelated settings/cards',()=>{
 const n=adapt(config,model),card=n.games[1];assert.equal(n.games.length,config.games.length);
 assert.equal(card.id,ID);assert.equal(card.nativeId,ID);assert.equal(card.launch,'/games/'+ID);assert.equal(card.studio,'SmartSoft Gaming');assert.equal(card.official_provider_game,false);assert.equal(card.thumbnail,THUMB);assert.equal(card.new,true);
 assert.equal(n.settings,config.settings);assert.equal(n.provider_games,config.provider_games);
 for(const p of protectedCards)assert.equal(n.games.find(g=>g.id===p.id),p);
 assert.equal(adapt(n,model).games.filter(g=>g.id===ID).length,1);assert.equal(n.games.some(g=>g.id===old.id),false);
});
test('visible static card gets new identity/route while all other source bytes remain exact; malformed or duplicate source is retained',async()=>{
 const n=adapt(staticSource,model);assert.notEqual(n,staticSource);
 const match=n.match(/\{"id":"ssg72_multi_hot_40_v1"[^\n]+\}/);assert.ok(match);
 assert.equal(n.replace(match[0],cardSource),staticSource);
 const imported=await import('data:text/javascript;base64,'+Buffer.from(n).toString('base64')),card=imported.games.find(g=>g.id===ID);
 assert.equal(card.accountPath,'/games/'+ID);assert.equal(card.pagePath,card.accountPath);assert.equal(card.detailsPath,card.accountPath);assert.equal(card.cover,THUMB);assert.equal(card.edition,'NEW');assert.equal(card.official_provider_game,false);
 assert.deepEqual(imported.games.filter(g=>g.id!==ID),[protectedCards[0],protectedCards[1]]);
 assert.equal(adapt(staticSource.replace('"sourceKey": "multihot40"','"sourceKey": "other"'),model),staticSource.replace('"sourceKey": "multihot40"','"sourceKey": "other"'));
 const duplicate=staticSource+staticSource;assert.equal(adapt(duplicate,model),duplicate);
});
test('generated wrapper gates through the existing backend/cookie flow, leaves failed responses untouched, and redirects only GET/HEAD',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'m40-catalogue-'));
 try{
  const sidecar=await readFile(new URL('../ssg72/multi-hot-40/catalogue.mjs',import.meta.url),'utf8'),main=buildM40PlayerEntry({previousModule:'./previous.mjs'});
  assert.ok(Buffer.byteLength(main)+Buffer.byteLength(sidecar)<=3912);
  await writeFile(join(dir,'m40-catalogue-20261201.mjs'),sidecar);await writeFile(join(dir,'entry.mjs'),main);
  await writeFile(join(dir,'previous.mjs'),`export default {async fetch(r,e,c){e.calls.push({r,self:this,ctx:c});const p=new URL(r.url).pathname;if(p==='/api/slots/games/${ID}'){if(e.fail)throw Error('network');return new Response(JSON.stringify(e.model),{status:e.modelStatus??200});}if(p==='/api/config'||p===${JSON.stringify(CATALOG)})return e.original;return new Response('original-action',{status:207});}};`);
  const previous=(await import(pathToFileURL(join(dir,'previous.mjs')).href)).default,worker=(await import(pathToFileURL(join(dir,'entry.mjs')).href)).default;
  for(const [path,body]of [['/api/config',JSON.stringify(config)],[CATALOG,staticSource]])for(const mode of ['healthy','pin','disabled','network','status']){
   const original=new Response(body,{headers:{etag:'"old"','content-type':path===CATALOG?'application/javascript':'application/json','x-retained':'yes'}}),env={calls:[],original,model:{...model,...(mode==='pin'?{mathSha256:'bad'}:mode==='disabled'?{enabled:false}:{})},fail:mode==='network',modelStatus:mode==='status'?404:200},ctx={};
   const r=await worker.fetch(new Request('https://player.invalid'+path,{headers:{cookie:'sw_session=fixture',authorization:'fixture'}}),env,ctx);
   assert.equal(env.calls.length,2);assert.equal(env.calls[1].self,previous);assert.equal(env.calls[1].ctx,ctx);assert.equal(new URL(env.calls[1].r.url).origin,'https://player.invalid');assert.equal(env.calls[1].r.headers.get('cookie'),'sw_session=fixture');
   if(mode==='healthy'){assert.notEqual(r,original);assert.equal(r.headers.get('etag'),null);assert.equal(r.headers.get('x-retained'),'yes');assert.equal(r.headers.get('cache-control'),'no-store');assert.ok((await r.text()).includes(ID));}else{assert.equal(r,original);assert.equal(await r.text(),body);}
  }
  for(const path of ['/games/multihot40_native',THUMB])for(const method of ['GET','HEAD']){const env={calls:[]},r=await worker.fetch(new Request('https://player.invalid'+path+'?url=https://evil.invalid',{method,headers:{cookie:'private',authorization:'private'}}),env,{});assert.equal(r.status,302);assert.equal(r.headers.get('location'),path===THUMB?THUMB_URL:'/games/'+ID);assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.equal(env.calls.length,0);assert.equal(await r.text(),'');}
  for(const path of ['/api/slots/spin','/games/multihot40_native',THUMB]){const env={calls:[]},r=await worker.fetch(new Request('https://player.invalid'+path,{method:'POST',body:'unchanged'}),env,{});assert.equal(r.status,207);assert.equal(env.calls.length,1);}
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('publish package includes its required adapter and refuses combined code beyond3912 bytes',async()=>{
 const {buildM40PlayerModules}=await import('../ssg72/multi-hot-40/scripts/build-player-integration.mjs');
 const p=await buildM40PlayerModules();assert.equal(p.combinedBytes,Buffer.byteLength(Object.values(p.files).join('')));assert.ok(p.combinedBytes<=3912);assert.equal(p.modules.length,2);
 assert.ok(p.files[p.mainModule].includes('"./m40-catalogue-20261201.mjs"'));
 await assert.rejects(buildM40PlayerModules({previousModule:'./'+'a'.repeat(90)+'.mjs'}),/COMBINED_MAIN_BUDGET/);
 const proof=JSON.parse(await readFile(new URL('../ssg72/multi-hot-40/release/catalogue-thumbnail.json',import.meta.url),'utf8'));
 assert.equal(proof.url,THUMB_URL);assert.equal(proof.pageStatus,200);assert.equal(proof.status,200);assert.equal(proof.freshNetworkCapture,true);assert.equal(proof.imageGenerationUsed,false);assert.equal(proof.mime,'image/webp');assert.match(proof.sha256,/^[a-f0-9]{64}$/);
});
