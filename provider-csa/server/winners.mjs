// Read-only, account-scoped settled game payouts. No wallet values or contacts.
import {createHmac,timingSafeEqual} from 'node:crypto';
export const WINNERS_PATH='/api/csa/winners';
export function winnersProof(secret,timestamp,path){return createHmac('sha256',secret).update('superwin-public-winners-v1\n'+timestamp+'\nGET\n'+path).digest('hex');}
export function periodStart(period,now){
 const date=new Date(now+3*3600000);date.setUTCHours(0,0,0,0);if(period==='month')date.setUTCDate(1);return new Date(date.getTime()-3*3600000);
}
export const WINNERS_SQL=`SELECT u.public_id::text AS public_id,c.game_id,c.round_id,
 sum(c.amount_minor)::text AS amount_minor,max(c.created_at) AS played_at
 FROM sw_csa.transactions c JOIN sw_rebuild.users u ON u.id=c.user_id
 JOIN sw_rebuild.transfers t ON t.id=c.transfer_id AND t.recipient=c.user_id
 AND t.amount=c.amount_minor AND t.kind='win'
 WHERE c.account_id=$1 AND c.currency='ETB' AND c.movement_type='credit'
 AND c.result_status='OK' AND NOT c.rollback AND c.amount_minor>0
 AND c.game_id IS NOT NULL AND c.round_id IS NOT NULL
 AND c.created_at >=$2 AND c.created_at <=$3 AND u.role='player' AND u.status='active'
 AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions reversed
 WHERE reversed.account_id=c.account_id AND reversed.player_id=c.player_id
 AND reversed.round_id=c.round_id AND reversed.rollback AND reversed.result_status='OK')
 GROUP BY u.public_id,c.user_id,c.game_id,c.round_id
 ORDER BY sum(c.amount_minor) DESC,max(c.created_at) DESC,c.game_id LIMIT 10`;
export async function readWinners(pool,{accountId,period,order='biggest',now=Date.now()}){
 const client=await pool.connect();
 try{
  await client.query('BEGIN READ ONLY');await client.query("SET LOCAL statement_timeout='2000ms'");
  // Keep the canonical Player join ahead of transfer validation; independent
  // amount/recipient estimates otherwise create a repeated full-user loop.
  await client.query('SET LOCAL jit=off; SET LOCAL join_collapse_limit=1');
  const query=order==='recent'?WINNERS_SQL.replace(
    'ORDER BY sum(c.amount_minor) DESC,max(c.created_at) DESC,c.game_id',
    'ORDER BY max(c.created_at) DESC,sum(c.amount_minor) DESC,c.game_id'
  ):WINNERS_SQL;
  const result=await client.query(query,[accountId,periodStart(period,now),new Date(now)]);
  await client.query('COMMIT');
  const winners=result.rows.flatMap(row=>{
   const amount=Number(row.amount_minor),id=String(row.public_id||''),at=new Date(row.played_at);
   if(!Number.isSafeInteger(amount)||amount<=0||!/^\d{5,12}$/.test(id)||!Number.isFinite(at.getTime())||typeof row.game_id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(row.game_id))return[];
   return[{player:id.slice(0,2)+'****'+id.slice(-3),game_id:row.game_id,amount_minor:amount,played_at:at.toISOString()}];
  });
  return{currency:'ETB',period,...order==='recent'?{order}:{},winners,updated_at:new Date(now).toISOString()};
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
export function createWinnersReader({pool,env=process.env,now=Date.now}){
 const cache=new Map(),json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 return async request=>{
  const url=new URL(request.url);if(url.pathname!==WINNERS_PATH)return null;
  const period=url.searchParams.get('period')||'month',order=url.searchParams.get('order')||'biggest',timestamp=request.headers.get('x-sw-winners-time')||'',offered=request.headers.get('x-sw-winners-proof')||'',secret=env.CSA_SECRET;
  if(request.method!=='GET'||!['day','month'].includes(period)||!['biggest','recent'].includes(order)||
  [...url.searchParams.keys()].some(k=>!['period','order'].includes(k)||url.searchParams.getAll(k).length>1)||!secret||!env.CSA_KEY_ID||!/^\d{10,12}$/.test(timestamp)||Math.abs(now()/1000-Number(timestamp))>30||!/^[a-f0-9]{64}$/.test(offered)||!timingSafeEqual(Buffer.from(winnersProof(secret,timestamp,url.pathname+url.search)),Buffer.from(offered)))return json({error:'NOT_FOUND'},404);
  const cacheKey=period+':'+order;const since=+periodStart(period,now());let entry=cache.get(cacheKey);
  if(!entry||entry.since!==since||entry.until<=now()){
   entry={since,until:Infinity,promise:null};entry.promise=readWinners(pool,{accountId:env.CSA_KEY_ID,period,order,now:now()}).then(value=>{entry.until=now()+15000;return value;},error=>{if(cache.get(cacheKey)===entry)cache.delete(cacheKey);throw error;});cache.set(cacheKey,entry);
  }
  try{return json(await entry.promise);}catch{return json({error:'WINNERS_UNAVAILABLE'},503);}
 };
}
