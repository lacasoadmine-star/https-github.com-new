import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
export const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
export const sha256=value=>createHash('sha256').update(value).digest('hex');
export function amountMinor(value){
 if(typeof value!=='string'||!/^\d{1,12}(?:\.\d{1,2})?$/.test(value))fail('INVALID_AMOUNT',422);
 const [whole,fraction='']=value.split('.'),minor=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
 if(minor<1n||minor>BigInt(Number.MAX_SAFE_INTEGER))fail('INVALID_AMOUNT',422);
 return minor.toString();
}
export function validateKey(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(value))fail('IDEMPOTENCY_KEY_REQUIRED',422);return value;}
export function normalizeCode(value){if(typeof value!=='string'||!/^[A-Z]{5}$/.test(value))return null;return value;}
export function codeFor(ticket,secret){
 // Pseudorandom five letters from a random UUID. Rejection sampling prevents modulo bias.
 let output='',counter=0;
 while(output.length<5){
  const bytes=createHmac('sha256',secret).update(`withdrawal-code-v1\0${ticket.id}\0${ticket.player_id}\0${ticket.agent_id}\0${counter++}`).digest();
  for(const byte of bytes){if(byte<234)output+=String.fromCharCode(65+byte%26);if(output.length===5)break;}
 }
 return output;
}
export const codeHash=(ticket,code,secret)=>createHmac('sha256',secret).update(`withdrawal-verifier-v1\0${ticket.player_id}\0${ticket.agent_id}\0${code}`).digest('hex');
export function codeMatches(ticket,code,secret){if(!normalizeCode(code))return false;const expected=Buffer.from(ticket.code_hash,'hex'),actual=Buffer.from(codeHash(ticket,code,secret),'hex');return expected.length===actual.length&&timingSafeEqual(expected,actual);}
export const fingerprint=(playerId,agentId,amount)=>sha256(JSON.stringify([playerId,agentId,amount,'ETB']));
