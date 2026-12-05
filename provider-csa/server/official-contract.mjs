import{fail,validateMessage}from'./contract.mjs';
const text=(v,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
export function officialMovement(value,expected){
 if(!value||typeof value!=='object'||Array.isArray(value))fail('INVALID_CALLBACK');
 const allowed=['action','userId','currency','amount','transactionId','roundId','originalTransactionId','gameId','reason'];
 if(Object.keys(value).some(k=>!allowed.includes(k)))fail('UNKNOWN_CALLBACK_FIELD');
 const action=value.action==='cancel'?'rollback':value.action;
 if(action!==expected)fail('CALLBACK_ACTION_MISMATCH');
 if(!Number.isSafeInteger(value.amount)||value.amount<=0)fail('INVALID_AMOUNT');
 if(!text(value.roundId)||!text(value.transactionId))fail('TRANSACTION_AND_ROUND_REQUIRED');
 if(action==='rollback'&&(!text(value.originalTransactionId)||value.originalTransactionId===value.transactionId))fail('ORIGINAL_TRANSACTION_REQUIRED');
 if(action!=='rollback'&&value.originalTransactionId!==undefined)fail('UNEXPECTED_ORIGINAL_TRANSACTION');
 const normalized=validateMessage({type:action==='rollback'?'debit':action,player_id:value.userId,currency:value.currency,amount:value.amount,transaction_id:value.transactionId,round_id:value.roundId,game_id:value.gameId,reason:value.reason,rollback:action==='rollback'});
 return {message:action==='rollback'?{...normalized,type:'rollback'}:normalized,options:{strict:true,...(action==='rollback'?{originalTransactionId:value.originalTransactionId}:{})}};
}
export function officialResponse(result,roundId,type,amount){return {status:result.status,roundId,winAmount:result.status==='OK'&&type==='credit'?amount:0,balance:result.balance};}
