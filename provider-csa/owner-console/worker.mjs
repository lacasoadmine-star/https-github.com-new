// Authenticated Owner console extension for the existing Agent presentation.
import previous from './worker.mjs';

function SWOwnerTools({user,navigate}){
 const el=AWEl;
 const [expanded,setExpanded]=m.useState(false),[busy,setBusy]=m.useState(false);
 const [message,setMessage]=m.useState(''),lock=m.useRef(false);
 const owner=user.role==='owner',active=owner&&expanded;
 const report=AWUseLoad(active?'control-center?section=operations':null);
 const daily=AWUseLoad(active?'control-center?section=cashback':null);
 if(!owner)return null;
 const d=report.data,cb=daily.data;
 function refresh(){report.reload();daily.reload()}
 const btn=(label,fn)=>el('button',{type:'button',onClick:fn,disabled:busy},label);
 const amount=n=>AWMoney(n)+' ETB';
 const percent=(wins,stakes)=>Number(stakes)>0?(Number(wins)*100/Number(stakes)).toFixed(1)+'%':Number(wins)?'No stake':'—';
 const input=(label,name,props)=>el('label',null,label,el('input',{required:true,name,...props}));
 async function send(e,op){
  e.preventDefault();
  if(lock.current)return;
  const form=e.currentTarget,f=new FormData(form);
  const body=op==='limits'?{operation:op,value:f.has('enabled'),percentage:Number(f.get('hour')),amount:Number(f.get('day'))}:
   op==='reserve'?{operation:op,value:true,amount:f.get('amount')}:
   {operation:op,action:f.get('destination'),value:d.targets[f.get('destination')],description:f.get('text')};
  const prompt=op==='reserve'?'Move '+body.amount+' ETB from your wallet to the house reserve?':
   op==='post'?'Send this post to '+body.value+'?':body.value?'Apply these limits to new game launches?':'Turn off launch limits?';
  if(!window.confirm(prompt))return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([user.id,body])));
   const slot='owner-action:'+Array.from(new Uint8Array(bytes)).join('-');
   body.key=sessionStorage.getItem(slot)||crypto.randomUUID();
   sessionStorage.setItem(slot,body.key);
   const result=await ie('control-center',body);
   if(result?.status==='Rejected'){sessionStorage.removeItem(slot);setMessage('Telegram rejected the post. Check the destination and bot permissions.');return}
   if(!result?.ok){setMessage('Delivery unconfirmed. Check Telegram before sending again.');return}
   sessionStorage.removeItem(slot);
   if(op!=='limits')form.reset();
   setMessage(op==='reserve'?'Reserve funded.':op==='limits'?'Launch limits saved.':'Post sent.');
   refresh();
  }catch(error){setMessage(error.message||'Could not confirm. Retry the same action.')}
  finally{lock.current=false;setBusy(false)}
 }
 const submit=label=>el('button',{type:'submit',disabled:busy},label);
 const targets=d?.targets?['channel','group'].filter(k=>d.targets[k]):[];
 return el('details',{className:'sw-finance-page sw-owner-ops',onToggle:e=>setExpanded(e.currentTarget.open)},
  el('style',null,`
   .sw-owner-ops{border:1px solid #dce5ec;border-radius:10px;background:#f8fbfc;margin:12px 0!important;font-size:14px!important;overflow-wrap:anywhere}
   .sw-owner-ops summary{font-weight:600;color:#006478;cursor:pointer;line-height:1.6;padding:6px}
   .sw-owner-ops section{border-top:1px solid #dce5ec;padding:16px 0 8px;margin:12px 0 0}
   .sw-owner-ops h3,.sw-owner-ops h4{font-weight:600!important;font-size:16px!important;margin:0 0 10px!important}
   .sw-owner-ops h4{margin:14px 0 8px!important;font-size:14px!important}
   .sw-owner-ops p{margin:6px 0 12px!important;color:#455368;line-height:1.5}
   .sw-owner-ops [role=status]{font-weight:600;color:#006478;background:#def5ed;border-radius:6px;padding:10px}
   .sw-owner-ops label{color:#455068!important;min-width:0!important}
   .sw-owner-ops .sw-finance-filters{margin-top:10px}
   .sw-owner-ops label:has(input[type=checkbox]){display:flex!important;flex-direction:row;gap:8px;align-items:center;min-height:44px;font-size:14px}
   .sw-owner-ops label input[type=checkbox]{width:22px!important;height:22px!important;min-height:22px!important;min-width:22px!important;accent-color:#047287}
   .sw-owner-ops table{border-collapse:collapse;width:100%;font-size:13px;white-space:nowrap}
   .sw-owner-ops th,.sw-owner-ops td{padding:9px 8px;text-align:left;border-bottom:1px solid #dce5ec}
   .sw-owner-ops th{background:#e4eff4;color:#23425a}
   .sw-owner-ops button[type=submit]{background:#006d80!important;color:white!important;min-height:42px}
  `),
  el('summary',null,'Game limits, reserve, cashback & Telegram'),
  expanded&&el(m.Fragment,null,
   el('div',{className:'sw-finance-filters'},btn('Refresh',refresh),btn('All Agents',()=>navigate('agents')),
    btn('Pay Commission',()=>navigate('commission-plans')),btn('Give Credit',()=>navigate('credit-lines')),
    btn('Deposit History',()=>navigate('history')),btn('User Transactions',()=>navigate('transactions'))),
   message&&el('p',{role:'status'},message),
   report.error&&el('p',{role:'alert'},report.error),
   report.loading&&!d&&el(AWLoading),
   d&&el(m.Fragment,null,
    el('section',null,el('h3',null,'House reserve · '+amount(d.reserve)),
     el('form',{className:'sw-finance-filters',onSubmit:e=>send(e,'reserve')},
      input('From Owner wallet (ETB)','amount',{type:'number',step:'.01',min:'.01',max:'9999999999.99'}),submit('Add Reserve'))),
    el('section',null,el('h3',null,'Payout limits · GMT+3'),
     el('p',null,'At the selected payout-to-stake ratio, new launches for that game pause. Zero pauses all new launches. Active games and winnings continue.'),
     el('form',{className:'sw-finance-filters',key:JSON.stringify(d.policy),onSubmit:e=>send(e,'limits')},
      input('Hourly %','hour',{type:'number',min:0,max:100,defaultValue:d.policy.hour}),
      input('Daily %','day',{type:'number',min:0,max:100,defaultValue:d.policy.day}),
      el('label',null,el('input',{type:'checkbox',name:'enabled',defaultChecked:d.policy.enabled}),' Enabled'),submit('Save limits')),
     el('h4',null,'Highest payouts today · '+d.paused+' paused'),
     el('div',{style:{overflowX:'auto'}},el('table',null,
      el('thead',null,el('tr',null,['Game ID','Paid today','Hour','Day','Launch'].map(x=>el('th',{key:x},x)))),
      el('tbody',null,d.games.map(g=>el('tr',{key:g.game_id},el('td',null,g.game_id),el('td',null,amount(g.day_wins)),
       el('td',null,percent(g.hour_wins,g.hour_bets)),el('td',null,percent(g.day_wins,g.day_bets)),el('td',null,g.paused?'Paused':'Open'))))))),
    el('section',null,el('h3',null,'Telegram'),
     d.telegramReady&&targets.length?el('form',{className:'sw-finance-form',onSubmit:e=>send(e,'post')},
      el('label',null,'Destination',el('select',{name:'destination'},targets.map(k=>el('option',{key:k,value:k},(k==='channel'?'Channel':'Group')+' · '+d.targets[k])))),
      el('label',null,'Message',el('textarea',{name:'text',required:true,maxLength:1000,rows:3})),submit('Send post')):
      el('p',null,'Configure a channel or group and bot access first.'),
     d.sent&&el('p',null,'Last '+d.sent.destination+' post · '+d.sent.status+' · '+AWDisplayDate(d.sent.created_at)))),
   el('section',null,el('h3',null,'Daily cashback'),
    daily.error&&el('p',{role:'alert'},daily.error),
    cb&&el(m.Fragment,null,el('p',null,cb.day+' · '+Number(cb.rate)/100+'% · '+cb.eligible+' eligible · '+cb.pending+' pending'),
     el('p',null,'Expected '+amount(cb.due)+' · Posted '+amount(cb.paid)+' · '+cb.discrepancies+' to review'),
     el('p',null,'Expected cashback is zero after a win or withdrawal.')))));
}

