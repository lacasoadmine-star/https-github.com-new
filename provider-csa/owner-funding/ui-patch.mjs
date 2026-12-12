export const FUNDING_UI_MARKER='/*sw-lacaso-credit-v2*/';

export function SWFundingMessage(value){const text=String(value||'');if(/^Maalgelinta/.test(text))return 'Credit could not be confirmed. Retry the same request.';if(/^Geli tiro ETB/.test(text))return 'Enter a valid ETB amount with at most two decimals.';if(/^Tirada waa inay/.test(text))return 'Amount must be between 0.01 and 10,000,000,000 ETB.';return text;}

export function SWCanFund(user){return user?.role==='owner'&&(!user.status||user.status==='active')&&user.username==='lacaso'&&String(user.public_id)==='100002';}

export function SWFundingAmount(value){
 const text=value.trim();
 if(!/^(?:\d{1,11}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,2})?$/.test(text))throw Error('Enter a valid amount, for example 1,000,000.');
 const amount=text.replaceAll(',','');
 if(Number(amount)<0.01||Number(amount)>10000000000)throw Error('Amount must be between 0.01 and 10,000,000,000 ETB.');
 return amount;
}

// Uses the existing application's React runtime, session API, balance refresh,
// menu and transfer sheet. No second account or wallet is introduced.
export function SWOwnerFunding({user,refresh,onTransfer}){
 if(!SWCanFund(user))return null;
 const [state,setState]=m.useState(null),[amount,setAmount]=m.useState(''),[notes,setNotes]=m.useState('');
 const [review,setReview]=m.useState(false),[busy,setBusy]=m.useState(false),[error,setError]=m.useState(''),[receipt,setReceipt]=m.useState(null);
 const pending=m.useRef(null),locked=m.useRef(false),storage='sw-owner-funding-pending:'+user.id;
 const money=value=>(Number(value||0)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const load=()=>ie('owner-funding').then(setState).catch(e=>setError(SWFundingMessage(e.message)));
 m.useEffect(()=>{load();try{const old=JSON.parse(sessionStorage.getItem(storage));if(old&&typeof old.amount==='string'&&typeof old.notes==='string'&&typeof old.key==='string'){pending.current=old;setAmount(old.amount);setNotes(old.notes);setReview(true);setError('A previous request is awaiting confirmation. Select Yes, continue to retrieve its one-time receipt.');}}catch{}},[user.id]);
 Pl(load,!busy);
 async function confirm(){
  if(locked.current||!state)return;locked.current=true;setBusy(true);setError('');setReceipt(null);
  const payload=pending.current||{amount,notes,key:crypto.randomUUID(),confirmed:true};pending.current=payload;
  try{sessionStorage.setItem(storage,JSON.stringify(payload));}catch{}
  try{
   const result=await ie('owner-funding',payload);setState(result);setReceipt(result.receipt);pending.current=null;
   try{sessionStorage.removeItem(storage);}catch{}
   setAmount('');setNotes('');setReview(false);
   await refresh();
  }catch(e){
   setError(SWFundingMessage(e.message));
   if(e.status>=400&&e.status<500&&e.status!==408&&e.status!==429){pending.current=null;try{sessionStorage.removeItem(storage);}catch{}setReview(false);}
  }finally{locked.current=false;setBusy(false);}
 }
 const input=(label,props)=>a.jsxs('label',{className:'field',children:[a.jsx('span',{children:label}),a.jsx('input',props)]});
 return a.jsxs('section',{className:'management-page owner-funding-page',children:[
  a.jsx('h1',{children:'Admin credit'}),
  a.jsx('p',{children:'Create internal administrative credit in your existing management balance.'}),
  a.jsxs('section',{className:'white-card','aria-label':'Game credit and packages',children:[
   a.jsx('h2',{children:'Game credit & packages'}),
   a.jsx('p',{children:'View the current studio prepaid balance, available top-ups and packages in your provider account.'}),
   a.jsx('a',{className:'teal',href:'https://casinosoftwareaggregator.com/portal/',target:'_blank',rel:'noopener noreferrer',children:'Open provider credit & packages'}),
   a.jsx('p',{children:'Administrative ETB credit is recorded separately from prepaid provider funds and customer deposits.'}),
   a.jsxs('div',{className:'row',style:{flexWrap:'wrap',gap:12},children:[a.jsx('a',{href:'#page=owner-audit',children:'Game movements'}),a.jsx('a',{href:'#page=bet-history',children:'Bet history'}),a.jsx('a',{href:'#page=transactions',children:'Transactions'})]})
  ]}),
  error&&a.jsx('p',{role:'alert',children:error}),
  !state&&a.jsx('button',{className:'teal',disabled:busy,onClick:load,children:'Refresh balance'}),
  state&&a.jsxs(a.Fragment,{children:[
   a.jsxs('div',{className:'white-card',children:[a.jsx('h2',{children:state.owner.username+' · '+state.owner.public_id}),a.jsx('p',{children:'Current balance'}),a.jsx('strong',{style:{fontSize:'28px'},children:money(state.balance_minor)+' ETB'})]}),
   receipt&&a.jsxs('div',{className:'white-card',role:'status',children:[a.jsx('h2',{children:'Successful'}),a.jsx('p',{children:'+'+money(receipt.amount_minor)+' ETB was added to your balance.'})]}),
   a.jsxs('div',{className:'white-card',children:[
    a.jsx('h2',{children:review?'Confirm credit':'Add credit'}),
    review?a.jsxs('div',{children:[a.jsx('p',{children:'Owner: '+state.owner.username+' · '+state.owner.public_id}),a.jsx('p',{children:'Amount to add: '+money(Math.round(Number(amount)*100))+' ETB'}),a.jsx('p',{children:pending.current?'Retry the same request to retrieve its receipt.':'Balance after: '+money(Number(state.balance_minor)+Math.round(Number(amount)*100))+' ETB'}),notes&&a.jsx('p',{children:notes}),a.jsxs('div',{className:'row',style:{flexWrap:'wrap',gap:12},children:[a.jsx('button',{className:'teal',disabled:busy,onClick:confirm,children:busy?'Confirming…':'Yes, continue'}),!pending.current&&a.jsx('button',{disabled:busy,onClick:()=>setReview(false),children:'Edit amount'})]})]}):
    a.jsxs('form',{onSubmit:e=>{e.preventDefault();setError('');setReceipt(null);try{setAmount(SWFundingAmount(amount));setReview(true);}catch(error){setError(SWFundingMessage(error.message));}},children:[
     input('Amount to add (ETB)',{name:'amount',type:'text',inputMode:'decimal',placeholder:'1,000,000',maxLength:20,required:true,value:amount,onChange:e=>setAmount(e.target.value)}),
     input('Notes (optional)',{name:'notes',maxLength:300,value:notes,onChange:e=>setNotes(e.target.value)}),
     a.jsx('p',{children:'This creates one internal administrative allocation in your current balance, with a recorded receipt.'}),
     a.jsx('button',{className:'teal',type:'submit',disabled:busy,children:'Review'})
    ]})
   ]}),
   a.jsxs('div',{className:'white-card',children:[a.jsx('h2',{children:'Transfer credit'}),a.jsx('p',{children:'Transfer credit from your existing balance to agents and players.'}),a.jsxs('div',{className:'row',style:{flexWrap:'wrap',gap:12},children:[a.jsx('button',{className:'teal',disabled:busy,onClick:()=>onTransfer('agent'),children:'To Agent'}),a.jsx('button',{className:'teal',disabled:busy,onClick:()=>onTransfer('player'),children:'To Player'})]})]}),
   a.jsxs('div',{className:'white-card',children:[a.jsx('h2',{children:'Credit history'}),!state.history.length?a.jsx('p',{children:'No credit has been added from this page yet.'}):state.history.map(row=>a.jsxs('article',{style:{padding:'14px 0',borderBottom:'1px solid #eee',overflowWrap:'anywhere'},children:[a.jsx('strong',{children:'+'+money(row.amount_minor)+' ETB'}),a.jsx('p',{children:new Date(row.created_at).toLocaleString()}),a.jsx('p',{children:'Balance after: '+money(row.after_minor)+' ETB'}),row.notes&&a.jsx('p',{children:row.notes}),a.jsx('small',{children:row.transfer_id})]},row.transfer_id))]})
  ]})
 ]});
}

export function patchOwnerFundingUi(source){
 if(source.includes(FUNDING_UI_MARKER))return source;
 const changes=[
  ['...d?.role==="owner"?[["tournaments",nc,"Tournaments"]','...SWCanFund(d)?[["owner-funding",Yn,"Admin credit"]]:[],...d?.role==="owner"?[["tournaments",nc,"Tournaments"]'],
  ['h==="dashboard"&&a.jsxs(a.Fragment,{children:[','h==="dashboard"&&a.jsxs(a.Fragment,{children:[SWCanFund(d)&&a.jsxs("div",{className:"white-card",children:[a.jsx("h2",{children:"Admin credit"}),a.jsx("p",{children:"Lacaso · ID 100002"}),a.jsx("button",{className:"teal",onClick:()=>Je("owner-funding"),children:"Add credit"})]}),'],
  ['h==="credit-lines"&&a.jsx(N1,{user:d,action:ve,busy:D})','h==="owner-funding"&&SWCanFund(d)&&a.jsx(SWOwnerFunding,{user:d,refresh:xt,onTransfer:role=>Ee("transfer",{targetRole:role})},d.id),h==="credit-lines"&&a.jsx(N1,{user:d,action:ve,busy:D})']
 ];
 for(const [from,to]of changes){if(source.split(from).length!==2)throw Error('OWNER_FUNDING_UI_ANCHOR_DRIFT');source=source.replace(from,to);}
 return source+'\n'+SWCanFund.toString()+'\n'+SWFundingMessage.toString()+'\n'+SWFundingAmount.toString()+'\n'+SWOwnerFunding.toString()+'\n'+FUNDING_UI_MARKER+'\n';
}

