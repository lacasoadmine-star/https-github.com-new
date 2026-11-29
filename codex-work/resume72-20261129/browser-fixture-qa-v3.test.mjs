import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
import {createFixtureTransportV3,runBrowserFixtureV3} from './browser-fixture-qa-v3.mjs';
import {browserFixtureScriptV3} from './prepare-browser-fixtures-v3.mjs';
import {mapHabeshaCandidateResource} from './prepare-habesha-candidate-v3.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(){
 const release='zplay-native-machines-20261129-habesha-r1',sharedRelease='zplay-native-shared-20261129-r1',gameId='habesha_fortune_5_native';
 const bytes=Buffer.from('export const exactBytes="é";\n'),html=Buffer.from('<!doctype html><body>fixture</body>');
 const pin=body=>({size:body.length,sha256:digest(body),type:'application/javascript'});
 const model={id:gameId,betLevels:['0.05'],mathVersion:'fixture-v1',engineVersion:'fixture-engine',mathSha256:'a'.repeat(64)};
 const round={gameId,bet:'0.05',mathVersion:model.mathVersion,engineVersion:model.engineVersion,mathSha256:model.mathSha256,qaSimulated:true,finalWin:'0.10',freeSpinsRemaining:0};
 return {bytes,html,data:{schema:3,name:'habesha',gameId,origin:'https://habesha-resume72-qa.invalid',productionOrigin:'https://superwin-player.apdiy61.workers.dev',
  canonicalPath:'/games/'+gameId,release,sharedRelease,presencePath:'/player-v236/presence.63ed199a80b6c700.mjs',productionTransactions:0,
  resources:{['/'+release+'/controller.mjs']:pin(bytes)},document:{...pin(html),type:'text/html'},probeBet:'0.05',model,state:{gameId},
  rounds:{win:round,loss:{...round,finalWin:'0.00'}},session:{authenticated:true,sessionId:'e'.repeat(64),currency:'ETB',balance:'1000.00'}}};
}
function harness({responseBytes,responseStatus=200,responseRelease,declaredSize,returnedSha,contentEncoding,fixtureData=fixture()}={}){
 const {data,bytes,html}=fixtureData,page={},mediaPage={},reads=[],continued=[],calls=[];
 const sandbox=vm.createContext({location:{origin:data.productionOrigin},crypto:webcrypto,AbortController,Uint8Array,setTimeout,clearTimeout,btoa,
  fetch:async(url,options)=>{
   reads.push({url,options});const body=responseBytes??(url===data.canonicalPath?html:bytes);
   const headers={'x-zplay-release':responseRelease??(url===data.canonicalPath?data.release:url.split('/')[1])};
   if(declaredSize!==undefined)headers['content-length']=String(declaredSize);
   if(contentEncoding)headers['content-encoding']=contentEncoding;
   return new Response(body,{status:responseStatus,headers});
  }});
 mediaPage.evaluate=async(fn,arg)=>{
  calls.push(arg);const value=await vm.runInContext('('+fn.toString()+')',sandbox)(arg);
  if(returnedSha)value.sha256=returnedSha;return value;
 };
 let handler;
 const context={route:async(pattern,fn)=>{assert.equal(pattern,'**/*');handler=fn;}};
 const transport=createFixtureTransportV3(data,{context,page,mediaPage});
 function route({url=data.origin+data.canonicalPath,method='GET',owner=page,body,headers={}}={}){
  const output={};const request={url:()=>url,method:()=>method,frame:()=>({page:()=>owner}),postDataJSON:()=>body,headers:()=>headers};
  return {output,request:()=>request,abort:async()=>{output.action='abort';},continue:async()=>{continued.push({url,method});output.action='continue';},
   fulfill:async value=>{output.action='fulfill';Object.assign(output,value);}};
 }
 return {data,bytes,html,page,mediaPage,transport,route,reads,continued,calls,handler:()=>handler};
}

