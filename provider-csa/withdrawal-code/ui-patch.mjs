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
 if(source.includes(WITHDRAWAL_UI_MARKER))return source;
 let next=source;
 for(const [from,to]of replacements){if(next.split(from).length!==2)throw Error('WITHDRAWAL_UI_TEXT_ANCHOR_DRIFT: '+from);next=next.replace(from,to);}
 if((next.match(new RegExp(codeInput.source,'g'))||[]).length!==1)throw Error('WITHDRAWAL_UI_CODE_INPUT_ANCHOR_DRIFT');
 next=next.replace(codeInput,(_,value,event,setter)=>`"aria-describedby":"withdrawal-code-help",value:${value},onChange:${event}=>${setter}(${event}.target.value.toUpperCase()),inputMode:"text",pattern:"(?:[A-Za-z]{5}|[0-9]{5})",maxLength:5`);
 if((next.match(new RegExp(confirm.source,'g'))||[]).length!==1)throw Error('WITHDRAWAL_UI_CONFIRM_ANCHOR_DRIFT');
 return next.replace(confirm,'$1"Confirm"')+'\n'+WITHDRAWAL_UI_MARKER+'\n';
}
