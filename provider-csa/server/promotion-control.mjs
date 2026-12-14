import {timingSafeEqual,createHash} from 'node:crypto';import{readBody}from'./contract.mjs';
export const PROMOTION_PATH='/internal/promotions';
export function promotionTelegramDefaults(env){const target=value=>typeof value==='string'&&/^(@[A-Za-z][A-Za-z0-9_]{4,31}|-[0-9]{5,19})$/.test(value)?value:'';return{channel:target(env.SW_TELEGRAM_PROMOTION_CHANNEL),group:target(env.SW_TELEGRAM_PROMOTION_GROUP)};}
export const PROMOTION_SCHEMA=`CREATE TABLE IF NOT EXISTS sw_self_deposit.telegram_contacts(chat_id text PRIMARY KEY,promotions boolean NOT NULL DEFAULT true,last_seen timestamptz NOT NULL DEFAULT now(),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_self_deposit.telegram_deliveries(day date NOT NULL,chat_id text NOT NULL,status text NOT NULL CHECK(status IN('SENDING','SENT','FAILED','UNKNOWN')),message_id text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(day,chat_id));
CREATE INDEX IF NOT EXISTS telegram_contacts_enabled ON sw_self_deposit.telegram_contacts(last_seen) WHERE promotions;`;
export function createPromotionControl({pool,env=process.env,now=Date.now,onError=()=>{}}){return async request=>{
 if(new URL(request.url).pathname!==PROMOTION_PATH)return null;
 const json=(v,s=200)=>Response.json(v,{status:s,headers:{'cache-control':'private, no-store'}});const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};let c;
 try{const supplied=request.headers.get('authorization')||'',expected='Bearer '+env.SW_PROMOTION_CONTROL_KEY;if(!env.SW_PROMOTION_CONTROL_KEY||supplied.length!==expected.length||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return json({error:'UNAUTHORIZED'},401);
 if(request.method!=='POST'||new URL(request.url).search)fail('INVALID_REQUEST');let b;try{b=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(await readBody(request,4096)));}catch{fail('INVALID_REQUEST');}if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['operation','chat_id','enabled','status','message_id','day'].includes(k)))fail('INVALID_REQUEST');
 c=await pool.connect();await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='3000ms'; SET LOCAL lock_timeout='1000ms'");
 const rows=(await c.query("SELECT DISTINCT ON(event,details->>'action') event,details FROM sw_rebuild.audit WHERE event IN('owner_service_control','owner_service_telegram') ORDER BY event,details->>'action',id DESC")).rows;
 const defense=(await c.query("SELECT details->>'percentage' percentage FROM sw_rebuild.audit WHERE event='owner_profit_policy' ORDER BY id DESC LIMIT 1")).rows[0]?.percentage==='100';
 const defaults=promotionTelegramDefaults(env),allowed=!defense&&!rows.some(r=>r.event==='owner_service_control'&&r.details.action==='daily_promotions'&&r.details.value===false),links=rows.find(r=>r.event==='owner_service_telegram')?.details||defaults,day=new Date(now()+3*3600000).toISOString().slice(0,10),hour=new Date(now()+3*3600000).getUTCHours();
 // Telegram forwards this verified linked channel into its discussion group.
 // Claim the channel once instead of posting the same image into the group again.
 const linkedDiscussion=env.SW_TELEGRAM_DISCUSSION_VIA_CHANNEL==='true'&&defaults.channel&&defaults.group&&links.channel===defaults.channel&&links.group===defaults.group;
 let value={allowed,day,channel:links.channel||'',group:links.group||'',support:'https://t.me/SuperwinSupport_bot'};
 if(b.operation==='contact'){
  if(typeof b.chat_id!=='string'||!/^\d{1,19}$/.test(b.chat_id)||b.chat_id==='0'||(b.enabled!==undefined&&typeof b.enabled!=='boolean'))fail('INVALID_CONTACT');
  await c.query('INSERT INTO sw_self_deposit.telegram_contacts(chat_id,promotions)VALUES($1,$2)ON CONFLICT(chat_id)DO UPDATE SET last_seen=now(),promotions=CASE WHEN $3::boolean THEN EXCLUDED.promotions ELSE telegram_contacts.promotions END',[b.chat_id,b.enabled!==false,b.enabled!==undefined]);value={ok:true};
 }else if(b.operation==='claim'){
  if(b.chat_id!==undefined&&(typeof b.chat_id!=='string'||!/^\d{1,19}$/.test(b.chat_id)))fail('INVALID_CONTACT');
  if(!allowed||!b.chat_id&&hour<18)value={...value,deliveries:[]};else{
   await c.query("UPDATE sw_self_deposit.telegram_deliveries SET status='UNKNOWN',updated_at=now() WHERE status='SENDING' AND created_at<now()-interval '10 minutes'");
   const targets=(await c.query(`SELECT chat_id FROM sw_self_deposit.telegram_contacts c WHERE promotions AND ($2::text IS NULL OR c.chat_id=$2) AND NOT EXISTS(SELECT 1 FROM sw_self_deposit.telegram_deliveries d WHERE d.day=$1 AND d.chat_id=c.chat_id AND d.status<>'FAILED')
    AND NOT EXISTS(SELECT 1 FROM sw_self_deposit.telegram_deliveries d
      WHERE d.chat_id=c.chat_id AND d.day >= $1::date-1
        AND d.updated_at>now()-interval '24 hours' AND d.status IN('SENDING','SENT','UNKNOWN'))
    ORDER BY last_seen DESC LIMIT 20`,[day,b.chat_id||null])).rows.map(r=>r.chat_id);
   for(const target of(b.chat_id?[]:[links.channel,...linkedDiscussion?[]:[links.group]]))if(target&&!targets.includes(target))targets.push(target);
   const claimed=targets.length?(await c.query("INSERT INTO sw_self_deposit.telegram_deliveries(day,chat_id,status) SELECT $1,x,'SENDING' FROM unnest($2::text[]) x ON CONFLICT(day,chat_id) DO UPDATE SET status='SENDING',created_at=now(),updated_at=now() WHERE telegram_deliveries.status='FAILED' RETURNING chat_id",[day,targets])).rows:[];value={...value,deliveries:claimed.map(r=>({chat_id:r.chat_id,day}))};
  }
 }else if(b.operation==='finish'){
  if(typeof b.chat_id!=='string'||!/^(-?\d{1,19}|@[A-Za-z][A-Za-z0-9_]{4,31})$/.test(b.chat_id)||b.day!==day||!['SENT','FAILED','UNKNOWN'].includes(b.status)||b.message_id!==undefined&&!/^\d{1,20}$/.test(String(b.message_id)))fail('INVALID_DELIVERY');
  await c.query("UPDATE sw_self_deposit.telegram_deliveries SET status=$3,message_id=$4,updated_at=now() WHERE day=$1 AND chat_id=$2 AND status='SENDING'",[day,b.chat_id,b.status,b.message_id===undefined?null:String(b.message_id)]);value={ok:true};
 }else if(b.operation!=='settings')fail('INVALID_OPERATION');await c.query('COMMIT');return json(value);
 }catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});if(!e.status)onError({event:'promotion_control_unavailable',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'UNAVAILABLE'});return json({error:e.status?e.code:'TEMPORARILY_UNAVAILABLE'},e.status||503);}finally{c?.release();}
};}