test('compact self-contained payload uses no request-context transport or embedded game source',()=>{
 const {data}=fixture(),script=browserFixtureScriptV3(data);
 assert.equal(typeof vm.runInNewContext('('+script+')'),'function');
 assert(script.includes('mediaPage.evaluate'));
 assert(!/context\.request|request\.get\(/.test(script));
 assert(!Object.values(data.resources).some(pin=>'body'in pin||'url'in pin));
 assert(Buffer.byteLength(script)<200000);
 assert.equal(typeof runBrowserFixtureV3,'function');
});

function candidateFixture(){
 const f=fixture(),data=f.data,sourceRelease=data.release;data.release='zplay-native-machines-20261129-habesha-r2';
 const previous=data.resources['/'+sourceRelease+'/controller.mjs'];
 const controllerPath='/'+data.release+'/controller.mjs',changedPath='/'+data.release+'/candidate-presentation.mjs',pngPath='/'+data.release+'/new-win.png';
 const changed=Buffer.from('export const candidate="same manifest bytes é";\n');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jz1kAAAAASUVORK5CYII=','base64');
 data.resources={
  [controllerPath]:{...previous,sourcePath:'/'+sourceRelease+'/controller.mjs'},
  [changedPath]:{size:changed.length,sha256:digest(changed),type:'application/javascript; charset=utf-8'},
  [pngPath]:{size:png.length,sha256:digest(png),type:'image/png'},
 };
 const manifestPin={release:data.release,size:100,sha256:'c'.repeat(64)};data.manifestPins=[manifestPin];
 data.candidate={schema:'zplay/habesha-candidate/v1',sourceRelease,manifestPin,inlineBodies:{
  [data.canonicalPath]:{encoding:'utf8',body:f.html.toString('utf8')},
  [changedPath]:{encoding:'utf8',body:changed.toString('utf8')},[pngPath]:{encoding:'base64',body:png.toString('base64')},
 }};
 return{...f,controllerPath,changedPath,pngPath,changed,png};
}

test('candidate inline HTML, exact UTF-8 source and PNG bytes verify before fulfillment without public reads',async()=>{
 const f=candidateFixture(),h=harness({fixtureData:f});
 for(const [resourcePath,bytes]of [[f.data.canonicalPath,f.html],[f.changedPath,f.changed],[f.pngPath,f.png]]){
  const r=h.route({url:h.data.origin+resourcePath});await h.transport.routeRequest(r);
  assert.equal(r.output.action,'fulfill');assert.deepEqual(r.output.body,bytes);
  assert.deepEqual(await h.transport.readResource(resourcePath),bytes);
 }
 assert.equal(h.transport.inlineReads.length,3);assert.equal(h.reads.length,0);assert.equal(h.transport.publicReads.length,0);
 await assert.rejects(h.transport.readPublic(f.changedPath),/PUBLIC_ASSET_IS_INLINE/);
 const script=browserFixtureScriptV3(h.data);assert.equal(typeof vm.runInNewContext('('+script+')'),'function');assert(Buffer.byteLength(script)<512*1024);
});

test('candidate mapping fetches only the identical named R1 file and verifies the candidate size/hash',async()=>{
 const f=candidateFixture(),h=harness({fixtureData:f});
 assert.deepEqual(await h.transport.readResource(f.controllerPath),f.bytes);
 assert.equal(h.reads.length,1);assert.equal(h.reads[0].url,'/'+f.data.candidate.sourceRelease+'/controller.mjs');
 assert.equal(h.reads[0].options.method,'GET');assert.equal(h.reads[0].options.credentials,'omit');
 assert.equal(h.transport.publicReads[0].path,f.controllerPath);assert.equal(h.transport.publicReads[0].sourcePath,h.reads[0].url);
 const corrupt=harness({fixtureData:candidateFixture(),responseBytes:Buffer.alloc(f.bytes.length,120)});
 await assert.rejects(corrupt.transport.readResource(f.controllerPath),/PUBLIC_HASH/);assert.equal(corrupt.transport.publicReads.length,0);
});

test('candidate inline size, hash and canonical encoding mismatches fail closed before serving bytes',async()=>{
 for(const mutate of [
  f=>{f.data.candidate.inlineBodies[f.changedPath].body+='extra';},
  f=>{f.data.candidate.inlineBodies[f.changedPath].body=f.data.candidate.inlineBodies[f.changedPath].body.replace('candidate','Candidate');},
  f=>{f.data.candidate.inlineBodies[f.pngPath].body+='\n';},
 ]){
  const f=candidateFixture();mutate(f);const h=harness({fixtureData:f});
  const target=f.data.candidate.inlineBodies[f.pngPath].body.endsWith('\n')?f.pngPath:f.changedPath;
  const r=h.route({url:h.data.origin+target});await h.transport.routeRequest(r);
  assert.equal(r.output.action,'abort');assert.equal(h.transport.inlineReads.length,0);assert.equal(h.reads.length,0);
  assert.match(h.transport.failures[0].error,/INLINE_(SIZE|HASH|ENCODING)/);
 }
});

test('candidate mode rejects off-origin, unpinned, ambiguous or incorrectly scoped body/source mappings',()=>{
 for(const mutate of [
  f=>{f.data.resources[f.controllerPath].sourcePath=f.data.productionOrigin+'/'+f.data.candidate.sourceRelease+'/controller.mjs';},
  f=>{f.data.resources[f.controllerPath].sourcePath='//example.com/controller.mjs';},
  f=>{f.data.resources[f.controllerPath].sourcePath='/'+f.data.release+'/controller.mjs';},
  f=>{f.data.resources[f.controllerPath].sourcePath='/'+f.data.candidate.sourceRelease+'/different.mjs';},
  f=>{f.data.resources[f.controllerPath].sourcePath+='?token=bad';},
  f=>{delete f.data.resources[f.controllerPath].sourcePath;},
  f=>{f.data.resources[f.changedPath].sourcePath='/'+f.data.candidate.sourceRelease+'/candidate-presentation.mjs';},
  f=>{delete f.data.candidate.inlineBodies[f.data.canonicalPath];},
  f=>{f.data.candidate.inlineBodies['/unlisted.js']={encoding:'utf8',body:'unverified'};},
  f=>{f.data.candidate.sourceRelease='old-build';},
  f=>{f.data.candidate.manifestPin={...f.data.candidate.manifestPin,sha256:'d'.repeat(64)};},
  f=>{f.data.candidate.inlineBodies[f.pngPath].encoding='utf8';},
 ]){const f=candidateFixture();mutate(f);assert.throws(()=>createFixtureTransportV3(f.data,{}));}
 const plain=fixture();plain.data.resources[Object.keys(plain.data.resources)[0]].sourcePath='/somewhere';
 assert.throws(()=>createFixtureTransportV3(plain.data,{}),/SOURCE_MAPPING_REQUIRES_CANDIDATE/);
});

test('candidate media page blocks unpublished R2 paths, canonical HTML and every production mutation',async()=>{
 const f=candidateFixture(),h=harness({fixtureData:f});
 for(const target of [f.controllerPath,f.changedPath,f.pngPath,f.data.canonicalPath]){
  const r=h.route({url:h.data.productionOrigin+target,owner:h.mediaPage});await h.transport.routeRequest(r);assert.equal(r.output.action,'abort');
 }
 const allowed='/'+h.data.candidate.sourceRelease+'/controller.mjs';
 const get=h.route({url:h.data.productionOrigin+allowed,owner:h.mediaPage});await h.transport.routeRequest(get);assert.equal(get.output.action,'continue');
 for(const method of ['POST','PUT','PATCH','DELETE'])for(const owner of [h.page,h.mediaPage]){
  const r=h.route({url:h.data.productionOrigin+allowed,method,owner});await h.transport.routeRequest(r);assert.equal(r.output.action,'abort');
 }
 assert.equal(h.continued.length,1);assert.equal(h.reads.length,0);
});

test('offline candidate mapping checks every body against the new manifest and only reuses identical R1 pins',()=>{
 const f=candidateFixture(),pin=f.data.resources[f.changedPath];
 const same=mapHabeshaCandidateResource({filename:'candidate-presentation.mjs',pin,bytes:f.changed,livePin:pin});
 assert.equal(same.inline,null);assert.equal(same.pin.sourcePath,'/'+f.data.candidate.sourceRelease+'/candidate-presentation.mjs');
 const changed=mapHabeshaCandidateResource({filename:'candidate-presentation.mjs',pin,bytes:f.changed,livePin:{...pin,sha256:'f'.repeat(64)}});
 assert.equal(changed.inline.encoding,'utf8');assert.equal(changed.inline.body,f.changed.toString('utf8'));assert.equal(changed.pin.sourcePath,undefined);
 const png=mapHabeshaCandidateResource({filename:'new-win.png',pin:f.data.resources[f.pngPath],bytes:f.png});
 assert.equal(png.inline.encoding,'base64');assert.deepEqual(Buffer.from(png.inline.body,'base64'),f.png);
 for(const bytes of [Buffer.from('wrong size'),Buffer.alloc(f.changed.length,120)])assert.throws(()=>mapHabeshaCandidateResource({filename:'candidate-presentation.mjs',pin,bytes}),/CANDIDATE_ASSET_BYTES/);
 for(const filename of ['../escape.mjs','/absolute.mjs','a//b.mjs','a/./b.mjs','file.mjs?x','https://example.com/file'])
  assert.throws(()=>mapHabeshaCandidateResource({filename,pin,bytes:f.changed}),/CANDIDATE_ASSET_NAME/);
 assert.throws(()=>mapHabeshaCandidateResource({filename:'controller-core.mjs',pin,bytes:f.changed,scope:'shared'}),/CANDIDATE_SHARED_CHANGED/);
});

test('payload rejects real fixture origins, arbitrary releases and source-body substitutions',()=>{
 for(const mutate of [data=>{data.origin=data.productionOrigin;},data=>{data.release='old-build';},
  data=>{data.resources[Object.keys(data.resources)[0]].body='unverified source';},
  data=>{data.document.sha256='wrong';},data=>{data.rounds.win.mathSha256='b'.repeat(64);}]){
  const {data}=fixture();mutate(data);assert.throws(()=>createFixtureTransportV3(data,{}));
 }
});

test('exact public UTF-8 bytes are checked in the live-page fetch and reused once',async()=>{
 const h=harness(),path=Object.keys(h.data.resources)[0];
 const [first,second]=await Promise.all([h.transport.readPublic(path),h.transport.readPublic(path)]);
 assert.deepEqual(first,h.bytes);assert.equal(first,second);assert.equal(h.reads.length,1);
 assert.equal(h.reads[0].options.credentials,'omit');assert.equal(h.reads[0].options.redirect,'error');
 assert.equal(h.transport.publicReads[0].sha256,digest(h.bytes));
});

test('wrong status, release, declared size, actual size, hash and transfer pin fail closed',async()=>{
 const cases=[{responseStatus:404},{responseRelease:'stale-release'},{declaredSize:1},{responseBytes:Buffer.from('short')},
  {responseBytes:Buffer.from('x'.repeat(fixture().bytes.length))},{returnedSha:'b'.repeat(64)}];
 for(const options of cases){const h=harness(options);await assert.rejects(h.transport.readPublic(Object.keys(h.data.resources)[0]));assert.equal(h.transport.publicReads.length,0);}
});

test('compressed wire length does not replace the exact decoded size/hash checks',async()=>{
 const h=harness({declaredSize:7,contentEncoding:'gzip'}),path=Object.keys(h.data.resources)[0];
 assert.deepEqual(await h.transport.readPublic(path),h.bytes);
 const wrong=harness({declaredSize:7,contentEncoding:'gzip',responseBytes:Buffer.from('wrong decoded bytes')});
 await assert.rejects(wrong.transport.readPublic(path),/PUBLIC_SIZE/);
});

test('readPublic never fetches unpinned paths, API mutations or a guessed old prefix',async()=>{
 const h=harness();for(const path of ['/api/slots/spin','/unlisted.png','/zplay-native-machines-20261119-habesha-r7/controller.mjs'])await assert.rejects(h.transport.readPublic(path));
 assert.equal(h.reads.length,0);
});

test('every production non-GET and off-origin request aborts, including from the media page',async()=>{
 const h=harness();await h.transport.initialize();
 for(const owner of [h.page,h.mediaPage,{}])for(const method of ['POST','PUT','PATCH','DELETE']){
  const r=h.route({url:h.data.productionOrigin+'/api/slots/spin',method,owner});await h.handler()(r);assert.equal(r.output.action,'abort');
 }
 const external=h.route({url:'https://example.com/asset',owner:h.mediaPage});await h.handler()(external);assert.equal(external.output.action,'abort');
 assert.equal(h.continued.length,0);assert.equal(h.reads.length,0);
});

test('only pinned public GETs and one JSON origin bootstrap may continue',async()=>{
 const h=harness();
 for(const path of [h.data.canonicalPath,Object.keys(h.data.resources)[0],'/api/slots/games']){
  const r=h.route({url:h.data.productionOrigin+path,owner:h.mediaPage});await h.transport.routeRequest(r);assert.equal(r.output.action,'continue');
 }
 for(const path of ['/api/machine-session','/api/slots/balance','/','/unlisted.png','/api/slots/games?token=bad']){
  const r=h.route({url:h.data.productionOrigin+path,owner:h.mediaPage});await h.transport.routeRequest(r);assert.equal(r.output.action,'abort');
 }
 assert.equal(h.continued.length,3);
});

test('canonical HTML is fetched exactly; presence alone is a local no-op',async()=>{
 const h=harness(),html=h.route();await h.transport.routeRequest(html);
 assert.deepEqual(html.output.body,h.html);assert.match(html.output.headers['content-security-policy'],/connect-src 'self'/);
 const presence=h.route({url:h.data.origin+h.data.presencePath});await h.transport.routeRequest(presence);
 assert.match(presence.output.body,/export \{\}/);assert.equal(h.reads.length,1);
 const unknown=h.route({url:h.data.origin+'/unknown.js'});await h.transport.routeRequest(unknown);assert.equal(unknown.output.action,'abort');
});

test('rejected and held fixture rounds match the published mathVersion-only request contract',async()=>{
 const h=harness(),body={gameId:h.data.gameId,bet:'0.05',roundToken:'11111111-2222-4333-8444-555555555555',mathVersion:h.data.model.mathVersion};
 const headers={'x-zplay-machine-session':h.data.session.sessionId};
 const rejected=h.route({url:h.data.origin+'/api/slots/spin',method:'POST',body,headers});await h.transport.routeRequest(rejected);
 assert.equal(rejected.output.status,503);assert.equal(h.transport.balance(),'1000.00');assert.equal(h.transport.rounds.length,0);
 h.transport.control.nextRound='hold-win';
 const held=h.route({url:h.data.origin+'/api/slots/spin',method:'POST',body:{...body,roundToken:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'},headers});
 const pending=h.transport.routeRequest(held);await Promise.resolve();assert(h.transport.control.heldRound);
 assert.equal(held.output.action,undefined);assert.equal(h.transport.balance(),'1000.00');
 h.transport.releaseRound();await pending;
 assert.equal(held.output.status,200);const receipt=JSON.parse(held.output.body);assert.equal(receipt.balanceAfter,'1000.05');
 assert.equal(receipt.netChange,'0.05');assert.equal(h.transport.rounds.length,1);assert.equal(h.transport.posts.length,2);
 assert.equal(h.continued.length,0);assert.equal(h.reads.length,0);
});

test('stale balance remains the captured value when released after another fixture settlement',async()=>{
 const h=harness();h.transport.control.holdNextBalance=true;
 const balance=h.route({url:h.data.origin+'/api/slots/balance'}),pending=h.transport.routeRequest(balance);await Promise.resolve();assert(h.transport.control.heldBalance);
 h.transport.control.nextRound='hold-win';
 const spin=h.route({url:h.data.origin+'/api/slots/spin',method:'POST',headers:{'x-zplay-machine-session':h.data.session.sessionId},body:{gameId:h.data.gameId,bet:'0.05',roundToken:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',mathVersion:h.data.model.mathVersion}});
 const settling=h.transport.routeRequest(spin);await Promise.resolve();h.transport.releaseRound();await settling;
 assert.equal(h.transport.balance(),'1000.05');h.transport.releaseBalance();await pending;
 assert.equal(JSON.parse(balance.output.body).balance,'1000.00');assert.equal(h.transport.balance(),'1000.05');
});

test('closing a fixture aborts held responses without a later synthetic settlement',async()=>{
 const h=harness();h.transport.control.nextRound='hold-win';
 const spin=h.route({url:h.data.origin+'/api/slots/spin',method:'POST',headers:{'x-zplay-machine-session':h.data.session.sessionId},body:{gameId:h.data.gameId,bet:'0.05',roundToken:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',mathVersion:h.data.model.mathVersion}});
 const pending=h.transport.routeRequest(spin);await Promise.resolve();h.transport.close();await pending;
 assert.equal(spin.output.action,'abort');assert.equal(h.transport.rounds.length,0);assert.equal(h.transport.balance(),'1000.00');
 await assert.rejects(h.transport.readPublic(Object.keys(h.data.resources)[0]),/FIXTURE_CLOSED/);
});
