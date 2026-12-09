export const WITHDRAWAL_UI_MARKER='/*sw-five-letter-withdrawal-ui-v1*/';
const VIDEO_ACCOUNT_MARKER='/*nextwin-video-account-20261205-v1*/';
// The Player already signed in with a phone and password. Account is a read
// view, not another registration/profile gate. Existing staff settings remain.
export function videoPlayerAccount(props){
 const user=props.user;if(!user)return null;
 if(user.role!=='player')return a.jsx(swOriginalStaffProfile,props);
 return a.jsxs('section',{className:'profile-page video-player-account',children:[a.jsx('h1',{children:'Account'}),a.jsxs('section',{className:'player-panel',children:[a.jsxs('div',{className:'row spread',children:[a.jsx('span',{children:'Balance'}),a.jsxs('strong',{children:[rc(user.balance),' ETB']})]}),a.jsxs('div',{className:'id-row',children:[a.jsx('span',{children:'Player ID'}),a.jsx('b',{children:user.public_id}),a.jsx(Em,{value:user.public_id,label:'Copy Player ID'})]}),a.jsxs('div',{className:'row spread',children:[a.jsx('span',{children:'Mobile Number'}),a.jsx('b',{children:user.phone||user.username})]})]}),a.jsxs('section',{className:'player-panel video-account-security',children:[a.jsx('button',{className:'text-teal',onClick:()=>props.open('password'),children:'Change Password'}),a.jsx('button',{className:'text-teal',onClick:()=>props.open('sessions'),children:'Active sessions'})]})]});
}
export function patchVideoAccountUi(source){
 if(source.includes(VIDEO_ACCOUNT_MARKER))return source;
 const start=source.indexOf('function sm({user:c,action:f,open:o}){'),end=source.indexOf('function cm(',start);
 if(start<0||end<start)throw Error('VIDEO_ACCOUNT_PROFILE_ANCHOR_DRIFT');
 const original=source.slice(start,end).replace('function sm(','function swOriginalStaffProfile(');
 let next=source.slice(0,start)+original+videoPlayerAccount.toString().replace('function videoPlayerAccount(','function sm(')+source.slice(end);
 const request=/(className:"teal",disabled:[\w$]+\|\|[\w$]+==="agent"&&![\w$]+,onClick:[\w$]+,children:)"Confirm"/;
 if((next.match(new RegExp(request.source,'g'))||[]).length!==1)throw Error('VIDEO_WITHDRAWAL_REQUEST_ANCHOR_DRIFT');
 next=next.replace(request,'$1"Request"').replace('children:"Withdrawal requested"','children:"Request Done!"').replace('a.jsx("p",{children:"Withdrawal code"})','a.jsx("p",{children:"Code:"})');
 // Keep the actual pending/paid status and real Agent/amount; never announce
 // that cash has been paid just because a withdrawal was reserved.
 return next+'\n'+VIDEO_ACCOUNT_MARKER+'\n';
}
const replacements=[
 ['Use the Player ID and 5-digit secret code from the same pending player withdrawal. Find the request, then check its amount and status before paying cash.','Use the Player ID and five-letter withdrawal code from the same pending ticket. Older five-digit tickets are also accepted. Check the amount and status before paying cash.'],
 ['Secret code (5 digits) *','Withdrawal code (5 letters or legacy digits) *'],
 ['Secret code (5 digits)','Withdrawal code'],
 ['Enter the five-digit code shown in the player withdrawal ticket','Enter five letters or the five digits on a legacy withdrawal ticket'],
 ['Give your 6-digit Player ID and this 5-digit secret code only to your assigned Agent. Your request remains pending until the Agent confirms cash payment. You can find this code again in History → Withdrawals.','Give this code and your Player ID only to this Agent. Your balance is reserved until cash payment is confirmed.'],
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
 return patchWithdrawalFlowUi(patchWithdrawalTicketUi(patchAgentWithdrawalPolicy(patchAgentAddressUi(next))));
}

