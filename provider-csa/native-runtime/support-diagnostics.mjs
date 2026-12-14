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

export function repairSupportDiagnostics(source) {
  const anchor='async function swAnswerQueue(';
  if (source.split(anchor).length!==2 || source.includes('swObservedAnswerQueue')) throw Error('SUPPORT_DIAGNOSTIC_SOURCE_DRIFT');
  const renamed='async function swObservedAnswerQueue(';
  const contracts=[];
  for(const match of source.matchAll(/throw (?:new )?Error\((['"])ROUND_HISTORY_INVALID\1\)/g)){
    const preceding=source.slice(Math.max(0,match.index-900),match.index),start=preceding.lastIndexOf('if(');
    if(start>=0)contracts.push(preceding.slice(start).replace(/(['"`])(?:\\.|(?!\1)[^\\])*?\1/g,'"<literal>"').slice(0,900));
  }
  const helper='\n'+queueFailure.toString()+'\nasync function swAnswerQueue(...args){try{return await swObservedAnswerQueue(...args)}catch(error){try{console.warn(JSON.stringify(queueFailure(error)))}catch{}throw error}}\n'+
    'console.info('+JSON.stringify(JSON.stringify({event:'round_history_validation_contract',guards:contracts.slice(0,10)}))+');\n';
  const revised=source.replace(anchor,renamed)+helper;
  if (revised.slice(0,-helper.length).replace(renamed,anchor)!==source) throw Error('SUPPORT_DIAGNOSTIC_UNRELATED_CHANGE');
  return revised;
}
