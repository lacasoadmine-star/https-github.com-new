import {providerRequest} from './daily-provider.mjs';

// Bounded, read-only incident review. No callback is replayed. Provider history
// lacks transaction IDs, so these are round comparisons, not payment decisions.
const first='2027-01-02 00:13:03',last='2027-01-02 00:21:05';
const key=(g,r)=>JSON.stringify([String(g),r]);
export function compareRounds(rows,local){
 const result={seen:0,reversed:0,unresolved:0,wins:0,freeWins:0,creditMatch:0,
  creditShort:0,creditOver:0,stakeMismatch:0,invalid:0};
 const seen=new Set();
 const byRound=new Map(local.map(r=>[key(r.game_id,r.round_id),r]));
 for(const r of rows){
  const id=key(r?.game_id,r?.round_id);
  if(!r||!r.round_id||!r.game_id||r.currency!=='ETB'||seen.has(id)||
    !Number.isSafeInteger(r.win)||!Number.isSafeInteger(r.bet)||r.win<0||r.bet<0||
    typeof r.rolled_back!=='boolean'){result.invalid++;continue;}
  seen.add(id);
  result.seen++;
  const receipt=byRound.get(id);
  if(r.rolled_back||receipt?.reversal){result.reversed++;continue;}
  if(!r.ended_at||r.confirmed===false||r.disputed===true||r.voided===true){
   result.unresolved++;continue;
  }
  if(BigInt(receipt?.stake||0)!==BigInt(r.bet))result.stakeMismatch++;
  if(r.win<=0)continue;
  result.wins++;
  if(r.bet===0)result.freeWins++;
  const delta=BigInt(receipt?.credit||0)-BigInt(r.win);
  result[delta===0n?'creditMatch':delta<0n?'creditShort':'creditOver']++;
 }
 return result;
}
const source=`SELECT player_id,game_id,round_id,
  coalesce(sum(amount_minor) FILTER(WHERE movement_type='debit' AND NOT rollback AND result_status='OK'),0) stake,
  coalesce(sum(amount_minor) FILTER(WHERE movement_type='credit' AND NOT rollback AND result_status='OK'),0) credit,
  bool_or(rollback AND result_status='OK') reversal
 FROM sw_csa.transactions WHERE account_id=$1 AND currency='ETB'
 AND created_at BETWEEN $2::timestamptz-interval '2 minutes' AND $3::timestamptz+interval '10 minutes'
 GROUP BY player_id,game_id,round_id LIMIT 30001`;
export async function reviewWindow(pool,env,{now=Date.now,read=providerRequest,log=x=>console.info(JSON.stringify(x))}={}){
 const age=now()-Date.parse(last.replace(' ','T')+'Z');
 if(age<600000||age>86400000)return;
 const summary={event:'sw_round_window',attempted:0,completed:0,skipped:0,errors:0};
 try{
  const {rows}=await pool.query(source,[env.CSA_KEY_ID,first+'+00',last+'+00']);
  if(rows.length>30000)throw Error();
  const users=new Map();
  for(const row of rows){
   if(!/^zplay_[a-f0-9]{48}$/.test(row.player_id))continue;
   if(!users.has(row.player_id))users.set(row.player_id,[]);
   users.get(row.player_id).push(row);
  }
  summary.candidates=users.size;
  let calls=0;
  for(const [id,local] of users){
   if(calls>=80||summary.errors>=3)break;
   summary.attempted++;
   try{
    const history=[];
    let total;
    for(let n=0;n<6&&calls<80;n++){
     if(calls++)await new Promise(done=>setTimeout(done,300));
     const path='/v1/players/'+id+'/rounds?currency=ETB&from='+encodeURIComponent(first)+
      '&to='+encodeURIComponent(last)+'&limit=500&offset='+history.length;
     const data=await read(env,'GET',path);
     if(data?.player_id!==id||!Number.isSafeInteger(data.total)||data.total<0||
       !Array.isArray(data.rounds)||data.rounds.length>500||
       total!==undefined&&total!==data.total||data.offset!=null&&data.offset!==history.length)throw Error();
     total=data.total;history.push(...data.rounds);
     if(history.length>=total||!data.rounds.length)break;
    }
    if(history.length!==total){summary.skipped++;continue;}
    const stats=compareRounds(history,local);
    for(const [k,v]of Object.entries(stats))summary[k]=(summary[k]||0)+v;
    summary.completed++;
   }catch(e){
    summary.errors++;
    if([401,403,429].includes(e?.status)){summary.status=e.status;break;}
   }
  }
 }catch{summary.deferred=true;}
 log(summary);
}

// Read-only diagnostics use the reporting pool. Never hold a financial
// connection while waiting for the provider and never emit a raw identifier.
export function inspectMissing(pool,env,{read=providerRequest,log=x=>console.info(JSON.stringify(x))}={}){
 let busy=false,next=0;
 return async m=>{
  if(busy||Date.now()<next)return;
  busy=true;next=Date.now()+5000;
  const summary={event:'sw_unlinked_review'};
  try{
   const {rows:[v]}=await pool.query(`SELECT
     EXISTS(SELECT 1 FROM sw_csa.players WHERE account_id=$1 AND player_id=$2 AND enabled AND currency='ETB') mapped,
     EXISTS(SELECT 1 FROM sw_csa.play_sessions WHERE account_id=$1 AND player_id=$2 AND game_id=$3
       AND currency='ETB' AND state='active' AND expires>$5) current_grant,
     count(*) FILTER(WHERE game_id=$3 AND movement_type='debit' AND NOT rollback AND result_status='OK')::int matched,
     count(*) FILTER(WHERE game_id=$3 AND movement_type='debit' AND result_status='INSUFFICIENT_FUNDS')::int refused,
     count(*) FILTER(WHERE rollback AND result_status='OK')::int reversed,
     count(*) FILTER(WHERE game_id<>$3)::int other_game
     FROM sw_csa.transactions WHERE account_id=$1 AND player_id=$2 AND currency='ETB' AND round_id=$4`,
     [env.CSA_KEY_ID,m.player_id,m.game_id,m.round_id,Date.now()]);
   Object.assign(summary,v);
   if(/^[a-zA-Z0-9_-]{1,128}$/.test(m.transaction_id)){
    await new Promise(done=>setTimeout(done,1800));
    const result=await read(env,'GET','/v1/transactions/'+m.transaction_id);
    const t=result?.transaction??result;
    summary.csa=['ok','refused','error','pending'].includes(t?.status)?t.status:'unknown';
    summary.exact=!!t&&t.transaction_id===m.transaction_id&&t.player_id===m.player_id&&
      t.type==='credit'&&t.currency==='ETB'&&String(t.game_id)===m.game_id&&t.round_id===m.round_id&&t.amount===m.amount;
    summary.fields=['transaction_id','player_id','type','round_id','game_id','currency','amount','status','created_at','rollback','reason']
     .filter(k=>t&&Object.hasOwn(t,k));
    if(typeof t?.created_at==='string'&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(t.created_at)){
     summary.inWindow=t.created_at>=first&&t.created_at<=last;
    }
   }
  }catch(e){summary.deferred=true;if(Number.isInteger(e?.status))summary.status=e.status;}
  finally{busy=false;}
  log(summary);
 };
}
