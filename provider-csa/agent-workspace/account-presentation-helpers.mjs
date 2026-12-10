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

// These controls only narrow records already returned by account-detail.
// Session identifiers keep the same masking as the visible table.
export function AWAccountRecordValue(row,tab,field) {
  if(field==='record_id')return tab==='Sessions'?AWAccountSessionId(row.id):row.id;
  if(field==='date')return tab==='Commission Plans'?row.next_calculation_at:row.created_at;
  if(field==='kind')return SRTransactionLabel(row);
  if(field==='state')return AWAccountState(row);
  if(field==='source')return row.basis;
  if(field==='income')return row.income_type;
  if(field==='ip')return row.ip||row.login_ip;
  return row[field];
}

export function AWAccountRecordFilterFields(tab,rows=[],filters={}) {
  if(!['Wallets','Commission Plans','Sessions'].includes(tab))return [];
  const fields=[],known=value=>value!==undefined&&value!==null&&value!==''&&value!=='—';
  function textField(id,label) {
    if(filters[id]||rows.some(row=>known(AWAccountRecordValue(row,tab,id))))fields.push({id,label});
  }
  function optionField(id,label) {
    const values=[...new Set(rows.map(row=>AWAccountRecordValue(row,tab,id)).filter(known).map(String))];
    if(filters[id]&&!values.includes(String(filters[id])))values.push(String(filters[id]));
    if(values.length)fields.push({id,label,options:[['','All'],...values.sort((a,b)=>a.localeCompare(b)).map(value=>[value,value])]});
  }
  if(tab==='Wallets') {textField('record_id','Transaction ID');optionField('kind','Transaction Type');}
  if(tab==='Commission Plans') {optionField('state','State');optionField('source','Source');optionField('income','Income Type');}
  if(tab==='Sessions') {textField('record_id','Session Id');textField('ip','Login IP');optionField('country','Country');}
  if(filters.from||filters.to||rows.some(row=>Number.isFinite(Date.parse(AWAccountRecordValue(row,tab,'date')||'')))) {
    fields.push({id:'from',label:'From · Addis Ababa',type:'date'},{id:'to',label:'To · Addis Ababa',type:'date'});
  }
  return fields;
}

export function AWAccountRecordRows(tab,rows=[],filters={}) {
  return rows.filter(row=>{
    for(const key of ['record_id','kind','state','source','income','ip','country']) {
      const wanted=String(filters[key]??'').trim();
      if(wanted&&String(AWAccountRecordValue(row,tab,key)??'').trim()!==wanted)return false;
    }
    if(filters.from||filters.to) {
      const timestamp=Date.parse(AWAccountRecordValue(row,tab,'date')||'');
      if(!Number.isFinite(timestamp))return false;
      const day=new Date(timestamp+10800000).toISOString().slice(0,10);
      if(filters.from&&day<filters.from||filters.to&&day>filters.to)return false;
    }
    return true;
  });
}


