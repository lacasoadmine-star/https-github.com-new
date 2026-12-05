// Patch only the existing native verifier; its original auth, deposits, jobs,
// receipt uniqueness, transfer function and ledger remain authoritative.
import {createHash} from 'node:crypto';
export const PAYMENT_BASELINE_SHA256='0fde93cb096deb46e52fa75e4e30971487a737ab24ac25fe2c8b40131db85da0';
export function swPaymentPhone(value){const digits=String(value||'').replace(/\D/g,'');return /^0[79]\d{8}$/.test(digits)?'251'+digits.slice(1):digits;}
export function verifyMobileMoneyReceipt(payload,{reference,amount,receiver,notBefore,payer,pendingSince,bank='telebirr'},money,now=Date.now){
 const receipt=payload?.data?.receipt,ref=payload?.data?.transaction_number;
 const no=reason=>({ok:false,reason});
 if(payload?.success!==true||payload?.exists!==true)return no('Payment is not confirmed');
 if(payload.duplicate===true)return no('Receipt was already verified; reconciliation required');
 if(!['telebirr','cbebirr'].includes(bank)||payload.data.bank!==bank||payload.data.verification_method!=='official'||String(receipt?.status||'').toLowerCase()!=='completed')return no('An official completed '+(bank==='cbebirr'?'CBE Birr':'Telebirr')+' receipt is required');
 if(String(ref||'').toUpperCase()!==reference.toUpperCase())return no('Reference does not match');
 if(receipt.currency!=='ETB')return no('Currency does not match ETB');
 let verified;try{verified=money(receipt.amount);}catch{return no('Invalid receipt amount');}
 if(verified!==amount)return no('Receipt amount does not match');
 if(payer&&swPaymentPhone(receipt.payer_account)!==swPaymentPhone(payer))return no('Sending mobile money account could not be confirmed');
 if(!/^251[79]\d{8}$/.test(swPaymentPhone(receiver))||swPaymentPhone(receipt.receiver_account)!==swPaymentPhone(receiver))return no('Receiving mobile money account could not be confirmed');
 const date=Date.parse(receipt.transaction_date),first=Date.parse(notBefore);
 if(!Number.isFinite(date)||!Number.isFinite(first)||date<first-60000||date>now()+300000)return no('Receipt date is outside this account’s valid period');
 return{ok:true,proof:{bank,reference:ref,amount:verified,currency:'ETB',receiver_account:swPaymentPhone(receipt.receiver_account),payer_account:swPaymentPhone(receipt.payer_account),transaction_date:receipt.transaction_date,verification_method:'official'}};
}
export async function verifyMobileMoney(env,request,fetcher=fetch,money,now=Date.now){
 const bank=String(request.sms||'').startsWith('[CBEBIRR]\n')?'cbebirr':'telebirr',receiver=bank==='cbebirr'?env.CBEBIRR_ACCOUNT:env.TELEBIRR_ACCOUNT;
 if(!env.CHECK_ET_API_KEY||!/^251[79]\d{8}$/.test(swPaymentPhone(receiver)))return{ok:false,reason:'Payment verification is temporarily unavailable'};
 if(bank==='cbebirr'&&!/^251[79]\d{8}$/.test(swPaymentPhone(request.payer)))return{ok:false,reason:'A valid sending CBE Birr phone number is required'};
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('nextwin-deposit\n'+String(request.requestId||[bank,request.reference,request.payer,request.amount].join(':'))));
 const idempotency='nextwin-'+[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
 const body={bank,transaction_number:request.reference,account_number:swPaymentPhone(bank==='cbebirr'?request.payer:receiver),expected_amount:request.amount/100,require_receiver_match:true,client_request_id:idempotency,...(request.sms?{receipt_text:String(request.sms).replace(/^\[CBEBIRR\]\n/,'').slice(0,4000)}:{})};
 let response;try{response=await fetcher('https://api.check.et/api/v1/verify',{method:'POST',headers:{Authorization:'Bearer '+env.CHECK_ET_API_KEY,'Content-Type':'application/json','Idempotency-Key':idempotency},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});}catch{return{ok:false,reason:'Provider timeout; request remains pending'};}
 if(response.status!==200){await response.body?.cancel();return{ok:false,http_status:response.status,reason:response.status===409?'This receipt was already verified; no additional credit was added.':response.status===401||response.status===403?'Payment verification configuration requires attention.':'Payment could not be confirmed; no credit was added.'};}
 try{const text=await response.text();if(text.length>131072)return{ok:false,reason:'Unexpected provider response'};return verifyMobileMoneyReceipt(JSON.parse(text),{...request,bank,receiver},money,now);}catch{return{ok:false,reason:'Invalid provider response; request remains pending'};}
}
const sha=value=>createHash('sha256').update(value).digest('hex');
export function prepareMobileMoneySource(source){
 if(sha(source)!==PAYMENT_BASELINE_SHA256)throw Error('PAYMENT_NATIVE_BASELINE_DRIFT');
 const start=source.indexOf('function mc('),end=source.indexOf('var P,Be=',start);if(start<0||end<start)throw Error('PAYMENT_VERIFIER_ANCHOR_DRIFT');
 const before=source.slice(start,end),after=swPaymentPhone.toString()+'\n'+verifyMobileMoneyReceipt.toString()+'\n'+verifyMobileMoney.toString()+'\nfunction mc(t,e){return verifyMobileMoneyReceipt(t,e,x)}async function Ur(t,e,r=fetch){return verifyMobileMoney(t,e,r,x)}\n';
 const changes=[[before,after],
  ['pendingSince:r.created_at,sms:r.sms_text','pendingSince:r.created_at,requestId:r.id,sms:r.sms_text'],
  ['kind:"telebirr_deposit",actor:i.id','kind:o.proof.bank==="cbebirr"?"cbebirr_deposit":"telebirr_deposit",actor:i.id'],
  ['"admin_credit_allocation","telebirr_deposit","agent_transfer"','"admin_credit_allocation","telebirr_deposit","cbebirr_deposit","agent_transfer"'],
  ['["telebirr_deposit","Verified Telebirr deposit"]','["telebirr_deposit","Verified Telebirr deposit"],["cbebirr_deposit","Verified CBE Birr deposit"]'],
  ['telebirr_name:f.TELEBIRR_NAME||"",payments_ready:','telebirr_name:f.TELEBIRR_NAME||"",cbebirr_account:f.CBEBIRR_ACCOUNT||"",cbebirr_name:f.CBEBIRR_NAME||f.TELEBIRR_NAME||"",payments_ready:']];
 let next=source;for(const[from,to]of changes){if(next.split(from).length!==2)throw Error('PAYMENT_NATIVE_ANCHOR_DRIFT');next=next.replace(from,to);}
 let restored=next;for(const[from,to]of [...changes].reverse())restored=restored.replace(to,from);if(restored!==source)throw Error('UNRELATED_NATIVE_SOURCE_CHANGED');
 return{source:next,originalSha256:sha(source),preparedSha256:sha(next),changedAnchors:changes.length,originalLedgerRestorable:true};
}
