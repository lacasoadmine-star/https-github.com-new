export * from '../owner-management-20261211/ui.mjs';
// Reuse existing authenticated editors and endpoint contracts. No new role,
// ledger, grant type or configuration store is introduced by this screen.
export function AWOwnerControls({user,accounts,open,navigate,action}) {
  const owner=user.role==='owner';
  if(!owner)return null;
  const tools=[
    ['owner-overview','Owner Overview','Players, registrations, recent activity and payments.'],
    ['owner-activity','Management History','Review account changes and payment decisions.'],
    ['agents','All Agents','Create and manage all Agent accounts and payment addresses.'],
    ['players','All Players','Find every Player, wallet and deposit Agent.'],
    ['requests','Payment Requests','Review deposits, withdrawals and pending requests.'],
    ['transactions','User Transactions','Search transaction IDs and all participants.'],
    ['history','Payment History','View deposit and withdrawal history.'],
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
    AWEl(AWControlCenter,{user,action}),
    AWEl('div',{className:'aw-owner-grid'},tools.map(([id,label,description])=>
      AWEl('button',{key:id,type:'button',disabled:!owner,'aria-disabled':!owner,'data-management':id,onClick:()=>owner&&navigate(id)},AWEl(AWIcon,{name:id==='owner-permissions'?'agent':'settings',size:24}),AWEl('strong',null,label),AWEl('span',null,description),!owner&&AWEl('small',null,'Owner only')))),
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
  AWEl(SRTabs,{label:'Payment administration',items:[['accounts','Receiving accounts'],['reviews','Deposit reviews'],['withdrawals','Cash withdrawals'],['key','Verification API'],['staff','Staff Access']],value:tab,onChange:value=>{setTab(value);setSelected(null);decision.current=null;setNotice('');}}),
  tab==='staff'&&AWEl(AWOwnerPaymentDelegation,{user,action,busy,onSaved:load.reload}),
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
  AWEl('h3',null,'Account Management'),AWEl(AWOwnerAccess,{account,user,onSaved}),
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
  const [query,setQuery]=m.useState(''),[search,setSearch]=m.useState(''),[selected,setSelected]=m.useState('');
  const directory=AWUseLoad(user.role==='owner'?'owner/directory?role=staff&q='+encodeURIComponent(search):null);
  const candidates=directory.data?.accounts||accounts.filter(row=>['agent','cashier'].includes(row.role));
  const target=candidates.find(row=>String(row.id)===selected);
  const load=AWUseLoad(user.role==='owner'&&target?'account-detail?id='+encodeURIComponent(target.id):null);
  if(user.role!=='owner')return AWEl('p',{className:'aw-owner-locked'},'Owner access required.');
  return AWEl('section',{className:'aw-owner-permissions'},
    AWEl('h1',null,payment?'Payment Settings':'Permissions Management'),
    AWEl('form',{className:'aw-owner-directory-search',onSubmit:e=>{e.preventDefault();setSearch(query.trim());setSelected('');}},AWEl('label',null,'Find Agent by username or ID',AWEl('input',{value:query,maxLength:80,onChange:e=>setQuery(e.target.value)})),AWEl('button',{type:'submit'},'Search')),directory.error&&AWEl('p',{role:'alert'},directory.error),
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

export function AWOwnerDirectory({user,kind='all',busy,action,openAccount,navigate,open}){
 const [query,setQuery]=m.useState(''),[search,setSearch]=m.useState(''),[after,setAfter]=m.useState('0'),[back,setBack]=m.useState([]),[creating,setCreating]=m.useState(false),[notice,setNotice]=m.useState(''),[preview,setPreview]=m.useState(null);
 const [tier,setTier]=m.useState(''),[parent,setParent]=m.useState('');
 const role=parent?'all':kind==='players'?'player':kind==='agents'?'staff':'all';
 const params=new URLSearchParams({role,q:search,after,...tier&&{tier},...parent&&{parent}});
 const load=AWUseLoad(user.role==='owner'?'owner/directory?'+params:null),data=load.data;
 function filter(nextParent,nextTier,nextSearch) {
  setParent(nextParent);setTier(nextTier);setSearch(nextSearch);setAfter('0');setBack([]);
 }
 const locked=m.useRef(false),[saving,setSaving]=m.useState(false);
 if(user.role!=='owner')return null;
 async function create(values){
  if(locked.current)return;locked.current=true;setSaving(true);setNotice('');
  try{
   const target=await ie('users',values);setCreating(false);
   const profile=Object.fromEntries(['address','country',...(values.role==='player'?[]:['phone'])].filter(k=>values[k]?.trim()&&values[k].trim()!==String(target[k]||'')).map(k=>[k,values[k].trim()]));
   if(Object.keys(profile).length&&target.id&&target.username){try{await ie('owner/account',{action:'profile',user_id:target.id,request_id:crypto.randomUUID(),confirm_username:target.username,reason:'Owner entered contact details during account creation',confirmed:true,profile});Object.assign(target,profile);}catch{setNotice('Account created. Open Edit account to save its contact details.');}}
   load.reload();if(target.id)openAccount(target);
  }catch(e){setNotice(e.message||'Account creation could not be confirmed. Search its username before trying again.');}
  finally{locked.current=false;setSaving(false);}
 }
 return AWEl('section',{className:'aw-owner-directory','aria-label':'Owner account directory'},AWEl('header',{className:'om-directory-heading'},AWEl('h1',null,kind==='players'?'Players':kind==='agents'?'Agents':'Accounts'),AWEl('button',{type:'button',className:'teal',onClick:()=>setCreating(v=>!v)},creating?'Close':'+ Create')),
  AWEl('details',{className:'om-account-actions'},AWEl('summary',null,'Manage accounts'),AWEl('div',{className:'aw-owner-editor-actions'},
   AWEl('button',{type:'button',onClick:()=>open('agent-transfer')},'Transfer to Agent'),AWEl('button',{type:'button',onClick:()=>open('agent-withdraw')},'Withdraw from Agent'),AWEl('button',{type:'button',onClick:()=>navigate('commission-plans')},'Pay Commission'),AWEl('button',{type:'button',onClick:()=>navigate('credit-lines')},'Give Credit'),AWEl('button',{type:'button',onClick:()=>navigate('owner-permissions')},'Manage Permissions'))),
  notice&&AWEl('p',{role:'alert'},notice),
  creating&&AWEl(Ct,{button:'Save account',busy:busy||saving,onSubmit:create},
   AWEl(Ne,{label:'Username / Player phone',name:'username',required:true,maxLength:40}),AWEl(Ne,{label:'Full name',name:'name',required:true,maxLength:80}),AWEl(Ne,{label:'Password',name:'password',type:'password',autoComplete:'new-password',minLength:12,maxLength:128,required:true}),
   AWEl(Ne,{label:'Role'},AWEl('select',{name:'role',defaultValue:kind==='players'?'player':'agent'},[['agent','Agent'],['cashier','Cashier'],['player','Player']].map(([value,label])=>AWEl('option',{key:value,value},label)))),
   AWEl(Ne,{label:'Phone / Telebirr support number',name:'phone',maxLength:30}),AWEl(Ne,{label:'Address',name:'address',maxLength:400}),AWEl(Ne,{label:'Country',name:'country',maxLength:50}),
   AWEl('p',null,'The account opens with its existing role defaults. Review Permissions and Payment Settings in its account details.')),
  AWEl('form',{className:'aw-owner-directory-search',onSubmit:e=>{e.preventDefault();filter(parent,tier,query.trim());}},AWEl('label',null,'Username, name or Player / Agent ID',AWEl('input',{value:query,maxLength:80,onChange:e=>setQuery(e.target.value)})),AWEl('button',{type:'submit'},'Search all accounts')),
  AWEl('div',{className:'om-directory-filters'},
   AWEl('div',{className:'aw-owner-editor-actions','aria-label':'Directory view'},
    AWEl('button',{type:'button','aria-pressed':!parent,onClick:()=>filter('',tier,search)},'All accounts'),
    AWEl('button',{type:'button','aria-pressed':Boolean(parent),onClick:()=>filter('root','',search)},'Hierarchy')),
   kind!=='players'&&AWEl('label',null,'Tier ',AWEl('select',{value:tier,
    onChange:event=>filter(parent,event.target.value,search)},
    [['','All tiers'],['master_agent','Master Agent'],['super_agent','Super Agent'],['agent','Agent'],['sub_agent','Sub-Agent']]
     .map(([value,label])=>AWEl('option',{key:value,value},label))))),
  data?.counts&&AWEl('div',{className:'om-directory-counts','aria-label':'Account totals'},
   [['Players','players'],['Master','master_agents'],['Super','super_agents'],['Agents','regular_agents'],['Sub-agents','sub_agents']]
    .filter(([,key])=>data.counts[key]!==undefined)
    .map(([label,key])=>AWEl('span',{key},label+' ',AWEl('strong',null,data.counts[key])))),
  parent&&AWEl('nav',{className:'aw-owner-editor-actions','aria-label':'Upline'},
   AWEl('button',{type:'button',onClick:()=>filter('root','',search)},'Top level'),
   ...(data?.trail||[]).map(row=>AWEl('button',{key:row.id,type:'button',
    'aria-current':row.id===parent?'location':undefined,onClick:()=>filter(row.id,'',search)},row.username))),
  AWEl(AWTable,{name:'Owner account directory',columns:[AWColumn('username','Username',r=>r.username,{required:true,render:r=>AWEl('button',{type:'button',className:'aw-user-link',onClick:()=>openAccount(r)},r.username)}),AWColumn('id','ID',r=>r.public_id,{copy:true}),AWColumn('name','Name',r=>r.name),AWColumn('role','Role',r=>(r.tier||r.role).replaceAll('_',' ')),AWColumn('status','Status',r=>r.status),
    AWColumn('upline','Upline',r=>r.parent_username),
    AWColumn('downline','Downline',r=>r.has_children?'View downline':'',{render:r=>r.has_children&&AWEl('button',{type:'button',className:'aw-text-button',onClick:()=>filter(r.id,'','')},'View downline')}),
    AWColumn('phone','Phone / support',r=>r.phone),AWColumn('address','Address',r=>r.payment?.address||r.address),AWColumn('balance','Balance ETB',r=>AWMoney(r.balance)),AWColumn('date','Registration date',r=>AWDisplayDate(r.created_at))],mobileColumns:['username','role','id','status','balance','upline','downline'],rows:data?.accounts||[],loading:load.loading,error:load.error,onRefresh:load.reload,onOpen:openAccount,onView:setPreview}),preview&&AWEl(AWAccountPreview,{account:preview,onClose:()=>setPreview(null)}),
  AWEl('div',{className:'aw-owner-editor-actions'},AWEl('button',{type:'button',disabled:!back.length||load.loading,onClick:()=>{setAfter(back.at(-1));setBack(v=>v.slice(0,-1));}},'Previous page'),AWEl('button',{type:'button',disabled:!data?.next||load.loading,onClick:()=>{setBack(v=>[...v,after]);setAfter(data.next);}},'Next page')));
}

export function AWOwnerPlayerPayments({account,user}){
 const load=AWUseLoad(user.role==='owner'?'owner/payment-history?user_id='+encodeURIComponent(account.id):null);
 if(user.role!=='owner')return null;
 return AWEl('section',{className:'aw-owner-player-payments'},AWEl('h3',null,'Deposit / Withdrawal History'),AWEl(AWTable,{name:'Account payments',columns:[AWColumn('id','Transaction ID',r=>r.transaction_id||r.id,{required:true,copy:true}),AWColumn('type','Type',r=>r.type),AWColumn('agent','Agent',r=>r.agent_username),AWColumn('amount','Amount (ETB)',r=>AWMoney(r.amount)),AWColumn('date','Date',r=>AWDisplayDate(r.created_at)),AWColumn('status','Status',r=>r.status),AWColumn('address','Agent address',r=>r.address)],rows:[...(load.data?.deposits||[]).map(r=>({...r,type:'Deposit'})),...(load.data?.withdrawals||[]).map(r=>({...r,type:'Withdrawal'}))].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)),loading:load.loading,error:load.error,onRefresh:load.reload}),AWEl('p',{className:'aw-record-scope'},'Latest 500 deposits and 500 withdrawals for this account. Full records remain in User Transactions.'));
}

export function AWOwnerAgentTransfer({user,operation,busy,action,onReceipt}){
 const [query,setQuery]=m.useState(''),[search,setSearch]=m.useState(''),[notice,setNotice]=m.useState(''),load=AWUseLoad(user.role==='owner'?'owner/directory?role=staff&q='+encodeURIComponent(search):null),locked=m.useRef(false),pending=m.useRef(null);
 if(user.role!=='owner')return null;
 async function send(values){if(locked.current)return;if(pending.current&&(pending.current.recipient!==values.recipient||pending.current.amount!==values.amount||pending.current.notes!==(values.notes||''))){setNotice('The previous transfer is unconfirmed. Retry the same Agent, amount and notes before changing it.');return;}const body=pending.current||{recipient:values.recipient,amount:values.amount,notes:values.notes||'',funding:'balance',key:crypto.randomUUID()};pending.current=body;locked.current=true;try{const receipt=await action(()=>ie(operation==='withdraw'?'agent-withdraw':'transfer',body),'Agent transfer saved.');if(receipt){pending.current=null;onReceipt(receipt);}else setNotice('The transfer could not be confirmed. Retry the same request.');}finally{locked.current=false;}}
 return AWEl('section',{className:'aw-owner-agent-transfer'},AWEl('h3',null,operation==='withdraw'?'Withdraw from Agent':'Transfer to Agent'),
  AWEl('label',{className:'field'},'Find Agent by username, name or ID',AWEl('input',{value:query,maxLength:80,onChange:e=>setQuery(e.target.value)})),AWEl('button',{type:'button',onClick:()=>setSearch(query.trim())},'Find Agent'),load.error&&AWEl('p',{role:'alert'},load.error),notice&&AWEl('p',{role:'status'},notice),
  AWEl(Ct,{button:operation==='withdraw'?'Confirm withdrawal':'Confirm transfer',busy,onSubmit:send},AWEl(Ne,{label:'Agent'},AWEl('select',{name:'recipient',required:true},AWEl('option',{value:''},'Select Agent'),(load.data?.accounts||[]).map(a=>AWEl('option',{key:a.id,value:a.username},a.username+' · '+a.public_id+' · '+(a.payment?.address||a.address||''))))),
   AWEl(Ne,{label:'Amount (ETB)',name:'amount',inputMode:'decimal',pattern:'[0-9]+(\\.[0-9]{1,2})?',required:true}),AWEl(Ne,{label:'Notes',name:'notes',maxLength:500}),AWEl('label',null,AWEl('input',{type:'checkbox',required:true}),'I confirm this Agent and ETB amount.'),AWEl('p',null,'Uses your existing funded balance. Credit lines and commission payments are available in System Management.')));
}
