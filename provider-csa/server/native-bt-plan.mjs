// These functions execute inside the original native API with its original DB.
export async function swBtPaymentConfig(db,env){
 const r=(await db.query('SELECT telebirr_account,cbebirr_account,account_name FROM sw_bt.settings WHERE id=1')).rows[0];
 if(!r)throw Error('BT_PAYMENT_CONFIGURATION_REQUIRED');return{...env,TELEBIRR_ACCOUNT:r.telebirr_account,CBEBIRR_ACCOUNT:r.cbebirr_account,TELEBIRR_NAME:r.account_name,CBEBIRR_NAME:r.account_name};
}
export async function swBtQueue(db,deposit,user,verified){
 return db.transaction(async c=>{
  const row=(await c.query('SELECT * FROM deposits WHERE id=$1 FOR UPDATE',[deposit.id])).rows[0];if(row.status==='verified'||row.review_state)return{id:row.id,status:row.status,amount:Number(row.amount),reviewState:row.review_state,reason:row.reason};
  const active=(await c.query('SELECT status FROM users WHERE id=$1 FOR SHARE',[user.id])).rows[0];if(active?.status!=='active')throw Object.assign(Error('Account is blocked'),{status:403});
  const claimed=(await c.query('SELECT deposit_id FROM receipts WHERE reference=$1',[row.reference])).rows[0];if(claimed&&claimed.deposit_id!==row.id)throw Object.assign(Error('Receipt already claimed'),{status:409});
  const proof=verified.proof;if(!verified.ok||!proof||proof.currency!=='ETB'||proof.verification_method!=='official'||proof.reference.toUpperCase()!==row.reference.toUpperCase()||BigInt(proof.amount)!==BigInt(row.amount))throw Error('VERIFIED_PAYMENT_PROOF_REQUIRED');
  await c.query("INSERT INTO sw_bt.deposit_reviews(deposit_id,reference,bank,amount,receiver_account,proof,status) VALUES($1,$2,$3,$4,$5,$6::jsonb,'VERIFIED')",[row.id,row.reference,proof.bank,row.amount,proof.receiver_account,JSON.stringify(proof)]);
  const reason='Payment verified. Awaiting administrator approval.';await c.query("UPDATE deposits SET review_state='VERIFIED',reason=$1,proof=$2::jsonb WHERE id=$3",[reason,JSON.stringify(proof),row.id]);await c.query('DELETE FROM payment_jobs WHERE deposit_id=$1',[row.id]);
  return{id:row.id,status:'pending',amount:Number(row.amount),reviewState:'VERIFIED',reason};
 });
}
export async function swBtVerifyNative(db,env,deposit,user){
 if(deposit.status==='verified')return deposit;
 if(deposit.review_state)return{id:deposit.id,status:deposit.status,amount:Number(deposit.amount),reviewState:deposit.review_state,reason:deposit.reason};
 if(user.status!=='active')return{id:deposit.id,status:'pending',reason:'Account is not active'};
 const verified=await Ur(await we(db,env),{reference:deposit.reference,amount:Number(deposit.amount),notBefore:user.created_at,pendingSince:deposit.created_at,requestId:deposit.id,sms:deposit.sms_text,...(user.role==='player'&&/^251[79]\d{8}$/.test(P(user.phone))?{payer:P(user.phone)}:{})});
 if(verified.ok)return swBtQueue(db,deposit,user,verified);
 await db.query('UPDATE deposits SET reason=$1 WHERE id=$2 AND status=$3 AND review_state IS NULL',[verified.reason,deposit.id,'pending']);return{id:deposit.id,status:'pending',reason:verified.reason};
}
export function patchNativeBt(source){
 const start=source.indexOf('async function Mn('),end=source.indexOf('async function Hn(',start);if(start<0||end<start)throw Error('NATIVE_BT_VERIFY_ANCHOR_DRIFT');
 const before=source.slice(start,end),after='async function Mn(t,e,r,i){return swBtVerifyNative(t,e,r,i)}';
 const changes=[
 ['async function we(t,e){','async function we(t,e){e=await swBtPaymentConfig(t,e);'],
 [before,after],
 ["WHERE d.status='pending' AND j.attempts<3", "WHERE d.status='pending' AND d.review_state IS NULL AND j.attempts<3"]
 ];
 let next=source;for(const[from,to]of changes){if(next.split(from).length!==2)throw Error('NATIVE_BT_ANCHOR_DRIFT:'+from.slice(0,60));next=next.replace(from,to);}
 let restored=next;for(const[from,to]of [...changes].reverse())restored=restored.replace(to,from);if(restored!==source)throw Error('NATIVE_BT_UNRELATED_CHANGE');
 return {source:next+'\n'+[swBtPaymentConfig,swBtQueue,swBtVerifyNative].map(f=>f.toString()).join('\n'),changedAnchors:changes.length};
}
