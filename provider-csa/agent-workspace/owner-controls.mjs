// Reuse existing authenticated editors and endpoint contracts. No new role,
// ledger, grant type or configuration store is introduced by this screen.
export function AWOwnerControls({user,accounts,open,navigate}) {
  const owner=user.role==='owner';
  if(!owner)return null;
  const tools=[
    ['owner-audit','Provider Rounds','Review real ETB movements and open transaction records.'],
    ['owner-gateway','Telebirr / CBE','Manage receiving accounts, verification and deposit reviews.'],
    ...(SWCanFund(user)?[['owner-funding','Admin Credit','Manage your existing funded administrative balance.']]:[]),
    ['owner-permissions','Permissions','Review and edit Agent and Cashier access.'],
    ['owner-accounts','Accounts','Create accounts, assign parents and manage account status.'],
    ['commission-plans','Commission Plans','Manage existing plans and commission payments.'],
    ['credit-lines','Give Credit','Manage funded credit limits.'],
    ['owner-payments','Payment Settings','Manage Agent payment configurations and EPOS.'],
    ['owner-shops','Bet Shops','Manage the existing shop records.'],
    ['owner-sessions','Sessions','Review and revoke your active sessions.'],
    ['owner-telegram','Telegram Bot','Manage the connected support bot.']
  ];
  return AWEl('section',{className:'aw-owner-controls','aria-label':'System management'},
    AWEl('h1',null,'System Management'),
    AWEl('p',{className:'aw-owner-description'},owner?'Manage Superwin accounts, permissions and settings.':'Management controls are available to the Owner.'),
    AWEl('div',{className:'aw-owner-grid'},tools.map(([id,label,description])=>
      AWEl('button',{key:id,type:'button',disabled:!owner,'aria-disabled':!owner,'data-management':id,onClick:()=>owner&&navigate(id)},AWEl(AWIcon,{name:id==='owner-permissions'?'agent':'settings',size:24}),AWEl('strong',null,label),AWEl('span',null,description),!owner&&AWEl('small',null,'Owner only')))),
    owner&&AWEl('div',{className:'aw-owner-links'},
      AWEl('a',{href:'/?owner-tools=1'},'Open all existing Owner tools'),
      AWEl('a',{href:'/operations'},'System overview'),
      AWEl('a',{href:'/management'},'Agent operations')),
    AWEl('div',{className:'aw-owner-payment-actions'},
      AWEl('button',{type:'button',className:'teal',disabled:!AWPlayerPaymentAllowed(user,'deposit'),onClick:()=>open('deposit')},'Deposit to Player'),
      AWEl('button',{type:'button',className:'teal',disabled:!AWPlayerPaymentAllowed(user,'withdraw'),onClick:()=>open('player-withdraw')},'Withdraw from Player')));
}