export function AWAccount({account,user,action,busy,onBack}) {
  const load=AWUseLoad('account-detail?id='+encodeURIComponent(account.id)),[tab,setTab]=m.useState('General'),[selected,setSelected]=m.useState(null),data=load.data;
  const [queries,setQueries]=m.useState({}),[tabFilters,setTabFilters]=m.useState({}),[searchOpen,setSearchOpen]=m.useState(false),[showFilter,setFilter]=m.useState(false),searchInput=m.useRef(null);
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
  const recordTab=['Wallets','Commission Plans','Sessions'].includes(tab),records=(tab==='Wallets'?data?.ledger:tab==='Commission Plans'?data?.commissions:tab==='Sessions'?data?.sessions:null)||[];
  const query=queries[tab]||'',filters=tabFilters[tab]||{},filterFields=AWAccountRecordFilterFields(tab,records,filters),filteredRows=AWAccountRecordRows(tab,records,filters);
  const setQuery=value=>setQueries(previous=>({...previous,[tab]:value}));
  const filterControl=filterFields.length?AWEl(AWFilterButton,{filters,onClick:()=>setFilter(true),expanded:showFilter}):null;
  const searchPlaceholder=tab==='Wallets'?'Search transactions':tab==='Commission Plans'?'Search commission plans':'Search sessions';
  return AWEl('section',{className:'aw-account aw-account-reference'},
    AWEl('header',{className:'aw-account-heading'},
      AWEl('button',{type:'button','aria-label':'Back to accounts',onClick:onBack},'‹'),AWEl('h1',null,data?.user.username||account.username),
      recordTab&&AWEl('div',{className:'aw-tools aw-account-record-tools'},filterControl,AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Toggle search account '+tab,'aria-expanded':searchOpen,'aria-pressed':Boolean(query.trim()),onClick:()=>{setSearchOpen(value=>!value);if(!searchOpen)requestAnimationFrame(()=>searchInput.current?.focus({preventScroll:true}));}},AWEl(AWIcon,{name:'search',size:22})))),
    recordTab&&searchOpen&&AWEl('label',{className:'aw-account-record-search'},AWEl(AWIcon,{name:'search',size:20}),AWEl('input',{ref:searchInput,type:'search',value:query,placeholder:searchPlaceholder,'aria-label':'Search account '+tab,autoComplete:'off',onChange:event=>setQuery(event.target.value)})),
    AWEl(SRTabs,{label:'Account details',items:tabs.map(value=>[value,value]),value:tab,onChange:value=>{setTab(value);setSelected(null);setFilter(false);setSearchOpen(false);}}),
    load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),load.loading&&!data&&AWEl(AWLoading,{label:'Loading account'}),
    data&&tab==='General'&&AWEl(m.Fragment,null,AWEl(AWAccountGeneral,{detail:data,account,user,action,busy,onSaved:load.reload}),AWEl(AWOwnerAccountMaintenance,{account:data.user,user,onSaved:load.reload}),AWEl(AWOwnerPlayerPayments,{account:data.user,user})),
    data&&tab==='Wallets'&&AWEl(AWTable,{key:tab,name:'Wallets',columns:wallets,mobileColumns:['id','date','amount','kind','username'],rows:filteredRows,query,setQuery,searchPlaceholder,tools:filterControl,onOpen:row=>setSelected({kind:'transaction',row}),onRefresh:load.reload}),
    data&&tab==='Commission Plans'&&AWEl(AWTable,{key:tab,name:'Commission Plans',columns:plans,mobileColumns:['name','income','currency','source','state','direction','next','online','retail'],rows:filteredRows,query,setQuery,searchPlaceholder,tools:filterControl,onOpen:row=>setSelected({kind:'plan',row}),onRefresh:load.reload}),
    data&&tab==='Limits'&&AWEl(AWAccountLimits,{detail:data,user,action,busy,onSaved:load.reload}),
    data&&['Permissions And Groups','Additional Accesses'].includes(tab)&&AWEl('div',{className:'aw-config-panel'},AWEl(AWAccountAccess,{additional:tab==='Additional Accesses',detail:data,user,action,busy,onSaved:load.reload})),
    data&&tab==='Sessions'&&AWEl(AWTable,{key:tab,name:'Sessions',columns:sessions,mobileColumns:['id','start','end','duration','ip','country'],rows:filteredRows,query,setQuery,searchPlaceholder,tools:filterControl,onOpen:row=>setSelected({kind:'session',row}),onRefresh:load.reload}),
    data&&tab==='Payments'&&AWEl(AWPaymentInfo,{account:data.user,user,action,busy}),
    showFilter&&recordTab&&filterFields.length>0&&AWEl(AWFilters,{fields:filterFields,value:filters,onApply:values=>setTabFilters(previous=>({...previous,[tab]:values})),onClose:()=>setFilter(false)}),
    selected?.kind==='transaction'&&AWEl(SWStaffTransactionDetail,{id:selected.row.id,onClose:()=>setSelected(null)}),
    selected?.kind==='plan'&&AWEl(AWRecordDetail,{columns:planDetails,row:selected.row,onClose:()=>setSelected(null)}),
    selected?.kind==='session'&&AWEl(AWRecordDetail,{columns:sessions,row:selected.row,onClose:()=>setSelected(null)})
  );
}

export const accountPresentationHelpers=[AWAccountMoney,AWAccountState,AWAccountProviderCount,AWAccountSessionId,AWAccountSessionDuration,AWAccountPreview,AWAccountGeneral,AWAccountPlanColumns,AWAccountSessionColumns,AWAccountRecordValue,AWAccountRecordFilterFields,AWAccountRecordRows,AWAccountLimits,AWAccount];
