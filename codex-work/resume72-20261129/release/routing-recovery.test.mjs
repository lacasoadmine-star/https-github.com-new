// Portable routing fixtures: exact production handlers and patched entry sources,
// synthetic immutable bytes only. No scratch release, network or account needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installDedicatedReleases} from '../../native72-20261119/changes/dedicated-resume/deployment/handler.mjs';
import {installNextPair} from './next-pair-handler.mjs';
import {createProductionHandler,installProductionGame} from '../../native72-20261119/changes/dedicated-resume/tests/fixtures/native72habesha3-routes.mjs';
import {installMultiHot40Release as installR3} from '../../native72-20261119/changes/multihot40-live-r2/player-release-route.mjs';
import {installMultiHot40Release as installR4} from '../../native72-20261119/changes/multihot40-live-r2/player-release-route-r4.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const encode = value => new TextEncoder().encode(value);
const presencePath = '/player-v236/presence.63ed199a80b6c700.mjs';
const jsType = 'application/javascript; charset=utf-8';
const sourceFiles = {
  'native72mh40r3/entry.mjs': new URL('../../native72-20261119/changes/multihot40-live-r2/entry-r3.mjs', import.meta.url),
  'native72mh40r4/entry.mjs': new URL('../../native72-20261119/changes/multihot40-live-r2/entry-r4.mjs', import.meta.url),
  'native72deluxefix20261121/entry.mjs': new URL('./deluxe-legacy-entry.mjs', import.meta.url),
};

function pin(manifest) {
  const inlineManifest = JSON.stringify(manifest), manifestSha256 = hash(inlineManifest);
  return {release: manifest.release, ...(manifest.gameId ? {gameId: manifest.gameId} : {}),
    inlineManifest, manifestSha256, manifestSize: Buffer.byteLength(inlineManifest),
    manifestKey: 'native72/manifests/' + manifestSha256};
}

