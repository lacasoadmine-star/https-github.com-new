export function AWFinanceMoney(value){
 return value!==null&&value!==undefined&&/^-?\d+$/.test(String(value))?AWMoney(value)+' ETB':'—';
}

export function AWFinanceCards({wallet}){
 const fields=[['Available balance','balance_minor'],['Available credit','credit_available_minor'],['Outstanding credit','credit_outstanding_minor'],['Commission earned','commission_earned_minor'],['Pending commission','commission_pending_minor'],['Paid commission','commission_paid_minor']];
 return AWEl('dl',{className:'aw-finance-cards'},fields.map(([label,key])=>AWEl('div',{key},AWEl('dt',null,label),AWEl('dd',null,AWFinanceMoney(wallet?.[key])))));
}

export function AWBalanceSummary({user}){
 const load=AWUseLoad('management-finance?summary=1'),data=load.data;
 const wallet=data?.self;
 const values=[['Balance',wallet?.balance_minor??user.balance],['Credit',wallet&&/^\d+$/.test(String(wallet.credit_outstanding_minor))?String(-BigInt(wallet.credit_outstanding_minor)):null],['Credit Line',wallet?.credit_capacity_minor]];
 return AWEl('section',{className:'aw-finance-summary','aria-label':'Balance, credit and commission','aria-busy':load.loading},
  AWEl('div',{className:'aw-balance-currency'},'ETB'),
  AWEl('dl',{className:'aw-balance-values'},values.map(([label,value])=>AWEl('div',{key:label},AWEl('dt',null,label),AWEl('dd',null,value!==null&&value!==undefined?AWMoney(value):'—')))),
  load.error&&AWEl('div',{className:'aw-balance-retry'},AWEl('p',{role:'alert'},load.error),AWEl('button',{type:'button',disabled:load.loading,onClick:load.reload},'Refresh')));
}

export function AWManagementFinance({user}){
 const [filter,setFilter]=m.useState({q:'',from:'',to:''}),[after,setAfter]=m.useState(''),[error,setError]=m.useState('');
 const params=new URLSearchParams(Object.entries({...filter,after}).filter(([,value])=>value));
 const read=AWUseLoad('management-finance'+(params.size?'?'+params:'')),data=read.data,owner=user.role==='owner'&&data?.owner===true;
 function submit(event){event.preventDefault();const form=new FormData(event.currentTarget),next=Object.fromEntries(['q','from','to'].map(key=>[key,String(form.get(key)||'')]));if(next.from&&next.to&&next.from>next.to){setError('Choose an end date on or after the start date.');return;}setError('');setAfter('');setFilter(next);}
 const accountFields=[['Balance','balance_minor'],['Available credit','credit_available_minor'],['Outstanding credit','credit_outstanding_minor'],['Pending commission · all time','commission_pending_minor'],['Commission earned · selected period','commission_period_minor'],['Settled commission · selected earnings','commission_period_paid_minor']];
 return AWEl('section',{className:'aw-management-finance','aria-label':user.role==='owner'?'Owner financial report':'My network finances','aria-busy':read.loading},
  AWEl('header',{className:'aw-finance-toolbar'},AWEl('h1',null,user.role==='owner'?'Owner Financial Report':'My Network Finances'),AWEl('button',{type:'button',disabled:read.loading,onClick:read.reload},'Refresh')),
  AWEl('form',{className:'aw-finance-filters',onSubmit:submit},AWEl('label',null,'Find account',AWEl('input',{name:'q',type:'search',maxLength:80,placeholder:'Username, name or account ID',defaultValue:filter.q})),
   AWEl('label',null,'From',AWEl('input',{name:'from',type:'date',defaultValue:filter.from})),AWEl('label',null,'To',AWEl('input',{name:'to',type:'date',defaultValue:filter.to})),
   AWEl('button',{type:'submit'},'Apply'),AWEl('button',{type:'button',onClick:event=>{const form=event.currentTarget.form;form.elements.from.value='1970-01-01';form.elements.to.value='';form.requestSubmit();}},'All time')),
  (error||read.error)&&AWEl('p',{role:'alert'},error||read.error),read.loading&&!data&&AWEl(AWLoading,{}),data&&AWEl(m.Fragment,null,
   AWEl('h2',null,'My balance, credit & commission'),AWEl(AWFinanceCards,{wallet:data.self}),
   AWEl('p',{className:'aw-finance-note'},'Balances and pending commission are current. Earnings use the selected dates. Paid commission is already included in the wallet balance.'),
   AWEl('p',{className:'aw-finance-note'},AWDisplayDate(data.from)+' – '+AWDisplayDate(data.to)+' · Ethiopia time'),
   owner&&data.profit&&AWEl('section',{className:'aw-finance-profit','aria-label':'System profit'},AWEl('h2',null,'System revenue & profit'),
    AWEl('dl',{className:'aw-finance-cards'},[['Game stakes','bets_minor'],['Game returns','returns_minor'],['Refund / rollback adjustments','adjustments_minor'],['Game revenue (GGR)','ggr_minor'],['Commission earned','commission_minor'],['Recorded costs','recorded_costs_minor'],['Net after recorded costs','net_after_recorded_costs_minor']].map(([label,key])=>AWEl('div',{key},AWEl('dt',null,label),AWEl('dd',null,AWFinanceMoney(data.profit[key]))))),
    AWEl('p',{className:'aw-finance-note'},data.profit.basis),AWEl('p',{className:'aw-finance-note'},data.profit.costs_note)),
   AWEl('h2',null,owner?'All accounts':'My account & descendants'),
   AWEl('div',{className:'aw-finance-accounts'},data.accounts.length?data.accounts.map(row=>AWEl('article',{key:row.id},
    AWEl('header',null,AWEl('h3',null,row.username),AWEl('span',null,'ID '+row.public_id+' · '+String(row.tier||row.role).replaceAll('_',' ')+' · '+row.status)),
    AWEl('p',{className:'aw-finance-note'},'Parent: '+(row.parent_username||'—')),
    AWEl('dl',{className:'aw-finance-cards'},accountFields.map(([label,key])=>AWEl('div',{key},AWEl('dt',null,label),AWEl('dd',null,AWFinanceMoney(row[key]))))))):AWEl(AWEmpty,{})),
   AWEl('nav',{className:'aw-finance-toolbar','aria-label':'Account pages'},after&&AWEl('button',{type:'button',onClick:()=>setAfter('')},'First accounts'),data.next&&AWEl('button',{type:'button',onClick:()=>setAfter(data.next)},'Next accounts')),
   AWEl('small',null,'Updated '+AWDisplayDate(data.as_of))));
}

