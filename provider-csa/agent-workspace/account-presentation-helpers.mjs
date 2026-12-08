import {AWAccountLimits} from './account-config-live-helpers.mjs';
// Account presentation follows the supplied ZPLAY recordings. Existing
// authenticated reads and Owner editors retain their original contracts.
// These functions are injected alongside the existing Agent runtime helpers.

export function AWAccountMoney(value) {
  return value === undefined || value === null || value === '' ? '—' : AWMoney(value);
}

export function AWAccountState(row) {
  if (row.active === true || row.active === 1) return 'Active';
  if (row.active === false || row.active === 0) return 'Paused';
  return AWText(row.state ?? row.status);
}

export function AWAccountProviderCount(value) {
  if (Array.isArray(value)) return value.length;
  return value === undefined || value === null || value === '' ? '—' : AWText(value);
}

export function AWAccountSessionId(value) {
  // Preserve the existing masking of session-token-shaped identifiers.
  return typeof value === 'string' && /^[a-f0-9]{40,}$/i.test(value) ? value.slice(0,8)+'…' : AWText(value);
}

export function AWAccountSessionDuration(row) {
  // No current-time estimate: an open session has no recorded end time.
  if (!row.created_at || !row.ended_at) return '—';
  const start=Date.parse(row.created_at),end=Date.parse(row.ended_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end<start) return '—';
  const seconds=Math.floor((end-start)/1000);
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');
}

export function AWAccountPreview({account,row,columns=[],onClose}) {
  const source=account||row,load=AWUseLoad('account-detail?id='+encodeURIComponent(source.id));
  const [tab,setTab]=m.useState('Details'),detail=load.data,record={...source,...detail?.user};
  const previousValue=id=>columns.find(column=>column.id===id)?.value(record);
  const role=record.role,player=role==='player';
  const details=[
    ['ID',record.public_id],['Username',record.username],
    ...(!player?[['Agent Level',record.level??record.agent_level]]:[]),
    ['Belongs To',detail?.parent?.username??record.parent_username??previousValue('parent')],
    ['Country',record.country],['Status',record.status==='active'?'Active':record.status],['Currencies','ETB'],
    ...(!player?[['Sub Agents',record.subagents],['Players',record.players]]:[]),
    ['Registration Date',AWDisplayDate(record.created_at)],
    ['Last Login Date',AWDisplayDate(record.last_login??record.last_login_at)],['Label',record.label]
  ];
  const outstanding=detail?.credit_facility?.outstanding;
  const credit=outstanding!==undefined&&outstanding!==null&&/^-?\d+$/.test(String(outstanding))?AWAccountMoney(-BigInt(outstanding)):'—';
  return AWEl(SWStaffSheet,{title:'Full View',onClose},
    AWEl('div',{className:'aw-account-preview'},
      AWEl(SRTabs,{label:'Account preview',items:[['Details','Details'],['Wallets','Wallets']],value:tab,onChange:setTab}),
      load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),
      tab==='Details'&&AWEl(SRFields,{rows:details}),
      tab==='Wallets'&&(load.loading&&!detail?AWEl(AWLoading,{label:'Loading wallet'}):AWEl(SRFields,{grid:true,rows:[
        ['Currency',detail?'ETB':'—'],['Balance',AWAccountMoney(detail?.wallet?.balance)],['Credit',credit],['Credit Line',AWAccountMoney(detail?.credit_facility?.available)]
      ]}))
    )
  );
}

export function AWAccountGeneral({detail,account,user,action,busy,onSaved}) {
  const [copyNotice,setCopyNotice]=m.useState(''),record=detail.user;
  async function copyId(){
    if(record.public_id===undefined||record.public_id===null)return;
    try{await navigator.clipboard.writeText(String(record.public_id));setCopyNotice('Copied');}
    catch{setCopyNotice('Select the identifier to copy it.');}
  }
  const settings=[
    ['force_password_change','Force Password Change'],
    ['allow_edit_personal_info','Allow editing personal info'],
    ['allow_online_payments','Allow Online Payments for all players']
  ];
  return AWEl('div',{className:'aw-general aw-account-general'},
    AWEl('div',{className:'aw-account-id-row'},
      AWEl('span',{className:'aw-account-id-chip'},'ID: ',AWText(record.public_id)),
      AWEl('button',{type:'button',className:'aw-account-copy','aria-label':'Copy account ID',disabled:record.public_id==null,onClick:()=>void copyId()},'⧉')
    ),
    [['Username',record.username],['Email',record.email],['Tel',record.phone]].map(([label,value])=>
      AWEl('label',{key:label},label,AWEl('input',{value:AWText(value),disabled:true,readOnly:true,'aria-label':label}))),
    AWEl('label',{className:'aw-account-comments'},'Comments',AWEl('textarea',{value:AWText(record.comments),placeholder:'Enter Comments',disabled:true,readOnly:true,'aria-label':'Comments',rows:3})),
    AWEl('div',{className:'aw-account-general-settings'},settings.map(([key,label])=>{
      // The current server contract has no General-settings write operation.
      // Only a returned boolean gets a switch; missing data is not false.
      const value=record[key];
      return AWEl('div',{key,className:'aw-account-setting'},
        typeof value==='boolean'?AWEl('input',{type:'checkbox',role:'switch',checked:value,disabled:true,readOnly:true,'aria-label':label}):AWEl('span',{className:'aw-account-setting-unavailable','aria-label':label+' unavailable'},'—'),
        AWEl('span',null,label));
    })),
    copyNotice&&AWEl('p',{className:'aw-copy-notice',role:'status'},copyNotice),
    user.role==='owner'&&record.role!=='owner'&&AWEl('div',{className:'aw-account-parent-editor'},
      AWEl(Vn,{label:'Assign parent',busy,onSubmit:async values=>{if(await action(()=>ie('account-parent',{...values,id:account.id})))onSaved();}},
        AWEl(hl,{label:'Parent Agent ID',name:'parent_public_id',inputMode:'numeric',pattern:'[0-9]{6}',required:true,defaultValue:detail.parent?.public_id})))
  );
}

