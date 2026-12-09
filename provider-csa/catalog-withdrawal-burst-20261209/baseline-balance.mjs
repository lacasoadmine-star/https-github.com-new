// Keep the existing private callback handler, authorization and transaction
// journal. A signed balance callback needs a committed snapshot, not an
// exclusive lock on the shared house wallet. Money movements retain that lock.
import pg from '../server/node_modules/pg/lib/index.js';
import {AsyncLocalStorage} from 'node:async_hooks';
import {readBody,verifySignature,validateMessage} from '../server/contract.mjs';
const scope=new AsyncLocalStorage(),patched=Symbol.for('superwin.csa.balance-snapshot.v1');
const lockSql='SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE';
function installDriverAdapter(){
 if(pg.Client.prototype[patched])return;
 const query=pg.Client.prototype.query,connect=pg.Pool.prototype.connect;
 let observed=false;
 const note=()=>{if(!observed){observed=true;try{console.info(JSON.stringify({event:'csa_balance_snapshot_observed',originalCallbackRetained:true,financialLockChanged:false}));}catch{}}};
 pg.Client.prototype.query=function(statement,...args){
  if(scope.getStore()){
   if(statement===lockSql){statement=lockSql.slice(0,-' FOR UPDATE'.length);note();}
   else if(statement&&typeof statement==='object'&&statement.text===lockSql){statement={...statement,text:lockSql.slice(0,-' FOR UPDATE'.length)};note();}
  }
  return query.call(this,statement,...args);
 };
 pg.Pool.prototype.connect=function(...args){
  const current=scope.getStore();
  if(current&&this!==current.pool&&this.options.connectionString===current.connectionString)return connect.apply(current.pool,args);
  return connect.apply(this,args);
 };
 Object.defineProperty(pg.Client.prototype,patched,{value:true});
}
export function withBalanceSnapshots(previous,{pool,env=process.env,now=Date.now,diagnose}={}){
 if(!previous?.fetch||!pool?.connect||!env.DATABASE_URL)throw Error('BALANCE_SNAPSHOT_CONFIGURATION');
 installDriverAdapter();
 return {...previous,async fetch(request,...context){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/api/csa/wallet'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return previous.fetch(request,...context);
  let message;
  try{
   const raw=await readBody(request.clone());
   if(verifySignature(request.headers,raw,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,now}))message=validateMessage(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));
  }catch{/* Original callback handler remains the authority for every refusal. */}
  if(message?.type!=='balance')return previous.fetch(request,...context);
  const response=await scope.run({pool,connectionString:env.DATABASE_URL},()=>previous.fetch(request,...context));
  if(diagnose)void diagnose(response,message).catch(()=>{});
  return response;
 }};
}
