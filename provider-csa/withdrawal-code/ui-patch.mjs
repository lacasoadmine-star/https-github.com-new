export const WITHDRAWAL_UI_MARKER='/*sw-five-letter-withdrawal-ui-v1*/';
const replacements=[
 ['Use the Player ID and 5-digit secret code from the same pending player withdrawal. Find the request, then check its amount and status before paying cash.','Use the Player ID and five-letter withdrawal code from the same pending ticket. Older five-digit tickets are also accepted. Check the amount and status before paying cash.'],
 ['Secret code (5 digits) *','Withdrawal code (5 letters or legacy digits) *'],
 ['Secret code (5 digits)','Withdrawal code (5 letters; legacy tickets use digits)'],
 ['Enter the five-digit code shown in the player withdrawal ticket','Enter five letters or the five digits on a legacy withdrawal ticket'],
 ['Give your 6-digit Player ID and this 5-digit secret code only to your assigned Agent. Your request remains pending until the Agent confirms cash payment. You can find this code again in History → Withdrawals.','Give your Player ID and this withdrawal code only to your assigned Agent. The amount is reserved from your wallet. Your request remains pending until the Agent confirms cash payment. Keep this ticket until payment is complete.'],
];
const codeInput=/"aria-describedby":"withdrawal-code-help",value:([A-Za-z_$][\w$]*),onChange:([A-Za-z_$][\w$]*)=>([A-Za-z_$][\w$]*)\(\2.target.value\),inputMode:"numeric",pattern:"\[0-9\]\{5\}",maxLength:5/;
const confirm=/(className:"teal",disabled:[\w$]+\|\|[\w$]+==="agent"&&![\w$]+,onClick:[\w$]+,children:)"Request"/;
export function patchWithdrawalUi(source){
 if(typeof source!=='string')throw Error('WITHDRAWAL_UI_SOURCE_REQUIRED');
 let next=source;
 if(!source.includes(WITHDRAWAL_UI_MARKER)){
 for(const [from,to]of replacements){if(next.split(from).length!==2)throw Error('WITHDRAWAL_UI_TEXT_ANCHOR_DRIFT: '+from);next=next.replace(from,to);}
 if((next.match(new RegExp(codeInput.source,'g'))||[]).length!==1)throw Error('WITHDRAWAL_UI_CODE_INPUT_ANCHOR_DRIFT');
 next=next.replace(codeInput,(_,value,event,setter)=>`"aria-describedby":"withdrawal-code-help",value:${value},onChange:${event}=>${setter}(${event}.target.value.toUpperCase()),inputMode:"text",pattern:"(?:[A-Za-z]{5}|[0-9]{5})",maxLength:5`);
 if((next.match(new RegExp(confirm.source,'g'))||[]).length!==1)throw Error('WITHDRAWAL_UI_CONFIRM_ANCHOR_DRIFT');
 next=next.replace(confirm,'$1"Confirm"')+'\n'+WITHDRAWAL_UI_MARKER+'\n';
 }
 return patchAgentAddressUi(next);
}

const ADDRESS_MARKER='/*sw-eligible-agent-address-ui-v1*/';
export function patchAgentAddressUi(source){
 if(source.includes(ADDRESS_MARKER))return source;
 const selection=/([A-Za-z_$][\w$]*)\(([A-Za-z_$][\w$]*)=>([A-Za-z_$][\w$]*)\.some\(([A-Za-z_$][\w$]*)=>\4\.id===\2\)\?\2:null\)/g;
 const address=/([A-Za-z_$][\w$]*)\?\(([A-Za-z_$][\w$]*)\?\.city\?\2\.city\+" · ":""\)\+\(\2\?\.address\|\|\1\.name\):"Select Address"/g;
 const options=/\[([A-Za-z_$][\w$]*)\.payment\?\.city,\1\.payment\?\.address\|\|\1\.name\]\.filter\(Boolean\)\.join\(" · "\)/g;
 for(const [pattern,name]of [[selection,'selection'],[address,'address'],[options,'options']])if([...source.matchAll(pattern)].length!==1)throw Error('WITHDRAWAL_AGENT_UI_ANCHOR_DRIFT: '+name);
 return source.replace(selection,(_,setter,old,rows,item)=>`${setter}(${old}=>${rows}.some(${item}=>${item}.id===${old})?${old}:${rows}.length===1?${rows}[0].id:null)`)
 .replace(address,(_,agent,payment)=>`${agent}?[${agent}.name,${payment}?.city,${payment}?.address].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join(" · "):"Select Address"`)
 .replace(options,(_,agent)=>`[${agent}.name,${agent}.payment?.city,${agent}.payment?.address].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join(" · ")`)
 +'\n'+ADDRESS_MARKER+'\n';
}