export function AWAccountPlanColumns() {
  return [
    AWColumn('name','Name',row=>row.name,{required:true}),
    AWColumn('income','Income Type',row=>row.income_type),
    AWColumn('currency','Currency',()=> 'ETB'),
    AWColumn('source','Source',row=>row.basis),
    AWColumn('state','State',AWAccountState),
    AWColumn('direction','Source Direction',row=>row.source_direction),
    AWColumn('next','Next Calculation Time',row=>AWDisplayDate(row.next_calculation_at)),
    AWColumn('online','Online Providers',row=>AWAccountProviderCount(row.online_providers)),
    AWColumn('retail','Retail Providers',row=>AWAccountProviderCount(row.retail_providers)),
    AWColumn('period','Calculation Period',row=>row.calculation_period)
  ];
}

export function AWAccountSessionColumns() {
  return [
    AWColumn('id','Session Id',row=>AWAccountSessionId(row.id),{required:true}),
    AWColumn('start','Session Start',row=>AWDisplayDate(row.created_at)),
    AWColumn('end','Session End',row=>AWDisplayDate(row.ended_at)),
    AWColumn('duration','Session Duration',AWAccountSessionDuration),
    AWColumn('ip','Login IP',row=>row.ip||row.login_ip),
    AWColumn('country','Country',row=>row.country)
  ];
}


export function AWAccount({account,user,action,busy,onBack}) {
  const load=AWUseLoad('account-detail?id='+encodeURIComponent(account.id)),[tab,setTab]=m.useState('General'),[selected,setSelected]=m.useState(null),data=load.data;
  const tabs=['General','Wallets','Commission Plans','Limits','Permissions And Groups','Additional Accesses','Sessions','Payments'];
  const wallets=[
    AWColumn('id','Transaction ID',row=>row.id,{required:true,copy:true}),
    AWColumn('date','Transaction Time',row=>AWDisplayDate(row.created_at)),
    AWColumn('amount','Amount (Br)',row=>AWAccountMoney(row.amount),{sortValue:row=>row.amount}),
    AWColumn('kind','Transaction Type',SRTransactionLabel),
    AWColumn('username','Username',()=>data?.user.username),
    AWColumn('notes','Notes',row=>row.notes)
  ];
  const plans=AWAccountPlanColumns(),sessions=AWAccountSessionColumns();
  const planDetails=['name','income','currency','state','next','source','direction','period','online','retail'].map(id=>plans.find(column=>column.id===id));
  return AWEl('section',{className:'aw-account aw-account-reference'},
    AWEl('header',{className:'aw-account-heading'},
      AWEl('button',{type:'button','aria-label':'Back to accounts',onClick:onBack},'‹'),AWEl('h1',null,data?.user.username||account.username)),
    AWEl(SRTabs,{label:'Account details',items:tabs.map(value=>[value,value]),value:tab,onChange:value=>{setTab(value);setSelected(null);}}),
    load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),load.loading&&!data&&AWEl(AWLoading,{label:'Loading account'}),
    data&&tab==='General'&&AWEl(AWAccountGeneral,{detail:data,account,user,action,busy,onSaved:load.reload}),
    data&&tab==='Wallets'&&AWEl(AWTable,{name:'Wallets',columns:wallets,mobileColumns:['id','date','amount','kind','username'],rows:data.ledger||[],onOpen:row=>setSelected({kind:'transaction',row}),onRefresh:load.reload}),
    data&&tab==='Commission Plans'&&AWEl(AWTable,{name:'Commission Plans',columns:plans,mobileColumns:['name','income','currency','source','state','direction','next','online','retail'],rows:data.commissions||[],onOpen:row=>setSelected({kind:'plan',row}),onRefresh:load.reload}),
    data&&tab==='Limits'&&AWEl(AWAccountLimits,{detail:data,user,action,busy,onSaved:load.reload}),
    data&&['Permissions And Groups','Additional Accesses'].includes(tab)&&AWEl('div',{className:'aw-config-panel'},AWEl(AWAccountAccess,{additional:tab==='Additional Accesses',detail:data,user,action,busy,onSaved:load.reload})),
    data&&tab==='Sessions'&&AWEl(AWTable,{name:'Sessions',columns:sessions,mobileColumns:['id','start','end','duration','ip','country'],rows:data.sessions||[],onOpen:row=>setSelected({kind:'session',row}),onRefresh:load.reload}),
    data&&tab==='Payments'&&AWEl(AWPaymentInfo,{account:data.user,user,action,busy}),
    selected?.kind==='transaction'&&AWEl(SWStaffTransactionDetail,{id:selected.row.id,onClose:()=>setSelected(null)}),
    selected?.kind==='plan'&&AWEl(AWRecordDetail,{columns:planDetails,row:selected.row,onClose:()=>setSelected(null)}),
    selected?.kind==='session'&&AWEl(AWRecordDetail,{columns:sessions,row:selected.row,onClose:()=>setSelected(null)})
  );
}

export const accountPresentationHelpers=[AWAccountMoney,AWAccountState,AWAccountProviderCount,AWAccountSessionId,AWAccountSessionDuration,AWAccountPreview,AWAccountGeneral,AWAccountPlanColumns,AWAccountSessionColumns,AWAccountLimits,AWAccount];
