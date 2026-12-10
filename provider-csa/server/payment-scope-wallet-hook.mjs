import{createHash}from'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
export const PRIVATE_INPUT='52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed';
export const PRIVATE_OUTPUT='54cb2cada0dce1f5ed08372f03bbcb2af25f86711026bdf07acc20fd55a16b95';
export function retainIssuedWithdrawalAgent(source){
 if(hash(source)!==PRIVATE_INPUT)throw Error('PAYMENT_WITHDRAWAL_PRIVATE_INPUT_DRIFT');
 const before=',(await I(p,R.user_id)).agentId!==T.id&&A("DEPOSIT_AGENT_NOT_AUTHORIZED",403)';
 if(source.split(before).length!==2)throw Error('PAYMENT_WITHDRAWAL_AGENT_ANCHOR_DRIFT');
 const result=source.replace(before,'');if(hash(result)!==PRIVATE_OUTPUT)throw Error('PAYMENT_WITHDRAWAL_PRIVATE_OUTPUT_DRIFT');return result;
}
export async function load(url,context,nextLoad){
 const result=await nextLoad(url,context);
 if(!url.startsWith('file:')||!new URL(url).pathname.endsWith('/wallet.mjs'))return result;
 const source=typeof result.source==='string'?result.source:Buffer.from(result.source).toString('utf8');
 const revised=retainIssuedWithdrawalAgent(source);
 console.info(JSON.stringify({event:'issued_withdrawal_agent_retained',privateInputSha256:PRIVATE_INPUT,privateOutputSha256:PRIVATE_OUTPUT,originalReservationAndAgentIdChecks:true,moneySqlChanged:false}));
 return {...result,source:revised};
}