export function swWeekSchedule(schedule={}){return ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].filter(day=>schedule[day]).map(day=>[day,schedule[day]]);}
export function swWithdrawalMessage(error){
 const message=String(error?.message||'');
 if(/RECOVERY_REQUIRED|CANONICAL_TICKET_NOT_CONFIRMED|timed out|Connection interrupted|PROCESSING_RETRY/i.test(message))return 'Confirmation is pending. Open History to check this request before trying again.';
 if(/ORIGIN|LOGIN_REQUIRED|SESSION_REQUIRED|unauthorized/i.test(message))return 'Your session could not be verified. Sign in again.';
 return message||'The connection paused. Open History to check this request.';
}
export function patchWithdrawalFlowUi(source){
 const marker='/*nextwin-withdrawal-flow-v4*/';if(source.includes(marker))return source;
 const rows=/Object\.entries\(([\w$]+)\.schedule\)\.map\(\(\[([\w$]+),([\w$]+)\]\)=>/g;
 if([...source.matchAll(rows)].length!==1)throw Error('WITHDRAWAL_WORK_HOURS_ANCHOR_DRIFT');
 source=source.replace(rows,(_,schedule,day,time)=>`swWeekSchedule(${schedule}.schedule).map(([${day},${time}])=>`);
 const closed=/children:\[([\w$]+)\.open," – ",\1\.close\]/g;
 if([...source.matchAll(closed)].length!==1)throw Error('WITHDRAWAL_CLOSED_HOURS_ANCHOR_DRIFT');
 source=source.replace(closed,(_,time)=>`children:${time}.open&&${time}.close?[${time}.open," – ",${time}.close]:"Closed"`);
 const submit=/const ([\w$]+)=await ([\w$]+)\(\(\)=>([\w$]+)\(([\w$]+)==="agent"\?"agent-withdrawal-request":"withdrawal",\{\.\.\.([\w$]+),key:([\w$]+)\.current\.key\}\)\)/g;
 const submits=[...source.matchAll(submit)];if(submits.length!==1)throw Error('WITHDRAWAL_ERROR_BOUNDARY_DRIFT');
 const key=submits[0][6];
 source=source.replace(submit,(_,result,action,api,method,body,ref)=>`let swWithdrawalFailure=null;const ${result}=await ${action}(async()=>{try{return await ${api}(${method}==="agent"?"agent-withdrawal-request":"withdrawal",{...${body},key:${ref}.current.key})}catch(error){swWithdrawalFailure=error;throw error}})`);
 const generic=/([\w$]+)\("Request was not confirmed\. Check your history before changing it, or retry the same request\."\)/g;
 if([...source.matchAll(generic)].length!==1)throw Error('WITHDRAWAL_ERROR_MESSAGE_DRIFT');
 source=source.replace(generic,(_,setError)=>`([400,403,422].includes(swWithdrawalFailure?.status)&&(${key}.current={payload:"",key:""}),${setError}(swWithdrawalMessage(swWithdrawalFailure)))`);
 return source+'\n'+swWeekSchedule.toString()+'\n'+swWithdrawalMessage.toString()+'\n'+marker+'\n';
}

const TICKET_MARKER='/*sw-assigned-withdrawal-ticket-v2*/';
export async function swCopyWithdrawalCode(value,button){
 let copied=false;
 try{await navigator.clipboard.writeText(String(value));copied=true;}catch{
  const input=document.createElement('textarea');input.value=String(value);input.setAttribute('readonly','');input.style.cssText='position:fixed;left:-9999px';document.body.append(input);input.select();try{copied=document.execCommand('copy');}catch{copied=false;}finally{input.remove();}
 }
 if(copied&&button?.isConnected){button.textContent='Copied';setTimeout(()=>{if(button.isConnected)button.textContent='Copy code';},1600);}
}
export function patchWithdrawalTicketUi(source){
 if(source.includes(TICKET_MARKER))return source.replace('className:"withdrawal-copy-code","aria-label":"Copy withdrawal code"','className:"teal withdrawal-copy-code","aria-label":"Copy withdrawal code"');
 const code=/a\.jsx\("strong",\{className:"withdrawal-ticket-code",children:([\w$]+)\.cash_code\}\)/g;
 const agent=/const ([\w$]+)=([\w$]+)\?\.find\(([\w$]+)=>\3\.id===([\w$]+)\),([\w$]+)=\1\?\.payment/;
 const rows=[...source.matchAll(code)],selected=source.match(agent);
 if(rows.length!==1||!selected)throw Error('WITHDRAWAL_TICKET_UI_ANCHOR_DRIFT');
 const ticket=rows[0][1],name=selected[1],payment=selected[5];
 return source.replace('Withdrawal code (5 letters; legacy tickets use digits)','Withdrawal code')
  .replace('Give your Player ID and this withdrawal code only to your assigned Agent. The amount is reserved from your wallet. Your request remains pending until the Agent confirms cash payment. Keep this ticket until payment is complete.','Give this code and your Player ID only to this Agent. Your balance is reserved until cash payment is confirmed.')
  .replace(code,`a.jsxs("div",{className:"withdrawal-code-row",children:[${name}&&a.jsxs("p",{className:"withdrawal-ticket-agent",children:["Agent: ",[${name}.username||${name}.name,${name}.public_id?"#"+${name}.public_id:null,${payment}?.address].filter(Boolean).join(" · ")]}),a.jsx("strong",{className:"withdrawal-ticket-code",children:${ticket}.cash_code}),a.jsx("button",{type:"button",className:"teal withdrawal-copy-code","aria-label":"Copy withdrawal code",onClick:event=>{void swCopyWithdrawalCode(${ticket}.cash_code,event.currentTarget);},children:"Copy code"})]})`)
  +'\n'+swCopyWithdrawalCode.toString()+'\n'+TICKET_MARKER+'\n';
}

const POLICY_MARKER='/*sw-agent-withdrawal-policy-v1*/';
export function patchAgentWithdrawalPolicy(source){
 if(source.includes(POLICY_MARKER))return source;
 const fetchOptions=/const ([A-Za-z_$][\w$]*)=await ([A-Za-z_$][\w$]*)\("withdrawal-options"\)/g;
 const selected=/\[([A-Za-z_$][\w$]*)\.name,([A-Za-z_$][\w$]*)\?\.city,\2\?\.address\]/g;
 const choices=/\[([A-Za-z_$][\w$]*)\.name,\1\.payment\?\.city,\1\.payment\?\.address\]/g;
 for(const [pattern,name]of[[fetchOptions,'options'],[selected,'selected-agent'],[choices,'agent-choice']])if([...source.matchAll(pattern)].length!==1)throw Error('WITHDRAWAL_POLICY_UI_ANCHOR_DRIFT: '+name);
 return source.replace(fetchOptions,(_,rows,api)=>`const ${rows}=(await ${api}("withdrawal-options")).map(agent=>({...agent,payment:{...agent.payment,min_amount:Math.max(20000,Number.isSafeInteger(agent.payment?.min_amount)?agent.payment.min_amount:20000),max_amount:Math.min(100000000,Number.isSafeInteger(agent.payment?.max_amount)?agent.payment.max_amount:100000000)}})).filter(agent=>agent.payment.min_amount<=agent.payment.max_amount)`)
 .replace(selected,(_,agent,payment)=>`[${agent}.username||${agent}.name,${agent}.public_id?"#"+${agent}.public_id:null,${payment}?.city,${payment}?.address]`)
 .replace(choices,(_,agent)=>`[${agent}.username||${agent}.name,${agent}.public_id?"#"+${agent}.public_id:null,${agent}.payment?.city,${agent}.payment?.address]`)
 +'\n'+POLICY_MARKER+'\n';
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
