// Runs after the unchanged private preloads. Only the named payment seams are
// revised; the original transfer, cash confirmation and refund engines remain.
async function swPaymentConsent(db,id){
 if(!(await db.query("SELECT to_regclass('sw_payment_scope_v2.settings') IS NOT NULL ready")).rows[0].ready)return null;
 return (await db.query("SELECT t.phone,t.accepted_at FROM sw_payment_scope_v2.settings s JOIN sw_payment_scope_v2.terms t ON t.user_id=$1 WHERE s.id=1 AND s.active",[id])).rows[0]||null;
}
async function swPaymentAgents(db,id){
 if(!await swPaymentConsent(db,id)){const a=await swPaymentLegacyDepositor(db,id);return a?[a]:[];}
 const rows=await db.query("SELECT u.* FROM sw_payment_scope_v2.agents b JOIN users u ON u.id=b.agent_id WHERE b.user_id=$1 AND b.active AND u.status='active' AND u.role IN('agent','cashier') ORDER BY b.linked_at,u.id",[id]);
 const list=[];for(const a of rows.rows)if(await j(db,a,{id,role:'player',status:'active'},'withdrawals'))list.push(a);return list;
}
async function swWithdrawalDepositor(db,id,chosen){const list=await swPaymentAgents(db,id);if(chosen===undefined)return list[0]||null;const agent=list.find(a=>a.id===chosen);if(!agent&&list.length)throw Object.assign(Error('Your permitted EPOS Agent changed. Choose an available address again.'),{status:409});return agent||null;}
async function swPaymentOptions(db,id){const rows=[];for(const a of await swPaymentAgents(db,id)){const setting=(await db.query('SELECT value FROM agent_payment_settings WHERE user_id=$1',[a.id])).rows[0],payment=Ye(setting?.value||{});if(payment.mode==='epos'&&payment.epos_enabled)rows.push({id:a.id,public_id:a.public_id,username:a.username,name:a.name,payment});}return rows;}
async function swPaymentBankAddress(db,id,address){const t=await swPaymentConsent(db,id);if(t){const p=String(address).replace(/[^0-9]/g,'').replace(/^0/,'251');if(p!==t.phone)throw Object.assign(Error('Use the Player phone address bound to the accepted Agent deposit terms.'),{status:409});}}
async function swPaymentTicket(db,ticket,actor){const t=await swPaymentConsent(db,ticket.user_id);if(t&&new Date(ticket.created_at)>=new Date(t.accepted_at)&&ticket.agent_id&&actor.role!=='owner'&&actor.id!==ticket.agent_id)throw Object.assign(Error('This withdrawal belongs to its recorded payment Agent.'),{status:403});}
async function I(db,request){
 await db.query("SELECT set_config('superwin.native_before_balance','on',true)");
 try{const result=await swPaymentOriginalTransfer(db,request);await db.query("SELECT set_config('superwin.native_before_balance','off',true)");return result;}
 catch(error){const messages={P4101:'The Player must accept the new Agent deposit terms in Deposit before receiving a new deposit.',P4102:'This Player already has two payment Agents. Ask the Owner to review the permitted addresses.',P4103:'Choose one of this Player’s permitted payment Agents.',P4104:'The new deposit has not completed its disclosed 90% turnover. Existing eligible funds remain available.',P4105:'Use official provider games for the new Agent deposit.',P4106:'Payment eligibility could not be confirmed.'};if(messages[error?.code]){error.message=messages[error.code];error.status=error.code==='P4106'?503:409;}throw error;}
}
async function qn(db,body,role='player',parent=null){
 for(const [k,max]of[['address',400],['country',50],['phone',30]])if(body[k]!==undefined&&(typeof body[k]!=='string'||body[k].length>max||body[k].includes('\0')))throw Object.assign(Error('Invalid Agent contact details'),{status:400});
 const account=await swPaymentOriginalCreate(db,body,role,parent);
 if(['agent','cashier'].includes(role)){const address=String(body.address||'').trim(),country=String(body.country||'').trim();await db.query('UPDATE users SET address=$1,country=$2 WHERE id=$3',[address,country,account.id]);return {...account,address,country,phone:String(body.phone||body.username).slice(0,30)};}
 return account;
}
async function swPaymentOwnerHistory(db,actor){
 if(actor.role!=='owner'||actor.status!=='active')throw Object.assign(Error('Owner access required'),{status:403});
 const deposits=await db.query("SELECT t.id,t.amount::text,t.created_at,t.notes,r.public_id::text player_external_id,r.username player_username,r.id user_id,a.username agent_username,a.address,p.value payment FROM transfers t JOIN users r ON r.id=t.recipient JOIN users a ON a.id=t.sender LEFT JOIN agent_payment_settings p ON p.user_id=a.id WHERE t.kind='agent_transfer' AND t.actor=t.sender AND r.role='player' ORDER BY t.created_at DESC,t.id DESC LIMIT 500");
 const withdrawals=await db.query("SELECT w.id,w.user_id,w.amount::text,w.status,w.created_at,t.id transaction_id,t.created_at processed_at,t.notes,r.public_id::text player_external_id,r.username player_username,operator.username operated_by,issuer.username agent_username,issuer.address,p.value payment FROM withdrawals w JOIN users r ON r.id=w.user_id LEFT JOIN transfers t ON t.id='agent-payout:'||w.id::text LEFT JOIN users operator ON operator.id=w.paid_by LEFT JOIN users issuer ON issuer.id=w.agent_id LEFT JOIN agent_payment_settings p ON p.user_id=issuer.id WHERE w.method='agent' ORDER BY w.created_at DESC,w.id DESC LIMIT 500");
 return {currency:'ETB',limit:500,deposits:deposits.rows.map(r=>({...r,transaction_id:r.id,request_id:r.id,method:'agent',payment_method:'EPOS',status:'completed',operated_by:r.agent_username,address:r.payment?.address||r.address,currency:'ETB'})),withdrawals:withdrawals.rows.map(r=>({...r,request_id:r.id,transaction_id:r.transaction_id||'—',method:'agent',payment_method:'EPOS',address:r.payment?.address||r.address,currency:'ETB'}))};
}
export function repairPaymentScopeRuntime(source){
 const helpers=[swPaymentConsent,swPaymentAgents,swWithdrawalDepositor,swPaymentOptions,swPaymentBankAddress,swPaymentTicket,I,qn,swPaymentOwnerHistory].map(f=>f.toString()).join('\n');
 const oldOptions='if(a==="withdrawal-options"){if(l.role!=="player")return u([]);let f=await swWithdrawalDepositor(t,l.id);if(!f)return u([]);let p=await A(t,"SELECT value FROM agent_payment_settings WHERE user_id=$1",[f.id]),w=Ye(p?.value||{});return u(w.mode==="epos"&&w.epos_enabled?[{id:f.id,public_id:f.public_id,username:f.username,name:f.name,payment:w}]:[])}';
 const changes=[
  ['async function swWithdrawalDepositor(db,playerId){','async function swPaymentLegacyDepositor(db,playerId){'],
  ['async function I(t,{id:e,sender:r,recipient:i,amount:s,kind:n,actor:a,notes:o=""}){',helpers+'\nasync function swPaymentOriginalTransfer(t,{id:e,sender:r,recipient:i,amount:s,kind:n,actor:a,notes:o=""}){'],
  ['async function qn(t,e,r="player",i=null){','async function swPaymentOriginalCreate(t,e,r="player",i=null){'],
  ['async function swStaffPaymentHistory(db,actor){',"async function swStaffPaymentHistory(db,actor){if(actor.role==='owner')return swPaymentOwnerHistory(db,actor);"],
  ['let c=await swWithdrawalDepositor(a,e.id);','let c=await swWithdrawalDepositor(a,e.id,r.agent_id);'],
  [oldOptions,'if(a==="withdrawal-options"){if(l.role!=="player")return u([]);return u(await swPaymentOptions(t,l.id))}'],
  ['T):(await I(y,{id:"hold:"+w,sender:l.id,recipient:"escrow",amount:f,kind:"withdrawal_hold",actor:l.id})','T):(await swPaymentBankAddress(y,l.id,p),await I(y,{id:"hold:"+w,sender:l.id,recipient:"escrow",amount:f,kind:"withdrawal_hold",actor:l.id})'],
  ['return(!a||a.status!=="active")&&B("Account is blocked",403),await In(i,a,o),String(o.public_id)!==String(r.player_id)','return(!a||a.status!=="active")&&B("Account is blocked",403),await swPaymentTicket(i,s,a),await In(i,a,o),String(o.public_id)!==String(r.player_id)'],
  ['async function ln(t,e,r){','async function ln(t,e,r,decision={}){if(decision.action===\'reject\'&&(e.role!==\'owner\'||typeof decision.reason!==\'string\'||decision.reason.trim().length<5||decision.reason.length>300))C(\'Owner and rejection reason required\',403);'],
  ['"INSERT INTO audit(actor,event,target,details) VALUES($1,\'staff_withdrawal_cancelled\',$2,\'{}\')",[e.id,s.id]','"INSERT INTO audit(actor,event,target,details) VALUES($1,\'staff_withdrawal_cancelled\',$2,$3)",[e.id,s.id,JSON.stringify(decision.action===\'reject\'?{decision:\'rejected\',reason:decision.reason.trim()}: {})]'],
  ['await ln(t,l,String(c.id||""))','await ln(t,l,String(c.id||""),c)']
 ];
 let revised=source;for(const [before,after]of changes){if(revised.split(before).length!==2)throw Error('PAYMENT_SCOPE_NATIVE_ANCHOR_DRIFT:'+before.slice(0,60));revised=revised.replace(before,()=>after);}return revised;
}