export const managementFinanceCss=`
.aw-finance-summary{background:#f0f0fa;border-radius:5px;padding:12px!important}.aw-balance-currency{color:#04b6dc;font-size:14px;line-height:20px;margin-bottom:8px}.aw-balance-values{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0}.aw-balance-values>div{min-width:0}.aw-balance-values dt{color:#647088;font-size:12px;line-height:18px}.aw-balance-values dd{font-size:13px;font-weight:600;line-height:20px;margin:0;color:#343b53;white-space:nowrap;overflow-x:auto;font-variant-numeric:tabular-nums}.aw-balance-retry{display:flex;align-items:center;justify-content:space-between;gap:8px}.aw-balance-retry p{font-size:12px}.aw-finance-summary .aw-balance-retry button{min-height:34px;padding:4px 9px;font-size:13px}
.aw-management-finance,.aw-finance-summary{color:#202738;min-width:0}.aw-management-finance{max-width:1280px;margin:auto}.aw-finance-summary{padding:6px 0}.aw-finance-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.aw-finance-toolbar h1{font-size:25px}.aw-finance-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}.aw-finance-cards>div{min-width:0;padding:18px;background:#f7fafc;border:1px solid #e3e9ef;border-radius:10px}.aw-finance-cards dt{font-size:14px;color:#526076;line-height:1.4}.aw-finance-cards dd{margin:10px 0 0;font-size:22px;font-weight:600;color:#087e9e;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.aw-finance-note{font-size:14px;color:#5a6578;line-height:1.5}.aw-finance-filters{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin:20px 0}.aw-finance-filters label{display:grid;gap:7px;font-size:14px}.aw-finance-filters label:first-child{flex:1 1 230px}.aw-finance-filters input{width:100%;box-sizing:border-box;padding:11px;border:1px solid #ced6df;border-radius:6px;font:inherit;font-size:16px;min-width:0}.aw-management-finance button,.aw-finance-summary button{min-height:44px;padding:10px 15px;border:1px solid #0796b3;border-radius:6px;background:#f0fafc;color:#08738a;font:inherit;cursor:pointer}.aw-management-finance button:disabled,.aw-finance-summary button:disabled{opacity:.55}.aw-finance-accounts{display:grid;gap:16px}.aw-finance-accounts>article,.aw-finance-profit{padding:20px;background:#fff;border:1px solid #e3e9ef;border-radius:12px;margin:15px 0}.aw-finance-accounts article header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.aw-finance-accounts h3{margin:0;font-size:18px;overflow-wrap:anywhere}.aw-finance-accounts header span{font-size:14px}.aw-finance-accounts .aw-finance-cards dd{font-size:19px}.aw-finance-accounts .aw-finance-cards>div{padding:14px}.aw-finance-summary .aw-finance-cards{
 grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:8px 0 0;
}
.aw-finance-summary .aw-finance-cards>div{padding:8px 10px;border-radius:6px}
.aw-finance-summary .aw-finance-cards>div:first-child{grid-column:1/-1}
.aw-finance-summary .aw-finance-cards dt{font-size:12px;line-height:16px}
.aw-finance-summary .aw-finance-cards dd{
 margin:2px 0 0;font-size:clamp(12px,3.5vw,16px);
 line-height:20px;white-space:nowrap;overflow-x:auto;font-weight:600;
}
.aw-finance-summary .aw-finance-cards>div:first-child dd{font-size:clamp(14px,4vw,20px)}
.aw-finance-summary .aw-finance-toolbar button{min-height:34px;padding:4px 9px;font-size:13px}
@media(max-width:650px){.aw-finance-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.aw-finance-cards>div{padding:13px}.aw-finance-cards dd{font-size:19px}.aw-finance-accounts>article,.aw-finance-profit{padding:14px}.aw-finance-accounts .aw-finance-cards dd{font-size:18px}.aw-finance-filters label{flex:1 1 125px}.aw-finance-toolbar h1{font-size:23px}.aw-management-finance{padding-bottom:24px}}
`;
