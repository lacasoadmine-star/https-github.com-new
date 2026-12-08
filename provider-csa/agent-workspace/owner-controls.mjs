// Reuse existing authenticated editors and endpoint contracts. No new role,
// ledger, grant type or configuration store is introduced by this screen.
export function AWOwnerControls({user,accounts,open,navigate}) {
  const owner=user.role==='owner';
  const tools=[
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