export function AWOwnerGateway({user,action,busy,navigate}){
 const [tab,setTab]=m.useState('accounts'),[selected,setSelected]=m.useState(null),[reason,setReason]=m.useState(''),[notice,setNotice]=m.useState(''),[keyRevision,setKeyRevision]=m.useState(0),decision=m.useRef(null),locked=m.useRef(false);
 const load=AWUseLoad(user.role==='owner'?'bt-management':null),keys=AWUseLoad(user.role==='owner'?'payment-settings':null),data=load.data;
 if(user.role!=='owner')return null;
 const save=async(fn,message)=>{const result=await action(fn,message);if(result){setNotice(message);load.reload();}return result;};
 async function decide(operation){
  if(locked.current||!selected)return;if(operation==='reject'&&!reason.trim()){setNotice('Enter a reason for rejection.');return;}
  if(decision.current&&(decision.current.operation!==operation||operation==='reject'&&decision.current.reason!==reason.trim())){setNotice('The previous decision is unconfirmed. Retry the same decision before changing it.');return;}
  const body=decision.current||{operation,id:selected.id,key:crypto.randomUUID(),...(operation==='reject'?{reason:reason.trim()}:{})};
  decision.current=body;locked.current=true;
  try{if(await save(()=>ie('bt-management',body),'Deposit review saved.')){setSelected(null);decision.current=null;setReason('');}}finally{locked.current=false;}
 }
 return AWEl('section',{className:'aw-owner-gateway'},AWEl('h1',null,'Telebirr / CBE'),
  AWEl(SRTabs,{label:'Payment administration',items:[['accounts','Receiving accounts'],['reviews','Deposit reviews'],['withdrawals','Cash withdrawals'],['key','Verification API']],value:tab,onChange:value=>{setTab(value);setSelected(null);decision.current=null;setNotice('');}}),
  load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),notice&&AWEl('p',{role:'status'},notice),
  load.loading&&!data&&AWEl(AWLoading,{label:'Loading payment settings'}),
  data?.settings&&tab==='accounts'&&AWEl(Vn,{key:data.settings.revision,label:'Save receiving accounts',busy,onSubmit:values=>save(()=>ie('bt-management',{operation:'settings',telebirr:values.telebirr,cbebirr:values.cbebirr,accountName:values.accountName,revision:data.settings.revision}),'Receiving accounts saved.')},
   AWEl(Ne,{label:'Telebirr receiving number',name:'telebirr',defaultValue:data.settings.telebirr_account,pattern:'0[79][0-9]{8}',required:true,inputMode:'tel'}),
   AWEl(Ne,{label:'CBE Birr receiving number',name:'cbebirr',defaultValue:data.settings.cbebirr_account,pattern:'0[79][0-9]{8}',required:true,inputMode:'tel'}),
   AWEl(Ne,{label:'Account holder',name:'accountName',defaultValue:data.settings.account_name,required:true,maxLength:100})),
  tab==='key'&&AWEl('section',{className:'aw-owner-verification-key'},keys.error&&AWEl('p',{role:'alert'},keys.error),
   keys.data&&AWEl('p',null,keys.data.key_configured?'A verification API key is configured.':'A verification API key has not been configured.'),
   keys.data?.owner_key_management&&data?.settings&&AWEl(Vn,{key:keyRevision,label:'Save verification API key',busy,onSubmit:async values=>{const result=await action(()=>ie('payment-settings',{account:data.settings.telebirr_account,name:data.settings.account_name,key:values.key}),'Verification API key saved.');if(result){setKeyRevision(n=>n+1);keys.reload();}}},
    AWEl(Ne,{label:'Check.et API key',name:'key',type:'password',autoComplete:'off',minLength:12,maxLength:256,placeholder:'Leave blank to retain the current key'})),
   AWEl('p',null,'The key is stored encrypted. Payments still require official receipt verification.')),
  tab==='withdrawals'&&AWEl(m.Fragment,null,AWEl(AWTable,{name:'Cash withdrawals',columns:[AWColumn('id','Request ID',r=>r.id,{required:true,copy:true}),AWColumn('player','Player',r=>r.username),AWColumn('amount','Amount',r=>AWMoney(r.amount_minor)+' ETB'),AWColumn('status','Status',r=>r.status)],rows:data?.withdrawals||[],loading:load.loading,error:load.error,onRefresh:load.reload}),AWEl('button',{type:'button',onClick:()=>navigate('requests')},'Open payment requests')),
  tab==='reviews'&&AWEl(m.Fragment,null,AWEl(AWTable,{name:'Deposit reviews',columns:[AWColumn('id','Request ID',r=>r.id,{required:true,copy:true}),AWColumn('player','Player',r=>r.username),AWColumn('amount','Amount',r=>AWMoney(r.amount_minor)+' ETB'),AWColumn('state','Verification',r=>r.review_state||r.status)],rows:data?.deposits||[],loading:load.loading,error:load.error,onRefresh:load.reload,onOpen:row=>{setSelected(row);setReason('');decision.current=null;}}),
   selected&&AWEl(SWStaffSheet,{title:'Deposit review',busy,onClose:()=>{if(!busy){setSelected(null);decision.current=null;}}},
    AWEl(SRFields,{rows:[['Request ID',selected.id],['Player',selected.username],['Amount',AWMoney(selected.amount_minor)+' ETB'],['Verification',selected.review_state||selected.status]]}),
    AWEl('label',{className:'field'},'Reason',AWEl('textarea',{value:reason,maxLength:500,onChange:e=>setReason(e.target.value)})),
    AWEl('div',{className:'aw-owner-editor-actions'},AWEl('button',{type:'button',disabled:busy||selected.status!=='pending'||selected.review_state!=='VERIFIED',onClick:()=>decide('accept')},'Approve verified deposit'),AWEl('button',{type:'button',disabled:busy||selected.status!=='pending'||selected.review_state==='REJECTED'||!reason.trim(),onClick:()=>decide('reject')},'Reject deposit')))));
}

