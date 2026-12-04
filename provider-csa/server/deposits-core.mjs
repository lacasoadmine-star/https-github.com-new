import {createHash} from 'node:crypto';
export const MERCHANTS=Object.freeze({telebirr:Object.freeze({phone:'251999999138',name:'Mustafa Maxamed Daahir'}),cbebirr:Object.freeze({phone:'251986227776',name:'Mustafa Maxamed Daahir'})});
export const fail=(code,status=409)=>{throw Object.assign(new Error(code),{code,status});};
export function phone(value){const s=String(value??'').trim();if(!/^(?:\+?251[79]\d{8}|0[79]\d{8})$/.test(s))fail('FULL_ETHIOPIAN_PHONE_REQUIRED',422);return s.replace(/^\+/,'').replace(/^0/,'251');}
export function bank(value){if(!Object.hasOwn(MERCHANTS,value))fail('BANK_NOT_SUPPORTED',422);return value;}
export function reference(value){const s=String(value??'').trim().toUpperCase();if(!/^[A-Z0-9]{8,40}$/.test(s)||!/[A-Z]/.test(s)||!/[0-9]/.test(s))fail('PAYMENT_REFERENCE_REQUIRED',422);return s;}
export function receiptReference(input){const s=String(input??'').trim();if(!s||s.length>8192)fail('SMS_OR_REFERENCE_REQUIRED',422);if(/^[A-Za-z0-9]{8,40}$/.test(s))return reference(s);const found=new Set();for(const match of s.matchAll(/(?:transaction(?:\s*(?:id|number|no\.?))?|reference(?:\s*(?:number|no\.?))?|receipt(?:\s*(?:number|no\.?))?)\s*[:#=-]?\s*([A-Za-z0-9]{8,40})\b/gi)){try{found.add(reference(match[1]));}catch{}}for(const match of s.matchAll(/https:\/\/transactioninfo\.ethiotelecom\.et\/receipt\/([A-Za-z0-9]{8,40})\b/gi))found.add(reference(match[1]));if(found.size!==1)fail('UNAMBIGUOUS_REFERENCE_REQUIRED',422);return [...found][0];}
export function minor(value){if(typeof value!=='string'&&typeof value!=='number')fail('PROVIDER_AMOUNT_INVALID');if(typeof value==='number'&&(!Number.isFinite(value)))fail('PROVIDER_AMOUNT_INVALID');const s=String(value);if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(s))fail('PROVIDER_AMOUNT_INVALID');const [units,cents='']=s.split('.');const n=BigInt(units)*100n+BigInt(cents.padEnd(2,'0'));if(n<=0n||n>100000000n)fail('PROVIDER_AMOUNT_INVALID');return n;}
export function validDate(value){if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value))fail('PROVIDER_DATE_REQUIRED');const n=Date.parse(value);if(!Number.isFinite(n))fail('PROVIDER_DATE_REQUIRED');return n;}
export function validateReceipt(payload,intent,now=Date.now()){
 if(!payload||payload.success!==true||payload.exists!==true||payload.code!=='verified'||payload.duplicate!==false)fail('PAYMENT_NOT_VERIFIED');
 const d=payload.data,r=d?.receipt,c=d?.checks??payload.checks;
 if(d.bank!==intent.bank||d.verification_method!=='official')fail('OFFICIAL_BANK_VERIFICATION_REQUIRED');
 if(!r||c?.status!=='pass'||c?.receiver!=='match'||r.status!=='completed')fail('PAYMENT_REVIEW_REQUIRED');
 const b=bank(intent.bank),expected=MERCHANTS[b].phone;
 if(intent.merchant_phone!==expected||phone(r.receiver_account)!==expected)fail('PAYMENT_RECIPIENT_MISMATCH');
 if(r.currency!=='ETB')fail('PAYMENT_CURRENCY_MISMATCH');
 if(phone(r.payer_account)!==phone(intent.payer_phone))fail('PAYMENT_PAYER_MISMATCH');
 const ref=reference(d.transaction_number);if(ref!==reference(intent.reference))fail('PAYMENT_REFERENCE_MISMATCH');
 const at=validDate(r.transaction_date),created=Date.parse(intent.created_at);
 if(!Number.isFinite(created)||at<created||at>now+60000||at<now-30*60000)fail('PAYMENT_DATE_OUTSIDE_INTENT');
 const verification=d.verification_id;if(typeof verification!=='string'||!/^[A-Za-z0-9_-]{6,100}$/.test(verification))fail('PROVIDER_VERIFICATION_ID_REQUIRED');
 return Object.freeze({bank:b,reference:ref,verification_id:verification,amount_minor:minor(r.amount).toString(),currency:'ETB',payer_phone:phone(r.payer_account),merchant_phone:expected,paid_at:new Date(at).toISOString()});
}
export function createChecketClient({env={},fetcher=fetch,now=Date.now}={}){
 const configured=typeof env.CHECK_ET_API_KEY==='string'&&env.CHECK_ET_API_KEY.startsWith('chk_');
 return Object.freeze({configured,async verify(intent){
  if(!configured)fail('CHECKET_UNAVAILABLE',503);
  bank(intent.bank);reference(intent.reference);phone(intent.payer_phone);
  const base=env.CHECK_ET_BASE_URL||'https://api.check.et';const destination=new URL(base);if(destination.origin!=='https://api.check.et'||destination.pathname!=='/'||destination.username||destination.password||destination.search||destination.hash)fail('CHECKET_ORIGIN_INVALID',503);
  const body={bank:intent.bank,transaction_number:reference(intent.reference),require_receiver_match:true,max_age_minutes:30,client_request_id:'nextwin-deposit-'+intent.id};
  if(intent.bank==='cbebirr')body.account_number=phone(intent.payer_phone);
  let response;try{response=await fetcher(base.replace(/\/$/,'')+'/api/v1/verify',{method:'POST',headers:{authorization:'Bearer '+env.CHECK_ET_API_KEY,'content-type':'application/json','Idempotency-Key':body.client_request_id},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});}catch{fail('CHECKET_TEMPORARILY_UNAVAILABLE',503);}
  if(response.status!==200)fail(response.status===409?'PAYMENT_REFERENCE_ALREADY_VERIFIED':'CHECKET_VERIFICATION_UNAVAILABLE',response.status===409?409:503);
  let payload;try{
   const declared=response.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>65536))fail('CHECKET_RESPONSE_INVALID',502);
   const reader=response.body?.getReader();if(!reader)fail('CHECKET_RESPONSE_INVALID',502);
   const chunks=[];let size=0;try{while(true){const{value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();fail('CHECKET_RESPONSE_INVALID',502);}chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch{fail('CHECKET_RESPONSE_INVALID',502);}
  return validateReceipt(payload,intent,now());
 }});
}
export const tokenHash=value=>createHash('sha256').update(value).digest('hex');
