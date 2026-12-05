import {createHash} from 'node:crypto';
import {prepareMobileMoneySource,PAYMENT_BASELINE_SHA256} from './native-mobile-money-plan.mjs';
import {patchNativeBt} from './native-bt-plan.mjs';
import {serializedSupportBot} from './support-bot.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
export function prepareAgentSupportSource(source){
 if(sha(source)!==PAYMENT_BASELINE_SHA256)throw Error('NATIVE_AGENT_SUPPORT_BASELINE_DRIFT');
 const payments=prepareMobileMoneySource(source);let next=payments.source;
 const start=next.indexOf('async function $n('),end=next.indexOf('var Un,Vr,Xr=',start);
 if(start<0||end<start)throw Error('NATIVE_BOT_ANCHOR_DRIFT');
 const oldBot=next.slice(start,end);next=next.slice(0,start)+serializedSupportBot()+'\nasync function $n(t,e,r){return swSupportWebhook(t,e,r)}'+next.slice(end);
 const patches=[
 ['if(a==="shops")return u(await oe(t,l,o?c:void 0,n.searchParams.get("id")));','if(o&&["shops","permissions","account-limits","credit-line","commissions","user-status","account-parent","telegram-settings","payment-settings","reserve","tournaments"].includes(a)&&l.role!=="owner")_("Owner access required",403);if(a==="shops")return u(await oe(t,l,o?c:void 0,n.searchParams.get("id")));'],
 ['if(a==="telegram/webhook")return await $n(i,t,e);','if(a==="support/jobs")return await swAnswerQueue(i,t,e);if(a==="telegram/webhook")return await $n(i,t,e);'],
 ['async function Ft(t,e,r){["owner","agent"].includes(e.role)||C("Agent access required",403);','async function Ft(t,e,r){e.role==="owner"||C("Owner access required",403);'],
 ['for(let[s,n]of Object.entries(cn))i[s]=typeof r[s]=="boolean"?r[s]:i[n];return i}', 'for(let[s,n]of Object.entries(cn))i[s]=typeof r[s]=="boolean"?r[s]:i[n];for(let k of["create_agents","create_players","block_accounts","block_agents","block_players","non_direct_block_agents","non_direct_block_players"])i[k]=false;return i}'],
 // Old, already-earned commission plans retain their pre-cutover sources.
 // New completed deposits/withdrawals accrue exactly once in sw_agent.
 ['WHERE t.created_at>=$2 AND u.role=\'player\' AND t.actor=$3', 'WHERE t.created_at>=$2 AND t.created_at<(SELECT activated_at FROM sw_agent.settings WHERE id=1) AND u.role=\'player\' AND t.actor=$3'],
 ["WHERE t.kind='agent_cash_withdrawal' AND t.actor=$1 AND t.created_at>=$2", "WHERE t.kind='agent_cash_withdrawal' AND t.actor=$1 AND t.created_at>=$2 AND t.created_at<(SELECT activated_at FROM sw_agent.settings WHERE id=1)"],
 ["WHERE u.status='active' AND COALESCE(p.muted,false)=false AND n.telegram_sent_at", "WHERE u.status='active' AND COALESCE(p.muted,false)=false AND (n.id NOT LIKE 'promotion:%' OR EXISTS(SELECT 1 FROM sw_support.chats sc WHERE sc.chat_id=t.chat_id AND sc.promotions)) AND n.telegram_sent_at"],
 ['var ps=!1;setInterval', 'try{console.log(JSON.stringify({event:"nextwin_support_configuration",...await swConfigureSupportBot(ne,q)}))}catch{console.log(JSON.stringify({event:"nextwin_support_configuration",configured:false}))}setInterval(()=>Promise.allSettled([swDispatchChannel(ne,q),swDeliverSupportAnswer(ne,q)]),5000).unref();var ps=!1;setInterval'],
 ['allowed_updates:["message"]' ,'allowed_updates:["message","callback_query"]']
 ];
 for(const[from,to]of patches){if(next.split(from).length!==2)throw Error('NATIVE_SUPPORT_ANCHOR_DRIFT:'+from.slice(0,80));next=next.replace(from,to);}
 const shopStart=next.indexOf('async function _f('),shopEnd=next.indexOf('async function wf(',shopStart);if(shopStart<0||shopEnd<shopStart)throw Error('NATIVE_SHOP_QA_ANCHOR_DRIFT');
 const oldShopQa=next.slice(shopStart,shopEnd),newShopQa=oldShopQa.replaceAll('oe(t,e,','oe(t,r,').replace('key:"isolated-shop-replay-key"','manager_public_id:String(e.public_id),key:"isolated-shop-replay-key"');
 next=next.slice(0,shopStart)+newShopQa+next.slice(shopEnd);
 let restored=next.replace(newShopQa,oldShopQa);for(const[from,to]of [...patches].reverse())restored=restored.replace(to,from);restored=restored.replace(serializedSupportBot()+'\nasync function $n(t,e,r){return swSupportWebhook(t,e,r)}',oldBot);
 if(restored!==payments.source)throw Error('NATIVE_SUPPORT_UNRELATED_CHANGE');
 const bt=patchNativeBt(next);return {source:bt.source,originalSha256:sha(source),preparedSha256:sha(bt.source),changedAnchors:payments.changedAnchors+patches.length+1+bt.changedAnchors,officialOutcomesUntouched:true};
}