// Only the existing authenticated Owner sees this editor. The matching server
// independently checks the active session, role, target and confirmation.
export function AWOwnerAccountMaintenance({account,user,onSaved}){
 const [mode,setMode]=m.useState(''),[error,setError]=m.useState(''),[busy,setBusy]=m.useState(false),[receipt,setReceipt]=m.useState(null),locked=m.useRef(false),pending=m.useRef(null);
 if(user.role!=='owner'||!['agent','cashier','player'].includes(account.role))return null;
 const choose=value=>{if(busy)return;pending.current=null;setMode(value);setError('');setReceipt(null);};
 async function submit(event){
  event.preventDefault();if(locked.current)return;const form=event.currentTarget,data=Object.fromEntries(new FormData(form));
  if(mode==='password'&&data.password!==data.password_repeat){setError('The new passwords do not match.');return;}
  const profile=Object.fromEntries(['username','name','email','phone','country','address'].filter(k=>typeof data[k]==='string').map(k=>[k,data[k]]));
  const payload=pending.current||{action:mode,user_id:account.id,request_id:crypto.randomUUID(),confirm_username:data.confirm_username,reason:data.reason,confirmed:data.confirmed==='on',...(mode==='profile'?{profile}:{password:data.password})};
  pending.current=payload;locked.current=true;setBusy(true);setError('');
  try{const result=await ie('owner/account',payload);pending.current=null;form.reset();setMode('');setReceipt(result);await onSaved();}
  catch(value){setError(value.message||'The change could not be confirmed. Retry the same request.');if(value.status>=400&&value.status<500&&![408,429].includes(value.status))pending.current=null;}
  finally{locked.current=false;setBusy(false);}
 }
 const field=(label,name,value,extra={})=>AWEl('label',{key:name,className:'field'},AWEl('span',null,label),AWEl('input',{name,defaultValue:value,...extra}));
 return AWEl('section',{className:'aw-owner-account-maintenance','aria-label':'Owner account maintenance'},
  AWEl('h3',null,'Account Management'),
  AWEl('div',{className:'aw-owner-editor-actions'},AWEl('button',{type:'button',disabled:busy,onClick:()=>choose(mode==='profile'?'':'profile')},'Edit account'),AWEl('button',{type:'button',disabled:busy,onClick:()=>choose(mode==='password'?'':'password')},'Reset password')),
  receipt&&AWEl('p',{role:'status'},receipt.sessions_revoked?'Password updated. This account must sign in again.':'Account saved.'),
  error&&AWEl('p',{role:'alert',className:'aw-error'},error),
  mode&&AWEl('form',{key:mode,className:'aw-owner-editor',onSubmit:submit},
   AWEl('h4',null,mode==='profile'?'Edit '+account.username:'Reset password · '+account.username),
   mode==='profile'?AWEl('div',{className:'aw-owner-editor-fields'},
    field('Username','username',account.username,{required:true,maxLength:40,readOnly:account.role==='player',autoComplete:'off'}),field('Name','name',account.name||'',{required:true,maxLength:80}),
    field('Email','email',account.email||'',{type:'email',maxLength:120}),field('Phone','phone',account.phone||'',{maxLength:30,readOnly:account.role==='player'}),
    field('Country','country',account.country||'',{maxLength:50}),field('Address','address',account.address||'',{maxLength:400})):
    AWEl('div',{className:'aw-owner-editor-fields'},field('New password','password','',{type:'password',required:true,minLength:12,maxLength:128,autoComplete:'new-password'}),field('Repeat new password','password_repeat','',{type:'password',required:true,minLength:12,maxLength:128,autoComplete:'new-password'})),
   field('Reason for this change','reason','',{required:true,minLength:5,maxLength:300}),field('Confirm current username','confirm_username','',{required:true,autoComplete:'off',maxLength:40,placeholder:account.username}),
   AWEl('label',{className:'aw-owner-confirm'},AWEl('input',{type:'checkbox',name:'confirmed',required:true}),'I confirm this account change.'),
   mode==='password'&&AWEl('p',null,'Resetting the password ends only this account’s current sessions.'),
   AWEl('button',{type:'submit',className:'teal',disabled:busy},busy?'Saving…':mode==='profile'?'Save account':'Reset password'),AWEl('button',{type:'button',disabled:busy,onClick:()=>choose('')},'Cancel')));
}

