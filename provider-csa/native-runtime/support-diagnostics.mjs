// Keep the existing authenticated queue and settlement handler authoritative.
// Emit only an error category and safe code, never requests or account data.
export function queueFailure(error) {
  const record = {event:'support_queue_failure',type:['ReferenceError','TypeError','RangeError'].includes(error?.name)?error.name:'Error'};
  if (/^[0-9A-Z]{5}$/.test(error?.code || '')) record.code=error.code;
  const message=String(error?.message || '');
  if (/^[A-Z][A-Z_]{2,60}$/.test(message)) record.reason=message;
  if (Number.isInteger(error?.status) && error.status>=400 && error.status<=599) record.status=error.status;
  const frame=String(error?.stack || '').split('\n').slice(1,4).map(line=>line.match(/^\s+at (?:async )?([A-Za-z_$][\w$.]{0,70}) \(/)?.[1]).filter(Boolean);
  if (frame.length) record.frames=frame;
  if(error?.roundFields) record.roundFields=error.roundFields;
  const missing=message.match(/^([A-Za-z_$][\w$]{0,60}) is not defined$/);
  if (missing) record.symbol=missing[1];
  const property=message.match(/^Cannot read properties of (undefined|null) \(reading '([A-Za-z_$][\w$]{0,60})'\)$/);
  if (property) {record.subject=property[1];record.property=property[2];}
  const callable=message.match(/^([A-Za-z_$][\w$.]{0,60}) is not a function$/);
  if (callable) record.callable=callable[1];
  if (message==='Invalid time value') record.code='INVALID_TIME';
  if (message==='Do not know how to serialize a BigInt') record.code='BIGINT_JSON';
  return record;
}

export function swInvalidRoundRecord(r){
 const error=new Error('ROUND_HISTORY_INVALID');
 error.roundFields={currency:r?.currency==='ETB',roundIdType:typeof r?.round_id,roundIdLength:typeof r?.round_id==='string'&&r.round_id.length>=1&&r.round_id.length<=256,gameIdType:typeof r?.game_id,gameIdLength:typeof r?.game_id==='string'&&r.game_id.length<=256,betType:typeof r?.bet,betValid:Number.isSafeInteger(r?.bet)&&r.bet>=0,winType:typeof r?.win,winValid:Number.isSafeInteger(r?.win)&&r.win>=0,rollbackType:typeof r?.rolled_back};
 return error;
}

export function repairSupportDiagnostics(source) {
  const anchor='async function swAnswerQueue(';
  if (source.split(anchor).length!==2 || source.includes('swObservedAnswerQueue')) throw Error('SUPPORT_DIAGNOSTIC_SOURCE_DRIFT');
  const renamed='async function swObservedAnswerQueue(';
  const rejects=[...source.matchAll(/throw (?:new )?Error\((['"])ROUND_HISTORY_INVALID\1\)/g)];
  if(rejects.length>1)throw Error('SUPPORT_DIAGNOSTIC_ROUND_DRIFT');
  const diagnosticThrow='throw swInvalidRoundRecord(r)';
  let body=source.replace(anchor,renamed);
  if(rejects.length)body=body.replace(rejects[0][0],diagnosticThrow);
  const helper='\n'+queueFailure.toString()+'\n'+swInvalidRoundRecord.toString()+'\nasync function swAnswerQueue(...args){try{return await swObservedAnswerQueue(...args)}catch(error){try{console.warn(JSON.stringify(queueFailure(error)))}catch{}throw error}}\n';
  const revised=body+helper;
  let restored=revised.slice(0,-helper.length).replace(renamed,anchor);
  if(rejects.length)restored=restored.replace(diagnosticThrow,rejects[0][0]);
  if (restored!==source) throw Error('SUPPORT_DIAGNOSTIC_UNRELATED_CHANGE');
  return revised;
}
