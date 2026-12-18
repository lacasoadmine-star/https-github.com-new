import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const [before,after,file]=process.argv.slice(2);
const load=(d,n)=>import(pathToFileURL(resolve(d,n+'.mjs')));
const orig=await load(before,'directory'),next=await load(after,'directory');
const fixture=JSON.parse(readFileSync(file));
const url=key=>new URL('https://superwinn.net/api/csa/lobby?'+key);
const queries=['','filter=new','filter=featured','studio=smartsoft','category=slots','category=live','filter=favorites&ids=csa_58059,csa_47462','q=hot','q=JetX','type=blackjack','type=card','type=christmas','type=baccarat','type=roulette','type=poker','studio=unknown','q=nope'];
for(let i=0;i<fixture.games.length;i+=48)queries.push('offset='+i+'&filter=all');
for(const q of queries)assert.deepEqual(next.playableLobby(fixture,url(q)),orig.playableLobby(fixture,url(q)),q);
console.log('PASS catalogue parity',queries.length,'queries across',fixture.games.length,'archived game records');
for(const version of [orig,next]){
 const times=[];
 for(let i=0;i<15;i++){
  const snapshot={...fixture},start=performance.now();
  version.playableLobby(snapshot,url(''));
  times.push(performance.now()-start);
 }
 console.log(version===orig?'baseline':'candidate','median index+initial page ms',times.sort((a,b)=>a-b)[7].toFixed(2));
}
const {assets}=await load(after,'assets');
assert.doesNotMatch(assets['catalogue-first-page.mjs'].body,/AbortSignal.timeout/);
assert.doesNotMatch(assets['dashboard-catalogue.mjs'].body,/setTimeout\(\(\)=>controller\?\.abort/);
assert.match(assets['dashboard-catalogue.mjs'].body,/controller\?\.abort\(\)/);
const {walletBackend}=await load(after,'wallet-backend');
for(const name of ['wallet','play-session']){
 let seen=0;
 await walletBackend({CSA_WALLET_ORIGIN:'https://wallet.test'},'/api/csa/'+name,{method:'POST'},async(req,opt)=>{
  seen++;assert.equal(!!opt.signal,name==='wallet');return new Response(null,{status:204});
 });
 assert.equal(seen,1);
}
const {providerRequest}=await load(after,'api');
let posted=0,signal;
await assert.rejects(providerRequest({CSA_KEY_ID:'fixture',CSA_SECRET:'fixture'},'POST','/v1/sessions',{},{
 fetcher:async(url,o)=>{posted++;signal=o.signal;throw new Error('transport');}
}),/PROVIDER_CONNECTION_UNAVAILABLE/);
assert.equal(posted,1);assert.equal(signal,undefined);
console.log('PASS studio launch, catalogue and Play without application cutoffs, no POST replay, wallet deadline preserved');