export function AWOwnerAudit({user,navigate}){
 const [period,setPeriod]=m.useState('day'),load=AWUseLoad(user.role==='owner'?'dashboard/overview?period='+period:null);
 if(user.role!=='owner')return null;
 const official=load.data?.officialBackend;
 return AWEl('section',{className:'aw-owner-audit','aria-label':'Official provider ETB ledger'},
  AWEl('h1',null,'Provider Rounds'),AWEl(SRTabs,{label:'Report period',items:[['day','Daily'],['month','Monthly']],value:period,onChange:setPeriod}),
  AWEl('button',{type:'button',onClick:load.reload,disabled:load.loading},'Refresh'),
  load.loading&&!official&&AWEl(AWLoading,{label:'Loading provider ledger'}),load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),
  official&&AWEl(m.Fragment,null,AWEl(SRFields,{rows:[['Currency','ETB'],['Bet amount',AWMoney(official.netBetsMinor)+' ETB'],['Paid amount',AWMoney(official.netPayoutsMinor)+' ETB'],['GGR',AWMoney(official.netGgrMovementMinor)+' ETB'],['Debit transactions',official.debitMovementCount],['Credit transactions',official.creditMovementCount],['Rollbacks',official.reversalMovementCount],['Round IDs observed',official.roundIdsSeenCount],['Movements without Round ID',official.movementsWithoutRoundIdCount]]}),
   AWEl('p',null,'Amounts are recorded provider movements. A final win/loss count requires the provider’s closed-round result.'),
   AWEl('button',{type:'button',onClick:()=>navigate('transactions')},'Open transaction records'),AWEl('button',{type:'button',onClick:()=>navigate('bet-history')},'Open bet history')));
}

export function AWOwnerPermissions({user,accounts,busy,action,payment=false}) {
  const candidates=accounts.filter(row=>['agent','cashier'].includes(row.role));
  const [selected,setSelected]=m.useState('');
  const target=candidates.find(row=>String(row.id)===selected);
  const load=AWUseLoad(user.role==='owner'&&target?'account-detail?id='+encodeURIComponent(target.id):null);
  if(user.role!=='owner')return AWEl('p',{className:'aw-owner-locked'},'Owner access required.');
  return AWEl('section',{className:'aw-owner-permissions'},
    AWEl('h1',null,payment?'Payment Settings':'Permissions Management'),
    AWEl('label',{className:'aw-owner-account-selector'},'Agent / Cashier',AWEl('select',{'aria-label':'Manage account',value:selected,onChange:event=>setSelected(event.target.value)},
      AWEl('option',{value:''},'Select an account'),candidates.map(row=>AWEl('option',{key:row.id,value:String(row.id)},row.username+' · '+row.public_id)))),
    load.loading&&AWEl(AWLoading,{label:'Loading account permissions'}),load.error&&AWEl('p',{role:'alert'},load.error),
    load.data&&target&&AWEl('div',{key:target.id,className:'aw-config-panel'},
      AWEl('h2',null,target.username+' · '+target.public_id),
      payment?AWEl(AWPaymentInfo,{account:load.data.user,user,action,busy}):AWEl(m.Fragment,null,
        AWEl('h3',null,'General Permissions'),AWEl(T1,{detail:load.data,user,action,busy,onSaved:load.reload}),
        AWEl('h3',null,'Agent and Player Access'),AWEl(T1,{additional:true,detail:load.data,user,action,busy,onSaved:load.reload}))));
}

export function AWOwnerAccounts({user,accounts,busy,action,openAccount,onRefresh}) {
  const [creating,setCreating]=m.useState(false);
  if(user.role!=='owner')return AWEl('p',null,'Owner access required.');
  return AWEl('section',{className:'aw-owner-accounts'},
    AWEl('h1',null,'Accounts'),AWEl('button',{type:'button',className:'teal',onClick:()=>setCreating(value=>!value)},creating?'Cancel':'Create account'),
    creating&&AWEl(Ct,{button:'Create',busy,onSubmit:async values=>{if(await action(()=>ie('users',values),'Account created.')){setCreating(false);onRefresh();}}},
      AWEl(Ne,{label:'Username',name:'username',required:true,maxLength:40}),
      AWEl(Ne,{label:'First / Last name',name:'name',required:true}),
      AWEl(Ne,{label:'Password',name:'password',type:'password',autoComplete:'new-password',minLength:8,maxLength:128,required:true}),
      AWEl(Ne,{label:'Role'},AWEl('select',{name:'role'},[['agent','Agent / Sub-agent'],['player','Player'],['cashier','Cashier']].map(([value,label])=>AWEl('option',{key:value,value},label))))),
    AWEl('div',{className:'aw-owner-account-list'},accounts.map(row=>AWEl('article',{key:row.id},
      AWEl('button',{type:'button',onClick:()=>openAccount(row)},AWEl('strong',null,row.username),AWEl('span',null,row.public_id+' · '+row.role)),
      row.role!=='owner'&&AWEl('button',{type:'button',disabled:busy,onClick:async()=>{if(await action(()=>ie('user-status',{id:row.id,status:row.status==='active'?'blocked':'active'}),'Status updated.'))onRefresh();}},row.status==='active'?'Block account':'Activate account')))));
}