async function fixture({alterDedicated,alterPair,sourceMode} = {}) {
  const values = new Map(), reads = [], calls = [], tasks = [], sources = new Map();
  const asset = (release, text) => {
    const bytes = encode(text), sha256 = hash(bytes), kvKey = 'native72/' + release + '/' + sha256;
    values.set(kvKey, bytes); return {sha256, size: bytes.length, kvKey, type: jsType};
  };
  const dedicated = (release,gameId) => pin({release, ...(gameId ? {gameId,
    htmlTemplate: '<!doctype html><html><body data-machine="{{GAME}}" data-game="{{PRESENTATION_GAME}}">'
      + '<script type="module" src="/' + release + '/controller.mjs"></script></body></html>'} : {}),
    assets: {[gameId ? 'controller.mjs' : 'wallet.mjs']: asset(release, 'export const release=' + JSON.stringify(release) + ';')}});
  const dedicatedPins = {presencePath,
    shared: dedicated('zplay-native-shared-20261129-r1'),
    games: [dedicated('zplay-native-machines-20261129-habesha-r1','habesha_fortune_5_native'),
      dedicated('zplay-native-machines-20261129-mh5deluxe-r1','multi_hot_5_deluxe_native')],
    retained: {shared: dedicated('zplay-native-shared-20261119-r1'),
      games: [dedicated('zplay-native-machines-20261119-habesha-r8','habesha_fortune_5_native'),
        dedicated('zplay-native-machines-20261119-mh5deluxe-r2','multi_hot_5_deluxe_native')]}};
  const pair = (gameId,release,route) => {
    const original = '<!doctype html><html><body data-existing="' + gameId + '">Retained authenticated bootstrap</body></html>';
    sources.set(route,original);
    const htmlTemplate = original.replace('</body>','<script type="module" src="/' + release + '/controller.mjs"></script></body>');
    return pin({schema:1,gameId,release,route,sourceHtml:{size:Buffer.byteLength(original),sha256:hash(original)},
      htmlTemplate,htmlSize:Buffer.byteLength(htmlTemplate),htmlSha256:hash(htmlTemplate),
      assets:{'controller.mjs':asset(release,'export const release='+JSON.stringify(release)+';')}});
  };
  const pairPins = {games:[pair('fresh_multihot10','zplay-mh10-20261129-r1','/zplay74/multi-hot-10/'),
    pair('fresh_safarisimba','zplay-safari-20261129-r1','/new74/037-safari-simba/')],
  retainedGames:[pair('fresh_multihot10','zplay-mh10-20261119-r2','/zplay74/multi-hot-10/'),
    pair('fresh_safarisimba','zplay-safari-20261119-r2','/new74/037-safari-simba/')]};
  alterDedicated?.(dedicatedPins); alterPair?.(pairPins,pair);
  const base = {marker:'original-player',fetch(request,env,ctx){
    calls.push({request,env,ctx,owner:this});
    const path = new URL(request.url).pathname;
    if(sources.has(path)){
      const original = sources.get(path);
      if(sourceMode==='redirect')return new Response(null,{status:302,headers:{Location:'/login','Cache-Control':'no-store'}});
      if(sourceMode==='unauthenticated')return new Response('Sign in',{status:401,headers:{'Content-Type':'text/plain'}});
      const body = sourceMode==='changed' ? original+'<!-- newer source -->' : original;
      return new Response(body,{status:200,headers:{'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':"default-src 'self'",'Set-Cookie':'fixture=retained; HttpOnly',
        'ETag':'"old-html"','Cache-Control':'private','X-Retained':'yes'}});
    }
    return new Response('retained:'+path,{status:202,headers:{'X-Retained':'yes'}});
  },scheduled(event){return {owner:this,event};}};
  const env = {PORTAL:'player',SSG_OFFICIAL_REFERENCES:{async get(key){reads.push(key);const bytes=values.get(key);return bytes?.slice().buffer??null;}}};
  const ctx = {waitUntil(promise){tasks.push(promise);}};
  const dedicatedWorker = installDedicatedReleases(base,{...dedicatedPins,createProductionHandler});
  const nextPairWorker = installNextPair(dedicatedWorker,pairPins);
  // Link the actual changed entry sources. An old bypass import, missing import
  // or cycle in this segment fails module linkage or the route assertions.
  const context = vm.createContext({URL,Response,Request,Headers,crypto,TextEncoder,ArrayBuffer,Uint8Array});
  const modules = new Map(),imports = [];
  class LocalDemoWallet{} class NativeGameResources{}
  const retainedRelease='zplay-native-machines-20261119-mh5deluxe-r1';
  const legacyAsset=asset('zplay-native-machines-20261121-mh5deluxe-r1','export const legacyDeluxe=true;');
  const retainedAssets={'controller.mjs':legacyAsset,'mh5deluxe-renderer.mjs':{
    sha256:'73c5c1150c90f604576c53eff055e369a19dba52afe9d44384d0f4a203bdc195',size:10529,
    kvKey:'native72/'+retainedRelease+'/73c5c1150c90f604576c53eff055e369a19dba52afe9d44384d0f4a203bdc195'}};
  const retainedHTML='<html><head><link rel="stylesheet" href="/'+retainedRelease+'/style.css"></head><body>'
    +'<script type="module" src="/'+retainedRelease+'/controller.mjs"></script></body></html>';
  const stubs = {
    'native74nextpairr1/entry.mjs':{default:nextPairWorker,LocalDemoWallet,NativeGameResources},
    'native72mh40r3/player-release-route.mjs':{installMultiHot40Release:installR3},
    'native72mh40r4/player-release-route-r4.mjs':{installMultiHot40Release:installR4},
    'native72deluxe/routes.mjs':{createProductionHandler,installProductionGame},
    'native72deluxe/native-machine-assets.mjs':{assets:retainedAssets,htmlTemplate:retainedHTML},
  };
  async function load(name){
    if(modules.has(name))return modules.get(name);
    let module;
    if(stubs[name]){const exports=stubs[name];module=new vm.SyntheticModule(Object.keys(exports),function(){
      for(const [key,value]of Object.entries(exports))this.setExport(key,value);
    },{context,identifier:name});}
    else{
      if(!sourceFiles[name])throw Error('UNEXPECTED_ENTRY_IMPORT:'+name);
      module=new vm.SourceTextModule(await readFile(sourceFiles[name],'utf8'),{context,identifier:name});
    }
    modules.set(name,module);
    await module.link((specifier,parent)=>{
      const target=new URL(specifier,'https://modules.invalid/'+parent.identifier).pathname.slice(1);
      imports.push({from:parent.identifier,to:target});return load(target);
    });return module;
  }
  const top=await load('native72deluxefix20261121/entry.mjs');await top.evaluate();
  return {worker:top.namespace.default,namespace:top.namespace,LocalDemoWallet,NativeGameResources,
    env,ctx,base,calls,reads,tasks,values,sources,dedicatedPins,pairPins,imports,
    request:(path,options)=>new Request('https://fixture.invalid'+path,options)};
}

