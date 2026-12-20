// Offline validation for the transformed, trusted Worker modules. No network.
import assert from 'node:assert/strict';
import {WALLET_WAIT_MS} from '../server/wallet-window.mjs';
import {buildStudio,buildEdge,version} from './build.mjs';

const source=text=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
export async function verify(studio,edge){
 const next=buildStudio(studio),shell=buildEdge(edge);
 const diff=(a,b)=>Object.keys(b).filter(k=>b[k]!==a[k]).sort();
 assert.deepEqual(diff(studio,next),['assets.mjs','dashboard-patch.mjs','wallet-backend.mjs','wallet-delivery.mjs','worker.mjs']);
 assert.deepEqual(diff(edge,shell),['worker.mjs']);
 assert.throws(()=>buildStudio(next));
 assert.throws(()=>buildEdge(shell));
 const assets=data=>JSON.parse(data['assets.mjs'].slice('export const assets='.length,-2));
 const before=assets(studio),after=assets(next);
 assert.deepEqual(Object.keys(after).filter(k=>after[k].body!==before[k].body).sort(),
  ['catalogue-controls.mjs','catalogue-play.mjs','dashboard-catalogue.mjs','dashboard-live.mjs','dashboard-r3.mjs']);
 assert(after['dashboard-r3.mjs'].body.includes(version));
 const backend=next['wallet-backend.mjs'].replace('./server/route-contract.mjs',source(next['server/route-contract.mjs']));
 const {walletBackend,readCachedWinnerFeed}=await import(source(backend));
 const env={CSA_WALLET_ORIGIN:'https://wallet.invalid'};
 const timeout=AbortSignal.timeout;
 try{
  const observed=[];
  AbortSignal.timeout=ms=>{observed.push(ms);return new AbortController().signal;};
  const paths=['/api/csa/wallet','/api/csa/settlement-status','/api/wallet/balance','/api/wallet/status'];
  for(const name of ['wallet','official'])for(const action of ['debit','credit','cancel','rollback']){
   paths.push('/api/'+name+'/callback/'+action);
  }
  for(const path of [...paths,'/health','/api/csa/play-session']){
   await walletBackend(env,path,{},async request=>assert.equal(request.url,env.CSA_WALLET_ORIGIN+path));
  }
  assert.deepEqual(observed,[...paths.map(()=>WALLET_WAIT_MS),4000,7500]);
 }finally{AbortSignal.timeout=timeout;}
 let t=Date.parse('2026-12-20T20:59:58.500Z'),n=0;
 const ctx={waitUntil(){}},now=()=>t;
 const read=async(env,period)=>{
  n++;
  const stamp=new Date(t).toISOString();
  return Response.json({currency:'ETB',period,updated_at:stamp,
   winners:[{player:'12****789',game_id:'sample',amount_minor:100000+n,played_at:stamp}]});
 };
 const daily=()=>readCachedWinnerFeed(env,'day',{read,ctx,now});
 const monthly=()=>readCachedWinnerFeed(env,'month',{read,ctx,now});
 assert.equal((await daily()).winners[0].amount_minor,100001);
 await monthly();t+=999;await daily();assert.equal(n,2);
 t++;const batch=await Promise.all(Array.from({length:40},daily));
 assert(batch.every(d=>d.winners[0].amount_minor===100003));
 t+=500;await daily();await monthly();assert.equal(n,4);
}