function replace(source,anchor,next){
 if(source.split(anchor).length!==2)throw Error('Owner presentation changed');
 return source.replace(anchor,()=>next);
}
export function extend(source){
 const entry='AWEl(AWControlCenter,{user,action}),';
 source=replace(source,entry,"AWEl(SWOwnerTools,{user,navigate}),"+entry);
 const control='function AWControlCenter(';
 source=replace(source,control,SWOwnerTools.toString()+'\n'+control);
 const payment=source.indexOf('function SRPaymentFields(');
 if(payment<0)throw Error('Missing payment fields');
 const end=source.indexOf('function SRRange(',payment);
 source=source.slice(0,payment)+replace(source.slice(payment,end),"['Transaction State',SRState(row.status)]","['Transaction State',row.display_status||SRState(row.status)]")+source.slice(end);
 source=replace(source,"['Payment Method','Transaction Date','Transaction State','Player External ID','Amount','Currency']","['Transaction ID','Payment Method','Transaction Date','Transaction State','Player External ID','Amount','Currency']");
 const i=source.indexOf('function AWTransactions('),j=source.indexOf('function ',i+20);
 if(i<0||j<=i)throw Error('Missing transactions');
 let tx=source.slice(i,j);
 tx=replace(tx,"'Transaction Group Id',row=>row.group_id","'Transaction ID',row=>row.transaction_id||row.group_id");
 tx=replace(tx,"'Amount (Br)'","'Amount (ETB)'");
 tx=replace(tx,"AWColumn('participants'","...(user.role==='owner'?[AWColumn('player','Player ID',row=>row.player_external_id||'—',{copy:true}),AWColumn('posted','Status',row=>row.display_status||'—')]:[]),AWColumn('participants'");
 tx=replace(tx,"['group','date','amount','type','participants']","['group','date','amount','type','player','posted','participants']");
 source=source.slice(0,i)+tx+source.slice(j);
 source=replace(source,"['history','Payment History','View deposit and withdrawal history.']","['history','Deposit History','View deposit and withdrawal history.']");
 const credit="AWColumn('balance','Balance ETB',r=>AWMoney(r.balance)),";
 source=replace(source,credit,credit+"AWColumn('capacity','Credit line ETB',r=>AWMoney(r.credit_capacity)),AWColumn('drawn','Credit used ETB',r=>AWMoney(r.credit_outstanding)),");
 source=replace(source,"'status','balance','upline','downline'","'status','balance','capacity','drawn','upline','downline'");
 return replace(source,"'Block account':'Activate account'",'"Don’t Allow":"Allow"');
}
export default {async fetch(request,env,ctx){
 const head=request.method==='HEAD';
 const response=await previous.fetch(head?new Request(request,{method:'GET'}):request,env,ctx);
 if(response.status!==200||new URL(request.url).pathname!=='/assets/agent-reference-v2134.js'||!response.headers.has('x-sw-workspace'))return head?new Response(null,response):response;
 const source=await response.text(),headers=new Headers(response.headers);
 let result=source;
 try{result=extend(source);headers.set('x-sw-owner-operations','r1')}catch{console.warn('Owner presentation source changed')}
 for(const key of ['content-length','content-encoding','etag'])headers.delete(key);
 return new Response(head?null:result,{headers,status:response.status});
}};