test('patched live entry segment opens all four canonical routes from their new individual releases',async()=>{
  const f=await fixture(),cases=[
    ['/games/habesha_fortune_5_native','zplay-native-machines-20261129-habesha-r1'],
    ['/games/multi_hot_5_deluxe_native','zplay-native-machines-20261129-mh5deluxe-r1'],
    ['/zplay74/multi-hot-10/','zplay-mh10-20261129-r1'],
    ['/new74/037-safari-simba/','zplay-safari-20261129-r1'],
  ];
  for(const [path,release]of cases)for(const method of ['GET','HEAD']){
    const response=await f.worker.fetch(f.request(path,{method}),f.env,f.ctx);
    assert.equal(response.status,200);assert.equal(response.headers.get('X-Zplay-Release'),release);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    const text=await response.text();if(method==='HEAD')assert.equal(text,'');else assert.ok(text.includes('/'+release+'/'));
  }
  assert.equal(f.namespace.LocalDemoWallet,f.LocalDemoWallet);assert.equal(f.namespace.NativeGameResources,f.NativeGameResources);
  assert.ok(f.imports.some(edge=>edge.from==='native72mh40r3/entry.mjs'&&edge.to==='native74nextpairr1/entry.mjs'));
  assert.equal(f.imports.some(edge=>edge.to==='native72habesha7/entry.mjs'),false,'MH40 cannot bypass the new routing segment');
  await Promise.all(f.tasks);
});

test('R2 owns canonical PLAY while both prior next-pair asset generations stay immutable',async()=>{
  const f=await fixture({alterPair(p,makePair){
    const previous=p.games;
    p.games=previous.map(item=>makePair(item.gameId,item.release.replace(/r1$/,'r2'),JSON.parse(item.inlineManifest).route));
    p.retainedGames=[...previous,...p.retainedGames];
  }});
  assert.equal(f.pairPins.retainedGames.length,4);
  for(const item of f.pairPins.games){
    const manifest=JSON.parse(item.inlineManifest);
    for(const method of ['GET','HEAD']){
      const response=await f.worker.fetch(f.request(manifest.route,{method}),f.env,f.ctx);
      assert.equal(response.status,200);assert.equal(response.headers.get('X-Zplay-Release'),item.release);
      assert.equal(await response.text(),method==='HEAD'?'':manifest.htmlTemplate);
    }
  }
  for(const item of f.pairPins.retainedGames){
    const manifest=JSON.parse(item.inlineManifest),asset=manifest.assets['controller.mjs'];
    const response=await f.worker.fetch(f.request('/'+item.release+'/controller.mjs'),f.env,f.ctx);
    assert.equal(response.status,200);assert.equal(hash(await response.text()),asset.sha256);
  }
  await Promise.all(f.tasks);
});

test('new and every retained immutable game/shared prefix continue to serve exact pinned bytes',async()=>{
  const f=await fixture();
  const pins=[f.dedicatedPins.shared,...f.dedicatedPins.games,f.dedicatedPins.retained.shared,
    ...f.dedicatedPins.retained.games,...f.pairPins.games,...f.pairPins.retainedGames];
  for(const item of pins){
    const manifest=JSON.parse(item.inlineManifest),name=Object.keys(manifest.assets)[0];
    const response=await f.worker.fetch(f.request('/'+item.release+'/'+name),f.env,f.ctx);
    assert.equal(response.status,200);assert.equal(response.headers.get('X-Zplay-Release'),item.release);
    assert.equal(hash(Buffer.from(await response.arrayBuffer())),manifest.assets[name].sha256);
    assert.equal(response.headers.get('ETag'),'"'+manifest.assets[name].sha256+'"');
  }
  const legacy=await f.worker.fetch(f.request('/zplay-native-machines-20261121-mh5deluxe-r1/controller.mjs'),f.env,f.ctx);
  assert.equal(legacy.status,200);assert.equal(await legacy.text(),'export const legacyDeluxe=true;');
  assert.equal(f.calls.length,0,'asset requests cannot fall through to an unrelated game');
});

test('financial APIs, protected games, non-player portals and POST bodies reach the original handler unchanged',async()=>{
  const f=await fixture();
  for(const path of ['/api/slots/spin','/api/slots/balance','/api/machine-session','/games/multi_hot_5_native','/games/foxy_hot_20_native']){
    const request=f.request(path,path.endsWith('/spin')?{method:'POST',headers:{'Content-Type':'application/json'},body:'{"fixture":true}'}:{});
    const response=await f.worker.fetch(request,f.env,f.ctx),call=f.calls.at(-1);
    assert.equal(response.status,202);assert.equal(call.request,request);assert.equal(call.env,f.env);assert.equal(call.ctx,f.ctx);assert.equal(call.owner,f.base);
    if(request.method==='POST')assert.equal(await call.request.text(),'{"fixture":true}');
  }
  const other={...f.env,PORTAL:'agent'},request=f.request('/games/habesha_fortune_5_native');
  assert.equal((await f.worker.fetch(request,other,f.ctx)).status,202);assert.equal(f.calls.at(-1).request,request);
  const post=f.request('/games/multi_hot_5_deluxe_native',{method:'POST',body:'untouched'});
  assert.equal((await f.worker.fetch(post,f.env,f.ctx)).status,202);assert.equal(f.calls.at(-1).request,post);
  assert.equal(f.reads.length,0,'delegated calls cannot read game KV');
});