// After verifying the pinned previous-generation transformation, extend Agent
// choice to Players with a linked deposit who have not enrolled in turnover.
export function useDepositorChannels(source){
 const consentOnly='if(!await swPaymentConsent(db,id)){const a=await swPaymentLegacyDepositor(db,id);return a?[a]:[];}';
 const linked=`const installed=(await db.query("SELECT to_regclass('sw_payment_scope_v2.agents') IS NOT NULL ready")).rows[0].ready;
 if(!installed||!(await db.query("SELECT 1 FROM sw_payment_scope_v2.agents b JOIN sw_payment_scope_v2.settings s ON s.id=1 AND s.active WHERE b.user_id=$1 LIMIT 1",[id])).rowCount){const a=await swPaymentLegacyDepositor(db,id);return a?[a]:[];}`;
 const consentTicket='const t=await swPaymentConsent(db,ticket.user_id);if(t&&new Date(ticket.created_at)>=new Date(t.accepted_at)';
 const boundTicket=`const installed=(await db.query("SELECT to_regclass('sw_payment_scope_v2.agents') IS NOT NULL ready")).rows[0].ready;
 const linked=installed&&(await db.query("SELECT 1 FROM sw_payment_scope_v2.agents b JOIN sw_payment_scope_v2.settings s ON s.id=1 AND s.active WHERE b.user_id=$1 AND b.linked_at<=$2 LIMIT 1",[ticket.user_id,ticket.created_at])).rowCount;
 if(linked`;
 for(const [before,after] of [[consentOnly,linked],[consentTicket,boundTicket]]){
  if(source.split(before).length!==2)throw Error('CHANNEL_BINDING_SOURCE_DRIFT');
  source=source.replace(before,()=>after);
 }
 return source;
}
