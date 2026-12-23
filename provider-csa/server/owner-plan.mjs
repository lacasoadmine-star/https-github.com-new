// Owner-only planning records, kept separate from gameplay, wallet and promotions.
import {createHash} from 'node:crypto';
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const event='owner_financial_plan_v1';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const moneyKeys=['betsMinor','profitTargetMinor','winTimeMinor','cashbackMinor','commissionMinor','operatingMinor'];
const fields=['period','rounds','winBps','lossBps','rtpBps','feeBps',...moneyKeys];
function integer(v,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)fail('INVALID_PLAN');return v;}
export function normalizeOwnerPlan(p){
 if(!p||Array.isArray(p)||typeof p!=='object'||Object.keys(p).length!==fields.length||fields.some(k=>!Object.hasOwn(p,k)))fail('INVALID_PLAN');
 if(!['daily','weekly','monthly'].includes(p.period))fail('INVALID_PLAN');
 const rounds=integer(p.rounds,1,1000000000),winBps=integer(p.winBps,0,10000),lossBps=integer(p.lossBps,0,10000);
 if(winBps+lossBps>10000)fail('INVALID_PLAN_DISTRIBUTION');
 const rtpBps=integer(p.rtpBps,0,100000),feeBps=integer(p.feeBps,0,10000);
 const amount={};
 for(const k of moneyKeys){if(typeof p[k]!=='string'||!/^\d{1,14}$/.test(p[k]))fail('INVALID_PLAN');amount[k]=String(BigInt(p[k]));}
 return {period:p.period,rounds,winBps,lossBps,rtpBps,feeBps,...amount};
}
export function calculateOwnerPlan(input){
 const p=normalizeOwnerPlan(input),b=BigInt(p.betsMinor),w=(b*BigInt(p.rtpBps)+5000n)/10000n,g=b-w;
 const fee=((g>0n?g:0n)*BigInt(p.feeBps)+5000n)/10000n;
 const costs=['winTimeMinor','cashbackMinor','commissionMinor','operatingMinor'].reduce((a,k)=>a+BigInt(p[k]),0n),profit=g-fee-costs;
 const counts=[p.winBps,p.lossBps,10000-p.winBps-p.lossBps].map(bps=>BigInt(p.rounds)*BigInt(bps));
 const allocated=counts.map(x=>x/10000n);
 // Largest remainder rounding makes the three predicted counts add exactly to total.
 let left=BigInt(p.rounds)-allocated.reduce((a,b)=>a+b,0n);
 for(const i of [0,1,2].sort((a,b)=>Number(counts[b]%10000n-counts[a]%10000n)))if(left>0n){allocated[i]++;left--;}
 return {winsMinor:String(w),ggrMinor:String(g),feeMinor:String(fee),costsMinor:String(costs),profitMinor:String(profit),
  roundsWin:Number(allocated[0]),roundsLoss:Number(allocated[1]),roundsOther:Number(allocated[2]),otherBps:10000-p.winBps-p.lossBps,
  forecastStatus:profit<0n?'RED_ALERT':profit<BigInt(p.profitTargetMinor)?'BELOW_TARGET':'ON_TARGET'};
}
const initial={revision:0,state:'not_configured',plan:null};
function stateOf(row){return row?{revision:Number(row.details.revision),state:row.details.state,plan:row.details.plan,updatedAt:row.created_at}:initial;}
function view(s){return{...s,currency:'ETB',mode:'forecast_only',projection:s.plan?calculateOwnerPlan(s.plan):null};}
export async function ownerPlanRequest(c,actor,method,body){
 if(actor?.role!=='owner'||actor.status!=='active'||actor.username!=='lacaso'||String(actor.public_id)!=='100002')fail('OWNER_ONLY',403);
 if(!['GET','POST'].includes(method))fail('METHOD_NOT_ALLOWED',405);
 if(method==='POST'){
  if(!body||Array.isArray(body)||typeof body!=='object'||!uuid.test(body.key||'')||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||!['save','start','pause','resume','stop'].includes(body.operation))fail('INVALID_PLAN_REQUEST');
  const allowed=body.operation==='save'?['key','expectedRevision','operation','plan']:['key','expectedRevision','operation'];
  if(Object.keys(body).length!==allowed.length||Object.keys(body).some(k=>!allowed.includes(k)))fail('INVALID_PLAN_REQUEST');
  const plan=body.operation==='save'?normalizeOwnerPlan(body.plan):null;
  const fingerprint=createHash('sha256').update(JSON.stringify({operation:body.operation,expectedRevision:body.expectedRevision,plan})).digest('hex');
  // Only concurrent planning edits share this key; never lock a wallet or round.
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['owner-plan:'+actor.id]);
  const prior=(await c.query("SELECT details,created_at FROM sw_rebuild.audit WHERE actor=$1 AND event=$2 AND details->>'key'=$3 ORDER BY id DESC LIMIT 1",[actor.id,event,body.key])).rows[0];
  if(prior){if(prior.details.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);return{ok:true,replayed:true,...view(stateOf(prior))};}
  const row=(await c.query('SELECT details,created_at FROM sw_rebuild.audit WHERE actor=$1 AND event=$2 ORDER BY id DESC LIMIT 1',[actor.id,event])).rows[0];
  const current=stateOf(row);
  if(current.revision!==body.expectedRevision)fail('PLAN_REVISION_CONFLICT',409);
  let next=current.state;
  if(body.operation==='save'){if(!current.plan)next='saved';}
  else{
   if(!current.plan)fail('PLAN_NOT_CONFIGURED',409);
   const allowedStates={start:['saved','stopped'],pause:['monitoring'],resume:['paused'],stop:['monitoring','paused']};
   if(!allowedStates[body.operation].includes(current.state))fail('INVALID_PLAN_TRANSITION',409);
   next={start:'monitoring',pause:'paused',resume:'monitoring',stop:'stopped'}[body.operation];
  }
  const details={revision:current.revision+1,state:next,plan:plan||current.plan,operation:body.operation,key:body.key,fingerprint,forecast_only:true,moves_wallet:false};
  const result=(await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,$2,$1,$3::jsonb) RETURNING created_at",[actor.id,event,JSON.stringify(details)])).rows[0];
  return{ok:true,replayed:false,...view(stateOf({details,created_at:result.created_at}))};
 }
 const rows=(await c.query('SELECT details,created_at FROM sw_rebuild.audit WHERE actor=$1 AND event=$2 ORDER BY id DESC LIMIT 20',[actor.id,event])).rows;
 return{...view(stateOf(rows[0])),history:rows.map(r=>({revision:Number(r.details.revision),state:r.details.state,operation:r.details.operation,plan:r.details.plan,updatedAt:r.created_at}))};
}