for(const sourceMode of ['changed','redirect','unauthenticated'])test(sourceMode+' source HTML preserves the original body/status/auth headers',async()=>{
  const f=await fixture({sourceMode}),path='/zplay74/multi-hot-10/';
  for(const method of ['GET','HEAD']){
    const response=await f.worker.fetch(f.request(path,{method,headers:{'If-None-Match':'"cached"','Range':'bytes=0-10'}}),f.env,f.ctx);
    assert.equal(response.status,sourceMode==='redirect'?302:sourceMode==='unauthenticated'?401:200);
    assert.equal(response.headers.has('X-Zplay-Release'),false);
    const body=await response.text();if(method==='HEAD')assert.equal(body,'');
    else if(sourceMode==='changed')assert.equal(body,f.sources.get(path)+'<!-- newer source -->');
    else if(sourceMode==='unauthenticated')assert.equal(body,'Sign in');
    if(sourceMode==='redirect')assert.equal(response.headers.get('Location'),'/login');
    if(sourceMode==='changed')assert.equal(response.headers.get('Set-Cookie'),'fixture=retained; HttpOnly');
    assert.equal(f.calls.at(-1).request.headers.has('If-None-Match'),false);
    assert.equal(f.calls.at(-1).request.headers.has('Range'),false);
  }
  await Promise.all(f.tasks);
});

test('verified pair HTML retains CSP and cookies while removing stale entity headers',async()=>{
  const f=await fixture(),response=await f.worker.fetch(f.request('/new74/037-safari-simba/'),f.env,f.ctx);
  assert.equal(response.status,200);assert.equal(response.headers.get('Content-Security-Policy'),"default-src 'self'");
  assert.equal(response.headers.get('Set-Cookie'),'fixture=retained; HttpOnly');assert.equal(response.headers.has('ETag'),false);
  assert.equal(response.headers.get('X-Retained'),'yes');assert.equal(Buffer.byteLength(await response.text()),Number(response.headers.get('Content-Length')));
  await Promise.all(f.tasks);
});

test('invalid identities, duplicate prefixes and forged routes fail during installation',async()=>{
  await assert.rejects(fixture({alterPair(p){p.games[0].gameId='foxy_hot_20_native';}}),/INVALID_RELEASE_PIN/);
  await assert.rejects(fixture({alterPair(p){p.retainedGames[0]=p.games[0];}}),/DUPLICATE_GAME/);
  await assert.rejects(fixture({alterPair(p){const m=JSON.parse(p.games[0].inlineManifest);m.route='/api/slots/spin';p.games[0]=pin(m);}}),/INVALID_GAME_MANIFEST/);
  await assert.rejects(fixture({alterDedicated(p){p.games[0].gameId='multi_hot_5_native';const m=JSON.parse(p.games[0].inlineManifest);m.gameId='multi_hot_5_native';p.games[0]=pin(m);}}),/PROTECTED_GAME/);
});

test('corrupt manifest or asset pins return no-store failure instead of a stale/foreign game',async()=>{
  const f=await fixture({alterPair(p){p.games[0].manifestSha256='0'.repeat(64);p.games[0].manifestKey='native72/manifests/'+'0'.repeat(64);}});
  const failed=await f.worker.fetch(f.request('/zplay74/multi-hot-10/'),f.env,f.ctx);
  assert.equal(failed.status,503);assert.equal(failed.headers.get('Cache-Control'),'no-store');assert.equal(f.calls.length,0);
  const g=await fixture(),item=g.pairPins.games[0],manifest=JSON.parse(item.inlineManifest);
  g.values.set(manifest.assets['controller.mjs'].kvKey,encode('incorrect'));
  const corrupt=await g.worker.fetch(g.request('/'+item.release+'/controller.mjs'),g.env,g.ctx);
  assert.equal(corrupt.status,503);assert.equal(corrupt.headers.get('Cache-Control'),'no-store');assert.equal(g.calls.length,0);
});
